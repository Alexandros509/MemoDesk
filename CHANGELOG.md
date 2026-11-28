# MemoDesk 변경 · 피드백 · 의사결정 로그 (CHANGELOG)

이 문서는 MemoDesk 개발 과정에서 사용자가 요청한 기능, UI/UX 피드백, 아키텍처 의사결정 및 실제 수정 내역을 최신순(역순)으로 기록합니다.

---

## 2026-11-28

### [v0.1.2] 모바일 실기기 UX 3종 수정 · PC 좁은 메모 헤더·빈 메모 정리·빈 칸 닫기 개선
- **모바일 3종 수정**:
  - **Android Adaptive Icon 안전 영역 재생성**: `ic_launcher_background`를 다크 네이비(`#141821`)로 통일하고, `1+2` 컬러 카드 전경을 `108dp` Adaptive 안전 영역(중앙 52%) 안에 배치해 모든 런처 마스크에서 잘림 없이 표시되도록 개선 (`mipmap-mdpi`~`xxxhdpi` 전 해상도 재생성).
  - **모바일 전용 에디터 Placeholder**: 모바일 화면에서는 `Ctrl+B` 대신 `'여기를 탭해 바로 작성하세요... (- [ ] 체크박스)'`로 분리.
  - **모바일 텍스트 입력 중 잘림 해결**: 모바일 세로 카드 목록(`<article>`)에 `shrink-0` 적용, 카드 본문 `autoGrow` 자연 확장 전환 및 키보드/Safe-Area 여백 보강.
- **PC · 공통 3종 개선 (사용자 선택 합의 반영)**:
  - **좁은 메모 칸 시간 안내 세로 압축 해결 (방안 A+B 결합)**: 상단 우측 액션 버튼 바를 호버/포커스 시에만 뜨는 오버레이(`memo-surface`)로 전환해 평소 시간 텍스트가 한 줄(`whitespace-nowrap`)로 유지되도록 개선하고, CSS `@container (max-width: 159px)`로 극단적으로 좁은 카드에서만 시간을 숨기고 툴팁으로 확인 가능하게 적용(분할 보드·자유 크기 보드 공통).
  - **순수 빈 메모 엄격 자동 삭제 (방안 1)**: 순수 도메인 `isStrictlyEmptyMemo` / `isPristineEmptyMemo` 추가 — 제목·마크다운·텍스트·태그가 모두 비어 있고 작성 이력이 없는(`revision <= 1`) 순수 빈 메모만 닫기(`×`)/삭제(`🗑`) 시 보관함·휴지통 없이 즉시 영구 삭제하고, 내용이 있던 메모를 비운 경우(`revision > 1`)는 기존대로 휴지통 보호 유지.
  - **분할 보드 빈 칸 1클릭 닫기 (방안 1)**: 2칸 이상 분할된 상태의 `EmptySlot`에 우측 상단 `×` 및 `이 칸 없애기` 버튼 추가.
  - 버전 범프: `v0.1.1` → `v0.1.2` (`android versionCode 3`).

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
