/**
 * [MODULE: src/ui/mapIcons.ts]
 * 맵 선택 v4 아이콘 — 화면의 글자를 아이콘+숫자로 바꾼다.
 * - createMapIcon: 인쇄 선화풍(24px 격자 · currentColor) 인라인 SVG.
 *   체크 표시와 원형 링은 이 묶음에 두지 않는다 — 클리어 표시는 '소인 자국(취소선·날인 상자)',
 *   선택 표시는 타일의 음각·양각 부조가 맡는다.
 * - stageCropImg / createStageStamp: 전체 지도 일러스트(map-world.webp)에서 마을 주변을 잘라
 *   우표 타일·작은 마을 아이콘으로 쓴다 (좌표·크기는 stageMapArt 단일 출처).
 * - createCharPortrait: 배달원 아틀라스(atlas-v2.png) 머리~가슴 정사각 초상 잘라내기.
 * - renderStampsPill / renderRunSummary: 상단 기념 우표 표와 하단 선택 요약을 아이콘+숫자로 그린다.
 */
import type { MenuSelectionDetail } from './menuSelection';
import { WORLD_NODE_POS, WORLD_STAMP_SIZE_PCT } from './stageMapArt';
import { ATLAS_V2_URL, ATLAS_V2_WIDTH, characterIdleFrameRect } from '../render/ArtAtlas';
import mapWorldUrl from '../assets/map-world.webp?url';

const NS = 'http://www.w3.org/2000/svg';

export type MapIconName =
  | 'stamp' | 'postmark' | 'clock' | 'skull' | 'lock' | 'hourglass' | 'bolt'
  | 'blade' | 'moon' | 'enemyUp' | 'daily' | 'box' | 'alarm' | 'glass' | 'route';

interface IconPart {
  tag: 'path' | 'rect' | 'circle';
  attrs: Record<string, string>;
}

const SOLID = { fill: 'currentColor', stroke: 'none' };

/** 아이콘 도형 정의 — 모든 좌표는 24×24 격자, 선은 currentColor */
const ICONS: Record<MapIconName, readonly IconPart[]> = {
  // 기념 우표 — 천공 우표 안에 작은 별 (기념)
  stamp: [
    { tag: 'rect', attrs: { x: '5', y: '3', width: '14', height: '18', rx: '1.6' } },
    { tag: 'rect', attrs: { x: '7.8', y: '5.8', width: '8.4', height: '12.4', rx: '1' } },
    { tag: 'path', attrs: { d: 'M12 8.1l1.08 2.19 2.42.35-1.75 1.7.41 2.41L12 13.6l-2.16 1.15.41-2.41-1.75-1.7 2.42-.35z', ...SOLID } },
  ],
  // 소인 자국 — 날인 상자 + 물결 취소선 (체크·원형 금지)
  postmark: [
    { tag: 'rect', attrs: { x: '2.5', y: '6.2', width: '9', height: '11.6', rx: '1.6' } },
    { tag: 'path', attrs: { d: 'M4.6 9.6h4.8M4.6 13.4h4.8' } },
    { tag: 'path', attrs: { d: 'M13.4 8.4c1.1-1.1 2.2-1.1 3.3 0s2.2 1.1 3.3 0M13.4 12c1.1-1.1 2.2-1.1 3.3 0s2.2 1.1 3.3 0M13.4 15.6c1.1-1.1 2.2-1.1 3.3 0s2.2 1.1 3.3 0' } },
  ],
  // 회중시계 — 최고 기록 · 정규 15분
  clock: [
    { tag: 'circle', attrs: { cx: '12', cy: '12.4', r: '8' } },
    { tag: 'path', attrs: { d: 'M12 7.8v4.6l3.1 1.9' } },
    { tag: 'path', attrs: { d: 'M9.6 2.2h4.8M12 2.2v2.2' } },
  ],
  // 해골 — 처치 수
  skull: [
    { tag: 'path', attrs: { d: 'M12 3.2c-4.4 0-7.7 3-7.7 7 0 2.4 1.1 4.2 2.9 5.3v2.8c0 .7.6 1.3 1.3 1.3h7c.7 0 1.3-.6 1.3-1.3v-2.8c1.8-1.1 2.9-2.9 2.9-5.3 0-4-3.3-7-7.7-7z' } },
    { tag: 'circle', attrs: { cx: '9', cy: '10.8', r: '1.5', ...SOLID } },
    { tag: 'circle', attrs: { cx: '15', cy: '10.8', r: '1.5', ...SOLID } },
    { tag: 'path', attrs: { d: 'M10.6 16.4v2.4M13.4 16.4v2.4' } },
  ],
  // 자물쇠 — 다음 해금(잠김)
  lock: [
    { tag: 'rect', attrs: { x: '5', y: '10.4', width: '14', height: '10.2', rx: '2' } },
    { tag: 'path', attrs: { d: 'M8.2 10.4V8a3.8 3.8 0 0 1 7.6 0v2.4' } },
    { tag: 'path', attrs: { d: 'M12 14.2v2.6' } },
  ],
  // 모래시계 — 미완료 · 제한 시간
  hourglass: [
    { tag: 'path', attrs: { d: 'M6.4 3.4h11.2M6.4 20.6h11.2M7.6 3.4c0 4 4.4 5.5 4.4 8.6s-4.4 4.6-4.4 8.6M16.4 3.4c0 4-4.4 5.5-4.4 8.6s4.4 4.6 4.4 8.6' } },
  ],
  // 번개 — 특급(5분 퀵 모드) · 오늘의 특급 · 초고속 변형
  bolt: [
    { tag: 'path', attrs: { d: 'M13.4 2.6L5.2 13.6h5.6l-1 7.8 8.4-11.2h-5.7z', ...SOLID } },
  ],
  // 검 — 무기 칸 수
  blade: [
    { tag: 'path', attrs: { d: 'M19.4 4.6l-9.8 9.8M6.2 12.2l5.6 5.6M8.6 15.4l-3.4 3.4' } },
  ],
  // 달 — 야간 할증
  moon: [
    { tag: 'path', attrs: { d: 'M20.2 14.4A8.4 8.4 0 1 1 9.6 3.8a6.7 6.7 0 0 0 10.6 10.6Z', ...SOLID } },
  ],
  // 해골 + 위 화살표 — 야간 할증의 '적 강화'
  enemyUp: [
    { tag: 'path', attrs: { d: 'M8.2 6.2c-3 0-5.2 2-5.2 4.7 0 1.6.8 2.9 2 3.6v1.9c0 .5.4.9.9.9h4.6c.5 0 .9-.4.9-.9v-1.9c1.2-.7 2-2 2-3.6 0-2.7-2.2-4.7-5.2-4.7z' } },
    { tag: 'circle', attrs: { cx: '6.4', cy: '10.8', r: '1.05', ...SOLID } },
    { tag: 'circle', attrs: { cx: '10', cy: '10.8', r: '1.05', ...SOLID } },
    { tag: 'path', attrs: { d: 'M17.4 19.2V7.4M14.7 10.1l2.7-2.7 2.7 2.7M14.7 19.2h5.4' } },
  ],
  // 달력 + 번개 — 오늘의 특급
  daily: [
    { tag: 'rect', attrs: { x: '4', y: '5.2', width: '16', height: '15.2', rx: '2' } },
    { tag: 'path', attrs: { d: 'M4 9.6h16M8.2 3.4v3.6M15.8 3.4v3.6' } },
    { tag: 'path', attrs: { d: 'M12.9 10.8l-2.9 4.2h2.6l-.5 3.2 3-4.5h-2.6z', ...SOLID } },
  ],
  // 소포 상자 — 과적 특급
  box: [
    { tag: 'path', attrs: { d: 'M4.2 8.2L12 4.2l7.8 4v7.6L12 19.8l-7.8-4z' } },
    { tag: 'path', attrs: { d: 'M4.2 8.2L12 12.2l7.8-4M12 12.2v7.6' } },
  ],
  // 종 — 긴급 발송
  alarm: [
    { tag: 'path', attrs: { d: 'M12 3.6a5.4 5.4 0 0 0-5.4 5.4v3.7L4.4 16.2h15.2l-2.2-3.5V9A5.4 5.4 0 0 0 12 3.6z' } },
    { tag: 'path', attrs: { d: 'M9.7 18.6a2.4 2.4 0 0 0 4.6 0' } },
  ],
  // 유리잔 — 유리 소포
  glass: [
    { tag: 'path', attrs: { d: 'M6.8 3.8h10.4l-1 6.2a4.2 4.2 0 0 1-8.4 0z' } },
    { tag: 'path', attrs: { d: 'M12 13.2v6.2M8.4 19.4h7.2' } },
  ],
  // 구불구불한 배달 노선 — 배달 방식
  route: [
    { tag: 'path', attrs: { d: 'M4.6 18.6c4.8 0 2.6-7.2 7.4-7.2s2.8 5.4 7.4 5.4' } },
    { tag: 'circle', attrs: { cx: '4.6', cy: '18.6', r: '1.5', ...SOLID } },
    { tag: 'circle', attrs: { cx: '19.4', cy: '16.8', r: '1.5', ...SOLID } },
  ],
};

/** 인라인 SVG 아이콘을 만든다. 장식이므로 aria-hidden — 뜻은 감싸는 요소의 aria-label/title 이 전한다. */
export function createMapIcon(name: MapIconName): SVGSVGElement {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'map-ico map-ico-' + name);
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.8');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  for (const part of ICONS[name]) {
    const el = document.createElementNS(NS, part.tag);
    for (const [k, v] of Object.entries(part.attrs)) el.setAttribute(k, v);
    svg.appendChild(el);
  }
  return svg;
}

/** 장식용 구분점 (·) — 글자가 아니라 CSS 점 */
export function createIconSep(): HTMLElement {
  const el = document.createElement('span');
  el.className = 'icon-sep';
  el.setAttribute('aria-hidden', 'true');
  return el;
}

/**
 * 전체 지도 일러스트(map-world.webp)에서 한 마을 주변을 잘라내는 <img>.
 * 타일 한 변 = WORLD_STAMP_SIZE_PCT% 지도 — 마을 좌표를 중심으로 그 정사각 영역을 보여준다.
 * % 단위만 써서 지도·아이콘 크기가 바뀌어도 비율이 유지된다.
 */
export function stageCropImg(stageIdx: number, cls = 'world-node-crop'): HTMLImageElement {
  const pos = WORLD_NODE_POS[stageIdx] ?? WORLD_NODE_POS[0];
  const S = WORLD_STAMP_SIZE_PCT;
  const img = document.createElement('img');
  img.className = cls;
  img.src = mapWorldUrl;
  img.alt = '';
  img.draggable = false;
  img.decoding = 'async';
  img.style.width = (100 / S) * 100 + '%';
  img.style.left = (-(pos.x - S / 2) / S) * 100 + '%';
  img.style.top = (-(pos.y - S / 2) / S) * 100 + '%';
  return img;
}

/** 작은 정사각 마을 아이콘 (일일 카드·하단 요약용) — 지도 일러스트 crop */
export function createStageStamp(stageIdx: number, sizePx = 30): HTMLElement {
  const box = document.createElement('span');
  box.className = 'atlas-crop stage-stamp-crop';
  box.style.setProperty('--crop', sizePx + 'px');
  box.setAttribute('aria-hidden', 'true');
  box.appendChild(stageCropImg(stageIdx, 'atlas-crop-img'));
  return box;
}

/**
 * 배달원 초상 — 아틀라스(atlas-v2.png) 기본 포즈의 위쪽 정사각(머리~가슴)을 잘라 보여준다.
 * 캔버스 없이 <img> 크롭이라 아틀라스 로드 상태와 무관하게 준비되면 바로 보인다.
 */
export function createCharPortrait(charIdx: number, sizePx = 30): HTMLElement {
  const box = document.createElement('span');
  box.className = 'atlas-crop char-portrait-crop';
  box.style.setProperty('--crop', sizePx + 'px');
  box.setAttribute('aria-hidden', 'true');
  const img = document.createElement('img');
  img.className = 'atlas-crop-img';
  img.src = ATLAS_V2_URL;
  img.alt = '';
  img.draggable = false;
  img.decoding = 'async';
  const rect = characterIdleFrameRect(charIdx);
  if (rect) {
    const side = Math.min(rect.w, rect.h);
    img.style.width = (ATLAS_V2_WIDTH / side) * 100 + '%';
    img.style.left = (-rect.x / side) * 100 + '%';
    img.style.top = (-rect.y / side) * 100 + '%';
  }
  box.appendChild(img);
  return box;
}

/** 일일 변형 규칙 아이콘 — 규칙 id 별로 뜻이 맞는 아이콘 */
export function dailyModifierIcon(id: string): MapIconName {
  switch (id) {
    case 'express_rush': return 'bolt';
    case 'heavy_mail': return 'box';
    case 'rapid_dispatch': return 'alarm';
    case 'glass_courier': return 'glass';
    default: return 'daily';
  }
}

/** 상단 기념 우표 표 — [우표 아이콘] 수 [소인 아이콘] 수 (화면 글자 없음, 뜻은 aria-label) */
export function renderStampsPill(el: HTMLElement, stamps: number, clears: number): void {
  const label = '기념 우표 ' + stamps + '개 · 클리어 ' + clears + '회';
  el.textContent = '';
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', label);
  el.title = label;
  const num = (n: number): HTMLElement => {
    const b = document.createElement('b');
    b.className = 'pill-num mono';
    b.textContent = String(n);
    return b;
  };
  el.append(createMapIcon('stamp'), num(stamps), createIconSep(), createMapIcon('postmark'), num(clears));
}

/**
 * 하단 선택 요약 — [배달원 초상] · [근무지 마을 우표] · [모드 아이콘 + 시간]
 * 전체 문구(배달원 · 근무지 · 모드)는 aria-label/title 로만 남긴다.
 */
export function renderRunSummary(el: HTMLElement, sel: MenuSelectionDetail): void {
  const label = sel.characterName + ' · ' + sel.stageName + (sel.modeName ? ' · ' + sel.modeName : '');
  el.textContent = '';
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', label);
  el.title = label;
  if (sel.characterIdx === undefined || sel.stageIdx === undefined) {
    // 인덱스가 아직 없으면 종전처럼 글자로 폴백
    el.removeAttribute('role');
    el.textContent = label;
    return;
  }
  const express = sel.express === true;
  const mode = document.createElement('span');
  mode.className = 'run-summary-mode';
  mode.setAttribute('aria-hidden', 'true');
  mode.appendChild(createMapIcon(express ? 'bolt' : 'clock'));
  const val = document.createElement('b');
  val.className = 'run-summary-num mono';
  val.textContent = express ? '5' : '15';
  mode.appendChild(val);
  el.classList.add('run-summary-icons');
  el.append(createCharPortrait(sel.characterIdx, 30), createIconSep(), createStageStamp(sel.stageIdx, 30), createIconSep(), mode);
}
