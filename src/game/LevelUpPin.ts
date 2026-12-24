/**
 * LevelUpPin.ts — 레벨업 카드 고정(핀) 규칙 순수 함수 모음 (2026-12-24).
 *
 * - 고정은 판당 3회(`LEVELUP_PIN_PER_RUN`) — 카드를 새로 고정할 때 1회 차감, 이미 고정된 카드의
 *   해제는 차감 없음. (2026-12-24 동현 님: "잠금도 횟수를 걸어야지. 잠금해제만 차감이 없어.")
 * - 무기(w:)·합체(fuse:)·보조 장비(p:) 카드만 고정 가능 — 회복(heal)·진화 선택(evo:) 카드는 제외.
 * - 리롤: 고정된 슬롯은 같은 자리의 카드를 그대로 두고, 고정되지 않은 슬롯만
 *   남은 풀(고정된 카드 id 제외)에서 직전 미고정 카드 id 를 뺀 채로 재추첨한다.
 *   후보가 모자라면 그리기 함수(GameScene.drawLevelUpChoices)가 제외를 풀고, 그래도 모자라면 회복 폴백으로 채운다.
 * - 표시 중인 카드가 모두 고정되어 있으면 리롤하지 않는다(spent=false → 횟수 차감 없음).
 */

export interface PinnableChoice {
  id: string;
}

/** 판당 잠금(고정) 횟수 — 리롤(3회)과 같은 결, 새로 고정할 때만 1회 차감 */
export const LEVELUP_PIN_PER_RUN = 3;

/** 카드 고정 가능 여부 — 무기·합체·보조 장비 카드만 (회복·진화 선택 카드 없음) */
export function isPinnableCardId(id: string): boolean {
  return id.startsWith('w:') || id.startsWith('p:') || id.startsWith('fuse:');
}

export interface PinToggleResult {
  /** 실제로 고정 상태가 바뀌었는지 — 없는 슬롯·고정 불가 카드·잠금 횟수 소진(새 고정 불가)이면 false */
  changed: boolean;
  /** 처리 후 남은 잠금 횟수 (0..LEVELUP_PIN_PER_RUN) */
  pinsLeft: number;
  /** 처리 후 이 슬롯이 고정되어 있는지 */
  pinned: boolean;
}

/**
 * 슬롯의 카드 고정 상태를 토글한다 — 잠금 1회 차감 · 잠금 해제는 차감 없음.
 * - 이미 고정된 슬롯: 해제만 한다 (pinsLeft 불변).
 * - 고정 안 된 슬롯: pinsLeft > 0 일 때만 고정하고 1 차감. 0이면 changed=false (변화 없음).
 * 반환값은 바뀐 뒤의 상태와 남은 횟수 — 호출자가 pinsLeft 를 이 값으로 맞춘다.
 */
export function togglePinnedSlotWithCharge<T extends PinnableChoice>(
  pinned: Set<number>,
  slot: number,
  choices: readonly T[],
  pinsLeft: number,
): PinToggleResult {
  const card = choices[slot];
  if (!card || !isPinnableCardId(card.id)) return { changed: false, pinsLeft, pinned: false };
  if (pinned.has(slot)) {
    pinned.delete(slot);
    return { changed: true, pinsLeft, pinned: false };
  }
  if (pinsLeft <= 0) return { changed: false, pinsLeft, pinned: false };
  pinned.add(slot);
  return { changed: true, pinsLeft: pinsLeft - 1, pinned: true };
}

/** 지금 표시 중인 카드 중 고정된 카드가 한 장이라도 있는지 (고정 가능 카드·유효 슬롯만) */
export function hasPinnedCard<T extends PinnableChoice>(
  pinned: ReadonlySet<number>,
  choices: readonly T[],
): boolean {
  for (let i = 0; i < choices.length; i++) {
    if (pinned.has(i) && isPinnableCardId(choices[i].id)) return true;
  }
  return false;
}

/** 표시 중인 카드가 전부 고정되어 있는지 (선택창이 열려 있을 때만 true 가능) */
export function allShownPinned(
  pinned: ReadonlySet<number>,
  choices: readonly PinnableChoice[],
  popupActive: boolean,
): boolean {
  if (!popupActive || choices.length === 0) return false;
  for (let i = 0; i < choices.length; i++) {
    if (!pinned.has(i)) return false;
  }
  return true;
}

export interface PinnedRerollPlan {
  /** 실제로 유지할 고정 슬롯 (고정 가능한 카드가 있는 슬롯만) */
  pinnedSlots: number[];
  /** 고정 유지 카드 id — 후보 풀에서 뺀다 */
  pinnedIds: string[];
  /** 직전에 표시했던 미고정 카드 id — 1차 재추첨 제외 대상 */
  prevUnpinnedIds: string[];
  /** 새로 뽑아야 하는 슬롯 수 */
  unpinnedCount: number;
}

/** 고정 상태를 반영한 리롤 계획 */
export function planPinnedReroll<T extends PinnableChoice>(
  pinned: ReadonlySet<number>,
  choices: readonly T[],
): PinnedRerollPlan {
  const pinnedSlots: number[] = [];
  for (let i = 0; i < choices.length; i++) {
    if (pinned.has(i) && isPinnableCardId(choices[i].id)) pinnedSlots.push(i);
  }
  const pinnedSet = new Set(pinnedSlots);
  const pinnedIds: string[] = [];
  for (const i of pinnedSlots) pinnedIds.push(choices[i].id);
  const prevUnpinnedIds: string[] = [];
  for (let i = 0; i < choices.length; i++) {
    if (!pinnedSet.has(i)) prevUnpinnedIds.push(choices[i].id);
  }
  return { pinnedSlots, pinnedIds, prevUnpinnedIds, unpinnedCount: choices.length - pinnedSlots.length };
}

export interface PinnedRerollResult<T extends PinnableChoice> {
  /** 리롤 뒤 3장 (고정 슬롯은 같은 자리·같은 카드) */
  next: T[];
  /** 유지된 고정 슬롯 — 호출자가 고정 집합을 이 값으로 교체한다 */
  pinnedSlots: number[];
  /** 리롤 횟수를 1 차감했는지 (모두 고정이면 false — 차감 없음) */
  spent: boolean;
}

/**
 * 고정(핀)을 반영한 레벨업 카드 리롤.
 * - 모두 고정이면 아무것도 바꾸지 않고 spent=false (횟수 차감 없음).
 * - 고정된 카드는 같은 슬롯에 그대로 남고, 고정 불가 카드(회복·진화)가 있던 슬롯은 미고정으로 취급해 다시 뽑는다.
 * - 고정 카드 id 는 후보 풀에서 빼고(중복 등장 방지), 직전 미고정 카드 id 를 제외 목록으로 그리기 함수에 넘긴다.
 */
export function rerollPinnedChoices<T extends PinnableChoice>(
  prev: readonly T[],
  pinned: ReadonlySet<number>,
  pool: readonly T[],
  draw: (pool: T[], excludeIds: readonly string[], count: number) => T[],
  healFallback: () => T,
): PinnedRerollResult<T> {
  if (allShownPinned(pinned, prev, true)) {
    return { next: prev.slice(), pinnedSlots: [], spent: false };
  }
  const plan = planPinnedReroll(pinned, prev);
  const pinnedSet = new Set(plan.pinnedSlots);
  const pinnedIdSet = new Set(plan.pinnedIds);
  const rest = pool.filter((c) => !pinnedIdSet.has(c.id));
  const drawn = plan.unpinnedCount > 0 ? draw(rest, plan.prevUnpinnedIds, plan.unpinnedCount) : [];
  const next: T[] = [];
  let d = 0;
  for (let i = 0; i < prev.length; i++) {
    next.push(pinnedSet.has(i) ? prev[i] : (drawn[d++] ?? healFallback()));
  }
  return { next, pinnedSlots: plan.pinnedSlots, spent: true };
}
