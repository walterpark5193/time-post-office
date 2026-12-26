# 무기 융합 규칙 (Weapon Fusion Rule)

「시간 우체국」의 **융합**(두 기본 무기 Lv.8 + Lv.8 → 융합 무기 1종)은 새 기본 무기를 낼 때마다
빠짐없이 함께 내는 것이 규칙이다. 이 문서가 규칙의 원문이고, `tests/weapon-fusion-coverage.test.ts` 와
`src/config/loadConfig.ts` 검증이 규칙을 기계적으로 강제한다.

## 규칙

1. **새 기본 무기(`fusionOnly !== true`)를 추가할 때는 융합 1개를 반드시 함께 추가한다.**
   모든 비합체 무기(시작 6 + 일반 48 = 54종)는 `game.fusions` 의 `weaponA` 또는 `weaponB` 로 최소 1회 참여한다.
2. **시작 무기(`startOnly: true`)는 해당 캐릭터가 레벨업 카드로 뽑을 수 있는 일반 무기와 짝짓는다.**
   시작 무기는 그 캐릭터의 시작으로만 보유하고(`GameScene.levelUpPool`: `lv === 0 && w.startOnly` 제외)
   타 캐릭터 카드로는 나오지 않으므로, 시작 무기끼리 짝지으면 같은 판에서 둘이 만날 수 없어 무의미하다.
   파트너는 그 무기를 시작 무기로 쓰는 캐릭터의 `preferredWeaponIds` 안에 있어야 한다(비시작 · 비 `fusionOnly`).
3. **융합 결과물은 `fusionOnly: true` 무기다.**
   `game.weapons` 에 새 snake_case id 의 무기 항목을 추가하고(`startOnly: false`, `fusionOnly: true`,
   `role: "융합 · <융합 이름> — <무기A 이름> + <무기B 이름>"`), `game.fusions` 에 같은 `weaponId` 로 정의를 둔다.
   결과물은 일반 레벨업 후보 풀에서 빠지고(`levelUpPool`), Lv.8 고정 · 추가 승급 불가다(`evolutions` 에 넣지 않는다).
4. **한 무기의 융합 참여 수는 최대 2개.** (파트너로 이미 융합 1개가 있는 일반 무기에 시작 무기 융합을 하나 더 붙이는 것은 허용)
   같은 무기 쌍의 융합은 중복될 수 없고, 융합 결과물(`fusionOnly`)은 다시 재료가 될 수 없다.
5. **융합 아이콘은 `fuse:<weaponA>+<weaponB>` 합성이다 — 새 아트가 필요 없다.**
   `src/ui/SkillIcons.ts` 의 `applySkillIcon` 이 무기A 의 기본 프레임 + 금테·소인 + 작은 무기B 겹침으로 그린다.
   따라서 두 재료 무기 모두 아이콘 아틀라스(`src/assets/skill-icons.json`)에 프레임이 있으면 되고,
   `fusionOnly` 결과 무기 자신의 프레임은 만들지 않는다.
6. **테스트 `tests/weapon-fusion-coverage.test.ts` 가 강제한다.** (규칙 ①~⑤ + 아이콘 합성 ⑥)
   `npm test` 체인의 `test:weapon-fusion-coverage` 로 실행된다.

## 융합 정의 형식

```jsonc
// game.fusions[]
{
  "weaponId": "double_wrap_bomb",   // game.weapons[] 의 fusionOnly 무기 id
  "weaponA": "parcel_box",          // 재료 A — 결과 behavior 는 weaponA.behavior 를 재사용한다
  "weaponB": "stamp_bomb",          // 재료 B
  "name": "이중 포장 폭탄",
  "stampText": "이중 포장 완료",     // 융합 수락 순간 찍히는 소인 문구
  "desc": "특대 택배 상자 6개 연속 투척 · 폭발 범위 +40%", // 카드·도감 설명 한 줄 (Lv.8 실수치와 맞춘다)
  "damageMul": 1.95, "cooldownMul": 0.8, "countBonus": 3,
  "areaMul": 1.4, "pierceBonus": 0, "chainBonus": 0
}
```

- 결과 무기의 `game.weapons[]` 항목은 **무기A 항목을 그대로 복사**하고 `id`·`name`·`role`·`fusionOnly` 만 바꾸는 것이
  기본형이다(기존 융합 24종 중 20종이 이 형식). 필요하면 `slowFactor`·`knockback` 같은 필드를 조정한다.
- `behavior` 는 **반드시 `weaponA.behavior` 와 같아야 한다**(`loadConfig` 검증). 행동 자체를 새로 만들지 않고
  기존 33개 동작의 배율·개수·범위로 차이를 낸다.
- 수치는 기존 융합 밴드(대체로 `damageMul` 1.65~2.4 · `cooldownMul` 0.68~1 · `areaMul` 1.2~1.4 ·
  `countBonus` 0~4 · `pierceBonus` 0~3) 안에서, 같은 캐릭터 시작 무기의 승급 대비 대략 1.1~1.3배가 되게 잡는다.
- 이름·설명은 그 무기만의 개성이 드러나게 쓰고, 다른 무기·승급·융합과 이름이 겹치지 않게 한다.
- 융합별 특화 필드는 선택이다: `orbitInterceptCooldownSec`(궤도 요격 주기) · `summonRouteBonus`(노선 위 추가 피해),
  무기 항목의 `chainFalloff` · `pinSec` · `hits` · `zoneSec` · `fanHalfAngleRad` · `passes`.
- 새 문자열의 6개 언어 번역은 게임 구현이 끝난 뒤 한 배치로 한다 — 지금은 `node scripts/i18n-extract.mjs` 로
  `src/i18n/locales/_todo.{md,json}` 만 갱신하고 `--check` PASS 를 유지한다.

## 코드 쪽 동작 요약

- 조회: `GameScene` 생성 시 `fusionByWeapon`(무기 인덱스별 정의) · `fusionPairA/B` · `fusionIdxList` 를 만든다.
  한 무기가 융합 2개에 참여하면 `weaponRecipesFor` 가 그 레시피를 **모두** 돌려준다(도감·일시정지·조합표 드로어).
- 자격: `fusionChoiceEligible` — 결과 미보유 + 두 재료 모두 `weaponMaxLevel`(Lv.8) + 둘 다 미승급(`evolved === 0`).
- 카드: `levelUpPool` 이 자격 있는 융합 카드를 모두 넣고, `drawLevelUpChoices` 가 융합 카드를 우선 표시한다
  (한 파트너에 융합이 2개면 두 카드가 나란히 후보에 오를 수 있고, 하나를 고르면 그 재료 2종이 소모된다).
- 수락: `applyFusion` — 두 재료 소모, 먼저 자리한 슬롯에 결과가 들어가고 다른 슬롯은 비워진다(새 무기 자리).
- 표시: HUD·카드·도감 아이콘은 `weaponDisplayIconId` → `'fuse:' + weaponA + '+' + weaponB`.
- 타 캐릭터 전용 시작 무기가 재료인 융합은 그 캐릭터의 판에서 만들 수 없으므로, 미보유 조합식 목록에서 숨긴다
  (`fusionReachableForCurrentChar`). 도감(전체 수집)에는 그대로 표시된다.

## 현재 구성 (2026-12)

- 무기 **84종** = 비합체 54종(시작 6 + 일반 48) + 융합 무기 30종(`fusionOnly`).
- 융합 **30종** = 공통 무기 융합 24종 + 시작 무기 융합 6종.
- 시작 무기 융합 6종:

| 시작 무기 | 캐릭터 | 파트너 | 융합 무기 | 동작 |
| --- | --- | --- | --- | --- |
| 택배 상자 (`parcel_box`) | 민준 | 우표 폭탄 (`stamp_bomb`) | 이중 포장 폭탄 (`double_wrap_bomb`) | bomb |
| 붓 (`brush`) | 한결 | 만년필 잉크 채찍 (`ink_whip`) | 한붓 먹물 회오리 (`ink_whirl_stroke`) | spread |
| 리볼버 (`revolver`) | 제시 | 바코드 스캐너 (`barcode_scanner`) | 검표 저격수 (`ticket_check_sniper`) | beam |
| 증기 우산 (`steam_umbrella`) | 엘리자베스 | 우편 튜브 소용돌이 (`pneumatic_tube`) | 고압 증기 폭풍 (`high_pressure_steam_storm`) | slowPulse |
| 잔상 검 (`afterimage_blade`) | 레코 | 우체국 시곗바늘 (`post_clock_hand`) | 시간 진동 참격 (`time_vibration_slash`) | radial |
| 홀로그램 드론 (`hologram_drone`) | 노바 | 자동 분류 포탑 (`auto_sorter`) | 홀로그램 추적 소대 (`hologram_tracking_squad`) | homing |

파트너 6종은 각각 기존 공통 융합 1개에 참여 중이므로 융합 참여 수 2개가 된다(규칙 4의 상한).
