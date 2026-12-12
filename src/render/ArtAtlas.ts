import { ATLAS_POSE1_DATA_URI } from '../assets/atlas-pose1-data';
import atlasData from '../assets/atlas-pose1.json';

/* =========================================================================
   [MODULE: src/render/ArtAtlas.ts]
   실제 아트 아틀라스 (Pose 1: 캐릭터 6종 + 적 8종, 2048x2048 투명 PNG).
   - 프레임 좌표는 atlas-pose1.json 단일 출처 (아트 합성 산출물 그대로).
   - 이미지 로드 전(ready=false)에는 호출측이 플레이스홀더로 폴백한다.
   - 렌더 핫패스: 테이블 조회 + drawImage만, 할당 없음.
     좌우 반전은 save/scale(-1,1)/restore (반전 개체에만 적용).
   - 피격 플래시: 흰색 실루엣을 미리 베이킹해 두고 교체 출력.
   ========================================================================= */

// id 순서 = engine.json characters/enemies/bosses 순서와 일치해야 한다.
// 엘리트는 전용 아트 2종을 eliteCount 패리티로 번갈아 쓴다 (GameScene).
export const ART_ID = {
  CHARACTER_BASE: 0, // 0..5 민준/한결/제시/엘리자베스/레코/노바
  ENEMY_BASE: 6,     // 6..9 구겨진 편지/찢어진 사진/잉크 괴물/스팸 전단지
  ELITE_BASE: 10,    // 10..11 반송된 소포/녹슨 우체통
  BOSS_BASE: 12,     // 12..13 반송왕/망각의 사서
  COUNT: 14
};

const FRAME_NAMES: readonly string[] = [
  'minjun-pose1-unified', 'hangyeol-pose1', 'jessie-pose1',
  'elizabeth-pose1', 'reko-pose1', 'nova-pose1',
  'enemy1-crumpled-letter', 'enemy2-torn-photo',
  'enemy3-ink-monster', 'enemy4-spam-flyer',
  'enemy5-returned-parcel', 'enemy6-rusty-mailbox',
  'enemy7-king-of-return', 'enemy8-librarian-of-oblivion'
];

interface AtlasFrame { x: number; y: number; w: number; h: number }

export class ArtAtlas {
  ready = false;
  private readonly img: HTMLImageElement;
  private flashSource: CanvasImageSource | null = null;
  private readonly sx = new Int16Array(ART_ID.COUNT);
  private readonly sy = new Int16Array(ART_ID.COUNT);
  private readonly sw = new Int16Array(ART_ID.COUNT);
  private readonly sh = new Int16Array(ART_ID.COUNT);
  /** 프레임 가로/세로 비율 — 표시 높이 기준 너비 산출용 */
  private readonly aspect = new Float32Array(ART_ID.COUNT);

  constructor() {
    const frames = atlasData.frames as Record<string, AtlasFrame>;
    for (let id = 0; id < ART_ID.COUNT; id++) {
      const f = frames[FRAME_NAMES[id]];
      if (!f) throw new Error('[atlas-pose1.json] 프레임 누락: ' + FRAME_NAMES[id]);
      this.sx[id] = f.x; this.sy[id] = f.y;
      this.sw[id] = f.w; this.sh[id] = f.h;
      this.aspect[id] = f.w / f.h;
    }
    this.img = new Image();
    this.img.onload = () => {
      this.ready = true;
      this.bakeFlash();
    };
    this.img.src = ATLAS_POSE1_DATA_URI;
  }

  /** 흰색 실루엣 버전 베이킹 (피격 플래시용, 로드 후 1회) */
  private bakeFlash(): void {
    const canvas = document.createElement('canvas');
    canvas.width = this.img.naturalWidth;
    canvas.height = this.img.naturalHeight;
    const g = canvas.getContext('2d');
    if (!g) return;
    g.drawImage(this.img, 0, 0);
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, canvas.width, canvas.height);
    this.flashSource = canvas;
    if (typeof createImageBitmap === 'function') {
      createImageBitmap(canvas).then((bmp) => { this.flashSource = bmp; }).catch(() => {});
    }
  }

  /**
   * 중심 (cx, cy) 기준 표시 높이 height로 그린다. 발밑 정렬이 필요하면
   * 호출측에서 cy를 조정한다. 화면 밖이면 그리지 않는다.
   */
  draw(ctx: CanvasRenderingContext2D, id: number,
    cx: number, cy: number, height: number,
    flip: boolean, flash: boolean, lw: number, lh: number): void {
    const dw = height * this.aspect[id];
    const dx = cx - dw * 0.5;
    const dy = cy - height * 0.5;
    if (dx > lw || dx + dw < 0 || dy > lh || dy + height < 0) return;
    const src: CanvasImageSource = flash && this.flashSource ? this.flashSource : this.img;
    if (flip) {
      ctx.save();
      ctx.translate(cx, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(src, this.sx[id], this.sy[id], this.sw[id], this.sh[id],
        -dw * 0.5, dy, dw, height);
      ctx.restore();
    } else {
      ctx.drawImage(src, this.sx[id], this.sy[id], this.sw[id], this.sh[id],
        dx, dy, dw, height);
    }
  }
}
