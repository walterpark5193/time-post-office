/**
 * tests/axis-trait-icons.test.ts — 무기 태그 8분류 아이콘 · 도감 분류 배지 아이콘 ·
 * 배달원 고유 특성/규칙 라벨 칩 통일 회귀 검사 (2026-12-26 8분류 개편).
 *
 * ① 무기 태그 8분류(src/game/weaponTags.ts) — engine.json 무기 84종(행동 33종)이 전부
 *   8개 태그 중 하나로 매핑되고, 태그마다 아이콘(src/ui/axisIcons.ts AXIS_ICONS)이 하나씩 있으며
 *  8개 아이콘은 모두 실루엣이 다르다(37개 행동 축 선화 → 8개 큰 분류 채움/굵은선 아이콘).
 *   아이콘 스타일은 24 격자·stroke currentColor·이모지 0, 채움(SOLID)과 선을 섞는다.
 * ② 레벨업·승급·융합 선택 카드 `.card-axis` — data-weapon-tag(8분류) + 글자 앞 인라인 SVG
 *   (aria-hidden) + 라벨 텍스트 유지. 색은 CSS --tag-<id>-ink/tint/line 토큰.
 * ③ 도감 무기 카드 분류 배지 3종(승급·융합·배달 노선) — 앞에 SVG 아이콘, 배지 글자는 그대로.
 * ④ 배달원 선택 카드 고유 규칙 줄 — 특성 줄과 같은 밴드([rule_<id> 아이콘] + 「고유 규칙」 라벨 칩 + 문구),
 *   접두 「고유 규칙:」는 라벨 칩으로, 전체 문구는 aria-label, 잠긴 배달원 ??? 유지.
 * ⑤ 도감 「배달원」 탭 — 선택 카드와 같은 밴드 구조(스탯 아이콘 createMetaIcon 재사용·
 *   rule 아이콘·라벨 칩·값), 잠긴 배달원 ??? 유지.
 * ⑥ formatCharacterRuleDesc 문구·접두와 일시정지 #pause-rule 은 그대로.
 *
 * 실행 (저장소 루트에서):
 *   npx esbuild tests/axis-trait-icons.test.ts --bundle --platform=node --format=esm \
 *     --outfile=/tmp/axis-trait-icons.mjs && node --test /tmp/axis-trait-icons.mjs
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { AXIS_ICONS, CODEX_BADGE_ICONS, isWeaponTagId } from '../src/ui/axisIcons';
import {
  WEAPON_TAG_IDS, WEAPON_TAGS, BEHAVIOR_TO_TAG, behaviorToTag, weaponPrimaryTag, countOwnedWeaponTags,
} from '../src/game/weaponTags';

const root = process.cwd();
const read = (rel: string): string => fs.readFileSync(path.join(root, rel), 'utf8');
const css = read('src/styles/main.css');
const game = read('src/game/GameScene.ts');
const popup = read('src/ui/PopupGuard.ts');
const axisSrc = read('src/ui/axisIcons.ts');
const tagsSrc = read('src/game/weaponTags.ts');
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

interface W { id: string; name: string; behavior: string; fusionOnly?: boolean }
const WEAPONS: W[] = engine.game.weapons;
const BEHAVIORS = [...new Set(WEAPONS.map((w) => w.behavior))].sort();

/* ① 태그 8분류 + 아이콘 세트 */
test('무기 84종 → 태그 8분류 — 행동 33종 전부가 8개 태그 하나로 매핑된다', () => {
  assert.equal(WEAPONS.length, 84);
  assert.equal(BEHAVIORS.length, 33);
  assert.equal(WEAPON_TAG_IDS.length, 8);
  assert.deepEqual(Object.keys(WEAPON_TAGS).sort(), [...WEAPON_TAG_IDS].sort());
  assert.deepEqual(Object.keys(BEHAVIOR_TO_TAG).sort(), BEHAVIORS, 'behavior 33종과 매핑 키가 다르다');
  const tagsUsed = new Set<string>();
  for (const w of WEAPONS) {
    const tag = weaponPrimaryTag(w);
    assert.ok(WEAPON_TAG_IDS.includes(tag), `${w.id}(${w.behavior}) 태그 ${tag} 가 8분류가 아니다`);
    tagsUsed.add(tag);
  }
  assert.equal(tagsUsed.size, 8, '84종이 8개 태그를 전부 쓰지 않는다');
  assert.throws(() => behaviorToTag('nope'), /알 수 없는 무기 behavior/);
  assert.equal(behaviorToTag('route-link'), 'route');
  assert.equal(behaviorToTag('bomb'), 'blast');
  // 보유 무기 태그 세기 — 합 84 · 8키 전부 존재
  const counts = countOwnedWeaponTags(WEAPONS);
  assert.deepEqual(Object.keys(counts).sort(), [...WEAPON_TAG_IDS].sort());
  assert.equal(Object.values(counts).reduce((a, b) => a + b, 0), 84);
  assert.equal(counts.route, 3);
  assert.equal(counts.blast, 13);
});

test('태그별 무기 분포 — 비합체 최소 3종(노선 예외 2종+융합 1) · 고른 분포(한쪽 쏠림 없음)', () => {
  for (const tag of WEAPON_TAG_IDS) {
    const all = WEAPONS.filter((w) => weaponPrimaryTag(w) === tag);
    const base = all.filter((w) => w.fusionOnly !== true);
    if (tag === 'route') {
      assert.equal(all.length, 3, '노선 태그는 기존 route-link 3종 그대로');
      assert.equal(base.length, 2);
    } else {
      assert.ok(base.length >= 3, `${tag}: 비합체 무기가 ${base.length}종(3종 이상 필요)`);
      assert.ok(all.length >= 8 && all.length <= 16, `${tag}: 전체 ${all.length}종 분포가 고르지 않다`);
    }
  }
  // 8개 분류 최대/최소 비율이 2배를 넘지 않는다 (노선 예외)
  const totals = WEAPON_TAG_IDS.filter((t) => t !== 'route').map((t) => WEAPONS.filter((w) => weaponPrimaryTag(w) === t).length);
  assert.ok(Math.max(...totals) <= Math.min(...totals) * 2, `분포 불균형: ${totals.join('/')}`);
});

test('태그 아이콘 8종 — 태그마다 하나, 8개 모두 서로 다른 그림 · 메타와 1:1', () => {
  for (const tag of WEAPON_TAG_IDS) {
    const meta = WEAPON_TAGS[tag];
    assert.equal(meta.id, tag);
    assert.equal(meta.icon, tag, `${tag}: 아이콘 키가 태그와 다르다`);
    assert.equal(meta.colorToken, '--tag-' + tag);
    assert.ok(meta.label.length > 0 && meta.description.length > 0);
    assert.ok(meta.synergy.twoSet.includes('2세트') && meta.synergy.threeSet.includes('3세트'), `${tag}: 시너지 초안 문구`);
    assert.ok(isWeaponTagId(meta.icon), `${tag}: AXIS_ICONS 에 없다`);
    assert.ok(AXIS_ICONS[tag].length > 0, `${tag}: 아이콘이 비었다`);
  }
  assert.deepEqual(Object.keys(AXIS_ICONS).sort(), [...WEAPON_TAG_IDS].sort(), 'AXIS_ICONS 키가 8분류와 다르다');
  assert.equal(Object.keys(AXIS_ICONS).length, 8);
  const shapes = new Set(WEAPON_TAG_IDS.map((t) => JSON.stringify(AXIS_ICONS[t])));
  assert.equal(shapes.size, 8, '두 태그가 같은 아이콘을 쓴다');
  assert.equal(isWeaponTagId('없는태그'), false);
  assert.equal(isWeaponTagId(null), false);
  // 태그 설명·라벨이 서로 겹치지 않는다
  assert.equal(new Set(WEAPON_TAG_IDS.map((t) => WEAPON_TAGS[t].label)).size, 8, '두 태그가 같은 라벨을 쓴다');
});

test('아이콘 스타일 — 24 격자 · stroke currentColor · aria-hidden · 채움+선 혼합 · 이모지 없음', () => {
  assert.ok(axisSrc.includes("svg.setAttribute('viewBox', '0 0 24 24');"), 'viewBox 24 격자가 아니다');
  assert.ok(axisSrc.includes("svg.setAttribute('stroke', 'currentColor');"), 'stroke currentColor 가 아니다');
  assert.ok(axisSrc.includes("svg.setAttribute('stroke-width', '2');"), '기본 stroke-width 2 가 아니다');
  assert.ok(axisSrc.includes("svg.setAttribute('stroke-linecap', 'round');") && axisSrc.includes("svg.setAttribute('stroke-linejoin', 'round');"));
  assert.ok(axisSrc.includes("svg.setAttribute('aria-hidden', 'true');"), '아이콘이 aria-hidden 이 아니다');
  assert.ok(axisSrc.includes("svg.setAttribute('fill', 'none');"), 'fill none 이 아니다');
  assert.ok(axisSrc.includes("buildSvg(AXIS_ICONS[tag], 'axis-ico axis-ico-' + tag)"), 'axis-ico 클래스가 없다');
  assert.ok(axisSrc.includes("buildSvg(CODEX_BADGE_ICONS[kind], 'codex-badge-ico codex-badge-ico-' + kind)"), 'codex-badge-ico 클래스가 없다');
  assert.ok(axisSrc.includes("svg.setAttribute('class', className);"), '만든 SVG 에 클래스를 붙이지 않는다');
  // 이모지 금지 (SVG 도형만)
  assert.ok(!/[\u{1F000}-\u{1FAFF}]/u.test(axisSrc), 'axisIcons.ts 에 이모지가 있다');
  // 모든 파트는 path/circle/rect 만 쓰고 좌표문자열만 갖는다
  for (const [name, parts] of Object.entries(AXIS_ICONS)) {
    let hasSolid = false;
    for (const p of parts) {
      assert.ok(['path', 'circle', 'rect'].includes(p.tag), `${name}: 허용되지 않은 태그 ${p.tag}`);
      assert.ok(Object.keys(p.attrs).length > 0, `${name}: 빈 파트`);
      if (p.attrs.fill === 'currentColor') hasSolid = true;
    }
    assert.ok(hasSolid, `${name}: 채운(면) 파트가 하나도 없다 — 14~20px 에서 실루엣이 약하다`);
  }
  // 새 행동 축 37개 선화 목록이 남아 있지 않다
  assert.ok(!axisSrc.includes('AXIS_LABEL_TO_ICON') && !axisSrc.includes('axisIconForWeapon'), '옛 37개 라벨 아이콘 API 가 남아 있다');
  assert.ok(tagsSrc.includes('BEHAVIOR_TO_TAG: Readonly<Record<WeaponBehavior, WeaponTagId>>'), 'behavior 전수 타입 매핑이 아니다');
});

/* ② 선택 카드 .card-axis */
test('레벨업·승급·융합 선택 카드 태그 칩 — data-weapon-tag 8분류 + 글자 앞 인라인 SVG + 라벨 텍스트 유지', () => {
  const code = stripComments(popup);
  assert.ok(code.includes("import { createWeaponTagIcon } from './axisIcons';"), '태그 아이콘 import 가 바뀌었다');
  assert.ok(code.includes('weaponTag?: WeaponTagId;'), 'setCards 타입에 weaponTag 가 없다');
  assert.ok(code.includes('if (card.weaponTag) axis.dataset.weaponTag = card.weaponTag;'), 'data-weapon-tag 를 싣지 않는다');
  assert.ok(code.includes('else delete axis.dataset.weaponTag;'), '태그 없는 카드(보조 장비·회복)에서 data-weapon-tag 를 지우지 않는다');
  assert.ok(code.includes('const ico = createWeaponTagIcon(card.weaponTag);'), '.card-axis 아이콘을 weaponTag 로 만들지 않는다');
  assert.ok(code.includes('if (ico) axis.appendChild(ico);'), '태그 칩에 아이콘을 붙이지 않는다');
  assert.ok(code.includes('axis.appendChild(document.createTextNode(card.axis!));'),
    '태그 칩 라벨 텍스트 노드가 사라졌다');
  assert.ok(!code.includes('card.axisIcon') && !code.includes('axisIcon?:'), '옛 axisIcon 필드가 PopupGuard 에 남아 있다');
  // GameScene — 선택 카드 3곳(승급·레벨업·융합)이 weaponTagChoice 로 태그 라벨·id 를 싣는다
  assert.equal(occurrences(stripComments(game), '...this.weaponTagChoice(w),'), 3,
    '승급·레벨업·융합 선택 카드 3곳에 weaponTagChoice 가 붙어 있지 않다');
  assert.ok(stripComments(game).includes('interface Choice {') && stripComments(game).includes('weaponTag?: WeaponTagId;'));
  const helper = stripComments(methodBody(game, 'private weaponTagChoice(w: WeaponDef)'));
  assert.ok(helper.includes('const weaponTag = weaponPrimaryTag(w);'));
  assert.ok(helper.includes('return { axis: WEAPON_TAGS[weaponTag].label, weaponTag };'));
  assert.ok(!stripComments(game).includes('weaponAxisLabel'), '옛 weaponAxisLabel 이 남아 있다');
  // CSS — 태그 칩 8색 토큰 + data-weapon-tag 8개 선택자 + 13px 아이콘
  const rule = css.slice(css.indexOf('.card-axis {'), css.indexOf('.card-axis {') + 700);
  assert.ok(rule.includes('display: inline-flex;') && rule.includes('gap: 3px;'), '.card-axis 가 아이콘·글자 간격을 갖지 않는다');
  assert.ok(rule.includes('border: 1px solid var(--tag-line);') && rule.includes('background-color: var(--tag-tint);') && rule.includes('color: var(--tag-ink);'),
    '.card-axis 가 태그 색 토큰을 쓰지 않는다');
  for (const tag of WEAPON_TAG_IDS) {
    assert.ok(css.includes(`.card-axis[data-weapon-tag="${tag}"] { --tag-ink: var(--tag-${tag}-ink); --tag-tint: var(--tag-${tag}-tint); --tag-line: var(--tag-${tag}-line); }`),
      `.card-axis[data-weapon-tag="${tag}"] 색 규칙이 없다`);
  }
  assert.ok(css.includes('.card-axis .axis-ico {') && css.includes('width: 13px;') && css.includes('height: 13px;'),
    '.card-axis .axis-ico 13px 규칙이 없다');
});

/* ③ 도감 무기 분류 배지 3종 (PR #166: 배지 → 상세 시트 머리 · 격자 칸은 색 구분만) */
test('도감 무기 분류 배지 — 상세 시트 승급·융합 배지 앞 인라인 SVG 아이콘 + 배달 노선 표시', () => {
  const sheet = stripComments(methodBody(game, "private fillCodexSheetBadge(badge: HTMLElement, kind: 'base' | 'evo' | 'fusion'): void {"));
  assert.equal(occurrences(sheet, "badge.textContent = '승급';\n      badge.prepend(createCodexBadgeIcon('evo'));"), 1,
    '승급 배지 아이콘이 없다');
  assert.equal(occurrences(sheet, "badge.textContent = '융합';\n      badge.prepend(createCodexBadgeIcon('fusion'));"), 1,
    '융합 배지 아이콘이 없다');
  assert.ok(sheet.includes("badge.classList.add('is-evo');") && sheet.includes("badge.classList.add('is-fusion');"));
  // 「배달 노선」 배지는 상세 시트 헬퍼 한 곳(appendCodexSheetRouteBadge)에만 붙고, 발견한 무기에만 붙는다
  const routeFn = stripComments(methodBody(game, 'private appendCodexSheetRouteBadge('));
  assert.equal(occurrences(routeFn, "routeBadge.textContent = '배달 노선';"), 1, '배달 노선 배지 문구가 없다');
  assert.equal(occurrences(routeFn, "routeBadge.prepend(createCodexBadgeIcon('route'));"), 1, '배달 노선 배지 아이콘이 없다');
  assert.equal(occurrences(stripComments(game), "routeBadge.prepend(createCodexBadgeIcon('route'));"), 1,
    '배달 노선 배지 아이콘은 상세 시트 헬퍼 한 곳에만 붙는다');
  assert.equal(occurrences(routeFn, "routeBadge.className = 'codex-badge codex-sheet-badge is-route';"), 1);
  assert.equal(occurrences(routeFn, "routeBadge.dataset.weaponTag = 'route';"), 1, '배달 노선 배지에 data-weapon-tag="route" 가 없다');
  // 도감 미니 팝업 분류 배지 — route 배지에도 data-weapon-tag="route"
  const quickHead = stripComments(methodBody(game, 'private fillQuickCodexHead('));
  assert.ok(quickHead.includes("if (kind === 'route') badge.dataset.weaponTag = 'route';"), '도감 미니 팝업 노선 배지에 data-weapon-tag 가 없다');
  // 격자 칸은 과한 배지 없이 색 구분만 — 칸 안에는 분류 배지 문자열이 없다
  const cell = stripComments(methodBody(game, 'private makeCodexStampCell('));
  assert.ok(!cell.includes('codex-badge'), '격자 칸에 분류 배지가 남아 있다');
  assert.ok(cell.includes("route.appendChild(createCodexBadgeIcon('route'));"), '격자 칸의 작은 배달 노선 표시가 없다');
  assert.ok(axisSrc.includes('CODEX_BADGE_ICONS') && CODEX_BADGE_ICONS.evo.length > 0
    && CODEX_BADGE_ICONS.fusion.length > 0 && CODEX_BADGE_ICONS.route.length > 0);
  assert.equal(CODEX_BADGE_ICONS.route, AXIS_ICONS.route, '배달 노선 배지 아이콘이 route 태그 아이콘과 다르다');
  // CSS — 공통 배지 inline-flex + 13px 아이콘
  const badgeRule = css.slice(css.indexOf('.codex-badge {'), css.indexOf('.codex-badge {') + 400);
  assert.ok(badgeRule.includes('display: inline-flex;') && badgeRule.includes('align-items: center;') && badgeRule.includes('gap: 3px;'),
    '.codex-badge 가 아이콘 정렬을 하지 않는다');
  assert.ok(css.includes('.codex-badge .codex-badge-ico {') && css.includes('width: 13px;') && css.includes('height: 13px;'),
    '.codex-badge .codex-badge-ico 13px 규칙이 없다');
});

/* ④ 배달원 선택 카드 고유 규칙 줄 */
test('배달원 선택 카드 고유 규칙 — [rule 아이콘] + 「고유 규칙」 라벨 칩 + 문구 밴드', () => {
  const fn = methodBody(game, 'private renderCharacterSelect(): void');
  const code = stripComments(fn);
  assert.ok(code.includes("rule.className = 'char-rule' + (unlocked ? ' is-rich' : ' obscured');"),
    '규칙 줄이 해금 is-rich / 잠김 obscured 밴드가 아니다');
  assert.ok(code.includes('const ruleDesc = this.formatCharacterRuleDesc(ch);'), 'formatCharacterRuleDesc 호출이 바뀌었다');
  assert.ok(code.includes("rule.setAttribute('aria-label', ruleDesc);"), '규칙 줄 aria-label 전체 문구가 없다');
  assert.ok(code.includes("if (applySkillIcon(ruleIco, 'rule_' + ch.id)) rule.appendChild(ruleIco);"),
    'rule_<id> 스킬 아이콘이 사라졌다');
  assert.ok(code.includes("const ruleColon = ruleDesc.indexOf(':');"), '접두 분리가 없다');
  assert.ok(code.includes("const ruleLabel = ruleColon > 0 ? ruleDesc.slice(0, ruleColon).trim() : '고유 규칙';"),
    '라벨 칩 문구 추출이 바뀌었다');
  assert.ok(code.includes('const ruleValue = ruleColon > 0 ? ruleDesc.slice(ruleColon + 1).trim() : ruleDesc;'),
    '본문 값 추출이 바뀌었다');
  assert.ok(code.includes("ruleLabelEl.className = 'char-rule-label';"), '고유 규칙 라벨 칩 span 이 없다');
  assert.ok(code.includes("ruleTxt.className = 'char-rule-value';"), '고유 규칙 값 span 이 없다');
  assert.ok(code.includes('appendHighlightedText(ruleTxt, ruleValue);'), '값 강조(.stat-hl) 처리가 없다');
  assert.ok(!code.includes('appendHighlightedText(ruleTxt, this.formatCharacterRuleDesc(ch))'), '접두까지 본문에 한 번에 그린다');
  assert.ok(code.includes("rule.textContent = '???'"), '잠긴 배달원 ??? 가림이 사라졌다');
  // 특성 줄은 그대로(변경 없음)
  assert.ok(code.includes("trait.className = 'char-trait' + (unlocked ? ' is-rich' : ' obscured');"));
  assert.ok(code.includes("trait.setAttribute('aria-label', t(ch.passiveLabel));"));
  // CSS — 청록 밴드 · 라벨 칩 · 값 13px · 아이콘 19px
  const band = css.slice(css.indexOf('.char-rule.is-rich {'), css.indexOf('.char-rule.is-rich {') + 700);
  assert.ok(band.includes('display: flex;') && band.includes('flex-wrap: wrap;'), '규칙 밴드가 flex-wrap 이 아니다');
  assert.ok(band.includes('border-left: 3px solid var(--teal);'), '규칙 밴드 왼쪽 청록 띠가 없다');
  assert.ok(band.includes('border: 1px solid rgba(44, 90, 96, 0.35);'), '규칙 밴드 옅은 테두리가 없다');
  assert.ok(band.includes('background-color: rgba(44, 90, 96, 0.09);'), '규칙 밴드 배경이 없다');
  assert.ok(band.includes('font-size: 13px;') && band.includes('font-weight: 800;'), '규칙 밴드 글씨 위계가 특성과 다르다');
  assert.ok(css.includes('.char-rule.is-rich .char-rule-ico {') && css.includes('--icon-size: 19px;'), '규칙 아이콘 크기(19px)가 없다');
  assert.ok(css.includes('.char-rule-label {') && css.includes('font-size: 10.5px;'), '고유 규칙 라벨 칩 스타일이 없다');
  assert.ok(css.includes('.char-rule-value {') && css.includes('color: var(--teal);'), '고유 규칙 값 스타일이 없다');
  assert.ok(!css.includes('.char-rule-text {'), '옛 .char-rule-text 규칙이 남아 있다');
});

/* ⑤ 도감 배달원 탭 */
test('도감 「배달원」 탭 — 고유 특성·고유 규칙도 선택 카드와 같은 아이콘+라벨 칩 밴드', () => {
  const codex = stripComments(methodBody(game, 'private buildCodexCharacters(): HTMLElement {'));
  assert.ok(codex.includes("trait.className = 'codex-trait' + (unlocked ? ' is-rich' : ' obscured');"),
    '도감 특성 줄이 is-rich 밴드가 아니다');
  assert.ok(codex.includes('const traitIcon = traitIconId ? createMetaIcon(traitIconId) : null;'),
    '도감 특성 스탯 아이콘을 createMetaIcon 으로 만들지 않는다');
  assert.ok(codex.includes("traitIcon.classList.add('codex-trait-ico');") && codex.includes("traitIcon.setAttribute('aria-hidden', 'true');"));
  assert.ok(codex.includes("trait.setAttribute('aria-label', t(ch.passiveLabel));"), '도감 특성 aria-label 이 없다');
  assert.ok(codex.includes("traitLabelEl.className = 'codex-trait-label';") && codex.includes("traitValueEl.className = 'codex-trait-value';"));
  assert.ok(codex.includes('appendHighlightedText(traitValueEl, traitValue);'), '도감 특성 값 강조가 없다');
  assert.ok(codex.includes("rule.className = 'codex-rule' + (unlocked ? ' is-rich' : ' obscured');"),
    '도감 규칙 줄이 is-rich 밴드가 아니다');
  assert.ok(codex.includes('const ruleDesc = this.formatCharacterRuleDesc(ch);'), '도감 규칙이 formatCharacterRuleDesc 를 쓰지 않는다');
  assert.ok(codex.includes("rule.setAttribute('aria-label', ruleDesc);"), '도감 규칙 aria-label 이 없다');
  assert.ok(codex.includes("ruleIco.className = 'skill-icon codex-rule-ico';") && codex.includes("if (applySkillIcon(ruleIco, 'rule_' + ch.id)) rule.appendChild(ruleIco);"),
    '도감 규칙 rule_<id> 아이콘이 없다');
  assert.ok(codex.includes("ruleLabelEl.className = 'codex-rule-label';") && codex.includes("ruleValueEl.className = 'codex-rule-value';"));
  assert.ok(codex.includes('appendHighlightedText(ruleValueEl, ruleValue);'), '도감 규칙 값 강조가 없다');
  // 잠긴 배달원은 아이콘·라벨 없이 ??? 유지
  assert.ok(codex.includes("else trait.textContent = '???'") && codex.includes("else rule.textContent = '???'"),
    '도감 잠긴 배달원 ??? 가림이 사라졌다');
  // CSS — 선택 카드와 같은 밴드 형태(특성 황동·빨강 띠 / 규칙 청록 띠)
  const traitBand = css.slice(css.indexOf('.codex-trait.is-rich {'), css.indexOf('.codex-trait.is-rich {') + 700);
  assert.ok(traitBand.includes('border-left: 3px solid var(--red);') && traitBand.includes('background-color: rgba(154, 122, 58, 0.1);'));
  const ruleBand = css.slice(css.indexOf('.codex-rule.is-rich {'), css.indexOf('.codex-rule.is-rich {') + 700);
  assert.ok(ruleBand.includes('border-left: 3px solid var(--teal);') && ruleBand.includes('background-color: rgba(44, 90, 96, 0.09);'));
  assert.ok(css.includes('.codex-trait-label {') && css.includes('.codex-trait-value {'));
  assert.ok(css.includes('.codex-rule-label {') && css.includes('.codex-rule-value {'));
  assert.ok(css.includes('.codex-trait.is-rich .codex-trait-ico {') && css.includes('.codex-rule.is-rich .codex-rule-ico {'));
  // 옛 텍스트 전용 .codex-trait/.codex-rule 규칙은 남아 있다 (잠금 ??? 가림)
  assert.ok(css.includes('.codex-trait {') && css.includes('.codex-rule {'));
});

/* ⑥ 문구·일시정지 보존 */
test('formatCharacterRuleDesc 문구·접두와 일시정지 #pause-rule 은 그대로', () => {
  const fn = stripComments(methodBody(game, 'private formatCharacterRuleDesc(ch: CharacterDef): string {'));
  assert.ok(fn.includes("return '고유 규칙: 레벨업마다 보유 무기 강화 카드 '"), '스페셜리스트 문구가 바뀌었다');
  assert.ok(fn.includes("'% · 대시 경로에 잉크(' + r.inkDurationSec + '초 · 피해 ' + r.inkDamage + ')';"), '한결 문구가 바뀌었다');
  assert.ok(fn.includes("'% · 고리 최소 크기 -'"), '레코 문구가 바뀌었다');
  assert.equal(occurrences(fn, "return '고유 규칙: "), 6, '고유 규칙 접두가 6종 모두 유지되지 않았다');
  const pause = stripComments(methodBody(game, 'private pauseGame(reason: string): void {'));
  assert.ok(pause.includes('if (pauseRule) pauseRule.textContent = this.formatCharacterRuleDesc(ch);'),
    '일시정지 #pause-rule 이 바뀌었다');
});
