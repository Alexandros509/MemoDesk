<div align="center">

<img src="app-icon.png" alt="MemoDesk 아이콘" width="84" />

# MemoDesk

**하나의 창, 여러 메모, 항상 남아 있는 보관함**<br/>
**단일 창 · 1클릭 즉시 편집 · 분할 &amp; 자유 크기 보드 · 클라우드 실시간 동기화**

![React](https://img.shields.io/badge/React-19-087EA4?style=flat-square&logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Tauri](https://img.shields.io/badge/Tauri-2.0_(.exe)-D97706?style=flat-square&logo=tauri&logoColor=white)
![Capacitor](https://img.shields.io/badge/Capacitor-8_(.apk)-119EFF?style=flat-square&logo=capacitor&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4.0-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)
![TipTap](https://img.shields.io/badge/Editor-TipTap_%E2%86%94_GFM-0F172A?style=flat-square)
![Dexie.js](https://img.shields.io/badge/Local_DB-Dexie.js-7C3AED?style=flat-square)
![Firebase](https://img.shields.io/badge/Cloud-Firebase_Auth_%2B_Firestore-EA580C?style=flat-square&logo=firebase&logoColor=white)
![Vitest](https://img.shields.io/badge/Unit-Vitest_31%2F31-16A34A?style=flat-square&logo=vitest&logoColor=white)
![Playwright](https://img.shields.io/badge/E2E-Playwright_9%2F9-059669?style=flat-square)
![License](https://img.shields.io/badge/License-PolyForm_Noncommercial_1.0.0-6366F1?style=flat-square)

*Alt+Tab 창 난립 없이 PC(`.exe`)와 개인용 Android(`.apk`)에서 스티커 메모처럼 즉시 쓰고, 보관함과 휴지통으로 안전하게 관리합니다.*

<p>
  <a href="#-프로젝트-배경-및-핵심-원칙">배경·원칙</a> ·
  <a href="#-주요-기능-쇼케이스">주요 기능</a> ·
  <a href="#️-아키텍처-경량-hexagonal--ddd-lite">아키텍처</a> ·
  <a href="#-동기화--로그인-동작-원리">동기화 원리</a> ·
  <a href="#-빠른-시작--빌드-가이드">빠른 시작</a> ·
  <a href="#️-단축키--환경-설정">단축키·설정</a> ·
  <a href="#-자동-검증-현황--️-핵심-기술-결정">검증·트러블슈팅</a> ·
  <a href="#-데이터-저장-및-보안-정책">보안</a> ·
  <a href="#-주요-문서-인덱스">문서</a>
</p>

</div>

---

## 📌 프로젝트 배경 및 핵심 원칙

기존 OS 스티커 메모는 메모가 늘어날수록 `Alt+Tab` 창이 난립하고 서로 겹쳐 정리가 어렵습니다. 반대로 대시보드형 메모 앱은 메모를 수정하기까지 여러 번 클릭해야 하는 진입 마찰이 큽니다. **MemoDesk**는 두 문제를 동시에 해결하기 위해 설계되었습니다.

- **메모 본체와 화면 배치의 분리**: 작업대 화면에서 닫아도 메모는 보관함에 영구 유지되며, 보관함에서 끌어놓으면 언제든 다시 열립니다.
- **1클릭 즉시 편집 (Zero 2-Click)**: 별도 편집 모드 진입 없이 보드 위 본문을 클릭하는 즉시 TipTap 커서가 들어가고 자동 저장됩니다.
- **단일 창 + 시스템 트레이 상주**: 메모를 여러 개 열거나 집중 확대해도 OS 창은 1개만 유지되며, 닫기(`×`) 시 트레이로 숨겨져 `Ctrl+Alt+M`으로 즉시 소환됩니다.
- **무손실 동기화 & 휴지통 복원**: 오프라인 작성 후 자동 동기화하며, 동시 수정 시 내용을 덮어쓰지 않고 양쪽 버전 비교 UI를 제공합니다.

| 마일스톤 | 핵심 범위 | 상태 |
| :--- | :--- | :---: |
| **Phase 1** | PC 로컬 코어 (분할·자유 크기 보드, TipTap, Dexie, Tauri 2.0 `.exe`) | ✅ 완료 |
| **Phase 2** | Google 로그인 (시스템 브라우저 Loopback) + Firestore 실시간 동기화 & 충돌 해결 | ✅ 완료 |
| **Phase 3** | Capacitor 8 Android 래핑 + 네이티브 Google 로그인 + 로컬 서명 `.apk` 빌드 | ✅ 완료 |

---

## ✨ 주요 기능 쇼케이스

<table>
<tr>
<td width="42%" valign="middle">

### 1. 겹치지 않는 분할 타일링 &amp; 1클릭 편집

`2열` · `3열` · `2×2` · `1+2` 프리셋과 임의 가로/세로 분할, 경계선 드래그 리사이즈, `⋮⋮` 드래그 위치 맞바꾸기를 지원합니다. 상단 30px 호버 핸들로 액션을 분리해 본문 클릭과 충돌하지 않으며, 스크롤바는 스크롤할 때만 나타납니다.

</td>
<td width="58%">

<img src=".github/assets/split-board.png" alt="MemoDesk 분할 타일링 보드 (라이트 테마)" width="100%" />

</td>
</tr>
<tr>
<td width="42%" valign="middle">

### 2. 자유 크기 스티커 보드 &amp; 1클릭 Masonry 정리

작업공간별로 **분할 ↔ 자유 크기** 모드를 즉시 전환합니다. 메모마다 원하는 가로·세로 크기로 자유롭게 조절하고, 하단 가장자리 더블클릭으로 내용 길이에 맞추거나 우하단 **자동 정리 · 내용 맞춤**으로 겹치지 않게 정렬합니다.

</td>
<td width="58%">

<img src=".github/assets/freeform-board-dark.png" alt="MemoDesk 자유 크기 스티커 보드 (다크 테마)" width="100%" />

</td>
</tr>
<tr>
<td width="42%" valign="middle">

### 3. `Ctrl+K` 커맨드 팔레트 &amp; 동시 수정 충돌 비교 UI

키보드만으로 모든 메모 검색·열기·레이아웃 전환·동기화를 즉시 실행합니다. 두 기기에서 같은 메모를 동시에 수정하면 내용을 조용히 덮어쓰지 않고 **줄 단위 Diff 비교 Dialog**에서 선택하거나 충돌 사본을 생성합니다.

</td>
<td width="58%">

<img src=".github/assets/conflict-dialog.png" alt="MemoDesk 동시 수정 충돌 해결 Diff 다이얼로그" width="100%" />

</td>
</tr>
<tr>
<td width="42%" valign="middle">

### 4. 종이색 테마 · 영구 보관함 &amp; 모바일 Material 3

`밝음 · 종이색(미세 그레인) · 어둠` 3종 테마를 지원하며, 전체 테마를 바꿔도 개별 메모 색상(6종)은 유지됩니다. 모바일 뷰포트에서는 Material 3 세로 카드 스택과 Expressive FAB로 자동 전환됩니다.

</td>
<td width="58%">

<img src=".github/assets/paper-theme-sidebar.png" alt="MemoDesk 종이색 테마 및 영구 보관함 사이드바" width="74%" align="top" />&nbsp;<img src=".github/assets/mobile-m3.png" alt="MemoDesk 모바일 Material 3 UI" width="23%" align="top" />

</td>
</tr>
</table>

---

## 🏗️ 아키텍처 (경량 Hexagonal + DDD Lite)

외부 프레임워크(React, Tauri, Dexie, Firebase, TipTap)를 교체·확장해도 핵심 비즈니스 규칙이 흔들리지 않도록 안쪽(`domain`)을 향한 단방향 의존성(DIP)을 유지합니다.

```mermaid
flowchart TB
    P["Presentation (React 19 UI)<br/>Desktop shadcn · Freeform · Mobile M3 · TipTap"]
    I["Infrastructure (Port Adapters)<br/>Dexie IndexedDB · Firebase · Tauri Loopback · Capacitor Android"]
    A["Application (Zustand Store & UseCases)<br/>DI 포트 조합 · 디바운스 Outbox · 충돌 해결 큐"]
    D["Domain (순수 TypeScript — 외부 의존성 0%)<br/>splitTree · canvasLayout · memoLifecycle · syncMerge · Ports"]

    P -->|"store 호출"| A
    A -->|"도메인 규칙 · Port 사용"| D
    I -.->|"Port 구현"| D
```

```text
MemoDesk/
├── src/
│   ├── domain/          # 순수 TS 모델 · 분할 트리 · 자유 보드 패커 · 동기화 병합 · 충돌 Diff · Ports
│   ├── application/     # Zustand 스토어 · 유스케이스 · 초기 예시 시드
│   ├── infrastructure/  # Dexie v2(syncMeta+Outbox) · Firebase Auth/Sync · Tauri 창 어댑터
│   └── presentation/    # PC(shadcn+Untitled UI SVG+TipTap) · Freeform 보드 · Mobile Material 3
├── src-tauri/           # Rust 프레임리스 창 · 시스템 트레이 · 전역 단축키 · Loopback OAuth 브리지
├── android/             # Capacitor 8 Android 프로젝트 (로컬 서명 .apk 직접 빌드)
├── tests/               # Vitest 단위/통합 (29개) + Playwright E2E (9개)
└── firestore.rules      # UID 본인 격리 Firestore 보안 규칙
```

| 계층 | 허용 의존성 | ESLint 자동 차단 대상 (`eslint.config.js`) |
| :--- | :--- | :--- |
| `domain/` | 순수 TypeScript만 허용 | React, Zustand, Dexie, TipTap, Tauri, Firebase 및 모든 상위 계층 |
| `application/` | `domain/`, `zustand` | React, Dexie, Tauri, Firebase, `infrastructure/`, `presentation/` |
| `infrastructure/` | `domain/ports` 구현체 + 외부 SDK | React, `presentation/` |
| `presentation/` | `application/` 스토어, `domain/models` 타입 | Dexie, Tauri, Firebase, `infrastructure/` 직접 import |

---

## 🔄 동기화 & 로그인 동작 원리

### 오프라인 우선 Outbox & 무손실 충돌 해결

```text
메모 수정(1클릭) → Dexie IndexedDB 즉시 저장 + Outbox 적재 → 상태: "기기에 저장됨"
  → (온라인 & 로그인 시 850ms 디바운스) Firestore 원격 revision 선조회
  → remote.revision <= lastSyncedRevision : 안전 푸시 → 상태: "동기화 완료"
  → remote.revision >  lastSyncedRevision (타 기기 동시 수정) : 덮어쓰기 중단 → 충돌 비교 Dialog 표시
     └─ [현재 기기 유지] / [원격 적용] / [둘 다 남기기 (충돌 사본 생성)] 선택 후 revision+1 재동기화
```

### Tauri Windows `.exe` 시스템 브라우저 Loopback Google 로그인

```text
"Google 계정으로 로그인" 클릭
  → Rust 임시 로컬 서버 바인딩 (127.0.0.1 & [::1] 동시 포트 + 128-bit state nonce)
  → 기본 브라우저(Chrome/Edge)로 http://localhost:<port>/auth 실행 (WebView OAuth 차단 회피)
  → Google 인증 완료 → idToken을 /callback으로 POST (state 검증 후 즉시 서버 종료)
  → WebView Firebase Auth가 signInWithCredential로 세션 저장 & 실시간 Firestore 구독 시작
```

---

## 🚀 빠른 시작 & 빌드 가이드

```bash
# 1. 의존성 설치 및 웹 개발 실행 (http://localhost:1420)
npm install
npm run dev

# 2. 전체 품질 검증 (TypeScript strict + ESLint 계층 검사 + Vitest + 프로덕션 빌드)
npm run verify
npm run test:e2e
```

<details>
<summary><b>Windows 네이티브 <code>.exe</code> / 설치 파일 빌드 (Tauri 2.0)</b></summary>

최초 1회 Rust와 Visual Studio 2022 C++ Build Tools 설치 후 빌드할 수 있습니다.

```powershell
winget install Rustlang.Rustup
winget install --id Microsoft.VisualStudio.2022.BuildTools -e --override "--passive --wait --norestart --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended"

npx tauri dev    # 데스크톱 개발 실행
npx tauri build  # memodesk.exe · NSIS(2.43 MiB) · MSI(3.46 MiB) 생성
```

</details>

<details>
<summary><b>Android 개인용 서명 <code>.apk</code> 로컬 빌드 (Capacitor 8)</b></summary>

JDK 21 + Android SDK Command-line Tools만으로 Android Studio 없이 로컬 PC에서 바로 서명된 `.apk`를 빌드합니다.

```powershell
npm run android:sync
$env:JAVA_HOME = "<JDK_21_경로>"
Set-Location android
.\gradlew.bat assembleRelease   # android/app/build/outputs/apk/release/app-release.apk (5.58 MiB)
```

자세한 서명 키 생성·Firebase SHA-1 등록 및 휴대폰 연동 절차는 [ANDROID_SETUP.md](./ANDROID_SETUP.md)를 참고하세요.

</details>

<details>
<summary><b>Firebase Google 로그인 &amp; 클라우드 동기화 3분 연결</b></summary>

1. Firebase 콘솔에서 웹 앱 생성 → **Authentication (Google)** 활성화 → **Cloud Firestore** 생성 후 [firestore.rules](./firestore.rules) 게시
2. 실행 중인 MemoDesk 상단 우측 **동기화 배지(`기기에 저장됨`)** 클릭 → `firebaseConfig` 스니펫을 그대로 붙여넣고 저장 *(재빌드 불필요)*
3. 상세 단계는 [FIREBASE_SETUP.md](./FIREBASE_SETUP.md) 참고

</details>

---

## ⌨️ 단축키 & 환경 설정

| 단축키 / 제스처 | 동작 |
| :--- | :--- |
| `Ctrl + K` | 커맨드 팔레트 (메모 검색·열기, 보드 전환, 프리셋, 테마, 동기화) |
| `Ctrl + Alt + M` | 시스템 트레이에서 MemoDesk 창 전역 소환 / 숨기기 (PC 네이티브) |
| `F11` / 상단 빈 영역 더블클릭 | 전체화면 전환 / 작업표시줄 유지 창 최대화·복원 (`□` ↔ `❐`) |
| `Esc` | 집중 확대 모드 · 커맨드 팔레트 · 동기화 모달 닫기 |
| `Alt + 카드 드래그` / 하단 경계 더블클릭 | 자유 크기 보드 1px 정밀 이동 / 카드 세로 높이 내용 자동 맞춤 |

| 환경 변수 (`.env.local` 선택) | 설명 |
| :--- | :--- |
| `VITE_FIREBASE_API_KEY` · `AUTH_DOMAIN` · `PROJECT_ID` · `APP_ID` | 빌드 시 기본 Firebase 프로젝트 내장용 *(미설정 시 앱 내 동기화 모달에서 런타임 입력 가능)* |
| `VITE_FIREBASE_STORAGE_BUCKET` · `MESSAGING_SENDER_ID` | 선택 메타데이터 항목 ([.env.example](./.env.example) 참고) |

---

## ✅ 자동 검증 현황 & 🛠️ 핵심 기술 결정

| 검증 항목 | 실측 결과 | 비고 |
| :--- | :---: | :--- |
| **TypeScript Strict** | **0 errors** | `noUncheckedIndexedAccess` 포함 전체 엄격 검사 |
| **ESLint 4계층 경계** | **0 errors · 0 warnings** | `domain` 순수성 및 역방향 import 자동 차단 |
| **Vitest 단위 · 통합** | **7개 파일 · 31/31 PASS** | 분할 트리, 자유 보드 패커, 생명주기, 동기화 병합, 버전 비교, 스토어 통합 |
| **Playwright E2E** | **9/9 PASS** | Edge WebView2 엔진 기준 1클릭 편집·보관함·휴지통·리사이즈·충돌 UI |
| **Windows 릴리스 번들** | **NSIS 2.43 MiB · MSI 3.46 MiB** | Tauri 2.0 최적화 릴리스 (Rust 경고 0건) |
| **Android 릴리스 APK** | **서명 APK 5.58 MiB** | Capacitor 8 + Credential Manager 네이티브 Google 로그인 (`apksigner` 검증 완료) |

- **`client_secret` 없는 데스크톱 Google 로그인**: Tauri WebView의 Google OAuth 차단(`403 disallowed_useragent`)을 피하기 위해 Rust IPv4/IPv6 Dual-Stack Loopback 서버(`http://localhost:<port>`)로 기본 브라우저 인증 후 `signInWithCredential`을 연결해 별도 OAuth 시크릿 없이 동작하게 설계했습니다.
- **E2E로 포착한 IndexedDB 탭 순서 버그 해결**: `Dexie.toArray()`가 기본키 문자열 순으로 반환해 새로고침 시 작업공간 탭 순서가 뒤바뀌는 문제를 E2E에서 발견하고, `Workspace.order` 정렬과 `activeWorkspaceId` 영속화로 해결했습니다.
- **프레임리스 창 최대화 시 작업표시줄 보호**: `setFullscreen(true)`가 작업표시줄을 덮는 문제를 `toggleMaximize()` + `onResized` 상태 동기화로 분리해 작업표시줄을 유지하면서 `□` ↔ `❐` 아이콘이 실시간 전환되도록 개선했습니다.
- **무손실 동시 수정 감지**: Dexie v2 `syncMeta`에 `lastSyncedRevision`을 추적해, 다른 기기가 먼저 수정한 문서는 덮어쓰지 않고 줄 단위 Diff 비교와 사본 생성으로 안전하게 해결합니다.

---

## 🔒 데이터 저장 및 보안 정책

- **로컬 저장소**: 작성된 개인 메모는 프로젝트 폴더가 아닌 OS 사용자 영역의 IndexedDB(WebView2 프로필)에 저장됩니다.
- **클라우드 격리**: Firestore [firestore.rules](./firestore.rules)에서 `request.auth != null && request.auth.uid == userId`를 강제해 로그인한 본인 계정 외 접근을 원천 차단합니다.
- **공개 저장소 보호**: [.gitignore](./.gitignore)로 개인 백업 JSON(`memodesk-backup*.json`), `.env*`, Firebase/Android 서명 키, 빌드 바이너리를 차단하며, [AGENTS.md](./AGENTS.md) 규칙에 따라 모든 `git push` 전 민감정보 스캔 및 사용자 승인을 거칩니다.

---

## 📚 주요 문서 인덱스

| 문서 | 설명 |
| :--- | :--- |
| [SPEC.md](./SPEC.md) | 최종 제품 기획 · 기술 스택 · Hexagonal 아키텍처 · Phase 1~3 마일스톤 명세 |
| [FIREBASE_SETUP.md](./FIREBASE_SETUP.md) | Firebase 무료 플랜 Google 로그인 & Firestore 3분 연동 가이드 |
| [ANDROID_SETUP.md](./ANDROID_SETUP.md) | Android `.apk` 로컬 빌드 · 서명 키 · 네이티브 Google 로그인 설정 가이드 |
| [firestore.rules](./firestore.rules) | 본인 UID 전용 Cloud Firestore 보안 규칙 |
| [CHANGELOG.md](./CHANGELOG.md) | 최신순 변경 이력 · 사용자 피드백 반영 내역 · `/grill-me` 설계 결정(ADR) |
| [AGENTS.md](./AGENTS.md) | 푸시 전 필수 보안 검수 절차 및 아키텍처·기록 워크스페이스 규칙 |
| [LICENSE](./LICENSE) | MemoDesk 라이선스 (`PolyForm Noncommercial 1.0.0`) |
| [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md) | 서드파티 오픈소스 라이브러리 및 아이콘 라이선스 고지 |
| [mockup/figma-kit.html](./mockup/figma-kit.html) | 확정 기준 UI 목업 (shadcn/ui PC + Material 3 Mobile 인터랙티브 프리뷰) |

---

## 📄 라이선스 & 릴리스 안내

- **라이선스**: 본 프로젝트는 [PolyForm Noncommercial License 1.0.0](./LICENSE) 하에 배포됩니다.
  - **비상업적 목적(개인·학습·연구·비영리)**의 사용·수정·재배포는 무료로 허용됩니다.
  - 배포 시 출처 고지(`Required Notice: Copyright (c) 2026 Alexandros509 (MemoDesk)`)와 라이선스 원문을 함께 유지해야 하며, **모든 상업적 이용은 금지**됩니다.
- **서드파티 오픈소스 고지**: 포함된 오픈소스 패키지 및 아이콘 라이선스 내역은 [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)에 명시되어 있습니다.
- **인앱 업데이트 & 릴리스**:
  - **PC (`.exe`)**: 앱 내 동기화 모달의 **업데이트 확인** 또는 자동 알림을 통해 GitHub Releases의 Ed25519 서명 검증 후 1클릭 자동 다운로드 및 재시작을 지원합니다. *(코드서명 인증서가 없는 개인 빌드 특성상 최초 실행 시 Windows SmartScreen 안내가 표시되면 `추가 정보 → 실행`으로 진행할 수 있습니다.)*
  - **Android (`.apk`)**: 새 버전 감지 시 앱 안에서 `.apk`를 자동 다운로드한 뒤 Android 시스템 업데이트 설치 창을 바로 열어 기존 메모와 로그인을 유지한 채 덮어쓰기 업데이트합니다.
