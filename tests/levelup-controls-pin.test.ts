/**
 * tests/levelup-controls-pin.test.ts — 레벨업 조합표 요약 정리 · 액션 버튼/배지 · 카드 고정(핀) 회귀 검사 (2026-12-24).
 *
 * ① 「진화·합체 조합표」 요약 — 건수/짝 문구 없이 '진화·합체 조합표' 고정 (내부 펼침 목록·is-match 강조는 유지).
 * ② 「다시 뽑기」·「건너뛰기」 — 2열 컴팩트 아이콘 버튼(인라인 SVG 16px + 짧은 라벨 + 숫자 배지 .action-count-badge),
 *    '(남은 N회)' 괄호 문구 제거, aria-label "다시 뽑기 (남은 N회)"/"건너뛰기 (남은 N회)" 유지, disabled 규칙 유지.
 *    #card-banish-state 도 아이콘 + 「제외」 + 숫자 배지로 간결하게.
 * ③ 카드 고정(핀) — .card-pin-btn(압정 SVG 44×44 · aria-pressed · aria-label "<이름> 고정/고정 해제" · title 고정/고정 해제),
 *    무기(w:)·합체(fuse:)·보조 장비(p:) 카드만, 회복(heal)·진화 선택(evo:) 숨김, .is-pinned 카드 테두리 강조.
 *    횟수 제한·차감 없는 자유 토글(잠금 ↔ 잠금 해제) — 리롤 후에도 해제 가능.
 *    리롤: 고정 카드 유지 · 나머지 교체(횟수 1 차감), 전원 고정이면 비활성·차감 없음, 제외/선택/스킵/리셋/진화 전환 시 초기화.
 * ④ 레이아웃 CSS — 모바일 우상단 [고정][도감][제외] 3버튼 가로(머리 여백 130px · 합체는 [고정][도감] 86px),
 *    데스크톱 오른쪽 44px 기둥 가운데(머리 여백 44px · 최소 높이 150px) — 겹침 0을 Playwright 실측과 함께 확인한다.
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
  // 내부 펼침 목록·매칭 강조는 그대로
  assert.ok(body.includes("row.className = 'lr-row' + (isMatch ? ' is-match' : '');"), '매칭 행 강조가 사라졌다');
  assert.ok(body.includes("badge.className = 'lr-tag' + (hasPassive ? ' is-ready' : '');"), '진화 태그 강조가 사라졌다');
  assert.ok(body.includes('body.replaceChildren(...allRows);'), '조합표 목록이 그려지지 않는다');
  assert.ok(body.includes("if (totalCount === 0) {"), '조합표 숨김(0건) 규칙이 사라졌다');
  // HTML 기본 요약 문구 유지
  assert.ok(html.includes('<summary id="levelup-recipe-summary" class="levelup-recipe-summary">진화·합체 조합표 보기</summary>'));
});

/* ───────────────────────── ② 액션 버튼 + 배지 ───────────────────────── */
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
  // 건너뛰기 보상 안내 title 은 GameScene 이 그대로 채운다
  const ctrl = stripComments(methodBody(game, 'private updateLevelUpControls(): void {'));
  assert.ok(ctrl.includes("skip.title = '레벨업 1회를 건너뜁니다 — 기념 우표 +' + lv.skipStampReward"), '건너뛰기 보상 title 이 사라졌다');
  assert.ok(ctrl.includes('+ \' · 체력 +\' + lv.skipHealAmount;'), '건너뛰기 체력 안내가 사라졌다');
  // aria-label 은 계속 "다시 뽑기/건너뛰기 (남은 N회)" — 스크린리더용
  assert.ok(ctrl.includes("reroll.setAttribute('aria-label', '다시 뽑기 (남은 ' + this.rerollsLeft + '회)');"), '다시 뽑기 aria-label 갱신이 없다');
  assert.ok(ctrl.includes("skip.setAttribute('aria-label', '건너뛰기 (남은 ' + this.skipLeft + '회)');"), '건너뛰기 aria-label 갱신이 없다');
  // textContent 로 버튼을 통째로 덮어쓰지 않는다 (아이콘·배지가 사라지지 않게)
  assert.ok(!game.includes("reroll.textContent = '다시 뽑기"), '다시 뽑기 버튼 textContent 덮어쓰기가 남아 있다');
  assert.ok(!game.includes("skip.textContent = '건너뛰기"), '건너뛰기 버튼 textContent 덮어쓰기가 남아 있다');
  assert.ok(ctrl.includes('this.setActionCountBadge(reroll, this.rerollsLeft);'), '다시 뽑기 배지 갱신이 없다');
  assert.ok(ctrl.includes('this.setActionCountBadge(skip, this.skipLeft);'), '건너뛰기 배지 갱신이 없다');
  // disabled 규칙 유지 + 모두 고정이면 다시 뽑기 비활성
  assert.ok(ctrl.includes('reroll.disabled = this.rerollsLeft <= 0 || allPinned;'), '다시 뽑기 disabled 규칙이 다르다');
  assert.ok(ctrl.includes("reroll.title = this.rerollsLeft <= 0 ? '다시 뽑기 횟수를 다 썼어요'"), '다시 뽑기 0회 title 이 없다');
  assert.ok(ctrl.includes(": allPinned ? '모든 카드가 고정되어 있어요' : '카드를 다시 뽑습니다';"), '모두 고정 title 이 없다');
  assert.ok(ctrl.includes('skip.disabled = this.skipLeft <= 0;'), '건너뛰기 disabled 규칙이 다르다');
});

test('카드 제외 남은 횟수(#card-banish-state) — 차단 아이콘 + 「제외」 + 숫자 배지, hidden·0회 규칙 유지', () => {
  const pAt = html.indexOf('id="card-banish-state"');
  const p = html.slice(html.lastIndexOf('<p', pAt), html.indexOf('</p>', pAt) + 4);
  assert.ok(p.includes('<svg class="banish-state-ico"'), '제외 상태 아이콘이 없다');
  assert.ok(p.includes('<span class="banish-state-label">제외</span>'), '「제외」 라벨이 없다');
  assert.ok(p.includes('<span class="action-count-badge">5</span>'), '제외 횟수 배지가 없다');
  assert.ok(!textOutsideTags(p).includes('카드 제외 남은 5회'), '긴 문구가 그대로 남아 있다');
  assert.ok(p.includes('aria-label="카드 제외 남은 5회"'), '스크린리더용 aria-label 이 없다');
  assert.ok(!EMOJI.test(p), '제외 상태에 이모지가 있다');
  const ctrl = stripComments(methodBody(game, 'private updateLevelUpControls(): void {'));
  assert.ok(ctrl.includes("state.classList.toggle('hidden', !this.levelUpPopupOpen);"), '숨김 규칙이 사라졌다');
  assert.ok(ctrl.includes('this.setActionCountBadge(state, this.banishLeft);'), '제외 횟수 배지 갱신이 없다');
  assert.ok(ctrl.includes("state.setAttribute('aria-label', '카드 제외 남은 ' + this.banishLeft + '회');"), '제외 aria-label 갱신이 없다');
  assert.ok(ctrl.includes("state.classList.toggle('is-empty', this.banishLeft <= 0);"), '0회 표시 규칙이 없다');
  assert.ok(!game.includes("state.textContent = '카드 제외 남은"), '제외 상태 textContent 덮어쓰기가 남아 있다');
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
  // 다중 레벨업 자동 선택 버튼은 그대로 남는다
  assert.ok(html.includes('id="btn-card-auto-all"'), '자동 선택 버튼이 사라졌다');
});

/* ───────────────────────── ③ 카드 고정(핀) UI ───────────────────────── */
test('index.html — 카드 3칸 고정 버튼(.card-pin-btn, data-pin-slot 0~2 · 압정 SVG · title/aria-label/aria-pressed)', () => {
  assert.equal(occurrences(html, 'class="card-pin-btn hidden"'), 3, '카드 3칸의 고정 버튼이 아니다');
  for (const slot of [0, 1, 2]) {
    const at = html.indexOf(`data-pin-slot="${slot}"`);
    assert.ok(at >= 0, '고정 버튼 슬롯 ' + slot + ' 이 없다');
    const from = html.lastIndexOf('<button', at);
    const b = html.slice(from, html.indexOf('</button>', at));
    assert.ok(b.includes('title="고정"'), '고정 버튼 ' + slot + ' title 이 다르다');
    assert.ok(b.includes('aria-label="고정"'), '고정 버튼 ' + slot + ' aria-label 이 다르다');
    assert.ok(b.includes('aria-pressed="false"'), '고정 버튼 ' + slot + ' aria-pressed 초기값이 다르다');
    assert.ok(b.includes('<svg viewBox="0 0 24 24"'), '고정 버튼 ' + slot + ' 에 인라인 SVG 가 없다');
    assert.ok(b.includes('aria-hidden="true"'), '고정 아이콘이 aria-hidden 이 아니다');
    assert.ok(!EMOJI.test(b), '고정 버튼 ' + slot + ' 에 이모지가 있다');
    assert.equal(textOutsideTags(b), '', '고정 버튼 ' + slot + ' 에 글자가 남아 있다');
  }
  // 카드 <button> 바깥 형제다 (중첩 버튼 아님)
  const cell = html.slice(html.indexOf('<div class="card-cell">'), html.indexOf('data-pin-slot="1"'));
  const cardBtnEnd = cell.indexOf('</button>');
  assert.ok(cardBtnEnd > 0 && cell.indexOf('card-pin-btn') > cardBtnEnd, '고정 버튼이 카드 <button> 안에 중첩됐다');
});

test('고정 버튼 바인딩 — stopPropagation → togglePinLevelUpCard(slot), 카드 선택과 겹치지 않음', () => {
  const code = stripComments(game);
  assert.ok(code.includes("for (const btn of document.querySelectorAll<HTMLButtonElement>('#card-list .card-pin-btn')) {"), '고정 버튼 바인딩이 없다');
  assert.ok(code.includes('e.stopPropagation();\n        this.togglePinLevelUpCard(Number(btn.dataset.pinSlot));'), '고정 버튼 클릭이 stopPropagation 으로 카드 선택과 분리되지 않는다');
  const sync = stripComments(methodBody(game, 'private syncPinButtons(): void {'));
  assert.ok(sync.includes("const usable = this.levelUpPopupOpen && !!card && this.isPinnableChoice(card);"), '고정 버튼 표시 조건이 다르다');
  assert.ok(sync.includes("btn.classList.toggle('hidden', !usable);"), '고정 버튼 숨김 토글이 없다');
  assert.ok(sync.includes("btn.classList.toggle('is-pinned', pinned);"), '고정 버튼 채움 토글이 없다');
  assert.ok(sync.includes("btn.setAttribute('aria-pressed', pinned ? 'true' : 'false');"), 'aria-pressed 갱신이 없다');
  assert.ok(sync.includes("btn.setAttribute('aria-label', usable && card ? card.name + (pinned ? ' 고정 해제' : ' 고정') : '고정');"), 'aria-label 이 "<이름> 고정/고정 해제" 가 아니다');
  assert.ok(sync.includes("btn.title = pinned ? '고정 해제' : '고정';"), 'title 이 고정/고정 해제 로 바뀌지 않는다');
  assert.ok(sync.includes("if (cell) cell.classList.toggle('is-pinned', pinned);"), '카드 테두리 강조(.is-pinned)가 없다');
  const ctrl = stripComments(methodBody(game, 'private updateLevelUpControls(): void {'));
  assert.ok(ctrl.includes('this.syncBanishButtons();\n    this.syncCodexButtons();\n    this.syncPinButtons();'), 'updateLevelUpControls 가 고정 버튼을 동기화하지 않는다');
  // 고정 가능 대상 — 무기·합체·보조 장비만 (회복·진화 선택 카드 없음)
  assert.equal(isPinnableCardId('w:3'), true);
  assert.equal(isPinnableCardId('p:0'), true);
  assert.equal(isPinnableCardId('fuse:77'), true);
  assert.equal(isPinnableCardId('heal'), false);
  assert.equal(isPinnableCardId('evo:2'), false);
});

test('고정 버튼 CSS — 44×44 · 테두리/배경 없는 압정 아이콘 · 고정 시 인주 빨강 채움 · 카드 테두리 황동 강조', () => {
  const pin = css.slice(css.indexOf('.card-pin-btn {'), css.indexOf('.card-pin-btn {') + 620);
  assert.ok(pin.includes('position: absolute;'), '고정 버튼이 카드 위 절대 배치가 아니다');
  assert.ok(pin.includes('width: 44px;') && pin.includes('height: 44px;') && pin.includes('min-width: 44px;') && pin.includes('min-height: 44px;'), '고정 버튼이 44×44 가 아니다');
  assert.ok(pin.includes('background-color: transparent;') && pin.includes('border: 0;'), '고정 버튼이 테두리/배경 없는 심플 아이콘이 아니다');
  assert.ok(pin.includes('transform: translateY(-50%);'), '데스크톱 고정 버튼이 오른쪽 기둥 가운데 배치가 아니다');
  assert.ok(css.includes('.card-pin-btn svg {') && css.includes('stroke-width: 1.7;'), '고정 아이콘 선 스타일이 없다');
  assert.ok(css.includes('.card-pin-btn.is-pinned { color: var(--red); }'), '고정 시 인주 빨강 색이 없다');
  assert.ok(css.includes('.card-pin-btn.is-pinned svg { fill: rgba(176, 47, 30, 0.22); }'), '고정 시 압정 머리 채움이 없다');
  assert.ok(css.includes('.card-cell.is-pinned .card-btn {'), '고정 카드 테두리 강조가 없다');
  assert.ok(css.includes('border-color: var(--brass);'), '고정 카드 테두리 색이 황동이 아니다');
  assert.ok(css.includes('.card-cell:has(.card-pin-btn:not(.hidden)) .card-head { padding-right: 40px; }'), '데스크톱 머리글 오른쪽 여백이 없다');
  assert.ok(css.includes('#card-popup-modal .card-cell { min-height: 150px; }'), '데스크톱 카드 최소 높이(3버튼 겹침 방지)가 없다');
});

test('모바일(≤540px) 배치 CSS — 우상단 [고정][도감][제외] 가로 44px×3, 머리 여백 130px · 합체(제외 없음)는 [고정][도감] 86px', () => {
  const idx = css.indexOf('@media (max-width: 540px) {\n  #card-popup-modal .card-pin-btn');
  assert.ok(idx > 0, '모바일 고정 버튼 미디어 블록이 없다');
  const media = css.slice(idx);
  assert.ok(media.includes('#card-popup-modal .card-pin-btn { top: 5px; transform: none; right: 93px; }'), '모바일 고정 버튼이 도감 버튼 왼쪽(right 93px)이 아니다');
  assert.ok(media.includes('#card-popup-modal .card-cell:has(.card-banish-btn.hidden) .card-pin-btn { right: 49px; }'), '합체 카드 고정 버튼 재배치가 없다');
  assert.ok(media.includes('#card-popup-modal .card-cell:has(.card-banish-btn.hidden) .card-codex-btn { right: 5px; }'), '합체 카드 도감 버튼 재배치가 없다');
  assert.ok(media.includes('#card-popup-modal .card-cell:has(.card-pin-btn:not(.hidden)) .card-head { padding-right: 130px; }'), '모바일 머리글 오른쪽 여백 130px 이 없다');
  assert.ok(media.includes('#card-popup-modal .card-cell:has(.card-pin-btn:not(.hidden)):has(.card-banish-btn.hidden) .card-head { padding-right: 86px; }'), '합체 카드 머리글 여백 86px 이 없다');
  // 기존 제외·도감 버튼 위치는 유지 (44px 씩 3칸: right 5 / 49 / 93)
  assert.ok(css.includes('.card-banish-btn {\n  position: absolute;\n  top: 5px;\n  right: 5px;'), '제외 버튼 위치가 바뀌었다');
  assert.ok(css.includes('#card-popup-modal .card-codex-btn { top: 5px; bottom: auto; right: 49px; }'), '도감 버튼 위치가 바뀌었다');
});

/* ───────────────────────── ③-2 고정 기능(순수 로직) ───────────────────────── */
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
  // 잠금
  assert.equal(togglePinnedSlot(pinned, 0, prev), true);
  assert.deepEqual([...pinned], [0]);
  assert.equal(allShownPinned(pinned, prev, true), false);
  // 해제
  assert.equal(togglePinnedSlot(pinned, 0, prev), true);
  assert.deepEqual([...pinned], []);
  // 재잠금 — 여러 번 반복해도 상태만 바뀌고 횟수 개념이 없다
  for (let i = 0; i < 5; i++) {
    assert.equal(togglePinnedSlot(pinned, 0, prev), true);
    assert.equal(pinned.has(0), i % 2 === 0);
  }
  assert.equal(pinned.has(0), true);
  // 2장 고정 → 해제
  assert.equal(togglePinnedSlot(pinned, 2, prev), true);
  assert.deepEqual([...pinned].sort(), [0, 2]);
  assert.equal(togglePinnedSlot(pinned, 2, prev), true);
  assert.deepEqual([...pinned], [0]);
  // 고정 불가 카드(회복·진화 선택)는 토글되지 않는다
  const heal = [C('heal'), C('evo:2'), C('w:1')];
  assert.equal(togglePinnedSlot(pinned, 0, heal), false);
  assert.equal(togglePinnedSlot(pinned, 1, heal), false);
  assert.equal(pinned.has(0), true, '고정 불가 카드 토글이 다른 슬롯을 건드렸다');
  assert.equal(togglePinnedSlot(pinned, 5, prev), false, '없는 슬롯이 토글됐다');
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
  // 고정 카드 id 는 후보 풀에서 빠지고, 직전 미고정 2장이 제외 목록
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
  // 한 장이라도 풀면 다시 가능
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
  // GameScene 은 결과의 pinnedSlots 로 고정 집합을 교체한다
  pinned.clear();
  for (const i of res.pinnedSlots) pinned.add(i);
  assert.deepEqual([...pinned], [0], '리롤 후 고정 상태가 유지되지 않았다');
  assert.equal(res.next[0].id, 'w:1');
  // 리롤 후 고정 카드 해제 → 다시 리롤 가능(미고정으로 취급)
  assert.equal(togglePinnedSlot(pinned, 0, res.next), true);
  assert.deepEqual([...pinned], []);
  assert.equal(allShownPinned(pinned, res.next, true), false);
  const res2 = rerollPinnedChoices(res.next, pinned, POOL, pickFirst, () => C('heal'));
  assert.equal(res2.spent, true);
  assert.deepEqual(res2.pinnedSlots, []);
  assert.notEqual(res2.next[0].id, res.next[0].id, '해제한 카드가 그대로 남았다');
  // 다시 잠그기도 자유 — 차감 없음
  assert.equal(togglePinnedSlot(pinned, 1, res2.next), true);
  assert.equal(togglePinnedSlot(pinned, 1, res2.next), true);
  assert.deepEqual([...pinned], []);
});

test('후보가 모자라면 회복 폴백으로 채우고, 고정 불가 카드(회복)가 있던 슬롯은 미고정으로 다시 뽑는다', () => {
  const prev = [C('w:1'), C('heal'), C('p:0')];
  const pinned = new Set<number>([0, 1]); // slot 1 은 회복 카드라 고정 불가 → 유지 대상에서 탈락
  const plan = planPinnedReroll(pinned, prev);
  assert.deepEqual(plan.pinnedSlots, [0], '회복 카드 슬롯이 고정 유지됐다');
  assert.deepEqual(plan.pinnedIds, ['w:1']);
  assert.deepEqual(plan.prevUnpinnedIds, ['heal', 'p:0']);
  assert.equal(plan.unpinnedCount, 2);
  let n = 0;
  const res = rerollPinnedChoices(prev, pinned, [C('w:1')], () => {
    n++;
    return [C('w:9')]; // 후보 부족 — 1장만 나옴
  }, () => C('heal'));
  assert.equal(n, 1);
  assert.equal(res.spent, true);
  assert.equal(res.next[0].id, 'w:1', '고정 카드가 유지되지 않았다');
  assert.equal(res.next[1].id, 'w:9');
  assert.equal(res.next[2].id, 'heal', '모자란 슬롯이 회복 폴백으로 채워지지 않았다');
  assert.deepEqual(res.pinnedSlots, [0]);
});

/* ───────────────────────── ③-3 초기화 배선 (GameScene) ───────────────────────── */
test('제외·선택·건너뛰기·자동선택·리셋·진화 전환·연장 근무 — 고정(핀) 초기화/해제 배선', () => {
  const code = stripComments(game);
  // 카드 제외 — 제외한 슬롯의 고정을 자동 해제
  const ban = methodBody(game, 'private banishLevelUpCard(slot: number): void {');
  assert.ok(ban.includes('this.pinnedLevelUpSlots.delete(slot); // 제외한 카드의 고정은 자동 해제'), '제외 시 고정 해제가 없다');

  // 팝업을 닫는 모든 경로에서 초기화
  assert.ok(methodBody(game, 'private openLevelUp(): void {').includes('this.pinnedLevelUpSlots.clear();'), 'openLevelUp 초기화가 없다');
  assert.ok(methodBody(game, 'private applyChoice(cardId: string): void {').includes('this.pinnedLevelUpSlots.clear();'), 'applyChoice 초기화가 없다');
  assert.ok(methodBody(game, 'private skipLevelUp(): void {').includes('this.pinnedLevelUpSlots.clear();'), 'skipLevelUp 초기화가 없다');
  assert.ok(methodBody(game, 'private autoPickRemainingLevelUps(): void {').includes('this.pinnedLevelUpSlots.clear();'), '자동 선택 초기화가 없다');
  assert.ok(methodBody(game, 'private openEvolutionChoice(candidates: number[]): void {').includes('this.pinnedLevelUpSlots.clear();'), '진화 선택 전환 초기화가 없다');
  assert.ok(methodBody(game, 'private openOvertimeOffer(librarianBonus: boolean): void {').includes('this.pinnedLevelUpSlots.clear();'), '연장 근무 전환 초기화가 없다');
  // resetRun — `this.rerollsLeft = 3;` 바로 뒤에 고정 초기화
  assert.ok(code.includes('this.rerollsLeft = 3;\n    this.pinnedLevelUpSlots.clear();'), 'resetRun 초기화가 없다');
  // 예전 「직전 3장 id」 배열은 고정 리롤(직전 미고정 id)로 대체되어 제거됐다
  assert.ok(!code.includes('lastLevelUpCardIds'), '쓰지 않는 lastLevelUpCardIds 가 남아 있다');
});

test('rerollLevelUp — 전원 고정 가드 · spent 일 때만 횟수 1 차감 · 고정 슬롯 유지 후 locked 재적용', () => {
  const reroll = stripComments(methodBody(game, 'private rerollLevelUp(): void {'));
  assert.ok(reroll.includes('if (this.allShownLevelUpCardsPinned()) return;'), '전원 고정 가드가 없다');
  assert.ok(reroll.includes('this.rerollsLeft--;'), '리롤 횟수 차감이 없다');
  assert.ok(reroll.indexOf('if (!result.spent) return;') < reroll.indexOf('this.rerollsLeft--;'), '차감 전에 spent 확인이 없다');
  assert.equal(occurrences(reroll, 'this.rerollsLeft--;'), 1, '리롤 횟수 차감이 한 곳이 아니다');
  assert.ok(reroll.includes('for (const i of result.pinnedSlots) this.pinnedLevelUpSlots.add(i);'), '고정 슬롯 유지 배선이 없다');
  assert.ok(reroll.includes('(pool, excludeIds, count) => this.drawLevelUpChoices(pool, excludeIds, count),'), '고정 리롤이 개수 지정 추첨을 쓰지 않는다');
  assert.ok(reroll.includes('this.cardPopup.relock();'), '리롤 후 350ms 잠금 재적용이 없다');
  // drawLevelUpChoices 는 count 기본 3 — 기존 호출(2인자)은 그대로 3장
  const draw = stripComments(methodBody(game, 'private drawLevelUpChoices(pool: Choice[], excludeIds: readonly string[], count = 3): Choice[] {'));
  assert.ok(draw.includes('while (choices.length < count && remaining.length > 0) {'), 'count 미만 추첨 루프가 아니다');
  assert.ok(draw.includes('while (choices.length < count) choices.push(this.healFallbackChoice());'), '회복 폴백이 count 기준이 아니다');
  assert.ok(draw.includes('const want = Math.min(count - choices.length, this.ruleMinjunGuarantee);'), '보장 카드 수가 count 기준이 아니다');
  assert.ok(draw.includes('if (choices.length < count) choices.push(fc);'), '합체 카드 상한이 count 기준이 아니다');
  assert.ok(draw.includes('if (candidates.length < count) candidates = normalPool.slice();'), '제외 해제 기준이 count 가 아니다');
  // 기존 호출부는 2인자 그대로 (기본 3장) — count 지정은 고정 리롤 한 곳뿐
  const code = stripComments(game);
  assert.ok(code.includes('this.drawLevelUpChoices(this.levelUpPool(), []);'), '기본 3장 호출이 사라졌다');
  assert.ok(code.includes('this.drawLevelUpChoices(pool, []);'), '자동 선택 호출이 사라졌다');
  assert.equal(occurrences(code, 'this.drawLevelUpChoices(pool, excludeIds, count)'), 1, 'count 지정 호출이 한 곳이 아니다');
  // package.json 테스트 스크립트 등록
  assert.ok(pkg.scripts && typeof pkg.scripts['test:levelup-controls-pin'] === 'string', 'test:levelup-controls-pin 스크립트가 없다');
  assert.ok(pkg.scripts.test.includes('npm run test:levelup-controls-pin'), 'npm test 에 새 스위트가 연결되지 않았다');
});
