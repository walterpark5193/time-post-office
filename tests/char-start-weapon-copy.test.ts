/**
 * tests/char-start-weapon-copy.test.ts — 배달원 선택 카드 「시작 무기」 줄 꼬리 제거 +
 * 스페셜리스트 고유 규칙 문구 교체 회귀 검사 (2026-12-24).
 *
 * ① 배달원 선택 카드 「시작 무기」 줄 — 무기 이름만 남기고 뒤의 설명 꼬리(` — ` + ch.desc)를 뺀다.
 *   · 잠긴 배달원은 기존 `???` 가림 그대로 · 도감 「배달원」 탭 설명(ch.desc)과 engine.json desc 는 그대로.
 * ② 스페셜리스트(민준) 고유 규칙 — 「고유 규칙: 레벨업마다 보유 무기 강화 카드 N장 확정」.
 *   · 수치는 engine.json rule.guaranteedOwnedWeaponCards 에서 읽는다(하드코딩 금지).
 *   · 같은 함수(formatCharacterRuleDesc)를 쓰는 세 화면(배달원 선택·도감 배달원 탭·일시정지 #pause-rule)에 반영.
 *   · HUD 규칙 칩 스페셜리스트도 「확정」 용어로 통일(「보장」 없음).
 * ③ 한결(dashInk) 고유 규칙 — 「대시 경로에 잉크(N초 · 피해 N)」 (숫자는 engine.json 참조).
 * ④ 레코(routeMaster) 고유 규칙 — 「고리 최소 크기 -N%」 (숫자는 engine.json 참조).
 *   · 한결·레코 HUD 문구·다른 3명(제시·엘리자베스·노바) 규칙·HUD 문구·결과 화면 「보장 N회 · 선택 N회」 카운터 행은 그대로.
 *
 * 실행 (저장소 루트에서):
 *   npx esbuild tests/char-start-weapon-copy.test.ts --bundle --platform=node --format=esm \
 *     --outfile=/tmp/char-start-weapon-copy.mjs && node --test /tmp/char-start-weapon-copy.mjs
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const read = (rel: string): string => fs.readFileSync(path.join(root, rel), 'utf8');
const html = read('index.html');
const game = read('src/game/GameScene.ts');
const engine = JSON.parse(read('src/config/engine.json'));

function methodBody(src: string, signature: string): string {
  const from = src.indexOf(signature);
  assert.ok(from >= 0, `메서드를 찾지 못했다: ${signature}`);
  const to = src.indexOf('\n  }\n', from);
  assert.ok(to > from, `메서드 끝을 찾지 못했다: ${signature}`);
  return src.slice(from, to);
}
const stripComments = (s: string): string => s.replace(/\/\/.*$/gm, '');
const squash = (s: string): string => s.replace(/\s+/g, ' ').trim();

/* ① 배달원 선택 카드 「시작 무기」 줄 — 무기 이름만 */
test('배달원 선택 「시작 무기」 줄 — 무기 이름만 남고 뒤의 설명 꼬리(— ch.desc)는 없다', () => {
  const fn = methodBody(game, 'private renderCharacterSelect(): void');
  const code = stripComments(fn);
  // 해금 카드: '시작 무기: ' + 무기 이름 (폴백 startWeaponId 유지), 그 뒤 아무것도 붙이지 않는다
  const flat = squash(code);
  assert.ok(
    flat.includes("sub.textContent = unlocked ? '시작 무기: ' + (weapon ? t(weapon.name) : ch.startWeaponId) : '???';"),
    '시작 무기 줄이 무기 이름만 남긴 형태가 아니다',
  );
  assert.ok(code.includes("'시작 무기: ' + (weapon ? t(weapon.name) : ch.startWeaponId)"),
    '시작 무기 접두·무기 이름(폴백 startWeaponId 포함) 조립이 바뀌었다');
  assert.ok(!code.includes('ch.desc'), '배달원 선택 카드에 ch.desc 설명 꼬리가 남아 있다');
  assert.ok(!/시작 무기:[^\n]*—/.test(code), '시작 무기 줄에 「—」 구분 꼬리가 남아 있다');
  // 잠긴 배달원은 기존 ??? 가림 그대로
  assert.ok(flat.includes(": '???';"), '잠긴 배달원 ??? 가림이 사라졌다');
  assert.ok(code.includes("sub.className = 'char-sub' + (unlocked ? '' : ' obscured');"),
    '잠김 obscured 클래스 처리가 바뀌었다');
});

test('engine.json 캐릭터 desc 6종은 그대로 남아 있고, 시작 무기 줄에는 쓰이지 않는다', () => {
  const chars = engine.game.characters;
  assert.equal(chars.length, 6);
  for (const ch of chars) {
    assert.equal(typeof ch.desc, 'string', `${ch.id}.desc 타입이 바뀌었다`);
    assert.ok(ch.desc.length > 0, `${ch.id}.desc 가 비었다`);
  }
  // 도감 「배달원」 탭 설명은 ch.desc 그대로
  const codex = stripComments(methodBody(game, 'private buildCodexCharacters(): HTMLElement {'));
  assert.ok(codex.includes('if (unlocked) appendHighlightedText(desc, t(ch.desc));'),
    '도감 배달원 탭 설명(ch.desc) 렌더가 바뀌었다');
  assert.ok(codex.includes("else desc.textContent = '???';"), '도감 잠김 ??? 가림이 바뀌었다');
});

/* ② 스페셜리스트 고유 규칙 문구 */
test('스페셜리스트 고유 규칙 — 「레벨업마다 보유 무기 강화 카드 N장 확정」, 수치는 engine.json 참조', () => {
  const fn = stripComments(methodBody(game, 'private formatCharacterRuleDesc(ch: CharacterDef): string {'));
  assert.ok(fn.includes("return '고유 규칙: 레벨업마다 보유 무기 강화 카드 ' + r.guaranteedOwnedWeaponCards + '장 확정';"),
    '스페셜리스트 고유 규칙 문구가 새 문구가 아니다');
  assert.ok(!fn.includes('보유 무기 강화 보장'), '옛 문구(보유 무기 강화 보장)가 남아 있다');
  // 수치 하드코딩 금지 — '카드 1장 확정' 같은 숫자 리터럴 금지
  assert.ok(!/'고유 규칙: 레벨업마다 보유 무기 강화 카드 \d+장 확정'/.test(fn),
    '스페셜리스트 보장 장수가 하드코딩됐다');
  // engine.json 민준 = 스페셜리스트, 보장 장수 숫자
  const minjun = engine.game.characters.find((c: { id: string }) => c.id === 'minjun');
  assert.equal(minjun.rule.kind, 'specialist');
  assert.equal(minjun.rule.name, '스페셜리스트');
  assert.ok(Number.isInteger(minjun.rule.guaranteedOwnedWeaponCards), 'guaranteedOwnedWeaponCards 가 정수가 아니다');
});

test('한결 dashInk 고유 규칙 — 「대시 경로에 잉크(N초 · 피해 N)」, 수치는 engine.json 참조', () => {
  const fn = stripComments(methodBody(game, 'private formatCharacterRuleDesc(ch: CharacterDef): string {'));
  const flat = squash(fn);
  assert.ok(
    flat.includes("return '고유 규칙: 대시 쿨타임 -' + Math.round(r.dashCooldownReduction * 100) + '% · 대시 경로에 잉크(' + r.inkDurationSec + '초 · 피해 ' + r.inkDamage + ')';")
      || flat.includes("return '고유 규칙: 대시 쿨타임 -' + Math.round(r.dashCooldownReduction * 100) + '% · 대시 경로에 잉크(' + r.inkDurationSec + '초 · 피해 ' + r.inkDamage + ')';"),
    '한결 dashInk 규칙 문구가 새 문구가 아니다',
  );
  const dashBlock = fn.slice(fn.indexOf("case 'dashInk':"), fn.indexOf("case 'lightLoadout':"));
  assert.ok(dashBlock.includes("'% · 대시 경로에 잉크(' + r.inkDurationSec + '초 · 피해 ' + r.inkDamage + ')'; ".trim())
    || dashBlock.replace(/\s+/g, ' ').includes("'% · 대시 경로에 잉크(' + r.inkDurationSec + '초 · 피해 ' + r.inkDamage + ')';"),
    '「대시 경로에 잉크 … 초 · 피해」 조립이 바뀌었다');
  assert.ok(!dashBlock.includes('경로 잉크('), '옛 「경로 잉크(」 문구가 남아 있다');
  assert.ok(!dashBlock.includes('초, 피해'), '옛 「초, 피해」 문구가 남아 있다');
  // 숫자는 engine.json 참조 (하드코딩 금지)
  assert.ok(dashBlock.includes('r.dashCooldownReduction') && dashBlock.includes('r.inkDurationSec') && dashBlock.includes('r.inkDamage'),
    'dashInk 숫자가 engine.json 참조가 아니다');
  assert.ok(!/대시 경로에 잉크\(\d+초/.test(dashBlock), 'dashInk 숫자가 하드코딩됐다');
  const hangyeol = engine.game.characters.find((c: { id: string }) => c.id === 'hangyeol');
  assert.equal(hangyeol.rule.kind, 'dashInk');
});

test('레코 routeMaster 고유 규칙 — 「고리 최소 크기 -N%」, 수치는 engine.json 참조', () => {
  const fn = stripComments(methodBody(game, 'private formatCharacterRuleDesc(ch: CharacterDef): string {'));
  const flat = squash(fn);
  assert.ok(
    flat.includes("return '고유 규칙: 배달 노선 피해 +' + Math.round(r.routeDamageBonus * 100) + '% · 고리 최소 크기 -' + Math.round(r.loopThresholdReduction * 100) + '%';"),
    '레코 routeMaster 규칙 문구가 새 문구가 아니다',
  );
  const routeBlock = fn.slice(fn.indexOf("case 'routeMaster':"), fn.indexOf("case 'overclockFever':"));
  assert.ok(routeBlock.includes("'% · 고리 최소 크기 -'"), '「고리 최소 크기 -」 문구가 없다');
  assert.ok(!routeBlock.includes('고리 기준'), '옛 「고리 기준」 문구가 남아 있다');
  assert.ok(routeBlock.includes('r.routeDamageBonus') && routeBlock.includes('r.loopThresholdReduction'),
    'routeMaster 숫자가 engine.json 참조가 아니다');
  assert.ok(!/고리 최소 크기 -\d+%/.test(routeBlock), 'routeMaster 숫자가 하드코딩됐다');
  const reco = engine.game.characters.find((c: { id: string }) => c.id === 'reco');
  assert.equal(reco.rule.kind, 'routeMaster');
});

test('다른 3명(제시·엘리자베스·노바) 고유 규칙 문구는 그대로다', () => {
  const fn = stripComments(methodBody(game, 'private formatCharacterRuleDesc(ch: CharacterDef): string {'));
  assert.ok(fn.includes("return '고유 규칙: 무기 ' + r.maxWeapons + '종 이하 시 1종당 피해 +' +"), '제시 lightLoadout 문구가 바뀌었다');
  assert.ok(fn.includes("return '고유 규칙: 피격 시 받은 피해 ' +"), '엘리자베스 thorns 문구가 바뀌었다');
  assert.ok(fn.includes("'% 반사';"), '엘리자베스 반사 문구가 바뀌었다');
  assert.ok(fn.includes("return '고유 규칙: 피버 지속 +' + r.feverDurationBonusSec +"), '노바 overclockFever 문구가 바뀌었다');
});

test('같은 함수를 쓰는 세 화면(배달원 선택·도감 배달원 탭·일시정지 #pause-rule) 모두 formatCharacterRuleDesc 를 쓴다', () => {
  const select = stripComments(methodBody(game, 'private renderCharacterSelect(): void'));
  assert.ok(select.includes('const ruleDesc = this.formatCharacterRuleDesc(ch);'),
    '배달원 선택 카드 규칙 줄이 formatCharacterRuleDesc 를 쓰지 않는다');
  assert.ok(select.includes('appendHighlightedText(ruleTxt, ruleValue);'),
    '배달원 선택 카드 규칙 줄 본문 값(접두 제거)을 그리지 않는다');
  assert.ok(select.includes("ruleTxt.className = 'char-rule-value';"),
    '배달원 선택 카드 규칙 줄이 라벨 칩+값 구조가 아니다 (PR #157)');
  const codex = stripComments(methodBody(game, 'private buildCodexCharacters(): HTMLElement {'));
  assert.ok(codex.includes('const ruleDesc = this.formatCharacterRuleDesc(ch);'),
    '도감 배달원 탭 규칙 줄이 formatCharacterRuleDesc 를 쓰지 않는다');
  assert.ok(codex.includes('appendHighlightedText(ruleValueEl, ruleValue);'),
    '도감 배달원 탭 규칙 줄 본문 값(접두 제거)을 그리지 않는다');
  assert.ok(codex.includes("ruleValueEl.className = 'codex-rule-value';"),
    '도감 배달원 탭 규칙 줄이 라벨 칩+값 구조가 아니다 (PR #157)');
  const pause = stripComments(methodBody(game, 'private pauseGame(reason: string): void {'));
  assert.ok(pause.includes("const pauseRule = document.getElementById('pause-rule');"),
    '일시정지 모달이 #pause-rule 을 찾지 않는다');
  assert.ok(pause.includes('if (pauseRule) pauseRule.textContent = this.formatCharacterRuleDesc(ch);'),
    '일시정지 모달 규칙 줄이 formatCharacterRuleDesc 를 쓰지 않는다');
  assert.ok(html.includes('id="pause-rule"'), 'index.html 에 #pause-rule 이 없다');
});

test('인게임 HUD 규칙 칩 스페셜리스트 — 「확정」 용어로 통일, 「보장」 없음, valA 0 은 기존 문구 유지', () => {
  const hud = game.lastIndexOf('case RULE_SPECIALIST:');
  assert.ok(hud >= 0, 'HUD 규칙 칩 스페셜리스트 분기가 없다');
  const hudSlice = stripComments(game.slice(hud, game.indexOf('break;', hud)));
  assert.ok(hudSlice.includes("ruleName + ' · 강화 카드 확정! (' + this.ruleMinjunGuaranteeCount + '회)'"),
    'HUD 규칙 칩 발동 문구(valA 2)가 새 문구가 아니다');
  assert.ok(hudSlice.includes("ruleName + ' · 강화 카드 1장 확정'"),
    'HUD 규칙 칩 활성 문구(valA 1)가 새 문구가 아니다');
  assert.ok(hudSlice.includes("ruleName + ' · 보유 무기 모두 최대 레벨'"),
    'HUD 규칙 칩 valA 0 문구가 바뀌었다');
  assert.ok(!hudSlice.includes('보장'), 'HUD 규칙 칩 스페셜리스트 문구에 「보장」이 남아 있다');
  // 다른 규칙 종류 HUD 문구는 그대로 (동현 님 결정 대기 — 이번 PR 범위 밖)
  assert.ok(game.includes("ruleName + ' · 경로 잉크 자국 발동!'"), '한결 HUD 문구가 바뀌었다');
  assert.ok(game.includes("ruleName + ' · 피해 +' + valB + '% (' + valA + '/' + this.ruleJesseMaxWeapons + '종)'"), '제시 HUD 문구가 바뀌었다');
  assert.ok(game.includes("ruleName + ' · 반사 발동 ' + (valA / 10).toFixed(1) + 's'"), '엘리자베스 HUD 문구가 바뀌었다');
  assert.ok(game.includes("ruleName + ' · 고리 발동! (' + this.routeBursts + '회)'"), '레코 HUD 문구가 바뀌었다');
  assert.ok(game.includes("ruleName + ' · 발동 ' + (valA / 10).toFixed(1) + 's (쿨 -' + Math.round(this.ruleNovaExtraHaste * 100) + '%)'"), '노바 HUD 문구가 바뀌었다');
});

test('범위 밖 보존 — 결과 화면 「보장 N회 · 선택 N회」 카운터 행은 그대로', () => {
  const res = stripComments(methodBody(game, 'private buildCharacterRuleResultRow(): HTMLElement | null {'));
  assert.ok(res.includes("detail = ' · 보장 ' + this.ruleMinjunGuaranteeCount +"), '결과 화면 보장 카운터가 바뀌었다');
  assert.ok(res.includes("'회 · 선택 ' + this.ruleMinjunPickedCount + '회';"), '결과 화면 선택 카운터가 바뀌었다');
});
