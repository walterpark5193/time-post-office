/**
 * tests/codex-weapons-grid.test.ts — 도감 「무기」 탭 우표첩 아이콘 격자 + 하단 상세 시트 회귀 검사 (PR #166).
 *
 * ① 격자 — 기본 무기 54 + 승급 무기 54(evo:<id>) + 융합 무기 30(fusionOnly) = 138칸.
 *   발견한 칸은 실제 아이콘(createCodexIcon 'xl'), 미발견 칸은 ? 하나만 · 긴 문구 없음.
 *   승급 칸은 은은한 색(.is-evo)으로 구분, 「배달 노선」 무기는 발견 시에만 작게 표시.
 * ② 상세 시트 — 칸(button)을 누르면 #codex-weapon-sheet 가 열려 이름·종류(기본/승급/융합)·
 *   role 설명(appendHighlightedText)·조합식(미발견 재료는 ?)을 보여 준다. 미발견 셀은 ??? 만.
 * ③ 필터 칩·조작 안내 문구 없음 — 동현 님 지시(2026-12-25 10:4x KST). 상단 소개 한 줄만 유지.
 * ④ 닫기 — ✕ 버튼 · 배경 클릭 · MENU_BACK_EVENT(ESC·뒤로가기) · 탭 전환/화면 이탈 시 자동 닫힘.
 * ⑤ 용어 — 표시 문구는 「승급 / 융합」, 새 코드 문자열에 「진화 / 합체」 없음.
 *
 * 실행 (저장소 루트에서):
 *   npx esbuild tests/codex-weapons-grid.test.ts --bundle --platform=node --format=esm \
 *     --outfile=/tmp/codex-weapons-grid.mjs && node --test /tmp/codex-weapons-grid.mjs
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const read = (rel: string): string => fs.readFileSync(path.join(root, rel), 'utf8');
const css = read('src/styles/main.css');
const html = read('index.html');
const game = read('src/game/GameScene.ts');
const pkg = JSON.parse(read('package.json'));
const engine = JSON.parse(read('src/config/engine.json'));
const W = engine.game.weapons as Array<{ id: string; name: string; role: string; fusionOnly?: boolean; behavior: string }>;
const EVO = engine.game.evolutions as Array<{ weaponId: string; passiveId: string; name: string }>;
const FUS = engine.game.fusions as Array<{ weaponId: string; weaponA: string; weaponB: string; name: string; desc: string }>;
const PASSIVE = engine.game.passives as Array<{ id: string; name: string }>;

function methodBody(src: string, signature: string): string {
  const from = src.indexOf(signature);
  assert.ok(from >= 0, `메서드를 찾지 못했다: ${signature}`);
  const to = src.indexOf('\n  }\n', from);
  assert.ok(to > from, `메서드 끝을 찾지 못했다: ${signature}`);
  return src.slice(from, to);
}
const stripComments = (s: string): string => s.replace(/\/\/.*$/gm, '');
const occurrences = (s: string, needle: string): number => s.split(needle).length - 1;
const section = (src: string, from: string, to: string): string => {
  const i = src.indexOf(from);
  assert.ok(i >= 0, `구간 시작을 찾지 못했다: ${from}`);
  const j = src.indexOf(to, i);
  assert.ok(j > i, `구간 끝을 찾지 못했다: ${to}`);
  return src.slice(i, j);
};

/* ───────────────────────── ① 격자 138칸 ───────────────────────── */
test('격자 구성 데이터 — 기본 54 + 승급 54 + 융합 30 = 138칸, 기본 무기마다 승급 무기 1종', () => {
  const fusionOnly = W.filter((w) => w.fusionOnly === true);
  const base = W.filter((w) => w.fusionOnly !== true);
  assert.equal(W.length, 84);
  assert.equal(fusionOnly.length, 30);
  assert.equal(base.length, 54);
  assert.equal(EVO.length, 54);
  assert.equal(FUS.length, 30);
  assert.equal(base.length + EVO.length + fusionOnly.length, 138, '격자 칸 합계가 138이 아니다');
  const evoBy = new Map(EVO.map((e) => [e.weaponId, e]));
  for (const w of base) {
    const e = evoBy.get(w.id);
    assert.ok(e, `기본 무기 ${w.id} 에 승급 무기가 없다`);
    assert.ok(PASSIVE.some((p) => p.id === e.passiveId), `${w.id} 승급 보조 장비 ${e.passiveId} 가 없다`);
  }
  for (const f of FUS) {
    const fw = W.find((w) => w.id === f.weaponId);
    assert.ok(fw && fw.fusionOnly === true, `융합 무기 ${f.weaponId} 가 fusionOnly 가 아니다`);
  }
});

test('buildCodexWeapons — 승급 무기 섹션(기본+승급 108칸)과 융합 무기 섹션(30칸), 칸은 makeCodexStampCell', () => {
  const code = stripComments(methodBody(game, 'private buildCodexWeapons(): HTMLElement {'));
  assert.ok(code.includes("evoHeading.textContent = '승급 무기';"), '승급 섹션 제목이 바뀌었다');
  assert.ok(code.includes("heading.textContent = '융합 무기';"), '융합 섹션 제목이 바뀌었다');
  assert.ok(code.includes("grid.className = 'codex-stamp-grid';"), '우표첩 격자 컨테이너가 없다');
  assert.ok(code.includes("fgrid.className = 'codex-stamp-grid codex-stamp-grid-fusions';"), '융합 무기 격자 컨테이너가 없다');
  // 기본 무기 루프: fusionOnly 제외 → 기본 칸 + 승급 칸(evo:<id>) 한 쌍
  assert.ok(code.includes('if (w.fusionOnly === true) continue;'), '기본 무기 루프가 융합 무기를 거르지 않는다');
  assert.ok(code.includes("this.makeCodexStampCell('base', w.id, w.id, t(w.name),"), '기본 무기 칸 생성이 바뀌었다');
  assert.ok(code.includes("this.makeCodexStampCell('evo', w.id, 'evo:' + w.id, t(evo.name),"), '승급 무기 칸(evo:<id>) 생성이 바뀌었다');
  assert.ok(code.includes("this.isDiscovered('evolutions', 'evo:' + w.id)"), '승급 칸 발견 판정이 evolutions · evo:<id> 가 아니다');
  assert.ok(code.includes("this.makeCodexStampCell('fusion', w.id, 'fuse:' + f.weaponA + '+' + f.weaponB, t(f.name),"),
    '융합 무기 칸(fuse:a+b) 생성이 바뀌었다');
  assert.ok(code.includes('for (const fi of this.fusionIdxList)'), '융합 무기 루프가 fusionIdxList 가 아니다');
  // 격자에는 배지·긴 안내 문구·옛 카드가 없다
  assert.ok(!code.includes('codex-badge'), '격자에 분류 배지가 남아 있다');
  assert.ok(!code.includes('아직 손에 넣지 못한'), '격자에 옛 미발견 문구가 남아 있다');
  assert.ok(!code.includes('codex-weapon-card') && !code.includes('makeCodexCardTappable'), '옛 카드 코드가 남아 있다');
});

test('격자 CSS — 5열 정사각 셀(모바일) · PC 넓은 화면 8/10열 · 발견/승급/미발견 색 구분', () => {
  const grid = css.slice(css.indexOf('.codex-stamp-grid {'), css.indexOf('.codex-stamp-grid {') + 500);
  assert.ok(grid.includes('display: grid;') && grid.includes('grid-template-columns: repeat(5, minmax(0, 1fr));'),
    '모바일 격자가 5열이 아니다');
  assert.ok(/@media \(min-width: 720px\) \{\s*\.codex-stamp-grid \{ grid-template-columns: repeat\(8, minmax\(0, 1fr\)\);/.test(css),
    '720px 이상 8열 규칙이 없다');
  assert.ok(/@media \(min-width: 960px\) \{\s*\.codex-stamp-grid \{ grid-template-columns: repeat\(10, minmax\(0, 1fr\)\);/.test(css),
    '960px 이상 10열 규칙이 없다');
  const stamp = css.slice(css.indexOf('.codex-stamp {'), css.indexOf('.codex-stamp {') + 420);
  assert.ok(stamp.includes('aspect-ratio: 1;') && stamp.includes('padding: 0;') && stamp.includes('border-radius: 6px;'),
    '격자 칸이 정사각 셀이 아니다');
  assert.ok(css.includes('.codex-stamp.is-found {') && css.includes('.codex-stamp.is-found.is-evo {'), '발견·승급 칸 규칙이 없다');
  const evo = css.slice(css.indexOf('.codex-stamp.is-found.is-evo {'), css.indexOf('.codex-stamp.is-found.is-evo {') + 200);
  assert.ok(evo.includes('border-color: var(--red);') && evo.includes('background-color: #fbefe9;'), '승급 칸이 은은한 인주 빛으로 구분되지 않는다');
  const unknown = css.slice(css.indexOf('.codex-stamp.is-unknown {'), css.indexOf('.codex-stamp.is-unknown {') + 200);
  assert.ok(unknown.includes('border: 1px dashed var(--rule-strong);'), '미발견 칸이 점선 테두리가 아니다');
  assert.ok(css.includes('.codex-stamp:focus-visible {') && css.includes('.codex-stamp.is-selected {'), '칸 포커스·선택 강조 규칙이 없다');
  // 옛 카드 다이어그램 CSS 는 정리됐다
  for (const dead of ['.codex-evo-path', '.codex-fusion-path', '.codex-weapon-card', '.codex-grid-weapons']) {
    assert.ok(!css.includes(dead), `옛 카드 CSS ${dead} 가 남아 있다`);
  }
});

test('칸은 button — 발견 칸은 실제 아이콘, 미발견 칸은 ? 하나만 · aria-label 은 이름/???', () => {
  const code = stripComments(methodBody(game, 'private makeCodexStampCell('));
  assert.ok(code.includes("const btn = document.createElement('button');") && code.includes("btn.type = 'button';"),
    '격자 칸이 button 이 아니다');
  assert.ok(code.includes("btn.className = 'codex-stamp' + (kind === 'base' ? '' : ' is-' + kind) + (known ? ' is-found' : ' is-unknown');"),
    '칸 클래스가 바뀌었다');
  assert.ok(code.includes("btn.dataset.codexCell = kind;") && code.includes("btn.dataset.weaponId = weaponId;")
    && code.includes("btn.dataset.discovered = known ? 'true' : 'false';"), '칸 데이터 속성이 없다');
  assert.ok(code.includes('btn.appendChild(this.createCodexIcon(iconId, \'xl\'));'), '발견 칸이 실제 아이콘을 그리지 않는다');
  assert.ok(code.includes("q.textContent = '?';"), '미발견 칸의 ? 표시가 없다');
  assert.ok(!code.includes('아직 손에 넣지 못한') && !/\?\?\?[^']*입니다/.test(code), '미발견 칸에 긴 문구가 있다');
  assert.ok(code.includes("btn.setAttribute('aria-label', known ? name + ' — ' + kindLabel + (routeLink ? ' · 배달 노선' : '') : '???');"),
    '칸 aria-label 규칙이 바뀌었다');
  assert.ok(code.includes("const kindLabel = kind === 'evo' ? '승급' : kind === 'fusion' ? '융합' : '기본';"), '종류 라벨이 승급/융합/기본이 아니다');
});

/* ───────────────────────── ② 상세 시트 ───────────────────────── */
test('index.html — #codex-weapon-sheet 하단 시트 마크업(role=dialog·제목·분류 배지·닫기·본문)', () => {
  assert.ok(html.includes('id="codex-weapon-sheet" class="codex-sheet-layer hidden"'), '시트 레이어가 없다(기본 숨김)');
  assert.ok(html.includes('class="codex-sheet" role="dialog" aria-modal="true" aria-labelledby="codex-sheet-title"'),
    '시트가 dialog 가 아니다');
  for (const id of ['codex-sheet-badge', 'codex-sheet-title', 'btn-codex-sheet-close', 'codex-sheet-body']) {
    assert.ok(html.includes('id="' + id + '"'), `${id} 가 없다`);
  }
  // 도감 화면(data-screen="codex") 안에 있다 — 다른 화면으로 가면 함께 숨는다
  const codexScreen = section(html, '<section data-screen="codex"', '</section>');
  assert.ok(codexScreen.includes('id="codex-weapon-sheet"'), '시트가 도감 화면 안에 있지 않다');
  assert.ok(codexScreen.indexOf('id="codex-weapon-sheet"') > codexScreen.indexOf('id="codex-body"'), '시트가 도감 본문 뒤에 있지 않다');
  // 닫기 버튼은 44px 아이콘 버튼 + X 아이콘 인라인 SVG
  const from = html.indexOf('id="btn-codex-sheet-close"');
  const btn = html.slice(from, html.indexOf('</button>', from));
  assert.ok(btn.includes('aria-label="닫기"') && btn.includes('title="닫기"'), '닫기 버튼 이름이 없다');
  assert.ok(btn.includes('<svg viewBox="0 0 24 24"') && btn.includes('aria-hidden="true"'), '닫기 아이콘 SVG 가 없다');
});

test('상세 시트 — 승급(기본 무기 + 보조 장비 → 승급 무기)·융합(두 재료 → 결과) 조합식과 role 설명', () => {
  const open = stripComments(methodBody(game, 'private openCodexWeaponSheet('));
  // 종류 배지: 승급/융합/기본
  const badge = stripComments(methodBody(game, "private fillCodexSheetBadge(badge: HTMLElement, kind: 'base' | 'evo' | 'fusion'): void {"));
  assert.ok(badge.includes("badge.textContent = '승급';") && badge.includes("badge.textContent = '융합';") && badge.includes("badge.textContent = '기본';"),
    '종류 배지 문구가 승급/융합/기본이 아니다');
  // 승급·기본 분기 — 기본 무기 role 설명 + [기본 + 보조 장비 → 승급]
  assert.ok(open.includes('appendHighlightedText(desc, t(w.role));'), '승급/기본 무기 role 설명에 appendHighlightedText 를 쓰지 않는다');
  assert.ok(open.includes("['evo:' + w.id, t(evo.name), this.isDiscovered('evolutions', 'evo:' + w.id), true],"),
    '승급 조합식 결과(evo:<id>)가 미발견 가림을 쓰지 않는다');
  assert.ok(open.includes('[w.id, t(w.name), this.isDiscovered(\'weapons\', w.id), false],'), '승급 조합식 기본 무기 재료가 바뀌었다');
  assert.ok(open.includes('this.isDiscovered(\'passives\', passiveId), false],'), '승급 조합식 보조 장비 재료가 미발견 가림을 쓰지 않는다');
  assert.ok(open.includes('titleEl.textContent = isEvoCell ? t(evo!.name) : t(w.name);'), '승급/기본 무기 이름 표시가 바뀌었다');
  // 융합 분기 — f.desc 설명 + [재료 A + 재료 B → 결과]
  assert.ok(open.includes('appendHighlightedText(desc, t(f.desc));'), '융합 무기 설명에 appendHighlightedText 를 쓰지 않는다');
  assert.ok(open.includes("['fuse:' + f.weaponA + '+' + f.weaponB, t(f.name), true, true],"), '융합 조합식 결과가 fuse:a+b 가 아니다');
  assert.ok(open.includes("const a = this.fusionPairA[weaponIdx];") && open.includes("const b = this.fusionPairB[weaponIdx];"),
    '융합 조합식 재료 짝을 읽지 않는다');
  assert.ok(open.includes("this.isDiscovered('weapons', wa.id), false],") && open.includes("this.isDiscovered('weapons', wb.id), false],"),
    '융합 재료의 미발견 가림이 없다');
  assert.ok(open.includes('titleEl.textContent = t(f.name);'), '융합 무기 이름 표시가 바뀌었다');
  // 미발견 셀 — ??? 만, 설명·조합식 없음
  const unknown = section(open, 'if (!known) {', "} else if (kind === 'fusion') {");
  assert.ok(unknown.includes("titleEl.textContent = '???'"), '미발견 셀 제목이 ??? 가 아니다');
  assert.ok(!unknown.includes('appendHighlightedText') && !unknown.includes('makeCodexSheetFormula'),
    '미발견 셀에 스포일러가 있다');
});

test('조합식 미발견 재료 — ? 박스(xl) 하나만, 이름·??? 글자 없음 · 발견한 재료만 이름', () => {
  const formula = stripComments(methodBody(game, 'private makeCodexSheetFormula('));
  assert.ok(formula.includes("item.appendChild(known ? this.createCodexIcon(iconId, 'xl') : this.createCodexUnknownIcon('xl'));"),
    '미발견 재료가 ? 박스가 아니다');
  assert.ok(formula.includes('if (known) {') && formula.includes('label.textContent = name;'), '발견한 재료만 이름을 그리는 조건이 없다');
  assert.ok(!formula.includes(": '???'"), '조합식에 ??? 글자가 붙는다');
  assert.ok(formula.includes("item.className = 'codex-sheet-item' + (isResult ? ' is-result' : '') + (known ? '' : ' is-unknown');"),
    '조합식 결과 강조·미발견 클래스가 없다');
  assert.ok(formula.includes("op.textContent = ops[i - 1] ?? '+';"), '조합식 연산자 표시가 바뀌었다');
});

test('시트 CSS — 하단 정렬 레이어 · 한지 카드 테두리 · 조합식 3열 균등 · 결과는 인주 빨강', () => {
  const layer = css.slice(css.indexOf('.codex-sheet-layer {'), css.indexOf('.codex-sheet-layer {') + 420);
  assert.ok(layer.includes('position: absolute;') && layer.includes('inset: 0;'), '시트 레이어가 화면을 덮지 않는다');
  assert.ok(layer.includes('align-items: flex-end;') && layer.includes('justify-content: center;'), '시트가 하단 중앙에 붙지 않는다');
  const sheet = css.slice(css.indexOf('.codex-sheet {'), css.indexOf('.codex-sheet {') + 420);
  assert.ok(sheet.includes('border: 2px solid var(--ink-2);') && sheet.includes('border-radius: 10px;')
    && sheet.includes('background-color: var(--paper-hi);'), '시트 카드 스타일이 바뀌었다');
  assert.ok(css.includes('.codex-sheet-formula {') && css.includes('.codex-sheet-item {'), '조합식 스타일이 없다');
  const item = css.slice(css.indexOf('.codex-sheet-item {'), css.indexOf('.codex-sheet-item {') + 300);
  assert.ok(item.includes('flex: 1 1 0;') && item.includes('flex-direction: column;') && item.includes('align-items: center;'),
    '조합식 항목이 아이콘 위·이름 아래 세로 배치가 아니다');
  assert.ok(css.includes('.codex-sheet-item.is-result .codex-sheet-name { color: var(--red); }'), '조합식 결과 이름이 인주 빨강이 아니다');
  const close = css.slice(css.indexOf('.codex-sheet-close {'), css.indexOf('.codex-sheet-close {') + 260);
  assert.ok(close.includes('width: 44px;') && close.includes('height: 44px;'), '시트 닫기 버튼이 44px 이 아니다');
  assert.ok(css.includes('.codex-badge.is-base {'), '기본 분류 배지 색 규칙이 없다');
});

/* ───────────────────────── ③ 필터·안내 문구 없음 ───────────────────────── */
test('필터 칩·조작 안내 문구 없음 — 격자와 하단 시트만 · 상단 소개 한 줄만 유지', () => {
  for (const banned of ['발견만', '칸을 탭하면', '탭하면 이 상세', 'codex-filter', 'codex-chip', '전체 칩', '승급 54', '융합 24 칩']) {
    assert.ok(!html.includes(banned), `index.html 에 금지 문구 «${banned}» 가 있다`);
    assert.ok(!game.includes(banned), `GameScene.ts 에 금지 문구 «${banned}» 가 있다`);
    assert.ok(!css.includes(banned), `main.css 에 금지 문자열 «${banned}» 가 있다`);
  }
  // 필터 상태·토글 같은 새 상태가 없다
  const code = stripComments(game);
  assert.ok(!code.includes('codexFilter') && !code.includes('codexWeaponFilter') && !code.includes('onlyFound'), '필터 상태가 남아 있다');
  // 상단 소개(발견 N/138 — 승급 54종 · 융합 30종)는 기존 형식 그대로
  assert.ok(game.includes("intro.textContent = '발견 ' + weaponFound + '/' + (g.weapons.length + g.evolutions.length)\n        + ' — 승급 ' + g.evolutions.length + '종 · 융합 ' + g.fusions.length + '종';"),
    '도감 무기 탭 상단 소개 문구가 바뀌었다');
  assert.ok(html.includes('aria-label="닫기" title="닫기"') && occurrences(html, 'codex-sheet-layer') === 1);
});

/* ───────────────────────── ④ 닫기 경로 ───────────────────────── */
test('닫기 경로 — ✕ 버튼 · 배경 클릭 · MENU_BACK_EVENT(ESC·뒤로가기) · 탭 전환/화면 이탈 시 자동 닫힘', () => {
  const bind = stripComments(methodBody(game, 'private bindCodexUi(): void {'));
  assert.ok(bind.includes("const cell = (e.target as HTMLElement | null)?.closest<HTMLElement>('.codex-stamp');\n      if (cell) this.openCodexWeaponSheet(cell);"),
    '#codex-body 클릭 위임으로 시트를 열지 않는다');
  assert.ok(bind.includes("document.getElementById('btn-codex-sheet-close')?.addEventListener('click', () => this.closeCodexWeaponSheet());"),
    '✕ 버튼 닫기가 없다');
  assert.ok(bind.includes("if (e.target === sheetLayer) this.closeCodexWeaponSheet();"), '배경 클릭 닫기가 없다');
  assert.ok(bind.includes('window.addEventListener(MENU_BACK_EVENT, (e: Event) => {\n      if (!this.codexWeaponSheetOpen) return;\n      e.preventDefault();\n      this.closeCodexWeaponSheet();\n    });'),
    'MENU_BACK_EVENT(ESC·뒤로가기) 닫기가 없다');
  // ESC 는 MenuController 캡처 핸들러 → goBack() → MENU_BACK_EVENT → 위 핸들러가 preventDefault 로 닫고 화면을 유지한다
  const mc = read('src/ui/MenuController.ts');
  assert.ok(mc.includes("const backEvent = new CustomEvent<MenuBackDetail>(MENU_BACK_EVENT, {") && mc.includes('if (backEvent.defaultPrevented) return;'),
    'MenuController 뒤로가기 계약이 바뀌었다');
  // 화면 이탈·탭 전환·다시 그리기 때 자동 닫힘
  assert.ok(bind.includes("if (detail?.screen !== 'codex') { this.closeCodexWeaponSheet(); return; }"), '도감 화면을 벗어날 때 시트를 닫지 않는다');
  const render = stripComments(methodBody(game, 'private renderCodex(): void {'));
  assert.ok(render.includes('this.closeCodexWeaponSheet();'), '도감을 다시 그릴 때 시트를 닫지 않는다');
  // 닫기 동작 — 숨김·선택 해제·포커스 복귀
  const close = stripComments(methodBody(game, 'private closeCodexWeaponSheet(): void {'));
  assert.ok(close.includes("if (!this.codexWeaponSheetOpen) return;"), '닫힘 가드가 없다');
  assert.ok(close.includes("document.getElementById('codex-weapon-sheet')?.classList.add('hidden');"), '시트를 숨기지 않는다');
  assert.ok(close.includes("trigger.focus({ preventScroll: true })"), '닫을 때 누른 칸으로 포커스를 돌려주지 않는다');
  // 열기 — dialog 표시·선택 강조·닫기 버튼 포커스
  const open = stripComments(methodBody(game, 'private openCodexWeaponSheet('));
  assert.ok(open.includes("layer.classList.remove('hidden');") && open.includes('this.codexWeaponSheetOpen = true;'), '시트를 열지 않는다');
  assert.ok(open.includes("document.getElementById('btn-codex-sheet-close')?.focus({ preventScroll: true });"), '열 때 닫기 버튼으로 포커스를 옮기지 않는다');
  assert.ok(open.includes("cell.classList.add('is-selected');"), '선택한 칸 강조가 없다');
});

/* ───────────────────────── ⑤ 용어 ───────────────────────── */
test('용어 — 새 무기 도감 표시 문구에는 「진화 / 합체」 없이 「승급 / 융합」', () => {
  const bodies = [
    'private buildCodexWeapons(): HTMLElement {',
    'private makeCodexStampCell(',
    'private openCodexWeaponSheet(',
    'private fillCodexSheetBadge(',
    'private appendCodexSheetRouteBadge(',
    'private makeCodexSheetFormula(',
    'private closeCodexWeaponSheet(): void {',
  ];
  for (const sig of bodies) {
    const body = stripComments(methodBody(game, sig));
    assert.ok(!body.includes('진화') && !body.includes('합체'), `${sig} 에 「진화/합체」 표시 문구가 있다`);
  }
  // 새 테스트 스크립트 등록
  assert.ok(pkg.scripts && typeof pkg.scripts['test:codex-weapons-grid'] === 'string', 'test:codex-weapons-grid 스크립트가 없다');
  assert.ok(pkg.scripts.test.includes('npm run test:codex-weapons-grid'), 'npm test 에 새 스위트가 연결되지 않았다');
});
