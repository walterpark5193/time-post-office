/* =========================================================================
   [MODULE: src/render/WeaponEffects.ts]
   비투사체 무기 6종 + 잉크 웅덩이의 렌더 전용 이펙트.

   - 판정·범위·데미지·쿨타임 등 시뮬레이션 수치는 이 모듈에서 하나도 바꾸지 않는다.
     여기서 하는 일은 "그리기"뿐이고, 이펙트용 난수는 시뮬레이션 RNG 를 소모하지 않는다.
   - EffectPool 은 고정 길이 TypedArray 링 버퍼(MAX_EFFECTS) — 핫패스에서 객체·배열 할당 없음.
   - 가시성 토글(effectDim)은 호출자가 dimFactor(1 또는 0.35)로 넘긴다.
   ========================================================================= */

export const EFFECT_NONE = 0;
/** 소인 스탬프 / 특대 등기 소인 (근접 충격파) */
export const EFFECT_STAMP = 1;
/** 잔상 검 / 시간 합창 (근접 충격파) */
export const EFFECT_BLADE = 2;
/** 모래시계 / 정시 도착 구역 (둔화 펄스) */
export const EFFECT_HOURGLASS = 3;
/** 증기 우산 / 아이언 익스프레스 (둔화 펄스) */
export const EFFECT_STEAM = 4;
/** 잉크 웅덩이 / 만년필의 바다 (경로 장판) — 디버그 미리보기용 */
export const EFFECT_INK = 5;

/** 동시에 살아 있을 수 있는 이펙트 수 (가장 오래된 칸을 재사용) */
export const MAX_EFFECTS = 64;

const TAU = Math.PI * 2;

/** 시드 기반 결정론적 난수 — 같은 이펙트는 매 프레임 같은 모양으로 그려진다 */
function hash01(seed: number, i: number): number {
  let h = Math.imul((seed * 65536) | 0, 0x9e3779b1) ^ Math.imul(i + 1, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0x2545f491);
  h ^= h >>> 13;
  return ((h >>> 0) % 100003) / 100003;
}

/**
 * 이펙트 수명·위치·반지름만 담는 고정 풀.
 * 시뮬레이션 값이 아니라 그리기 상태이므로, 칸이 모자라면 가장 오래된 칸을 덮어쓴다.
 */
export class EffectPool {
  readonly cap = MAX_EFFECTS;
  readonly kind = new Uint8Array(MAX_EFFECTS);
  readonly x = new Float32Array(MAX_EFFECTS);
  readonly y = new Float32Array(MAX_EFFECTS);
  readonly radius = new Float32Array(MAX_EFFECTS);
  readonly ttl = new Float32Array(MAX_EFFECTS);
  readonly dur = new Float32Array(MAX_EFFECTS);
  readonly evolved = new Uint8Array(MAX_EFFECTS);
  readonly seed = new Float32Array(MAX_EFFECTS);
  private cursor = 0;

  spawn(kind: number, x: number, y: number, radius: number, dur: number,
    evolved: boolean, seed: number): void {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % MAX_EFFECTS;
    this.kind[i] = kind;
    this.x[i] = x; this.y[i] = y;
    this.radius[i] = radius;
    this.ttl[i] = dur; this.dur[i] = dur;
    this.evolved[i] = evolved ? 1 : 0;
    this.seed[i] = seed;
  }

  update(dt: number): void {
    for (let i = 0; i < MAX_EFFECTS; i++) {
      if (this.ttl[i] > 0) this.ttl[i] -= dt;
    }
  }

  clear(): void {
    this.ttl.fill(0);
    this.kind.fill(EFFECT_NONE);
    this.cursor = 0;
  }

  render(ctx: CanvasRenderingContext2D, camX: number, camY: number,
    lw: number, lh: number, dim: number): void {
    for (let i = 0; i < MAX_EFFECTS; i++) {
      const ttl = this.ttl[i];
      if (ttl <= 0) continue;
      const dur = this.dur[i];
      const p = dur > 0 ? Math.min(1, Math.max(0, 1 - ttl / dur)) : 1;
      const r = this.radius[i];
      const sx = this.x[i] - camX;
      const sy = this.y[i] - camY;
      const pad = r * 1.6;
      if (sx < -pad || sx > lw + pad || sy < -pad || sy > lh + pad) continue;
      const seed = this.seed[i];
      const evo = this.evolved[i] === 1;
      switch (this.kind[i]) {
        case EFFECT_STAMP: drawStamp(ctx, sx, sy, r, p, evo, seed, dim); break;
        case EFFECT_BLADE: drawBlade(ctx, sx, sy, r, p, evo, seed, dim); break;
        case EFFECT_HOURGLASS: drawHourglass(ctx, sx, sy, r, p, evo, dim); break;
        case EFFECT_STEAM: drawSteam(ctx, sx, sy, r, p, evo, seed, dim); break;
        case EFFECT_INK: drawInkZone(ctx, sx, sy, r, evo, Math.min(1, (1 - p) * 3), dim); break;
        default: break;
      }
    }
    ctx.globalAlpha = 1;
  }
}

/* ---------------- 근접 충격파: 소인 스탬프 ---------------- */

/** 붉은 원형 우편 소인(도장) + 퍼져나가는 원형 충격파 링 */
function drawStamp(ctx: CanvasRenderingContext2D, sx: number, sy: number,
  r: number, p: number, evolved: boolean, seed: number, dim: number): void {
  // 1) 원형 충격파 링 2겹
  ctx.globalAlpha = dim * (1 - p) * 0.9;
  ctx.strokeStyle = evolved ? '#F59E0B' : '#DC2626';
  ctx.lineWidth = 7 * (1 - p) + 1.5;
  ctx.beginPath(); ctx.arc(sx, sy, r * (0.35 + 0.65 * Math.sqrt(p)), 0, TAU); ctx.stroke();
  const p2 = (p - 0.18) / 0.82;
  if (p2 > 0) {
    ctx.globalAlpha = dim * (1 - p2) * 0.45;
    ctx.lineWidth = 3 * (1 - p2) + 1;
    ctx.beginPath(); ctx.arc(sx, sy, r * (0.2 + 0.8 * Math.sqrt(p2)), 0, TAU); ctx.stroke();
  }

  // 2) 찍히는 도장 마크 — 짧게 번쩍였다가 천천히 사라진다
  const fade = p < 0.1 ? p / 0.1 : p > 0.6 ? Math.max(0, 1 - (p - 0.6) / 0.4) : 1;
  if (fade > 0) {
    const mr = r * 0.46;
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate((seed - 0.5) * 0.5);
    ctx.strokeStyle = '#B91C1C';
    ctx.globalAlpha = dim * fade * 0.92;
    ctx.lineWidth = 3.4;
    ctx.beginPath(); ctx.arc(0, 0, mr, 0, TAU); ctx.stroke();
    ctx.globalAlpha = dim * fade * 0.8;
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(0, 0, mr * 0.8, 0, TAU); ctx.stroke();
    // 가로 물결/선 2줄
    ctx.globalAlpha = dim * fade * 0.85;
    ctx.lineWidth = 2.6;
    for (let line = 0; line < 2; line++) {
      const y0 = -mr * 0.22 + line * mr * 0.44;
      ctx.beginPath();
      ctx.moveTo(-mr * 0.7, y0);
      for (let sgm = 1; sgm <= 4; sgm++) {
        ctx.lineTo(-mr * 0.7 + mr * 1.4 * (sgm / 4), y0 + (sgm % 2 === 0 ? -1 : 1) * mr * 0.09);
      }
      ctx.stroke();
    }
    // 진화(특대 등기 소인): 금테 + 더 진한 등기 테두리
    if (evolved) {
      ctx.strokeStyle = '#F59E0B';
      ctx.globalAlpha = dim * fade * 0.95;
      ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.arc(0, 0, mr * 1.14, 0, TAU); ctx.stroke();
      ctx.globalAlpha = dim * fade * 0.5;
      ctx.lineWidth = 6;
      ctx.beginPath(); ctx.arc(0, 0, mr * 1.14, 0.55, 0.55 + TAU * 0.7); ctx.stroke();
    }
    ctx.restore();
  }

  // 3) 튀는 잉크 방울
  ctx.fillStyle = evolved ? '#F59E0B' : '#DC2626';
  for (let k = 0; k < 7; k++) {
    const a = hash01(seed, k) * TAU;
    const d = r * (0.5 + 0.55 * Math.sqrt(p)) * (0.8 + 0.4 * hash01(seed, k + 11));
    ctx.globalAlpha = dim * (1 - p) * 0.5;
    ctx.beginPath();
    ctx.arc(sx + Math.cos(a) * d, sy + Math.sin(a) * d,
      1.6 + 2.4 * hash01(seed, k + 21) * (1 - p), 0, TAU);
    ctx.fill();
  }
}

/* ---------------- 근접 충격파: 잔상 검 ---------------- */

/** 초승달 검기 3겹 회전 슬래시 아크 + 잔상 링 */
function drawBlade(ctx: CanvasRenderingContext2D, sx: number, sy: number,
  r: number, p: number, evolved: boolean, seed: number, dim: number): void {
  // 잔상 링
  ctx.globalAlpha = dim * (1 - p) * 0.3;
  ctx.strokeStyle = evolved ? '#FACC15' : '#0EA5E9';
  ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(sx, sy, r * 0.96, 0, TAU); ctx.stroke();

  const baseA = seed * TAU + p * 1.5;
  const sweep = 1.5;
  for (let k = 0; k < 3; k++) {
    const rad = r * (1 - 0.13 * k) * (0.88 + 0.12 * Math.min(1, p / 0.25));
    const a0 = baseA + k * 0.26;
    const alpha = dim * (1 - p) * (k === 0 ? 0.95 : 0.6 - 0.12 * k);
    if (alpha <= 0) continue;
    // 밝은 바닥(종이색) 위에서도 보이도록 진한 청백/금빛 몸통 + 흰 코어 순으로 겹친다
    const body = evolved
      ? (k === 0 ? '#F59E0B' : k === 1 ? '#FBBF24' : '#7C3AED')
      : (k === 0 ? '#0284C7' : k === 1 ? '#0EA5E9' : '#38BDF8');
    const core = evolved ? '#FEF3C7' : '#F0F9FF';
    // 초승달 면 — 바깥 호에서 안쪽 호로 돌아오는 부채꼴 채우기(칼날의 폭)
    const innerR = rad * (0.55 + 0.1 * k);
    ctx.globalAlpha = alpha * 0.3;
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.arc(sx, sy, rad, a0, a0 + sweep);
    ctx.arc(sx, sy, innerR, a0 + sweep, a0, true);
    ctx.closePath(); ctx.fill();
    // 날 끝을 따라가는 굵은 선 + 흰 코어
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = body;
    ctx.lineCap = 'round';
    ctx.lineWidth = (13 - 3 * k) * (1 - 0.35 * p);
    ctx.beginPath(); ctx.arc(sx, sy, rad, a0, a0 + sweep); ctx.stroke();
    ctx.globalAlpha = alpha * 0.9;
    ctx.strokeStyle = core;
    ctx.lineWidth = 3.2 * (1 - 0.4 * p);
    ctx.beginPath(); ctx.arc(sx, sy, rad * 0.95, a0 + 0.05, a0 + sweep - 0.05); ctx.stroke();
    // 선단의 밝은 점
    const tipA = a0 + sweep;
    ctx.globalAlpha = alpha * 0.95;
    ctx.fillStyle = evolved ? '#FDE68A' : '#E0F2FE';
    ctx.beginPath();
    ctx.arc(sx + Math.cos(tipA) * rad, sy + Math.sin(tipA) * rad,
      1.6 + 2.6 * (1 - p), 0, TAU);
    ctx.fill();
  }
  ctx.lineCap = 'butt';
}

/* ---------------- 둔화 펄스: 모래시계 ---------------- */

/** 황금빛 시계 파동 링 + 12/3/6/9시 눈금과 시계 바늘 */
function drawHourglass(ctx: CanvasRenderingContext2D, sx: number, sy: number,
  r: number, p: number, evolved: boolean, dim: number): void {
  for (let w = 0; w < 2; w++) {
    const pw = (p - w * 0.16) / (1 - w * 0.16);
    if (pw <= 0) continue;
    ctx.globalAlpha = dim * (1 - pw) * (w === 0 ? 0.9 : 0.45);
    ctx.strokeStyle = w === 0 ? '#F59E0B' : '#FCD34D';
    ctx.lineWidth = (w === 0 ? 4.5 : 2.2) * (1 - pw) + 1.2;
    ctx.beginPath(); ctx.arc(sx, sy, r * (0.22 + 0.78 * Math.sqrt(pw)), 0, TAU); ctx.stroke();
  }

  const a = Math.min(1, p / 0.12) * (1 - Math.max(0, (p - 0.45) / 0.55));
  if (a <= 0) return;
  const R = r * 0.52;
  ctx.strokeStyle = evolved ? '#FBBF24' : '#D97706';
  ctx.globalAlpha = dim * a * 0.85;
  ctx.lineWidth = 2.2;
  ctx.beginPath(); ctx.arc(sx, sy, R, 0, TAU); ctx.stroke();
  for (let t = 0; t < 12; t++) {
    const ta = -Math.PI / 2 + t * TAU / 12;
    const major = t % 3 === 0;
    ctx.globalAlpha = dim * a * (major ? 0.95 : 0.5);
    ctx.lineWidth = major ? 2.4 : 1.4;
    ctx.beginPath();
    ctx.moveTo(sx + Math.cos(ta) * R * (major ? 0.7 : 0.84), sy + Math.sin(ta) * R * (major ? 0.7 : 0.84));
    ctx.lineTo(sx + Math.cos(ta) * R * 0.97, sy + Math.sin(ta) * R * 0.97);
    ctx.stroke();
  }
  // 시침·분침
  const hourA = -Math.PI / 2 + p * 1.4;
  const minA = -Math.PI / 2 + p * 3.4;
  ctx.globalAlpha = dim * a * 0.95;
  ctx.strokeStyle = evolved ? '#FDE68A' : '#B45309';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.lineTo(sx + Math.cos(hourA) * R * 0.45, sy + Math.sin(hourA) * R * 0.45);
  ctx.moveTo(sx, sy);
  ctx.lineTo(sx + Math.cos(minA) * R * 0.7, sy + Math.sin(minA) * R * 0.7);
  ctx.stroke();
  ctx.lineCap = 'butt';
  ctx.globalAlpha = dim * a * 0.9;
  ctx.fillStyle = '#FCD34D';
  ctx.beginPath(); ctx.arc(sx, sy, 3, 0, TAU); ctx.fill();
  // 진화(정시 도착 구역): 선명한 황금 시계 오라
  if (evolved) {
    ctx.globalAlpha = dim * a * 0.45;
    ctx.strokeStyle = '#F59E0B';
    ctx.lineWidth = 6;
    ctx.beginPath(); ctx.arc(sx, sy, R * 1.16, 0, TAU); ctx.stroke();
  }
}

/* ---------------- 둔화 펄스: 증기 우산 ---------------- */

/** 하얀 증기 펄스 링 + 외곽 증기 구름/물방울 */
function drawSteam(ctx: CanvasRenderingContext2D, sx: number, sy: number,
  r: number, p: number, evolved: boolean, seed: number, dim: number): void {
  // 진화(아이언 익스프레스): 황동 고압 링을 깔고 그 위에 흰 증기를 얹는다
  if (evolved) {
    ctx.globalAlpha = dim * (1 - p) * 0.55;
    ctx.strokeStyle = '#B45309';
    ctx.lineWidth = 8 * (1 - p) + 2;
    ctx.beginPath(); ctx.arc(sx, sy, r * (0.24 + 0.76 * Math.sqrt(p)), 0, TAU); ctx.stroke();
  }
  for (let w = 0; w < 2; w++) {
    const pw = (p - w * 0.2) / (1 - w * 0.2);
    if (pw <= 0) continue;
    const ringR = r * (0.3 + 0.7 * Math.sqrt(pw));
    const lw = (w === 0 ? 6 : 3) * (1 - pw) + 1.5;
    // 밝은 바닥에서도 보이도록 흰 링 아래에 옅은 회청색 테를 깐다
    ctx.globalAlpha = dim * (1 - pw) * (w === 0 ? 0.32 : 0.18);
    ctx.strokeStyle = '#94A3B8';
    ctx.lineWidth = lw + 3;
    ctx.beginPath(); ctx.arc(sx, sy, ringR, 0, TAU); ctx.stroke();
    ctx.globalAlpha = dim * (1 - pw) * (w === 0 ? 0.8 : 0.45);
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = lw;
    ctx.beginPath(); ctx.arc(sx, sy, ringR, 0, TAU); ctx.stroke();
  }
  // 외곽 증기 구름/물방울 링
  for (let k = 0; k < 12; k++) {
    const a = seed * TAU + (k / 12) * TAU + hash01(seed, k) * 0.4;
    const d = r * (0.55 + 0.45 * Math.sqrt(p)) * (0.9 + 0.25 * hash01(seed, k + 5));
    const size = (4 + 5 * hash01(seed, k + 13)) * (0.5 + 0.8 * p) * (1 - p * 0.4);
    ctx.globalAlpha = dim * (1 - p) * 0.55;
    ctx.fillStyle = evolved && k % 3 === 0 ? '#FDBA74' : '#F8FAFC';
    ctx.strokeStyle = '#94A3B8';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(sx + Math.cos(a) * d, sy + Math.sin(a) * d - p * 8, size, 0, TAU);
    ctx.fill(); ctx.stroke();
  }
}

/* ---------------- 빔 계열 ---------------- */

/**
 * 빨간 펜 레이저: 굵은 붉은 외곽 글로우 + 중간 빨간선 + 밝은 코어선 + 끝점 타격 십자.
 * @param alpha 남은 수명 비율 (1 → 0)
 */
export function drawLaserBeam(ctx: CanvasRenderingContext2D, x1: number, y1: number,
  x2: number, y2: number, alpha: number, evolved: boolean): void {
  const wMul = evolved ? 1.5 : 1;
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#DC2626';
  ctx.globalAlpha = alpha * 0.35;
  ctx.lineWidth = 10 * wMul;
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  ctx.globalAlpha = alpha * 0.9;
  ctx.strokeStyle = evolved ? '#EF4444' : '#DC2626';
  ctx.lineWidth = 4 * wMul;
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = '#FFFBEB';
  ctx.lineWidth = 1.5 * wMul;
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();

  // 끝점 타격: 십자 스파크 + 충격 원
  const d = Math.hypot(x2 - x1, y2 - y1) || 1;
  const ux = (x2 - x1) / d;
  const uy = (y2 - y1) / d;
  const spark = (evolved ? 13 : 9) * (0.6 + 0.4 * alpha);
  ctx.globalAlpha = alpha * 0.95;
  ctx.strokeStyle = '#FECACA';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(x2 - uy * spark, y2 + ux * spark);
  ctx.lineTo(x2 + uy * spark, y2 - ux * spark);
  ctx.moveTo(x2 - ux * spark * 0.8, y2 - uy * spark * 0.8);
  ctx.lineTo(x2 + ux * spark * 0.8, y2 + uy * spark * 0.8);
  ctx.stroke();
  ctx.beginPath(); ctx.arc(x2, y2, 4.5 * wMul * (0.7 + 0.3 * alpha), 0, TAU); ctx.stroke();
  // 발사 지점 섬광
  ctx.globalAlpha = alpha * 0.7;
  ctx.strokeStyle = '#FCA5A5';
  ctx.beginPath(); ctx.arc(x1, y1, 6 * wMul, 0, TAU); ctx.stroke();
  ctx.lineCap = 'butt';
}

/**
 * 전보 번개: 시작점→끝점을 6분할한 지그재그 폴리라인 + 하늘색 글로우 + 흰 코어선.
 * @param jitter 빔 슬롯별 고정 난수 배열, @param offset 그 슬롯의 시작 인덱스
 */
export function drawLightningBeam(ctx: CanvasRenderingContext2D, x1: number, y1: number,
  x2: number, y2: number, alpha: number, evolved: boolean,
  jitter: Float32Array, offset: number): void {
  const seg = 6;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const amp = Math.min(38, len * 0.09 + 9);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  for (let s = 1; s < seg; s++) {
    const t = s / seg;
    const off = (jitter[offset + s] - 0.5) * 2 * amp * Math.sin(t * Math.PI);
    ctx.lineTo(x1 + dx * t + nx * off, y1 + dy * t + ny * off);
  }
  ctx.lineTo(x2, y2);
  // 3겹 글로우: 넓고 옅은 하늘색 → 진한 하늘색 → 흰 코어
  ctx.globalAlpha = alpha * 0.3;
  ctx.strokeStyle = '#0284C7';
  ctx.lineWidth = evolved ? 16 : 12;
  ctx.stroke();
  ctx.globalAlpha = alpha * 0.6;
  ctx.strokeStyle = '#38BDF8';
  ctx.lineWidth = evolved ? 9 : 6.5;
  ctx.stroke();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = '#F0F9FF';
  ctx.lineWidth = 2.2;
  ctx.stroke();

  // 진화(무선 전신): 꼭짓점마다 보라·금빛 스파크
  if (evolved) {
    for (let s = 1; s < seg; s++) {
      const t = s / seg;
      const off = (jitter[offset + s] - 0.5) * 2 * amp * Math.sin(t * Math.PI);
      ctx.globalAlpha = alpha * 0.8;
      ctx.fillStyle = s % 2 === 0 ? '#C4B5FD' : '#FDE68A';
      ctx.beginPath();
      ctx.arc(x1 + dx * t + nx * off, y1 + dy * t + ny * off, 2.6, 0, TAU);
      ctx.fill();
    }
  }
  // 도착점 스파크
  ctx.globalAlpha = alpha * 0.8;
  ctx.strokeStyle = '#E0F2FE';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(x2, y2, 5 * (0.6 + 0.4 * alpha), 0, TAU); ctx.stroke();
  ctx.lineJoin = 'miter';
  ctx.lineCap = 'butt';
}

/* ---------------- 경로 장판: 잉크 웅덩이 ---------------- */

/**
 * 짙은 잉크 중심부 + 번지는 2겹 테두리 + 잉크 방울/물결 하이라이트.
 * 보스·적의 inkTtl 웅덩이(플레이어 감속 지형)와 구분되도록 남색 계열로 정리한다.
 * @param fade 수명 비율 (사라질 때 부드럽게)  @param dim 가시성 토글 배율
 */
export function drawInkZone(ctx: CanvasRenderingContext2D, sx: number, sy: number,
  r: number, evolved: boolean, fade: number, dim: number): void {
  const a = fade * dim;
  if (a <= 0) return;
  // 번지는 외곽 테 (판정은 원형이라 시각도 원에 가깝게 유지)
  ctx.globalAlpha = a * 0.15;
  ctx.fillStyle = '#312E81';
  ctx.beginPath(); ctx.ellipse(sx, sy, r * 1.12, r * 1.02, 0, 0, TAU); ctx.fill();
  // 몸통
  ctx.globalAlpha = a * 0.42;
  ctx.fillStyle = '#1E1B4B';
  ctx.beginPath(); ctx.ellipse(sx, sy, r, r * 0.92, 0, 0, TAU); ctx.fill();
  // 중심 짙은 잉크 (위를 지나는 적·우표가 가려지지 않도록 농도를 낮춘다)
  ctx.globalAlpha = a * 0.33;
  ctx.fillStyle = '#0F0D2E';
  ctx.beginPath(); ctx.ellipse(sx, sy, r * 0.6, r * 0.55, 0, 0, TAU); ctx.fill();
  // 2겹 테두리 — 가장 바깥 테가 실제 판정 반경(r)
  ctx.globalAlpha = a * 0.6;
  ctx.strokeStyle = '#818CF8';
  ctx.lineWidth = 2.2;
  ctx.beginPath(); ctx.ellipse(sx, sy, r, r * 0.94, 0, 0, TAU); ctx.stroke();
  ctx.globalAlpha = a * 0.28;
  ctx.lineWidth = 5;
  ctx.beginPath(); ctx.ellipse(sx, sy, r * 1.06, r * 1, 0, 0, TAU); ctx.stroke();
  // 잉크 방울 (좌표 해시라 매 프레임 흔들리지 않는다)
  ctx.fillStyle = '#312E81';
  for (let k = 0; k < 3; k++) {
    const ang = hash01(sx * 0.017 + sy * 0.031, k) * TAU;
    const d = r * (0.95 + 0.2 * hash01(sx + sy, k + 3));
    ctx.globalAlpha = a * 0.3;
    ctx.beginPath();
    ctx.ellipse(sx + Math.cos(ang) * d, sy + Math.sin(ang) * d * 0.9,
      r * 0.11, r * 0.09, 0, 0, TAU);
    ctx.fill();
  }
  // 물결 하이라이트
  ctx.globalAlpha = a * 0.35;
  ctx.strokeStyle = '#A5B4FC';
  ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.ellipse(sx, sy, r * 0.52, r * 0.46, 0, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
  // 진화(만년필의 바다): 금테 + 펜촉 하이라이트
  if (evolved) {
    ctx.globalAlpha = a * 0.55;
    ctx.strokeStyle = '#F59E0B';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(sx, sy, r * 0.9, r * 0.84, 0, 0, TAU); ctx.stroke();
    ctx.globalAlpha = a * 0.5;
    ctx.fillStyle = '#FDE68A';
    ctx.beginPath();
    ctx.moveTo(sx, sy - r * 0.16);
    ctx.lineTo(sx + r * 0.12, sy);
    ctx.lineTo(sx, sy + r * 0.16);
    ctx.lineTo(sx - r * 0.12, sy);
    ctx.closePath(); ctx.fill();
  }
}
