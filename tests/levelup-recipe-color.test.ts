/**
 * tests/levelup-recipe-color.test.ts — 레벨업 카드 조합식 색 표시 · 조합표 팝업 배지 제거 · 도감 문구 정리 (2026-12-24, PR #164).
 *
 * ① 조합식 색 묶음(assignLevelUpRecipeColors):
 *   - 승급(무기 w:i + 보조 장비 p:pIdx, evolutionByWeapon/evoPassiveIdx) · 결합(무기 w:a + w:b, fusionByWeapon/fusionPairA/B,
 *     필요하면 fuse: 결과 카드) 모두 같은 색 번호.
 *   - 진화(승급)한 재료·이미 결합 완료된 쌍은 묶지 않는다.
 *   - 2장 이상 엮인 카드만 카드 색이 붙고(외톨이 -1), 조합표 팝업 행은 그 조합식에 엮인 카드 묶음의 색을 쓴다.
 *   - 카드 3장에 두 조합식이 겹치면 이어진 카드 모두 한 색, 4장 이상(두 쌍 분리)이면 0·1 로 나뉜다.
 * ② 레벨업 카드 — 「결합 가능」 배지(.card-fuse-ready) 삭제 · 같은 조합식 색 테두리(.is-recipe-linked + data-recipe-group)만.
 * ③ 조합표 팝업 — .lr-tag 배지 전부 제거 · .is-match 분홍 배경 제거 · 같은 색 행(.is-recipe-linked) ·
 *   점(#levelup-recipe-dot)은 isMatch + 결합 종류로 계산 · 일시정지 드로어 .lr-tag/.lr-row 는 보존.
 * ④ 도감 무기 탭 — 소제목 「승급 무기」·「결합 무기」만 · 미발견 ? 박스 옆 ??? 글자 중복 제거 · aria-label 정보 유지.
 *
 * 실행 (저장소 루트에서):
 *   npx esbuild tests/levelup-recipe-color.test.ts --bundle --platform=node --format=esm \
 *     --outfile=/tmp/levelup-recipe-color.mjs && node --test /tmp/levelup-recipe-color.mjs
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  assignLevelUpRecipeColors,
  RECIPE_COLOR_COUNT,
  type LevelUpRecipeContext,
} from '../src/game/LevelUpRecipeColor';

const root = process.cwd();
const read = (rel: string): string => fs.readFileSync(path.join(root, rel), 'utf8');
const html = read('index.html');
const css = read('src/styles/main.css');
const game = read('src/game/GameScene.ts');
const popup = read('src/ui/PopupGuard.ts');
const pkg = JSON.parse(read('package.json'));
const engine = JSON.parse(read('src/config/engine.json')) as {
  game: {
    weapons: Array<{ id: string; name: string }>;
    passives: Array<{ id: string; name: string }>;
    evolutions: Array<{ weaponId: string; passiveId: string; name: string }>;
    fusions: Array<{ weaponId: string; weaponA: string; weaponB: string; name: string }>;
    weaponMaxLevel: number;
  };
};
const G = engine.game;
const W = G.weapons;
const P = G.passives;
const idx = (id: string): number => W.findIndex((w) => w.id === id);
const pidx = (id: string): number => P.findIndex((p) => p.id === id);

function methodBody(src: string, signature: string): string {
  const from = src.indexOf(signature);
  assert.ok(from >= 0, `메서드를 찾지 못했다: ${signature}`);
  const to = src.indexOf('\n  }\n', from);
  assert.ok(to > from, `메서드 끝을 찾지 못했다: ${signature}`);
  return src.slice(from, to);
}
const stripComments = (s: string): string => s.replace(/\/\/.*$/gm, '');

function engineTables() {
  const evoPassiveIdx = new Int16Array(W.length).fill(-1);
  for (let i = 0; i < W.length; i++) {
    const evo = G.evolutions.find((e) => e.weaponId === W[i].id);
    evoPassiveIdx[i] = evo ? P.findIndex((p) => p.id === evo.passiveId) : -1;
  }
  const fusionPairs = G.fusions.map((f) => ({
    fi: idx(f.weaponId),
    a: idx(f.weaponA),
    b: idx(f.weaponB),
  }));
  return { evoPassiveIdx, fusionPairs };
}

function makeCtx(over: Partial<{ evolved: number[]; weaponLevel: number[] }> = {}): LevelUpRecipeContext {
  const { evoPassiveIdx, fusionPairs } = engineTables();
  return {
    evoPassiveIdx,
    evolved: over.evolved ?? new Array(W.length).fill(0),
    weaponLevel: over.weaponLevel ?? new Array(W.length).fill(0),
    fusionPairs,
  };
}

const STAMP = idx('stamp_bomb');       // 우표 폭탄 — 승급 보조 fountain_pen / 결합 재료(반송 고무공)
const RETURN_BALL = idx('return_ball'); // 반송 고무공 — 결합 재료(우표 폭탄)
const BOUNCE = idx('bounce_stamp_bomb'); // 두 무기의 결합 결과
const FOUNTAIN = pidx('fountain_pen');  // 만년필
const BEACON = idx('postcode_beacon');  // 우편번호 신호등 — 승급 보조 fountain_pen
const UNRELATED = idx('chrono_orb');    // 시간 구체 — 우표 폭탄과 무관

/* ───────────────────────── ① 조합식 색 묶음 순수 로직 ───────────────────────── */
test('승급 짝 — 우표 폭탄 카드 + 만년필 카드가 함께 뜨면 같은 색, 무관한 카드는 색 없음', () => {
  assert.equal(RECIPE_COLOR_COUNT, 3, '색 배색 수가 3이 아니다');
  const weaponLevel = new Array(W.length).fill(0);
  weaponLevel[STAMP] = 7; weaponLevel[UNRELATED] = 1; // 둘 다 보유 중(업그레이드 카드)
  const ctx = makeCtx({ weaponLevel });
  const r = assignLevelUpRecipeColors(['w:' + STAMP, 'p:' + FOUNTAIN, 'w:' + UNRELATED], ctx);
  assert.deepEqual(r.cardGroups, [0, 0, -1], '승급 짝 카드 두 장이 같은 색이 아니거나 무관한 카드에 색이 붙었다');
  assert.equal(r.recipeGroups['evo:' + STAMP], 0, '승급 조합식 행 색이 카드와 다르다');
  assert.equal(r.recipeGroups['evo:' + UNRELATED], undefined, '뜨지 않은 카드의 조합식에 색이 붙었다');
});

test('결합 짝 — 우표 폭탄 카드 + 반송 고무공 카드가 함께 뜨면 같은 색 (결합 조합식 행도 같은 색)', () => {
  const ctx = makeCtx();
  const r = assignLevelUpRecipeColors(['w:' + STAMP, 'w:' + RETURN_BALL, 'p:' + FOUNTAIN], ctx);
  assert.equal(r.cardGroups[0], r.cardGroups[1], '결합 짝 두 카드가 같은 색이 아니다');
  const fusionKey = 'fusion:' + BOUNCE;
  assert.equal(r.recipeGroups[fusionKey], r.cardGroups[0], '결합 조합식 행 색이 카드와 다르다');
  // 만년필 카드는 우표 폭탄의 승급 조합식(evo:stamp_bomb)에도 엮여 한 묶음으로 이어진다
  assert.equal(r.cardGroups[2], r.cardGroups[0], '승급·결합에 함께 엮인 세 카드가 한 색이 아니다');
  assert.equal(r.recipeGroups['evo:' + STAMP], r.cardGroups[0], '이어진 승급 조합식 행이 다른 색이다');
});

test('승급·결합 두 조합식이 한 판에 겹쳐도 이어진 카드 전부 같은 색 · 무관한 승급 조합식 행은 중립', () => {
  const weaponLevel = new Array(W.length).fill(0);
  weaponLevel[STAMP] = 1; weaponLevel[BEACON] = 1; weaponLevel[UNRELATED] = 1;
  const ctx = makeCtx({ weaponLevel });
  // 우편번호 신호등은 반송 고무공과도 무관하지만 같은 fountain_pen 승급 보조를 쓴다
  const r = assignLevelUpRecipeColors(['w:' + BEACON, 'p:' + FOUNTAIN, 'w:' + UNRELATED], ctx);
  assert.equal(r.cardGroups[0], r.cardGroups[1], '승급 짝이 같은 색이 아니다');
  assert.equal(r.cardGroups[2], -1);
  for (const weaponIdx of [STAMP, BEACON]) {
    assert.equal(r.recipeGroups['evo:' + weaponIdx], r.cardGroups[0],
      `fountain_pen 승급 조합식(무기 ${weaponIdx}) 행이 패시브 카드와 같은 색이 아니다`);
  }
  assert.ok(r.recipeGroups['evo:' + UNRELATED] === undefined, '무관한 무기의 승급 조합식 행에 색이 붙었다');
});

test('결합 불가 짝은 묶지 않는다 — 진화(승급)한 재료 · 이미 결합 완료된 쌍', () => {
  // 우표 폭탄이 이미 승급 완료(evolved=1) → 반송 고무공과 결합 불가
  const evolved = new Array(W.length).fill(0); evolved[STAMP] = 1;
  const r1 = assignLevelUpRecipeColors(['w:' + STAMP, 'w:' + RETURN_BALL, 'p:' + FOUNTAIN], makeCtx({ evolved }));
  assert.deepEqual(r1.cardGroups, [-1, -1, -1], '승급 완료한 재료를 결합 짝으로 묶었다');
  assert.equal(r1.recipeGroups['fusion:' + BOUNCE], undefined, '결합 불가 조합식에 색이 붙었다');
  assert.equal(r1.recipeGroups['evo:' + STAMP], undefined, '이미 승급한 무기의 승급 조합식에 색이 붙었다');

  // 우표 폭탄이 승급 완료 상태에서 같은 만년필 카드와 함께 — 승급 짝 아님
  const r2 = assignLevelUpRecipeColors(['w:' + STAMP, 'p:' + FOUNTAIN], makeCtx({ evolved }));
  assert.deepEqual(r2.cardGroups, [-1, -1], '승급 완료한 무기 카드를 승급 짝으로 묶었다');

  // 이미 결합 완료(결과 무기 보유) → 재료 두 카드 묶지 않음
  const weaponLevel = new Array(W.length).fill(0); weaponLevel[BOUNCE] = 1;
  const r3 = assignLevelUpRecipeColors(['w:' + STAMP, 'w:' + RETURN_BALL], makeCtx({ weaponLevel }));
  assert.deepEqual(r3.cardGroups, [-1, -1], '이미 결합 완료된 쌍을 묶었다');
  assert.equal(r3.recipeGroups['fusion:' + BOUNCE], undefined, '이미 결합 완료된 조합식에 색이 붙었다');
});

test('fuse: 결과 카드도 결합 조합식으로 엮는다 · 카드가 뜨지 않은 조합식은 색 없음', () => {
  const ctx = makeCtx();
  const r = assignLevelUpRecipeColors(['fuse:' + BOUNCE, 'w:' + STAMP, 'w:' + UNRELATED], ctx);
  assert.equal(r.cardGroups[0], r.cardGroups[1], 'fuse: 카드와 재료 카드가 같은 색이 아니다');
  assert.equal(r.cardGroups[2], -1);
  assert.equal(r.recipeGroups['fusion:' + BOUNCE], r.cardGroups[0]);
  assert.ok(typeof r.recipeGroups['evo:' + UNRELATED] === 'number', '미보유 무기 카드가 뜨면 그 승급 행은 색을 받아야 한다');

  const none = assignLevelUpRecipeColors(['w:' + UNRELATED, 'p:' + FOUNTAIN], makeCtx());
  assert.deepEqual(none.cardGroups, [-1, -1], '무관한 두 카드가 묶였다');
  assert.equal(none.recipeGroups['fusion:' + BOUNCE], undefined, '안 뜬 카드의 결합 조합식에 색이 붙었다');
  // 무보유 무기의 승급 행은 보조 장비 카드만으로는 색이 붙지 않는다 (보유 무기 행만)
  assert.equal(none.recipeGroups['evo:' + STAMP], undefined, '미보유 무기 승급 행에 패시브 카드 색이 붙었다');
});

test('두 조합식이 분리된 4장이면 색 0·1 로 나뉜다 · evo:/heal 카드는 조합식 없음', () => {
  const ctx = makeCtx();
  const ORB = idx('chrono_orb'); const CART = idx('mail_cart');
  const CENSER = idx('ink_censer'); const SEALING = pidx('sealing_wax');
  const r = assignLevelUpRecipeColors(
    ['w:' + ORB, 'w:' + CART, 'w:' + CENSER, 'p:' + SEALING],
    ctx,
  );
  // 시간 구체·우편 마차 = 결합 묶음(0), 잉크 향로·밀봉 왁스 = 승급 묶음(1)
  assert.equal(r.cardGroups[0], 0);
  assert.equal(r.cardGroups[1], 0);
  assert.equal(r.cardGroups[2], 1);
  assert.equal(r.cardGroups[3], 1);
  assert.notEqual(r.cardGroups[0], r.cardGroups[2], '분리된 두 조합식이 같은 색이다');
  assert.equal(r.recipeGroups['evo:' + CENSER], 1);

  const solo = assignLevelUpRecipeColors(['evo:' + STAMP, 'heal'], ctx);
  assert.deepEqual(solo.cardGroups, [-1, -1]);
  assert.deepEqual(solo.recipeGroups, {}, '승급 선택·회복 카드는 조합식이 없어야 한다');
});

/* ───────────────────────── ② 레벨업 카드 — 배지 삭제 + 색 테두리 ───────────────────────── */
test('레벨업 카드 「결합 가능」 배지 제거 — index.html 3곳 · CSS · PopupGuard · GameScene 에 .card-fuse-ready 없음', () => {
  for (const [name, src] of [['index.html', html], ['main.css', css], ['GameScene.ts', game], ['PopupGuard.ts', popup]] as const) {
    assert.ok(!src.includes('card-fuse-ready'), `${name} 에 .card-fuse-ready 가 남아 있다`);
    assert.ok(!src.includes('has-fuse-ready'), `${name} 에 .has-fuse-ready 가 남아 있다`);
  }
  assert.ok(!html.includes('>결합 가능<'), 'index.html 카드에 「결합 가능」 글자가 남아 있다');
  assert.ok(!game.includes('fuseReady'), 'GameScene 에 fuseReady 가 남아 있다');
  assert.ok(!popup.includes('fuseReady'), 'PopupGuard 에 fuseReady 가 남아 있다');
  // 카테고리 태그(폭발·결합·배달 노선 등 아이콘 태그) 줄은 그대로 — 카드마다 .card-tag + .card-axis
  const list = html.slice(html.indexOf('<div id="card-list"'), html.indexOf('<div id="card-mode-row"'));
  assert.equal((list.match(/class="card-tag-row"/g) || []).length, 3, '카드 태그 줄이 3개가 아니다');
  assert.equal((list.match(/class="card-tag val-/g) || []).length, 3, '카테고리 태그가 사라졌다');
  assert.equal((list.match(/class="card-axis hidden"/g) || []).length, 3, '행동 축 태그 자리가 사라졌다');
});

test('카드 색 테두리 — is-recipe-linked + data-recipe-group(0·1·2) · 문구·배지·아이콘 추가 없음', () => {
  // PopupGuard 가 recipeGroup 을 클래스·데이터 속성으로 반영
  const pg = stripComments(popup);
  assert.ok(pg.includes('recipeGroup?: number'), 'PopupGuard 카드 타입에 recipeGroup 이 없다');
  assert.ok(pg.includes("btn.classList.toggle('is-recipe-linked', recipeGroup >= 0);"), 'is-recipe-linked 토글이 없다');
  assert.ok(pg.includes('if (recipeGroup >= 0) btn.dataset.recipeGroup = String(recipeGroup);'), 'data-recipe-group 설정이 없다');
  assert.ok(pg.includes('else delete btn.dataset.recipeGroup;'), '색 없는 카드의 data-recipe-group 제거가 없다');
  // GameScene — 카드 목록을 저장할 때 조합식 색을 계산해 Choice.recipeGroup 에 싣는다
  const set = stripComments(methodBody(game, 'private setCurrentLevelUpChoices(choices: readonly Choice[]): void {'));
  assert.ok(set.includes("assignLevelUpRecipeColors(choices.map((c) => c.id), this.levelUpRecipeContext())"),
    'setCurrentLevelUpChoices 가 조합식 색을 계산하지 않는다');
  assert.ok(set.includes('choices[i].recipeGroup = colors.cardGroups[i] ?? -1;'), 'Choice.recipeGroup 반영이 없다');
  assert.ok(game.includes('private levelUpRecipeContext() {') && game.includes('evoPassiveIdx: this.evoPassiveIdx,'),
    '조합식 맥락(승급 보조 인덱스)이 없다');
  assert.ok(game.includes('fusionPairs,') && game.includes('evolved: this.evolved,') && game.includes('weaponLevel: this.weaponLevel,'),
    '조합식 맥락(승급 완료·보유 레벨·합체 쌍)이 없다');
  // CSS — 색 테두리(테두리색 + inset 1px = 2px 강조) + 살짝 옅은 배경, 색 번호 0·1·2 는 인주·청록·황동
  assert.ok(css.includes('.card-btn.is-recipe-linked {'), '카드 조합식 색 규칙이 없다');
  const base = css.slice(css.indexOf('.card-btn.is-recipe-linked {'), css.indexOf('.card-btn.is-recipe-linked {') + 360);
  assert.ok(base.includes('border-color: var(--recipe-accent);') && base.includes('box-shadow: inset 0 0 0 1px var(--recipe-accent);'),
    '카드 색 테두리(2px 강조)가 없다');
  assert.ok(base.includes('linear-gradient(var(--recipe-tint), var(--recipe-tint))'), '카드 옅은 배경 틴트가 없다');
  assert.ok(base.includes('--recipe-accent: var(--red);'), '기본 색이 인주 빨강이 아니다');
  const g1 = css.slice(css.indexOf('.card-btn.is-recipe-linked[data-recipe-group="1"]'), css.indexOf('.card-btn.is-recipe-linked[data-recipe-group="1"]') + 180);
  const g2 = css.slice(css.indexOf('.card-btn.is-recipe-linked[data-recipe-group="2"]'), css.indexOf('.card-btn.is-recipe-linked[data-recipe-group="2"]') + 180);
  assert.ok(g1.includes('--recipe-accent: var(--teal);'), '1번 색이 청록이 아니다');
  assert.ok(g2.includes('--recipe-accent: var(--brass);'), '2번 색이 황동이 아니다');
  assert.ok(css.includes('.card-btn.is-recipe-linked:hover:not([data-locked="true"])'), '호버에서도 색 테두리 유지 규칙이 없다');
});

/* ───────────────────────── ③ 조합표 팝업 — 배지·분홍 배경 제거 + 같은 색 행 ───────────────────────── */
test('조합표 팝업 .lr-tag 배지 전부 제거 · .is-match 분홍 배경 제거 · 일시정지 드로어 스타일 보존', () => {
  const body = stripComments(methodBody(game, 'private renderLevelUpRecipes(): void {'));
  assert.ok(!body.includes('lr-tag'), 'renderLevelUpRecipes 에 배지(.lr-tag)가 남아 있다');
  assert.ok(!body.includes('is-match'), 'renderLevelUpRecipes 에 .is-match 가 남아 있다');
  for (const lit of ["'승급 재료 등장!'", "'승급 재료'", "'보조 보유'", "'결합 재료 등장!'", "'결합 재료'", "'양쪽 보유'", "'결합 가능!'", "'결합 완료'", "'미보유'"]) {
    assert.ok(!body.includes(lit), `조합표 팝업 리터럴에 배지 ${lit} 가 남아 있다`);
  }
  assert.ok(!css.includes('.lr-row.is-match'), '전역 .lr-row.is-match 분홍 배경 규칙이 남아 있다');
  assert.ok(!css.includes('.lr-tag.is-match'), '옛 .lr-tag.is-match 규칙이 남아 있다');
  assert.ok(!css.includes('.lr-row-recipe .lr-tag'), '팝업 전용 .lr-tag 규칙이 남아 있다');
  // 일시정지·HUD 드로어는 계속 .lr-row + .lr-tag 를 쓴다 — 보존 확인
  assert.ok(css.includes('.lr-tag {'), '일시정지 드로어용 .lr-tag 스타일이 사라졌다');
  assert.ok(css.includes('.lr-row {'), '일시정지 드로어용 .lr-row 스타일이 사라졌다');
  const fusionRow = stripComments(methodBody(game, 'private buildFusionRecipeRow(fi: number, maskUnowned: boolean): HTMLElement {'));
  assert.ok(fusionRow.includes("tagCls = 'lr-tag is-fusion is-ready'"), '일시정지 조합표 배지가 사라졌다');
});

test('조합표 팝업 같은 색 행 — applyRecipeColor 로 행에 is-recipe-linked + data-recipe-group · 부품 박스 색 CSS', () => {
  const body = stripComments(methodBody(game, 'private renderLevelUpRecipes(): void {'));
  assert.ok(body.includes('const applyRecipeColor = (row: HTMLElement, recipeKey: string): void => {'),
    '행 색 적용 도우미가 없다');
  assert.ok(body.includes('const group = this.currentLevelUpRecipeColors.recipeGroups[recipeKey];'),
    '행 색이 조합식 색 묶음을 쓰지 않는다');
  assert.ok(body.includes("row.classList.add('is-recipe-linked');"), '행 is-recipe-linked 추가가 없다');
  assert.ok(body.includes('row.dataset.recipeGroup = String(group);'), '행 data-recipe-group 설정이 없다');
  assert.equal((body.match(/applyRecipeColor\(row, 'evo:' \+ i\);/g) || []).length, 2, '보유·미보유 승급 행 두 곳에 색 적용이 없다');
  assert.equal((body.match(/applyRecipeColor\(row, 'fusion:' \+ fi\);/g) || []).length, 2, '보유·미보유 결합 행 두 곳에 색 적용이 없다');
  assert.ok(!body.includes('row.append(parts, badge'), '행에 배지가 붙는다');
  // 행은 배지 없이 부품만 붙인다
  assert.equal((body.match(/row\.append\(parts\);/g) || []).length, 4, '행 부품만 붙이는 곳이 4곳이 아니다');
  // CSS — 같은 색 번호 0·1·2 를 부품 아이콘 박스(.lr-ico)에 두른다 · 행 배경 없음
  assert.ok(css.includes('.lr-row.is-recipe-linked .lr-ico {'), '조합표 행 부품 박스 색 규칙이 없다');
  const rowCss = css.slice(css.indexOf('.lr-row.is-recipe-linked .lr-ico {'), css.indexOf('.lr-row.is-recipe-linked .lr-ico {') + 220);
  assert.ok(rowCss.includes('border-color: var(--recipe-accent);') && rowCss.includes('box-shadow: inset 0 0 0 1px var(--recipe-accent);'),
    '조합표 부품 박스 테두리 색이 없다');
  assert.ok(rowCss.includes('background-color: var(--recipe-tint-bg);'), '조합표 부품 박스 틴트 배경이 없다');
  assert.ok(css.includes('.lr-row.is-recipe-linked[data-recipe-group="1"] {\n  --recipe-accent: var(--teal);'),
    '조합표 1번 색이 청록이 아니다');
  assert.ok(css.includes('.lr-row.is-recipe-linked[data-recipe-group="2"] {\n  --recipe-accent: var(--brass);'),
    '조합표 2번 색이 황동이 아니다');
  assert.ok(!/\.lr-row\.is-recipe-linked\s*\{[^}]*background-color:\s*rgba/.test(css), '조합표 행에 배경 하이라이트가 남아 있다');
});

test('조합표 점 — 배지 문구 대신 isMatch + 결합 종류로 fusionMatch 계산 · 접힌 미보유 details 유지', () => {
  const body = stripComments(methodBody(game, 'private renderLevelUpRecipes(): void {'));
  assert.ok(body.includes('if (isMatch) fusionMatch = true;'), '결합 행 isMatch 로 점을 계산하지 않는다');
  assert.ok(!body.includes('badge.textContent'), '배지 문구로 점을 계산한다');
  assert.equal((body.match(/if \(isMatch\) fusionMatch = true;/g) || []).length, 2, '보유·미보유 결합 행 두 곳 모두에서 점을 계산해야 한다');
  assert.ok(body.includes("dot.classList.toggle('hidden', !fusionMatch);"), '점 표시 토글이 없다');
  assert.ok(body.includes("details.className = 'lr-locked-details';"), '미보유 무기 조합식 접기가 사라졌다');
  assert.ok(body.includes("label.textContent = '미보유 무기 조합식 ' + lockedRows.length + '건';"), '접힌 summary 문구가 바뀌었다');
  assert.ok(!body.includes('details.open') && !body.includes("setAttribute('open'"), '접힌 details 가 기본 열림으로 바뀌었다');
});

/* ───────────────────────── ④ 도감(무기 탭) 문구·표시 정리 ───────────────────────── */
test('도감 무기 탭 소제목 — 「승급 무기」·「결합 무기」만 · intro 종수 요약 유지', () => {
  const codex = stripComments(methodBody(game, 'private buildCodexWeapons(): HTMLElement {'));
  assert.ok(codex.includes("evoHeading.textContent = '승급 무기';"), '승급 소제목이 「승급 무기」가 아니다');
  assert.ok(codex.includes("heading.textContent = '결합 무기';"), '결합 소제목이 「결합 무기」가 아니다');
  assert.ok(!codex.includes("'승급 무기 — 무기 Lv.'"), '승급 소제목에 Lv.8·조건 설명이 남아 있다');
  assert.ok(!codex.includes("'결합 무기 — 두 무기 Lv.'"), '결합 소제목에 Lv.8·조건 설명이 남아 있다');
  assert.ok(!codex.includes('패시브 불필요 · Lv.'), '결합 조건 설명이 남아 있다');
  assert.ok(!codex.includes('+ 소포 상자'), '승급 조건 설명이 남아 있다');
  assert.ok(game.includes("intro.textContent = '발견 ' + weaponFound + '/' + (g.weapons.length + g.evolutions.length)\n        + ' — 승급 ' + g.evolutions.length + '종 · 결합 ' + g.fusions.length + '종';"),
    '도감 intro 종수 요약이 바뀌었다');
});

test('도감 미발견 — 격자 칸·상세 시트 조합식 모두 ? 박스·??? 만(이름·문구 없음) · 구형 카드 ??? 문구 제거', () => {
  // 격자 칸: 미발견은 ? 하나만 — 실제 아이콘·이름·「아직 손에 넣지 못한」 문구 없음
  const cell = stripComments(methodBody(game, 'private makeCodexStampCell('));
  assert.ok(cell.includes("q.textContent = '?';\n      btn.appendChild(q);"), '미발견 칸의 ? 표시가 없다');
  assert.ok(cell.includes("btn.setAttribute('aria-label', known ? name + ' — ' + kindLabel + (routeLink ? ' · 배달 노선' : '') : '???');"),
    '격자 칸 aria-label 이 바뀌었다');
  assert.ok(!cell.includes('아직 손에 넣지 못한'), '미발견 칸에 옛 문구가 남아 있다');
  // 상세 시트 조합식: 미발견 재료·결과는 ? 박스(xl) 하나만 — 이름 span 없음
  const formula = stripComments(methodBody(game, 'private makeCodexSheetFormula('));
  assert.ok(formula.includes("item.appendChild(known ? this.createCodexIcon(iconId, 'xl') : this.createCodexUnknownIcon('xl'));"),
    '조합식 미발견 재료가 ? 박스가 아니다');
  assert.ok(!formula.includes("known ? name : '???'") && !formula.includes("known ? name : '?'"), '조합식에 ??? 글자가 남아 있다');
  assert.ok(formula.includes('if (known) {') && formula.includes('label.textContent = name;'),
    '발견한 재료만 이름을 그리는 조건이 없다');
  // 미발견 셀 시트: 제목 ??? 외 본문·배지 없음(스포일러·문장 없음)
  const open = stripComments(methodBody(game, 'private openCodexWeaponSheet('));
  assert.ok(open.includes("if (!known) {\n      titleEl.textContent = '???';"), '미발견 셀 시트 제목이 ??? 가 아니다');
  assert.ok(open.includes('} else if (kind === \'fusion\') {'), '미발견 분기가 본문을 그리지 않고 갈라지지 않는다');
  const unknownBranch = open.slice(open.indexOf('if (!known) {'), open.indexOf("} else if (kind === 'fusion')"));
  assert.ok(!unknownBranch.includes('appendHighlightedText') && !unknownBranch.includes('makeCodexSheetFormula'),
    '미발견 셀 시트에 설명·조합식을 그린다');
  // 드로어 조합 한 칸(공용 — 인게임 미니 팝업)도 같은 규칙
  const part = stripComments(methodBody(game, "private makeCodexRecipePart(iconId: string, name: string, extraClass = '', unknown = false): HTMLElement {"));
  assert.ok(!part.includes("unknown ? '???' : name"), 'makeCodexRecipePart 에 ??? 글자가 남아 있다');
  assert.ok(part.includes('if (!unknown) {') && part.includes('nameEl.textContent = name;'),
    '미발견이면 이름 span 을 그리지 않아야 한다');
  // 옛 긴 미발견 문구는 무기 도감 소스에 더 이상 없다(보조 장비 탭 문구는 범위 밖 유지)
  assert.ok(!stripComments(game).includes('아직 손에 넣지 못한 무기입니다.'), 'GameScene.ts 에 옛 미발견 문구 「아직 손에 넣지 못한 무기입니다.」가 남아 있다');
  assert.ok(!stripComments(game).includes('아직 손에 넣지 못한 결합 무기입니다.'), 'GameScene.ts 에 옛 미발견 문구 「아직 손에 넣지 못한 결합 무기입니다.」가 남아 있다');
  // 테스트 스크립트 등록
  assert.ok(pkg.scripts && typeof pkg.scripts['test:levelup-recipe-color'] === 'string', 'test:levelup-recipe-color 스크립트가 없다');
  assert.ok(pkg.scripts.test.includes('npm run test:levelup-recipe-color'), 'npm test 에 새 스위트가 연결되지 않았다');
});
