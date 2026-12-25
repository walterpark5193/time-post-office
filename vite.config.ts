import { defineConfig } from 'vite';

/**
 * [MODULE: vite.config.ts]
 * 빌드 대상 분기 — 웹(GitHub Pages) 기본값은 그대로 두고, 앱인토스(토스)·데스크톱(Electron) 번들만 따로 뽑는다.
 *   · 기본(웹 · GitHub Pages): base '/time-post-office/' → outDir 'dist' (벤치 포함)
 *   · 토스 타깃(VITE_BUILD_TARGET=toss 또는 AIT_BUILD=1): base '/' → outDir 'dist-toss'
 *     — ?bench=1 벤치 씬(BenchScene 동적 청크)을 번들에서 뺀다(__ENABLE_BENCH__=false 상수).
 *   · 데스크톱 타깃(VITE_BUILD_TARGET=desktop): base './' → outDir 'dist-desktop'
 *     — Electron 래퍼(desktop/main.cjs)가 app://game/ 으로 서빙하므로 상대경로, 벤치 씬 제외.
 * 프로덕션 빌드는 소스맵을 끈다(sourcemap: false) — dist/·dist-toss/·dist-desktop/ 에 .map 파일 0건.
 */
type BuildTarget = 'web' | 'toss' | 'desktop';

function getBuildTarget(): BuildTarget {
  // @types/node 없이도 타입 검사가 통과하도록 process.env를 globalThis에서 좁혀 읽는다.
  const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env ?? {};
  const target = (env.VITE_BUILD_TARGET ?? '').trim().toLowerCase();
  if (target === 'toss' || target === 'ait' || target === 'apps-in-toss') return 'toss';
  if (target === 'desktop' || target === 'electron') return 'desktop';
  if (env.AIT_BUILD === '1') return 'toss';
  return 'web';
}

export default defineConfig(() => {
  const target = getBuildTarget();
  return {
    // GitHub Pages 프로젝트 페이지 경로: https://<user>.github.io/time-post-office/
    // 토스 타깃은 번들 루트('/')에서, 데스크톱 타깃은 상대 경로('./')에서 서빙한다.
    base: target === 'web' ? '/time-post-office/' : target === 'desktop' ? './' : '/',
    server: { host: true, port: 5173 },
    define: {
      // main.ts의 ?bench=1 분기 — 웹 외 타깃(토스·데스크톱)에서는 false 상수로 접혀 BenchScene 동적 청크가 빠진다.
      __ENABLE_BENCH__: JSON.stringify(target === 'web'),
    },
    build: {
      target: 'es2022',
      outDir: target === 'toss' ? 'dist-toss' : target === 'desktop' ? 'dist-desktop' : 'dist',
      emptyOutDir: true,
      // 프로덕션 산출물에 소스맵을 남기지 않는다(.map 0건 — 소스 노출 방지)
      sourcemap: false,
    },
  };
});
