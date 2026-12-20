import atlasData from '../assets/field-sprites.json';
import fieldSpritesUrl from '../assets/field-sprites.png?url';

/**
 * [MODULE: src/render/FieldSprites.ts]
 * 필드 스프라이트 아틀라스(field-sprites.png 384×128, 128px 셀 3열×1행)를 캔버스에 그린다.
 * 대상 3종(뮤즈 작화 2026-12-19): mailbox_key(궤도 열쇠) · registered_mine(등기 봉투 지뢰)
 * · apprentice_postman(견습 집배원 소환체).
 * - 표시 전용: 반경·피해·충돌·시뮬레이션 수치에 관여하지 않는다.
 * - 이미지 로드 전이거나 프레임이 없으면 false → 호출측이 기존 캔버스 도형으로 그린다.
 * - 진화·합체 표시는 아이콘의 금테·소인처럼 금빛 글로우(#f59e0b)로 대신한다.
 */

interface FieldFrame { col: number; row: number }
interface FieldAtlas {
  image: string;
  cell: number;
  cols: number;
  rows: number;
  frames: Record<string, FieldFrame>;
}

const ATLAS = atlasData as FieldAtlas;

export type FieldSpriteId = 'mailbox_key' | 'registered_mine' | 'apprentice_postman';

/** 표시 크기(논리 px, 128px 셀 한 변 · 시야 2배 월드 기준) — 셀 안 내용은 116px로 맞춰 두었다. */
const SIZE: Record<FieldSpriteId, number> = {
  mailbox_key: 39,
  registered_mine: 45,
  apprentice_postman: 57,
};
/** 진화·합체 글로우(#f59e0b, shadowBlur 10.5) 프리렌더 설정 — 사방 여유 패딩과 오버샘플 */
const GLOW_COLOR = '#f59e0b';
const GLOW_BLUR = 10.5;
const GLOW_PAD = 18;
const GLOW_SS = 4;

export class FieldSpriteSheet {
  /** 이미지 로드 완료 — false면 호출측이 기존 도형으로 그린다 */
  ready = false;
  private readonly img: HTMLImageElement;
  private retried = false;
  private readonly sx: Record<FieldSpriteId, number>;
  private readonly sy: Record<FieldSpriteId, number>;
  /** 진화·합체 글로우 프리렌더 캐시 (id별 1회 생성) — PR #82 Minor 2 */
  private readonly glowCache: Partial<Record<FieldSpriteId, HTMLCanvasElement>> = {};

  constructor() {
    const cell = ATLAS.cell;
    const imgW = ATLAS.cols * cell;
    const imgH = ATLAS.rows * cell;
    this.sx = { mailbox_key: -1, registered_mine: -1, apprentice_postman: -1 };
    this.sy = { mailbox_key: -1, registered_mine: -1, apprentice_postman: -1 };
    for (const id of Object.keys(SIZE) as FieldSpriteId[]) {
      const f = ATLAS.frames[id];
      if (!f) continue;
      const x = f.col * cell;
      const y = f.row * cell;
      if (x < 0 || y < 0 || x + cell > imgW || y + cell > imgH) continue;
      this.sx[id] = x;
      this.sy[id] = y;
    }
    this.img = new Image();
    this.img.onload = () => { this.ready = true; };
    this.img.onerror = () => {
      if (this.retried) {
        console.warn('[field-sprites.png] 필드 스프라이트 로드 실패 — 기본 도형으로 표시합니다.');
        return;
      }
      this.retried = true;
      this.img.src = fieldSpritesUrl + (fieldSpritesUrl.includes('?') ? '&' : '?') + 'retry=1';
    };
    this.img.src = fieldSpritesUrl;
  }

  /** 이 스프라이트가 그려질 수 있는 상태인지 (로드 완료 + 프레임 존재) */
  has(id: FieldSpriteId): boolean {
    return this.ready && this.sx[id] >= 0;
  }

  /**
   * 진화·합체 글로우가 두른 스프라이트를 오프스크린 캔버스에 1회 프리렌더한다.
   * 표시 크기(SIZE) 그대로 두고 글로우 번짐이 잘리지 않게 사방에 GLOW_PAD 여유를 둔다.
   * 오버샘플(GLOW_SS)로 구워 고해상도 화면·회전(열쇠 궤도)에서도 같은 외관을 유지한다.
   */
  private buildGlowSprite(id: FieldSpriteId): HTMLCanvasElement | null {
    const sx = this.sx[id];
    if (sx < 0) return null;
    const size = SIZE[id];
    const box = size + GLOW_PAD * 2;
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(box * GLOW_SS);
    canvas.height = Math.ceil(box * GLOW_SS);
    const g = canvas.getContext('2d');
    if (!g) return null;
    g.scale(GLOW_SS, GLOW_SS);
    g.imageSmoothingEnabled = true;
    g.shadowColor = GLOW_COLOR;
    // Canvas 2D shadowBlur 는 현재 변환(scale)에 영향받지 않는 장치 px 단위 — 오버샘플 배율을 곱해
    // 아래로 4배 축소했을 때 논리 px 기준 blur 10.5 가 되게 한다 (기존 직접 그리기와 같은 번짐).
    g.shadowBlur = GLOW_BLUR * GLOW_SS;
    g.drawImage(this.img, sx, this.sy[id], ATLAS.cell, ATLAS.cell, GLOW_PAD, GLOW_PAD, size, size);
    return canvas;
  }

  /**
   * 중심 (cx, cy)에 스프라이트를 그린다.
   * @param evolved 진화·합체면 금빛 글로우를 두른다 (프리렌더 캐시 이미지 사용)
   * @returns true = 그렸다, false = 아직 못 그림(폴백 도형으로)
   */
  draw(ctx: CanvasRenderingContext2D, id: FieldSpriteId, cx: number, cy: number, evolved: boolean): boolean {
    if (!this.ready) return false;
    const sx = this.sx[id];
    if (sx < 0) return false;
    const size = SIZE[id];
    const half = size * 0.5;
    const wasSmooth = ctx.imageSmoothingEnabled;
    ctx.imageSmoothingEnabled = true;
    if (evolved) {
      let glow = this.glowCache[id];
      if (!glow) {
        const built = this.buildGlowSprite(id);
        if (built) { this.glowCache[id] = built; glow = built; }
      }
      if (glow) {
        const box = size + GLOW_PAD * 2;
        ctx.drawImage(glow, cx - box * 0.5, cy - box * 0.5, box, box);
      } else {
        // 캔버스 2D 컨텍스트를 못 얻는 환경 폴백 — 기존 직접 글로우 그리기
        ctx.save();
        ctx.shadowColor = GLOW_COLOR;
        ctx.shadowBlur = GLOW_BLUR;
        ctx.drawImage(this.img, sx, this.sy[id], ATLAS.cell, ATLAS.cell, cx - half, cy - half, size, size);
        ctx.restore();
      }
    } else {
      ctx.drawImage(this.img, sx, this.sy[id], ATLAS.cell, ATLAS.cell, cx - half, cy - half, size, size);
    }
    ctx.imageSmoothingEnabled = wasSmooth;
    return true;
  }
}
