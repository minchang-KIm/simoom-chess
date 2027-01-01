# SIMOOM: 석상이 싸우는 사막 행성 3D 체스

![전투](docs/battle.jpg)

소금 유목민 **할리트**(백)와 지하 군체 **녹트라**(흑)의 석상이 직접 걷고, 막고, 부서지는 체스 게임입니다. 세계관, 기물, 이름, 소리는 모두 이 저장소에서 새로 만든 것입니다.

*An animated 3D chess game on an original desert world. Stockfish bots, online play, free camera. Web, desktop and mobile from one codebase.*

## 기능

- **대국**: Stockfish 19 봇 8종(기풍별 수 선택), 연속 격파 방식의 침공전, 2인 대국, 봇 관전
- **온라인**: 시간별 자동 매칭, 초대 코드, 서버의 수 검증과 시계, 재접속, 무승부 제안, 재대국
- **연출**: 기물별 이동·공격·방어 동작, 사전 절단한 입체 파편, 체크메이트 시 사막가오리 출현
- **시점**: 자유 회전·확대·이동, 프리셋 7종(숫자 키 1~7), 전투 자동 접근
- **보조**: 힌트, 형세 막대, 되돌리기, 기보 탐색, PGN 복사, FEN 시작, 이어하기, 수 예약

## 기물 대응

| 역할 | 할리트 (백) | 녹트라 (흑) | 행마와의 연결 |
|---|---|---|---|
| 킹 | 해시계의 장로 | 심연군주 | 멈추면 세력 전체가 끝나는 중심 |
| 퀸 | 바람술사 | 낫팔의 모체 | 모든 방향으로 활주 |
| 룩 | 걷는 성채 | 기어 다니는 첨탑 | 곧은 길만 걷는 요새 |
| 비숍 | 씨앗 비행정 | 떠도는 심등 | 비스듬한 비행, 몸통의 사선 홈 |
| 나이트 | 뿔영양 창기병 | 굴 파는 독침수 | 뛰어넘기와 땅속 잠행 |
| 폰 | 소금 파수병 | 갑각 노역병 | 한 걸음씩 전진, 승급 시 재조각 |

## 실행

Node.js 22.18 이상이 필요합니다.

```bash
npm ci
npm run build
npm start          # http://localhost:8787 (게임과 대전 서버를 함께 제공)
```

개발할 때는 `npm run server`와 `npm run dev`를 각각 실행합니다.

| 플랫폼 | 방법 |
|---|---|
| 웹, PWA | `npm run build` 후 `dist/` 배포. 오프라인 봇 대국 지원(HTTPS) |
| Windows, macOS, Linux | `npm run desktop` |
| Android | `npm run build && npx cap add android && npx cap open android` |
| iOS | `npm run build && npx cap add ios && npx cap open ios` (macOS, Xcode 필요) |
| 대전 서버 | `docker build -t simoom . && docker run -p 8787:8787 simoom` |

앱에서 온라인 대전을 쓰려면 `VITE_SERVER=wss://내주소/ws npm run build`로 빌드하거나 게임 설정에 서버 주소를 입력합니다. 서버는 대국을 메모리에 보관하므로 인스턴스 하나로 운영해야 하며, 재시작하면 진행 중인 대국이 사라집니다. 계정과 레이팅은 없습니다.

## 구조

```
assets-src/   기물 조형 코드(부호 거리장 → 마칭 큐브 → 간소화 → GLB)와 파편 생성
public/       GLB 모델, Stockfish WASM, PWA 파일
src/          stage(무대·카메라), statues(동작), world(환경), fx, sound, engine, net, main(UI)
server/       rooms(대국 규칙·시계), index(HTTP·WebSocket)
desktop/      Electron 셸
test/         서버 규칙, 엔진, 봇 테스트
```

모델을 수정하려면 `pip install numpy scikit-image fast-simplification` 후 `npm run assets`를 실행합니다. 봇에 표시된 `UCI` 값은 Stockfish의 `UCI_Elo` 설정값이며 사람 대상 레이팅으로 보정한 수치가 아닙니다.

## 라이선스

GPL-3.0-or-later. [Stockfish](https://github.com/official-stockfish/Stockfish)와 [Stockfish.js](https://github.com/nmrugg/stockfish.js)(GPL-3.0)를 포함하므로, 수정본을 배포할 때도 같은 조건으로 소스를 공개해야 합니다. three.js는 MIT, chess.js는 BSD-2-Clause입니다.
