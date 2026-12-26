/**
 * 레벨업 카드 조합식 색 묶음 — 지금 뜬 카드 3장 중 서로 같은 승급·융합 조합식에 엮인 카드끼리
 * 같은 색 번호를 받고, 조합표 팝업(#levelup-recipe-modal)의 같은 조합식 행도 같은 색 번호를 받는다.
 *
 * 조합식 키(내부 식별자): 'evo:<무기 인덱스>' (승급) · 'fusion:<합체 인덱스>' (융합)
 * 색 번호는 0..2 (인주 · 청록 · 황동 — styles/main.css 의 data-recipe-group 규칙과 짝).
 *
 * 행 색 규칙
 * - 카드가 2장 이상 같은 조합식에 엮이면 그 묶음의 색(카드와 같은 색)을 행에 준다.
 * - 카드가 한 장이어도 「그 조합식의 재료·상대가 됐을 카드가 지금 떴을 때」는 행에 색을 준다:
 *     승급 행(보유 무기) — 보조 장비 카드 등장 / 승급 행(미보유 무기) — 무기 카드 등장
 *     융합 행(한쪽만 보유) — 상대 무기 카드 등장 / 융합 행(둘 다 미보유) — 재료 무기 카드 등장 / 융합 카드 등장
 */

export type RecipeColorIndex = 0 | 1 | 2;
export const RECIPE_COLOR_COUNT = 3;

export interface FusionPairRef {
  /** 합체 결과 무기 인덱스 (fusionIdxList 원소) */
  fi: number;
  /** 합체 재료 무기 A·B 인덱스 */
  a: number;
  b: number;
}

export interface LevelUpRecipeContext {
  /** 무기 인덱스별 승급 보조 장비 인덱스 (-1 = 없음) */
  evoPassiveIdx: ArrayLike<number>;
  /** 무기 인덱스별 승급 완료 여부 (1 = 승급됨 → 더 승급 불가·융합 재료 불가) */
  evolved: ArrayLike<number>;
  /** 무기 인덱스별 보유 레벨 (합체 결과 인덱스의 값 > 0 이면 융합 완료) */
  weaponLevel: ArrayLike<number>;
  fusionPairs: readonly FusionPairRef[];
}

export interface RecipeColorResult {
  /** 카드 슬롯별 색 번호 — 같은 조합식에 엮인 카드가 2장 이상일 때만. 아니면 -1 */
  cardGroups: number[];
  /** 조합식 키별 색 번호 — 지금 뜬 카드와 이어지는 행만. 아니면 키 없음 */
  recipeGroups: Record<string, number>;
}

const NO_RECIPE_COLORS: RecipeColorResult = { cardGroups: [], recipeGroups: {} };

/** 카드 하나가 함께 엮일 수 있는 조합식 키 목록 — 승급(무기+보조 장비)·융합(무기+무기, fuse: 결과 카드) */
function recipesForCard(cardId: string, ctx: LevelUpRecipeContext): string[] {
  const out: string[] = [];
  if (cardId.startsWith('w:')) {
    const i = Number(cardId.slice(2));
    if (!Number.isInteger(i) || i < 0 || i >= ctx.evolved.length) return out;
    if (ctx.evolved[i] === 1) return out; // 승급한 재료는 더 승급·융합 불가
    if (ctx.evoPassiveIdx[i] >= 0) out.push('evo:' + i);
    for (const fp of ctx.fusionPairs) {
      if (fp.a !== i && fp.b !== i) continue;
      if (fp.fi < 0 || fp.fi >= ctx.weaponLevel.length) continue;
      if (ctx.weaponLevel[fp.fi] > 0) continue; // 이미 융합 완료
      const other = fp.a === i ? fp.b : fp.a;
      if (other < 0 || ctx.evolved[other] === 1) continue; // 진화한 재료는 융합 불가
      out.push('fusion:' + fp.fi);
    }
  } else if (cardId.startsWith('p:')) {
    const p = Number(cardId.slice(2));
    if (!Number.isInteger(p) || p < 0) return out;
    for (let i = 0; i < ctx.evoPassiveIdx.length; i++) {
      if (ctx.evoPassiveIdx[i] !== p) continue;
      if (ctx.evolved[i] === 1) continue;
      out.push('evo:' + i);
    }
  } else if (cardId.startsWith('fuse:')) {
    const fi = Number(cardId.slice(5));
    if (Number.isInteger(fi) && fi >= 0) out.push('fusion:' + fi);
  }
  return out;
}

/** 이 조합식 행이 지금 뜬 카드와 이어지는지 — 재료·상대 카드가 등장했는지(외톨이 카드여도 행 색을 준다) */
function recipeHasMatch(cardIdSet: ReadonlySet<string>, recipe: string, ctx: LevelUpRecipeContext): boolean {
  if (recipe.startsWith('evo:')) {
    const i = Number(recipe.slice(4));
    if (!Number.isInteger(i) || i < 0 || i >= ctx.evolved.length) return false;
    if (ctx.evolved[i] === 1) return false;
    const p = ctx.evoPassiveIdx[i];
    if (ctx.weaponLevel[i] > 0) return p >= 0 && cardIdSet.has('p:' + p);
    return cardIdSet.has('w:' + i);
  }
  if (recipe.startsWith('fusion:')) {
    const fi = Number(recipe.slice(7));
    if (!Number.isInteger(fi) || fi < 0 || fi >= ctx.weaponLevel.length) return false;
    if (ctx.weaponLevel[fi] > 0) return false; // 이미 융합 완료
    const fp = ctx.fusionPairs.find((x) => x.fi === fi);
    if (!fp || fp.a < 0 || fp.b < 0) return false;
    if (ctx.evolved[fp.a] === 1 || ctx.evolved[fp.b] === 1) return false;
    if (cardIdSet.has('fuse:' + fi)) return true;
    const hasA = ctx.weaponLevel[fp.a] > 0 && ctx.evolved[fp.a] === 0;
    const hasB = ctx.weaponLevel[fp.b] > 0 && ctx.evolved[fp.b] === 0;
    if (hasA && hasB) return false; // 양쪽 보유 — 상대 등장 개념 없음
    if (hasA) return cardIdSet.has('w:' + fp.b);
    if (hasB) return cardIdSet.has('w:' + fp.a);
    return cardIdSet.has('w:' + fp.a) || cardIdSet.has('w:' + fp.b);
  }
  return false;
}

/**
 * 지금 뜬 카드 목록(cardIds, 슬롯 순서)으로 카드·조합식 색 번호를 계산한다.
 * - 같은 조합식 키를 공유하는 카드끼리 이어진다(전이 포함 — 한 카드가 승급·융합 두 조합식에
 *   엮여 있으면 그 카드로 이어진 카드들도 한 묶음이 되어 같은 색이 된다).
 * - 2장 이상 이어진 묶음만 카드에 색이 붙는다(외톨이 카드는 색 없음 = -1).
 * - 조합식 키 색은 그 조합식에 엮인 카드 묶음의 색 번호다(외톨이 카드여도 등장 매치면 행은 색을 받는다).
 */
export function assignLevelUpRecipeColors(
  cardIds: readonly string[],
  ctx: LevelUpRecipeContext,
): RecipeColorResult {
  const n = cardIds.length;
  if (n === 0) return NO_RECIPE_COLORS;

  const parent = Array.from({ length: n }, (_, i) => i);
  const find = (x: number): number => {
    let r = x;
    while (parent[r] !== r) r = parent[r]!;
    let c = x;
    while (parent[c] !== c) {
      const next = parent[c]!;
      parent[c] = r;
      c = next;
    }
    return r;
  };
  const union = (a: number, b: number): void => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[rb] = ra;
  };

  // 조합식 키 → 그 조합식을 엮은 카드 슬롯 목록
  const slotsByRecipe = new Map<string, number[]>();
  for (let slot = 0; slot < n; slot++) {
    const recipes = new Set(recipesForCard(cardIds[slot] ?? '', ctx));
    for (const recipe of recipes) {
      const list = slotsByRecipe.get(recipe);
      if (list) list.push(slot);
      else slotsByRecipe.set(recipe, [slot]);
    }
  }
  for (const slots of slotsByRecipe.values()) {
    for (let k = 1; k < slots.length; k++) union(slots[0]!, slots[k]!);
  }

  // 묶음별 크기·색 번호(카드 슬롯 순서로 0,1,2…)
  const compSize = new Map<number, number>();
  for (let i = 0; i < n; i++) {
    const root = find(i);
    compSize.set(root, (compSize.get(root) ?? 0) + 1);
  }
  const compColor = new Map<number, number>();
  let nextColor = 0;
  for (let i = 0; i < n; i++) {
    const root = find(i);
    if (!compColor.has(root)) compColor.set(root, (nextColor++) % RECIPE_COLOR_COUNT);
  }

  const cardGroups = new Array<number>(n).fill(-1);
  for (let i = 0; i < n; i++) {
    const root = find(i);
    if ((compSize.get(root) ?? 0) >= 2) cardGroups[i] = compColor.get(root) ?? -1;
  }

  const cardIdSet = new Set(cardIds);
  const recipeGroups: Record<string, number> = {};
  for (const [recipe, slots] of slotsByRecipe) {
    const linkedByPair = slots.length >= 2;
    if (!linkedByPair && !recipeHasMatch(cardIdSet, recipe, ctx)) continue;
    recipeGroups[recipe] = compColor.get(find(slots[0]!)) ?? 0;
  }
  return { cardGroups, recipeGroups };
}
