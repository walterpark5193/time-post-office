import iconsUrl from '../assets/skill-icons.png?url';
import atlasData from '../assets/skill-icons.json';

/* =========================================================================
   [MODULE: src/render/ProjectileIcons.ts]
   투사체형 무기의 캔버스 투사체를 스킬 아이콘 아틀라스(skill-icons.png)로 그린다.
   - 표시 전용 모듈: radius·데미지·충돌·시뮬레이션 수치를 건드리지 않는다.
   - 좌표·크기·회전 방식은 생성자에서 무기 인덱스별 표로 미리 계산한다
     (핫패스에서 문자열 조합·객체 생성 없음, drawImage + translate/rotate만).
   - 아이콘 이미지 로드 전이거나 프레임이 없는 무기는 false를 돌려
     호출측이 기존 스프라이트 폴백으로 그린다.
   ========================================================================= */

const CELL = 64;

/** 아틀라스 프레임 (skill-icons.json: cell 64px, col/row 그리드) */
interface IconFrame { col: number; row: number }
interface IconAtlas {
  image: string;
  cell: number;
  cols: number;
  rows: number;
  frames: Record<string, IconFrame>;
}

/**
 * 투사체 아이콘 회전 방식.
 * 아이콘 원본이 향한 방향이 제각각이라 무기별로 보정값을 둔다.
 *   VELOCITY      : 진행 방향(atan2) 그대로  (편지 비행기처럼 오른쪽을 향한 아이콘)
 *   VELOCITY_UP   : +90° 보정   (나침반 바늘이 위를 향한다)
 *   VELOCITY_ROCKET: +45° 보정  (로켓 배송 아이콘의 기수가 오른쪽 위)
 *   VELOCITY_BRUSH: −135° 보정  (붓 아이콘의 붓끝이 왼쪽 아래)
 *   FLIP_FACE_LEFT: 상하 뒤집지 않고 좌우 반전만 — 아이콘이 왼쪽을 본다(우편 마차: 말이 왼쪽)
 *   FLIP_FACE_RIGHT: 왼쪽으로 갈 때만 좌우 반전 — 아이콘이 오른쪽을 본다(야간 열차)
 */
const ROT = {
  NONE: 0,
  VELOCITY: 1,
  VELOCITY_UP: 2,
  VELOCITY_ROCKET: 3,
  VELOCITY_BRUSH: 4,
  FLIP_FACE_LEFT: 5,
  FLIP_FACE_RIGHT: 6
} as const;

/** 무기별 표시 크기(논리 px · 시야 2배 월드 기준)·회전 방식 (일반 / 진화). 진화는 조금 더 크게. */
interface ProjectileVisual {
  size: number;
  sizeEvo: number;
  rot: number;
  rotEvo: number;
}

const DEFAULT_VISUAL: ProjectileVisual = {
  size: 52, sizeEvo: 60, rot: ROT.VELOCITY, rotEvo: ROT.VELOCITY
};

const VISUALS: Record<string, ProjectileVisual> = {
  parcel_box: { size: 56, sizeEvo: 64, rot: ROT.NONE, rotEvo: ROT.VELOCITY_ROCKET },
  stamp_bomb: { size: 56, sizeEvo: 64, rot: ROT.NONE, rotEvo: ROT.NONE },
  letter_plane: { size: 56, sizeEvo: 64, rot: ROT.VELOCITY, rotEvo: ROT.VELOCITY },
  compass_needle: { size: 48, sizeEvo: 52, rot: ROT.VELOCITY_UP, rotEvo: ROT.VELOCITY },
  brush: { size: 48, sizeEvo: 52, rot: ROT.VELOCITY_BRUSH, rotEvo: ROT.VELOCITY_BRUSH },
  mail_cart: { size: 96, sizeEvo: 104, rot: ROT.FLIP_FACE_LEFT, rotEvo: ROT.FLIP_FACE_RIGHT },
  hologram_drone: { size: 56, sizeEvo: 64, rot: ROT.NONE, rotEvo: ROT.NONE }
};

const ATLAS = atlasData as IconAtlas;

export class ProjectileIconSheet {
  /** 아이콘 이미지 로드 완료 — false면 호출측이 기존 스프라이트로 그린다 */
  ready = false;
  readonly cap: number;
  private readonly img: HTMLImageElement;
  private retried = false;
  /** 무기 인덱스별 프레임 원점 (일반 / 진화) */
  private readonly sxN: Int16Array;
  private readonly syN: Int16Array;
  private readonly sxE: Int16Array;
  private readonly syE: Int16Array;
  /** 무기 인덱스별 표시 크기·회전 방식 (일반 / 진화) */
  private readonly sizeN: Float32Array;
  private readonly sizeE: Float32Array;
  private readonly rotN: Uint8Array;
  private readonly rotE: Uint8Array;
  /** 무기 인덱스별 아이콘 유무 (0 = 아틀라스에 프레임 없음 → 폴백) */
  private readonly hasN: Uint8Array;
  private readonly hasE: Uint8Array;

  /** weaponIds: engine.json game.weapons 순서의 id 목록 (id = 아이콘 프레임 이름) */
  constructor(weaponIds: readonly string[]) {
    const cell = ATLAS.cell;
    if (cell !== CELL) {
      throw new Error('[skill-icons.json] 셀 크기 불일치: ' + cell + ' != ' + CELL);
    }
    const imgW = ATLAS.cols * cell;
    const imgH = ATLAS.rows * cell;
    const cap = weaponIds.length;
    this.cap = cap;
    this.sxN = new Int16Array(cap);
    this.syN = new Int16Array(cap);
    this.sxE = new Int16Array(cap);
    this.syE = new Int16Array(cap);
    this.sizeN = new Float32Array(cap);
    this.sizeE = new Float32Array(cap);
    this.rotN = new Uint8Array(cap);
    this.rotE = new Uint8Array(cap);
    this.hasN = new Uint8Array(cap);
    this.hasE = new Uint8Array(cap);

    for (let i = 0; i < cap; i++) {
      const id = weaponIds[i];
      const visual = VISUALS[id] ?? DEFAULT_VISUAL;
      this.sizeN[i] = visual.size;
      this.sizeE[i] = visual.sizeEvo;
      this.rotN[i] = visual.rot;
      this.rotE[i] = visual.rotEvo;
      // 문자열 조합은 여기(생성 시)에서만 — 렌더 루프에서는 표 조회만 한다.
      this.hasN[i] = this.writeFrame(this.sxN, this.syN, i, id, imgW, imgH) ? 1 : 0;
      this.hasE[i] = this.writeFrame(this.sxE, this.syE, i, 'evo:' + id, imgW, imgH) ? 1 : 0;
    }

    this.img = new Image();
    this.img.onload = () => { this.ready = true; };
    this.img.onerror = () => {
      // 1회만 캐시 우회 재시도 — 그래도 실패하면 폴백 스프라이트로 계속 플레이한다.
      if (this.retried) {
        console.warn('[skill-icons.png] 투사체 아이콘 로드 실패 — 기본 투사체 스프라이트로 표시합니다.');
        return;
      }
      this.retried = true;
      this.img.src = iconsUrl + (iconsUrl.includes('?') ? '&' : '?') + 'retry=1';
    };
    this.img.src = iconsUrl;
  }

  /** 프레임 하나의 아틀라스 원점을 표에 기록한다. 프레임이 없으면 false. */
  private writeFrame(sxTable: Int16Array, syTable: Int16Array, i: number,
    frameId: string, imgW: number, imgH: number): boolean {
    const frame = ATLAS.frames[frameId];
    if (!frame) return false;
    const x = frame.col * CELL;
    const y = frame.row * CELL;
    if (x < 0 || y < 0 || x + CELL > imgW || y + CELL > imgH) return false;
    sxTable[i] = x;
    syTable[i] = y;
    return true;
  }

  /**
   * 투사체 하나를 아이콘으로 그린다.
   * @returns true = 이 투사체를 처리했다(그렸거나 화면 밖 컬링). false = 폴백으로 그려야 한다.
   */
  draw(ctx: CanvasRenderingContext2D, weaponIdx: number, evolved: number,
    sx: number, sy: number, vx: number, vy: number, lw: number, lh: number): boolean {
    if (!this.ready) return false;
    if (weaponIdx < 0 || weaponIdx >= this.cap) return false;
    const isEvo = evolved === 1;
    if ((isEvo ? this.hasE[weaponIdx] : this.hasN[weaponIdx]) === 0) return false;

    const size = isEvo ? this.sizeE[weaponIdx] : this.sizeN[weaponIdx];
    const half = size * 0.5;
    // 화면 밖 컬링 (기존 drawSprite와 같은 방식)
    if (sx < -half || sx > lw + half || sy < -half || sy > lh + half) return true;

    const srcX = isEvo ? this.sxE[weaponIdx] : this.sxN[weaponIdx];
    const srcY = isEvo ? this.syE[weaponIdx] : this.syN[weaponIdx];
    const rot = isEvo ? this.rotE[weaponIdx] : this.rotN[weaponIdx];

    if (rot === ROT.FLIP_FACE_LEFT || rot === ROT.FLIP_FACE_RIGHT) {
      const flip = rot === ROT.FLIP_FACE_LEFT ? vx > 0 : vx < 0;
      if (flip) {
        ctx.save();
        ctx.translate(sx, sy);
        ctx.scale(-1, 1);
        ctx.drawImage(this.img, srcX, srcY, CELL, CELL, -half, -half, size, size);
        ctx.restore();
      } else {
        ctx.drawImage(this.img, srcX, srcY, CELL, CELL, sx - half, sy - half, size, size);
      }
      return true;
    }

    if (rot === ROT.NONE) {
      ctx.drawImage(this.img, srcX, srcY, CELL, CELL, sx - half, sy - half, size, size);
      return true;
    }

    let angle = 0;
    if (vx !== 0 || vy !== 0) {
      angle = Math.atan2(vy, vx);
      if (rot === ROT.VELOCITY_UP) angle += Math.PI * 0.5;
      else if (rot === ROT.VELOCITY_ROCKET) angle += Math.PI * 0.25;
      else if (rot === ROT.VELOCITY_BRUSH) angle -= Math.PI * 0.75;
    }
    if (angle === 0) {
      ctx.drawImage(this.img, srcX, srcY, CELL, CELL, sx - half, sy - half, size, size);
      return true;
    }
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(angle);
    ctx.drawImage(this.img, srcX, srcY, CELL, CELL, -half, -half, size, size);
    ctx.restore();
    return true;
  }
}
