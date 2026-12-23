/**
 * [MODULE: src/game/SkillTree.ts]
 * 영구 강화 스킬 트리 — 6계열 × (줄기 3 + 두 갈래 × 2 = 일반 노드 7) + 전설 1 = 48노드 (PR #121).
 *
 * 설계
 *   · 기존 영구 강화 12종(engine.json game.meta.upgrades)의 id·이름·설명·perLevel·costs·효과는
 *     그대로 두고, 이 모듈은 "어느 계열의 어느 노드인가"라는 배치와 선행 조건만 정의한다.
 *     신규 일반 노드 30종도 같은 engine.json game.meta.upgrades 테이블에 있다.
 *   · 전설 노드 6종(기존 3 + 신규 3)은 일반 강화와 다른 id(legend_*)로 permanentUpgrades 에 0/1 로 저장한다.
 *     sanitizeUpgrades 가 임의 키를 허용하므로 저장 스키마 버전은 올리지 않는다(v8 유지).
 *   · 전설 효과 수치와 조건부 발동 상수도 밸런스 파일(engine.json)이 아니라 이 모듈의 상수로 둔다 —
 *     일반 강화와 달리 engine.json 의 perLevel 합산 경로를 타지 않고 GameScene 의 전용 경로에서만 쓰이기 때문이다.
 *   · 이 파일은 DOM·엔진 상태에 의존하지 않는다(순수 정의 + 선행 조건 계산).
 *
 * 선행 규칙
 *   · T1(줄기 첫 노드)은 조건 없음.
 *   · T2 = T1 3단계 · T3 = T2 3단계 · A1/B1 = T3 1단계 이상 · A2 = A1 3단계 · B2 = B1 3단계.
 *   · 전설 = 줄기 T1·T2·T3 모두 3단계 + 두 갈래 A1·B1 각 1단계 이상.
 *   · 이미 1단계 이상 찍어 둔 노드는 조건과 무관하게 계속 강화 가능(기존 세이브 호환).
 *
 * 공개 규칙 (PR #120 계승 — "찍은 노드 + 바로 다음 노드")
 *   · 일반 노드의 부모 = T1→T2→T3→A1→A2, T3→B1→B2. 전설의 부모 = T3.
 *   · 공개 = 이미 획득 || 잠금 사유 없음 || 부모가 1단계 이상.
 */

import type { MetaUpgradeDef } from '../config/types';

/* ---------------- 전설 효과 수치 ---------------- */

/** 황금 소인: 치명타가 터진 공격마다 이 확률로 한 번 더 터진다 */
export const GOLDEN_STAMP_CHANCE = 0.2;
/** 황금 소인: 한 번 더 터질 때 치명타 피해에 추가로 곱해지는 배율 */
export const GOLDEN_STAMP_MULT = 2;
/** 회생 우표: 체력 0이 될 때 되살아나는 최대 체력 비율 */
export const REVIVE_HP_RATIO = 0.5;
/** 회생 우표: 발동 직후 무적 시간(초) */
export const REVIVE_IFRAME_SEC = 2.0;
/** 전지적 자석: 자석 범위 최종 배율 */
export const ALL_SEEING_MAGNET_MULT = 3;

/** 필살의 인주(신규 전설): 치명타 확률 +%p */
export const FARSIGHT_CRIT_CHANCE = 0.12;
/** 필살의 인주(신규 전설): 치명타 피해 +%p */
export const FARSIGHT_CRIT_DMG = 0.5;
/** 무한 질주(신규 전설): 긴급 회피 쿨타임 배율 */
export const ENDLESS_DASH_CD_MUL = 0.6;
/** 무한 질주(신규 전설): 대시 무적 시간 추가(초) */
export const ENDLESS_DASH_INVULN_SEC = 0.2;
/** 천하 분류대(신규 전설): 모든 무기 공격 범위 최종 배율 */
export const GRAND_SORTER_AREA_MUL = 1.25;
/** 천하 분류대(신규 전설): 적 밀어내기 거리 최종 배율 */
export const GRAND_SORTER_KB_MUL = 1.3;

/** 전설 노드 저장 id (permanentUpgrades 키, 값 0/1) */
export const LEGEND_GOLDEN_ID = 'legend_golden';
export const LEGEND_REVIVE_ID = 'legend_revive';
export const LEGEND_MAGNET_ID = 'legend_magnet';
export const LEGEND_FARSIGHT_ID = 'legend_farsight';
export const LEGEND_DASH_ID = 'legend_dash';
export const LEGEND_SORTER_ID = 'legend_sorter';

/* ---------------- 조건부 발동 상수 (신규 일반 노드) ---------------- */

/** 예리한 가위: 치명타가 터지면 이 시간(초) 동안 둔화한다 */
export const SHARP_SCISSORS_SLOW_SEC = 1.2;
/** 붉은 낙인: 치명타 피해를 전염시키는 주변 반경(px) */
export const RED_MARK_RADIUS_PX = 110;
/** 치명 폭발: 치명타로 적을 처치했을 때 폭발 반경(px) */
export const CRIT_BOOM_RADIUS_PX = 120;
/** 충격 완화: 넉백된 적 둔화 배율 */
export const SHOCK_ABSORB_SLOW_FACTOR = 0.35;
/** 충격 완화: 넉백된 적 둔화 지속 시간(초) */
export const SHOCK_ABSORB_SLOW_SEC = 1.2;

/* ---------------- 트리 정의 ---------------- */

export type SkillBranchId = 'delivery' | 'critical' | 'survival' | 'mobility' | 'stamp' | 'mail';
export type SkillNodeTier = 'T1' | 'T2' | 'T3' | 'A1' | 'A2' | 'B1' | 'B2';

export interface LegendNodeDef {
  /** permanentUpgrades 키이자 아이콘 아틀라스(meta-icons) 프레임 키 */
  id: string;
  branch: SkillBranchId;
  name: string;
  desc: string;
  /** 기념 우표 비용 — 1회 구매(최대 1단계) */
  cost: number;
}

export interface SkillBranchDef {
  id: SkillBranchId;
  /** 계열 이름 (예: 배달 계열) */
  name: string;
  /** 모바일 계열 선택 칩에 쓰는 짧은 이름 (예: 배달) */
  shortName: string;
  /** 계열 헤더 한 줄 설명 */
  desc: string;
  /** 계열 색 — 근대 우체국 인쇄물 팔레트 */
  color: string;
  /** 데스크톱 방사형 휠 배치 각도(도) — 0=오른쪽, 화면 좌표 기준 시계 방향 */
  angleDeg: number;
  /** 줄기 3노드 [T1, T2, T3] — engine.json game.meta.upgrades 의 id */
  trunk: readonly [string, string, string];
  /** 갈래 A [A1, A2] */
  armA: readonly [string, string];
  /** 갈래 B [B1, B2] */
  armB: readonly [string, string];
  legend: LegendNodeDef;
}

/** 일반 노드는 바로 앞 노드가 이 단계 이상이면 열린다 (T2·T3·A2·B2) */
export const SKILL_NODE_PREREQ_LEVEL = 3;
/** 두 갈래의 첫 노드(A1·B1)는 줄기 마지막 노드(T3)가 이 단계 이상이면 열린다 */
export const SKILL_ARM_PREREQ_LEVEL = 1;
/** 전설 노드는 줄기 3노드가 모두 이 단계 이상 + 두 갈래 A1·B1이 각 1단계 이상이면 열린다 */
export const SKILL_LEGEND_PREREQ_LEVEL = 3;
/** 전설 노드는 1회 구매(최대 1단계), 비용은 기념 우표 300 */
export const LEGEND_COST = 300;
export const LEGEND_MAX_LEVEL = 1;

/** 잠금 사유 문구 — 화면(상세 카드·토스트)과 검증이 같은 문구를 쓴다 */
export const NEED_PREV_REASON = '앞 노드를 3단계까지 올려야 함';
export const NEED_TRUNK_REASON = '줄기 마지막 노드를 1단계 이상 올려야 함';
export const LEGEND_LOCK_REASON = '줄기 3개를 3단계씩 + 두 갈래를 1단계씩 올려야 함';

export const SKILL_TREE: readonly SkillBranchDef[] = [
  {
    id: 'delivery',
    name: '배달 계열',
    shortName: '배달',
    desc: '공격과 특급 신바람으로 밀어붙인다',
    color: '#b02f1e',
    angleDeg: 0,
    trunk: ['attack', 'haste', 'fever_charge'],
    armA: ['fever_duration', 'night_express'],
    armB: ['heavy_parcel', 'priority_delivery'],
    legend: {
      id: LEGEND_GOLDEN_ID,
      branch: 'delivery',
      name: '황금 도장',
      desc: '급소로 맞힐 때 20% 확률로 황금 도장이 한 번 더 터져 피해 2배',
      cost: LEGEND_COST,
    },
  },
  {
    id: 'critical',
    name: '급소 계열',
    shortName: '급소',
    desc: '한 방에 급소를 꿰뚫는다',
    color: '#8a3a5a',
    angleDeg: 60,
    trunk: ['crit', 'crit_damage', 'weak_spot'],
    armA: ['sharp_scissors', 'red_mark'],
    armB: ['golden_eye', 'crit_boom'],
    legend: {
      id: LEGEND_FARSIGHT_ID,
      branch: 'critical',
      name: '필살의 인주',
      desc: '급소 확률 +12% · 급소 피해 +50%',
      cost: LEGEND_COST,
    },
  },
  {
    id: 'survival',
    name: '버티기 계열',
    shortName: '버티기',
    desc: '체력과 방어로 오래 버틴다',
    color: '#2c5a60',
    angleDeg: 120,
    trunk: ['vitality', 'armor', 'regen'],
    armA: ['umbrella', 'emergency_ration'],
    armB: ['iron_box', 'heal_stamp'],
    legend: {
      id: LEGEND_REVIVE_ID,
      branch: 'survival',
      name: '회생 우표',
      desc: '한 판에 한 번, 체력이 0이 되면 50%로 되살아난다 (2초 동안 안 다침)',
      cost: LEGEND_COST,
    },
  },
  {
    id: 'mobility',
    name: '빠르기 계열',
    shortName: '빠르기',
    desc: '빠른 발과 대시로 판을 흔든다',
    color: '#35598c',
    angleDeg: 180,
    trunk: ['speed', 'nimble_steps', 'quick_pace'],
    armA: ['emergency_dodge', 'afterimage_run'],
    armB: ['sprint', 'wind_ride'],
    legend: {
      id: LEGEND_DASH_ID,
      branch: 'mobility',
      name: '무한 질주',
      desc: '긴급 회피 기다리는 시간 -40% · 대시 중 안 다침 +0.2초',
      cost: LEGEND_COST,
    },
  },
  {
    id: 'stamp',
    name: '우표 계열',
    shortName: '우표',
    desc: '자석과 수집으로 판을 쓸어 담는다',
    color: '#9a7a3a',
    angleDeg: 240,
    trunk: ['magnet', 'exp', 'honor_stamp'],
    armA: ['lucky_stamp', 'thrifty_stamp'],
    armB: ['golden_stamp', 'stamp_collector'],
    legend: {
      id: LEGEND_MAGNET_ID,
      branch: 'stamp',
      name: '모두 끌어당기는 자석',
      desc: '자석 범위 ×3 — 화면 안의 우표를 거의 다 끌어당긴다',
      cost: LEGEND_COST,
    },
  },
  {
    id: 'mail',
    name: '우편 계열',
    shortName: '우편',
    desc: '넓은 범위와 묵직한 밀쳐내기로 정리한다',
    color: '#5a6b2a',
    angleDeg: 300,
    trunk: ['area', 'knockback', 'heavy_stamp'],
    armA: ['loudspeaker', 'horn'],
    armB: ['shock_absorb', 'sorter_bot'],
    legend: {
      id: LEGEND_SORTER_ID,
      branch: 'mail',
      name: '천하 분류대',
      desc: '모든 무기 공격 범위 ×1.25 · 적 밀쳐내기 거리 ×1.3',
      cost: LEGEND_COST,
    },
  },
];

/* ---------------- 조회·배치 ---------------- */

export interface SkillNodeSlot {
  branch: SkillBranchDef;
  tier: SkillNodeTier;
}

export function isLegendId(id: string): boolean {
  return SKILL_TREE.some((b) => b.legend.id === id);
}

export function legendDef(id: string): LegendNodeDef | null {
  for (const b of SKILL_TREE) {
    if (b.legend.id === id) return b.legend;
  }
  return null;
}

/** 계열의 특정 tier 노드 id */
export function branchTierId(branch: SkillBranchDef, tier: SkillNodeTier): string {
  switch (tier) {
    case 'T1': return branch.trunk[0];
    case 'T2': return branch.trunk[1];
    case 'T3': return branch.trunk[2];
    case 'A1': return branch.armA[0];
    case 'A2': return branch.armA[1];
    case 'B1': return branch.armB[0];
    case 'B2': return branch.armB[1];
  }
}

/** 일반 노드 7개를 [T1,T2,T3,A1,A2,B1,B2] 순서로 돌려준다 */
export function branchNodeIds(branch: SkillBranchDef): string[] {
  return [branch.trunk[0], branch.trunk[1], branch.trunk[2],
    branch.armA[0], branch.armA[1], branch.armB[0], branch.armB[1]];
}

export function skillNodeSlot(id: string): SkillNodeSlot | null {
  for (const branch of SKILL_TREE) {
    for (const tier of ['T1', 'T2', 'T3', 'A1', 'A2', 'B1', 'B2'] as const) {
      if (branchTierId(branch, tier) === id) return { branch, tier };
    }
  }
  return null;
}

/** 같은 계열의 같은 줄기/갈래에서 바로 앞 노드 id (없으면 null) */
export function skillNodeParentId(id: string): string | null {
  const slot = skillNodeSlot(id);
  if (!slot) return null;
  const { branch, tier } = slot;
  switch (tier) {
    case 'T1': return null;
    case 'T2': return branch.trunk[0];
    case 'T3': return branch.trunk[1];
    case 'A1': return branch.trunk[2];
    case 'A2': return branch.armA[0];
    case 'B1': return branch.trunk[2];
    case 'B2': return branch.armB[0];
  }
}

/* ---------------- 선행 조건 ---------------- */

/**
 * 일반 노드 잠금 사유. 열려 있으면 null.
 *   · T1 은 처음부터 열려 있다.
 *   · T2·T3·A2·B2 는 바로 앞 노드가 3단계 이상이면 열린다.
 *   · A1·B1 은 줄기 마지막 노드(T3)가 1단계 이상이면 열린다.
 *   · 이미 1단계 이상 찍어 둔 노드는 기존 세이브 보호를 위해 조건과 무관하게 계속 강화 가능하다.
 */
export function skillNodeLockReason(id: string, levelOf: (id: string) => number): string | null {
  const slot = skillNodeSlot(id);
  if (slot === null) return null;
  if (levelOf(id) >= 1) return null;
  const { branch, tier } = slot;
  switch (tier) {
    case 'T1': return null;
    case 'T2': return levelOf(branch.trunk[0]) >= SKILL_NODE_PREREQ_LEVEL ? null : NEED_PREV_REASON;
    case 'T3': return levelOf(branch.trunk[1]) >= SKILL_NODE_PREREQ_LEVEL ? null : NEED_PREV_REASON;
    case 'A1':
    case 'B1':
      return levelOf(branch.trunk[2]) >= SKILL_ARM_PREREQ_LEVEL ? null : NEED_TRUNK_REASON;
    case 'A2': return levelOf(branch.armA[0]) >= SKILL_NODE_PREREQ_LEVEL ? null : NEED_PREV_REASON;
    case 'B2': return levelOf(branch.armB[0]) >= SKILL_NODE_PREREQ_LEVEL ? null : NEED_PREV_REASON;
  }
}

/**
 * 전설 노드 잠금 사유. 열려 있으면(또는 이미 획득했으면) null.
 *   · 줄기 T1·T2·T3 이 모두 3단계 이상 + 두 갈래 A1·B1 이 각 1단계 이상이면 열린다.
 */
export function legendLockReason(id: string, levelOf: (id: string) => number): string | null {
  const branch = SKILL_TREE.find((b) => b.legend.id === id);
  if (!branch) return null;
  if (levelOf(id) >= 1) return null;
  const trunkOk = branch.trunk.every((nid) => levelOf(nid) >= SKILL_LEGEND_PREREQ_LEVEL);
  const armsOk = levelOf(branch.armA[0]) >= SKILL_ARM_PREREQ_LEVEL
    && levelOf(branch.armB[0]) >= SKILL_ARM_PREREQ_LEVEL;
  return trunkOk && armsOk ? null : LEGEND_LOCK_REASON;
}

/* ---------------- 공개 판정 (PR #120 계승) ---------------- */

/**
 * 일반 노드 공개 여부 — 미공개 노드는 `?` / `???`로 가린다.
 *   · T1 은 항상 공개 — 처음 살 수 있는 노드.
 *   · 그 외에는 아래 중 하나라도 참이면 공개한다.
 *       1. 이미 찍었음 (levelOf(id) >= 1)
 *       2. 선행 조건 충족 (skillNodeLockReason === null)
 *       3. 부모 노드를 1단계 이상 찍었음 — "찍은 노드와 다음 노드까지" 미리 보여 준다.
 */
export function isSkillNodeRevealed(id: string, levelOf: (id: string) => number): boolean {
  const slot = skillNodeSlot(id);
  if (slot === null) return true;
  const parent = skillNodeParentId(id);
  if (parent === null) return true;
  if (levelOf(id) >= 1) return true;
  if (skillNodeLockReason(id, levelOf) === null) return true;
  return levelOf(parent) >= 1;
}

/**
 * 전설 노드 공개 여부 — 미공개 전설은 `?` / `???`로 가린다.
 *   · 1. 이미 획득 · 2. 선행 조건 충족 · 3. 부모(줄기 마지막 노드 T3)를 1단계 이상 찍었음.
 */
export function isLegendRevealed(id: string, levelOf: (id: string) => number): boolean {
  const branch = SKILL_TREE.find((b) => b.legend.id === id);
  if (!branch) return true;
  if (levelOf(id) >= 1) return true;
  if (legendLockReason(id, levelOf) === null) return true;
  return levelOf(branch.trunk[2]) >= 1;
}

/** 트리 노드(일반·전설 공통) 구매 비용 배열 — buyUpgrade 경로를 그대로 쓴다 */
export function skillCosts(id: string, upgradeById: ReadonlyMap<string, MetaUpgradeDef>): number[] {
  const legend = legendDef(id);
  if (legend !== null) return [legend.cost];
  const up = upgradeById.get(id);
  return up ? up.costs : [];
}
