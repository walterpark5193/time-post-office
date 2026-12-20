import atlasData from '../assets/skill-icons.json';
import skillIconsUrl from '../assets/skill-icons.png?url';

/**
 * [MODULE: src/ui/SkillIcons.ts]
 * 스킬 아이콘 아틀라스(skill-icons.png 512×512, 64px 셀 8열×8행) 조회·적용.
 * - 아이콘 id: 무기 id / 패시브 id / 'evo:<무기 id>' / 'heal' / 'rule_<배달원 id>'
 *   / 'fuse:<첫 무기 id>+<둘째 무기 id>' (합체 진화 아이콘)
 * - 'evo:<무기 id>' 프레임이 없는 신규 무기는 같은 id의 기본 프레임 + .evo 금테·소인 오버레이로 대체한다.
 * - 합체 'fuse:a+b' 는 신규 제작 없이 a 의 기본 프레임 + .evo 금테·소인 오버레이에
 *   b 의 아이콘을 작게 겹쳐(.fusion::before) 표시한다.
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

/** 아틀라스 전용 프레임이 아직 없는 확장 무기 id의 대체 아이콘 매핑 (아틀라스 미수정 유지) */
const FALLBACK_ICON_MAP: Record<string, string> = {
  return_ball: 'return_postcard',
  pneumatic_tube: 'hourglass',
  ink_censer: 'ink_puddle',
  auto_sorter: 'hologram_drone',
  paper_cutter: 'afterimage_blade',
  brass_weight: 'parcel_box',
  clock_spring: 'mailbox_key',
  postal_coin: 'stamp_bomb',
  // Wave 4
  telegraph_pole: 'telegraph',
  post_clock_hand: 'red_pen',
  wax_torch: 'wax_seal',
  parcel_cluster: 'airdrop_parcel',
  barcode_scanner: 'compass_needle',
  deadline_stamp: 'postmark_stamp',
  clock_pendulum: 'ink_whip',
  decoy_mailbox: 'registered_mine',
  // Wave 5
  letter_opener: 'return_postcard',
  chrono_orb: 'mailbox_key',
  dry_ice_parcel: 'registered_mine',
  carrier_pigeon: 'apprentice_postman',
  zip_laser: 'red_pen',
  weather_balloon: 'airdrop_parcel',
  sticky_stamp_trail: 'tape_roll',
  postcode_beacon: 'delivery_signpost',
};

function resolveBaseFrame(id: string): SkillIconFrame | undefined {
  if (Object.prototype.hasOwnProperty.call(DATA.frames, id)) return DATA.frames[id];
  const fb = FALLBACK_ICON_MAP[id];
  if (fb && Object.prototype.hasOwnProperty.call(DATA.frames, fb)) return DATA.frames[fb];
  return undefined;
}

/** CSS(.skill-icon)가 아틀라스 배치를 알 수 있게 루트에 한 번만 심는다. */
document.documentElement.style.setProperty('--skill-atlas-cols', String(DATA.cols));
document.documentElement.style.setProperty('--skill-atlas-rows', String(DATA.rows));

/** 합체 아이콘 id('fuse:<a>+<b>') 를 쪼갠다 — 형식이 아니면 null */
export function parseFusionIconId(iconId: string | null | undefined): { a: string; b: string } | null {
  if (!iconId || !iconId.startsWith('fuse:')) return null;
  const body = iconId.slice(5);
  const sep = body.indexOf('+');
  if (sep <= 0 || sep === body.length - 1) return null;
  return { a: body.slice(0, sep), b: body.slice(sep + 1) };
}

/** 합체 아이콘의 두 무기 id — 아틀라스에 두 프레임이 다 있을 때만 성공 */
export function fusionIconParts(iconId: string | null | undefined): [string, string] | null {
  const p = parseFusionIconId(iconId);
  if (!p) return null;
  if (!Object.prototype.hasOwnProperty.call(DATA.frames, p.a)) return null;
  if (!Object.prototype.hasOwnProperty.call(DATA.frames, p.b)) return null;
  return [p.a, p.b];
}

export function hasSkillIcon(iconId: string | null | undefined): iconId is string {
  if (!iconId) return false;
  if (resolveBaseFrame(iconId)) return true;
  if (isEvoIconFallback(iconId)) return true;
  return fusionIconParts(iconId) !== null;
}

/**
 * 'evo:<id>' 전용 프레임이 없어 기본 무기 프레임 + .evo 오버레이로 대체되는지.
 * (신규 무기들은 진화 아이콘을 새로 그리지 않고 금테·소인 오버레이를 쓴다)
 */
export function isEvoIconFallback(iconId: string | null | undefined): boolean {
  return !!iconId && iconId.startsWith('evo:')
    && !Object.prototype.hasOwnProperty.call(DATA.frames, iconId)
    && resolveBaseFrame(iconId.slice(4)) !== undefined;
}

/** 합체 아이콘('fuse:a+b')인지 — 기본 프레임 a + 금테·소인 + 작은 b 겹침으로 그린다 */
export function isFusionIcon(iconId: string | null | undefined): boolean {
  return fusionIconParts(iconId) !== null;
}

/**
 * 엘리먼트에 아이콘을 적용한다. 프레임이 없으면 숨기고 false.
 * (아틀라스에 없는 아이콘이 와도 빈 네모가 보이지 않게)
 */
export function applySkillIcon(el: HTMLElement, iconId: string | null | undefined): boolean {
  el.classList.add('skill-icon');
  let frame = iconId ? resolveBaseFrame(iconId) : undefined;
  let evoOverlay = false;
  let fusionParts: [string, string] | null = null;
  if (!frame && isEvoIconFallback(iconId)) {
    frame = resolveBaseFrame((iconId as string).slice(4));
    evoOverlay = true;
  }
  if (!frame) {
    fusionParts = fusionIconParts(iconId);
    if (fusionParts) {
      frame = DATA.frames[fusionParts[0]];
      evoOverlay = true;
    }
  }
  if (!frame) {
    el.classList.add('hidden');
    el.classList.remove('evo');
    el.classList.remove('fusion');
    el.removeAttribute('data-icon');
    el.style.removeProperty('--icon-col');
    el.style.removeProperty('--icon-row');
    el.style.removeProperty('--icon2-col');
    el.style.removeProperty('--icon2-row');
    return false;
  }
  el.classList.remove('hidden');
  el.classList.toggle('evo', evoOverlay);
  el.classList.toggle('fusion', fusionParts !== null);
  el.dataset.icon = iconId as string;
  el.style.setProperty('--icon-col', String(frame.col));
  el.style.setProperty('--icon-row', String(frame.row));
  if (fusionParts) {
    const second = DATA.frames[fusionParts[1]];
    el.style.setProperty('--icon2-col', String(second.col));
    el.style.setProperty('--icon2-row', String(second.row));
  } else {
    el.style.removeProperty('--icon2-col');
    el.style.removeProperty('--icon2-row');
  }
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
  let frame = resolveBaseFrame(iconId);
  if (!frame && isEvoIconFallback(iconId)) frame = resolveBaseFrame(iconId.slice(4));
  if (!frame) {
    const parts = fusionIconParts(iconId);
    if (parts) frame = DATA.frames[parts[0]];
  }
  if (!frame) return null;
  return { col: frame.col, row: frame.row, cols: DATA.cols, rows: DATA.rows };
}

/** 합체 아이콘의 작은 둘째 무기 프레임 좌표 (없으면 null) */
export function getFusionSecondaryFrame(iconId: string | null | undefined): SkillIconFrame | null {
  const parts = fusionIconParts(iconId);
  if (!parts) return null;
  return DATA.frames[parts[1]];
}
