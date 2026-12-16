/* =========================================================================
   [MODULE: src/render/DashEffect.ts]
   긴급 회피(대시) 잔상 트레일 — 렌더 전용.
   대시 중 남긴 위치를 옅은 고스트로 겹쳐 그려 '튀어나간 자취'를 만든다.
   판정·밸런스·저장 형식과 무관하며, 고정 Float32Array만 읽어 렌더 핫패스에서
   할당이 없다. 잔상 개수·수명·불투명도는 engine.json game.dash가 단일 출처다.
   ========================================================================= */
import type { ArtAtlas } from './ArtAtlas';

/**
 * 대시 잔상을 오래된 것부터 그린다.
 * @param xs/ys/ttls 잔상 위치·남은 수명(초) — 길이가 잔상 최대 개수
 * @param maxAlpha 잔상 최대 불투명도 (0~1)
 * @param maxTtlSec 잔상이 사라지기까지의 시간(초) — 수명 비율 계산 기준
 */
export function drawDashAfterimages(
  ctx: CanvasRenderingContext2D,
  art: ArtAtlas,
  artId: number,
  pose: number,
  xs: Float32Array,
  ys: Float32Array,
  ttls: Float32Array,
  camX: number,
  camY: number,
  height: number,
  flip: boolean,
  maxAlpha: number,
  maxTtlSec: number,
  lw: number,
  lh: number,
): void {
  if (maxTtlSec <= 0 || maxAlpha <= 0) return;
  const prevAlpha = ctx.globalAlpha;
  for (let i = 0; i < ttls.length; i++) {
    const ttl = ttls[i];
    if (ttl <= 0) continue;
    const alpha = (ttl / maxTtlSec) * maxAlpha;
    if (alpha <= 0.01) continue;
    ctx.globalAlpha = alpha;
    art.draw(ctx, artId, pose, xs[i] - camX, ys[i] - camY, height, flip, false, lw, lh);
  }
  ctx.globalAlpha = prevAlpha;
}
