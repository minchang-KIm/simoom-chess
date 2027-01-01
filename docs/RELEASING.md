# 릴리스 절차 / Releasing

## 새 버전 내기

1. `package.json`의 `version`을 올리고(`npm version <x.y.z> --no-git-tag-version`), `CHANGELOG.md`에 같은 번호의 절을 추가합니다.
2. `npm run lint && npm test`로 확인한 뒤 `main`에 올립니다.
3. 릴리스를 시작합니다. 두 방법 중 하나를 씁니다.
   - GitHub의 **Actions → Release → Run workflow**(브랜치 `main`)를 누릅니다. 릴리스와 태그 `v<버전>`이 함께 만들어집니다.
   - 또는 태그를 직접 올립니다.

     ```bash
     git tag v1.2.0
     git push origin v1.2.0
     ```

4. `Release` 워크플로가 Windows, macOS, Linux, Android 패키지와 웹 묶음을 만들고 GitHub 릴리스로 공개합니다. 태그와 `package.json`의 버전이 다르거나 `CHANGELOG.md`에 해당 절이 없으면 중단됩니다.
5. 한 번 공개한 버전은 다시 만들지 않습니다. 이미 공개된 버전으로 워크플로를 다시 실행하면 첫 단계에서 멈춥니다. 파일을 바꿔야 하면(서명 키를 나중에 등록한 경우 포함) 버전을 올려 새 릴리스를 냅니다. 설치된 앱은 버전 번호로 업데이트를 판단하므로, 같은 번호의 파일을 바꿔도 기존 사용자에게 전달되지 않습니다.
6. 공개된 릴리스가 곧 업데이트 신호입니다. Windows와 Linux AppImage는 스스로 받아 교체하고, macOS·deb·Android는 앱 안에서 새 버전 안내와 내려받기 링크를 보여 줍니다.

패키징 파일(`electron-builder.yml`, `desktop/`, `android/`, `scripts/` 등)을 고쳐 `main`에 올리면 `Packages` 워크플로가 네 플랫폼의 패키지를 미리 만들어 봅니다. 결과물은 해당 실행의 Artifacts에서 내려받아 시험할 수 있고, 릴리스로 공개되지는 않습니다.

웹 사이트는 태그와 무관하게 `main`에 올릴 때마다 `Pages` 워크플로가 `gh-pages` 브랜치를 새 빌드로 바꿉니다. 열려 있던 화면은 새 빌드를 백그라운드로 받아 둔 뒤 "새로 고쳐 업데이트"를 안내합니다.

## 저장소에서 한 번만 해 둘 설정

### GitHub Pages

Settings → Pages → Build and deployment에서 Source를 **Deploy from a branch**, Branch를 **gh-pages / (root)** 로 둡니다. 주소는 `https://minchang-kim.github.io/simoom-chess/`입니다.

### 안드로이드 서명 키

서명 키가 없으면 릴리스의 APK는 매번 새로 만든 디버그 키로 서명됩니다(파일 이름 끝이 `-android-debug.apk`). 이 APK는 이전 설치본 위에 설치되지 않으므로, 업데이트가 이어지게 하려면 키를 한 번 만들어 시크릿으로 등록합니다. **키 파일과 비밀번호는 저장소에 올리지 말고 따로 보관하십시오. 잃어버리면 같은 앱으로 업데이트를 낼 수 없습니다.**

```bash
# 1) 키 만들기 (JDK의 keytool)
keytool -genkeypair -v -keystore simoom-release.jks -alias simoom -keyalg RSA -keysize 4096 -validity 10000

# 2) 시크릿 등록 (GitHub CLI)
base64 -w0 simoom-release.jks | gh secret set ANDROID_KEYSTORE_BASE64 -R minchang-KIm/simoom-chess   # macOS: base64 -i simoom-release.jks
gh secret set ANDROID_KEYSTORE_PASSWORD -R minchang-KIm/simoom-chess
gh secret set ANDROID_KEY_ALIAS -R minchang-KIm/simoom-chess --body simoom
gh secret set ANDROID_KEY_PASSWORD -R minchang-KIm/simoom-chess
```

등록한 뒤의 릴리스부터 `SIMOOM-<버전>-android.apk`가 같은 키로 서명됩니다.

### 비공개 취약점 신고

Settings → Code security → Private vulnerability reporting을 켜 두면 `SECURITY.md`의 안내대로 신고를 받을 수 있습니다.

## 코드 서명 (선택)

지금의 데스크톱 패키지는 유료 인증서 없이 만듭니다.

- **Windows**: 서명이 없어 SmartScreen 경고가 나옵니다. 인증서를 마련하면 `CSC_LINK`, `CSC_KEY_PASSWORD` 시크릿을 `Release` 워크플로의 패키징 단계에 넘기면 됩니다.
- **macOS**: 임시(ad-hoc) 서명이라 Gatekeeper 확인이 필요하고 앱 안 자동 교체를 쓸 수 없습니다. Apple Developer ID가 있으면 `electron-builder.yml`의 `mac.identity`를 지우고 서명·공증 시크릿을 추가한 뒤, `zip` 대상을 더해 자동 업데이트를 켤 수 있습니다.
- **iOS**: App Store 배포에는 Apple 개발자 계정이 필요합니다. 그 전까지는 Safari의 "홈 화면에 추가"로 웹 버전을 설치해 쓸 수 있습니다.

## 내 컴퓨터에서 패키지 만들기

```bash
npm ci
npm run dist:desktop        # 현재 운영체제용 패키지를 release/ 에 만듭니다
npm run build:mobile        # Node.js 24 이상. android/ 에 웹 자산을 넣습니다
cd android && ./gradlew assembleDebug
```
