/* =========================================================================
   [MODULE: src/render/Destructibles.ts]
   맵 파괴 오브젝트 2종(낡은 우체통 · 방치된 소포)의 캔버스 렌더 전용 모듈.
   - 판정·수치·보상·확률은 여기서 다루지 않는다 (전부 engine.json game.destructibles).
   - '근대 우체국 인쇄물' 결: 인주 빨강·황동·먹빛·미색 종이 안에서 두 종류가 또렷하게 구분된다.
     · 낡은 우체통: 빨간 기둥 우체통 + 황동 돔·하단 띠 + 투입구 + 봉투 표식
     · 방치된 소포: 갈색 판지 상자 + 밝은 끈(십자 묶음) + 붉은 인장
   - 피격 시 흰 플래시, 체력이 줄면 얇은 HP 바와 균열이 나타난다.
   - 컬링 포함, 핫패스에서 객체·배열 할당 없음 (점선 패턴 배열은 모듈 상수 재사용).
   ========================================================================= */

export const DESTRUCT_MAILBOX = 0;
export const DESTRUCT_PARCEL = 1;

const TAU = Math.PI * 2;

/** 낡은 우체통: 빨간 기둥 우체통 (지면 기준 sx·sy = 오브젝트 중심) */
function drawMailbox(ctx: CanvasRenderingContext2D, sx: number, sy: number, u: number,
  hpRatio: number): void {
  const bodyW = 24 * u;
  const bodyH = 34 * u;
  const baseY = sy + 10 * u;
  const topY = baseY - bodyH;

  // 기둥 (어두운 받침)
  ctx.fillStyle = '#3a2c20';
  ctx.fillRect(sx - 4 * u, baseY - 2 * u, 8 * u, 5 * u);

  // 몸통 (인주 빨강) — 둥근 윗모서리
  ctx.fillStyle = '#b02f1e';
  ctx.strokeStyle = '#211a14';
  ctx.lineWidth = 2 * u;
  ctx.beginPath();
  ctx.moveTo(sx - bodyW * 0.5, baseY);
  ctx.lineTo(sx - bodyW * 0.5, topY + 5 * u);
  ctx.quadraticCurveTo(sx - bodyW * 0.5, topY, sx - bodyW * 0.5 + 5 * u, topY);
  ctx.lineTo(sx + bodyW * 0.5 - 5 * u, topY);
  ctx.quadraticCurveTo(sx + bodyW * 0.5, topY, sx + bodyW * 0.5, topY + 5 * u);
  ctx.lineTo(sx + bodyW * 0.5, baseY);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // 왼쪽 하이라이트 띠 (빛이 닿는 면)
  ctx.fillStyle = 'rgba(255, 214, 190, 0.28)';
  ctx.fillRect(sx - bodyW * 0.5 + 2.4 * u, topY + 8 * u, 3 * u, bodyH - 14 * u);

  // 황동 하단 띠 + 돔 윗면
  ctx.fillStyle = '#9a7a3a';
  ctx.fillRect(sx - bodyW * 0.5 + 1 * u, baseY - 5 * u, bodyW - 2 * u, 4.4 * u);
  ctx.strokeStyle = '#211a14';
  ctx.lineWidth = 1.4 * u;
  ctx.strokeRect(sx - bodyW * 0.5 + 1 * u, baseY - 5 * u, bodyW - 2 * u, 4.4 * u);

  ctx.fillStyle = '#c9a24a';
  ctx.beginPath();
  ctx.ellipse(sx, topY, bodyW * 0.5, 4.6 * u, 0, Math.PI, 0);
  ctx.fill();
  ctx.strokeStyle = '#211a14';
  ctx.lineWidth = 2 * u;
  ctx.stroke();
  // 돔 위 꼭지
  ctx.fillStyle = '#9a7a3a';
  ctx.beginPath();
  ctx.arc(sx, topY - 4.4 * u, 2.6 * u, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = '#211a14';
  ctx.lineWidth = 1.2 * u;
  ctx.stroke();

  // 투입구 (어두운 홈)
  ctx.fillStyle = '#211a14';
  ctx.beginPath();
  ctx.roundRect(sx - 7.5 * u, topY + 9 * u, 15 * u, 3.4 * u, 1.6 * u);
  ctx.fill();
  // 투입구 아래 황동 테두리
  ctx.strokeStyle = '#c9a24a';
  ctx.lineWidth = 1 * u;
  ctx.beginPath();
  ctx.moveTo(sx - 7.5 * u, topY + 13 * u);
  ctx.lineTo(sx + 7.5 * u, topY + 13 * u);
  ctx.stroke();

  // 봉투 표식 (미색 봉투 + 접힌 선)
  ctx.fillStyle = '#f2e8d5';
  ctx.strokeStyle = '#6b1d12';
  ctx.lineWidth = 1.1 * u;
  ctx.beginPath();
  ctx.rect(sx - 6 * u, topY + 16 * u, 12 * u, 8.5 * u);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(sx - 6 * u, topY + 16 * u);
  ctx.lineTo(sx, topY + 20.2 * u);
  ctx.lineTo(sx + 6 * u, topY + 16 * u);
  ctx.stroke();

  // 깃발 (오른쪽 위, 황동)
  ctx.fillStyle = '#c9a24a';
  ctx.strokeStyle = '#211a14';
  ctx.lineWidth = 1.4 * u;
  ctx.beginPath();
  ctx.moveTo(sx + bodyW * 0.5 - 1 * u, topY + 4 * u);
  ctx.lineTo(sx + bodyW * 0.5 + 7 * u, topY + 2 * u);
  ctx.lineTo(sx + bodyW * 0.5 + 7 * u, topY + 7.5 * u);
  ctx.lineTo(sx + bodyW * 0.5 - 1 * u, topY + 8.5 * u);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // 낡은 결: 비틀린 균열 (체력이 줄수록 길어지고 하나 더 생긴다)
  ctx.strokeStyle = 'rgba(33, 26, 20, 0.75)';
  ctx.lineWidth = 1.2 * u;
  ctx.beginPath();
  const crackLen = 4 + (1 - hpRatio) * 12;
  ctx.moveTo(sx - bodyW * 0.28, topY + 6 * u);
  ctx.lineTo(sx - bodyW * 0.14, topY + 6 * u + crackLen * 0.5 * u);
  ctx.lineTo(sx - bodyW * 0.24, topY + 6 * u + crackLen * u);
  if (hpRatio < 0.6) {
    ctx.moveTo(sx + bodyW * 0.3, baseY - 6 * u);
    ctx.lineTo(sx + bodyW * 0.12, baseY - 10 * u);
    ctx.lineTo(sx + bodyW * 0.22, baseY - 14 * u);
  }
  ctx.stroke();
}

/** 방치된 소포: 갈색 판지 상자 + 십자 끈 + 붉은 인장 */
function drawParcel(ctx: CanvasRenderingContext2D, sx: number, sy: number, u: number,
  hpRatio: number): void {
  const w = 30 * u;
  const h = 24 * u;
  const left = sx - w * 0.5;
  const top = sy - h * 0.5;

  // 상자 몸통 (판지 갈색)
  ctx.fillStyle = '#9c6b36';
  ctx.strokeStyle = '#2b1d10';
  ctx.lineWidth = 2 * u;
  ctx.beginPath();
  ctx.rect(left, top, w, h);
  ctx.fill();
  ctx.stroke();

  // 윗면 (조금 밝은 판지)
  ctx.fillStyle = '#b98548';
  ctx.beginPath();
  ctx.moveTo(left, top);
  ctx.lineTo(left + 4 * u, top - 6 * u);
  ctx.lineTo(left + w + 4 * u, top - 6 * u);
  ctx.lineTo(left + w, top);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // 오른쪽 옆면 그늘
  ctx.fillStyle = 'rgba(43, 29, 16, 0.22)';
  ctx.beginPath();
  ctx.moveTo(left + w, top);
  ctx.lineTo(left + w + 4 * u, top - 6 * u);
  ctx.lineTo(left + w + 4 * u, top + h - 6 * u);
  ctx.lineTo(left + w, top + h);
  ctx.closePath();
  ctx.fill();

  // 십자 끈 (밝은 미색) — 세로·가로
  ctx.strokeStyle = '#ead9a8';
  ctx.lineWidth = 2.6 * u;
  ctx.beginPath();
  ctx.moveTo(sx, top - 6 * u);
  ctx.lineTo(sx, top + h);
  ctx.moveTo(left - 1 * u, sy + 1 * u);
  ctx.lineTo(left + w + 4 * u, sy + 1 * u);
  ctx.stroke();
  // 끈 테두리 (어두운 선)
  ctx.strokeStyle = 'rgba(43, 29, 16, 0.55)';
  ctx.lineWidth = 0.9 * u;
  ctx.beginPath();
  ctx.moveTo(sx - 1.6 * u, top - 6 * u);
  ctx.lineTo(sx - 1.6 * u, top + h);
  ctx.moveTo(sx + 1.6 * u, top - 6 * u);
  ctx.lineTo(sx + 1.6 * u, top + h);
  ctx.stroke();
  // 매듭 (윗면 가운데)
  ctx.fillStyle = '#d8c48f';
  ctx.strokeStyle = '#2b1d10';
  ctx.lineWidth = 1.2 * u;
  ctx.beginPath();
  ctx.ellipse(sx, top - 3 * u, 4 * u, 2.6 * u, 0, 0, TAU);
  ctx.fill();
  ctx.stroke();

  // 붉은 인장 (왼쪽 아래 귀퉁이)
  ctx.fillStyle = 'rgba(176, 47, 30, 0.82)';
  ctx.beginPath();
  ctx.roundRect(left + 3 * u, top + h - 9.5 * u, 10 * u, 6 * u, 1.2 * u);
  ctx.fill();
  ctx.strokeStyle = 'rgba(242, 232, 213, 0.7)';
  ctx.lineWidth = 0.8 * u;
  ctx.beginPath();
  ctx.moveTo(left + 5 * u, top + h - 6.5 * u);
  ctx.lineTo(left + 11 * u, top + h - 6.5 * u);
  ctx.stroke();

  // 찢긴 모서리·균열 (체력이 줄수록)
  ctx.strokeStyle = 'rgba(43, 29, 16, 0.8)';
  ctx.lineWidth = 1.2 * u;
  ctx.beginPath();
  const dmg = 1 - hpRatio;
  ctx.moveTo(left + w - 2 * u, top + 2 * u);
  ctx.lineTo(left + w - 5 * u - dmg * 4 * u, top + 5 * u);
  ctx.lineTo(left + w - 2 * u, top + 8 * u + dmg * 4 * u);
  if (hpRatio < 0.6) {
    ctx.moveTo(left + 4 * u, top + 3 * u);
    ctx.lineTo(left + 8 * u, top + 8 * u);
    ctx.lineTo(left + 5 * u, top + 12 * u);
  }
  ctx.stroke();
}

/**
 * 파괴 오브젝트 한 개를 그린다 (지면 기준 sx·sy = 오브젝트 중심, r = 판정 반지름).
 * hpRatio 0~1, hitRatio 0~1(피격 플래시 강도). 체력이 줄면 얇은 HP 바를 띄운다.
 * 컬링 포함 — 화면 밖이면 아무것도 하지 않는다. 핫패스 할당 없음.
 */
export function drawDestructible(
  ctx: CanvasRenderingContext2D, sx: number, sy: number, kind: number, r: number,
  hpRatio: number, hitRatio: number, lw: number, lh: number,
  barW: number, barH: number, barOffset: number
): void {
  const u = r / 15;
  const cull = r * 2.4 + barOffset + barW;
  if (sx < -cull || sx > lw + cull || sy < -cull || sy > lh + cull) return;

  // 바닥 고정 그림자
  ctx.globalAlpha = 0.22;
  ctx.fillStyle = '#1a1410';
  ctx.beginPath();
  ctx.ellipse(sx, sy + r * 0.82, r * 0.95, r * 0.32, 0, 0, TAU);
  ctx.fill();
  ctx.globalAlpha = 1;

  if (kind === DESTRUCT_MAILBOX) {
    drawMailbox(ctx, sx, sy, u, hpRatio);
  } else {
    drawParcel(ctx, sx, sy, u, hpRatio);
  }

  // 피격 플래시 — 몸통 실루엣 위에 흰 빛을 덧씌운다
  if (hitRatio > 0.01) {
    ctx.globalAlpha = Math.min(1, hitRatio) * 0.62;
    ctx.fillStyle = '#fff7e6';
    if (kind === DESTRUCT_MAILBOX) {
      ctx.beginPath();
      ctx.roundRect(sx - 13 * u, sy - 27 * u, 26 * u, 41 * u, 5 * u);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.roundRect(sx - 16 * u, sy - 16 * u, 32 * u, 32 * u, 3 * u);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // 남은 HP 바 (체력이 최대치보다 낮을 때만 — 얇은 황동 테두리 + 인주 빨강 잔량)
  if (hpRatio < 0.999) {
    const clamped = Math.max(0, Math.min(1, hpRatio));
    const bx = Math.round(sx - barW * 0.5);
    const by = Math.round(sy - barOffset);
    ctx.fillStyle = '#211a14';
    ctx.fillRect(bx - 1.5, by - 1.5, barW + 3, barH + 3);
    ctx.fillStyle = '#f2e8d5';
    ctx.fillRect(bx, by, barW, barH);
    ctx.fillStyle = clamped > 0.5 ? '#b02f1e' : clamped > 0.25 ? '#c2571f' : '#8c1c12';
    ctx.fillRect(bx, by, Math.max(1, Math.round(barW * clamped)), barH);
  }

  ctx.globalAlpha = 1;
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'miter';
}
