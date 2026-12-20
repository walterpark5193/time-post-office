import type { EngineConfig } from '../config/types';

/* =========================================================================
   [MODULE: src/render/SpriteAtlas.ts]
   Major 5 + Minor 배율:
   - 모든 플레이스홀더 도형을 단일 아틀라스 1장에 실제 backing/logical 배율로 베이킹
   - createImageBitmap으로 변환하여 렌더 루프에서 9인자 drawImage로만 출력
   ========================================================================= */
export const SPRITE_ID = {
  PLAYER: 0,
  ENEMY_BASE: 1,       // 1..4
  ENEMY_FLASH_BASE: 5, // 5..8
  PROJECTILE: 9,
  STAMP_BASE: 10,      // 10..12
  PARTICLE_BASE: 13,   // 13..17
  ZONE: 18,
  COUNT: 19
};

export class SpriteAtlas {
  private readonly cfg: EngineConfig;
  scale: number;
  private bakeGen: number;
  private readonly canvas: HTMLCanvasElement;
  private bitmap: ImageBitmap | null;
  source: CanvasImageSource;
  isImageBitmap: boolean;
  readonly sx: Int16Array;
  readonly sy: Int16Array;
  readonly sw: Int16Array;
  readonly sh: Int16Array;
  readonly dw: Int16Array;
  readonly dh: Int16Array;
  readonly halfW: Int16Array;
  readonly halfH: Int16Array;
  constructor(cfg: EngineConfig) {
    this.cfg = cfg;
    this.scale = 0;
    this.bakeGen = 0;
    this.canvas = document.createElement('canvas');
    this.bitmap = null;
    this.source = this.canvas;
    this.isImageBitmap = false;

    // Zero-alloc 스프라이트 UV / 논리 크기 테이블 (19개)
    this.sx = new Int16Array(SPRITE_ID.COUNT);
    this.sy = new Int16Array(SPRITE_ID.COUNT);
    this.sw = new Int16Array(SPRITE_ID.COUNT);
    this.sh = new Int16Array(SPRITE_ID.COUNT);
    this.dw = new Int16Array(SPRITE_ID.COUNT);
    this.dh = new Int16Array(SPRITE_ID.COUNT);
    this.halfW = new Int16Array(SPRITE_ID.COUNT);
    this.halfH = new Int16Array(SPRITE_ID.COUNT);

    this.bake(1);
  }

  bake(scale: number): void {
    const clamped = Math.max(1, Math.min(this.cfg.viewport.maxAtlasScale, scale));
    if (Math.abs(clamped - this.scale) < 0.05) return;
    this.scale = clamped;

    const cfg = this.cfg;
    const pad = 3; // 비정수 스케일 스무딩 시 인접 스프라이트 번짐 방지 여백 (시야 2배 월드 px)

    const playerSize = (cfg.player.radius + 7.5) * 2;
    const enemySize = (cfg.enemy.radius + 6) * 2;
    const projSize = (cfg.projectile.radius + 4.5) * 2;
    const stampSize = (cfg.stamp.radius + 3) * 2;
    const partSize = cfg.particle.sizePx;
    const zoneSize = (cfg.hazardZone.radius + 6) * 2;

    // 논리 크기 등록
    const sizes = [
      playerSize,
      enemySize, enemySize, enemySize, enemySize,
      enemySize, enemySize, enemySize, enemySize,
      projSize,
      stampSize, stampSize, stampSize,
      partSize, partSize, partSize, partSize, partSize,
      zoneSize
    ];

    // 2행 패킹: 0행(소·중형 18개), 1행(장판 1개)
    let row0W = pad;
    let row0H = 0;
    const lx = new Int16Array(SPRITE_ID.COUNT);
    const ly = new Int16Array(SPRITE_ID.COUNT);

    for (let id = 0; id < SPRITE_ID.ZONE; id++) {
      const sz = sizes[id];
      lx[id] = row0W;
      ly[id] = pad;
      row0W += sz + pad;
      if (sz > row0H) row0H = sz;
    }

    const row1Y = pad + row0H + pad;
    lx[SPRITE_ID.ZONE] = pad;
    ly[SPRITE_ID.ZONE] = row1Y;

    const totalLogicalW = Math.max(row0W, pad + zoneSize + pad);
    const totalLogicalH = row1Y + zoneSize + pad;

    const atlasW = Math.ceil(totalLogicalW * clamped);
    const atlasH = Math.ceil(totalLogicalH * clamped);
    this.canvas.width = atlasW;
    this.canvas.height = atlasH;

    const g = this.canvas.getContext('2d') as CanvasRenderingContext2D;
    g.setTransform(clamped, 0, 0, clamped, 0, 0);
    g.clearRect(0, 0, totalLogicalW, totalLogicalH);

    // UV 및 논리 크기 테이블 기록
    for (let id = 0; id < SPRITE_ID.COUNT; id++) {
      const sz = sizes[id];
      this.sx[id] = Math.round(lx[id] * clamped);
      this.sy[id] = Math.round(ly[id] * clamped);
      this.sw[id] = Math.round(sz * clamped);
      this.sh[id] = Math.round(sz * clamped);
      this.dw[id] = sz;
      this.dh[id] = sz;
      this.halfW[id] = sz >> 1;
      this.halfH[id] = sz >> 1;
    }

    // 1) 플레이어
    this.drawPlayer(g, lx[0], ly[0], playerSize);

    // 2) 적 4종 + 피격 플래시 4종
    for (let k = 0; k < 4; k++) {
      const idN = SPRITE_ID.ENEMY_BASE + k;
      const idF = SPRITE_ID.ENEMY_FLASH_BASE + k;
      this.drawEnemy(g, lx[idN], ly[idN], enemySize, cfg.colors.enemies[k], cfg.colors.enemyAccents[k], k, false);
      this.drawEnemy(g, lx[idF], ly[idF], enemySize, cfg.colors.enemyFlashFill, cfg.colors.enemyFlashAccent, k, true);
    }

    // 3) 투사체
    this.drawProjectile(g, lx[SPRITE_ID.PROJECTILE], ly[SPRITE_ID.PROJECTILE], projSize);

    // 4) 우표 3종
    for (let t = 0; t < 3; t++) {
      const id = SPRITE_ID.STAMP_BASE + t;
      this.drawStamp(g, lx[id], ly[id], stampSize, cfg.colors.stamps[t], cfg.colors.stampInners[t]);
    }

    // 5) 파티클 5색
    for (let p = 0; p < 5; p++) {
      const id = SPRITE_ID.PARTICLE_BASE + p;
      g.fillStyle = cfg.colors.particles[p];
      g.fillRect(lx[id] + 1.5, ly[id] + 1.5, partSize - 3, partSize - 3);
    }

    // 6) 장판 (단색 동심원 — 그라디언트·shadowBlur 0)
    this.drawHazardZone(g, lx[SPRITE_ID.ZONE], ly[SPRITE_ID.ZONE], zoneSize);

    // ImageBitmap 비동기 변환 (이전 비트맵 메모리 해제)
    this.source = this.canvas;
    this.isImageBitmap = false;
    if (typeof createImageBitmap === 'function') {
      const gen = ++this.bakeGen;
      createImageBitmap(this.canvas).then((bmp) => {
        if (gen !== this.bakeGen) {
          bmp.close();
          return;
        }
        if (this.bitmap) this.bitmap.close();
        this.bitmap = bmp;
        this.source = bmp;
        this.isImageBitmap = true;
      }).catch(() => {});
    }
  }

  private drawPlayer(g: CanvasRenderingContext2D, x: number, y: number, size: number): void {
    const r = this.cfg.player.radius;
    const cx = x + size * 0.5;
    const cy = y + size * 0.5;
    g.fillStyle = this.cfg.colors.playerBag;
    g.strokeStyle = this.cfg.colors.outline;
    g.lineWidth = 3.75;
    g.beginPath();
    g.roundRect(cx - r - 3, cy - 9, 12, 18, 4.5);
    g.fill();
    g.stroke();

    g.fillStyle = this.cfg.colors.player;
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.fill();
    g.stroke();

    g.fillStyle = this.cfg.colors.playerAccent;
    g.beginPath();
    g.arc(cx + 4.5, cy - 4.5, 5.25, 0, Math.PI * 2);
    g.fill();
  }

  private drawEnemy(g: CanvasRenderingContext2D, x: number, y: number, size: number, fill: string, accent: string, kind: number, isFlash: boolean): void {
    const r = this.cfg.enemy.radius;
    const cx = x + size * 0.5;
    const cy = y + size * 0.5;
    g.fillStyle = fill;
    g.strokeStyle = isFlash ? this.cfg.colors.enemyFlashStroke : this.cfg.colors.outline;
    g.lineWidth = 3.6;

    if (kind === 0) {
      g.beginPath();
      g.arc(cx, cy, r - 1.5, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      g.fillStyle = accent;
      g.beginPath();
      g.arc(cx + 4.5, cy + 3, 5.25, 0, Math.PI * 2);
      g.fill();
    } else if (kind === 1) {
      g.beginPath();
      g.moveTo(cx, cy - r);
      g.lineTo(cx + r, cy);
      g.lineTo(cx, cy + r);
      g.lineTo(cx - r, cy);
      g.closePath();
      g.fill();
      g.stroke();
    } else if (kind === 2) {
      g.beginPath();
      g.roundRect(cx - r + 1.5, cy - r + 1.5, (r - 1.5) * 2, (r - 1.5) * 2, 9);
      g.fill();
      g.stroke();
      g.fillStyle = accent;
      g.fillRect(cx - 7.5, cy - 4.5, 4.5, 4.5);
      g.fillRect(cx + 3, cy - 4.5, 4.5, 4.5);
    } else {
      g.beginPath();
      g.roundRect(cx - r, cy - r * 0.72, r * 2, r * 1.44, 4.5);
      g.fill();
      g.stroke();
      g.fillStyle = accent;
      g.fillRect(cx - r + 6, cy - 3, (r - 6) * 2, 6);
    }
  }

  private drawProjectile(g: CanvasRenderingContext2D, x: number, y: number, size: number): void {
    const r = this.cfg.projectile.radius;
    const cx = x + size * 0.5;
    const cy = y + size * 0.5;
    g.fillStyle = this.cfg.colors.projectile;
    g.strokeStyle = this.cfg.colors.outline;
    g.lineWidth = 2.4;
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.fillStyle = this.cfg.colors.projectileCore;
    g.beginPath();
    g.arc(cx, cy, Math.max(3, r * 0.45), 0, Math.PI * 2);
    g.fill();
  }

  private drawStamp(g: CanvasRenderingContext2D, x: number, y: number, size: number, fill: string, inner: string): void {
    const r = this.cfg.stamp.radius;
    const cx = x + size * 0.5;
    const cy = y + size * 0.5;
    g.fillStyle = fill;
    g.strokeStyle = this.cfg.colors.outline;
    g.lineWidth = 2.25;
    g.fillRect(cx - r + 1.5, cy - r + 1.5, (r - 1.5) * 2, (r - 1.5) * 2);
    g.strokeRect(cx - r + 1.5, cy - r + 1.5, (r - 1.5) * 2, (r - 1.5) * 2);
    g.fillStyle = inner;
    g.fillRect(cx - r + 4.5, cy - r + 4.5, (r - 4.5) * 2, (r - 4.5) * 2);
  }

  private drawHazardZone(g: CanvasRenderingContext2D, x: number, y: number, size: number): void {
    const r = this.cfg.hazardZone.radius;
    const cx = x + size * 0.5;
    const cy = y + size * 0.5;
    g.fillStyle = this.cfg.colors.zoneFill;
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = this.cfg.colors.zoneInnerFill;
    g.beginPath();
    g.arc(cx, cy, r * 0.62, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = this.cfg.colors.zoneStroke;
    g.lineWidth = 3;
    g.setLineDash([12, 9]);
    g.beginPath();
    g.arc(cx, cy, r - 1.5, 0, Math.PI * 2);
    g.stroke();
    g.setLineDash([]);
  }
}
