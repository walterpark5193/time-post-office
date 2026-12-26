/**
 * [MODULE: src/game/weaponTags.ts]
 * 무기 겉표시 태그 8분류 — 레벨업·승급·융합 선택 카드 `.card-axis` 칩과
 * 향후 「태그별 세트 시너지(2세트 / 3세트)」의 기준이 되는 순수 데이터 모듈.
 *
 * - 내부 동작 `behavior` 33종(engine.json · 전투 로직)은 그대로 유지하고, 겉 표시·시너지 계산용
 *   큰 분류 8종으로만 묶는다. 이 모듈은 게임 전투 로직에 연결되지 않는다(수치·버프 0).
 * - 84종(비합체 54 + fusionOnly 30) 분포:
 *   폭발 13(기본 9) · 투사 14(10) · 추적 12(8) · 근접 11(7) · 궤도 10(5) · 제어 12(8) · 소환 9(5) · 노선 3(2)
 *   — 한 판 무기 슬롯이 6칸(특급 4칸)뿐이라 같은 태그 2~3개를 고를 수 있도록 고르게 나눈다.
 * - `BEHAVIOR_TO_TAG` 는 `Record<WeaponBehavior, WeaponTagId>` 라서 behavior 가 늘면 타입 에러가 난다.
 *   tests/weapon-tags.test.ts 가 engine.json 무기 84종·행동 33종을 데이터로 대조한다.
 */

import type { WeaponBehavior } from '../config/types';

export type WeaponTagId =
  | 'blast' | 'projectile' | 'homing' | 'melee'
  | 'orbit' | 'control' | 'summon' | 'route';

/** 태그 표시 순서 — 카드·문서·범례가 모두 이 순서를 쓴다 */
export const WEAPON_TAG_IDS: readonly WeaponTagId[] = [
  'blast', 'projectile', 'homing', 'melee', 'orbit', 'control', 'summon', 'route',
];

export interface WeaponTagColors {
  /** 진한 글씨·테두리·아이콘 색 (종이 위 대비 4.5:1 이상 — tests/weapon-tags.test.ts 가 계산) */
  ink: string;
  /** 은은한 틴트 배경 (rgba) */
  tint: string;
  /** 테두리 선 색 (rgba) */
  line: string;
}

export interface WeaponTagMeta {
  id: WeaponTagId;
  /** 화면 라벨 — `.card-axis` 칩 텍스트 */
  label: string;
  /** 분류 이름 (문서·설명용 — 라벨과 같을 수 있다) */
  categoryName: string;
  /** 시너지 색 토큰 접두사 — styles/main.css 의 --tag-<id>-ink / -tint / -line */
  colorToken: string;
  /** 인라인 SVG 아이콘 키 (src/ui/axisIcons.ts AXIS_ICONS) */
  icon: WeaponTagId;
  /** 한 줄 설명 */
  description: string;
  /** CSS 토큰과 같은 색 값 (대비 계산·문서 표가 같은 값을 쓰도록 단일 출처) */
  colors: WeaponTagColors;
  /** 향후 2세트 / 3세트 시너지 초안 — 아직 미구현 (docs/weapon-tag-synergy-plan.md) */
  synergy: { twoSet: string; threeSet: string };
}

export const WEAPON_TAGS: Readonly<Record<WeaponTagId, WeaponTagMeta>> = {
  blast: {
    id: 'blast',
    label: '폭발',
    categoryName: '폭발',
    colorToken: '--tag-blast',
    icon: 'blast',
    description: '터뜨려 범위로 피해를 주는 화력 — 폭탄·낙하·지뢰·분열·화염',
    colors: { ink: '#9c2a18', tint: 'rgba(176, 47, 30, 0.10)', line: 'rgba(176, 47, 30, 0.55)' },
    synergy: {
      twoSet: '폭발 2세트 — 폭발 범위 +15%',
      threeSet: '폭발 3세트 — 폭발 범위 +25% · 폭발로 적 처치 시 연쇄 폭발(피해 40%, 반경 60%)',
    },
  },
  projectile: {
    id: 'projectile',
    label: '투사',
    categoryName: '투사',
    colorToken: '--tag-projectile',
    icon: 'projectile',
    description: '부채꼴·방사·반사·도탄·왕복·횡단·포물선 — 던지고 튕기는 물량',
    colors: { ink: '#4f3a25', tint: 'rgba(110, 82, 50, 0.13)', line: 'rgba(110, 82, 50, 0.55)' },
    synergy: {
      twoSet: '투사 2세트 — 투사체 수 +1',
      threeSet: '투사 3세트 — 투사체 수 +2 · 관통 +1',
    },
  },
  homing: {
    id: 'homing',
    label: '추적',
    categoryName: '추적',
    colorToken: '--tag-homing',
    icon: 'homing',
    description: '유도·저격·표식·나선 — 표적을 골라 따라가고 꽂히는 공격',
    colors: { ink: '#1c5960', tint: 'rgba(44, 90, 96, 0.11)', line: 'rgba(44, 90, 96, 0.55)' },
    synergy: {
      twoSet: '추적 2세트 — 단일 대상 피해 +15%',
      threeSet: '추적 3세트 — 단일 대상 피해 +25% · 표식에 걸린 적에게 치명타 +10%',
    },
  },
  melee: {
    id: 'melee',
    label: '근접',
    categoryName: '근접',
    colorToken: '--tag-melee',
    icon: 'melee',
    description: '베기·충격파·넉백·진자·회전빔 — 몸 가까이서 쓸어내는 타격',
    colors: { ink: '#6a3a14', tint: 'rgba(150, 92, 26, 0.12)', line: 'rgba(150, 92, 26, 0.55)' },
    synergy: {
      twoSet: '근접 2세트 — 넉백 +20% · 접촉 피해 -10%',
      threeSet: '근접 3세트 — 넉백 +35% · 충격파 범위 +20%',
    },
  },
  orbit: {
    id: 'orbit',
    label: '궤도',
    categoryName: '궤도',
    colorToken: '--tag-orbit',
    icon: 'orbit',
    description: '궤도·오라·끌어당김·광역 — 몸을 중심으로 돌거나 주변을 계속 덮치는 유지형',
    colors: { ink: '#29446e', tint: 'rgba(41, 68, 110, 0.11)', line: 'rgba(41, 68, 110, 0.55)' },
    synergy: {
      twoSet: '궤도 2세트 — 유지형 지속시간 +20%',
      threeSet: '궤도 3세트 — 유지형 지속시간 +35% · 궤도 회전 속도 +15%',
    },
  },
  control: {
    id: 'control',
    label: '제어',
    categoryName: '제어',
    colorToken: '--tag-control',
    icon: 'control',
    description: '둔화·장판·연쇄·연결 — 묶고 늦추고 이어서 적의 흐름을 끊는 제어',
    colors: { ink: '#5c2e70', tint: 'rgba(92, 46, 112, 0.11)', line: 'rgba(92, 46, 112, 0.55)' },
    synergy: {
      twoSet: '제어 2세트 — 둔화·속박 지속시간 +20%',
      threeSet: '제어 3세트 — 둔화·속박 지속시간 +35% · 제어 중인 적이 받는 피해 +10%',
    },
  },
  summon: {
    id: 'summon',
    label: '소환',
    categoryName: '소환',
    colorToken: '--tag-summon',
    icon: 'summon',
    description: '소환·포탑·요격·유인 — 내 대신 싸우고 막고 끌어 주는 자동 공격체',
    colors: { ink: '#33592a', tint: 'rgba(51, 89, 42, 0.12)', line: 'rgba(51, 89, 42, 0.55)' },
    synergy: {
      twoSet: '소환 2세트 — 소환체·포탑 공격 속도 +15%',
      threeSet: '소환 3세트 — 소환체·포탑 공격 속도 +25% · 소환체 수 +1',
    },
  },
  route: {
    id: 'route',
    label: '배달 노선',
    categoryName: '노선',
    colorToken: '--tag-route',
    icon: 'route',
    description: '배달 노선 전용(behavior route-link) — 노선 위에 깔아 두고 지나가는 길을 죄는 길',
    colors: { ink: '#6b501e', tint: 'rgba(154, 122, 58, 0.14)', line: 'rgba(154, 122, 58, 0.75)' },
    synergy: {
      twoSet: '노선 2세트 — 노선 위 적 피해 +20%',
      threeSet: '노선 3세트 — 노선 위 적 피해 +35% · 노선 길이 +1구간',
    },
  },
};

/**
 * 내부 behavior 33종 → 겉 태그 8분류 전수 매핑.
 * `Record<WeaponBehavior, WeaponTagId>` 이므로 behavior 가 추가되고 매핑을 빠뜨리면 타입 에러다.
 */
export const BEHAVIOR_TO_TAG: Readonly<Record<WeaponBehavior, WeaponTagId>> = {
  // ① 폭발 — 범위 폭발/화력 (bomb: 표시 라벨 폭발·폭발·장판 / artillery: 낙하·폭발 / mine: 설치 / cluster: 분열 / flame: 화염)
  bomb: 'blast',
  artillery: 'blast',
  mine: 'blast',
  cluster: 'blast',
  flame: 'blast',
  // ② 투사 — 투사체/물량 (spread: 부채꼴·방사 / bounce: 반사 / ricochet: 도탄 / boomerang: 왕복 / cart: 횡단 / arc: 포물선)
  spread: 'projectile',
  bounce: 'projectile',
  ricochet: 'projectile',
  boomerang: 'projectile',
  cart: 'projectile',
  arc: 'projectile',
  // ③ 추적 — 추적/저격/표식 (homing: 유도·유도·폭발 / beam: 저격 / mark: 표식 / spiral: 나선)
  homing: 'homing',
  beam: 'homing',
  mark: 'homing',
  spiral: 'homing',
  // ④ 근접 — 베기/타격/충격파 (slash: 베기 / radial: 충격파·연타·충격파 / knockback: 넉백 / pendulum: 진자 / sweep: 회전빔)
  slash: 'melee',
  radial: 'melee',
  knockback: 'melee',
  pendulum: 'melee',
  sweep: 'melee',
  // ⑤ 궤도 — 회전/장판/주변 유지 (orbit: 궤도 / aura: 오라 / vortex: 끌어당김 / wipe: 광역)
  orbit: 'orbit',
  aura: 'orbit',
  vortex: 'orbit',
  wipe: 'orbit',
  // ⑥ 제어 — 둔화/속박/연쇄/장판 제어 (slowPulse: 둔화 / trail: 장판 / chain: 연쇄 / tether: 연결)
  slowPulse: 'control',
  trail: 'control',
  chain: 'control',
  tether: 'control',
  // ⑦ 소환 — 자동 공격체/요격/소환 (summon: 소환 / turret: 포탑 / intercept: 요격 / decoy: 유인)
  summon: 'summon',
  turret: 'summon',
  intercept: 'summon',
  decoy: 'summon',
  // ⑧ 노선 — 배달 노선 전용 (route-link 하나뿐 — PR #156 「배달 노선」 표시 보존)
  'route-link': 'route',
};

/** behavior 문자열 → 태그. 모르는 behavior 는 Error (조용히 넘어가면 분류가 새므로 시끄럽게 실패한다) */
export function behaviorToTag(behavior: string): WeaponTagId {
  if (Object.prototype.hasOwnProperty.call(BEHAVIOR_TO_TAG, behavior)) {
    return BEHAVIOR_TO_TAG[behavior as WeaponBehavior];
  }
  throw new Error('알 수 없는 무기 behavior — 8분류 태그 매핑이 없다: ' + behavior);
}

/** 무기 정의(최소 behavior)에서 겉 태그 하나를 고른다 */
export interface WeaponTagLike {
  behavior: string;
}

export function weaponPrimaryTag(w: WeaponTagLike): WeaponTagId {
  return behaviorToTag(w.behavior);
}

/** 태그별 개수 0 으로 채운 객체 */
export function emptyWeaponTagCounts(): Record<WeaponTagId, number> {
  const counts = {} as Record<WeaponTagId, number>;
  for (const id of WEAPON_TAG_IDS) counts[id] = 0;
  return counts;
}

/**
 * 보유 무기 목록 → 태그별 보유 수 (향후 2세트 / 3세트 시너지 계산용 순수 함수).
 * 게임 전투 로직에는 아직 연결하지 않는다 — 보유 무기 정의 배열을 그대로 넣으면 된다.
 */
export function countOwnedWeaponTags(weapons: readonly WeaponTagLike[]): Record<WeaponTagId, number> {
  const counts = emptyWeaponTagCounts();
  for (const w of weapons) counts[weaponPrimaryTag(w)]++;
  return counts;
}

/** 세트 단계 — 0(없음) / 1(1세트) / 2(2세트) / 3(3세트 이상). 시너지 효과는 미구현 */
export function weaponTagSynergyTier(ownedCount: number): 0 | 1 | 2 | 3 {
  if (ownedCount >= 3) return 3;
  if (ownedCount === 2) return 2;
  if (ownedCount === 1) return 1;
  return 0;
}

/** 화면 표시 순서(WEAPON_TAG_IDS)대로 태그별 2세트·3세트 발동 여부를 돌려준다 */
export function activeWeaponTagSynergies(
  weapons: readonly WeaponTagLike[],
): Array<{ id: WeaponTagId; count: number; tier: 0 | 1 | 2 | 3 }> {
  const counts = countOwnedWeaponTags(weapons);
  return WEAPON_TAG_IDS.map((id) => ({ id, count: counts[id], tier: weaponTagSynergyTier(counts[id]) }));
}
