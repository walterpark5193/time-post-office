import atlasData from '../assets/meta-icons.json';
import atlasUrl from '../assets/meta-icons.png';

/**
 * [MODULE: src/ui/MetaIcons.ts]
 * 영구 강화(메타 업그레이드) 아이콘 아틀라스(meta-icons.png 512×512, 128px 셀 4열×4행) 조회·생성.
 * - 키는 `game.meta.upgrades[].id` 12종(`attack`, `vitality`, `speed`, `magnet`, `haste`, `crit`,
 *   `armor`, `regen`, `area`, `exp`, `knockback`, `crit_damage`) + 전설 노드 3종
 *   (`legend_golden`, `legend_revive`, `legend_magnet` — PR #119)과 1:1.
 * - 표시 크기는 CSS 변수 --icon-size 하나로 결정한다 (카드 48px, 스킬 트리 44px, 모바일 40px).
 * - 아틀라스 전체를 <img> 로 얹고 래퍼(.meta-icon)가 해당 셀만 잘라 보여준다.
 *   → 아이콘이 실제로 로드됐는지 img.naturalWidth 로 확인할 수 있다.
 */

interface MetaIconFrame { col: number; row: number }

interface MetaIconAtlas {
  image: string;
  cell: number;
  cols: number;
  rows: number;
  frames: Record<string, MetaIconFrame>;
}

const DATA = atlasData as MetaIconAtlas;

/** CSS(.meta-icon-img)가 아틀라스 배치를 알 수 있게 루트에 한 번만 심는다. */
document.documentElement.style.setProperty('--meta-atlas-cols', String(DATA.cols));
document.documentElement.style.setProperty('--meta-atlas-rows', String(DATA.rows));

export function hasMetaIcon(iconId: string | null | undefined): iconId is string {
  return !!iconId && Object.prototype.hasOwnProperty.call(DATA.frames, iconId);
}

/** 아틀라스 프레임 이름 목록 (검증·디버그용) */
export function metaIconIds(): string[] {
  return Object.keys(DATA.frames);
}

/** 아틀라스 이미지 URL (라이브 검증·디버그용) */
export function metaAtlasUrl(): string {
  return atlasUrl;
}

/**
 * 영구 강화 카드용 아이콘 엘리먼트를 만든다. 프레임이 없으면 null.
 * 반환되는 래퍼(.meta-icon) 안의 <img class="meta-icon-img"> 가 아틀라스 전체를 들고 있고,
 * CSS 변수(--icon-col/--icon-row)로 해당 셀만 보이게 잘라 낸다.
 */
export function createMetaIcon(iconId: string | null | undefined): HTMLElement | null {
  if (!hasMetaIcon(iconId)) return null;
  const frame = DATA.frames[iconId];
  const wrap = document.createElement('span');
  wrap.className = 'meta-icon';
  wrap.dataset.icon = iconId;
  wrap.style.setProperty('--icon-col', String(frame.col));
  wrap.style.setProperty('--icon-row', String(frame.row));
  const img = document.createElement('img');
  img.className = 'meta-icon-img';
  img.src = atlasUrl;
  img.alt = '';
  img.draggable = false;
  img.decoding = 'async';
  img.width = DATA.cell * DATA.cols;
  img.height = DATA.cell * DATA.rows;
  wrap.appendChild(img);
  return wrap;
}
