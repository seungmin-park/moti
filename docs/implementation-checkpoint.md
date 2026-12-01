# moti 구현 체크포인트

## 사용자 의도와 현재 범위

사용자는 2026-11-11에 현재 상태를 정리하고 중단 없이 구현을 계속하라고 요청했다. UI 피드백을 반영한 기존 Next.js·TypeScript 계획을 유지하고 실제 저장·인증·수집·가격 추적을 이어서 구현한다. 배포는 별도 승인 단계다. 대화 컨텍스트를 직접 초기화하는 도구는 없어 이 파일과 새 작업 컨텍스트로 이어간다.

- UI는 흰색·중립 회색·차콜이다. 브랜드·선택·포커스에 초록이나 세이지를 다시 넣지 않는다. 상품 사진과 오류색은 별도다.
- 정렬 메뉴는 균형 잡힌 여백과 키보드 이동을 제공한다.
- 링크 추가에서 컬렉션은 드롭다운으로 검색·복수 선택한다. 없는 이름은 즉시 생성하고 선택한다. 링크·옵션·기존 선택을 유지한다.
- 새 컬렉션은 생성 시점에 추가하므로 링크 창을 취소해도 남는다. 현재 목업은 새로고침 시 초기화된다.

## 전달 상태

소스 폴더 `/Users/seungmin/Desktop/repo/moti`는 2026-11-11 사용자 요청으로 `origin`(GitHub)에 연결한 Git 작업 트리다. 브랜치 작업과 push를 이 폴더에서 직접 한다. `/private/tmp/moti-delivery`는 이전 복사 전달용 체크아웃이며 더 이상 사용하지 않는다. 루트의 `docs/evidence/delivery.json`에는 병합 뒤 갱신한 로컬 증거가 있어 커밋하지 않은 변경으로 둔다.

- 공개 저장소는 https://github.com/seungmin-park/moti 이다.
- PR #1은 원본 cursor/plugins/pstack 프로젝트 설치, PR #2는 클릭 가능한 목업이다. 둘 다 병합됐다.
- UI 후속 PR은 https://github.com/seungmin-park/moti/pull/3 이다.
- 최신 PR head는 `4d3928e005db84cfd4676a2b8f6e312f28c95525`, base는 `617c773c4c3364736fbc57df27d361842b780440`이다.
- 최신 통합 후보는 `69cc1c5c90fb5f3463cc29a55d64f7ffb93591d1`, tree는 `577e6fe1b04f1bbd88bfe685eab432545aef90e6`이다.
- CI run `42883787163`에서 단위 33개·브라우저 40개가 통과했다. PR #3은 `2026-11-10T19:20:34Z`에 `b9b0ed063698b7b55ae26943f507bac9bb8d9103`으로 실제 병합됐다. 병합 tree가 검증한 통합 후보와 일치하며 전달 체크아웃 main은 깨끗하다.
- PR #3 당시에는 보호 규칙과 자동 병합 설정이 없었다. 사용자의 명시 요청으로 2026-11-11에 `main` 보호와 GitHub 자동 병합을 적용하고 API로 다시 읽어 확인했다. GitHub Actions app 15368의 `pstack`, `app`, `database`가 필수이며(2026-11-12에 사용자 승인으로 `mockup`을 `app`으로 바꿨다) strict base 갱신, 관리자 적용, 대화 해결, 선형 이력을 요구한다. 강제 push·branch 삭제는 금지한다. PR 경로는 필수이고 별도의 사람 승인 인원은 지정하지 않았다. 구현·독립 검토를 마친 각 기능 PR에서 squash 자동 병합을 예약하고 실제 병합을 확인한다.
- GitHub 연결 도구의 PR 생성은 통합 권한 오류여서 로그인된 `gh`를 사용한다.

첫 저장 기능은 PR https://github.com/seungmin-park/moti/pull/4 다. 초기 CI 실패 두 번은 SMTP 설정과 fixture의 identity 시각 누락이라는 환경 오류였다. fixture 수정 뒤 CI에서 RPC 미구현으로 36개 실패·7개 통과하는 실제 Red를 확인했다. 이어서 세 RPC·RLS 정책·소유자 확인을 구현했고 로컬 실제 DB에서 43개가 통과했다.

2026-11-11 기준 1단계(PR #4), 계층 리팩터링(PR #5), 2a 인증·HTTP API(PR #6), 2b 화면 연결(PR #7)이 병합됐다. 3단위는 3a(정보 수집)와 3b(이미지 사본)로 나눴다. 3a는 PR #8로 2026-11-12에 병합됐다. 2026-11-11의 CI는 러너가 Ubuntu 패키지 서버 주소를 찾지 못해 브라우저 의존성 설치에서만 실패했고, 다음 날 같은 head를 다시 실행해 통과했다. 이어서 이름이 역할과 맞지 않던 CI 작업 `mockup`을 `app`으로, Supabase 없는 브라우저 검사 `tests/e2e`·`test:e2e`를 `tests/ui`·`test:ui`로 바꿨다([변경 기록](changes/naming.md)). 3a의 로컬 전체 검증에서 단위 517개, 실제 DB 85개, 실제 HTTP 14개, 실제 스택 브라우저 16개, 브라우저 e2e 50개가 통과했다. 상세 기록은 `docs/changes/metadata.md`에 있다. 3b(비공개 사진 사본)는 PR #10(https://github.com/seungmin-park/moti/pull/10)에서 초안으로 구현했다. 테스트 스택에서 Storage를 켜고, 마이그레이션이 비공개 버킷과 `moti_storage` 정책을 만들며, 수집 실행이 사진을 복사하고, 화면이 같은 출처 경로로 사본을 보인다. 로컬 전체 검증에서 단위 615개, 실제 DB 118개(persistence 86, service 32), 실제 HTTP 18개, 실제 스택 브라우저 20개, `tests/ui` 50개가 통과했고 CI의 Linux `database` 작업에서도 Storage native가 동작했다. 상세 기록은 `docs/changes/pictures.md`에 있다. 3b는 PR #10으로 병합됐다. 4단위는 4a(상품 정리·구매 기록), 4b(내보내기·복원), 4c(추가 전용 공유 키)로 나눴다. 4a는 PR #11(https://github.com/seungmin-park/moti/pull/11)에서 초안으로 구현했다. 소유자 이름을 수집 이름과 다른 열(`owner_title`)에 두고, 다섯 RPC가 이름·메모·컬렉션 수정, 구매완료, 구매 기록, 위시 복원, 컬렉션 이름 바꾸기를 의도별로 처리하며 `revision` 충돌(`revision_conflict`, 409)을 검사한다. HTTP는 `PATCH /api/products/{productId}`와 `PATCH /api/collections/{collectionId}`이고, 화면은 위시·구매완료 보기, 카드 구매와 실행 취소, 상세 수정·구매 기록, 컬렉션 이름 바꾸기를 제공한다. 로컬 전체 검증에서 단위 804개, 실제 DB 168개(persistence 126, service 42), 실제 HTTP 23개, 실제 스택 브라우저 30개, `tests/ui` 50개가 통과했다. 상세 기록은 `docs/changes/organize.md`에 있다. 4a는 PR #11로 병합됐다(`0950309`). 4b(내보내기·복원)는 PR #12(https://github.com/seungmin-park/moti/pull/12)에서 초안으로 구현했다. `GET /api/library/backup`이 수집한 이름과 소유자 이름을 따로 담은 백업 파일을 내려주고, `POST /api/library/restore`가 화면과 같은 읽기 함수로 파일을 다시 검사한 뒤 `moti_restore_library` 한 트랜잭션으로 보관함을 바꾼다. 링크가 같은 상품과 이름이 같은 컬렉션은 id·사진·수집 값을 지키고 revision이 오른다. 화면은 사이드바·모바일 상단의 "백업과 복원" 대화상자다. 로컬 전체 검증에서 단위 953개, 실제 DB 190개(persistence 145, service 45), 실제 HTTP 30개, 실제 스택 브라우저 36개, `tests/ui` 50개가 통과했다. 상세 기록은 `docs/changes/backup.md`에 있다. 독립 검토에서 병합 전 결함은 없었고, 복원 중 화면 상태의 쓰기 차단 등 권고를 반영했다. 4b는 PR #12로 병합됐다(`cd74056`). 4c(추가 전용 공유 키)는 PR #13(https://github.com/seungmin-park/moti/pull/13)에서 초안으로 구현했다. iPhone 단축어가 `POST /api/share/links`에 `Authorization: Bearer moti_sk_…`로 링크를 보내면 전용 역할 `moti_share`가 소유한 익명 RPC `moti_share_add`가 상품과 첫 수집 작업만 넣고 담았음·이미 담음만 돌려준다. 키는 SHA-256과 끝 네 글자만 저장하고 소유자당 하나이며, 실제 화면의 "공유 저장" 보기에서 한 번만 보이고 바꾸거나 폐기한다. 키 경로는 수집할 수 없어 소유자가 보관함을 열 때 화면이 시도 0인 대기 상품을 깨운다(`POST /api/library/metadata`). 로컬 전체 검증에서 단위 1,160개, 실제 DB 234개(persistence 185, service 49), 실제 HTTP 38개, 실제 스택 브라우저 42개, `tests/ui` 50개가 통과했다. 실제 iPhone 공유 메뉴·단축어 앱, Google OAuth, 호스팅과 운영 Supabase 로그는 검증하지 않았다. 상세 기록은 `docs/changes/share.md`에 있다. 독립 검토에서 병합 전 결함은 없었고, 역할 구성원 고정·깨우기 조건 증명·폐기 뒤 다시 읽기 등 권고를 반영했다. 열어 둔 탭이 키로 담은 상품을 바로 보이지 않는 점은 후속으로 남겼다. 4c는 PR #13으로 병합됐다(`e1b30f1`). 5단위(정기 작업)는 5a(정기 수집), 5b(매일 가격 확인), 5c(열 때 남은 사진 정리)로 나눴다. 5a는 PR #14(https://github.com/seungmin-park/moti/pull/14)에서 초안으로 구현했다. GitHub Actions가 한국 시간 06:17·14:17·22:17에 전용 작업 키(`moti_wk_…`, SHA-256과 끝 네 글자만 저장)로 `POST /api/scheduled-runs`를 부르면, 전용 역할 `moti_worker`가 소유한 익명 RPC들이 SQL에서 키와 90초 실행 임대를 확인하고(하나만, 하루 8번까지) 대기·멈춤·재시도 가능한 실패인 위시 상품을 골라 이름과 가격만 쓴다. Storage는 소유자 JWT로만 쓸 수 있어 작업자는 사진을 `waiting`으로 두고, 소유자가 보관함을 열 때 기존 깨우기가 새 세대로 다시 수집해 사진을 복사한다. 실제 화면의 "자동 확인" 대화상자가 작업 키와 최근 실행 다섯 개, 26시간 알림을 보인다. 워크플로는 소유자가 GitHub 비밀값 `MOTI_WORKER_TOKEN`과 변수 `MOTI_WORKER_URL`을 넣기 전에는 알림만 남기고 건너뛴다. 로컬 전체 검증에서 단위 1,342개, 실제 DB 287개(persistence 235, service 52), 실제 HTTP 44개, 실제 스택 브라우저 48개, `tests/ui` 50개가 통과했다. 실제 GitHub 예약 실행, 호스팅, 운영 Storage·로그는 검증하지 않았다. 상세 기록은 `docs/changes/scheduled-runs.md`에 있다. 독립 검토에서 병합 전 결함은 없었고, 키 바꾸기 뒤 실행 기록 다시 읽기, 폐기 경쟁의 401, 공개 저장소의 로그에 정해진 문구만 남기기 등 권고를 반영했다. 5a는 PR #14로 병합됐다(`b24424e`). 5b(매일 가격 확인)는 PR #15(https://github.com/seungmin-park/moti/pull/15)에서 초안으로 구현했다. 같은 예약 실행이 남은 수집을 마친 뒤 수집이 끝난 위시 상품을 서울 날짜 하루 한 번(확인한 적 없는 것, 가장 오래전 확인부터) 고르고, 새 익명 RPC `moti_worker_price`가 고른 시각과 위시를 울타리로 정산한다. 페이지에 상품 이름이 있고 하나뿐인 가격이 저장한 가격과 같은 통화일 때만 마지막 확인 가격을 바꾸고, 여러 가격·다른 통화·가져오기 실패는 이전 가격과 시각을 지키며 이유를 상품(`price_check_code`)과 실행 기록에 남긴다. 이름·소유자 이름·사진·구매완료 상품은 건드리지 않는다. 자동 확인이 실행마다 가격 셈을, 위시 상품의 상세가 지킨 가격을 서울 날짜와 이유로 보인다. 로컬 전체 검증에서 단위 1,377개, 실제 DB 318개(persistence 263, service 55), 실제 HTTP 45개, 실제 스택 브라우저 50개, `tests/ui` 50개가 통과했다. 실제 쇼핑몰, GitHub 예약 실행, 호스팅은 검증하지 않았다. 독립 검토에서 병합 전 결함은 없었고, 지난 이유를 지우는 세 경로의 검사, 서울 자정에 흔들리지 않는 브라우저 기대 날짜, 다른 상품으로 넘어가는 링크와 수집이 지킨 가격의 셈을 남은 범위로 적기 등 권고를 반영했다. 상세 기록은 `docs/changes/price-check.md`에 있다. 5b는 PR #15로 병합됐다(`be25dbf`). 5c(열 때 남은 사진 정리)는 PR #16(https://github.com/seungmin-park/moti/pull/16)에서 구현했다. 화면이 보관함을 처음 받을 때마다(뒤로 가기 캐시 복귀 포함) 깨우기(`POST /api/library/metadata`)를 보내고, 그 응답 뒤 서버가 소유자 RPC `moti_picture_orphans`로 어떤 상품도 쓰지 않고 수집 중인 작업의 이번 시도도 아니며 만든 지 10분이 지난 사본의 이름을 200개까지 받아 소유자 토큰으로 지운다. Storage의 `may_discard`가 다시 확인하고, `storage.objects`는 마이그레이션 소유자로 실행하는 `moti.stored_pictures`만 읽는다. 작업자는 여전히 Storage에 닿지 않는다. "자동 확인"의 안내는 "사진 복사와 남은 사진 정리는 moti를 열 때 해요."로 바뀌었다. 로컬 전체 검증에서 단위 1,385개, 실제 DB 333개(persistence 276, service 57), 실제 HTTP 46개, 실제 스택 브라우저 50개, `tests/ui` 50개가 통과했다. 운영 Storage, 호스팅의 `after()`, 실제 iPhone은 검증하지 않았다. 독립 검토에서 병합 전 결함은 없었다. 권고 가운데 `may_discard`와의 비교를 일곱 상태로 넓히기, moti가 만들지 않은 이름을 한도 전에 거르기, 3b 기록 바로잡기 등을 반영했다. 상세 기록은 `docs/changes/picture-sweep.md`에 있다. 5c는 PR #16으로 병합됐다(`d63f86d`). 이로써 5단위의 세 PR과 모든 기능 단위가 끝났다. 완료 판정의 근거, 소유자의 흐름별 검증 범위, 배포 전 외부 설정과 승인 항목은 [인계 문서](hand-back.md)에 정리했다. Supabase 리전은 서울, 요금제는 Free에서 시작하는 것을 추천했으며 사용자 결정은 아직 없다. Vercel에서의 sharp·`maxDuration` 60초는 배포 승인 뒤 확인한다. 실제 Google OAuth와 운영 Supabase 설정은 아직 검증하지 않았다.

운영에서 쓰기 시작한 뒤 소유자가 쓸모없는 상품(페이지 읽기를 막는 쇼핑몰, 짧은 주소로 두 번 담긴 같은 상품)을 지울 방법을 요청해 상품 삭제를 `feat/product-delete`에서 구현했다. `chore/production-setup`(1bb2836)에서 시작했다. 새 RPC `moti_delete_product`가 정리 RPC의 규칙(`M0002`·`M0006`·`M0008`)으로 화면이 본 revision의 상품을 지우고, 소속과 수집 작업은 외래키 cascade로 함께 지운다. HTTP는 `DELETE /api/products/{productId}`(본문 `{ revision }`, 200 `{ id }`)이고 화면은 상세의 "삭제"와 상세 안의 확인이다. 사진 사본은 기존 남은 사진 정리가 10분 뒤 지운다. 상세 기록은 `docs/changes/product-delete.md`에 있다. 컬렉션 삭제는 남았다.

2026-11-15 실제 iPhone 시험에서 쿠팡 앱이 단축어에 링크 대신 글("쿠팡을 추천합니다!", 상품 이름, 짧은 링크)을 넘겨 400이 됐다. 그래서 `feat/share-text`(`main` 2e55658에서 시작)를 만들었다. `POST /api/share/links`는 같은 `{ url }` 본문에 글을 받아 첫 http(s) 링크를 담는다. 링크는 전각 문장 부호·괄호와 한글에서 끝난다. 그 앞의 가장 가까운 글(글자·숫자가 없거나 쌍점으로 끝나는 글은 건너뜀)은 수집 전 이름으로 `products.title`에 처음 값으로 둔다. 수집이 성공하면 바뀌고 소유자 이름은 계속 앞선다. 마이그레이션 `20261121000000_share_text.sql`은 `add_link`·`moti_share_add`에 기본값 null인 `p_title`을 더한다. 이름이 맞지 않으면 기본 이름으로 담고, `moti_share`에는 `title` 열 INSERT만 더 준다. 같은 상품 판별은 `af_*`·`is_retargeting`·`shortlink`·`source_caller`·`onelink_id`·`nl-query`·`nl-au`도 뺀다(`pid`는 `af_*`와 함께일 때만). 이전에 담긴 행은 이전 판별 주소를 그대로 가진다. "공유 저장" 안내는 기기에서 동작한 구성(텍스트도 받기, 입력이 없으면 클립보드, 요청 하나)으로 바꿨다. 상세 기록은 `docs/changes/share-text.md`에 있다.

네이버 스마트스토어·쿠팡·G마켓이 서버의 페이지 읽기를 막아(가정 회선에서도 429·403) 그 상품이 "정보를 가져오지 못했어요"로 남는 문제로 `feat/share-page`(`main` 924663d에서 시작)를 만들었다. Safari 단축어가 "웹 페이지에서 JavaScript 실행"으로 연 페이지의 머리 정보(주소·제목·대표 주소, 수집이 읽는 메타 일곱 키의 첫 값, 상품 JSON-LD, 64KiB 이하)를 `POST /api/share/links`의 선택 칸 `page`로 보낸다. 서버는 링크의 호스트가 요약 주소나 대표 주소의 호스트와 같을 때 이스케이프한 최소 HTML로 다시 만들어 수집과 같은 `readProductPage`·`decideOutcome`으로 이름·가격·사진 주소를 정하고, 새로 담은 상품의 첫 작업 열(`shared_*`)에 맡긴다. 이름은 바로 수집 전 이름이 되고, 소유자가 열면 실행기가 쇼핑몰을 읽지 않고 그 결과로 끝내며 사진은 서버가 같은 안전한 경로로 가져온다. 작업이 끝나면 트리거가 열을 지우고, 예약 작업자는 이 작업을 고르지 않는 대신 깨우기가 멈춘 이 작업을 시도가 남은 동안 다시 꺼낸다. 형식이 다른 `page`는 요약만 버리고 링크를 담으며 메시지로 알린다. 마이그레이션은 `20261122000000_share_page.sql`이다. 막힌 쇼핑몰의 가격 다시 확인은 여전히 실패하고 실제 iPhone에서는 확인하지 않았다. 상세 기록은 `docs/changes/share-page.md`에 있다.

자동 확인 가격이 소유자가 낼 가격과 다른 문제(스마트스토어 키보드 스위치의 기본 옵션 "10개 / 3,000원"인데 구조화 데이터의 개당 기준가 300원이 보임, 옵션·묶음·쿠폰, 읽기를 막는 쇼핑몰의 가격 없음)로 `feat/owner-price`(`main` bccc3e9에서 시작)를 만들었다. 상품에 소유자 가격 열 `wish_amount_minor`·`wish_currency`(둘 다 null이거나 둘 다, 원화만)를 두고 새 RPC `moti_set_wish_price`(정리 RPC의 `M0002`·`M0006`·`M0008`, 구매완료는 `M0002`)로만 쓴다. 수집·가격 확인 SQL은 바꾸지 않았다. HTTP는 기존 PATCH의 `change.type: "wish.price"`, 응답에 `wishPrice`. 화면은 위시 상품 상세의 "내가 살 가격"과 "직접 입력 지우기", 카드·상세의 "직접 입력" 표시와 참고 자동 확인 가격이다. 백업은 버전 1의 선택 칸 `wishPrice`(값이 있을 때만)이고, 복원은 기존 함수 뒤 같은 트랜잭션에서 가격을 쓴다. 리뷰 반영 뒤 로컬 `npm run verify` 종료 0(단위 1,623, persistence 356, service 69, HTTP 59, 브라우저 64, ui 50). CI는 PR #22에서 확인한다. 배포 순서는 운영 DB에 `20261123000000_owner_price.sql`을 먼저 적용(별도 승인)한 뒤 병합이다([변경 기록](changes/owner-price.md)).

상세에서 컬렉션에 담으려면 상세를 닫고 사이드바에서 컬렉션을 만들어야 했던 불편으로 `feat/detail-collection`(`main` 952933a에서 시작)을 만들었다. 상세의 컬렉션 체크 목록 아래 "+ 새 컬렉션"이 이름 칸을 열고, 기존 `POST /api/collections`(`moti_create_collection`)로 만든 컬렉션을 초안에 체크한다. 소속은 "변경사항 저장"이 쓴다. 마이그레이션·API 계약 변경은 없어 운영 DB 적용이 필요 없다. 만든 뒤 저장하지 않고 닫으면 빈 컬렉션이 남는다. 독립 리뷰(만드는 중의 쓰기 대기, 실패 뒤 초점, Enter 조건, 조합 중 Enter, 이름표 정렬)를 반영한 로컬 `npm run verify` 종료 0(단위 1,641, persistence 356, service 69, HTTP 59, 브라우저 74, ui 50). PR·CI 전이다([변경 기록](changes/detail-collection.md)).

사진이 없거나 틀린 상품(앱 공유로 담은 막힌 쇼핑몰, 실패한 사진 수집)에 소유자가 복사한 상품 사진을 넣으려고 `feat/paste-picture`(`main` 2fe16d3에서 시작)를 만들었다. 상세의 사진 아래 "사진 붙여넣기" 칸(iPhone 길게 눌러 붙여넣기, ⌘V·Ctrl+V)과 "클립보드에서 가져오기" 버튼, 미리보기·저장·취소, "붙여 넣은 사진 지우기"가 있다. 서버 경로 `PUT /api/products/{id}/picture`가 가져온 사진과 같은 판별·sharp·비공개 Storage를 거쳐 마이그레이션 `20261124000000_paste_picture.sql`의 예약 이름에 소유자 토큰으로 올리고 상품의 붙여넣기 열에 건다. 수집은 붙여 넣은 사진을 바꾸지 않고, 지우면(`DELETE`) 마지막으로 가져온 사진이 보인다. 대신·지운 사본과 지난 예약의 업로드는 남은 사진 정리의 대상이다. 백업에는 넣지 않았다. 독립 리뷰 반영 뒤 로컬 `npm run verify`는 단위 1,764, persistence 371, service 72, HTTP 68, 브라우저 84, `tests/ui` 50개다. 마이그레이션을 운영 DB에 먼저 적용한 뒤 병합해야 한다(별도 승인). 실제 iPhone 붙여넣기는 검증하지 않았다.

열어 둔 탭이 단축어로 담은 상품을 새로고침해야 보이던 문제로 `feat/return-refresh`(`main` 120ba6f에서 시작)를 만들었다. 탭이 3초 넘게 가려졌다가 다시 보이면 쓰는 중이 아니고 입력 창(상세·링크 추가·컬렉션)이 닫혀 있을 때 보관함을 다시 읽고 깨운다. 화면 상태의 새 사건 `return`·`return.settled`와 훅의 가려진 시각만 바뀌었고 서버·마이그레이션·API 계약은 그대로다. 로컬 `npm run verify` 종료 0(단위 1,771, persistence 371, service 72, HTTP 68, 브라우저 86, ui 50). 실제 iPhone Safari의 `visibilitychange`는 확인하지 않았다([변경 기록](changes/return-refresh.md)).

컬렉션을 만들고 이름만 바꿀 수 있어 쓸모없어진 컬렉션(상세에서 만들고 저장하지 않은 빈 컬렉션 포함)을 지울 방법이 복원뿐이던 문제로 `feat/collection-delete`(`main` d5b50cc에서 시작)를 만들었다. 상품 삭제와 같은 틀이다. 새 마이그레이션 `20261125000000_collection_delete.sql`의 RPC `moti_delete_collection`이 `M0002`·`M0003`(이름 바꾸기와 같은 "컬렉션 없음")·`M0008` 순으로 검사하고 화면이 본 revision의 컬렉션을 지운다. 소속은 기존 외래키 cascade로 빠지고 상품과 상품의 revision은 그대로다. HTTP는 `DELETE /api/collections/{collectionId}`(본문 `{ revision }`, 200 `{ id }`, 없는 컬렉션 404)이고 화면은 이름 바꾸기 창의 "컬렉션 삭제"와 창 안의 확인이다. 로컬 `npm run verify` 종료 0(단위 1,829, persistence 389, service 77, HTTP 76, 브라우저 92, `tests/ui` 50). **운영 DB에 이 마이그레이션을 먼저 적용한 뒤 병합해야 한다.** 병합으로 배포된 화면이 RPC 없는 운영 DB를 부르면 "삭제하기"가 `PGRST202`로 실패해 503이 된다. 운영 DB·CI·실제 iPhone은 아직 확인하지 않았다. 상세 기록은 `docs/changes/collection-delete.md`에 있다.

## 확인된 UI 검증

lint·typecheck·build 통과. 순수 단위 33개와 최종 headed Playwright 40개가 통과했다. PC Chromium과 iPhone 크기 WebKit에서 실행했다. 실제 iPhone·물리 IME는 미검증이다. 두 화면 크기의 28개 상태에서 초록 UI 스타일·가로 넘침·페이지 오류가 없고 정렬 메뉴·컬렉션 선택 창의 axe 위반은 0개다. 상세 증거는 `docs/changes/controls.md`와 `docs/evidence/controls`에 있다.

최신 프로덕션 미리보기는 `http://localhost:3105`다. 검증 때 3101을 새 서버로 사용하며 기존 프로세스를 재사용하지 않는다. 새 build 후에는 새 프로덕션 포트를 사용한다. 과거 서버의 종료가 승인 정책상 거절된 적이 있으므로 거절된 종료를 다른 수단으로 우회하지 않는다. cmux와 컴퓨터 사용 브라우저 호스트를 사용할 수 없어 로컬 headed Playwright를 사용했다.

## 구조와 작업 방식

`src/features/wishlist/model.ts`가 도메인 규칙을 소유한다. `app-state.ts`는 모달과 추가 창 선택 ID를 소유하는 순수 reducer다. `CollectionPicker`는 열림·검색·초점을 소유한다. 생성과 선택은 앱 reducer 한 번의 전환으로 처리한다. 드롭다운의 바깥 클릭은 원래 이벤트 경로로 판단하며 IME 키는 기본 동작을 취소하지 않는다.

전역 지침과 저장소 AGENTS를 따른다. 비단순 작업은 agent-engineering과 설치된 pstack을 사용한다. pstack 원본 파일은 수정하지 않는다. 두 설계 비교 후 선택한 구조를 구현 담당자 한 명에게 위임하고, 파일 소유권을 명시한다. 새 작업은 기본적으로 새 에이전트에서 수행한다. Cursor 지정 모델과 전용 도구는 없으므로 같은 제공 모델을 사용한 사실을 밝힌다.

동작은 Red → Green → Refactor다. 환경·문법·누락 import 오류를 Red로 세지 않는다. Domain은 순수 단위, Persistence는 전체 앱 없이 실제 PostgreSQL을 쓰는 슬라이스, Service는 실제 저장소를 쓰고 테스트 트랜잭션 자동 롤백 없이 `afterEach`로 삭제한다. 제품 원자성을 위한 트랜잭션은 허용한다. Handler Mock은 Given–When–Then, HTTP는 실제 요청, API 문서·계약 일치는 CI로 검증한다.

기능 단위의 구현·로컬 검증·PR·CI·리뷰·실제 병합까지 기본 승인 범위다. 배포와 필요한 외부 계정 설정은 별도다. 권한 거절을 우회하지 않는다.

## 다음 구현의 인수 기준

1. Supabase PostgreSQL·Auth·비공개 Storage를 사용한다. 지정한 Google 계정 하나만 허용하고 설정이 없으면 접근을 허용하지 않는다.
2. 링크를 먼저 영구 저장한다. 구조화 데이터·Open Graph 수집은 분리하고 실패해도 원본 링크를 보존한다. 옵션을 보존한 중복 처리와 이미지 사본을 구현한다.
3. 위시·구매완료·메모·컬렉션과 내보내기·복원을 영구 저장에 연결한다.
4. iOS 공유 추가 전용 키는 해시로 저장하고 폐기할 수 있어야 한다. 웹 로그인 권한과 분리한다.
5. 외부 URL의 사설망·루프백·메타데이터 주소, DNS 재바인딩과 리다이렉트 우회를 차단한다. 크기·시간·리다이렉트·재시도 한도를 둔다.
6. 지원하는 위시 상품을 하루 한 번 확인한다. 같은 옵션·통화·가격 조건만 비교한다. 실패 시 이전 가격과 확인 시각을 유지하고 구매완료 시 중단한다.
7. GitHub Actions는 한국 시간 06:17·14:17·22:17에 인증된 정기 작업을 호출한다. DB 점검·미완료 수집·가격 갱신, 제한된 재시도·중복 실행 방지·실패 기록을 포함한다. 무료 한도·예약 실행 가용성을 보장하지 않는다.
8. 가격 알림·내부 상품 발견·공개 공유·주문 자동 연동은 제외한다.

## 현재 외부 연동 준비 상태

프로젝트의 `.env*` 파일과 Supabase·Google·Vercel·DATABASE_URL 환경변수는 없다. Docker CLI는 `/usr/local/bin/docker`에 있다. psql·postgres·pg_ctl·Supabase·Vercel CLI는 경로에 없다. 실제 계정·클라우드 배포·기기 검증에 필요한 순서와 값은 [인계 문서](hand-back.md)에 정리했다. 비밀 값이나 실제 상품 데이터는 공개 저장소에 넣지 않는다.

Docker는 사용하지 않는다. 공식 Supabase CLI 3.1.0 native runtime으로 `npm run test:database`가 로컬에서 실제 PostgreSQL·PostgREST·Auth를 띄워 실행된다. 이전의 "직접 연결 불가" 기록은 실행기의 macOS 임시 경로 불일치를 잘못 진단한 것이었다. CI도 같은 명령을 필수로 실행한다. 설계와 책임 경계는 `backend-implementation.md`에 있다.
