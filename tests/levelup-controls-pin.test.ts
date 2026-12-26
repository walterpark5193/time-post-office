/**
 * tests/levelup-controls-pin.test.ts — 레벨업 카드 UI 개편: 잠금 횟수(3회) · 안내 문구·「선택 가능」 배지 삭제 · 조합표 상단 아이콘 (2026-12-24).
 *
 * ① 진화·합체 조합표 — 하단 details 띠 제거 → 레벨업 모달 머리 오른쪽 44×44 아이콘(#btn-levelup-recipes) + 미니 팝업(#levelup-recipe-modal).
 *    「합체 재료 등장!」 행이 있으면 아이콘에 점(#levelup-recipe-dot). 표시할 조합식 0건·레벨업 팝업 아님(진화 선택 등)이면 아이콘 숨김.
 * ①-2 레벨업 조합표 개편(PR #162) — 부품마다 [아이콘 + 이름] · 「진화 재료 / 합체 재료」 표기 · 미보유 무기 조합식 접힌 details.
 * ② 카드 오른쪽 영역 단순화 — 모든 카드(무기·합체·보조 장비)에 .card-codex-btn 44×44 책 아이콘 하나만.
 * ③ 고정된 카드 상태는 버튼이 아닌 시각 표시만 — .is-pinned 황동 테두리 + .card-pin-mark(span, aria-hidden, pointer-events: none).
 * ④ 하단 [잠금 N] · [제외 N] 모드 토글 2열 행 (#card-mode-row) — [잠금]도 숫자 배지(판당 3회) · 0회 disabled + title '잠금 횟수를 다 썼어요'.
 * ⑤ 상호배타 모드('normal' | 'pin' | 'banish') — 잠금은 새 고정 1회 차감·해제는 차감 없음 · 잠금 0회에도 고정 카드가 있으면 해제용 모드 가능.
 * ⑥ 모달 안내 1줄(#card-popup-desc)·「선택 가능」 배지(#card-lock-badge) 삭제. PopupGuard 는 카드 data-locked · 잠금 게이지만.
 * ⑦ 잠금 횟수 순수 로직(LEVELUP_PIN_PER_RUN=3 · togglePinnedSlotWithCharge · hasPinnedCard) · 체크포인트 pinLeft 배선.
 * ⑧ 합체 카드 「Lv.8 고정 · 진화 불가」 문구 제거 — levelUpPool 합체 카드 sub 은 f.desc 1줄.
 *
 * 실행 (저장소 루트에서):
 *   npx esbuild tests/levelup-controls-pin.test.ts --bundle --platform=node --format=esm \
 *     --outfile=/tmp/levelup-controls-pin.mjs && node --test /tmp/levelup-controls-pin.mjs
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  allShownPinned,
  hasPinnedCard,
  isPinnableCardId,
  LEVELUP_PIN_PER_RUN,
  planPinnedReroll,
  rerollPinnedChoices,
  togglePinnedSlotWithCharge,
  type PinnableChoice,
} from '../src/game/LevelUpPin';

const root = process.cwd();
const read = (rel: string): string => fs.readFileSync(path.join(root, rel), 'utf8');
const css = read('src/styles/main.css');
const html = read('index.html');
const game = read('src/game/GameScene.ts');
const popup = read('src/ui/PopupGuard.ts');
const pkg = JSON.parse(read('package.json'));

function methodBody(src: string, signature: string): string {
  const from = src.indexOf(signature);
  assert.ok(from >= 0, `메서드를 찾지 못했다: ${signature}`);
  const to = src.indexOf('\n  }\n', from);
  assert.ok(to > from, `메서드 끝을 찾지 못했다: ${signature}`);
  return src.slice(from, to);
}
const stripComments = (s: string): string => s.replace(/\/\/.*$/gm, '');
const occurrences = (s: string, needle: string): number => s.split(needle).length - 1;
const EMOJI = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

/** index.html 에서 id 로 <button>…</button> 한 덩어리를 꺼낸다 */
function buttonById(id: string): string {
  const at = html.indexOf(`id="${id}"`);
  assert.ok(at >= 0, `#${id} 버튼이 없다`);
  const from = html.lastIndexOf('<button', at);
  const to = html.indexOf('</button>', at) + '</button>'.length;
  return html.slice(from, to);
}
const textOutsideTags = (s: string): string => s.replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]+>/g, '').trim();

/* ───────────────────────── ① 조합표 상단 아이콘 + 미니 팝업 ───────────────────────── */
test('진화·합체 조합표 — 하단 details 띠 제거 · 모달 머리 오른쪽 44×44 아이콘 + 점 표시 · 미니 팝업 본문 재사용', () => {
  // 옛 하단 details 제거
  assert.equal(occurrences(html, 'levelup-recipe-panel'), 0, '옛 #levelup-recipe-panel 이 남아 있다');
  assert.equal(occurrences(html, 'levelup-recipe-summary'), 0, '옛 #levelup-recipe-summary 가 남아 있다');
  assert.ok(!html.includes('승급·융합 조합표 보기'), '옛 「진화·합체 조합표 보기」 summary 문구가 남아 있다');
  assert.ok(!css.includes('.levelup-recipe {'), '옛 .levelup-recipe 띠 CSS 가 남아 있다');
  assert.ok(!css.includes('.levelup-recipe-summary'), '옛 .levelup-recipe-summary CSS 가 남아 있다');
  // 머리 행 안 버튼 — h2 다음, 44×44 · 인라인 SVG · aria-label/title · 점 span
  const head = html.slice(html.indexOf('id="card-popup-modal"'), html.indexOf('class="lock-track"'));
  assert.ok(head.includes('id="card-popup-title"'), '제목이 머리 행에 없다');
  const b = buttonById('btn-levelup-recipes');
  assert.ok(head.includes('id="btn-levelup-recipes"'), '조합표 아이콘이 레벨업 모달 머리 행에 없다');
  assert.ok(b.includes('class="btn icon-btn levelup-recipe-btn hidden"'), '#btn-levelup-recipes 클래스가 다르다(초기 숨김)');
  assert.ok(b.includes('aria-label="승급·융합 조합표"'), '#btn-levelup-recipes aria-label 이 다르다');
  assert.ok(b.includes('title="승급·융합 조합표"'), '#btn-levelup-recipes title 이 다르다');
  assert.ok(b.includes('<svg viewBox="0 0 24 24"'), '#btn-levelup-recipes 에 인라인 SVG 가 없다');
  assert.ok(b.includes('aria-hidden="true"'), '조합표 아이콘이 aria-hidden 이 아니다');
  assert.ok(!EMOJI.test(b), '#btn-levelup-recipes 에 이모지가 있다');
  assert.equal(textOutsideTags(b), '', '#btn-levelup-recipes 에 글자가 남아 있다');
  assert.ok(b.includes('<span id="levelup-recipe-dot" class="levelup-recipe-dot hidden" aria-hidden="true"></span>'), '조합표 아이콘 점 표시가 없다');
  // 팝업 구조 — 레벨업 모달(z40) 뒤 · 코드퀵·상자 모달 앞, 제목·닫기·본문
  const modalAt = html.indexOf('id="levelup-recipe-modal"');
  assert.ok(modalAt > html.indexOf('id="card-popup-modal"'), '조합표 팝업이 레벨업 모달 뒤가 아니다');
  assert.ok(modalAt < html.indexOf('id="codex-quick-modal"'), '조합표 팝업이 도감 미니 팝업 앞에 있다');
  assert.ok(html.includes('id="levelup-recipe-title"'), '조합표 팝업 제목이 없다');
  assert.ok(html.includes('>승급·융합 조합표</h2>'), '조합표 팝업 제목 문구가 다르다');
  assert.ok(html.includes('id="levelup-recipe-body"'), '조합표 팝업 본문이 없다');
  assert.ok(html.includes('id="btn-levelup-recipe-close"'), '조합표 팝업 닫기 버튼이 없다');
  // 렌더 — 행 기본 클래스(배지·is-match 없음) + 0건 숨김 + 융합 재료 등장 점
  const body = stripComments(methodBody(game, 'private renderLevelUpRecipes(): void {'));
  assert.ok(body.includes("const btn = document.getElementById('btn-levelup-recipes');"), '조합표 아이콘 요소를 쓰지 않는다');
  assert.ok(body.includes("const dot = document.getElementById('levelup-recipe-dot');"), '조합표 점 요소를 쓰지 않는다');
  assert.ok(body.includes("row.className = 'lr-row lr-row-recipe';"), '보유 행 기본 클래스가 다르다');
  assert.ok(body.includes("row.className = 'lr-row lr-row-recipe is-locked';"), '미보유 행 기본 클래스가 다르다');
  assert.ok(!body.includes('is-match'), '옛 분홍 배경 강조(is-match)가 남아 있다');
  assert.ok(!body.includes('lr-tag'), '조합표 팝업에 배지(.lr-tag)가 남아 있다');
  assert.ok(body.includes("const isMatch = !(hasA && hasB) && offeredIds.has('w:' + partnerIdx);"), '보유 융합 행 등장 판정이 없다');
  assert.ok(body.includes("const isMatch = offeredIds.has('w:' + a) || offeredIds.has('w:' + b);"), '미보유 융합 행 등장 판정이 없다');
  assert.ok(body.includes('if (isMatch) fusionMatch = true;'), '융합 재료 등장 점 판정이 없다');
  assert.ok(!body.includes('badge.textContent'), '배지 문구 갱신이 남아 있다');
  assert.ok(body.includes("dot.classList.toggle('hidden', !fusionMatch);"), '점 표시 토글이 없다');
  assert.ok(body.includes("btn.classList.remove('hidden');"), '조합식이 있으면 아이콘을 보여 줘야 한다');
  assert.ok(body.includes("btn.classList.add('hidden');"), '조합식이 없으면 아이콘을 숨겨야 한다');
  assert.ok(body.includes('if (totalCount === 0) {'), '조합표 숨김(0건) 규칙이 사라졌다');
  assert.ok(body.includes('this.closeLevelUpRecipes();'), '레벨업 팝업이 닫히면 조합표 팝업도 닫지 않는다');
  assert.ok(body.includes('body.replaceChildren(...allRows);'), '조합표 목록이 그려지지 않는다');
  assert.ok(!body.includes('summary.textContent'), '옛 summary 문구 갱신이 남아 있다');
});

/* ───────────────── ①-2 조합표 아이콘 · 「재료」 표기 · 미보유 접기 ───────────────── */
test('레벨업 조합표 아이콘 — 부품마다 applySkillIcon(무기 id · 보조 장비 id · evo: · fuse:) · 모르는 부품은 ? 아이콘 없음', () => {
  const body = stripComments(methodBody(game, 'private renderLevelUpRecipes(): void {'));
  // 부품 칸 — [아이콘(장식) + 이름], 모르는 부품은 ? 자리만
  assert.ok(body.includes("part.className = 'lr-part';"), '부품 칸(.lr-part)이 없다');
  assert.ok(body.includes("part.classList.add('is-unknown');"), '모르는 부품 표시(.is-unknown)가 없다');
  assert.ok(body.includes("ico.className = 'lr-ico';"), '아이콘 틀(.lr-ico)이 없다');
  assert.ok(body.includes("ico.setAttribute('aria-hidden', 'true');"), '아이콘 틀이 aria-hidden 이 아니다');
  assert.ok(body.includes('if (applySkillIcon(icon, iconId)) {'), 'applySkillIcon 으로 아이콘을 붙이지 않는다');
  assert.ok(body.includes("nameEl.className = 'lr-part-name';"), '부품 이름(.lr-part-name)이 없다');
  assert.ok(body.includes("q.className = 'lr-ico is-unknown';"), '모르는 부품의 ? 자리가 없다');
  assert.ok(body.includes("q.textContent = '?';"), '모르는 부품에 ? 글자가 없다');
  // 부품별 아이콘 id 규칙 — 무기 id / 보조 장비 id / evo:<무기 id> / fuse:<a>+<b>
  assert.ok(body.includes('makePart(g.weapons[i].id, g.weapons[i].name)'), '진화 행 무기 아이콘이 무기 id 가 아니다');
  assert.ok(body.includes('makePart(hasPassive ? pDef.id : null, hasPassive ? pDef.name : null)'), '진화 행 보조 장비 아이콘이 패시브 id 가 아니다');
  assert.ok(body.includes("makePart(evolved ? 'evo:' + g.weapons[i].id : null, evolved ? evo.name : null)"), '진화 결과 아이콘이 evo:<무기 id> 가 아니다');
  assert.ok(body.includes('makePart(hasA ? g.weapons[a].id : null, hasA ? g.weapons[a].name : null)'), '합체 행 A 아이콘이 무기 id 가 아니다');
  assert.ok(body.includes('makePart(hasB ? g.weapons[b].id : null, hasB ? g.weapons[b].name : null)'), '합체 행 B 아이콘이 무기 id 가 아니다');
  assert.equal(occurrences(body, "makePart(done ? 'fuse:' + f.weaponA + '+' + f.weaponB : null, done ? f.name : null)"), 2,
    '합체 결과 아이콘 규칙(fuse:<a>+<b>)이 보유·미보유 합체 행 두 곳에 없다');
  assert.ok(body.includes('makePart(ownsPassive ? pDef.id : null, ownsPassive ? pDef.name : null)'), '미보유 진화 행의 보유 보조 장비 아이콘이 없다');
  assert.ok(body.includes('makePart(null, null)'), '미보유 부품이 ? 마스킹이 아니다');
  assert.ok(body.includes('makePart(ownedA ? g.weapons[a].id : null, ownedA ? g.weapons[a].name : null)'), '미보유 합체 행 A 아이콘 규칙이 없다');
  assert.ok(body.includes('makePart(ownedB ? g.weapons[b].id : null, ownedB ? g.weapons[b].name : null)'), '미보유 합체 행 B 아이콘 규칙이 없다');
  // 연산자 — + 와 → 는 글자로 남는다
  assert.ok(body.includes("parts.append(a, makeOp('+'), b, makeOp('→', true), c);"), '부품 사이 + / → 연산자가 없다');
  assert.ok(body.includes("op.className = 'lr-op' + (arrow ? ' lr-arrow' : '');"), '연산자 칸(.lr-op)이 없다');
  // CSS — 22px 아이콘 틀 + 20px 스킬 아이콘 + 공간 모자라면 줄바꿈
  const ico = css.slice(css.indexOf('.lr-ico {'), css.indexOf('.lr-ico {') + 340);
  assert.ok(ico.includes('width: 22px;') && ico.includes('height: 22px;'), '부품 아이콘 틀이 22px 가 아니다');
  assert.ok(css.includes('.lr-ico .skill-icon { --icon-size: 20px; border-radius: 0; }'), '부품 아이콘 크기 20px 규칙이 없다');
  const parts = css.slice(css.indexOf('.lr-row-recipe .lr-parts {'), css.indexOf('.lr-row-recipe .lr-parts {') + 140);
  assert.ok(parts.includes('flex: 1 1 auto;'), '조합표 부품 줄이 남는 폭을 쓰지 않는다');
  const name = css.slice(css.indexOf('.lr-part-name {'), css.indexOf('.lr-part-name {') + 300);
  assert.ok(name.includes('overflow-wrap: anywhere;') && name.includes('white-space: normal;'), '긴 무기 이름 줄바꿈 허용이 없다');
});

test('조합표 팝업 배지 전부 제거 — 재료·보유·등장!·미보유 배지 0 · 일시정지 「재료 필요」 유지', () => {
  const body = stripComments(methodBody(game, 'private renderLevelUpRecipes(): void {'));
  assert.ok(!body.includes("badge.textContent = hasPassive ? '보조 보유' : (isMatch ? '승급 재료 등장!' : '승급 재료');"),
    '승급 행 배지 문구가 남아 있다');
  assert.ok(!body.includes("badge.textContent = ready ? '융합 가능!' : (hasA && hasB ? '양쪽 보유' : (isMatch ? '융합 재료 등장!' : '융합 재료'));"),
    '융합 행 배지 문구가 남아 있다');
  for (const lit of ["'승급 재료 등장!'", "'승급 재료'", "'보조 보유'", "'융합 재료 등장!'", "'융합 재료'", "'양쪽 보유'", "'융합 가능!'", "'융합 완료'", "'미보유'"]) {
    assert.ok(!body.includes(lit), `조합표 팝업 리터럴에 배지 문구 ${lit} 가 남아 있다`);
  }
  assert.ok(!body.includes('카드 등장!'), '옛 「카드 등장!」 표기가 남아 있다');
  // 일시정지 조합표·HUD 드로어 「짝 필요」 → 「재료 필요」
  const fusionRow = stripComments(methodBody(game, 'private buildFusionRecipeRow(fi: number, maskUnowned: boolean): HTMLElement {'));
  assert.ok(fusionRow.includes("else if (hasA || hasB) { tag = '재료 필요'; tagCls = 'lr-tag is-fusion'; locked = false; }"),
    '일시정지 조합표 합체 행이 「재료 필요」가 아니다');
  const pause = stripComments(methodBody(game, 'private renderPauseBuild(): void {'));
  assert.ok(pause.includes("(hasA && hasB ? '양쪽 보유' : '재료 필요')"), '일시정지 조합표 미보유 합체 행이 「재료 필요」가 아니다');
  // 화면 문구에 「짝」 문자열이 남지 않는다 (GameScene.ts · index.html · PopupGuard.ts)
  const code = stripComments(game);
  for (const phrase of ['승급 짝', '융합 짝', '짝 등장', '짝 필요']) {
    assert.ok(!code.includes(phrase), `GameScene.ts 에 옛 문구 «${phrase}» 가 남아 있다`);
  }
  const literal = /['"`][^'"`\n]*짝[^'"`\n]*['"`]/;
  assert.ok(!literal.test(code), 'GameScene.ts 문자열 리터럴에 「짝」이 남아 있다');
  assert.ok(!html.includes('짝'), 'index.html 에 「짝」이 남아 있다');
  assert.ok(!popup.includes('짝'), 'PopupGuard.ts 에 「짝」이 남아 있다');
});

test('미보유 무기 조합식 접기 — 기본 닫힘 details/summary · 44px 터치 · chevron 회전 · 다시 그리면 닫힘 · lr-sep 제거', () => {
  const body = stripComments(methodBody(game, 'private renderLevelUpRecipes(): void {'));
  assert.ok(!body.includes('lr-sep'), '옛 lr-sep 구분선이 남아 있다');
  assert.ok(!css.includes('.lr-sep'), '옛 .lr-sep CSS 가 남아 있다');
  assert.equal(occurrences(game, 'lr-sep'), 0, 'GameScene 에 lr-sep 참조가 남아 있다');
  assert.ok(body.includes("const details = document.createElement('details');"), 'details 접기가 없다');
  assert.ok(body.includes("details.className = 'lr-locked-details';"), 'details 클래스가 없다');
  assert.ok(!body.includes('details.open') && !body.includes("setAttribute('open'") && !body.includes('open = true') && !body.includes("details.setAttribute('open', '')"),
    'details 가 열린 상태로 그려진다(기본 닫힘이어야 한다)');
  assert.ok(body.includes("const summary = document.createElement('summary');"), 'summary 가 없다');
  assert.ok(body.includes("summary.className = 'lr-locked-summary';"), 'summary 클래스가 없다');
  assert.ok(body.includes("label.textContent = '미보유 무기 조합식 ' + lockedRows.length + '건';"), 'summary 문구가 «미보유 무기 조합식 N건» 이 아니다');
  assert.ok(body.includes("list.className = 'lr-locked-list';"), '접힌 목록 클래스가 없다');
  assert.ok(body.includes('list.append(...lockedRows);'), '미보유 행이 details 안으로 안 들어간다');
  assert.ok(body.includes('details.append(summary, list);'), 'details 에 summary·목록이 안 들어간다');
  assert.ok(body.includes('allRows.push(details);'), 'details 가 조합표 본문에 붙지 않는다');
  assert.ok(body.includes("chevron.className = 'lr-locked-chevron';"), '화살표가 없다');
  assert.ok(body.includes('focusable="false"'), '화살표 SVG 가 접근성 장식 처리되지 않았다');
  // CSS — 기본 마커 제거 · 44px 이상 터치 · 열림 회전 · 목록 세로 배치
  const sum = css.slice(css.indexOf('.lr-locked-summary {'), css.indexOf('.lr-locked-summary {') + 560);
  assert.ok(sum.includes('list-style: none;'), 'summary 기본 마커 제거가 없다');
  assert.ok(sum.includes('min-height: 44px;'), 'summary 터치 높이 44px 이 없다');
  assert.ok(css.includes('.lr-locked-summary::-webkit-details-marker { display: none; }'), 'webkit 기본 마커 제거가 없다');
  assert.ok(css.includes(".lr-locked-summary::marker { content: ''; }"), '표준 마커 제거가 없다');
  assert.ok(css.includes('.lr-locked-details[open] .lr-locked-chevron { transform: rotate(180deg); }'), '열림 화살표 회전이 없다');
  const chev = css.slice(css.indexOf('.lr-locked-chevron {'), css.indexOf('.lr-locked-chevron {') + 300);
  assert.ok(chev.includes('transition: transform'), '화살표 회전 전환이 없다');
  assert.ok(css.includes('.lr-locked-chevron svg {') && css.includes('stroke: currentColor;'), '화살표 선 스타일이 없다');
  const list = css.slice(css.indexOf('.lr-locked-list {'), css.indexOf('.lr-locked-list {') + 140);
  assert.ok(list.includes('display: flex;') && list.includes('flex-direction: column;') && list.includes('gap: 5px;'), '.lr-locked-list 가 행 목록 배치가 아니다');
});

test('조합표 아이콘·팝업 CSS — 44×44 · 점 인주 빨강 · z48(레벨업 모달 40 위) · 팝업 본문', () => {
  const btn = css.slice(css.indexOf('.levelup-recipe-btn {'), css.indexOf('.levelup-recipe-btn {') + 420);
  assert.ok(btn.includes('position: relative;'), '조합표 아이콘 버튼이 점 표시 기준이 아니다');
  assert.ok(btn.includes('width: 44px;') && btn.includes('min-width: 44px;'), '조합표 아이콘 버튼 너비가 44px 가 아니다');
  assert.ok(btn.includes('height: 44px;') && btn.includes('min-height: 44px;'), '조합표 아이콘 버튼 높이가 44px 가 아니다');
  assert.ok(btn.includes('border: 1px solid var(--rule);') && btn.includes('background-color: var(--paper-hi);'), '조합표 아이콘 버튼 테두리/배경이 다르다');
  assert.ok(css.includes('.levelup-recipe-btn.hidden { display: none; }'), '조합표 아이콘 숨김 규칙이 없다');
  assert.ok(css.includes('.levelup-recipe-btn > svg {') && css.slice(css.indexOf('.levelup-recipe-btn > svg {'), css.indexOf('.levelup-recipe-btn > svg {') + 280).includes('stroke-width: 1.7;'),
    '조합표 아이콘 선 스타일이 없다');
  const dot = css.slice(css.indexOf('.levelup-recipe-dot {'), css.indexOf('.levelup-recipe-dot {') + 300);
  assert.ok(dot.includes('position: absolute;') && dot.includes('border-radius: 999px;') && dot.includes('background-color: var(--red);'), '조합표 점 표시 스타일이 다르다');
  assert.ok(css.includes('.levelup-recipe-dot.hidden { display: none; }'), '점 표시 숨김 규칙이 없다');
  const overlay = css.slice(css.indexOf('#levelup-recipe-modal {'), css.indexOf('#levelup-recipe-modal {') + 120);
  const z = Number(/z-index:\s*(\d+)/.exec(overlay)?.[1]);
  assert.ok(z > 40, `#levelup-recipe-modal z-index(${z})가 레벨업 모달(40) 위가 아니다`);
  assert.ok(css.includes('#levelup-recipe-modal .levelup-recipe-box {'), '조합표 팝업 박스 규칙이 없다');
  const body = css.slice(css.indexOf('.levelup-recipe-body {'), css.indexOf('.levelup-recipe-body {') + 260);
  assert.ok(body.includes('display: flex;') && body.includes('flex-direction: column;') && body.includes('gap: 5px;'), '.levelup-recipe-body 가 팝업 본문 배치가 아니다');
  assert.ok(!body.includes('max-height: 150px;'), '옛 하단 띠용 본문 높이 제한이 남아 있다');
});

test('조합표 팝업 배선 — 아이콘 열기(stopPropagation) · ✕·배경·ESC·뒤로가기 닫기 · 레벨업 선택 유지', () => {
  const code = stripComments(game);
  assert.ok(code.includes("const recipeBtn = document.getElementById('btn-levelup-recipes');"), '조합표 아이콘 바인딩이 없다');
  assert.ok(code.includes('recipeBtn?.addEventListener(\'click\', (e: MouseEvent) => {\n      e.stopPropagation();\n      this.openLevelUpRecipes();\n    });'),
    '조합표 아이콘 클릭이 stopPropagation 으로 카드 선택과 분리되지 않는다');
  assert.ok(code.includes("document.getElementById('btn-levelup-recipe-close')?.addEventListener('click', () => this.closeLevelUpRecipes());"),
    '조합표 팝업 ✕ 닫기가 없다');
  assert.ok(code.includes('if (e.target === levelUpRecipeModal) this.closeLevelUpRecipes();'), '조합표 팝업 배경 클릭 닫기가 없다');
  assert.ok(code.includes("if (e.key !== 'Escape' || !this.levelUpRecipeOpen) return;\n      e.preventDefault();\n      e.stopImmediatePropagation();\n      this.closeLevelUpRecipes();"),
    '조합표 팝업 ESC 캡처 닫기(전파 차단)가 없다');
  assert.ok(code.includes("window.addEventListener(MENU_BACK_EVENT, (e: Event) => {\n      if (!this.levelUpRecipeOpen) return;\n      e.preventDefault();\n      this.closeLevelUpRecipes();\n    });"),
    'MENU_BACK_EVENT 조합표 닫기가 없다');
  const back = stripComments(methodBody(game, 'private handleBackEvent(): void {'));
  assert.ok(back.includes('if (this.levelUpRecipeOpen) { this.closeLevelUpRecipes(); return; }'), '토스 backEvent 가 조합표 팝업을 먼저 닫지 않는다');
  assert.ok(back.indexOf('this.levelUpRecipeOpen') < back.indexOf('this.quickCodexOpen'), 'backEvent 조합표 처리가 도감 팝업보다 뒤다');
  const open = stripComments(methodBody(game, 'private openLevelUpRecipes(): void {'));
  assert.ok(open.includes('if (!modal || !this.levelUpPopupOpen || !this.cardPopup.isOpen) return;'), '레벨업 팝업이 열려 있을 때만 연다');
  assert.ok(open.includes('if (!btn || btn.classList.contains(\'hidden\')) return;'), '표시할 조합식이 없으면(아이콘 숨김) 열지 않는다');
  assert.ok(open.includes('this.levelUpRecipeOpen = true;'), 'levelUpRecipeOpen 표시가 없다');
  assert.ok(open.includes("modal.classList.remove('hidden');"));
  assert.ok(!open.includes('cardPopup.close'), '조합표를 열면서 레벨업 팝업을 닫는다');
  assert.ok(!open.includes('this.paused = false'), '조합표를 열면서 게임을 재개한다');
  assert.ok(!open.includes('applyChoice'), '조합표를 열면서 카드를 선택한다');
  assert.ok(!open.includes('resetLevelUpCardMode'), '조합표를 열면서 모드를 초기화한다');
  const close = stripComments(methodBody(game, 'private closeLevelUpRecipes(): void {'));
  assert.ok(close.includes('if (!this.levelUpRecipeOpen) return;'));
  assert.ok(close.includes('this.levelUpRecipeOpen = false;'));
  assert.ok(close.includes("document.getElementById('levelup-recipe-modal')?.classList.add('hidden');"));
  assert.ok(!close.includes('cardPopup'), '조합표를 닫으면서 레벨업 팝업을 건드린다');
  assert.ok(!close.includes('this.paused'), '조합표를 닫으면서 일시정지를 푼다');
  assert.ok(!close.includes('resetLevelUpCardMode'), '조합표를 닫으면서 모드를 초기화한다');
  // 닫기·전환 경로에서 함께 닫는다
  assert.ok(code.includes('this.levelUpPopupOpen = false; this.closeQuickCodex(); this.closeLevelUpRecipes(); this.updateLevelUpControls();'), 'resetRun 에서 조합표 팝업을 닫지 않는다');
  assert.ok(code.includes('if (this.cardPopup.isOpen) this.cardPopup.close();\n    this.closeQuickCodex();\n    this.closeLevelUpRecipes();'), '연장 근무 모달 전환에서 조합표 팝업을 닫지 않는다');
  const evo = stripComments(methodBody(game, 'private openEvolutionChoice(candidates: number[]): void {'));
  assert.ok(evo.includes('this.closeLevelUpRecipes();'), '진화 선택 전환에서 조합표 팝업을 닫지 않는다');
  const apply = stripComments(methodBody(game, 'private applyChoice(cardId: string): void {'));
  assert.ok(apply.includes('this.closeLevelUpRecipes();'), '카드 선택 시 조합표 팝업을 닫지 않는다');
});

/* ───────────────────────── ② 액션 버튼 + 배지 (기존 유지) ───────────────────────── */
test('다시 뽑기/건너뛰기 버튼 — 인라인 SVG 16px + 짧은 라벨 + 숫자 배지, (남은 N회) 괄호 문구는 텍스트에서 제거', () => {
  for (const [id, label, aria] of [
    ['btn-card-reroll', '다시 뽑기', '다시 뽑기 (남은 3회)'],
    ['btn-card-skip', '건너뛰기', '건너뛰기 (남은 3회)'],
  ]) {
    const b = buttonById(id);
    assert.ok(b.includes(`aria-label="${aria}"`), `#${id} aria-label 이 "${aria}" 가 아니다`);
    assert.ok(b.includes('<svg class="card-tool-ico"'), `#${id} 에 인라인 SVG 아이콘이 없다`);
    assert.ok(b.includes('aria-hidden="true"'), `#${id} 아이콘이 aria-hidden 이 아니다`);
    assert.ok(new RegExp(`<span class="card-tool-label"[^>]*>${label}</span>`).test(b), `#${id} 짧은 라벨이 없다`);
    assert.ok(b.includes('<span class="action-count-badge" aria-hidden="true">3</span>'), `#${id} 숫자 배지가 없다`);
    assert.ok(!textOutsideTags(b).includes('(남은'), `#${id} 글자에 (남은 N회) 괄호 문구가 남아 있다`);
    assert.equal(textOutsideTags(b).replace(/\s+/g, ' ').trim(), label + ' 3', `#${id} 보이는 글자가 라벨+숫자 배지가 아니다`);
    assert.ok(!EMOJI.test(b), `#${id} 에 이모지가 있다`);
  }
  const ctrl = stripComments(methodBody(game, 'private updateLevelUpControls(): void {'));
  assert.ok(ctrl.includes("skip.title = '레벨업 1회를 건너뜁니다 — 기념 우표 +' + lv.skipStampReward"), '건너뛰기 보상 title 이 사라졌다');
  assert.ok(ctrl.includes("+ ' · 체력 +' + lv.skipHealAmount;"), '건너뛰기 체력 안내가 사라졌다');
  assert.ok(ctrl.includes("reroll.setAttribute('aria-label', '다시 뽑기 (남은 ' + this.rerollsLeft + '회)');"), '다시 뽑기 aria-label 갱신이 없다');
  assert.ok(ctrl.includes("skip.setAttribute('aria-label', '건너뛰기 (남은 ' + this.skipLeft + '회)');"), '건너뛰기 aria-label 갱신이 없다');
  assert.ok(!game.includes("reroll.textContent = '다시 뽑기"), '다시 뽑기 버튼 textContent 덮어쓰기가 남아 있다');
  assert.ok(!game.includes("skip.textContent = '건너뛰기"), '건너뛰기 버튼 textContent 덮어쓰기가 남아 있다');
  assert.ok(ctrl.includes('this.setActionCountBadge(reroll, this.rerollsLeft);'), '다시 뽑기 배지 갱신이 없다');
  assert.ok(ctrl.includes('this.setActionCountBadge(skip, this.skipLeft);'), '건너뛰기 배지 갱신이 없다');
  assert.ok(ctrl.includes('reroll.disabled = this.rerollsLeft <= 0 || allPinned;'), '다시 뽑기 disabled 규칙이 다르다');
  assert.ok(ctrl.includes("reroll.title = this.rerollsLeft <= 0 ? '다시 뽑기 횟수를 다 썼어요'"), '다시 뽑기 0회 title 이 없다');
  assert.ok(ctrl.includes(": allPinned ? '모든 카드가 고정되어 있어요' : '카드를 다시 뽑습니다';"), '모두 고정 title 이 없다');
  assert.ok(ctrl.includes('skip.disabled = this.skipLeft <= 0;'), '건너뛰기 disabled 규칙이 다르다');
  assert.ok(ctrl.includes('this.renderLevelUpRecipes();'), 'updateLevelUpControls 가 조합표 아이콘을 동기화하지 않는다');
});

test('액션 버튼 CSS — 2열 컴팩트 행 · 아이콘 16px · 숫자 배지 알약 · 인주 빨강 주 버튼 / 종이 테두리 보조 버튼', () => {
  const tools = css.slice(css.indexOf('.card-tools {'), css.indexOf('.card-tools {') + 260);
  assert.ok(tools.includes('grid-template-columns: 1fr 1fr;'), '.card-tools 가 2열이 아니다');
  assert.ok(!/\.card-tools\s*\{\s*grid-template-columns:\s*1fr;/.test(css), '모바일에서 1열로 쌓는 규칙이 남아 있다');
  const btn = css.slice(css.indexOf('.card-tool-btn {'), css.indexOf('.card-tool-btn {') + 420);
  assert.ok(btn.includes('display: inline-flex;') && btn.includes('gap: 6px;'), '카드 도구 버튼이 아이콘+라벨 가로 배치가 아니다');
  assert.ok(btn.includes('min-height: 44px;'), '카드 도구 버튼 터치 높이 44px 이 없다');
  assert.ok(btn.includes('white-space: nowrap;'), '버튼 라벨 줄바꿈 방지가 없다');
  const ico = css.slice(css.indexOf('.card-tool-ico {'), css.indexOf('.card-tool-ico {') + 260);
  assert.ok(ico.includes('width: 16px;') && ico.includes('height: 16px;'), '버튼 아이콘이 16px 가 아니다');
  assert.ok(ico.includes('stroke: currentColor;') && ico.includes('fill: none;'), '버튼 아이콘이 선화(currentColor)가 아니다');
  const badge = css.slice(css.indexOf('.action-count-badge {'), css.indexOf('.action-count-badge {') + 360);
  assert.ok(badge.includes('border-radius: 999px;'), '숫자 배지가 알약 모양이 아니다');
  assert.ok(badge.includes('font-variant-numeric: tabular-nums;'), '숫자 배지 자리수 고정이 없다');
  assert.ok(css.includes('#btn-card-reroll .action-count-badge {'), '다시 뽑기 배지 규칙이 없다');
  const rerollBadge = css.slice(css.indexOf('#btn-card-reroll .action-count-badge {'), css.indexOf('#btn-card-reroll .action-count-badge {') + 160);
  assert.ok(rerollBadge.includes('background-color: var(--paper-hi);') && rerollBadge.includes('color: var(--red-dark);'), '다시 뽑기 배지 색이 크림 알약+인주 빨강 숫자가 아니다');
  assert.ok(css.includes('#btn-card-skip .action-count-badge {'), '건너뛰기 배지 규칙이 없다');
  const skipBadge = css.slice(css.indexOf('#btn-card-skip .action-count-badge {'), css.indexOf('#btn-card-skip .action-count-badge {') + 160);
  assert.ok(skipBadge.includes('background-color: var(--ink);') && skipBadge.includes('color: var(--paper-hi);'), '건너뛰기 배지 색이 먹 알약+크림 숫자가 아니다');
  assert.ok(css.includes('.card-tool-auto { grid-column: 1 / -1; }'), '자동 선택 버튼 전체 폭 규칙이 없다');
  assert.ok(html.includes('id="btn-card-auto-all"'), '자동 선택 버튼이 사라졌다');
});

/* ───────────────────────── ③ 카드 오른쪽 = 도감 아이콘 하나만 ───────────────────────── */
test('index.html — 카드 3칸 .card-pin-btn / .card-banish-btn 버튼 제거 · .card-codex-btn 책 아이콘 하나만', () => {
  assert.equal(occurrences(html, 'card-pin-btn'), 0, '카드 안 고정 버튼(.card-pin-btn)이 남아 있다');
  assert.equal(occurrences(html, 'card-banish-btn'), 0, '카드 안 제외 버튼(.card-banish-btn)이 남아 있다');
  assert.equal(occurrences(html, 'card-banish-state'), 0, '옛 #card-banish-state 가 남아 있다');
  assert.equal(occurrences(html, 'class="card-codex-btn hidden"'), 3, '카드 3칸의 도감 버튼이 아니다');
  for (const slot of [0, 1, 2]) {
    const at = html.indexOf(`data-codex-slot="${slot}"`);
    assert.ok(at >= 0, '도감 버튼 슬롯 ' + slot + ' 이 없다');
    const from = html.lastIndexOf('<button', at);
    const b = html.slice(from, html.indexOf('</button>', at));
    assert.ok(b.includes('title="도감 보기"'), '도감 버튼 ' + slot + ' title 이 다르다');
    assert.ok(b.includes('aria-label="도감 보기"'), '도감 버튼 ' + slot + ' aria-label 이 다르다');
    assert.ok(b.includes('<svg viewBox="0 0 24 24"'), '도감 버튼 ' + slot + ' 에 인라인 SVG 가 없다');
    assert.ok(b.includes('aria-hidden="true"'), '도감 아이콘이 aria-hidden 이 아니다');
    assert.ok(!EMOJI.test(b), '도감 버튼 ' + slot + ' 에 이모지가 있다');
    assert.equal(textOutsideTags(b), '', '도감 버튼 ' + slot + ' 에 글자가 남아 있다');
  }
  // 카드 <button> 바깥 형제다 (중첩 버튼 아님) — 각 card-cell 안에는 선택 버튼 + 도감 버튼(그리고 표시 전용 span) 뿐
  const cells = html.slice(html.indexOf('<div id="card-list"'), html.indexOf('<div id="card-mode-row"'));
  assert.equal(occurrences(cells, '<button'), 6, '카드 3칸의 버튼이 [선택]+[도감] 6개가 아니다');
  assert.equal(occurrences(cells, 'card-codex-btn hidden'), 3, '도감 버튼이 3개가 아니다');
});

test('고정 상태 표시 — 버튼 아닌 .card-pin-mark(span, aria-hidden, data-pin-mark-slot 0~2 · 압정 SVG) 3개 + 황동 테두리 CSS', () => {
  assert.equal(occurrences(html, 'class="card-pin-mark hidden"'), 3, '고정 상태 배지가 3개가 아니다');
  for (const slot of [0, 1, 2]) {
    const at = html.indexOf(`data-pin-mark-slot="${slot}"`);
    assert.ok(at >= 0, '고정 배지 슬롯 ' + slot + ' 이 없다');
    const from = html.lastIndexOf('<span', at);
    const tag = html.slice(from, html.indexOf('</span>', at));
    assert.ok(tag.includes('aria-hidden="true"'), '고정 배지 ' + slot + ' 이 aria-hidden 이 아니다');
    assert.ok(tag.includes('<svg viewBox="0 0 24 24"'), '고정 배지 ' + slot + ' 에 인라인 압정 SVG 가 없다');
    assert.ok(tag.includes('aria-hidden="true" focusable="false"'), '고정 배지 아이콘 표시가 다르다');
    assert.ok(!EMOJI.test(tag), '고정 배지 ' + slot + ' 에 이모지가 있다');
    assert.ok(!tag.includes('<button'), '고정 배지가 버튼이다');
  }
  const markRule = css.slice(css.indexOf('.card-pin-mark {'), css.indexOf('.card-pin-mark {') + 520);
  assert.ok(markRule.includes('position: absolute;'), '고정 배지가 카드 위 절대 배치가 아니다');
  assert.ok(markRule.includes('pointer-events: none;'), '고정 배지가 탭을 가로챈다(pointer-events: none 아님)');
  assert.ok(markRule.includes('border: 1px solid var(--red);') && markRule.includes('color: var(--red);'), '고정 배지가 인주 빨강이 아니다');
  assert.ok(markRule.includes('top: 5px;') && markRule.includes('left: 5px;'), '고정 배지가 좌상단 모서리가 아니다');
  assert.ok(css.includes('.card-pin-mark svg {') && css.includes('fill: rgba(176, 47, 30, 0.25);'), '고정 배지 압정 머리 채움이 없다');
  assert.ok(css.includes('.card-cell.is-pinned .card-btn {'), '고정 카드 테두리 강조가 없다');
  const pinCell = css.slice(css.indexOf('.card-cell.is-pinned .card-btn {'), css.indexOf('.card-cell.is-pinned .card-btn {') + 160);
  assert.ok(pinCell.includes('border-color: var(--brass);'), '고정 카드 테두리 색이 황동이 아니다');
  assert.ok(!css.includes('.card-pin-btn'), '옛 .card-pin-btn CSS 가 남아 있다');
  assert.ok(!css.includes('.card-banish-btn'), '옛 .card-banish-btn CSS 가 남아 있다');
  assert.ok(!css.includes('.card-banish-state'), '옛 .card-banish-state CSS 가 남아 있다');
});

test('도감 버튼 CSS — 카드 오른쪽 위 44×44 · 머리글 오른쪽 여백 40px(아이콘 1개 폭) · 테두리/배경 없는 책 아이콘', () => {
  const btn = css.slice(css.indexOf('.card-codex-btn {'), css.indexOf('.card-codex-btn {') + 640);
  assert.ok(btn.includes('position: absolute;'), '도감 버튼이 카드 위 절대 배치가 아니다');
  assert.ok(btn.includes('top: 5px;') && btn.includes('right: 5px;'), '도감 버튼이 오른쪽 위 모서리가 아니다');
  assert.ok(btn.includes('width: 44px;') && btn.includes('height: 44px;'), '도감 버튼이 44×44 가 아니다');
  assert.ok(btn.includes('background-color: transparent;') && btn.includes('border: 0;'), '도감 버튼이 테두리/배경 없는 아이콘이 아니다');
  assert.ok(css.includes('.card-codex-btn svg {') && css.includes('stroke-width: 1.7;'), '도감 아이콘 선 스타일이 없다');
  assert.ok(css.includes('.card-cell:has(.card-codex-btn:not(.hidden)) .card-head { padding-right: 40px; }'),
    '카드 머리글 오른쪽 여백이 책 아이콘 1개 폭(40px)이 아니다');
  assert.ok(!css.includes('#card-popup-modal .card-codex-btn { top: 5px; bottom: auto; right: 49px; }'), '옛 모바일 2버튼 나란히 배치가 남아 있다');
  assert.ok(!css.includes('padding-right: 86px;') && !css.includes('padding-right: 130px;'), '옛 2·3버튼 여백이 남아 있다');
  assert.ok(!css.includes('padding-right: 44px; }'), '옛 도감 버튼 기둥 여백(.card-sub) 규칙이 남아 있다');
});

/* ───────────────────────── ④ 하단 [잠금 N] · [제외 N] 모드 토글 ───────────────────────── */
test('index.html — #card-mode-row 2열 토글 행이 #card-list 뒤 · .card-tools 바로 위에 있다', () => {
  assert.ok(html.includes('id="card-mode-row" class="card-mode-row hidden"'), '#card-mode-row 가 없다');
  const listAt = html.indexOf('id="card-list"');
  const rowAt = html.indexOf('id="card-mode-row"');
  const toolsAt = html.indexOf('class="card-tools"');
  assert.ok(listAt > 0 && rowAt > listAt && toolsAt > rowAt, '#card-mode-row 위치가 카드 목록과 도구 버튼 사이가 아니다');
  const between = html.slice(html.indexOf('</div>', html.indexOf('id="card-mode-row"')) + '</div>'.length, toolsAt);
  assert.equal(between.replace('<div', '').trim(), '', '토글 행과 .card-tools 사이에 다른 것이 끼어 있다');
  const row = html.slice(rowAt - 20, toolsAt);
  assert.equal(occurrences(row, '<button'), 2, '모드 토글 행 버튼이 2개가 아니다');
  assert.ok(row.includes('id="btn-mode-pin"') && row.includes('id="btn-mode-banish"'), '모드 토글 버튼 id 가 다르다');
});

test('[잠금 N] 버튼 — 16px 압정 SVG + 「잠금」 라벨 + 알약 배지(3) · aria-label "잠금 모드 (남은 3회)"', () => {
  const b = buttonById('btn-mode-pin');
  assert.ok(b.includes('aria-pressed="false"'), '#btn-mode-pin aria-pressed 초기값이 다르다');
  assert.ok(b.includes('aria-label="잠금 모드 (남은 3회)"'), '#btn-mode-pin aria-label 이 다르다');
  assert.ok(b.includes('title="켜고 카드를 눌러 고정·해제"'), '#btn-mode-pin title 이 다르다');
  assert.ok(b.includes('<svg class="card-mode-ico"'), '#btn-mode-pin 에 인라인 SVG 아이콘이 없다');
  assert.ok(b.includes('aria-hidden="true"'), '#btn-mode-pin 아이콘이 aria-hidden 이 아니다');
  assert.ok(new RegExp('<span class="card-mode-label"[^>]*>잠금</span>').test(b), '#btn-mode-pin 라벨이 「잠금」이 아니다');
  assert.ok(b.includes('<span class="action-count-badge" aria-hidden="true">3</span>'), '#btn-mode-pin 숫자 배지(3)가 없다');
  assert.equal(textOutsideTags(b).replace(/\s+/g, ' ').trim(), '잠금 3', '#btn-mode-pin 보이는 글자가 「잠금 3」이 아니다');
  assert.ok(!EMOJI.test(b), '#btn-mode-pin 에 이모지가 있다');
});

test('[제외 N] 버튼 — 16px 차단 SVG + 「제외」 라벨 + 알약 배지(5) · aria-pressed=false · aria-label "제외 모드 (남은 5회)"', () => {
  const b = buttonById('btn-mode-banish');
  assert.ok(b.includes('aria-pressed="false"'), '#btn-mode-banish aria-pressed 초기값이 다르다');
  assert.ok(b.includes('aria-label="제외 모드 (남은 5회)"'), '#btn-mode-banish aria-label 이 다르다');
  assert.ok(/title="[^"]+"/.test(b), '#btn-mode-banish title 이 없다');
  assert.ok(b.includes('<svg class="card-mode-ico"'), '#btn-mode-banish 에 인라인 SVG 아이콘이 없다');
  assert.ok(b.includes('aria-hidden="true"'), '#btn-mode-banish 아이콘이 aria-hidden 이 아니다');
  assert.ok(b.includes('class="ico-accent"'), '#btn-mode-banish 차단 아이콘 인주 빨강 강조가 없다');
  assert.ok(new RegExp('<span class="card-mode-label"[^>]*>제외</span>').test(b), '#btn-mode-banish 라벨이 「제외」가 아니다');
  assert.ok(b.includes('<span class="action-count-badge" aria-hidden="true">5</span>'), '#btn-mode-banish 숫자 배지가 없다');
  assert.equal(textOutsideTags(b).replace(/\s+/g, ' ').trim(), '제외 5', '#btn-mode-banish 보이는 글자가 「제외 5」가 아니다');
  assert.ok(!EMOJI.test(b), '#btn-mode-banish 에 이모지가 있다');
});

test('모드 토글 CSS — 2열 행(아래 도구 행과 같은 폭·간격) · 44px 높이 · 16px 아이콘 · 켜진 모드 강조 · 불가 카드 흐림', () => {
  const row = css.slice(css.indexOf('.card-mode-row {'), css.indexOf('.card-mode-row {') + 260);
  assert.ok(row.includes('display: grid;'), '.card-mode-row 가 grid 가 아니다');
  assert.ok(row.includes('grid-template-columns: 1fr 1fr;'), '.card-mode-row 가 2열이 아니다');
  assert.ok(row.includes('gap: 8px;'), '.card-mode-row 간격이 .card-tools(8px)와 다르다');
  assert.ok(row.includes('margin-top: 10px;'), '.card-mode-row 위 여백이 .card-tools(10px)와 다르다');
  const btn = css.slice(css.indexOf('.card-mode-btn {'), css.indexOf('.card-mode-btn {') + 520);
  assert.ok(btn.includes('display: inline-flex;') && btn.includes('gap: 6px;'), '모드 버튼이 아이콘+라벨 가로 배치가 아니다');
  assert.ok(btn.includes('min-height: 44px;'), '모드 버튼 터치 높이 44px 이 없다');
  assert.ok(btn.includes('white-space: nowrap;'), '모드 버튼 라벨 줄바꿈 방지가 없다');
  assert.ok(btn.includes('font-size: 14px;'), '모드 버튼 글자 크기가 도구 버튼(14px)과 다르다');
  const ico = css.slice(css.indexOf('.card-mode-ico {'), css.indexOf('.card-mode-ico {') + 300);
  assert.ok(ico.includes('width: 16px;') && ico.includes('height: 16px;'), '모드 버튼 아이콘이 16px 가 아니다');
  assert.ok(ico.includes('stroke: currentColor;') && ico.includes('fill: none;'), '모드 버튼 아이콘이 선화(currentColor)가 아니다');
  assert.ok(css.includes('#btn-mode-pin.is-active {'), '잠금 모드 활성 강조가 없다');
  assert.ok(css.includes('#btn-mode-pin.is-active .action-count-badge {'), '잠금 모드 활성 배지 강조가 없다');
  assert.ok(css.includes('#btn-mode-banish.is-active {'), '제외 모드 활성 강조가 없다');
  const banActive = css.slice(css.indexOf('#btn-mode-banish.is-active {'), css.indexOf('#btn-mode-banish.is-active {') + 240);
  assert.ok(banActive.includes('border-color: var(--red);'), '제외 모드 활성 테두리가 인주 빨강이 아니다');
  assert.ok(css.includes('.card-mode-btn:disabled { opacity: 0.5; cursor: not-allowed; }'), '0회 disabled 규칙이 없다');
  assert.ok(css.includes('.card-mode-btn.hidden { display: none; }'), '숨김 규칙이 없다');
  const blocked = css.slice(css.indexOf('.card-cell.is-mode-blocked .card-btn {'), css.indexOf('.card-cell.is-mode-blocked .card-btn {') + 140);
  assert.ok(blocked.includes('opacity: 0.4;'), '불가 카드 흐림 규칙이 없다');
  assert.ok(blocked.includes('cursor: not-allowed;'), '불가 카드 커서 규칙이 없다');
  assert.ok(css.includes('.card-mode-btn .action-count-badge {'), '모드 배지 알약 규칙이 없다');
});

/* ───────────────────────── ⑤ 모드 상태 배선 (GameScene · PopupGuard) ───────────────────────── */
test('모드 상태 필드 · 토글(상호배타) · 초기화 메서드 · 카드 탭 가로채기 배선', () => {
  const code = stripComments(game);
  assert.ok(code.includes("private levelUpCardMode: 'normal' | 'pin' | 'banish' = 'normal';"), 'levelUpCardMode 필드가 없다');
  assert.ok(code.includes('this.cardPopup.interceptCardTap = (cardId) => this.handleLevelUpModeCardTap(cardId);'),
    'PopupCardModal 카드 탭 가로채기 배선이 없다');
  assert.ok(code.includes("document.getElementById('btn-mode-pin')?.addEventListener('click', () => this.toggleLevelUpCardMode('pin'));"),
    '[잠금] 버튼 바인딩이 없다');
  assert.ok(code.includes("document.getElementById('btn-mode-banish')?.addEventListener('click', () => this.toggleLevelUpCardMode('banish'));"),
    '[제외] 버튼 바인딩이 없다');
  // 도감 버튼은 모드와 무관하게 stopPropagation 으로만 연다
  assert.ok(code.includes('e.stopPropagation();\n        this.openQuickCodex(Number(btn.dataset.codexSlot));'),
    '도감 버튼 클릭이 stopPropagation 으로 카드 선택과 분리되지 않는다');
  assert.equal(occurrences(code, 'card-pin-btn'), 0, '옛 카드별 고정 버튼 바인딩이 남아 있다');
  assert.equal(occurrences(code, 'card-banish-btn'), 0, '옛 카드별 제외 버튼 바인딩이 남아 있다');

  const toggle = stripComments(methodBody(game, 'private toggleLevelUpCardMode(mode: \'pin\' | \'banish\'): void {'));
  assert.ok(toggle.includes('if (!this.levelUpPopupOpen || !this.cardPopup.isOpen || !this.levelUpModeAvailable(mode)) return;'),
    '모드 토글 가드가 없다');
  assert.ok(toggle.includes('this.levelUpCardMode = this.levelUpCardMode === mode ? \'normal\' : mode;'),
    '같은 버튼을 다시 누르면 normal 로 돌아가는 상호배타 토글이 아니다');
  assert.ok(toggle.includes('this.updateLevelUpControls();'), '모드 토글이 UI 를 갱신하지 않는다');

  const reset = stripComments(methodBody(game, 'private resetLevelUpCardMode(): void {'));
  assert.ok(reset.includes("this.levelUpCardMode = 'normal';"), 'resetLevelUpCardMode 가 normal 로 초기화하지 않는다');

  const tap = stripComments(methodBody(game, 'private handleLevelUpModeCardTap(cardId: string): boolean {'));
  assert.ok(tap.includes("if (!this.levelUpPopupOpen || !this.cardPopup.isOpen || this.levelUpCardMode === 'normal') return false;"),
    'normal 모드에서는 카드 선택으로 넘어가야 한다');
  assert.ok(tap.includes('if (this.isPinnableChoice(card)) this.togglePinLevelUpCard(slot);'), 'pin 모드의 카드 탭이 고정 토글이 아니다');
  assert.ok(tap.includes('if (this.isBanishableChoice(card)) this.banishLevelUpCard(slot);'), 'banish 모드의 카드 탭이 제외가 아니다');
  assert.ok(tap.includes('return true;'), '모드 처리 후 카드 선택으로 넘어가지 않게 return true 가 없다');

  // PopupGuard — interceptCardTap 속성 + pointerup/click 두 경로 모두 close/onSelect 전에 확인
  const pg = stripComments(popup);
  assert.ok(pg.includes('interceptCardTap: ((cardId: string) => boolean) | null = null;'), 'PopupGuard.interceptCardTap 속성이 없다');
  assert.equal(occurrences(pg, 'if (this.interceptCardTap && this.interceptCardTap(cardId)) return;'), 2,
    'interceptCardTap 확인이 pointerup·click 두 경로에 모두 있지 않다');
  assert.ok(pg.indexOf('if (this.interceptCardTap && this.interceptCardTap(cardId)) return;') < pg.indexOf('this.onSelect(cardId);'),
    '가로채기가 onSelect 전에 오지 않는다');
});

test('모드 버튼 동기화 — [잠금 N] 배지·aria-label·0회 disabled·title · [제외] 0회 disabled · 불가 카드 흐림 (syncLevelUpModeButtons)', () => {
  const sync = stripComments(methodBody(game, 'private syncLevelUpModeButtons(): void {'));
  assert.ok(sync.includes("const pinCards = active && this.currentLevelUpChoices.some((c) => this.isPinnableChoice(c));"), '잠금 가능 카드 판정이 없다');
  assert.ok(sync.includes('const pinnedExists = active && hasPinnedCard(this.pinnedLevelUpSlots, this.currentLevelUpChoices);'), '고정 카드 존재 판정이 없다');
  assert.ok(sync.includes('const pinAvailable = pinCards && (this.pinsLeft > 0 || pinnedExists);'), 'pinAvailable 규칙이 다르다');
  assert.ok(sync.includes('pinBtn.classList.toggle(\'hidden\', !pinCards);'), '[잠금] 숨김 규칙이 없다');
  assert.ok(sync.includes("pinBtn.setAttribute('aria-label', '잠금 모드 (남은 ' + this.pinsLeft + '회)');"), '[잠금] aria-label 갱신이 없다');
  assert.ok(sync.includes('this.setActionCountBadge(pinBtn, this.pinsLeft);'), '[잠금] 숫자 배지 갱신이 없다');
  assert.ok(sync.includes('const pinDisabled = this.pinsLeft <= 0 && !pinnedExists;'), '[잠금] 0회 disabled 규칙이 다르다');
  assert.ok(sync.includes('pinBtn.disabled = pinDisabled;'), '[잠금] disabled 적용이 없다');
  assert.ok(sync.includes("pinBtn.title = pinDisabled ? '잠금 횟수를 다 썼어요'"), '[잠금] 0회 title 이 없다');
  assert.ok(sync.includes(": on ? '다시 누르면 잠금 모드를 끕니다' : '켜고 카드를 눌러 고정·해제';"), '[잠금] title 문구가 다르다');
  assert.ok(sync.includes("banishBtn.classList.toggle('hidden', !banishAvailable);"), '[제외] 숨김 규칙이 없다');
  assert.ok(sync.includes("if (row) row.classList.toggle('hidden', !(active && (pinCards || banishAvailable)));"),
    '모드 행 표시·숨김 규칙이 없다');
  assert.ok(sync.includes("pinBtn.setAttribute('aria-pressed', on ? 'true' : 'false');"), '[잠금] aria-pressed 갱신이 없다');
  assert.ok(sync.includes("banishBtn.setAttribute('aria-pressed', on ? 'true' : 'false');"), '[제외] aria-pressed 갱신이 없다');
  assert.ok(sync.includes("banishBtn.setAttribute('aria-label', '제외 모드 (남은 ' + this.banishLeft + '회)');"), '[제외] aria-label 갱신이 없다');
  assert.ok(sync.includes('this.setActionCountBadge(banishBtn, this.banishLeft);'), '[제외] 숫자 배지 갱신이 없다');
  assert.ok(sync.includes('banishBtn.disabled = this.banishLeft <= 0;'), '[제외] 0회 disabled 규칙이 없다');
  assert.ok(sync.includes("modal.classList.toggle('card-mode-pin', active && this.levelUpCardMode === 'pin');"), 'pin 모드 표시 클래스가 없다');
  assert.ok(sync.includes("modal.classList.toggle('card-mode-banish', active && this.levelUpCardMode === 'banish');"), 'banish 모드 표시 클래스가 없다');
  assert.ok(sync.includes('&& (this.pinsLeft > 0 || this.pinnedLevelUpSlots.has(slot)))'), '잠금 0회일 때 고정 카드만 대상으로 하는 규칙이 없다');
  assert.ok(sync.includes("cell.classList.toggle('is-mode-target', visible && this.levelUpCardMode !== 'normal' && targetable);"),
    '모드 대상 카드 표시가 없다');
  assert.ok(sync.includes("cell.classList.toggle('is-mode-blocked', visible && this.levelUpCardMode !== 'normal' && !targetable);"),
    '모드 불가 카드 흐림이 없다');
  assert.ok(sync.includes("if (!active) this.levelUpCardMode = 'normal';"), '팝업이 아니면 normal 로 되돌리지 않는다');
  assert.ok(sync.includes("else if (this.levelUpCardMode !== 'normal' && !this.levelUpModeAvailable(this.levelUpCardMode)) this.levelUpCardMode = 'normal';"),
    '모드 유지 불가 시 normal 복귀가 없다');

  const avail = stripComments(methodBody(game, "private levelUpModeAvailable(mode: 'pin' | 'banish'): boolean {"));
  assert.ok(avail.includes('if (!this.levelUpPopupOpen) return false;'), '레벨업 팝업이 아니면 모드를 켤 수 없어야 한다');
  assert.ok(avail.includes('return cards.some((c) => this.isPinnableChoice(c))'), '핀 불가 카드만 있으면 [잠금] 이 숨겨져야 한다');
  assert.ok(avail.includes('&& (this.pinsLeft > 0 || hasPinnedCard(this.pinnedLevelUpSlots, cards));'),
    '잠금 0회여도 고정 카드가 있으면 해제용 모드가 가능해야 한다');
  assert.ok(avail.includes('return this.banishLeft > 0 && cards.some((c) => this.isBanishableChoice(c));'),
    '제외 불가 카드만 있거나 0회면 [제외] 가 비활성이어야 한다');

  const ban = stripComments(methodBody(game, 'private isBanishableChoice(card: Choice): boolean {'));
  assert.ok(ban.includes("return card.id !== 'heal' && !card.id.startsWith('evo:') && !card.id.startsWith('fuse:');"),
    '제외 가능 카드 규칙이 다르다(합체·회복·진화 제외)');

  // 고정 상태 표시 동기화 — .is-pinned + .card-pin-mark + data-pinned
  const marks = stripComments(methodBody(game, 'private syncPinMarks(): void {'));
  assert.ok(marks.includes("cell.classList.toggle('is-pinned', pinned);"), '고정 카드 테두리(.is-pinned) 동기화가 없다');
  assert.ok(marks.includes("if (mark) mark.classList.toggle('hidden', !pinned);"), '고정 배지(.card-pin-mark) 표시 토글이 없다');
  assert.ok(marks.includes("if (btn) btn.dataset.pinned = pinned ? 'true' : 'false';"), '카드 data-pinned 갱신이 없다');

  const ctrl = stripComments(methodBody(game, 'private updateLevelUpControls(): void {'));
  assert.ok(ctrl.includes('this.syncLevelUpModeButtons();\n    this.syncCodexButtons();\n    this.syncPinMarks();'),
    'updateLevelUpControls 가 모드 토글·도감 버튼·고정 배지를 동기화하지 않는다');
  assert.ok(!game.includes('syncBanishButtons'), '옛 syncBanishButtons 가 남아 있다');
  assert.ok(!game.includes('syncPinButtons'), '옛 syncPinButtons 가 남아 있다');
});

test('제외 후 자동 normal 복귀 · 리롤 시 normal 초기화 · 모든 닫기/전환 경로에서 모드 초기화', () => {
  const code = stripComments(game);
  const ban = stripComments(methodBody(game, 'private banishLevelUpCard(slot: number): void {'));
  assert.ok(ban.includes('this.banishLeft--;'), '제외 횟수 차감이 없다');
  assert.ok(ban.includes('this.resetLevelUpCardMode();'), '1회 제외 후 normal 자동 복귀가 없다');
  assert.ok(ban.indexOf('this.resetLevelUpCardMode();') < ban.indexOf('this.updateLevelUpControls();'),
    '제외 후 UI 갱신 전에 모드를 되돌리지 않는다');
  assert.ok(ban.includes('this.pinnedLevelUpSlots.delete(slot);'), '제외 시 고정 해제가 없다');

  const reroll = stripComments(methodBody(game, 'private rerollLevelUp(): void {'));
  assert.ok(reroll.includes('if (this.allShownLevelUpCardsPinned()) return;'), '전원 고정 가드가 없다');
  assert.ok(reroll.includes('this.rerollsLeft--;'), '리롤 횟수 차감이 없다');
  assert.ok(reroll.indexOf('if (!result.spent) return;') < reroll.indexOf('this.rerollsLeft--;'), '차감 전에 spent 확인이 없다');
  assert.equal(occurrences(reroll, 'this.rerollsLeft--;'), 1, '리롤 횟수 차감이 한 곳이 아니다');
  assert.ok(reroll.includes('this.resetLevelUpCardMode();'), '리롤 시 normal 복귀가 없다');
  assert.ok(reroll.includes('for (const i of result.pinnedSlots) this.pinnedLevelUpSlots.add(i);'), '고정 슬롯 유지 배선이 없다');
  assert.ok(!reroll.includes('this.pinsLeft'), '리롤이 잠금 횟수를 건드리면 안 된다(고정 유지·해제만으로 소비)');
  assert.ok(reroll.includes('(pool, excludeIds, count) => this.drawLevelUpChoices(pool, excludeIds, count),'), '고정 리롤이 개수 지정 추첨을 쓰지 않는다');
  assert.ok(reroll.includes('this.cardPopup.relock();'), '리롤 후 350ms 잠금 재적용이 없다');

  // 팝업을 닫거나 전환하는 모든 경로에서 초기화
  assert.ok(methodBody(game, 'private openLevelUp(): void {').includes('this.resetLevelUpCardMode();'), 'openLevelUp 초기화가 없다');
  assert.ok(methodBody(game, 'private applyChoice(cardId: string): void {').includes('this.resetLevelUpCardMode();'), 'applyChoice 초기화가 없다');
  assert.ok(methodBody(game, 'private skipLevelUp(): void {').includes('this.resetLevelUpCardMode();'), 'skipLevelUp 초기화가 없다');
  assert.ok(methodBody(game, 'private autoPickRemainingLevelUps(): void {').includes('this.resetLevelUpCardMode();'), '자동 선택 초기화가 없다');
  assert.ok(methodBody(game, 'private openEvolutionChoice(candidates: number[]): void {').includes('this.resetLevelUpCardMode();'), '진화 선택 전환 초기화가 없다');
  assert.ok(methodBody(game, 'private openOvertimeOffer(librarianBonus: boolean): void {').includes('this.resetLevelUpCardMode();'), '연장 근무 전환 초기화가 없다');
  const resetRunFrom = code.indexOf('this.rerollsLeft = 3;');
  assert.ok(resetRunFrom >= 0, 'resetRun 의 rerollsLeft 초기화를 찾지 못했다');
  const resetRunHead = code.slice(resetRunFrom, resetRunFrom + 420);
  assert.ok(resetRunHead.includes('this.pinnedLevelUpSlots.clear();') && resetRunHead.includes('this.resetLevelUpCardMode();'),
    'resetRun 초기화가 없다');
  // 기존 호출부 유지 — 기본 3장 / count 지정은 고정 리롤 한 곳뿐
  assert.ok(code.includes('this.drawLevelUpChoices(this.levelUpPool(), []);'), '기본 3장 호출이 사라졌다');
  assert.ok(code.includes('this.drawLevelUpChoices(pool, []);'), '자동 선택 호출이 사라졌다');
  assert.equal(occurrences(code, 'this.drawLevelUpChoices(pool, excludeIds, count)'), 1, 'count 지정 호출이 한 곳이 아니다');
  // package.json 테스트 스크립트 등록
  assert.ok(pkg.scripts && typeof pkg.scripts['test:levelup-controls-pin'] === 'string', 'test:levelup-controls-pin 스크립트가 없다');
  assert.ok(pkg.scripts.test.includes('npm run test:levelup-controls-pin'), 'npm test 에 새 스위트가 연결되지 않았다');
});

/* ───────────────────────── ⑥ 모달 안내 문구 · 「선택 가능」 배지 삭제 ───────────────────────── */
test('안내 문구(#card-popup-desc) 삭제 — 마크업·갱신 코드·문구 모두 없음', () => {
  assert.ok(!html.includes('card-popup-desc'), 'index.html 에 #card-popup-desc 가 남아 있다');
  assert.ok(!game.includes('card-popup-desc'), 'GameScene 에 card-popup-desc 참조가 남아 있다');
  assert.ok(!popup.includes('card-popup-desc'), 'PopupGuard 에 card-popup-desc 참조가 남아 있다');
  assert.ok(!html.includes('원하는 카드를 눌러 선택하세요'), 'index.html 에 안내 문구가 남아 있다');
  assert.ok(!game.includes('원하는 카드를 눌러 선택하세요'), 'GameScene 에 normal 안내 문구가 남아 있다');
  assert.ok(!game.includes('잠글 카드를 눌러'), 'GameScene 에 pin 안내 문구가 남아 있다');
  assert.ok(!game.includes('제외할 카드를 누르세요'), 'GameScene 에 banish 안내 문구가 남아 있다');
  const sync = stripComments(methodBody(game, 'private syncLevelUpModeButtons(): void {'));
  assert.ok(!sync.includes('desc.textContent'), 'syncLevelUpModeButtons 가 안내 문구를 갱신한다');
  assert.ok(!sync.includes("getElementById('card-popup-desc')"), 'syncLevelUpModeButtons 가 안내 요소를 찾는다');
  // 모드 진입 시 카드 탭 가이드는 버튼 aria-label·title 이 맡는다
  assert.ok(html.includes('aria-label="잠금 모드 (남은 3회)"') && html.includes('aria-label="제외 모드 (남은 5회)"'),
    '모드 버튼 aria-label 이 사라졌다');
});

test('「선택 가능」 배지(#card-lock-badge) 삭제 — PopupGuard 는 data-locked·잠금 게이지만 · verdict-badge CSS 유지', () => {
  assert.ok(!html.includes('card-lock-badge'), 'index.html 에 #card-lock-badge 가 남아 있다');
  assert.ok(!html.includes('>잠시 후 선택<'), 'index.html 에 「잠시 후 선택」 배지 문구가 남아 있다');
  assert.ok(!html.includes('>선택 가능<'), 'index.html 에 「선택 가능」 배지 문구가 남아 있다');
  const pg = stripComments(popup);
  assert.ok(!pg.includes('card-lock-badge'), 'PopupGuard 에 card-lock-badge 참조가 남아 있다');
  assert.ok(!pg.includes('badgeEl'), 'PopupGuard 에 badgeEl 이 남아 있다');
  assert.ok(!pg.includes('선택 가능'), 'PopupGuard 에 「선택 가능」 문구가 남아 있다');
  assert.ok(!pg.includes("'잠시 후 선택'"), 'PopupGuard 에 「잠시 후 선택」 배지 문구가 남아 있다');
  // 잠금 게이지·data-locked 는 그대로
  assert.ok(pg.includes("this.barEl = document.getElementById('card-lock-bar') as HTMLElement;"), 'PopupGuard 가 잠금 게이지(#card-lock-bar)를 잃었다');
  assert.ok(pg.includes("this.cards[i].setAttribute('data-locked', locked ? 'true' : 'false');"), 'PopupGuard data-locked 갱신이 사라졌다');
  assert.ok(pg.includes('private readonly barEl: HTMLElement;'), 'PopupGuard barEl 필드가 사라졌다');
  assert.ok(html.includes('id="card-lock-bar"'), 'index.html 에 #card-lock-bar 가 없다');
  assert.equal(occurrences(html, 'card-lock-badge'), 0);
  // verdict-badge CSS 는 벤치 화면이 쓴다 — 건드리지 않는다
  assert.ok(css.includes('.verdict-badge'), 'verdict-badge CSS 가 사라졌다(벤치 화면 사용)');
  assert.ok(!css.includes('#card-lock-badge'), '옛 #card-lock-badge CSS 가 남아 있다');
  assert.ok(html.includes('id="bench-verdict"'), '벤치 화면 verdict 요소가 사라졌다');
});

/* ───────────────────────── ⑦ 합체 카드 문구 ───────────────────────── */
test('합체 카드 sub — 「Lv.8 고정 · 진화 불가」 문구 제거, f.desc 1줄만', () => {
  const pool = stripComments(methodBody(game, 'private levelUpPool(): Choice[] {'));
  assert.ok(pool.includes('sub: t(f.desc),'), '합체 카드 sub 이 f.desc 1줄이 아니다');
  assert.ok(!pool.includes('고정 · 승급 불가'), '「Lv.8 고정 · 진화 불가」 문구가 남아 있다');
  assert.ok(!game.includes("'\\nLv.' + g.weaponMaxLevel + ' 고정 · 승급 불가'"), '합체 카드 2줄 문구 조립이 남아 있다');
  assert.ok(!pool.includes('추가 승급 불가'), '「추가 진화 불가」 문구가 남아 있다');
  assert.ok(!pool.includes('두 무기의 승급은 사라집니다'), '「두 무기의 진화는 사라집니다」 문구가 남아 있다');
  // 합체 카드 태그·아이콘은 그대로
  assert.ok(pool.includes("tag: '융합',"), '합체 카드 태그가 사라졌다');
  assert.ok(pool.includes("iconId: 'fuse:' + f.weaponA + '+' + f.weaponB"), '합체 카드 아이콘이 사라졌다');
});

/* ───────────────────────── ⑧ 잠금 횟수(3회) 배선 ───────────────────────── */
test('잠금 횟수 배선 — pinsLeft(판당 3) · resetRun 리셋 · 체크포인트 pinLeft 저장/복구 · togglePinLevelUpCard 차감', () => {
  const code = stripComments(game);
  assert.ok(code.includes('private pinsLeft = LEVELUP_PIN_PER_RUN;'), 'pinsLeft 필드가 없다');
  const resetRunFrom = code.indexOf('this.rerollsLeft = 3;');
  const resetRunHead = code.slice(resetRunFrom, resetRunFrom + 420);
  assert.ok(resetRunHead.includes('this.pinsLeft = LEVELUP_PIN_PER_RUN;'), 'resetRun 이 잠금 횟수를 3회로 되돌리지 않는다');
  assert.ok(resetRunHead.indexOf('this.pinsLeft = LEVELUP_PIN_PER_RUN;') < resetRunHead.indexOf('this.banishLeft = this.cfg.game.levelUp.banishPerRun;'),
    'resetRun 의 pinsLeft 초기화가 제외·건너뛰기 초기화 앞이어야 한다');
  assert.ok(code.includes('pinLeft: this.pinsLeft,'), 'buildCheckpoint 가 pinLeft 를 저장하지 않는다');
  assert.ok(code.includes('this.pinsLeft = cp.pinLeft;'), 'applyCheckpoint 가 pinLeft 를 복구하지 않는다');
  const build = stripComments(methodBody(game, 'private buildCheckpoint(): RunCheckpoint {'));
  assert.ok(build.indexOf('skipLeft: this.skipLeft,') < build.indexOf('pinLeft: this.pinsLeft,'), 'pinLeft 위치가 banishLeft·skipLeft 옆이 아니다');
  const applyCp = stripComments(methodBody(game, 'private applyCheckpoint(cp: RunCheckpoint): void {'));
  assert.ok(applyCp.indexOf('this.skipLeft = cp.skipLeft;') < applyCp.indexOf('this.pinsLeft = cp.pinLeft;'), 'pinLeft 복구 위치가 banishLeft·skipLeft 옆이 아니다');

  // 토글 — 차감 규칙은 순수 함수(togglePinnedSlotWithCharge)에, 잠금 0회 새 고정은 토스트로 막는다
  const toggle = stripComments(methodBody(game, 'private togglePinLevelUpCard(slot: number): void {'));
  assert.ok(toggle.includes('if (!card || !this.isPinnableChoice(card)) return;'), '고정 불가 카드 가드가 없다');
  assert.ok(toggle.includes('const res = togglePinnedSlotWithCharge(this.pinnedLevelUpSlots, slot, this.currentLevelUpChoices, this.pinsLeft);'),
    '잠금 횟수 차감 토글이 togglePinnedSlotWithCharge 를 쓰지 않는다');
  assert.ok(toggle.includes('if (!res.changed) {'), '변화 없음(횟수 소진) 처리 분기가 없다');
  assert.ok(toggle.includes("showToast('잠금 횟수를 다 썼어요.');"), '잠금 횟수 소진 토스트가 없다');
  assert.ok(toggle.includes('this.pinsLeft = res.pinsLeft;'), '남은 잠금 횟수를 반영하지 않는다');
  assert.ok(toggle.includes('if (this.pinsLeft === 0 && !hasPinnedCard(this.pinnedLevelUpSlots, this.currentLevelUpChoices)) {'),
    '잠금 횟수 소진 + 고정 카드 없음 시 normal 복귀 조건이 없다');
  assert.ok(toggle.includes('this.resetLevelUpCardMode();'), '모드 복귀 호출이 없다');
  assert.ok(toggle.indexOf("showToast('잠금 횟수를 다 썼어요.')") < toggle.indexOf('this.pinsLeft = res.pinsLeft;'), '토스트가 차감보다 뒤에 있다');
  assert.ok(toggle.indexOf('this.pinsLeft = res.pinsLeft;') < toggle.indexOf('this.updateLevelUpControls();'), 'UI 갱신 전에 pinsLeft 를 반영하지 않는다');
  assert.equal(occurrences(toggle, 'showToast('), 1, '잠금 토스트는 횟수 소진 한 곳뿐이어야 한다');

  // openLevelUp 은 고정 표시만 비우고 잠금 잔여 횟수는 판 단위로 유지한다
  const openLv = stripComments(methodBody(game, 'private openLevelUp(): void {'));
  assert.ok(openLv.includes('this.pinnedLevelUpSlots.clear();'), 'openLevelUp 이 고정 표시를 비우지 않는다');
  assert.ok(!openLv.includes('this.pinsLeft'), 'openLevelUp 이 잠금 횟수를 되돌리면 안 된다(판당 3회 유지)');
  assert.ok(!code.includes('togglePinnedSlot('), '옛 무차감 togglePinnedSlot 호출이 남아 있다');
  assert.ok(!code.includes('횟수 차감 없는 자유 토글') && !code.includes('자유 토글'), '옛 「자유 토글」 주석이 남아 있다');
  assert.ok(!code.includes('(차감 없음)'), '옛 안내 문구 「(차감 없음)」이 남아 있다');
});

/* ───────────────────────── ⑨ 잠금 순수 로직 ───────────────────────── */
type Card = PinnableChoice & { name: string };
const C = (id: string, name = id): Card => ({ id, name });
const POOL: Card[] = [
  C('w:1', '우표 폭탄'), C('w:2', '우편번호 신호등'), C('w:3', '회전 우표'),
  C('p:0', '만년필'), C('p:1', '잉크병'), C('fuse:77', '접착 우편번호 결계'),
];
const pickFirst = (pool: Card[], excludeIds: readonly string[], count: number): Card[] =>
  pool.filter((c) => !excludeIds.includes(c.id)).slice(0, count);

test('잠금 횟수 — 새 고정 1회 차감(3→0) · 해제는 차감 없음 · 0회면 새 고정 불가 · 고정 카드 해제는 0회에도 가능', () => {
  assert.equal(LEVELUP_PIN_PER_RUN, 3, '판당 잠금 횟수가 3회가 아니다');
  const prev = [C('w:1'), C('fuse:77'), C('p:0')];
  const pinned = new Set<number>();
  let r = togglePinnedSlotWithCharge(pinned, 0, prev, 3);
  assert.deepEqual(r, { changed: true, pinsLeft: 2, pinned: true });
  assert.deepEqual([...pinned], [0]);
  r = togglePinnedSlotWithCharge(pinned, 1, prev, 2);
  assert.deepEqual(r, { changed: true, pinsLeft: 1, pinned: true });
  assert.deepEqual([...pinned].sort(), [0, 1]);
  // 이미 고정된 카드 탭 = 해제, 차감 없음
  r = togglePinnedSlotWithCharge(pinned, 0, prev, 1);
  assert.deepEqual(r, { changed: true, pinsLeft: 1, pinned: false });
  assert.deepEqual([...pinned], [1]);
  // 마지막 1회 소진 → 0
  r = togglePinnedSlotWithCharge(pinned, 2, prev, 1);
  assert.deepEqual(r, { changed: true, pinsLeft: 0, pinned: true });
  assert.deepEqual([...pinned].sort(), [1, 2]);
  // 0회 — 새 고정 불가(변화 없음)
  r = togglePinnedSlotWithCharge(pinned, 0, prev, 0);
  assert.deepEqual(r, { changed: false, pinsLeft: 0, pinned: false });
  assert.deepEqual([...pinned].sort(), [1, 2], '0회인데 미고정 카드가 고정됐다');
  // 0회여도 이미 고정된 카드는 해제 가능(차감 없음)
  r = togglePinnedSlotWithCharge(pinned, 1, prev, 0);
  assert.deepEqual(r, { changed: true, pinsLeft: 0, pinned: false });
  assert.deepEqual([...pinned], [2]);
  // 고정 불가 카드(회복·진화)·없는 슬롯은 변화 없음 · 횟수 불변
  const heal = [C('heal'), C('evo:2'), C('w:1')];
  assert.deepEqual(togglePinnedSlotWithCharge(pinned, 0, heal, 2), { changed: false, pinsLeft: 2, pinned: false });
  assert.deepEqual(togglePinnedSlotWithCharge(pinned, 1, heal, 2), { changed: false, pinsLeft: 2, pinned: false });
  assert.deepEqual(togglePinnedSlotWithCharge(pinned, 5, prev, 2), { changed: false, pinsLeft: 2, pinned: false });
  assert.equal(pinned.has(2), true, '고정 불가 카드 토글이 다른 슬롯을 건드렸다');
  // hasPinnedCard — 유효한 고정 가능 슬롯만 센다
  assert.equal(hasPinnedCard(pinned, prev), true);
  assert.equal(hasPinnedCard(new Set<number>(), prev), false);
  assert.equal(hasPinnedCard(new Set<number>([0]), heal), false);
  assert.equal(hasPinnedCard(new Set<number>([2]), heal), true);
  assert.equal(hasPinnedCard(new Set<number>([9]), prev), false);
  assert.equal(isPinnableCardId('w:3'), true);
  assert.equal(isPinnableCardId('p:0'), true);
  assert.equal(isPinnableCardId('fuse:77'), true);
  assert.equal(isPinnableCardId('heal'), false);
  assert.equal(isPinnableCardId('evo:2'), false);
});

test('1장 고정 후 리롤 — 고정 카드 유지·나머지 교체·횟수 1 차감·후보에서 고정 카드 제외', () => {
  const prev = [C('w:1'), C('fuse:77'), C('p:0')];
  const pinned = new Set<number>([0]);
  let drawArgs: { poolIds: string[]; excludeIds: string[]; count: number } | null = null;
  const res = rerollPinnedChoices(prev, pinned, POOL, (pool, excludeIds, count) => {
    drawArgs = { poolIds: pool.map((c) => c.id), excludeIds: [...excludeIds], count };
    return pickFirst(pool, excludeIds, count);
  }, () => C('heal'));
  assert.equal(res.spent, true, '리롤 횟수가 차감되지 않았다');
  assert.equal(res.next[0], prev[0], '고정 카드(slot 0)가 유지되지 않았다');
  assert.deepEqual(res.pinnedSlots, [0]);
  assert.notEqual(res.next[1].id, 'fuse:77', '미고정 슬롯 1이 교체되지 않았다');
  assert.notEqual(res.next[2].id, 'p:0', '미고정 슬롯 2가 교체되지 않았다');
  assert.deepEqual(drawArgs, { poolIds: ['w:2', 'w:3', 'p:0', 'p:1', 'fuse:77'], excludeIds: ['fuse:77', 'p:0'], count: 2 });
  assert.ok(!res.next.some((c, i) => i !== 0 && c.id === 'w:1'), '고정 카드가 다른 슬롯에 중복 등장했다');
  assert.equal(new Set(res.next.map((c) => c.id)).size, 3, '리롤 결과에 중복 카드가 있다');
});

test('2장 고정 후 리롤 — 고정 2장 유지·남은 1슬롯만 교체', () => {
  const prev = [C('w:1'), C('fuse:77'), C('p:0')];
  const pinned = new Set<number>([0, 2]);
  const res = rerollPinnedChoices(prev, pinned, POOL, (pool, excludeIds, count) => {
    assert.deepEqual(excludeIds, ['fuse:77']);
    assert.equal(count, 1);
    return pickFirst(pool, excludeIds, count);
  }, () => C('heal'));
  assert.equal(res.spent, true);
  assert.equal(res.next[0], prev[0]);
  assert.equal(res.next[2], prev[2]);
  assert.notEqual(res.next[1].id, 'fuse:77');
  assert.deepEqual(res.pinnedSlots, [0, 2]);
});

test('전원 고정 — 리롤 비활성(차감 없음), 다음(card) 아무것도 안 바뀜', () => {
  const prev = [C('w:1'), C('fuse:77'), C('p:0')];
  const pinned = new Set<number>([0, 1, 2]);
  assert.equal(allShownPinned(pinned, prev, true), true, '전원 고정 판정이 아니다');
  assert.equal(allShownPinned(pinned, prev, false), false, '선택창이 닫혔는데 전원 고정으로 판정됐다');
  let drawCalled = false;
  const res = rerollPinnedChoices(prev, pinned, POOL, () => { drawCalled = true; return []; }, () => C('heal'));
  assert.equal(res.spent, false, '전원 고정인데 차감됐다');
  assert.equal(drawCalled, false, '전원 고정인데 추첨이 일어났다');
  assert.deepEqual(res.next.map((c) => c.id), ['w:1', 'fuse:77', 'p:0']);
  pinned.delete(1);
  assert.equal(allShownPinned(pinned, prev, true), false);
  const res2 = rerollPinnedChoices(prev, pinned, POOL, pickFirst, () => C('heal'));
  assert.equal(res2.spent, true);
  assert.deepEqual(res2.pinnedSlots, [0, 2]);
});

test('리롤 후에도 고정 유지·해제 가능 — 고정 유지 카드는 그대로, 해제는 잠금 횟수 차감 없음', () => {
  const prev = [C('w:1'), C('fuse:77'), C('p:0')];
  const pinned = new Set<number>([0]);
  const res = rerollPinnedChoices(prev, pinned, POOL, pickFirst, () => C('heal'));
  pinned.clear();
  for (const i of res.pinnedSlots) pinned.add(i);
  assert.deepEqual([...pinned], [0], '리롤 후 고정 상태가 유지되지 않았다');
  assert.equal(res.next[0].id, 'w:1');
  const unpinned = togglePinnedSlotWithCharge(pinned, 0, res.next, 2);
  assert.deepEqual(unpinned, { changed: true, pinsLeft: 2, pinned: false });
  assert.deepEqual([...pinned], []);
  assert.equal(allShownPinned(pinned, res.next, true), false);
  const res2 = rerollPinnedChoices(res.next, pinned, POOL, pickFirst, () => C('heal'));
  assert.equal(res2.spent, true);
  assert.deepEqual(res2.pinnedSlots, []);
  assert.notEqual(res2.next[0].id, res.next[0].id, '해제한 카드가 그대로 남았다');
  // 새 고정은 1회 차감, 다시 해제는 차감 없음
  const pin1 = togglePinnedSlotWithCharge(pinned, 1, res2.next, 2);
  assert.deepEqual(pin1, { changed: true, pinsLeft: 1, pinned: true });
  const pin2 = togglePinnedSlotWithCharge(pinned, 1, res2.next, pin1.pinsLeft);
  assert.deepEqual(pin2, { changed: true, pinsLeft: 1, pinned: false });
  assert.deepEqual([...pinned], []);
});

test('후보가 모자라면 회복 폴백으로 채우고, 고정 불가 카드(회복)가 있던 슬롯은 미고정으로 다시 뽑는다', () => {
  const prev = [C('w:1'), C('heal'), C('p:0')];
  const pinned = new Set<number>([0, 1]);
  const plan = planPinnedReroll(pinned, prev);
  assert.deepEqual(plan.pinnedSlots, [0], '회복 카드 슬롯이 고정 유지됐다');
  assert.deepEqual(plan.pinnedIds, ['w:1']);
  assert.deepEqual(plan.prevUnpinnedIds, ['heal', 'p:0']);
  assert.equal(plan.unpinnedCount, 2);
  let n = 0;
  const res = rerollPinnedChoices(prev, pinned, [C('w:1')], () => {
    n++;
    return [C('w:9')];
  }, () => C('heal'));
  assert.equal(n, 1);
  assert.equal(res.spent, true);
  assert.equal(res.next[0].id, 'w:1', '고정 카드가 유지되지 않았다');
  assert.equal(res.next[1].id, 'w:9');
  assert.equal(res.next[2].id, 'heal', '모자란 슬롯이 회복 폴백으로 채워지지 않았다');
  assert.deepEqual(res.pinnedSlots, [0]);
});
