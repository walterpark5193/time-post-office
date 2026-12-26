/**
 * tests/duplicate-ui-cleanup.test.ts — 중복 표시 5곳 정리 회귀 검사 (2026-12-24).
 *
 * ① 결과 화면 「이번 판 빌드」 — 무기 칩 제거(보조 장비 칩만) · 보조 장비 없으면 섹션 미렌더 ·
 *   공유 아이콘은 「무기별 최종 딜량」 헤더 오른쪽
 * ② 배달원 선택 — 「선택됨」 문구·하단 선택한 배달원 줄 제거, 도장 하나 + aria-pressed
 * ③ 배달 지도 하단 요약 — 초상·마을 우표만 (모드 시계/번개 + 시간 제거)
 * ④ 배달 일지 「누적 기록」 — 「보유 기념 우표」 줄 제거 (상단 우표 표와 중복)
 * ⑤ 도감 무기 탭 — 섹션 제목의 종수 제거 (intro 종수 요약은 유지)
 *
 * 실행 (저장소 루트에서):
 *   npx esbuild tests/duplicate-ui-cleanup.test.ts --bundle --platform=node --format=esm \
 *     --outfile=/tmp/duplicate-ui-cleanup.mjs && node --test /tmp/duplicate-ui-cleanup.mjs
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const read = (rel: string): string => fs.readFileSync(path.join(root, rel), 'utf8');
const html = read('index.html');
const css = read('src/styles/main.css');
const game = read('src/game/GameScene.ts');
const menu = read('src/ui/MenuController.ts');
const icons = read('src/ui/mapIcons.ts');
const journal = read('src/ui/DeliveryJournal.ts');

function methodBody(src: string, signature: string): string {
  const from = src.indexOf(signature);
  assert.ok(from >= 0, `메서드를 찾지 못했다: ${signature}`);
  const to = src.indexOf('\n  }\n', from);
  assert.ok(to > from, `메서드 끝을 찾지 못했다: ${signature}`);
  return src.slice(from, to);
}
const stripComments = (s: string): string => s.replace(/\/\/.*$/gm, '');

/* ② 배달원 선택 — 「선택됨」 세 번 → 도장 하나 */
test('배달원 선택 — 선택 카드의 char-cost 문구 제거, 잠긴 카드 해금 문구 유지', () => {
  const fn = methodBody(game, 'private renderCharacterSelect(): void');
  assert.ok(!fn.includes("'선택됨'"), '선택 카드에 「선택됨」 문구가 남아 있다');
  assert.ok(fn.includes("cost.textContent = unlocked ? '해금됨 · 눌러서 선택'"), '해금 카드 안내 문구가 바뀌었다');
  assert.ok(fn.includes("'해금: 기념 우표 ' + ch.unlockCost + '개'"), '잠긴 카드 해금 문구가 바뀌었다');
  // 선택 카드에는 텍스트 대신 빈 자리만 남긴다
  assert.ok(fn.includes("if (ch.id === selectedId) {\n        // 선택 카드는 도장 + 테두리만으로 충분하다 — 카드 하단 자리는 빈 채로 두어 높이를 맞춘다\n        cost.setAttribute('aria-hidden', 'true');\n      } else {"),
    '선택 카드 하단 자리 비움 처리가 바뀌었다');
});

test('배달원 선택 — 선택 카드 버튼에 aria-pressed, 하단 선택한 배달원 줄 제거', () => {
  const fn = methodBody(game, 'private renderCharacterSelect(): void');
  assert.ok(fn.includes("if (unlocked) btn.setAttribute('aria-pressed', ch.id === selectedId ? 'true' : 'false');"),
    '선택 카드 aria-pressed 설정이 없다');
  assert.ok(css.includes(".char-btn.selected::after"), '선택 도장 CSS 가 사라졌다');
  assert.ok(css.includes("content: '선택';"), '선택 도장 글자가 바뀌었다');
  // #menu-char-summary footer 줄·관련 코드 제거
  assert.ok(!html.includes('menu-char-summary'), 'index.html 에 #menu-char-summary 가 남아 있다');
  assert.ok(!html.includes('선택한 배달원'), 'index.html 에 「선택한 배달원」 줄이 남아 있다');
  assert.ok(!menu.includes('charSummary'), 'MenuController 에 charSummary 코드가 남아 있다');
  assert.ok(!menu.includes('menu-char-summary'), 'MenuController 에 #menu-char-summary 참조가 남아 있다');
  assert.ok(html.includes('id="btn-menu-to-stage"'), '지도 열기 버튼은 그대로 있어야 한다');
});

/* ③ 배달 지도 하단 요약 — 초상·우표만 */
test('배달 지도 하단 요약 — 초상·마을 우표만 그리고 모드 아이콘·시간은 그리지 않는다', () => {
  const fn = icons.slice(icons.indexOf('export function renderRunSummary('));
  assert.ok(fn.includes('createCharPortrait(sel.characterIdx, 30)'), '배달원 초상이 사라졌다');
  assert.ok(fn.includes('createStageStamp(sel.stageIdx, 30)'), '근무지 우표가 사라졌다');
  assert.ok(!fn.includes('run-summary-mode'), '모드 요약 span 이 남아 있다');
  assert.ok(!fn.includes('run-summary-num'), '모드 시간 숫자가 남아 있다');
  assert.ok(!fn.includes('createMapIcon('), '요약 줄에 모드 아이콘이 남아 있다');
  assert.ok(!fn.includes("'15'") && !fn.includes("'5'"), '요약 줄에 모드 시간 숫자가 남아 있다');
  assert.ok(!stripComments(fn).includes('express'), '요약 줄에 모드 분기(express)가 남아 있다');
  // aria-label/title 은 전체 문구를 그대로 유지
  assert.ok(fn.includes("el.setAttribute('aria-label', label)") && fn.includes('el.title = label'), '전체 문구 aria-label/title 이 사라졌다');
  assert.ok(!css.includes('.run-summary-mode'), 'CSS 에 .run-summary-mode 가 남아 있다');
  assert.ok(!css.includes('.run-summary-num'), 'CSS 에 .run-summary-num 이 남아 있다');
  assert.ok(css.includes('.run-summary-icons'), '요약 아이콘 줄 스타일은 남아 있어야 한다');
});

/* ④ 배달 일지 「누적 기록」 — 보유 기념 우표 줄 제거 */
test('배달 일지 「누적 기록」 — 보유 기념 우표 줄 제거, 나머지 누적 지표 유지', () => {
  const fn = stripComments(methodBody(journal, 'function buildTotalCard('));
  assert.ok(!fn.includes('보유 기념 우표'), '누적 기록에 「보유 기념 우표」 줄이 남아 있다');
  assert.ok(!fn.includes('commemorativeStamps'), '누적 기록이 보유 기념 우표 값을 다시 쓴다');
  for (const keep of ['총 플레이 판수', '총 처치 수', '긴급 배달 완료', '필드 아이템 획득', '특급 피버 발동', '무기 승급', '한 판 최다 처치']) {
    assert.ok(fn.includes(`'${keep}'`), `누적 기록에서 ${keep} 줄이 사라졌다`);
  }
  assert.ok(journal.includes('list.append(buildTotalCard(view));'), 'buildTotalCard 호출이 바뀌었다');
});

/* ⑤ 도감 무기 탭 — 섹션 제목은 「승급 무기」·「융합 무기」만 (Lv.8 조건 설명 없음) */
test('도감 무기 탭 — 섹션 제목은 「승급 무기」·「융합 무기」만, intro 종수 요약은 유지한다', () => {
  assert.ok(game.includes("intro.textContent = '발견 ' + weaponFound + '/' + (g.weapons.length + g.evolutions.length)\n        + ' — 승급 ' + g.evolutions.length + '종 · 융합 ' + g.fusions.length + '종';"),
    '도감 intro 의 종수 요약이 바뀌었다');
  assert.ok(game.includes("evoHeading.textContent = '승급 무기';"),
    '승급 섹션 제목이 「승급 무기」가 아니다');
  assert.ok(game.includes("heading.textContent = '융합 무기';"),
    '융합 섹션 제목이 「융합 무기」가 아니다');
  assert.ok(!game.includes("'승급 무기 — 무기 Lv.'"), '승급 섹션 제목에 Lv.8 조건 설명이 남아 있다');
  assert.ok(!game.includes("'융합 무기 — 두 무기 Lv.'"), '융합 섹션 제목에 Lv.8 조건 설명이 남아 있다');
  assert.ok(!game.includes("'승급 ' + g.evolutions.length + '종 — 무기 Lv.'"), '진화 섹션 제목에 종수가 남아 있다');
  assert.ok(!game.includes("'융합 ' + this.fusionIdxList.length + '종 — 두 무기 Lv.'"), '합체 섹션 제목에 종수가 남아 있다');
});

/* ① 결과 화면 「이번 판 빌드」·공유 아이콘 이동 */
test('결과 화면 — 빌드 요약은 보조 장비 칩만, 없으면 섹션 자체를 그리지 않는다', () => {
  const fn = methodBody(game, 'private buildBuildSummarySection(): HTMLElement | null {');
  assert.ok(fn.includes('if (!chips.childElementCount) return null;'), '보조 장비 없을 때 섹션을 생략하지 않는다');
  assert.ok(fn.includes("chip.className = 'build-summary-chip is-passive';"), '보조 장비 패시브 칩이 사라졌다');
  assert.ok(!stripComments(fn).includes('weapon'), '빌드 요약에 무기 칩 코드가 남아 있다');
  const report = methodBody(game, 'private renderDeathReport(): void');
  assert.ok(report.indexOf('if (buildSummary) parts.push(buildSummary);') > report.indexOf('const buildSummary = this.buildBuildSummarySection();'),
    '결과 리포트가 빈 빌드 요약을 건너뛰지 않는다');
  assert.ok(report.includes("section.append(this.buildStatHead('무기별 최종 딜량', total, '', this.buildResultShareButton()), this.buildDamageList(total));"),
    '공유 버튼이 「무기별 최종 딜량」 헤더에 붙지 않는다');
  // buildStatHead 가 rightExtra 를 .pb-head-right 로 감싼다
  const head = methodBody(game, 'private buildStatHead(');
  assert.ok(head.includes('group.className = \'pb-head-right\';') && head.includes('group.append(right, rightExtra);'),
    '헤더 오른쪽 묶음(.pb-head-right)이 없다');
  // 공유 버튼은 결과의 어느 판에서나 보이도록 딜량 헤더에 있다 — 빌드 요약 안에 없다
  const share = methodBody(game, 'private buildResultShareButton(): HTMLButtonElement {');
  assert.ok(share.includes('this.orderedOwnedWeaponIdx()') && share.includes('this.weaponDisplayName(i)') && share.includes('this.weaponLevel[i]'),
    '공유 목록이 보유 무기에서 직접 만들어지지 않는다');
  assert.ok(!game.includes('headRight.append(shareBtn)'), '옛 빌드 요약 헤더에 공유 버튼이 남아 있다');
  assert.ok(css.includes('#death-dmg-section .pb-section-head { align-items: center; }'), '딜량 헤더 세로 정렬 규칙이 없다');
});

test('보존 항목 — 일시정지 진화 조합표의 보유 무기 줄·결과 2배 버튼 수량 안내는 건드리지 않는다', () => {
  // 일시정지 「진화 조합표」: 보유 무기 행을 먼저 그리는 부분 그대로
  const pause = methodBody(game, 'private renderPauseBuild(): void');
  assert.ok(pause.includes('// 보유 무기 행 먼저'), '진화 조합표 보유 무기 줄 주석이 사라졌다');
  assert.ok(pause.includes('if (this.weaponLevel[i] <= 0 && this.evolved[i] !== 1) continue;'), '진화 조합표 보유 무기 필터가 바뀌었다');
  assert.ok(pause.indexOf('evoList.appendChild(this.buildEvoRow(i, evo));') < pause.indexOf('미보유 무기 조합식'),
    '진화 조합표 보유 무기 행 순서가 바뀌었다');
  // 결과 2배 버튼의 (+N장) 안내 그대로
  assert.ok(html.includes('id="btn-ad-double"'), 'index.html 에 결과 2배 버튼이 없다');
  assert.ok(game.includes("btn.textContent = t('광고 보고 우표 2배 받기 (+{n}장)', { n: this.runBaseAward });"),
    '결과 2배 버튼의 (+N장) 안내가 바뀌었다');
});
