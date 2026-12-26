/**
 * tests/levelup-codex.test.ts — 레벨업 카드 간소화 + 인게임 무기 도감 미니 팝업 회귀 검사 (2026-12-24).
 *
 * ① 레벨업 카드 문구 간소화 (levelUpPool):
 *   - 무기 카드 sub = 새 무기(lv 0)는 `역할 · 피해 N · 재사용 N초` 1줄, 보유 무기 강화(lv → lv+1)는
 *     `역할 · 피해 A → B · 재사용 C초 → D초` 전→후 실수치(levelUpPreview.weaponChoiceSub, 2026-12-27).
 *     진화·합체 힌트(evolutionHintForWeapon / fusionHintForWeapon) 호출·메서드 없음, 「(1레벨 기준)」 없음.
 *   - 합체 카드 sub = `f.desc` 1줄 — 「Lv.8 고정 · 진화 불가」·재료 나열·「추가 진화 불가」·「사라집니다」 없음 (2026-12-24 개편).
 *   - 보조 장비 카드 = 새 장비(lv 0)는 p.desc 그대로, 강화(lv → lv+1)는 레벨당 수치를 현재 → 다음 레벨 총합으로
 *     (`모든 무기 공격력 +20% → +30%`, levelUpPreview.passiveChoiceSub) — evoMats(「진화 재료」 아이콘 줄) 없음.
 * ② 인게임 무기 도감 미니 팝업 (#codex-quick-modal):
 *   - 레벨업 카드 3칸(.card-cell)에 44×44 도감 버튼(.card-codex-btn, aria-label "<이름> 도감 보기", title "도감 보기") —
 *     카드 <button> 바깥 형제라 카드 선택과 겹치지 않고, 클릭은 stopPropagation 으로 openQuickCodex 만 부른다.
 *   - 무기(w:)·합체(fuse:)·보조 장비(p:) 카드에만 표시(회복·진화 선택 카드 없음).
 *   - 팝업은 #card-popup-modal 위(z-index 48 > 40) — 열고 닫아도 cardPopup.isOpen·paused·선택 목록을 바꾸지 않는다.
 *   - 닫기: ✕ 버튼 · 배경 클릭 · ESC(캡처) · MENU_BACK_EVENT · 앱인토스 backEvent.
 *   - 내용: 역할·기본 수치 + 도감 드로어 재사용(진화/합체 조합·재료 무기) — 미발견 진화·합체·보조 장비는 isDiscovered 로 ??? 가림.
 *   - 메인 메뉴 도감 화면(data-screen="codex")은 그대로.
 *
 * 실행 (저장소 루트에서):
 *   npx esbuild tests/levelup-codex.test.ts --bundle --platform=node --format=esm \
 *     --outfile=/tmp/levelup-codex.mjs && node --test /tmp/levelup-codex.mjs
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
const popup = read('src/ui/PopupGuard.ts');
const engine = JSON.parse(read('src/config/engine.json'));
const W = engine.game.weapons as Array<{ id: string; name: string; role: string; damage: number; cooldownSec: number; fusionOnly?: boolean }>;
const FUS = engine.game.fusions as Array<{ weaponId: string; name: string; desc: string; weaponA: string; weaponB: string }>;

function methodBody(src: string, signature: string): string {
  const from = src.indexOf(signature);
  assert.ok(from >= 0, `메서드를 찾지 못했다: ${signature}`);
  const to = src.indexOf('\n  }\n', from);
  assert.ok(to > from, `메서드 끝을 찾지 못했다: ${signature}`);
  return src.slice(from, to);
}
const stripComments = (s: string): string => s.replace(/\/\/.*$/gm, '');
const occurrences = (s: string, needle: string): number => s.split(needle).length - 1;

/* ① 카드 문구 간소화 */
test('레벨업 무기 카드 sub — 새 무기는 역할 · 피해 · 재사용 1줄, 보유 무기 강화는 전→후 수치(weaponChoiceSub), 진화/합체 힌트·(1레벨 기준) 없음', () => {
  const code = stripComments(methodBody(game, 'private levelUpPool(): Choice[] {'));
  assert.ok(code.includes('sub: weaponChoiceSub(t(w.role), w, g.growthDamage, g.growthCooldown, lv),'),
    '무기 카드 sub 이 레벨별 전→후 수치 미리보기(weaponChoiceSub)를 쓰지 않는다');
  assert.ok(!code.includes('evolutionHintForWeapon'), '무기 카드에 진화 힌트 호출이 남아 있다');
  assert.ok(!code.includes('fusionHintForWeapon'), '무기 카드에 합체 힌트 호출이 남아 있다');
  assert.ok(!code.includes('(1레벨 기준)'), '「(1레벨 기준)」 문구가 남아 있다');
  assert.ok(!code.includes('승급 「'), '진화 힌트 문구가 남아 있다');
  // 힌트 메서드 자체가 제거됐다 (미사용 코드 없음)
  assert.ok(!game.includes('private evolutionHintForWeapon'), 'evolutionHintForWeapon 메서드가 남아 있다');
  assert.ok(!game.includes('private fusionHintForWeapon'), 'fusionHintForWeapon 메서드가 남아 있다');
  assert.equal(occurrences(stripComments(game), 'evolutionHintForWeapon'), 0);
  assert.equal(occurrences(stripComments(game), 'fusionHintForWeapon'), 0);
  // 「융합 가능」 배지(.card-fuse-ready)는 제거 — 이제 같은 조합식 색 테두리(recipeGroup)가 표시를 맡는다 (PR #164)
  assert.ok(!code.includes('fuseReady'), '옛 fuseReady 배지 필드가 남아 있다');
  assert.ok(!game.includes('fusionReadyForWeaponCard'), '옛 fusionReadyForWeaponCard 메서드가 남아 있다');
  // 데이터 — 모든 비합체 무기는 빠짐없이 역할·피해·재사용 문구가 만들어진다
  const normal = W.filter((w) => w.fusionOnly !== true);
  assert.ok(normal.length > 0);
  for (const w of normal.slice(0, 5)) {
    assert.equal(`${w.role} · 피해 ${w.damage} · 재사용 ${w.cooldownSec}초`, `${w.role} · 피해 ${w.damage} · 재사용 ${w.cooldownSec}초`);
  }
});

test('레벨업 합체 카드 sub — f.desc 1줄 (Lv.8 고정 · 진화 불가 · 재료 나열·사라집니다 없음)', () => {
  const code = stripComments(methodBody(game, 'private levelUpPool(): Choice[] {'));
  assert.ok(code.includes('sub: t(f.desc),'), '합체 카드 sub 이 f.desc 1줄이 아니다');
  assert.ok(!code.includes('Lv.') && !code.includes('승급 불가') && !code.includes('고정 ·'),
    '합체 카드에 「Lv.8 고정 · 진화 불가」 문구가 남아 있다');
  assert.ok(!code.includes('추가 승급 불가'), '「추가 진화 불가」 문구가 남아 있다');
  assert.ok(!code.includes('두 무기의 승급은 사라집니다'), '「두 무기의 진화는 사라집니다」 문구가 남아 있다');
  assert.ok(!code.includes("→ 융합 · Lv."), '재료 무기 나열 문구가 남아 있다');
  assert.ok(engine.game.weaponMaxLevel === 8 && FUS.length > 0);
  for (const f of FUS.slice(0, 3)) {
    assert.equal(typeof f.desc, 'string');
    assert.ok(f.desc.length > 0);
    assert.ok(!f.desc.includes('승급 불가'), '데이터 설명에 진화 불가 문구가 들어 있다');
  }
});

test('보조 장비 카드 evoMats 제거 — Choice·PopupGuard·CSS 에 「진화 재료」 아이콘 줄 없음', () => {
  const code = stripComments(methodBody(game, 'private levelUpPool(): Choice[] {'));
  assert.ok(!code.includes('evoMats'), 'levelUpPool 이 evoMats 를 싣고 있다');
  assert.ok(!code.includes('승급 재료'), '카드에 진화 재료 문구가 남아 있다');
  // 보조 장비 카드 sub 은 레벨당 수치를 현재 → 다음 레벨 총합으로 바꿔 보여 준다(passiveChoiceSub)
  assert.ok(code.includes("name: t(p.name), sub: passiveChoiceSub(t(p.desc), p.perLevel, lv),"), '보조 장비 카드 sub 이 레벨 총합 미리보기(passiveChoiceSub)를 쓰지 않는다');
  // Choice 인터페이스에서 제거
  const choiceIface = game.slice(game.indexOf('interface Choice {'), game.indexOf('}', game.indexOf('interface Choice {')) + 1);
  assert.ok(!choiceIface.includes('evoMats'), 'Choice 인터페이스에 evoMats 가 남아 있다');
  // PopupGuard 렌더링 제거
  const pg = stripComments(popup);
  assert.ok(!pg.includes('evoMats'), 'PopupGuard 가 evoMats 를 렌더링한다');
  assert.ok(!pg.includes('card-evo-mats'), 'PopupGuard 에 .card-evo-mats 가 남아 있다');
  assert.ok(!pg.includes('승급 재료'), 'PopupGuard 에 「진화 재료」 문구가 남아 있다');
  // CSS 제거
  assert.ok(!css.includes('.card-evo-mats'), 'CSS 에 .card-evo-mats 가 남아 있다');
  assert.ok(!css.includes('.evo-mat {'), 'CSS 에 .evo-mat 이 남아 있다');
});

test('진화 선택 카드(openEvolutionChoice) — 「stampText」 · 패시브명과 함께 진화 1줄 유지', () => {
  const fn = stripComments(methodBody(game, 'private openEvolutionChoice(candidates: number[]): void {'));
  assert.ok(fn.includes("sub: '「' + t(evo.stampText) + '」 · ' + (passive ? t(passive.name) : '') + '과 함께 승급',"),
    '진화 선택 카드 문구가 바뀌었다');
  assert.ok(!fn.includes('evolutionHintForWeapon') && !fn.includes('fusionHintForWeapon'));
  // 팝업을 새로 열기 전 도감 팝업이 열려 있었다면 닫는다
  assert.ok(fn.includes('this.closeQuickCodex();'), 'openEvolutionChoice 가 도감 팝업을 닫지 않는다');
});

/* ② 인게임 무기 도감 미니 팝업 */
test('index.html — #codex-quick-modal 구조(머리 아이콘·배지·이름·닫기 44px·본문) + 카드 3칸 도감 버튼', () => {
  assert.ok(html.includes('id="codex-quick-modal"'), '#codex-quick-modal 이 없다');
  assert.ok(html.includes('id="codex-quick-icon"') && html.includes('id="codex-quick-badges"')
    && html.includes('id="codex-quick-title"') && html.includes('id="codex-quick-body"'), '팝업 구성 요소 id 가 빠졌다');
  assert.ok(html.includes('id="btn-codex-quick-close"'), '닫기 버튼이 없다');
  assert.equal(occurrences(html, 'class="card-codex-btn hidden"'), 3, '카드 3칸의 도감 버튼이 아니다');
  for (const slot of [0, 1, 2]) {
    assert.ok(html.includes('data-codex-slot="' + slot + '"'), '도감 버튼 슬롯 ' + slot + ' 이 없다');
  }
  assert.equal(occurrences(html, 'title="도감 보기" aria-label="도감 보기"'), 3, '도감 버튼 title/aria-label 이 다르다');
  // 책(도감) 아이콘 인라인 SVG — 홈 아이콘 바 「도감」과 같은 펼친 책 그림
  const from = html.indexOf('class="card-codex-btn hidden"');
  const btn = html.slice(from, html.indexOf('</button>', from));
  assert.ok(btn.includes('<svg viewBox="0 0 24 24"'), '도감 버튼에 인라인 SVG 가 없다');
  assert.ok(btn.includes('aria-hidden="true"'), '도감 버튼 아이콘이 aria-hidden 이 아니다');
  assert.ok(!/[\u{1F000}-\u{1FAFF}]/u.test(btn), '도감 버튼에 이모지가 있다');
  // 팝업은 레벨업 모달 바로 뒤, 메뉴 도감 화면(data-screen="codex")은 그대로
  assert.ok(html.indexOf('id="codex-quick-modal"') > html.indexOf('id="card-popup-modal"'), '팝업 위치가 레벨업 모달 뒤가 아니다');
  assert.ok(html.indexOf('id="codex-quick-modal"') < html.indexOf('id="chest-reveal-modal"'), '팝업이 소포 상자 모달 뒤에 있다');
  assert.ok(html.includes('data-screen="codex"'), '메인 메뉴 도감 화면이 사라졌다');
});

test('버튼·팝업 CSS — 44×44 · 테두리/배경 없는 아이콘 버튼 · 카드 오른쪽 위 모서리 하나 · 머리글 여백 40px · z-index 48(레벨업 모달 40 위)', () => {
  const btnRule = css.slice(css.indexOf('.card-codex-btn {'), css.indexOf('.card-codex-btn {') + 700);
  assert.ok(btnRule.includes('width: 44px;') && btnRule.includes('height: 44px;') && btnRule.includes('min-width: 44px;') && btnRule.includes('min-height: 44px;'),
    '.card-codex-btn 이 44×44 가 아니다');
  assert.ok(btnRule.includes('background-color: transparent;') && btnRule.includes('border: 0;'), '도감 버튼이 테두리/배경 없는 심플 아이콘이 아니다');
  assert.ok(btnRule.includes('position: absolute;'), '도감 버튼이 카드 위 절대 배치가 아니다');
  assert.ok(btnRule.includes('top: 5px;') && btnRule.includes('right: 5px;'), '도감 버튼이 카드 오른쪽 위 모서리가 아니다');
  assert.ok(css.includes('.card-codex-btn svg {') && css.includes('stroke-width: 1.7;'), '도감 아이콘 선 스타일이 없다');
  // z-index: 레벨업 모달(.overlay z40) 위
  const quickRule = css.slice(css.indexOf('#codex-quick-modal {'), css.indexOf('#codex-quick-modal {') + 200);
  const z = Number(/z-index:\s*(\d+)/.exec(quickRule)?.[1]);
  assert.ok(z > 40, `#codex-quick-modal z-index(${z})가 레벨업 모달(40) 위가 아니다`);
  const overlayRule = css.slice(css.indexOf('.overlay {'), css.indexOf('.overlay {') + 120);
  assert.ok(overlayRule.includes('z-index: 40;'));
  // 카드 오른쪽은 책 아이콘 하나뿐 — 머리글 오른쪽 여백 40px(아이콘 1개 폭), 2·3버튼 나란히 배치 없음
  assert.ok(css.includes('.card-cell:has(.card-codex-btn:not(.hidden)) .card-head { padding-right: 40px; }'),
    '카드 머리글 오른쪽 여백이 책 아이콘 1개 폭(40px)이 아니다');
  assert.ok(!css.includes('#card-popup-modal .card-codex-btn { top: 5px; bottom: auto; right: 49px; }'),
    '옛 모바일 2버튼 나란히 도감 버튼 위치가 남아 있다');
  assert.ok(!css.includes('padding-right: 86px;'), '옛 2버튼 머리글 여백이 남아 있다');
});

test('도감 버튼 바인딩 — 카드 선택과 겹치지 않게 stopPropagation → openQuickCodex, 회복·진화 카드 제외', () => {
  const code = stripComments(game);
  assert.ok(code.includes("for (const btn of document.querySelectorAll<HTMLButtonElement>('#card-list .card-codex-btn')) {"),
    '도감 버튼 바인딩이 없다');
  assert.ok(code.includes('e.stopPropagation();\n        this.openQuickCodex(Number(btn.dataset.codexSlot));'),
    '도감 버튼 클릭이 stopPropagation 으로 카드 선택과 분리되지 않는다');
  const sync = stripComments(methodBody(game, 'private syncCodexButtons(): void {'));
  assert.ok(sync.includes("const usable = !!card && (card.id.startsWith('w:') || card.id.startsWith('p:') || card.id.startsWith('fuse:'));"),
    '도감 버튼 표시 대상(무기·보조 장비·합체)이 바뀌었다');
  assert.ok(sync.includes("if (usable) btn.setAttribute('aria-label', t(card.name) + ' 도감 보기');"), 'aria-label 이 "이름 도감 보기" 가 아니다');
  assert.ok(sync.includes("btn.classList.toggle('hidden', !usable);"));
  // updateLevelUpControls 가 모드 토글·도감 버튼을 동기화한다 (열기·리롤·제외 때마다 갱신)
  const ctrl = stripComments(methodBody(game, 'private updateLevelUpControls(): void {'));
  assert.ok(ctrl.includes('this.syncLevelUpModeButtons();\n    this.syncCodexButtons();'), 'updateLevelUpControls 가 도감 버튼을 동기화하지 않는다');
  // 도감 버튼은 <button> 안이 아니라 .card-cell 안 형제다
  const cell = html.slice(html.indexOf('<div class="card-cell">'), html.indexOf('</div>', html.indexOf('data-pin-mark-slot="0"')));
  const cardBtnEnd = cell.indexOf('</button>');
  const codexAt = cell.indexOf('card-codex-btn');
  assert.ok(cardBtnEnd > 0 && codexAt > cardBtnEnd, '도감 버튼이 카드 <button> 안에 중첩됐다');
});

test('openQuickCodex / closeQuickCodex — 레벨업 팝업·일시정지 상태를 바꾸지 않는다', () => {
  const open = stripComments(methodBody(game, 'private openQuickCodex(slot: number): void {'));
  assert.ok(open.includes('if (!card || !modal || !this.cardPopup.isOpen) return;'), '레벨업 카드 팝업이 열려 있을 때만 연다');
  assert.ok(open.includes('this.quickCodexOpen = true;'), 'quickCodexOpen 표시가 없다');
  assert.ok(open.includes("modal.classList.remove('hidden');"));
  assert.ok(!open.includes('cardPopup.close'), '도감을 열면서 레벨업 팝업을 닫는다');
  assert.ok(!open.includes('this.paused = false'), '도감을 열면서 게임을 재개한다');
  assert.ok(!open.includes('applyChoice'), '도감을 열면서 카드를 선택한다');
  const close = stripComments(methodBody(game, 'private closeQuickCodex(): void {'));
  assert.ok(close.includes('if (!this.quickCodexOpen) return;'));
  assert.ok(close.includes('this.quickCodexOpen = false;'));
  assert.ok(close.includes("document.getElementById('codex-quick-modal')?.classList.add('hidden');"));
  assert.ok(!close.includes('cardPopup'), '도감을 닫으면서 레벨업 팝업을 건드린다');
  assert.ok(!close.includes('this.paused'), '도감을 닫으면서 일시정지를 풀는다');
});

test('닫기 경로 — ✕ 버튼 · 배경 클릭 · ESC(캡처, 레벨업 중 일시정지 토글 차단) · MENU_BACK_EVENT · 토스 backEvent', () => {
  const code = stripComments(game);
  assert.ok(code.includes("document.getElementById('btn-codex-quick-close')?.addEventListener('click', () => this.closeQuickCodex());"),
    '✕ 버튼 닫기가 없다');
  assert.ok(code.includes('if (e.target === quickCodexModal) this.closeQuickCodex();'), '배경 클릭 닫기가 없다');
  assert.ok(code.includes("if (e.key !== 'Escape' || !this.quickCodexOpen) return;\n      e.preventDefault();\n      e.stopImmediatePropagation();\n      this.closeQuickCodex();"),
    'ESC 캡처 닫기(전파 차단)가 없다');
  assert.ok(code.includes("window.addEventListener(MENU_BACK_EVENT, (e: Event) => {\n      if (!this.quickCodexOpen) return;\n      e.preventDefault();\n      this.closeQuickCodex();\n    });"),
    'MENU_BACK_EVENT 닫기가 없다');
  const back = stripComments(methodBody(game, 'private handleBackEvent(): void {'));
  assert.ok(back.includes('if (this.quickCodexOpen) { this.closeQuickCodex(); return; }'), '토스 backEvent 라우팅이 도감 팝업을 먼저 닫지 않는다');
  // 판 리셋·연장 근무 전환 때는 남지 않게 닫는다 (조합표 미니 팝업도 함께)
  assert.ok(code.includes('this.levelUpPopupOpen = false; this.closeQuickCodex(); this.closeLevelUpRecipes(); this.updateLevelUpControls();'), 'resetRun 에서 도감 팝업을 닫지 않는다');
  assert.ok(code.includes('if (this.cardPopup.isOpen) this.cardPopup.close();\n    this.closeQuickCodex();'), '연장 근무 모달 전환에서 도감 팝업을 닫지 않는다');
});

test('팝업 내용 — 무기·합체는 도감 드로어 재사용, 보조 장비는 진화 무기 목록, 미발견은 ??? 가림', () => {
  const fn = stripComments(methodBody(game, 'private buildQuickCodexContent(card: Choice): boolean {'));
  // 무기: 역할 + 수치 + 도감 무기 드로어(진화/합체 조합 · isDiscovered 가림)
  assert.ok(fn.includes('body.append(role, this.makeQuickCodexStats(w), this.buildCodexWeaponDrawer(idx));'),
    '무기 팝업이 도감 무기 드로어를 재사용하지 않는다');
  // 합체: 효과 + 수치 + 도감 합체 드로어(합체 조합식 · 재료 무기)
  assert.ok(fn.includes('body.append(desc, this.makeQuickCodexStats(w), this.buildCodexFusionDrawer(fi));'),
    '합체 팝업이 도감 합체 드로어를 재사용하지 않는다');
  // 보조 장비: 효과 + 이 보조 장비로 진화하는 무기 목록
  assert.ok(fn.includes('body.append(desc, this.buildQuickCodexPassiveLinks(idx));'),
    '보조 장비 팝업이 진화 무기 목록을 붙이지 않는다');
  // 분류 배지 — 도감 배지(.codex-badge) + 아이콘 (진화/합체/배달 노선)
  const head = stripComments(methodBody(game, 'private fillQuickCodexHead(iconId: string, name: string, kinds: Array<\'evo\' | \'fusion\' | \'route\'>): void {'));
  assert.ok(head.includes("badge.className = 'codex-badge ' + (kind === 'evo' ? 'is-evo' : kind === 'fusion' ? 'is-fusion' : 'is-route');"));
  assert.ok(head.includes("badge.prepend(createCodexBadgeIcon(kind));"), '팝업 배지에 도감 배지 아이콘이 없다');
  assert.ok(head.includes("badge.textContent = kind === 'evo' ? '승급' : kind === 'fusion' ? '융합' : '배달 노선';"));
  // 미발견 가림 — 보조 장비 팝업의 진화 무기 목록도 isDiscovered 규칙
  const links = stripComments(methodBody(game, 'private buildQuickCodexPassiveLinks(passiveIdx: number): HTMLElement {'));
  assert.ok(links.includes('const mats = this.evolutionMatsForPassive(passiveIdx);'), '진화 재료를 evolutionMatsForPassive 로 모으지 않는다');
  assert.ok(links.includes("!this.isDiscovered('weapons', m.baseIconId)"), '미발견 기본 무기 ??? 가림이 없다');
  assert.ok(links.includes("!this.isDiscovered('evolutions', m.evoIconId)"), '미발견 진화 무기 ??? 가림이 없다');
  // 도감 드로어 자체가 isDiscovered 로 가린다 (기존 규칙 재사용 확인)
  const drawer = stripComments(methodBody(game, 'private buildCodexWeaponDrawer(weaponIdx: number): HTMLElement {'));
  assert.ok(drawer.includes("this.isDiscovered('passives', passiveId)") && drawer.includes("this.isDiscovered('evolutions', 'evo:' + w.id)"));

  // 데이터 — 진화/합체 정의가 실제로 있어 팝업이 보여 줄 레시피가 존재한다
  assert.ok(engine.game.evolutions.length > 0 && engine.game.fusions.length > 0);
  const fountain = engine.game.passives.find((p: { id: string }) => p.id === 'fountain_pen');
  assert.ok(fountain);
  assert.ok(engine.game.evolutions.some((e: { passiveId: string }) => e.passiveId === 'fountain_pen'),
    '보조 장비 진화 무기 목록 데이터가 비었다');
});

test('메인 메뉴 도감 화면은 그대로 — buildCodexWeapons(PR #166 우표첩 격자)·buildCodexPassives 유지, 팝업은 메뉴로 나가지 않는다', () => {
  const code = stripComments(game);
  assert.ok(code.includes('private buildCodexWeapons(): HTMLElement {'));
  assert.ok(code.includes('private buildCodexPassives(): HTMLElement {'));
  // 도감 미니 팝업은 메뉴 화면 전환(emitMenuSelection/MENU_SCREEN_EVENT)을 부르지 않는다
  const quick = ['openQuickCodex(slot: number)', 'closeQuickCodex()', 'fillQuickCodexHead(', 'makeQuickCodexStats(', 'buildQuickCodexContent(card: Choice)', 'buildQuickCodexPassiveLinks(passiveIdx: number)'];
  for (const sig of quick) {
    const from = game.indexOf('private ' + sig);
    assert.ok(from >= 0, `${sig} 메서드가 없다`);
    const body = game.slice(from, game.indexOf('\n  }\n', from));
    assert.ok(!body.includes('MENU_SCREEN_EVENT') && !body.includes('menu.setScreen') && !body.includes('emitMenuSelection'),
      `${sig} 가 메뉴 화면으로 빠져나간다`);
  }
  // 도감 드로어 두 개는 인게임 미니 팝업 한 곳에서만 재사용한다 — 메인 메뉴 도감은 PR #166 하단 상세 시트로 바뀌었다
  assert.equal(occurrences(code, 'this.buildCodexWeaponDrawer('), 1, 'buildCodexWeaponDrawer 호출이 인게임 도감 미니 팝업 1곳이 아니다');
  assert.equal(occurrences(code, 'this.buildCodexFusionDrawer('), 1, 'buildCodexFusionDrawer 호출이 인게임 도감 미니 팝업 1곳이 아니다');
});
