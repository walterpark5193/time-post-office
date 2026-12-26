/**
 * tests/axis-trait-icons.test.ts — 무기 행동 축 아이콘 · 도감 분류 배지 아이콘 ·
 * 배달원 고유 특성/규칙 라벨 칩 통일 회귀 검사 (2026-12-24).
 *
 * ① 무기 행동 축 아이콘 세트(src/ui/axisIcons.ts) — engine.json 무기 78종을
 *   weaponAxisLabel 과 같은 behavior + 조건 규칙으로 라벨을 파생하면 37개 라벨이 나오고,
 *   전부 `AXIS_LABEL_TO_ICON` 에 빠짐없이 매핑되며 37개 아이콘이 모두 서로 다르다.
 *   `axisIconForWeapon(w)`(behavior+조건 파생)은 전 무기에서 라벨 매핑과 일치한다.
 *   아이콘 스타일은 mapIcons 와 같은 인쇄 선화풍(24 격자·stroke 1.8·currentColor·이모지 0).
 * ② 레벨업·진화 선택 카드 `.card-axis` — 글자 앞에 인라인 SVG(aria-hidden) + 라벨 텍스트 유지.
 * ③ 도감 무기 카드 분류 배지 3종(진화·합체·배달 노선) — 앞에 SVG 아이콘, 배지 글자는 그대로.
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
import {
  AXIS_ICONS, AXIS_LABEL_TO_ICON, CODEX_BADGE_ICONS,
  axisIconForWeapon, axisIconNameForLabel, isAxisIconName,
} from '../src/ui/axisIcons';

const root = process.cwd();
const read = (rel: string): string => fs.readFileSync(path.join(root, rel), 'utf8');
const css = read('src/styles/main.css');
const game = read('src/game/GameScene.ts');
const popup = read('src/ui/PopupGuard.ts');
const axisSrc = read('src/ui/axisIcons.ts');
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

interface W { id: string; behavior: string; blastRadius: number; fanHalfAngleRad?: number; zoneSec?: number; hits?: number }

/** GameScene.weaponAxisLabel() 과 같은 behavior + 조건 규칙 (테스트 쪽 재현) */
function axisLabelOf(w: W): string | undefined {
  switch (w.behavior) {
    case 'orbit': return '궤도';
    case 'boomerang': return '왕복';
    case 'mine': return '설치';
    case 'summon': return '소환';
    case 'chain': return '연쇄';
    case 'trail': return '장판';
    case 'spread': return w.fanHalfAngleRad !== undefined ? '부채꼴' : '방사';
    case 'homing': return w.blastRadius > 0 ? '유도·폭발' : '유도';
    case 'bomb': return w.zoneSec !== undefined ? '폭발·장판' : '폭발';
    case 'cart': return '횡단';
    case 'radial': return w.hits !== undefined && w.hits > 1 ? '연타·충격파' : '충격파';
    case 'slowPulse': return '둔화';
    case 'beam': return '저격';
    case 'knockback': return '넉백';
    case 'intercept': return '요격';
    case 'artillery': return '낙하·폭발';
    case 'route-link': return '배달 노선';
    case 'bounce': return '반사';
    case 'vortex': return '끌어당김';
    case 'aura': return '오라';
    case 'turret': return '포탑';
    case 'slash': return '베기';
    case 'arc': return '포물선';
    case 'spiral': return '나선';
    case 'ricochet': return '도탄';
    case 'tether': return '연결';
    case 'sweep': return '회전빔';
    case 'flame': return '화염';
    case 'cluster': return '분열';
    case 'mark': return '표식';
    case 'wipe': return '광역';
    case 'pendulum': return '진자';
    case 'decoy': return '유인';
    default: return undefined;
  }
}
const WEAPONS: W[] = engine.game.weapons;
const LABELS = [...new Set(WEAPONS.map((w) => axisLabelOf(w)).filter((x): x is string => !!x))].sort();

/* ① 아이콘 세트 */
test('무기 84종 → 행동 축 라벨 37개 전부에 아이콘 매핑이 있다 (빠짐 0)', () => {
  assert.equal(WEAPONS.length, 84);
  assert.equal(LABELS.length, 37);
  assert.equal(Object.keys(AXIS_LABEL_TO_ICON).length, 37);
  for (const label of LABELS) {
    const name = axisIconNameForLabel(label);
    assert.ok(name, `라벨 「${label}」 에 매핑된 아이콘이 없다`);
    assert.ok(isAxisIconName(name), `라벨 「${label}」 아이콘 ${name} 이 AXIS_ICONS 에 없다`);
    assert.ok(AXIS_ICONS[name!].length > 0, `아이콘 ${name} 이 비었다`);
  }
  // 라벨마다 아이콘이 하나씩 — 37개 라벨이 모두 다른 그림이다
  const names = LABELS.map((l) => AXIS_LABEL_TO_ICON[l]);
  assert.equal(new Set(names).size, 37, '두 라벨이 같은 아이콘을 쓴다');
  assert.equal(Object.keys(AXIS_ICONS).length, 37);
  assert.equal(axisIconNameForLabel('없는 라벨'), null);
  assert.equal(axisIconNameForLabel(''), null);
});

test('axisIconForWeapon — behavior+조건 파생이 전 무기에서 라벨 매핑과 일치한다', () => {
  for (const w of WEAPONS) {
    const label = axisLabelOf(w)!;
    assert.equal(axisIconForWeapon(w), AXIS_LABEL_TO_ICON[label],
      `${w.id}(${w.behavior}): behavior 파생 아이콘이 라벨 「${label}」 매핑과 다르다`);
  }
  assert.equal(axisIconForWeapon({ behavior: 'nope', blastRadius: 0 }), null);
  // 조건부 라벨 4종 — 조건이 아이콘을 가른다
  assert.equal(axisIconForWeapon({ behavior: 'spread', blastRadius: 0 }), 'radial');
  assert.equal(axisIconForWeapon({ behavior: 'spread', blastRadius: 0, fanHalfAngleRad: 0.5 }), 'fan');
  assert.equal(axisIconForWeapon({ behavior: 'homing', blastRadius: 0 }), 'homing');
  assert.equal(axisIconForWeapon({ behavior: 'homing', blastRadius: 30 }), 'homingBlast');
  assert.equal(axisIconForWeapon({ behavior: 'bomb', blastRadius: 0 }), 'blast');
  assert.equal(axisIconForWeapon({ behavior: 'bomb', blastRadius: 0, zoneSec: 3 }), 'blastZone');
  assert.equal(axisIconForWeapon({ behavior: 'radial', blastRadius: 0 }), 'shockwave');
  assert.equal(axisIconForWeapon({ behavior: 'radial', blastRadius: 0, hits: 3 }), 'shockwaveHits');
});

test('weaponAxisLabel 과 axisIconForWeapon 의 behavior 목록·조건이 일치한다 (소스)', () => {
  const labelFn = methodBody(game, 'private weaponAxisLabel(w: WeaponDef): string {');
  const iconFn = methodBody(axisSrc, 'export function axisIconForWeapon(w: AxisWeaponLike): AxisIconName | null {');
  const labelCases = [...labelFn.matchAll(/case '([a-zA-Z-]+)':/g)].map((m) => m[1]);
  const iconCases = [...iconFn.matchAll(/case '([a-zA-Z-]+)':/g)].map((m) => m[1]);
  assert.equal(labelCases.length, 33);
  assert.deepEqual(iconCases, labelCases, 'behavior case 목록/순서가 weaponAxisLabel 과 다르다');
  for (const cond of [
    "case 'spread': return w.fanHalfAngleRad !== undefined ? '부채꼴' : '방사';",
    "case 'homing': return w.blastRadius > 0 ? '유도·폭발' : '유도';",
    "case 'bomb': return w.zoneSec !== undefined ? '폭발·장판' : '폭발';",
    "case 'radial': return w.hits !== undefined && w.hits > 1 ? '연타·충격파' : '충격파';",
  ]) assert.ok(labelFn.includes(cond), `weaponAxisLabel 조건이 바뀌었다: ${cond}`);
  assert.ok(iconFn.includes("case 'spread': return w.fanHalfAngleRad !== undefined ? 'fan' : 'radial';"));
  assert.ok(iconFn.includes("case 'homing': return w.blastRadius > 0 ? 'homingBlast' : 'homing';"));
  assert.ok(iconFn.includes("case 'bomb': return w.zoneSec !== undefined ? 'blastZone' : 'blast';"));
  assert.ok(iconFn.includes("case 'radial': return w.hits !== undefined && w.hits > 1 ? 'shockwaveHits' : 'shockwave';"));
  // 무기 카드 3곳(레벨업 무기·합체·진화 선택)에서 라벨과 아이콘을 함께 싣는다
  assert.equal(occurrences(game, 'axis: this.weaponAxisLabel(w),\n        axisIcon: axisIconForWeapon(w) ?? undefined,'), 3,
    'weaponAxisLabel 호출 3곳에 axisIcon 파생이 함께 붙어 있지 않다');
  assert.ok(game.includes('interface Choice {') && stripComments(game).includes('axisIcon?: string;'));
});

test('아이콘 스타일 — 24 격자 · stroke 1.8 · currentColor · aria-hidden · 이모지 없음', () => {
  assert.ok(axisSrc.includes("svg.setAttribute('viewBox', '0 0 24 24');"), 'viewBox 24 격자가 아니다');
  assert.ok(axisSrc.includes("svg.setAttribute('stroke', 'currentColor');"), 'stroke currentColor 가 아니다');
  assert.ok(axisSrc.includes("svg.setAttribute('stroke-width', '1.8');"), 'stroke-width 1.8 이 아니다');
  assert.ok(axisSrc.includes("svg.setAttribute('stroke-linecap', 'round');") && axisSrc.includes("svg.setAttribute('stroke-linejoin', 'round');"));
  assert.ok(axisSrc.includes("svg.setAttribute('aria-hidden', 'true');"), '아이콘이 aria-hidden 이 아니다');
  assert.ok(axisSrc.includes("svg.setAttribute('fill', 'none');"), 'fill none 이 아니다');
  assert.ok(axisSrc.includes("buildSvg(AXIS_ICONS[name], 'axis-ico axis-ico-' + name)"), 'axis-ico 클래스가 없다');
  assert.ok(axisSrc.includes("buildSvg(CODEX_BADGE_ICONS[kind], 'codex-badge-ico codex-badge-ico-' + kind)"), 'codex-badge-ico 클래스가 없다');
  assert.ok(axisSrc.includes("svg.setAttribute('class', className);"), '만든 SVG 에 클래스를 붙이지 않는다');
  // 이모지 금지 (SVG 도형만)
  assert.ok(!/[\u{1F000}-\u{1FAFF}]/u.test(axisSrc), 'axisIcons.ts 에 이모지가 있다');
  // 모든 파트는 path/circle/rect 만 쓰고 좌표문자열만 갖는다
  for (const [name, parts] of Object.entries(AXIS_ICONS)) {
    for (const p of parts) {
      assert.ok(['path', 'circle', 'rect'].includes(p.tag), `${name}: 허용되지 않은 태그 ${p.tag}`);
      assert.ok(Object.keys(p.attrs).length > 0, `${name}: 빈 파트`);
    }
  }
});

/* ② 선택 카드 .card-axis */
test('레벨업·진화 선택 카드 축 태그 — 글자 앞 인라인 SVG + 라벨 텍스트 유지', () => {
  const code = stripComments(popup);
  assert.ok(code.includes('const ico = createAxisIconByName(card.axisIcon) ?? createAxisIcon(card.axis!);'),
    '.card-axis 아이콘을 axisIcon/라벨로 만들지 않는다');
  assert.ok(code.includes('if (ico) axis.appendChild(ico);'), '축 태그에 아이콘을 붙이지 않는다');
  assert.ok(code.includes('axis.appendChild(document.createTextNode(card.axis!));'),
    '축 태그 라벨 텍스트 노드가 사라졌다');
  assert.ok(!code.includes("axis.textContent = hasAxis ? card.axis! : ''"), '옛 textContent 대입이 남아 있다');
  assert.ok(popup.includes('axisIcon?: string;'), 'setCards 타입에 axisIcon 이 없다');
  // CSS — 태그 안 12px 아이콘 + 3px 간격
  const rule = css.slice(css.indexOf('.card-axis {'), css.indexOf('.card-axis {') + 400);
  assert.ok(rule.includes('display: inline-flex;') && rule.includes('gap: 3px;'), '.card-axis 가 아이콘·글자 간격을 갖지 않는다');
  assert.ok(css.includes('.card-axis .axis-ico {') && css.includes('width: 12px;') && css.includes('height: 12px;'),
    '.card-axis .axis-ico 12px 규칙이 없다');
});

/* ③ 도감 무기 분류 배지 3종 (PR #166: 배지 → 상세 시트 머리 · 격자 칸은 색 구분만) */
test('도감 무기 분류 배지 — 상세 시트 승급·결합 배지 앞 인라인 SVG 아이콘 + 배달 노선 표시', () => {
  const sheet = stripComments(methodBody(game, "private fillCodexSheetBadge(badge: HTMLElement, kind: 'base' | 'evo' | 'fusion'): void {"));
  assert.equal(occurrences(sheet, "badge.textContent = '승급';\n      badge.prepend(createCodexBadgeIcon('evo'));"), 1,
    '승급 배지 아이콘이 없다');
  assert.equal(occurrences(sheet, "badge.textContent = '결합';\n      badge.prepend(createCodexBadgeIcon('fusion'));"), 1,
    '결합 배지 아이콘이 없다');
  assert.ok(sheet.includes("badge.classList.add('is-evo');") && sheet.includes("badge.classList.add('is-fusion');"));
  // 「배달 노선」 배지는 상세 시트 헬퍼 한 곳(appendCodexSheetRouteBadge)에만 붙고, 발견한 무기에만 붙는다
  const routeFn = stripComments(methodBody(game, 'private appendCodexSheetRouteBadge('));
  assert.equal(occurrences(routeFn, "routeBadge.textContent = '배달 노선';"), 1, '배달 노선 배지 문구가 없다');
  assert.equal(occurrences(routeFn, "routeBadge.prepend(createCodexBadgeIcon('route'));"), 1, '배달 노선 배지 아이콘이 없다');
  assert.equal(occurrences(stripComments(game), "routeBadge.prepend(createCodexBadgeIcon('route'));"), 1,
    '배달 노선 배지 아이콘은 상세 시트 헬퍼 한 곳에만 붙는다');
  assert.equal(occurrences(routeFn, "routeBadge.className = 'codex-badge codex-sheet-badge is-route';"), 1);
  // 격자 칸은 과한 배지 없이 색 구분만 — 칸 안에는 분류 배지 문자열이 없다
  const cell = stripComments(methodBody(game, 'private makeCodexStampCell('));
  assert.ok(!cell.includes('codex-badge'), '격자 칸에 분류 배지가 남아 있다');
  assert.ok(cell.includes("route.appendChild(createCodexBadgeIcon('route'));"), '격자 칸의 작은 배달 노선 표시가 없다');
  assert.ok(axisSrc.includes('CODEX_BADGE_ICONS') && CODEX_BADGE_ICONS.evo.length > 0
    && CODEX_BADGE_ICONS.fusion.length > 0 && CODEX_BADGE_ICONS.route.length > 0);
  assert.equal(CODEX_BADGE_ICONS.route, AXIS_ICONS.routeLink, '배달 노선 배지 아이콘이 축 아이콘과 다르다');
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
  assert.ok(code.includes("trait.setAttribute('aria-label', ch.passiveLabel);"));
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
  assert.ok(codex.includes("trait.setAttribute('aria-label', ch.passiveLabel);"), '도감 특성 aria-label 이 없다');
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
