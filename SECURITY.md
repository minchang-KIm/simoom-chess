# 보안 정책 / Security policy

## 취약점 신고 / Reporting a vulnerability

- 저장소의 **Security → Report a vulnerability**(비공개 신고)를 이용해 주십시오. 공개 이슈에는 재현 방법이나 공격 코드를 올리지 말아 주십시오.
- 비공개 신고가 열려 있지 않다면, 세부 내용 없이 "보안 연락 요청"이라는 제목의 이슈만 남겨 주시면 연락 방법을 안내하겠습니다.
- 지원 대상은 가장 최근 릴리스와 `main` 브랜치입니다.

Please use **Security → Report a vulnerability** (private reporting) on this repository. Do not post exploit details in a public issue. If private reporting is unavailable, open an issue titled "security contact request" with no details. Only the latest release and `main` are supported.

## 이 게임이 다루는 것 / What the game handles

- 계정, 결제, 서버 측 개인 정보가 없습니다. 설정, 기보 보관함, 진행 기록은 기기의 로컬 저장소에만 남습니다.
- 외부와 통신하는 경우는 세 가지입니다.
  - 온라인 대전(직접 연결 또는 전용 서버)
  - 데스크톱·안드로이드 앱의 업데이트 확인(GitHub Releases)
  - 웹 버전의 새 빌드 확인(같은 출처의 `version.json`, `sw.js`)
- 분석, 리뷰, 봇은 모두 기기 안의 Stockfish(WebAssembly)로 계산합니다.

## 적용한 보호 장치 / Safeguards

### 클라이언트

- **콘텐츠 보안 정책(CSP)**: 스크립트와 스타일은 앱 자체 파일만 허용합니다(`script-src 'self' 'wasm-unsafe-eval'`, `style-src 'self'`). 인라인 스크립트·스타일, `eval`, 외부 글꼴·CDN을 쓰지 않습니다. 정책은 빌드할 때 `index.html`에 넣으므로 헤더를 설정할 수 없는 정적 호스팅에서도 적용됩니다.
- **출력 이스케이프**: 화면의 모든 문자열은 `src/core/html.ts`의 템플릿을 거치며, 상대 이름, 불러온 PGN, 저장소에서 읽은 값은 예외 없이 이스케이프됩니다.
- **입력 검증**: 설정과 저장 데이터는 읽을 때마다 형식과 범위를 확인합니다. PGN과 FEN은 자체 파서로 읽고 크기를 제한합니다. 초대 코드는 URL의 해시(`#join=`)로만 받아 서버로 전송되지 않습니다.
- **외부 요청 제한**: 업데이트 확인은 이 저장소의 릴리스 주소로 시작하는 링크만 받아들입니다.

### 온라인 대전

- **직접 연결(P2P)**: 두 브라우저가 WebRTC(DTLS 암호화)로 직접 통신합니다. 연결을 맺는 데 필요한 정보만 공개 Nostr 중계 서버를 거치며, 초대 방에서는 방 코드로 만든 키로 이 정보를 한 번 더 암호화합니다. 방 코드는 시스템 난수로 만듭니다.
- **좌석 고정**: 대국이 시작되면 검증된 상대 식별자만 같은 자리로 다시 들어올 수 있습니다. 제3자가 코드를 알아도 진행 중인 대국에 끼어들 수 없습니다.
- **상호 검증**: 심판 서버가 없으므로 양쪽 클라이언트가 상대의 수와 시계를 각자 규칙으로 검증합니다. 규칙에 어긋난 수는 받아들이지 않습니다.
- **한계**: 직접 연결의 특성상 상대가 내 IP 주소를 볼 수 있습니다. 엔진 사용 같은 부정행위는 막지 못합니다. 공정성이 중요한 대회에는 전용 서버(`server/`)를 쓰십시오.
- **전용 서버**: 수와 시계를 서버가 판정합니다. GET/HEAD만 허용하는 정적 서버, 보안 헤더, 경로 탈출 차단, WebSocket 출처 허용 목록, IP당·전체 연결 수 제한, 메시지 크기·빈도 제한을 둡니다.

### 데스크톱 앱

- 게임 화면은 패키지 안의 파일만 `app://` 전용 스킴으로 불러옵니다. 원격 코드를 실행하지 않습니다.
- 렌더러는 샌드박스와 컨텍스트 격리 상태로 실행되며 Node.js 접근이 없습니다. 메인 프로세스와의 통로는 업데이트 확인·설치 호출 세 가지뿐이고, 호출한 프레임의 출처를 확인합니다.
- 새 창, 다른 주소로의 이동, 웹뷰를 모두 막았습니다. 외부로 여는 링크는 이 저장소와 게임 사이트로 제한합니다. 권한 요청은 전체 화면과 클립보드 쓰기만 허용합니다.
- Electron 퓨즈로 `ELECTRON_RUN_AS_NODE`, `NODE_OPTIONS`, 디버그 인자를 끄고 asar 밖의 코드를 불러오지 못하게 했습니다.

### 배포

- 릴리스 파일은 이 저장소의 GitHub Actions에서만 만들어지며, `SHA256SUMS.txt`와 빌드 출처 증명(attestation)을 함께 올립니다. `gh attestation verify <파일> -R minchang-KIm/simoom-chess`로 확인할 수 있습니다.
- 워크플로는 최소 권한으로 실행되고, 사용하는 액션은 커밋 해시로 고정했습니다. Dependabot과 CodeQL이 의존성과 코드를 점검합니다.
- 데스크톱 자동 업데이트는 HTTPS로 받은 `latest.yml`의 SHA-512와 내려받은 파일을 대조합니다.

## 알려진 한계 / Known limitations

- **코드 서명 없음**: Windows와 macOS 패키지는 유료 인증서로 서명하지 않았습니다. 처음 실행할 때 운영체제의 경고가 나타납니다. macOS 빌드는 임시(ad-hoc) 서명만 되어 있어 앱 안에서 자동으로 교체할 수 없으므로, 새 버전 안내와 내려받기 링크를 보여 줍니다.
- **안드로이드 서명 키**: 저장소에 서명 키(Actions 시크릿)가 등록되지 않으면 릴리스 APK는 매번 다른 디버그 키로 서명됩니다. 이 경우 기존 설치본 위에 덮어 설치할 수 없습니다. 설정 방법은 `docs/RELEASING.md`에 있습니다.
- **빌드 도구의 권고 사항**: `npm audit`이 패키징 도구(electron-builder가 쓰는 `tar`, `minimatch`)에 대해 보고하는 항목은 빌드 시에만 쓰이고 배포물에 들어가지 않습니다. 배포물에 들어가는 의존성은 CI에서 `npm audit --omit=dev`로 매번 확인합니다.
