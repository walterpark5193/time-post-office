/**
 * [MODULE: src/ui/stageMapArt.ts]
 * 맵 선택 화면(전체 원형 지도 → 세부 지도)의 순수 데이터·SVG 아트.
 * 무드보드 「지역 지도」 패널의 시각 언어 — 따뜻한 양피지, 우표/소인 링,
 * 구불구불한 점선 노선, 마을 일러스트 노드, 나침반, 도전 깃발.
 * DOM·게임 상태를 모르는 순수 함수만 둔다 (tests/stage-map.test.ts 검증).
 */
import type { StagePattern } from '../game/Stages';

/** 전체 지도 노드 위치 — viewBox 0 0 100 100 원형 지도 안 좌표(%).
 *  본관(아래 출발) → 한양 → 황야 → 항구 → 궤도(중심 최종 목적지)로
 *  안쪽으로 말려 들어가는 나선 노선. STAGES 순서와 1:1. */
export const WORLD_NODE_POS: readonly { x: number; y: number }[] = [
  { x: 50, y: 84 }, // hq 본관 — 출발 마을
  { x: 19, y: 64 }, // hanyang 한양
  { x: 25, y: 30 }, // west 황야
  { x: 63, y: 17 }, // harbor 항구
  { x: 52, y: 48 }, // orbit 궤도 — 지도 중심
];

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

const INK = '#382c20';
const RED = '#b02f1e';
const BRASS = '#9a7a3a';
const TEAL = '#2c5a60';

/** 스테이지 패턴별 마을 일러스트 아이콘 (viewBox 0 0 48 48, 선화+면) */
export function stageIconSvg(pattern: StagePattern): string {
  const open = '<svg viewBox="0 0 48 48" aria-hidden="true" focusable="false">';
  switch (pattern) {
    case 'post': // 본관 — 시계탑 우체국 건물 + 우체통
      return open
        + `<path d="M10 42V24l14-9 14 9v18z" fill="#f7f0e1" stroke="${INK}" stroke-width="2"/>`
        + `<path d="M7 24l17-11 17 11" fill="none" stroke="${RED}" stroke-width="3" stroke-linecap="round"/>`
        + `<circle cx="24" cy="25" r="6" fill="#fff" stroke="${INK}" stroke-width="2"/>`
        + `<path d="M24 21v4l3 2" fill="none" stroke="${INK}" stroke-width="2" stroke-linecap="round"/>`
        + `<path d="M19 42v-7h10v7" fill="${RED}"/>`
        + `<path d="M4 42h40" stroke="${INK}" stroke-width="2" stroke-linecap="round"/></svg>`;
    case 'hanok': // 한양 — 기와지붕 한옥
      return open
        + `<path d="M6 20q18-12 36 0l-4 3q-14-7-28 0z" fill="${TEAL}"/>`
        + `<path d="M12 24h24v14H12z" fill="#f7f0e1" stroke="${INK}" stroke-width="2"/>`
        + `<path d="M18 24v14M30 24v14M12 31h24" stroke="${INK}" stroke-width="1.6"/>`
        + `<path d="M21 38v-7h6v7" fill="${BRASS}"/>`
        + `<path d="M4 42h40" stroke="${INK}" stroke-width="2" stroke-linecap="round"/>`
        + `<circle cx="40" cy="10" r="4" fill="${RED}" opacity=".75"/></svg>`;
    case 'desert': // 황야 — 선인장·태양·모래언덕
      return open
        + `<circle cx="36" cy="12" r="6" fill="${BRASS}"/>`
        + `<path d="M16 42V18a4 4 0 0 1 8 0v6h4a3 3 0 0 1 3 3v5" fill="none" stroke="#4a6b3a" stroke-width="5" stroke-linecap="round"/>`
        + `<path d="M2 42q12-6 23 0t21 0" fill="none" stroke="${BRASS}" stroke-width="2.4" stroke-linecap="round"/>`
        + `<path d="M6 36q6-3 12 0" fill="none" stroke="${BRASS}" stroke-width="1.6" stroke-linecap="round"/></svg>`;
    case 'harbor': // 항구 — 돛단배·파도
      return open
        + `<path d="M24 6v24" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/>`
        + `<path d="M24 8l12 16H24z" fill="#f7f0e1" stroke="${INK}" stroke-width="2"/>`
        + `<path d="M22 12L12 24h10z" fill="${RED}" opacity=".85"/>`
        + `<path d="M8 31h32l-5 8H14z" fill="${BRASS}" stroke="${INK}" stroke-width="2"/>`
        + `<path d="M3 44q6-4 11 0t11 0 11 0 9 0" fill="none" stroke="${TEAL}" stroke-width="2.4" stroke-linecap="round"/></svg>`;
    case 'orbit': // 궤도 — 정거장·궤도 링·별
      return open
        + `<ellipse cx="24" cy="26" rx="20" ry="7" fill="none" stroke="${BRASS}" stroke-width="2" stroke-dasharray="3 3" transform="rotate(-18 24 26)"/>`
        + `<circle cx="24" cy="24" r="9" fill="#f7f0e1" stroke="${INK}" stroke-width="2"/>`
        + `<path d="M15 24h18M24 15v18" stroke="${TEAL}" stroke-width="1.6"/>`
        + `<circle cx="24" cy="24" r="3" fill="${RED}"/>`
        + `<path d="M8 8l1.5 3L12 12l-2.5 1L8 16l-1.5-3L4 12l2.5-1zM40 6l1 2 2 1-2 1-1 2-1-2-2-1 2-1z" fill="${BRASS}"/></svg>`;
  }
}

/** 지도 바탕 장식 — 나침반·산·강·나무·파도·별 (viewBox 0 0 100 100, 옅은 먹선) */
export function worldMapDecorSvg(): string {
  return '<svg class="world-map-decor" viewBox="0 0 100 100" aria-hidden="true" focusable="false">'
    // 등고선 링
    + '<circle cx="50" cy="50" r="47" fill="none" stroke="rgba(120,90,50,.35)" stroke-width=".6"/>'
    + '<circle cx="50" cy="50" r="42" fill="none" stroke="rgba(120,90,50,.22)" stroke-width=".5" stroke-dasharray="2 2"/>'
    + '<circle cx="50" cy="50" r="30" fill="none" stroke="rgba(120,90,50,.16)" stroke-width=".5"/>'
    // 나침반 (우상단)
    + `<g transform="translate(86 16)" stroke="${INK}" fill="none" stroke-width=".7">`
    + '<circle r="6" stroke="rgba(120,90,50,.5)"/>'
    + `<path d="M0-6L1.6 0L0 6L-1.6 0Z" fill="${RED}" stroke="none"/>`
    + `<path d="M-6 0L0 1.6L6 0L0-1.6Z" fill="${BRASS}" stroke="none"/></g>`
    + `<text x="86" y="7.5" text-anchor="middle" font-size="4" fill="${INK}" font-weight="700">북</text>`
    // 산맥 (좌상단)
    + '<path d="M8 22l6-8 5 6 5-9 7 11" fill="none" stroke="rgba(82,66,50,.45)" stroke-width=".8" stroke-linejoin="round"/>'
    + '<path d="M17 14l2-2.4L21 14M27 13l2-2.4L31 13" fill="none" stroke="rgba(82,66,50,.45)" stroke-width=".7"/>'
    // 강 (우하단 곡선)
    + '<path d="M96 62q-14 4-12 14t-16 12" fill="none" stroke="rgba(44,90,96,.4)" stroke-width="1.6" stroke-linecap="round"/>'
    + '<path d="M92 70q-8 3-7 9" fill="none" stroke="rgba(44,90,96,.3)" stroke-width="1" stroke-linecap="round"/>'
    // 나무 무리 (좌하단·우측)
    + '<g fill="rgba(74,107,58,.5)"><circle cx="10" cy="82" r="2.6"/><circle cx="15" cy="86" r="2"/><circle cx="86" cy="44" r="2.4"/><circle cx="90" cy="49" r="1.8"/><circle cx="38" cy="12" r="2"/></g>'
    // 파도 (항구 아래 바다)
    + '<path d="M72 34q3-2.4 6 0t6 0M76 39q3-2.4 6 0t6 0" fill="none" stroke="rgba(44,90,96,.45)" stroke-width=".8" stroke-linecap="round"/>'
    // 별 (중심 궤도 주변)
    + `<g fill="${BRASS}" opacity=".7"><circle cx="38" cy="42" r=".9"/><circle cx="66" cy="40" r=".9"/><circle cx="60" cy="60" r=".8"/><circle cx="42" cy="58" r=".8"/></g>`
    + '</svg>';
}

/** 세부 지도 상단 장면 배너 — 스테이지 패턴 풍경 (viewBox 0 0 320 96) */
export function stageSceneSvg(pattern: StagePattern, floor: string): string {
  const open = `<svg viewBox="0 0 320 96" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">`
    + `<rect width="320" height="96" fill="${floor}"/>`;
  const ground = `<path d="M0 78q80-10 160 0t160 0v18H0z" fill="rgba(120,90,50,.18)"/>`
    + `<path d="M0 78q80-10 160 0t160 0" fill="none" stroke="rgba(82,66,50,.5)" stroke-width="2"/>`;
  switch (pattern) {
    case 'post':
      return open
        + `<circle cx="282" cy="20" r="11" fill="${BRASS}" opacity=".8"/>`
        + `<path d="M110 78V38l50-24 50 24v40z" fill="#f7f0e1" stroke="${INK}" stroke-width="2.5"/>`
        + `<path d="M100 40l60-30 60 30" fill="none" stroke="${RED}" stroke-width="6" stroke-linecap="round"/>`
        + `<circle cx="160" cy="46" r="13" fill="#fff" stroke="${INK}" stroke-width="2.5"/>`
        + `<path d="M160 38v8l6 4" fill="none" stroke="${INK}" stroke-width="2.5" stroke-linecap="round"/>`
        + `<path d="M148 78V62h24v16" fill="${RED}"/>`
        + `<path d="M52 78V58h16v20M48 58h24" fill="${RED}" stroke="${INK}" stroke-width="2"/>`
        + `<path d="M238 78V62h14v16M234 62h22" fill="${RED}" stroke="${INK}" stroke-width="2"/>`
        + ground + '</svg>';
    case 'hanok':
      return open
        + `<circle cx="40" cy="18" r="10" fill="${RED}" opacity=".7"/>`
        + `<path d="M60 44q60-30 120 0l-10 8q-50-20-100 0z" fill="${TEAL}"/>`
        + `<path d="M80 52h80v26H80z" fill="#f7f0e1" stroke="${INK}" stroke-width="2.5"/>`
        + `<path d="M100 52v26M140 52v26M80 65h80" stroke="${INK}" stroke-width="2"/>`
        + `<path d="M112 78V62h16v16" fill="${BRASS}"/>`
        + `<path d="M196 52q34-18 68 0l-6 6q-28-12-56 0z" fill="${TEAL}" opacity=".8"/>`
        + `<path d="M208 58h44v20h-44z" fill="#f7f0e1" stroke="${INK}" stroke-width="2"/>`
        + `<path d="M282 78q4-22 14-28M296 50q-12-8-20-2M296 50q2-14 12-18" fill="none" stroke="#4a6b3a" stroke-width="3" stroke-linecap="round"/>`
        + ground + '</svg>';
    case 'desert':
      return open
        + `<circle cx="268" cy="22" r="14" fill="${BRASS}"/>`
        + `<path d="M0 66q70-22 140-6t180 2v34H0z" fill="rgba(201,160,90,.45)"/>`
        + `<path d="M70 80V34a8 8 0 0 1 16 0v12h10a7 7 0 0 1 7 7v10" fill="none" stroke="#4a6b3a" stroke-width="11" stroke-linecap="round"/>`
        + `<path d="M210 80V48a6 6 0 0 1 12 0v8h8a6 6 0 0 1 6 6v8" fill="none" stroke="#4a6b3a" stroke-width="9" stroke-linecap="round"/>`
        + `<path d="M130 78h44l-6-12h-32z" fill="${BRASS}" stroke="${INK}" stroke-width="2"/>`
        + `<circle cx="140" cy="82" r="5" fill="${INK}"/><circle cx="164" cy="82" r="5" fill="${INK}"/>`
        + ground + '</svg>';
    case 'harbor':
      return open
        + `<circle cx="42" cy="18" r="10" fill="${BRASS}" opacity=".85"/>`
        + `<path d="M160 12v52" stroke="${INK}" stroke-width="3.5" stroke-linecap="round"/>`
        + `<path d="M160 16l38 40h-38z" fill="#f7f0e1" stroke="${INK}" stroke-width="2.5"/>`
        + `<path d="M156 24L124 56h32z" fill="${RED}" opacity=".9"/>`
        + `<path d="M104 66h112l-16 14h-80z" fill="${BRASS}" stroke="${INK}" stroke-width="2.5"/>`
        + `<path d="M252 78V34h16v44M248 34h24M260 34V22" fill="#f7f0e1" stroke="${INK}" stroke-width="2.5"/>`
        + `<circle cx="260" cy="46" r="6" fill="${RED}"/>`
        + `<path d="M0 88q16-8 32 0t32 0 32 0 32 0 32 0 32 0 32 0 32 0 32 0 32 0" fill="none" stroke="${TEAL}" stroke-width="3" stroke-linecap="round"/>`
        + '</svg>';
    case 'orbit':
      return open
        + `<rect width="320" height="96" fill="rgba(38,44,80,.22)"/>`
        + `<g fill="${BRASS}"><circle cx="30" cy="16" r="2"/><circle cx="90" cy="10" r="1.6"/><circle cx="240" cy="14" r="2"/><circle cx="298" cy="30" r="1.6"/><circle cx="200" cy="26" r="1.4"/><circle cx="60" cy="34" r="1.4"/></g>`
        + `<ellipse cx="160" cy="54" rx="110" ry="24" fill="none" stroke="${BRASS}" stroke-width="2.5" stroke-dasharray="6 5" transform="rotate(-8 160 54)"/>`
        + `<circle cx="160" cy="48" r="26" fill="#f7f0e1" stroke="${INK}" stroke-width="2.5"/>`
        + `<path d="M134 48h52M160 22v52" stroke="${TEAL}" stroke-width="2"/>`
        + `<circle cx="160" cy="48" r="8" fill="${RED}"/>`
        + `<path d="M160 22V8M148 8h24" stroke="${INK}" stroke-width="2.5" stroke-linecap="round"/>`
        + `<circle cx="52" cy="66" r="9" fill="rgba(44,90,96,.35)"/><circle cx="276" cy="70" r="12" fill="rgba(154,122,58,.35)"/>`
        + '</svg>';
  }
}
