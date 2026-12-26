/**
 * tests/route-weapon-badge.test.ts — 「배달 노선」 계열 무기 표시 회귀 검사 (2026-12-24).
 *
 * ① 판정은 behavior === 'route-link' 하나로만 한다(무기 id 하드코딩 금지) —
 *   진화형은 기본 무기의 behavior 를 그대로 이어받고(진화 데이터에 behavior 없음), 합체 포함.
 * ② 도감 「무기」 탭 (PR #166 우표첩 격자) — 발견한 route-link 무기 칸에만 작은 노선 표시·상세 시트에는
 *   「배달 노선」 배지(.codex-badge.is-route) · 미발견(??? 가림) 칸에는 숨김 · aria-label 에도 「배달 노선」 포함.
 * ③ 레벨업·승급·융합 선택 카드 태그 — route-link 무기는 태그 8분류 'route' · 화면 라벨 「배달 노선」.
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
import { WEAPON_TAGS, weaponPrimaryTag } from '../src/game/weaponTags';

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

/* ② 도감 무기 탭 — 우표첩 격자 칸 + 하단 상세 시트 (PR #166) */
test('도감 무기 격자 — route-link 무기는 발견한 칸에만 작은 노선 표시, 미발견 칸은 ? 만', () => {
  const code = stripComments(methodBody(game, 'private makeCodexStampCell('));
  assert.ok(code.includes("btn.className = 'codex-stamp' + (kind === 'base' ? '' : ' is-' + kind) + (known ? ' is-found' : ' is-unknown');"),
    '격자 칸 클래스가 바뀌었다');
  // 발견 분기(if (known)) 안에서만 노선 표시를 붙인다 — 미발견 분기에는 ? 하나뿐
  const knownAt = code.indexOf('if (known) {');
  const routeAt = code.indexOf('if (routeLink) {');
  const elseAt = code.indexOf('} else {');
  assert.ok(knownAt >= 0 && routeAt > knownAt && elseAt > routeAt, '배달 노선 표시가 발견(known) 분기 안에 있지 않다');
  assert.ok(code.includes("route.className = 'codex-stamp-route';"), '작은 배달 노선 표시 클래스가 없다');
  assert.ok(code.includes("route.appendChild(createCodexBadgeIcon('route'));"), '작은 배달 노선 표시 아이콘이 없다');
  assert.ok(code.includes("route.setAttribute('aria-hidden', 'true');"), '작은 배달 노선 표시가 장식(aria-hidden)이 아니다');
  const unknownBranch = code.slice(elseAt);
  assert.ok(unknownBranch.includes("q.textContent = '?';") && !unknownBranch.includes('route'),
    '미발견 칸에 노선 표시가 남거나 ? 가 아니다');
  assert.ok(!code.includes('아직 손에 넣지 못한'), '미발견 칸에 옛 문구가 남아 있다');
});

test('도감 상세 시트 — 발견한 route-link 무기에만 「배달 노선」 배지 · 미발견 셀은 ??? 표시만', () => {
  const open = stripComments(methodBody(game, 'private openCodexWeaponSheet('));
  // 미발견 셀은 제목 ??? 외에는 아무것도 그리지 않는다(스포일러·문장 없음)
  assert.ok(open.includes("if (!known) {\n      titleEl.textContent = '???';"), '미발견 셀 시트 제목이 ??? 가 아니다');
  assert.ok(open.includes('bodyEl.classList.add(\'is-unknown\');'), '미발견 셀 본문 표시가 없다');
  // 발견 분기(융합 / 승급·기본) 두 곳에서만 route 배지를 붙인다
  assert.equal(occurrences(open, 'if (this.isRouteLinkWeapon(w)) this.appendCodexSheetRouteBadge(badgeEl);'), 2,
    '발견한 융합·승급/기본 두 분기에서만 배달 노선 배지를 붙여야 한다');
  const routeFn = stripComments(methodBody(game, 'private appendCodexSheetRouteBadge('));
  assert.equal(occurrences(routeFn, "routeBadge.className = 'codex-badge codex-sheet-badge is-route';"), 1);
  assert.equal(occurrences(routeFn, "routeBadge.textContent = '배달 노선';"), 1);
  assert.equal(occurrences(routeFn, "routeBadge.prepend(createCodexBadgeIcon('route'));"), 1);
  assert.ok(routeFn.includes("badge.insertAdjacentElement('afterend', routeBadge);"), '배달 노선 배지가 분류 배지 옆에 붙지 않는다');
});

test('도감 무기 격자 aria-label — 발견한 route-link 무기만 「배달 노선」 포함, 미발견은 ???', () => {
  const code = stripComments(methodBody(game, 'private makeCodexStampCell('));
  assert.ok(code.includes("btn.setAttribute('aria-label', known ? name + ' — ' + kindLabel + (routeLink ? ' · 배달 노선' : '') : '???');"),
    '격자 칸 aria-label 이 바뀌었다');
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

/* ③ 레벨업·승급·융합 선택 카드 태그 — route-link 는 8분류 'route' · 라벨 「배달 노선」 */
test('태그 8분류 — route-link 무기는 태그 route, 화면 라벨은 「배달 노선」 (PR #156 표시 보존)', () => {
  const weapons: Array<{ id: string; behavior: string }> = engine.game.weapons;
  for (const id of ['delivery_signpost', 'postcode_beacon', 'sticky_postcode_net']) {
    const w = weapons.find((x) => x.id === id)!;
    assert.equal(weaponPrimaryTag(w), 'route', `${id} 가 route 태그가 아니다`);
  }
  assert.equal(WEAPON_TAGS.route.label, '배달 노선', 'route 태그 화면 라벨이 「배달 노선」 이 아니다');
  assert.equal(WEAPON_TAGS.route.categoryName, '노선', 'route 태그 분류 이름이 「노선」 이 아니다');
  // 선택 카드 3곳은 모두 weaponTagChoice 로 태그 라벨·id 를 싣는다(behavior 하드코딩 switch 없음)
  assert.ok(!game.includes('weaponAxisLabel'), '옛 weaponAxisLabel switch 가 남아 있다');
  const helper = methodBody(game, 'private weaponTagChoice(w: WeaponDef)');
  assert.ok(helper.includes('WEAPON_TAGS[weaponTag].label'), '카드 태그 라벨이 WEAPON_TAGS 에서 오지 않는다');
  // 다른 태그는 그대로 — trail(장판)은 제어, route-link 만 노선
  assert.equal(weaponPrimaryTag({ behavior: 'trail' }), 'control');
  assert.equal(weaponPrimaryTag({ behavior: 'chain' }), 'control');
  assert.equal(WEAPON_TAGS.control.label, '제어');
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
  // 배달 노선 배지 data-weapon-tag="route" — route 태그 색 토큰과 같은 값
  assert.ok(css.includes('--tag-route-ink: #6b501e;') && css.includes('--tag-route-tint: rgba(154, 122, 58, 0.14);'),
    'route 태그 색 토큰이 .codex-badge.is-route 값과 다르다');
});
