/**
 * tests/toast-cleanup.test.ts — 토스트 대정리 + 결과 화면(#death-overlay) 개편 회귀 검사.
 *
 * PR #148: 알림형·연출형·튜토리얼·반복 확인 토스트를 전부 지우고,
 * 행동이 필요한 오류·부족·잠금·광고 피드백과 DEV 디버그 토스트만 남긴다.
 * 결과 화면은 줄글(#death-desc) 대신 4칸 수치 그리드 + 압축 해금 칩으로 바꾸고,
 * 스페셜리스트 고유 규칙은 보장·선택 0회면 숨기며, 2배 수령 시 보유 우표를 즉시 갱신한다.
 *
 * 실행 (저장소 루트에서):
 *   npx esbuild tests/toast-cleanup.test.ts --bundle --platform=node --format=esm \
 *     --outfile=/tmp/toast-cleanup.mjs && node --test /tmp/toast-cleanup.mjs
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const game = fs.readFileSync(path.join(root, 'src/game/GameScene.ts'), 'utf8');
const css = fs.readFileSync(path.join(root, 'src/styles/main.css'), 'utf8');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const helpers = fs.readFileSync(path.join(root, 'src/utils/uiHelpers.ts'), 'utf8');
const popupGuard = fs.readFileSync(path.join(root, 'src/ui/PopupGuard.ts'), 'utf8');
const bench = fs.readFileSync(path.join(root, 'src/bench/BenchScene.ts'), 'utf8');

/** `marker` 위치부터 다음 `\n  }` 까지(메서드 본문)를 꺼낸다. */
function methodBody(src: string, signature: string): string {
  const from = src.indexOf(signature);
  assert.ok(from >= 0, `메서드를 찾지 못했다: ${signature}`);
  const to = src.indexOf('\n  }', from);
  assert.ok(to > from, `메서드 끝을 찾지 못했다: ${signature}`);
  return src.slice(from, to);
}

/* ───────────────── 알림형·연출형·튜토리얼 토스트 제거 ───────────────── */
test('제거된 알림형·연출형·튜토리얼 토스트 문구가 GameScene 에 남아 있지 않다', () => {
  const removed = [
    '배달 시작!',
    '이동만 하면 자동 공격!',
    '청록 우표를 모으면 레벨업',
    '붉은 예고 원이 보이면',
    '동그랗게 돌아 지나온 길과',
    '오늘의 특급 배달: ',
    '새 스테이지 해금: ',
    "ch.name + ' 해금 완료!'",
    '업적 달성! ',
    '숙련 의뢰 달성! ',
    '연장 근무 시작!',
    "'단계 — 적이 강해집니다'",
    '보유 장비 최대 — 남은 레벨업',
    '소포 상자 개봉! 승급 조건 미달',
    "showToast('승급! '",
    "showToast('융합! '",
    '레벨업 건너뛰기 —',
    '」 제외 — 이번 판 후보에서',
    'showToast(summary)',
    "'곧 ' + ev.label",
    'showToast(ev.label',
    '물러납니다…',
    '보스 등장! ',
    '처치! 소포 상자 ',
    '의 기세가 거세집니다!',
    '택배 비가 쏟아집니다!',
    '도장 찍기 예고 — 벗어나세요!',
    '부하들을 불러냅니다!',
    "연속 처치! — ",
    '회생 우표 발동!',
    '이어서 달립니다!',
    "'궁극기 · '",
    "'스킬 · '",
    '오버클럭 종료 —',
    '대형 자석 우표!',
    '회복 소포!',
    '황금 모래시계! ',
    '특급 도장 폭탄!',
    "kd.name + ' 파괴'",
    '특급 피버 발동!',
    "showToast('특급 피버 종료')",
    '시간 초과! 긴급 배달이 취소되었습니다',
    '긴급 배달! 수취인 우체통이 나타났습니다',
    '긴급 배달 완료! 기념 우표',
    '님께 배달할 소포를 집었습니다',
    '운반 시간이 지나 소포가 반송됐습니다',
    '완성! 우체국 도감에서 읽어 보세요',
    '님께 전달 — ',
    '소포를 열었습니다 — 편지 조각은 사라지고',
    '지나온 길이 고리로 닫혀 도장 폭발!',
    "showToast('도장 폭발 — '",
    "showToast('시간이 다시 흐릅니다')",
    '엘리트 등장! 반송된 소포가',
    '연장 근무 — 엘리트 등장!',
    "장을 더 받았어요!",
    '이전 배달을 이어갑니다',
  ];
  for (const text of removed) {
    assert.ok(!game.includes(text), `제거된 토스트 문구가 남아 있다: ${text}`);
  }
});

/* ───────────────── 남길 토스트: 오류·부족·잠금·광고 피드백 ───────────────── */
test('오류·부족·잠금·광고 피드백 토스트는 그대로 남는다', () => {
  const kept = [
    'if (saveLoadRes.message) showToast(saveLoadRes.message, 1);',
    'if (res.message) showToast(res.message, 1);',
    "showToast('소리 켜기 실패 · 화면을 한 번 더 눌러 보시고 무음 모드인지 확인해 주세요')",
    "showToast('잠김 · ' + this.stageUnlockText(stage))",
    "'아직 공개되지 않은 강화입니다 — 앞 노드를 먼저 강화하세요'",
    '이미 획득한 전설입니다',
    "' 최대 단계입니다'",
    "'기념 우표가 부족합니다 ('",
    "showToast('이어서 배달할 기록이 없습니다')",
    "showToast('이어서 배달은 ' + MAX_RUN_RESUMES + '회까지만 — 새 배달로 시작해 주세요')",
    "showToast('광고를 끝까지 봐야 우표를 받을 수 있어요')",
    "showToast('광고를 끝까지 봐야 이어서 달릴 수 있어요')",
    "showToast('광고를 불러오지 못했어요')",
    "showToast('잠시만요, 곧 선택할 수 있어요.')",
    "showToast('빌드를 복사했어요')",
  ];
  for (const text of kept) {
    assert.ok(game.includes(text), `남겨야 할 토스트가 사라졌다: ${text}`);
  }
  // 광고 실패 안내 2종(결과 2배·부활)
  assert.equal(game.split("showToast('광고를 불러오지 못했어요')").length - 1, 2);
  // 레벨업 카드 잠금 안내 4곳(리롤·제외·건너뛰기·자동 선택)
  assert.equal(game.split("showToast('잠시만요, 곧 선택할 수 있어요.')").length - 1, 4);
});

test('팝업 가드·디버그 토스트·BenchScene 은 그대로다', () => {
  for (const text of [
    "showToast('잠시만요, 곧 선택할 수 있어요.')",
    "showToast('선택할 카드를 누른 채로 떼어 주세요.')",
  ]) {
    assert.ok(popupGuard.includes(text), `PopupGuard 토스트가 사라졌다: ${text}`);
  }
  // DEV 전용 디버그 토스트 13곳 유지
  assert.equal(game.split("showToast('디버그:").length - 1, 13, '디버그 토스트 수가 바뀌었다');
  // BenchScene 토스트는 손대지 않는다
  assert.ok(bench.includes("showToast(loadRes.message)"), 'BenchScene 토스트가 바뀌었다');
  assert.ok(bench.includes('벤치마크 리포트를 클립보드에 복사했습니다.'), 'BenchScene 토스트가 바뀌었다');
});

test('보스 돌진 예고 토스트 2종만 유일한 경고라 예외로 남긴다', () => {
  assert.ok(game.includes("showToast(t(def.name) + ' 돌진을 준비합니다!')"), '돌진 예고 토스트가 없다');
  assert.ok(game.includes("showToast(t(def.name) + ' 다시 돌진을 준비합니다!')"), '2연속 돌진 예고 토스트가 없다');
});

/* ───────────────── 토스트 정리 · 모달 버튼 침범 방지 ───────────────── */
test('clearToast 를 결과·부활 모달·종료 확인 모달 진입 시 호출한다', () => {
  assert.ok(helpers.includes('export function clearToast(): void'), 'clearToast 구현이 없다');
  assert.ok(helpers.includes("toastBox.classList.remove('show', 'is-over-modal')"), 'clearToast 가 토스트를 숨기지 않는다');
  assert.ok(methodBody(game, 'private endRun(').includes('clearToast();'), 'endRun 에서 clearToast 를 부르지 않는다');
  assert.ok(methodBody(game, 'private openAdReviveOffer()').includes('clearToast();'),
    'openAdReviveOffer 에서 clearToast 를 부르지 않는다');
  assert.ok(methodBody(game, 'private requestExitConfirm()').includes('clearToast();'),
    'requestExitConfirm 에서 clearToast 를 부르지 않는다');
});

test('모달이 열려 있으면 토스트를 위쪽 안전 위치로 올려 액션 버튼을 가리지 않는다', () => {
  assert.ok(helpers.includes("document.querySelector('.overlay:not(.hidden)')"), '모달 표시 판정이 없다');
  assert.ok(helpers.includes("toastBox.classList.toggle('is-over-modal', modalOpen)"), 'is-over-modal 클래스 토글이 없다');
  assert.ok(/#toast-box\.is-over-modal,\s*#game-hud:not\(\.hidden\) ~ #toast-box\.is-over-modal \{/.test(css),
    '모달 열림 토스트 위치 CSS 가 없다');
  const rule = css.slice(css.indexOf('#toast-box.is-over-modal,'));
  assert.ok(rule.includes('top: calc(10px + env(safe-area-inset-top, 0px));'), '토스트 위쪽 위치가 없다');
  assert.ok(rule.includes('bottom: auto;'), '토스트 하단 앵커가 해제되지 않는다');
});

/* ───────────────── 결과 화면 개편 ───────────────── */
test('결과 화면 줄글 #death-desc 를 없애고 핵심 수치 4칸 그리드로 바꿨다', () => {
  assert.ok(!html.includes('death-desc'), 'index.html 에 #death-desc 가 남아 있다');
  assert.ok(!game.includes('death-desc'), 'GameScene 에 death-desc 참조가 남아 있다');
  for (const id of ['death-stats', 'death-stat-survival', 'death-stat-level', 'death-stat-kills',
    'death-stat-stamps', 'death-stat-owned', 'death-stat-overtime']) {
    assert.ok(html.includes(`id="${id}"`), `index.html 에 #${id} 가 없다`);
  }
  // 결과 화면 해금 칩(#death-unlocks)은 제거됐다 (2026-12-24 동현 님 지시)
  assert.ok(!html.includes('death-unlocks'), 'index.html 에 #death-unlocks 가 남아 있다');
  assert.ok(!game.includes('death-unlocks'), 'GameScene 에 death-unlocks 참조가 남아 있다');
  assert.ok(!css.includes('death-unlock'), 'CSS 에 death-unlock 규칙이 남아 있다');
  assert.equal((html.match(/class="death-stat(?: |")/g) ?? []).length, 4, '수치 칸이 4개가 아니다');
  for (const label of ['>생존<', '>레벨<', '>처치<', '>우표<']) {
    assert.ok(html.includes(label), `수치 라벨이 없다: ${label}`);
  }
  const stats = css.slice(css.indexOf('.death-stats {'));
  assert.ok(stats.includes('grid-template-columns: repeat(4, minmax(0, 1fr));'), '데스크톱 4열 그리드가 없다');
  assert.ok(css.includes('@media (max-width: 460px) {\n  .death-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }'),
    '모바일 2×2 그리드 규칙이 없다');
});

test('결과 수치 갱신은 4칸 칸값과 보유 우표를 갱신하고 2배 수령 뒤 즉시 다시 그린다', () => {
  const fn = methodBody(game, 'private refreshResultStats(): void');
  for (const piece of [
    "setText('death-stat-survival', t('{m}분 {s}초', { m: mm, s: ss }));",
    "setText('death-stat-level', 'Lv.' + this.level);",
    "setText('death-stat-kills', this.kills.toLocaleString('ko-KR'));",
    "setText('death-stat-stamps', '+' + this.resultAwardTotal.toLocaleString('ko-KR'));",
    "setText('death-stat-owned', t('보유 {n}', { n: this.save.data.commemorativeStamps.toLocaleString('ko-KR') }));",
  ]) {
    assert.ok(fn.includes(piece), `refreshResultStats 에 빠진 갱신이 있다: ${piece}`);
  }
  assert.ok(!fn.includes('renderResultUnlockChips'), 'refreshResultStats 가 제거된 해금 칩을 그리고 있다');
  assert.ok(methodBody(game, 'private endRun(').includes('this.refreshResultStats();'), 'endRun 이 수치를 그리지 않는다');
  const doubleFn = methodBody(game, 'private async onAdDoubleClick()');
  const addAt = doubleFn.indexOf('this.resultAwardTotal += bonus;');
  const refreshAt = doubleFn.indexOf('this.refreshResultStats();');
  assert.ok(addAt >= 0 && refreshAt > addAt, '2배 수령 뒤 보유 우표 갱신(refreshResultStats)이 없다');
  assert.ok(!game.includes('refreshResultDesc'), '옛 refreshResultDesc 가 남아 있다');
  assert.ok(!game.includes('nextUnlockGoalText'), '옛 nextUnlockGoalText(줄글)가 남아 있다');
});

test('결과 화면 해금 칩을 없애되 런 종료 시 해금 판정(저장)은 그대로 수행한다', () => {
  assert.ok(!game.includes('renderResultUnlockChips'), '해금 칩 렌더 메서드가 남아 있다');
  assert.ok(!game.includes('resultUnlockedStageName'), '해금 칩용 필드가 남아 있다');
  for (const text of ['다음 맵 · ', '다음 배달원 · ', '해금 가능 · 배달원', '해금 완료 · ']) {
    assert.ok(!game.includes(text), `해금 칩 문구가 남아 있다: ${text}`);
  }
  const endRun = methodBody(game, 'private endRun(');
  assert.ok(endRun.includes('this.checkStageUnlock();'), 'endRun 의 해금 판정 호출이 사라졌다');
});

test('스페셜리스트 고유 규칙은 보장·선택 0회면 숨기고 1회 이상만 간결하게 보여 준다', () => {
  const fn = methodBody(game, 'private buildCharacterRuleResultRow(): HTMLElement | null');
  assert.ok(fn.includes("r.kind === 'specialist'\n      && this.ruleMinjunGuaranteeCount === 0 && this.ruleMinjunPickedCount === 0"),
    '스페셜리스트 0회 숨김 조건이 없다');
  assert.ok(fn.includes('return null;'), '0회일 때 행을 숨기지 않는다');
  assert.ok(fn.includes("tag.textContent = t(r.name);"), '간결한 규칙 이름 표기가 없다');
  assert.ok(fn.includes("' · 보장 ' + this.ruleMinjunGuaranteeCount +"), '보장 횟수 간결 표기가 없다');
  assert.ok(fn.includes("'회 · 선택 ' + this.ruleMinjunPickedCount + '회'"), '선택 횟수 간결 표기가 없다');
  assert.ok(fn.includes("' — 대시 ' + this.ruleHangyeolDashes"), '다른 배달원 규칙 요약은 그대로 남아야 한다');
  const report = methodBody(game, 'private renderDeathReport(): void');
  assert.ok(report.includes('const ruleRow = this.buildCharacterRuleResultRow();'), '결과 리포트가 null 행을 처리하지 않는다');
  assert.ok(report.includes('if (ruleRow) parts.push(ruleRow);'), '결과 리포트가 숨김(null) 행을 걸러내지 않는다');
});
