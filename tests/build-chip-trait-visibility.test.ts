/**
 * tests/build-chip-trait-visibility.test.ts — 결과 「이번 판 빌드」 보조 장비 아이콘 타일 +
 * 배달원 선택 「고유 특성」 가시성 개선 회귀 검사 (2026-12-24).
 *
 * ① 결과 화면 「이번 판 빌드」 — 보조 장비 칩이 아이콘 타일(아이콘 + Lv.N)이고 이름·레벨은
 *   aria-label/title 로 전한다 · 무기 칩 없음 · 보조 장비 없으면 섹션 미렌더 ·
 *   공유 목록은 칩 DOM 이 아니라 상태에서 만들되 보조 장비 이름+Lv 를 그대로 포함한다.
 * ② 배달원 선택 — 「고유 특성」 줄이 스탯 아이콘 + 라벨 칩 + 강조 수치 밴드 ·
 *   engine.json passiveLabel 의 「고유 특성:」 접두는 라벨 칩, 값만 본문 · 잠긴 배달원은 ??? 유지 ·
 *   도감 「배달원」 탭(.codex-trait)은 2026-12-24(PR #157)에 선택 카드와 같은 밴드로 통일 —
 *   선택 화면 클래스(.char-trait-label)를 섞지 않고 .codex-trait-label 을 따로 쓴다.
 *
 * 실행 (저장소 루트에서):
 *   npx esbuild tests/build-chip-trait-visibility.test.ts --bundle --platform=node --format=esm \
 *     --outfile=/tmp/build-chip-trait-visibility.mjs && node --test /tmp/build-chip-trait-visibility.mjs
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
const skillAtlas = JSON.parse(read('src/assets/skill-icons.json'));
const metaAtlas = JSON.parse(read('src/assets/meta-icons.json'));

function methodBody(src: string, signature: string): string {
  const from = src.indexOf(signature);
  assert.ok(from >= 0, `메서드를 찾지 못했다: ${signature}`);
  const to = src.indexOf('\n  }\n', from);
  assert.ok(to > from, `메서드 끝을 찾지 못했다: ${signature}`);
  return src.slice(from, to);
}
const stripComments = (s: string): string => s.replace(/\/\/.*$/gm, '');

/* ① 결과 화면 「이번 판 빌드」 — 보조 장비 아이콘 타일 */
test('결과 「이번 판 빌드」 — 보조 장비 칩은 스킬 아이콘 타일 + Lv.N, 이름은 aria-label/title', () => {
  const fn = methodBody(game, 'private buildBuildSummarySection(): HTMLElement | null {');
  const code = stripComments(fn);
  assert.ok(fn.includes("chip.className = 'build-summary-chip is-passive';"), '보조 장비 패시브 칩 클래스가 바뀌었다');
  // 아이콘 아틀라스(applySkillIcon) 를 passive.id 로 적용
  assert.ok(code.includes("ico.className = 'build-chip-ico';"), '아이콘 span(.build-chip-ico)이 없다');
  assert.ok(code.includes("ico.setAttribute('aria-hidden', 'true');"), '아이콘 span 이 장식으로 숨겨지지 않는다');
  assert.ok(code.includes('if (applySkillIcon(ico, g.passives[i].id)) chip.appendChild(ico);'),
    '보조 장비 아이콘을 passive.id 로 적용하지 않는다');
  // 레벨 표기 Lv.N
  assert.ok(code.includes("lv.className = 'build-chip-lv';"), 'Lv 배지 span(.build-chip-lv)이 없다');
  assert.ok(code.includes("lv.textContent = 'Lv.' + this.passiveLevel[i];"), 'Lv 표기가 바뀌었다');
  // 전체 문구(이름 + Lv.N)는 aria-label·title 로 유지
  assert.ok(code.includes("const label = t(g.passives[i].name) + ' Lv.' + this.passiveLevel[i];"),
    '칩 전체 문구(이름 + Lv.N)가 사라졌다');
  assert.ok(code.includes("chip.setAttribute('aria-label', label);"), '칩 aria-label 이 없다');
  assert.ok(code.includes('chip.title = label;'), '칩 title 이 없다');
  assert.ok(code.includes("chip.setAttribute('role', 'img');"), '아이콘 타일 role="img" 가 없다');
  // 텍스트 칩으로 되돌아가지 않는다 (이름·Lv 를 한 줄 텍스트로 다시 넣지 않음)
  assert.ok(!/chip\.textContent\s*=/.test(code), '칩이 다시 텍스트 칩으로 그려진다');
  assert.ok(!code.includes('g.weapons') && !/weapon/i.test(code), '빌드 요약에 무기 칩 코드가 남아 있다');
  // 섹션 제목·조건부 렌더 유지
  assert.ok(fn.includes("title.textContent = '이번 판 빌드';"), '섹션 제목이 바뀌었다');
  assert.ok(fn.includes('if (!chips.childElementCount) return null;'), '보조 장비 없을 때 섹션을 생략하지 않는다');
});

test('보조 장비 12종 모두 스킬 아이콘 아틀라스 프레임이 있다', () => {
  const ids = engine.game.passives.map((p: { id: string }) => p.id);
  assert.equal(ids.length, 12);
  for (const id of ids) {
    assert.ok(Object.prototype.hasOwnProperty.call(skillAtlas.frames, id), `스킬 아이콘 아틀라스에 ${id} 프레임이 없다`);
  }
});

test('공유 목록은 칩 DOM 이 아니라 상태에서 만들되 보조 장비 이름+Lv 를 그대로 포함한다', () => {
  const share = methodBody(game, 'private buildResultShareButton(): HTMLButtonElement {');
  assert.ok(share.includes("weapons.push(t(g.passives[i].name) + ' Lv.' + this.passiveLevel[i]);"),
    '공유 목록의 보조 장비 이름+Lv 줄이 사라졌다');
  assert.ok(share.includes("const lines = ['시간 우체국 ' + charName + ' · 레벨 ' + this.level + ' · 처치 ' + this.kills, ...weapons];"),
    '공유 텍스트 첫 줄·목록 조립이 바뀌었다');
  assert.ok(share.includes("const text = lines.join('\\n');"), '공유 텍스트 줄바꿈 조립이 바뀌었다');
  assert.ok(share.includes('shareCardImage({') && share.includes('weapons, letterTitle: this.runNewLetters[0]?.title,'),
    '공유 카드 이미지에 weapons 목록이 그대로 전달되지 않는다');
  assert.ok(share.includes("navigator.share({ title: t('시간 우체국'), text })"), '웹 공유 폴백 텍스트가 바뀌었다');
  // 공유 버튼 코드가 빌드 요약 칩 DOM 을 읽지 않는다
  assert.ok(!share.includes('build-summary-chip') && !share.includes('querySelector'), '공유 목록이 칩 DOM 을 읽는다');
});

/* ② 배달원 선택 「고유 특성」 가시성 개선 */
test('배달원 고유 특성 — 스탯 아이콘 + 라벨 칩 + 강조 수치, aria-label 로 전체 문구', () => {
  // 배달원별 스탯 아이콘 매핑이 6명 모두 있고 메타 아이콘 아틀라스 프레임도 존재한다
  const mapFrom = game.indexOf('const CHAR_TRAIT_META_ICON');
  assert.ok(mapFrom >= 0, 'CHAR_TRAIT_META_ICON 매핑이 없다');
  const mapBody = game.slice(mapFrom, game.indexOf('};', mapFrom));
  const map: Record<string, string> = {};
  for (const m of mapBody.matchAll(/(\w+):\s*'([^']+)'/g)) map[m[1]] = m[2];
  const expected: Record<string, string> = {
    minjun: 'magnet', hangyeol: 'speed', jesse: 'crit', elizabeth: 'vitality', reco: 'attack', nova: 'haste',
  };
  for (const [id, icon] of Object.entries(expected)) {
    assert.equal(map[id], icon, `${id} 특성 아이콘 매핑이 바뀌었다`);
    assert.ok(Object.prototype.hasOwnProperty.call(metaAtlas.frames, icon), `메타 아이콘 아틀라스에 ${icon} 프레임이 없다`);
  }
  assert.equal(engine.game.characters.length, 6);

  const fn = methodBody(game, 'private renderCharacterSelect(): void');
  const code = stripComments(fn);
  assert.ok(code.includes("trait.className = 'char-trait' + (unlocked ? ' is-rich' : ' obscured');"),
    '특성 줄 클래스(해금 is-rich / 잠김 obscured)가 바뀌었다');
  assert.ok(code.includes("trait.setAttribute('aria-label', t(ch.passiveLabel));"),
    '특성 줄 aria-label 전체 문구가 없다');
  assert.ok(code.includes('const traitIcon = traitIconId ? createMetaIcon(traitIconId) : null;'),
    '스탯 아이콘을 createMetaIcon 으로 만들지 않는다');
  assert.ok(code.includes("traitIcon.classList.add('char-trait-ico');") && code.includes("traitIcon.setAttribute('aria-hidden', 'true');"),
    '특성 아이콘 장식 숨김 처리가 없다');
  // passiveLabel 을 (현재 로케일 번역 기준으로) 「고유 특성:」 접두와 값으로 분리 — 전각 콜론(:／：) 모두 처리
  assert.ok(code.includes('const passiveLabelText = t(ch.passiveLabel);'), 'passiveLabel 번역 조회가 없다');
  assert.ok(code.includes('const colon = passiveLabelText.search(/[:：]/);'), 'passiveLabel 접두 분리가 없다');
  assert.ok(code.includes("const traitLabel = colon > 0 ? passiveLabelText.slice(0, colon).trim() : '고유 특성';"),
    '라벨 칩 문구 추출이 바뀌었다');
  assert.ok(code.includes('const traitValue = colon > 0 ? passiveLabelText.slice(colon + 1).trim() : passiveLabelText;'),
    '본문 값 추출이 바뀌었다');
  assert.ok(code.includes("labelEl.className = 'char-trait-label';"), '라벨 칩 span 이 없다');
  assert.ok(code.includes("valueEl.className = 'char-trait-value';"), '값 span 이 없다');
  assert.ok(code.includes('appendHighlightedText(valueEl, traitValue);'), '값 강조(.stat-hl) 처리가 없다');
  assert.ok(!code.includes('appendHighlightedText(trait, ch.passiveLabel)'), '특성 줄 전체에 접두까지 한 번에 그린다');
  // 잠긴 배달원은 기존 ??? 가림 유지
  assert.ok(code.includes("trait.textContent = '???'"), '잠긴 배달원 ??? 가림이 사라졌다');
});

test('engine.json passiveLabel 6종 모두 「고유 특성:」 접두 + 값이 있다', () => {
  for (const ch of engine.game.characters) {
    assert.ok(ch.passiveLabel.startsWith('고유 특성:'), `${ch.id} passiveLabel 접두가 다르다: ${ch.passiveLabel}`);
    const value = ch.passiveLabel.slice(ch.passiveLabel.indexOf(':') + 1).trim();
    assert.ok(value.length > 0, `${ch.id} passiveLabel 값이 비어 있다`);
  }
});

test('배달원 선택 특성 밴드 CSS — 아이콘 19px · 라벨 칩 · 13px 값 · 옅은 종이 배경/테두리', () => {
  const rich = css.slice(css.indexOf('.char-trait.is-rich {'), css.indexOf('.char-trait.is-rich {') + 700);
  assert.ok(rich.includes('display: flex;') && rich.includes('flex-wrap: wrap;'), '특성 밴드가 flex-wrap 이 아니다');
  assert.ok(rich.includes('border: 1px solid rgba(154, 122, 58, 0.35);'), '옅은 테두리가 없다');
  assert.ok(rich.includes('border-left: 3px solid var(--red);'), '왼쪽 색 띠가 없다');
  assert.ok(rich.includes('background-color:'), '옅은 종이 배경 밴드가 없다');
  assert.ok(rich.includes('word-break: keep-all;'), '특성 밴드 keep-all 이 없다');
  assert.ok(css.includes('.char-trait .char-trait-ico {\n  --icon-size: 19px;'), '특성 아이콘 크기(19px)가 없다');
  assert.ok(css.includes('.char-trait-label {') && css.includes('font-size: 10.5px;'), '라벨 칩 스타일이 없다');
  assert.ok(css.includes('.char-trait-value {') && css.includes('font-size: 13px;'), '값 글씨(13px)가 없다');
  assert.ok(css.includes('.char-trait.is-rich .stat-hl { color: var(--red-dark); }'), '강조 수치 색상 규칙이 없다');
});

test('결과 빌드 아이콘 타일 CSS — 30px 아이콘 + Lv 배지, 기존 텍스트 칩 규칙 제거', () => {
  assert.ok(css.includes('.build-summary-chip.is-passive .build-chip-ico { --icon-size:30px;'),
    '보조 장비 아이콘 타일 크기(30px)가 없다');
  assert.ok(css.includes('.build-summary-chip .build-chip-lv {'), 'Lv 배지 스타일이 없다');
  assert.ok(!css.includes('.build-summary-chip.is-passive { opacity:.82; font-weight:600; }'), '옛 텍스트 칩 전용 규칙이 남아 있다');
  assert.ok(css.includes('.build-summary-chip { font-size:12px;'), '공용 칩 기본 규칙은 남아 있어야 한다');
});

test('도감 「배달원」 탭 — 선택 카드와 같은 아이콘+라벨 칩 밴드로 통일 (2026-12-24)', () => {
  const codex = methodBody(game, 'private buildCodexCharacters(): HTMLElement {');
  assert.ok(codex.includes("trait.className = 'codex-trait' + (unlocked ? ' is-rich' : ' obscured');"), '도감 특성 클래스가 바뀌었다');
  assert.ok(codex.includes("rule.className = 'codex-rule' + (unlocked ? ' is-rich' : ' obscured');"), '도감 규칙 클래스가 바뀌었다');
  assert.ok(codex.includes('const traitIcon = traitIconId ? createMetaIcon(traitIconId) : null;'), '도감 특성 아이콘이 선택 카드와 같은 매핑을 쓰지 않는다');
  assert.ok(codex.includes("traitLabelEl.className = 'codex-trait-label';"), '도감 특성 라벨 칩이 없다');
  assert.ok(codex.includes("ruleLabelEl.className = 'codex-rule-label';"), '도감 규칙 라벨 칩이 없다');
  assert.ok(css.includes('.codex-trait.is-rich {') && css.includes('.codex-rule.is-rich {'), '도감 밴드 CSS 가 없다');
  assert.ok(css.includes('.codex-trait {'), '도감 특성 CSS 가 사라졌다');
  assert.ok(!css.includes('.codex-trait .char-trait-label'), '도감에 선택 화면 라벨 칩이 섞였다');
});
