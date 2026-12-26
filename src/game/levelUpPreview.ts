/**
 * [MODULE: src/game/levelUpPreview.ts]
 * 레벨업 카드 전→후 수치 미리보기 — engine.json 의 성장 배율표(growthDamage·growthCooldown)와
 * 보조 장비 perLevel 로 「현재 레벨 실수치 → 다음 레벨 실수치」 를 만든다 (2026-12-27).
 *
 *  · 무기: 실제 전투와 같은 식 `w.damage × growthDamage[레벨-1]` · `w.cooldownSec × growthCooldown[레벨-1]`
 *    (GameScene.fireWeapon 의 피해·발사 타이머). 보유 무기 강화 카드(lv → lv+1)는 현재 레벨 → 다음 레벨 실수치,
 *    새 무기 카드(lv 0 → 1)는 1레벨 기본값을 그대로 보여 준다.
 *  · 반올림 규칙: 소수 둘째 자리 반올림(`Math.round(n × 100) / 100`) 뒤 뒤쪽 0 은 숫자 표기 그대로 생략.
 *      - 피해: 정수 damage × 소수 둘째 자리 growthDamage 라 곱이 소수 둘째 자리 안에 떨어진다(반올림 오차 없음).
 *        예) 14 × 1.15 = 16.1 · 7 × 1.15 = 8.05 · 24 × 1.75 = 42
 *      - 재사용: 소수 둘째 자리 cooldownSec × growthCooldown 곱의 셋째 자리 이하를 반올림한다(최대 ±0.005초).
 *        예) 1.6 × 0.92 = 1.472 → 1.47 · 0.9 × 0.92 = 0.828 → 0.83 · 1.5 × 0.92 = 1.38
 *  · 보조 장비: desc 의 부호 있는 레벨당 수치(`+10%` · `-6%` · `+1` · `+0.3/s`)를 `레벨당 값 × 레벨` 총합으로 바꿔
 *    `+20% → +30%` 처럼 현재 → 다음 레벨 총합을 보여 준다(recomputeStats 의 perLevel × 레벨 합산과 같은 식).
 *    desc 첫 수치가 perLevel 과 맞지 않으면(단위가 %·%p 면 perLevel×100, 아니면 perLevel) 일반화하지 않고 desc 그대로.
 */

/** 레벨업 미리보기가 읽는 무기 수치 최소 집합 */
export interface WeaponStatSource {
  damage: number;
  cooldownSec: number;
}

/** 한 레벨의 무기 실수치 (표시 반올림 적용) */
export interface WeaponLevelStats {
  damage: number;
  cooldownSec: number;
}

/** 표시 반올림 — 소수 둘째 자리 (16.099999999999998 → 16.1 · 1.472 → 1.47 · 0.60 → 0.6) */
export function roundStat(n: number): number {
  return Math.round(n * 100) / 100;
}

/** 레벨 lv(1부터)의 무기 실수치 — fireWeapon·발사 타이머의 growthDamage·growthCooldown 식과 같다 */
export function weaponStatsAtLevel(
  w: WeaponStatSource, growthDamage: readonly number[], growthCooldown: readonly number[], lv: number
): WeaponLevelStats {
  const di = Math.max(0, Math.min(lv - 1, growthDamage.length - 1));
  const ci = Math.max(0, Math.min(lv - 1, growthCooldown.length - 1));
  return {
    damage: roundStat(w.damage * growthDamage[di]),
    cooldownSec: roundStat(w.cooldownSec * growthCooldown[ci]),
  };
}

/**
 * 레벨업 무기 카드 sub.
 *  · 새 무기(lv 0 → 1): `역할 · 피해 N · 재사용 N초` (1레벨 기본값)
 *  · 보유 무기 강화(lv → lv+1): `역할 · 피해 A → B · 재사용 C초 → D초`
 *    성장 배율이 1인 레벨(예: growthCooldown 2→3레벨 구간)은 A = B 로 그대로 표시 — 이번 레벨업에서 그 수치가 안 오른다는 뜻.
 */
export function weaponChoiceSub(
  role: string, w: WeaponStatSource, growthDamage: readonly number[], growthCooldown: readonly number[], lv: number
): string {
  if (lv <= 0) return role + ' · 피해 ' + w.damage + ' · 재사용 ' + w.cooldownSec + '초';
  const cur = weaponStatsAtLevel(w, growthDamage, growthCooldown, lv);
  const next = weaponStatsAtLevel(w, growthDamage, growthCooldown, lv + 1);
  return role + ' · 피해 ' + cur.damage + ' → ' + next.damage
    + ' · 재사용 ' + cur.cooldownSec + '초 → ' + next.cooldownSec + '초';
}

/**
 * 보조 장비 desc 의 부호 있는 레벨당 수치 — '+10%' · '-6%' · '+10%p' · '+0.3/s' · '+1'
 * 번역문 표기까지 읽는다: 영어 p.p. · 러시아어 п.п. · 중국어/일본어 /秒 · 러시아어 /с · 소수 쉼표(0,3)
 */
const PASSIVE_STEP_UNIT = '(?:%p| п\\.п\\.?| p\\.p\\.?|\\/s|\\/с|\\/秒|%|)';
const PASSIVE_STEP_FIRST_RE = new RegExp('([+-])(\\d+(?:[.,]\\d+)?)(' + PASSIVE_STEP_UNIT + ')');
const PASSIVE_STEP_RE = new RegExp('([+-])(\\d+(?:[.,]\\d+)?)(' + PASSIVE_STEP_UNIT + ')', 'g');

/** 레벨 총합이 퍼센트(포인트)로 표기되는 단위인지 — % · %p · p.p. · п.п. */
function isPercentStepUnit(unit: string): boolean {
  return unit.includes('%') || unit.includes('p.p') || unit.includes('п.п');
}

/** 소수점 구분자 — 원문이 소수 쉼표(0,3)를 쓰면 총합도 쉼표로 쓴다 */
function formatStepNumber(n: number, sep: string): string {
  return sep === '.' ? String(n) : String(n).replace('.', sep);
}

/**
 * 레벨업 보조 장비 카드 sub.
 *  · 새 보조 장비(lv 0 → 1): desc 그대로 (1레벨 = 레벨당 수치 그 자체)
 *  · 보강(lv → lv+1): desc 의 레벨당 수치를 현재 레벨 총합 → 다음 레벨 총합으로 바꾼다.
 *      예) `모든 무기 공격력 +10%` lv 2 → `모든 무기 공격력 +20% → +30%`
 *          `무기 쿨타임 -6%` lv 2 → `무기 쿨타임 -12% → -18%`
 *          `최대 체력 +15%, 재생 +0.3/s` lv 2 → `최대 체력 +30% → +45%, 재생 +0.6/s → +0.9/s`
 */
export function passiveChoiceSub(desc: string, perLevel: number, lv: number): string {
  if (lv <= 0) return desc;
  const first = PASSIVE_STEP_FIRST_RE.exec(desc);
  if (!first) return desc;
  const stepUnit = first[3];
  const stepValue = parseFloat(first[2].replace(',', '.'));
  // desc 첫 수치가 perLevel 과 같을 때만 레벨 총합으로 바꾼다 (퍼센트 단위면 perLevel × 100)
  const expected = isPercentStepUnit(stepUnit) ? roundStat(perLevel * 100) : perLevel;
  if (Math.abs(stepValue - expected) > 1e-6) return desc;
  return desc.replace(PASSIVE_STEP_RE, (_whole: string, sign: string, num: string, unit: string) => {
    const sep = num.includes(',') ? ',' : '.';
    const stepHundredths = Math.round(parseFloat(num.replace(',', '.')) * 100);
    const cur = formatStepNumber(roundStat(stepHundredths * lv / 100), sep);
    const next = formatStepNumber(roundStat(stepHundredths * (lv + 1) / 100), sep);
    return sign + cur + unit + ' → ' + sign + next + unit;
  });
}
