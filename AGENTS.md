# MemoDesk 프로젝트 에이전트 지침 (Workspace Rules)

이 문서는 MemoDesk 저장소에서 작업하는 모든 AI 에이전트가 반드시 준수해야 하는 프로젝트 전용 규칙입니다.

---

## 1. GitHub 푸시 전 필수 보안 검수 및 승인 절차 (CRITICAL)

이 저장소는 공개(Public) GitHub 저장소이므로, **어떠한 경우에도 사용자의 명시적 푸시 승인 없이는 `git push`를 실행하지 않는다.**

매번 GitHub에 푸시하기 전 반드시 아래 4단계를 순서대로 수행한다:

1. **`.gitignore` 최신화 점검**
   - 새로 추가된 패키지, 플랫폼(Tauri/Capacitor/Android), 빌드 산출물, 백업 파일, 로컬 환경 설정이 `.gitignore`에 누락 없이 차단되어 있는지 확인한다.
2. **푸시 대상 파일 및 변경분 전수 확인**
   - `git status -uall --short` 및 `git diff`로 추적·스테이징 대상 파일 목록을 전수 확인한다.
3. **개인정보 · 경로 · 키 · 시크릿 스캔**
   - 스테이징/푸시 대상 파일에 아래 항목이 단 1건이라도 포함되지 않았는지 검사한다:
     - **개인 메모 & 백업 파일**: `memodesk-backup*.json`, `*.backup.json`, 로컬 DB(`*.sqlite*`, `*.db`) *(초기 예시 시드 `src/application/seed/initialData.ts`만 예외)*
     - **API 키 · 인증 비밀값 · 환경 파일**: `.env`, `.env.*`(`.env.example` 제외), 실제 Firebase 키(`AIza...` 등 테스트 더미 제외), `google-services.json`, `GoogleService-Info.plist`, 서비스 계정 키(`*service-account*.json`, `firebase-adminsdk*.json`), 토큰(`gho_`, `ghp_` 등)
     - **앱 서명 키 & 로컬 SDK 경로**: `*.keystore`, `*.jks`, `*.p12`, `*.pem`, `keystore.properties`, `android/local.properties`
     - **개인 PC 절대경로 · OS 사용자명 · 개인 이메일**: `C:\Users\<username>`, `/Users/<username>`, 개인 메일 주소 등
     - **빌드 산출물 & 대용량 바이너리**: `node_modules/`, `dist/`, `src-tauri/target/`, `*.exe`, `*.msi`, `*.apk`, `*.aab`, `*.tsbuildinfo`, 테스트 리포트
4. **검수 결과 보고 → 사용자 명시적 승인 후 푸시**
   - 위 1~3단계 검수 결과(푸시 대상 파일 목록, `.gitignore` 상태, 민감정보 스캔 결과 0건 확인 여부)를 사용자에게 명확히 보고한다.
   - 사용자가 **"푸시해" / "허락" 등 명시적으로 승인한 뒤에만** `git push`를 실행한다.

---

## 2. 프로젝트 아키텍처 & 기록 규칙

- **계층 경계 엄수**: 경량 Hexagonal + DDD Lite (`src/domain` ← `src/application` ← `src/infrastructure` / `src/presentation`) 의존성 방향을 유지하며 `eslint.config.js` 경계 규칙을 우회하지 않는다.
- **변경·피드백 이력 누적**: 주요 기능 추가, UI/UX 피드백 반영, 아키텍처 의사결정은 `CHANGELOG.md` 최상단(최신순)에 기록한다.
- **검증 우선**: 코드 변경 후 `npm run verify`(TypeScript strict + ESLint + Vitest + Build) 및 `npm run test:e2e`(Playwright) 통과를 확인한다.
- **릴리스 검증과 정리**: 서명 검증 결과(`verification.json`)와 배포 파일을 저장소 밖에 보관하고 공개 릴리스의 최종 검증은 `npm run release:verify -- "<보관 폴더>"`로 실행한다. 이 명령이 검증 성공 후에만 로컬 `src-tauri/target`을 자동 정리한다. 초안 검증에는 `--draft`를 붙인다. 실패 시 별도로 캐시를 지우지 않는다.
- **로컬 외부 참조 자산 무수정**: 프로젝트 외부의 디자인 참고 자료(Figma 라이브러리 등)는 절대 수정하지 않는다.
