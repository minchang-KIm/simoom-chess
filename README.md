# SIMOOM: 석상이 싸우는 사막 행성 3D 체스

[![CI](https://github.com/minchang-KIm/simoom-chess/actions/workflows/ci.yml/badge.svg)](https://github.com/minchang-KIm/simoom-chess/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/minchang-KIm/simoom-chess)](https://github.com/minchang-KIm/simoom-chess/releases/latest)
[![License: GPL v3](https://img.shields.io/badge/License-GPLv3-blue.svg)](LICENSE)

![대국 화면](docs/play.jpg)

소금 유목민 **할리트**(백)와 지하 군체 **녹트라**(흑)의 석상이 직접 걷고, 막고, 부서지는 체스 게임입니다. 세계관, 기물, 이름, 소리는 모두 이 저장소에서 새로 만들었습니다.

_Animated 3D chess on an original desert world: Stockfish bots, serverless online play, an analysis board and game review. [English summary](#english) below._

## 바로 하기

| 방법                               | 위치                                                                                                  |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------- |
| **설치 없이 브라우저에서**         | https://minchang-kim.github.io/simoom-chess/                                                          |
| **Windows, macOS, Linux, Android** | [최신 릴리스](https://github.com/minchang-KIm/simoom-chess/releases/latest)에서 기기에 맞는 파일 하나 |

| 기기                  | 받을 파일                                                      | 설치와 업데이트                                                                               |
| --------------------- | -------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Windows 10/11         | `SIMOOM-<버전>-win-x64.exe`                                    | 실행하면 바로 설치됩니다. 새 버전은 앱이 스스로 받아 다시 시작할 때 적용합니다.               |
| macOS (Apple silicon) | `SIMOOM-<버전>-mac-arm64.dmg`                                  | 처음 한 번은 앱을 우클릭해 **열기**를 고릅니다. 새 버전은 앱 안의 안내에서 내려받습니다.      |
| macOS (Intel)         | `SIMOOM-<버전>-mac-x64.dmg`                                    | 위와 같습니다.                                                                                |
| Linux                 | `SIMOOM-<버전>-linux-x86_64.AppImage` 또는 `…-linux-amd64.deb` | AppImage는 `chmod +x` 후 실행하며 스스로 업데이트합니다. deb는 `sudo apt install ./파일.deb`. |
| Android 8 이상        | `SIMOOM-<버전>-android.apk`                                    | 내려받아 설치합니다(출처를 알 수 없는 앱 허용). 새 버전은 앱 안의 안내에서 내려받습니다.      |
| iPhone, iPad          | 웹 버전                                                        | Safari의 공유 → **홈 화면에 추가**로 앱처럼 씁니다.                                           |

패키지는 유료 인증서로 서명하지 않았습니다. Windows에서는 "추가 정보 → 실행", macOS에서는 우클릭 → 열기로 처음 한 번 허용해야 합니다. 내려받은 파일은 릴리스의 `SHA256SUMS.txt`로 확인할 수 있습니다.

## 기능

<details open>
<summary><b>대국</b></summary>

- Stockfish 19 봇 8종: 입문부터 제한 없는 강도까지, 기풍(균형·맹공·수비·변칙)에 따라 수를 고릅니다.
- 침공전: 여덟 상대를 차례로 꺾는 연속 대국.
- 2인 대국(한 화면), 봇끼리의 대국 관전, FEN으로 시작하기.
- 시간 설정, 되돌리기, 힌트, 수 예약, 자동 퀸 승급, 두던 대국 이어하기.

</details>

<details open>
<summary><b>온라인</b></summary>

- **서버 없이 대전**: GitHub Pages 같은 정적 호스팅만으로 동작합니다. 두 기기가 WebRTC로 직접 연결됩니다.
- 빠른 대전: 같은 시간을 고른 사람끼리 자동으로 이어집니다.
- 초대 방: 6자리 코드나 링크를 받은 사람만 들어옵니다.
- 끊기거나 새로 고쳐도 같은 자리로 돌아와 이어 둡니다. 무승부 제안, 기권, 재대국.
- 혼자 시험해 보려면 같은 브라우저에서 탭을 두 개 열어 한쪽에서 초대 방을 만들고 다른 쪽에서 링크를 열면 됩니다. 탭마다 자기 자리를 따로 기억합니다.
- 수와 시계를 서버가 판정해야 한다면 저장소의 전용 서버(`server/`)를 띄워 쓸 수 있습니다.

</details>

<details open>
<summary><b>기보와 분석</b></summary>

- 기보 창: 변화가 있는 수 목록, 오프닝 이름(3,800여 개), 수 이동, 피겨린 표기.
- 분석판: 엔진 후보 수 1~3개, 추천 수 화살표, 형세 막대, 자유로운 수 입력.
- 게임 리뷰: 수마다 등급(묘수·유일한 좋은 수·최선·우수·양호·정석·부정확·실수·블런더)과 정확도, 형세 그래프, 놓친 최선수.
- PGN·FEN 불러오기와 내보내기. Chess.com과 Lichess에서 받은 기보를 그대로 읽습니다.
- 기보 보관함: 끝난 대국과 리뷰 결과를 기기에 60국까지 보관합니다.
- 우클릭으로 칸 강조, 우클릭 끌기로 화살표.

</details>

<details>
<summary><b>연출과 시점</b></summary>

- 기물마다 다른 이동·공격·방어 동작, 미리 쪼개 둔 입체 파편, 체크메이트 때의 사막가오리.
- 자유 회전·확대·이동과 시점 7종(숫자 키 1~7). 전투가 벌어지면 시점이 다가갑니다.
- 석상이 낯설면 표준 체스 기호를 석상 위에 띄울 수 있습니다.

![전투 연출](docs/battle.jpg)

</details>

<details>
<summary><b>설정</b></summary>

- 언어(한국어, English), 화질, 밝기, 하늘, 전투 연출 속도, 화면 흔들림, 좌표.
- 전체 음량, 효과음, 바람 소리.
- 이동 가능 칸 표시, 수 예약, 기보 표기, 형세 막대, 엔진 후보 수, 리뷰 깊이.
- 온라인 연결 방식(자동, 직접 연결, 전용 서버)과 서버 주소.

</details>

![게임 리뷰](docs/review.jpg)

| 홈                        | 세로 화면                                               |
| ------------------------- | ------------------------------------------------------- |
| ![홈 화면](docs/home.jpg) | <img src="docs/mobile.jpg" alt="세로 화면" width="260"> |

## 기물 대응

| 역할   | 할리트 (백)   | 녹트라 (흑)      | 행마와의 연결                  |
| ------ | ------------- | ---------------- | ------------------------------ |
| 킹     | 해시계의 장로 | 심연군주         | 멈추면 세력 전체가 끝나는 중심 |
| 퀸     | 바람술사      | 낫팔의 모체      | 모든 방향으로 활주             |
| 룩     | 걷는 성채     | 기어 다니는 첨탑 | 곧은 길만 걷는 요새            |
| 비숍   | 씨앗 비행정   | 떠도는 심등      | 비스듬한 비행, 몸통의 사선 홈  |
| 나이트 | 뿔영양 창기병 | 굴 파는 독침수   | 뛰어넘기와 땅속 잠행           |
| 폰     | 소금 파수병   | 갑각 노역병      | 한 걸음씩 전진, 승급 시 재조각 |

## 온라인 대전의 동작 방식과 한계

<details>
<summary>직접 연결(P2P)</summary>

- 상대 찾기: 공개 Nostr 중계 서버에 연결 제안을 올려 서로를 찾습니다. 초대 방의 제안은 방 코드로 만든 키로 암호화됩니다.
- 대국: 연결된 뒤의 수, 시계, 제안은 두 기기 사이에서만 오갑니다(WebRTC, DTLS 암호화).
- 판정: 심판 서버가 없으므로 양쪽이 상대의 수와 시계를 각자 검증합니다.
- 한계
  - 상대가 내 IP 주소를 볼 수 있습니다.
  - 양쪽 공유기나 통신망이 직접 연결을 막으면 이어지지 않을 수 있습니다(중계 TURN 서버를 두지 않았습니다).
  - 엔진을 몰래 쓰는 부정행위는 막지 못합니다.
  - 상대가 90초 넘게 돌아오지 않으면 남은 쪽이 이깁니다.
- 한 브라우저의 여러 탭: 대국 중인 자리는 그 탭의 것입니다. 같은 브라우저에서 게임을 하나 더 열어도 진행 중인 대국을 가로채지 않고, 탭을 닫았다가 다시 열면 그 자리를 이어받습니다.

</details>

<details>
<summary>전용 서버</summary>

```bash
npm ci && npm run build
npm start                      # http://localhost:8787 : 게임과 대전 서버를 함께 제공
docker build -t simoom . && docker run -p 8787:8787 simoom
```

- 같은 주소에서 게임을 열면 자동으로 서버 대전을 씁니다. 다른 곳에서 쓰려면 설정 → 온라인에 `wss://주소/ws`를 넣습니다.
- 환경 변수: `PORT`, `ALLOWED_ORIGINS`(쉼표로 구분), `TRUST_PROXY=1`, `MAX_CONN`, `MAX_CONN_PER_IP`.
- 대국을 메모리에 보관하므로 인스턴스 하나로 운영합니다. 계정과 레이팅은 없습니다.

</details>

## 개발

Node.js 22.18 이상이 필요합니다(안드로이드 빌드는 24 이상).

```bash
npm ci
npm run dev          # http://localhost:5173
npm run lint         # 형식 검사와 타입 검사
npm test             # 규칙, 기보, 리뷰, P2P 프로토콜, 번역 표 테스트
npm run build        # 웹 빌드 → dist/
npm run desktop      # 데스크톱 셸로 실행
npm run relay        # P2P를 한 컴퓨터에서 시험할 때 쓰는 로컬 중계 서버
```

```
src/core/      설정, 저장소, 번역, 업데이트, 템플릿
src/chess/     기보 트리, PGN, 엔진, 봇, 리뷰, 오프닝
src/net/       P2P 프로토콜과 연결, 전용 서버 클라이언트
src/scene/     무대·카메라, 석상 동작, 환경, 효과, 소리
src/app/       화면(홈, 대국, 대화 상자), 입력, 온라인 흐름
server/        전용 대전 서버(규칙·시계 판정, 정적 파일)
desktop/       Electron 셸        android/   Capacitor 안드로이드 프로젝트
assets-src/    기물 조형 코드(부호 거리장 → 메시 → GLB)와 아이콘
```

릴리스 절차와 서명 키 설정은 [docs/RELEASING.md](docs/RELEASING.md), 보안 정책은 [SECURITY.md](SECURITY.md), 변경 내역은 [CHANGELOG.md](CHANGELOG.md)에 있습니다.

## English

SIMOOM is a chess game in which statues of two original factions walk, parry and shatter on a desert board.

- **Play now**: https://minchang-kim.github.io/simoom-chess/ or pick the file for your machine from the [latest release](https://github.com/minchang-KIm/simoom-chess/releases/latest) (Windows installer, macOS dmg, Linux AppImage/deb, Android APK).
- **Bots and modes**: eight Stockfish 19 opponents with distinct styles, a raid ladder, two players on one screen, bot-versus-bot viewing.
- **Online without a server**: quick match or invite rooms over direct WebRTC connections, found through public Nostr relays; reconnects to the same seat. A dedicated authoritative server is included for those who want one.
- **Records and analysis**: move list with variations and opening names, analysis board with engine lines and arrows, full game review with accuracy and move grades, PGN/FEN import and export, a local archive.
- **Settings**: Korean and English, graphics, brightness, separate volume controls, notation and more. The interface is keyboard-accessible and adapts to phones.
- **Updates**: the site updates with one reload; the Windows and AppImage builds update themselves; other builds show a download notice.

The packages are not code-signed, so Windows and macOS ask for confirmation on first launch. In peer-to-peer games the opponent can see your IP address, and some networks block direct connections. See [SECURITY.md](SECURITY.md).

## 라이선스

- 게임 코드와 자산: [GPL-3.0-or-later](LICENSE)
- 함께 배포하는 엔진, 라이브러리, 글꼴: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)
