# 컬렉션 삭제

소유자가 실제 보관함(`/`)에서 쓸모없어진 컬렉션 하나를 지우는 단위다. 지금까지는 컬렉션을 만들고 이름을 바꿀 수만 있었고, 지울 방법은 백업 복원뿐이었다. 상세에서 새 컬렉션을 만든 뒤 저장하지 않고 닫으면 빈 컬렉션이 남는 것도 이 방법으로만 치울 수 있었다. [상품 삭제](product-delete.md)와 같은 틀로 "컬렉션 삭제" 명령 하나를 DB RPC → 저장소 → 서비스 → HTTP 경로 → 화면까지 만들고 계층마다 검사했다.

## 바뀐 동작

- 새 RPC `public.moti_delete_collection(p_collection_id uuid, p_revision integer) returns jsonb`(마이그레이션 `20261125000000_collection_delete.sql`). 상품 삭제 RPC와 같은 틀이다. `moti_rpc` 소유의 보안 정의자이고 `set search_path = ''`, `moti.require_owner()`를 거치며 `authenticated`만 실행한다(`PUBLIC`·`anon`·`service_role`은 권한 없음). 내부 함수 `moti.delete_collection`은 `moti_rpc`에만 실행 권한이 있다.
- 성공하면 `{"id": <컬렉션 id>}`를 돌려준다. 검사 순서는 입력(`M0002`, revision이 null이거나 1보다 작음) → 대상 없음(`M0003`) → 오래된 revision(`M0008`, `moti.require_revision`) → 삭제다. `M0003`은 이름 바꾸기 RPC가 쓰는 "컬렉션 없음" 코드다. 없는 컬렉션, 이미 지운 컬렉션, 다른 소유자의 컬렉션은 모두 `M0003`이다. 소유자가 아닌 세션은 `M0001`, 익명은 `42501`이다. 이름 바꾸기의 "같은 이름이면 revision과 상관없이 성공"은 삭제에 없다. 삭제는 늘 무언가를 바꾸므로 오래된 revision은 언제나 충돌이다.
- 담긴 상품은 남고 그 컬렉션의 소속만 사라진다. `product_collections`의 컬렉션 외래키가 이미 `on delete cascade`라 RPC는 컬렉션 행만 지운다. persistence 검사가 `pg_constraint`에서 이 외래키의 `confdeltype = 'c'`를 확인한다. 상품의 revision과 `updated_at`은 그대로다(아래 설계 선택).
- 잠금은 컬렉션 행 하나(`for update`)뿐이다. 이름 바꾸기도 같은 행을 잡고, 복원은 작업 → 상품 → 컬렉션 순으로 잡은 뒤에야 소속을 지운다. 그래서 삭제와 둘 중 하나가 동시에 오면 한쪽이 기다리고, 기다린 쪽은 바뀐 revision(`M0008`)이나 사라진 행(`M0003`)을 본다. persistence 검사가 같은 revision의 삭제와 이름 바꾸기 6쌍을 동시에 보내 교착 없이 한쪽만 이기는 것을 확인한다.
- 같은 이름의 고유성(`name_key`)이 풀려 같은 이름으로 다시 만들면 새 id·revision 1의 빈 컬렉션이 된다. 백업 파일에서도 컬렉션과 상품의 소속 이름이 함께 빠진다.
- 응용 계층은 `CollectionDeleteCommand { collectionId, revision }`과 `CollectionDeleteResult { collectionId }`, `toCollectionDeleteCommand`(UUID와 revision 범위 검사, 기존 `parseRevision`), `LibraryStore.deleteCollection`, `LibraryService.deleteCollection`이다. 저장소 어댑터는 응답을 `{ id: uuid }`로 검사하고 기존 `databaseErrors` 표로 `M0003`→`collection_missing`, `M0008`→`revision_conflict`를 바꾼다.
- HTTP는 `DELETE /api/collections/{collectionId}`다. 본문은 화면이 본 revision만 담은 JSON `CollectionDeleteRequest { revision }`(정수 1~2147483647, 다른 필드 거절)이고, 응답은 200 `CollectionDeleteResponse { id }`다. 기존 쓰기 경계(같은 출처, `application/json`, 16KiB, `no-store`)를 그대로 지난다. 오류는 400 `invalid_input`, 401, 403(`forbidden`·`cross_origin`), 404 `collection_missing`, 409 `revision_conflict`, 413, 415, 503이다. 422는 없다. `library-api-document.ts`에 경로를 더하고 `npm run api:doc`으로 `docs/api/openapi.json`을 다시 생성했다.
- 화면은 컬렉션 이름 바꾸기 창(`rename.open`으로 여는 `CollectionDialog`)의 "이름 저장" 아래에 "컬렉션 삭제" 버튼을 둔다. 누르면 아무것도 보내지 않고 창 안에서 "이 컬렉션을 삭제할까요? 담긴 상품 N개는 지워지지 않고 이 컬렉션에서만 빠져요."(N은 위시·구매완료를 모두 센 소속 상품 수, 빈 컬렉션은 "이 컬렉션을 삭제할까요? 담긴 상품은 없어요.")를 묻는다(`window.confirm` 없음). 초점은 "취소"에 먼저 가고, "취소"나 Esc는 확인만 닫고 초점을 "컬렉션 삭제"로 돌려준다. "삭제하기"만 요청을 보낸다. 보내는 동안 창을 닫거나 이름을 고치거나 다시 보낼 수 없고, 이름 저장 중·보관함을 다시 읽는 중·상품 쓰기 중에는 보내지 않는다. 성공하면 창을 닫고 사이드바·모바일 칩에서 컬렉션을, 모든 상품의 `collectionIds`에서 그 id를 빼며, 그 컬렉션을 보고 있었으면 전체 보기(`collectionId: null`)로 돌아가고 "컬렉션을 삭제했어요" 알림을 띄운다. 다시 읽지 않는다. 충돌(409)은 상품 삭제와 같은 문구 "다른 곳에서 먼저 바뀌었어요. 최신 내용을 불러왔어요. 확인 후 다시 삭제해 주세요."를 창에 보이고 다시 읽는다. 404는 "컬렉션을 찾을 수 없어요. 목록을 새로 불러왔어요."이고, 다시 읽은 보관함에 컬렉션이 없으면 창을 닫고 같은 문구를 알림으로 옮긴다. 이 옮기기는 이름 바꾸기의 404에도 적용된다. 전에는 창이 열린 채 남았다.
- 색은 흰색·중립 회색·차콜이다. 확인 상자의 테두리는 중립 회색, "삭제하기"는 차콜, "컬렉션 삭제"는 기존 글자 버튼의 차콜이다. 빨간색은 오류 문구에만 쓴다. 상품 삭제의 CSS 규칙(`.delete-product`)을 `.delete-collection`이 함께 쓴다. `/demo` 목업은 바뀌지 않았다(목업 계약에 컬렉션 삭제가 없다).

## 설계 선택

- 상품의 revision을 올리지 않는다. 근거는 네 가지다.
  - revision은 "소유자가 그 상품에 한 변경"의 수다(`moti.products.revision` 주석). 컬렉션 삭제는 컬렉션에 한 변경이고, 상품의 이름·메모·구매·가격은 그대로다. 상품 삭제가 컬렉션의 revision을 올리지 않는 것과 대칭이다.
  - 응답이 `{ id }`뿐이고 화면은 다시 읽지 않는다. 서버가 소속 상품 수십 개의 revision을 올리면 화면이 든 revision이 모두 낡아, 그 상품들의 다음 구매·메모 저장이 아무도 고치지 않았는데 409가 된다. 올리지 않으면 화면이 `collectionIds`에서 id를 빼는 것만으로 서버와 같아진다. persistence·HTTP 검사가 삭제 뒤 원래 revision으로 상품을 고치고 구매하는 것을 확인한다.
  - 기존 소속 변경 규칙과 어긋나지 않는다. 소속을 바꾸는 유일한 쓰기인 `moti_edit_product`는 보낸 컬렉션 목록 전체를 지금 소속과 비교하고, 없는 컬렉션이 섞여 있으면 revision보다 먼저 `M0003`(422)으로 거절한다. 다른 탭이 지운 컬렉션을 체크한 채 저장하면 revision을 올렸든 아니든 `collection_missing`이 되고, 화면은 다시 읽어 그 체크를 뺀다. 다만 revision이 같으면 다시 읽기의 합치기(`mergeProduct`)가 화면의 상품을 지켜 지운 소속이 남았다. 그래서 `settledLibrary`가 다시 읽은 컬렉션 목록으로 모든 상품의 `collectionIds`를 거른다(`/common-review`가 찾은 반복 422를 화면 상태 단위 테스트의 Red로 고정).
  - 백업·복원은 revision을 담지 않는다. 백업 파일은 소속을 컬렉션 이름으로 담고, 복원은 링크가 같은 상품의 revision을 어차피 올린다. 지운 컬렉션은 다음 백업의 컬렉션 목록과 상품의 `collectionNames`에서 함께 빠진다.
- 404 상태: 이 경로에서 없는 컬렉션은 주소가 가리킨 자원이라 404 `collection_missing`이다. 상품 정리·이름 바꾸기에서 같은 코드가 422인 것은 본문이 고른 컬렉션이 없어서다. 코드 이름은 그대로 두고 상태만 이 경로에서 404로 바꿨다. 문구는 "컬렉션을 찾을 수 없어요."다. 화면은 상태가 아니라 코드로 결과를 고르므로 클라이언트 표에는 `collection.delete`만 더했다.
- 요청 모양: 상품 삭제와 같이 `DELETE` 본문에 revision을 담았다. 같은 자원의 PATCH가 본문의 `revision`으로 충돌을 검사하므로 처리기·검사·화면 클라이언트를 같은 틀로 쓴다.
- 반복 삭제: 이미 지운 컬렉션은 `M0003`(404)이다. 화면은 다시 읽어 컬렉션이 없음을 확인하고 창을 닫는다.
- 화면 상태는 이름 바꾸기 창에 `deleting?: "asking" | "sending"` 하나를 더했다. 묻기 전·묻는 중·보내는 중이 한 칸에 있어 "보내는 중인데 확인이 닫힌" 상태를 만들 수 없다.

## 검증

| 검사 | 결과 |
| --- | --- |
| 단위 (`npm test`) | 1,830개 통과 (이전 1,771개) |
| 실제 DB | persistence 389개, service 77개 통과 (이전 371·72개) |
| 실제 HTTP | 76개 통과 (이전 68개) |
| 실제 스택 브라우저 (PC Chromium, iPhone 크기 WebKit) | 92개 통과 (이전 86개) |
| Supabase 없는 브라우저 (`tests/ui`) | 50개 통과 (이전 50개) |

로컬 `npm run verify`로 개수를 확인했다(종료 코드 0).

- persistence(`tests/persistence/collection-delete.test.ts`, 15개): 삭제와 소속만의 연쇄 삭제, 외래키의 cascade 확인, 삭제 뒤 상품의 revision·`updated_at` 유지와 원래 revision으로 고치기·구매, 지운 컬렉션을 담은 상품 저장의 `M0003`, 이름이 바뀐 뒤의 오래된 revision `M0008`, 없는·지운·다른 소유자의 컬렉션 `M0003`, revision 0·음수·null `M0002`, 같은 revision의 동시 삭제 8번 중 하나만 성공, 같은 이름으로 다시 만들기, 백업 파일에서 빠짐, 삭제와 이름 바꾸기 6쌍의 동시 실행, 익명 `42501`·다른 계정 `M0001`.
- 보안(`tests/persistence/library-security.test.ts`): 공개 RPC 목록에 `moti_delete_collection`, 함수 소유자·보안 정의자·`search_path`, `PUBLIC`·`anon`·`service_role` 실행 권한 없음, 내부 함수는 `moti_rpc`만, 익명 `42501`·다른 계정 `M0001`이면 컬렉션이 남음.
- service(`tests/service/collection-delete.test.ts`, 5개): 실제 저장소로 삭제 뒤 다시 읽기(상품은 같은 값·revision, 소속만 빠짐), `revision_conflict`, `collection_missing`, `unauthorized`, 지운 컬렉션을 담은 상품 저장의 `collection_missing`과 담지 않은 저장의 성공. 트랜잭션 롤백 없이 실제로 저장하고 `afterEach`에서 정리한다.
- 처리기 Mock(Given–When–Then): 성공(소문자 id로 서비스 호출), 깨진 JSON·빈 본문·revision 누락·모르는 필드·0·소수·문자열·범위 초과, UUID 아님, 저장소 거절별 상태(409·404·400·503)와 404의 문구, 다른 출처, 세션 없음·설정 없음·다른 Google 계정·DB의 소유자 거절, JSON 아님(415), 16KiB 초과(413).
- API 문서: DELETE의 경로 변수, revision만 담은 필수 본문, 200의 `id`, 응답 코드 목록과 422 없음. 커밋한 OpenAPI가 생성 결과와 같음.
- 화면: API 클라이언트의 경로·메서드·본문과 오류 코드별 결과, 상태 전환(묻기·취소·보내는 중 막기·성공 뒤 컬렉션·소속·거르기·알림, 409·404·일시 실패·로그인 이동).
- 실제 HTTP(`tests/http/collection-delete.test.ts`, 8개): 200과 새 세션에서 사라진 컬렉션·남은 상품과 revision, 삭제 뒤 원래 revision으로 구매 200, 409 뒤 최신 revision으로 200, 다시 지우면 404와 문구, 지운 컬렉션을 담은 상품 저장 422, 400·415·413, 다른 출처 403, 세션 없음 401.
- 실제 스택 브라우저(`tests/browser/collection-delete.spec.ts`, 3개 × 두 기기): 키보드로 확인 열기·Esc로 닫기·초점 복귀·확정, 상품 3개가 남은 채 전체 보기로 돌아가고 사이드바·칩에서 컬렉션이 사라지며 새로고침해도 없음, 상품의 revision 그대로, 확인 상자의 axe 검사와 중립 색, 충돌 안내와 오류 색, 바뀐 이름을 본 뒤 삭제, 다른 곳에서 이미 지운 컬렉션의 알림과 전체 보기.

Red는 `docs/evidence/collection-delete/red.txt`에 있다.

- 단위: 구현 전 56개 실패(명령 6, 처리기 22, API 문서 1, 화면 API 클라이언트 19, 화면 상태 8). 함수·처리기가 없거나 클라이언트 표에 `collection.delete`가 없어서다. 화면 상태의 "새로운 컬렉션 창에서는 묻지 않는다"와 "묻지 않은 창에서 확정해도 보내지 않는다"는 모르는 이벤트를 무시하던 기존 동작으로도 통과했다.
- 실제 DB: 마이그레이션과 저장소 없이 persistence 17개와 service 5개 실패. 대부분 RPC가 없어 PostgREST가 `PGRST202`를 돌려준 것이다. 외래키 cascade 확인은 기존 스키마를 확인하는 검사라 Red 때도 통과했다.
- 실제 HTTP: DB·서비스·처리기를 구현하고 경로에 `DELETE`를 내보내지 않은 빌드에서 8개 모두 405로 실패했다.
- 실제 스택 브라우저: 구현 전에 작성했지만 HTTP 단계가 실패하면 검사 스크립트가 브라우저 단계 전에 멈춰 별도 Red 출력이 없다. 구현 뒤 첫 `npm run verify`에서 두 기기 6개가 모두 통과했다.

## 남은 범위

- 실행 취소는 없다. 확인 단계가 유일한 보호다. 지운 컬렉션은 백업 파일로만 되돌릴 수 있다. 상품은 지워지지 않으므로 소속만 다시 체크하면 된다.
- 다른 탭은 새로고침하거나, 그 컬렉션을 고르거나 체크한 채 저장할 때(422·404) 삭제를 안다. 다른 탭의 화면을 바로 맞추지 않는다.
- 상품 정리(`moti_edit_product`)·링크 담기는 컬렉션 존재를 잠금 없이 센 뒤 소속을 넣는다. 그 사이에 삭제가 끝나면 외래키 검사가 거절해 503("잠시 뒤 다시 시도해 주세요.")이 된다. 아무것도 바뀌지 않고 다시 시도하면 422로 다시 읽는다. 복원이 컬렉션을 지울 때도 같은 틈이 있었고, 이번 변경은 그 함수들을 고치지 않았다.
- 응답을 잃은 삭제(503·연결 끊김)는 다시 읽지 않고 "잠시 뒤 다시 시도해 주세요."를 보인다. 실제로 지워졌다면 다음 시도가 404로 다시 읽어 맞춘다.
- 운영 DB에는 아직 마이그레이션 `20261125000000_collection_delete.sql`을 적용하지 않았다. 병합 전에 운영 DB에 먼저 적용해야 배포한 화면의 "삭제하기"가 `PGRST202`(503)로 실패하지 않는다.
- 실제 Google OAuth, 실제 iPhone, 운영 Supabase와 호스팅에서는 확인하지 않았다. 브라우저 검사는 로컬 Auth 세션과 iPhone 크기 WebKit이다. 배포는 별도 승인이다.
