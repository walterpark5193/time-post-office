import { defineConfig } from 'vite';

/**
 * [MODULE: vite.config.ts]
 * 빌드 대상 분기 — 웹(GitHub Pages) 기본값은 그대로 두고, 앱인토스(토스 미니앱) 번들만 따로 뽑는다.
 *   · 기본(웹 · GitHub Pages): base '/time-post-office/' → outDir 'dist' (벤치 포함)
 *   · 토스 타깃(VITE_BUILD_TARGET=toss 또는 AIT_BUILD=1): base '/' → outDir 'dist-toss'
 *     — ?bench=1 벤치 씬(BenchScene 동적 청크)을 번들에서 뺀다(__ENABLE_BENCH__=false 상수).
 * 프로덕션 빌드는 소스맵을 끈다(sourcemap: false) — dist/·dist-toss/ 에 .map 파일 0건.
 */
function isTossBuild(): boolean {
  // @types/node 없이도 타입 검사가 통과하도록 process.env를 globalThis에서 좁혀 읽는다.
  const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env ?? {};
  const target = (env.VITE_BUILD_TARGET ?? '').trim().toLowerCase();
  if (target === 'toss' || target === 'ait' || target === 'apps-in-toss') return true;
  return env.AIT_BUILD === '1';
}

export default defineConfig(() => {
  const toss = isTossBuild();
  return {
    // GitHub Pages 프로젝트 페이지 경로: https://<user>.github.io/time-post-office/
    // 토스 타깃은 번들 루트('/')에서 서빙한다.
    base: toss ? '/' : '/time-post-office/',
    server: { host: true, port: 5173 },
    define: {
      // main.ts의 ?bench=1 분기 — 토스 타깃에서는 false 상수로 접혀 BenchScene 동적 청크가 빠진다.
      __ENABLE_BENCH__: JSON.stringify(!toss),
    },
    build: {
      target: 'es2022',
      outDir: toss ? 'dist-toss' : 'dist',
      emptyOutDir: true,
      // 프로덕션 산출물에 소스맵을 남기지 않는다(.map 0건 — 소스 노출 방지)
      sourcemap: false,
    },
  };
});
