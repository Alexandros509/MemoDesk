# MemoDesk (가칭: 메모데스크)

> 하나의 창, 여러 메모, 항상 남아 있는 보관함 + PC(`.exe`) · 개인용 Android(`.apk`) 연동

기획 및 아키텍처 상세 명세는 [SPEC.md](./SPEC.md), 기준 UI 목업은 [mockup/figma-kit.html](./mockup/figma-kit.html)을 참고하세요.

---

## 아키텍처 (경량 Hexagonal + DDD Lite)

```text
src/
├── domain/          # 순수 TypeScript (React·Dexie·Tauri·Firebase 의존성 0%)
├── application/     # Zustand 스토어 & 유스케이스 오케스트레이션
├── infrastructure/  # Dexie IndexedDB + Outbox, Tauri/Web 창, 백업, 동기화 어댑터
└── presentation/    # PC(shadcn/ui + Untitled UI SVG + TipTap) & 모바일(Material 3)
```

계층 간 역참조(예: `domain/`이 React/Dexie를 import하거나 `presentation/`이 `infrastructure/`를 직접 참조하는 경우)는 `eslint.config.js`에서 자동으로 차단합니다.

---

## 개발 및 검증 명령어

```bash
# 의존성 설치
npm install

# 웹 개발 서버 실행 (http://localhost:1420)
npm run dev

# 전체 품질 검증 (TypeScript strict + ESLint 계층 검사 + Vitest 단위 테스트 + 프로덕션 빌드)
npm run verify

# Playwright E2E 브라우저 테스트 (Edge WebView2 엔진 기준)
npm run test:e2e
```

---

## Windows `.exe` 빌드 (Tauri 2.0)

`src-tauri/`에 제목 표시줄 없는 단일 창(`decorations: false`), 시스템 트레이 상주, 항상 위 고정, 전역 호출 단축키(`Ctrl+Alt+M`) 구성이 준비되어 있습니다.

PC에 Rust가 아직 없다면 아래 명령어로 Rust와 Visual Studio C++ Build Tools를 설치한 뒤 Tauri 빌드를 실행할 수 있습니다.

```powershell
winget install Rustlang.Rustup
winget install Microsoft.VisualStudio.2022.BuildTools --override "--quiet --wait --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended"
npm install -D @tauri-apps/cli
npx tauri dev    # 데스크톱 개발 실행
npx tauri build  # Windows .exe / 설치파일 생성
```

---

## Google 로그인 & Firebase 클라우드 동기화 (Phase 2)

- 상단 동기화 배지(`기기에 저장됨`) 또는 `Ctrl+K` → **Google 계정 · 클라우드 동기화 설정**에서 Firebase 웹 앱 설정을 붙여 넣거나 `.env.local`([.env.example](./.env.example) 참고)로 연결할 수 있습니다.
- 데스크톱 `.exe`에서는 내장 WebView 대신 **시스템 브라우저 Loopback OAuth 브리지(`http://localhost:<port>`)**를 통해 안전하게 Google 로그인을 수행합니다.
- 상세 설정 절차 및 `uid` 격리 보안 규칙은 [FIREBASE_SETUP.md](./FIREBASE_SETUP.md)와 [firestore.rules](./firestore.rules)를 참고하세요.
