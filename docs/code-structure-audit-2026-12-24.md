# 코드 구조 심층 분석 (2026-12-24)

## 규모
- GameScene.ts 15,409줄, 메서드 약 347개, 단일 클래스 (315행~끝)
- main.css 5,776줄, engine.json 4,651줄, types.ts 1,194줄, loadConfig.ts 1,293줄
- 나머지 모듈은 대부분 300줄 이하로 잘 분리됨 (render/, save/, game/, ui/)

## 강점
- innerHTML 0건 (XSS 표면 없음), any 1건뿐 (SaveManager.migrate)
- 타이머 3종 모두 clearTimeout 관리, rAF 단일 루프 + 고정 스텝
- 설정값 engine.json 외부화, 타입 정의 분리

## 리스크
1. GameScene 거대 클래스: UI 렌더·시뮬레이션·입력·저장 연동 혼재. 분리 후보: HUD/결과 화면 렌더, 선택 카드 생성, 보스 패턴. 단, 대규모 분리는 회귀 위험이 커서 출시 후 단계적 권장.
2. getElementById 210회: 매 호출 DOM 탐색. 핫패스(updateHud 등)는 캐싱 후보이나, 요소 재생성 시점과 얽혀 있어 개별 검증 필요.
3. addEventListener 63회, remove는 2회: 씬이 앱 수명과 같아 현재 누수 아님. 씬 재생성 구조로 바뀌면 정리 필요.
4. SaveManager.migrate(any): unknown 전환 시도 시 내부 필드 접근 20여 곳 타입 오류 — 전용 마이그레이션 타입 정의 후 전환 권장.
5. 매직 넘버: 대부분 engine.json에 있으나 렌더 임계값 등 일부 코드 잔존. 이번에 글로우/링 임계값 상수화.

## 이번 개선
- STAMP_GLOW_FULL_MAX / ENEMY_RING_FULL_MAX 상수화
