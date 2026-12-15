import atlasData from '../assets/skill-icons.json';

/**
 * [MODULE: src/ui/SkillIcons.ts]
 * 스킬 아이콘 아틀라스(skill-icons.png 512×320, 64px 셀 8열×5행) 조회·적용.
 * - 아이콘 id: 무기 id / 패시브 id / 'evo:<무기 id>' / 'heal'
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
 * 엘리먼트에 아이콘을 적용한다. 프레임이 없으면 숨기고 false.
 * (아틀라스에 없는 아이콘이 와도 빈 네모가 보이지 않게)
 */
export function applySkillIcon(el: HTMLElement, iconId: string | null | undefined): boolean {
  el.classList.add('skill-icon');
  if (!hasSkillIcon(iconId)) {
    el.classList.add('hidden');
    el.removeAttribute('data-icon');
    el.style.removeProperty('--icon-col');
    el.style.removeProperty('--icon-row');
    return false;
  }
  const frame = DATA.frames[iconId];
  el.classList.remove('hidden');
  el.dataset.icon = iconId;
  el.style.setProperty('--icon-col', String(frame.col));
  el.style.setProperty('--icon-row', String(frame.row));
  return true;
}

/** 아틀라스 프레임 이름 목록 (검증·디버그용) */
export function skillIconIds(): string[] {
  return Object.keys(DATA.frames);
}
