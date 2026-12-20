/* =========================================================================
   [MODULE: src/render/AddresseeParcel.ts]
   수취인 지정 소포 + 수취인 표시의 캔버스 렌더 전용 모듈.
   판정·수치·보상은 여기서 다루지 않는다 (전부 engine.json game.addresseeParcel).
   - drawAddresseeParcel: 바닥에 놓인 이름표 달린 소포(살짝 부유 + 청록 점선 링).
   - drawAddresseeZone: 수취인 도착 판정 구역(청록 채움 + 회전 점선 링).
   - drawAddresseePostbox: 문패 단 우체통(청록 몸통 + 황동 돔 + 미색 문패 + 반짝임).
   - '근대 우체국 인쇄물' 결: 미색 종이·먹빛 선·인주 빨강 인장·청록 테두리 —
     파괴 오브젝트의 '방치된 소포'와 달리 청록 이름표와 점선 링으로 구분된다.
   - 컬링 포함, 핫패스에서 객체·배열 할당 없음 (점선 패턴 배열은 모듈 상수 재사용).
   ========================================================================= */

const TAU = Math.PI * 2;
const ZONE_DASH: number[] = [10.5, 9];
const NO_DASH: number[] = [];

/** 4각 반짝임(별) — 반지름 s의 십자 별을 (x, y)에 그린다 */
function drawSparkle(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, alpha: number): void {
  ctx.globalAlpha = alpha;
  ctx.fillStyle = '#e9d9a8';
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

/**
 * 바닥에 놓인 수취인 지정 소포 — 이름표가 달린 작은 판지 상자.
 * sx·sy는 지면 기준 좌표, r은 그리기 반지름, bob은 부유 오프셋(px), time은 링 맥동용(초).
 * 컬링 포함 — 화면 밖이면 아무것도 하지 않는다.
 */
export function drawAddresseeParcel(
  ctx: CanvasRenderingContext2D, sx: number, sy: number, r: number, bob: number, time: number,
  lw: number, lh: number
): void {
  const cull = r * 3;
  if (sx < -cull || sx > lw + cull || sy < -cull || sy > lh + cull) return;
  const u = r / 18;
  const cy = sy + bob;
  const pulse = 0.5 + 0.5 * Math.sin(time * TAU * 0.8);

  // 바닥의 청록 점선 링 — 줍기 반경을 알려 주는 표시
  ctx.globalAlpha = 0.28 + pulse * 0.2;
  ctx.strokeStyle = '#7fb6b8';
  ctx.lineWidth = 2 * u;
  ctx.setLineDash(ZONE_DASH);
  ctx.lineDashOffset = -time * 21;
  ctx.beginPath();
  ctx.ellipse(sx, sy + r * 0.86, r * 1.35, r * 0.82, 0, 0, TAU);
  ctx.stroke();
  ctx.setLineDash(NO_DASH);
  ctx.lineDashOffset = 0;

  // 바닥 고정 그림자
  ctx.globalAlpha = 0.2;
  ctx.fillStyle = '#1a1410';
  ctx.beginPath();
  ctx.ellipse(sx, sy + r * 0.86, r * 0.95, r * 0.32, 0, 0, TAU);
  ctx.fill();
  ctx.globalAlpha = 1;

  // 상자 몸통 (판지 갈색) — 부유하는 cy 중심
  const w = 30 * u;
  const h = 21 * u;
  const left = sx - w * 0.5;
  const top = cy - h * 0.5;
  ctx.fillStyle = '#9c6b36';
  ctx.strokeStyle = '#211a14';
  ctx.lineWidth = 2 * u;
  ctx.beginPath();
  ctx.rect(left, top, w, h);
  ctx.fill();
  ctx.stroke();

  // 윗면 (밝은 판지)
  ctx.fillStyle = '#b98548';
  ctx.beginPath();
  ctx.moveTo(left, top);
  ctx.lineTo(left + 3.5 * u, top - 5 * u);
  ctx.lineTo(left + w + 3.5 * u, top - 5 * u);
  ctx.lineTo(left + w, top);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // 세로·가로 끈 (미색)
  ctx.strokeStyle = '#ead9a8';
  ctx.lineWidth = 2.2 * u;
  ctx.beginPath();
  ctx.moveTo(sx, top - 5 * u);
  ctx.lineTo(sx, top + h);
  ctx.moveTo(left, cy + 1 * u);
  ctx.lineTo(left + w, cy + 1 * u);
  ctx.stroke();

  // 봉투 모서리 (왼쪽 위로 살짝 삐져나온 편지)
  ctx.fillStyle = '#f7f0e1';
  ctx.strokeStyle = '#211a14';
  ctx.lineWidth = 1.2 * u;
  ctx.beginPath();
  ctx.moveTo(left + 2 * u, top - 5 * u);
  ctx.lineTo(left + 12 * u, top - 10 * u);
  ctx.lineTo(left + 14 * u, top - 5 * u);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // 이름표 (미색 종이 + 청록 테두리 + 붉은 인장) — 끈으로 상자 오른쪽에 매달림
  const tagW = 15 * u;
  const tagH = 10 * u;
  const tagX = left + w + 3 * u;
  const tagY = top + 5 * u;
  ctx.strokeStyle = '#ead9a8';
  ctx.lineWidth = 1.4 * u;
  ctx.beginPath();
  ctx.moveTo(left + w, top + 3 * u);
  ctx.lineTo(tagX + 2 * u, tagY + 2 * u);
  ctx.stroke();
  ctx.fillStyle = '#f2e8d5';
  ctx.strokeStyle = '#2c5a60';
  ctx.lineWidth = 1.6 * u;
  ctx.beginPath();
  ctx.roundRect(tagX, tagY, tagW, tagH, 1.4 * u);
  ctx.fill();
  ctx.stroke();
  // 이름표 글줄 (먹빛 두 줄) + 붉은 인장 점
  ctx.strokeStyle = '#211a14';
  ctx.lineWidth = 1.2 * u;
  ctx.beginPath();
  ctx.moveTo(tagX + 2.4 * u, tagY + 3.4 * u);
  ctx.lineTo(tagX + tagW - 5 * u, tagY + 3.4 * u);
  ctx.moveTo(tagX + 2.4 * u, tagY + 6.4 * u);
  ctx.lineTo(tagX + tagW - 7 * u, tagY + 6.4 * u);
  ctx.stroke();
  ctx.fillStyle = '#b02f1e';
  ctx.beginPath();
  ctx.arc(tagX + tagW - 2.8 * u, tagY + tagH - 3.2 * u, 1.5 * u, 0, TAU);
  ctx.fill();

  // 위쪽 반짝임 (눈에 띄게)
  drawSparkle(ctx, sx - w * 0.42, cy - 14 * u, (3.2 + pulse * 1.2) * u, 0.45 + 0.45 * pulse);

  ctx.globalAlpha = 1;
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'miter';
  ctx.setLineDash(NO_DASH);
}

/** 수취인 도착 판정 구역 (지면 층): 청록 채움 + 맥동 외곽 + 회전 점선 링 */
export function drawAddresseeZone(
  ctx: CanvasRenderingContext2D, sx: number, sy: number, r: number, time: number
): void {
  const u = r / 28;
  const pulse = 0.5 + 0.5 * Math.sin(time * TAU * 0.55);
  ctx.globalAlpha = 1;
  ctx.fillStyle = 'rgba(44, 90, 96, 0.16)';
  ctx.beginPath();
  ctx.ellipse(sx, sy, r, r * 0.62, 0, 0, TAU);
  ctx.fill();
  ctx.globalAlpha = 0.25 + pulse * 0.18;
  ctx.strokeStyle = '#7fb6b8';
  ctx.lineWidth = 5 * u;
  ctx.beginPath();
  ctx.ellipse(sx, sy, r, r * 0.62, 0, 0, TAU);
  ctx.stroke();

  ctx.globalAlpha = 0.95;
  ctx.strokeStyle = '#b7d9d7';
  ctx.lineWidth = 2.2 * u;
  ctx.setLineDash(ZONE_DASH);
  ctx.lineDashOffset = -time * 39;
  ctx.beginPath();
  ctx.ellipse(sx, sy, r - 2.5 * u, (r - 2.5 * u) * 0.62, 0, 0, TAU);
  ctx.stroke();
  ctx.setLineDash(NO_DASH);
  ctx.lineDashOffset = 0;
  ctx.globalAlpha = 1;
}

/**
 * 수취인 표시 — 문패를 단 청록 우체통 (지면 기준 sx·sy).
 * 부유 애니메이션 + 구역을 도는 반짝임. 문패 글자는 DOM 이름표가 그 위에 띄운다.
 */
export function drawAddresseePostbox(
  ctx: CanvasRenderingContext2D, sx: number, sy: number, r: number, time: number,
  floatAmp: number, sparkleCount: number
): void {
  const u = r / 26;
  const pulse = 0.5 + 0.5 * Math.sin(time * TAU * 0.55);

  // 바닥 고정 그림자
  ctx.globalAlpha = 0.22;
  ctx.fillStyle = '#1a1410';
  ctx.beginPath();
  ctx.ellipse(sx, sy + 2 * u, 15 * u, 5 * u, 0, 0, TAU);
  ctx.fill();
  ctx.globalAlpha = 1;

  const by = sy + Math.sin(time * TAU * 0.9) * floatAmp;
  const poleTop = by - 22 * u;
  ctx.strokeStyle = '#4a3a29';
  ctx.lineWidth = 3.4 * u;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(sx, by);
  ctx.lineTo(sx, poleTop);
  ctx.stroke();
  ctx.lineCap = 'butt';

  const bodyW = 32 * u;
  const bodyH = 30 * u;
  const bodyTop = poleTop - bodyH;
  const bodyBot = poleTop;

  // 몸통 (청록 우체통)
  ctx.fillStyle = '#2c5a60';
  ctx.strokeStyle = '#211a14';
  ctx.lineWidth = 2 * u;
  ctx.beginPath();
  ctx.moveTo(sx - bodyW * 0.5, bodyBot);
  ctx.lineTo(sx - bodyW * 0.5, bodyTop + 4 * u);
  ctx.quadraticCurveTo(sx - bodyW * 0.5, bodyTop, sx - bodyW * 0.5 + 4 * u, bodyTop);
  ctx.lineTo(sx + bodyW * 0.5 - 4 * u, bodyTop);
  ctx.quadraticCurveTo(sx + bodyW * 0.5, bodyTop, sx + bodyW * 0.5, bodyTop + 4 * u);
  ctx.lineTo(sx + bodyW * 0.5, bodyBot);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // 황동 하단 띠 + 돔 윗면
  ctx.fillStyle = '#9a7a3a';
  ctx.fillRect(sx - bodyW * 0.5, bodyBot - 5 * u, bodyW, 5 * u);
  ctx.strokeStyle = '#211a14';
  ctx.lineWidth = 1.4 * u;
  ctx.strokeRect(sx - bodyW * 0.5, bodyBot - 5 * u, bodyW, 5 * u);
  ctx.beginPath();
  ctx.ellipse(sx, bodyTop, bodyW * 0.5, 4.2 * u, 0, Math.PI, 0);
  ctx.fillStyle = '#c9a24a';
  ctx.fill();
  ctx.stroke();

  // 투입구 (어두운 홈)
  ctx.fillStyle = '#211a14';
  ctx.beginPath();
  ctx.roundRect(sx - 8 * u, bodyTop + 7 * u, 16 * u, 3.2 * u, 1.5 * u);
  ctx.fill();

  // 문패 (미색 판 + 청록 테두리 + 먹빛 글줄 두 줄)
  const plateW = 22 * u;
  const plateH = 10 * u;
  const plateX = sx - plateW * 0.5;
  const plateY = bodyTop + 13 * u;
  ctx.fillStyle = '#f2e8d5';
  ctx.strokeStyle = '#7fb6b8';
  ctx.lineWidth = 1.4 * u;
  ctx.beginPath();
  ctx.roundRect(plateX, plateY, plateW, plateH, 1.2 * u);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = '#211a14';
  ctx.lineWidth = 1.1 * u;
  ctx.beginPath();
  ctx.moveTo(plateX + 3 * u, plateY + 3.6 * u);
  ctx.lineTo(plateX + plateW - 4 * u, plateY + 3.6 * u);
  ctx.moveTo(plateX + 3 * u, plateY + 6.6 * u);
  ctx.lineTo(plateX + plateW - 7 * u, plateY + 6.6 * u);
  ctx.stroke();

  // 깃발 (오른쪽 위, 황동)
  ctx.strokeStyle = '#211a14';
  ctx.lineWidth = 1.6 * u;
  ctx.fillStyle = '#c9a24a';
  ctx.beginPath();
  ctx.moveTo(sx + bodyW * 0.5, bodyTop + 3 * u);
  ctx.lineTo(sx + bodyW * 0.5 + 8 * u, bodyTop + 1 * u);
  ctx.lineTo(sx + bodyW * 0.5 + 8 * u, bodyTop + 7 * u);
  ctx.lineTo(sx + bodyW * 0.5, bodyTop + 8 * u);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // 도착 구역을 도는 반짝임 + 문패 위 하이라이트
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
