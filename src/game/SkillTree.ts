/**
 * [MODULE: src/game/SkillTree.ts]
 * 영구 강화 스킬 트리 — 3계열 × (일반 노드 4 + 전설 노드 1) (PR #119).
 *
 * 설계
 *   · 기존 영구 강화 12종(engine.json game.meta.upgrades)의 id·이름·설명·perLevel·costs·효과는
 *     그대로 두고, 이 모듈은 "어느 계열의 몇 번째 노드인가"라는 배치와 선행 조건만 정의한다.
 *   · 전설 노드 3종은 일반 강화와 다른 id(legend_*)로 permanentUpgrades 에 0/1 로 저장한다.
 *     sanitizeUpgrades 가 임의 키를 허용하므로 저장 스키마 버전은 올리지 않는다(v8 유지).
 *   · 전설 효과 수치(확률·배율·부활 비율·무적 시간·자석 배율)도 밸런스 파일(engine.json)이 아니라
 *     이 모듈의 상수로 둔다 — 일반 강화와 달리 engine.json 의 perLevel 합산 경로를 타지 않고
 *     GameScene 의 전용 경로(황금 소인·회생 우표·전지적 자석)에서만 쓰이기 때문이다.
 *   · 이 파일은 DOM·엔진 상태에 의존하지 않는다(순수 정의 + 선행 조건 계산).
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

/** 전설 노드 저장 id (permanentUpgrades 키, 값 0/1) */
export const LEGEND_GOLDEN_ID = 'legend_golden';
export const LEGEND_REVIVE_ID = 'legend_revive';
export const LEGEND_MAGNET_ID = 'legend_magnet';

/* ---------------- 트리 정의 ---------------- */

export type SkillBranchId = 'delivery' | 'survival' | 'stamp';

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
  /** 계열 헤더 한 줄 설명 */
  desc: string;
  /** 계열 색 — 인주 빨강 / 청록 / 황동 (근대 우체국 인쇄물 팔레트) */
  color: string;
  /** 이 계열의 일반 노드 4개 — engine.json game.meta.upgrades 의 id, 위→아래 순서 */
  nodeIds: readonly string[];
  legend: LegendNodeDef;
}

/** 일반 노드는 바로 위 노드가 이 단계 이상이면 열린다 */
export const SKILL_NODE_PREREQ_LEVEL = 3;
/** 전설 노드는 이 계열 4개 노드가 모두 이 단계 이상이면 열린다 */
export const SKILL_LEGEND_PREREQ_LEVEL = 3;
/** 전설 노드는 1회 구매(최대 1단계), 비용은 기념 우표 300 */
export const LEGEND_COST = 300;
export const LEGEND_MAX_LEVEL = 1;

/** 잠금 사유 문구 — 화면(카드·토스트)과 검증이 같은 문구를 쓴다 */
export const SKILL_NODE_LOCK_REASON = '앞 노드 3단계 필요';
export const LEGEND_LOCK_REASON = '계열 4노드 3단계 필요';

export const SKILL_TREE: readonly SkillBranchDef[] = [
  {
    id: 'delivery',
    name: '배달 계열',
    desc: '공격과 치명타로 밀어붙인다',
    color: '#b02f1e',
    nodeIds: ['attack', 'haste', 'crit', 'crit_damage'],
    legend: {
      id: LEGEND_GOLDEN_ID,
      branch: 'delivery',
      name: '황금 소인',
      desc: '치명타의 20%가 황금 소인으로 한 번 더 터져 피해 2배',
      cost: LEGEND_COST,
    },
  },
  {
    id: 'survival',
    name: '생존 계열',
    desc: '체력과 방어로 오래 버틴다',
    color: '#2c5a60',
    nodeIds: ['vitality', 'armor', 'regen', 'speed'],
    legend: {
      id: LEGEND_REVIVE_ID,
      branch: 'survival',
      name: '회생 우표',
      desc: '한 판에 1회, 체력이 0이 되면 50%로 되살아난다 (2초 무적)',
      cost: LEGEND_COST,
    },
  },
  {
    id: 'stamp',
    name: '우표 계열',
    desc: '범위와 수집으로 판을 쓸어 담는다',
    color: '#9a7a3a',
    nodeIds: ['magnet', 'exp', 'area', 'knockback'],
    legend: {
      id: LEGEND_MAGNET_ID,
      branch: 'stamp',
      name: '전지적 자석',
      desc: '자석 범위 ×3 — 화면 안의 우표를 거의 다 끌어당긴다',
      cost: LEGEND_COST,
    },
  },
];

/* ---------------- 조회·선행 조건 ---------------- */

export interface SkillNodeSlot {
  branch: SkillBranchDef;
  /** 0 = 계열 첫 노드 … 3 = 계열 마지막 일반 노드 */
  index: number;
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

export function skillNodeSlot(id: string): SkillNodeSlot | null {
  for (const branch of SKILL_TREE) {
    const index = branch.nodeIds.indexOf(id);
    if (index >= 0) return { branch, index };
  }
  return null;
}

/**
 * 일반 노드 잠금 사유. 열려 있으면 null.
 *   · 계열 첫 노드는 처음부터 열려 있다.
 *   · 2번째 노드부터는 바로 위 노드가 3단계 이상이면 열린다.
 *   · 이미 1단계 이상 찍어 둔 노드는 기존 세이브 보호를 위해 조건과 무관하게 계속 강화 가능하다.
 */
export function skillNodeLockReason(id: string, levelOf: (id: string) => number): string | null {
  const slot = skillNodeSlot(id);
  if (slot === null) return null;
  if (levelOf(id) >= 1) return null;
  if (slot.index === 0) return null;
  const prev = slot.branch.nodeIds[slot.index - 1];
  return levelOf(prev) >= SKILL_NODE_PREREQ_LEVEL ? null : SKILL_NODE_LOCK_REASON;
}

/**
 * 전설 노드 잠금 사유. 열려 있으면(또는 이미 획득했으면) null.
 *   · 그 계열 일반 노드 4개가 모두 3단계 이상이면 열린다.
 */
export function legendLockReason(id: string, levelOf: (id: string) => number): string | null {
  const branch = SKILL_TREE.find((b) => b.legend.id === id);
  if (!branch) return null;
  if (levelOf(id) >= 1) return null;
  const ok = branch.nodeIds.every((nid) => levelOf(nid) >= SKILL_LEGEND_PREREQ_LEVEL);
  return ok ? null : LEGEND_LOCK_REASON;
}

/**
 * 일반 노드 공개 여부 (PR #120 — 미공개 노드는 `?` / `???`로 가린다).
 *   · 계열 첫 노드(index 0)는 항상 공개 — 처음 살 수 있는 노드.
 *   · 그 외에는 아래 중 하나라도 참이면 공개한다.
 *       1. 이미 찍었음 (levelOf(id) >= 1)
 *       2. 선행 조건 충족 (skillNodeLockReason === null)
 *       3. 바로 앞 노드를 1단계 이상 찍었음 — "찍은 노드와 다음 레벨 스킬까지" 미리 보여 준다.
 */
export function isSkillNodeRevealed(id: string, levelOf: (id: string) => number): boolean {
  const slot = skillNodeSlot(id);
  if (slot === null) return true;
  if (slot.index === 0) return true;
  if (levelOf(id) >= 1) return true;
  if (skillNodeLockReason(id, levelOf) === null) return true;
  return levelOf(slot.branch.nodeIds[slot.index - 1]) >= 1;
}

/**
 * 전설 노드 공개 여부 (PR #120 — 미공개 전설은 `?` / `???`로 가린다).
 *   · 아래 중 하나라도 참이면 공개한다.
 *       1. 이미 획득 (levelOf(id) >= 1)
 *       2. 선행 조건 충족 (legendLockReason === null)
 *       3. 계열의 4번째 일반 노드(nodeIds[3])를 1단계 이상 찍었음.
 */
export function isLegendRevealed(id: string, levelOf: (id: string) => number): boolean {
  const branch = SKILL_TREE.find((b) => b.legend.id === id);
  if (!branch) return true;
  if (levelOf(id) >= 1) return true;
  if (legendLockReason(id, levelOf) === null) return true;
  return levelOf(branch.nodeIds[3]) >= 1;
}

/** 트리 노드(일반·전설 공통) 구매 비용 배열 — buyUpgrade 경로를 그대로 쓴다 */
export function skillCosts(id: string, upgradeById: ReadonlyMap<string, MetaUpgradeDef>): number[] {
  const legend = legendDef(id);
  if (legend !== null) return [legend.cost];
  const up = upgradeById.get(id);
  return up ? up.costs : [];
}
