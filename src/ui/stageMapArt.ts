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

/** 두 노드 사이 구불구불한 노선 path (2차 베지어, 진행 방향 수직으로 볼록) */
export function routePathD(
  a: { x: number; y: number },
  b: { x: number; y: number },
  bend = 7,
): string {
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const cx = mx + (-dy / len) * bend;
  const cy = my + (dx / len) * bend;
  return `M ${a.x} ${a.y} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${b.x} ${b.y}`;
}
