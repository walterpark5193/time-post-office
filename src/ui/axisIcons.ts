/**
 * [MODULE: src/ui/axisIcons.ts]
 * 무기 행동 축 아이콘 — 레벨업·진화 선택 카드 `.card-axis` 태그와
 * 도감 무기 카드 분류 배지(진화·합체·배달 노선)에 쓰는 인라인 SVG.
 *
 * - 스타일: 24px 격자 · fill none · stroke currentColor · stroke-width 1.8 · 둥근 끝/모서리
 *   (mapIcons.ts 인쇄 선화풍과 같은 무게·시각 언어). 이모지 금지.
 * - `AXIS_LABEL_TO_ICON` 은 `GameScene.weaponAxisLabel()` 이 돌려주는 라벨 37개와 1:1 이다.
 *   라벨 37개는 behavior 33종 + 조건부 라벨 4종(부채꼴/방사 · 유도/유도·폭발 · 폭발/폭발·장판 ·
 *   충격파/연타·충격파)에서 파생된다 — "하드코딩 목록"이 아니라 아래 `axisIconForWeapon()` 의
 *   behavior + 조건 규칙과 같은 기준이며, tests/axis-trait-icons.test.ts 가 engine.json 무기 84종
 *   전부에서 두 결과가 일치하는지 확인한다.
 * - 라벨별로 아이콘이 하나씩 있고 모두 다른 그림이다(복합 라벨은 파생 그림으로 구분).
 */

export type AxisIconName =
  | 'orbit' | 'boomerang' | 'mine' | 'summon' | 'chain' | 'trail'
  | 'fan' | 'radial' | 'homing' | 'homingBlast' | 'blast' | 'blastZone'
  | 'cart' | 'shockwave' | 'shockwaveHits' | 'slowPulse' | 'beam' | 'knockback'
  | 'intercept' | 'artillery' | 'routeLink' | 'bounce' | 'vortex' | 'aura'
  | 'turret' | 'slash' | 'arc' | 'spiral' | 'ricochet' | 'tether'
  | 'sweep' | 'flame' | 'cluster' | 'mark' | 'wipe' | 'pendulum' | 'decoy';

export type CodexBadgeKind = 'evo' | 'fusion' | 'route';

export interface AxisIconPart {
  tag: 'path' | 'circle' | 'rect';
  attrs: Record<string, string>;
}

const NS = 'http://www.w3.org/2000/svg';
const SOLID = { fill: 'currentColor', stroke: 'none' };
const DASH = { 'stroke-dasharray': '1.6 3' };

/** 무기 행동 축 아이콘 도형 — 모든 좌표는 24×24 격자, 선은 currentColor */
export const AXIS_ICONS: Readonly<Record<AxisIconName, readonly AxisIconPart[]>> = {
  // 궤도 — 타원 궤도 위를 도는 위성
  orbit: [
    { tag: 'path', attrs: { d: 'M3.4 12c0-2 3.8-3.6 8.6-3.6s8.6 1.6 8.6 3.6-3.8 3.6-8.6 3.6S3.4 14 3.4 12z' } },
    { tag: 'circle', attrs: { cx: '12', cy: '12', r: '2', ...SOLID } },
    { tag: 'circle', attrs: { cx: '19.2', cy: '9.2', r: '1.5', ...SOLID } },
  ],
  // 왕복 — 위는 오른쪽, 아래는 왼쪽으로 되돌아오는 화살표
  boomerang: [
    { tag: 'path', attrs: { d: 'M4 8.2h13.8M14.6 4.8 18 8.2l-3.4 3.4' } },
    { tag: 'path', attrs: { d: 'M20 15.8H6.2M9.4 12.4 6 15.8l3.4 3.4' } },
  ],
  // 설치 — 바닥에 박힌 지뢰(가시 돔)
  mine: [
    { tag: 'path', attrs: { d: 'M4.6 19h14.8' } },
    { tag: 'path', attrs: { d: 'M12 19v-3.2' } },
    { tag: 'circle', attrs: { cx: '12', cy: '11.2', r: '3.6' } },
    { tag: 'path', attrs: { d: 'M12 4.6v2.2M5.4 11.2h2.2M18.6 11.2h-2.2M7.4 6.4l1.6 1.6M16.6 6.4l-1.6 1.6' } },
  ],
  // 소환 — 소환진 고리에서 솟아오르는 화살표
  summon: [
    { tag: 'path', attrs: { d: 'M4.4 16.4c0-1.9 3.4-3.4 7.6-3.4s7.6 1.5 7.6 3.4-3.4 3.4-7.6 3.4-7.6-1.5-7.6-3.4z' } },
    { tag: 'path', attrs: { d: 'M12 13V4.6M8.6 8 12 4.6 15.4 8' } },
  ],
  // 연쇄 — 두 점을 잇는 번개 사슬
  chain: [
    { tag: 'circle', attrs: { cx: '4.2', cy: '6.4', r: '1.4', ...SOLID } },
    { tag: 'circle', attrs: { cx: '19.8', cy: '17.6', r: '1.4', ...SOLID } },
    { tag: 'path', attrs: { d: 'M5.6 7.4 11 10.2 7.8 11.8l5.4 2.6-3 1.4 5.4 2 3.2.2' } },
  ],
  // 장판 — 바닥에 깔린 웅덩이 장판
  trail: [
    { tag: 'path', attrs: { d: 'M3.2 14.8c0-2.1 3.9-3.8 8.8-3.8s8.8 1.7 8.8 3.8-3.9 3.8-8.8 3.8-8.8-1.7-8.8-3.8z' } },
    { tag: 'path', attrs: { d: 'M7.6 14.4c1.2-1.1 2.4-1.1 3.6 0s2.4 1.1 3.6 0' } },
  ],
  // 부채꼴 — 한 점에서 넓게 퍼지는 부채꼴
  fan: [
    { tag: 'circle', attrs: { cx: '5.2', cy: '18.8', r: '1.6', ...SOLID } },
    { tag: 'path', attrs: { d: 'M5.2 18.8 5.6 6.4M5.2 18.8l13.6-2.6' } },
    { tag: 'path', attrs: { d: 'M5.6 6.4A13.8 13.8 0 0 1 18.8 16.2' } },
  ],
  // 방사 — 중심에서 사방으로 뻗는 8갈래
  radial: [
    { tag: 'circle', attrs: { cx: '12', cy: '12', r: '1.9', ...SOLID } },
    { tag: 'path', attrs: { d: 'M12 3.2v3.4M12 17.4v3.4M3.2 12h3.4M17.4 12h3.4M5.8 5.8l2.4 2.4M15.8 15.8l2.4 2.4M18.2 5.8l-2.4 2.4M8.2 15.8l-2.4 2.4' } },
  ],
  // 유도 — 과녁으로 휘어 들어가는 화살
  homing: [
    { tag: 'path', attrs: { d: 'M4.4 4.8c4.8.8 8 3.4 9.4 7.4.4 1.2.6 2.2.6 3' } },
    { tag: 'path', attrs: { d: 'M12 14.4l2.8 1.6 1-3.2' } },
    { tag: 'circle', attrs: { cx: '18', cy: '16.4', r: '2.8' } },
    { tag: 'circle', attrs: { cx: '18', cy: '16.4', r: '0.9', ...SOLID } },
  ],
  // 유도·폭발 — 유도 화살 + 작은 폭발 별
  homingBlast: [
    { tag: 'path', attrs: { d: 'M4 4.6c4.8.6 8 2.8 9.4 6.8' } },
    { tag: 'path', attrs: { d: 'M9.6 10.2l3.8 1.2-1.2-3.8' } },
    { tag: 'path', attrs: { d: 'M18 11.4l1.6 2.4 2.4 1.6-2.4 1.6L18 19.4l-1.6-2.4L14 15.4l2.4-1.6z', ...SOLID } },
  ],
  // 폭발 — 사방으로 터지는 별 모양
  blast: [
    { tag: 'path', attrs: { d: 'M12 3l3.4 5.6L21 12l-5.6 3.4L12 21l-3.4-5.6L3 12l5.6-3.4z' } },
    { tag: 'path', attrs: { d: 'M5.6 5.6l2.2 2.2M18.4 5.6l-2.2 2.2M18.4 18.4l-2.2-2.2M5.6 18.4l2.2-2.2' } },
    { tag: 'circle', attrs: { cx: '12', cy: '12', r: '1.5', ...SOLID } },
  ],
  // 폭발·장판 — 위는 폭발 별, 아래는 바닥 장판
  blastZone: [
    { tag: 'path', attrs: { d: 'M12 3l1.8 3.2L17 8l-3.2 1.8L12 13l-1.8-3.2L7 8l3.2-1.8z', ...SOLID } },
    { tag: 'path', attrs: { d: 'M3.6 17.6c0-1.3 3.8-2.3 8.4-2.3s8.4 1 8.4 2.3-3.8 2.3-8.4 2.3-8.4-1-8.4-2.3z' } },
  ],
  // 횡단 — 화면을 가로지르는 수레
  cart: [
    { tag: 'rect', attrs: { x: '7.6', y: '7.2', width: '8.8', height: '7', rx: '1.2' } },
    { tag: 'circle', attrs: { cx: '9.8', cy: '16.4', r: '1.2' } },
    { tag: 'circle', attrs: { cx: '14.2', cy: '16.4', r: '1.2' } },
    { tag: 'path', attrs: { d: 'M3 9.4h2.8M2.6 12.6h3.2M18.2 11h3.2M19.4 8.8 21.6 11l-2.2 2.2' } },
  ],
  // 충격파 — 중심에서 양옆으로 퍼지는 두 겹 물결
  shockwave: [
    { tag: 'circle', attrs: { cx: '12', cy: '12', r: '1.6', ...SOLID } },
    { tag: 'path', attrs: { d: 'M8.4 6a8.4 8.4 0 0 0 0 12M15.6 6a8.4 8.4 0 0 1 0 12' } },
    { tag: 'path', attrs: { d: 'M10.2 8.6a4.6 4.6 0 0 0 0 6.8M13.8 8.6a4.6 4.6 0 0 1 0 6.8' } },
  ],
  // 연타·충격파 — 물결 두 겹 + 위에서 연달아 내려찍는 두 겹 화살촉
  shockwaveHits: [
    { tag: 'circle', attrs: { cx: '12', cy: '14.4', r: '1.7', ...SOLID } },
    { tag: 'path', attrs: { d: 'M8.6 10.4a5.4 5.4 0 0 0 0 8M15.4 10.4a5.4 5.4 0 0 1 0 8' } },
    { tag: 'path', attrs: { d: 'M5.6 7.8a9.4 9.4 0 0 0 0 13.2M18.4 7.8a9.4 9.4 0 0 1 0 13.2' } },
    { tag: 'path', attrs: { d: 'M9.4 2.8 12 5l2.6-2.2M9.4 6.2 12 8.4l2.6-2.2' } },
  ],
  // 둔화 — 느리게 퍼지는 물결과 뒤처지는 점들
  slowPulse: [
    { tag: 'path', attrs: { d: 'M4.4 8a9 9 0 0 0 0 8M8 6.6a5.6 5.6 0 0 0 0 10.8' } },
    { tag: 'circle', attrs: { cx: '14.8', cy: '12', r: '2.8' } },
    { tag: 'circle', attrs: { cx: '18.4', cy: '7.8', r: '1', ...SOLID } },
    { tag: 'circle', attrs: { cx: '20.2', cy: '12', r: '1', ...SOLID } },
    { tag: 'circle', attrs: { cx: '18.4', cy: '16.2', r: '1', ...SOLID } },
  ],
  // 저격 — 십자 조준선
  beam: [
    { tag: 'circle', attrs: { cx: '12', cy: '12', r: '6.2' } },
    { tag: 'circle', attrs: { cx: '12', cy: '12', r: '1.4', ...SOLID } },
    { tag: 'path', attrs: { d: 'M12 2.4v4.6M12 17v4.6M2.4 12h4.6M17 12h4.6' } },
  ],
  // 넉백 — 원을 밀어내는 화살
  knockback: [
    { tag: 'circle', attrs: { cx: '8.2', cy: '12', r: '3.6' } },
    { tag: 'path', attrs: { d: 'M13.4 12h7M17.4 8.6 20.8 12l-3.4 3.4' } },
    { tag: 'path', attrs: { d: 'M3.8 8 2.2 6.6M3.8 16l-1.6 1.4' } },
  ],
  // 요격 — 날아오는 탄을 고리로 받아 막는다
  intercept: [
    { tag: 'circle', attrs: { cx: '10.6', cy: '13.4', r: '4.2' } },
    { tag: 'path', attrs: { d: 'M8.6 11.4l4 4M12.6 11.4l-4 4' } },
    { tag: 'path', attrs: { d: 'M20.4 3.6 15.6 8.4M15.6 5v3.4h3.4' } },
  ],
  // 낙하·폭발 — 떨어지는 탄 + 바닥 파열
  artillery: [
    { tag: 'path', attrs: { d: 'M12 2.4c1.9 0 3.2 1.5 3.2 3.4 0 2.6-3.2 5.4-3.2 5.4S8.8 8.4 8.8 5.8c0-1.9 1.3-3.4 3.2-3.4z' } },
    { tag: 'path', attrs: { d: 'M12 16.4v3.4M4.2 15.8 2.8 14.4M19.8 15.8l1.4-1.4M7.4 20.4l-2 1.4M16.6 20.4l2 1.4' } },
  ],
  // 배달 노선 — 굽이굽이 이어지는 배달 경로
  routeLink: [
    { tag: 'path', attrs: { d: 'M4.6 18.6c4.8 0 2.6-7.2 7.4-7.2s2.8 5.4 7.4 5.4' } },
    { tag: 'circle', attrs: { cx: '4.6', cy: '18.6', r: '1.5', ...SOLID } },
    { tag: 'circle', attrs: { cx: '19.4', cy: '16.8', r: '1.5', ...SOLID } },
  ],
  // 반사 — 벽에 부딪혀 되돌아오는 화살
  bounce: [
    { tag: 'path', attrs: { d: 'M19.6 4.2v15.6' } },
    { tag: 'path', attrs: { d: 'M4.4 5.4 16.8 12 4.4 18.6' } },
    { tag: 'path', attrs: { d: 'M7.8 6.8 4.4 5.4l1-3.4M7.8 17.2 4.4 18.6l1 3.4' } },
  ],
  // 흡인 — 안쪽으로 감아 드는 소용돌이
  vortex: [
    { tag: 'path', attrs: { d: 'M12 12a1.5 1.5 0 1 1 1.5 1.5 3.4 3.4 0 1 1-3.4-3.4 5.4 5.4 0 1 1 5.4 5.4 7.4 7.4 0 1 1-7.4-7.4' } },
  ],
  // 오라 — 중심을 감싸는 동심원
  aura: [
    { tag: 'circle', attrs: { cx: '12', cy: '12', r: '2.2', ...SOLID } },
    { tag: 'circle', attrs: { cx: '12', cy: '12', r: '5.4' } },
    { tag: 'circle', attrs: { cx: '12', cy: '12', r: '8.8', ...DASH } },
  ],
  // 포탑 — 받침대 위 돔과 포신
  turret: [
    { tag: 'path', attrs: { d: 'M5.4 19.6h13.2' } },
    { tag: 'path', attrs: { d: 'M8.4 19.6l1.2-4h4.8l1.2 4' } },
    { tag: 'circle', attrs: { cx: '12', cy: '10.6', r: '3.2' } },
    { tag: 'path', attrs: { d: 'M15.2 10.6h5.2M17.8 8.6v4' } },
  ],
  // 베기 — 초승달 칼자국
  slash: [
    { tag: 'path', attrs: { d: 'M4.2 19.8C6.6 11.4 12.2 5.6 20 4.4c-4.2 5.4-8 9.6-15.8 15.4z' } },
    { tag: 'path', attrs: { d: 'M14.8 14.2l2.6 2.6M10.8 17.2l1.8 2.6' } },
  ],
  // 포물선 — 포물선 궤적
  arc: [
    { tag: 'path', attrs: { d: 'M3.4 18.8C6.6 6.8 17.4 6.8 20.6 18.8' } },
    { tag: 'circle', attrs: { cx: '3.4', cy: '18.8', r: '1.4', ...SOLID } },
    { tag: 'circle', attrs: { cx: '20.6', cy: '18.8', r: '1.4', ...SOLID } },
    { tag: 'circle', attrs: { cx: '12', cy: '8.4', r: '1.2', ...SOLID } },
  ],
  // 나선 — 바깥으로 감아 나가는 소용돌이
  spiral: [
    { tag: 'path', attrs: { d: 'M12 12a1.8 1.8 0 1 0 1.8-1.8 4.2 4.2 0 1 0-4.2 4.2 6.8 6.8 0 1 0 6.8-6.8 9.4 9.4 0 1 0-9.4 9.4' } },
  ],
  // 도탄 — 벽을 튕기며 꺾이는 지그재그
  ricochet: [
    { tag: 'path', attrs: { d: 'M3.6 18.4l6-11 5.2 8.3 5.2-9.1' } },
    { tag: 'circle', attrs: { cx: '3.6', cy: '18.4', r: '1.3', ...SOLID } },
    { tag: 'circle', attrs: { cx: '20', cy: '6.6', r: '1.3', ...SOLID } },
  ],
  // 연결 — 두 고리를 잇는 줄
  tether: [
    { tag: 'circle', attrs: { cx: '5.8', cy: '17.2', r: '2.8' } },
    { tag: 'circle', attrs: { cx: '18.2', cy: '6.8', r: '2.8' } },
    { tag: 'path', attrs: { d: 'M7.8 15.2l8.4-6.6' } },
  ],
  // 회전빔 — 받침점을 축으로 쓸어 도는 빔
  sweep: [
    { tag: 'circle', attrs: { cx: '5.4', cy: '18.8', r: '1.6', ...SOLID } },
    { tag: 'path', attrs: { d: 'M5.4 18.8 19.6 6.8' } },
    { tag: 'path', attrs: { d: 'M6.4 9.2A11.4 11.4 0 0 1 18.4 7.4' } },
    { tag: 'path', attrs: { d: 'M15.8 5.6l2.8 1.8-2.4 2.4' } },
  ],
  // 화염 — 두 겹 불꽃
  flame: [
    { tag: 'path', attrs: { d: 'M12 20.8c-3.6 0-6.2-2.6-6.2-6 0-3 2-5 3.4-6.6.8-.8 1.4-1.8 1.6-2.8 0 0 1.4 1.6 2.2 3.2.6-.6 1-1.4 1.2-2.2 1.8 1.8 4 4.6 4 8.4 0 3.4-2.6 6-6.2 6z' } },
    { tag: 'path', attrs: { d: 'M12 17.6c-1.4 0-2.4-1-2.4-2.4 0-1.4 1.2-2.4 2.4-3.8 1.2 1.4 2.4 2.4 2.4 3.8 0 1.4-1 2.4-2.4 2.4z' } },
  ],
  // 분열 — 하나가 셋으로 갈라진다
  cluster: [
    { tag: 'circle', attrs: { cx: '12', cy: '5.2', r: '2.2' } },
    { tag: 'path', attrs: { d: 'M10.8 7.8 6 15.4M13.2 7.8 18 15.4M12 8.4v6.4' } },
    { tag: 'circle', attrs: { cx: '5', cy: '17.2', r: '2.2' } },
    { tag: 'circle', attrs: { cx: '19', cy: '17.2', r: '2.2' } },
    { tag: 'circle', attrs: { cx: '12', cy: '17.2', r: '2.2' } },
  ],
  // 표식 — 목표에 꽂힌 위치 핀
  mark: [
    { tag: 'path', attrs: { d: 'M12 21c-4-4.2-6.4-7.4-6.4-10.6a6.4 6.4 0 0 1 12.8 0C18.4 13.6 16 16.8 12 21z' } },
    { tag: 'circle', attrs: { cx: '12', cy: '10.4', r: '2.2' } },
  ],
  // 광역 — 넓은 원 + 사방으로 뻗는 화살
  wipe: [
    { tag: 'circle', attrs: { cx: '12', cy: '12', r: '5.4' } },
    { tag: 'path', attrs: { d: 'M12 5.8V2.4M9.8 4.4 12 2.2l2.2 2.2M12 18.2v3.4M9.8 19.6l2.2 2.2 2.2-2.2M5.8 12H2.4M4.4 9.8 2.2 12l2.2 2.2M18.2 12h3.4M19.6 9.8 21.8 12l-2.2 2.2' } },
  ],
  // 진자 — 위 막대에 매달려 흔들리는 추가
  pendulum: [
    { tag: 'path', attrs: { d: 'M4.4 4.2h15.2' } },
    { tag: 'circle', attrs: { cx: '12', cy: '4.4', r: '1.2', ...SOLID } },
    { tag: 'path', attrs: { d: 'M12 4.4 8.8 15.4' } },
    { tag: 'circle', attrs: { cx: '8', cy: '17.4', r: '2.8' } },
    { tag: 'path', attrs: { d: 'M11.2 15.6A7.2 7.2 0 0 0 15.2 17.6', ...DASH } },
  ],
  // 유인 — 미끼 인형과 그쪽으로 끌어당기는 화살
  decoy: [
    { tag: 'circle', attrs: { cx: '10.6', cy: '6.8', r: '2.2' } },
    { tag: 'path', attrs: { d: 'M10.6 9v11.4M6.2 11.8h8.8M7.2 20.4h6.8' } },
    { tag: 'circle', attrs: { cx: '19.4', cy: '13.4', r: '1.6', ...SOLID } },
    { tag: 'path', attrs: { d: 'M17 13.4h-2.6M15.6 11.8l-1.6 1.6 1.6 1.6' } },
  ],
};

/** 도감 무기 카드 분류 배지 아이콘 — 진화(별) · 합체(두 갈래가 하나로) · 배달 노선(고리 경로) */
export const CODEX_BADGE_ICONS: Readonly<Record<CodexBadgeKind, readonly AxisIconPart[]>> = {
  evo: [
    { tag: 'path', attrs: { d: 'M12 3l2.6 6.4L21 12l-6.4 2.6L12 21l-2.6-6.4L3 12l6.4-2.6z' } },
  ],
  fusion: [
    { tag: 'circle', attrs: { cx: '4.2', cy: '5.4', r: '1.4', ...SOLID } },
    { tag: 'circle', attrs: { cx: '4.2', cy: '18.6', r: '1.4', ...SOLID } },
    { tag: 'path', attrs: { d: 'M5.8 6.2 10.6 11.2M5.8 17.8 10.6 12.8' } },
    { tag: 'path', attrs: { d: 'M10.4 12h10.2M17 8.4 20.6 12 17 15.6' } },
  ],
  route: AXIS_ICONS.routeLink,
};

/**
 * `weaponAxisLabel()` 이 돌려주는 라벨 → 아이콘. 라벨 37개 전부와 1:1이다.
 * (라벨 문자열은 engine.json 의 behavior 와 조건 필드에서 파생 — `axisIconForWeapon` 참고)
 */
export const AXIS_LABEL_TO_ICON: Readonly<Record<string, AxisIconName>> = {
  '궤도': 'orbit',
  '왕복': 'boomerang',
  '설치': 'mine',
  '소환': 'summon',
  '연쇄': 'chain',
  '장판': 'trail',
  '부채꼴': 'fan',
  '방사': 'radial',
  '유도': 'homing',
  '유도·폭발': 'homingBlast',
  '폭발': 'blast',
  '폭발·장판': 'blastZone',
  '횡단': 'cart',
  '충격파': 'shockwave',
  '연타·충격파': 'shockwaveHits',
  '둔화': 'slowPulse',
  '저격': 'beam',
  '넉백': 'knockback',
  '요격': 'intercept',
  '낙하·폭발': 'artillery',
  '배달 노선': 'routeLink',
  '반사': 'bounce',
  '끌어당김': 'vortex',
  '오라': 'aura',
  '포탑': 'turret',
  '베기': 'slash',
  '포물선': 'arc',
  '나선': 'spiral',
  '도탄': 'ricochet',
  '연결': 'tether',
  '회전빔': 'sweep',
  '화염': 'flame',
  '분열': 'cluster',
  '표식': 'mark',
  '광역': 'wipe',
  '진자': 'pendulum',
  '유인': 'decoy',
};

/** behavior + 조건부 라벨 조건을 그대로 받는 최소 무기 형태 (WeaponDef 와 호환) */
export interface AxisWeaponLike {
  behavior: string;
  blastRadius: number;
  fanHalfAngleRad?: number;
  zoneSec?: number;
  hits?: number;
}

/**
 * 무기 정의에서 바로 축 아이콘을 고른다 — `GameScene.weaponAxisLabel()` 의 switch 와
 * 같은 behavior + 같은 조건(fanHalfAngleRad / blastRadius / zoneSec / hits)으로 파생한다.
 * 알 수 없는 behavior 면 null.
 */
export function axisIconForWeapon(w: AxisWeaponLike): AxisIconName | null {
  switch (w.behavior) {
    case 'orbit': return 'orbit';
    case 'boomerang': return 'boomerang';
    case 'mine': return 'mine';
    case 'summon': return 'summon';
    case 'chain': return 'chain';
    case 'trail': return 'trail';
    case 'spread': return w.fanHalfAngleRad !== undefined ? 'fan' : 'radial';
    case 'homing': return w.blastRadius > 0 ? 'homingBlast' : 'homing';
    case 'bomb': return w.zoneSec !== undefined ? 'blastZone' : 'blast';
    case 'cart': return 'cart';
    case 'radial': return w.hits !== undefined && w.hits > 1 ? 'shockwaveHits' : 'shockwave';
    case 'slowPulse': return 'slowPulse';
    case 'beam': return 'beam';
    case 'knockback': return 'knockback';
    case 'intercept': return 'intercept';
    case 'artillery': return 'artillery';
    case 'route-link': return 'routeLink';
    case 'bounce': return 'bounce';
    case 'vortex': return 'vortex';
    case 'aura': return 'aura';
    case 'turret': return 'turret';
    case 'slash': return 'slash';
    case 'arc': return 'arc';
    case 'spiral': return 'spiral';
    case 'ricochet': return 'ricochet';
    case 'tether': return 'tether';
    case 'sweep': return 'sweep';
    case 'flame': return 'flame';
    case 'cluster': return 'cluster';
    case 'mark': return 'mark';
    case 'wipe': return 'wipe';
    case 'pendulum': return 'pendulum';
    case 'decoy': return 'decoy';
    default: return null;
  }
}

export function isAxisIconName(name: string | null | undefined): name is AxisIconName {
  return !!name && Object.prototype.hasOwnProperty.call(AXIS_ICONS, name);
}

/** 라벨 → 아이콘 이름 (모르는 라벨이면 null) */
export function axisIconNameForLabel(label: string | null | undefined): AxisIconName | null {
  if (!label) return null;
  return Object.prototype.hasOwnProperty.call(AXIS_LABEL_TO_ICON, label) ? AXIS_LABEL_TO_ICON[label] : null;
}

function buildSvg(parts: readonly AxisIconPart[], className: string): SVGSVGElement {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', className);
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.8');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  for (const part of parts) {
    const el = document.createElementNS(NS, part.tag);
    for (const [k, v] of Object.entries(part.attrs)) el.setAttribute(k, v);
    svg.appendChild(el);
  }
  return svg;
}

/** 아이콘 이름으로 선택 카드용 인라인 SVG (장식 — aria-hidden, 뜻은 옆 글자가 전한다) */
export function createAxisIconByName(name: string | null | undefined): SVGSVGElement | null {
  if (!isAxisIconName(name)) return null;
  return buildSvg(AXIS_ICONS[name], 'axis-ico axis-ico-' + name);
}

/** 축 라벨(「궤도」·「폭발·장판」 …)로 인라인 SVG. 모르는 라벨이면 null. */
export function createAxisIcon(label: string | null | undefined): SVGSVGElement | null {
  const name = axisIconNameForLabel(label);
  return name ? buildSvg(AXIS_ICONS[name], 'axis-ico axis-ico-' + name) : null;
}

/** 도감 무기 카드 분류 배지 아이콘 (진화·합체·배달 노선) — 장식, aria-hidden */
export function createCodexBadgeIcon(kind: CodexBadgeKind): SVGSVGElement {
  return buildSvg(CODEX_BADGE_ICONS[kind], 'codex-badge-ico codex-badge-ico-' + kind);
}
