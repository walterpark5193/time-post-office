# 시간 우체국 지표 이벤트 설계 (로컬 로깅)

구현: `src/analytics/Analytics.ts` · 저장 키 `time_post_office_analytics_v1` (AppStorage 경유, 토스 Storage 교체 시 그대로 이전)
원칙: 로컬 전용, 네트워크 전송 없음, 개인정보·기기 식별자 없음, 로깅 실패가 게임을 막지 않음.
서버 수집이 필요해지면 아래 이벤트 스키마를 그대로 전송 페이로드로 사용한다.

## 핵심 지표와 정의

| 지표 | 정의 | 기준 |
|---|---|---|
| 완주율 | clears / runs (모드별 분리) | `run_end` 집계(summary) |
| D1 리텐션 | 첫 방문일(firstSeenDate) 다음 날 활성 여부 | `app_open` + activeDays |
| 진화 도달률 | 진화 1회 이상 런 / 전체 런 | `run_end.evolutions > 0` |
| 첫 진화 시각 | `run_end.firstEvolutionSec` 분포(중앙값) | 이벤트 버퍼 표본(최근 500건) |
| 공유율 | 공유 완료(shared+copied) / 전체 런 | `share_result` |
| 공유 클릭률 | share_click / 전체 런 | 버튼 노출 대비 관심도 |

완주율 분모는 `run_start`가 아니라 `run_end`다. 중도 이탈(앱 종료) 런은 분모에 들어가지 않으므로
완주율이 실제보다 높게 나올 수 있다 — 이탈 자체를 보려면 run_start 대비 run_end 비율을 함께 본다.

## 이벤트 목록

| 이벤트 | 시점 | 속성 |
|---|---|---|
| `app_open` | 부팅 1회 (preload 후) | firstSeen, daysSinceFirst |
| `run_start` | 정규/특급 출격, 일일 출격 | mode(normal/quick/daily), stageId, characterId, nightSurcharge, resumed, totalRunsBefore |
| `run_end` | endRun 진입 1회 (연장 근무는 최종 종료 시) | mode, stageId, characterId, cleared, overtime, survivalSec, level, kills, evolutions, firstEvolutionSec(-1=없음), nightSurcharge |
| `evolution` | 진화 확정 시 | mode, weaponId, evolutionId, atSec, runEvolutionIndex |
| `share_click` | 결과 화면 공유 버튼 클릭 | mode, level |
| `share_result` | 공유 종료 | result(shared/copied/cancelled) |

## 저장 구조

```json
{ "version": 1,
  "summary": { "firstSeenDate": "2026-12-24", "activeDays": ["2026-12-24"], "returnedD1": false,
               "runs": 0, "clears": 0, "runsByMode": {}, "clearsByMode": {},
               "runsWithEvolution": 0, "evolutions": 0, "shareClicks": 0, "shares": 0, "appOpens": 0 },
  "events": [ { "n": "run_end", "t": 0, "d": "2026-12-24", "p": { "mode": "quick", "cleared": true } } ] }
```

- 이벤트 링버퍼 최근 500건, 활성일 최근 90일. 집계(summary)는 버퍼가 잘려도 누적 보존.
- 속성값은 문자열(64자 절단)/숫자/불리언만 허용. 손상·미래 버전 저장값은 빈 스토어로 복구.
- 내보내기: `exportAnalyticsJson()` (수동 수집·디버그용, 자동 전송 없음).

## 미구현/후속

- (완료) 이어서 배달 복구 런 `run_start(resumed=true)` 훅, 합체 진화 `evolution` kind=fusion 구분.
- 서버 전송·동의 UI는 출시 채널 확정 후 별도 설계. 그 전까지 데이터는 기기 안에만 남는다.
