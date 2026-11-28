# MemoDesk Android `.apk` 로컬 빌드 & 실기기 동기화 가이드

MemoDesk는 PC(`.exe`)와 동일한 React/TypeScript 웹 빌드(`dist/`)를 **Capacitor 8**로 패키징해 개인용 Android `.apk`를 로컬 PC에서 직접 생성합니다.

---

## 1. 사전 준비 (최초 1회)
- **JDK 21** (Gradle 8 / Android Gradle Plugin 호환)
- **Android SDK Command-line Tools** (`platform-tools`, `platforms;android-36`, `build-tools;36.0.0`)
- `android/local.properties`에 로컬 SDK 경로 지정 *(Git 추적 제외)*:
  ```properties
  sdk.dir=C\:\\Users\\<YOUR_USER>\\AppData\\Local\\Android\\Sdk
  ```

---

## 2. 개인 서명 키 생성 (최초 1회, Git 제외)
릴리스 `.apk`를 휴대폰에 설치·업데이트하려면 로컬 서명 키스토어가 필요합니다. (`*.keystore`와 `keystore.properties`는 `.gitignore`에 의해 GitHub에 절대 올라가지 않습니다.)

```powershell
# 1) 개인 서명 키스토어 생성
keytool -genkeypair -v -keystore android/memodesk-release.keystore -alias memodesk -keyalg RSA -keysize 2048 -validity 10000

# 2) android/keystore.properties 작성 (Git 제외)
# storeFile=memodesk-release.keystore
# storePassword=<비밀번호>
# keyAlias=memodesk
# keyPassword=<비밀번호>

# 3) Firebase 등록용 SHA-1 지문 확인
keytool -list -v -keystore android/memodesk-release.keystore -alias memodesk
```

---

## 3. 로컬 PC에서 `.apk` 직접 빌드

```powershell
# 웹 빌드 + Capacitor 동기화
npm run android:sync

# JDK 21 지정 후 서명된 Release APK 빌드
$env:JAVA_HOME = "<JDK_21_경로>"
Set-Location android
.\gradlew.bat assembleRelease
```

생성된 `.apk` 파일 경로:
- 서명된 릴리스 APK: `android/app/build/outputs/apk/release/app-release.apk`
- 디버그 APK (`assembleDebug`): `android/app/build/outputs/apk/debug/app-debug.apk`

---

## 4. Android 휴대폰 설치 & PC와 Google 계정 동기화 (2분 설정)

Android WebView에서는 Google 정책상 팝업 로그인이 차단되므로, MemoDesk `.apk`는 **Android 네이티브 Google 계정 선택 창(`Credential Manager`)**을 사용합니다.

1. **Firebase 콘솔 → 프로젝트 설정 → 내 앱 → Android 앱 추가**:
   - **Android 패키지 이름**: `com.memodesk.app`
   - **디버그/릴리스 서명 인증서 SHA-1**: 2단계 `keytool -list -v`에서 출력된 `SHA1` 지문 입력 → 앱 등록 *(이 단계만으로 Google Play Services가 앱 서명을 검증합니다. `google-services.json`이 없어도 APK 빌드는 정상 동작합니다.)*
2. **웹 클라이언트 ID 복사**:
   - Firebase 콘솔 → **Authentication → Sign-in method → Google → 웹 SDK 구성** 펼치기 → **웹 클라이언트 ID** (`*.apps.googleusercontent.com`) 복사
3. **휴대폰에서 설치 및 로그인**:
   - `app-release.apk`를 휴대폰으로 전송(USB / 드라이브 / 카카오톡 내게 보내기 등)해 설치
   - MemoDesk 앱 실행 → 상단 검색바 우측 **동기화 점(●)** 탭
   - `firebaseConfig`와 위에서 복사한 **Android용 Google 웹 클라이언트 ID**를 입력하고 저장 → **Google 계정으로 로그인**
   - PC(`memodesk.exe`)와 동일한 Google 계정으로 로그인되면 메모·보관함·휴지통·테마가 즉시 실시간 동기화됩니다.
