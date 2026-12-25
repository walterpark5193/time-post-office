/**
 * tests/ingame-bg-layers.test.ts — PR #169(안 3) 인게임 배경 레이어 회귀 검사.
 *
 * 안 3 = ① 일러스트 언더레이(bg-illust-*.webp, 맵별 불투명도) ② 보강 타일 60% ③ 격자선 95%
 *       ④ 가장자리 비네트(중앙 45% → 모서리 10% #241a10, 캐시) ⑤ 엣지 프레임(bg-edge-*.webp).
 *
 * 검사 항목:
 *  ① 5맵 자산 존재·형식: bg-{map}.png 384×384(팔레트), bg-illust-{map}.webp · bg-edge-{map}.webp 존재
 *  ② FloorTiles: 5맵 일러스트·엣지 URL import · illustration()/edgeFrame() 게터 · 로드 실패 1회 재시도
 *  ③ 맵별 튜닝: hq·hanyang 0.42 / west·harbor 0.30~0.34 / orbit 0.26~0.30 · 세로 화면 엣지 프레임 약화
 *  ④ GameScene 바닥 렌더 순서: 단색 → 일러스트 → 타일(60%) → 격자(95%) → 비네트 → 엣지 프레임
 *  ⑤ globalAlpha 원복 · 비네트 그라디언트 캐시(해상도 키) · cover 크롭(비율 유지)
 *  ⑥ 타일 미로드 폴백(bakeFloorPattern) 유지 — 새 레이어는 tileDrawn 일 때만
 *
 * 실행 (저장소 루트에서):
 *   npx esbuild tests/ingame-bg-layers.test.ts --bundle --platform=node --format=esm \
 *     --outfile=/tmp/ingame-bg-layers.mjs && node --test /tmp/ingame-bg-layers.mjs
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const floorTiles = fs.readFileSync(path.join(root, 'src/render/FloorTiles.ts'), 'utf8');
const scene = fs.readFileSync(path.join(root, 'src/game/GameScene.ts'), 'utf8');
const assets = path.join(root, 'src/assets');
const MAPS = ['hq', 'hanyang', 'west', 'harbor', 'orbit'] as const;
const PATTERNS = ['post', 'hanok', 'desert', 'harbor', 'orbit'] as const;

/** 튜닝 객체에서 패턴 블록 `post: { ... }` 을 꺼낸다 */
function tuningBlock(pattern: string): string {
  const m = floorTiles.match(new RegExp(`\\b${pattern}:\\s*\\{([^}]*)\\}`));
  assert.ok(m, `FLOOR_LAYER_TUNING.${pattern} 블록 없음`);
  return m[1];
}
function num(block: string, key: string): number {
  const m = block.match(new RegExp(`${key}:\\s*([0-9.]+)`));
  assert.ok(m, `${key} 값 없음`);
  return Number(m[1]);
}

test('5맵 자산 — 타일 384×384 PNG · 일러스트/엣지 WebP 5맵 존재', () => {
  for (const map of MAPS) {
    const tile = fs.readFileSync(path.join(assets, `bg-${map}.png`));
    assert.equal(tile.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', `bg-${map}.png PNG 시그니처`);
    assert.equal(tile.readUInt32BE(16), 384, `bg-${map}.png 폭`);
    assert.equal(tile.readUInt32BE(20), 384, `bg-${map}.png 높이`);
    assert.equal(tile[25], 3, `bg-${map}.png 팔레트(P) 타입`);
    for (const kind of ['illust', 'edge']) {
      const buf = fs.readFileSync(path.join(assets, `bg-${kind}-${map}.webp`));
      assert.equal(buf.subarray(0, 4).toString('ascii'), 'RIFF', `bg-${kind}-${map}.webp RIFF`);
      assert.equal(buf.subarray(8, 12).toString('ascii'), 'WEBP', `bg-${kind}-${map}.webp WEBP`);
      assert.ok(buf.length > 20_000 && buf.length < 250_000, `bg-${kind}-${map}.webp 용량 ${buf.length}`);
    }
  }
});

test('FloorTiles — 5맵 일러스트·엣지 URL 연결 + getter + 로드 실패 1회 재시도', () => {
  for (const map of MAPS) {
    assert.ok(floorTiles.includes(`../assets/bg-illust-${map}.webp?url`), `illust import ${map}`);
    assert.ok(floorTiles.includes(`../assets/bg-edge-${map}.webp?url`), `edge import ${map}`);
  }
  assert.ok(/illustration\(pattern: StagePattern\): HTMLImageElement \| null/.test(floorTiles));
  assert.ok(/edgeFrame\(pattern: StagePattern\): HTMLImageElement \| null/.test(floorTiles));
  assert.ok(floorTiles.includes("url + (url.includes('?') ? '&' : '?') + 'retry=1'"), '실패 시 1회 재시도');
  for (const p of PATTERNS) {
    assert.ok(new RegExp(`\\b${p}:\\s*hq|\\b${p}:\\s*hanyang|\\b${p}:\\s*west|\\b${p}:\\s*harbor|\\b${p}:\\s*orbit`).test(floorTiles), `URLS ${p}`);
  }
  // 세 이미지 세트(타일·일러스트·엣지) 모두 LazyImageSet 사용
  assert.ok(floorTiles.includes('private readonly tiles = new LazyImageSet(URLS)'));
  assert.ok(floorTiles.includes('private readonly illusts = new LazyImageSet(ILLUST_URLS)'));
  assert.ok(floorTiles.includes('private readonly edges = new LazyImageSet(EDGE_URLS)'));
});

test('맵별 튜닝 — hq·hanyang 0.42 · west·harbor 0.30~0.34 · orbit 0.26~0.30 · 세로 약화', () => {
  const post = tuningBlock('post'); const hanok = tuningBlock('hanok');
  const desert = tuningBlock('desert'); const harbor = tuningBlock('harbor'); const orbit = tuningBlock('orbit');
  assert.equal(num(post, 'illustAlpha'), 0.42);
  assert.equal(num(hanok, 'illustAlpha'), 0.42);
  const dw = num(desert, 'illustAlpha'); const hb = num(harbor, 'illustAlpha'); const ob = num(orbit, 'illustAlpha');
  assert.ok(dw >= 0.3 && dw <= 0.34, `west ${dw}`);
  assert.ok(hb >= 0.3 && hb <= 0.34, `harbor ${hb}`);
  assert.ok(ob >= 0.26 && ob <= 0.3, `orbit ${ob}`);
  assert.ok(ob <= hb && ob <= dw, 'orbit 이 가장 옅다');
  for (const b of [post, hanok, desert, harbor, orbit]) {
    assert.equal(num(b, 'edgeAlpha'), 1);
    const ep = num(b, 'edgeAlphaPortrait');
    assert.ok(ep > 0 && ep < 1, `세로 화면 엣지 약화 ${ep}`);
  }
  assert.equal(Number(floorTiles.match(/FLOOR_TILE_ALPHA = ([0-9.]+)/)![1]), 0.6);
  assert.equal(Number(floorTiles.match(/FLOOR_GRID_ALPHA = ([0-9.]+)/)![1]), 0.95);
  assert.equal(Number(floorTiles.match(/FLOOR_VIGNETTE_MAX_ALPHA = ([0-9.]+)/)![1]), 0.1);
  assert.ok(floorTiles.includes("FLOOR_VIGNETTE_COLOR = '36, 26, 16'"), '#241a10');
});

test('GameScene 렌더 순서 — 단색 → 일러스트 → 타일 60% → 격자 95% → 비네트 → 엣지 프레임', () => {
  const fill = scene.indexOf('ctx.fillStyle = stage.floor;\n    ctx.fillRect(0, 0, lw, lh);');
  const illus = scene.indexOf('const illusImg = this.floorTileSheet.illustration(stage.pattern);');
  const tileFill = scene.indexOf('ctx.globalAlpha = FLOOR_TILE_ALPHA;');
  const gridAlpha = scene.indexOf('if (tileDrawn) ctx.globalAlpha = FLOOR_GRID_ALPHA;');
  const gridStroke = scene.indexOf('ctx.stroke();', gridAlpha);
  const vignette = scene.indexOf('this.floorVignette = this.makeFloorVignette(ctx);');
  const edge = scene.indexOf('const edgeImg = this.floorTileSheet.edgeFrame(stage.pattern);');
  const fallback = scene.indexOf('if (!tileDrawn) {', edge);
  assert.ok(fill > 0 && illus > fill, '단색 다음 일러스트');
  assert.ok(tileFill > illus, '일러스트 다음 타일');
  assert.ok(gridAlpha > tileFill && gridStroke > gridAlpha, '타일 다음 격자선');
  assert.ok(vignette > gridStroke && edge > vignette, '격자선 다음 비네트·엣지');
  assert.ok(fallback > edge, '폴백 절차 패턴은 그 뒤');
  // 일러스트는 맵별 불투명도로 그린다
  const illusBlock = scene.slice(illus, tileFill);
  assert.ok(illusBlock.includes('ctx.globalAlpha = layerTune.illustAlpha;'));
  assert.ok(illusBlock.includes('this.drawFloorCover(ctx, illusImg, 0, 0, lw, lh);'));
  assert.ok(illusBlock.includes('ctx.globalAlpha = 1;'), 'globalAlpha 원복');
  // 엣지 프레임은 가로 1.0 · 세로 약화 배율
  const edgeBlock = scene.slice(edge, edge + 500);
  assert.ok(edgeBlock.includes('layerTune.edgeAlpha * (portrait ? layerTune.edgeAlphaPortrait : 1)'));
  assert.ok(edgeBlock.includes('ctx.globalAlpha = 1;'), '엣지 뒤 globalAlpha 원복');
  // 새 레이어는 모두 tileDrawn 일 때만(폴백 외관 보존)
  const tileStart = scene.indexOf('const tileImg = this.floorTileSheet.image(stage.pattern);');
  const tileEnd = scene.indexOf('tileDrawn = true;');
  const beforeTileDrawn = scene.slice(tileStart, tileEnd);
  assert.ok(beforeTileDrawn.includes('illustration(stage.pattern)'), '일러스트는 타일 패턴 블록 안');
  assert.ok(scene.includes('if (tileDrawn) {\n      const vKey = lw + \'x\' + lh;'), '비네트·엣지는 tileDrawn 가드');
  assert.ok(scene.includes('private bakeFloorPattern(stage: StageDef): CanvasPattern | null'), '폴백 유지');
});

test('비네트 캐시·smoothstep·cover 크롭 — 프레임마다 객체 생성 없음', () => {
  // 캐시 필드 + 해상도 키
  assert.ok(scene.includes('private floorVignette: CanvasGradient | null = null;'));
  assert.ok(scene.includes('private floorVignetteKey = \'\';'));
  assert.ok(scene.includes("if (this.floorVignette === null || this.floorVignetteKey !== vKey) {"));
  // 단위 원 좌표 그라디언트: 0.45√2 → 1.05√2 · 스톱 9개 smoothstep · 색 36,26,16
  const mk = scene.slice(scene.indexOf('private makeFloorVignette'), scene.indexOf('private bakeFloorPattern'));
  assert.ok(mk.includes('ctx.createRadialGradient(0, 0, 0.45 * s2, 0, 0, 1.05 * s2)'));
  assert.ok(mk.includes('for (let i = 0; i <= 8; i++)'));
  assert.ok(mk.includes('const smooth = t * t * (3 - 2 * t);'));
  assert.ok(mk.includes('FLOOR_VIGNETTE_COLOR') && mk.includes('FLOOR_VIGNETTE_MAX_ALPHA * smooth'));
  // 단위 원 좌표(타원형)로 그리고 save/restore
  const vBlock = scene.slice(scene.indexOf("const vKey = lw + 'x' + lh;"), scene.indexOf('const edgeImg = this.floorTileSheet.edgeFrame'));
  assert.ok(vBlock.includes('ctx.save();') && vBlock.includes('ctx.translate(lw * 0.5, lh * 0.5);'));
  assert.ok(vBlock.includes('ctx.scale(lw * 0.5, lh * 0.5);') && vBlock.includes('ctx.restore();'));
  // cover 크롭: 비율 유지(확대 배율 = max) · naturalWidth 사용
  const cover = scene.slice(scene.indexOf('private drawFloorCover'), scene.indexOf('private makeFloorVignette'));
  assert.ok(cover.includes('Math.max(dw / iw, dh / ih)'));
  assert.ok(cover.includes('img.naturalWidth') && cover.includes('img.naturalHeight'));
  assert.ok(cover.includes('ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh)'));
});
