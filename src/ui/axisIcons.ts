/**
 * [MODULE: src/ui/axisIcons.ts]
 * 무기 태그 8분류 아이콘 — 레벨업·승급·융합 선택 카드 `.card-axis` 칩과
 * 도감 무기 카드 분류 배지(승급·융합·배달 노선)에 쓰는 인라인 SVG.
 *
 * - 2026-12-26: 37개 행동 축 선화 아이콘 → **8개 큰 분류마다 실루엣이 확실히 다른 아이콘**으로 개편.
 *   태그 8종은 src/game/weaponTags.ts (WEAPON_TAG_IDS) 와 1:1 이다.
 * - 스타일: 24×24 격자 · stroke currentColor · 둥근 끝/모서리 · 선(2~2.4)과 채움(SOLID)을 섞어
 *   14~20px 에서도 0.5초 안에 구분되게 한다. 이모지 금지, 색은 CSS(--tag-<id>-ink)가 정한다.
 *   지도·인쇄 선화(mapIcons.ts)와 같은 절제된 먹 · 인주 · 도장 질감.
 * - 태그별 실루엣:
 *   폭발 = 채운 별 폭발 / 투사 = 한 점에서 부챗살처럼 날아가는 세 화살 /
 *   추적 = 굵은 조준 고리와 십자선 / 근접 = 채운 초승달 칼자국 /
 *   궤도 = 고리 두른 행성과 위성 / 제어 = 번개 사슬(연쇄·속박) /
 *   소환 = 받침 고리 위 병사(소환체) / 배달 노선 = 굽이치는 경로와 두 지점.
 */

import type { WeaponTagId } from '../game/weaponTags';

export type AxisIconName = WeaponTagId;

export type CodexBadgeKind = 'evo' | 'fusion' | 'route';

export interface AxisIconPart {
  tag: 'path' | 'circle' | 'rect';
  attrs: Record<string, string>;
}

const NS = 'http://www.w3.org/2000/svg';
/** 채운 면 — 선 없이 currentColor 로 꽉 채운다 */
const SOLID = { fill: 'currentColor', stroke: 'none' };
/** 채운 면 + 안쪽 구멍(evenodd) — 별 폭발 가운데를 뚫는다 */
const SOLID_HOLE = { fill: 'currentColor', stroke: 'none', 'fill-rule': 'evenodd' };
/** 굵은 선 — 고리·십자선 같은 주인공 도형 */
const THICK = { 'stroke-width': '2.4' };

/** 무기 태그 8분류 아이콘 도형 — 모든 좌표는 24×24 격자, 색은 currentColor */
export const AXIS_ICONS: Readonly<Record<WeaponTagId, readonly AxisIconPart[]>> = {
  // ① 폭발 — 가운데가 뚫린 채운 8갈래 별 폭발 (가장 강한 실루엣)
  blast: [
    {
      tag: 'path',
      attrs: {
        d: 'M12 1.4 14.3 8.1 20.9 3.1 15.9 9.7 22.6 12 15.9 14.3 20.9 20.9 14.3 15.9 12 22.6 9.7 15.9 3.1 20.9 8.1 14.3 1.4 12 8.1 9.7 3.1 3.1 9.7 8.1Z '
          + 'M12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 1 0 0-5Z',
        ...SOLID_HOLE,
      },
    },
  ],
  // ② 투사 — 한 점에서 부챗살처럼 날아가는 세 화살 (채운 촉 + 선 꼬리)
  projectile: [
    { tag: 'circle', attrs: { cx: '3.4', cy: '12', r: '2', ...SOLID } },
    { tag: 'path', attrs: { d: 'M6.6 10 14.1 5.3M7.2 12h8.8M6.6 14l7.5 4.7' } },
    { tag: 'path', attrs: { d: 'M18.8 2.4 14.4 8.5 11.4 3.6Z', ...SOLID } },
    { tag: 'path', attrs: { d: 'M21.6 12 14.6 14.9V9.1Z', ...SOLID } },
    { tag: 'path', attrs: { d: 'M18.8 21.6 11.4 20.4 14.4 15.5Z', ...SOLID } },
  ],
  // ③ 추적 — 굵은 조준 고리 · 채운 중심점 · 십자선 네 갈래
  homing: [
    { tag: 'circle', attrs: { cx: '12', cy: '12', r: '6.6', ...THICK } },
    { tag: 'circle', attrs: { cx: '12', cy: '12', r: '2.4', ...SOLID } },
    { tag: 'path', attrs: { d: 'M12 1.6v3M12 19.4v3M1.6 12h3M19.4 12h3', ...THICK } },
  ],
  // ④ 근접 — 채운 초승달 칼자국 (칼끝은 오른쪽 위, 꼬리는 왼쪽 아래)
  melee: [
    {
      tag: 'path',
      attrs: {
        d: 'M3 21C5.2 12.2 11.2 5.6 21 3c-4.4 4.4-8 8.6-18 18Z',
        ...SOLID,
      },
    },
    { tag: 'path', attrs: { d: 'M15.4 15.4l3.2 3.2M18.6 12.2l3 3', ...THICK } },
  ],
  // ⑤ 궤도 — 고리를 두른 채운 행성 + 떠도는 위성
  orbit: [
    {
      tag: 'path',
      attrs: { d: 'M1.8 12c0-2.2 4.6-4 10.2-4s10.2 1.8 10.2 4-4.6 4-10.2 4S1.8 14.2 1.8 12Z', ...THICK },
    },
    { tag: 'circle', attrs: { cx: '12', cy: '12', r: '4.6', ...SOLID } },
    { tag: 'circle', attrs: { cx: '19.6', cy: '7.2', r: '2', ...SOLID } },
  ],
  // ⑥ 제어 — 채운 번개 사슬 (연쇄·속박으로 흐름을 끊는다)
  control: [
    {
      tag: 'path',
      attrs: { d: 'M14.8 1.6 4.8 13.8h5.8L9.2 22.4 19.2 10.2h-5.8Z', ...SOLID },
    },
  ],
  // ⑦ 소환 — 받침 고리 위에 선 소환체 (머리 + 어깨)
  summon: [
    { tag: 'circle', attrs: { cx: '12', cy: '7', r: '3.2', ...SOLID } },
    { tag: 'path', attrs: { d: 'M6.2 18.8c0-3.4 2.5-6 5.8-6s5.8 2.6 5.8 6Z', ...SOLID } },
    { tag: 'path', attrs: { d: 'M3.4 20.4c2.4 1.5 5.3 2.3 8.6 2.3s6.2-.8 8.6-2.3', ...THICK } },
  ],
  // ⑧ 배달 노선 — 굽이굽이 이어지는 경로와 두 지점 (PR #156 「배달 노선」 표시)
  route: [
    { tag: 'path', attrs: { d: 'M4.8 18.4c4.8 0 2.6-7.4 7.4-7.4s2.8 5.6 7.2 5.6', 'stroke-width': '2.2' } },
    { tag: 'circle', attrs: { cx: '4.8', cy: '18.4', r: '2.2', ...SOLID } },
    { tag: 'circle', attrs: { cx: '19.4', cy: '16.6', r: '2.2', ...SOLID } },
  ],
};

/** 도감 무기 카드 분류 배지 아이콘 — 승급(별) · 융합(두 갈래가 하나로) · 배달 노선(노선 태그 아이콘) */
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
  route: AXIS_ICONS.route,
};

export function isWeaponTagId(name: string | null | undefined): name is WeaponTagId {
  return !!name && Object.prototype.hasOwnProperty.call(AXIS_ICONS, name);
}

function buildSvg(parts: readonly AxisIconPart[], className: string): SVGSVGElement {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', className);
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  for (const part of parts) {
    const el = document.createElementNS(NS, part.tag);
    for (const [k, v] of Object.entries(part.attrs)) el.setAttribute(k, v);
    svg.appendChild(el);
  }
  return svg;
}

/** 태그 아이콘 — 인라인 SVG (장식 — aria-hidden, 뜻은 옆 글자가 전한다). 모르는 태그면 null */
export function createWeaponTagIcon(tag: string | null | undefined): SVGSVGElement | null {
  if (!isWeaponTagId(tag)) return null;
  return buildSvg(AXIS_ICONS[tag], 'axis-ico axis-ico-' + tag);
}

/** 도감 무기 카드 분류 배지 아이콘 (승급·융합·배달 노선) — 장식, aria-hidden */
export function createCodexBadgeIcon(kind: CodexBadgeKind): SVGSVGElement {
  return buildSvg(CODEX_BADGE_ICONS[kind], 'codex-badge-ico codex-badge-ico-' + kind);
}
