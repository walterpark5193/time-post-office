import type { EngineConfig } from '../config/types';
import { startGameScene } from '../game/GameScene';

/**
 * [MODULE: src/core/Engine.ts]
 * 본게임 엔트리 (2단계 진화·보스·메타). 벤치 전용 HUD·컨트롤을 숨기고 플레이 코어를 시작한다.
 * 벤치 코드는 정적 import 하지 않는다 — ?bench=1 동적 청크로만 로드된다.
 */
export function startMainGame(cfg: EngineConfig): void {
  document.getElementById('bench-hud')?.classList.add('hidden');
  document.getElementById('top-nav')?.classList.add('hidden');
  document.getElementById('btn-pause-to-save')?.classList.add('hidden');

  const pill = document.getElementById('mode-pill');
  if (pill) pill.textContent = 'TIME POST OFFICE · 2단계 진화·보스';

  const title = document.querySelector<HTMLElement>('#start-overlay .modal-title');
  if (title) title.textContent = '시간 우체국 — 새벽까지 배달하라';

  const desc = document.getElementById('start-desc');
  if (desc) {
    desc.textContent =
      '이동만 조작하면 공격은 자동입니다. 캐릭터를 고르고, 무기 Lv.8 + 패시브 + 소포 상자로 진화하세요.';
  }

  const infoBox = document.querySelector<HTMLElement>('#start-overlay .info-box');
  if (infoBox) {
    infoBox.innerHTML =
      '<div>• <b>PC:</b> WASD / 방향키 이동, ESC / P 일시정지</div>' +
      '<div>• <b>모바일:</b> 화면 터치 위치에 플로팅 조이스틱</div>' +
      '<div>• <b>보스:</b> 7:00 반송왕 · 13:00 망각의 사서 (처치 시 소포 상자 3개)</div>' +
      '<div>• <b>목표:</b> 사서 처치 즉시 클리어, 또는 15:00 생존 클리어</div>';
  }

  const startBtn = document.getElementById('btn-start-bench');
  if (startBtn) startBtn.textContent = '배달 시작';

  startGameScene(cfg);
}
