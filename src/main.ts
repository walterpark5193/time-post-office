import './styles/main.css';
import { CONFIG } from './config/loadConfig';
import { startMainGame } from './core/Engine';
import { AppStorage } from './save/AppStorage';
import { logAppOpen } from './analytics/Analytics';
import { initI18n, applyStaticI18n, bindLanguageSelect } from './i18n';
import { initAutoFit } from './utils/autofit';

declare global {
  interface Window {
    /** index.html 인라인 부트 감시(10초 뒤 새로고침 안내) 해제 핸들 */
    __bootFallback?: { clear: () => void };
  }
}

/**
 * vite.config.ts define 상수 — 웹 빌드에서는 true, 앱인토스(토스) 타깃 빌드에서는 false.
 * 토스 타깃에서는 아래 if가 상수로 접혀 BenchScene 동적 청크가 번들에 포함되지 않는다.
 */
declare const __ENABLE_BENCH__: boolean;

/**
 * 부트 완료 표시 — index.html의 10초 새로고침 안내 타이머를 끄고 안내를 숨긴다.
 * 번들 로드·실행 자체가 실패하면 이 함수가 불리지 않아 안내가 그대로 남는다.
 */
function clearBootFallback(): void {
  window.__bootFallback?.clear();
}

/**
 * [MODULE: src/main.ts]
 * ?bench=1 쿼리일 때만 벤치 씬을 동적 import 한다.
 * → 프로덕션 본게임 번들에 벤치 코드(BenchScene·BenchMetrics·벤치 HUD)가 들어가지 않는다.
 * 게임 시작 전에 AppStorage.preloadAll() 로 저장 키 전수를 비동기로 읽어 메모리 캐시에 올린다
 * (SaveManager.load()·GameScene 생성자가 동기 getItem 으로 바로 읽을 수 있게 — 실패·시간 초과여도
 *  캐시된 값/기본값으로 게임은 멈추지 않는다).
 */
async function bootstrap(): Promise<void> {
  try {
  AppStorage.installFlushHooks();
  // 저장소 preload — GameScene 생성(SaveManager.load) 전에 반드시 끝낸다.
  await AppStorage.preloadAll();
  // i18n — 저장된 언어 → window.__TPO_LOCALE__ → navigator.language → ko.
  // 정적 문구(data-i18n)를 칠하고, 자동 축소([data-autofit])를 걸고, 설정의 언어 선택을 연결한다.
  initI18n();
  applyStaticI18n(document);
  bindLanguageSelect();
  initAutoFit();
  // 지표 로깅: 부팅 1회 app_open (D1·활성일 판정, 로컬 전용)
  logAppOpen();
  const params = new URLSearchParams(window.location.search);
  // ?bench=1 벤치 씬(동적 import) — 토스 타깃에서는 __ENABLE_BENCH__=false 상수로 접혀 제외된다.
  if (__ENABLE_BENCH__ && params.get('bench') === '1') {
    const { startBenchScene } = await import('./bench/BenchScene');
    startBenchScene(CONFIG);
    clearBootFallback();
    return;
  }
  startMainGame(CONFIG);
  clearBootFallback();
  } catch (err) {
    // 크래시 복구: 부팅 실패 시 10초 안내를 즉시 띄우고 새로고침 경로를 제공한다.
    console.error('[boot] startup failed', err);
    const el = document.getElementById('boot-fallback');
    if (el) el.style.display = 'flex';
  }
}

// 런타임 에러도 게임을 완전히 멈추지 않게 로그만 남긴다 (저장 flush는 AppStorage 훅이 담당).
window.addEventListener('unhandledrejection', (e) => { console.error('[runtime]', e.reason); });

if (document.readyState === 'loading') {
  window.addEventListener('DOMContentLoaded', () => {
    void bootstrap();
  });
} else {
  void bootstrap();
}
