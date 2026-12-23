/**
 * [MODULE: src/render/JuiceFx.ts]
 * PR #122 타격 연출 5번 — 우체국 테마 파동·잔해 (렌더 전용 · 판정·밸런스 무영향).
 *
 * 엘리트·보스·특수 몹 처치 시 그 자리에 붉은 원형 소인(파동 링)이 퍼지고
 * 종이·우표 조각이 흩어진다. 일반 몹 전체에는 남발하지 않는다(GameScene 호출부가 결정).
 *
 * - 고정 길이 TypedArray 링 버퍼(파동 8 · 잔해 48). 풀이 가득 차면 가장 오래된 칸을 재사용한다.
 * - 핫패스 할당 없음 — 숫자 계산과 drawImage/경로 그리기만 한다.
 * - prefers-reduced-motion·타격 연출 OFF 는 호출부(GameScene)가 게이트하고 clear() 로 잔류를 비운다.
 */

const TAU = Math.PI * 2;

/** 동시에 살아 있을 수 있는 소인 파동 수 */
export const MAX_JUICE_RIPPLES = 8;
/** 동시에 살아 있을 수 있는 종이·우표 조각 수 (후반 400마리에서도 상한 고정) */
export const MAX_JUICE_DEBRIS = 48;
/** 소인 파동 지속(초) */
const RIPPLE_SEC = 0.46;
const DEBRIS_SEC_MIN = 0.5;
const DEBRIS_SEC_MAX = 0.84;

/** 인쇄물 팔레트 — 인주 빨강·미색 종이·먹빛·청록·황동 */
const C_INK = 'rgba(33, 26, 20, 0.78)';
const C_PAPER = '#f2e8d5';
const C_RED = '#b02f1e';
const C_RED_DIM = 'rgba(176, 47, 30, 0.55)';
const C_TEAL = '#2c5a60';
const C_BRASS = '#9a7a3a';

export class JuiceFxPool {
  readonly rippleActive = new Uint8Array(MAX_JUICE_RIPPLES);
  readonly rippleX = new Float32Array(MAX_JUICE_RIPPLES);
  readonly rippleY = new Float32Array(MAX_JUICE_RIPPLES);
  readonly rippleMaxR = new Float32Array(MAX_JUICE_RIPPLES);
  readonly rippleTtl = new Float32Array(MAX_JUICE_RIPPLES);
  readonly rippleTotal = new Float32Array(MAX_JUICE_RIPPLES);
  readonly rippleSeed = new Float32Array(MAX_JUICE_RIPPLES);
  private rippleCursor = 0;
  rippleAlive = 0;

  readonly debrisActive = new Uint8Array(MAX_JUICE_DEBRIS);
  readonly debrisX = new Float32Array(MAX_JUICE_DEBRIS);
  readonly debrisY = new Float32Array(MAX_JUICE_DEBRIS);
  readonly debrisVx = new Float32Array(MAX_JUICE_DEBRIS);
  readonly debrisVy = new Float32Array(MAX_JUICE_DEBRIS);
  readonly debrisRot = new Float32Array(MAX_JUICE_DEBRIS);
  readonly debrisVr = new Float32Array(MAX_JUICE_DEBRIS);
  readonly debrisTtl = new Float32Array(MAX_JUICE_DEBRIS);
  readonly debrisTotal = new Float32Array(MAX_JUICE_DEBRIS);
  readonly debrisSize = new Float32Array(MAX_JUICE_DEBRIS);
  /** 0=종이 조각 · 1=우표 조각(인주) · 2=청록/황동 영수증 조각 */
  readonly debrisShape = new Uint8Array(MAX_JUICE_DEBRIS);
  private debrisCursor = 0;
  debrisAlive = 0;

  /**
   * 처치 자리에 소인 파동 1개 + 종이·우표 조각 count개를 뿌린다.
   * tier: 0=특수 몹 · 1=엘리트 · 2=보스 (파동 반경·조각 수·속도를 키운다)
   */
  spawnKillBurst(x: number, y: number, radius: number, count: number, tier: number): void {
    // 파동: 빈 칸이 없으면 남은 수명이 가장 짧은(가장 오래된) 칸을 덮어쓴다
    let rSlot = -1;
    for (let i = 0; i < MAX_JUICE_RIPPLES; i++) {
      const k = (this.rippleCursor + i) % MAX_JUICE_RIPPLES;
      if (this.rippleActive[k] === 0) { rSlot = k; break; }
    }
    if (rSlot < 0) {
      rSlot = 0; let minTtl = Infinity;
      for (let i = 0; i < MAX_JUICE_RIPPLES; i++) {
        if (this.rippleTtl[i] < minTtl) { minTtl = this.rippleTtl[i]; rSlot = i; }
      }
    }
    this.rippleCursor = (rSlot + 1) % MAX_JUICE_RIPPLES;
    if (this.rippleActive[rSlot] === 0) this.rippleAlive++;
    this.rippleActive[rSlot] = 1;
    this.rippleX[rSlot] = x;
    this.rippleY[rSlot] = y;
    this.rippleMaxR[rSlot] = Math.max(24, radius);
    this.rippleTtl[rSlot] = RIPPLE_SEC;
    this.rippleTotal[rSlot] = RIPPLE_SEC;
    this.rippleSeed[rSlot] = Math.random() * TAU;

    // 잔해: 원형으로 흩어져 나가는 종이·우표 조각. 풀 상한(MAX_JUICE_DEBRIS)을 넘지 않는다
    const n = Math.min(count, MAX_JUICE_DEBRIS);
    const speedScale = tier >= 2 ? 1.5 : tier === 1 ? 1.2 : 0.95;
    for (let c = 0; c < n; c++) {
      const slot = this.debrisCursor;
      this.debrisCursor = (this.debrisCursor + 1) % MAX_JUICE_DEBRIS;
      if (this.debrisActive[slot] === 0) this.debrisAlive++;
      const a = (c / n) * TAU + (Math.random() - 0.5) * 0.9;
      const spd = (80 + Math.random() * 170) * speedScale;
      this.debrisActive[slot] = 1;
      this.debrisX[slot] = x + (Math.random() - 0.5) * 14;
      this.debrisY[slot] = y + (Math.random() - 0.5) * 14;
      this.debrisVx[slot] = Math.cos(a) * spd;
      this.debrisVy[slot] = Math.sin(a) * spd;
      this.debrisRot[slot] = Math.random() * TAU;
      this.debrisVr[slot] = (Math.random() * 2 - 1) * 11;
      const life = DEBRIS_SEC_MIN + Math.random() * (DEBRIS_SEC_MAX - DEBRIS_SEC_MIN);
      this.debrisTtl[slot] = life;
      this.debrisTotal[slot] = life;
      this.debrisSize[slot] = 3.6 + Math.random() * 3.2 + (tier >= 2 ? 1.2 : 0);
      const roll = Math.random();
      this.debrisShape[slot] = roll < 0.56 ? 0 : roll < 0.84 ? 1 : 2;
    }
  }

  /** 파동·잔해 수명·이동 갱신 (고정 스텝 — 일시정지·OFF 면 호출되지 않는다) */
  update(dt: number): void {
    for (let i = 0; i < MAX_JUICE_RIPPLES; i++) {
      if (this.rippleActive[i] === 0) continue;
      this.rippleTtl[i] -= dt;
      if (this.rippleTtl[i] <= 0) { this.rippleTtl[i] = 0; this.rippleActive[i] = 0; this.rippleAlive--; }
    }
    const drag = Math.max(0, 1 - 3.4 * dt);
    for (let i = 0; i < MAX_JUICE_DEBRIS; i++) {
      if (this.debrisActive[i] === 0) continue;
      this.debrisTtl[i] -= dt;
      if (this.debrisTtl[i] <= 0) { this.debrisTtl[i] = 0; this.debrisActive[i] = 0; this.debrisAlive--; continue; }
      this.debrisX[i] += this.debrisVx[i] * dt;
      this.debrisY[i] += this.debrisVy[i] * dt;
      this.debrisVx[i] *= drag;
      this.debrisVy[i] *= drag;
      this.debrisRot[i] += this.debrisVr[i] * dt;
      this.debrisVr[i] *= drag;
    }
  }

  /** 타격 연출 OFF·런 초기화 — 잔류 상태를 전부 비운다 */
  clear(): void {
    this.rippleActive.fill(0); this.rippleTtl.fill(0);
    this.debrisActive.fill(0); this.debrisTtl.fill(0);
    this.rippleCursor = 0; this.debrisCursor = 0;
    this.rippleAlive = 0; this.debrisAlive = 0;
  }

  /**
   * 파동 링 → 종이·우표 조각 순으로 그린다 (캔버스 월드 좌표 — camX/camY 오프셋 적용).
   * 화면 밖은 컬링한다.
   */
  render(ctx: CanvasRenderingContext2D, camX: number, camY: number, lw: number, lh: number): void {
    if (this.rippleAlive <= 0 && this.debrisAlive <= 0) return;
    ctx.save();
    // ── 붉은 원형 소인 파동 ────────────────────────────────────────────
    for (let i = 0; i < MAX_JUICE_RIPPLES; i++) {
      if (this.rippleActive[i] === 0) continue;
      const sx = this.rippleX[i] - camX;
      const sy = this.rippleY[i] - camY;
      const maxR = this.rippleMaxR[i];
      if (sx < -maxR - 8 || sx > lw + maxR + 8 || sy < -maxR - 8 || sy > lh + maxR + 8) continue;
      const total = this.rippleTotal[i];
      const p = 1 - Math.max(0, Math.min(1, this.rippleTtl[i] / total)); // 0 → 1
      const ease = 1 - (1 - p) * (1 - p); // 빠르게 퍼지고 천천히 멈춘다
      const r = maxR * (0.22 + 0.78 * ease);
      const fade = 1 - p;
      // 옅은 인주 틴트 원 (중앙 시야를 가리지 않는 옅은 링 내부만)
      ctx.globalAlpha = 0.10 * fade;
      ctx.fillStyle = C_RED;
      ctx.beginPath(); ctx.arc(sx, sy, r, 0, TAU); ctx.fill();
      // 바깥 소인 링 — 굵게 시작해 가늘게 퍼진다
      ctx.globalAlpha = Math.min(1, 0.92 * fade + 0.08);
      ctx.strokeStyle = C_RED;
      ctx.lineWidth = 1.6 + 5.4 * (1 - p);
      ctx.beginPath(); ctx.arc(sx, sy, r, 0, TAU); ctx.stroke();
      // 안쪽 점선 링 (우체국 소인의 이중 원) — 회전하며 옅어진다
      ctx.globalAlpha = 0.62 * fade;
      ctx.lineWidth = 1.6;
      ctx.setLineDash([5, 6]);
      ctx.lineDashOffset = this.rippleSeed[i] * 8 + p * 26;
      ctx.beginPath(); ctx.arc(sx, sy, r * 0.72, 0, TAU); ctx.stroke();
      ctx.setLineDash([]);
      // 소인 말소 띠 3줄 (원 안을 가로지르는 잔 물결) — 링이 커지면서 짧아진다
      if (r > 20) {
        ctx.globalAlpha = 0.5 * fade;
        ctx.lineWidth = 1.8;
        const half = r * 0.56 * (1 - 0.45 * p);
        for (let b = -1; b <= 1; b++) {
          const by = sy + b * r * 0.24;
          ctx.beginPath();
          ctx.moveTo(sx - half, by);
          ctx.quadraticCurveTo(sx - half * 0.33, by - r * 0.06, sx, by);
          ctx.quadraticCurveTo(sx + half * 0.33, by + r * 0.06, sx + half, by);
          ctx.stroke();
        }
      }
    }
    // ── 종이·우표 조각 ────────────────────────────────────────────────
    for (let i = 0; i < MAX_JUICE_DEBRIS; i++) {
      if (this.debrisActive[i] === 0) continue;
      const sx = this.debrisX[i] - camX;
      const sy = this.debrisY[i] - camY;
      if (sx < -14 || sx > lw + 14 || sy < -14 || sy > lh + 14) continue;
      const total = this.debrisTotal[i];
      const k = this.debrisTtl[i] / total; // 1 → 0
      ctx.globalAlpha = Math.min(1, k / 0.35);
      const s = this.debrisSize[i];
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(this.debrisRot[i]);
      const shape = this.debrisShape[i];
      if (shape === 0) {
        // 미색 종이 조각 — 먹 헤어라인 + 접힌 금
        ctx.fillStyle = C_PAPER;
        ctx.fillRect(-s, -s * 0.66, s * 2, s * 1.32);
        ctx.strokeStyle = C_INK; ctx.lineWidth = 1;
        ctx.strokeRect(-s, -s * 0.66, s * 2, s * 1.32);
        ctx.beginPath(); ctx.moveTo(-s * 0.2, -s * 0.66); ctx.lineTo(-s * 0.2, s * 0.66); ctx.stroke();
      } else if (shape === 1) {
        // 우표 조각 — 인주 빨강 테두리 + 미색 무늬
        ctx.fillStyle = C_RED;
        ctx.fillRect(-s * 0.95, -s * 0.95, s * 1.9, s * 1.9);
        ctx.fillStyle = C_PAPER;
        ctx.fillRect(-s * 0.5, -s * 0.5, s, s);
        ctx.strokeStyle = C_RED_DIM; ctx.lineWidth = 1;
        ctx.strokeRect(-s * 0.95, -s * 0.95, s * 1.9, s * 1.9);
      } else {
        // 청록·황동 영수증 조각
        ctx.fillStyle = (i & 1) === 0 ? C_TEAL : C_BRASS;
        ctx.fillRect(-s * 0.8, -s * 0.5, s * 1.6, s);
        ctx.strokeStyle = C_INK; ctx.lineWidth = 0.9;
        ctx.strokeRect(-s * 0.8, -s * 0.5, s * 1.6, s);
      }
      ctx.restore();
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }
}
