/**
 * tests/toggle-toast.test.ts — 토글 버튼 상태 확인 토스트 제거 회귀 검사.
 *
 * 설정·맵 선택의 토글 버튼 7종은 버튼 자체(라벨·aria-pressed·칩)가 상태를 보여 주므로
 * 누를 때마다 상태를 알려 주는 showToast 호출을 두지 않는다.
 * 상태 저장·UI 동기화·오디오 unlock·shake 리셋 로직은 그대로 남아 있어야 하고,
 * 토스트 시스템과 남길 토스트(오류·잠금 피드백·디버그 등)는 유지된다.
 * (PR #148 토스트 대정리 뒤 — 시작 안내·진화 같은 알림형 토스트는 제거됐다)
 *
 * 실행 (저장소 루트에서):
 *   npx esbuild tests/toggle-toast.test.ts --bundle --platform=node --format=esm \
 *     --outfile=/tmp/toggle-toast.mjs && node --test /tmp/toggle-toast.mjs
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const game = fs.readFileSync(path.join(root, 'src/game/GameScene.ts'), 'utf8');

/** `getElementById('<id>')?.addEventListener(...)` 핸들러 본문(여는 줄부터 닫는 `    });` 까지)을 꺼낸다. */
function handlerBody(id: string): string {
  const marker = `document.getElementById('${id}')?.addEventListener(`;
  const from = game.indexOf(marker);
  assert.ok(from >= 0, `${id} 핸들러를 찾지 못했다`);
  const to = game.indexOf('\n    });', from);
  assert.ok(to > from, `${id} 핸들러 끝을 찾지 못했다`);
  return game.slice(from, to);
}

const TOGGLE_HANDLERS: Array<{ id: string; keep: string[] }> = [
  { id: 'btn-night-surcharge', keep: ['AppStorage.setItem', 'syncNightSurchargeUi()'] },
  { id: 'btn-bgm-toggle', keep: ['AppStorage.setItem', 'this.audio.unlock()', 'this.startStageBgm()', 'renderStageSelect()'] },
  { id: 'btn-sfx-toggle', keep: ['AppStorage.setItem', 'this.audio.unlock()', 'renderStageSelect()'] },
  { id: 'btn-effect-toggle', keep: ['AppStorage.setItem', 'renderStageSelect()'] },
  { id: 'btn-damage-toggle', keep: ['AppStorage.setItem', 'renderStageSelect()'] },
  { id: 'btn-shake-toggle', keep: ['AppStorage.setItem', 'this.shakeTimeLeft = 0', 'renderStageSelect()'] },
  { id: 'btn-juice-toggle', keep: ['AppStorage.setItem', 'resetJuiceState()', 'syncJuiceToggleUi()'] },
];

test('토글 버튼 7종 핸들러는 상태 확인 토스트를 띄우지 않는다', () => {
  for (const { id } of TOGGLE_HANDLERS) {
    const body = handlerBody(id);
    assert.ok(!body.includes('showToast'), `${id} 핸들러에 showToast 가 남아 있다`);
  }
  for (const expr of [
    'showToast(this.nightSurcharge',
    'showToast(this.audio.bgmMuted',
    'showToast(this.audio.sfxMuted',
    'showToast(this.effectDim',
    'showToast(this.damageNumbers',
    'showToast(this.screenShake',
    'showToast(this.juiceFx',
  ]) {
    assert.ok(!game.includes(expr), `토글 확인 토스트 호출이 남아 있다: ${expr}`);
  }
  for (const toastText of ['야간 할증 켜짐', '야간 할증 꺼짐', '배경 음악 꺼짐', '배경 음악 켜짐', '화면 효과 옅게 표시', '화면 효과 보통 표시', '데미지 숫자 켜짐', '데미지 숫자 꺼짐', '화면 흔들림 켜짐', '화면 흔들림 꺼짐', '타격 연출 켜짐', '타격 연출 꺼짐']) {
    assert.ok(!game.includes(toastText), `토글 확인 토스트 문구가 남아 있다: ${toastText}`);
  }
});

test('토글 버튼 자체가 상태를 표시하는 라벨은 그대로 남는다', () => {
  for (const label of ["'음악 꺼짐' : '음악 켜짐'", "'효과음 꺼짐' : '효과음 켜짐'", "'숫자 켜짐' : '숫자 꺼짐'", "'흔들림 켜짐' : '흔들림 꺼짐'", "'연출 켜짐' : '연출 꺼짐'"]) {
    assert.ok(game.includes(label), `토글 상태 라벨이 사라졌다: ${label}`);
  }
});

test('토글 핸들러의 저장·동기화·오디오·리셋 로직은 그대로 남는다', () => {
  for (const { id, keep } of TOGGLE_HANDLERS) {
    const body = handlerBody(id);
    for (const piece of keep) {
      assert.ok(body.includes(piece), `${id} 핸들러에 ${piece} 가 없다`);
    }
  }
});

test('토스트 시스템과 남길 토스트(오류·잠금 피드백·디버그)는 유지된다', () => {
  assert.ok(game.includes("from '../utils/uiHelpers'"), 'uiHelpers import 가 없다');
  assert.ok(/\bshowToast\(/.test(game), '남은 showToast 호출이 없다');
  // PR #148 토스트 대정리: 시작 안내·진화 알림형 토스트는 사라지고, 오류·잠금 피드백과 디버그 토스트만 남는다
  assert.ok(!game.includes("' 배달 시작!'"), '배달 시작 토스트가 남아 있다');
  assert.ok(!game.includes("showToast('진화! '"), '진화 토스트가 남아 있다');
  assert.ok(game.includes("showToast('잠김 · ' + this.stageUnlockText(stage))"), '잠김 피드백 토스트가 없다');
  assert.ok(game.includes("showToast('디버그: 적 '"), '디버그 토스트가 없다');
  const toastBox = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.ok(toastBox.includes('id="toast-box"'), '#toast-box 요소가 없다');
  const helpers = fs.readFileSync(path.join(root, 'src/utils/uiHelpers.ts'), 'utf8');
  assert.ok(helpers.includes('export function showToast'), 'showToast 구현이 없다');
});
