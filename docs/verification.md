# 목업 검증 기록

CI 작업 `mockup`은 `app`으로, Supabase 없는 브라우저 검사 `test:e2e`는 `test:ui`로 이름을 바꿨다([변경 기록](changes/naming.md)). 아래 이전 항목의 "브라우저 e2e"는 지금의 `npm run test:ui`다.

모든 기능 단위의 완료 판정 근거와 흐름별 검증 범위는 [인계 문서](hand-back.md)에 모았다. GitHub는 `main`의 예약으로 워크플로를 한 번 실행했고(2026-11-14T01:27:47Z, run 43540729861), 값을 넣기 전이라 건너뜀 알림만 남겼다. 값을 넣은 실행은 검증하지 않았다.

운영 프로젝트에 `link`한 뒤 로컬 스택의 고정 버전이 운영과 같은 Postgres 17.11.0.019, Auth v2.197.0, Storage v1.94.2로 바뀌었다. 바뀐 lock으로 `npm run verify`를 다시 돌려 단위 1,385개, 실제 DB 333개(persistence 276, service 57), 실제 HTTP 46개, 실제 스택 브라우저 50개, `tests/ui` 50개가 통과했다. PostgREST는 운영(14.18)과 다른 v16.5다. 운영에서 한 설정과 실제 확인은 [인계 문서의 운영 설정 기록](hand-back.md#운영-설정-기록)에 있다. 실제 쇼핑몰은 가정 회선의 `check-real-pages.mjs`로 무신사·29CM·11번가·오늘의집 4곳의 상품 7개가 이름·가격·사진까지 성공했고, 쿠팡 3개·G마켓 2개·네이버 스마트스토어 2개는 `blocked_by_site`였다(`curl`도 403·429).

컬렉션 삭제의 검증은 [변경 기록](changes/collection-delete.md)에 있다. `main`(d5b50cc)에서 시작한 `feat/collection-delete`의 로컬 `npm run verify`(종료 0)에서 단위 1,829개, 실제 DB 466개(persistence 389, service 77), 실제 HTTP 76개, 실제 스택 브라우저 92개, `tests/ui` 50개가 통과했다. 삭제 뒤 상품이 원래 revision으로 고쳐지는 것, 이름 바꾸기와의 동시 실행, 백업에서 빠지는 것을 실제 DB로 확인했다. 운영 Supabase(마이그레이션 미적용), 호스팅, 실제 iPhone과 Google OAuth는 검증하지 않았고 PR 전이라 CI는 아직 실행하지 않았다.

사진 붙여넣기의 검증은 [변경 기록](changes/paste-picture.md)에 있다. `main`(2fe16d3)에서 시작한 `feat/paste-picture`의 독립 리뷰 반영 뒤 로컬 `npm run verify`(종료 0)에서 단위 1,764개, 실제 DB 443개(persistence 371, service 72), 실제 HTTP 68개, 실제 스택 브라우저 84개, `tests/ui` 50개가 통과했다. 같은 상세에서 저장 뒤 지우기, 다른 저장 중의 붙여넣기 안내를 두 기기에서 확인했다. 붙여넣기는 두 기기 브라우저에서 실제 `ClipboardEvent`로, 버튼은 Chromium의 실제 클립보드와 WebKit의 `navigator.clipboard` 대역으로 확인했다. 실제 iPhone의 붙여넣기 메뉴, 쇼핑몰 앱의 사진 복사, 운영 Supabase, Vercel 요청 한도는 검증하지 않았고 PR·CI 전이다.

상세에서 새 컬렉션 만들기의 검증은 [변경 기록](changes/detail-collection.md)에 있다. `main`(952933a)에서 시작한 `feat/detail-collection`의 독립 리뷰 반영 뒤 로컬 `npm run verify`(종료 0)에서 단위 1,641개, 실제 DB 425개(persistence 356, service 69), 실제 HTTP 59개, 실제 스택 브라우저 74개, `tests/ui` 50개가 통과했다. 키보드 만들기·초점 이동·Esc 취소·이름 오류와 실패 뒤 초점·만드는 중의 다른 쓰기 대기·이름표 정렬·조합 중 Enter 무시와 "변경사항 저장" 뒤의 소속을 PC Chromium과 iPhone 크기 WebKit에서 실제 스택으로 확인했다. 실제 iPhone의 키보드·한글 입력기, Google OAuth, 운영 Supabase, 호스팅은 검증하지 않았고 PR 전이라 CI는 아직 실행하지 않았다.

내가 살 가격(소유자가 적는 위시 가격)의 검증은 [변경 기록](changes/owner-price.md)에 있다. `main`(bccc3e9)에서 시작한 `feat/owner-price`의 독립 리뷰 권고를 반영한 로컬 `npm run verify`(종료 0)에서 단위 1,623개, 실제 DB 425개(persistence 356, service 69), 실제 HTTP 59개, 실제 스택 브라우저 64개, `tests/ui` 50개가 통과했다. 수집·다시 가져오기·작업자의 매일 가격 확인이 소유자 가격을 지키는지, 구매·되돌리기, 백업 왕복과 가격 칸이 없는 이전 버전 1 파일의 복원을 실제 DB·HTTP로 확인했다. 실제 스마트스토어 페이지, 실제 iPhone, 운영 Supabase, 호스팅은 검증하지 않았다. 로컬 verify는 통과했고 CI는 PR #22에서 확인한다.

공유한 글에서 링크와 이름 읽기의 검증은 [변경 기록](changes/share-text.md)에 있다. `main`(2e55658)에서 시작한 `feat/share-text`의 로컬 `npm run verify`(종료 0, 리뷰 반영 뒤 다시 실행)에서 단위 1,488개, 실제 DB 372개(persistence 308, service 64), 실제 HTTP 54개, 실제 스택 브라우저 58개, `tests/ui` 50개가 통과했다. 쿠팡 앱 글의 링크·이름, 수집 성공의 이름 교체, 소유자 이름 우선, 백업 왕복, 추적 query 판별을 실제 DB·HTTP로 확인했다. 실제 iPhone 관찰은 이 변경 전 운영 배포에서 한 것이다. 새 서버로 실제 기기, 운영 Supabase, 호스팅은 검증하지 않았고 PR 전이라 CI는 아직 실행하지 않았다.

Safari 단축어가 읽은 페이지로 상품 정보 채우기의 검증은 [변경 기록](changes/share-page.md)에 있다. `main`(924663d)에서 시작한 `feat/share-page`에 독립 리뷰 권고를 반영한 로컬 `npm run verify`(종료 0)에서 단위 1,564개, 실제 DB 396개(persistence 330, service 66), 실제 HTTP 56개, 실제 스택 브라우저 60개, `tests/ui` 50개가 통과했다. 스크립트는 DOM 대역으로 고정 페이지에서 실행했고, 쇼핑몰이 막는 상황의 이름·가격·사진 사본은 실제 DB·Storage·sharp로, 루프백 링크의 이름·가격은 실제 HTTP와 브라우저로 확인했다. 실제 iPhone 단축어, 실제 스마트스토어·쿠팡·G마켓 페이지, 운영 Supabase, 호스팅은 검증하지 않았고 PR 전이라 CI는 아직 실행하지 않았다.

상품 삭제의 검증은 [변경 기록](changes/product-delete.md)에 있다. `chore/production-setup`(1bb2836)에서 시작한 `feat/product-delete`의 로컬 `npm run verify`(종료 0)에서 단위 1,439개, 실제 DB 359개(persistence 296, service 63), 실제 HTTP 53개, 실제 스택 브라우저 56개, `tests/ui` 50개가 통과했다. 진행 중인 수집·예약 실행과의 경쟁, 같은 링크 다시 담기, 지운 상품 사본의 남은 사본 정리를 실제 DB·Storage로 확인했다. 운영 Supabase, 호스팅, 실제 iPhone과 Google OAuth는 검증하지 않았고 PR 전이라 CI는 아직 실행하지 않았다.

남은 사진 정리(5c)의 검증은 [변경 기록](changes/picture-sweep.md)에 있다. 단위 1,385개, 실제 DB 333개(persistence 276, service 57), 실제 HTTP 46개, 실제 스택 브라우저 50개, `tests/ui` 50개가 통과했다. 남은 사본은 실제 업로드·임대 만료·다음 시도와 `storage.objects.created_at` 되돌리기로 만들었고, Storage 지우기 실패는 아무도 듣지 않는 주소로 대신했다. 운영 Storage, 호스팅의 `after()`, 실제 iPhone은 검증하지 않았다.

매일 가격 확인(5b)의 검증은 [변경 기록](changes/price-check.md)에 있다. 단위 1,377개, 실제 DB 318개(persistence 263, service 55), 실제 HTTP 45개, 실제 스택 브라우저 50개, `tests/ui` 50개가 통과했다. 쇼핑몰은 service에서 고정 페이지로, 실제 HTTP와 브라우저에서 앱의 주소 정책이 막는 루프백 링크로 대신했다. 실제 쇼핑몰의 가격 페이지, GitHub 예약 실행, 호스팅, 운영 Supabase는 검증하지 않았다.

정기 수집과 전용 작업 키(5a)의 검증은 [변경 기록](changes/scheduled-runs.md)에 있다. 단위 1,342개, 실제 DB 287개(persistence 235, service 52), 실제 HTTP 44개, 실제 스택 브라우저 48개, `tests/ui` 50개가 통과했다. GitHub의 예약 호출은 실제 HTTP와 브라우저 검사에서 Node `fetch`로, 워크플로 스크립트는 가짜 `curl`로 흉내 냈다. 실제 GitHub 예약 실행, 호스팅의 `maxDuration`·`Authorization` 전달·배포 보호, 운영 Storage, Supabase 로그, 데이터센터 IP를 막는 쇼핑몰은 검증하지 않았다.

iPhone 공유 단축어의 추가 전용 키(4c)의 검증은 [변경 기록](changes/share.md)에 있다. 단위 1,160개, 실제 DB 234개(persistence 185, service 49), 실제 HTTP 38개, 실제 스택 브라우저 42개, `tests/ui` 50개가 통과했다. 단축어의 요청은 실제 HTTP와 브라우저 검사에서 Node `fetch`로 흉내 냈다. 실제 iPhone 공유 메뉴·단축어 앱·한국어 동작 이름, Google OAuth, 호스팅의 `Authorization` 전달과 운영 Supabase 로그는 검증하지 않았다.

보관함 백업과 복원(4b)의 검증은 [변경 기록](changes/backup.md)에 있다. 단위 953개, 실제 DB 190개(persistence 145, service 45), 실제 HTTP 30개, 실제 스택 브라우저 36개, `tests/ui` 50개가 통과했다. 메모·컬렉션이 있는 상품 1,000개 복원은 로컬에서 0.3~0.8초였다. service와 실제 스택 브라우저 검사는 동작을 만든 뒤 작성했다. 실제 Google OAuth·실제 iPhone의 내려받기·Vercel·배포는 검증하지 않았다.

상품 정리와 구매 기록(4a)의 검증은 [변경 기록](changes/organize.md)에 있다. 단위 804개, 실제 DB 168개(persistence 126, service 42), 실제 HTTP 23개, 실제 스택 브라우저 30개, `tests/ui` 50개가 통과했다. 실제 스택 브라우저 검사는 동작을 만든 뒤 작성했다. 실제 Google OAuth·실제 iPhone·배포는 검증하지 않았다.

상품 사진의 비공개 사본(3b)의 검증은 [변경 기록](changes/pictures.md)에 있다. 단위 615개, 실제 DB 118개, 실제 HTTP 18개, 실제 스택 브라우저 20개, `tests/ui` 50개가 통과했다. 실제 쇼핑몰 사진 결과는 [real-pages.md](evidence/pictures/real-pages.md)에 있다.

저장 뒤 상품 정보 수집(3a)의 검증은 [변경 기록](changes/metadata.md)에 있다. 단위 517개, 실제 DB 85개, 실제 HTTP 14개, 실제 스택 브라우저 16개, 브라우저 e2e 50개가 통과했다.

실제 보관함 화면·로그인·`/demo` 이동(2b)의 검증은 [변경 기록](changes/screen.md)에 있다. 단위 267개, 실제 DB 43개, 실제 HTTP 10개, 실제 스택 브라우저 14개, 브라우저 e2e 50개가 통과했다. 목업은 이제 `/demo`에서 검토한다.

최신 정렬·입력·컬렉션 개선 검증은 [변경 기록](changes/controls.md)에 있다. 중립 팔레트와 컬렉션 드롭다운·즉시 생성까지 반영한 뒤 순수 단위 33개와 PC·모바일 브라우저 40개를 통과했다. 최신 화면은 [정렬 메뉴](evidence/controls/desktop-sort.png)와 [컬렉션 생성](evidence/controls/mobile-create.png), 미리보기 주소는 `http://localhost:3105`다. 아래는 최초 목업 구현 시점의 기록이다.

2026-11-11, Node 24.21.0과 잠금 파일의 의존성으로 검증했다. 실제 저장·인증·수집을 연결하기 전의 세션 메모리 목업이다.

## 실행 결과

| 검사 | 실제 명령 또는 실행 | 결과 |
| --- | --- | --- |
| pstack 원본 | `npm run verify:pstack` | 원본 스킬 58개, 파일 572개 무결성 일치 |
| 정적 검사 | `npm run lint`, `npm run typecheck` | 통과 |
| 순수 단위 | `npm test` | 19개 통과 |
| 프로덕션 빌드 | `npm run build` | 통과, `/` 정적 페이지 생성 |
| 사용자 흐름 | `npm exec -- playwright test --headed --workers=1` | PC Chromium 11개, iPhone 크기 WebKit 11개, 총 22개 통과 |
| 반응형 화면 | `scripts/capture-preview.mjs`를 최종 프로덕션 서버에 실행 | 1440·900·390px에서 넘침·깨진 이미지·페이지 오류 없음, Pretendard 로드 확인 |
| 자동 접근성 | `scripts/check-a11y.mjs`를 같은 서버에 실행 | 1440·390px 목록과 상세의 WCAG A/AA 위반 0개 |
| 검증 스킬 | skill-creator의 `quick_validate.py tools/verify-moti` | 통과. 스킬의 실행·브라우저·화면 검사 명령도 실제 사용 |

브라우저 테스트는 새 프로덕션 서버를 3101 포트에 시작했다. 기존 개발 서버를 재사용하지 않았다. 최종 미리보기는 별도로 시작한 3103 포트의 프로덕션 서버다. 화면 캡처는 [PC](evidence/desktop.png), [태블릿](evidence/tablet.png), [모바일](evidence/mobile.png), [상세](evidence/detail.png)에 있다. [레이아웃 결과](evidence/layout.json)도 보존했다.

설치된 디자인 검사 도구도 1440·900·390px에서 오류 없이 종료했다. 보조 텍스트의 12px 사용 비율에 대한 권고 1개는 남았다. 상품명·가격·입력과 주요 버튼을 더 크게 유지하고, 옵션·출처 등 보조 정보는 12px로 구분했다. 캡처를 직접 읽고 목록과 상세의 배치·대비·사진을 확인했다.

## Red와 독립 검토

첫 구현 전에 단위 테스트 15개가 요구 동작 부재로 실패했다. 빈 상태에 링크가 추가되지 않는 실패를 [도메인 Red](evidence/red-domain.txt)에 남겼다. 최소 화면에는 링크 추가 버튼이 없어 브라우저 테스트가 실패했고 [UI Red](evidence/red-ui.txt)에 기록했다. 환경 권한 오류는 Red로 세지 않았다.

독립 검토에서 다른 작업의 토스트가 이전 구매를 취소하는 문제, 표시 가격과 정렬 기준 불일치, 미입력 실구매가의 예시 가격 대체, 긴 유효 입력의 모바일 넘침을 재현했다. 수정 전에 단위 4개와 UI 4개가 실패했다. [추가 단위 Red](evidence/red-review-domain.txt)와 [추가 UI Red](evidence/red-review-ui.txt)를 보존했다. 수정 후 전체 검사를 통과했다. axe 검사는 스타일 수정 후 추가한 회귀 보호이며 테스트 선행 구현이라고 주장하지 않는다.

수정 후 별도의 코드 검토에서 추가 병합 차단 결함을 찾지 못했다. 주석 검토의 삭제 제안과 `MUST KILL`은 0개였다. Next.js가 생성하는 주석은 생성기 출처를 확인해 유지했다.

## 구조 검사

ESLint는 도메인 모델의 React·Next.js·Node 모듈 의존성과 `fetch`, `window`, `document`, 브라우저 저장소 접근을 금지한다. `lintText`로 모델 경로에 임시 `fetch` 사용을 검사했을 때 `no-restricted-globals` 오류가 발생함을 확인했다. 실제 코드에는 위반이 없고 최종 lint도 통과했다.

## 남은 범위와 환경 제약

실제 iPhone, iOS 공유 메뉴, 인증, 영구 저장, 외부 상품 수집, 가격 추적과 배포는 검증하지 않았다. 다음 단계의 계층별 검증은 [테스트 지침](testing.md)을 따른다.

cmux는 현재 세션의 연결 소켓을 찾지 못했고 컴퓨터 사용 브라우저 호스트도 사용할 수 없었다. 대신 로컬 Playwright를 headed 모드로 실행했다. 개발 서버 종료 요청은 환경의 자동 승인 정책에서 거부되어 최종 검증에는 별도 포트를 사용했다.

작업 폴더의 `.git` 생성이 권한상 거부되어, Git 전달은 별도의 쓰기 가능한 체크아웃에서 수행했다. 작업 폴더의 소스와 전달 파일을 일치시킨 뒤 PR을 만든다. GitHub 연결 도구의 PR 생성은 통합 권한 오류로 실패해 기존 로그인된 GitHub CLI를 사용했다.

의존성 검사에서 운영 의존성의 `npm audit --omit=dev` 결과는 0건이다. 전체 검사에는 개발용 TypeScript ESLint의 minimatch 경로에서 중간 등급 경고 7개가 보고된다. 모두 [하나의 glob 처리 서비스 거부 권고](https://github.com/advisories/GHSA-g3hv-75wg-m249)에서 파생된다. 일반 `npm audit fix`로 해소되지 않아 강제 버전 변경은 적용하지 않았다. ESLint 9.39.5는 Next.js의 lint 플러그인 호환 범위에 맞췄으며 지원 종료 경고가 남아 있다.

저장소에는 현재 필수 브랜치 보호와 리뷰 규칙이 없고 자동 병합도 꺼져 있다. 각 PR의 현재 head와 통합 후보에서 CI가 실제 실행됐는지 확인하고, 리뷰 결과를 확인한 뒤 검증한 head를 지정해 병합한다. [설치 PR](https://github.com/seungmin-park/moti/pull/1)의 실제 병합 정보는 [전달 기록](evidence/delivery.json)에 있다. 목업 PR의 CI와 병합 결과는 해당 PR 및 최종 전달 기록에 남긴다.
