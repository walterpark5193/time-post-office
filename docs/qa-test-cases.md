# 시간 우체국 QA 테스트 케이스 전수

실행: `npm test` (저장소 루트에서). 총 251개 — pass 251, todo 0, fail 0 (2026-12-24 기준).

## 자동화 구성

| 파일 | 개수 | 범위 |
|---|---|---|
| tests/app-storage.test.ts | 15 | AppStorage 큐·flush·백엔드 교체·저장 키 전수(22개) |
| tests/save-manager.test.ts | 4 | migrate 기본·정제·구매 |
| tests/qa-core.test.ts | 91 | SpatialGrid, Pools 8종, DailyChallenge, Letters, Mastery |
| tests/qa-save.test.ts | 93 | RunCheckpoint sanitize·악용 방지, SaveManager migrate/load/경제/import, Journal, SkillTree, Stages |
| tests/qa-config.test.ts | 48 | engine.json 무결성·변조 거부 20종, 에셋 아틀라스 참조 |

개별 실행: `npm run test:storage|test:save|test:qa-core|test:qa-save|test:qa-config`

## 발견·수정

- 저장 키 누락 버그: `time_post_office_quick_build_v1`(특급 빌드 선택)이 APP_STORAGE_KEYS preload 목록에 없어 토스 Storage 전환 시 유실될 수 있었음 → 목록 추가(22개), 테스트 기대값 갱신.
- 병행 작업 중 수정돼 회귀 테스트로 전환된 것: buyUpgrade NaN/음수 비용, addStamps(NaN), unlockCharacter 음수 비용, unlockedCharacters 중복, import 시 가져온 purchases 신뢰(위조 권한), 체크포인트 개연성 검증 부재.

## 잔존 잠재 버그 — 수정 완료 (2026-12-24)

1. Journal.commitRun/commitClear: 미등록 stageId 유령 기록 생성 방지, evolvedWeapons floor.
2. FieldItem/Destructible cap=0+recycleOldest 시 spawn -1 반환.
3. sanitizeLetters 목표 NaN 시 fragments 정수 보장.
4. orderedContracts 중복 characterId dedupe.
5. 전 풀 release(범위 밖 id) 무시 — freeStack 오염·count 감소 방지.
6. SpatialGrid 같은 idx 중복 insert 무시 — 자기 순환 방지.
7. 정책 일치: Enemy/Projectile recycleOldest 시 가장 오래된 비보스/투사체 재사용, HazardZone skip 시 -1.

전부 회귀 테스트로 고정(todo 0). 주의: hazardZones 정책이 engine.json 'skip'이라 포화 시 장판 재사용이 아닌 스폰 생략으로 동작이 바뀜.

## 수동 QA (자동화 불가 — 실기기)

- iPhone 실기기: FPS(후반 밀집), 글로우 체감, 터치 타깃, WebAudio 잠금 해제, 강제종료 후 이어서 배달 복구
- 토스 WebView: QR 테스트 체크리스트(드라이브 토스준비-09) 참조 — 공유 버튼, AppStorage flush, 종료 모달
- 특급 배달 초반 난이도 하네스 재측정(스폰 간격 변경 반영)
