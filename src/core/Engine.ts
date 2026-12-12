import type { EngineConfig } from '../config/types';

/**
 * [MODULE: src/core/Engine.ts]
 * 본게임 엔트리. Phase 0 저장소에는 아직 본게임 루프가 없으므로(1단계에서 추가),
 * 벤치 전용 HUD·컨트롤을 숨기고 `?bench=1` 로 들어가는 안내만 남긴다.
 * 벤치 코드는 이 파일에 정적 import 되지 않는다 — 본게임 번들에서 완전히 제외된다.
 */
export function startMainPlaceholder(cfg: EngineConfig): void {
  document.getElementById('bench-hud')?.classList.add('hidden');
  document.getElementById('top-nav')?.classList.add('hidden');

  const pill = document.getElementById('mode-pill');
  if (pill) pill.textContent = 'TIME POST OFFICE · PHASE 0 (Vite + TS)';

  const title = document.querySelector<HTMLElement>('#start-overlay .modal-title');
  if (title) title.textContent = '엔진 뼈대 — 벤치 씬 분리 완료';

  const desc = document.getElementById('start-desc');
  if (desc) {
    desc.textContent =
      '본게임 루프는 1단계에서 붙습니다. 지금은 ?bench=1 에서만 스트레스 벤치가 로드됩니다.';
  }

  const infoBox = document.querySelector<HTMLElement>('#start-overlay .info-box');
  if (infoBox) {
    infoBox.innerHTML =
      '<div>• <b>벤치:</b> 주소 끝에 <code>?bench=1</code> — 적 ' +
      cfg.bench.targetEnemies +
      ' · 투사체 ' +
      cfg.bench.targetProjectiles +
      ' · 우표 ' +
      cfg.bench.targetStamps +
      '</div>' +
      '<div>• <b>PC:</b> WASD / 방향키 이동, ESC / P 일시정지</div>' +
      '<div>• <b>모바일:</b> 화면 터치 위치에 플로팅 조이스틱</div>';
  }

  const startBtn = document.getElementById('btn-start-bench');
  if (startBtn) {
    startBtn.textContent = '벤치마크 열기 (?bench=1)';
    startBtn.addEventListener('pointerup', () => {
      const url = new URL(window.location.href);
      url.searchParams.set('bench', '1');
      window.location.href = url.toString();
    });
  }
}
