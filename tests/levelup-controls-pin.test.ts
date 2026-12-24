/**
 * tests/levelup-controls-pin.test.ts — 레벨업 카드 UI 개편: 하단 [잠금]·[제외] 모드 토글 · 카드 오른쪽 도감 아이콘 하나 · 합체 문구 제거 (2026-12-24).
 *
 * ① 카드 오른쪽 영역 단순화 — 모든 카드(무기·합체·보조 장비)에 .card-codex-btn 44×44 책 아이콘 하나만.
 *    카드 안의 .card-pin-btn / .card-banish-btn 버튼은 제거(HTML·CSS·바인딩·동기화 모두), 머리글 오른쪽 여백 40px.
 * ② 고정된 카드 상태는 버튼이 아닌 시각 표시만 — .is-pinned 황동 테두리 + .card-pin-mark(span, aria-hidden, pointer-events: none).
 * ③ 하단 [잠금] · [제외 N] 모드 토글 2열 행 (#card-mode-row) — #card-banish-state 자리를 대체해 .card-tools 바로 위(2×2 배치).
 *    [잠금]: 16px 압정 SVG + 「잠금」 (숫자 배지 없음). [제외 N]: 16px 차단 SVG + 「제외」 + 알약 배지 N, 0회 disabled.
 * ④ 상호배타 모드('normal' | 'pin' | 'banish') — 토글·모드 안내 1줄·카드 탭 동작(고정 자유 토글 / 1회 제외 후 normal 자동 복귀)
 *    · 불가 카드 흐림 · 도감 아이콘은 어느 모드에서나 stopPropagation · 초기화 배선(openLevelUp·reroll·skip·autoPick·applyChoice·
 *      openEvolutionChoice·openOvertimeOffer·resetRun). PopupGuard.interceptCardTap 으로 카드 선택 대신 모드 동작을 가로챈다.
 * ⑤ 리롤 불변조건: 고정 슬롯 유지·미고정 슬롯 재추첨·전원 고정 시 다시 뽑기 비활성 · LevelUpPin.ts 순수 로직은 그대로.
 * ⑥ 합체 카드 「Lv.8 고정 · 진화 불가」 문구 제거 — levelUpPool 합체 카드 sub 은 f.desc 1줄.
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
  isPinnableCardId,
  planPinnedReroll,
  rerollPinnedChoices,
  togglePinnedSlot,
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

/* ───────────────────────── ① 조합표 요약 ───────────────────────── */
test('「진화·합체 조합표」 요약 — 건수·짝 문구 없이 진화·합체 조합표 고정, 내부 목록·강조는 그대로', () => {
  const body = stripComments(methodBody(game, 'private renderLevelUpRecipes(): void {'));
  assert.ok(body.includes("summary.textContent = '진화·합체 조합표';"), '요약 문구가 고정 문구가 아니다');
  assert.ok(!body.includes("'건 · 현재 카드 중 짝 '"), '건수/짝 문구가 남아 있다');
  assert.ok(!body.includes("+ totalCount + '건"), '건수 문구가 남아 있다');
  assert.ok(!body.includes('matchCount'), 'matchCount 계산이 남아 있다');
  assert.ok(body.includes("row.className = 'lr-row' + (isMatch ? ' is-match' : '');"), '매칭 행 강조가 사라졌다');
  assert.ok(body.includes("badge.className = 'lr-tag' + (hasPassive ? ' is-ready' : '');"), '진화 태그 강조가 사라졌다');
  assert.ok(body.includes('body.replaceChildren(...allRows);'), '조합표 목록이 그려지지 않는다');
  assert.ok(body.includes("if (totalCount === 0) {"), '조합표 숨김(0건) 규칙이 사라졌다');
  assert.ok(html.includes('<summary id="levelup-recipe-summary" class="levelup-recipe-summary">진화·합체 조합표 보기</summary>'));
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
    assert.ok(b.includes(`<span class="card-tool-label">${label}</span>`), `#${id} 짧은 라벨이 없다`);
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

/* ───────────────────────── ④ 하단 [잠금] · [제외 N] 모드 토글 ───────────────────────── */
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

test('[잠금] 버튼 — 16px 압정 SVG + 「잠금」 라벨 · 숫자 배지 없음 · aria-pressed=false · aria-label·title', () => {
  const b = buttonById('btn-mode-pin');
  assert.ok(b.includes('aria-pressed="false"'), '#btn-mode-pin aria-pressed 초기값이 다르다');
  assert.ok(/aria-label="[^"]+"/.test(b), '#btn-mode-pin aria-label 이 없다');
  assert.ok(/title="[^"]+"/.test(b), '#btn-mode-pin title 이 없다');
  assert.ok(b.includes('<svg class="card-mode-ico"'), '#btn-mode-pin 에 인라인 SVG 아이콘이 없다');
  assert.ok(b.includes('aria-hidden="true"'), '#btn-mode-pin 아이콘이 aria-hidden 이 아니다');
  assert.ok(b.includes('<span class="card-mode-label">잠금</span>'), '#btn-mode-pin 라벨이 「잠금」이 아니다');
  assert.ok(!b.includes('action-count-badge'), '#btn-mode-pin 에 숫자 배지가 있으면 안 된다(무제한 자유 토글)');
  assert.equal(textOutsideTags(b), '잠금', '#btn-mode-pin 보이는 글자가 「잠금」이 아니다');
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
  assert.ok(b.includes('<span class="card-mode-label">제외</span>'), '#btn-mode-banish 라벨이 「제외」가 아니다');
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
  assert.ok(css.includes('#btn-mode-banish.is-active {'), '제외 모드 활성 강조가 없다');
  const banActive = css.slice(css.indexOf('#btn-mode-banish.is-active {'), css.indexOf('#btn-mode-banish.is-active {') + 240);
  assert.ok(banActive.includes('border-color: var(--red);'), '제외 모드 활성 테두리가 인주 빨강이 아니다');
  assert.ok(css.includes('.card-mode-btn:disabled { opacity: 0.5; cursor: not-allowed; }'), '0회 disabled 규칙이 없다');
  assert.ok(css.includes('.card-mode-btn.hidden { display: none; }'), '숨김 규칙이 없다');
  const blocked = css.slice(css.indexOf('.card-cell.is-mode-blocked .card-btn {'), css.indexOf('.card-cell.is-mode-blocked .card-btn {') + 140);
  assert.ok(blocked.includes('opacity: 0.4;'), '불가 카드 흐림 규칙이 없다');
  assert.ok(blocked.includes('cursor: not-allowed;'), '불가 카드 커서 규칙이 없다');
  assert.ok(css.includes('.card-mode-btn .action-count-badge {'), '제외 배지 알약 규칙이 없다');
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

test('모드 안내 1줄 · 모드 행 표시/숨김 · [제외] 0회 disabled · 불가 카드 흐림 동기화 (syncLevelUpModeButtons)', () => {
  const sync = stripComments(methodBody(game, 'private syncLevelUpModeButtons(): void {'));
  assert.ok(sync.includes("? '잠글 카드를 눌러 고정·해제하세요 (차감 없음)'"), 'pin 모드 안내 문구가 다르다');
  assert.ok(sync.includes("? '제외할 카드를 누르세요 (남은 ' + this.banishLeft + '회)'"), 'banish 모드 안내 문구가 다르다');
  assert.ok(sync.includes(": '원하는 카드를 눌러 선택하세요.'"), 'normal 모드 기본 안내 문구가 다르다');
  assert.ok(sync.includes("const desc = document.getElementById('card-popup-desc');"), '모달 상단 안내 요소(#card-popup-desc)를 쓰지 않는다');
  assert.ok(sync.includes("pinBtn.classList.toggle('hidden', !pinAvailable);"), '[잠금] 숨김 규칙이 없다');
  assert.ok(sync.includes("banishBtn.classList.toggle('hidden', !banishAvailable);"), '[제외] 숨김 규칙이 없다');
  assert.ok(sync.includes("if (row) row.classList.toggle('hidden', !(active && (pinAvailable || banishAvailable)));"),
    '모드 행 표시·숨김 규칙이 없다');
  assert.ok(sync.includes("pinBtn.setAttribute('aria-pressed', on ? 'true' : 'false');"), '[잠금] aria-pressed 갱신이 없다');
  assert.ok(sync.includes("banishBtn.setAttribute('aria-pressed', on ? 'true' : 'false');"), '[제외] aria-pressed 갱신이 없다');
  assert.ok(sync.includes("banishBtn.setAttribute('aria-label', '제외 모드 (남은 ' + this.banishLeft + '회)');"), '[제외] aria-label 갱신이 없다');
  assert.ok(sync.includes('this.setActionCountBadge(banishBtn, this.banishLeft);'), '[제외] 숫자 배지 갱신이 없다');
  assert.ok(sync.includes('banishBtn.disabled = this.banishLeft <= 0;'), '[제외] 0회 disabled 규칙이 없다');
  assert.ok(sync.includes("modal.classList.toggle('card-mode-pin', active && this.levelUpCardMode === 'pin');"), 'pin 모드 표시 클래스가 없다');
  assert.ok(sync.includes("modal.classList.toggle('card-mode-banish', active && this.levelUpCardMode === 'banish');"), 'banish 모드 표시 클래스가 없다');
  assert.ok(sync.includes("cell.classList.toggle('is-mode-target', visible && this.levelUpCardMode !== 'normal' && targetable);"),
    '모드 대상 카드 표시가 없다');
  assert.ok(sync.includes("cell.classList.toggle('is-mode-blocked', visible && this.levelUpCardMode !== 'normal' && !targetable);"),
    '모드 불가 카드 흐림이 없다');
  assert.ok(sync.includes('if (!active) this.levelUpCardMode = \'normal\';'), '팝업이 아니면 normal 로 되돌리지 않는다');

  const avail = stripComments(methodBody(game, "private levelUpModeAvailable(mode: 'pin' | 'banish'): boolean {"));
  assert.ok(avail.includes('if (!this.levelUpPopupOpen) return false;'), '레벨업 팝업이 아니면 모드를 켤 수 없어야 한다');
  assert.ok(avail.includes('if (mode === \'pin\') return cards.some((c) => this.isPinnableChoice(c));'),
    '핀 불가 카드만 있으면 [잠금] 이 숨겨져야 한다');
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
  const resetRunHead = code.slice(resetRunFrom, resetRunFrom + 300);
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

/* ───────────────────────── ⑥ 합체 카드 문구 ───────────────────────── */
test('합체 카드 sub — 「Lv.8 고정 · 진화 불가」 문구 제거, f.desc 1줄만', () => {
  const pool = stripComments(methodBody(game, 'private levelUpPool(): Choice[] {'));
  assert.ok(pool.includes('sub: f.desc,'), '합체 카드 sub 이 f.desc 1줄이 아니다');
  assert.ok(!pool.includes('고정 · 진화 불가'), '「Lv.8 고정 · 진화 불가」 문구가 남아 있다');
  assert.ok(!game.includes("'\\nLv.' + g.weaponMaxLevel + ' 고정 · 진화 불가'"), '합체 카드 2줄 문구 조립이 남아 있다');
  assert.ok(!pool.includes('추가 진화 불가'), '「추가 진화 불가」 문구가 남아 있다');
  assert.ok(!pool.includes('두 무기의 진화는 사라집니다'), '「두 무기의 진화는 사라집니다」 문구가 남아 있다');
  // 합체 카드 태그·아이콘은 그대로
  assert.ok(pool.includes("tag: '합체',"), '합체 카드 태그가 사라졌다');
  assert.ok(pool.includes("iconId: 'fuse:' + f.weaponA + '+' + f.weaponB"), '합체 카드 아이콘이 사라졌다');
});

/* ───────────────────────── ⑦ 고정 기능(순수 로직 · 기존 유지) ───────────────────────── */
type Card = PinnableChoice & { name: string };
const C = (id: string, name = id): Card => ({ id, name });
const POOL: Card[] = [
  C('w:1', '우표 폭탄'), C('w:2', '우편번호 신호등'), C('w:3', '회전 우표'),
  C('p:0', '만년필'), C('p:1', '잉크병'), C('fuse:77', '접착 우편번호 결계'),
];
const pickFirst = (pool: Card[], excludeIds: readonly string[], count: number): Card[] =>
  pool.filter((c) => !excludeIds.includes(c.id)).slice(0, count);

test('고정 토글 — 잠금 → 해제 → 재잠금이 횟수 차감 없이 몇 번이고 가능 (자유 토글)', () => {
  const prev = [C('w:1'), C('fuse:77'), C('p:0')];
  const pinned = new Set<number>();
  assert.equal(togglePinnedSlot(pinned, 0, prev), true);
  assert.deepEqual([...pinned], [0]);
  assert.equal(allShownPinned(pinned, prev, true), false);
  assert.equal(togglePinnedSlot(pinned, 0, prev), true);
  assert.deepEqual([...pinned], []);
  for (let i = 0; i < 5; i++) {
    assert.equal(togglePinnedSlot(pinned, 0, prev), true);
    assert.equal(pinned.has(0), i % 2 === 0);
  }
  assert.equal(pinned.has(0), true);
  assert.equal(togglePinnedSlot(pinned, 2, prev), true);
  assert.deepEqual([...pinned].sort(), [0, 2]);
  assert.equal(togglePinnedSlot(pinned, 2, prev), true);
  assert.deepEqual([...pinned], [0]);
  const heal = [C('heal'), C('evo:2'), C('w:1')];
  assert.equal(togglePinnedSlot(pinned, 0, heal), false);
  assert.equal(togglePinnedSlot(pinned, 1, heal), false);
  assert.equal(pinned.has(0), true, '고정 불가 카드 토글이 다른 슬롯을 건드렸다');
  assert.equal(togglePinnedSlot(pinned, 5, prev), false, '없는 슬롯이 토글됐다');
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

test('리롤 후에도 고정 유지·해제 가능 — 리롤 결과의 고정 슬롯을 새로 적용하면 그 카드는 그대로, 해제는 언제든 자유', () => {
  const prev = [C('w:1'), C('fuse:77'), C('p:0')];
  const pinned = new Set<number>([0]);
  const res = rerollPinnedChoices(prev, pinned, POOL, pickFirst, () => C('heal'));
  pinned.clear();
  for (const i of res.pinnedSlots) pinned.add(i);
  assert.deepEqual([...pinned], [0], '리롤 후 고정 상태가 유지되지 않았다');
  assert.equal(res.next[0].id, 'w:1');
  assert.equal(togglePinnedSlot(pinned, 0, res.next), true);
  assert.deepEqual([...pinned], []);
  assert.equal(allShownPinned(pinned, res.next, true), false);
  const res2 = rerollPinnedChoices(res.next, pinned, POOL, pickFirst, () => C('heal'));
  assert.equal(res2.spent, true);
  assert.deepEqual(res2.pinnedSlots, []);
  assert.notEqual(res2.next[0].id, res.next[0].id, '해제한 카드가 그대로 남았다');
  assert.equal(togglePinnedSlot(pinned, 1, res2.next), true);
  assert.equal(togglePinnedSlot(pinned, 1, res2.next), true);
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
