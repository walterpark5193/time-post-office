/**
 * tests/build-evo-badge.test.ts — 상단 빌드 슬롯 승급 배지 회귀 검사 (2026-12-26).
 *
 * 동현 님 지시: "승급임박, 재료필요는 아이콘 표시할 필요 없어."
 *  · 「승급 가능!」만 슬롯 안 모서리 붉은 원형 인장(위 화살표 ↑) + 황동 테두리 강조(.is-evo-ready)
 *  · 「승급 임박」·「재료 필요」는 배지·강조·문구 없음 (is-evo-need · is-soon · is-need · 자물쇠 기호 제거)
 *  · 판정 로직(Lv.최대 + 보조 장비 보유)은 그대로 — title·aria-label 에도 「승급 가능!」만 붙는다
 *
 * 실행 (저장소 루트에서):
 *   npx esbuild tests/build-evo-badge.test.ts --bundle --platform=node --format=esm \
 *     --outfile=/tmp/build-evo-badge.mjs && node --test /tmp/build-evo-badge.mjs
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const game = fs.readFileSync(path.join(root, 'src/game/GameScene.ts'), 'utf8');
const css = fs.readFileSync(path.join(root, 'src/styles/main.css'), 'utf8');

function methodBody(src: string, signature: string): string {
  const from = src.indexOf(signature);
  assert.ok(from >= 0, `메서드를 찾지 못했다: ${signature}`);
  const to = src.indexOf('\n  }\n', from);
  assert.ok(to > from, `메서드 끝을 찾지 못했다: ${signature}`);
  return src.slice(from, to);
}
const stripComments = (s: string): string => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

test('renderBuildHud — 승급 가능 배지만: 「승급 임박」·「재료 필요」 문구·분기 없음', () => {
  const fn = stripComments(methodBody(game, 'private renderBuildHud(): void {'));
  assert.ok(fn.includes("'승급 가능!'"), '「승급 가능!」 문구가 없다');
  assert.ok(!fn.includes('승급 임박'), '「승급 임박」 문구/분기가 남아 있다');
  assert.ok(!fn.includes('재료 필요'), '「재료 필요」 문구/분기가 남아 있다');
  // 판정 로직은 그대로 — Lv.최대 && 보조 장비 보유일 때만 canEvolve
  assert.ok(fn.includes('const passiveReady = pIdx >= 0 && this.passiveLevel[pIdx] >= 1;'),
    '보조 장비 보유 판정이 바뀌었다');
  assert.ok(fn.includes('let canEvolve = false;'), 'canEvolve 변수가 없다');
  assert.ok(fn.includes('canEvolve = lv >= g.weaponMaxLevel && passiveReady;'),
    '승급 가능 판정(최대 레벨 && 보조 장비)이 바뀌었다');
  assert.ok(fn.includes('addItem(this.weaponDisplayIconId(i), this.weaponDisplayName(i), lv, g.weaponMaxLevel, evolved || fused, false, g.weapons[i].id, canEvolve);'),
    'addItem 에 canEvolve 를 넘기지 않는다');
  // 「승급 가능!」 접근성 문구는 title·aria-label 양쪽에 유지
  assert.ok(fn.includes("const evoHint = canEvolve ? '승급 가능!' : '';"), '승급 가능! 문구 정의가 바뀌었다');
  assert.equal(fn.split("(evoHint ? ' · ' + evoHint : '')").length - 1, 4,
    'title·aria-label 네 곳의 「승급 가능!」 접근성 문구가 바뀌었다');
});

test('승급 가능 배지 DOM — is-evo-ready + 14px 원형 인장(↑), 상태 클래스·자물쇠 없음', () => {
  const fn = stripComments(methodBody(game, 'private renderBuildHud(): void {'));
  assert.ok(fn.includes('if (canEvolve) {\n        item.classList.add(\'is-evo-ready\');'),
    '승급 가능 슬롯 강조 클래스(.is-evo-ready)가 없다');
  assert.ok(fn.includes("badge.className = 'build-evo-badge';"), '배지 클래스가 단일 build-evo-badge 가 아니다');
  assert.ok(fn.includes("badge.setAttribute('aria-hidden', 'true');"), '배지가 장식으로 숨겨지지 않는다');
  assert.ok(fn.includes('badge.appendChild(createEvoBadgeGlyph());'), '배지 기호(↑)를 붙이지 않는다');
  assert.ok(!fn.includes('is-evo-need') && !fn.includes('is-evo-near') && !fn.includes('is-soon') && !fn.includes('is-need'),
    '승급 임박·재료 필요 전용 클래스 경로가 남아 있다');
  assert.ok(!fn.includes('evoState') && !fn.includes('EvoBadgeState'), 'EvoBadgeState·evoState 경로가 남아 있다');
});

test('createEvoBadgeGlyph — 위 화살표(↑) 하나만 그리는 무인자 함수, 자물쇠 경로 제거', () => {
  const glyph = stripComments(game.slice(game.indexOf('function createEvoBadgeGlyph'), game.indexOf('function createEvoBadgeGlyph') + 1200));
  assert.ok(game.includes('function createEvoBadgeGlyph(): SVGSVGElement {'), 'createEvoBadgeGlyph 시그니처가 바뀌었다');
  assert.ok(!game.includes('EvoBadgeState'), 'EvoBadgeState 타입이 남아 있다');
  assert.ok(glyph.includes("addPath('M6 10V2.4');") && glyph.includes("addPath('M2.8 5.4 6 2.1l3.2 3.3');"),
    '위 화살표(↑) 경로가 바뀌었다');
  assert.ok(!glyph.includes("state === 'need'") && !glyph.includes('M4.2 5.5V4.2'), '자물쇠 기호 경로가 남아 있다');
});

test('main.css — is-evo-ready 강조 + 붉은 원형 인장만, is-evo-near·is-evo-need·is-soon·is-need 규칙 제거', () => {
  assert.ok(css.includes('.build-item.is-evo-ready { border-color: var(--brass);'), '.is-evo-ready 황동 강조 규칙이 없다');
  const badge = css.slice(css.indexOf('.build-evo-badge {'), css.indexOf('.build-evo-badge {') + 400);
  assert.ok(badge.includes('width:14px; height:14px; border-radius:50%;')
    && badge.includes('background-color:var(--red-dark);') && badge.includes('border:1px solid var(--brass);'),
    '붉은 원형 인장(14px·red-dark·brass) 스타일이 바뀌었다');
  assert.ok(css.includes('.build-evo-badge svg { display:block; width:9px; height:9px; }'), '배지 SVG 크기 규칙이 없다');
  for (const dead of ['.is-evo-near', '.is-evo-need', '.is-evo-imminent', '.build-evo-badge.is-soon', '.build-evo-badge.is-need', '.build-evo-badge.is-ready']) {
    assert.ok(!css.includes(dead), `제거해야 할 CSS 규칙이 남아 있다: ${dead}`);
  }
});
