/**
 * tests/route-weapon-badge.test.ts — 「배달 노선」 계열 무기 표시 회귀 검사 (2026-12-24).
 *
 * ① 판정은 behavior === 'route-link' 하나로만 한다(무기 id 하드코딩 금지) —
 *   진화형은 기본 무기의 behavior 를 그대로 이어받고(진화 데이터에 behavior 없음), 합체 포함.
 * ② 도감 「무기」 탭 카드(진화 카드·합체 카드) — 발견한 route-link 무기 이름 옆 뱃지 줄에
 *   「배달 노선」 배지(.codex-badge.is-route) · 미발견(??? 가림) 카드에는 배지 숨김 ·
 *   카드 aria-label 에도 「배달 노선」 포함(미발견 카드 aria-label 은 그대로 ???).
 * ③ 레벨업·진화 선택 카드 축 태그 weaponAxisLabel('route-link') === '배달 노선'.
 * ④ CSS — .codex-badge.is-route 가 진화·합체 배지와 같은 크기 규칙을 쓰고 색으로 구분된다.
 *
 * 실행 (저장소 루트에서):
 *   npx esbuild tests/route-weapon-badge.test.ts --bundle --platform=node --format=esm \
 *     --outfile=/tmp/route-weapon-badge.mjs && node --test /tmp/route-weapon-badge.mjs
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const read = (rel: string): string => fs.readFileSync(path.join(root, rel), 'utf8');
const css = read('src/styles/main.css');
const game = read('src/game/GameScene.ts');
const engine = JSON.parse(read('src/config/engine.json'));

function methodBody(src: string, signature: string): string {
  const from = src.indexOf(signature);
  assert.ok(from >= 0, `메서드를 찾지 못했다: ${signature}`);
  const to = src.indexOf('\n  }\n', from);
  assert.ok(to > from, `메서드 끝을 찾지 못했다: ${signature}`);
  return src.slice(from, to);
}
const stripComments = (s: string): string => s.replace(/\/\/.*$/gm, '');
const occurrences = (s: string, needle: string): number => s.split(needle).length - 1;

/* ① 판정 기준 — engine.json behavior === 'route-link' */
test('engine.json — route-link 무기는 behavior 로만 판정된다 (기본 2종 + 합체 1종)', () => {
  const weapons: Array<{ id: string; name: string; behavior: string; fusionOnly?: boolean }> = engine.game.weapons;
  const route = weapons.filter((w) => w.behavior === 'route-link');
  assert.deepEqual(route.map((w) => w.id).sort(), ['delivery_signpost', 'postcode_beacon', 'sticky_postcode_net']);
  const fusion = route.find((w) => w.id === 'sticky_postcode_net')!;
  assert.equal(fusion.fusionOnly, true, '접착 우편번호 결계는 fusionOnly 합체 무기여야 한다');
  assert.equal(route.find((w) => w.id === 'delivery_signpost')!.fusionOnly, undefined);
  assert.equal(route.find((w) => w.id === 'postcode_beacon')!.fusionOnly, undefined);
  // behavior 가 'route-link' 가 아닌 비슷한 이름의 무기들은 이번 분류가 아니다
  for (const id of ['ink_seal_route', 'national_mail_net', 'sticky_stamp_trail']) {
    const w = weapons.find((x) => x.id === id);
    assert.ok(w, `무기 ${id} 를 찾지 못했다`);
    assert.notEqual(w!.behavior, 'route-link', `${id} 는 route-link 가 아니어야 한다`);
  }
});

test('진화형은 기본 무기의 behavior 를 이어받는다 — 진화 데이터에 behavior 가 없다', () => {
  const evolutions: Array<{ weaponId: string; name: string; behavior?: string }> = engine.game.evolutions;
  for (const e of evolutions) assert.ok(!('behavior' in e), `진화 ${e.weaponId} 에 behavior 가 따로 있다`);
  const byId = new Map<string, { behavior: string }>(engine.game.weapons.map((w: { id: string; behavior: string }) => [w.id, w]));
  const routeEvos = evolutions.filter((e) => byId.get(e.weaponId)!.behavior === 'route-link');
  assert.deepEqual(routeEvos.map((e) => e.name).sort(), ['우편번호 관제탑', '전국 배달 노선'].sort());
  assert.equal(routeEvos.find((e) => e.weaponId === 'delivery_signpost')!.name, '전국 배달 노선');
  assert.equal(routeEvos.find((e) => e.weaponId === 'postcode_beacon')!.name, '우편번호 관제탑');
});

test('isRouteLinkWeapon — behavior === route-link 만 본다 (무기 id 하드코딩 금지)', () => {
  const fn = methodBody(game, 'private isRouteLinkWeapon(w: WeaponDef): boolean {');
  const code = stripComments(fn);
  assert.ok(code.includes("return w.behavior === 'route-link';"), 'behavior === route-link 판정이 바뀌었다');
  assert.ok(!/delivery_signpost|postcode_beacon|sticky_postcode_net/.test(code), '무기 id 가 하드코딩됐다');
});

/* ② 도감 무기 카드 — 진화 카드·합체 카드 */
test('도감 무기 탭 — route-link 무기 카드에만 「배달 노선」 배지, 발견 전(??? 가림)에는 숨김', () => {
  const fn = methodBody(game, 'private buildCodexWeapons(): HTMLElement {');
  const code = stripComments(fn);
  // 진화 카드 + 합체 카드 두 곳에서만 배지를 붙인다
  assert.equal(occurrences(code, 'if (known && this.isRouteLinkWeapon(w)) {'), 2,
    '배달 노선 배지는 진화·합체 카드의 발견 상태 조건에서만 붙어야 한다');
  assert.equal(occurrences(code, "routeBadge.className = 'codex-badge is-route';"), 2,
    'route 배지 클래스(.codex-badge.is-route)가 두 곳에 없다');
  assert.equal(occurrences(code, "routeBadge.textContent = '배달 노선';"), 2,
    'route 배지 문구(「배달 노선」)가 두 곳에 없다');
  // 진화 배지(진화)·합체 배지(합체)는 그대로 두고 route 배지를 그 뒤에 붙인다
  assert.ok(code.includes("badge.className = 'codex-badge is-evo';") && code.includes("badge.textContent = '진화';"));
  assert.ok(code.includes("badge.className = 'codex-badge is-fusion';") && code.includes("badge.textContent = '합체';"));
  assert.ok(!code.includes("'codex-badge is-' +"), '동적 클래스로 배지를 만들지 않는다');
});

test('도감 무기 카드 aria-label — 발견한 route-link 무기는 「배달 노선」 포함, 미발견 카드는 ??? 그대로', () => {
  const fn = methodBody(game, 'private buildCodexWeapons(): HTMLElement {');
  const code = stripComments(fn);
  assert.equal(occurrences(code, "const routePrefix = this.isRouteLinkWeapon(w) ? '배달 노선 · ' : '';"), 3,
    '진화 카드·진화 없음 카드·합체 카드 aria-label 에 routePrefix 가 모두 없다');
  assert.ok(code.includes("? w.name + ' — 진화 카드 · ' + routePrefix + w.role + ' · 기본 무기 ' + w.name + ' + '"),
    '진화 카드 aria-label 이 바뀌었다');
  assert.ok(code.includes("? w.name + ' — ' + routePrefix + w.role + ' · 진화 없음'"),
    '진화 없음 카드 aria-label 이 바뀌었다');
  assert.ok(code.includes("f.name + ' — 합체 카드 · ' + routePrefix + '합체 조합: ' + wa.name + ' + ' + wb.name + ' → ' + f.name"),
    '합체 카드 aria-label 이 바뀌었다');
  // 미발견 카드 aria-label 은 예전 ??? 문구 그대로 — routePrefix 가 붙지 않는다
  assert.ok(code.includes(": '??? — 아직 손에 넣지 못한 무기입니다.');"), '미발견 무기 카드 aria-label 이 바뀌었다');
  assert.ok(code.includes("card.setAttribute('aria-label', '??? — 아직 손에 넣지 못한 합체 무기입니다.');"),
    '미발견 합체 카드 aria-label 이 바뀌었다');
});

test('도감 무기 카드 aria-label — 실제로 route-link 무기만 「배달 노선」 이 붙는다', () => {
  // buildCodexWeapons 의 세 aria-label 분기를 데이터로 재현해 확인한다
  const byId = new Map<string, { behavior: string; role: string; name: string }>(
    engine.game.weapons.map((w: { id: string; behavior: string; role: string; name: string }) => [w.id, w]));
  const prefix = (id: string): string => (byId.get(id)!.behavior === 'route-link' ? '배달 노선 · ' : '');
  for (const id of ['delivery_signpost', 'postcode_beacon', 'sticky_postcode_net']) {
    assert.equal(prefix(id), '배달 노선 · ', `${id} 에 배달 노선 접두가 붙어야 한다`);
  }
  assert.equal(prefix('ink_seal_route'), '');
  assert.equal(prefix('national_mail_net'), '');
});

/* ③ 레벨업·진화 선택 카드 축 태그 */
test('weaponAxisLabel — route-link 축 태그는 「배달 노선」', () => {
  const fn = methodBody(game, 'private weaponAxisLabel(w: WeaponDef): string {');
  assert.ok(fn.includes("case 'route-link': return '배달 노선';"), "route-link 축 태그가 '배달 노선' 이 아니다");
  assert.ok(!fn.includes("case 'route-link': return '노선';"), '옛 「노선」 태그가 남아 있다');
  // 다른 축 태그는 그대로
  assert.ok(fn.includes("case 'trail': return '장판';"), 'trail 축 태그가 바뀌었다');
});

/* ④ CSS */
test('CSS — .codex-badge.is-route 는 황동 계열 배지, 진화·합체와 같은 캡션 크기 규칙', () => {
  const from = css.indexOf('.codex-badge.is-route {');
  assert.ok(from >= 0, '.codex-badge.is-route 규칙이 없다');
  const rule = css.slice(from, css.indexOf('}', from));
  assert.ok(rule.includes('border-color: var(--brass);'), 'route 배지 테두리가 황동이 아니다');
  assert.ok(rule.includes('color: #6b501e;'), 'route 배지 글씨색이 다르다');
  assert.ok(rule.includes('background-color: rgba(154, 122, 58, 0.14);'), 'route 배지 배경이 다르다');
  const sizeBlock = css.slice(css.indexOf('.codex-badge.is-evo,'), css.indexOf('.codex-badge.is-evo,') + 220);
  assert.ok(sizeBlock.includes('.codex-badge.is-route {') && sizeBlock.includes('font-size: var(--fs-caption);')
    && sizeBlock.includes('padding: 1px 6px;'), 'route 배지가 진화·합체 배지와 같은 크기 규칙에 없다');
});
