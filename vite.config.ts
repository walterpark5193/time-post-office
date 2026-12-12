import { defineConfig } from 'vite';

export default defineConfig({
  // GitHub Pages 프로젝트 페이지 경로: https://<user>.github.io/time-post-office/
  base: '/time-post-office/',
  server: { host: true, port: 5173 },
  build: {
    target: 'es2022',
    sourcemap: true
  }
});
