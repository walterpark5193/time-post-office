import atlasData from '../assets/skill-icons.json';
import skillIconsUrl from '../assets/skill-icons.png?url';

/**
 * [MODULE: src/ui/SkillIcons.ts]
 * 스킬 아이콘 아틀라스(skill-icons.png 512×512, 64px 셀 8열×8행) 조회·적용.
 * - 아이콘 id: 무기 id / 패시브 id / 'evo:<무기 id>' / 'heal' / 'rule_<배달원 id>'
 * - 'evo:<무기 id>' 프레임이 없는 신규 무기는 같은 id의 기본 프레임 + .evo 금테·소인 오버레이로 대체한다.
 * - 표시 크기는 CSS 변수 --icon-size 하나로 결정하고, 아틀라스 배율·좌표를 calc로 환산한다.
 *   (카드 48px, HUD 22px처럼 같은 셀을 여러 크기로 쓴다)
 */

interface SkillIconFrame { col: number; row: number }

interface SkillIconAtlas {
  image: string;
  cell: number;
  cols: number;
  rows: number;
  frames: Record<string, SkillIconFrame>;
}

const DATA = atlasData as SkillIconAtlas;

/** CSS(.skill-icon)가 아틀라스 배치를 알 수 있게 루트에 한 번만 심는다. */
document.documentElement.style.setProperty('--skill-atlas-cols', String(DATA.cols));
document.documentElement.style.setProperty('--skill-atlas-rows', String(DATA.rows));

export function hasSkillIcon(iconId: string | null | undefined): iconId is string {
  return !!iconId && Object.prototype.hasOwnProperty.call(DATA.frames, iconId);
}

/**
 * 'evo:<id>' 전용 프레임이 없어 기본 무기 프레임 + .evo 오버레이로 대체되는지.
 * (신규 무기 15종은 진화 아이콘을 새로 그리지 않고 금테·소인 오버레이를 쓴다)
 */
export function isEvoIconFallback(iconId: string | null | undefined): boolean {
  return !!iconId && iconId.startsWith('evo:')
    && !Object.prototype.hasOwnProperty.call(DATA.frames, iconId)
    && Object.prototype.hasOwnProperty.call(DATA.frames, iconId.slice(4));
}

/**
 * 엘리먼트에 아이콘을 적용한다. 프레임이 없으면 숨기고 false.
 * (아틀라스에 없는 아이콘이 와도 빈 네모가 보이지 않게)
 */
export function applySkillIcon(el: HTMLElement, iconId: string | null | undefined): boolean {
  el.classList.add('skill-icon');
  let frame = hasSkillIcon(iconId) ? DATA.frames[iconId] : undefined;
  let evoOverlay = false;
  if (!frame && isEvoIconFallback(iconId)) {
    frame = DATA.frames[(iconId as string).slice(4)];
    evoOverlay = true;
  }
  if (!frame) {
    el.classList.add('hidden');
    el.classList.remove('evo');
    el.removeAttribute('data-icon');
    el.style.removeProperty('--icon-col');
    el.style.removeProperty('--icon-row');
    return false;
  }
  el.classList.remove('hidden');
  el.classList.toggle('evo', evoOverlay);
  el.dataset.icon = iconId as string;
  el.style.setProperty('--icon-col', String(frame.col));
  el.style.setProperty('--icon-row', String(frame.row));
  return true;
}

/** 아틀라스 프레임 이름 목록 (검증·디버그용) */
export function skillIconIds(): string[] {
  return Object.keys(DATA.frames);
}

/** 스킬 아이콘 아틀라스 이미지 URL 및 셀 격자 정보 (도감의 <img> 크롭용) */
export const SKILL_ICONS_URL = skillIconsUrl;

export interface SkillIconFrameInfo {
  col: number;
  row: number;
  cols: number;
  rows: number;
}

/** 아이콘 id의 아틀라스 셀 좌표·격자 — 프레임이 없으면 null (evo:<id> 대체 프레임 포함) */
export function getSkillIconFrame(iconId: string | null | undefined): SkillIconFrameInfo | null {
  if (!iconId) return null;
  let frame = DATA.frames[iconId];
  if (!frame && isEvoIconFallback(iconId)) frame = DATA.frames[iconId.slice(4)];
  if (!frame) return null;
  return { col: frame.col, row: frame.row, cols: DATA.cols, rows: DATA.rows };
}
