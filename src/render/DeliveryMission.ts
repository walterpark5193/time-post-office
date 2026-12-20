/* =========================================================================
   [MODULE: src/render/DeliveryMission.ts]
   긴급 배달 미션(돌발 목적지 퀘스트)의 캔버스 렌더 전용 — 수취인 우체통 + 배달 구역.
   판정·수치·보상은 여기서 다루지 않는다 (전부 engine.json game.deliveryMission).
   - drawDeliveryZone: 바닥의 반짝이는 배달 구역(회전 점선 링 + 붉은 채움). 적 아래 층에 그린다.
   - drawDeliveryPostbox: 빨간/황동 우체통 + 구역을 도는 반짝임. 적·플레이어 위 층에 그린다.
   - 색은 HUD 배너·방향 표시기와 같은 붉은-황동 계열이라 적(잉크·사진 떼)과 섞여도 눈에 띈다.
   - 핫패스에서 객체·배열 할당 없음 (점선 패턴 배열은 모듈 상수 재사용)
   ========================================================================= */

const TAU = Math.PI * 2;
const ZONE_DASH: number[] = [13.5, 10.5];
const NO_DASH: number[] = [];

/** 4각 반짝임(별) — 반지름 s의 십자 별을 (x, y)에 그린다 */
function drawSparkle(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, alpha: number): void {
  ctx.globalAlpha = alpha;
  ctx.fillStyle = '#FEF3C7';
  ctx.beginPath();
  ctx.moveTo(x, y - s);
  ctx.lineTo(x + s * 0.28, y - s * 0.28);
  ctx.lineTo(x + s, y);
  ctx.lineTo(x + s * 0.28, y + s * 0.28);
  ctx.lineTo(x, y + s);
  ctx.lineTo(x - s * 0.28, y + s * 0.28);
  ctx.lineTo(x - s, y);
  ctx.lineTo(x - s * 0.28, y - s * 0.28);
  ctx.closePath();
  ctx.fill();
}

/** 배달 구역 (지면 층): 은은한 붉은 채움 + 맥동하는 외곽 + 회전 점선 링 */
export function drawDeliveryZone(
  ctx: CanvasRenderingContext2D, sx: number, sy: number, r: number, time: number
): void {
  const u = r / 26; // drawRadius 기본값(26) 대비 배율 — engine.json 값을 바꿔도 비율 유지
  const pulse = 0.5 + 0.5 * Math.sin(time * TAU * 0.55);
  ctx.globalAlpha = 1;
  ctx.fillStyle = 'rgba(220, 38, 38, 0.10)';
  ctx.beginPath(); ctx.ellipse(sx, sy, r, r * 0.62, 0, 0, TAU); ctx.fill();
  ctx.globalAlpha = 0.22 + pulse * 0.16;
  ctx.strokeStyle = '#F87171';
  ctx.lineWidth = 5 * u;
  ctx.beginPath(); ctx.ellipse(sx, sy, r, r * 0.62, 0, 0, TAU); ctx.stroke();

  ctx.globalAlpha = 0.95;
  ctx.strokeStyle = '#FCA5A5';
  ctx.lineWidth = 2.2 * u;
  ctx.setLineDash(ZONE_DASH);
  ctx.lineDashOffset = -time * 39;
  ctx.beginPath(); ctx.ellipse(sx, sy, r - 2.5 * u, (r - 2.5 * u) * 0.62, 0, 0, TAU); ctx.stroke();
  ctx.setLineDash(NO_DASH);
  ctx.lineDashOffset = 0;
  ctx.globalAlpha = 1;
}

/**
 * 수취인 우체통 (지면 기준 sx·sy): 부유 애니메이션 + 구역을 도는 반짝임.
 * floatAmp·sparkleCount는 engine.json game.deliveryMission 값(렌더 전용).
 */
export function drawDeliveryPostbox(
  ctx: CanvasRenderingContext2D, sx: number, sy: number, r: number, time: number,
  floatAmp: number, sparkleCount: number
): void {
  const u = r / 26;
  const pulse = 0.5 + 0.5 * Math.sin(time * TAU * 0.55);

  // 바닥 고정 그림자
  ctx.globalAlpha = 0.22;
  ctx.fillStyle = '#2A1F1D';
  ctx.beginPath(); ctx.ellipse(sx, sy + 2 * u, 15 * u, 5 * u, 0, 0, TAU); ctx.fill();
  ctx.globalAlpha = 1;

  // 우체통 (부유): 기둥 → 몸통 → 황동 돔 → 투입구 → 봉투 표식 → 깃발
  const by = sy + Math.sin(time * TAU * 0.9) * floatAmp;
  const poleTop = by - 22 * u;
  ctx.strokeStyle = '#4A3A29';
  ctx.lineWidth = 3.4 * u;
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(sx, by); ctx.lineTo(sx, poleTop); ctx.stroke();
  ctx.lineCap = 'butt';

  const bodyW = 32 * u; const bodyH = 30 * u;
  const bodyTop = poleTop - bodyH; const bodyBot = poleTop;
  // 몸통 (빨간 우체통)
  ctx.fillStyle = '#DC2626';
  ctx.strokeStyle = '#2A1F1D';
  ctx.lineWidth = 2 * u;
  ctx.beginPath();
  ctx.moveTo(sx - bodyW * 0.5, bodyBot);
  ctx.lineTo(sx - bodyW * 0.5, bodyTop + 4 * u);
  ctx.quadraticCurveTo(sx - bodyW * 0.5, bodyTop, sx - bodyW * 0.5 + 4 * u, bodyTop);
  ctx.lineTo(sx + bodyW * 0.5 - 4 * u, bodyTop);
  ctx.quadraticCurveTo(sx + bodyW * 0.5, bodyTop, sx + bodyW * 0.5, bodyTop + 4 * u);
  ctx.lineTo(sx + bodyW * 0.5, bodyBot);
  ctx.closePath();
  ctx.fill(); ctx.stroke();

  // 황동 하단 띠 + 돔 윗면
  ctx.fillStyle = '#F59E0B';
  ctx.fillRect(sx - bodyW * 0.5, bodyBot - 5 * u, bodyW, 5 * u);
  ctx.strokeStyle = '#2A1F1D';
  ctx.lineWidth = 1.4 * u;
  ctx.strokeRect(sx - bodyW * 0.5, bodyBot - 5 * u, bodyW, 5 * u);
  ctx.beginPath();
  ctx.ellipse(sx, bodyTop, bodyW * 0.5, 4.2 * u, 0, Math.PI, 0);
  ctx.fillStyle = '#FBBF24';
  ctx.fill();
  ctx.stroke();

  // 투입구 (어두운 홈)
  ctx.fillStyle = '#2A1F1D';
  ctx.beginPath();
  ctx.roundRect(sx - 8 * u, bodyTop + 8 * u, 16 * u, 3.6 * u, 1.6 * u);
  ctx.fill();

  // 봉투 표식 (흰 봉투 + 접힌 선)
  ctx.fillStyle = '#FFFBEB';
  ctx.strokeStyle = '#7F1D1D';
  ctx.lineWidth = 1.2 * u;
  ctx.beginPath();
  ctx.rect(sx - 6.5 * u, bodyTop + 15 * u, 13 * u, 9 * u);
  ctx.fill(); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(sx - 6.5 * u, bodyTop + 15 * u);
  ctx.lineTo(sx, bodyTop + 19.4 * u);
  ctx.lineTo(sx + 6.5 * u, bodyTop + 15 * u);
  ctx.stroke();

  // 깃발 (오른쪽 위, 황동)
  ctx.strokeStyle = '#2A1F1D';
  ctx.lineWidth = 1.6 * u;
  ctx.fillStyle = '#FBBF24';
  ctx.beginPath();
  ctx.moveTo(sx + bodyW * 0.5, bodyTop + 3 * u);
  ctx.lineTo(sx + bodyW * 0.5 + 8 * u, bodyTop + 1 * u);
  ctx.lineTo(sx + bodyW * 0.5 + 8 * u, bodyTop + 7 * u);
  ctx.lineTo(sx + bodyW * 0.5, bodyTop + 8 * u);
  ctx.closePath();
  ctx.fill(); ctx.stroke();

  // 구역을 도는 반짝임 + 우체통 위 하이라이트
  const orbit = r * 0.9;
  for (let i = 0; i < sparkleCount; i++) {
    const a = time * 1.6 + (i * TAU) / Math.max(1, sparkleCount);
    const px = sx + Math.cos(a) * orbit;
    const py = sy + Math.sin(a) * orbit * 0.62 - 6 * u;
    const tw = 0.5 + 0.5 * Math.sin(time * TAU * 1.7 + i * 2.1);
    drawSparkle(ctx, px, py, (3.2 + 1.6 * tw) * u, 0.3 + 0.55 * tw);
  }
  drawSparkle(ctx, sx, bodyTop - 7 * u, 4.4 * u, 0.55 + 0.45 * pulse);

  ctx.globalAlpha = 1;
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'miter';
  ctx.setLineDash(NO_DASH);
}
