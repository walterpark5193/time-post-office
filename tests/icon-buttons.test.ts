/**
 * tests/icon-buttons.test.ts — 결과 화면 해금 칩 제거 + UI 버튼 아이콘화 회귀 검사.
 *
 * 2026-12-24 동현 님 지시(선택 카드 5종 전부 승인):
 *  ① 결과 화면 #death-unlocks 전부 제거
 *  ② 「공유 카드 이미지 만들기」 → 이번 판 빌드 헤더 오른쪽 인라인 SVG 공유 아이콘
 *  ③ 일시정지 · 닫기(설정·저장·Vite) · 메뉴 뒤로 · 결과/메뉴 「배달원/메인」 → SVG 아이콘
 *  ③-2 레벨업 하단 모드 토글 [잠금]·[제외 N] — 인라인 SVG 아이콘 + 라벨 + 숫자 배지 (2026-12-24 개편)
 * 모든 아이콘 버튼은 aria-label·title 필수, 터치 영역 44×44px 이상, 이모지 금지.
 *
 * 실행 (저장소 루트에서):
 *   npx esbuild tests/icon-buttons.test.ts --bundle --platform=node --format=esm \
 *     --outfile=/tmp/icon-buttons.mjs && node --test /tmp/icon-buttons.mjs
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'src/styles/main.css'), 'utf8');
const game = fs.readFileSync(path.join(root, 'src/game/GameScene.ts'), 'utf8');

/** index.html 에서 특정 id 의 <button …>…</button> 조각을 꺼낸다. */
function buttonById(id: string): string {
  const from = html.indexOf(`id="${id}"`);
  assert.ok(from >= 0, `index.html 에 #${id} 가 없다`);
  const start = html.lastIndexOf('<button', from);
  const end = html.indexOf('</button>', from);
  assert.ok(start >= 0 && end > from, `#${id} 버튼 조각을 찾지 못했다`);
  return html.slice(start, end + '</button>'.length);
}

const ICON_ONLY = [
  'btn-game-pause',
  'btn-close-settings',
  'btn-close-save',
  'btn-close-vite',
  'btn-menu-back',
  'btn-levelup-recipes',
  'btn-levelup-recipe-close',
];
const ICON_LABEL: Array<[string, string, string]> = [
  ['btn-to-select', '배달원 선택으로', '배달원'],
  ['btn-upgrades-done', '메인 화면으로', '메인'],
  ['btn-codex-done', '메인 화면으로', '메인'],
  ['btn-journal-done', '메인 화면으로', '메인'],
];
const EMOJI = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2190}-\u{21FF}\u{2B00}-\u{2BFF}]/u;

test('아이콘 전용 버튼 5종 — 인라인 SVG + aria-label·title, 글자 없음', () => {
  for (const id of ICON_ONLY) {
    const b = buttonById(id);
    assert.ok(b.includes('icon-btn'), `#${id} 에 icon-btn 클래스가 없다`);
    assert.ok(b.includes('<svg'), `#${id} 에 인라인 SVG 아이콘이 없다`);
    assert.ok(/aria-label="[^"]+"/.test(b), `#${id} 에 aria-label 이 없다`);
    assert.ok(/title="[^"]+"/.test(b), `#${id} 에 title 이 없다`);
    assert.ok(!EMOJI.test(b), `#${id} 에 이모지가 들어 있다`);
    // <svg>…</svg> 바깥에 글자가 없어야 한다
    const textOutside = b.replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]+>/g, '').trim();
    assert.equal(textOutside, '', `#${id} 에 아이콘 외 글자가 남아 있다: ${textOutside}`);
  }
  assert.ok(buttonById('btn-game-pause').includes('aria-label="일시정지"'));
  assert.ok(buttonById('btn-close-settings').includes('aria-label="닫기"'));
  assert.ok(buttonById('btn-close-save').includes('aria-label="닫기"'));
  assert.ok(buttonById('btn-close-vite').includes('aria-label="닫기"'));
  assert.ok(buttonById('btn-menu-back').includes('aria-label="뒤로"'));
  // 벤치 전용 #btn-pause 는 손대지 않는다
  assert.ok(buttonById('btn-pause').includes('>일시정지<'), '벤치 #btn-pause 가 바뀌었다');
});

test('아이콘 + 짧은 라벨 버튼 4종 — SVG + 「배달원」/「메인」, aria-label·title 유지', () => {
  for (const [id, aria, label] of ICON_LABEL) {
    const b = buttonById(id);
    assert.ok(b.includes('icon-label-btn'), `#${id} 에 icon-label-btn 클래스가 없다`);
    assert.ok(b.includes('<svg'), `#${id} 에 인라인 SVG 아이콘이 없다`);
    assert.ok(b.includes(`aria-label="${aria}"`), `#${id} 의 aria-label 이 바뀌었다`);
    assert.ok(b.includes(`title="${aria}"`), `#${id} 의 title 이 바뀌었다`);
    assert.ok(new RegExp(`<span[^>]*>${label}</span>`).test(b), `#${id} 의 짧은 라벨이 없다`);
    assert.ok(!b.includes(aria + '<'), `#${id} 에 긴 라벨 문구가 남아 있다`);
    assert.ok(!EMOJI.test(b), `#${id} 에 이모지가 들어 있다`);
  }
});

test('하단 모드 토글 [잠금 N]·[제외 N] — 인라인 SVG 아이콘 + 라벨·숫자 배지·aria-label·title 유지', () => {
  const pin = buttonById('btn-mode-pin');
  assert.ok(pin.includes('card-mode-btn'), '#btn-mode-pin 에 card-mode-btn 클래스가 없다');
  assert.ok(pin.includes('<svg class="card-mode-ico"'), '#btn-mode-pin 에 SVG 아이콘이 없다');
  assert.ok(pin.includes('aria-label="잠금 모드 (남은 3회)"'), '#btn-mode-pin aria-label 이 바뀌었다');
  assert.ok(pin.includes('title="켜고 카드를 눌러 고정·해제"'), '#btn-mode-pin title 이 바뀌었다');
  assert.ok(new RegExp('<span class="card-mode-label"[^>]*>잠금</span>').test(pin), '#btn-mode-pin 라벨이 없다');
  assert.ok(pin.includes('<span class="action-count-badge" aria-hidden="true">3</span>'), '#btn-mode-pin 숫자 배지(3)가 없다');
  assert.ok(!EMOJI.test(pin), '#btn-mode-pin 에 이모지가 들어 있다');
  const banish = buttonById('btn-mode-banish');
  assert.ok(banish.includes('card-mode-btn'), '#btn-mode-banish 에 card-mode-btn 클래스가 없다');
  assert.ok(banish.includes('<svg class="card-mode-ico"'), '#btn-mode-banish 에 SVG 아이콘이 없다');
  assert.ok(banish.includes('aria-label="제외 모드 (남은 5회)"'), '#btn-mode-banish aria-label 이 바뀌었다');
  assert.ok(banish.includes('title="켜고 카드를 눌러 제외"'), '#btn-mode-banish title 이 바뀌었다');
  assert.ok(new RegExp('<span class="card-mode-label"[^>]*>제외</span>').test(banish), '#btn-mode-banish 라벨이 없다');
  assert.ok(banish.includes('<span class="action-count-badge" aria-hidden="true">5</span>'), '#btn-mode-banish 숫자 배지가 없다');
  assert.ok(!EMOJI.test(banish), '#btn-mode-banish 에 이모지가 들어 있다');
});

test('공유 버튼 — 「무기별 최종 딜량」 헤더 오른쪽 인라인 SVG 아이콘, 기능 그대로', () => {
  assert.ok(!game.includes('공유 카드 이미지 만들기'), '옛 「공유 카드 이미지 만들기」 문구가 남아 있다');
  const fn = game.slice(game.indexOf('private buildResultShareButton(): HTMLButtonElement {'));
  const body = fn.slice(0, fn.indexOf('\n  }\n'));
  assert.ok(body.includes("shareBtn.setAttribute('aria-label', '공유')"), '공유 버튼 aria-label 이 없다');
  assert.ok(body.includes("shareBtn.title = '공유'"), '공유 버튼 title 이 없다');
  assert.ok(body.includes("shareBtn.innerHTML = '<svg"), '공유 버튼에 인라인 SVG 가 없다');
  assert.ok(!EMOJI.test(body.slice(body.indexOf('shareBtn.innerHTML'), body.indexOf('shareBtn.addEventListener'))),
    '공유 버튼 아이콘에 이모지가 있다');
  assert.ok(body.includes('shareCardImage({'), '공유 카드 이미지 기능이 사라졌다');
  assert.ok(body.includes('navigator.share'), 'Web Share 폴백이 사라졌다');
  assert.ok(body.includes('빌드를 복사했어요'), '클립보드 폴백이 사라졌다');
  assert.ok(body.includes('return shareBtn;'), '공유 버튼을 반환하지 않는다');
  // 공유 아이콘은 「무기별 최종 딜량」 섹션 헤더 오른쪽으로 옮겼다 — 어느 판에서나 항상 보인다
  const report = game.slice(game.indexOf('private renderDeathReport(): void {'));
  const reportBody = report.slice(0, report.indexOf('\n  }\n'));
  assert.ok(reportBody.includes("this.buildStatHead('무기별 최종 딜량', total, '', this.buildResultShareButton())"),
    '공유 버튼이 「무기별 최종 딜량」 헤더에 붙지 않는다');
  const summary = game.slice(game.indexOf('private buildBuildSummarySection(): HTMLElement | null {'));
  const summaryBody = summary.slice(0, summary.indexOf('\n  }\n'));
  assert.ok(!summaryBody.includes('shareBtn') && !summaryBody.includes('buildResultShareButton'),
    '「이번 판 빌드」 섹션에 공유 버튼이 남아 있다');
  // 2026-12-24 동현 님 확정: 「박스 + 위 화살표」 아이콘(화살표 인주 빨강 ico-accent, 트레이 currentColor)
  assert.ok(body.includes('d="M12 14.6V4.4"'), '공유 아이콘 화살표 세로 줄이 후보 A 모양이 아니다');
  assert.ok(body.includes('d="M7.9 8.5 12 4.4l4.1 4.1"'), '공유 아이콘 화살촉이 후보 A 모양이 아니다');
  assert.ok(body.includes('d="M5 12.6v5.5A1.9 1.9 0 0 0 6.9 20h10.2a1.9 1.9 0 0 0 1.9-1.9v-5.5"'), '공유 아이콘 트레이가 후보 A 모양이 아니다');
  assert.equal((body.match(/class="ico-accent"/g) || []).length, 2, '공유 아이콘 화살표(2줄)가 인주 빨강 강조가 아니다');
});

test('이번 판 빌드 섹션 — 요약 문구·무기 칩 없이 제목 + 보조 장비 칩만 (없으면 섹션 미렌더)', () => {
  const fn = game.slice(game.indexOf('private buildBuildSummarySection(): HTMLElement | null {'));
  const body = fn.slice(0, fn.indexOf('\n  }\n'));
  const clean = body.replace(/\/\/.*$/gm, '');
  // 헤더 오른쪽에 .pb-sub 요약 span·공유 버튼을 만들지 않는다 (위 4칸 수치·딜량 헤더와 중복)
  assert.ok(!clean.includes('pb-sub'), '빌드 헤더에 .pb-sub 요약 문구가 남아 있다');
  assert.ok(!clean.includes('레벨'), '빌드 헤더에 레벨 요약 문구가 남아 있다');
  assert.ok(!clean.includes('처치'), '빌드 헤더에 처치 요약 문구가 남아 있다');
  assert.ok(body.includes('head.append(title)'), '헤더 제목 구성이 바뀌었다');
  // 무기 칩을 만들지 않는다 —「무기별 최종 딜량」과 중복
  assert.ok(!body.includes('orderedOwnedWeaponIdx'), '빌드 요약에 무기 칩 루프가 남아 있다');
  assert.ok(!body.includes('weaponDisplayName'), '빌드 요약에 무기 이름 칩이 남아 있다');
  assert.ok(!body.includes('weaponLevel'), '빌드 요약에 무기 레벨 칩이 남아 있다');
  assert.ok(!body.includes('is-evolved'), '빌드 요약에 무기 진화 칩 스타일이 남아 있다');
  // 보유 보조 장비가 없으면 섹션을 그리지 않는다
  assert.ok(body.includes('if (!chips.childElementCount) return null;'), '보조 장비 없을 때 섹션을 생략하지 않는다');
  const report = game.slice(game.indexOf('private renderDeathReport(): void {'));
  const reportBody = report.slice(0, report.indexOf('\n  }\n'));
  assert.ok(reportBody.includes('const buildSummary = this.buildBuildSummarySection();'), '결과 리포트가 빌드 요약을 받지 않는다');
  assert.ok(reportBody.includes('if (buildSummary) parts.push(buildSummary);'), '결과 리포트가 빈 빌드 요약을 걸러내지 않는다');
  // 공유 텍스트·카드 목록은 칩 DOM 대신 보유 무기에서 직접 만든다
  const share = game.slice(game.indexOf('private buildResultShareButton(): HTMLButtonElement {'));
  const shareBody = share.slice(0, share.indexOf('\n  }\n'));
  assert.ok(shareBody.includes('for (const i of this.orderedOwnedWeaponIdx())'), '공유 목록이 보유 무기를 직접 읽지 않는다');
  assert.ok(shareBody.includes("this.weaponDisplayName(i) + ' Lv.' + this.weaponLevel[i]"), '공유 무기 줄이 이름·레벨 형식이 아니다');
  assert.ok(shareBody.includes("const evolved = this.evolved[i] === 1 && !!this.evolutionByWeapon[i];"), '공유 목록이 진화 무기를 구분하지 않는다');
  assert.ok(shareBody.includes('this.isFusionWeaponIdx(i)'), '공유 목록이 합체 무기를 구분하지 않는다');
  assert.ok(shareBody.includes("const lines = ['시간 우체국 ' + charName + ' · 레벨 ' + this.level + ' · 처치 ' + this.kills, ...weapons];"),
    '공유 텍스트 줄이 바뀌었다');
});

test('공유 버튼 CSS — 테두리·배경 없는 아이콘 버튼(투명), hover 는 색만', () => {
  const share = css.slice(css.indexOf('.build-summary-share {'));
  const rule = share.slice(0, share.indexOf('}'));
  assert.ok(!/border:\s*[1-9]/.test(rule), '공유 버튼에 테두리가 남아 있다');
  assert.ok(rule.includes('border: 0;'), '공유 버튼 테두리 제거(border: 0)가 없다');
  assert.ok(rule.includes('background-color: transparent;'), '공유 버튼 배경이 투명하지 않다');
  assert.ok(rule.includes('background-image: none;'), '공유 버튼 grain 배경 이미지가 남아 있다');
  assert.ok(!rule.includes('var(--grain)'), '공유 버튼에 grain 배경이 남아 있다');
  const hoverStart = share.indexOf('.build-summary-share:hover {');
  const hover = share.slice(hoverStart, share.indexOf('}', hoverStart));
  assert.ok(hover.includes('color: var(--red-dark);'), '공유 버튼 hover 색 변경이 없다');
  assert.ok(!/border-color|background-color:\s*#|background-image/.test(hover), '공유 버튼 hover 에 테두리/배경 변경이 남아 있다');
});

test('아이콘 버튼 CSS — 44×44px 이상 터치 영역과 공통 SVG 선 스타일', () => {
  const iconBtn = css.slice(css.indexOf('.icon-btn {'));
  assert.ok(iconBtn.includes('min-width: 44px;'), '.icon-btn 최소 너비 44px 이 없다');
  assert.ok(iconBtn.includes('min-height: 44px;'), '.icon-btn 최소 높이 44px 이 없다');
  assert.ok(iconBtn.includes('stroke-width: 1.7;'), '아이콘 선 굵기 1.7 이 없다');
  assert.ok(/#game-hud \.btn\.icon-btn \{ min-width: 44px; min-height: 44px; padding: 0; \}/.test(css),
    'HUD 일시정지 44×44 규칙이 없다');
  assert.ok(/\.menu-back-btn \{[^}]*min-width: 44px;[^}]*min-height: 44px;/.test(css), '뒤로 버튼 44px 규칙이 없다');
  const share = css.slice(css.indexOf('.build-summary-share {'));
  assert.ok(share.includes('width: 44px;') && share.includes('height: 44px;'), '공유 버튼 44×44 가 아니다');
  const codex = css.slice(css.indexOf('.card-codex-btn {', css.indexOf('.icon-btn {')));
  assert.ok(codex.includes('width: 44px;') && codex.includes('height: 44px;'), '도감 버튼 44×44 가 아니다');
  assert.ok(codex.includes('position: absolute;'), '도감 버튼이 카드 모서리 오버레이가 아니다');
  assert.ok(css.includes('.card-cell:has(.card-codex-btn:not(.hidden)) .card-head { padding-right: 40px; }'),
    '도감 아이콘과 겹치지 않게 카드 머리 오른쪽 여백이 없다');
  const modeBtn = css.slice(css.indexOf('.card-mode-btn {'), css.indexOf('.card-mode-btn {') + 400);
  assert.ok(modeBtn.includes('min-height: 44px;'), '모드 토글 버튼 터치 높이 44px 이 없다');
  const modeIco = css.slice(css.indexOf('.card-mode-ico {'), css.indexOf('.card-mode-ico {') + 260);
  assert.ok(modeIco.includes('width: 16px;') && modeIco.includes('height: 16px;'), '모드 토글 아이콘이 16px 가 아니다');
  const recipeBtn = css.slice(css.indexOf('.levelup-recipe-btn {'), css.indexOf('.levelup-recipe-btn {') + 420);
  assert.ok(recipeBtn.includes('width: 44px;') && recipeBtn.includes('height: 44px;'), '조합표 아이콘 버튼 44×44 가 아니다');
  assert.ok(recipeBtn.includes('min-width: 44px;') && recipeBtn.includes('min-height: 44px;'), '조합표 아이콘 버튼 최소 터치 44px 이 없다');
});

test('게임 로직 무변경 — 런 종료 해금 판정 호출은 유지', () => {
  const from = game.indexOf('private endRun(');
  const endRun = game.slice(from, game.indexOf('\n  }\n', from));
  assert.ok(endRun.includes('this.checkStageUnlock();'), '런 종료 해금 판정이 사라졌다');
});
