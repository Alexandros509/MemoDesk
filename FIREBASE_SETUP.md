# MemoDesk Firebase Google 로그인 & 동기화 설정 가이드 (3분 완료)

MemoDesk는 **본인 소유의 Firebase 무료 플랜(Spark)** 프로젝트 하나만 연결하면 PC(`.exe`)·다른 컴퓨터·추후 Android(`.apk`) 간에 메모·보관함·휴지통·작업공간·테마를 실시간으로 동기화합니다.

---

## 1. Firebase 프로젝트 생성 및 웹 앱 등록
1. [Firebase 콘솔](https://console.firebase.google.com/)에 본인 Google 계정으로 로그인 → **프로젝트 추가** (예: `memodesk-personal`).
2. 프로젝트 개요 화면에서 **웹(`</>`) 아이콘** 클릭 → 앱 닉네임 `MemoDesk` 입력 → **앱 등록**.
3. 화면에 표시되는 `const firebaseConfig = { ... };` 코드 블록을 그대로 복사해 둡니다.

## 2. Google 로그인 활성화
1. 좌측 메뉴 **빌드 → Authentication → 시작하기**.
2. **Sign-in method** 탭 → **Google** 선택 → **사용 설정** 켜기 → 지원 이메일 본인 계정 선택 → **저장**.
3. (기본값 확인) **Settings → 승인된 도메인(Authorized domains)** 목록에 `localhost`가 포함되어 있는지 확인합니다. *(기본으로 포함되어 있으며, Tauri 데스크톱 앱의 시스템 브라우저 Loopback 로그인에 사용됩니다.)*

## 3. Cloud Firestore 생성 및 UID 보안 규칙 적용
1. 좌측 메뉴 **빌드 → Firestore Database → 데이터베이스 만들기**.
2. 위치 선택(예: `asia-northeast3 (Seoul)`) → **프로덕션 모드에서 시작** 선택 → 만들기.
3. 상단 **규칙(Rules)** 탭을 열고, 이 프로젝트 루트의 [firestore.rules](./firestore.rules) 내용을 그대로 붙여 넣은 뒤 **게시(Publish)** 클릭:
   ```javascript
   rules_version = '2';

   service cloud.firestore {
     match /databases/{database}/documents {
       match /users/{userId}/{document=**} {
         allow read, write: if request.auth != null && request.auth.uid == userId;
       }
       match /{document=**} {
         allow read, write: if false;
       }
     }
   }
   ```
   > 이 규칙 덕분에 **본인 Google 계정(`uid`)으로 로그인한 기기**만 자신의 메모 데이터에 접근할 수 있습니다.

## 4. MemoDesk에 연결하기 (2가지 중 택 1)

### 방법 A — 실행 중인 앱에서 바로 붙여 넣기 (가장 간편, 재빌드 불필요)
1. `memodesk.exe` (또는 `npm run dev`)를 실행합니다.
2. 상단 우측의 **동기화 배지(`기기에 저장됨`)** 클릭 (또는 `Ctrl+K` → **Google 계정 · 클라우드 동기화 설정**).
3. 1단계에서 복사한 `const firebaseConfig = { ... };` 전체를 그대로 붙여 넣고 **Firebase 연결 저장** 클릭.
4. **Google 계정으로 로그인** 클릭 → 기본 브라우저가 열리면 **Google 계정으로 계속하기** 클릭 → 완료 시 MemoDesk로 자동 복귀하며 동기화가 시작됩니다.

### 방법 B — `.env.local`에 넣어 빌드 시 내장하기 (여러 PC 배포 시 편리)
1. `.env.example`을 `.env.local`로 복사하고 6개 값을 채웁니다.
2. `npx tauri build`를 실행하면 `.exe`에 프로젝트 설정이 기본 내장되어 별도 입력 없이 바로 **Google 계정으로 로그인** 버튼이 표시됩니다.
