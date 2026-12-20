/**
 * [MODULE: src/render/StageEnvFx.ts]
 * 근무지별 환경 기믹의 캔버스 시각 연출 (렌더 전용 — 판정·밸런스 무영향).
 * - 본관 마감 벨: 플레이어 발밑에서 퍼지는 종소리 파동 고리
 * - 한양 돌풍: 바람 방향으로 흐르는 줄무늬(화살촉) + 플레이어 앞 방향 갈매기 표시
 * - 황야 모래폭풍: 화면 가장자리에서 번지는 반투명 모래 안개 + 흔들리는 모래 알갱이
 * 핫패스 할당 없음(고정 루프·숫자 계산·미리 만든 색 문자열 테이블만 사용).
 * prefers-reduced-motion 이면 움직임을 멈춘 정적인 형태로 그린다.
 * 화면 흔들림(카메라) 설정과 무관하게 동작한다.
 */
import type { ClosingBellEnvDef, GustEnvDef, SandstormEnvDef } from '../config/types';

const TAU = Math.PI * 2;
const STYLE_STEPS = 20;

/** rgba 색 문자열 테이블 — 프레임마다 문자열을 새로 만들지 않는다. */
function makeStyles(r: number, g: number, b: number, maxAlpha: number): string[] {
  const arr: string[] = [];
  for (let i = 0; i <= STYLE_STEPS; i++) {
    arr.push('rgba(' + r + ', ' + g + ', ' + b + ', ' + ((i / STYLE_STEPS) * maxAlpha).toFixed(3) + ')');
  }
  return arr;
}

const BELL_STYLES = makeStyles(176, 47, 30, 0.6);     // 우체국 인주 빨강 계열
const WIND_STYLES = makeStyles(44, 90, 96, 0.5);      // 청록 잉크 계열
const SAND_STYLES = makeStyles(188, 148, 86, 0.4);    // 황야 모래 계열

/** 0..1 정규화 알파 → 테이블 인덱스 */
function styleAt(table: string[], norm: number): string {
  const i = Math.round(norm * STYLE_STEPS);
  return table[i < 0 ? 0 : i > STYLE_STEPS ? STYLE_STEPS : i];
}

/** 정수 해시 → 0..1 결정적 난수 (할당 없음) */
function hash01(n: number): number {
  let x = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35);
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}

/** 본관 「마감 벨」: 발밑에서 퍼져 나가는 종소리 파동 고리 */
export function drawBellPulse(ctx: CanvasRenderingContext2D, cx: number, cy: number,
  elapsedSec: number, def: ClosingBellEnvDef, reducedMotion: boolean, dimMul: number): void {
  const count = def.pulseCount | 0;
  if (count <= 0 || def.pulseMaxRadiusPx <= 0 || def.pulseSpeedPxPerSec <= 0) return;
  const cycleSec = def.pulseMaxRadiusPx / def.pulseSpeedPxPerSec;
  ctx.save();
  ctx.lineWidth = def.pulseWidthPx;
  for (let k = 0; k < count; k++) {
    let phase: number;
    if (reducedMotion) {
      if (k > 0) break; // 정적 환경에서는 고리 한 겹만
      phase = 0.3;
    } else {
      phase = (elapsedSec / cycleSec + k / count) % 1;
      if (phase < 0) phase += 1;
    }
    const r = phase * def.pulseMaxRadiusPx;
    const norm = (1 - phase) * dimMul * (reducedMotion ? 0.55 : 1);
    if (norm <= 0.02) continue;
    ctx.strokeStyle = styleAt(BELL_STYLES, norm);
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, TAU);
    ctx.stroke();
  }
  ctx.restore();
}

/** 한양 「돌풍」: 바람 방향으로 흐르는 줄무늬(끝에 화살촉) — 지면 위·개체 아래 층 */
export function drawWindStreaks(ctx: CanvasRenderingContext2D, lw: number, lh: number,
  timeSec: number, dirX: number, dirY: number, def: GustEnvDef,
  reducedMotion: boolean, dimMul: number): void {
  const count = def.streakCount | 0;
  if (count <= 0 || (dirX === 0 && dirY === 0)) return;
  const horizontal = dirX !== 0;
  const len = def.streakLengthPx;
  const span = (horizontal ? lw : lh) + len;
  const crossSpan = horizontal ? lh : lw;
  const speed = reducedMotion ? 0 : def.streakSpeedPx;
  const norm = Math.max(0, Math.min(1, (def.streakAlpha * dimMul) / 0.5));
  const style = styleAt(WIND_STYLES, norm);
  const aSize = def.arrowSizePx * 0.55;
  ctx.save();
  ctx.strokeStyle = style;
  ctx.lineWidth = def.streakWidthPx;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  for (let i = 0; i < count; i++) {
    const r1 = hash01(i * 2 + 1);
    const r2 = hash01(i * 2 + 2);
    const across = r1 * crossSpan;
    let along = (r2 * span + timeSec * speed) % span;
    if (along < 0) along += span;
    const tip = along - len;
    let tipX: number; let tipY: number;
    if (horizontal) {
      tipX = dirX > 0 ? tip : lw - tip;
      tipY = across;
    } else {
      tipX = across;
      tipY = dirY > 0 ? tip : lh - tip;
    }
    ctx.moveTo(tipX - dirX * len, tipY - dirY * len);
    ctx.lineTo(tipX, tipY);
  }
  ctx.stroke();
  // 줄무늬 끝 화살촉 — 절반만 그려 방향을 읽을 수 있게 (시선 분산 방지)
  ctx.beginPath();
  const px = -dirY; const py = dirX;
  for (let i = 0; i < count; i += 2) {
    const r1 = hash01(i * 2 + 1);
    const r2 = hash01(i * 2 + 2);
    const across = r1 * crossSpan;
    let along = (r2 * span + timeSec * speed) % span;
    if (along < 0) along += span;
    const tip = along - len;
    let tipX: number; let tipY: number;
    if (horizontal) {
      tipX = dirX > 0 ? tip : lw - tip;
      tipY = across;
    } else {
      tipX = across;
      tipY = dirY > 0 ? tip : lh - tip;
    }
    ctx.moveTo(tipX - dirX * aSize + px * aSize, tipY - dirY * aSize + py * aSize);
    ctx.lineTo(tipX, tipY);
    ctx.lineTo(tipX - dirX * aSize - px * aSize, tipY - dirY * aSize - py * aSize);
  }
  ctx.stroke();
  ctx.restore();
}

/** 한양 「돌풍」: 플레이어 앞으로 흐르는 갈매기 화살표 — 바람 방향을 한눈에 보여 준다 */
export function drawWindDirection(ctx: CanvasRenderingContext2D, cx: number, cy: number,
  dirX: number, dirY: number, timeSec: number, def: GustEnvDef,
  reducedMotion: boolean, dimMul: number): void {
  if (dirX === 0 && dirY === 0) return;
  const size = def.arrowSizePx;
  const gap = def.arrowGapPx;
  const px = -dirY; const py = dirX;
  const baseR = 88;
  const cycle = gap * 3;
  const norm = Math.max(0, Math.min(1, (Math.min(1, def.streakAlpha * 2.2) * dimMul) / 0.5));
  ctx.save();
  ctx.strokeStyle = styleAt(WIND_STYLES, norm);
  ctx.lineWidth = 4.8;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  for (let k = 0; k < 3; k++) {
    const off = reducedMotion
      ? baseR + k * gap
      : baseR + ((timeSec * def.streakSpeedPx * 0.35 + k * gap) % cycle);
    const tx = cx + dirX * off;
    const ty = cy + dirY * off;
    ctx.moveTo(tx - dirX * size + px * size, ty - dirY * size + py * size);
    ctx.lineTo(tx, ty);
    ctx.lineTo(tx - dirX * size - px * size, ty - dirY * size - py * size);
  }
  ctx.stroke();
  ctx.restore();
}

/** 황야 「모래폭풍」: 화면 가장자리에서 안쪽으로 옅어지는 반투명 모래 안개 + 모래 알갱이 */
export function drawSandstormFog(ctx: CanvasRenderingContext2D, lw: number, lh: number,
  timeSec: number, def: SandstormEnvDef, reducedMotion: boolean, dimMul: number): void {
  const depth = Math.min(def.fogDepthPx, Math.min(lw, lh) * 0.42);
  if (depth <= 0 || def.fogAlpha <= 0) return;
  const breathe = reducedMotion ? 1 : 0.9 + 0.1 * Math.sin(timeSec * 1.7);
  const base = def.fogAlpha * Math.max(0, Math.min(1, dimMul)) * breathe;
  const steps = 8;
  const strip = depth / steps;
  ctx.save();
  // 가장자리에서 안쪽으로 옅어지는 5단 반투명 띠 (그라데이션·필터 없음)
  for (let j = 0; j < steps; j++) {
    const t = 1 - j / steps;
    const norm = (base * t * t) / 0.4;
    ctx.fillStyle = styleAt(SAND_STYLES, norm);
    const inset = j * strip;
    ctx.fillRect(0, inset, lw, strip + 0.5);               // 위
    ctx.fillRect(0, lh - inset - strip, lw, strip + 0.5);  // 아래
    if (lh > depth * 2) {                                  // 좌우는 위·아래 띠와 겹치지 않게 안쪽 구간만
      ctx.fillRect(inset, depth, strip + 0.5, lh - depth * 2);
      ctx.fillRect(lw - inset - strip, depth, strip + 0.5, lh - depth * 2);
    }
  }
  // 가장자리 주변을 흐르는 모래 알갱이 (중앙은 비워 가독성 유지)
  const specks = def.speckCount | 0;
  if (specks > 0) {
    ctx.fillStyle = styleAt(SAND_STYLES, Math.min(1, base * 2.4 / 0.4));
    const t = reducedMotion ? 0 : timeSec;
    const band = depth * 0.8;
    for (let i = 0; i < specks; i++) {
      const r1 = hash01(i * 3 + 11);
      const r2 = hash01(i * 3 + 12);
      const r3 = hash01(i * 3 + 13);
      const side = (r1 * 4) | 0;
      const speed = def.speckSpeedPx * (0.45 + r3 * 0.7);
      let sx: number; let sy: number;
      if (side === 0 || side === 1) {
        const w = lw + 80;
        let along = (r2 * w + t * speed * (side === 0 ? 1 : -1)) % w;
        if (along < 0) along += w;
        sx = along - 40;
        sy = side === 0 ? r3 * band : lh - r3 * band;
      } else {
        const h = lh + 80;
        let along = (r2 * h + t * speed) % h;
        if (along < 0) along += h;
        sy = along - 40;
        sx = side === 2 ? r3 * band : lw - r3 * band;
      }
      const sz = 3.2 + r1 * 3.6;
      ctx.fillRect(sx, sy, sz, sz * 0.7);
    }
  }
  ctx.restore();
}
