<div align="center">

<img src="app-icon.png" alt="MemoDesk 아이콘" width="84" />

# MemoDesk

**하나의 창, 여러 메모, 항상 남아 있는 보관함**<br/>
**단일 창 · 1클릭 즉시 편집 · 분할 &amp; 자유 크기 보드 · 내 Firebase로 PC·Android 동기화**

*Alt+Tab 창 난립 없이 Windows PC(`.exe`)와 Android(`.apk`)에서 스티커 메모처럼 즉시 쓰고, 기기별 맞춤 동기화와 인앱 자동 업데이트로 안전하게 관리합니다.*

[![GitHub Release](https://img.shields.io/github/v/release/Alexandros509/MemoDesk?style=flat-square&label=Release&color=0969DA)](https://github.com/Alexandros509/MemoDesk/releases/latest)
[![License](https://img.shields.io/badge/License-PolyForm_Noncommercial_1.0.0-6366F1?style=flat-square)](./LICENSE)
![Windows](https://img.shields.io/badge/Windows-x64_.exe_%2F_.msi-0078D4?style=flat-square)
![Android](https://img.shields.io/badge/Android-APK_7.0%2B-16A34A?style=flat-square&logo=android&logoColor=white)
![Vitest](https://img.shields.io/badge/Unit-Vitest_69%2F69-16A34A?style=flat-square&logo=vitest&logoColor=white)
![Playwright](https://img.shields.io/badge/E2E-Playwright_20%2F20-059669?style=flat-square)

![React](https://img.shields.io/badge/React-19-087EA4?style=flat-square&logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Tauri](https://img.shields.io/badge/Tauri-2.0-D97706?style=flat-square&logo=tauri&logoColor=white)
![Capacitor](https://img.shields.io/badge/Capacitor-8-0284C7?style=flat-square&logo=capacitor&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4.0-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)
![TipTap](https://img.shields.io/badge/Editor-TipTap_%E2%86%94_GFM-0F172A?style=flat-square)
![Dexie.js](https://img.shields.io/badge/Local_DB-Dexie.js-7C3AED?style=flat-square)
![Firebase](https://img.shields.io/badge/Cloud-Firebase_Auth_%2B_Firestore-EA580C?style=flat-square&logo=firebase&logoColor=white)

<br/>

[![Windows 다운로드 (v0.4.1 .exe)](https://img.shields.io/badge/Windows_%EB%8B%A4%EC%9A%B4%EB%A1%9C%EB%93%9C-v0.4.1_.exe-0078D4?style=for-the-badge)](https://github.com/Alexandros509/MemoDesk/releases/download/v0.4.1/MemoDesk_0.4.1_x64-setup.exe)
&nbsp;
[![Android 다운로드 (v0.4.1 .apk)](https://img.shields.io/badge/Android_%EB%8B%A4%EC%9A%B4%EB%A1%9C%EB%93%9C-v0.4.1_.apk-16A34A?style=for-the-badge&logo=android&logoColor=white)](https://github.com/Alexandros509/MemoDesk/releases/download/v0.4.1/MemoDesk-v0.4.1-android.apk)
&nbsp;
[![전체 릴리스 (MSI · SHA256)](https://img.shields.io/badge/%EC%A0%84%EC%B2%B4_%EB%A6%B4%EB%A6%AC%EC%8A%A4-MSI_%C2%B7_SHA256-374151?style=for-the-badge&logo=github&logoColor=white)](https://github.com/Alexandros509/MemoDesk/releases/latest)

<sub>Windows 10/11 x64 (NSIS · MSI, 인앱 1클릭 자동 업데이트) &nbsp;·&nbsp; Android 7.0+ (서명 APK, 인앱 APK 업데이터) &nbsp;·&nbsp; <a href="#download">설치 및 SHA-256 무결성 검증 안내</a></sub>

<p>
  <a href="#background">비교·적합성</a> ·
  <a href="#showcase">주요 기능</a> ·
  <a href="#architecture">아키텍처</a> ·
  <a href="#sync">동기화 원리</a> ·
  <a href="#download">다운로드·빌드</a> ·
  <a href="#shortcuts">단축키·설정</a> ·
  <a href="#verification">검증 현황</a> ·
  <a href="#faq">FAQ</a> ·
  <a href="#security">보안</a> ·
  <a href="#docs">문서</a> ·
  <a href="#license">라이선스</a>
</p>

</div>

> [!IMPORTANT]
> **공식 배포처 및 무결성 확인** — MemoDesk 설치 파일은 반드시 공식 저장소 [**Alexandros509/MemoDesk Releases**](https://github.com/Alexandros509/MemoDesk/releases/latest)에서만 다운로드하세요. 배포 바이너리에는 개발자 키나 개인 데이터가 전혀 포함되지 않으며, 함께 제공되는 `SHA256SUMS.txt`로 파일 변조 여부를 직접 검증할 수 있습니다.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/freeform-board-dark.png" />
    <source media="(prefers-color-scheme: light)" srcset=".github/assets/split-board.png" />
    <img src=".github/assets/split-board.png" alt="MemoDesk PC 보드 미리보기" width="73%" align="top" />
  </picture>
  &nbsp;
  <img src=".github/assets/mobile-m3.png" alt="MemoDesk Android Material 3 미리보기" width="23%" align="top" />
</p>

---

<a id="background"></a>
## 📌 프로젝트 배경 및 핵심 원칙

기존 OS 스티커 메모는 메모가 늘어날수록 `Alt+Tab` 창이 난립하고 서로 겹쳐 정리가 어렵습니다. 반대로 대시보드형 메모 앱은 메모를 수정하기까지 여러 번 클릭해야 하는 진입 마찰이 큽니다. **MemoDesk**는 두 문제를 동시에 해결하기 위해 설계되었습니다.

- **메모 본체와 화면 배치의 분리**: 작업대 화면에서 닫아도 메모는 보관함에 영구 유지되며, 보관함에서 끌어놓으면 언제든 다시 열립니다. *(단 한 번도 작성하지 않은 순수 빈 메모·빈 체크박스만 닫기/삭제 시 자동 정리)*
- **1클릭 즉시 편집 (Zero 2-Click)**: 별도 편집 모드 진입 없이 보드 위 본문을 클릭하는 즉시 TipTap 커서가 들어가고 로컬에 0초 자동 저장됩니다.
- **단일 창 + 시스템 트레이 상주**: 메모를 여러 개 열거나 집중 확대해도 OS 창은 1개만 유지되며, 닫기(`×`) 시 트레이로 숨겨져 `Ctrl+Alt+M`으로 즉시 소환됩니다.
- **내 계정 기반 무손실 동기화**: 개발자 서버나 구독료 없이 **본인 소유 Firebase 무료 플랜**으로 PC와 Android를 직접 연결하며, 동시 수정 시 줄 단위 Diff 비교 UI로 유실을 막습니다.

### 기존 메모 앱과 무엇이 다른가요?

| 비교 항목 | OS 기본 스티커 메모 | Notion / Obsidian / xTiles | Google Keep | **MemoDesk** |
| :--- | :--- | :--- | :--- | :--- |
| **다중 메모 동시 편집** | 창 난립 (`Alt+Tab` 혼잡) | 탭 전환 / 투클릭 진입 마찰 | 팝업 모달 1개씩만 편집 | **단일 창 분할 + 자유 크기 1클릭** |
| **닫기 시 메모 보존** | 삭제 시 영구 유실 위험 | 문서 트리 탐색 필요 | 보관 처리 별도 클릭 | **닫아도 보관함 자동 유지 · 휴지통 복구** |
| **데이터 소유 · 비용** | OS 계정 종속 | 유료 플랜 / 외부 서버 | Google 서버 종속 | **로컬 우선 + 본인 Firebase (무료)** |
| **동기화 제어** | 제어 불가 | 상시 자동만 지원 | 상시 자동만 지원 | **PC·모바일 독립 타이밍 설정 (수동 포함)** |

<table>
<tr>
<td width="50%" valign="top">

#### ✅ 이런 분께 딱 맞습니다

- 작업 중 메모 3~4개를 **한 화면에 나란히 띄워놓고** 바로바로 수정하는 분
- 구독료·외부 서버 걱정 없이 **내 Google/Firebase 계정**으로 PC·Android를 연결하고 싶은 분
- 가벼운 `3.5 MB` 네이티브 데스크톱 앱과 `Ctrl+Alt+M` 전역 소환을 선호하는 분

</td>
<td width="50%" valign="top">

#### ➖ 이런 용도라면 다른 도구가 낫습니다

- 수십 명이 동시에 공동 편집하는 팀 위키·데이터베이스 → *Notion*
- 수천 개 마크다운 문서의 그래프 링크·지식 베이스 관리 → *Obsidian*
- iOS(iPhone/iPad) 공식 앱 스토어 버전이 반드시 필요한 경우 → *현재 Windows + Android 지원*

</td>
</tr>
</table>

| 마일스톤 | 핵심 범위 | 상태 |
| :--- | :--- | :---: |
| **Phase 1** | PC 로컬 코어 (분할·자유 크기 보드, TipTap, Dexie, Tauri 2.0 `.exe`) | ✅ 완료 |
| **Phase 2** | Google 로그인 (시스템 브라우저 Loopback) + Firestore 동기화 정책 &amp; 충돌 해결 | ✅ 완료 |
| **Phase 3** | Capacitor 8 Android `.apk` + 네이티브 Google 로그인 + 키보드 툴바/제스처 + PC/Android 인앱 업데이터 | ✅ 완료 |

---

<a id="showcase"></a>
## ✨ 주요 기능 쇼케이스

<table>
<tr>
<td width="42%" valign="middle">

### 1. 겹치지 않는 분할 타일링 &amp; 1클릭 편집

`2열` · `3열` · `2×2` · `1+2` 프리셋과 임의 가로/세로 분할, 경계선 드래그 리사이즈, `⋮⋮` 드래그 위치 맞바꾸기, 빈 칸 1클릭 닫기 및 **빈 메모 칸 한 번에 정리(`빈 칸 정리`)** 를 지원합니다. 좁은 칸에서도 시간이 깨지지 않는 호버 오버레이 헤더와 자동 숨김 스크롤바를 적용했습니다.

</td>
<td width="58%">

<img src=".github/assets/split-board.png" alt="MemoDesk 분할 타일링 보드 (라이트 테마)" width="100%" />

</td>
</tr>
<tr>
<td width="42%" valign="middle">

### 2. 자유 크기 스티커 보드 &amp; 겹침 없는 자동 정리

작업공간별로 **분할 ↔ 자유 크기** 모드를 즉시 전환합니다. 새 메모 생성·드롭·드래그 이동·크기 조절·내용 높이 맞춤 모두 카드가 겹치지 않도록 자동 비켜나며, 기본 **자동 정리**는 각 카드 크기를 유지한 채 빈틈없이 정돈합니다. 직전 정리 전 배치를 공간별 1회 저장해 재시작 후에도 복원하며, 창을 좁혔다 넓히면 직접 바꾸지 않은 배치가 원위치로 돌아옵니다.

</td>
<td width="58%">

<img src=".github/assets/freeform-board-dark.png" alt="MemoDesk 자유 크기 스티커 보드 (다크 테마)" width="100%" />

</td>
</tr>
<tr>
<td width="42%" valign="middle">

### 3. `Ctrl+K` 팔레트 · 충돌 비교 · 기기별 동기화 정책

PC·모바일 각각 독립적으로 **스마트 권장 / 앱 전환 시만 / 완전 수동 / 주기적 배치(15초~5분)** 를 조합할 수 있습니다. 두 기기에서 같은 메모를 동시에 수정하면 내용을 덮어쓰지 않고 **줄 단위 Diff 비교 Dialog**에서 선택하거나 충돌 사본을 생성합니다.

</td>
<td width="58%">

<img src=".github/assets/conflict-dialog.png" alt="MemoDesk 동시 수정 충돌 해결 Diff 다이얼로그" width="100%" />

</td>
</tr>
<tr>
<td width="42%" valign="middle">

### 4. 3종 테마 · 상단 고정·체크리스트 접기 · Obsidian 볼트 연동 &amp; Export

`밝음 · 종이색(미세 그레인) · 어둠` 3종 테마에서도 개별 메모 색상(10종)은 유지되며, **상단 고정(Pin)**, **체크리스트 완료 항목 하단 접기**, **색상·태그 복합 필터**를 PC·Android 모두 지원합니다. PC에서는 기기 로컬 설정으로 **Obsidian 볼트 폴더에 단방향/증분 `.md` 씨앗 내보내기(해시 기반 수정본 보호 · 기존 데일리 노트 `[[링크]]` 자동 추가 · `obsidian://` 바로 열기)**가 가능하며, 전 플랫폼에서 개별 `.md` 공유/저장 및 전체 `.md` ZIP 내보내기를 제공합니다.

</td>
<td width="58%">

<img src=".github/assets/paper-theme-sidebar.png" alt="MemoDesk 종이색 테마 및 영구 보관함 사이드바" width="74%" align="top" />&nbsp;<img src=".github/assets/mobile-m3.png" alt="MemoDesk 모바일 Material 3 UI" width="23%" align="top" />

</td>
</tr>
</table>

---

<a id="architecture"></a>
## 🏗️ 아키텍처 (경량 Hexagonal + DDD Lite)

외부 프레임워크(React, Tauri, Capacitor, Dexie, Firebase, TipTap)를 교체·확장해도 핵심 비즈니스 규칙이 흔들리지 않도록 안쪽(`domain`)을 향한 단방향 의존성(DIP)을 유지합니다.

```mermaid
flowchart TB
    P["Presentation (React 19 UI)<br/>Desktop shadcn · Freeform · Mobile M3 · TipTap"]
    I["Infrastructure (Port Adapters)<br/>Dexie IndexedDB · Firebase · Tauri Loopback · Capacitor APK"]
    A["Application (Zustand Store & UseCases)<br/>DI 포트 조합 · SyncPolicy 스케줄러 · 충돌 해결 큐"]
    D["Domain (순수 TypeScript — 외부 의존성 0%)<br/>splitTree · canvasLayout · memoLifecycle · syncPolicy · syncMerge · semver · Ports"]

    P -->|"store 호출"| A
    A -->|"도메인 규칙 · Port 사용"| D
    I -.->|"Port 구현"| D
```

```text
MemoDesk/
├── src/
│   ├── domain/          # 순수 TS 모델 · 분할 트리 · 자유 보드 패커 · SyncPolicy · 빈 메모 안전망 · semver · Ports
│   ├── application/     # Zustand 스토어 · 유스케이스 · 기기별 동기화 스케줄러 · 초기 예시 시드
│   ├── infrastructure/  # Dexie v2(syncMeta+Outbox) · Firebase Auth/Sync · Tauri/Capacitor/Updater 어댑터
│   └── presentation/    # PC(shadcn+Untitled UI SVG+TipTap) · Freeform 보드 · Mobile Material 3 + 키보드 툴바
├── src-tauri/           # Rust 프레임리스 창 · 단일 인스턴스 · 트레이 · 전역 단축키 · Loopback OAuth · Ed25519 업데이터
├── android/             # Capacitor 8 Android 프로젝트 · ApkUpdaterPlugin.java · Adaptive Icon
├── tests/               # Vitest 단위/통합 (69개) + Playwright E2E (20개) + Rust cargo test (4개)
└── firestore.rules      # UID 본인 격리 Firestore 보안 규칙
```

| 계층 | 허용 의존성 | ESLint 자동 차단 대상 (`eslint.config.js`) |
| :--- | :--- | :--- |
| `domain/` | 순수 TypeScript만 허용 | React, Zustand, Dexie, TipTap, Tauri, Capacitor, Firebase 및 모든 상위 계층 |
| `application/` | `domain/`, `zustand` | React, Dexie, Tauri, Capacitor, Firebase, `infrastructure/`, `presentation/` |
| `infrastructure/` | `domain/ports` 구현체 + 외부 SDK | React, `presentation/` |
| `presentation/` | `application/` 스토어, `domain/` 타입·순수 헬퍼 | Dexie, Tauri, Capacitor, Firebase, `infrastructure/` 직접 import |

### Powered By — 핵심 기술 역할

| 기술 / 서비스 | MemoDesk에서의 역할 |
| :--- | :--- |
| **Tauri 2.0 (Rust)** | 초경량 Windows 네이티브 `.exe`(3.60 MiB), 단일 인스턴스 잠금·저메모리 모드 토글·트레이·전역 단축키, Obsidian 볼트 안전 브리지, Loopback OAuth, Ed25519 자동 업데이터 |
| **Capacitor 8 + Java** | 단일 웹 빌드 재사용 Android `.apk`(5.56 MiB), Credential Manager 네이티브 Google 로그인, `ApkUpdaterPlugin` |
| **TipTap + Marked** | 1클릭 WYSIWYG 즉시 편집 ↔ 에디터 비종속 표준 GFM Markdown 양방향 변환 |
| **Dexie.js (IndexedDB)** | PC·Android·웹 공통 0초 로컬 영속화 + 오프라인 Outbox 큐 + `syncMeta` 충돌 감지 |
| **Firebase (본인 소유)** | Google OAuth 인증 + UID 격리 Cloud Firestore 동기화 (개발자 서버 미경유) |

---

<a id="sync"></a>
## 🔄 동기화 & 로그인 동작 원리

### 로컬 즉시 저장 + 기기별 맞춤 클라우드 동기화 (`SyncPolicy`)

```text
메모 수정(1클릭) → Dexie IndexedDB 0초 즉시 저장 + Outbox 적재 → 상태: "기기에 저장됨 (미동기화 N건)"
  → 기기별 SyncPolicy 트리거(포커스 해제 2~10초 / 앱 열기·전환·종료 / 주기 15초~5분 / 수동 ↻ 버튼) 발동 시
  → Firestore 원격 revision 선조회:
     • remote.revision <= lastSyncedRevision : 안전 푸시 → 상태: "동기화 완료"
     • remote.revision >  lastSyncedRevision (타 기기 동시 수정) : 덮어쓰기 중단 → 줄 단위 Diff 충돌 Dialog
        └─ [현재 기기 유지] / [원격 적용] / [둘 다 남기기 (충돌 사본 생성)] 선택 후 revision+1 안전 재동기화
```

### 플랫폼별 네이티브 Google 로그인 (OAuth `client_secret` 불필요)

```text
[Windows .exe] "Google 계정으로 로그인" 클릭
  → Rust 임시 로컬 서버 바인딩 (127.0.0.1 & [::1] 동시 포트 + 128-bit state nonce)
  → 기본 브라우저(Chrome/Edge)로 http://localhost:<port>/auth 실행 (WebView OAuth 차단 회피)
  → Google 인증 완료 → idToken을 /callback으로 POST (state 검증 후 즉시 서버 종료) → signInWithCredential 세션 저장

[Android .apk] "Google 계정으로 로그인" 클릭
  → Android 네이티브 Credential Manager 계정 선택 시트 → idToken 수신 → signInWithCredential 세션 저장
```

---

<a id="download"></a>
## 🚀 다운로드 & 빠른 시작

### 1. 일반 사용자 설치 ([GitHub Releases v0.4.1](https://github.com/Alexandros509/MemoDesk/releases/latest))

| 플랫폼 | 권장 파일 | 설치 및 자동 업데이트 안내 |
| :--- | :--- | :--- |
| **Windows 10/11 (x64)** | [`MemoDesk_0.4.1_x64-setup.exe`](https://github.com/Alexandros509/MemoDesk/releases/download/v0.4.1/MemoDesk_0.4.1_x64-setup.exe)<br/><sub>(또는 [`MemoDesk_0.4.1_x64_en-US.msi`](https://github.com/Alexandros509/MemoDesk/releases/download/v0.4.1/MemoDesk_0.4.1_x64_en-US.msi))</sub> | 더블클릭 1회 설치(관리자 권한 불필요). 개인 오픈소스 빌드 특성상 첫 실행 시 SmartScreen 경고가 표시되면 **추가 정보 → 실행**으로 진행할 수 있습니다. 이후 새 버전은 앱 내 1클릭 자동 다운로드·재시작을 지원합니다. |
| **Android (7.0 이상)** | [`MemoDesk-v0.4.1-android.apk`](https://github.com/Alexandros509/MemoDesk/releases/download/v0.4.1/MemoDesk-v0.4.1-android.apk) | APK 다운로드 후 실행(최초 1회 **알 수 없는 앱 설치 허용** 필요). 이후 새 버전은 앱 내 `지금 업데이트`로 자동 다운로드 및 설치 창을 바로 열어 기존 데이터를 유지한 채 업데이트합니다. |
| **무결성 검증** | [`SHA256SUMS.txt`](https://github.com/Alexandros509/MemoDesk/releases/download/v0.4.1/SHA256SUMS.txt) | PowerShell `Get-FileHash <파일>` 또는 `sha256sum`으로 배포 해시를 직접 대조할 수 있습니다. |

### 2. 플랫폼별 기능 지원 현황

| 기능 | Windows PC (`.exe`) | Android (`.apk`) | 웹 브라우저 |
| :--- | :---: | :---: | :---: |
| 1클릭 TipTap 편집 · 보관함 · 휴지통 · 3종 테마 | ✅ 완전 지원 | ✅ 완전 지원 | ✅ 완전 지원 |
| 분할 타일링 &amp; 자유 크기 스티커 보드 | ✅ 완전 지원 | 📱 Material 3 1열 스택 | ✅ 반응형 지원 |
| 시스템 트레이 · 전역 소환(`Ctrl+Alt+M`) · 항상 위 | ✅ 네이티브 | — (모바일) | — |
| 키보드 슬림 서식 바 · 헤더 더블탭 확대 · Pull-to-Refresh | — (PC 툴바) | ✅ 네이티브 최적화 | ✅ 모바일 뷰포트 |
| Google 로그인 + 본인 Firebase 기기별 SyncPolicy 동기화 | ✅ Loopback OAuth | ✅ Credential Manager | ✅ 팝업 OAuth |
| 인앱 1클릭 자동 업데이터 | ✅ Ed25519 자동 재시작 | ✅ 인앱 APK 설치 | — (항상 최신) |

### 3. 소스에서 직접 실행 / 빌드 (개발자용)

```bash
# 1. 의존성 설치 및 웹 개발 실행 (http://localhost:1420)
npm install
npm run dev

# 2. 전체 품질 검증 (TypeScript strict + ESLint 계층 검사 + Vitest 69개 + 프로덕션 빌드)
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
npx tauri build  # memodesk.exe · NSIS(3.60 MiB) · MSI(5.29 MiB) + .sig 생성
```

</details>

<details>
<summary><b>Android 개인용 서명 <code>.apk</code> 로컬 빌드 (Capacitor 8)</b></summary>

JDK 21 + Android SDK Command-line Tools만으로 Android Studio 없이 로컬 PC에서 바로 서명된 `.apk`를 빌드합니다.

```powershell
npm run android:sync
$env:JAVA_HOME = "<JDK_21_경로>"
Set-Location android
.\gradlew.bat assembleRelease   # android/app/build/outputs/apk/release/app-release.apk (5.56 MiB)
```

자세한 서명 키 생성·Firebase SHA-1 등록 및 휴대폰 연동 절차는 [ANDROID_SETUP.md](./ANDROID_SETUP.md)를 참고하세요.

</details>

<details>
<summary><b>Firebase Google 로그인 &amp; 클라우드 동기화 3분 연결</b></summary>

1. Firebase 콘솔에서 웹 앱 생성 → **Authentication (Google)** 활성화 → **Cloud Firestore** 생성 후 [firestore.rules](./firestore.rules) 게시
2. 실행 중인 MemoDesk 상단 우측 **동기화 배지(`기기에 저장됨`)** 클릭 → `firebaseConfig` 스니펫을 그대로 붙여넣고 저장 *(재빌드 불필요, Android는 프로젝트 설정에 패키지 `com.memodesk.app` + SHA-1 등록 및 웹 클라이언트 ID 입력)*
3. 상세 단계는 [FIREBASE_SETUP.md](./FIREBASE_SETUP.md) · [ANDROID_SETUP.md](./ANDROID_SETUP.md) 참고

</details>

---

<a id="shortcuts"></a>
## ⌨️ 단축키 · 제스처 & 환경 설정

상단 **도움말(?)** 또는 `Ctrl+K`의 **도움말·단축키·태그 설정**에서 안내와 추천 태그 규칙을 엽니다. 추천은 기존 태그·등록한 키워드로 기기 안에서 계산하며, 누를 때만 적용합니다.

메모의 **⋯ → 공간으로 이동**은 출발 공간에서 메모를 옮깁니다. **다른 공간에도 표시**는 같은 원본을 함께 보여주므로 내용 수정이 공유됩니다. 보관함이나 보드의 메모를 공간 탭에 드래그해도 이동할 수 있습니다. PC에서는 공간 탭을 **우클릭**(모바일은 선택된 탭의 **⋯**)해 이름 변경·삭제를 실행하며, 마지막 공간은 남기고 메모는 보존합니다.

| 단축키 / 제스처 | 동작 |
| :--- | :--- |
| `Ctrl + K` | 커맨드 팔레트 (메모 검색·열기, 보드 전환, 프리셋, 테마, 동기화, 업데이트 확인) |
| `Ctrl + Shift + S` | 지금 클라우드 즉시 동기화 (PC 상단 `동기화` 버튼과 동일) |
| `Ctrl + Alt + M` | 시스템 트레이에서 MemoDesk 창 전역 소환 / 숨기기 (PC 네이티브) |
| `F11` / 상단 빈 영역 더블클릭 | 전체화면 전환 / 작업표시줄 유지 창 최대화·복원 (`□` ↔ `❐`) |
| `Esc` | 집중 확대 모드 · 커맨드 팔레트 · 동기화 모달 닫기 |
| 본문 첫 화면 줄 `↑` / 제목 `↓` | 같은 메모의 제목 / 본문으로 이동 (IME 조합 중 제외) |
| `Alt + 카드 드래그` / 하단 경계 더블클릭 | 자유 크기 보드 1px 정밀 이동 / 카드 세로 높이 내용 자동 맞춤 |
| 모바일 헤더 더블 탭 / 목록 아래로 당기기 | 전체화면 집중 편집 확대·복귀 / Pull-to-Refresh 즉시 클라우드 동기화 |

| 환경 변수 (`.env.local` 선택) | 설명 |
| :--- | :--- |
| `VITE_FIREBASE_API_KEY` · `AUTH_DOMAIN` · `PROJECT_ID` · `APP_ID` | 빌드 시 기본 Firebase 프로젝트 내장용 *(미설정 시 앱 내 동기화 모달에서 런타임 입력 가능)* |
| `VITE_FIREBASE_STORAGE_BUCKET` · `MESSAGING_SENDER_ID` | 선택 메타데이터 항목 ([.env.example](./.env.example) 참고) |

---

<a id="verification"></a>
## ✅ 자동 검증 현황 & 🛠️ 핵심 기술 결정

| 검증 항목 | 실측 결과 | 비고 |
| :--- | :---: | :--- |
| **TypeScript Strict** | **0 errors** | `noUncheckedIndexedAccess` 포함 전체 엄격 검사 |
| **ESLint 4계층 경계** | **0 errors · 0 warnings** | `domain` 순수성 및 역방향 import 자동 차단 |
| **Vitest 단위 · 통합** | **12개 파일 · 82/82 PASS** | 기존 검증 + 원문 순서 보존, 볼트별 장부·v3→v4 이전, 반복 충돌 보호, OFF 대기 취소, 부분 성공·실패 단계 재시도 |
| **Rust 단위 테스트 (`cargo test`)** | **5/5 PASS** | FIPS SHA-256 벡터, 볼트 경로 탈출 차단(Path Traversal), Obsidian 수정본·미소유 동일 파일 보호, 사라진 파일 재생성 보류, 데일리 링크 1회 삽입 |
| **Playwright E2E** | **23/23 PASS** | Microsoft Edge 기준 기존 UI 회귀 + 모바일 완료·목록 복귀 원문 보존, 전부 접힌 메모·코드 원문 보존, 세 테마 선택 버튼 대비 |
| **Windows 릴리스 번들** | **NSIS 3.60 MiB · MSI 5.29 MiB** | Tauri 2.0 최적화 릴리스 + Obsidian 안전 볼트 브리지 + 단일 인스턴스 잠금 + 저메모리 모드 토글 + Ed25519 자동 업데이터 서명 (Rust 경고 0건) |
| **Android 릴리스 APK** | **서명 APK 5.56 MiB** | Capacitor 8 + Credential Manager 네이티브 Google 로그인 + `ApkUpdaterPlugin` (`apksigner` 검증 완료) |

- **v0.4.1 검증 한계**: 연결된 Android 기기가 없어 실제 Android IME·시스템 뒤로가기는 미검증입니다. v3 내보내기 이력은 볼트 출처가 없어 보호 상태로 이전하며, 수동 새 사본·강제 덮어쓰기 선택 후 갱신 대상으로 연결합니다.

- **`client_secret` 없는 데스크톱 Google 로그인**: Tauri WebView의 Google OAuth 차단(`403 disallowed_useragent`)을 피하기 위해 Rust IPv4/IPv6 Dual-Stack Loopback 서버(`http://localhost:<port>`)로 기본 브라우저 인증 후 `signInWithCredential`을 연결해 별도 OAuth 시크릿 없이 동작하게 설계했습니다.
- **기기별 독립 `SyncPolicy` 분리**: 외형 설정(테마·글꼴)은 클라우드로 공유하되, 동기화 타이밍(포커스 해제·앱 전환·실시간 수신·주기적 배치·완전 수동)은 PC와 모바일의 배터리/네트워크 차이를 고려해 각 기기 로컬에 독립 보관합니다.
- **단방향 `hasEverHadContent` 2단계 안전망**: 작성 이력이 없는 순수 빈 메모·빈 체크박스(`- [ ] `)만 닫기/삭제 시 보관함·휴지통 없이 즉시 정리하고, 1글자라도 입력했다가 지운 메모는 휴지통으로 보호해 실수 유실을 원천 차단합니다.
- **프레임리스 창 최대화 &amp; 모바일 키보드 최적화**: PC는 `toggleMaximize()` + `onResized`로 작업표시줄을 보호하고, Android는 카드 `shrink-0` + `autoGrow` + 타이핑 중 상단·FAB 자동 숨김과 키보드 위 슬림 툴바로 작은 화면의 작성 영역을 극대화했습니다.

---

<a id="faq"></a>
## ❓ 자주 묻는 질문 (FAQ)

<details>
<summary><b>Windows에서 설치할 때 "Windows의 PC 보호(SmartScreen)" 경고가 뜨는데 안전한가요?</b></summary>

유료 EV 코드 서명 인증서가 없는 개인 오픈소스 앱은 초기 다운로드 수가 적을 때 Windows SmartScreen이 자동으로 경고를 표시합니다. 공식 [GitHub Releases](https://github.com/Alexandros509/MemoDesk/releases/latest)에서 다운로드한 뒤 `SHA256SUMS.txt` 해시 일치 여부를 확인하시고 **추가 정보 → 실행**을 선택해 설치하실 수 있습니다.

</details>

<details>
<summary><b>소스가 공개되어 있는데 Firebase 연결 시 내 메모가 남에게 노출되거나 해킹당하지 않나요?</b></summary>

MemoDesk에는 개발자의 Firebase 키가 들어있지 않으며, 사용자가 **본인 소유 Firebase 프로젝트**를 직접 연결해 사용합니다. 함께 제공되는 [firestore.rules](./firestore.rules)는 `request.auth.uid == userId`를 서버 측에서 강제하므로 로그인한 본인 Google 계정 외에는 그 누구도 메모를 읽거나 쓸 수 없습니다.

</details>

<details>
<summary><b>PC와 모바일의 동기화 주기를 다르게 설정할 수 있나요?</b></summary>

네! `v0.2.0`부터 동기화 타이밍 설정(포커스 해제 · 앱 전환/종료 · 실시간 자동 수신 · 주기적 배치 · 완전 수동)은 **기기별 로컬에 독립 저장**됩니다. 예를 들어 PC는 *스마트 권장*으로 두고, 휴대폰은 배터리 절약을 위해 *앱 전환 시만* 또는 *완전 수동*으로 따로 운영할 수 있습니다.

</details>

<details>
<summary><b>새 버전이 출시되면 매번 GitHub에서 다시 다운로드해야 하나요?</b></summary>

아니요. PC(`.exe`/`.msi`)는 Ed25519 서명 검증 기반 **1클릭 자동 다운로드·재시작**을 지원하며, Android(`.apk`)도 앱 안에서 진행률 표시와 함께 APK를 자동 다운로드해 시스템 업데이트 설치 창을 바로 띄워줍니다.

</details>

<details>
<summary><b>실수로 메모 내용을 전부 지우고 닫았는데 복구할 수 있나요?</b></summary>

네! 단방향 `hasEverHadContent` 안전망 덕분에 **단 한 번도 내용을 쓴 적 없는 순수 빈 메모·빈 체크박스**만 즉시 영구 정리되며, 이전에 내용이 있던 메모를 비우고 삭제한 경우에는 기존처럼 **휴지통**으로 이동되어 언제든 복원할 수 있습니다.

</details>

<details>
<summary><b>무료로 사용하거나 수정·배포해도 되나요?</b></summary>

개인·학습·연구 등 비상업적 목적의 사용·수정·재배포는 [PolyForm Noncommercial 1.0.0](./LICENSE) 라이선스에 따라 100% 무료입니다. 단, 출처 표시가 필요하며 상업적 이용(유료 판매, 영리 서비스·사내 상업 제품 재패키징 등)은 허용되지 않습니다.

</details>

---

<a id="security"></a>
## 🔒 데이터 저장 및 보안 정책

- **로컬 저장소**: 작성된 개인 메모는 프로젝트 폴더가 아닌 OS 사용자 영역의 IndexedDB(WebView2 / Android WebView 프로필)에 저장됩니다.
- **클라우드 격리**: Firestore [firestore.rules](./firestore.rules)에서 `request.auth != null && request.auth.uid == userId`를 강제해 로그인한 본인 계정 외 접근을 원천 차단합니다.
- **공개 저장소 보호**: [.gitignore](./.gitignore)로 개인 백업 JSON(`memodesk-backup*.json`), `.env*`, Firebase/Android 서명 키, Tauri 개인키, 빌드 바이너리를 차단하며, [AGENTS.md](./AGENTS.md) 규칙에 따라 모든 `git push` 전 민감정보 스캔 및 사용자 승인을 거칩니다.

---

<a id="docs"></a>
## 📚 주요 문서 인덱스

| 문서 | 설명 |
| :--- | :--- |
| [SPEC.md](./SPEC.md) | 최종 제품 기획 · 기술 스택 · Hexagonal 아키텍처 · Phase 1~3 마일스톤 명세 |
| [FIREBASE_SETUP.md](./FIREBASE_SETUP.md) | Firebase 무료 플랜 Google 로그인 &amp; Firestore 3분 연동 가이드 |
| [ANDROID_SETUP.md](./ANDROID_SETUP.md) | Android `.apk` 로컬 빌드 · 서명 키 · Firebase SHA-1 등록 · 실기기 동기화 가이드 |
| [firestore.rules](./firestore.rules) | 본인 UID 전용 Cloud Firestore 보안 규칙 |
| [CHANGELOG.md](./CHANGELOG.md) | 최신순 변경 이력 · 사용자 피드백 반영 내역 · `/grill-me` 설계 결정(ADR) |
| [AGENTS.md](./AGENTS.md) | 푸시 전 필수 보안 검수 절차 및 아키텍처·기록 워크스페이스 규칙 |
| [LICENSE](./LICENSE) | MemoDesk 라이선스 (`PolyForm Noncommercial 1.0.0`) |
| [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md) | 서드파티 오픈소스 라이브러리 및 아이콘 라이선스 고지 |
| [mockup/figma-kit.html](./mockup/figma-kit.html) | 확정 기준 UI 목업 (shadcn/ui PC + Material 3 Mobile 인터랙티브 프리뷰) |

---

<a id="license"></a>
## ⚖️ 라이선스 & 서드파티 고지

MemoDesk 본체 소스 코드는 [**PolyForm Noncommercial License 1.0.0**](./LICENSE) 하에 배포됩니다.

- ✅ **허용**: 개인·학습·연구·비영리 목적의 무료 사용, 소스 수정, 포크 및 비상업 재배포 *(저작권·출처 고지 `Required Notice: Copyright (c) 2026 Alexandros509 (MemoDesk)` 및 라이선스 원문 유지 필수)*
- ❌ **금지**: 상업적 이용, 유료 판매, 영리 서비스·사내 상업 제품으로의 재패키징
- 📦 **서드파티 오픈소스**: React, Tauri, Capacitor, TipTap, Dexie, Zustand, Radix UI, Firebase SDK, Untitled UI Icons 등 포함된 오픈소스 라이브러리 및 아이콘의 라이선스·저작권 고지는 [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)에서 확인할 수 있습니다.
