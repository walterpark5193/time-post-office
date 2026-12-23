/* =========================================================================
   [MODULE: src/render/DeliveryRoute.ts]
   배달 노선 그리기의 캔버스 렌더 전용 — 지나온 길의 '우편 노선' 선과 소인 폭발 자국.
   판정·피해·쿨타임은 여기서 다루지 않는다 (전부 engine.json game.deliveryRoute).
   - drawRouteTrail: 남아 있는 궤적을 먹빛 바탕선 + 청록 선으로 그린다. 나이가 많을수록 옅다.
     적·HUD를 가리지 않도록 불투명도를 낮게 두고, 쿨타임 중에는 더 옅게(cooldownMul) 그린다.
   - drawRouteBurstOutline: 소인 폭발 순간의 고리 윤곽을 인주 빨강으로 남긴다.
   - 핫패스에서 객체·배열 할당 없음 (점 배열은 호출자가 가진 Float32Array 그대로 읽는다)
   ========================================================================= */

const TAU = Math.PI * 2;
/** 궤적 나이별 불투명도 단계 수 — 구간마다 stroke를 부르지 않도록 묶는다 */
const ROUTE_ALPHA_BANDS = 6;
/** 노선 바탕선(먹빛) · 노선 선(청록) · 머리 점 · 폭발 자국(인주 빨강) */
const ROUTE_SHADOW = '#2a1f1d';
const ROUTE_INK = '#3f7d82';
const ROUTE_HEAD = '#7fb4b8';
const BURST_INK = '#b02f1e';

/**
 * 남아 있는 배달 노선 궤적을 그린다.
 * @param xs/ys/ts 점 좌표·기록 시각(초) — ts는 최근 점일수록 크다(오래된 점이 앞)
 * @param count 유효한 점 수
 * @param nowSec 현재 게임 시간(초)
 * @param trailSec 궤적이 남는 시간(초)
 * @param maxAlpha 가장 최근 구간의 불투명도
 * @param cooldownMul 쿨타임 중이면 1 미만(옅게), 아니면 1
 */
export function drawRouteTrail(
  ctx: CanvasRenderingContext2D,
  xs: Float32Array, ys: Float32Array, ts: Float32Array, count: number,
  nowSec: number, trailSec: number, maxAlpha: number, widthPx: number,
  cooldownMul: number, camX: number, camY: number,
): void {
  if (count < 2 || trailSec <= 0 || maxAlpha <= 0) return;
  const prevAlpha = ctx.globalAlpha;
  const prevCap = ctx.lineCap;
  const prevJoin = ctx.lineJoin;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // 1) 바탕선: 먹빛 한 줄 — 밝은 바닥·어두운 바닥 어디서도 선이 읽히게 한다
  ctx.strokeStyle = ROUTE_SHADOW;
  ctx.lineWidth = widthPx + 2.4;
  ctx.globalAlpha = maxAlpha * cooldownMul * 0.5;
  ctx.beginPath();
  ctx.moveTo(xs[0] - camX, ys[0] - camY);
  for (let i = 1; i < count; i++) ctx.lineTo(xs[i] - camX, ys[i] - camY);
  ctx.stroke();

  // 2) 청록 선: 구간마다 나이 비율로 불투명도를 낮춰 '지나가며 옅어지는' 느낌을 준다.
  //    구간별 불투명도는 6단계로 묶어 한 번에 긋는다 — 궤적이 가득 차도 선 굵기 6번으로 끝난다.
  ctx.strokeStyle = ROUTE_INK;
  ctx.lineWidth = widthPx;
  for (let band = 0; band < ROUTE_ALPHA_BANDS; band++) {
    const k = (band + 0.5) / ROUTE_ALPHA_BANDS;
    const a = maxAlpha * cooldownMul * Math.pow(k, 0.7);
    if (a < 0.02) continue;
    let any = false;
    ctx.beginPath();
    for (let i = 1; i < count; i++) {
      const age = nowSec - ts[i];
      if (age < 0) continue;
      const kSeg = 1 - age / trailSec;
      if (kSeg <= 0) continue;
      let b = (kSeg * ROUTE_ALPHA_BANDS) | 0;
      if (b >= ROUTE_ALPHA_BANDS) b = ROUTE_ALPHA_BANDS - 1;
      if (b !== band) continue;
      ctx.moveTo(xs[i - 1] - camX, ys[i - 1] - camY);
      ctx.lineTo(xs[i] - camX, ys[i] - camY);
      any = true;
    }
    if (!any) continue;
    ctx.globalAlpha = a;
    ctx.stroke();
  }

  // 3) 머리 점: 선이 지금 어디까지 왔는지 작은 점으로 표시
  const last = count - 1;
  ctx.globalAlpha = maxAlpha * cooldownMul * 0.9;
  ctx.fillStyle = ROUTE_HEAD;
  ctx.beginPath();
  ctx.arc(xs[last] - camX, ys[last] - camY, widthPx, 0, TAU);
  ctx.fill();

  ctx.globalAlpha = prevAlpha;
  ctx.lineCap = prevCap;
  ctx.lineJoin = prevJoin;
}

/**
 * 소인 폭발 순간 닫혔던 고리의 윤곽을 인주 빨강으로 남긴다.
 * @param ttl 남은 시간(초) · dur 처음 남긴 시간(초)
 */
export function drawRouteBurstOutline(
  ctx: CanvasRenderingContext2D,
  polyX: Float32Array, polyY: Float32Array, count: number,
  ttl: number, dur: number, camX: number, camY: number,
): void {
  if (count < 3 || ttl <= 0 || dur <= 0) return;
  const p = Math.min(1, Math.max(0, ttl / dur));
  const prevAlpha = ctx.globalAlpha;
  ctx.beginPath();
  ctx.moveTo(polyX[0] - camX, polyY[0] - camY);
  for (let i = 1; i < count; i++) ctx.lineTo(polyX[i] - camX, polyY[i] - camY);
  ctx.closePath();
  // 인주가 번진 자리: 옅은 채움 + 진한 윤곽
  ctx.fillStyle = 'rgba(176, 47, 30, 0.16)';
  ctx.globalAlpha = p;
  ctx.fill();
  ctx.strokeStyle = BURST_INK;
  ctx.lineWidth = 4.5;
  ctx.globalAlpha = p * 0.85;
  ctx.stroke();
  // 안쪽에 한 번 더 얇게 — 도장이 종이에 눌린 이중 자국
  ctx.strokeStyle = 'rgba(176, 47, 30, 0.5)';
  ctx.lineWidth = 1.8;
  ctx.globalAlpha = p * 0.6;
  ctx.stroke();
  ctx.globalAlpha = prevAlpha;
}

/** 고리 닫힘 예고: 오래된 궤적 점에 맥동 링 + 플레이어까지 점선 안내 */
export function drawRouteClosureHint(
  ctx: CanvasRenderingContext2D,
  tx: number, ty: number, px: number, py: number,
  nowSec: number, camX: number, camY: number, strength: number,
): void {
  const pulse = 0.5 + 0.5 * Math.sin(nowSec * 7);
  const prevAlpha = ctx.globalAlpha;
  ctx.strokeStyle = '#b02f1e';
  ctx.lineWidth = 2.6;
  ctx.globalAlpha = (0.45 + pulse * 0.45) * strength;
  ctx.setLineDash([6, 6]);
  ctx.beginPath();
  ctx.moveTo(px - camX, py - camY);
  ctx.lineTo(tx - camX, ty - camY);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.arc(tx - camX, ty - camY, 16 + pulse * 7, 0, TAU);
  ctx.stroke();
  ctx.fillStyle = '#b02f1e';
  ctx.beginPath();
  ctx.arc(tx - camX, ty - camY, 4, 0, TAU);
  ctx.fill();
  ctx.globalAlpha = prevAlpha;
}
