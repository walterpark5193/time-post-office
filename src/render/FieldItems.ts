/* =========================================================================
   [MODULE: src/render/FieldItems.ts]
   필드 드롭 아이템 4종(대형 자석 우표 · 회복 소포 · 황금 모래시계 · 특급 소인 폭탄)의
   캔버스 렌더 전용 아이콘. 판정·수치·확률은 여기서 다루지 않는다 (전부 engine.json game.fieldItems).
   - 4종은 색감 + 아이콘 심볼로 또렷하게 구분된다:
     자석(빨강 U자 자석) · 회복(초록 십자 하트) · 모래시계(황금 모래시계) · 폭탄(붉은 소인 점선 링 + 심지 폭탄)
   - 핫패스에서 객체·배열 할당 없음 (점선 패턴 배열은 모듈 상수 재사용)
   ========================================================================= */

export const FIELD_ITEM_MAGNET = 0;
export const FIELD_ITEM_HEAL = 1;
export const FIELD_ITEM_HOURGLASS = 2;
export const FIELD_ITEM_BOMB = 3;

const TAU = Math.PI * 2;
const DASH_RING: number[] = [3.9, 4.2];
const NO_DASH: number[] = [];

/** 부유하는 배지 + 심볼을 (sx, sy + bob) 중심에 그린다. sy는 그림자 기준 지면 좌표. */
export function drawFieldItem(
  ctx: CanvasRenderingContext2D, sx: number, sy: number, kind: number, r: number, bob: number
): void {
  const cy = sy + bob;
  // 바닥 그림자 (지면 고정)
  ctx.globalAlpha = 0.2;
  ctx.fillStyle = '#2A1F1D';
  ctx.beginPath();
  ctx.ellipse(sx, sy + r * 0.95, r * 0.7, r * 0.24, 0, 0, TAU);
  ctx.fill();

  let bg = '#FEE2E2';
  let ring = '#DC2626';
  if (kind === FIELD_ITEM_HEAL) { bg = '#DCFCE7'; ring = '#16A34A'; }
  else if (kind === FIELD_ITEM_HOURGLASS) { bg = '#FEF3C7'; ring = '#B45309'; }
  else if (kind === FIELD_ITEM_BOMB) { bg = '#FFE4E6'; ring = '#9F1239'; }

  // 은은한 외곽 글로우
  ctx.globalAlpha = 0.3;
  ctx.fillStyle = ring;
  ctx.beginPath(); ctx.arc(sx, cy, r + 6.75, 0, TAU); ctx.fill();
  // 배지 원: 밝은 바탕 + 어두운 외곽선 + 색 테두리
  ctx.globalAlpha = 1;
  ctx.fillStyle = bg;
  ctx.beginPath(); ctx.arc(sx, cy, r, 0, TAU); ctx.fill();
  ctx.lineWidth = 2.7;
  ctx.strokeStyle = '#2A1F1D';
  ctx.stroke();
  ctx.lineWidth = 3;
  ctx.strokeStyle = ring;
  ctx.beginPath(); ctx.arc(sx, cy, r - 3.6, 0, TAU); ctx.stroke();

  if (kind === FIELD_ITEM_MAGNET) drawMagnet(ctx, sx, cy, r);
  else if (kind === FIELD_ITEM_HEAL) drawHeal(ctx, sx, cy, r);
  else if (kind === FIELD_ITEM_HOURGLASS) drawHourglass(ctx, sx, cy, r);
  else drawBomb(ctx, sx, cy, r);

  ctx.globalAlpha = 1;
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'miter';
  ctx.setLineDash(NO_DASH);
}

/** 빨간 U자 자석 (아래로 열린 극) — 끝단은 밝은 은청 */
function drawMagnet(ctx: CanvasRenderingContext2D, sx: number, cy: number, r: number): void {
  const R = r * 0.44;
  const topY = cy - r * 0.16;
  const legBottom = cy + r * 0.42;
  ctx.lineCap = 'butt';
  ctx.strokeStyle = '#DC2626';
  ctx.lineWidth = r * 0.34;
  ctx.beginPath();
  ctx.arc(sx, topY, R, Math.PI, 0, false);
  ctx.moveTo(sx - R, topY); ctx.lineTo(sx - R, legBottom);
  ctx.moveTo(sx + R, topY); ctx.lineTo(sx + R, legBottom);
  ctx.stroke();
  // 자석 극 끝
  ctx.strokeStyle = '#F8FAFC';
  ctx.lineWidth = r * 0.34;
  ctx.beginPath();
  ctx.moveTo(sx - R, legBottom - r * 0.2); ctx.lineTo(sx - R, legBottom);
  ctx.moveTo(sx + R, legBottom - r * 0.2); ctx.lineTo(sx + R, legBottom);
  ctx.stroke();
  // 극 경계선
  ctx.strokeStyle = '#2A1F1D';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(sx - R - r * 0.17, legBottom - r * 0.2); ctx.lineTo(sx - R + r * 0.17, legBottom - r * 0.2);
  ctx.moveTo(sx + R - r * 0.17, legBottom - r * 0.2); ctx.lineTo(sx + R + r * 0.17, legBottom - r * 0.2);
  ctx.stroke();
}

/** 초록 하트 + 흰 십자 (회복) */
function drawHeal(ctx: CanvasRenderingContext2D, sx: number, cy: number, r: number): void {
  const hs = r * 0.56;
  const hy = cy - hs * 0.02;
  ctx.fillStyle = '#16A34A';
  ctx.strokeStyle = '#14532D';
  ctx.lineWidth = 2.25;
  ctx.beginPath();
  ctx.moveTo(sx, hy + hs * 0.92);
  ctx.bezierCurveTo(sx - hs * 1.45, hy + hs * 0.02, sx - hs * 0.95, hy - hs * 1.02, sx, hy - hs * 0.3);
  ctx.bezierCurveTo(sx + hs * 0.95, hy - hs * 1.02, sx + hs * 1.45, hy + hs * 0.02, sx, hy + hs * 0.92);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // 흰 십자
  ctx.fillStyle = '#FFFFFF';
  const cw = hs * 0.26;
  const cl = hs * 0.86;
  const ccy = hy + hs * 0.05;
  ctx.fillRect(sx - cw, ccy - cl * 0.5, cw * 2, cl);
  ctx.fillRect(sx - cl * 0.5, ccy - cw, cl, cw * 2);
}

/** 황금 모래시계 (위·아래 삼각 유리 + 모래 + 나무 캡) */
function drawHourglass(ctx: CanvasRenderingContext2D, sx: number, cy: number, r: number): void {
  const w = r * 0.42;
  const h = r * 0.52;
  ctx.fillStyle = '#FEF9C3';
  ctx.strokeStyle = '#B45309';
  ctx.lineWidth = 2.1;
  ctx.beginPath();
  ctx.moveTo(sx - w, cy - h); ctx.lineTo(sx + w, cy - h); ctx.lineTo(sx, cy - r * 0.04);
  ctx.lineTo(sx + w, cy + h); ctx.lineTo(sx - w, cy + h); ctx.lineTo(sx, cy + r * 0.04);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  // 위쪽 모래
  ctx.fillStyle = '#F59E0B';
  ctx.beginPath();
  ctx.moveTo(sx - w * 0.62, cy - h * 0.82); ctx.lineTo(sx + w * 0.62, cy - h * 0.82);
  ctx.lineTo(sx, cy - r * 0.14); ctx.closePath(); ctx.fill();
  // 아래쪽 모래 더미
  ctx.beginPath();
  ctx.moveTo(sx - w * 0.72, cy + h * 0.82); ctx.lineTo(sx + w * 0.72, cy + h * 0.82);
  ctx.lineTo(sx, cy + r * 0.18); ctx.closePath(); ctx.fill();
  // 상·하 캡
  ctx.fillStyle = '#92400E';
  ctx.fillRect(sx - w * 1.15, cy - h - r * 0.08, w * 2.3, r * 0.16);
  ctx.fillRect(sx - w * 1.15, cy + h - r * 0.08, w * 2.3, r * 0.16);
}

/** 붉은 소인 점선 링 + 심지 달린 폭탄 (특급 소인 폭탄) */
function drawBomb(ctx: CanvasRenderingContext2D, sx: number, cy: number, r: number): void {
  // 우편 소인 느낌의 점선 취소선 링
  ctx.strokeStyle = 'rgba(159, 18, 57, 0.8)';
  ctx.lineWidth = 2.25;
  ctx.setLineDash(DASH_RING);
  ctx.beginPath(); ctx.arc(sx, cy, r * 0.78, 0, TAU); ctx.stroke();
  ctx.setLineDash(NO_DASH);
  // 폭탄 몸통
  const br = r * 0.46;
  const by = cy + r * 0.08;
  ctx.fillStyle = '#B91C1C';
  ctx.strokeStyle = '#450A0A';
  ctx.lineWidth = 2.25;
  ctx.beginPath(); ctx.arc(sx, by, br, 0, TAU); ctx.fill(); ctx.stroke();
  // 하이라이트
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
  ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.arc(sx, by, br * 0.62, Math.PI * 1.12, Math.PI * 1.55); ctx.stroke();
  // 심지
  ctx.strokeStyle = '#78350F';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(sx + br * 0.55, by - br * 0.72);
  ctx.quadraticCurveTo(sx + br * 0.95, by - br * 1.1, sx + br * 0.82, by - br * 1.48);
  ctx.stroke();
  ctx.lineCap = 'butt';
  // 불꽃 스파크
  const spx = sx + br * 0.82;
  const spy = by - br * 1.52;
  ctx.fillStyle = '#FBBF24';
  ctx.strokeStyle = '#F59E0B';
  ctx.lineWidth = 2.1;
  ctx.beginPath(); ctx.arc(spx, spy, r * 0.11, 0, TAU); ctx.fill();
  ctx.beginPath();
  for (let k = 0; k < 4; k++) {
    const a = k * Math.PI / 2 + Math.PI / 4;
    ctx.moveTo(spx + Math.cos(a) * r * 0.16, spy + Math.sin(a) * r * 0.16);
    ctx.lineTo(spx + Math.cos(a) * r * 0.26, spy + Math.sin(a) * r * 0.26);
  }
  ctx.stroke();
}
