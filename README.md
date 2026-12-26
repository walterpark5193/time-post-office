# 시간 우체국 (Time Post Office) — 2단계 진화·보스·메타

뱀파이어 서바이벌 스타일 웹 게임 **시간 우체국**입니다.
1단계 플레이 코어 위에 **2단계: 무기 진화 15종·보스 8종·메타(기념 우표/캐릭터 해금)**가 들어갔습니다.
(이동만 조작·자동 공격, 15분 런. 실제 아트·스테이지 3종은 다음 단계)

- 스택: **TypeScript + Vite + HTML5 Canvas 2D** (프레임워크 없음)
- 렌더: 단일 아틀라스 + 9인자 `drawImage`, `shadowBlur`/`filter`/`createRadialGradient`/`fillText` 0회
- 물리: 고정 스텝 60Hz + 누적기(최대 5스텝), TypedArray SoA 고정 풀, 64px 공간 해시
- 벤치 씬은 `?bench=1` 에서만 **동적 로드**됩니다. 본게임 번들에는 포함되지 않습니다.

## 빠른 시작

```bash
npm ci            # 의존성 설치 (package-lock.json 기준)
npm run dev       # http://localhost:5173/time-post-office/?bench=1
npm run typecheck # tsc --noEmit
npm run build     # typecheck + vite build → dist/
npm run preview   # 빌드 결과 확인
```

PC 데스크톱 래퍼(Electron, 스팀·스토브용 `.exe` 프로토타입):

```bash
npm run build:desktop    # VITE_BUILD_TARGET=desktop → dist-desktop/
npm run desktop:install  # desktop/ 의존성 설치 (최초 1회)
npm run desktop:dev      # Electron 창으로 실행
npm run desktop:pack:win # Windows NSIS·portable 패키징 (Windows 권장)
```

자세한 동작·저장 위치·다음 단계는 [`desktop/README.md`](desktop/README.md) 를 보세요.

`npm run dev` 로 본게임이 바로 실행됩니다. 벤치는 주소 끝에 **`?bench=1`**, 디버그 패널은 **`?debug=1`** 을 붙이세요.
GitHub Pages 배포 주소는 `https://<user>.github.io/time-post-office/?bench=1` 입니다.

## 폴더 구조

```
index.html                 # 캔버스·벤치 HUD·모달 마크업 (Vite 엔트리)
src/
  main.ts                  # ?bench=1 판별 → 벤치 씬 동적 import / 본게임 플레이스홀더
  styles/main.css          # 정적 CSS (Tailwind CDN·Google Fonts 없음)
  config/
    engine.json            # 모든 엔진·전투·풀·벤치 수치 (단일 관리)
    types.ts               # engine.json 수치 + 저장 스키마 타입
    loadConfig.ts          # JSON → EngineConfig 단일 진입점
  core/
    SpatialGrid.ts         # 64px 셀 균일 공간 해시 (제로 얼로케이션 연결 리스트)
    Engine.ts              # 본게임 엔트리 — 벤치 코드 정적 import 없음
  game/GameScene.ts        # 플레이 코어 + 진화·보스·메타
  ecs/Pools.ts             # 적·투사체·우표·파티클·데미지숫자·장판 SoA 풀 + 고갈 정책
  render/
    SpriteAtlas.ts         # 19종 단일 아틀라스 (실제 배율로 베이킹)
    BitmapNumberAtlas.ts   # 데미지 숫자 비트맵 아틀라스
  input/InputManager.ts    # WASD/방향키 + 플로팅 조이스틱(Pointer Events)
  audio/AudioUnlock.ts     # 첫 제스처에서 AudioContext 잠금 해제
  save/SaveManager.ts      # localStorage v2 + 마이그레이션 + Base64 코드
  save/RunCheckpoint.ts    # 「이어서 배달」 체크포인트 (메타 세이브와 키 분리 · v2 검증)
  ui/
    PopupGuard.ts          # 레벨업 카드 350ms 잠금 + down→up 동일 카드 가드
    repoSnippets.ts        # '저장소 파일' 뷰어 (실제 파일을 ?raw 로 읽음)
  bench/
    BenchScene.ts          # Phase 0 벤치 씬 (?bench=1 전용, 동적 청크)
    BenchMetrics.ts        # 10초 링버퍼·p95·<30fps 지속 계측
desktop/                   # PC 래퍼(Electron) — main.cjs·preload.cjs·package.json·build/아이콘
desktop/README.md          # 데스크톱 빌드·실행·저장 위치·Steamworks/스토브 다음 단계
scripts/subset-font.mjs    # Pretendard 사용 글자만 서브셋 → public/fonts
public/fonts/tpo-subset.woff2
.github/workflows/deploy.yml
```

## 무기 융합 규칙

새 기본 무기를 낼 때는 융합 1개를 반드시 함께 낸다 — 시작 무기는 그 캐릭터가 뽑을 수 있는 일반 무기와 짝짓고,
결과물은 `fusionOnly`(Lv.8 고정 · 추가 승급 불가), 한 무기의 융합 참여는 최대 2개, 아이콘은 `fuse:A+B` 합성이다.
전문과 현재 구성(무기 84종 · 융합 30종)은 [`docs/weapon-fusion-rule.md`](docs/weapon-fusion-rule.md),
규칙 강제 테스트는 `tests/weapon-fusion-coverage.test.ts`(`npm run test:weapon-fusion-coverage`)다.

## 무기 태그 8분류 · 세트 시너지 설계

무기 카드의 태그 칩(`.card-axis`)은 **폭발 · 투사 · 추적 · 근접 · 궤도 · 제어 · 소환 · 배달 노선** 8개 큰 분류로 묶는다
(내부 `behavior` 33종과 전투 수치는 그대로). 8개 분류 정의 표·behavior 전수 매핑·색 토큰·아이콘·향후 2세트 / 3세트
시너지 초안(미구현)은 [`docs/weapon-tag-synergy-plan.md`](docs/weapon-tag-synergy-plan.md),
데이터·아이콘은 `src/game/weaponTags.ts` · `src/ui/axisIcons.ts`, 테스트는 `tests/weapon-tags.test.ts`
(`npm run test:weapon-tags`)다.

## 벤치 측정

1. PC에서 `npm run dev` → 같은 Wi-Fi의 휴대폰에서 `http://<PC IP>:5173/time-post-office/?bench=1`
   (또는 `npm run build && npm run preview`)
2. 시작 버튼 → 10초 측정 → **리포트 복사** 로 결과를 공유

판정 기준(모바일): 10초 평균 **≥ 50fps**, 최근 1초 이동평균 **<30fps 지속 < 1초**.
업데이트 평균/p95 **≤ 4ms**, 렌더 평균/p95 **≤ 8ms**. 렌더 ms는 CPU 제출 시간이며 GPU 실행 시간은 포함하지 않습니다.

리포트에는 부하(적 150 · 투사체 300 · 우표 500 · 장판 3)와 함께
**자석 144px(Lv.5 최악, 기본 64px) · 조회 7×7칸** 조건이 명시됩니다.

## 폰트 (Pretendard 서브셋 하나)

`public/fonts/tpo-subset.woff2` 는 저장소에 포함되어 있고, UI 문자열이 바뀌면 다시 만들 수 있습니다.
제목·라벨·숫자·본문 전부 `TpoPretendard` 한 글꼴을 쓰며, Pretendard 가변 글꼴(wght 400~800)을 서브셋해 한 파일로 굵기를 낸다.

```bash
# 원본: https://github.com/orioncactus/pretendard (SIL Open Font License 1.1)
# assets/fonts/PretendardVariable.ttf 에 두고 (저장소에 커밋하지 않음)
npm run subset-font
```

## 배포 (GitHub Pages)

`.github/workflows/deploy.yml`

- `main` 에 머지(push)되면 `npm ci → typecheck → build → Pages 업로드/배포`
- PR 에서는 **빌드·타입체크만** 수행(배포 없음) → 머지 전 체크로 사용
- 저장소 Settings → Pages → **Source: GitHub Actions** 로 설정해야 배포가 동작합니다.

## 브랜치 보호

"main 직접 푸시 금지 / PR 필수"는 워크플로로 강제할 수 없습니다. 저장소 설정으로 지정합니다.
(1인 저장소이므로 승인 인원은 0으로 두고, PR + 'build' 체크 통과만 요구합니다)

```bash
gh api -X PUT repos/<owner>/time-post-office/branches/main/protection \
  -F required_status_checks[strict]=true \
  -F 'required_status_checks[contexts][]=build' \
  -F enforce_admins=true \
  -F required_pull_request_reviews[required_approving_review_count]=0 \
  -F restrictions=
```

## Phase 0 재검수 Minor 8건 반영 위치

| # | 항목 | 위치 |
| --- | --- | --- |
| 1 | 카드 밖으로 밀어낸 뒤 떼도 선택되던 문제 → pointerup 좌표 + 이탈 시 무장 해제 | `src/ui/PopupGuard.ts` (`isPointInsideRect`, `pointerleave`/`pointermove`) |
| 2 | 무음 버퍼를 `await resume()` 전에 재생 + 300ms 타임아웃 경쟁 | `src/audio/AudioUnlock.ts` (`playSilentPulse`, `resumeWithTimeout`) |
| 3 | `maxAtlasScale` 3 → 4, 배율 불일치 시 스무딩 ON | `src/config/engine.json`, `src/bench/BenchScene.ts` (`render`) |
| 4 | 숫자 아틀라스 resize 시 0.05 배율 가드 | `src/render/BitmapNumberAtlas.ts` (`bake`) |
| 5 | 손상 테스트 `?bench=1` 전용 + 현재 저장 별도 키 보관 | `src/bench/BenchScene.ts`, `src/save/SaveManager.ts` (`stashBeforeCorruptTest`) |
| 6 | 모달 열림 중 ESC/P 재개 토글 차단 | `src/bench/BenchScene.ts` (`togglePause`, `isBlockingModalOpen`) |
| 7 | 벤치 리포트에 "자석 144(최악)" 명시 | `src/bench/BenchScene.ts` (리포트 문자열) |
| 8 | Actions Pages 배포 + `npm ci`(lock 파일) + 브랜치 보호 안내 | `.github/workflows/deploy.yml`, `package-lock.json`, 이 문서 |

## 확정 사항 (변경 금지)

순수 뱀서 스타일 · 웹 브라우저 · 이동만 조작/자동 공격 · 방치형 배제 · 런타임 15분 ·
하이브리드 클리어(13:00 보스/15:00 생존) · MVP 캐릭터 6명 · 스테이지 5종 · 일반 적 26종(본관 10·조선 한양 4·서부 황야 4·대항해 항구 4·미래 궤도 우체국 4, 맵별 전용) ·
보스 8종(공통 3:30·7:00·10:00 + 맵별 13:00 최종 보스 5종) ·
톤 "따뜻한데 웃긴". 수치는 `src/config/engine.json` 에서만 바꿉니다.

## 라이선스

코드: 사내/개인 프로젝트 (UNLICENSED). 폰트: Pretendard (SIL Open Font License 1.1).

## 1단계 플레이 코어

- 플레이어: 이동(WASD/방향키 + 플로팅 조이스틱), 체력, 피격 i-frame 0.5초,
  적별 접촉 쿨타임 0.4초, 사망/15:00 생존 클리어 화면
- 적 4종(구겨진 편지·찢어진 사진·잉크 괴물·스팸 전단지 원거리) + 엘리트(90초 간격),
  화면 밖 링 스폰, 시간 경과에 따라 스폰·체력 스케일링
- 자동공격: 시작 무기 택배 상자 + 공통 무기 9종, 패시브 8종
  (수치는 `engine.json` game 섹션 데이터 테이블, Lv.1 수치는 제안값)
- 경험치: 필요 EXP = 5 + 레벨×3, 우표 드롭(1/2/3, 엘리트 15/20), 자석 수집
- 레벨업 3지선다(350ms 입력 가드 재사용), 무기 Lv.1→8 성장 배율(v1.2 1.3절),
  무기/패시브 각 6슬롯
- HUD: 타이머·체력·레벨·EXP 바·빌드 표시
- 디버그 패널: 배속(1x/4x/10x)·강제 레벨업·적 대량 스폰·무적·적 HP 1 (`?debug=1` 또는 HUD 버튼)
  — `?debug=1` 로 들어가면 **적 HP 1이 기본으로 켜지고**, '적 HP 1 토글' 버튼으로 끌 수 있다
  (일반 플레이는 `?debug=1` 이 없으므로 영향 없음)

## 2단계 진화·보스·메타

- **진화 15종**: 무기 Lv.8 + 대응 패시브 Lv.1 이상 상태에서 소포 상자(엘리트·보스 드롭)
  획득 시 진화. 후보 2개 이상이면 350ms 가드 선택 팝업, 진화 시 소인 문구 연출.
  진화 불가 시 상자는 기념 우표 +15로 대체. 조합·배율은 `engine.json` `game.evolutions` (제안값).
- **보스 8종**: 모든 맵 공통 3:30 분류기 골렘(돌진/조준 부채꼴/택배 비) · 7:00 반송왕(돌진/택배 비/소인 찍기) · 10:00 보관소 감시자(소인 찍기/방사형/소환/조준 부채꼴)
  + 맵별 13:00 최종 보스 5종 — 본관 망각의 사서 · 조선 한양 통금 파발대감 · 서부 황야 황야 특급 기관장 · 대항해 항구 폭풍의 우편선장 · 미래 궤도 영원의 우체국장 (`game.bosses[].stageId` 로 그 맵 전용).
  처치 시 소포 상자 3개, 13:00 최종 보스 처치 시 상자 개봉 후 즉시 클리어. 미처치 시 15:00 생존 클리어.
  보스 HP 바 HUD 표시. 아트 아틀라스 `atlas-v2` 96프레임(2048×3072 · 8열×12행 · 캐릭터 24·일반 적 52·엘리트 4·보스 16).
- **메타**: 기념 우표 — 클리어 100, 13:00 최종 보스 처치 +50, 사망 floor(생존 분×5).
  저장 스키마 v3 (`unlockedCharacters` 등, v2 자동 마이그레이션).
- **캐릭터 선택**: 민준 기본 해금, 한결/제시/엘리자베스/레코/노바는 기념 우표로 해금.
  시작 무기 6종(택배 상자/붓/리볼버/증기 우산/잔상 검/홀로그램 드론) 데이터 정의.
- **캐릭터 스킬 12종** (PR #128): 배달원마다 일반 스킬 1개 + 궁극기 1개. 키보드 `Q`(일반 스킬) · `E`(궁극기) · `Space`/`Shift`(대시),
  PC·모바일 모두 우측 하단에 「일반 · 궁극기 / 대시」 2줄 클러스터의 작은 아이콘 버튼(원형 쿨타임 링·남은 초)이 보이고
  클릭/탭으로 발동한다(PC 버튼 모서리에 `Q`/`E`/`Space` 키 캡 힌트). 런 시작·「이어서 배달」 복구 시 준비 상태,
  일반 10~14초·궁극기 45~60초 쿨타임. 수치·설명은 `game.characterSkills`(engine.json) — 도감 배달원 탭에 표시.
  민준 특급 소포/분류 대폭격 · 한결 먹물 파도/농묵 소용돌이 · 제시 관통 사격/연속 사격 ·
  엘리자베스 증기 분사/증기 대폭발 · 레코 잔상 베기/무한 잔상 · 노바 드론 소환/오버클럭.
- **5분 퀵 모드 「특급 배달」** (PR #130): 근무지 선택 화면의 배달 모드 토글(`정규 15분` / `특급 5분`)로 고르는 300초 런.
  무기 슬롯 4(패시브 6 유지) · 시작 무기 Lv.3 · 경험치 ×1.4(소수 carry) · 스폰 간격 0.55→0.30초·배치 2→5 · 분당 HP 스케일 1.10 ·
  맵별 최종 보스 270초 등장·HP ×0.40 · 런 종료 기념 우표 ×0.45(결과 화면 배지). 공통 보스 3:30은 그대로, 7:00·10:00 보스는 나오지 않는다.
  수치는 `game.quickMode`(engine.json) — 정규 배달(15분)은 기존 수치·동작 그대로. 연장 근무·광고 없음.
- 디버그 패널 추가: 보스 강제 소환(공통 4종 + 현재 맵 최종 보스), 진화 강제, 상자 지급, 기념 우표 +100.
