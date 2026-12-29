# MemoDesk 변경 · 피드백 · 의사결정 로그 (CHANGELOG)

이 문서는 MemoDesk 개발 과정에서 사용자가 요청한 기능, UI/UX 피드백, 아키텍처 의사결정 및 실제 수정 내역을 최신순(역순)으로 기록합니다.

---

## v0.4.15 · 통합 릴리스

- 공개 버전 v0.4.12 이후의 로컬 변경을 통합한다. v0.4.13의 Obsidian 출처 표시·줄바꿈 변환·최초 1분 대기와 v0.4.14의 설정 변경·재시작 시 대기 복구를 포함한다.

- GitHub API의 비인증 요청 한도 초과로 업데이트 확인이 실패하던 문제를 수정했다. Android에서 공개 `latest.json`을 직접 읽고 해당 버전의 공식 APK 주소를 사용한다.

## 2026-12-25

### [v0.4.14] 첫 자동 전송을 기다리던 메모가 빠지는 문제 수정

- **설정 변경**: 첫 전송을 기다리는 1분 사이에 "전체"를 작업공간 선택으로 바꾸거나 볼트 경로를 고치면, 설정이 덜 끝난 순간에 메모가 대기 목록에서 빠졌다. 이제 잠시 대상에서 벗어난 메모는 계속 기다린다. 앱을 다시 켤 때도 대상이 아니면 그때 뺀다. 자동 내보내기를 끄면 지금처럼 바로 취소한다.
- **전송 실패**: 보내기 전에 대기 목록에서 먼저 지워, 첫 전송이 실패하면 다시 시도하지 않았다. 이제 전송이 끝난 뒤에 지우고, 실패하거나 취소된 메모는 앱을 다시 켜거나 설정을 바꿀 때 다시 보낸다.
- **한계**: 굵게, 기울임, 취소선 안의 맨 앞이나 맨 끝에서 줄을 바꾸면 노트에 `**` 같은 기호가 그대로 보일 수 있다. 글자는 빠지지 않는다.
- **배포**: Windows 로컬 빌드만 만들었다. 공개 릴리스는 아직 v0.4.12다.

### [v0.4.13] Obsidian 노트에 출처를 남기고 첫 자동 전송을 늦춤

- **출처**: 내보낸 노트의 속성에 `origin: "memodesk:<메모 ID>"`를 넣어 어느 메모에서 왔는지 확인할 수 있게 했다. 개별 Markdown과 ZIP에도 들어간다. 앱이 파일을 찾고 보호하는 기준은 지금처럼 기기에 저장된 내보내기 기록이다.
- **줄바꿈**: 편집기 저장 형식인 `<br>`, `<p></p>`, `&#32;`가 노트에 그대로 보이던 문제를 고쳤다. 내보낼 때만 실제 줄바꿈으로 바꾸며, 메모 저장 형식은 그대로다. 코드, 글자 그대로 쓴 `<br>`, 표, 제목과 서식 안의 연속 줄바꿈은 바꾸지 않는다.
- **첫 자동 전송**: 쓰는 도중에 잠시 멈추면 쓰다 만 첫 줄이 파일 이름으로 굳던 문제를 줄였다. 새 메모는 마지막 변경 후 1분이 지나야 처음 보낸다. 기다리는 동안 앱을 닫아도 다시 켜면 대기를 이어 가고, 자동 내보내기를 끄면 취소한다. 이미 보낸 메모의 갱신과 직접 내보내기는 늦추지 않는다.
- **영향**: 기존 노트는 메모를 다음에 내보낼 때 새 형식으로 갱신된다. Obsidian에서 고친 노트는 지금처럼 덮어쓰지 않는다.
- **한계**: 한 번 정해진 파일 이름은 이후 제목을 바꿔도 바뀌지 않는다. 첫 전송을 기다리는 메모가 있을 때 작업공간을 다시 고르거나 볼트 경로를 고쳐 잠시라도 대상에서 빠지면, 또는 첫 전송이 실패하면 대기 목록에서 사라진다. 그 메모는 다시 고치거나 직접 내보내야 전송된다.
- **배포**: Windows 로컬 빌드만 만들었다. 공개 릴리스는 아직 v0.4.12다.

## 2026-12-24

### [v0.4.12] 빈 목록에서 Backspace를 연속으로 누를 때 윗줄로 이동

- 빈 목록 항목에서 Backspace를 누르면 기호를 지우고, 한 번 더 누르면 빈 줄을 지워 윗줄 끝으로 이동한다. 이때 `- `가 다시 나타나거나 빈 줄이 목록에 다시 들어가는 문제를 수정했다.

## 2026-12-23

### [v0.4.11] 계정 전환 중 Obsidian 내보내기 분리

- **증상**: Obsidian 내보내기가 끝나기 전에 계정을 바꾸면 이전 계정의 파일 기록이 새 계정에 저장됐다. 새 계정에서 ID가 같은 메모(기본 메모 등)를 내보내면 이전 계정의 파일을 덮어쓸 수 있었다.
- **원인**: v0.4.10은 내보내기 기록을 계정별로 나눴지만, 계정을 바꿀 때 진행 중인 내보내기를 기다리지 않았다.
- **수정**: 진행 중인 내보내기는 이전 계정의 기록으로 마친 뒤 계정을 바꾸고, 대기 중인 내보내기와 오늘 작성분의 남은 파일은 취소하고 알린다. 이전 계정의 파일 충돌 창도 닫아, 새 계정에서 강제 덮어쓰기를 누를 수 없게 했다.
- **한계**: 이미 새 계정에 저장된 이전 계정의 기록은 구분할 방법이 없어 자동으로 고치지 않는다.
- **릴리스**: Android `versionCode 21`. DB 형식은 v0.4.10과 같다. 외부 검수에서 발견했다.

### [v0.4.10] 계정 전환과 동기화 중 편집의 데이터 손실 수정

- **계정 전환**: 로그아웃 후 다른 계정으로 로그인하면 이전 계정의 메모가 새 계정에 올라가거나 로컬에서 지워지던 문제를 고쳤다. 로컬 데이터를 로그인한 계정에 묶고, 다른 계정으로 바꾸면 메모·공간·프리셋·설정·Outbox·동기화 기록을 한 트랜잭션으로 보관·교체한다. 이전 계정으로 돌아오면 복원한다.
- **동기화 중 편집**: 원격 내용을 받거나 적용하는 동안 입력한 내용이 충돌 안내 없이 원격본으로 덮이던 문제를 고쳤다. 로컬 상태는 원격을 받은 뒤에 읽고, 적용 직전에 메모와 Outbox가 그대로인지 같은 트랜잭션에서 확인한다. 메모 저장과 Outbox 기록도 한 트랜잭션으로 묶었다.
- **설정**: 오프라인에서 바꾼 테마가 로그인할 때 원격 설정으로 되돌아가던 문제를 고쳤다.
- **첫 로그인 동기화**: 새 기기에서 로그인 전에 테마나 프리셋만 바꾸면 기존 계정의 첫 동기화가 끝나지 않을 수 있던 문제를 막았다. 바꾼 테마와 프리셋은 유지해 올린다.
- **여러 탭**: 웹에서 한 탭이 계정을 바꾸면 이전 계정 화면이 남은 다른 탭의 저장을 막고 새로고침한다.
- **Obsidian**: 내보내기 기록도 계정별로 보관한다. 계정마다 ID가 같은 기본 메모가 이전 계정이 내보낸 노트를 덮지 않는다.
- **DB**: Dexie v5에서 `accountState`, `accountArchives` 테이블을 추가한다. 기존 데이터는 바꾸지 않는다. v5로 올라간 DB는 v0.4.9 이하에서 열리지 않으므로 이전 버전으로 되돌리기 전에 백업 JSON을 내보낸다.
- **한계**: 로그아웃한 상태로 업데이트한 기기는 기존 메모가 어느 계정 것인지 알 수 없어 처음 로그인하는 계정에 묶는다.

## 2026-12-21

### [v0.4.9] 편집기 기본 동작과 배포 후 캐시 정리

- 앞뒤 공백과 문자 그대로 쓴 HTML 엔티티를 보존하고 공백이 포함된 굵게·기울임·취소선의 Markdown 변환을 보완했다. 인라인 코드와 코드 블록은 본문보다 긴 백틱 구분자를 쓴다.
- 글머리·번호 목록의 첫 항목에서 Tab으로 편집기 포커스가 빠지지 않게 했다. 일반 문단의 탭 이동과 기존 체크리스트 정책은 유지한다.
- MarkText, Tiptap, ProseMirror, TOAST UI Editor의 편집 테스트를 참고해 목록, 키보드, 클립보드, 한글 조합, 저장·재로드 검사를 추가했다. 외부 코드나 패키지는 추가하지 않았다.
- 공개 릴리스 검증을 `npm run release:verify`로 통합했다. 보관 파일과 GitHub 자산, 업데이트 정보, 원격 커밋 대조가 끝나면 Rust 빌드 캐시를 정리한다. 초안과 검증 실패 시에는 캐시를 유지한다.

### [v0.4.8] 목록을 벗어난 문단의 들여쓰기·저장 구조 보완
- **목록 경계 Backspace**: 글머리·번호·체크리스트의 빈 항목 시작에서 Backspace를 누르면 이전 항목에 합치는 대신 한 단계 내어쓴다. 글이 있는 항목·후속 문단은 Shift+Tab으로 앞 글머리를 유지하며 한 단계 내어쓴다. 일반 Backspace는 문단 병합·삭제를 유지해 목록 안팎으로 반복 이동하지 않게 한다. 선택 영역 삭제·일반 문자 삭제·Shift+Enter·IME 조합과 입력 규칙 되돌리기는 기존 처리를 유지한다.
- **목록 저장 보존**: 목록 내부의 문단 사이 빈 줄과 빈 문단, 중첩 목록 전후의 블록 순서를 보존한다. 두 자리 이상 번호 목록은 실제 번호 표식 폭에 맞게 후속 블록을 들여써, 보드 전환·새로고침 때 문단이 합쳐지거나 목록 밖으로 이탈하지 않도록 한다.
- **보드 전환 저장 장벽**: 열린 메모의 대기 저장을 완료한 뒤 모드·Outbox를 원자적으로 저장하고 새 보드를 표시한다. 메모·보드 저장 실패 시 현재 화면과 편집 내용을 유지하며 오류를 알린다. 전환 직후 새로고침에서 마지막 입력이 잘리는 경합을 방지한다.
- **배포 기준**: 단위·통합 98개, Edge UI 51개와 Rust 5개 및 Windows·Android·macOS 빌드를 검증한 뒤 게시한다. 배포 검증 실패 시 기존 v0.4.7을 유지한다.
- **범위·호환**: 공통 편집기·Markdown 변환·보드 전환 저장 경로에 한정하며 DB·동기화 스키마는 변경하지 않는다. 이미 하나의 문단·강제 줄바꿈으로 저장된 내용에서 사용자의 목록 해제 의도를 추측해 자동 재배치하지 않는다.

## 2026-12-17

### [v0.4.7] 보드 전환 줄바꿈 보존·자유 크기 이동 저항
- **줄바꿈 손실 수정**: 편집기→Markdown 변환에서 빈 문단 제거·연속 줄바꿈 축약·끝부분 공백 절삭을 제거했다. 빈 문단과 Shift+Enter는 GFM에서 허용하는 `<p></p>`·`<br>`로 보존해 앞·뒤·연속 줄바꿈과 코드 안 빈 줄을 분할/자유 크기 전환·새로고침 후에도 유지한다. 미리보기·검색·완료 접기 라벨·태그 추천·자동 높이 계산은 이 표기를 줄바꿈으로 읽으며 코드 안 문자 표기와 기존 빈 메모 정리 규칙을 지킨다.
- **접촉 저항**: 메모를 가까이 붙일 때는 끌던 카드가 경계에 머물고 주변 메모는 유지한다. 포인터가 경계를 24px 넘게 밀면 밀기가 시작되며 같은 드래그 안에서는 밀기 상태를 유지해 경계에서 튀는 현상을 줄인다. 기존 8px 스냅·Alt 정밀 이동·겹침 방지·취소 시 배치 복원을 유지한다.
- **좁은 화면**: 화면 맞춤으로 임시 이동한 메모를 기준으로도 접촉 저항을 적용한다. 손대지 않은 메모의 선호 배치는 임시 화면 좌표로 덮어쓰지 않는다.
- **입력 안내**: 자유 크기 카드·확대 화면의 제목과 태그 입력에 키보드 포커스 표시를 보완했다.
- **호환·복구**: DB·동기화 스키마 변경 없이 Markdown 문자열 안에서 줄바꿈을 보존한다. 이번 수정은 이미 유실되어 저장된 빈 줄을 추측해서 복구하지 않는다. 배포 검증 실패 시 게시하지 않고 v0.4.6을 유지한다.

## 2026-12-09

### [v0.4.6] macOS 지원·빌드 파이프라인
- **README 후속 반영**: 상단 소개·macOS 지원 배지·Mac DMG 다운로드 버튼·용량 요약·Mac 로컬/CI 빌드 안내·실제 CI 검증 결과를 보완했다. ad-hoc 서명·Apple 공증 미적용·실기기 UI 미검증 제한을 다운로드 버튼 가까이에도 표시한다. 앱·릴리스 버전은 v0.4.6을 유지한다.
- **Mac 배포**: Apple Silicon·Intel을 함께 지원하는 Universal 앱과 DMG를 macOS GitHub Actions에서 빌드한다. Mac App Store 등록 없이 배포하며, Apple 개발자 인증서가 제공되지 않아 ad-hoc 서명을 사용한다. Apple 공증은 적용하지 않았다.
- **운영체제 경계**: Windows WebView2 저메모리 모드는 Mac에서 숨기고 저장 요청도 차단한다. Mac은 ⌘+T로 취소선을 적용하며 브라우저 단축키는 유지한다. Obsidian 볼트 폴더 선택·메뉴 막대의 트레이 메뉴·Dock 창 재열기를 지원한다.
- **배포 보안**: CI 액션은 커밋 SHA로 고정하고 저장소 읽기 권한만 사용한다. 업데이트 개인키는 CI로 보내지 않고 내려받은 Mac 아카이브에 로컬에서 서명한다. Windows·Android도 같은 버전으로 갱신한다.
- **데이터·복구**: 메모·동기화·볼트 이력 스키마는 변경하지 않는다. 새 바이너리 실패 시 자동 게시하지 않으며 이전 v0.4.5 릴리스는 그대로 유지한다. 배포 후 문제가 확인되면 최신 릴리스 지정을 이전 버전으로 돌릴 수 있으나 Mac의 이전 정식 배포본은 없다.

### [v0.4.5] PC 앱 취소선 단축키 Ctrl+T
- **본문 전용 단축키**: PC 앱의 메모 본문에서 Ctrl+T로 취소선을 적용·해제한다. 제목·검색·다른 입력창과 웹 브라우저의 새 탭 동작은 가로채지 않는다. IME 조합·다른 보조키 조합은 무시하고, 키를 누르고 있을 때 중복 토글하지 않는다.
- **안내 일치**: PC 앱 취소선 버튼 툴팁에 Ctrl+T를 표시하고 단축키 도움말에 PC 앱 전용 범위와 웹의 버튼 사용 방법을 안내한다.
- **검증**: `npm run verify` 통과(단위·통합 84/84), Edge E2E 32/32 통과(단일 작업자), Rust 5/5 통과. PC 플래그를 모의한 DOM 입력으로 분할·자유 크기·각 확대 화면의 적용·해제·저장과 웹 미가로채기를 검증했다.

- **배포 검증·한계**: Windows NSIS 3.61 MiB·MSI 5.29 MiB의 업데이터 Ed25519 서명과 Android APK 5.56 MiB의 v2 서명·versionCode 15를 확인했다. 기존 앱 실행 중으로 실제 Windows 키 입력은 별도 프로필에서 검증하지 못했으며, 실제 Android IME·시스템 뒤로가기도 미검증이다.

### [v0.4.4] PC 취소선 버튼 누락 보완
- **범위 보완**: v0.4.3에서 모바일에만 추가했던 취소선 버튼을 PC에도 제공한다. `v0.4.4`, Android `versionCode 14`로 배포한다.
- **PC 하단 서식 도구**: 분할·자유 크기 카드와 각각의 집중 확대 화면에 취소선 버튼을 제공한다. 카드의 하단 서식 도구는 마우스를 올리지 않아도 표시하며, 폭이 좁으면 태그와 도구를 줄바꿈한다.
- **PC·모바일 공용 버튼**: 취소선 버튼을 공용 컴포넌트로 통일해 선택 영역 보존·활성 상태·편집기 준비 상태를 동일하게 처리한다.
- **검증**: `npm run verify` 통과(단위·통합 84/84), Edge E2E 29/29 통과(단일 작업자), Rust 5/5 통과. PC 네 화면에서 상시 표시·선택 유지·키보드 실행·적용·해제·저장을 검증하고, 기존 모바일 회귀도 확인했다.
- **배포 검증**: Windows NSIS 3.61 MiB·MSI 5.29 MiB의 업데이터 Ed25519 서명과 Android APK 5.56 MiB의 v2 서명·versionCode 14를 확인했다. 실제 Android 기기의 IME·시스템 뒤로가기·키보드 동작은 미검증이다.

## 2026-12-08

### [v0.4.3] 모바일 새 메모 바로 편집 · 하단 취소선
- **새 메모 편집 화면 진입**: 모바일의 기본 메모·체크리스트 FAB, 빈 목록의 새 메모, 보관함의 새 메모, 명령 팔레트에서 메모를 만들면 로컬 생성 완료 후 해당 메모의 전체화면 편집을 연다.
- **하단 취소선 도구**: 인라인·전체화면에서 공용 하단 편집 도구에 취소선 토글을 추가한다. 선택 영역을 유지하며 적용·해제하고, 커서·선택 위치에 맞춰 활성 상태를 표시한다.
- **검증**: `npm run verify` 통과(단위·통합 84/84), Edge E2E 27/27 통과. 모바일 생성 경로 5곳, 인라인·전체화면 취소선 적용·해제·저장, 320px 하단 도구 모음 표시를 확인했다.
- **릴리스 빌드**: `v0.4.3`, Android `versionCode 13`. Windows NSIS 3.61 MiB·MSI 5.29 MiB의 업데이터 Ed25519 서명, Android APK 5.56 MiB의 v2 서명을 검증했다. Rust 테스트 5/5 통과. 실제 Android 기기의 IME·시스템 뒤로가기·키보드 표시는 미검증이다.

## 2026-12-03

### [v0.4.2] 보관됨(Archive) 상태 유지 열기 · 카드 직방 보관/해제 · 실행 취소(Undo) · README v3 개편
- **`/grill-me` 설계 합의 (ADR — 메모 본체 상태와 화면 열림의 완전 분리)**:
  - **보관됨 상태 유지 열기 (`memoLifecycle.ts` · `canvasLayout.ts` · `useMemoDeskStore.ts` · `SplitTreeView.tsx` · `FreeformCanvasBoard.tsx` · `MobileM3Shell.tsx`)**: `isMemoOpenable` 도메인 헬퍼(`status !== 'trashed'`)를 도입해 `보관됨(archived)` 메모를 보드에 열거나, 편집하거나, 다른 공간으로 이동하거나, `×`로 닫아도 자동으로 보관 해제되지 않고 `보관됨` 상태를 유지하도록 변경. 빈 칸 정리·자유 보드 패킹·프리셋 적용·모바일 1열 스택 모두 열린 `보관됨` 메모를 정상 유지.
  - **카드 직방 `보관처리 / 보관 해제` + `보관됨` 배지 (`MemoTileCard.tsx` · `FreeformCanvasBoard.tsx` · `MemoActions.tsx` · `MobileM3Shell.tsx`)**: 보드에 열린 `보관됨` 메모 헤더에 `보관됨` 배지를 표시하고, PC 분할·자유 카드 호버 바(1클릭 직방)와 PC·모바일 `⋯` 메뉴에 `보관처리 / 보관 해제`를 추가.
  - **`보관처리` 실행 취소(Undo) & 사이드바 정리 (`useMemoDeskStore.ts` · `AppModals.tsx` · `SidebarForge.tsx`)**: `보관처리` 시 편집 중 로컬 저장을 안전 플러시하고(순수 빈 메모는 자동 정리), 화면에서 닫은 뒤 `실행 취소(Undo)` 토스트로 이전 상태와 분할·자유 배치를 즉시 복원. 사이드바 `보관됨` 탭에도 `열림` 배지를 표시하고 중복 `열기` 버튼을 1클릭 `보관 해제`로 교체.
- **`README.md` v3 전면 개편**: 라이트/다크 자동 전환 `capsule-render` 상단·하단 배너, 한글 `Readme Typing SVG`, 실시간 `Shields.io + Simple Icons` 배지·키워드 칩·프로젝트 1줄 메타 요약 표, `🛠️ 핵심 구현 포인트` 표, `skillicons.dev` 아이콘 독, `⚡ 더 짧은 길` 빠른 실행, PC 메모리 A/B 실측 표, `3×3` 카드형 문서 맵, Maintainer & `contrib.rocks` 섹션 통합.
- **버전·검증 범위**: `v0.4.2`, Android `versionCode 12`. `TypeScript strict` (`tsc --noEmit` & `tsc -b`) 0 errors, `ESLint` 0 warnings, `Vitest` 12개 파일 **84/84 PASS**, `Rust cargo test` **5/5 PASS**, Microsoft Edge `Playwright E2E` **24/24 PASS** (`113/113 PASS`). Windows NSIS `3.61 MiB`·MSI `5.29 MiB` Ed25519 서명 및 Android 서명 APK `5.56 MiB` (`apksigner` 검증 완료).

## 2026-12-02

### [v0.4.1] 모바일 원문 보존 · Obsidian 반복 보호 · 내보내기 안정화
- **모바일 저장 원문 보존**: 완료·목록 복귀에서 편집기 공통 원문 읽기를 사용해 접힌 완료 항목을 저장에서 누락하지 않는다. 접기는 화면에만 적용하며 완료 항목의 원래 순서를 유지한다. IME 입력 확정 대기와 저장 실패를 구분한다.
- **Markdown 접기 오분리 수정**: 코드 펜스 문자·길이를 추적하고 빈 줄 뒤 하위 목록이 있는 부모 항목을 분리하지 않는다. 편집하지 않은 원문·빈 줄·중복 항목을 보존한다.
- **Obsidian 원본 보호 유지**: 기존 동명 파일·외부 수정본·승격본의 충돌은 반복 자동 실행과 재시작 후에도 보호한다. 충돌 때 관찰한 해시를 소유권으로 채택하지 않는다. 수동 새 사본은 새 경로에 생성하고 이후 갱신 대상으로 연결하며, 강제 덮어쓰기는 명시적 선택에 한정한다.
- **볼트별 로컬 장부**: Dexie v4의 `vaultExportLedger`로 볼트·메모별 파일 경로와 데일리 링크 이력을 분리한다. v3 이력은 현재 설정 볼트로 1회 이전하되 볼트 출처를 증명할 수 없으므로 모두 미검증·보호 상태로 둔다. 기존 내보내기 파일도 최초 수동 새 사본·강제 덮어쓰기 선택 전에는 자동 갱신하지 않는다. 메모·동기화·JSON 백업 형식은 유지한다. 기존 파일은 폴더·이름 설정 변경 후에도 같은 경로를 사용한다. 외부에서 이동·삭제한 파일은 자동 재생성을 보류한다.
- **실행·실패 처리**: 자동 내보내기 OFF와 설정 변경은 예약·대기 작업을 취소한다. 실제 쓰기가 시작된 파일만 안전하게 마무리하며 이후 데일리 쓰기는 보류한다. 직렬 큐·실행 직전 조건 확인으로 경합을 줄인다. 생성·갱신·최신·보호·실패·부분 성공을 기존 설정창에 표시하고 실패한 단계만 재시도한다. 장부를 읽지 못하면 메모는 계속 열고 파일 쓰기를 보류한다.
- **파일 저장·가독성**: Rust 저장은 임시 파일 동기화 후 rename으로 교체한다. 소유권 없는 동일 내용 파일도 자동 승인하지 않는다. 다크 테마의 선택된 파일명·공간 버튼은 전경 짝 토큰을 사용한다.
- **버전·검증 범위**: `v0.4.1`, Android `versionCode 11`. TypeScript·ESLint·Vite 통과, Vitest 12개 파일 82/82, Edge E2E 23/23, Rust 5/5 통과. Windows NSIS 3.60 MiB·MSI 5.29 MiB의 업데이터 Ed25519 서명과 Android APK 5.56 MiB의 v2 서명을 검증했다. 실제 Android IME·시스템 뒤로가기는 연결 기기가 없어 미검증이다.
- **마이그레이션·복구 경계**: v4는 기존 메모 테이블을 변경하지 않는다. 내보내기 장부는 이 PC에만 보관하고 클라우드·JSON 백업에 넣지 않는다. v3 앱으로의 직접 다운그레이드는 지원하지 않으며 문제가 생기면 메모 DB를 삭제하지 않고 v4 호환 수정판을 사용한다. 이미 v0.4.0에서 손실된 내용의 자동 복구는 포함하지 않는다.

## 2026-12-01

### [v0.4.0] 상단 고정(Pin) · 체크리스트 완료 하단 접기 · 색상/태그 복합 필터 · Obsidian 볼트 연동 & Markdown/ZIP Export
- **경량 생산성 3종 (PC · 웹 · Android 공통)**:
  - **상단 고정 (Pin)** (`types.ts` · `memoLifecycle.ts` · `SidebarForge.tsx` · `MobileM3Shell.tsx` · `MemoTileCard.tsx` · `FreeformCanvasBoard.tsx`): `Memo.pinned` 선택 필드를 추가해 보관함과 모바일 목록 최상단 `고정됨` 섹션에 중요 메모를 분리 표시하고 클라우드 동기화에 포함.
  - **체크리스트 완료 항목 하단 접기** (`checklistUtils.ts` · `MemoChecklistBody.tsx` · `DesktopShell.tsx`): 체크 완료된 최상위 항목(`- [x]`)을 본문 아래 `완료됨 (N)` 접이식 영역으로 자동 정리(코드 블록·하위 트리 포함 항목 보호, 1클릭 완료 해제/삭제, 스타일 팝오버 토글 지원).
  - **보관함 색상 · 태그 복합 필터** (`memoLifecycle.ts` · `SidebarForge.tsx` · `MobileM3Shell.tsx`): 검색어 + 탭 + 색상 점 + 태그 칩 교집합 필터 및 1클릭 초기화 제공.
- **Obsidian 볼트 단방향/증분 연동 & 범용 Markdown/ZIP Export** (`obsidianExport.ts` · `obsidian_bridge.rs` · `vaultExportAdapter.ts` · `ObsidianSettingsModal.tsx` · `MemoActions.tsx`):
  - **PC 직접 볼트 쓰기 (기기 로컬 설정, 클라우드 미동기화)**: 사용자가 선택한 로컬 볼트 폴더(`targetSubfolder`, 기본 `01.Fleeting`)에 Obsidian 위키링크 호환 파일명(`{YYYY-MM-DD} {title}` · `{YYMMDD} {title}` · `{title}`)과 `type: seed` YAML 프론트매터 `.md` 파일을 단방향/증분 내보내기.
  - **해시 기반 안전 덮어쓰기 보호 & 보안 경계**: Rust `obsidian_bridge.rs`가 볼트 외부 경로 탈출(Path Traversal·심볼릭 링크)을 원천 차단하고, SHA-256 비교로 Obsidian에서 수정·승격(`type: note`)된 파일은 자동 덮어쓰기를 중단(수동 시 `새 사본으로 내보내기` / `강제 덮어쓰기` 선택).
  - **조건부 자동 + 수동 1클릭 + 기존 데일리 노트 링크**: 지정 작업공간·태그 매칭 메모(Android 작성 후 Firebase 수신분 포함)는 자동 내보내기하고, 생성일 데일리 노트가 이미 존재할 때만 `## 오늘의 씨앗` 아래에 `[[링크]]`를 1회 추가(`- [[]]` 치환, 타 섹션 무변경). `obsidian://open` 원클릭 열기 지원.
  - **범용 Export (PC · 웹 · Android 공통)**: 개별 `Markdown (.md)` 다운로드/공유 시트 + 외부 의존성 0개 순수 TS UTF-8 PKZIP으로 `오늘분/전체 활성 메모 .md ZIP` 내보내기 지원.
- **검증 & 버전 범프**:
  - `v0.3.1` → `v0.4.0` (`android versionCode 10`, Dexie v3 로컬 전용 `exportLedger` 테이블 추가).
  - `npm run verify`(TypeScript strict 0 errors · ESLint 0 warnings · Vitest 11개 파일 69/69 PASS · Vite Build), Rust `cargo test` 4/4 PASS (경고 0건), Playwright E2E 20/20 PASS, Windows 서명 설치 파일(NSIS `3.60 MiB` · MSI `5.28 MiB` + Ed25519 `.sig`), Android 서명 APK(`5.56 MiB`, `versionCode 10`, `apksigner` 검증 완료).

### [v0.3.1] 자유 보드 상시 겹침 방지 · 자동 정리 복원 · 공간 탭 정리 · 계층 문서 정합화
- **자유 크기 보드 상시 겹침 방지 & `자동 정리` 복원 (`canvasLayout.ts` · `useMemoDeskStore.ts` · `FreeformCanvasBoard.tsx` · `DesktopShell.tsx`)**:
  - 새 메모 생성·열기·드롭·드래그 이동·크기 조절·내용 높이 맞춤 등 모든 조작에서 카드가 서로 겹치지 않도록 자동 비켜나기(`resolveCanvasOverlaps` 우선 앵커 및 2D 빈 자리 배치) 적용. 드래그/리사이즈 중에는 시작 스냅샷 기준으로 지나친 이웃 카드가 원래 자리로 복귀하며, 취소(`pointercancel`)나 공간 탭 드롭 이동 시 기존 공간 배치를 정확히 복원.
  - 기본 정리 버튼을 `겹침 해소`에서 **`자동 정리`**(`packCanvasPreservingSizes`)로 복원해 각 메모의 커스텀 가로·세로 크기를 유지하면서 빈틈없이 2D 정렬하고 직전 배치를 1회 되돌릴 수 있게 개선.
- **작업공간 탭 미트볼(`⋯`) 정리 (`WorkspaceTab.tsx` · `primitives.tsx` · `HelpSettingsModal.tsx`)**:
  - PC 상단 바에서 탭마다 공간을 차지하던 `⋯` 버튼을 제거하고 **탭 우클릭**(`PopoverAnchor`) 및 키보드 `ContextMenu`/`Shift+F10`으로 이름 변경·삭제 팝오버를 열도록 간소화.
  - 모바일(Android)에서는 터치 접근성을 위해 **현재 선택된 활성 탭 1개에만** `⋯` 버튼을 표시해 상단 칩 공간 절약.
- **아키텍처 문서·린트 주석 정합화 (`SPEC.md` · `eslint.config.js`)**:
  - `SPEC.md` 3.2절과 `eslint.config.js` 규칙 주석의 `presentation/` 허용 범위를 `README.md` 및 실제 ESLint 규칙(`application/` 스토어 + `domain/` 타입·순수 헬퍼 허용)과 일치시킴.
- **검증 & 버전 범프**:
  - `v0.3.0` → `v0.3.1` (`android versionCode 9`).
  - `npm run verify`(TypeScript strict 0 errors · ESLint 0 warnings · Vitest 10개 파일 62/62 PASS · Vite Build), Playwright E2E 19/19 PASS, Windows 서명 설치 파일(NSIS `3.57 MiB` · MSI `5.27 MiB` + Ed25519 `.sig`, Rust 경고 0건), Android 서명 APK(`5.55 MiB`, `versionCode 9`, `apksigner` 검증 완료).

### [v0.3.0] 사용자 피드백 11항목 · 메모 이동·공간 관리·배치 보존
- **입력·모바일 완료**: 본문 첫 화면 줄에서 `↑`로 같은 메모 제목, 제목에서 `↓`로 본문 이동. IME 조합·선택 영역·보조키 입력은 가로채지 않는다. 모바일 `완료`는 마지막 편집을 로컬에 저장한 뒤 목록으로 복귀하며, 실패하면 편집 화면과 내용을 유지하고 재시도한다.
- **이동·공간 관리**: 메모 메뉴의 `공간으로 이동`, 보관함/보드에서 공간 탭으로 드래그, 보조 메뉴 `다른 공간에도 표시`를 제공한다. 여러 공간의 표시는 같은 원본을 사용한다. 현재 공간에서 닫기는 해당 표시만 제거하고 휴지통은 모든 공간에 적용한다. 모든 공간의 이름 변경·삭제를 허용하되 마지막 하나는 유지하고, 공간 삭제 시 메모는 보관함이나 다른 공간에 보존한다. 이동·공간 삭제·변경 대기열은 하나의 로컬 트랜잭션으로 반영한다.
- **자유 크기 보드**: 기본 `겹침 해소`는 카드 크기와 정상 위치를 유지한다. `전체 재배치`와 `내용 높이 맞춤`을 분리하고, 공간별 직전 정리 전 위치·크기·쌓임 순서 1회를 저장해 재시작 후에도 복원한다. 창 축소는 원본을 수정하지 않는 임시 화면 배치로 처리하며, 확대 시 복원한다. 좁은 창에서 직접 조절한 항목·축만 원본 배치에 반영한다.
- **상단 바·도움말**: 버튼 내부 글자 줄바꿈과 압축을 차단한다. 넓으면 한 줄, 공간이 부족하면 아이콘·툴팁으로 축약하고 그래도 부족하면 도구 묶음을 두 번째 행으로 옮긴다. 공간 탭은 가로 스크롤을 사용한다. 기존 Untitled UI Line 아이콘을 확장하고, 상단 도움말과 명령 팔레트에서 단축키·태그 규칙을 찾을 수 있게 한다.
- **색상·로컬 추천 태그**: 3종 테마에 로즈·코랄·샌드·그레이를 추가한다. 기존 태그·등록 키워드 규칙으로 최대 3개를 추천하고 눌러야 적용한다. AI/API·추가 의존성 없이 동작하며, 규칙은 도움말에서 편집한다.
- **데이터 호환성**: 공간 배치 스냅샷·태그 규칙은 선택 필드로 추가해 기존 IndexedDB·백업 형식을 유지한다. 화면 축소 보정은 DB·동기화 대기열에 기록하지 않는다. 푸시 검수에서는 SQLite·DB의 WAL·SHM 보조 파일도 `.gitignore`로 차단했다. 릴리스 버전은 PC·웹·Android 모두 `0.3.0`, Android `versionCode`는 `8`로 맞춘다.
- **안정성·UX 완성도 보강**:
  - **커스텀 툴팁 & 접근성**: 하단 바 버튼 툴팁이 화면 밖으로 잘리지 않도록 상단 자동 반전(`translateY(-100%)`), 클릭/포인터/`Escape` 즉시 닫힘 및 터치 호버 억제 적용; 텍스트가 있는 버튼은 원래 접근성 이름을 유지하도록 보정.
  - **로컬 저장 실패 격리 & 복구**: `updateMemo` 로컬 쓰기 실패 시 클라우드 자동 동기화 예약 차단, `deleteWorkspace`는 해당 공간 영향 메모만 플러시해 무관한 저장 오류 간섭 제거, 영구 삭제 시 오류 상태 정리, `updateSettings`는 로컬 저장 성공 후에만 상태 반영.
  - **모바일 종료·뒤로가기 일관화**: 집중 편집의 좌상단 `카드 목록` 버튼·헤더 더블탭·Android 하드웨어 뒤로가기 모두 로컬 플러시 후 복귀(실패 시 편집 유지)하고, 메모 전환 시 이전 오류 배너를 초기화.
  - **상단 툴바 & 자유 보드 조작**: compact 모드에서도 보관함·업데이트·미동기화·충돌 배지(`.toolbar-badge`) 유지, 2행 전환 시 여유가 있으면 텍스트 라벨 복원, 자유 보드 카드 드래그 시 공간 탭 드롭 강조·실패/취소(`pointercancel`) 시 위치 복원, 10종 색상 팔레트를 2×5 그리드로 정렬.
  - **로컬 추천 태그 정밀도**: 영문·숫자 키워드에 단어 경계 매칭을 적용하고 1글자 자동 태그는 제외해 오탐을 줄였으며, 추천 숨김 상태가 같은 메모 추가 입력 중 유지되도록 개선.
- **검증**: `npm run verify`(TypeScript strict 0 errors · ESLint 0 warnings · Vitest 10개 파일 61/61 PASS · Vite Build), Microsoft Edge Playwright E2E 19/19 PASS, Windows 서명 설치 파일(NSIS `3.58 MiB` · MSI `5.27 MiB` + Ed25519 `.sig`, Rust 경고 0건), Android 서명 APK(`5.55 MiB`, `versionCode 8`, `apksigner` 검증 완료).

## 2026-11-30

### [v0.2.3] 종이 질감 정적 PNG 타일 교체 · PC 전용 저메모리 모드 토글(재시작 연동)
- **종이색 테마 질감 경량화 (`styles.css` · `src/presentation/assets/paper-grain.png`)**:
  - `.paper-grain`의 SVG `<feTurbulence>` 필터를 128×128 정적 노이즈 PNG 타일(13.7 KB)로 교체해 종이 질감을 유지하면서 필터 래스터화 비용을 제거.
  - 실측(`2560×1600` 최대화, 종이색 테마, 격리 프로필): GPU ON `298.1 → 275.0 MB` (`Private WS` `-23.1 MB`), 저메모리 모드 `148.2 → 128.2 MB` (`-20.0 MB`).
- **PC 전용 저메모리 모드 토글 (`lib.rs` · `DesktopShell.tsx` · `platformWindowAdapter.ts`)**:
  - `"main"` 창 생성을 `tauri.conf.json` 고정 선언에서 Rust `setup()` 코드 기반으로 이전해 기기 로컬 설정(`pc_prefs.json`, 클라우드 미동기화, 기본값 `OFF`)에 따라 WebView2 브라우저 인자를 적용.
  - 저메모리 모드 활성화 시 Tauri 기본 플래그(`--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection`)를 보존한 채 `--disable-gpu`로 기동하고, 초기화 스크립트 + `html[data-low-memory="true"]` CSS 규칙으로 `backdrop-filter` 블러를 자동 비활성화해 소프트웨어 렌더링 CPU 부담을 완화.
  - 스타일 팝오버에 PC 전용 토글(`저메모리 모드`)과 1클릭 **`지금 재시작해 적용`** 버튼 추가. 재시작(`relaunch_app`) 및 인앱 업데이터 재시작 모두 단일 인스턴스 잠금을 선해제(`tauri_plugin_single_instance::destroy`)한 뒤 재기동하도록 보완하고 2회 연속 재시작(`OFF→ON→OFF`) 라이브 검증 완료.
  - 실측(`2560×1600` 최대화, 2회 평균, 격리 프로필): 라이트 유휴 `221.6 → 110.2 MB` (`GPU_Shared 144.1 → 0 MB`), 6초 자유 보드 드래그·리사이즈·스크롤 후 `298.8 → 149.9 MB` (`165.0 fps`, `p95 6.1 ms`, 전체 프로세스 CPU `31.3%`), 종이색 유휴 `275.0 → 128.2 MB`.
- **테스트 & 버전 범프**:
  - 저메모리 설정이 `AppearanceSettings`·클라우드 Outbox로 누출되지 않음을 검증하는 단위 테스트 추가(Vitest 46/46), 종이 질감 PNG 적용 및 `data-low-memory` 블러 해제 E2E 검증 추가(Playwright 11/11).
  - 버전 범프: `v0.2.2` → `v0.2.3` (`android versionCode 7`).

### [v0.2.2] PC 단일 인스턴스 잠금(데이터 정합성) · Markdown 특수문자 이스케이프 보강
- **PC 단일 인스턴스 잠금 (`tauri-plugin-single-instance`)**:
  - 시스템 트레이 상주 중 MemoDesk를 다시 실행해도 두 번째 프로세스·렌더러를 띄우지 않고 기존 트레이 창을 즉시 앞으로 소환하도록 수정.
  - 두 프로세스가 동일한 WebView2 IndexedDB·Outbox에 동시 접근해 발생하던 동기화 경합·트레이 아이콘 2중 생성·불필요한 중복 렌더러 상주를 원천 차단.
- **Markdown 특수문자 최소 이스케이프 (`markdownCodec.ts` · `memoLifecycle.ts`)**:
  - 일반 문단의 인라인 특수문자(`2*3*4`, `a_b_c`, `~~문자그대로~~`, `<태그>`)와 문단 맨 앞의 블록 구문(`# `, `> `, `- `, `1. `, `---`)을 코드 블록/인라인 코드 제외 최소 이스케이프해 저장·재로드 시 의도치 않은 기울임·제목·HTML 변조를 방지하고, 검색용 `extractPlainText`에서 백슬래시를 깔끔히 언이스케이프 처리.
- **UI 정리 & 회귀 테스트 보강**:
  - `.paper-grain` 요소를 `paper` 테마일 때만 조건부 렌더링하도록 DOM 정리 (`DesktopShell.tsx` · `MobileM3Shell.tsx`).
  - 작업공간·레이아웃 프리셋 원격 삭제 전파 단위 테스트 및 Markdown 이스케이프 왕복 단위·E2E 테스트 추가.
  - 버전 범프: `v0.2.1` → `v0.2.2` (`android versionCode 6`).

## 2026-11-29

### [v0.2.1] 동기화 엔진 4대 근본 수정 · 빈 칸/휴지통 일괄 정리 · Markdown 왕복 보존 · 보안·경량화 패치
- **클라우드 동기화 엔진 4대 근본 수정**:
  - **영구 삭제 좀비 부활 차단**: `triggerSync`에서 로컬 Outbox `delete`를 클라우드 Pull보다 먼저 반영하고, 동기화 이력(`lastSyncedRevision > 0`)이 있는데 클라우드에서 사라진 메모·작업공간·프리셋을 재업로드하지 않고 로컬에서도 자동 삭제 *(단, A기기 영구삭제 + B기기 오프라인 수정 경합 시에는 B기기 수정본을 우선 보존해 데이터 유실 차단)*. 마지막 메모 삭제 시 빈 시드 워크스페이스로 오판하던 경계 조건도 함께 수정.
  - **가짜 충돌 폭탄 제거 & 충돌 해결 즉시 연동**: 이미 동기화된 메모에서 로컬 미수정(`!pending`)인데도 내용 차이만으로 충돌을 띄우던 버그 제거 → 한쪽 기기에서 수정·삭제·휴지통 이동한 변경이 반대쪽 기기에 팝업 없이 자동 반영. `원격 버전 적용` 선택 시 원격 버전을 그대로 채택해 충돌 핑퐁 제거, `현재 기기 유지 / 둘 다 남기기` 선택 시에는 `완전 수동` 모드에서도 해결 결과를 즉시 클라우드 전송.
  - **동기화 도중 입력 유실(Outbox 경합) 차단**: `DexieOutboxAdapter`에 단조 증가 `createdAt` 기반 원자적 비교-삭제(`remove(id, expectedCreatedAt)`) 적용으로 업로드 진행 중 입력한 새 변경이 대기열에서 지워지지 않도록 보호, 주기적 자동 동기화도 타이핑 직후 3초 동안은 양보.
  - **색상·태그·체크박스 클릭 즉시 동기화 예약**: 타이핑과 구분해 색상 변경·태그 편집·체크박스 토글(`- [ ]` ↔ `- [x]`)은 포커스를 떼지 않아도 자동 업로드 예약.
- **분할 보드 '빈 메모 칸 한 번에 정리' 버튼**:
  - 순수 도메인 `countEmptyLeaves` · `pruneEmptyLeaves` 추가(전부 비어 있으면 1칸 유지). 분할 모드에서 빈 칸이 1개 이상일 때만 PC 상단 바에 **`빈 칸 정리 (N)`** 버튼 자동 표시 + `배치` 팝오버 · 빈 칸 내부(2개 이상 시) · `Ctrl+K` 팔레트에 함께 제공.
- **휴지통 일괄 정리 3종 (PC 보관함 · 모바일 서랍 공통)**:
  - **`빈 메모 비우기 (N)`**: 휴지통 내 제목·내용·태그가 없고 빈 체크박스만 있는 항목을 1클릭 일괄 영구 삭제 (`isTrashBlankMemo`).
  - **`전체 비우기`**: 반드시 확인 다이얼로그 1회를 거친 뒤 휴지통 전체 영구 삭제.
  - **`선택` 다중 선택 모드**: 체크박스로 골라 `전체 선택/해제`, `복원 (N)`, `영구삭제 (N)`(확인 다이얼로그 1회) 지원.
- **에디터 Markdown 왕복 보존 & `Ctrl+Shift+S` 분리**:
  - `markdownCodec.ts`를 `marked` AST 커스텀 렌더러 + 재귀 직렬화 구조로 개편해 취소선(`~~`), 구분선(`---`), 다중 문단 인용(`>`), 중첩 목록, 일반 목록 뒤 체크리스트까지 손실 없이 왕복 보존.
  - `App.tsx` 키보드 리스너를 캡처 단계로 전환해 에디터 내부에서도 `Ctrl+Shift+S`가 취소선을 켜지 않고 클라우드 동기화만 실행되도록 분리.
- **보안 강화 · 경량화 · 번들 분할**:
  - 배포판 커맨드 팔레트에서 실제 메모를 오염시키던 개발용 `simulateConflictPreview` 및 미사용 `cycleSyncStatusPreview` 삭제.
  - PC Loopback 인증 서버(`auth_loopback.rs`)에 `Host` 헤더 화이트리스트 및 `GET /auth?state=...` 검증 추가, 전역 단축키(`Ctrl+Alt+M`) 등록 실패 시 트레이 툴팁·로그 안내(`lib.rs`), Android `allowBackup="false"` 설정(`AndroidManifest.xml`).
  - 미사용 직접 의존성 4개(`@radix-ui/react-dialog/slot/tabs`, `@tauri-apps/plugin-global-shortcut`), 미사용 웹뷰 권한(`capabilities/default.json`), 미사용 `localOnlySyncAdapter.ts` 제거 및 `firebaseSyncAdapter.ts` 원격 엔티티 핸들러 통합.
  - `vite.config.ts` `manualChunks`로 `firebase` · `editor` · `vendor` 청크 분리 및 `SPEC.md` 문서 정합성 현행화.
  - 버전 범프: `v0.2.0` → `v0.2.1` (`android versionCode 5`).

### [v0.2.0] 기기별 동기화 정책 엔진 · 모바일 키보드/제스처 전면 개선 · PC 좁은 카드/빈 메모/빈 칸 UX 업그레이드
- **`/grill-me` 설계 합의 (ADR)**:
  - **동기화 정책(기기별 독립 로컬 저장)**: 타이핑 중 과도한 실시간 업로드를 중단하고, PC·모바일 각 기기 로컬에서 **① 편집 종료(포커스 해제, 2~10초)**, **② 앱 열기·전환/종료**, **③ 실시간 자동 수신**, **④ 주기적 배치(끄기/15초/30초/1분/3분/5분)** 를 개별 조합(전부/일부/전무)할 수 있는 `SyncPolicy` 도입 + 3종 프리셋(`스마트 권장` · `앱 전환 시만` · `완전 수동`) 및 상단 **1클릭 즉시 동기화 버튼**(미동기화 건수 뱃지, `Ctrl+Shift+S`). *(외형 테마/글꼴은 클라우드 공유 유지, 동기화 타이밍은 PC·모바일 배터리/네트워크 차이를 고려해 기기별 독립 보관)*
  - **빈 메모·빈 체크박스 2단계 영구 삭제**: 체크리스트 템플릿을 빈 체크박스 1줄(`- [ ] `)로 깔끔하게 생성하고, 단방향 `hasEverHadContent` 도메인 플래그로 실제 텍스트·제목·태그·체크 이력이 0인 순수 빈 메모/빈 체크박스만 닫기(`×`)/삭제(`🗑`) 시 보관함·휴지통 없이 즉시 영구 삭제 *(작성 후 내용을 비운 메모는 실수 방지를 위해 휴지통 보호 유지)*.
  - **모바일 키보드 화면 축소 대응**: 기본은 인라인 1탭 편집을 유지하되 타이핑 중 상단 검색바·작업공간 칩·FAB를 자동 숨김하고 키보드 위 슬림 서식 바(`↩ 실행 취소 · B · ☑ · • · ⤢ 확대 · 완료 ✓`) 표시, 설정에서 **"메모 탭 시 바로 전체화면 집중 편집"** 토글 ON/OFF 지원.
  - **모바일 카드 헤더 & 터치 편의성**: `v0.1.1`에서 탭 후 카드 상단 바가 사라지던 Flexbox 압축 버그(`shrink-0` 누락) 완전 수정, `'탭해 바로 수정'` 문구 제거 후 시간만 깔끔 표시, 헤더 더블 탭 집중 확대/복귀, 헤더 색상 점(`●`) 1탭 컬러 팔레트, 목록 당겨서 동기화(Pull-to-Refresh) 추가.
- **함께 포함된 PC · Android 개선**:
  - **Android Adaptive Icon 안전 영역 재생성**: `ic_launcher_background` 다크 네이비(`#141821`) + `1+2` 컬러 카드 중앙 52% 안전 영역 배치 (`mipmap-mdpi`~`xxxhdpi` 전 해상도 재생성).
  - **모바일 전용 에디터 Placeholder** (`Ctrl+B` 제거) 및 카드 목록 `shrink-0` + 본문 `autoGrow`로 입력 중 텍스트 잘림 해결.
  - **PC 좁은 메모 칸 시간 표시 깨짐 해결 (방안 A+B 결합)**: 상단 우측 액션 바를 호버/포커스 오버레이(`memo-surface`)로 전환해 평소 시간 한 줄 유지 + `@container (max-width: 159px)` 극단적 좁은 칸 자동 숨김(툴팁 유지).
  - **분할 보드 빈 칸 1클릭 닫기**: 2칸 이상 분할된 상태의 비어 있는 메모 칸에 `×` 및 `이 칸 없애기` 버튼 추가.
  - **`README.md` v2 전면 개편**: 히어로 릴리스·플랫폼 배지 및 직접 다운로드 CTA 버튼, 공식 배포처·`SHA256SUMS.txt` 무결성 `[!IMPORTANT]` 안내, 라이트/다크 자동 전환 PC·Android 멀티디바이스 프리뷰, 기존 메모 앱 비교표 및 적합성 안내, `Powered By` 기술 역할 표, 일반 사용자 1분 설치·플랫폼 지원 매트릭스, 접이식 FAQ 6선, `PolyForm Noncommercial 1.0.0` 라이선스·서드파티 고지 섹션 통합.
  - 버전 범프: `v0.1.1` → `v0.2.0` (`android versionCode 4`).

## 2026-11-28

### [v0.1.1 핫픽스] Android 네이티브 Google 로그인 `scopes` 오류 수정 · 모바일 동기화 모달 스크롤 개선
- **원인 및 수정**:
  - `@capgo/capacitor-social-login` Android `GoogleProvider`는 기본 스콥(`openid`, `email`, `profile`)을 자동 포함하며 `BridgeActivity`에서 명시적 `scopes` 배열 전달 시 `You CANNOT use scopes without modifying the main activity` 오류로 거부하는 동작을 확인 → `FirebaseAuthAdapter`의 `SocialLogin.login()` 호출에서 중복 `scopes` 옵션을 제거해 네이티브 Google 계정 선택 창이 즉시 열리도록 수정.
  - Firebase Android SHA-1 미등록(`28444`) 시 원인과 해결 경로를 한국어로 명확히 안내하도록 오류 메시지 보강.
  - 모바일 화면 및 소프트 키보드 표시 시 `SyncAccountModal`이 잘리지 않도록 `max-h-[90dvh]` 내부 스크롤 적용 및 Android 로그인 대기 문구 구분.
  - 버전 범프: `v0.1.0` → `v0.1.1` (`android versionCode 2`).

### [라이선스 · 릴리스 · 인앱 자동 업데이트] PolyForm Noncommercial 1.0.0 · Tauri 자동 업데이터 · Android APK 인앱 업데이터
- **설계 합의 (ADR)**:
  - **라이선스**: 출처 표시 의무 + 비상업 무료 사용·수정·재배포 허용 + 상업적 이용 금지를 모두 충족하는 소프트웨어 전용 표준 **PolyForm Noncommercial 1.0.0** 채택 (`LICENSE` + `THIRD_PARTY_NOTICES.md` + `README.md` 고지).
  - **릴리스 정책**: Semantic Versioning (`v0.1.0`), `CHANGELOG.md` 연동 릴리스 노트, `.env.local` 미포함 범용 `.exe`/`.apk` 바이너리 + `SHA256SUMS.txt` 첨부.
  - **업데이트 전략**: PC는 Tauri 공식 `tauri-plugin-updater` + `tauri-plugin-process`(Ed25519 서명 검증 → 1클릭 다운로드·자동 재시작), Android는 네이티브 `ApkUpdaterPlugin.java`(`FileProvider` + `REQUEST_INSTALL_PACKAGES` → 인앱 자동 다운로드 진행률 표시 후 Android 설치 창 즉시 오픈).
- **구현 내용**:
  - [LICENSE](./LICENSE) 및 [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md) 작성
  - 순수 도메인 `src/domain/services/semver.ts` + `AppUpdaterPort` + 단위 테스트(`tests/unit/semver.test.ts`) 추가
  - `src-tauri/`에 `tauri-plugin-updater`, `tauri-plugin-process`, `createUpdaterArtifacts: true`, GitHub Releases `latest.json` 엔드포인트 및 Ed25519 공개키 구성 *(개인키는 레포 외부 로컬 `~/.tauri/memodesk.key` 보관)*
  - `android/`에 `ApkUpdaterPlugin.java` 작성·등록 및 `REQUEST_INSTALL_PACKAGES` 권한 추가
  - PC 상단 바·모바일 상단 배너·동기화 모달에 버전 표시, 업데이트 확인, 진행률 바, 1클릭 설치 UI 연결

### [Phase 3] Capacitor 8 Android 래핑 · 네이티브 Google 로그인 · 로컬 서명 `.apk` 빌드 완성
- **구현 내용**:
  - Capacitor 8(`@capacitor/core`, `@capacitor/android`, `@capacitor/app`, `@capgo/capacitor-social-login`) 도입 및 `capacitor.config.ts` 구성 (`com.memodesk.app`, `androidScheme: 'https'`)
  - ESLint 4계층 경계 규칙에 `@capacitor/*`, `@capgo/*` 차단 추가 (`infrastructure/` 격리 유지)
  - `FirebaseAuthAdapter`에 Android 네이티브 Google Credential Manager 로그인 경로 연동 (`idToken` → `signInWithCredential`, `skipAuthOnlyAuthorizationAfterSignIn: true` 적용) 및 `SyncAccountModal`에 Android용 Google 웹 클라이언트 ID 설정 필드 추가
  - Android 하드웨어 뒤로가기 버튼 처리(`PlatformWindowPort.onHardwareBackButton`), 노치/하단 제스처 바 Safe-Area 인셋, `adjustResize` 키보드 대응, MemoDesk 앱 런처 아이콘 적용
  - 로컬 PC에서 JDK 21 + 경량 Android SDK Command-line Tools + 로컬 서명 키스토어(Git 제외)로 서명된 개인용 릴리스 `.apk`(`5.58 MiB`) 직접 빌드 및 `apksigner` 검증 완료
  - [ANDROID_SETUP.md](./ANDROID_SETUP.md) 작성 및 `README.md` Phase 3 완료 반영

### [문서 개선] GitHub README 10개 섹션 전면 보강 및 예시 UI 스크린샷 추가
- **반영 내용**:
  - `README.md` 전면 개편: 중앙 히어로 + Shields.io 기술 스택 배지 9종, 프로젝트 배경·원칙 및 Phase 1~3 현황표, 2열 기능 쇼케이스, Mermaid 아키텍처 다이어그램 & ESLint 4계층 경계 표, 동기화·Loopback 로그인 동작 원리, `<details>` 접이식 빌드/연동 가이드, 단축키·환경변수 표, 자동 검증 현황 & 트러블슈팅 하이라이트, 데이터·보안 정책, 문서 인덱스 구성
  - 초기 예시 시드 메모만으로 캡처한 깨끗한 UI 스크린샷 5종을 `.github/assets/`에 추가

### [거버넌스] GitHub 공개 저장소 개설 · `.gitignore` 강화 · 푸시 전 필수 검수 지침 수립
- **반영 내용**:
  - `https://github.com/Alexandros509/MemoDesk` (Public) 저장소 생성 및 초기 커밋 푸시 완료
  - `.gitignore` 최신화: 개인 메모 백업 JSON, Firebase/인증 키, Android 서명 키, 빌드 바이너리(`.exe`, `.msi`, `.apk`), `*.tsbuildinfo`, 테스트 리포트, 로컬 에디터/OS 파일 차단
  - 프로젝트 전용 상시 규칙 [AGENTS.md](./AGENTS.md) 신설: 매 `git push` 전 `.gitignore` 점검 → 변경 파일 전수 확인 → 개인정보/로컬경로/키 스캔 → 사용자 보고 및 명시적 승인 후 푸시 절차 의무화

### [피드백 반영] UX 개선 3종 — 자동 숨김 스크롤바 · 자유 크기 보드 · 창 최대화 수정
- **요청/피드백**:
  1. 스크롤바는 평소 숨기고 **스크롤할 때만** 나타나게 개선
  2. 첨부된 스티커 메모 화면처럼 **메모마다 제각각의 가로·세로 크기**로 배치·리사이즈할 수 있는 보드 지원
  3. 우측 상단 창 전환 버튼이 창/최대화 간 **아이콘 변화가 없고**, 전체화면 시 **Windows 작업표시줄까지 가리는 문제** 수정
  4. 요청·피드백·수정 이력을 추적할 수 있는 로그 문서 신설
- **반영 내용**:
  - **오버레이 자동 숨김 스크롤바**: `src/presentation/theme/styles.css` + `src/presentation/App.tsx` 글로벌 `scroll` 캡처 리스너(`.is-scrolling`, 850ms 후 자동 페이드아웃) 적용
  - **자유 크기 스티커 보드 (`viewMode: 'canvas'`)**:
    - 순수 도메인 레이아웃 엔진 `src/domain/services/canvasLayout.ts` 추가 (내용 길이 기반 자연 높이 추정, 겹치지 않는 Masonry 컬럼 자동 정리, 개별 `(x, y, width, height, zIndex)` 관리)
    - `src/presentation/components/board/FreeformCanvasBoard.tsx` 구현 (상단 컬러 액센트 바 드래그 이동, 우측/하단/우하단 모서리 독립 리사이즈, 하단 가장자리 더블클릭 내용 높이 맞춤, 보관함에서 원하는 위치로 드래그 드롭, 1클릭 Masonry 자동 정리)
    - 상단 툴바에 작업공간별 **`분할` | `자유 크기`** 즉시 전환 토글 추가 (Firestore 동기화 자동 포함)
  - **창 최대화(`□` ↔ `❐`) & 작업표시줄 유지**:
    - 상단 창 제어 버튼을 `toggleFullscreen`(F11)에서 **`toggleMaximize()`(Windows 작업 영역 기준 최대화, 작업표시줄 유지)**로 변경
    - `PlatformWindowPort`에 `isMaximized()` 및 `onWindowStateChange` 리스너 추가, `src-tauri/capabilities/default.json` 권한 보강
    - 최대화/복원 상태에 따라 `square`(`□`) ↔ `restoreWindow`(`❐`) 아이콘과 툴팁 실시간 전환 + 상단 드래그 바 더블클릭 최대화 지원 + `F11` 전체화면 단축키 유지
  - **이력 문서화**: 본 `CHANGELOG.md` 생성

### [Phase 2] Google 로그인 + Firebase Firestore 실시간 동기화 & 충돌 해결
- **구현 내용**:
  - 순수 도메인 동기화 병합·충돌 판정(`src/domain/services/syncMerge.ts`) + Firebase 콘솔 JS 스니펫/JSON 자동 파서
  - Dexie v2 `syncMeta` 테이블 추가, `FirebaseAuthAdapter` & `FirebaseSyncAdapter` 구현
  - Windows `.exe`(Tauri 2.0)용 **시스템 브라우저 Loopback OAuth 브리지**(`src-tauri/src/auth_loopback.rs`, `tauri-plugin-opener`, IPv4/IPv6 `localhost` 동시 바인딩 + `state` nonce 검증)
  - Google 계정 · 동기화 설정 모달(`SyncAccountModal.tsx`), 충돌 큐 UI, `firestore.rules`(UID 격리 보안 규칙), `FIREBASE_SETUP.md` 작성
  - Vitest 25/25, Playwright E2E 8/8, Tauri Windows `.exe` / NSIS / MSI 빌드 통과

### [Phase 1] PC 로컬 코어 + Windows `.exe` 첫 빌드 완성
- **검증 및 버그 수정**:
  - E2E 테스트 중 발견된 새로고침 시 작업공간 탭 순서 뒤바뀜 버그 수정 (`Workspace.order` 정렬 + `activeWorkspaceId` 영속화)
  - Rust 1.100.1 + Visual Studio 2022 C++ Build Tools 설치 후 `memodesk.exe` / NSIS / MSI 첫 릴리스 빌드 완료

### [초기 설계 합의 / `/grill-me` 의사결정 기록 (ADR)]
구현 착수 전 `/grill-me` 인터뷰를 통해 확정하고 [SPEC.md](./SPEC.md)에 반영한 핵심 설계 결정과 선정 이유:
1. **UI 기준 & Figma 에셋 활용**:
   - `mockup/figma-kit.html`을 최종 UI 기준으로 확정 (PC: shadcn/ui + Fluent 2 Presence + Sidebar Forge + Paper 미세 그레인 / 모바일: 동일 CSS 토큰 기반 Material 3 Expressive).
   - 사용자 로컬 Figma 라이브러리(`2차-048-untitled-ui-icons`)는 **원본 파일 무수정(read-only 추출)** 원칙으로 37개 SVG 경로만 추출해 내장.
2. **아키텍처 — 경량 Hexagonal + DDD Lite**:
   - `domain/`(순수 TS, 외부 의존성 0%) ← `application/`(Zustand 스토어·유스케이스) ← `infrastructure/`(Dexie·Firebase·Tauri 어댑터) / `presentation/`(React UI).
   - `eslint.config.js`의 `no-restricted-imports` 4계층 규칙으로 아키텍처 경계 위반을 린트 단계에서 자동 차단.
3. **1클릭 스티커 메모 UX & 에디터 포맷**:
   - xTiles류의 다단계(투클릭 이상) 진입을 배제하고 보드 타일 클릭 즉시 편집되는 **TipTap WYSIWYG** 채택.
   - 내부 저장 포맷은 에디터 종속성을 없애고 충돌 줄 Diff·JSON 백업 가독성을 확보하기 위해 **표준 GFM Markdown(`contentMd`) + `plainText` 파생**으로 확정.
4. **로컬 저장소 & 오프라인 우선 동기화**:
   - PC·웹·Android 100% 동일 코드 공유를 위해 **Dexie.js(IndexedDB) + Outbox 큐** 채택.
5. **멀티 플랫폼 패키징 전략**:
   - **PC (`.exe`)**: 메모리·용량·프레임리스 창·시스템 트레이·전역 단축키(`Ctrl+Alt+M`)·항상 위 고정에 유리한 **Tauri 2.0** 선택.
   - **Android (`.apk`)**: 동일 웹 빌드(`dist/`) 재사용 + 네이티브 Google 로그인 안정성을 위해 **Capacitor** 선택, CI(GitHub Actions) 없이 **로컬 PC 직접 빌드 단독**으로 확정.
6. **클라우드 인증 & 개인 보안**:
   - 본인 Google 계정 소유 **Firebase(Auth + Cloud Firestore)** 무료 플랜 사용, `request.auth.uid == userId` 규칙으로 개인 데이터 격리.
7. **품질 검증 전략**:
   - `TypeScript strict` + `ESLint 계층 규칙` + `Vitest`(도메인/스토어 단위) + `Playwright E2E`(Edge WebView2 엔진 기준) 풀스택 자동 검증 채택.
