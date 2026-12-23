/**
 * [MODULE: src/ui/stageMapArt.ts]
 * 맵 선택 화면(전체 지도 → 세부 지도)의 순수 데이터.
 * 배경은 생성 이미지 자산(map-world.webp 지역 지도 일러스트 +
 * map-banner-*.webp 근무지 풍경)을 쓰고, 이 모듈은 그 그림 위
 * 랜드마크 좌표·짧은 라벨·난이도 별·노선 상태만 제공한다.
 * DOM·게임 상태를 모르는 순수 함수만 둔다 (tests/stage-map.test.ts 검증).
 */
import type { StagePattern } from '../game/Stages';

/** 전체 지도 랜드마크 위치 — map-world.webp 그림 속 마을 좌표(%).
 *  본관(아래 시계탑 우체국) → 한양(왼쪽 한옥) → 황야(왼쪽 위 사막)
 *  → 항구(오른쪽 위 등대·돛단배) → 궤도(가운데 떠 있는 정거장).
 *  STAGES 순서와 1:1. 그림을 바꾸면 이 좌표도 그림에 맞춰 다시 잰다. */
export const WORLD_NODE_POS: readonly { x: number; y: number }[] = [
  { x: 53, y: 77 }, // hq 본관 — 시계탑 우체국
  { x: 21, y: 59 }, // hanyang 한양 — 한옥 마을
  { x: 22, y: 15 }, // west 황야 — 사막 전초기지
  { x: 75, y: 17 }, // harbor 항구 — 등대·부두
  { x: 54, y: 44 }, // orbit 궤도 — 중심 정거장
];

/** 노드 라벨용 짧은 이름 — 긴 정식 명칭은 세부 지도 배너에만 쓴다 */
export function stageShortName(pattern: StagePattern): string {
  switch (pattern) {
    case 'post': return '본관';
    case 'hanok': return '한양';
    case 'desert': return '황야';
    case 'harbor': return '항구';
    case 'orbit': return '궤도';
  }
}

/** 난이도 별 개수 — 스테이지 순서대로 1~5 (era 문구의 ★ 개수와 일치) */
export function stageDifficulty(idx: number): number {
  return Math.min(5, Math.max(1, idx + 1));
}

/** 난이도 별줄 — 찬 별만 그린다 (텍스트 설명 대신 시각 표시) */
export function difficultyStars(idx: number): string {
  return '★'.repeat(stageDifficulty(idx));
}

/** 노선 구간 상태: done=이전 클리어(실선 인주), open=다음 목적지(점선 황동),
 *  locked=아직 먼 길(옅은 점선) */
export type RouteSegmentState = 'done' | 'open' | 'locked';

export function routeSegmentState(prevCleared: boolean, nextUnlocked: boolean): RouteSegmentState {
  if (prevCleared) return 'done';
  if (nextUnlocked) return 'open';
  return 'locked';
}

/**
 * 노드 중심에서 다른 노드 방향으로 radius 만큼 떨어진 원주 교차점.
 * 노선이 원(링)을 뚫고 지나가지 않도록, 선의 시작·끝을 이 점에 맞춘다.
 * angleOffsetDeg 는 그 방향에서 원주를 살짝 돌아 닿는 각도 보정(도, +는 화면 기준 시계 방향).
 * 두 노드가 반지름보다 가깝게 겹치면 두 중심의 중간점에서 멈춘다.
 */
export function circleEdgePoint(
  center: { x: number; y: number },
  toward: { x: number; y: number },
  radius: number,
  angleOffsetDeg = 0,
): { x: number; y: number } {
  const dx = toward.x - center.x;
  const dy = toward.y - center.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-6 || radius <= 0) return { x: center.x, y: center.y };
  const r = Math.min(radius, len / 2);
  if (angleOffsetDeg === 0) {
    return { x: center.x + (dx / len) * r, y: center.y + (dy / len) * r };
  }
  const ang = Math.atan2(dy, dx) + (angleOffsetDeg * Math.PI) / 180;
  return { x: center.x + Math.cos(ang) * r, y: center.y + Math.sin(ang) * r };
}

function coord(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, '');
}

/**
 * 두 노드의 원 둘레(edge)에서 edge로 잇는 노선 path (2차 베지어, 진행 방향 수직으로 볼록).
 * radiusA·radiusB 는 각 노드 원의 반지름(지도 % 좌표) — 원주 교차점에서 시작하고 끝나
 * 원·라벨을 침범하지 않는다. 0 이면 예전처럼 두 중심을 잇는다.
 * angleA·angleB 는 원주에 닿는 각도 보정(도) — 이름표(원 아래)를 비껴 들어가는 구간에 쓴다.
 */
export function routePathD(
  a: { x: number; y: number },
  b: { x: number; y: number },
  bend = 7,
  radiusA = 0,
  radiusB = 0,
  angleA = 0,
  angleB = 0,
): string {
  const start = circleEdgePoint(a, b, radiusA, angleA);
  const end = circleEdgePoint(b, a, radiusB, angleB);
  const mx = (start.x + end.x) / 2;
  const my = (start.y + end.y) / 2;
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const len = Math.hypot(dx, dy) || 1;
  const cx = mx + (-dy / len) * bend;
  const cy = my + (dx / len) * bend;
  return `M ${coord(start.x)} ${coord(start.y)} Q ${coord(cx)} ${coord(cy)} ${coord(end.x)} ${coord(end.y)}`;
}

/** 전구간 노선 휘어짐(지도 % 좌표) — 위·아래로 번갈아 굽어 지도가 답답하지 않게 */
export const ROUTE_SEGMENT_BEND: readonly number[] = [6, 10, 6, 6];

/** 노선이 노드 원에 닿는 각도 보정(도) [구간][앞 노드, 뒤 노드].
 *  기본은 상대 노드 방향이지만, 원 아래 이름표를 가로지르는 구간은
 *  원주를 살짝 돌아 이름표를 비껴 들어간다(세로·가로 화면 모두에서 라벨과 0 겹침). */
export const ROUTE_EDGE_ANGLE_OFFSET: readonly (readonly [number, number])[] = [
  [0, 0],   // 본관 → 한양
  [0, -72], // 한양 → 황야: 황야 이름표를 피해 오른쪽 아래 원주로
  [0, 0],   // 황야 → 항구
  [26, 0],  // 항구 → 궤도: 항구 이름표 왼쪽을 비껴
];
