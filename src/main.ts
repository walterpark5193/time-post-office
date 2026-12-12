import './styles/main.css';
import { CONFIG } from './config/loadConfig';
import { startMainPlaceholder } from './core/Engine';

/**
 * [MODULE: src/main.ts]
 * ?bench=1 쿼리일 때만 벤치 씬을 동적 import 한다.
 * → 프로덕션 본게임 번들에 벤치 코드(BenchScene·BenchMetrics·벤치 HUD)가 들어가지 않는다.
 */
async function bootstrap(): Promise<void> {
  const params = new URLSearchParams(window.location.search);
  if (params.get('bench') === '1') {
    const { startBenchScene } = await import('./bench/BenchScene');
    startBenchScene(CONFIG);
    return;
  }
  startMainPlaceholder(CONFIG);
}

if (document.readyState === 'loading') {
  window.addEventListener('DOMContentLoaded', () => {
    void bootstrap();
  });
} else {
  void bootstrap();
}
