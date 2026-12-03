# MemoDesk (가칭: 메모데스크) — 최종 기획 및 기술 아키텍처 명세서

> **하나의 창, 여러 메모, 항상 남아 있는 보관함 + PC(`.exe`) · 개인용 Android(`.apk`) 연동**
> 기준 UI 목업: [mockup/figma-kit.html](./mockup/figma-kit.html)

---

## 1. 핵심 원칙

1. **메모 본체와 화면 배치의 분리**: 메모를 작업대 화면에서 닫아도 보관함에는 그대로 남아 있다.
2. **작업공간(Workspace) 탭 중심**: 상단 탭은 ‘업무 · 아이디어 · 개인’ 등 작업공간 전환 용도로만 쓰며, 개별 메모마다 탭을 늘리지 않는다.
3. **원클릭 즉시 편집 (스티커 메모 UX)**: 다단계 진입(투클릭 이상) 없이 보드 위 메모 본문을 클릭/탭하는 즉시 커서가 들어가 작성·수정된다.
4. **단일 창 유지 (PC)**: 메모를 여러 개 열거나 확대해도 운영체제 창은 하나이며 `Alt+Tab` 항목은 늘어나지 않는다.

---

## 2. 확정 기술 스택

| 영역 | 확정 선택 | 역할 및 선정 이유 |
| :--- | :--- | :--- |
| **코어 프론트엔드** | React 19 + TypeScript (`strict: true`) + Vite | PC·모바일 UI 및 도메인·유스케이스 단일 코드베이스 100% 공유 |
| **PC 데스크톱 (`.exe`)** | Tauri 2.0 | 가벼운 용량·낮은 메모리·네이티브 프레임리스 창·트레이·항상 위 고정·전역 단축키 |
| **Android 모바일 (`.apk`)** | Capacitor | 동일 웹 빌드 결과물 패키징 + 네이티브 Google 로그인 안정성, 로컬 PC 직접 빌드 단독 |
| **UI 디자인 시스템** | Tailwind CSS + shadcn/ui (Radix UI + `cmdk`) + 동일 토큰 경량 Material 3 모바일 뷰 | PC는 shadcn/ui 정밀 톤 + `Ctrl+K` 커맨드 팔레트, 모바일은 Material 3(Docked Search Pill, Filter Chip, Expressive FAB Menu) |
| **아이콘** | 사용자 `2차-048-untitled-ui-icons` 원본 SVG 컴포넌트 내장 | 이모지 제거, PC·모바일 일관된 라인 벡터 아이콘 |
| **리치 에디터 & 저장 포맷** | TipTap (ProseMirror) ↔ **표준 GFM Markdown (`contentMd`)** + `plainText` 파생 | 클릭 즉시 WYSIWYG 편집, 도메인 에디터 독립성, 깔끔한 충돌 줄 Diff 및 백업 가독성 |
| **상태 관리 & 로컬 저장소** | Zustand + **Dexie.js (IndexedDB + Outbox 동기화 큐)** | 웹·PC·Android 단일 Repository Adapter, 오프라인 작성·재시작 복원·4단계 동기화 토대 |
| **인증 · 클라우드 동기화** | Firebase (Auth + Cloud Firestore) | 본인 Google 계정 전용 프로젝트 + `request.auth.uid == userId` 보안 규칙 |
| **품질 · 자동 검증** | TypeScript `strict` + **Vitest** (도메인/유스케이스 단위) + **ESLint 계층 경계 차단** + **Playwright E2E** | 핵심 UX·아키텍처 규칙 회귀 방지 |

---

## 3. 아키텍처 설계 (경량 Hexagonal + DDD Lite)

외부 프레임워크(React, Tauri, Capacitor, Dexie, Firebase, TipTap)를 교체하거나 확장해도 핵심 비즈니스 규칙이 흔들리지 않도록 **안쪽(`domain`)을 향한 단방향 의존성(DIP)**을 유지하며, ESLint 규칙으로 계층 위반 import를 빌드·린트 단계에서 차단한다.

### 3.1 디렉터리 구조

```text
MemoDesk/
├── SPEC.md
├── mockup/
│   ├── index.html                   # 1차 기본 목업
│   └── figma-kit.html               # 확정 기준 UI 목업 (shadcn + Untitled UI + M3)
├── src/
│   ├── domain/                      # [순수 TypeScript — 외부 프레임워크 의존성 0%]
│   │   ├── models/                  # Memo, Workspace, SplitNode, LayoutPreset, SyncStatus, ThemeSettings
│   │   ├── value-objects/           # Branded Types (MemoId, WorkspaceId, LeafId, Revision)
│   │   ├── services/                # splitTree.ts (이진 분할/병합/리사이즈/스왑 순수 연산),
│   │   │                            # memoLifecycle.ts (닫기/보관/휴지통/복원 규칙),
│   │   │                            # conflictDetector.ts (revision 충돌 판정 & 줄 단위 Diff),
│   │   │                            # backupCodec.ts (JSON 백업 스키마 검증·직렬화)
│   │   └── ports/                   # MemoRepository, WorkspaceRepository, OutboxPort,
│   │                                # SyncPort, AuthPort, PlatformWindowPort, BackupPort
│   ├── application/                 # [유스케이스 & 상태 오케스트레이션]
│   │   ├── seed/                    # initialData.ts (초기 예시 시드)
│   │   └── store/                   # useMemoDeskStore.ts (Zustand 스토어·유스케이스 단일 진입점)
│   ├── infrastructure/              # [Port Adapter 구현체 — 교체 가능]
│   │   ├── persistence/             # dexieDb.ts, dexieRepositories.ts (Dexie v2 + Outbox + syncMeta)
│   │   ├── sync/                    # firebaseRuntime.ts, firebaseAuthAdapter.ts, firebaseSyncAdapter.ts
│   │   ├── platform/                # platformWindowAdapter.ts, appUpdaterAdapter.ts
│   │   └── backup/                  # browserBackupAdapter.ts (JSON 백업 내보내기)
│   └── presentation/                # [React UI — 도메인 로직 직접 작성 금지]
│       ├── theme/                   # light / paper (미세 그레인) / dark CSS 토큰
│       ├── components/
│       │   ├── ui/                  # primitives.tsx (Radix Popover/AlertDialog/Slider + 커스텀 버튼/탭)
│       │   ├── icons/               # Untitled UI (2차-048) 원본 SVG React 컴포넌트
│       │   ├── editor/              # MemoMarkdownEditor.tsx + markdownCodec.ts (TipTap ↔ GFM Markdown)
│       │   ├── board/               # SplitTreeView.tsx, FreeformCanvasBoard.tsx, MemoTileCard.tsx
│       │   ├── sidebar/             # SidebarForge.tsx (검색/정렬/전체·보관·휴지통 일괄 정리)
│       │   ├── modals/              # AppModals.tsx (CommandPalette Ctrl+K, Conflict/Delete Dialog), SyncAccountModal.tsx
│       │   └── mobile/              # MobileM3Shell.tsx (DockedSearch, FilterChips, 키보드 슬림 바, FAB)
│       └── App.tsx                  # 뷰포트/플랫폼 감지 → PC Desktop Shell / Mobile M3 Shell
├── src-tauri/                       # Phase 1: Windows .exe (프레임리스, 트레이, 항상 위, 전역 단축키)
├── android/                         # Phase 3: Capacitor Android 프로젝트 (로컬 직접 .apk 빌드)
├── tests/
│   ├── unit/                        # Vitest: domain 순수 연산 & application 유스케이스 테스트
│   └── e2e/                         # Playwright: 핵심 UX 시나리오 자동화 검증
└── package.json
```

### 3.2 계층 의존성 규칙 (ESLint 강제)
* `domain/` → 어떤 계층·외부 UI/DB/OS 라이브러리도 import 불가 (순수 TS만 허용).
* `application/` → `domain/`과 상태 관리 라이브러리(`zustand`)만 import 가능. `infrastructure/` 구체 클래스·`presentation/` import 금지.
* `infrastructure/` → `domain/ports` 구현. `presentation/` import 금지.
* `presentation/` → `application/` 스토어와 `domain/` 타입·순수 헬퍼(값 객체·순수 조회/포맷 서비스)만 참조. `infrastructure/` 및 외부 DB·OS·클라우드 SDK 직접 호출 금지 (앱 부트스트랩 `src/main.tsx` DI 컨테이너에서만 어댑터 조립).

---

## 4. UI / UX 명세 (기준: `mockup/figma-kit.html`)

### 4.1 PC 데스크톱 (`.exe` — shadcn/ui + Fluent 2 + Untitled UI)
* **제목 표시줄 없는 일반 창 (`decorations: false`)**:
  * 상단 최소 44px 반투명 크롬 바: 좌측 `보관함` 사이드바 토글 + 작업공간 전환 탭(`업무 · 아이디어 · 개인` + `+`), 중앙 창 이동 드래그 영역(더블클릭 시 최대화/복원), 우측 `분할 | 자유 크기` 모드 전환 · 빈 칸 정리(빈 칸 존재 시 자동 표시) · `Ctrl+K` · `배치` Popover · `스타일` Popover · 도움말 · 1클릭 `동기화` 버튼 · Fluent 2 Presence `동기화 상태` 배지 · 모서리 미니 창 컨트롤(`항상 위 고정`, `최소화`, `창 최대화/복원(□↔❐)`, `트레이로 닫기`). 버튼 내부 글자는 항상 한 줄이며, 폭이 부족하면 아이콘·툴팁으로 축약하고 도구 묶음을 두 번째 행으로 이동한다. 공간 탭은 가로 스크롤을 사용한다. *(전체화면은 `F11` 단축키로 분리)*
  * **시스템 트레이 상주**: 닫기 버튼 클릭 시 백그라운드 유지, 트레이 아이콘 클릭 또는 **전역 단축키(`Ctrl+Alt+M`)**로 즉시 토글, 트레이 컨텍스트 메뉴에서 완전 종료.
* **겹치지 않는 이진 분할 타일링**:
  * 프리셋(`2열`, `3열`, `2×2`, `대형1+소형2`) 즉시 적용 및 임의 칸 가로/세로 분할, 경계선 드래그 리사이즈, 타일 `⋮⋮` 드래그 위치 맞바꾸기.
  * 현재 분할 구조를 이름 붙여 저장·불러오기.
  * 한 메모 집중 확대(같은 창 내부 오버레이, `Esc`로 기존 배치 복원).
* **원클릭 즉시 편집**:
  * 타일 본문 클릭 즉시 TipTap 커서 진입(투클릭 진입 없음). 제목·굵게(`Ctrl+B`)·기울임·취소선(`~~`)·인용(`>`)·구분선(`---`)·목록(중첩 포함)·체크리스트·인라인/블록 코드·링크 지원 (`Ctrl+Shift+S`는 동기화 전용으로 분리).
  * 분할·색상·확대·닫기·삭제 액션은 타일 상단 30px 호버 핸들로 분리해 본문 클릭과 충돌 차단.
  * 본문 첫 화면 줄 `↑` → 같은 메모 제목, 제목 `↓` → 본문. 조합 입력·선택 영역·보조키 입력은 유지한다.
* **자유 크기 배치**: 메모 생성·열기·드롭·이동·크기 조절·내용 높이 맞춤 시 카드가 겹치지 않도록 자동 비켜나며, 기본 `자동 정리`는 각 카드의 가로·세로 크기를 유지한 채 빈틈없이 정돈한다. 전체 재정렬·내용 높이 맞춤은 별도 도구로 제공한다. 공간별 직전 정리 전 위치·크기·쌓임 순서 1회를 저장해 재시작 후에도 복원한다. 창 축소의 화면 맞춤은 원본·DB·Outbox를 변경하지 않고, 사용자가 직접 조절한 항목·축만 새 기준으로 저장한다.
* **`Ctrl+K` 커맨드 팔레트 (shadcn Command)**:
  * 키보드만으로 모든 메모 즉시 검색·열기, 새 메모 작성, 분할 프리셋 전환, 테마 변경 실행.

### 4.2 Android 모바일 (`.apk` — Material 3 Expressive + Untitled UI)
* PC 분할 트리 데이터를 유지한 채 모바일에서는 독립된 **1열 세로 카드 스택** 렌더링.
* 상단 **Material 3 Docked Search Pill** (좌측 보관함 서랍 버튼 + 실시간 검색 + 우측 동기화 Presence 점).
* 작업공간 **Material 3 Filter Chip** 바.
* 카드 본문 탭 시 화면 전환 없이 즉시 인라인 편집 + 카드별 전체화면 집중 확대 버튼.
* `완료`는 마지막 편집을 로컬에 저장한 후 목록으로 돌아간다. 저장 실패 시 편집 화면·내용을 유지하고 재시도를 제공한다. 클라우드 업로드 완료는 기다리지 않는다.
* 우하단 **Material 3 Expressive FAB 메뉴** (`새 메모 바로 쓰기` · `체크리스트 메모` · `보관함에서 열기`).

### 4.3 보관함 · 휴지통 · 테마 · 동기화 · 백업
* **보관함 (Sidebar Forge 스타일)**: 평소 접힘 상태, 열면 제목·본문·태그 실시간 검색, 최근 수정순/이름순 정렬, `전체 · 보관됨 · 휴지통` 탭, 빈 칸/타일로 드래그해 열기.
* **메모·공간 메뉴**: `공간으로 이동`은 출발 공간 표시를 제거하고 목적지에 연다. `다른 공간에도 표시`는 같은 원본을 여러 공간에서 편집한다. 보관함/보드에서 공간 탭으로 드래그해 이동할 수 있다. 모든 공간은 이름 변경·삭제 가능하며 마지막 하나는 유지한다. 공간을 삭제해도 메모는 보관함이나 다른 공간에 남긴다.
* **3가지 동작 분리**:
  1. `화면에서 닫기`: 현재 작업대 칸에서만 제거, 메모 본체 상태(`전체` 또는 `보관됨`)는 그대로 유지.
  2. `보관처리 / 보관 해제`: `보관됨` 탭의 메모를 보드에 열거나 편집·이동·닫기해도 `보관됨` 상태를 유지하며(카드 상단 `보관됨` 배지 + 사이드바 `열림` 배지 표시), PC 카드 호버 바 1클릭 아이콘·PC/모바일 `⋯` 메뉴·사이드바 `보관 해제`로만 상태를 명시 전환한다. `보관처리` 시 화면에서 닫고 **실행 취소(Undo) 토스트**로 즉시 복구할 수 있다.
  3. `삭제`: 휴지통 이동 + 즉시 **실행 취소(Undo) 토스트**.
* **휴지통**: 제목·미리보기·삭제 일시 표시, 복원 시 내용·색상·태그 및 원래 작업공간 배치 회복. 영구 삭제는 휴지통 내부에서만 **대상·개수 확인 Alert Dialog** 후 실행. 자동 비우기 기본 꺼짐.
* **테마 3종**: `밝음(shadcn Light)` · `종이색(Paper Texture 미세 그레인)` · `어둠(Zinc Dark)` + 글꼴 크기·줄 간격·칸 간격 조절. 전체 테마 변경 시에도 **개별 메모 지정 배경색(10종, 로즈·코랄·샌드·그레이 포함) 유지**.
* **도움말·로컬 추천 태그**: 상단 도움말과 커맨드 팔레트에서 단축키·추천 규칙에 접근한다. 기존 태그·등록한 키워드 규칙에서 최대 3개를 제안하고 클릭한 항목만 저장한다. 중복을 제외하며 AI/API·추가 모델 없이 계산한다. 규칙은 편집 가능하다.
* **동기화 & 충돌 해결**: 4단계 상태(`기기에 저장됨 · 동기화 중 · 동기화 완료 · 재시도 필요`), `revision` 기반 충돌 감지 시 양쪽 버전을 보존해 **Alert Dialog 비교 UI**에서 선택·사본 생성.
* **백업/복원**: 전체 메모·작업공간·레이아웃·설정을 단일 JSON 파일로 내보내기/가져오기.

---

## 5. 구현 마일스톤

### Phase 1 — PC 로컬 코어 + 풀스택 테스트 토대 완성 (`.exe`)
1. `Vite + React + TypeScript + Tailwind + shadcn/ui + Tauri 2.0 + Vitest + ESLint + Playwright` 초기화
2. `src/domain/` 순수 모델·이진 분할 트리·생명주기·충돌 Diff·백업 코덱 구현 + Vitest 단위 테스트
3. `src/infrastructure/persistence/` Dexie IndexedDB + Outbox 큐 + `src/application/` 유스케이스·Zustand 스토어
4. `src/presentation/` PC(shadcn/ui + Untitled UI SVG + TipTap Markdown + `Ctrl+K` Command) & 모바일(Material 3 반응형 뷰) 구현
5. `src-tauri/` 제목 표시줄 없는 창, 모서리 컨트롤, 항상 위 고정, 시스템 트레이, 전역 단축키(`Ctrl+Alt+M`) 연동
6. Vitest 단위 테스트 + ESLint 계층 규칙 + Playwright E2E 핵심 시나리오 전체 통과 검증

### Phase 2 — Firebase Google 로그인 & 멀티 디바이스 동기화
1. 본인 Google 계정 Firebase 프로젝트 연결 + Firestore UID 보안 규칙 적용
2. PC Google 로그인(시스템 브라우저 OAuth loopback) + `FirebaseSyncAdapter` 구현
3. Outbox 자동 동기화, 4단계 상태 전환, 동시 수정 충돌 감지 & 비교 선택 UI 실연동 검증

### Phase 3 — 개인용 Android `.apk` 패키징 & 실기기 연동
1. Capacitor Android 프로젝트 추가 (동일 `dist/` 웹 빌드 공유)
2. Android 네이티브 Google 로그인 플러그인 연동
3. 로컬 JDK + Android SDK Command-line Tools로 서명된 개인용 `.apk` 직접 빌드 및 PC-휴대폰 실기기 동기화 검증
