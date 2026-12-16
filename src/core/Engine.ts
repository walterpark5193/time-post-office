import type { EngineConfig } from '../config/types';
import { startGameScene } from '../game/GameScene';
import { initMainMenu } from '../ui/MenuController';

/**
 * [MODULE: src/core/Engine.ts]
 * 본게임 엔트리. 벤치 전용 HUD·컨트롤을 숨기고 메인 메뉴 흐름과 플레이 코어를 시작한다.
 * 벤치 코드는 정적 import 하지 않는다 — ?bench=1 동적 청크로만 로드된다.
 */
export function startMainGame(cfg: EngineConfig): void {
  document.getElementById('bench-hud')?.classList.add('hidden');
  document.getElementById('top-nav')?.classList.add('hidden');
  document.getElementById('btn-pause-to-save')?.classList.add('hidden');

  const pill = document.getElementById('mode-pill');
  if (pill) pill.textContent = '시간 우체국';

  const title = document.querySelector<HTMLElement>('#start-overlay .modal-title');
  if (title) title.textContent = '시간 우체국';

  const desc = document.getElementById('start-desc');
  if (desc) {
    desc.textContent = '전하지 못한 마음을 배달합니다.';
  }

  const isCoarsePointer =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;

  const startBtn = document.getElementById('btn-start-bench');
  if (startBtn) startBtn.textContent = '배달 출발!';

  const menu = initMainMenu(isCoarsePointer, cfg.game.characters[0]?.name ?? '');
  startGameScene(cfg);
  queueMicrotask(() => {
    menu.syncSelectionSummary();
  });
}
