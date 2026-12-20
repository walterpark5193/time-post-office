import type { DamageNumberConfig } from '../config/types';

/* =========================================================================
   [MODULE: src/render/BitmapNumberAtlas.ts]
   - Minor: document.fonts.ready 이후 재베이킹 + ImageBitmap 변환
   - 런타임 문자열 할당 0, fillText 0, 정수 좌표 9인자 drawImage
   ========================================================================= */
export class BitmapNumberAtlas {
  private readonly glyphW: number;
  private readonly glyphH: number;
  private readonly advance: number;
  private readonly outlineColor: string;
  private readonly digitBuf: Uint8Array;
  private scale: number;
  private bakeGen: number;
  private readonly canvas: HTMLCanvasElement;
  private bitmap: ImageBitmap | null;
  source: CanvasImageSource;
  private cellSrcW!: number;
  private cellSrcH!: number;
  fontsReadyBaked: boolean;
  /** SpriteAtlas 와 같은 상한(engine.json viewport.maxAtlasScale)을 쓴다 (Minor 4) */
  private maxScale: number;
  constructor(dnCfg: DamageNumberConfig, outlineColor: string, maxAtlasScale: number) {
    this.glyphW = dnCfg.glyphW;
    this.glyphH = dnCfg.glyphH;
    this.advance = dnCfg.advance;
    this.outlineColor = outlineColor;
    this.digitBuf = new Uint8Array(12);
    this.scale = 0;
    this.maxScale = Math.max(1, maxAtlasScale);
    this.bakeGen = 0;
    this.canvas = document.createElement('canvas');
    this.bitmap = null;
    this.source = this.canvas;
    this.fontsReadyBaked = false;
    this.bake(1, true);

    // Minor: 폰트 로드 완료(document.fonts.ready) 후 재베이킹 (배율이 같아도 강제)
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        this.fontsReadyBaked = true;
        this.bake(this.scale, true);
      });
    }
  }

  bake(scale: number, force = false): void {
    // Minor 4: SpriteAtlas 와 동일한 0.05 배율 변화 가드 + maxAtlasScale 상한.
    //        iOS 주소창 높이 변동처럼 1% 미만 흔들림에는 재베이킹하지 않는다.
    const s = Math.max(1, Math.min(this.maxScale, scale));
    if (!force && Math.abs(s - this.scale) < 0.05) return;
    this.scale = s;
    const sw = Math.ceil(this.glyphW * s);
    const sh = Math.ceil(this.glyphH * s);
    this.cellSrcW = sw;
    this.cellSrcH = sh;

    this.canvas.width = sw * 11;
    this.canvas.height = sh * 2;
    const g = this.canvas.getContext('2d') as CanvasRenderingContext2D;
    g.setTransform(s, 0, 0, s, 0, 0);
    g.clearRect(0, 0, this.glyphW * 11, this.glyphH * 2);

    const chars = '0123456789!';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';

    for (let row = 0; row < 2; row++) {
      const isCrit = row === 1;
      g.font = isCrit
        ? '800 19.5px TpoPretendard, -apple-system, sans-serif'
        : '700 18px TpoPretendard, -apple-system, sans-serif';
      for (let i = 0; i < chars.length; i++) {
        const cx = i * this.glyphW + (this.glyphW >> 1);
        const cy = row * this.glyphH + (this.glyphH >> 1) + 1.5;
        g.lineWidth = 4.5;
        g.strokeStyle = this.outlineColor;
        g.strokeText(chars[i], cx, cy);
        g.fillStyle = isCrit ? '#FACC15' : '#FFFBEB';
        g.fillText(chars[i], cx, cy);
      }
    }

    this.source = this.canvas;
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
      }).catch(() => {});
    }
  }

  drawInt(ctx: CanvasRenderingContext2D, value: number, centerX: number, centerY: number, isCrit: boolean): void {
    let v = value | 0;
    if (v < 0) v = -v;
    let len = 0;
    if (v === 0) {
      this.digitBuf[len++] = 0;
    } else {
      while (v > 0 && len < 10) {
        this.digitBuf[len++] = v % 10;
        v = (v / 10) | 0;
      }
    }
    const totalGlyphs = isCrit ? len + 1 : len;
    const totalW = totalGlyphs * this.advance;
    let drawX = Math.round(centerX - totalW * 0.5);
    const drawY = Math.round(centerY - (this.glyphH >> 1));
    const sy = isCrit ? this.cellSrcH : 0;
    const src = this.source;
    const csw = this.cellSrcW;
    const csh = this.cellSrcH;
    const gw = this.glyphW;
    const gh = this.glyphH;

    for (let i = len - 1; i >= 0; i--) {
      const d = this.digitBuf[i];
      ctx.drawImage(src, d * csw, sy, csw, csh, drawX | 0, drawY | 0, gw, gh);
      drawX += this.advance;
    }
    if (isCrit) {
      ctx.drawImage(src, 10 * csw, sy, csw, csh, drawX | 0, drawY | 0, gw, gh);
    }
  }
}
