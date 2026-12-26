import type {
  BossDef, CharacterDef, CharacterSkillDef, CharacterSkillSet, EngineConfig, EvolutionDef, FusionDef, MetaUpgradeDef, QuickModeConfig, SaveDiscovered, StageEnvDef, ViewportMetrics, WeaponDef
} from '../config/types';
import { SaveManager } from '../save/SaveManager';
import {
  AdController, computeBaseAward, doubleAwardBonus,
  AD_REVIVE_BULLET_CLEAR_RADIUS_PX, AD_REVIVE_ENEMY_KNOCK_RADIUS_PX, AD_REVIVE_ENEMY_KNOCK_DISTANCE_PX,
} from './AdController';
import { ShopController } from './ShopController';
import { initShopScreen, type ShopScreenHandle } from '../ui/ShopScreen';
import { AppStorage } from '../save/AppStorage';
import { logEvent } from '../analytics/Analytics';
import {
  getTodayDailyChallenge, loadDailyRecord, saveDailyRecord,
  DAILY_CLEAR_BONUS_STAMPS, type DailyChallengeInfo, type DailyModifierDef,
} from './DailyChallenge';
import {
  RunCheckpointStore, formatElapsed, RUN_CHECKPOINT_VERSION, RUN_MODE_NORMAL, MAX_RUN_RESUMES, type RunCheckpoint,
} from '../save/RunCheckpoint';
import { AudioUnlock } from '../audio/AudioUnlock';
import { SpatialGrid } from '../core/SpatialGrid';
import {
  DamageNumberPool, DestructiblePool, EnemyPool, FieldItemPool,
  HazardZonePool, ParticlePool, ProjectilePool, StampPool, PROJECTILE_HIT_LIST_MAX
} from '../ecs/Pools';
import { BitmapNumberAtlas } from '../render/BitmapNumberAtlas';
import { SPRITE_ID, SpriteAtlas } from '../render/SpriteAtlas';
import {
  ART_ID, ArtAtlas, ATLAS_V2_URL, ATLAS_V2_WIDTH, ATLAS_V2_HEIGHT, getAtlasFrameRect
} from '../render/ArtAtlas';
import { ART_POSE, PoseAnim } from '../render/PoseAnim';
import { ProjectileIconSheet } from '../render/ProjectileIcons';
import { FieldSpriteSheet } from '../render/FieldSprites';
import {
  FloorTileSheet, FLOOR_TILE_SIZE, FLOOR_LAYER_TUNING, FLOOR_TILE_ALPHA, FLOOR_GRID_ALPHA,
  FLOOR_VIGNETTE_COLOR, FLOOR_VIGNETTE_MAX_ALPHA,
} from '../render/FloorTiles';
import { ExpStampSheet, expStampKindForEnemy, expStampKindForExp } from '../render/ExpStampIcons';
import {
  EffectPool, EFFECT_BLADE, EFFECT_HOURGLASS, EFFECT_INK, EFFECT_STAMP, EFFECT_STEAM, EFFECT_BELL,
  drawInkZone, drawLaserBeam, drawLightningBeam, drawInkWhipBeam,
  drawTapeZone, drawWaxZone, drawTimeTrain, drawWave2Projectile, drawEnemyShot,
  ENEMY_SHOT_WAX, ENEMY_SHOT_STAMP, ENEMY_SHOT_PAPER, ENEMY_SHOT_EMBER, ENEMY_SHOT_THORN,
  ENEMY_SHOT_CANNON, ENEMY_SHOT_LASER
} from '../render/WeaponEffects';
import {
  FIELD_ITEM_MAGNET, FIELD_ITEM_HEAL, FIELD_ITEM_HOURGLASS, FIELD_ITEM_BOMB, drawFieldItem
} from '../render/FieldItems';
import { drawDeliveryPostbox, drawDeliveryZone } from '../render/DeliveryMission';
import { drawDestructible } from '../render/Destructibles';
import {
  drawAddresseeParcel, drawAddresseePostbox, drawAddresseeZone
} from '../render/AddresseeParcel';
import { drawDashAfterimages } from '../render/DashEffect';
import { drawRouteBurstOutline, drawRouteClosureHint, drawRouteTrail } from '../render/DeliveryRoute';
import {
  drawBellPulse, drawWindStreaks, drawWindDirection, drawSandstormFog
} from '../render/StageEnvFx';
import { JuiceFxPool } from '../render/JuiceFx';
import { ShuffleBag } from './ShuffleBag';
import { assignLevelUpRecipeColors, type RecipeColorResult } from './LevelUpRecipeColor';
import {
  allShownPinned, hasPinnedCard, isPinnableCardId, LEVELUP_PIN_PER_RUN, rerollPinnedChoices, togglePinnedSlotWithCharge,
} from './LevelUpPin';
import { InputManager } from '../input/InputManager';
import { PopupCardModal } from '../ui/PopupGuard';
import { applySkillIcon, getSkillIconFrame, getFusionSecondaryFrame, fusionIconParts, isEvoIconFallback, SKILL_ICONS_URL } from '../ui/SkillIcons';
import { createMetaIcon } from '../ui/MetaIcons';
import { axisIconForWeapon, createCodexBadgeIcon } from '../ui/axisIcons';
import { emitMenuSelection, MENU_BACK_EVENT, MENU_SCREEN_EVENT } from '../ui/menuSelection';
import type { MenuControllerHandle } from '../ui/MenuController';
import { closeScreen, isTossScreenAvailable, resolveBackAction, subscribeBackEvent, unsubscribeBackEvent, type BackAction, type BackRoutingState } from '../platform/screen';
import { renderJournal, isJournalTab, type JournalTab } from '../ui/DeliveryJournal';
import { shareCardImage } from '../ui/ShareCard';
import { onLocaleChange, t } from '../i18n';
import { WORLD_NODE_POS, ROUTE_EDGE_PAD, difficultyStars, routePathD, routeSegmentState, stageShortName, ROUTE_EDGE_ANGLE_OFFSET, ROUTE_SEGMENT_BEND, type RouteNodeBox } from '../ui/stageMapArt';
import { createCharPortrait, createIconSep, createMapIcon, createStageStamp, dailyModifierIcon, renderStampsPill, stageCropImg, type MapIconName } from '../ui/mapIcons';
import { buildTitleDispatchSummary, initTitleScreen, renderTitleDispatch, syncTitleScale } from '../ui/TitleScreen';
import mapWorldUrl from '../assets/map-world.webp?url';
import mapBannerHqUrl from '../assets/map-banner-hq.webp?url';
import mapBannerHanyangUrl from '../assets/map-banner-hanyang.webp?url';
import mapBannerWestUrl from '../assets/map-banner-west.webp?url';
import mapBannerHarborUrl from '../assets/map-banner-harbor.webp?url';
import mapBannerOrbitUrl from '../assets/map-banner-orbit.webp?url';

/** 세부 지도 배너 이미지 — 전체 지도 일러스트에서 근무지 주변을 잘라낸 풍경 */
const STAGE_BANNER_URL: Readonly<Record<string, string>> = {
  hq: mapBannerHqUrl,
  hanyang: mapBannerHanyangUrl,
  west: mapBannerWestUrl,
  harbor: mapBannerHarborUrl,
  orbit: mapBannerOrbitUrl,
};

/**
 * 배달원 선택 카드 「고유 특성」 줄의 스탯 아이콘 — MetaIcons 아틀라스 프레임 id.
 * 특성 수치에 맞는 아이콘: 민준 자석 범위=magnet, 한결 이동 속도=speed, 제시 치명타=crit,
 * 엘리자베스 최대 체력=vitality, 레코 공격력=attack, 노바 공격 쿨타임=haste.
 * 아틀라스에 없는 id 는 createMetaIcon 이 null 을 돌려줘 아이콘만 생략된다.
 */
const CHAR_TRAIT_META_ICON: Readonly<Record<string, string>> = {
  minjun: 'magnet',
  hangyeol: 'speed',
  jesse: 'crit',
  elizabeth: 'vitality',
  reco: 'attack',
  nova: 'haste',
};

import { appendHighlightedText, clearToast, showToast } from '../utils/uiHelpers';
import { STAGES, STAGE_STORAGE_KEY, STAGE_UNLOCK_STORAGE_KEY, SOUND_STORAGE_KEY, BGM_STORAGE_KEY, SFX_STORAGE_KEY, EFFECT_DIM_STORAGE_KEY, DAMAGE_NUMBER_STORAGE_KEY, SCREEN_SHAKE_STORAGE_KEY, JUICE_FX_STORAGE_KEY, type StageDef } from './Stages';
import {
  buildRecordView, commitClear, commitRun, findNewlyUnlocked, formatDuration, type AchievementDef,
} from './Journal';
import { LETTERS, nextIncompleteLetter, type LetterDef } from './Letters';
import { BOSS_LORE, CHARACTER_STORIES, WORLD_INTRO } from './Story';
import {
  createMasteryRunState, masteryForCharacter, masteryPerkForCharacter, type MasteryDef, type MasteryPerk,
  type MasteryRunState,
} from './Mastery';
import {
  SKILL_TREE, LEGEND_COST, LEGEND_MAX_LEVEL,
  LEGEND_GOLDEN_ID, LEGEND_REVIVE_ID, LEGEND_MAGNET_ID, LEGEND_FARSIGHT_ID, LEGEND_DASH_ID, LEGEND_SORTER_ID,
  GOLDEN_STAMP_CHANCE, GOLDEN_STAMP_MULT, REVIVE_HP_RATIO, REVIVE_IFRAME_SEC, ALL_SEEING_MAGNET_MULT,
  FARSIGHT_CRIT_CHANCE, FARSIGHT_CRIT_DMG, ENDLESS_DASH_CD_MUL, ENDLESS_DASH_INVULN_SEC,
  GRAND_SORTER_AREA_MUL, GRAND_SORTER_KB_MUL,
  SHARP_SCISSORS_SLOW_SEC, RED_MARK_RADIUS_PX, CRIT_BOOM_RADIUS_PX, SHOCK_ABSORB_SLOW_FACTOR, SHOCK_ABSORB_SLOW_SEC,
  skillNodeLockReason, legendLockReason, isSkillNodeRevealed, isLegendRevealed,
  isLegendId, legendDef, skillNodeSlot, branchNodeIds,
  type SkillBranchDef, type SkillNodeTier,
} from './SkillTree';

/**
 * [MODULE: src/game/GameScene.ts] 2단계 진화·보스·메타 (1단계 플레이 코어 위에 확장)
 * - 60Hz 고정 스텝, TypedArray SoA 풀, 128px 공간 해시 (Phase 0 엔진 재사용)
 * - PR #96: 시야 2배(viewport.logicalShortSide 1440)를 유지하면서 캐릭터·무기 사거리·자석 등
 *   월드 공간 수치를 720 시야 시절의 2배로 맞췄다 — 캔버스 논리 px 상수도 함께 2배다.
 * - PR #97: 시야 2배(1440)는 유지하고 월드 공간 수치를 720 시야 시절의 1.5배로 재조정했다.
 *   단, 적·보스(정예 포함)의 판정 반경·스프라이트 표시 크기는 PR #96의 2배로 더 키웠다.
 * - 핫패스(고정 스텝/렌더)에서 객체·배열·클로저 생성 없음.
 *   레벨업 카드 후보 구성 같은 비핫패스에서만 할당한다.
 * - 무기/패시브/적 수치는 전부 engine.json game 섹션 데이터 테이블.
 * - 진화: 무기 Lv.8 + 대응 패시브 Lv.1 이상 + 소포 상자(엘리트·보스 드롭).
 * - 보스: 3:30 분류기 골렘 / 7:00 반송왕 / 10:00 보관소 감시자(모든 맵 공통) + 13:00 맵별 전용 최종 보스 5종
 *   (본관 망각의 사서 · 조선 한양 통금 파발대감 · 서부 황야 황야 특급 기관장 · 대항해 항구 폭풍의 우편선장 · 미래 궤도 영원의 우체국장). 메타: 기념 우표·캐릭터 해금(SaveManager v3).
 * - 아트: atlas-v2 96프레임(캐릭터 6×4포즈·적 일반 26종(본관 10·한양 4·서부 4·항구 4·궤도 4)/엘리트 2종/보스 8종×2포즈) + 좌우 반전. 포즈 선택은
 *   렌더 계층 타이머(PoseAnim)만 사용하고 시뮬레이션 수치는 건드리지 않는다.
 *   로드 전에는 플레이스홀더 폴백.
 * - 스테이지 3종(본관/조선 한양/서부 황야): 배경 색감·바닥 패턴·BGM과 스폰되는 일반 적 구성이 맵별로 완전히 다르다
 *   (PR #114: 본관 10종/한양 4종/서부 4종 전용, spawnWeightMul 0인 적은 스폰 추첨에서 제외). 사운드는 WebAudio 절차 생성 + 음소거 토글.
 * - PR #115: 맵별 AI 일러스트 배경 타일 384px(bg-hq/bg-hanyang/bg-west.png, FloorTiles)을 createPattern으로 깔고
 *   격자선은 타일 위에 그린다. 이미지 로드 전·실패 시에만 기존 절차적 bakeFloorPattern() 192px 폴백.
 * - PR #169(안 3): 같은 골격 위에 일러스트 언더레이(bg-illust-*.webp · 맵별 불투명도) → 보강 타일 60% → 격자선 95%
 *   → 가장자리 비네트(중앙 45% 투명 → 모서리 10% #241a10) → 엣지 프레임(bg-edge-*.webp) 순서로 깐다.
 * - 배달 노선 그리기(engine.json game.deliveryRoute): 지나온 길이 6.5초 남고, 그 선이
 *   고리로 닫히면 고리 안쪽 적 전체에 소인 폭발. 이동 동선 자체가 공격이 된다.
 * - 범위 밖: 우체국 확장.
 */

/** 레벨업 보조 장비 「진화 재료」 한 건 — 인게임 보조 장비 도감 팝업에서 기본 무기 → 진화 무기 아이콘으로 보여 준다 */
interface EvoMat {
  baseIconId: string; evoIconId: string; name: string; evoName: string;
}

interface Choice {
  id: string; tag: string; axis?: string; axisIcon?: string; name: string; sub: string; iconId?: string;
  /** 레벨업 카드 조합식 색 묶음 번호(0..2) — 같은 승급·결합 조합식에 엮인 카드가 2장 이상 뜰 때만. 없으면 -1 */
  recipeGroup?: number;
}

/** 무기 하나로 진행할 수 있는 조합식 묶음 — 일시정지·상단 HUD·도감 드로어 공용 */
interface WeaponRecipeSet {
  /** 1:1 진화 정의 (없으면 null — 합체 전용 무기) */
  evo: EvolutionDef | null;
  /** 진화 보조 장비 패시브 인덱스 (-1 = 없음) */
  passiveIdx: number;
  /** 이 무기가 재료로 참여하는 합체 인덱스 전부 (+ 합체 전용 무기면 자신의 합체 레시피) */
  fusions: number[];
  /** true = 인게임(미보유 `?` 마스킹) · false = 도감(실제 아이콘·이름) */
  maskUnowned: boolean;
}

type CodexTab = 'weapons' | 'passives' | 'enemies' | 'characters' | 'letters';
const CODEX_ICON_CELL_PX = 34;
// 가시성 글로우/링 간소화 임계값 (실기기 FPS 확인 후 조정)
const STAMP_GLOW_FULL_MAX = 120;
const ENEMY_RING_FULL_MAX = 150;
const CODEX_ICON_SM_CELL_PX = 20;
const CODEX_ICON_XL_CELL_PX = 46;
const CODEX_ATLAS_BOX_PX = 64;
const CODEX_ATLAS_FIT_PX = 56;

const MAX_BEAMS = 32;
/** 파괴 오브젝트 타깃 코드 오프셋: code = -(id + 2). -1은 '목표 없음', 0 이상은 적 인덱스 */
const DESTRUCT_TARGET_OFFSET = 2;
/** 대시 버튼 원형 게이지 둘레 — index.html의 r=20 원(SVG) 기준 */
const DASH_RING_LENGTH = 2 * Math.PI * 20;
/** 스킬 버튼 쿨타임 링 둘레 — 대시 버튼과 같은 r=20 원 */
const SKILL_RING_LENGTH = 2 * Math.PI * 20;
/* ---- 캐릭터 액티브 스킬 (PR #128: 일반 스킬 6종 + 궁극기 6종 = 12종) ---- */
/** 스킬이 쏜 소포 투사체 표식 (weaponIdx 음수 = 무기 통계 미귀속 — 렌더 전용 구분) */
const SKILL_PROJ_PARCEL = -2;
/** 스킬이 쏜 드론 유도탄 표식 */
const SKILL_PROJ_DRONE = -3;
/** 지속형 스킬 오라 종류 */
const SKILL_AURA_NONE = 0;
const SKILL_AURA_INK = 1;
const SKILL_AURA_AFTERIMAGE = 2;
/** 빌드 HUD 접기 한도 — 접힌 상태에서 보여 줄 칩 수. 넘으면 「빌드 N ▼」 토글이 붙는다 */
const BUILD_HUD_VISIBLE_LIMIT = 12;
/** 승급 힌트 배지 상태 — ready(승급 가능!) · soon(승급 임박) · need(재료 필요) */
type EvoBadgeState = 'ready' | 'soon' | 'need';
/**
 * 승급 힌트 배지 기호 — 슬롯(36px) 안 모서리에 얹는 초소형 인장용.
 * 글자 알약(「승급 가능!」 등)은 슬롯 폭을 넘어 옆 슬롯을 덮어서 기호만 남겼다.
 * 뜻은 item.title · aria-label 이 전한다. ready·soon = 위 화살표 ↑, need = 자물쇠.
 */
function createEvoBadgeGlyph(state: EvoBadgeState): SVGSVGElement {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 12 12');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  const addPath = (d: string): void => {
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('d', d);
    svg.appendChild(p);
  };
  if (state === 'need') {
    const body = document.createElementNS(NS, 'rect');
    body.setAttribute('x', '2.5');
    body.setAttribute('y', '5.5');
    body.setAttribute('width', '7');
    body.setAttribute('height', '5');
    body.setAttribute('rx', '1');
    svg.appendChild(body);
    addPath('M4.2 5.5V4.2a1.8 1.8 0 0 1 3.6 0v1.3');
  } else {
    addPath('M6 10V2.4');
    addPath('M2.8 5.4 6 2.1l3.2 3.3');
  }
  return svg;
}
/** 보스 방향 표시기: 화면 밖 판정 여유(논리 px) · 거리 환산(논리 48px = 1m) */
const BOSS_INDICATOR_VIEW_MARGIN = 72;
const BOSS_INDICATOR_PX_PER_M = 48;
/* ---- 「이어서 배달」 체크포인트 저장 정책 (게임 수치가 아닌 저장 상수) ---- */
/** 15초 주기 자동 저장 간격(초) */
const CHECKPOINT_PERIOD_SEC = 15;
/** 이 시간 전에는 레벨 2 이상일 때만 저장한다 (0초대 무의미한 저장 방지) */
const CHECKPOINT_MIN_SEC = 15;
/** 복구 직후 무적 시간(초) — 저장 시점의 적 밀집 속에서 즉시 피격되는 것을 막는다 */
const CHECKPOINT_RESUME_INVULN_SEC = 3;
/** 체크포인트가 허용하는 최대 경과 시간(초) — 연장 근무를 넉넉히 포함한다 */
const CHECKPOINT_MAX_ELAPSED_SEC = 6 * 3600;
/* ---- 무기 확장 1차 8종 (orbit·boomerang·mine·summon·knockback·intercept·artillery·route-link) ---- */
/** 궤도체 회전 각속도(rad/s) — 반경은 화면 규칙대로 105px 고정(w.radius; 시야 2배 월드 기준) */
const ORBIT_ANGULAR_SPEED = 2.2;
/** 궤도체가 같은 적을 다시 때리기까지의 간격(초) */
const ORBIT_HIT_INTERVAL_SEC = 0.45;
/** 반송 엽서 최대 동시 수 · 투사체별 관통 히트 기록 상한 */
const MAX_BOOMERANGS = 24;
const BOOMERANG_HIT_MAX = 16;
/** 왕복 투사체가 플레이어에게 귀환 판정되는 거리(px) */
const BOOMERANG_RETURN_RADIUS_PX = 27;
/** 설치 지뢰 풀 크기 · 무장까지 걸리는 시간(초) · 접촉 판정 여유(px) */
const MAX_MINES = 16;
const MINE_ARM_SEC = 0.6;
const MINE_TRIGGER_PAD_PX = 12;
/** 항공 낙하 소포 동시 예약 상한 · 낙하 지연(초) · 화면 안 무작위 범위 비율 */
const MAX_ARTILLERY = 24;
const ARTILLERY_FALL_SEC = 0.55;
const ARTILLERY_VIEW_SPREAD = 0.8;
/** 소환 유닛이 플레이어를 도는 반경(px) */
const SUMMON_ORBIT_RADIUS_PX = 66;
/** 노선 고리 지속 피해 — 면적 비례 기준 면적(px²): 이 면적에서 피해 1배, 최대 1.5배 */
const ROUTE_LINK_AREA_UNIT_PX2 = 9000;
const ROUTE_LINK_MAX_AREA_FACTOR = 1.5;
/** 반송 도장 방패(intercept) — 이 반경(px) 안의 적 투사체만 지운다 */
const INTERCEPT_RANGE_PX = 480;
/* ---- 일반 몹 고유 기믹: 적대 탄환 종류(ProjectilePool.hostileKind) — 값은 WeaponEffects 와 공유 ---- */
const HOSTILE_SHOT_WAX = ENEMY_SHOT_WAX; // 봉인 왁스 정령의 끈적한 왁스 탄 — 피격 시 플레이어 둔화
const HOSTILE_SHOT_STAMP = ENEMY_SHOT_STAMP; // 연체 독촉장의 붉은 도장 탄 — 비행 중 부유 흔들림
const HOSTILE_SHOT_PAPER = ENEMY_SHOT_PAPER; // 문서 세단기 괴물 사망 시 종이 파편
const HOSTILE_SHOT_EMBER = ENEMY_SHOT_EMBER; // 봉수 불씨의 붉은 불씨 탄 — 비행 중 부유 흔들림
const HOSTILE_SHOT_THORN = ENEMY_SHOT_THORN; // 가시 선인장 소포 사망 시 가시 파편
const HOSTILE_SHOT_CANNON = ENEMY_SHOT_CANNON; // 항해 신호탄의 놋쇠 포탄 — 비행 중 부유 흔들림 (PR #116)
const HOSTILE_SHOT_LASER = ENEMY_SHOT_LASER; // 광고 드론의 보랏빛 신호 레이저 (PR #116)
/** 견습 집배원(summon) — 레벨 보너스(4·7레벨) 1당 공격 사거리 배율 (+25%: 480 → 600 → 720) */
const SUMMON_BONUS_RANGE_PER_LEVEL = 0.25;
/* ---- 무기 확장 2차 7종 (기존 행동 변형: chain·radial·trail·spread·homing·bomb·cart) ---- */
/** 2차 무기 분기 태그 — 무기 인덱스별 1회 계산해 핫패스 문자열 비교를 피한다 */
const WEAPON_TAG_NONE = 0;
const WEAPON_TAG_INK_WHIP = 1;
const WEAPON_TAG_BIKE_BELL = 2;
const WEAPON_TAG_TAPE_ROLL = 3;
const WEAPON_TAG_TYPEWRITER = 4;
const WEAPON_TAG_POSTBOX_MISSILE = 5;
const WEAPON_TAG_WAX_SEAL = 6;
const WEAPON_TAG_TIME_TRAIN = 7;
const WEAPON_TAG_INK_SEAL_ROUTE = 8;
/* ---- 합체 진화 4종 (무기+무기) ---- */
/** 「반송 우편함 요새」 궤도 열쇠 요격 판정 여유(px) — 열쇠 판정 반경(16) + 투사체 반지름 + 이 값 */
const ORBIT_INTERCEPT_PAD_PX = 12;
/** 「전국 집배망」 소환체가 배달 노선을 따라 순찰하는 속도(px/s) */
const MAIL_NET_PATROL_SPEED_PX = 210;
/** 「전국 집배망」 노선 위 판정 반폭(px) — 배달 노선 선에서 이 거리 안이면 노선 위 적 */
const MAIL_NET_ROUTE_HALF_WIDTH_PX = 39;
/** 우편 자전거 벨 3연타 등 예약 연속 타격 풀 크기 */
const MAX_VOLLEYS = 24;
/* ---- 무기 확장 3차(Wave 3) 8종 풀 크기·상수 (고정 TypedArray, 핫패스 무할당) ---- */
const MAX_BOUNCE = 24;
const MAX_VORTEX = 12;
const VORTEX_TICK_SEC = 0.35;
const VORTEX_PULL_SPEED_PX = 142.5;
const MAX_TURRETS = 12;
const TURRET_FIRE_INTERVAL_SEC = 0.72;
const MAX_SLASHES = 16;
const MAX_ARCS = 24;
const ARC_GRAVITY_PX = 1020;
const MAX_SPIRALS = 32;
const SPIRAL_ANGULAR_SPEED = 4.6;
const MAX_RICOCHETS = 24;
/* ---- 무기 확장 4차(Wave 4) 8종 풀 크기·상수 (고정 TypedArray, 핫패스 무할당) ---- */
const MAX_POLES = 10;
const POLE_TICK_SEC = 0.32;
const POLE_LINK_MAX_PX = 465;
const MAX_SWEEPS = 6;
const SWEEP_TICK_SEC = 0.14;
const SWEEP_HIT_INTERVAL_SEC = 0.42;
const MAX_CLUSTERS = 16;
const MAX_PENDULUMS = 6;
const PENDULUM_TICK_SEC = 0.14;
const PENDULUM_HIT_INTERVAL_SEC = 0.42;
const MAX_DECOYS = 6;
const DECOY_PULL_SPEED_PX = 123;
/** 야간 할증 모드 저장 키 및 배율 (일반·정예 적 체력 +40% · 이속 +15% · 스폰 +25% / 클리어·연장 근무 보상 우표 +60%) */
const NIGHT_SURCHARGE_KEY = 'time_post_office_night_surcharge_v1';
/** 체크포인트를 저장한 시점의 야간 할증 모드 고정값 — 체크포인트 v2 스키마(JSON)는 건드리지 않는 별도 키 */
const NIGHT_CHECKPOINT_KEY = 'time_post_office_checkpoint_night_v1';
const NIGHT_HP_MUL = 1.4;
const NIGHT_SPEED_MUL = 1.15;
const NIGHT_SPAWN_INTERVAL_MUL = 0.8;
const NIGHT_STAMP_MUL = 1.6;
/** 5분 퀵 모드 「특급 배달」 메뉴 선택 저장 키 — 'normal'(정규 15분) 또는 game.quickMode.id('express') */
const QUICK_MODE_STORAGE_KEY = 'time_post_office_mode_v1';
const QUICK_BUILD_STORAGE_KEY = 'time_post_office_quick_build_v1';
const QUICK_BUILD_DIRS: Record<string, readonly string[]> = {
  blast: ['bomb', 'artillery', 'cluster', 'wipe', 'mine', 'decoy'],
  chain: ['chain', 'homing', 'ricochet', 'tether', 'bounce', 'mark'],
  guard: ['orbit', 'trail', 'slowPulse', 'intercept', 'vortex', 'aura', 'knockback', 'pendulum'],
};
/** 보스 격파 슬로우모션 피니시 지속(초)·배율 및 연속 처치 콤보 유지 시간(초) */
const BOSS_SLOWMO_SEC = 0.45;
const BOSS_SLOWMO_SCALE = 0.22;
const KILL_STREAK_WINDOW_SEC = 4.0;
const KILL_STREAK_MILESTONES = [50, 100, 200, 300, 500, 1000];
/* ---- PR #122 타격 연출 6종 (설정 «타격 연출» 토글이 전부 끈다) ---- */
/** 찰나 히트스톱(프레임 정지) — 엘리트 막타·보스·폭탄·합체/진화 순간에만. 최소 쿨다운 0.4초로 연달아 끊기지 않게 */
const JUICE_HITSTOP_ELITE_SEC = 0.045;
const JUICE_HITSTOP_BOSS_SEC = 0.06;
const JUICE_HITSTOP_BOMB_SEC = 0.06;
const JUICE_HITSTOP_FUSION_SEC = 0.055;
const JUICE_HITSTOP_COOLDOWN_SEC = 0.4;
/** 미세 줌(펀치 줌) — 카메라 1.04배로 당겼다가 부드럽게 원복 */
const JUICE_ZOOM_AMT = 0.04;
const JUICE_ZOOM_DUR = 0.26;
/** 스쿼시 & 스트레치 지속(초)과 세기 */
const JUICE_SQUASH_DUR = 0.24;
const JUICE_SQUASH_PLAYER_AMP = 0.19;
const JUICE_SQUASH_ENEMY_AMP = 0.15;
/** 가장자리 비네트 — 이 체력 비율 이하에서 붉은 맥박 테두리 */
const JUICE_VIGNETTE_HP_RATIO = 0.3;
/** 소인 파동·종이 잔해를 남기는 특수 몹 id (고유 기믹 보유 9종 — 일반 몹 전체에는 남발하지 않는다) */
const JUICE_SPECIAL_ENEMY_IDS: readonly string[] = [
  'expired_stamp', 'runaway_cart', 'broken_hourglass', 'runaway_pabalma', 'steam_loco_mob',
  'compass_crab', 'tumble_mail', 'data_packet', 'chrono_glitch'
];
/** 봉인 왁스 도장 장판 — 초당 피해 = 착탄 피해 × 이 배율 (0.5초 틱마다 절반씩) */
const WAX_SEAL_ZONE_DPS_MUL = 0.35;
/** 시간 우편 열차(cart 변형) — 화면을 끝까지 건넌 뒤 반대편에서 다시 건너는 횟수 기본값 */
const TIME_TRAIN_DEFAULT_PASSES = 2;
/* ---- 배달원 고유 규칙 6종 태그 (핫패스 문자열 비교 제거용 정수 상수) ---- */
const RULE_NONE = 0;
const RULE_SPECIALIST = 1;
const RULE_DASH_INK = 2;
const RULE_LIGHT_LOADOUT = 3;
const RULE_THORNS = 4;
const RULE_ROUTE_MASTER = 5;
const RULE_OVERCLOCK_FEVER = 6;
/** 한결 고유 규칙(먹빛 보법) 대시 경로 잉크 자국 고정 풀 크기 */
const MAX_DASH_INKS = 16;

/**
 * 점이 다각형 안쪽인지 (광선 교차·짝홀 규칙). 정점은 xs·ys 앞 m개를 쓴다.
 * 배달 노선 소인 폭발의 '고리 안쪽 적' 판정에 쓴다 (자기 교차 고리도 같은 규칙).
 */
function pointInPolygon(px: number, py: number,
  xs: Float32Array, ys: Float32Array, m: number): boolean {
  let inside = false;
  for (let i = 0, j = m - 1; i < m; j = i++) {
    const yi = ys[i]; const yj = ys[j];
    if ((yi > py) !== (yj > py)) {
      const xi = xs[i]; const xj = xs[j];
      const crossX = xi + (py - yi) / (yj - yi) * (xj - xi);
      if (px < crossX) inside = !inside;
    }
  }
  return inside;
}

export class GameScene {
  private readonly cfg: EngineConfig;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly audio: AudioUnlock;
  private readonly atlas: SpriteAtlas;
  private readonly artAtlas: ArtAtlas;
  /** 포즈 선택 전용 타이머 (렌더 계층, 시뮬레이션·밸런스 값과 무관) */
  private readonly poses: PoseAnim;
  /** 적 렌더 전용 히스테리시스 상태 (반전·이동 판정 흔들림 방지, 시뮬레이션 무관) */
  private readonly enemyFaceLeft: Uint8Array;
  /** PR-A: 적 개체별 지그재그 위상 (스폰 시 RNG 배정) */
  private readonly enemyPhase: Float32Array;
  /** PR-A: 잉크 웅덩이 (피해 없음, 플레이어 감속만, 동시 상한 tuning) */
  private readonly inkX: Float32Array; private readonly inkY: Float32Array;
  private readonly inkTtl: Float32Array;
  /** 봉인 왁스 정령 탄 피격 둔화 — 남은 시간(초)과 감속 비율 (0이면 효과 없음) */
  private waxSlowTimer = 0;
  private waxSlowFactor = 0;
  private readonly enemyMoving: Uint8Array;
  private readonly numAtlas: BitmapNumberAtlas;
  /** 투사체형 무기의 캔버스 투사체를 스킬 아이콘으로 그리는 시트 (렌더 전용) */
  private readonly projIcons: ProjectileIconSheet;
  /** 필드 스프라이트(궤도 열쇠·등기 봉투 지뢰·견습 집배원) 시트 (렌더 전용) */
  private readonly fieldSprites: FieldSpriteSheet;
  /** 적이 떨어뜨리는 경험치 우표 아이콘 시트 (렌더 전용) */
  private readonly expStamps: ExpStampSheet;
  private readonly enemies: EnemyPool;
  private readonly projectiles: ProjectilePool;
  private readonly stamps: StampPool;
  private readonly particles: ParticlePool;
  private readonly dmgNums: DamageNumberPool;
  private readonly zones: HazardZonePool;
  private readonly enemyGrid: SpatialGrid;
  private readonly stampGrid: SpatialGrid;
  private readonly input: InputManager;
  private readonly cardPopup: PopupCardModal;
  readonly vp: ViewportMetrics;
  private readonly boundTick: (nowMs: number) => void;

  // 플레이어
  private px = 0; private py = 0;
  private hp = 0; private maxHp = 0;
  private iframe = 0;
  /** 전설 「회생 우표」 이번 판 사용 여부 — resetRun 에서 false, 발동 시 true (PR #119) */
  private reviveUsed = false;
  /** 앱인토스 광고 컨트롤러 (PR E — E10) — 보상형 부활·결과 2배, 전면, 배너 정책 */
  private readonly ad: AdController;
  /** 인앱결제 상점 흐름(PR F) — 웹·PC·라이브 아님 환경에서는 isSupported()=false 로 모든 기능이 no-op */
  private readonly shop: ShopController;
  /** 상점 화면 UI 핸들 — 상품 목록·결제 버튼(ShopScreen 이 DOM 을 그린다) */
  private shopScreen: ShopScreenHandle | null = null;
  /** 광고 부활 모달(#ad-revive-modal)이 열려 있는지 — 닫을 수 없는 팝업 · 시뮬레이션 정지 */
  private adReviveOfferOpen = false;
  /** 결과 화면 이번 판 기본 정산 우표(2배 대상 — 일일 첫 클리어 +50 · 업적 보상 제외) */
  private runBaseAward = 0;
  /** 결과 화면 문구 재생성용 — 표시 중인 총 우표(+2배 포함) · 연장 근무 정보 */
  private resultAwardTotal = 0;
  private resultWasOvertime = false;
  private resultOvertimeSec = 0;
  private faceX = 1; private faceY = 0;
  // 긴급 회피(대시) — engine.json game.dash. 쿨타임은 발동 순간부터 흐른다
  /** 남은 대시 지속 시간(초) · 남은 쿨타임(초) · 남은 무적 시간(초) */
  private dashSec = 0; private dashCd = 0; private dashInvuln = 0;
  /** 대시 방향 단위벡터 (발동 순간에 고정 — 지속 중 입력 방향 전환은 잠긴다) */
  private dashDirX = 1; private dashDirY = 0;
  /** 잔상 링 버퍼: 위치·남은 수명(초) — 크기는 engine.json afterimageCount */
  private readonly dashTrailX: Float32Array;
  private readonly dashTrailY: Float32Array;
  private readonly dashTrailTtl: Float32Array;
  private dashTrailIdx = 0; private dashTrailTimer = 0;
  /** 대시 버튼 HUD 캐시 키·원형 게이지 둘레 (r=20 SVG) */
  private dashHudKey = -1;
  // 캐릭터 액티브 스킬 (일반 Q + 궁극기 E) — engine.json game.characterSkills
  /** 현재 배달원의 스킬 세트 (resetRun·applyCheckpoint 에서 선택 캐릭터 기준으로 듬는다) */
  private skillSet: CharacterSkillSet | null = null;
  /** 남은 쿨타임(초) — 런 단위, 시작·복구 시 0(준비 상태) */
  private skillNormalCd = 0;
  private skillUltCd = 0;
  /** 스킬 버튼 HUD 캐시 키 */
  private skillNormalHudKey = -1;
  private skillUltHudKey = -1;
  /** 지속형 오라(농묵 소용돌이·무한 잔상) 남은 시간·틱 타이머·종류·회전각 */
  private skillAuraSec = 0;
  private skillAuraTickCd = 0;
  private skillAuraKind = SKILL_AURA_NONE;
  private skillAuraSpin = 0;
  /** 제시 궁극기 연속 사격 남은 시간·발사 타이머 */
  private skillRapidSec = 0;
  private skillRapidCd = 0;
  /** 노바 일반 스킬 드론 소환 남은 시간·발사 타이머·드론 각도 */
  private skillDroneSec = 0;
  private skillDroneCd = 0;
  private skillDroneAngle = 0;
  /** 노바 궁극기 오버클럭 남은 시간·무기 쿨타임 배율 */
  private skillOverclockSec = 0;
  private skillOverclockCdMul = 1;
  // 진행
  private gameTime = 0;
  private level = 1; private exp = 0; private kills = 0;
  private pendingLevels = 0;
  // 리롤 (P0-3): 런당 3회, 레벨업 카드 전용 — 저장값 무변경
  private rerollsLeft = 3;
  // 레벨업 제외(Banish)·건너뛰기(Skip) — engine.json game.levelUp. 판 단위 횟수
  /** 남은 제외 횟수 · 남은 건너뛰기 횟수 (resetRun 에서 재설정) */
  private banishLeft = 0; private skipLeft = 0;
  /** 이번 판 제외한 장비 id ('w:i' / 'p:i') — levelUpPool() 에서 영구 제외 */
  private readonly banishedIds: string[] = [];
  /** 현재 레벨업 팝업에 표시 중인 카드 — 제외 시 그 자리만 새 후보로 교체한다 */
  private readonly currentLevelUpChoices: Choice[] = [];
  /** 지금 뜬 카드의 조합식 색 묶음 — 카드 테두리(data-recipe-group)와 조합표 팝업 행이 같은 색을 쓴다 */
  private currentLevelUpRecipeColors: RecipeColorResult = { cardGroups: [], recipeGroups: {} };
  /** 현재 카드 팝업이 레벨업인지 (소포 상자 진화 선택에서는 리롤 버튼 숨김) */
  private levelUpPopupOpen = false;
  /** 레벨업 카드 고정(핀) — 슬롯 인덱스별 고정 여부. 새로 고정하면 판당 잠금 횟수 1 차감·해제는 차감 없음, 리롤 시 고정 슬롯 유지, 팝업이 닫히면 전부 해제 */
  private readonly pinnedLevelUpSlots = new Set<number>();
  /** 남은 레벨업 카드 잠금(고정) 횟수 — 판당 LEVELUP_PIN_PER_RUN(3)회, 새로 고정할 때만 1 차감 (resetRun 에서 재설정) */
  private pinsLeft = LEVELUP_PIN_PER_RUN;
  /** 레벨업 카드 탭 모드 — normal(선택) · pin(잠금 토글) · banish(제외) · 상호배타, 열기·리롤·닫기·전환 때 normal 로 초기화 */
  private levelUpCardMode: 'normal' | 'pin' | 'banish' = 'normal';
  /** 인게임 무기 도감 미니 팝업(#codex-quick-modal) 열림 — 레벨업 선택 상태는 그대로 둔다 */
  private quickCodexOpen = false;
  /** 레벨업 모달 상단 조합표 아이콘 → 조합표 미니 팝업(#levelup-recipe-modal) 열림 — 레벨업 선택 상태는 그대로 둔다 */
  private levelUpRecipeOpen = false;
  private started = false; private paused = true; private over = false;
  /** 메인 메뉴 상태 핸들 — 앱인토스 backEvent 라우팅이 화면·뒤로가기를 묻는다 (Engine 이 넘긴다) */
  private readonly menu: MenuControllerHandle | null;
  /** 디버그 패널 표시 의사 — 기본은 접힘. HUD '디버그' 버튼으로 열고 닫는다 */
  private debugPanelWanted = false;
  /** syncDebugPanel 이 마지막으로 적용한 표시 상태 — 매 프레임 불러도 DOM을 건드리지 않게 캐시 */
  private debugPanelShown = false;
  /** 디버그 UI(?debug=1) DOM을 만들었는지 — 매 프레임 동기화 호출 여부 판단 */
  private debugUiCreated = false;
  private accumulator = 0; private lastRafMs = 0;
  private spawnTimer = 0; private eliteTimer = 0; private eliteCount = 0;
  private rngState = 0x9e3779b9;
  private stageIdx = 0;
  /** 맵 선택 화면 단계 — world=전체 원형 지도(세부 단계 숨김), detail=세부 지도(모드 노선) */
  private stageMapView: 'world' | 'detail' = 'world';
  /** 전체 지도 노선 다시 그리기 감시 — 지도 크기(브레이크포인트·회전)가 바뀌면 원주 교차점을 다시 잰다 */
  private worldRouteObserver: ResizeObserver | null = null;
  /** 야간 할증 모드 활성 여부 (체크포인트 v2 무변경, localStorage 별도 키) */
  private nightSurcharge = false;
  /** 5분 퀵 모드 「특급 배달」 — 메뉴에서 고른 모드(저장값)와 이번 런에 적용된 모드 */
  private quickModeSelected = false;
  private runQuickMode = false;
  private quickFirstCardGuaranteed = false;
  /** 게임필: 레벨업 카드 셔플 백 — 가중치를 복사본으로 넣어 가뭄 방지 (런마다 초기화) */
  private readonly cardBag = new ShuffleBag();
  /** 게임필: 대시 입력 버퍼(초) — 쿨타임 직전에 누른 입력을 기억해 준비되는 순간 발동 */
  private dashBufferSec = 0;
  /** 게임필: 우표 연속 획득 스트릭 — 음정 상승·파티클 강도용 (연출 전용) */
  private stampStreak = 0; private stampStreakTimer = 0;
  private quickBuildDirSelected = '';
  private runQuickBuildDir = '';
  /** 지표: 이번 런 첫 진화 시각(초) — 없으면 -1 */
  private firstEvolutionSec = -1;
  /** 특급 배달 경험치 ×expMultiplier 의 소수 잔량 — 버리지 않고 다음 획득에 이월한다 */
  private quickExpCarry = 0;
  /** 일일 특급 배달(Daily Seed Challenge) 상태 — 핫패스 무할당 */
  private dailyInfo: DailyChallengeInfo;
  private dailyRunActive = false;
  private dailyMod: DailyModifierDef | null = null;
  /** 일일 런 로컬 오버라이드 — 일반 선택(save.selectedCharacter·stageIdx)을 덮어쓰지 않는다 */
  private dailyCharIdx = -1;
  private dailyStageIdx = -1;
  /** 런 시작 시각에 고정한 일일 날짜 키 — 자정을 넘겨도 종료 정산이 오늘 정보로 덮어쓰지 않게 */
  private dailyRunDateKey = '';
  private readonly unlockedStageIds = new Set<string>([STAGES[0].id]);
  /** 이번 런에서 해금한 스테이지 이름 — 종료 화면 표시에 쓴다 (런 시작 시 비운다) */
  private readonly runUnlockedStageNames: string[] = [];
  /** 다음 해금 도달 시각(초) — 고정 스텝마다 도는 해금 판정을 이 값으로 먼저 걸러 낸다 */
  private nextUnlockAtSec = Infinity;
  private floorPattern: CanvasPattern | null = null;
  private floorPatternStageIdx = -1;
  /** PR #115: 스테이지별 배경(바닥) 타일 시트 — 로드 전·실패 시 절차 패턴 폴백 */
  private readonly floorTileSheet = new FloorTileSheet();
  /** 스테이지 인덱스별 캐시한 배경 타일 CanvasPattern (이미지 로드 완료 후 1회 생성) */
  private readonly floorTilePatterns: (CanvasPattern | null)[] = [];
  /** 스테이지 인덱스별 배경 타일 한 변 크기(px) — 실제 이미지 naturalWidth */
  private readonly floorTileSizes: number[] = [];
  /** PR #169 안 3: 가장자리 비네트 그라디언트 캐시 — 논리 해상도(lw×lh)가 바뀔 때만 1회 재생성 */
  private floorVignette: CanvasGradient | null = null;
  private floorVignetteKey = '';
  // 빌드
  private readonly save: SaveManager;
  private readonly evolutionByWeapon: (EvolutionDef | null)[];
  /** 무기별 진화 보조 장비 패시브 인덱스 캐시 (-1 = 진화 없음) — 카드·후보 판정 공용 */
  private readonly evoPassiveIdx: Int16Array;
  /** 합체 정의 (무기 인덱스별 — 합체 무기에만 존재, 없으면 null) */
  private readonly fusionByWeapon: (FusionDef | null)[];
  /** 합체 무기 인덱스별 소모할 두 무기 인덱스 (합체 무기가 아니면 -1) */
  private readonly fusionPairA: Int16Array;
  private readonly fusionPairB: Int16Array;
  /** 합체 무기 인덱스 목록 (game.weapons 순서) */
  private readonly fusionIdxList: number[];
  /** 무기 슬롯 순서(획득 순) — 합체는 먼저 소모한 무기의 자리(첫 번째 슬롯)에 들어가고 나머지 한 자리는 비워진다 */
  private readonly weaponOrder: number[] = [];
  /** 「반송 우편함 요새」 궤도 열쇠 요격 쿨타임(초) — 무기 인덱스별 */
  private readonly orbitInterceptTimer: Float32Array;
  /** 「전국 집배망」 소환체의 현재 위치(월드) — fireWeapon·render 공용 계산 결과 */
  private summonUnitX = 0; private summonUnitY = 0; private summonUnitOnRoute = false;
  // 가시성 토글 (렌더 전용 — 시뮬레이션·밸런스·저장 형식 무변경)
  private effectDim = false;
  private damageNumbers = true;
  // 화면 흔들림(설정 + 효과) — 캔버스 카메라 오프셋에만 적용 (HUD·모달·시뮬레이션 무영향)
  private screenShake = true;
  private readonly prefersReducedMotion: boolean;
  /* ---- PR #122 타격 연출 6종 (설정 «타격 연출» 토글 · localStorage JUICE_FX_STORAGE_KEY) ---- */
  /** 타격 연출 토글 저장값 (기본 ON). prefers-reduced-motion 이면 ON 이어도 발동하지 않는다 */
  private juiceFx = true;
  /** 소인 파동·종이 잔해 풀 (고정 상한 8+48 — 후반 400마리에서도 늘지 않는다) */
  private readonly juiceFxPool = new JuiceFxPool();
  /** 히트스톱 잔여 시간(초) · 재발동 쿨다운(초) — tick()에서 실시간으로 흐른다 */
  private juiceHitstopSec = 0;
  private juiceHitstopCooldown = 0;
  /** 미세 줌 잔여 시간(초) · 전체 시간(초) · 당김 배율 */
  private juiceZoomSec = 0;
  private juiceZoomDur = JUICE_ZOOM_DUR;
  private juiceZoomAmt = JUICE_ZOOM_AMT;
  /** 스쿼시 & 스트레치 — 플레이어 잔여 시간(초)·세기 */
  private juicePlayerSquashSec = 0;
  private juicePlayerSquashAmp = JUICE_SQUASH_PLAYER_AMP;
  /** 스쿼시 & 스트레치 — 적 슬롯별 잔여 시간(초)·세기 (적 풀 크기, 생성자에서 할당) */
  private readonly juiceEnemySquashSec: Float32Array;
  private readonly juiceEnemySquashAmp: Float32Array;
  /** 가장자리 비네트 DOM 캐시 키(문자열이 바뀔 때만 배경을 다시 쓴다) */
  private juiceVignetteKey = '';
  private shakeAmp = 0; private shakeDur = 0; private shakeTimeLeft = 0;
  private critShakeCooldown = 0;
  /** 보스 격파 슬로우모션 피니시 · 연속 처치 콤보 마일스톤 (스칼라, 무할당) */
  private bossSlowMoSec = 0;
  /** 사서 처치 시 소포 상자·클리어 팝업을 피니시 슬로우모션 종료까지 미루는 플래그 */
  private bossFinishPopupsPending = false;
  private killStreak = 0;
  private killStreakTimer = 0;
  private lastStreakMilestone = 0;
  // 소포 상자 개봉 연출 모달 상태
  private chestRevealOpen = false;
  private chestRevealAction: 'none' | 'evolve' | 'choice' | 'fallback' = 'none';
  private chestRevealWeaponIdx = -1;
  private readonly pendingChestChoice: number[] = [];
  // 보스 방향 표시기 캐시 (매 프레임 갱신은 transform만, 문자열은 m가 바뀔 때만)
  private bossIndicatorShown = false;
  private bossIndicatorDefIdx = -1;
  private bossIndicatorMeters = -1;
  private bossIndicatorHalfW = 0;
  private bossIndicatorHalfH = 0;
  private bossIndicatorTopInset = 0;
  private readonly evolved: Uint8Array;
  /** 무기별 누적 피해량·첫 획득 시각(초) — 일시정지·결과 화면 딜량 리포트용 (핫패스는 숫자 누적만) */
  private readonly weaponDamage: number[];
  private readonly weaponFirstTimeSec: number[];
  /** 장판(잉크 웅덩이)별 발사 무기 인덱스 (-1=없음) — 장판 틱 피해를 해당 무기에 반영 */
  private readonly zoneWeaponIdx: Int8Array;
  private pendingChests = 0;
  private evolutionStampTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingClear = false; // 사서 처치: 상자 개봉 후 클리어
  private metaAwarded = false;
  private lastRunCleared = false;
  // 소포 상자 풀 (고정 배열)
  private readonly chestX: Float32Array;
  private readonly chestY: Float32Array;
  private readonly chestActive: Uint8Array;
  // 필드 드롭 아이템 4종 풀 (고정 TypedArray) — 대형 자석 우표·회복 소포·황금 모래시계·특급 소인 폭탄
  private readonly fieldItems: FieldItemPool;
  // 맵 파괴 오브젝트 (낡은 우체통·방치된 소포) — engine.json game.destructibles. 적 풀과 분리된 고정 풀
  private readonly destructibles: DestructiblePool;
  /** 다음 파괴 오브젝트 등장까지 남은 시간(초) — 진행 중에만 흐른다 */
  private destructSpawnTimer = 0;
  /** 이번 판 파괴 보상으로 이미 받은 기념 우표 수 (판당 상한 판정) */
  private destructStampsThisRun = 0;
  // 수취인 지정 소포 + 미배달 편지 조각 — engine.json game.addresseeParcel
  /** 바닥에 놓인 소포(줍기 전) 존재 여부 · 월드 좌표 */
  private parcelActive = false;
  private parcelX = 0; private parcelY = 0;
  /** 소포 이름표의 수취인 인덱스 (LETTERS 인덱스) */
  private parcelRecipientIdx = 0;
  /** 다음 소포 등장까지 남은 시간(초) — 소포가 바닥에 있거나 운반 중이면 멈춘다 */
  private parcelSpawnTimer = 0;
  /** 운반 중 여부 · 수취인 월드 좌표(줍는 순간 정해진다) */
  private parcelCarried = false;
  private parcelRecipientX = 0; private parcelRecipientY = 0;
  /** 운반 남은 시간(초) — 0이 되면 자동 반송 (carryTimeoutSec) */
  private parcelCarryTimer = 0;
  /** 이번 판 첫 운반 안내(열어보기 F/E·버튼) 표시 여부 */
  private parcelCarryHintShown = false;
  /** 이번 판 소포 배달로 이미 받은 기념 우표 수 (판당 상한 판정) */
  private parcelStampsThisRun = 0;
  /** 이번 판에 새로 완성한 미배달 편지 (결과 화면 표시용) */
  private runNewLetters: LetterDef[] = [];
  /** HUD 운반 칩 캐시 */
  private parcelChipShown = false;
  private parcelChipName = '';
  /** [열어보기] 버튼 표시 캐시 */
  private parcelOpenBtnShown = false;
  /** 열어보기 확인 모달 열림 여부 · 입력 잠금 타이머 */
  private parcelOpenOfferOpen = false;
  private parcelOpenUnlockTimer: ReturnType<typeof setTimeout> | null = null;
  /** 잠긴 배달원 해금 확인 모달에서 대기 중인 캐릭터 id (null = 닫힘) */
  private unlockConfirmCharId: string | null = null;
  /** 수취인 방향 표시기 캐시 (매 프레임 갱신은 transform만, 문자열은 m가 바뀔 때만) */
  private parcelIndicatorShown = false;
  private parcelIndicatorMeters = -1;
  private parcelIndicatorName = '';
  private parcelIndicatorHalfW = 0;
  private parcelIndicatorHalfH = 0;
  private parcelIndicatorTopInset = 0;
  private parcelIndicatorStackKey = '';
  private parcelIndicatorTx = NaN; private parcelIndicatorTy = NaN; private parcelIndicatorAngle = NaN;
  private parcelIndicatorLabelLen = -1;
  /** 화면 안 수취인 이름표 캐시 */
  private parcelTagShown = false;
  private parcelTagName = '';
  private parcelTagMeters = -1;
  private parcelTagHalfW = 0;
  private parcelTagHalfH = 0;
  private parcelTagMinY = 4;
  private parcelTagTx = NaN; private parcelTagTy = NaN;

  /* ---- 배달 노선 그리기 (지나온 길이 고리로 닫히면 소인 폭발) ---- */
  private readonly routeX: Float32Array;
  private readonly routeY: Float32Array;
  private readonly routeT: Float32Array;
  private routeCount = 0;
  private routeCd = 0;
  /** 판 누적 발동 횟수·누적 피해 (결과 화면·검증용 — endRun에서 지우지 않는다) */
  private routeBursts = 0;
  private routeDamage = 0;
  private routeBurstTtl = 0;
  private readonly routePolyX: Float32Array;
  private readonly routePolyY: Float32Array;
  private routePolyCount = 0;
  private routeHintShown = false;
  /** 황금 모래시계: 남은 시간 정지 시간(초) — >0이면 적 이동·공격·스폰·적 탄환이 모두 정지 */
  private timeStopSec = 0;
  /** 대형 자석 우표: 맵 전체 우표 강제 흡인 남은 시간(초) */
  private magnetAllSec = 0;
  /** 특급 소인 폭탄: 화면 플래시 잔여 시간(초) — 렌더 전용 */
  private bombFlashTtl = 0;
  /** 시간 정지 배너 DOM 텍스트 캐시 (바뀔 때만 갱신) */
  private timeStopUiText = '';
  /** 리사이즈·회전 뒤 시간 정지 배너 top을 다시 계산해야 하는지 */
  private timeStopBannerTopDirty = true;
  // 긴급 배달 미션 (돌발 목적지 퀘스트) — engine.json game.deliveryMission
  /** 활성 미션 여부 · 우체통 월드 좌표 · 남은 시간(초) */
  private deliveryActive = false;
  private deliveryX = 0; private deliveryY = 0;
  private deliveryRemainSec = 0;
  /** 다음 미션 발동 시각(초) — 미션 종료 뒤 intervalSec 만큼 뒤로 밀린다 */
  private deliveryNextAtSec = 0;
  /** 배너 남은 시간 캐시 (-1 = 숨김, 정수 초가 바뀔 때만 DOM 텍스트 갱신) */
  private deliveryBannerSec = -1;
  private deliveryBannerTopSet = false;
  private deliveryBannerWarn = false;
  private deliveryBannerShifted = false;
  // 근무지별 환경 기믹 (engine.json game.stageEnv.<stageId>)
  /** 현재 근무지의 기믹 정의 — 없으면 null (다른 스테이지 기믹은 동작하지 않는다) */
  private envDef: StageEnvDef | null = null;
  /** 발동 중 여부 · 다음 발동까지 남은 시간(초) · 발동 중 남은 지속 시간(초) */
  private envActive = false;
  private envTimer = 0;
  private envRemainSec = 0;
  /** 돌풍 방향 단위벡터·표시 화살표 — 발동 순간 고정 */
  private envDirX = 0; private envDirY = 0; private envDirLabel = '';
  /** 발동 중 효과 배율 (비활성 시 1) — 종료 시 원복 */
  private envEnemySpeedActive = 1;
  private envSpawnIntervalActive = 1;
  private envMagnetActive = 1;
  /** 돌풍 전용: 플레이어·투사체 밀림 속도(px/s) — 현재 근무지 기준으로 캐시 */
  private envWindPlayerPx = 0;
  private envWindProjectilePx = 0;
  /** 환경 기믹 배너 DOM 캐시 */
  private envBannerShown = false;
  private envBannerText = '';
  private envBannerBelowDelivery = false;
  private envBannerBelowTimestop = false;
  // 15분 클리어 후 연장 근무(엔드리스) — engine.json game.overtime
  /** 연장 근무 진행 중 여부 · 연장 근무 시작 시각(초) */
  private overtimeActive = false;
  private overtimeStartSec = 0;
  /** 현재 난이도 단계(0부터)와 단계별 곱연산 배율 */
  private overtimeStep = 0;
  private overtimeHpMul = 1;
  private overtimeSpeedMul = 1;
  private overtimeSpawnIntervalMul = 1;
  /** 다음 추가 엘리트 스폰까지 남은 시간(초) — 진행 중(시간 정지 아님)에만 흐른다 */
  private overtimeEliteTimer = 0;
  /** 연장 진입 때 1회 지급한 클리어 기념 우표(결과 화면 표시용) */
  private overtimeAwardStamps = 0;
  /** 선택 모달 열림 여부 · 모달을 띄운 클리어가 사서 처치(+50)인지 */
  private overtimeOfferOpen = false;
  private overtimeOfferLibrarian = false;
  /** 모달 입력 잠금 해제 타이머 */
  private overtimeUnlockTimer: ReturnType<typeof setTimeout> | null = null;
  /** 배달 방향 표시기 캐시 (매 프레임 갱신은 transform만, 문자열은 m가 바뀔 때만) */
  private deliveryIndicatorShown = false;
  private deliveryIndicatorTopDirty = false;
  private deliveryIndicatorMeters = -1;
  private deliveryIndicatorHalfW = 0;
  private deliveryIndicatorHalfH = 0;
  private deliveryIndicatorTopInset = 0;
  // 연속 처치 피버(러시 게이지) — engine.json game.fever
  /** 현재 게이지 (0 ~ maxGauge) */
  private feverGauge = 0;
  /** 피버 남은 지속 시간(초) — >0이면 발동 중 */
  private feverActiveSec = 0;
  /** 마지막 처치 뒤 감쇠 유예 남은 시간(초) */
  private feverDecayTimer = 0;
  /** 피버 HUD 캐시 키(숫자) — 텍스트·충전률이 바뀔 때만 DOM을 갱신한다 */
  private feverHudKey = -1;
  /** 피버 경험치 배율의 소수 잔량 — 프레임마다 반올림해 버리지 않고 다음 획득에 더한다 */
  private feverExpCarry = 0;
  // 스킬 트리 방사형 휠 UI 상태 (PR #121)
  /** 상세 카드에서 보고 있는 노드 id (구매 후에도 유지) */
  private selectedSkillId: string | null = null;
  /** 모바일 계열 선택 칩 — 현재 펼쳐 보는 계열 index */
  private wheelMobileBranchIdx = 0;
  // 보스 상태
  private bossEnemyId = -1; private bossDefIdx = -1; private bossMaxHp = 1;
  private readonly bossSpawned: Uint8Array;
  /** 보스별 처치 여부 — 복구 시 '처치한 보스만' 재소환에서 뺀다 (미처치 보스 건너뛰기 차단) */
  private readonly bossKilled: Uint8Array;
  private bossPatternTimer = 0; private bossPatternIdx = 0;
  private bossState = 0; // 0=추격 1=돌진 예고 2=돌진 3=소인 예고
  // PR-B 스폰 이벤트: 다음 이벤트 인덱스·예고 여부·총량 차감 부채
  private eventIdx = 0; private eventWarned = false; private spawnDebt = 0;
  private spawnSerial = 0;
  private bossStateTimer = 0;
  private bossDashVx = 0; private bossDashVy = 0;
  private bossAoeX = 0; private bossAoeY = 0;
  // PR-C 보스 페이즈: 0=100~70% 1=70~35% 2=35% 이하, 패턴 반복 카운터
  private bossPhase = 0; private bossRepeat = 0; private bossFanTimer = 0;
  private readonly weaponLevel: Uint8Array;
  private readonly weaponTimer: Float32Array;
  private readonly passiveLevel: Uint8Array;
  private cartDir = 1;
  // 파생 스탯 (패시브 변경 시에만 재계산)
  private dmgMul = 1; private speedMul = 1; private cdMul = 1;
  private critChance = 0; private armor = 0; private magnetRadius = 64;
  private regenPerSec = 0; private blockChance = 0;
  /** 무기 확장 1차 새 패시브 4종 파생 배율 — id 로 찾아 recomputeStats 에서 갱신 (기존 0~7 인덱스 코드 유지) */
  private areaPassiveMul = 1; private knockbackPassiveMul = 1;
  private expPassiveMul = 1; private critMul = 1.5;
  // 디버그
  private speedIdx = 0; private invincible = false;
  // 테스트 모드(?debug=1) 전용: 새로 스폰되는 적·보스의 HP를 1로 (일반 플레이에서는 항상 false)
  private debugEnemyHp1 = false;
  // 빔/번개 시각 효과 (고정 배열)
  private readonly beamX1 = new Float32Array(MAX_BEAMS);
  private readonly beamY1 = new Float32Array(MAX_BEAMS);
  private readonly beamX2 = new Float32Array(MAX_BEAMS);
  private readonly beamY2 = new Float32Array(MAX_BEAMS);
  private readonly beamTtl = new Float32Array(MAX_BEAMS);
  private readonly beamKind = new Uint8Array(MAX_BEAMS); // 0=레이저 1=번개 2=잉크 채찍
  /** 빔별 진화 여부 (진화 시 굵기·색) — 시각 전용 */
  private readonly beamEvolved = new Uint8Array(MAX_BEAMS);
  /** 빔별 지그재그 오프셋 (생성 시 1회 난수, 매 프레임 흔들리지 않도록 고정) — 시각 전용 */
  private readonly beamJitter = new Float32Array(MAX_BEAMS * 8);
  /** 비투사체 무기 이펙트 풀 (고정 64칸 TypedArray, 렌더 전용) */
  private readonly effects = new EffectPool();
  /** 장판(잉크 웅덩이)별 진화 여부 — 렌더 전용 */
  private readonly zoneEvolved: Uint8Array;
  private beamCursor = 0;
  private readonly chainVisited: Int16Array;
  /* ---- 무기 확장 1차 8종 파생 상태 (런 저장 없음 — resetRun 에서 비우고 복구 뒤 자동 재생성) ---- */
  /* ---- 무기 확장 3차(Wave 3) 8종 고정 풀 (GC 무할당) ---- */
  private readonly bounceActive: Uint8Array;
  private readonly bounceX: Float32Array; private readonly bounceY: Float32Array;
  private readonly bounceVx: Float32Array; private readonly bounceVy: Float32Array;
  private readonly bounceR: Float32Array; private readonly bounceTtl: Float32Array;
  private readonly bounceDmg: Float32Array; private readonly bounceKb: Float32Array;
  private readonly bounceLeft: Int16Array; private readonly bounceWeaponIdx: Int8Array;
  private readonly bounceEvolved: Uint8Array; private readonly bounceLastEnemy: Int16Array;
  private bounceCursor = 0;

  private readonly vortexActive: Uint8Array;
  private readonly vortexX: Float32Array; private readonly vortexY: Float32Array;
  private readonly vortexR: Float32Array; private readonly vortexTtl: Float32Array;
  private readonly vortexTotal: Float32Array; private readonly vortexDmg: Float32Array;
  private readonly vortexTickCd: Float32Array; private readonly vortexSlow: Float32Array;
  private readonly vortexSlowSec: Float32Array; private readonly vortexWeaponIdx: Int8Array;
  private readonly vortexEvolved: Uint8Array;
  private vortexCursor = 0;

  private readonly turretActive: Uint8Array;
  private readonly turretX: Float32Array; private readonly turretY: Float32Array;
  private readonly turretTtl: Float32Array; private readonly turretTotal: Float32Array;
  private readonly turretFireCd: Float32Array; private readonly turretFireInterval: Float32Array;
  private readonly turretRange: Float32Array; private readonly turretDmg: Float32Array;
  private readonly turretSpeed: Float32Array; private readonly turretKb: Float32Array;
  private readonly turretPierce: Int16Array; private readonly turretOrder: Float32Array;
  private readonly turretWeaponIdx: Int8Array; private readonly turretEvolved: Uint8Array;
  private turretSerial = 0;

  private readonly slashActive: Uint8Array;
  private readonly slashX: Float32Array; private readonly slashY: Float32Array;
  private readonly slashAngle: Float32Array; private readonly slashR: Float32Array;
  private readonly slashHalf: Float32Array; private readonly slashTtl: Float32Array;
  private readonly slashTotal: Float32Array; private readonly slashEvolved: Uint8Array;
  private slashCursor = 0;

  private readonly arcActive: Uint8Array;
  private readonly arcX: Float32Array; private readonly arcY: Float32Array;
  private readonly arcVx: Float32Array; private readonly arcVy: Float32Array;
  private readonly arcR: Float32Array; private readonly arcBlast: Float32Array;
  private readonly arcTtl: Float32Array; private readonly arcDmg: Float32Array;
  private readonly arcKb: Float32Array; private readonly arcPierce: Int16Array;
  private readonly arcWeaponIdx: Int8Array; private readonly arcEvolved: Uint8Array;
  private readonly arcLastEnemy: Int16Array;
  private arcCursor = 0;

  private readonly spiralActive: Uint8Array;
  private readonly spiralOx: Float32Array; private readonly spiralOy: Float32Array;
  private readonly spiralAngle: Float32Array; private readonly spiralDist: Float32Array;
  private readonly spiralAngSpd: Float32Array; private readonly spiralRadSpd: Float32Array;
  private readonly spiralR: Float32Array; private readonly spiralTtl: Float32Array;
  private readonly spiralDmg: Float32Array; private readonly spiralKb: Float32Array;
  private readonly spiralPierce: Int16Array; private readonly spiralWeaponIdx: Int8Array;
  private readonly spiralEvolved: Uint8Array; private readonly spiralLastEnemy: Int16Array;
  private spiralCursor = 0;

  private readonly ricoActive: Uint8Array;
  private readonly ricoX: Float32Array; private readonly ricoY: Float32Array;
  private readonly ricoVx: Float32Array; private readonly ricoVy: Float32Array;
  private readonly ricoSpeed: Float32Array; private readonly ricoR: Float32Array;
  private readonly ricoTtl: Float32Array; private readonly ricoDmg: Float32Array;
  private readonly ricoKb: Float32Array; private readonly ricoRange: Float32Array;
  private readonly ricoLeft: Int16Array; private readonly ricoWeaponIdx: Int8Array;
  private readonly ricoEvolved: Uint8Array; private readonly ricoLastEnemy: Int16Array;
  private ricoCursor = 0;

  /* ---- 무기 확장 4차(Wave 4) 8종 고정 풀 (GC 무할당) ---- */
  private readonly poleActive: Uint8Array;
  private readonly poleX: Float32Array; private readonly poleY: Float32Array;
  private readonly poleTtl: Float32Array; private readonly poleTotal: Float32Array;
  private readonly poleDmg: Float32Array; private readonly poleTickCd: Float32Array;
  private readonly poleOrder: Float32Array; private readonly poleWeaponIdx: Int8Array;
  private readonly poleEvolved: Uint8Array;
  private poleSerial = 0;

  private readonly sweepActive: Uint8Array;
  private readonly sweepAngle: Float32Array; private readonly sweepAngSpd: Float32Array;
  private readonly sweepLen: Float32Array; private readonly sweepTtl: Float32Array;
  private readonly sweepTotal: Float32Array; private readonly sweepTickCd: Float32Array;
  private readonly sweepDmg: Float32Array; private readonly sweepKb: Float32Array;
  private readonly sweepWeaponIdx: Int8Array; private readonly sweepEvolved: Uint8Array;
  private sweepCursor = 0;

  private readonly clusterActive: Uint8Array;
  private readonly clusterX: Float32Array; private readonly clusterY: Float32Array;
  private readonly clusterVx: Float32Array; private readonly clusterVy: Float32Array;
  private readonly clusterR: Float32Array; private readonly clusterBlast: Float32Array;
  private readonly clusterSubCount: Uint8Array; private readonly clusterTtl: Float32Array;
  private readonly clusterDmg: Float32Array; private readonly clusterKb: Float32Array;
  private readonly clusterWeaponIdx: Int8Array; private readonly clusterEvolved: Uint8Array;
  private clusterCursor = 0;

  private readonly enemyMarkTimer: Float32Array;
  /** 회전빔(sweep)·시계 추(pendulum) 적별 재타격 쿨타임(초) — orbit과 동일 패턴 */
  private readonly sweepHitCd: Float32Array;
  private readonly pendHitCd: Float32Array;

  private readonly pendActive: Uint8Array;
  private readonly pendBaseAngle: Float32Array; private readonly pendPhase: Float32Array;
  private readonly pendLen: Float32Array; private readonly pendHeadR: Float32Array;
  private readonly pendTtl: Float32Array; private readonly pendTotal: Float32Array;
  private readonly pendTickCd: Float32Array; private readonly pendDmg: Float32Array;
  private readonly pendKb: Float32Array; private readonly pendWeaponIdx: Int8Array;
  private readonly pendEvolved: Uint8Array;
  private pendCursor = 0;

  private readonly decoyActive: Uint8Array;
  private readonly decoyX: Float32Array; private readonly decoyY: Float32Array;
  private readonly decoyTtl: Float32Array; private readonly decoyTotal: Float32Array;
  private readonly decoyPullR: Float32Array; private readonly decoyBlastR: Float32Array;
  private readonly decoyDmg: Float32Array; private readonly decoyKb: Float32Array;
  private readonly decoyWeaponIdx: Int8Array; private readonly decoyEvolved: Uint8Array;
  private decoyCursor = 0;
  /** 궤도(orbit) 적별 재타격 쿨타임(초) — enemies 풀 인덱스 */
  private readonly orbitHitCd: Float32Array;
  /** 반송 엽서(boomerang) 왕복 투사체 풀 */
  private readonly boomActive: Uint8Array;
  private readonly boomX: Float32Array; private readonly boomY: Float32Array;
  private readonly boomVx: Float32Array; private readonly boomVy: Float32Array;
  private readonly boomTtl: Float32Array; private readonly boomOutLeft: Float32Array;
  private readonly boomSpeed: Float32Array; private readonly boomDamage: Float32Array;
  private readonly boomRadius: Float32Array; private readonly boomKnockback: Float32Array;
  /** 0 = 나가는 중 · 1 = 돌아오는 중 (돌아올 때 히트 기록을 비워 같은 적을 다시 때린다) */
  private readonly boomPhase: Uint8Array; private readonly boomWeaponIdx: Int8Array;
  private readonly boomEvolved: Uint8Array;
  private readonly boomHitIds: Int16Array; private readonly boomHitCount: Uint8Array;
  private boomCursor = 0;
  /** 등기 봉투 지뢰(mine) 설치 풀 */
  private readonly mineActive: Uint8Array;
  private readonly mineX: Float32Array; private readonly mineY: Float32Array;
  private readonly mineArm: Float32Array; private readonly mineAge: Float32Array;
  private readonly mineDamage: Float32Array; private readonly mineBlast: Float32Array;
  private readonly mineTrigger: Float32Array; private readonly mineKnockback: Float32Array;
  /** 설치 순서(단조 증가) — 가장 오래된 지뢰 교체용 (나이 0 동률에서도 순서를 가린다) */
  private readonly mineOrder: Float32Array; private mineSerial = 0;
  private readonly mineWeaponIdx: Int8Array; private readonly mineEvolved: Uint8Array;
  /** 항공 낙하 소포(artillery) 예약 풀 */
  private readonly artyActive: Uint8Array;
  private readonly artyX: Float32Array; private readonly artyY: Float32Array;
  private readonly artyTtl: Float32Array; private readonly artyTotal: Float32Array;
  private readonly artyDamage: Float32Array; private readonly artyRadius: Float32Array;
  private readonly artyKnockback: Float32Array; private readonly artyWeaponIdx: Int8Array;
  private readonly artyEvolved: Uint8Array;
  private artyCursor = 0;
  /** 노선 고리(route-link) 판정용 다각형 버퍼 — 소인 폭발 폴리곤과 분리 */
  private readonly linkPolyX: Float32Array;
  private readonly linkPolyY: Float32Array;
  private linkPolyCount = 0;
  /** 이번 틱에 노선 고리 지속 피해가 유효했는지 (렌더 점묘 표시용) */
  private linkLoopActive = false;
  /* ---- 무기 확장 2차 7종 파생 상태 (런 저장 없음 — resetRun 에서 clearWave1State 와 함께 비운다) ---- */
  /** 무기 인덱스별 2차 변형 태그 (WEAPON_TAG_*) */
  private readonly weaponTag: Uint8Array;
  /** 우편 자전거 벨 예약 연속 타격 풀 (player 중심 충격파를 interval 간격으로 left 회 반복) */
  private readonly volleyActive: Uint8Array;
  private readonly volleyLeft: Uint8Array;
  private readonly volleyTimer: Float32Array;
  private readonly volleyInterval: Float32Array;
  private readonly volleyRadius: Float32Array;
  private readonly volleyDamage: Float32Array;
  private readonly volleyKnockback: Float32Array;
  private readonly volleyWeaponIdx: Int8Array;
  private readonly volleyEvolved: Uint8Array;
  /** 소포 테이프 롤 — 적별 "테이프에 감긴 시간" 창(초). 0보다 크면 다음 타격에 고정 */
  private readonly tapeStick: Float32Array;
  /** 시간 우편 열차 — 투사체별 횡단 시작 x · 진행 방향 · 횡단 거리 · 남은 횡단 수 */
  private readonly cartStartX: Float32Array;
  private readonly cartDirX: Float32Array;
  private readonly cartTravel: Float32Array;
  private readonly cartPassLeft: Int8Array;
  /* ---- 배달원 고유 규칙 6종 런타임 상태 (고정 TypedArray + 스칼라, 핫패스 할당 없음) ---- */
  private activeRuleKind = RULE_NONE;
  private ruleMinjunGuarantee = 0;
  private ruleDashCdMul = 1;
  private ruleDashInkDur = 0;
  private ruleDashInkDmg = 0;
  private ruleDashInkRadius = 0;
  private ruleDashInkDrops = 0;
  private ruleJesseMaxWeapons = 0;
  private ruleJesseDmgPerWeapon = 0;
  private ruleJesseActiveBonus = 0;
  private ruleThornsWindowSec = 0;
  private ruleThornsReflectRatio = 0;
  private ruleThornsRadiusPx = 0;
  private ruleThornsTimer = 0;
  private ruleRecoDmgMul = 1;
  private ruleRecoLoopMul = 1;
  private ruleNovaDurBonusSec = 0;
  private ruleNovaExtraHaste = 0;
  private ruleHighlightTimer = 0;
  private ruleChipHudKind = -1;
  private ruleChipHudActive = 0;
  private ruleChipHudA = -1;
  private ruleChipHudB = -1;
  /** 한결 대시 경로 잉크 자국 고정 풀 + 적별 피격 쿨타임 */
  private readonly dashInkActive = new Uint8Array(MAX_DASH_INKS);
  private readonly dashInkX = new Float32Array(MAX_DASH_INKS);
  private readonly dashInkY = new Float32Array(MAX_DASH_INKS);
  private readonly dashInkTtl = new Float32Array(MAX_DASH_INKS);
  private readonly dashInkDur = new Float32Array(MAX_DASH_INKS);
  private readonly dashInkHitCd: Float32Array;
  private dashInkCursor = 0;
  private dashInkDropTimer = 0;
  private dashInkDropsLeft = 0;
  private dashInkAliveCount = 0;
  /** 무기별 제외 여부 캐시 (1=이번 판 제외됨) — HUD 칩 핫패스에서 문자열 결합 없이 조회 */
  private readonly weaponBanished: Uint8Array;
  /** 이번 판 고유 규칙 기여 통계 (resetRun 에서만 초기화, endRun 결과 화면까지 보존) */
  private ruleMinjunGuaranteeCount = 0;
  private ruleMinjunPickedCount = 0;
  private ruleHangyeolDashes = 0;
  private ruleHangyeolInkHits = 0;
  private ruleHangyeolInkDamage = 0;
  private ruleJesseBonusDamage = 0;
  private ruleElizabethReflectCount = 0;
  private ruleElizabethReflectDamage = 0;
  private ruleRecoBonusDamage = 0;
  private ruleNovaFeverCount = 0;
  private ruleNovaFeverSec = 0;
  private ruleNovaBonusSec = 0;
  private lastHudMs = 0;
  private hudCache = '';
  /** HUD 정적 DOM 노드 캐시 — 매 프레임 getElementById 반복을 없앤다(노드는 index.html 고정). */
  private readonly hudEls = new Map<string, HTMLElement>();
  private hudEl(id: string): HTMLElement | null {
    const cached = this.hudEls.get(id);
    if (cached && cached.isConnected) return cached;
    const el = document.getElementById(id);
    if (el) this.hudEls.set(id, el);
    else this.hudEls.delete(id);
    return el;
  }
  /** 빌드 HUD 스냅샷(무기 레벨·진화·패시브 레벨) — 바뀔 때만 DOM을 다시 만든다 */
  private buildHudSnapshot: Uint8Array | null = null;
  /** 빌드 HUD 펼침 상태 — 12개를 넘을 때만 토글이 나오고, 새 판·복구 때 접힘으로 돌아간다 */
  private buildHudOpen = false;
  /** 상단 HUD 무기 슬롯 탭으로 연 일시정지 — 이 무기의 조합표 드로어를 자동으로 펼친다 (1회 소비) */
  private pauseRecipeFocusWeapon: number | null = null;
  /** 방향 표시기 transform 캐시 — 정수 px·양자화 각도가 바뀔 때만 스타일을 쓴다 */
  private bossIndicatorTx = NaN; private bossIndicatorTy = NaN; private bossIndicatorAngle = NaN;
  private deliveryIndicatorTx = NaN; private deliveryIndicatorTy = NaN; private deliveryIndicatorAngle = NaN;
  /** 방향 표시기 라벨 길이 캐시 — 길이가 바뀔 때만 offsetWidth로 다시 측정한다 */
  private bossIndicatorLabelLen = -1;
  private deliveryIndicatorLabelLen = -1;
  /** 도감 화면에서 마지막으로 보고 있던 탭 (화면 진입 시마다 내용을 다시 그린다) */
  private codexTab: CodexTab = 'weapons';
  /** 무기 도감 하단 상세 시트 열림 여부 · 시트를 연 칸(닫을 때 포커스 복귀) */
  private codexWeaponSheetOpen = false;
  private codexWeaponSheetTrigger: HTMLElement | null = null;
  /** 도감 발견 조회용 메모리 Set — 이미 본 id를 O(1)로 검사한다(세이브 discovered와 같은 내용) */
  private readonly discoveredSets: Record<keyof SaveDiscovered, Set<string>> = {
    weapons: new Set(), evolutions: new Set(), passives: new Set(),
    enemies: new Set(), elites: new Set(), bosses: new Set(),
  };
  /** 배달 일지 화면에서 마지막으로 보고 있던 탭 */
  private journalTab: JournalTab = 'records';
  /** 이번 판의 배달 일지 기여분 — 런 종료 때 누적 기록에 한 번만 더한다 */
  private readonly journalRun = {
    survivalSec: 0, kills: 0, deliveries: 0, fieldItems: 0,
    fevers: 0, evolutions: 0, evolvedWeapons: 0,
  };
  /** 이번 판에 새로 해금한 업적 (결과 화면 표시용) */
  private readonly runNewAchievements: AchievementDef[] = [];
  /** 이번 판에 갱신한 신기록 문구 (결과 화면 표시용) */
  private runNewRecords: string[] = [];
  /** 1분 생존 업적을 한 번만 확인하기 위한 플래그 */
  private firstShiftChecked = false;
  /* ---- 「이어서 배달」 체크포인트 (메타 세이브와 키 분리 · src/save/RunCheckpoint.ts) ---- */
  private readonly checkpoint: RunCheckpointStore;
  /** 마지막 저장 시각(초) · 마지막으로 지나간 1분 경계 — 자동 저장 시점 판정용 */
  private checkpointAtSec = 0;
  private checkpointMinute = 0;
  /** 이번 판 지급 누계 — 체크포인트에 함께 저장한다 */
  private runStampsGained = 0;
  private letterFragmentsGained = 0;
  /** 이 런에 이미 쓴 복구 횟수(0~MAX_RUN_RESUMES) — 3번째 「이어서 배달」을 막는다 */
  private resumeCount = 0;
  /* ---- 숙련 의뢰 (src/game/Mastery.ts) — 1회 런 안의 행동 제약 판정 ---- */
  /** 이번 판 의뢰 판정 카운터 (런 시작·체크포인트 복구 때 맞춘다) */
  private masteryRun: MasteryRunState = createMasteryRunState();
  /** 의뢰 판정 주기(초) — 매 프레임이 아니라 0.5초마다 본다 */
  private masteryCheckTimer = 0;
  /** 이번 판에 새로 달성한 의뢰 (결과 화면 표시용) */
  private readonly runNewMastery: MasteryDef[] = [];

  constructor(cfg: EngineConfig, menu: MenuControllerHandle | null = null) {
    this.cfg = cfg;
    this.menu = menu;
    this.prefersReducedMotion = typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
    this.ctx = this.canvas.getContext('2d', { alpha: false }) as CanvasRenderingContext2D;
    this.audio = new AudioUnlock(cfg.audio);
    this.atlas = new SpriteAtlas(cfg);
    // engine.json artFrame 순서(캐릭터6·적26·엘리트2·보스4)가 ART_ID와 맞는지 ArtAtlas가 검증
    this.artAtlas = new ArtAtlas([
      ...cfg.game.characters.map((c) => c.artFrame),
      ...cfg.game.enemies.map((e) => e.artFrame),
      ...cfg.game.eliteArtFrames,
      ...cfg.game.bosses.map((b) => b.artFrame)
    ]);
    this.poses = new PoseAnim();
    this.numAtlas = new BitmapNumberAtlas(cfg.damageNumber, cfg.colors.outline, cfg.viewport.maxAtlasScale);
    const pol = cfg.pools.exhaustionPolicy;
    this.enemies = new EnemyPool(cfg.pools.enemies, pol.enemies);
    this.enemyFaceLeft = new Uint8Array(cfg.pools.enemies);
    this.enemyMoving = new Uint8Array(cfg.pools.enemies);
    this.enemyPhase = new Float32Array(cfg.pools.enemies);
    this.juiceEnemySquashSec = new Float32Array(cfg.pools.enemies);
    this.juiceEnemySquashAmp = new Float32Array(cfg.pools.enemies);
    this.inkX = new Float32Array(cfg.game.tuning.inkPuddleMaxActive);
    this.inkY = new Float32Array(cfg.game.tuning.inkPuddleMaxActive);
    this.inkTtl = new Float32Array(cfg.game.tuning.inkPuddleMaxActive);
    this.projectiles = new ProjectilePool(cfg.pools.projectiles, pol.projectiles);
    this.stamps = new StampPool(cfg.pools.stamps, pol.stamps);
    this.particles = new ParticlePool(cfg.pools.particles, pol.particles);
    this.dmgNums = new DamageNumberPool(cfg.pools.damageNumbers, cfg.damageNumber.riseSpeedY, cfg.damageNumber.lifeSec, pol.damageNumbers);
    this.zones = new HazardZonePool(cfg.pools.hazardZones, pol.hazardZones);
    this.zoneEvolved = new Uint8Array(cfg.pools.hazardZones);
    this.zoneWeaponIdx = new Int8Array(cfg.pools.hazardZones).fill(-1);
    this.enemyGrid = new SpatialGrid(cfg.pools.enemies, cfg.grid.cellShift, cfg.grid.tableSize);
    this.stampGrid = new SpatialGrid(cfg.pools.stamps, cfg.grid.cellShift, cfg.grid.tableSize);
    this.chainVisited = new Int16Array(cfg.game.tuning.maxChainTargets);
    // 무기 확장 1차 파생 풀 — 고정 TypedArray (런 저장 없음, resetRun 에서 비운다)
    this.orbitHitCd = new Float32Array(cfg.pools.enemies);
    this.boomActive = new Uint8Array(MAX_BOOMERANGS);
    this.boomX = new Float32Array(MAX_BOOMERANGS); this.boomY = new Float32Array(MAX_BOOMERANGS);
    this.boomVx = new Float32Array(MAX_BOOMERANGS); this.boomVy = new Float32Array(MAX_BOOMERANGS);
    this.boomTtl = new Float32Array(MAX_BOOMERANGS); this.boomOutLeft = new Float32Array(MAX_BOOMERANGS);
    this.boomSpeed = new Float32Array(MAX_BOOMERANGS); this.boomDamage = new Float32Array(MAX_BOOMERANGS);
    this.boomRadius = new Float32Array(MAX_BOOMERANGS); this.boomKnockback = new Float32Array(MAX_BOOMERANGS);
    this.boomPhase = new Uint8Array(MAX_BOOMERANGS); this.boomWeaponIdx = new Int8Array(MAX_BOOMERANGS).fill(-1);
    this.boomEvolved = new Uint8Array(MAX_BOOMERANGS);
    this.boomHitIds = new Int16Array(MAX_BOOMERANGS * BOOMERANG_HIT_MAX);
    this.boomHitCount = new Uint8Array(MAX_BOOMERANGS);
    this.mineActive = new Uint8Array(MAX_MINES);
    this.mineX = new Float32Array(MAX_MINES); this.mineY = new Float32Array(MAX_MINES);
    this.mineArm = new Float32Array(MAX_MINES); this.mineAge = new Float32Array(MAX_MINES);
    this.mineDamage = new Float32Array(MAX_MINES); this.mineBlast = new Float32Array(MAX_MINES);
    this.mineTrigger = new Float32Array(MAX_MINES); this.mineKnockback = new Float32Array(MAX_MINES);
    this.mineOrder = new Float32Array(MAX_MINES);
    this.mineWeaponIdx = new Int8Array(MAX_MINES).fill(-1); this.mineEvolved = new Uint8Array(MAX_MINES);
    this.artyActive = new Uint8Array(MAX_ARTILLERY);
    this.artyX = new Float32Array(MAX_ARTILLERY); this.artyY = new Float32Array(MAX_ARTILLERY);
    this.artyTtl = new Float32Array(MAX_ARTILLERY); this.artyTotal = new Float32Array(MAX_ARTILLERY);
    this.artyDamage = new Float32Array(MAX_ARTILLERY); this.artyRadius = new Float32Array(MAX_ARTILLERY);
    this.artyKnockback = new Float32Array(MAX_ARTILLERY); this.artyWeaponIdx = new Int8Array(MAX_ARTILLERY).fill(-1);
    this.artyEvolved = new Uint8Array(MAX_ARTILLERY);
    this.linkPolyX = new Float32Array(cfg.game.deliveryRoute.maxPoints + 2);
    this.linkPolyY = new Float32Array(cfg.game.deliveryRoute.maxPoints + 2);
    // 무기 확장 2차 파생 풀 — 고정 TypedArray (런 저장 없음, resetRun 에서 비운다)
    this.weaponTag = new Uint8Array(cfg.game.weapons.length);
    for (let i = 0; i < cfg.game.weapons.length; i++) {
      switch (cfg.game.weapons[i].id) {
        case 'ink_whip': this.weaponTag[i] = WEAPON_TAG_INK_WHIP; break;
        case 'bike_bell': this.weaponTag[i] = WEAPON_TAG_BIKE_BELL; break;
        case 'tape_roll': this.weaponTag[i] = WEAPON_TAG_TAPE_ROLL; break;
        case 'typewriter': this.weaponTag[i] = WEAPON_TAG_TYPEWRITER; break;
        case 'postbox_missile': this.weaponTag[i] = WEAPON_TAG_POSTBOX_MISSILE; break;
        case 'wax_seal': this.weaponTag[i] = WEAPON_TAG_WAX_SEAL; break;
        case 'time_train': this.weaponTag[i] = WEAPON_TAG_TIME_TRAIN; break;
        case 'ink_seal_route': this.weaponTag[i] = WEAPON_TAG_INK_SEAL_ROUTE; break;
        default: this.weaponTag[i] = WEAPON_TAG_NONE; break;
      }
    }
    this.volleyActive = new Uint8Array(MAX_VOLLEYS);
    this.volleyLeft = new Uint8Array(MAX_VOLLEYS);
    this.volleyTimer = new Float32Array(MAX_VOLLEYS);
    this.volleyInterval = new Float32Array(MAX_VOLLEYS);
    this.volleyRadius = new Float32Array(MAX_VOLLEYS);
    this.volleyDamage = new Float32Array(MAX_VOLLEYS);
    this.volleyKnockback = new Float32Array(MAX_VOLLEYS);
    this.volleyWeaponIdx = new Int8Array(MAX_VOLLEYS).fill(-1);
    this.volleyEvolved = new Uint8Array(MAX_VOLLEYS);
    // 무기 확장 3차(Wave 3) 8종 고정 TypedArray 풀 할당
    this.bounceActive = new Uint8Array(MAX_BOUNCE);
    this.bounceX = new Float32Array(MAX_BOUNCE); this.bounceY = new Float32Array(MAX_BOUNCE);
    this.bounceVx = new Float32Array(MAX_BOUNCE); this.bounceVy = new Float32Array(MAX_BOUNCE);
    this.bounceR = new Float32Array(MAX_BOUNCE); this.bounceTtl = new Float32Array(MAX_BOUNCE);
    this.bounceDmg = new Float32Array(MAX_BOUNCE); this.bounceKb = new Float32Array(MAX_BOUNCE);
    this.bounceLeft = new Int16Array(MAX_BOUNCE); this.bounceWeaponIdx = new Int8Array(MAX_BOUNCE).fill(-1);
    this.bounceEvolved = new Uint8Array(MAX_BOUNCE); this.bounceLastEnemy = new Int16Array(MAX_BOUNCE).fill(-1);

    this.vortexActive = new Uint8Array(MAX_VORTEX);
    this.vortexX = new Float32Array(MAX_VORTEX); this.vortexY = new Float32Array(MAX_VORTEX);
    this.vortexR = new Float32Array(MAX_VORTEX); this.vortexTtl = new Float32Array(MAX_VORTEX);
    this.vortexTotal = new Float32Array(MAX_VORTEX); this.vortexDmg = new Float32Array(MAX_VORTEX);
    this.vortexTickCd = new Float32Array(MAX_VORTEX); this.vortexSlow = new Float32Array(MAX_VORTEX);
    this.vortexSlowSec = new Float32Array(MAX_VORTEX); this.vortexWeaponIdx = new Int8Array(MAX_VORTEX).fill(-1);
    this.vortexEvolved = new Uint8Array(MAX_VORTEX);

    this.turretActive = new Uint8Array(MAX_TURRETS);
    this.turretX = new Float32Array(MAX_TURRETS); this.turretY = new Float32Array(MAX_TURRETS);
    this.turretTtl = new Float32Array(MAX_TURRETS); this.turretTotal = new Float32Array(MAX_TURRETS);
    this.turretFireCd = new Float32Array(MAX_TURRETS); this.turretFireInterval = new Float32Array(MAX_TURRETS);
    this.turretRange = new Float32Array(MAX_TURRETS); this.turretDmg = new Float32Array(MAX_TURRETS);
    this.turretSpeed = new Float32Array(MAX_TURRETS); this.turretKb = new Float32Array(MAX_TURRETS);
    this.turretPierce = new Int16Array(MAX_TURRETS); this.turretOrder = new Float32Array(MAX_TURRETS);
    this.turretWeaponIdx = new Int8Array(MAX_TURRETS).fill(-1); this.turretEvolved = new Uint8Array(MAX_TURRETS);

    this.slashActive = new Uint8Array(MAX_SLASHES);
    this.slashX = new Float32Array(MAX_SLASHES); this.slashY = new Float32Array(MAX_SLASHES);
    this.slashAngle = new Float32Array(MAX_SLASHES); this.slashR = new Float32Array(MAX_SLASHES);
    this.slashHalf = new Float32Array(MAX_SLASHES); this.slashTtl = new Float32Array(MAX_SLASHES);
    this.slashTotal = new Float32Array(MAX_SLASHES); this.slashEvolved = new Uint8Array(MAX_SLASHES);

    this.arcActive = new Uint8Array(MAX_ARCS);
    this.arcX = new Float32Array(MAX_ARCS); this.arcY = new Float32Array(MAX_ARCS);
    this.arcVx = new Float32Array(MAX_ARCS); this.arcVy = new Float32Array(MAX_ARCS);
    this.arcR = new Float32Array(MAX_ARCS); this.arcBlast = new Float32Array(MAX_ARCS);
    this.arcTtl = new Float32Array(MAX_ARCS); this.arcDmg = new Float32Array(MAX_ARCS);
    this.arcKb = new Float32Array(MAX_ARCS); this.arcPierce = new Int16Array(MAX_ARCS);
    this.arcWeaponIdx = new Int8Array(MAX_ARCS).fill(-1); this.arcEvolved = new Uint8Array(MAX_ARCS);
    this.arcLastEnemy = new Int16Array(MAX_ARCS).fill(-1);

    this.spiralActive = new Uint8Array(MAX_SPIRALS);
    this.spiralOx = new Float32Array(MAX_SPIRALS); this.spiralOy = new Float32Array(MAX_SPIRALS);
    this.spiralAngle = new Float32Array(MAX_SPIRALS); this.spiralDist = new Float32Array(MAX_SPIRALS);
    this.spiralAngSpd = new Float32Array(MAX_SPIRALS); this.spiralRadSpd = new Float32Array(MAX_SPIRALS);
    this.spiralR = new Float32Array(MAX_SPIRALS); this.spiralTtl = new Float32Array(MAX_SPIRALS);
    this.spiralDmg = new Float32Array(MAX_SPIRALS); this.spiralKb = new Float32Array(MAX_SPIRALS);
    this.spiralPierce = new Int16Array(MAX_SPIRALS); this.spiralWeaponIdx = new Int8Array(MAX_SPIRALS).fill(-1);
    this.spiralEvolved = new Uint8Array(MAX_SPIRALS); this.spiralLastEnemy = new Int16Array(MAX_SPIRALS).fill(-1);

    this.ricoActive = new Uint8Array(MAX_RICOCHETS);
    this.ricoX = new Float32Array(MAX_RICOCHETS); this.ricoY = new Float32Array(MAX_RICOCHETS);
    this.ricoVx = new Float32Array(MAX_RICOCHETS); this.ricoVy = new Float32Array(MAX_RICOCHETS);
    this.ricoSpeed = new Float32Array(MAX_RICOCHETS); this.ricoR = new Float32Array(MAX_RICOCHETS);
    this.ricoTtl = new Float32Array(MAX_RICOCHETS); this.ricoDmg = new Float32Array(MAX_RICOCHETS);
    this.ricoKb = new Float32Array(MAX_RICOCHETS); this.ricoRange = new Float32Array(MAX_RICOCHETS);
    this.ricoLeft = new Int16Array(MAX_RICOCHETS); this.ricoWeaponIdx = new Int8Array(MAX_RICOCHETS).fill(-1);
    this.ricoEvolved = new Uint8Array(MAX_RICOCHETS); this.ricoLastEnemy = new Int16Array(MAX_RICOCHETS).fill(-1);
    // 무기 확장 4차(Wave 4) 8종 고정 TypedArray 풀 할당
    this.poleActive = new Uint8Array(MAX_POLES);
    this.poleX = new Float32Array(MAX_POLES); this.poleY = new Float32Array(MAX_POLES);
    this.poleTtl = new Float32Array(MAX_POLES); this.poleTotal = new Float32Array(MAX_POLES);
    this.poleDmg = new Float32Array(MAX_POLES); this.poleTickCd = new Float32Array(MAX_POLES);
    this.poleOrder = new Float32Array(MAX_POLES); this.poleWeaponIdx = new Int8Array(MAX_POLES).fill(-1);
    this.poleEvolved = new Uint8Array(MAX_POLES);

    this.sweepActive = new Uint8Array(MAX_SWEEPS);
    this.sweepAngle = new Float32Array(MAX_SWEEPS); this.sweepAngSpd = new Float32Array(MAX_SWEEPS);
    this.sweepLen = new Float32Array(MAX_SWEEPS); this.sweepTtl = new Float32Array(MAX_SWEEPS);
    this.sweepTotal = new Float32Array(MAX_SWEEPS); this.sweepTickCd = new Float32Array(MAX_SWEEPS);
    this.sweepDmg = new Float32Array(MAX_SWEEPS); this.sweepKb = new Float32Array(MAX_SWEEPS);
    this.sweepWeaponIdx = new Int8Array(MAX_SWEEPS).fill(-1); this.sweepEvolved = new Uint8Array(MAX_SWEEPS);

    this.clusterActive = new Uint8Array(MAX_CLUSTERS);
    this.clusterX = new Float32Array(MAX_CLUSTERS); this.clusterY = new Float32Array(MAX_CLUSTERS);
    this.clusterVx = new Float32Array(MAX_CLUSTERS); this.clusterVy = new Float32Array(MAX_CLUSTERS);
    this.clusterR = new Float32Array(MAX_CLUSTERS); this.clusterBlast = new Float32Array(MAX_CLUSTERS);
    this.clusterSubCount = new Uint8Array(MAX_CLUSTERS); this.clusterTtl = new Float32Array(MAX_CLUSTERS);
    this.clusterDmg = new Float32Array(MAX_CLUSTERS); this.clusterKb = new Float32Array(MAX_CLUSTERS);
    this.clusterWeaponIdx = new Int8Array(MAX_CLUSTERS).fill(-1); this.clusterEvolved = new Uint8Array(MAX_CLUSTERS);

    this.enemyMarkTimer = new Float32Array(cfg.pools.enemies);
    this.sweepHitCd = new Float32Array(cfg.pools.enemies);
    this.pendHitCd = new Float32Array(cfg.pools.enemies);

    this.pendActive = new Uint8Array(MAX_PENDULUMS);
    this.pendBaseAngle = new Float32Array(MAX_PENDULUMS); this.pendPhase = new Float32Array(MAX_PENDULUMS);
    this.pendLen = new Float32Array(MAX_PENDULUMS); this.pendHeadR = new Float32Array(MAX_PENDULUMS);
    this.pendTtl = new Float32Array(MAX_PENDULUMS); this.pendTotal = new Float32Array(MAX_PENDULUMS);
    this.pendTickCd = new Float32Array(MAX_PENDULUMS); this.pendDmg = new Float32Array(MAX_PENDULUMS);
    this.pendKb = new Float32Array(MAX_PENDULUMS); this.pendWeaponIdx = new Int8Array(MAX_PENDULUMS).fill(-1);
    this.pendEvolved = new Uint8Array(MAX_PENDULUMS);

    this.decoyActive = new Uint8Array(MAX_DECOYS);
    this.decoyX = new Float32Array(MAX_DECOYS); this.decoyY = new Float32Array(MAX_DECOYS);
    this.decoyTtl = new Float32Array(MAX_DECOYS); this.decoyTotal = new Float32Array(MAX_DECOYS);
    this.decoyPullR = new Float32Array(MAX_DECOYS); this.decoyBlastR = new Float32Array(MAX_DECOYS);
    this.decoyDmg = new Float32Array(MAX_DECOYS); this.decoyKb = new Float32Array(MAX_DECOYS);
    this.decoyWeaponIdx = new Int8Array(MAX_DECOYS).fill(-1); this.decoyEvolved = new Uint8Array(MAX_DECOYS);
    this.tapeStick = new Float32Array(cfg.pools.enemies);
    this.dashInkHitCd = new Float32Array(cfg.pools.enemies);
    this.weaponBanished = new Uint8Array(cfg.game.weapons.length);
    this.cartStartX = new Float32Array(cfg.pools.projectiles);
    this.cartDirX = new Float32Array(cfg.pools.projectiles);
    this.cartTravel = new Float32Array(cfg.pools.projectiles);
    this.cartPassLeft = new Int8Array(cfg.pools.projectiles);
    this.save = new SaveManager(cfg.save, cfg.game.addresseeParcel.fragmentsPerLetter);
    const saveLoadRes = this.save.load();
    this.initDiscoveredSets();
    // 체크포인트 검증 규칙은 현재 설정의 유효 ID·상한에서 그대로 가져온다
    this.checkpoint = new RunCheckpointStore({
      characterIds: cfg.game.characters.map((c) => c.id),
      stageIds: STAGES.map((s) => s.id),
      weaponIds: cfg.game.weapons.map((w) => w.id),
      passiveIds: cfg.game.passives.map((p) => p.id),
      weaponMaxLevel: cfg.game.weaponMaxLevel,
      passiveMaxLevel: cfg.game.passiveMaxLevel,
      weaponSlots: cfg.game.weaponSlots,
      passiveSlots: cfg.game.passiveSlots,
      quickModeId: cfg.game.quickMode.id,
      quickWeaponSlots: cfg.game.quickMode.weaponSlots,
      quickRunDurationSec: cfg.game.quickMode.runDurationSec,
      banishPerRun: cfg.game.levelUp.banishPerRun,
      skipPerRun: cfg.game.levelUp.skipPerRun,
      bossCount: cfg.game.bosses.length,
      destructStampCapPerRun: cfg.game.destructibles.rewardStampCapPerRun,
      parcelStampCapPerRun: cfg.game.addresseeParcel.stampCapPerRun,
      maxElapsedSec: CHECKPOINT_MAX_ELAPSED_SEC,
    });
    // 앱인토스 광고 컨트롤러 (E10) — 웹은 브리지가 없어 모든 기능이 no-op 폴백(광고 UI 미표시)
    this.ad = new AdController(this.save, {
      bannerDom: {
        getSlot: () => document.getElementById('toss-banner-menu'),
        showSlot: () => document.getElementById('toss-banner-menu')?.classList.remove('hidden'),
        hideSlot: () => document.getElementById('toss-banner-menu')?.classList.add('hidden'),
      },
    });
    // 인앱결제 상점 컨트롤러(PR F) — 지급·환불 회수·미결 복구는 SaveManager 가 flush 성공 후에만 확정한다.
    // 보유 권한이 바뀌면 우표 pill·배너(광고 제거 패스)를 바로 다시 맞춘다.
    this.shop = new ShopController(this.save, {
      onChange: () => { this.syncStampsPill(); this.syncAdBanner(); },
    });
    try {
      const rawUnlocks = AppStorage.getItem(STAGE_UNLOCK_STORAGE_KEY);
      if (rawUnlocks) {
        const parsed: unknown = JSON.parse(rawUnlocks);
        if (Array.isArray(parsed)) {
          for (const id of parsed) {
            if (typeof id === 'string' && STAGES.some((s) => s.id === id)) {
              this.unlockedStageIds.add(id);
            }
          }
        }
      }
      const savedStage = STAGES.findIndex(
        (s) => s.id === AppStorage.getItem(STAGE_STORAGE_KEY));
      // 잠긴 스테이지가 저장돼 있으면 본관으로 되돌린다
      if (savedStage >= 0 && this.unlockedStageIds.has(STAGES[savedStage].id)) {
        this.stageIdx = savedStage;
      }
      // 배경 음악·효과음 분리 저장 — 새 키가 없으면 옛 통합 키('off')를 둘 다로 마이그레이션한다
      const legacySoundOff = AppStorage.getItem(SOUND_STORAGE_KEY) === 'off';
      const savedBgm = AppStorage.getItem(BGM_STORAGE_KEY);
      const savedSfx = AppStorage.getItem(SFX_STORAGE_KEY);
      this.audio.setBgmMuted(savedBgm !== null ? savedBgm === 'off' : legacySoundOff);
      this.audio.setSfxMuted(savedSfx !== null ? savedSfx === 'off' : legacySoundOff);
      this.effectDim = AppStorage.getItem(EFFECT_DIM_STORAGE_KEY) === 'dim';
      this.damageNumbers = AppStorage.getItem(DAMAGE_NUMBER_STORAGE_KEY) !== 'off';
      this.screenShake = AppStorage.getItem(SCREEN_SHAKE_STORAGE_KEY) !== 'off';
      this.juiceFx = AppStorage.getItem(JUICE_FX_STORAGE_KEY) !== 'off';
    } catch (_) {
      // localStorage 접근 불가 환경에서는 기본값(본관·소리 켜짐) 유지
    }
    this.evolutionByWeapon = cfg.game.weapons.map((w) =>
      cfg.game.evolutions.find((e) => e.weaponId === w.id) ?? null);
    this.evoPassiveIdx = new Int16Array(cfg.game.weapons.length);
    for (let i = 0; i < cfg.game.weapons.length; i++) {
      const evo = this.evolutionByWeapon[i];
      this.evoPassiveIdx[i] = evo
        ? cfg.game.passives.findIndex((pp) => pp.id === evo.passiveId) : -1;
    }
    this.evolved = new Uint8Array(cfg.game.weapons.length);
    // 합체 진화 4종 — 무기 인덱스별 합체 정의·소모 쌍 캐시 (수치는 전부 engine.json game.fusions)
    this.fusionByWeapon = cfg.game.weapons.map((w) =>
      cfg.game.fusions.find((f) => f.weaponId === w.id) ?? null);
    this.fusionPairA = new Int16Array(cfg.game.weapons.length).fill(-1);
    this.fusionPairB = new Int16Array(cfg.game.weapons.length).fill(-1);
    this.fusionIdxList = [];
    for (let i = 0; i < cfg.game.weapons.length; i++) {
      const f = this.fusionByWeapon[i];
      if (!f) continue;
      this.fusionPairA[i] = cfg.game.weapons.findIndex((w) => w.id === f.weaponA);
      this.fusionPairB[i] = cfg.game.weapons.findIndex((w) => w.id === f.weaponB);
      this.fusionIdxList.push(i);
    }
    this.orbitInterceptTimer = new Float32Array(cfg.game.weapons.length);
    this.projIcons = new ProjectileIconSheet(cfg.game.weapons.map((w) => w.id));
    this.fieldSprites = new FieldSpriteSheet();
    this.expStamps = new ExpStampSheet();
    this.chestX = new Float32Array(cfg.game.tuning.chestPoolSize);
    this.chestY = new Float32Array(cfg.game.tuning.chestPoolSize);
    this.chestActive = new Uint8Array(cfg.game.tuning.chestPoolSize);
    this.fieldItems = new FieldItemPool(cfg.pools.fieldItems, pol.fieldItems);
    this.destructibles = new DestructiblePool(cfg.pools.destructibles, pol.destructibles);
    this.dashTrailX = new Float32Array(cfg.game.dash.afterimageCount);
    this.dashTrailY = new Float32Array(cfg.game.dash.afterimageCount);
    this.dashTrailTtl = new Float32Array(cfg.game.dash.afterimageCount);
    // 배달 노선 궤적·폐합 판정용 다각형 버퍼 (마지막 점 + 현재 위치까지 담는다)
    this.routeX = new Float32Array(cfg.game.deliveryRoute.maxPoints);
    this.routeY = new Float32Array(cfg.game.deliveryRoute.maxPoints);
    this.routeT = new Float32Array(cfg.game.deliveryRoute.maxPoints);
    this.routePolyX = new Float32Array(cfg.game.deliveryRoute.maxPoints + 2);
    this.routePolyY = new Float32Array(cfg.game.deliveryRoute.maxPoints + 2);
    this.bossSpawned = new Uint8Array(cfg.game.bosses.length);
    this.bossKilled = new Uint8Array(cfg.game.bosses.length);
    this.weaponLevel = new Uint8Array(cfg.game.weapons.length);
    this.weaponTimer = new Float32Array(cfg.game.weapons.length);
    this.weaponDamage = new Array<number>(cfg.game.weapons.length).fill(0);
    this.weaponFirstTimeSec = new Array<number>(cfg.game.weapons.length).fill(-1);
    this.passiveLevel = new Uint8Array(cfg.game.passives.length);
    this.vp = {
      cssW: 1, cssH: 1, logicalW: cfg.viewport.logicalShortSide,
      logicalH: cfg.viewport.logicalShortSide, backingW: cfg.viewport.logicalShortSide,
      backingH: cfg.viewport.logicalShortSide, dpr: 1, scaleX: 1, scaleY: 1,
      isIntegerScale: true, isMobile: false
    };
    this.boundTick = this.tick.bind(this);
    this.input = new InputManager(this.canvas, cfg.input, () => this.vp, () => this.togglePause(),
      () => this.requestDash(), () => this.requestParcelOpen(), (slot) => this.requestSkill(slot));
    this.dailyInfo = this.todayDailyInfo();
    this.cardPopup = new PopupCardModal(cfg.ui.popupInputLockMs, (cardId) => this.applyChoice(cardId));
    // 잠금·제외 모드에서는 카드 탭을 선택 대신 모드 동작(고정 토글·제외)으로 가로챈다
    this.cardPopup.interceptCardTap = (cardId) => this.handleLevelUpModeCardTap(cardId);
    this.bindLifecycle();
    this.bindUi();
    try { this.nightSurcharge = AppStorage.getItem(NIGHT_SURCHARGE_KEY) === '1'; } catch { this.nightSurcharge = false; }
    try {
      this.quickModeSelected = AppStorage.getItem(QUICK_MODE_STORAGE_KEY) === cfg.game.quickMode.id;
      const savedDir = AppStorage.getItem(QUICK_BUILD_STORAGE_KEY) || '';
      this.quickBuildDirSelected = savedDir in QUICK_BUILD_DIRS ? savedDir : '';
    } catch { this.quickModeSelected = false; }
    this.syncQuickModeUi();
    this.syncMenuSelection();
    this.syncNightSurchargeUi();
    this.syncJuiceToggleUi();
    document.getElementById('btn-mode-normal')?.addEventListener('click', () => {
      if (this.quickModeSelected) this.setQuickModeSelected(false);
    });
    document.getElementById('btn-mode-express')?.addEventListener('click', () => {
      if (!this.quickModeSelected) this.setQuickModeSelected(true);
    });
    document.getElementById('btn-night-surcharge')?.addEventListener('click', () => {
      this.nightSurcharge = !this.nightSurcharge;
      try { AppStorage.setItem(NIGHT_SURCHARGE_KEY, this.nightSurcharge ? '1' : '0'); } catch { /* ignore */ }
      this.syncNightSurchargeUi();
    });
    this.resize();
    this.resetRun();
    // 세이브 로드 결과(손상 백업·미래 버전 잠금·마이그레이션·preload 지연)를 무음으로 버리지 않는다.
    if (saveLoadRes.message) showToast(saveLoadRes.message, 1);
    // 첫 실행 1회 AI 고지 (E13) — settings.aiNoticeSeen 이 true 면 다시 뜨지 않는다
    this.maybeShowAiNotice();
    // 인앱결제(IAP) 복구 — 미결 주문 지급·완료/환불 주문 대조는 메뉴 첫 화면이 뜬 뒤 한 번(PR F)
    this.scheduleIapRecovery();
    // 앱인토스 배너 (E10) — 메뉴 화면에서만 부착(웹·브리지 없음은 no-op, 슬롯 숨김 유지)
    this.syncAdBanner();
    if (!AppStorage.isPreloadComplete()) {
      void AppStorage.whenPreloaded().then(() => {
        // 늦게 도착한 실제 세이브 반영 — 메뉴 상태일 때만 다시 읽어 진행 중 런을 건드리지 않는다.
        if (this.started && !this.over) return;
        const res = this.save.load();
        this.initDiscoveredSets();
        this.syncMenuSelection();
        if (res.message) showToast(res.message, 1);
        this.maybeShowAiNotice();
      });
    }
  }

  /* ---------------- 초기화 / UI ---------------- */

  private nextRand(): number {
    if (this.rngState === 0) this.rngState = 0x9e3779b9; // xorshift 0 고정점 탈출
    let x = this.rngState;
    x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
    this.rngState = x >>> 0;
    return this.rngState / 4294967296;
  }

  /* ---------------- 도감 발견 (v8 discovered) ---------------- */

  /** 세이브의 도감 발견 목록을 메모리 Set에 채운다 (로드 직후 1회). */
  private initDiscoveredSets(): void {
    const d = this.save.data.discovered;
    for (const kind of Object.keys(this.discoveredSets) as (keyof SaveDiscovered)[]) {
      this.discoveredSets[kind].clear();
      for (const id of d[kind]) this.discoveredSets[kind].add(id);
    }
  }

  /** 도감 발견 여부 — 메모리 Set O(1) 조회. */
  private isDiscovered(kind: keyof SaveDiscovered, id: string): boolean {
    return this.discoveredSets[kind].has(id);
  }

  /**
   * 도감 발견 기록 — 새 항목일 때만 Set에 넣고 세이브에 묶어 저장을 예약한다.
   * 매 프레임 호출돼도 이미 본 항목은 Set 조회 한 번으로 끝난다(저장 예약 없음).
   */
  private markDiscovered(kind: keyof SaveDiscovered, id: string): void {
    if (!id) return;
    const set = this.discoveredSets[kind];
    if (set.has(id)) return;
    set.add(id);
    this.save.markDiscovered(kind, id);
  }

  /** 선택 배달원의 시작 무기를 발견 처리한다 (새 런 출격 시). */
  private markStartWeaponDiscovered(): void {
    const ch = this.cfg.game.characters[this.selectedCharacterIdx()];
    if (ch) this.markDiscovered('weapons', ch.startWeaponId);
  }

  private detectMobile(): boolean {
    const coarse = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
    const ipad = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
    return coarse || ipad || /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  }

  private resize(): void {
    const cssW = Math.max(1, window.innerWidth);
    const cssH = Math.max(1, window.innerHeight);
    const isMobile = this.detectMobile();
    const dpr = Math.min(window.devicePixelRatio || 1,
      isMobile ? this.cfg.viewport.maxDprMobile : this.cfg.viewport.maxDprDesktop);
    const short = this.cfg.viewport.logicalShortSide;
    let logicalW: number; let logicalH: number;
    if (cssW >= cssH) { logicalH = short; logicalW = Math.round(short * cssW / cssH); }
    else { logicalW = short; logicalH = Math.round(short * cssH / cssW); }
    const backingW = Math.max(1, Math.round(cssW * dpr));
    const backingH = Math.max(1, Math.round(cssH * dpr));
    this.canvas.width = backingW; this.canvas.height = backingH;
    this.canvas.style.width = cssW + 'px'; this.canvas.style.height = cssH + 'px';
    const vp = this.vp;
    vp.cssW = cssW; vp.cssH = cssH; vp.logicalW = logicalW; vp.logicalH = logicalH;
    vp.backingW = backingW; vp.backingH = backingH; vp.dpr = dpr;
    vp.scaleX = backingW / logicalW; vp.scaleY = backingH / logicalH;
    vp.isIntegerScale = Math.abs(vp.scaleX - Math.round(vp.scaleX)) < 0.001 &&
      Math.abs(vp.scaleY - Math.round(vp.scaleY)) < 0.001;
    vp.isMobile = isMobile;
    // 터치(모바일) 전용 UI — 대시·스킬 버튼은 PC에서도 보이고, 이 클래스는 키 캡 힌트·[열어보기] F 키 칩 등을 가린다
    document.body.classList.toggle('touch-ui', isMobile);
    // 회전·리사이즈 뒤에는 HUD 높이가 달라질 수 있어 배너 top·표시기 인셋을 다시 계산한다
    this.timeStopBannerTopDirty = true;
    this.deliveryBannerTopSet = false;
    // 스킬 트리 방사형 휠도 컨테이너 폭에 맞춰 좌표를 다시 계산한다 (화면이 열려 있을 때만)
    this.layoutSkillWheel();
    this.hideBossIndicator();
    this.hideDeliveryIndicator();
    this.hideParcelIndicator();
    this.hideParcelRecipientTag();
    const bake = Math.max(vp.scaleX, vp.scaleY);
    this.atlas.bake(bake); this.numAtlas.bake(bake);
    this.render();
  }

  private bindLifecycle(): void {
    window.addEventListener('resize', () => this.resize());
    window.addEventListener('orientationchange', () => {
      setTimeout(() => this.resize(), this.cfg.viewport.orientationResizeDelayMs);
    });
    // 앱인토스 Android 뒤로가기(backEvent) — 웹(브리지 없음)에서는 에러 없는 no-op(false)
    subscribeBackEvent(() => this.handleBackEvent());
    window.addEventListener('pagehide', () => {
      unsubscribeBackEvent();
      // 앱인토스 광고 — 표시 중 구독 정리·배너 제거 (E10)
      this.ad.dispose();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.started && !this.paused && !this.over && !this.adSuppressAutoPause()) {
        this.pauseGame('다른 화면으로 이동해 자동으로 일시정지되었습니다.');
      }
    });
    window.addEventListener('blur', () => {
      if (this.started && !this.paused && !this.over && !this.adSuppressAutoPause()) {
        this.pauseGame('다른 창으로 이동해 자동으로 일시정지되었습니다.');
      }
    });
  }

  /** 광고(부활 모달·전체 화면 광고) 중에는 자동 일시정지를 끈다 — 광고 오버레이로 인한 blur/visibilitychange 대비 */
  private adSuppressAutoPause(): boolean {
    return this.adReviveOfferOpen || this.ad.isShowing();
  }

  private stage(): StageDef {
    // 일일 런 중에는 런 로컬 오버라이드(해금된 후보 중 뽑은 근무지)를 쓴다 — 일반 선택 stageIdx 는 그대로
    if (this.dailyRunActive && this.dailyStageIdx >= 0) {
      return STAGES[this.dailyStageIdx] ?? STAGES[0];
    }
    return STAGES[this.stageIdx] ?? STAGES[0];
  }

  /** 현재 런이 실제로 진행 중인 근무지 인덱스 (일일 오버라이드 포함) */
  private activeStageIdx(): number {
    return this.dailyRunActive && this.dailyStageIdx >= 0 ? this.dailyStageIdx : this.stageIdx;
  }

  private startStageBgm(): void {
    const stage = this.stage();
    this.audio.setBossMode(this.bossEnemyId >= 0);
    this.audio.setFeverLayer(this.feverActiveSec > 0);
    this.audio.startBgm(stage.bgmRootHz, stage.bgmScale, this.runQuickMode ? 1.18 : 1);
  }

  /** 배경 음악·효과음이 둘 다 꺼졌는지 — 소리 잠금 실패 안내·재시도를 건너뛸지 판단한다. */
  private audioFullyMuted(): boolean {
    return this.audio.bgmMuted && this.audio.sfxMuted;
  }

  private isStageUnlocked(idx: number): boolean {
    const stage = STAGES[idx];
    return stage !== undefined && this.unlockedStageIds.has(stage.id);
  }

  private persistStageUnlocks(): void {
    try {
      AppStorage.setItem(
        STAGE_UNLOCK_STORAGE_KEY, JSON.stringify([...this.unlockedStageIds]));
    } catch (_) { /* 저장 불가 환경 무시 */ }
  }

  /**
   * A안 해금 판정: 현재 스테이지에서 도달 시간을 채우면 다음 스테이지를 연다.
   * 런 중(고정 스텝)에는 announce=true로 호출해 도달 즉시 해금·저장·토스트로 알린다.
   * 해금한 이름은 runUnlockedStageNames에도 남겨 endRun 종료 화면 표시에 쓴다
   * (이미 열린 스테이지는 여기서 다시 열지 않으므로 중복 토스트가 없다).
   */
  private checkStageUnlock(announce = false): string | null {
    const cur = this.stage();
    for (const stage of STAGES) {
      if (stage.unlockAfterStageId !== cur.id) continue;
      if (this.unlockedStageIds.has(stage.id)) continue;
      if (this.gameTime < stage.unlockReachSec) continue;
      this.unlockedStageIds.add(stage.id);
      this.persistStageUnlocks();
      this.runUnlockedStageNames.push(stage.name);
      return stage.name;
    }
    return null;
  }

  /**
   * 다음 해금 도달 시각(초) — 이번 런에서 열릴 수 있는 후속 스테이지가 없으면 Infinity.
   * resetRun에서 한 번만 계산해 고정 스텝 핫패스가 매 스텝 목록을 돌지 않게 한다.
   */
  private nextUnlockReachSec(): number {
    const cur = this.stage();
    let next = Infinity;
    for (const stage of STAGES) {
      if (stage.unlockAfterStageId !== cur.id) continue;
      if (this.unlockedStageIds.has(stage.id)) continue;
      if (stage.unlockReachSec < next) next = stage.unlockReachSec;
    }
    return next;
  }

  /** 스테이지 해금 조건 문구 (카드·결과 화면 공용) */
  private stageUnlockText(stage: StageDef): string {
    const prev = STAGES.find((s) => s.id === stage.unlockAfterStageId);
    return (prev ? prev.name : '') + '에서 '
      + Math.round(stage.unlockReachSec / 60) + '분 도달 시 해금';
  }

  /**
   * 맵 선택 2단계 렌더 — 전체 지도(world) ↔ 세부 지도(detail).
   * world: 생성 일러스트 지역 지도(map-world.webp)를 배경으로 깔고,
   *        그림 속 마을 위에 큰 터치 노드(짧은 이름+난이도 별+소인)만 얹는다.
   *        세부 단계(정규/특급/야간/일일)는 이 화면에 보이지 않는다.
   * detail: 근무지 풍경 배너 이미지 + 기록 칩 + 모드 노선. 설명문은 두지 않는다.
   */
  private renderStageSelect(): void {
    const wrap = document.getElementById('stage-select');
    if (!wrap) return;
    wrap.textContent = '';
    const worldView = document.getElementById('stage-world-view');
    const detailView = document.getElementById('stage-detail-view');
    const startBtn = document.getElementById('btn-start-bench');
    const inDetail = this.stageMapView === 'detail';
    worldView?.classList.toggle('hidden', inDetail);
    detailView?.classList.toggle('hidden', !inDetail);
    // 안내 문구는 두지 않는다 — 지도와 노드 상태만으로 읽히게 한다
    document.getElementById('stage-guide')?.classList.add('hidden');
    // 전체 지도에서는 출발 버튼을 숨긴다 — 근무지를 골라 세부 지도로 들어가야 출발한다
    startBtn?.classList.toggle('hidden', !inDetail);

    // ── 전체 지도 (일러스트 배경 + 노선 + 마을 노드) ──
    const map = document.createElement('div');
    map.className = 'world-map';
    map.setAttribute('role', 'group');
    map.setAttribute('aria-label', '전체 지도 — 근무지 선택');
    const bg = document.createElement('img');
    bg.className = 'world-map-img';
    bg.src = mapWorldUrl;
    bg.alt = '';
    bg.draggable = false;
    map.appendChild(bg);
    // 노선 (SVG — 노드 타일 가장자리 edge↔edge. z-order: 노선 < 타일 < 라벨)
    const NS = 'http://www.w3.org/2000/svg';
    const routeSvg = document.createElementNS(NS, 'svg');
    routeSvg.setAttribute('class', 'world-map-route');
    routeSvg.setAttribute('viewBox', '0 0 100 100');
    routeSvg.setAttribute('preserveAspectRatio', 'none');
    routeSvg.setAttribute('aria-hidden', 'true');
    const routeSegs: { halo: SVGPathElement; path: SVGPathElement; bend: number; angleA: number; angleB: number }[] = [];
    for (let i = 0; i < STAGES.length - 1; i++) {
      const prev = STAGES[i];
      const rec = this.save.data.records.stages[prev.id];
      const state = routeSegmentState(!!rec && rec.clears > 0, this.isStageUnlocked(i + 1));
      const halo = document.createElementNS(NS, 'path');
      halo.setAttribute('class', 'world-route-halo is-' + state);
      const path = document.createElementNS(NS, 'path');
      path.setAttribute('class', 'world-route-seg is-' + state);
      routeSvg.append(halo, path);
      const angle = ROUTE_EDGE_ANGLE_OFFSET[i] ?? [0, 0];
      routeSegs.push({ halo, path, bend: ROUTE_SEGMENT_BEND[i] ?? 6, angleA: angle[0], angleB: angle[1] });
    }
    map.appendChild(routeSvg);
    // 다음 목적지(해금됐지만 미클리어인 첫 근무지)에 도전 깃발
    const frontierIdx = STAGES.findIndex((stage, idx) => {
      const rec = this.save.data.records.stages[stage.id];
      return this.isStageUnlocked(idx) && !(rec && rec.clears > 0);
    });
    STAGES.forEach((stage, idx) => {
      const unlocked = this.isStageUnlocked(idx);
      const rec = this.save.data.records.stages[stage.id];
      const cleared = !!rec && rec.clears > 0;
      const pos = WORLD_NODE_POS[idx];
      const selected = idx === this.stageIdx;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'world-node'
        + (cleared ? ' is-cleared' : unlocked ? ' is-unlocked' : ' is-locked')
        + (selected ? ' is-current' : '')
        + (idx === frontierIdx ? ' is-frontier' : '');
      btn.style.left = pos.x + '%';
      btn.style.top = pos.y + '%';
      btn.setAttribute('aria-label', unlocked
        ? stage.name + ' · 난이도 별 ' + (idx + 1) + '개' + (cleared ? ' · 클리어 완료' : '')
        : '잠긴 근무지 — ' + this.stageUnlockText(stage));
      if (selected) btn.setAttribute('aria-current', 'true');
      // v4: 원형 링·체크 배지 없이 마을 그림을 잘라 담은 사각 우표 타일.
      // 상태는 타일의 음각(선택)·양각(기본)·소인 자국(클리어)·깃발(다음 목적지)로만 보인다.
      const tile = document.createElement('span');
      tile.className = 'world-node-tile';
      tile.setAttribute('aria-hidden', 'true');
      const win = document.createElement('span');
      win.className = 'world-node-window';
      win.appendChild(stageCropImg(idx));
      tile.appendChild(win);
      if (cleared) {
        // 체크 대신 이미 찍힌 소인 자국(날인 상자 + 물결 취소선)을 옅게 겹친다
        const ink = document.createElement('span');
        ink.className = 'world-node-postmark';
        ink.appendChild(createMapIcon('postmark'));
        tile.appendChild(ink);
      }
      const label = document.createElement('span');
      label.className = 'world-node-label';
      label.textContent = unlocked ? stageShortName(stage.pattern) : '???';
      const stars = document.createElement('span');
      stars.className = 'world-node-stars';
      stars.textContent = unlocked ? difficultyStars(idx) : '';
      stars.setAttribute('aria-hidden', 'true');
      btn.append(tile, label, stars);
      if (idx === frontierIdx) {
        const flag = document.createElement('span');
        flag.className = 'world-node-flag';
        flag.setAttribute('aria-hidden', 'true');
        btn.appendChild(flag);
      }
      btn.addEventListener('click', () => {
        if (!unlocked) {
          showToast('잠김 · ' + this.stageUnlockText(stage));
          return;
        }
        this.stageIdx = idx;
        try {
          AppStorage.setItem(STAGE_STORAGE_KEY, stage.id);
        } catch (_) { /* 저장 불가 환경 무시 */ }
        this.stageMapView = 'detail';
        this.renderStageSelect();
        this.syncMenuSelection();
        this.render();
      });
      map.appendChild(btn);
    });
    wrap.appendChild(map);

    // 노선은 노드 타일의 실제 화면 사각형을 재서 가장자리(edge)에서 시작·끝한다.
    this.worldRouteObserver?.disconnect();
    this.worldRouteObserver = null;
    const drawWorldRoutes = (): void => {
      const mapW = map.clientWidth;
      const mapH = map.clientHeight;
      if (mapW < 1 || mapH < 1) return; // 숨김 상태 — 보일 때 ResizeObserver 가 다시 부른다
      const box = map.getBoundingClientRect();
      const left = box.left + map.clientLeft;
      const top = box.top + map.clientTop;
      const tiles = Array.from(map.querySelectorAll<HTMLElement>('.world-node'));
      const nodes: RouteNodeBox[] = tiles.map((tile) => {
        // 버튼(=타일 상자) 사각형을 잰다 — 타일 자식의 호버/음각 transform 에 영향받지 않는다
        const r = tile.getBoundingClientRect();
        return {
          x: (r.left + r.width / 2 - left) / mapW * 100,
          y: (r.top + r.height / 2 - top) / mapH * 100,
          halfW: (r.width / 2) / mapW * 100,
          halfH: (r.height / 2) / mapH * 100,
        };
      });
      routeSegs.forEach((seg, i) => {
        const a = nodes[i];
        const b = nodes[i + 1];
        if (!a || !b) return;
        const d = routePathD(a, b, seg.bend, ROUTE_EDGE_PAD, seg.angleA, seg.angleB);
        seg.halo.setAttribute('d', d);
        seg.path.setAttribute('d', d);
      });
    };
    drawWorldRoutes();
    if (typeof ResizeObserver !== 'undefined') {
      this.worldRouteObserver = new ResizeObserver(() => drawWorldRoutes());
      this.worldRouteObserver.observe(map);
    }

    // ── 세부 지도 머리 (풍경 배너 이미지 + 이름·별 + 기록 칩) ──
    const head = document.getElementById('stage-detail-head');
    if (head) {
      head.textContent = '';
      const stage = this.stage();
      const rec = this.save.data.records.stages[stage.id];
      const banner = document.createElement('div');
      banner.className = 'stage-scene-banner';
      const img = document.createElement('img');
      img.className = 'stage-scene-img';
      img.src = STAGE_BANNER_URL[stage.id] ?? mapWorldUrl;
      img.alt = '';
      img.draggable = false;
      const overlay = document.createElement('div');
      overlay.className = 'stage-scene-overlay';
      const nameEl = document.createElement('span');
      nameEl.className = 'stage-detail-name';
      nameEl.textContent = stage.name;
      const starsEl = document.createElement('span');
      starsEl.className = 'stage-detail-stars';
      starsEl.textContent = difficultyStars(this.stageIdx);
      starsEl.setAttribute('aria-label', '난이도 별 ' + (this.stageIdx + 1) + '개');
      overlay.append(nameEl, starsEl);
      banner.append(img, overlay);
      head.appendChild(banner);
      // 기록 칩은 아이콘+숫자만 — 글자 뜻은 aria-label/title 로 전한다.
      // 클리어는 체크가 아니라 소인 자국(postmark) 아이콘이다.
      const chips = document.createElement('div');
      chips.className = 'stage-record-chips mono';
      const chip = (icons: MapIconName[], text: string, label: string, cls = '', after: MapIconName[] = []): void => {
        const el = document.createElement('span');
        el.className = 'stage-record-chip' + (cls ? ' ' + cls : '');
        el.setAttribute('role', 'img');
        el.setAttribute('aria-label', label);
        el.title = label;
        for (const name of icons) el.appendChild(createMapIcon(name));
        const num = document.createElement('b');
        num.className = 'chip-num';
        num.textContent = text;
        el.appendChild(num);
        for (const name of after) el.appendChild(createMapIcon(name));
        chips.appendChild(el);
      };
      if (rec && rec.clears > 0) chip(['postmark'], String(rec.clears), '클리어 ' + rec.clears + '회', 'is-clear');
      if (rec && rec.bestSurvivalSec > 0) {
        const mm = Math.floor(rec.bestSurvivalSec / 60);
        const ss = String(rec.bestSurvivalSec % 60).padStart(2, '0');
        chip(['clock'], mm + ':' + ss, '최고 기록 ' + mm + '분 ' + ss + '초');
      }
      if (rec && rec.bestKills > 0) chip(['skull'], String(rec.bestKills), '처치 ' + rec.bestKills);
      const next = STAGES[this.stageIdx + 1];
      if (next && !this.isStageUnlocked(this.stageIdx + 1)) {
        const mins = Math.round(next.unlockReachSec / 60);
        chip(['lock'], String(mins), '다음 해금 ' + mins + '분', 'is-next', ['clock']);
      }
      if (chips.childElementCount > 0) head.appendChild(chips);
    }
    const bgmBtn = document.getElementById('btn-bgm-toggle');
    if (bgmBtn) { bgmBtn.textContent = t(this.audio.bgmMuted ? '음악 꺼짐' : '음악 켜짐'); bgmBtn.setAttribute('aria-pressed', this.audio.bgmMuted ? 'false' : 'true'); }
    const sfxBtn = document.getElementById('btn-sfx-toggle');
    if (sfxBtn) { sfxBtn.textContent = t(this.audio.sfxMuted ? '효과음 꺼짐' : '효과음 켜짐'); sfxBtn.setAttribute('aria-pressed', this.audio.sfxMuted ? 'false' : 'true'); }
    const effectBtn = document.getElementById('btn-effect-toggle');
    if (effectBtn) { effectBtn.textContent = t(this.effectDim ? '효과 옅게' : '효과 보통'); effectBtn.setAttribute('aria-pressed', this.effectDim ? 'true' : 'false'); }
    const damageBtn = document.getElementById('btn-damage-toggle');
    if (damageBtn) { damageBtn.textContent = t(this.damageNumbers ? '숫자 켜짐' : '숫자 꺼짐'); damageBtn.setAttribute('aria-pressed', this.damageNumbers ? 'true' : 'false'); }
    const shakeBtn = document.getElementById('btn-shake-toggle');
    if (shakeBtn) { shakeBtn.textContent = t(this.screenShake ? '흔들림 켜짐' : '흔들림 꺼짐'); shakeBtn.setAttribute('aria-pressed', this.screenShake ? 'true' : 'false'); }
    this.syncJuiceToggleUi();
  }

  private bindUi(): void {
    const startBtn = document.getElementById('btn-start-bench') as HTMLButtonElement;
    // 아틀라스 로드 전에는 시작 불가 — 플레이스홀더 아바타/네모 적으로
    // 게임이 시작되는 것을 막는다. 로드 실패 시 재시도 안내를 표시한다.
    const syncStartGate = (): void => {
      if (this.artAtlas.ready) {
        startBtn.disabled = false;
        startBtn.textContent = t('배달 출발!');
        const dailyBtn = document.getElementById('btn-start-daily') as HTMLButtonElement | null;
        if (dailyBtn) dailyBtn.disabled = false;
        // 아틀라스 로드 전에 그려진 캐릭터 카드에 초상을 채우기 위해 다시 그린다
        this.renderCharacterSelect();
        this.renderDailyChallengeCard();
      } else if (this.artAtlas.failed) {
        // 실패 시에도 버튼을 살려 두어 눌러 재시도할 수 있게 한다.
        // 문구는 모바일 폭에서 한 줄에 들어가도록 짧게 유지한다.
        startBtn.disabled = false;
        startBtn.textContent = t('그림 준비 실패 · 눌러서 다시 시도');
      } else {
        startBtn.disabled = true;
        startBtn.textContent = t('게임 준비 중…');
      }
    };
    this.artAtlas.onStateChange = syncStartGate;
    syncStartGate();
    startBtn.addEventListener('pointerup', async () => {
      if (this.artAtlas.failed) {
        // 실패 상태에서는 게임을 시작하지 않고 아틀라스 로드를 다시 건다.
        this.artAtlas.retry();
        return;
      }
      if (!this.artAtlas.ready) return;
      const audioOk = await this.audio.unlock();
      if (!audioOk && !this.audioFullyMuted()) {
        showToast('소리 켜기 실패 · 화면을 한 번 더 눌러 보시고 무음 모드인지 확인해 주세요');
      }
      document.getElementById('start-overlay')!.classList.add('hidden');
      document.getElementById('game-hud')!.classList.remove('hidden');
      // 인게임 진입 — 메뉴 배너 내림 (E10)
      this.syncAdBanner();
      // 이번 런의 배달 모드를 메뉴 선택으로 고정한다 (런 중 메뉴 토글이 바뀌어도 이 런은 그대로)
      this.runQuickMode = this.quickModeSelected;
      this.runQuickBuildDir = this.quickBuildDirSelected;
      this.quickFirstCardGuaranteed = false;
      this.cardBag.clear(); this.dashBufferSec = 0; this.stampStreak = 0; this.stampStreakTimer = 0;
      // 새 배달은 저장된 「이어서 배달」 기록을 지우고 처음부터 시작한다 (resetRun 이 일일 상태도 정리한다)
      this.clearCheckpoint();
      this.resetRun();
      this.markStartWeaponDiscovered();
      this.logRunStart(false);
      this.started = true; this.paused = false; this.lastRafMs = 0; this.accumulator = 0;
      this.syncDebugPanel();
      this.startStageBgm();
    });
    // 일일 특급 배달(Daily Seed Challenge) 출격 버튼
    this.renderDailyChallengeCard();
    document.getElementById('btn-start-daily')?.addEventListener('pointerup', async () => {
      if (!this.artAtlas.ready) return;
      const audioOk = await this.audio.unlock();
      if (!audioOk && !this.audioFullyMuted()) {
        showToast('소리 켜기 실패 · 화면을 한 번 더 눌러 보시고 무음 모드인지 확인해 주세요');
      }
      // 버튼을 누른 시각 기준 오늘의 구성으로 출격한다 (자정을 넘겼으면 그 날 기준으로 갱신)
      this.startDailyRun();
      document.getElementById('start-overlay')!.classList.add('hidden');
      document.getElementById('game-hud')!.classList.remove('hidden');
      // 인게임 진입 — 메뉴 배너 내림 (E10)
      this.syncAdBanner();
      this.started = true; this.paused = false; this.lastRafMs = 0; this.accumulator = 0;
      this.syncDebugPanel();
      this.startStageBgm();
    });
    document.getElementById('btn-bgm-toggle')?.addEventListener('click', async () => {
      this.audio.setBgmMuted(!this.audio.bgmMuted);
      try {
        AppStorage.setItem(BGM_STORAGE_KEY, this.audio.bgmMuted ? 'off' : 'on');
      } catch (_) { /* 저장 불가 환경 무시 */ }
      if (!this.audio.bgmMuted) {
        await this.audio.unlock();
        // 런 중에 켠 경우 BGM 이 무음으로 남지 않게 다시 건다 (일시정지·종료 상태에서는 건너뛴다)
        if (this.started && !this.paused) this.startStageBgm();
      }
      this.renderStageSelect();
    });
    document.getElementById('btn-sfx-toggle')?.addEventListener('click', async () => {
      this.audio.setSfxMuted(!this.audio.sfxMuted);
      try {
        AppStorage.setItem(SFX_STORAGE_KEY, this.audio.sfxMuted ? 'off' : 'on');
      } catch (_) { /* 저장 불가 환경 무시 */ }
      // 효과음만 켤 때는 잠금 해제 확인음(효과음)이 울리도록 unlock 만 한다 — BGM 재시작은 건드리지 않는다
      if (!this.audio.sfxMuted) await this.audio.unlock();
      this.renderStageSelect();
    });
    document.getElementById('btn-effect-toggle')?.addEventListener('click', () => {
      this.effectDim = !this.effectDim;
      try {
        AppStorage.setItem(EFFECT_DIM_STORAGE_KEY, this.effectDim ? 'dim' : 'normal');
      } catch (_) { /* 저장 불가 환경 무시 */ }
      this.renderStageSelect();
    });
    document.getElementById('btn-damage-toggle')?.addEventListener('click', () => {
      this.damageNumbers = !this.damageNumbers;
      try {
        AppStorage.setItem(DAMAGE_NUMBER_STORAGE_KEY, this.damageNumbers ? 'on' : 'off');
      } catch (_) { /* 저장 불가 환경 무시 */ }
      this.renderStageSelect();
    });
    document.getElementById('btn-shake-toggle')?.addEventListener('click', () => {
      this.screenShake = !this.screenShake;
      try {
        AppStorage.setItem(SCREEN_SHAKE_STORAGE_KEY, this.screenShake ? 'on' : 'off');
      } catch (_) { /* 저장 불가 환경 무시 */ }
      if (!this.screenShake) { this.shakeTimeLeft = 0; this.shakeAmp = 0; this.shakeDur = 0; }
      this.renderStageSelect();
    });
    // PR #122: 타격 연출 6종 별도 온/오프 — 기존 화면 흔들림 토글과 독립
    document.getElementById('btn-juice-toggle')?.addEventListener('click', () => {
      this.juiceFx = !this.juiceFx;
      try {
        AppStorage.setItem(JUICE_FX_STORAGE_KEY, this.juiceFx ? 'on' : 'off');
      } catch (_) { /* 저장 불가 환경 무시 */ }
      // OFF 시 여섯 이펙트의 잔류 상태(히트스톱·줌·찌그러짐·파동/잔해·비네트·HUD 펀치)를 즉시 비운다
      if (!this.juiceFx) this.resetJuiceState();
      this.syncJuiceToggleUi();
    });
    document.getElementById('btn-chest-reveal-continue')?.addEventListener('click', () => {
      this.onChestRevealContinue();
    });
    const chestIcon = document.getElementById('chest-reveal-chest-icon');
    if (chestIcon) applySkillIcon(chestIcon, 'parcel_box');
    document.getElementById('btn-game-pause')!.addEventListener('click', () => this.togglePause());
    // 빌드 HUD 「빌드 N ▼ / 접기 ▲」 토글 · 무기 슬롯 탭 → 해당 무기 조합표를 연 일시정지 화면
    // (칩이 바뀔 때만 DOM을 다시 만들므로 한 번만 위임한다)
    document.getElementById('game-build')?.addEventListener('click', (e: MouseEvent) => {
      const target = e.target as Element | null;
      if (!target || typeof target.closest !== 'function') return;
      if (target.closest('.build-toggle')) {
        this.buildHudOpen = !this.buildHudOpen;
        this.buildHudSnapshot?.fill(255); // 다음 renderBuildHud가 변경으로 인식해 다시 그린다
        this.renderBuildHud();
        return;
      }
      const slot = target.closest<HTMLElement>('.build-item.is-tappable[data-weapon-id]');
      if (slot) this.openWeaponRecipeFromHud(String(slot.dataset.weaponId));
    });
    document.getElementById('game-build')?.addEventListener('keydown', (e: KeyboardEvent) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const target = e.target as Element | null;
      if (!target || typeof target.closest !== 'function') return;
      const slot = target.closest<HTMLElement>('.build-item.is-tappable[data-weapon-id]');
      if (!slot) return;
      e.preventDefault();
      this.openWeaponRecipeFromHud(String(slot.dataset.weaponId));
    });
    // 긴급 회피 버튼(PC·모바일 공용): pointerdown으로 즉시 발동한다(click 지연 없음).
    // 캔버스 밖 DOM이라 조이스틱 터치와 섞이지 않고, touch-action: none이라 더블탭 확대도 없다.
    const dashBtn = document.getElementById('btn-dash');
    if (dashBtn) {
      dashBtn.addEventListener('pointerdown', (e) => {
        e.preventDefault(); // 호환 마우스 이벤트·click 중복 발동 방지
        this.requestDash();
      });
      dashBtn.addEventListener('contextmenu', (e) => e.preventDefault());
    }
    // 캐릭터 스킬 버튼 2개(일반 스킬·궁극기): 대시 버튼과 같은 pointerdown 즉시 발동
    const skillNormalBtn = document.getElementById('btn-skill-normal');
    if (skillNormalBtn) {
      skillNormalBtn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.requestSkill(0);
      });
      skillNormalBtn.addEventListener('contextmenu', (e) => e.preventDefault());
    }
    const skillUltBtn = document.getElementById('btn-skill-ult');
    if (skillUltBtn) {
      skillUltBtn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.requestSkill(1);
      });
      skillUltBtn.addEventListener('contextmenu', (e) => e.preventDefault());
    }
    // 수취인 지정 소포 [열어보기] 버튼: pointerdown으로 즉시 확인 모달을 연다 (PC는 F/E 키도 같다)
    const parcelOpenBtn = document.getElementById('btn-parcel-open');
    if (parcelOpenBtn) {
      parcelOpenBtn.addEventListener('pointerdown', (e) => {
        e.preventDefault(); // 호환 마우스 이벤트·click 중복 발동 방지
        this.requestParcelOpen();
      });
      parcelOpenBtn.addEventListener('contextmenu', (e) => e.preventDefault());
    }
    document.getElementById('btn-parcel-open-confirm')?.addEventListener('click', () => this.confirmOpenAddresseeParcel());
    document.getElementById('btn-parcel-open-cancel')?.addEventListener('click', () => this.cancelParcelOpen());
    // 잠긴 배달원 해금 확인 모달 — [해금하기]/[취소]·바깥 클릭·Esc 모두 여기서 처리한다
    document.getElementById('btn-unlock-confirm')?.addEventListener('click', () => this.confirmUnlockCharacter());
    document.getElementById('btn-unlock-cancel')?.addEventListener('click', () => this.cancelUnlockCharacter());
    const unlockModal = document.getElementById('unlock-confirm-modal');
    unlockModal?.addEventListener('click', (e: MouseEvent) => {
      if (e.target === unlockModal) this.cancelUnlockCharacter();
    });
    // Esc 닫기 — MenuController 캡처 핸들러는 모달이 열려 있으면 화면 뒤로 가기를 양보하고,
    // 이 캡처 핸들러가 모달만 닫는다.
    window.addEventListener('keydown', (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || this.unlockConfirmCharId === null) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      this.cancelUnlockCharacter();
    }, true);
    document.getElementById('btn-card-reroll')?.addEventListener('click', () => this.rerollLevelUp());
    document.getElementById('btn-card-skip')?.addEventListener('click', () => this.skipLevelUp());
    document.getElementById('btn-card-auto-all')?.addEventListener('click', () => this.autoPickRemainingLevelUps());
    // 도감 버튼 — 카드 <button> 바깥(같은 .card-cell 안)이라 중첩 버튼이 아니다.
    // 클릭해도 카드 선택(pointerdown/up 무장)과 겹치지 않게 stopPropagation 으로만 도감 팝업을 연다.
    // 어느 모드(잠금·제외)에서나 그대로 열린다 — 모드에서 카드 탭은 PopupCardModal 이 가로챈다.
    for (const btn of document.querySelectorAll<HTMLButtonElement>('#card-list .card-codex-btn')) {
      btn.addEventListener('click', (e: MouseEvent) => {
        e.stopPropagation();
        this.openQuickCodex(Number(btn.dataset.codexSlot));
      });
    }
    // 하단 모드 토글 2열 — [잠금](고정: 새 고정 1회 차감·해제 무차감·판당 3회) · [제외](카드 탭 = 제외), 상호배타 · 다시 누르면 normal
    document.getElementById('btn-mode-pin')?.addEventListener('click', () => this.toggleLevelUpCardMode('pin'));
    document.getElementById('btn-mode-banish')?.addEventListener('click', () => this.toggleLevelUpCardMode('banish'));
    // 레벨업 모달 상단 조합표 아이콘 — 어느 모드(잠금·제외)에서나 열린다. 카드 선택과 겹치지 않게 stopPropagation
    const recipeBtn = document.getElementById('btn-levelup-recipes');
    recipeBtn?.addEventListener('click', (e: MouseEvent) => {
      e.stopPropagation();
      this.openLevelUpRecipes();
    });
    // 조합표 미니 팝업 닫기 — ✕ 버튼 · 배경 클릭 · ESC(캡처) · 뒤로가기 이벤트
    document.getElementById('btn-levelup-recipe-close')?.addEventListener('click', () => this.closeLevelUpRecipes());
    const levelUpRecipeModal = document.getElementById('levelup-recipe-modal');
    levelUpRecipeModal?.addEventListener('click', (e: MouseEvent) => {
      if (e.target === levelUpRecipeModal) this.closeLevelUpRecipes();
    });
    window.addEventListener('keydown', (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !this.levelUpRecipeOpen) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      this.closeLevelUpRecipes();
    }, true);
    // 인게임 도감 미니 팝업 닫기 — ✕ 버튼 · 배경 클릭 · ESC(캡처) · 뒤로가기 이벤트
    document.getElementById('btn-codex-quick-close')?.addEventListener('click', () => this.closeQuickCodex());
    const quickCodexModal = document.getElementById('codex-quick-modal');
    quickCodexModal?.addEventListener('click', (e: MouseEvent) => {
      if (e.target === quickCodexModal) this.closeQuickCodex();
    });
    window.addEventListener('keydown', (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !this.quickCodexOpen) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      this.closeQuickCodex();
    }, true);
    window.addEventListener(MENU_BACK_EVENT, (e: Event) => {
      if (!this.levelUpRecipeOpen) return;
      e.preventDefault();
      this.closeLevelUpRecipes();
    });
    window.addEventListener(MENU_BACK_EVENT, (e: Event) => {
      if (!this.quickCodexOpen) return;
      e.preventDefault();
      this.closeQuickCodex();
    });
    document.getElementById('btn-resume')!.addEventListener('click', () => this.resumeGame());
    // 앱인토스 종료 확인 모달 (E6) — [계속 달리기] · [나가기] · 일시정지 모달의 [배달 그만두고 나가기]
    document.getElementById('btn-exit-continue')?.addEventListener('click', () => this.continueFromExitConfirm());
    document.getElementById('btn-exit-leave')?.addEventListener('click', () => this.confirmExit());
    document.getElementById('btn-pause-quit')?.addEventListener('click', () => this.requestExitConfirm());
    this.syncTossExitUi();
    // 첫 실행 1회 AI 고지 (E13) [확인]
    document.getElementById('btn-ai-notice-ok')?.addEventListener('click', () => this.confirmAiNotice());
    // 타이틀 「이어서 배달」 — 유효한 체크포인트가 있을 때만 보인다 (refreshResumeButton)
    document.getElementById('btn-menu-resume')?.addEventListener('click', async () => {
      const cp = this.checkpoint.read();
      if (!cp) {
        this.refreshResumeButton();
        showToast('이어서 배달할 기록이 없습니다');
        return;
      }
      if (cp.resumeCount >= MAX_RUN_RESUMES) {
        this.refreshResumeButton();
        showToast('이어서 배달은 ' + MAX_RUN_RESUMES + '회까지만 — 새 배달로 시작해 주세요');
        return;
      }
      const audioOk = await this.audio.unlock();
      if (!audioOk && !this.audioFullyMuted()) {
        showToast('소리 켜기 실패 · 화면을 한 번 더 눌러 보시고 무음 모드인지 확인해 주세요');
      }
      this.resumeRun(cp);
    });
    // 연장 근무 선택 모달 · 일시정지 메뉴의 연장 근무 종료
    document.getElementById('btn-overtime-start')?.addEventListener('click', () => this.onOvertimeStart());
    document.getElementById('btn-overtime-leave')?.addEventListener('click', () => this.onOvertimeLeave());
    document.getElementById('btn-overtime-finish')?.addEventListener('click', () => {
      if (!this.overtimeActive || this.over) return;
      document.getElementById('pause-modal')?.classList.add('hidden');
      this.endRun(true);
    });
    // 결과 화면 버튼은 전면 광고(E10)를 감싼다 — 조건을 만족할 때만 표시하고, 실패해도 바로 진행한다
    document.getElementById('btn-restart')!.addEventListener('click', () => {
      void this.ad.maybeShowInterstitial(() => this.restartFromResult());
    });
    document.getElementById('btn-to-select')!.addEventListener('click', () => {
      void this.ad.maybeShowInterstitial(() => this.returnToSelectFromResult());
    });
    // 보상형 ② 결과 2배 버튼 · 보상형 ① 부활 모달 버튼 (E10)
    document.getElementById('btn-ad-double')?.addEventListener('click', () => { void this.onAdDoubleClick(); });
    document.getElementById('btn-ad-revive-watch')?.addEventListener('click', () => { void this.onAdReviveWatch(); });
    document.getElementById('btn-ad-revive-skip')?.addEventListener('click', () => this.declineAdRevive());
    // 게임 중 잠금 해제 재시도 — iOS WebKit 은 사용자 활성화를 touchend/click 기준으로
    // 주는 경우가 있어 pointerdown·pointerup 양쪽에 같은 핸들러를 건다.
    // 한 번 풀리면 두 리스너 모두 해제한다.
    let retryInFlight = false;
    const retryUnlock = (): void => {
      if (retryInFlight || !this.started || this.audioFullyMuted()) return;
      if (this.audio.unlocked) {
        detachRetryUnlock();
        return;
      }
      retryInFlight = true;
      void this.audio.unlock().then((ok) => {
        retryInFlight = false;
        if (ok) detachRetryUnlock();
      });
    };
    const detachRetryUnlock = (): void => {
      window.removeEventListener('pointerdown', retryUnlock);
      window.removeEventListener('pointerup', retryUnlock);
    };
    window.addEventListener('pointerdown', retryUnlock);
    window.addEventListener('pointerup', retryUnlock);
    this.renderStageSelect();
    this.renderCharacterSelect();
    this.bindCodexUi();
    this.renderCodex();
    this.bindJournalUi();
    this.renderJournalScreen();
    // 인앱결제 상점 화면(PR F) — 상점 버튼은 지원 환경(VITE_TOSS_IAP_LIVE + 브리지)에서만 보인다
    this.shopScreen = initShopScreen({
      controller: this.shop,
      getStamps: () => this.save.data.commemorativeStamps,
      // 결제 중에는 BGM 을 잠시 멈춘다(iap-product-plan §5.3 「결제 중 동작」) · 끝나면 원래 상태로 재개
      onPurchaseStart: () => { this.audio.stopBgm(); },
      onPurchaseEnd: () => { if (this.started && !this.paused && !this.over) this.startStageBgm(); },
    });
    // 메뉴 요약 초기값 — DOM 렌더 뒤 실제 선택 상태에서 한 번 알린다.
    this.syncMenuSelection();
    // 뒤로가기 한 번 = 한 스텝 — 세부 지도에서는 전체 지도로만 물러난다(상단 ← 뒤로·ESC 공통)
    window.addEventListener(MENU_BACK_EVENT, (e: Event) => {
      const detail = (e as CustomEvent<{ screen?: string }>).detail;
      if (detail?.screen !== 'stage' || this.stageMapView !== 'detail') return;
      e.preventDefault();
      this.stageMapView = 'world';
      this.renderStageSelect();
    });
    // 타이틀 화면으로 돌아올 때마다 「이어서 배달」 카드를 현재 체크포인트로 다시 그린다
    // 근무지 선택 화면에 들어올 때는 일일 카드를 오늘(날짜·해금 상태) 기준으로 다시 그린다
    window.addEventListener(MENU_SCREEN_EVENT, (e: Event) => {
      const detail = (e as CustomEvent<{ screen?: string }>).detail;
      if (detail?.screen === 'title') {
        this.refreshResumeButton();
        this.refreshTitleDispatch();
      }
      if (detail?.screen === 'stage') {
        // 맵 선택은 전체 지도부터 — 판을 마친 뒤 해금·클리어 소인이 바뀌었을 수 있어 다시 그린다
        this.stageMapView = 'world';
        this.renderStageSelect();
        this.renderDailyChallengeCard();
      }
      // 스킬 트리 화면에 들어올 때마다 다시 그린다 — 판을 마친 뒤 기념 우표 잔액·해금 상태가 바뀌었을 수 있다
      if (detail?.screen === 'upgrades') {
        this.syncStampsPill();
        this.renderMetaUpgrades();
      }
    });
    this.refreshResumeButton();
    this.refreshTitleDispatch();
    initTitleScreen();
    // i18n — 설정에서 언어를 바꾸면 정적 문구(data-i18n)는 applyStaticI18n 이 다시 칠하고,
    // 동적으로 그린 것(설정 토글·시작 버튼·HUD·캐릭터·지도 선택·도감·기록)을 새 언어로 다시 칠한다.
    onLocaleChange(() => {
      this.hudCache = '';
      this.updateHud(true);
      this.updateFeverHud(true);
      this.artAtlas.onStateChange?.();
      this.renderCharacterSelect();
      this.renderStageSelect();
      this.renderDailyChallengeCard();
      this.syncStampsPill();
      this.renderCodex();
      this.renderJournalScreen();
      this.refreshTitleDispatch();
    });
    // 디버그 버튼/패널은 ?debug=1일 때만 생성한다 (일반 플레이에는 DOM 자체가 없음)
    if (import.meta.env.DEV && new URLSearchParams(window.location.search).get('debug') === '1') { // 프로덕션 디버그 악용 차단
      this.createDebugUi();
    }
  }

  /* ---------------- 캐릭터 선택 / 메타 ---------------- */

  /** engine.json 의 캐릭터 고유 규칙 수치를 읽어 동적 설명 한 줄을 만든다 (하드코딩 금지) */
  private formatCharacterRuleDesc(ch: CharacterDef): string {
    const r = ch.rule;
    switch (r.kind) {
      case 'specialist':
        return '고유 규칙: 레벨업마다 보유 무기 강화 카드 ' + r.guaranteedOwnedWeaponCards + '장 확정';
      case 'dashInk':
        return '고유 규칙: 대시 쿨타임 -' + Math.round(r.dashCooldownReduction * 100) +
          '% · 대시 경로에 잉크(' + r.inkDurationSec + '초 · 피해 ' + r.inkDamage + ')';
      case 'lightLoadout':
        return '고유 규칙: 무기 ' + r.maxWeapons + '종 이하 시 1종당 피해 +' +
          Math.round(r.damagePerWeapon * 100) + '% (최대 +' +
          Math.round(r.maxWeapons * r.damagePerWeapon * 100) + '%)';
      case 'thorns':
        // 실제 반사는 피격 즉시 1회 · windowSec(1.0)은 HUD 표시용 — 문구는 즉시 반사로 정정 (PR #82 Minor 1)
        return '고유 규칙: 피격 시 받은 피해 ' +
          Math.round(r.reflectRatio * 100) + '% 반사';
      case 'routeMaster':
        return '고유 규칙: 배달 노선 피해 +' + Math.round(r.routeDamageBonus * 100) +
          '% · 고리 최소 크기 -' + Math.round(r.loopThresholdReduction * 100) + '%';
      case 'overclockFever':
        return '고유 규칙: 피버 지속 +' + r.feverDurationBonusSec +
          '초 · 피버 중 쿨타임 추가 -' + Math.round(r.feverExtraHaste * 100) + '%';
    }
  }

  /**
   * 「배달 노선」 계열 무기 판정 — behavior === 'route-link' 하나로만 분류한다.
   * 진화형은 기본 무기의 behavior 를 그대로 이어받고(진화 데이터에 behavior 가 없다), 합체 무기도 포함된다.
   */
  private isRouteLinkWeapon(w: WeaponDef): boolean {
    return w.behavior === 'route-link';
  }

  /** 무기 30종 구분용 행동 축 태그 (레벨업·진화 선택 카드 표기 전용) */
  private weaponAxisLabel(w: WeaponDef): string {
    switch (w.behavior) {
      case 'orbit': return '궤도';
      case 'boomerang': return '왕복';
      case 'mine': return '설치';
      case 'summon': return '소환';
      case 'chain': return '연쇄';
      case 'trail': return '장판';
      case 'spread': return w.fanHalfAngleRad !== undefined ? '부채꼴' : '방사';
      case 'homing': return w.blastRadius > 0 ? '유도·폭발' : '유도';
      case 'bomb': return w.zoneSec !== undefined ? '폭발·장판' : '폭발';
      case 'cart': return '횡단';
      case 'radial': return w.hits !== undefined && w.hits > 1 ? '연타·충격파' : '충격파';
      case 'slowPulse': return '둔화';
      case 'beam': return '저격';
      case 'knockback': return '넉백';
      case 'intercept': return '요격';
      case 'artillery': return '낙하·폭발';
      case 'route-link': return '배달 노선';
      case 'bounce': return '반사';
      case 'vortex': return '끌어당김';
      case 'aura': return '오라';
      case 'turret': return '포탑';
      case 'slash': return '베기';
      case 'arc': return '포물선';
      case 'spiral': return '나선';
      case 'ricochet': return '도탄';
      case 'tether': return '연결';
      case 'sweep': return '회전빔';
      case 'flame': return '화염';
      case 'cluster': return '분열';
      case 'mark': return '표식';
      case 'wipe': return '광역';
      case 'pendulum': return '진자';
      case 'decoy': return '유인';
    }
  }

  private selectedCharacterIdx(): number {
    // 일일 런 중에는 런 로컬 오버라이드(해금된 후보 중 뽑은 배달원)를 쓴다 — 일반 선택은 그대로
    if (this.dailyRunActive && this.dailyCharIdx >= 0) return this.dailyCharIdx;
    const id = this.save.data.selectedCharacter;
    const idx = this.cfg.game.characters.findIndex((c) => c.id === id);
    return idx >= 0 ? idx : 0;
  }

  /**
   * 메뉴 선택 요약에 실제 선택된 배달원·근무지 이름을 알린다 (PR #16 이월 Minor 3).
   * MenuController 는 이 이벤트만 보고 요약을 그린다 — 화면 DOM 글자를 읽지 않는다.
   */
  private syncMenuSelection(): void {
    emitMenuSelection({
      characterName: this.cfg.game.characters[this.selectedCharacterIdx()]?.name ?? '',
      stageName: this.stage().name,
      modeName: this.quickModeSelected ? '특급 5분' : '정규 15분',
      characterIdx: this.selectedCharacterIdx(),
      stageIdx: this.stageIdx,
      express: this.quickModeSelected,
    });
  }

  /** 상단 기념 우표 표 — [우표 아이콘] 수 [소인 아이콘] 수 (문구는 aria-label/title 로 전한다) */
  private syncStampsPill(): void {
    const pill = document.getElementById('meta-stamps');
    if (pill) {
      renderStampsPill(pill, this.save.data.commemorativeStamps, this.save.data.totalClears,
        t('기념 우표 {n}개 · 클리어 {m}회', { n: this.save.data.commemorativeStamps, m: this.save.data.totalClears }));
    }
  }

  /**
   * 타이틀 「오늘의 우체국」 카드 — 실제 저장 값(현재 근무지·수집 도감·최고 기록·다음 해금)으로 칠한다.
   * 부팅 · 타이틀에 돌아올 때 · 언어 전환 때마다 부른다. (값 계산은 src/ui/TitleScreen.ts)
   */
  private refreshTitleDispatch(): void {
    const summary = buildTitleDispatchSummary({
      unlockedStageIds: [...this.unlockedStageIds],
      savedStageId: AppStorage.getItem(STAGE_STORAGE_KEY),
      bestSurvivalSec: this.save.data.bestSurvivalSec,
      discoveredWeapons: this.save.data.discovered.weapons,
      weaponIds: this.cfg.game.weapons.map((w) => w.id),
    });
    renderTitleDispatch(summary);
    syncTitleScale();
    this.syncStampsPill();
  }

  private renderCharacterSelect(): void {
    const wrap = document.getElementById('character-select');
    if (!wrap) return;
    this.syncStampsPill();
    wrap.textContent = '';
    const selectedId = this.save.data.selectedCharacter;
    for (const [idx, ch] of this.cfg.game.characters.entries()) {
      const weapon = this.cfg.game.weapons.find((w) => w.id === ch.startWeaponId);
      const unlocked = this.save.isUnlocked(ch.id);
      const btn = document.createElement('button');
      btn.type = 'button';
      const portrait = document.createElement('canvas');
      portrait.width = 144; portrait.height = 144;
      portrait.className = 'char-portrait';
      portrait.setAttribute('aria-hidden', 'true');
      if (this.artAtlas.ready) {
        const pctx = portrait.getContext('2d');
        if (pctx) this.artAtlas.draw(pctx, ART_ID.CHARACTER_BASE + idx, ART_POSE.IDLE, 72, 72, 120, false, false, 144, 144);
      }
      btn.className = 'char-btn' + (ch.id === selectedId ? ' selected' : '') +
        (unlocked ? '' : ' locked');
      // 선택 상태는 테두리(청록) + 「선택」 도장으로 보인다 — 접근성용 토글 상태도 함께 남긴다
      if (unlocked) btn.setAttribute('aria-pressed', ch.id === selectedId ? 'true' : 'false');
      // 잠긴 캐릭터는 정체·무기·설명을 가린다 (Walter 요청). 해금 조건(char-cost)만 남겨
      // 목표를 알 수 있게 한다. 해금되면 다음 렌더부터 원래 문구가 그대로 나온다.
      const era = document.createElement('div');
      era.className = 'char-era' + (unlocked ? '' : ' obscured');
      era.textContent = unlocked ? ch.era : '???';
      const name = document.createElement('div');
      name.className = 'char-name' + (unlocked ? '' : ' obscured');
      name.textContent = unlocked ? ch.name : '???';
      // 「시작 무기」 줄은 무기 이름만 보여 준다 — 뒤의 설명 꼬리는 카드가 길어져 뺀다 (동현 님 2026-12-24 지시).
      // 캐릭터 설명(ch.desc)은 도감 「배달원」 탭에 그대로 남는다.
      const sub = document.createElement('div');
      sub.className = 'char-sub' + (unlocked ? '' : ' obscured');
      sub.textContent = unlocked
        ? '시작 무기: ' + (weapon ? weapon.name : ch.startWeaponId)
        : '???';
      // 고유 특성 줄 — 잠긴 배달원은 해금 전까지 ??? 로 가린다 (PR #18 규칙)
      // 해금 배달원은 스탯 아이콘 + 「고유 특성」 라벨 칩 + 강조 수치 밴드로 그려 고유 규칙 줄보다 눈에 띄게 한다 (2026-12-24 동현 님 지시)
      const trait = document.createElement('div');
      trait.className = 'char-trait' + (unlocked ? ' is-rich' : ' obscured');
      if (unlocked) {
        // 전체 문구(「고유 특성: 자석 범위 +15%」)는 aria-label 로 전한다
        trait.setAttribute('aria-label', ch.passiveLabel);
        const traitIconId = CHAR_TRAIT_META_ICON[ch.id];
        const traitIcon = traitIconId ? createMetaIcon(traitIconId) : null;
        if (traitIcon) {
          traitIcon.classList.add('char-trait-ico');
          traitIcon.setAttribute('aria-hidden', 'true');
          trait.appendChild(traitIcon);
        }
        // engine.json passiveLabel 을 「고유 특성:」 접두(라벨 칩)와 값(본문)으로 나눈다
        const colon = ch.passiveLabel.indexOf(':');
        const traitLabel = colon > 0 ? ch.passiveLabel.slice(0, colon).trim() : '고유 특성';
        const traitValue = colon > 0 ? ch.passiveLabel.slice(colon + 1).trim() : ch.passiveLabel;
        const labelEl = document.createElement('span');
        labelEl.className = 'char-trait-label';
        labelEl.textContent = traitLabel;
        const valueEl = document.createElement('span');
        valueEl.className = 'char-trait-value';
        appendHighlightedText(valueEl, traitValue);
        trait.append(labelEl, valueEl);
      } else {
        trait.textContent = '???'; // 잠긴 배달원은 기존 ??? 가림 유지 (아이콘·라벨 없음)
      }
      // 고유 규칙 2줄째 — engine.json 의 rule 수치를 읽어 동적 표시
      // 해금 배달원은 특성 줄과 한 쌍으로 읽히는 청록 밴드:
      //   [rule_<배달원 id> 스킬 아이콘] + 「고유 규칙」 라벨 칩 + 문구 (2026-12-24)
      // 접두 「고유 규칙:」는 라벨 칩으로 옮기고 본문에는 값만 — 전체 문구는 aria-label 로 전한다.
      const rule = document.createElement('div');
      rule.className = 'char-rule' + (unlocked ? ' is-rich' : ' obscured');
      if (unlocked) {
        const ruleDesc = this.formatCharacterRuleDesc(ch);
        rule.setAttribute('aria-label', ruleDesc);
        const ruleIco = document.createElement('span');
        ruleIco.className = 'skill-icon char-rule-ico';
        ruleIco.setAttribute('aria-hidden', 'true');
        if (applySkillIcon(ruleIco, 'rule_' + ch.id)) rule.appendChild(ruleIco);
        const ruleColon = ruleDesc.indexOf(':');
        const ruleLabel = ruleColon > 0 ? ruleDesc.slice(0, ruleColon).trim() : '고유 규칙';
        const ruleValue = ruleColon > 0 ? ruleDesc.slice(ruleColon + 1).trim() : ruleDesc;
        const ruleLabelEl = document.createElement('span');
        ruleLabelEl.className = 'char-rule-label';
        ruleLabelEl.textContent = ruleLabel;
        const ruleTxt = document.createElement('span');
        ruleTxt.className = 'char-rule-value';
        appendHighlightedText(ruleTxt, ruleValue);
        rule.append(ruleLabelEl, ruleTxt);
      } else {
        rule.textContent = '???'; // 잠긴 배달원은 기존 ??? 가림 유지 (아이콘 없음)
      }
      // 숙련 의뢰를 완료한 배달원은 칭호 뱃지와 전용 퍼크를 카드에 상시 표시한다 (잠긴 배달원은 ??? 가림)
      const masteredDef = masteryForCharacter(ch.id);
      let titleEl: HTMLElement | null = null;
      if (masteredDef !== null && this.save.data.mastery.completed[masteredDef.id]) {
        titleEl = document.createElement('div');
        titleEl.className = 'char-title' + (unlocked ? '' : ' obscured');
        if (unlocked) {
          const badge = document.createElement('span');
          badge.className = 'char-title-badge';
          badge.textContent = '칭호 「' + masteredDef.title + '」';
          const perkEl = document.createElement('span');
          perkEl.className = 'char-title-perk';
          perkEl.textContent = masteredDef.perk.label;
          titleEl.append(badge, perkEl);
        } else {
          titleEl.textContent = '???';
        }
      }
      // 선호 무기 목록은 화면에 표시하지 않는다 (동현 님 2026-12-21 피드백).
      // 레벨업 후보 풀을 정하는 preferredWeaponIds 로직은 그대로 유지한다.
      const cost = document.createElement('div'); cost.className = 'char-cost';
      if (ch.id === selectedId) {
        // 선택 카드는 도장 + 테두리만으로 충분하다 — 카드 하단 자리는 빈 채로 두어 높이를 맞춘다
        cost.setAttribute('aria-hidden', 'true');
      } else {
        cost.textContent = unlocked ? '해금됨 · 눌러서 선택'
          : '해금: 기념 우표 ' + ch.unlockCost + '개';
      }
      if (!unlocked) {
        btn.setAttribute('aria-label', '잠긴 배달원 · 해금: 기념 우표 ' + ch.unlockCost + '개');
      }
      btn.appendChild(portrait); btn.appendChild(era); btn.appendChild(name); btn.appendChild(sub);
      btn.appendChild(trait); btn.appendChild(rule);
      if (titleEl) btn.appendChild(titleEl);
      btn.appendChild(cost);
      btn.addEventListener('click', () => {
        if (this.save.isUnlocked(ch.id)) {
          // 선택 강조 스타일(청록 테두리 + 「선택」 도장)로 충분히 알 수 있어 토스트는 띄우지 않는다
          this.save.selectCharacter(ch.id);
        } else if (this.save.data.commemorativeStamps < ch.unlockCost) {
          showToast('기념 우표가 부족합니다 (' + this.save.data.commemorativeStamps +
            '/' + ch.unlockCost + ')');
          return;
        } else {
          // 잠긴 배달원은 클릭 즉시 해금하지 않고 확인 모달에서 사용자 컨펌을 받는다
          this.openUnlockConfirm(ch);
          return;
        }
        this.renderCharacterSelect();
        this.syncMenuSelection();
        this.resetRun();
      });
      wrap.appendChild(btn);
    }
    this.renderMetaUpgrades();
  }

  /**
   * 잠긴 배달원 카드 클릭 — 기념 우표가 충분하면 즉시 차감하지 않고 확인 모달을 띄운다.
   * 실제 해금·선택은 모달의 [해금하기] 확정(confirmUnlockCharacter)에서만 일어난다.
   */
  private openUnlockConfirm(ch: CharacterDef): void {
    const modal = document.getElementById('unlock-confirm-modal');
    if (!modal) return;
    const cur = this.save.data.commemorativeStamps;
    this.unlockConfirmCharId = ch.id;
    const desc = document.getElementById('unlock-confirm-desc');
    if (desc) {
      desc.textContent = '「' + ch.name + '」 기념 우표 ' + ch.unlockCost + '개로 해금할까요?\n'
        + '보유 우표: ' + cur + '개 → 해금 후 ' + (cur - ch.unlockCost) + '개';
    }
    modal.classList.remove('hidden');
    document.getElementById('btn-unlock-cancel')?.focus();
  }

  /** 해금 확인 모달을 상태 변경 없이 닫는다 (취소·바깥 클릭·Esc 공용) */
  private cancelUnlockCharacter(): void {
    if (this.unlockConfirmCharId === null) return;
    const trigger = document.querySelector<HTMLElement>('.char-btn.selected')
      ?? document.querySelector<HTMLElement>('.char-btn.locked');
    this.unlockConfirmCharId = null;
    document.getElementById('unlock-confirm-modal')?.classList.add('hidden');
    trigger?.focus();
  }

  /** [해금하기] 확정 — 이 시점에만 기념 우표 차감·해금·선택·런 초기화를 실행한다 */
  private confirmUnlockCharacter(): void {
    const id = this.unlockConfirmCharId;
    if (id === null) return;
    this.unlockConfirmCharId = null;
    document.getElementById('unlock-confirm-modal')?.classList.add('hidden');
    const ch = this.cfg.game.characters.find((c) => c.id === id);
    if (!ch) return;
    const wasUnlocked = this.save.isUnlocked(ch.id);
    if (!wasUnlocked && !this.save.unlockCharacter(ch.id, ch.unlockCost)) {
      // 모달이 열린 사이 잔액이 바뀐 경우 — 차감 없이 안내만 한다
      showToast('기념 우표가 부족합니다 (' + this.save.data.commemorativeStamps +
        '/' + ch.unlockCost + ')');
      return;
    }
    this.save.selectCharacter(ch.id);
    this.renderCharacterSelect();
    this.syncMenuSelection();
    this.resetRun();
  }

  /* ---------------- 도감(아카이브) ---------------- */

  /**
   * 도감 화면 — 상단 탭 5종(무기 / 보조 장비 / 적·보스 / 배달원 / 편지)과 내부 스크롤 목록.
   * 무기 탭은 진화 [기본 → 진화] 2아이콘 카드 · 합체 [A + B → 결과] 3아이콘 카드로 모양을 나눈다.
   * 데이터는 engine.json(game.*)을 그대로 읽고, 아이콘은 기존 skill-icons.png와
   * atlas-v2.png Pose1 프레임을 <img> 크롭으로 재사용한다(새 이미지 생성 없음).
   */
  private bindCodexUi(): void {
    const tabs = document.getElementById('codex-tabs');
    tabs?.addEventListener('click', (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      const btn = target?.closest<HTMLButtonElement>('.codex-tab');
      if (!btn) return;
      const tab = btn.dataset.codexTab;
      if (tab !== 'weapons' && tab !== 'passives' && tab !== 'enemies' && tab !== 'characters' && tab !== 'letters') return;
      if (tab === this.codexTab) return;
      this.codexTab = tab;
      this.renderCodex();
      const body = document.getElementById('codex-body');
      if (body) body.scrollTop = 0;
    });
    // 무기 도감 우표첩 격자 — 칸(button)을 누르면 하단 상세 시트를 연다
    document.getElementById('codex-body')?.addEventListener('click', (e: MouseEvent) => {
      const cell = (e.target as HTMLElement | null)?.closest<HTMLElement>('.codex-stamp');
      if (cell) this.openCodexWeaponSheet(cell);
    });
    // 상세 시트 닫기 — ✕ 버튼 · 어두운 배경 클릭. ESC·뒤로가기는 MENU_BACK_EVENT 로 먼저 닫는다
    document.getElementById('btn-codex-sheet-close')?.addEventListener('click', () => this.closeCodexWeaponSheet());
    const sheetLayer = document.getElementById('codex-weapon-sheet');
    sheetLayer?.addEventListener('click', (e: MouseEvent) => {
      if (e.target === sheetLayer) this.closeCodexWeaponSheet();
    });
    window.addEventListener(MENU_BACK_EVENT, (e: Event) => {
      if (!this.codexWeaponSheetOpen) return;
      e.preventDefault();
      this.closeCodexWeaponSheet();
    });
    // 도감 화면에 들어올 때마다 다시 그린다 — 배달원 해금 상태가 바뀌었을 수 있다.
    window.addEventListener(MENU_SCREEN_EVENT, (e: Event) => {
      const detail = (e as CustomEvent<{ screen?: string }>).detail;
      if (detail?.screen !== 'codex') { this.closeCodexWeaponSheet(); return; }
      this.renderCodex();
      const body = document.getElementById('codex-body');
      if (body) body.scrollTop = 0;
    });
  }

  private renderCodex(): void {
    const tabs = document.querySelectorAll<HTMLButtonElement>('#codex-tabs .codex-tab');
    tabs.forEach((btn) => {
      const active = btn.dataset.codexTab === this.codexTab;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    const body = document.getElementById('codex-body');
    if (!body) return;
    this.closeCodexWeaponSheet();
    const g = this.cfg.game;
    body.dataset.codexTab = this.codexTab;
    body.textContent = '';
    const intro = document.createElement('p');
    intro.className = 'codex-intro';
    if (this.codexTab === 'weapons') {
      // 실제로 얻은 무기(일반·합체) + 진화만 발견 수에 센다 — 도감은 발견한 항목만 실명으로 보여 준다
      let weaponFound = 0;
      for (const w of g.weapons) if (this.isDiscovered('weapons', w.id)) weaponFound++;
      for (const e of g.evolutions) if (this.isDiscovered('evolutions', 'evo:' + e.weaponId)) weaponFound++;
      intro.textContent = '발견 ' + weaponFound + '/' + (g.weapons.length + g.evolutions.length)
        + ' — 승급 ' + g.evolutions.length + '종 · 결합 ' + g.fusions.length + '종';
      body.append(intro, this.buildCodexWeapons());
    } else if (this.codexTab === 'passives') {
      const passiveFound = g.passives.filter((p) => this.isDiscovered('passives', p.id)).length;
      intro.textContent = '보조 장비 ' + g.passives.length + '종 중 ' + passiveFound + '종 발견'
        + ' — 각 장비로 만들 수 있는 승급 무기를 함께 볼 수 있습니다.';
      body.append(intro, this.buildCodexPassives());
    } else if (this.codexTab === 'enemies') {
      const eFound = g.enemies.filter((e) => this.isDiscovered('enemies', e.id)).length;
      const elFound = g.eliteArtFrames.filter((f) => this.isDiscovered('elites', f)).length;
      const bFound = g.bosses.filter((b) => this.isDiscovered('bosses', b.id)).length;
      const total = g.enemies.length + g.eliteArtFrames.length + g.bosses.length;
      intro.textContent = '발견 ' + (eFound + elFound + bFound) + '/' + total
        + ' — 일반 적 ' + eFound + '/' + g.enemies.length + ' · 엘리트 ' + elFound + '/' + g.eliteArtFrames.length
        + ' · 보스 ' + bFound + '/' + g.bosses.length;
      body.append(intro, this.buildCodexEnemies());
    } else if (this.codexTab === 'letters') {
      const completed = this.save.data.letters.completed.length;
      intro.textContent = WORLD_INTRO + ' 미배달 편지 ' + LETTERS.length + '통 — 수취인에게 소포를 배달해 모은 조각 '
        + g.addresseeParcel.fragmentsPerLetter + '개로 한 통이 완성됩니다. 완성 '
        + completed + '/' + LETTERS.length + '.';
      body.append(intro, this.buildCodexLetters());
    } else {
      intro.textContent = '배달원 ' + g.characters.length
        + '종 — 잠긴 배달원은 ???로 가려집니다.';
      body.append(intro, this.buildCodexCharacters());
    }
  }

  /**
   * 도감 '편지' 탭 — 미배달 편지 5통.
   * 완성한 편지는 사연 전문을, 미완성 편지는 조각 진행도(예: 3/5)를 보여 준다.
   * 저장된 SaveData.letters만 읽는다 — 게임 수치·밸런스에 관여하지 않는다.
   */
  private buildCodexLetters(): HTMLElement {
    const ap = this.cfg.game.addresseeParcel;
    const L = this.save.data.letters;
    const list = document.createElement('div');
    list.className = 'codex-list codex-grid-letters';
    for (let i = 0; i < LETTERS.length; i++) {
      const def = LETTERS[i];
      const done = L.completed.includes(def.id);
      const inProgress = !done && nextIncompleteLetter(L.completed)?.id === def.id;
      const card = document.createElement('article');
      card.className = 'codex-letter-card'
        + (done ? ' is-complete' : inProgress ? ' is-progress' : ' is-locked');
      card.dataset.letterId = def.id;

      const head = document.createElement('div');
      head.className = 'codex-letter-head';
      const badge = document.createElement('span');
      badge.className = 'codex-badge is-letter';
      badge.textContent = '편지 ' + (i + 1);
      const title = document.createElement('h3');
      title.className = 'letter-title';
      title.textContent = def.title;
      const state = document.createElement('span');
      state.className = 'letter-state';
      state.textContent = done ? '완성' : '미완성';
      head.append(badge, title, state);
      card.appendChild(head);

      if (done) {
        const blurb = document.createElement('p');
        blurb.className = 'letter-blurb';
        blurb.textContent = def.blurb;
        const body = document.createElement('p');
        body.className = 'letter-body';
        body.textContent = def.body;
        card.append(blurb, body);
      } else {
        const cur = inProgress ? L.fragments : 0;
        const pct = Math.min(100, ap.fragmentsPerLetter > 0
          ? cur / ap.fragmentsPerLetter * 100 : 0);
        const progress = document.createElement('div');
        progress.className = 'letter-progress';
        const label = document.createElement('span');
        label.className = 'letter-progress-label';
        label.textContent = '조각 ' + cur + '/' + ap.fragmentsPerLetter;
        const bar = document.createElement('span');
        bar.className = 'letter-progress-bar';
        const fill = document.createElement('span');
        fill.className = 'letter-progress-fill';
        fill.style.width = pct.toFixed(1) + '%';
        bar.appendChild(fill);
        progress.append(label, bar);
        const hint = document.createElement('p');
        hint.className = 'letter-hint';
        hint.textContent = inProgress
          ? '수취인에게 소포를 배달하면 조각을 한 개 얻습니다. 그 자리에서 열어보면 조각은 사라집니다.'
          : '앞 편지를 완성하면 조각이 이어집니다.';
        card.append(progress, hint);
      }
      list.appendChild(card);
    }
    return list;
  }

  /* ---------------- 배달 일지 (최고 기록 · 업적) ---------------- */

  /**
   * 배달 일지 화면 바인딩 — 상단 탭 2종과 화면 진입 이벤트만 처리한다.
   * 목록 DOM은 화면에 들어올 때마다 다시 그린다(기록·해금 상태가 바뀌었을 수 있다).
   */
  private bindJournalUi(): void {
    const tabs = document.getElementById('journal-tabs');
    tabs?.addEventListener('click', (e: MouseEvent) => {
      const btn = (e.target as HTMLElement | null)?.closest<HTMLButtonElement>('.codex-tab');
      if (!btn) return;
      const tab = btn.dataset.journalTab;
      if (!isJournalTab(tab) || tab === this.journalTab) return;
      this.journalTab = tab;
      this.renderJournalScreen();
      const body = document.getElementById('journal-body');
      if (body) body.scrollTop = 0;
    });
    window.addEventListener(MENU_SCREEN_EVENT, (e: Event) => {
      const detail = (e as CustomEvent<{ screen?: string }>).detail;
      if (detail?.screen !== 'journal') return;
      this.renderJournalScreen();
      const body = document.getElementById('journal-body');
      if (body) body.scrollTop = 0;
    });
  }

  private renderJournalScreen(): void {
    const tabs = document.querySelectorAll<HTMLButtonElement>('#journal-tabs .codex-tab');
    tabs.forEach((btn) => {
      const active = btn.dataset.journalTab === this.journalTab;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    const body = document.getElementById('journal-body');
    if (!body) return;
    renderJournal(body, this.journalTab, this.save.data);
  }

  /** 런 중 업적 확인용 이번 판 기여분 (아직 저장에 반영되지 않은 값) */
  private runDeltas(): {
    survivalSec: number; kills: number; deliveries: number; fieldItems: number;
    fevers: number; evolutions: number; evolvedWeapons: number;
  } {
    return {
      survivalSec: this.gameTime,
      kills: this.journalRun.kills,
      deliveries: this.journalRun.deliveries,
      fieldItems: this.journalRun.fieldItems,
      fevers: this.journalRun.fevers,
      evolutions: this.journalRun.evolutions,
      evolvedWeapons: this.journalRun.evolvedWeapons,
    };
  }

  /**
   * 런 중 기념 우표 지급 공통 경로 — 실제 지급량을 돌려주므로 토스트·모달이
   * 상한(파괴물 rewardStampCapPerRun)에 걸린 경우에도 표기값이 맞는다.
   */
  private addRunStamps(amount: number): number {
    if (amount <= 0) return 0;
    const granted = Math.floor(amount);
    this.save.addStamps(granted);
    this.runStampsGained += granted;
    // PR #122 HUD 펀치 — 우표 칩 통 튀어오름
    this.punchHud('game-stamps', 'hud-punch-pop');
    return granted;
  }

  /**
   * 아직 해금되지 않은 업적 중 조건을 채운 것을 즉시 해금하고 기념 우표를 1회 지급한다.
   * 해금 상태는 addStamps의 묶어 저장(flush 포함)에 함께 남는다(중복 지급 방지는 unlocked 키).
   * live=false 는 누적 기록에 이미 이번 판이 반영된 뒤(런 종료) 호출할 때 — 이중 집계 방지.
   */
  private grantAchievements(live = true): AchievementDef[] {
    const view = buildRecordView(this.save.data, live ? this.runDeltas() : undefined);
    const news = findNewlyUnlocked(view, this.save.data.achievements.unlocked);
    for (const def of news) {
      if (this.save.data.achievements.unlocked[def.id]) continue;
      this.save.data.achievements.unlocked[def.id] = new Date().toISOString();
      this.addRunStamps(def.reward);
      this.runNewAchievements.push(def);
    }
    if (news.length > 0) this.hudCache = '';
    return news;
  }

  /**
   * 숙련 의뢰 판정 — 이번 판 배달원의 의뢰 하나만 본다(0.5초 주기).
   * 조건을 채우면 메타 세이브(mastery.completed)에 즉시 저장하고 토스트 1회만 띄운다.
   * 이미 완료한 의뢰·다른 배달원의 의뢰는 알리지 않는다(중복 달성 알림 방지).
   * 보상은 완료 1회뿐 — 기념 우표 rewardStamps(50) 지급 + 칭호 + 전용 퍼크 즉시 적용.
   * 완료 기록이 생기면 다시 판정되지 않으므로 우표는 중복 지급되지 않는다.
   */
  private checkMastery(): void {
    if (!this.started || this.over) return;
    const def = masteryForCharacter(this.cfg.game.characters[this.selectedCharacterIdx()].id);
    if (def === null) return;
    if (this.save.data.mastery.completed[def.id]) return;
    const weapons = this.ownedWeapons();
    if (weapons > this.masteryRun.maxWeapons) this.masteryRun.maxWeapons = weapons;
    this.masteryRun.weapons = weapons;
    this.masteryRun.elapsedSec = this.gameTime;
    if (!def.done(this.masteryRun)) return;
    this.save.data.mastery.completed[def.id] = new Date().toISOString();
    // 완료 1회 보상: 기념 우표 +50 (업적과 같은 addRunStamps 경로 → 이번 판 획득 합계에도 잡힌다)
    const grantedStamps = this.addRunStamps(def.rewardStamps);
    this.save.save();
    this.runNewMastery.push(def);
    // 배달원 전용 퍼크를 판 도중에 완료해도 즉시 적용한다
    this.recomputeStats();
    this.hudCache = '';
  }

  /** skill-icons.png를 자르지 않고 <img>로 표시하기 위한 크롭 이미지 (naturalWidth = 원본 512) */
  private buildCodexSkillImg(iconId: string, cellPx: number): HTMLElement | null {
    const frame = getSkillIconFrame(iconId);
    if (!frame) return null;
    const img = document.createElement('img');
    img.className = 'codex-skill-img';
    img.src = SKILL_ICONS_URL;
    img.alt = '';
    img.draggable = false;
    img.dataset.icon = iconId;
    img.style.width = (frame.cols * cellPx) + 'px';
    img.style.height = (frame.rows * cellPx) + 'px';
    img.style.left = (-frame.col * cellPx) + 'px';
    img.style.top = (-frame.row * cellPx) + 'px';
    return img;
  }

  private createCodexIcon(iconId: string, size: 'xl' | 'lg' | 'sm'): HTMLElement {
    const box = document.createElement('span');
    box.className = size === 'xl' ? 'codex-ico codex-ico-xl'
      : size === 'lg' ? 'codex-ico' : 'codex-ico codex-ico-sm';
    if (isEvoIconFallback(iconId)) box.classList.add('evo');
    const parts = fusionIconParts(iconId);
    if (parts) box.classList.add('evo', 'fusion');
    const clip = document.createElement('span');
    clip.className = 'codex-icon-clip';
    const cellPx = size === 'xl' ? CODEX_ICON_XL_CELL_PX : size === 'lg' ? CODEX_ICON_CELL_PX : CODEX_ICON_SM_CELL_PX;
    const img = this.buildCodexSkillImg(iconId, cellPx);
    if (img) clip.appendChild(img);
    box.appendChild(clip);
    if (parts) {
      // 합체 아이콘: 둘째 무기 아이콘을 작게 겹쳐 표시 (신규 제작 없음)
      const subPx = Math.max(8, Math.round(cellPx * 0.5));
      const sub = document.createElement('span');
      sub.className = 'codex-fusion-sub';
      sub.style.width = subPx + 'px';
      sub.style.height = subPx + 'px';
      const subImg = this.buildCodexSkillImg(parts[1], subPx);
      if (subImg) sub.appendChild(subImg);
      box.appendChild(sub);
      const sec = getFusionSecondaryFrame(iconId);
      if (sec) {
        box.style.setProperty('--icon2-col', String(sec.col));
        box.style.setProperty('--icon2-row', String(sec.row));
      }
    }
    return box;
  }

  /**
   * 아직 발견하지 못한 도감 항목의 아이콘 — 실제 아이콘 대신 굵은 물음표 박스.
   * 크기는 발견한 항목의 아이콘과 같아 카드 레이아웃이 흔들리지 않는다.
   */
  private createCodexUnknownIcon(size: 'xl' | 'lg' | 'sm'): HTMLElement {
    const box = document.createElement('span');
    box.className = 'codex-ico is-unknown'
      + (size === 'sm' ? ' codex-ico-sm' : size === 'xl' ? ' codex-ico-xl' : '');
    box.setAttribute('aria-hidden', 'true');
    box.textContent = '?';
    return box;
  }

  /** 아직 마주치지 못한 적·보스의 실루엣 자리 — 아트 대신 물음표 박스 */
  private createCodexUnknownMonster(): HTMLElement {
    const box = document.createElement('span');
    box.className = 'codex-monster is-unknown';
    box.setAttribute('aria-hidden', 'true');
    box.textContent = '?';
    return box;
  }

  /** atlas-v2.png의 Pose1 프레임 trim 영역을 64px 상자 안에 맞춰 크롭 표시하는 <img> */
  private buildCodexAtlasImg(frameName: string): HTMLElement {
    const box = document.createElement('span');
    box.className = 'codex-monster';
    const rect = getAtlasFrameRect(frameName);
    if (!rect) return box;
    const scale = CODEX_ATLAS_FIT_PX / Math.max(rect.w, rect.h);
    const img = document.createElement('img');
    img.className = 'codex-atlas-img';
    img.src = ATLAS_V2_URL;
    img.alt = '';
    img.draggable = false;
    img.dataset.frame = frameName;
    img.style.width = (ATLAS_V2_WIDTH * scale).toFixed(2) + 'px';
    img.style.height = (ATLAS_V2_HEIGHT * scale).toFixed(2) + 'px';
    img.style.left = ((CODEX_ATLAS_BOX_PX - rect.w * scale) / 2 - rect.x * scale).toFixed(2) + 'px';
    img.style.top = ((CODEX_ATLAS_BOX_PX - rect.h * scale) / 2 - rect.y * scale).toFixed(2) + 'px';
    // 바깥 상자와 같은 크기의 클리핑 래퍼 — 잠긴 배달원 실루엣 필터를 이 프레임에만 적용한다
    const clip = document.createElement('span');
    clip.className = 'codex-monster-clip';
    clip.appendChild(img);
    box.appendChild(clip);
    return box;
  }

  /**
   * 조합 한 칸: [작은 아이콘 + 이름] (무기 / 보조 장비 / 진화 무기 공용).
   * unknown=true(도감 미발견 재료·결과)면 실제 아이콘·이름 대신 ? 박스 하나만 둔다 (??? 글자 중복 없음).
   */
  private makeCodexRecipePart(iconId: string, name: string, extraClass = '', unknown = false): HTMLElement {
    const part = document.createElement('span');
    part.className = 'codex-part' + (extraClass ? ' ' + extraClass : '') + (unknown ? ' is-unknown' : '');
    part.appendChild(unknown ? this.createCodexUnknownIcon('sm') : this.createCodexIcon(iconId, 'sm'));
    if (!unknown) {
      const nameEl = document.createElement('span');
      nameEl.className = 'codex-part-name';
      nameEl.textContent = name;
      part.appendChild(nameEl);
    }
    return part;
  }

  /**
   * 도감 무기 탭 — 우표첩 아이콘 격자 (PR #166).
   * 「승급 무기」 섹션: 기본 무기 54종 + 각 기본 무기의 승급 무기 54종(evo:<id>) = 108칸.
   * 「결합 무기」 섹션: 결합 무기 24종(fusionOnly) = 24칸 → 모두 132칸.
   * 발견한 칸은 실제 아이콘만, 미발견 칸은 ? 만 — 칸을 누르면 하단 상세 시트가 열린다.
   */
  private buildCodexWeapons(): HTMLElement {
    const g = this.cfg.game;
    const wrap = document.createElement('div');
    wrap.className = 'codex-weapon-sections';

    const evoHeading = document.createElement('h3');
    evoHeading.className = 'codex-subhead is-evo';
    evoHeading.textContent = '승급 무기';
    wrap.appendChild(evoHeading);

    const grid = document.createElement('div');
    grid.className = 'codex-stamp-grid';
    grid.dataset.category = 'weapon';
    for (let i = 0; i < g.weapons.length; i++) {
      const w = g.weapons[i];
      if (w.fusionOnly === true) continue; // 결합 무기는 아래 「결합 무기」 섹션에서 그린다
      grid.appendChild(this.makeCodexStampCell('base', w.id, w.id, w.name,
        this.isDiscovered('weapons', w.id), this.isRouteLinkWeapon(w)));
      const evo = this.evolutionByWeapon[i];
      if (evo) {
        grid.appendChild(this.makeCodexStampCell('evo', w.id, 'evo:' + w.id, evo.name,
          this.isDiscovered('evolutions', 'evo:' + w.id), this.isRouteLinkWeapon(w)));
      }
    }
    wrap.appendChild(grid);

    if (this.fusionIdxList.length === 0) return wrap;
    const heading = document.createElement('h3');
    heading.className = 'codex-subhead is-fusion';
    heading.textContent = '결합 무기';
    wrap.appendChild(heading);

    const fgrid = document.createElement('div');
    fgrid.className = 'codex-stamp-grid codex-stamp-grid-fusions';
    fgrid.dataset.category = 'fusion';
    for (const fi of this.fusionIdxList) {
      const w = g.weapons[fi];
      const f = this.fusionByWeapon[fi]!;
      fgrid.appendChild(this.makeCodexStampCell('fusion', w.id, 'fuse:' + f.weaponA + '+' + f.weaponB, f.name,
        this.isDiscovered('weapons', w.id), this.isRouteLinkWeapon(w)));
    }
    wrap.appendChild(fgrid);
    return wrap;
  }

  /**
   * 우표첩 격자 한 칸 — 실제 button(키보드 Enter/Space 동작).
   * 발견: 실제 아이콘(+ 「배달 노선」 무기는 발견 시에만 작은 노선 표시) · 미발견: ? 하나만.
   */
  private makeCodexStampCell(kind: 'base' | 'evo' | 'fusion', weaponId: string, iconId: string,
    name: string, known: boolean, routeLink: boolean): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'codex-stamp' + (kind === 'base' ? '' : ' is-' + kind) + (known ? ' is-found' : ' is-unknown');
    btn.dataset.codexCell = kind;
    btn.dataset.weaponId = weaponId;
    btn.dataset.discovered = known ? 'true' : 'false';
    const kindLabel = kind === 'evo' ? '승급' : kind === 'fusion' ? '결합' : '기본';
    btn.setAttribute('aria-label', known ? name + ' — ' + kindLabel + (routeLink ? ' · 배달 노선' : '') : '???');
    if (known) {
      btn.appendChild(this.createCodexIcon(iconId, 'xl'));
      if (routeLink) {
        const route = document.createElement('span');
        route.className = 'codex-stamp-route';
        route.setAttribute('aria-hidden', 'true');
        route.appendChild(createCodexBadgeIcon('route'));
        btn.appendChild(route);
      }
    } else {
      const q = document.createElement('span');
      q.className = 'codex-stamp-q';
      q.setAttribute('aria-hidden', 'true');
      q.textContent = '?';
      btn.appendChild(q);
    }
    return btn;
  }

  /** 격자 칸 → 하단 상세 시트. 미발견 칸은 ??? 표시만(스포일러·문장 없음) */
  private openCodexWeaponSheet(cell: HTMLElement): void {
    const layer = document.getElementById('codex-weapon-sheet');
    const titleEl = document.getElementById('codex-sheet-title');
    const badgeEl = document.getElementById('codex-sheet-badge');
    const bodyEl = document.getElementById('codex-sheet-body');
    if (!layer || !titleEl || !badgeEl || !bodyEl) return;
    const kind = cell.dataset.codexCell;
    if (kind !== 'base' && kind !== 'evo' && kind !== 'fusion') return;
    const g = this.cfg.game;
    const weaponIdx = g.weapons.findIndex((w) => w.id === cell.dataset.weaponId);
    if (weaponIdx < 0) return;
    const w = g.weapons[weaponIdx];
    const known = cell.dataset.discovered === 'true';

    for (const other of document.querySelectorAll<HTMLElement>('#codex-body .codex-stamp.is-selected')) other.classList.remove('is-selected');
    cell.classList.add('is-selected');
    this.codexWeaponSheetTrigger = cell;
    document.getElementById('codex-sheet-route')?.remove();
    bodyEl.textContent = '';
    badgeEl.textContent = '';
    badgeEl.className = 'codex-badge codex-sheet-badge hidden';
    bodyEl.classList.remove('is-unknown');

    if (!known) {
      titleEl.textContent = '???';
      bodyEl.classList.add('is-unknown');
    } else if (kind === 'fusion') {
      const f = this.fusionByWeapon[weaponIdx];
      if (!f) return;
      this.fillCodexSheetBadge(badgeEl, 'fusion');
      if (this.isRouteLinkWeapon(w)) this.appendCodexSheetRouteBadge(badgeEl);
      titleEl.textContent = f.name;
      const desc = document.createElement('p');
      desc.className = 'codex-sheet-desc';
      appendHighlightedText(desc, f.desc);
      bodyEl.appendChild(desc);
      const a = this.fusionPairA[weaponIdx];
      const b = this.fusionPairB[weaponIdx];
      if (a >= 0 && b >= 0) {
        const wa = g.weapons[a];
        const wb = g.weapons[b];
        bodyEl.appendChild(this.makeCodexSheetFormula([
          [wa.id, wa.name, this.isDiscovered('weapons', wa.id), false],
          [wb.id, wb.name, this.isDiscovered('weapons', wb.id), false],
          ['fuse:' + f.weaponA + '+' + f.weaponB, f.name, true, true],
        ]));
      }
    } else {
      const evo = this.evolutionByWeapon[weaponIdx];
      const isEvoCell = kind === 'evo' && evo !== null;
      this.fillCodexSheetBadge(badgeEl, isEvoCell ? 'evo' : 'base');
      if (this.isRouteLinkWeapon(w)) this.appendCodexSheetRouteBadge(badgeEl);
      titleEl.textContent = isEvoCell ? evo!.name : w.name;
      const desc = document.createElement('p');
      desc.className = 'codex-sheet-desc';
      appendHighlightedText(desc, w.role);
      bodyEl.appendChild(desc);
      if (evo) {
        const pIdx = this.evoPassiveIdx[weaponIdx];
        const passive = pIdx >= 0 ? g.passives[pIdx] : null;
        const passiveId = passive ? passive.id : evo.passiveId;
        bodyEl.appendChild(this.makeCodexSheetFormula([
          [w.id, w.name, this.isDiscovered('weapons', w.id), false],
          [passiveId, passive ? passive.name : passiveId, this.isDiscovered('passives', passiveId), false],
          ['evo:' + w.id, evo.name, this.isDiscovered('evolutions', 'evo:' + w.id), true],
        ]));
      }
    }

    layer.classList.remove('hidden');
    this.codexWeaponSheetOpen = true;
    document.getElementById('btn-codex-sheet-close')?.focus({ preventScroll: true });
  }

  /** 상세 시트 머리 분류 배지 — 기본 / 승급(별) / 결합(두 갈래) */
  private fillCodexSheetBadge(badge: HTMLElement, kind: 'base' | 'evo' | 'fusion'): void {
    badge.className = 'codex-badge codex-sheet-badge';
    if (kind === 'evo') {
      badge.classList.add('is-evo');
      badge.textContent = '승급';
      badge.prepend(createCodexBadgeIcon('evo'));
    } else if (kind === 'fusion') {
      badge.classList.add('is-fusion');
      badge.textContent = '결합';
      badge.prepend(createCodexBadgeIcon('fusion'));
    } else {
      badge.classList.add('is-base');
      badge.textContent = '기본';
    }
  }

  /** 상세 시트 「배달 노선」 배지 — 발견한 route-link 무기에만 붙는다 */
  private appendCodexSheetRouteBadge(badge: HTMLElement): void {
    const routeBadge = document.createElement('span');
    routeBadge.id = 'codex-sheet-route';
    routeBadge.className = 'codex-badge codex-sheet-badge is-route';
    routeBadge.textContent = '배달 노선';
    routeBadge.prepend(createCodexBadgeIcon('route'));
    badge.insertAdjacentElement('afterend', routeBadge);
  }

  /** 상세 시트 조합식 한 줄 — [아이콘+이름] + [아이콘+이름] → [결과]. 미발견 재료·결과는 ? 박스 하나만 */
  private makeCodexSheetFormula(parts: [string, string, boolean, boolean][]): HTMLElement {
    const row = document.createElement('div');
    row.className = 'codex-sheet-formula';
    const ops = ['+', '→'];
    parts.forEach(([iconId, name, known, isResult], i) => {
      if (i > 0) {
        const op = document.createElement('span');
        op.className = 'codex-sheet-op';
        op.setAttribute('aria-hidden', 'true');
        op.textContent = ops[i - 1] ?? '+';
        row.appendChild(op);
      }
      const item = document.createElement('span');
      item.className = 'codex-sheet-item' + (isResult ? ' is-result' : '') + (known ? '' : ' is-unknown');
      item.appendChild(known ? this.createCodexIcon(iconId, 'xl') : this.createCodexUnknownIcon('xl'));
      if (known) {
        const label = document.createElement('span');
        label.className = 'codex-sheet-name';
        label.textContent = name;
        item.appendChild(label);
      }
      row.appendChild(item);
    });
    return row;
  }

  /** 하단 상세 시트 닫기 — 선택 강조를 풀고 누른 칸으로 포커스를 돌려준다 */
  private closeCodexWeaponSheet(): void {
    if (!this.codexWeaponSheetOpen) return;
    this.codexWeaponSheetOpen = false;
    document.getElementById('codex-weapon-sheet')?.classList.add('hidden');
    document.getElementById('codex-sheet-route')?.remove();
    for (const el of document.querySelectorAll<HTMLElement>('#codex-body .codex-stamp.is-selected')) el.classList.remove('is-selected');
    const trigger = this.codexWeaponSheetTrigger;
    this.codexWeaponSheetTrigger = null;
    if (trigger && trigger.isConnected) trigger.focus({ preventScroll: true });
  }

  /** 도감 조합표 블록 머리(진화 조합 / 합체 조합 / 재료 무기) */
  private makeCodexRecipeBlock(title: string): HTMLElement {
    const block = document.createElement('div');
    block.className = 'codex-recipe-block';
    const head = document.createElement('div');
    head.className = 'codex-recipe-block-title';
    head.textContent = title;
    block.appendChild(head);
    return block;
  }

  /** 도감 조합식 한 줄 — [아이콘+이름] + [아이콘+이름] → [아이콘+이름] */
  private makeCodexRecipeLine(parts: [string, string, string, boolean?][]): HTMLElement {
    const row = document.createElement('div');
    row.className = 'codex-recipe-row';
    const ops = ['+', '→'];
    parts.forEach(([iconId, name, extraClass, unknown], i) => {
      if (i > 0) {
        const op = document.createElement('span');
        op.className = 'codex-op' + (i === parts.length - 1 ? ' codex-arrow' : '');
        op.textContent = ops[i - 1] ?? '+';
        row.appendChild(op);
      }
      row.appendChild(this.makeCodexRecipePart(iconId, name, extraClass, unknown === true));
    });
    return row;
  }

  /**
   * 도감 무기 카드 드로어 — 그 무기로 진행할 수 있는 조합표
   * (1:1 진화 조합 + 이 무기가 재료로 참여하는 합체 조합식 전부 · 미발견 재료는 ? / ??? 마스킹)
   */
  private buildCodexWeaponDrawer(weaponIdx: number): HTMLElement {
    const g = this.cfg.game;
    const w = g.weapons[weaponIdx];
    const recipes = this.weaponRecipesFor(weaponIdx, { maskUnowned: false });
    const drawer = document.createElement('div');
    drawer.className = 'codex-recipe-drawer';
    drawer.dataset.weaponId = w.id;
    drawer.setAttribute('role', 'region');
    drawer.setAttribute('aria-label', w.name + ' 진행 가능한 조합표');
    if (!recipes.evo && recipes.fusions.length === 0) {
      const none = document.createElement('div');
      none.className = 'codex-recipe-none';
      none.textContent = '진행 가능한 조합식이 없습니다.';
      drawer.appendChild(none);
      return drawer;
    }
    const evoBlock = this.makeCodexRecipeBlock('승급 조합');
    if (recipes.evo) {
      const pIdx = recipes.passiveIdx;
      const passive = pIdx >= 0 ? g.passives[pIdx] : null;
      const passiveId = passive ? passive.id : recipes.evo.passiveId;
      const passiveKnown = this.isDiscovered('passives', passiveId);
      const evoKnown = this.isDiscovered('evolutions', 'evo:' + w.id);
      evoBlock.appendChild(this.makeCodexRecipeLine([
        [w.id, w.name, ''],
        [passiveId, passive ? passive.name : passiveId, '', !passiveKnown],
        ['evo:' + w.id, recipes.evo.name, 'codex-part-evo', !evoKnown],
      ]));
    } else {
      const none = document.createElement('div');
      none.className = 'codex-recipe-none';
      none.textContent = '승급 없음';
      evoBlock.appendChild(none);
    }
    drawer.appendChild(evoBlock);
    const fusBlock = this.makeCodexRecipeBlock('결합 조합');
    if (recipes.fusions.length > 0) {
      for (const fi of recipes.fusions) {
        const f = this.fusionByWeapon[fi];
        if (!f) continue;
        const a = this.fusionPairA[fi]; const b = this.fusionPairB[fi];
        if (a < 0 || b < 0) continue;
        const wa = g.weapons[a]; const wb = g.weapons[b];
        const fusionKnown = this.isDiscovered('weapons', g.weapons[fi].id);
        fusBlock.appendChild(this.makeCodexRecipeLine([
          [wa.id, wa.name, '', !this.isDiscovered('weapons', wa.id)],
          [wb.id, wb.name, '', !this.isDiscovered('weapons', wb.id)],
          ['fuse:' + f.weaponA + '+' + f.weaponB, f.name, 'codex-part-evo', !fusionKnown],
        ]));
      }
    } else {
      const none = document.createElement('div');
      none.className = 'codex-recipe-none';
      none.textContent = '참여하는 결합 조합식 없음';
      fusBlock.appendChild(none);
    }
    drawer.appendChild(fusBlock);
    return drawer;
  }

  /** 도감 합체 카드 드로어 — 합체 조합식 + 재료 무기 2종의 정보(역할·진화 조합) */
  private buildCodexFusionDrawer(fusionIdx: number): HTMLElement {
    const g = this.cfg.game;
    const f = this.fusionByWeapon[fusionIdx];
    const drawer = document.createElement('div');
    drawer.className = 'codex-recipe-drawer';
    drawer.setAttribute('role', 'region');
    if (!f) return drawer;
    const a = this.fusionPairA[fusionIdx]; const b = this.fusionPairB[fusionIdx];
    drawer.dataset.weaponId = f.weaponId;
    drawer.setAttribute('aria-label', f.name + ' 결합 조합식 상세');
    if (a < 0 || b < 0) return drawer;
    const wa = g.weapons[a]; const wb = g.weapons[b];
    const fusBlock = this.makeCodexRecipeBlock('결합 조합');
    const fusionKnown = this.isDiscovered('weapons', f.weaponId);
    fusBlock.appendChild(this.makeCodexRecipeLine([
      [wa.id, wa.name, '', !this.isDiscovered('weapons', wa.id)],
      [wb.id, wb.name, '', !this.isDiscovered('weapons', wb.id)],
      ['fuse:' + f.weaponA + '+' + f.weaponB, f.name, 'codex-part-evo', !fusionKnown],
    ]));
    drawer.appendChild(fusBlock);
    const matBlock = this.makeCodexRecipeBlock('재료 무기');
    const mats: [number, WeaponDef][] = [[a, wa], [b, wb]];
    for (const [mi, mw] of mats) {
      const line = document.createElement('div');
      line.className = 'codex-recipe-mat';
      const mwKnown = this.isDiscovered('weapons', mw.id);
      line.appendChild(this.makeCodexRecipePart(mw.id, mw.name, '', !mwKnown));
      const note = document.createElement('span');
      note.className = 'codex-recipe-mat-note';
      const evo = this.evolutionByWeapon[mi];
      if (evo) {
        const pIdx = this.evoPassiveIdx[mi];
        const passive = pIdx >= 0 ? g.passives[pIdx] : null;
        const passiveId = passive ? passive.id : evo.passiveId;
        const passiveKnown = this.isDiscovered('passives', passiveId);
        const evoKnown = this.isDiscovered('evolutions', 'evo:' + mw.id);
        note.textContent = '승급: ' + (mwKnown ? mw.name : '???') + ' + '
          + (passiveKnown ? (passive ? passive.name : passiveId) : '???') + ' → ' + (evoKnown ? evo.name : '???');
      } else {
        note.textContent = '승급 없음';
      }
      line.appendChild(note);
      matBlock.appendChild(line);
    }
    drawer.appendChild(matBlock);
    return drawer;
  }

  private buildCodexPassives(): HTMLElement {
    const g = this.cfg.game;
    const grid = document.createElement('div');
    grid.className = 'codex-list codex-grid-passives';
    for (const p of g.passives) {
      const known = this.isDiscovered('passives', p.id);
      const card = document.createElement('article');
      card.className = 'codex-card codex-passive-card' + (known ? '' : ' is-unknown');
      card.dataset.passiveId = p.id;
      card.dataset.discovered = known ? 'true' : 'false';

      const head = document.createElement('div');
      head.className = 'codex-card-head';
      head.appendChild(known ? this.createCodexIcon(p.id, 'lg') : this.createCodexUnknownIcon('lg'));
      const titleWrap = document.createElement('div');
      titleWrap.className = 'codex-card-title';
      const name = document.createElement('div');
      name.className = 'codex-name';
      name.textContent = known ? p.name : '???';
      const desc = document.createElement('div');
      desc.className = 'codex-desc';
      if (known) appendHighlightedText(desc, p.desc);
      else desc.textContent = '아직 손에 넣지 못한 장비입니다.';
      titleWrap.append(name, desc);
      head.appendChild(titleWrap);
      card.appendChild(head);

      if (known) {
        const links = document.createElement('div');
        links.className = 'codex-evlinks';
        const label = document.createElement('span');
        label.className = 'codex-recipe-label';
        label.textContent = '승급 무기';
        links.appendChild(label);
        let count = 0;
        for (let i = 0; i < g.weapons.length; i++) {
          const evo = this.evolutionByWeapon[i];
          if (!evo || evo.passiveId !== p.id) continue;
          const w = g.weapons[i];
          const row = document.createElement('div');
          row.className = 'codex-evlink';
          row.dataset.weaponId = w.id;
          row.appendChild(this.makeCodexRecipePart(w.id, w.name, '', !this.isDiscovered('weapons', w.id)));
          const arrow = document.createElement('span');
          arrow.className = 'codex-op codex-arrow';
          arrow.textContent = '→';
          row.appendChild(arrow);
          row.appendChild(this.makeCodexRecipePart('evo:' + w.id, evo.name, 'codex-part-evo',
            !this.isDiscovered('evolutions', 'evo:' + w.id)));
          links.appendChild(row);
          count++;
        }
        if (count === 0) {
          const none = document.createElement('span');
          none.className = 'codex-none';
          none.textContent = '승급 무기 없음';
          links.appendChild(none);
        }
        card.appendChild(links);
      }
      grid.appendChild(card);
    }
    return grid;
  }

  private buildCodexEnemies(): HTMLElement {
    const g = this.cfg.game;
    const wrap = document.createElement('div');
    wrap.className = 'codex-enemy-sections';

    // PR #114: 일반 적은 맵별 전용 — 스테이지별로 소제목 섹션을 나눈다(spawnWeightMul > 0인 적이 그 맵의 적).
    const addSection = (stageId: string, headingClass: string, title: string,
      found: number, total: number): HTMLElement => {
      const section = document.createElement('section');
      section.className = 'codex-enemy-section';
      section.dataset.stage = stageId;
      const head = document.createElement('h3');
      head.className = 'codex-subhead is-stage ' + headingClass;
      const titleEl = document.createElement('span');
      titleEl.className = 'codex-subhead-title';
      titleEl.textContent = title;
      const countEl = document.createElement('span');
      countEl.className = 'codex-subhead-count';
      countEl.textContent = '발견 ' + found + '/' + total + '종';
      head.append(titleEl, countEl);
      const grid = document.createElement('div');
      grid.className = 'codex-list codex-grid-enemies';
      section.append(head, grid);
      wrap.appendChild(section);
      return grid;
    };

    const addCard = (grid: HTMLElement, kind: 'normal' | 'elite' | 'boss', name: string,
      artFrame: string, desc: string, known: boolean, stageId: string): void => {
      const card = document.createElement('article');
      card.className = 'codex-card codex-monster-card is-' + kind + (known ? '' : ' is-unknown');
      card.dataset.kind = kind;
      card.dataset.stage = stageId;
      card.dataset.artFrame = artFrame;
      card.dataset.discovered = known ? 'true' : 'false';
      card.appendChild(known ? this.buildCodexAtlasImg(artFrame) : this.createCodexUnknownMonster());

      const titleWrap = document.createElement('div');
      titleWrap.className = 'codex-card-title';
      const row = document.createElement('div');
      row.className = 'codex-badge-row';
      const badge = document.createElement('span');
      badge.className = 'codex-badge is-' + kind;
      badge.textContent = kind === 'normal' ? '일반 적' : kind === 'elite' ? '엘리트' : '보스';
      const nameEl = document.createElement('span');
      nameEl.className = 'codex-name';
      nameEl.textContent = known ? name : '???';
      row.append(badge, nameEl);
      const descEl = document.createElement('div');
      descEl.className = 'codex-desc';
      if (known) appendHighlightedText(descEl, desc);
      else descEl.textContent = '아직 마주치지 못한 적입니다.';
      titleWrap.append(row, descEl);
      card.appendChild(titleWrap);
      grid.appendChild(card);
    };

    const fastEliteText = STAGES.filter((s) => s.eliteFirstMul !== 1)
      .map((s) => s.name + ' ' + Math.round(g.spawn.eliteFirstSec * s.eliteFirstMul) + '초')
      .join(' · ');
    // 등장 시각 라벨: 0/60/180초 → '0분/1분/3분', 150초 → '2분 30초'
    const timeLabel = (sec: number): string => {
      const m = Math.floor(sec / 60); const s = sec % 60;
      return s === 0 ? m + '분' : m + '분 ' + s + '초';
    };
    const tun = g.tuning;
    const normalDesc = (e: typeof g.enemies[number], at: string): string => {
      if (e.id === 'crumpled_letter') {
        return at + '부터 시간 우체국 본관에만 등장하는 기본 적. 가볍고 빠르게 다가옵니다.';
      } else if (e.id === 'torn_photo') {
        return at + '부터 시간 우체국 본관에만 등장. 좌우로 지그재그 접근합니다.';
      } else if (e.id === 'ink_blob') {
        return at + '부터 시간 우체국 본관에만 등장. 느리지만 체력이 높고, 처치하면 플레이어를 느리게 하는 감속 웅덩이를 남깁니다.';
      } else if (e.id === 'spam_flyer') {
        return at + '부터 시간 우체국 본관에만 등장. 멀리서 탄을 발사합니다.';
      } else if (e.id === 'sealed_wax') {
        return at + '부터 시간 우체국 본관에만 등장. 중거리에서 끈적한 봉인 왁스 탄을 발사하며, 맞으면 '
          + tun.sealedWaxSlowSec + '초 동안 이동 속도가 '
          + Math.round(tun.sealedWaxSlowFactor * 100) + '% 느려집니다.';
      } else if (e.id === 'expired_stamp') {
        return at + '부터 시간 우체국 본관에만 등장. 가냘프지만 빠른 유령으로, 추격 중 '
          + tun.expiredStampBurstPeriodSec + '초마다 잠시 순간 가속해 파고듭니다.';
      } else if (e.id === 'runaway_cart') {
        return at + '부터 시간 우체국 본관에만 등장. 가까이 오면 잠깐 멈칫하며 경고한 뒤 직선으로 고속 돌진하는 분류 카트입니다.';
      } else if (e.id === 'overdue_notice') {
        return at + '부터 시간 우체국 본관에만 등장. 박쥐 날개로 날아다니며 멀리서 붉은 도장 탄 '
          + tun.overdueFanShots + '발을 부채꼴로 발사하는 연체 독촉장입니다.';
      } else if (e.id === 'shredder_mite') {
        return at + '부터 시간 우체국 본관에만 등장. 톱니 입으로 종이를 물어뜯는 느리고 단단한 중장갑 탱커형으로, 넉백에 잘 밀리지 않고 쓰러질 때 종이 파편을 사방으로 뿜습니다.';
      } else if (e.id === 'broken_hourglass') {
        return at + '부터 시간 우체국 본관에만 등장. 주기적으로 시간을 왜곡해 빨라지며, 쓰러지면 반경 '
          + tun.brokenHourglassWaveRadiusPx + 'px 안의 다른 일반 적을 '
          + tun.brokenHourglassWaveSlowSec + '초 동안 멈춥니다.';
      } else if (e.id === 'janggye_scroll') {
        return at + '부터 조선 한양 거리에만 등장하는 기본 적. 가볍고 빠르며, 두루마리를 펄럭이며 초당 '
          + tun.janggyeScrollSwayFreqHz + '회 좌우 사인파로 흔들며 다가옵니다.';
      } else if (e.id === 'meokmul_dokkaebi') {
        return at + '부터 조선 한양 거리에만 등장. 체력·피해가 중간인 근접형으로, 넉백에 잘 밀리지 않으며 쓰러지면 먹물 웅덩이(플레이어 이동 속도 '
          + Math.round(tun.inkPuddleSlowFactor * 100) + '% 감소)를 남깁니다.';
      } else if (e.id === 'runaway_pabalma') {
        return at + '부터 조선 한양 거리에만 등장. 빠른 파발마로, '
          + tun.runawayPabalmaTriggerDistPx + 'px 안에 들면 '
          + tun.runawayPabalmaTelegraphSec + '초 경고 링을 보인 뒤 직선으로 돌진합니다(속도 '
          + tun.runawayPabalmaDashSpeedMul + '배, 쿨타임 ' + tun.runawayPabalmaCooldownSec + '초).';
      } else if (e.id === 'beacon_ember') {
        return at + '부터 조선 한양 거리에만 등장. 멀리서 붉은 불씨 탄을 '
          + tun.beaconEmberShots + '발 부채꼴로 발사하는 원거리 견제형입니다.';
      } else if (e.id === 'wanted_poster') {
        return at + '부터 서부 황야에만 등장하는 기본 적. 빠르게 다가오며, 펄럭이며 초당 '
          + tun.wantedPosterSwayFreqHz + '회 좌우 사인파로 흔들립니다.';
      } else if (e.id === 'tumble_mail') {
        return at + '부터 서부 황야에만 등장. '
          + tun.tumbleMailBurstPeriodSec + '초마다 ' + tun.tumbleMailBurstSec
          + '초 동안 ' + tun.tumbleMailBurstSpeedMul + '배로 가속하며 잔상을 남기고 굴러옵니다.';
      } else if (e.id === 'cactus_parcel') {
        return at + '부터 서부 황야에만 등장. 높은 체력의 중장갑형으로 넉백에 잘 밀리지 않고, 쓰러질 때 가시 파편 '
          + tun.cactusSpineCount + '개를 사방으로 발사합니다.';
      } else if (e.id === 'steam_loco_mob') {
        return at + '부터 서부 황야에만 등장하는 후반 강적. '
          + tun.steamLocoMobTriggerDistPx + 'px 안에 들면 ' + tun.steamLocoMobTelegraphSec
          + '초 증기 경고 후 직선으로 돌진합니다(속도 ' + tun.steamLocoMobDashSpeedMul + '배, 쿨타임 '
          + tun.steamLocoMobCooldownSec + '초).';
      } else if (e.id === 'bottle_mail') {
        return at + '부터 대항해 항구에만 등장하는 기본 적. 유리병을 타고 빠르게 다가오며, 초당 '
          + tun.bottleMailSwayFreqHz + '회 좌우 사인파(해류 드리프트)로 흔들립니다.';
      } else if (e.id === 'barnacle_parcel') {
        return at + '부터 대항해 항구에만 등장. 두꺼운 껍질의 중장갑형으로 넉백에 잘 밀리지 않고, 쓰러지면 미끄러운 물보라 웅덩이(플레이어 이동 속도 '
          + Math.round(tun.inkPuddleSlowFactor * 100) + '% 감소)를 남깁니다.';
      } else if (e.id === 'compass_crab') {
        return at + '부터 대항해 항구에만 등장. '
          + tun.compassCrabTriggerDistPx + 'px 안에 들면 ' + tun.compassCrabTelegraphSec
          + '초 옆걸음 경고 링을 보인 뒤 직선으로 돌진합니다(속도 '
          + tun.compassCrabDashSpeedMul + '배, 쿨타임 ' + tun.compassCrabCooldownSec + '초).';
      } else if (e.id === 'cannon_beacon') {
        return at + '부터 대항해 항구에만 등장. 멀리서 놋쇠 포탄을 '
          + tun.cannonBeaconShots + '발 부채꼴로 발사하는 원거리 견제형입니다.';
      } else if (e.id === 'data_packet') {
        return at + '부터 미래 궤도 우체국에만 등장하는 기본 적. 직선으로 빠르게 추격하며, '
          + tun.dataPacketBurstPeriodSec + '초마다 ' + tun.dataPacketBurstSec
          + '초 동안 ' + tun.dataPacketBurstSpeedMul + '배로 글리치 가속합니다.';
      } else if (e.id === 'spam_drone') {
        return at + '부터 미래 궤도 우체국에만 등장. 좌우로 흔들며 날아다니고(초당 '
          + tun.spamDroneSwayFreqHz + '회 사인파), 멀리서 보랏빛 신호 레이저를 발사합니다.';
      } else if (e.id === 'quarantine_bot') {
        return at + '부터 미래 궤도 우체국에만 등장. 넉백에 잘 밀리지 않는 중장갑형으로, 쓰러질 때 충격파로 반경 '
          + tun.quarantineShockRadiusPx + 'px 안의 다른 일반 적을 밀쳐냅니다.';
      } else if (e.id === 'chrono_glitch') {
        return at + '부터 미래 궤도 우체국에만 등장. ' + tun.chronoGlitchPeriodSec
          + '초 주기로 ' + tun.chronoGlitchBurstSec + '초 동안 ' + tun.chronoGlitchAccelSpeedMul
          + '배 가속과 ' + tun.chronoGlitchDecelSpeedMul + '배 감속을 오가며, 쓰러지면 반경 '
          + tun.chronoGlitchWaveRadiusPx + 'px 안의 다른 일반 적을 '
          + tun.chronoGlitchWaveSlowSec + '초 동안 멈춥니다.';
      }
      return at + '부터 등장하는 적.';
    };

    // 일반 적 26종: 맵별(본관 10 · 조선 한양 4 · 서부 황야 4 · 대항해 항구 4 · 미래 궤도 우체국 4) 전용 섹션으로 구분
    for (const stage of STAGES) {
      const list: typeof g.enemies = [];
      for (let i = 0; i < g.enemies.length; i++) {
        if ((stage.spawnWeightMul[i] ?? 0) > 0) list.push(g.enemies[i]);
      }
      const found = list.filter((e) => this.isDiscovered('enemies', e.id)).length;
      const grid = addSection(stage.id, 'is-stage-' + stage.id,
        stage.name + ' · 일반 적 ' + list.length + '종', found, list.length);
      for (const e of list) {
        addCard(grid, 'normal', e.name, e.artFrame, normalDesc(e, timeLabel(e.unlockSec)),
          this.isDiscovered('enemies', e.id), stage.id);
      }
    }

    // 엘리트 · 보스: 모든 근무지 공통
    const eliteNames = ['반송된 소포', '녹슨 우체통'];
    const eliteFound = g.eliteArtFrames.filter((f) => this.isDiscovered('elites', f)).length;
    const eliteGrid = addSection('elite', 'is-elite-group',
      '엘리트 · 모든 근무지 ' + g.eliteArtFrames.length + '종', eliteFound, g.eliteArtFrames.length);
    for (let i = 0; i < g.eliteArtFrames.length; i++) {
      const name = eliteNames[i] ?? '엘리트';
      const desc = i === 0
        ? '모든 근무지에서 ' + g.spawn.eliteFirstSec + '초부터 ' + g.spawn.eliteIntervalSec
          + '초마다 등장하는 엘리트. 처치하면 소포 상자가 나옵니다.'
          + (fastEliteText ? ' ' + fastEliteText + '부터 등장합니다.' : '')
        : '모든 근무지에서 반송된 소포와 번갈아 등장하는 엘리트. 처치하면 소포 상자가 나옵니다.';
      addCard(eliteGrid, 'elite', name, g.eliteArtFrames[i], desc,
        this.isDiscovered('elites', g.eliteArtFrames[i]), 'elite');
    }

    const phase1 = Math.round(g.tuning.bossPhase1HpRatio * 100);
    const phase2 = Math.round(g.tuning.bossPhase2HpRatio * 100);
    const bossFound = g.bosses.filter((b) => this.isDiscovered('bosses', b.id)).length;
    const bossWrap = document.createElement('section');
    bossWrap.className = 'codex-enemy-section';
    bossWrap.dataset.stage = 'boss';
    const bossHead = document.createElement('h3');
    bossHead.className = 'codex-subhead is-boss-group';
    const bossTitle = document.createElement('span');
    bossTitle.className = 'codex-subhead-title';
    bossTitle.textContent = '보스 · 모든 근무지 ' + g.bosses.length + '종';
    const bossCount = document.createElement('span');
    bossCount.className = 'codex-subhead-count';
    bossCount.textContent = '발견 ' + bossFound + '/' + g.bosses.length + '종';
    bossHead.append(bossTitle, bossCount);
    const bossGroups = document.createElement('div');
    bossGroups.className = 'codex-boss-groups';
    bossWrap.append(bossHead, bossGroups);
    wrap.appendChild(bossWrap);

    const bossDesc = (b: typeof g.bosses[number], at: string): string => {
      if (b.id === 'sorting_golem') {
        return '모든 근무지 ' + at + '에 등장하는 첫 보스. 돌진·조준 부채꼴 탄막·택배 비를 사용하며, 체력 '
          + phase1 + '%·' + phase2 + '%에서 공격이 빨라집니다.';
      } else if (b.id === 'return_king') {
        return '모든 근무지 ' + at + '에 등장하는 보스. 돌진·소포 낙하·도장 찍기를 사용하며, 체력 '
          + phase1 + '%·' + phase2 + '%에서 공격이 빨라집니다.';
      } else if (b.id === 'archive_warden') {
        return '모든 근무지 ' + at + '에 등장하는 후반 보스. 도장 찍기·방사형 탄막·소환·조준 부채꼴을 사용하며, 체력 '
          + phase1 + '%·' + phase2 + '%에서 공격이 빨라집니다.';
      } else if (b.id === 'forgetting_librarian') {
        return '시간 우체국 본관의 최종 보스. ' + at + '에 등장해 방사형 탄막·소환·조준 부채꼴을 사용합니다. 물리치면 즉시 배달 완료!';
      } else if (b.id === 'curfew_pabaldaegam') {
        return '조선 한양 거리의 최종 보스. ' + at + '에 등장해 빠른 연속 돌진·조준 부채꼴·도장 찍기를 사용합니다. 물리치면 즉시 배달 완료!';
      } else if (b.id === 'prairie_express_conductor') {
        return '서부 황야의 최종 보스. ' + at + '에 등장해 돌진·석탄 택배 비·부하 소환을 사용합니다. 물리치면 즉시 배달 완료!';
      } else if (b.id === 'storm_post_captain') {
        return '대항해 항구의 최종 보스. ' + at + '에 등장해 도장 찍기·방사형 탄막·부하 소환·조준 부채꼴을 사용합니다. 물리치면 즉시 배달 완료!';
      } else if (b.id === 'eternal_postmaster') {
        return '미래 궤도 우체국의 최종 보스. ' + at + '에 등장해 방사형 탄막·조준 부채꼴·부하 소환·도장 찍기·돌진을 사용합니다. 물리치면 즉시 배달 완료!';
      }
      return (b.stageId ? '이 맵의 최종 보스. ' : '모든 근무지에서 ') + at + '에 등장하는 보스.';
    };

    // 보스 8종 = 모든 근무지 공통 3종 + 맵별 13:00 최종 보스 1종(5개 맵) — 맵별 구분으로 묶어 보여 준다
    const addBossGroup = (groupId: string, headingClass: string, title: string, list: number[]): void => {
      let found = 0;
      for (const i of list) if (this.isDiscovered('bosses', g.bosses[i].id)) found++;
      const sub = document.createElement('section');
      sub.className = 'codex-enemy-section codex-boss-group';
      sub.dataset.bossGroup = groupId;
      const head = document.createElement('h4');
      head.className = 'codex-subhead is-stage ' + headingClass;
      const titleEl = document.createElement('span');
      titleEl.className = 'codex-subhead-title';
      titleEl.textContent = title;
      const countEl = document.createElement('span');
      countEl.className = 'codex-subhead-count';
      countEl.textContent = '발견 ' + found + '/' + list.length + '종';
      head.append(titleEl, countEl);
      const grid = document.createElement('div');
      grid.className = 'codex-list codex-grid-enemies';
      sub.append(head, grid);
      bossGroups.appendChild(sub);
      for (const i of list) {
        const b = g.bosses[i];
        addCard(grid, 'boss', b.name, b.artFrame, bossDesc(b, timeLabel(b.spawnSec)) + (BOSS_LORE[b.id] ? ' ' + BOSS_LORE[b.id] : ''),
          this.isDiscovered('bosses', b.id), b.stageId ?? 'common');
      }
    };
    const commonBosses: number[] = [];
    for (let i = 0; i < g.bosses.length; i++) {
      if (g.bosses[i].stageId === undefined) commonBosses.push(i);
    }
    if (commonBosses.length > 0) {
      addBossGroup('common', 'is-boss-group', '모든 근무지 공통 · 보스 ' + commonBosses.length + '종', commonBosses);
    }
    for (const stage of STAGES) {
      const list: number[] = [];
      for (let i = 0; i < g.bosses.length; i++) {
        if (g.bosses[i].stageId === stage.id) list.push(i);
      }
      addBossGroup(stage.id, 'is-stage-' + stage.id, stage.name + ' · 최종 보스 ' + list.length + '종', list);
    }
    return wrap;
  }

  private buildCodexCharacters(): HTMLElement {
    const g = this.cfg.game;
    const grid = document.createElement('div');
    grid.className = 'codex-list codex-grid-chars';
    for (const ch of g.characters) {
      const unlocked = this.save.isUnlocked(ch.id);
      const weapon = g.weapons.find((w) => w.id === ch.startWeaponId);
      const card = document.createElement('article');
      card.className = 'codex-card codex-char-card' + (unlocked ? '' : ' is-locked');
      card.dataset.characterId = ch.id;
      card.appendChild(this.buildCodexAtlasImg(ch.artFrame));

      const wrap = document.createElement('div');
      wrap.className = 'codex-card-title';
      const top = document.createElement('div');
      top.className = 'codex-badge-row';
      const era = document.createElement('span');
      era.className = 'codex-badge is-era' + (unlocked ? '' : ' obscured');
      era.textContent = unlocked ? ch.era : '???';
      const name = document.createElement('span');
      name.className = 'codex-name' + (unlocked ? '' : ' obscured');
      name.textContent = unlocked ? ch.name : '???';
      top.append(era, name);
      const desc = document.createElement('div');
      desc.className = 'codex-desc' + (unlocked ? '' : ' obscured');
      if (unlocked) appendHighlightedText(desc, ch.desc);
      else desc.textContent = '???';
      const story = document.createElement('div');
      story.className = 'codex-story' + (unlocked ? '' : ' obscured');
      story.textContent = unlocked ? (CHARACTER_STORIES[ch.id] ?? '') : '???';
      // 고유 특성·고유 규칙 줄 — 선택 카드와 같은 밴드 구조 (스탯 아이콘 + 라벨 칩 + 문구, 2026-12-24)
      const trait = document.createElement('div');
      trait.className = 'codex-trait' + (unlocked ? ' is-rich' : ' obscured');
      if (unlocked) {
        trait.setAttribute('aria-label', ch.passiveLabel);
        const traitIconId = CHAR_TRAIT_META_ICON[ch.id];
        const traitIcon = traitIconId ? createMetaIcon(traitIconId) : null;
        if (traitIcon) {
          traitIcon.classList.add('codex-trait-ico');
          traitIcon.setAttribute('aria-hidden', 'true');
          trait.appendChild(traitIcon);
        }
        const traitColon = ch.passiveLabel.indexOf(':');
        const traitLabel = traitColon > 0 ? ch.passiveLabel.slice(0, traitColon).trim() : '고유 특성';
        const traitValue = traitColon > 0 ? ch.passiveLabel.slice(traitColon + 1).trim() : ch.passiveLabel;
        const traitLabelEl = document.createElement('span');
        traitLabelEl.className = 'codex-trait-label';
        traitLabelEl.textContent = traitLabel;
        const traitValueEl = document.createElement('span');
        traitValueEl.className = 'codex-trait-value';
        appendHighlightedText(traitValueEl, traitValue);
        trait.append(traitLabelEl, traitValueEl);
      } else trait.textContent = '???';
      const rule = document.createElement('div');
      rule.className = 'codex-rule' + (unlocked ? ' is-rich' : ' obscured');
      if (unlocked) {
        const ruleDesc = this.formatCharacterRuleDesc(ch);
        rule.setAttribute('aria-label', ruleDesc);
        const ruleIco = document.createElement('span');
        ruleIco.className = 'skill-icon codex-rule-ico';
        ruleIco.setAttribute('aria-hidden', 'true');
        if (applySkillIcon(ruleIco, 'rule_' + ch.id)) rule.appendChild(ruleIco);
        const ruleColon = ruleDesc.indexOf(':');
        const ruleLabel = ruleColon > 0 ? ruleDesc.slice(0, ruleColon).trim() : '고유 규칙';
        const ruleValue = ruleColon > 0 ? ruleDesc.slice(ruleColon + 1).trim() : ruleDesc;
        const ruleLabelEl = document.createElement('span');
        ruleLabelEl.className = 'codex-rule-label';
        ruleLabelEl.textContent = ruleLabel;
        const ruleValueEl = document.createElement('span');
        ruleValueEl.className = 'codex-rule-value';
        appendHighlightedText(ruleValueEl, ruleValue);
        rule.append(ruleLabelEl, ruleValueEl);
      } else rule.textContent = '???';
      wrap.append(top, desc, story, trait, rule);

      // 캐릭터 액티브 스킬 2줄 — 일반 스킬·궁극기 (미발견 캐릭터는 기존 마스킹 규칙대로 ??? 가림)
      const skills = g.characterSkills[ch.id];
      if (skills) {
        const skillBox = document.createElement('div');
        skillBox.className = 'codex-char-skills';
        const skillsRow: [string, CharacterSkillDef][] = [
          ['일반 스킬', skills.normal], ['궁극기', skills.ultimate]
        ];
        for (const [label, sk] of skillsRow) {
          const row = document.createElement('div');
          row.className = 'codex-char-skill' + (unlocked ? '' : ' obscured');
          if (unlocked) {
            const ico = document.createElement('span');
            ico.className = 'skill-icon codex-char-skill-ico';
            ico.setAttribute('aria-hidden', 'true');
            if (applySkillIcon(ico, sk.icon)) row.appendChild(ico);
            row.appendChild(document.createTextNode(label + ': ' + sk.name + ' — ' + sk.desc));
          } else {
            row.textContent = label + ': ???';
          }
          skillBox.appendChild(row);
        }
        wrap.appendChild(skillBox);
      }

      // 숙련 의뢰를 완료한 배달원은 도감 카드에도 칭호 배지와 전용 퍼크를 표시한다
      const masterDef = masteryForCharacter(ch.id);
      if (masterDef !== null && this.save.data.mastery.completed[masterDef.id]) {
        const titleEl = document.createElement('div');
        titleEl.className = 'codex-char-title' + (unlocked ? '' : ' obscured');
        if (unlocked) {
          const badge = document.createElement('span');
          badge.className = 'codex-title-badge';
          badge.textContent = '칭호 「' + masterDef.title + '」';
          const perkEl = document.createElement('span');
          perkEl.className = 'codex-title-perk';
          perkEl.textContent = masterDef.perk.label;
          titleEl.append(badge, perkEl);
        } else {
          titleEl.textContent = '???';
        }
        wrap.append(titleEl);
      }

      if (unlocked) {
        const weaponRow = document.createElement('div');
        weaponRow.className = 'codex-char-weapon';
        const wl = document.createElement('span');
        wl.className = 'codex-char-weapon-label';
        wl.textContent = '시작 무기';
        weaponRow.appendChild(wl);
        if (weapon) weaponRow.appendChild(this.makeCodexRecipePart(weapon.id, weapon.name, '', !this.isDiscovered('weapons', weapon.id)));
        wrap.appendChild(weaponRow);
      } else {
        const cost = document.createElement('div');
        cost.className = 'codex-cost';
        cost.textContent = '해금: 기념 우표 ' + ch.unlockCost + '개';
        wrap.appendChild(cost);
        card.setAttribute('aria-label', '잠긴 배달원 · 해금: 기념 우표 ' + ch.unlockCost + '개');
      }
      card.appendChild(wrap);
      grid.appendChild(card);
    }
    return grid;
  }

  /**
   * 최대 단계가 줄어든 영구 강화(두꺼운 제복 5→3단계)의 기존 세이브 처리:
   * 초과 단계 비용을 기념 우표로 환급하고 단계를 상한으로 맞춘다. 한 번 맞추면
   * 초과 상태가 사라져 다시 실행되지 않는다.
   */
  private clampMetaUpgradesWithRefund(): void {
    let refund = 0;
    for (const up of this.cfg.game.meta.upgrades) {
      const lv = this.save.upgradeLevel(up.id);
      if (lv <= up.costs.length) continue;
      if (up.id === 'armor') {
        // 축소 전 비용표(5단계) — 초과한 4·5단계 비용(240+360)을 그대로 환급한다
        const prevCosts = [60, 100, 160, 240, 360];
        for (let i = up.costs.length; i < Math.min(lv, prevCosts.length); i++) {
          refund += prevCosts[i];
        }
      }
      this.save.data.permanentUpgrades[up.id] = up.costs.length;
    }
    if (refund > 0) { this.save.addStamps(refund); this.save.save(); }
  }

  /**
   * 영구 강화 화면 — 스킬 트리 방사형 휠 (6계열 × 일반 7 + 전설 1 = 48노드, PR #121).
   *   · 데스크톱: 허브(기념 우표 잔액) 중심으로 6계열이 60° 간격으로 뻗는다 — 줄기 3 + 두 갈래 × 2 + 바깥 축의 전설.
   *   · 모바일(≤960px): 계열 선택 칩 6개 + 고른 계열의 방사형 부채꼴(같은 7노드 + 전설).
   *   · 노드 클릭 → 하단 상세 카드(아이콘·이름·Lv·설명·레벨 게이지·비용·[강화] 버튼).
   *   · 미공개 노드는 `?` / `???` 마스킹(PR #120 계승) — 이름·설명·비용·아이콘을 DOM 어디에도 노출하지 않는다.
   */
  private renderMetaUpgrades(): void {
    const wrap = document.getElementById('meta-upgrades');
    if (!wrap) return;
    this.clampMetaUpgradesWithRefund();
    // 선택 유지 — 노드가 남아 있으면 그대로 둔다 (모바일 칩은 사용자가 고른 계열을 유지)
    if (this.selectedSkillId !== null) {
      const sel = this.findSkillNode(this.selectedSkillId);
      if (!sel) this.selectedSkillId = null;
    }
    if (this.wheelMobileBranchIdx < 0 || this.wheelMobileBranchIdx >= SKILL_TREE.length) {
      this.wheelMobileBranchIdx = 0;
    }
    const levelOf = (id: string): number => this.save.upgradeLevel(id);
    const upgradeById = new Map(this.cfg.game.meta.upgrades.map((u) => [u.id, u] as const));

    wrap.textContent = '';
    wrap.className = 'skill-tree skill-wheel';
    wrap.setAttribute('role', 'group');
    wrap.setAttribute('aria-label', '스킬 트리 — 6계열 42노드 + 전설 6종');

    // 1) 모바일 계열 선택 칩 (CSS 로 ≤960px 에서만 표시)
    const chips = document.createElement('div');
    chips.className = 'wheel-chips';
    chips.setAttribute('role', 'tablist');
    chips.setAttribute('aria-label', '계열 선택');
    SKILL_TREE.forEach((branch, idx) => {
      const active = idx === this.wheelMobileBranchIdx;
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'wheel-chip' + (active ? ' is-active' : '');
      chip.dataset.branchChip = branch.id;
      chip.style.setProperty('--branch-color', branch.color);
      chip.setAttribute('role', 'tab');
      chip.setAttribute('aria-selected', active ? 'true' : 'false');
      const ids = branchNodeIds(branch);
      const owned = ids.filter((id) => levelOf(id) > 0).length;
      const dot = document.createElement('span');
      dot.className = 'wheel-chip-dot';
      dot.setAttribute('aria-hidden', 'true');
      const nm = document.createElement('span');
      nm.className = 'wheel-chip-name';
      nm.textContent = branch.shortName;
      const cnt = document.createElement('span');
      cnt.className = 'wheel-chip-count';
      cnt.textContent = owned + '/' + ids.length;
      chip.append(dot, nm, cnt);
      chip.setAttribute('aria-label', branch.name + ' — 강화 노드 ' + owned + '/' + ids.length);
      chip.addEventListener('click', () => {
        this.wheelMobileBranchIdx = idx;
        // 다른 계열로 옮기면 그 계열에 없는 선택 노드는 해제한다 (상세 카드도 빈 상태로)
        if (this.selectedSkillId !== null) {
          const sel = this.findSkillNode(this.selectedSkillId);
          if (sel && sel.branch.id !== branch.id) this.selectedSkillId = null;
        }
        this.renderMetaUpgrades();
      });
      chips.appendChild(chip);
    });
    wrap.appendChild(chips);

    // 2) 스테이지 — 허브 + 연결선 SVG + 노드 48개 + 계열 이름표
    const stage = document.createElement('div');
    stage.className = 'wheel-stage';
    stage.dataset.wheelBranch = SKILL_TREE[this.wheelMobileBranchIdx].id;
    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('class', 'wheel-links');
    svg.setAttribute('aria-hidden', 'true');
    stage.appendChild(svg);

    const stamps = this.save.data.commemorativeStamps;
    const hub = document.createElement('div');
    hub.className = 'wheel-hub';
    hub.dataset.balance = String(stamps);
    hub.setAttribute('role', 'status');
    hub.setAttribute('aria-label', '기념 우표 잔액 ' + stamps + '개');
    const hubK = document.createElement('span');
    hubK.className = 'wheel-hub-label';
    hubK.textContent = '기념 우표';
    const hubV = document.createElement('b');
    hubV.className = 'wheel-hub-value';
    hubV.textContent = String(stamps);
    hub.append(hubK, hubV);
    stage.appendChild(hub);

    for (const branch of SKILL_TREE) {
      // 계열 이름표
      const tag = document.createElement('div');
      tag.className = 'wheel-branch-tag';
      tag.dataset.branchTag = branch.id;
      tag.style.setProperty('--branch-color', branch.color);
      tag.textContent = branch.name;
      stage.appendChild(tag);

      // 줄기 3 → 갈래 A 2 → 갈래 B 2 → 전설 1
      const items: Array<{ id: string; tier: SkillNodeTier | 'L'; kind: 'node' | 'legend' }> = [
        { id: branch.trunk[0], tier: 'T1', kind: 'node' },
        { id: branch.trunk[1], tier: 'T2', kind: 'node' },
        { id: branch.trunk[2], tier: 'T3', kind: 'node' },
        { id: branch.armA[0], tier: 'A1', kind: 'node' },
        { id: branch.armA[1], tier: 'A2', kind: 'node' },
        { id: branch.armB[0], tier: 'B1', kind: 'node' },
        { id: branch.armB[1], tier: 'B2', kind: 'node' },
        { id: branch.legend.id, tier: 'L', kind: 'legend' },
      ];
      for (const item of items) {
        stage.appendChild(this.buildSkillWheelNode(branch, item.id, item.tier, item.kind, upgradeById, levelOf));
      }

      // 연결선 — 허브→T1→T2→T3→{A1→A2, B1→B2} + T3→전설(황동)
      const edges: Array<[string, string, boolean]> = [
        ['__hub__', branch.trunk[0], false],
        [branch.trunk[0], branch.trunk[1], false],
        [branch.trunk[1], branch.trunk[2], false],
        [branch.trunk[2], branch.armA[0], false],
        [branch.armA[0], branch.armA[1], false],
        [branch.trunk[2], branch.armB[0], false],
        [branch.armB[0], branch.armB[1], false],
        [branch.trunk[2], branch.legend.id, true],
      ];
      for (const [from, to, legendEdge] of edges) {
        const toLegend = isLegendId(to);
        const revealed = toLegend ? isLegendRevealed(to, levelOf) : isSkillNodeRevealed(to, levelOf);
        const locked = revealed
          && (toLegend ? legendLockReason(to, levelOf) : skillNodeLockReason(to, levelOf)) !== null;
        const state = !revealed ? 'obscured' : locked ? 'locked' : (legendEdge ? 'legend-open' : 'open');
        const line = document.createElementNS(svgNS, 'line');
        line.setAttribute('class', 'wheel-link'
          + (state === 'open' ? ' is-open' : '')
          + (state === 'legend-open' ? ' is-open is-legend-link' : '')
          + (state === 'locked' ? ' is-locked' : '')
          + (state === 'obscured' ? ' is-obscured' : '')
          + (legendEdge ? ' is-legend-link' : ''));
        line.dataset.linkFrom = from;
        line.dataset.linkTo = to;
        line.dataset.linkState = state;
        line.dataset.linkBranch = branch.id;
        line.style.setProperty('--link-color', legendEdge ? 'var(--brass)' : branch.color);
        svg.appendChild(line);
      }
    }

    // 3) 스테이지 본체를 붙이고, 하단 상세 카드 자리를 만든다 (선택에 따라 내용만 바뀐다)
    wrap.appendChild(stage);
    const detail = document.createElement('div');
    detail.className = 'wheel-detail';
    detail.id = 'wheel-detail';
    detail.dataset.detailState = 'empty';
    wrap.appendChild(detail);

    this.layoutSkillWheel();
    this.renderSkillDetailCard();
  }

  /** 방사형 휠 노드 버튼 1개 — 상태(찍음·해금·잠김·미공개·전설)와 클릭 동작을 담는다 */
  private buildSkillWheelNode(
    branch: SkillBranchDef,
    id: string,
    tier: SkillNodeTier | 'L',
    kind: 'node' | 'legend',
    upgradeById: ReadonlyMap<string, MetaUpgradeDef>,
    levelOf: (id: string) => number,
  ): HTMLButtonElement {
    const legend = kind === 'legend';
    let name: string;
    let costs: number[];
    if (legend) {
      name = branch.legend.name;
      costs = [branch.legend.cost];
    } else {
      const up = upgradeById.get(id);
      name = up?.name ?? id;
      costs = up?.costs ?? [];
    }
    const maxLv = legend ? LEGEND_MAX_LEVEL : costs.length;
    const lv = Math.min(levelOf(id), maxLv);
    const obscured = legend ? !isLegendRevealed(id, levelOf) : !isSkillNodeRevealed(id, levelOf);
    const lockReason = obscured ? null : (legend ? legendLockReason(id, levelOf) : skillNodeLockReason(id, levelOf));
    const locked = lockReason !== null;
    const acquired = legend && lv >= LEGEND_MAX_LEVEL;
    const maxed = lv >= maxLv;
    const selected = this.selectedSkillId === id;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'wheel-node'
      + (legend ? ' is-legend' : '')
      + (obscured ? ' is-obscured' : '')
      + (!obscured && locked ? ' is-locked' : '')
      + (lv >= 1 ? ' is-owned' : '')
      + (!obscured && !locked && lv < 1 ? ' is-available' : '')
      + (acquired ? ' is-acquired' : '')
      + (maxed ? ' is-maxed' : '')
      + (selected ? ' is-selected' : '');
    btn.dataset.skillId = id;
    btn.dataset.skillBranch = branch.id;
    btn.dataset.skillKind = kind;
    btn.dataset.skillTier = tier;
    btn.dataset.obscured = obscured ? 'true' : 'false';
    btn.dataset.locked = obscured || locked ? 'true' : 'false';
    btn.dataset.acquired = acquired ? 'true' : 'false';
    btn.dataset.maxed = maxed ? 'true' : 'false';
    btn.dataset.selected = selected ? 'true' : 'false';
    btn.dataset.level = String(lv);
    btn.dataset.maxLevel = String(maxLv);
    btn.style.setProperty('--branch-color', legend ? 'var(--brass)' : branch.color);

    // 접근성: 미공개 노드는 이름·효과·비용을 aria-label 에도 노출하지 않는다
    if (obscured) {
      btn.setAttribute('aria-label', (legend ? '미공개 전설' : '미공개 강화') + ' — 앞 노드를 먼저 강화하세요');
    } else {
      const desc = legend ? branch.legend.desc : (upgradeById.get(id)?.desc ?? '');
      const kindPrefix = legend ? '전설 ' : '';
      const stateText = acquired ? '획득'
        : locked ? '잠김 — ' + (lockReason ?? '')
        : maxed ? '최대 단계'
        : '기념 우표 ' + (costs[lv] ?? 0) + '개';
      btn.setAttribute('aria-label',
        kindPrefix + name + ', ' + desc + ', ' + lv + '/' + maxLv + '단계 — ' + stateText);
    }

    const ring = document.createElement('span');
    ring.className = 'wheel-ring';
    if (obscured) {
      const q = document.createElement('span');
      q.className = 'wheel-q';
      q.setAttribute('aria-hidden', 'true');
      q.textContent = '?';
      ring.appendChild(q);
    } else {
      const icon = createMetaIcon(id);
      if (icon) ring.appendChild(icon);
    }
    const lvBadge = document.createElement('span');
    lvBadge.className = 'wheel-lv';
    lvBadge.textContent = obscured ? '?' : acquired ? '획득' : lv + '/' + maxLv;
    ring.appendChild(lvBadge);
    if (legend) {
      const lt = document.createElement('span');
      lt.className = 'wheel-legend-tag';
      lt.textContent = '전설';
      ring.appendChild(lt);
    }
    const nm = document.createElement('span');
    nm.className = 'wheel-name';
    nm.textContent = obscured ? '???' : name;
    btn.append(ring, nm);

    btn.addEventListener('click', () => {
      if (btn.dataset.obscured === 'true') {
        showToast('아직 공개되지 않은 강화입니다 — 앞 노드를 먼저 강화하세요');
        return;
      }
      this.selectedSkillId = id;
      this.syncSkillWheelSelection();
      const curLv = this.save.upgradeLevel(id);
      const reason = legend ? legendLockReason(id, (x) => this.save.upgradeLevel(x))
        : skillNodeLockReason(id, (x) => this.save.upgradeLevel(x));
      if (curLv >= maxLv) {
        showToast(legend ? '전설 「' + name + '」 — 이미 획득한 전설입니다' : name + ' 최대 단계입니다');
      } else if (reason !== null) {
        showToast((legend ? '전설 「' + name + '」' : name) + ' 잠김 — ' + reason);
      }
    });
    return btn;
  }

  /** 선택 변경 — 노드 속성만 갱신하고 상세 카드를 다시 그린다 (휠 전체 재렌더 없음) */
  private syncSkillWheelSelection(): void {
    const wrap = document.getElementById('meta-upgrades');
    if (!wrap) return;
    wrap.querySelectorAll<HTMLButtonElement>('.wheel-node').forEach((el) => {
      const on = el.dataset.skillId === this.selectedSkillId;
      el.dataset.selected = on ? 'true' : 'false';
      el.classList.toggle('is-selected', on);
    });
    this.renderSkillDetailCard();
  }

  /** 선택된 스킬 노드의 정의 — 일반(engine.json)이면 costs, 전설이면 상수 1단계 */
  private findSkillNode(id: string): {
    branch: SkillBranchDef; legend: boolean; name: string; desc: string; costs: number[]; maxLv: number;
  } | null {
    const lg = legendDef(id);
    if (lg !== null) {
      const branch = SKILL_TREE.find((b) => b.legend.id === id);
      if (!branch) return null;
      return { branch, legend: true, name: lg.name, desc: lg.desc, costs: [lg.cost], maxLv: LEGEND_MAX_LEVEL };
    }
    const slot = skillNodeSlot(id);
    if (slot === null) return null;
    const up = this.cfg.game.meta.upgrades.find((u) => u.id === id);
    if (!up) return null;
    return { branch: slot.branch, legend: false, name: up.name, desc: up.desc, costs: up.costs, maxLv: up.costs.length };
  }

  /** 하단 상세 카드 — 선택 노드의 아이콘·이름·Lv·설명·레벨 게이지·비용·[강화] 버튼 */
  private renderSkillDetailCard(): void {
    const detail = document.getElementById('wheel-detail');
    if (!detail) return;
    detail.textContent = '';
    const id = this.selectedSkillId;
    const ref = id !== null ? this.findSkillNode(id) : null;
    const drawEmpty = (): void => {
      detail.dataset.detailState = 'empty';
      delete detail.dataset.detailId;
      const empty = document.createElement('div');
      empty.className = 'wd-empty';
      empty.textContent = '노드를 눌러 강화 내용을 확인하세요';
      detail.appendChild(empty);
    };
    if (ref === null || id === null) { drawEmpty(); return; }
    const levelOf = (x: string): number => this.save.upgradeLevel(x);
    const { branch, legend, name, desc, costs, maxLv } = ref;
    const lv = Math.min(levelOf(id), maxLv);
    const obscured = legend ? !isLegendRevealed(id, levelOf) : !isSkillNodeRevealed(id, levelOf);
    if (obscured) { drawEmpty(); return; } // 방어: 미공개 노드는 상세 카드에서도 이름·효과를 노출하지 않는다
    const lockReason = legend ? legendLockReason(id, levelOf) : skillNodeLockReason(id, levelOf);
    const locked = lockReason !== null;
    const acquired = legend && lv >= LEGEND_MAX_LEVEL;
    const maxed = lv >= maxLv;
    const state = acquired ? 'acquired' : maxed ? 'maxed' : locked ? 'locked' : 'available';
    detail.dataset.detailId = id;
    detail.dataset.detailState = state;
    detail.style.setProperty('--branch-color', legend ? 'var(--brass)' : branch.color);

    const top = document.createElement('div');
    top.className = 'wd-top';
    const iconWrap = document.createElement('span');
    iconWrap.className = 'wd-icon';
    const icon = createMetaIcon(id);
    if (icon) iconWrap.appendChild(icon);
    top.appendChild(iconWrap);

    const body = document.createElement('div');
    body.className = 'wd-body';
    const head = document.createElement('div');
    head.className = 'wd-head';
    const nm = document.createElement('span');
    nm.className = 'wd-name';
    nm.textContent = name;
    const br = document.createElement('span');
    br.className = 'wd-branch';
    br.textContent = branch.name;
    head.append(nm, br);
    if (legend) {
      const lt = document.createElement('span');
      lt.className = 'wd-legend-tag';
      lt.textContent = '전설';
      head.appendChild(lt);
    }
    const lvEl = document.createElement('span');
    lvEl.className = 'wd-lv';
    lvEl.textContent = 'Lv.' + lv + '/' + maxLv;
    head.appendChild(lvEl);
    body.appendChild(head);

    const descEl = document.createElement('div');
    descEl.className = 'wd-desc';
    appendHighlightedText(descEl, desc);
    body.appendChild(descEl);

    const gauge = document.createElement('div');
    gauge.className = 'wd-gauge';
    gauge.setAttribute('role', 'img');
    gauge.setAttribute('aria-label', '레벨 ' + lv + ' / ' + maxLv);
    for (let i = 0; i < maxLv; i++) {
      const box = document.createElement('span');
      box.className = 'level-box' + (i < lv ? ' on' : '');
      gauge.appendChild(box);
    }
    body.appendChild(gauge);

    if (locked && lockReason !== null) {
      const note = document.createElement('div');
      note.className = 'wd-note';
      note.textContent = lockReason;
      body.appendChild(note);
    }
    top.appendChild(body);

    const action = document.createElement('div');
    action.className = 'wd-action';
    const cost = document.createElement('span');
    cost.className = 'wd-cost';
    cost.textContent = acquired ? '획득' : maxed ? '최대 단계' : locked ? '잠김' : '기념 우표 ' + (costs[lv] ?? 0) + '개';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn wd-btn' + (legend ? ' is-legend-btn' : '');
    btn.dataset.detailBuy = id;
    btn.textContent = acquired ? '획득 완료' : maxed ? '최대 단계' : locked ? '강화 불가' : '강화';
    if (locked || maxed) {
      btn.disabled = true;
      btn.setAttribute('aria-disabled', 'true');
    }
    btn.setAttribute('aria-label',
      acquired ? '전설 ' + name + ' 획득 완료'
        : maxed ? name + ' 최대 단계'
        : locked ? name + ' 강화 불가 — ' + (lockReason ?? '')
        : (legend ? '전설 ' : '') + name + ' 강화 — 기념 우표 ' + (costs[lv] ?? 0) + '개');
    btn.addEventListener('click', () => this.buySelectedSkill());
    action.append(cost, btn);
    top.appendChild(action);

    detail.appendChild(top);
  }

  /** 상세 카드의 [강화] — 기존 구매 경로(save.buyUpgrade)를 그대로 쓴다 */
  private buySelectedSkill(): void {
    const id = this.selectedSkillId;
    if (id === null) return;
    const ref = this.findSkillNode(id);
    if (ref === null) return;
    const levelOf = (x: string): number => this.save.upgradeLevel(x);
    const curLv = this.save.upgradeLevel(id);
    if (curLv >= ref.maxLv) {
      showToast(ref.legend ? '전설 「' + ref.name + '」 — 이미 획득한 전설입니다' : ref.name + ' 최대 단계입니다');
      return;
    }
    const reason = ref.legend ? legendLockReason(id, levelOf) : skillNodeLockReason(id, levelOf);
    if (reason !== null) {
      showToast((ref.legend ? '전설 「' + ref.name + '」' : ref.name) + ' 잠김 — ' + reason);
      return;
    }
    const costArr = ref.costs;
    if (this.save.buyUpgrade(id, costArr)) {
      this.renderCharacterSelect();
      this.resetRun();
    } else {
      showToast('기념 우표가 부족합니다 (' + this.save.data.commemorativeStamps + '/'
        + (costArr[curLv] ?? 0) + ')');
    }
  }

  /**
   * 방사형 휠 배치 — 컨테이너 폭에 맞춰 노드·연결선·허브·계열 이름표 좌표를 다시 계산한다.
   * 데스크톱은 6계열 60° 원형(기준 폭 1188px 비율 스케일), 모바일은 고른 계열 1개의 위쪽 부채꼴.
   * 글자 크기는 스케일하지 않고 고정(가독성) — 반지름만 폭에 비례한다.
   */
  private layoutSkillWheel(): void {
    const wrap = document.getElementById('meta-upgrades');
    if (!wrap) return;
    const stage = wrap.querySelector<HTMLElement>('.wheel-stage');
    const svg = wrap.querySelector<SVGSVGElement>('.wheel-links');
    const hub = wrap.querySelector<HTMLElement>('.wheel-hub');
    if (!stage || !svg || !hub) return;
    // wrap 은 안쪽 스크롤 컨테이너(padding-right 2px 포함) — 패딩을 뺀 내용 상자가 스테이지 폭이다
    const wrapCs = getComputedStyle(wrap);
    const W = Math.floor(wrap.clientWidth - parseFloat(wrapCs.paddingLeft || '0') - parseFloat(wrapCs.paddingRight || '0'));
    if (W <= 0) return;
    const mobile = typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 960px)').matches;
    const branchId = stage.dataset.wheelBranch || SKILL_TREE[0].id;
    stage.dataset.layout = mobile ? 'mobile' : 'desktop';

    const pos = new Map<string, { x: number; y: number }>();
    const tags = new Map<string, { x: number; y: number }>();
    const cx = W / 2;
    let cy = 0;
    let H = 0;
    const polar = (ox: number, oy: number, deg: number, r: number): { x: number; y: number } => {
      const rad = deg * Math.PI / 180;
      return { x: ox + Math.cos(rad) * r, y: oy + Math.sin(rad) * r };
    };

    if (mobile) {
      // 고른 계열 1개를 위쪽(−90°) 부채꼴로 크게 — 허브는 아래 중앙
      const m = Math.min(1, W / 348);
      const trunkR = [84 * m, 158 * m, 232 * m];
      const armR = [294 * m, 374 * m];
      const legendR = 360 * m;
      const armOff = 20;
      const branch = SKILL_TREE.find((b) => b.id === branchId) ?? SKILL_TREE[0];
      cy = legendR + 38;
      H = cy + 38;
      const a = -90;
      pos.set(branch.trunk[0], polar(cx, cy, a, trunkR[0]));
      pos.set(branch.trunk[1], polar(cx, cy, a, trunkR[1]));
      pos.set(branch.trunk[2], polar(cx, cy, a, trunkR[2]));
      pos.set(branch.armA[0], polar(cx, cy, a - armOff, armR[0]));
      pos.set(branch.armA[1], polar(cx, cy, a - armOff, armR[1]));
      pos.set(branch.armB[0], polar(cx, cy, a + armOff, armR[0]));
      pos.set(branch.armB[1], polar(cx, cy, a + armOff, armR[1]));
      pos.set(branch.legend.id, polar(cx, cy, a, legendR));
    } else {
      // 6계열 60° 원형 — 기준 폭 1188px 의 반지름을 폭 비율로 스케일
      const k = W / 1188;
      const YS = 1;
      const trunkR = [109 * k, 211 * k, 313 * k];
      const armR = [395 * k, 497 * k];
      const legendR = 505 * k;
      const tagR = 409 * k;
      const armOff = 15;
      const polarD = (deg: number, r: number): { x: number; y: number } => {
        const p = polar(0, 0, deg, r);
        return { x: p.x, y: p.y * YS };
      };
      const rel = new Map<string, { x: number; y: number }>();
      const relTags = new Map<string, { x: number; y: number }>();
      for (const branch of SKILL_TREE) {
        const a = branch.angleDeg;
        rel.set(branch.trunk[0], polarD(a, trunkR[0]));
        rel.set(branch.trunk[1], polarD(a, trunkR[1]));
        rel.set(branch.trunk[2], polarD(a, trunkR[2]));
        rel.set(branch.armA[0], polarD(a - armOff, armR[0]));
        rel.set(branch.armA[1], polarD(a - armOff, armR[1]));
        rel.set(branch.armB[0], polarD(a + armOff, armR[0]));
        rel.set(branch.armB[1], polarD(a + armOff, armR[1]));
        rel.set(branch.legend.id, polarD(a, legendR));
        relTags.set(branch.id, polarD(a, tagR));
      }
      let yMin = Infinity; let yMax = -Infinity;
      for (const branch of SKILL_TREE) {
        const ids = branchNodeIds(branch);
        ids.forEach((id, i) => {
          const p = rel.get(id)!;
          const isLegend = i === ids.length - 1;
          yMin = Math.min(yMin, p.y - (isLegend ? 36 : 24));
          yMax = Math.max(yMax, p.y + 47);
        });
        const t = relTags.get(branch.id)!;
        yMin = Math.min(yMin, t.y - 10);
        yMax = Math.max(yMax, t.y + 10);
      }
      const pad = 8;
      cy = -yMin + pad;
      H = yMax - yMin + pad * 2;
      for (const [id, p] of rel) pos.set(id, { x: cx + p.x, y: cy + p.y });
      for (const [id, t] of relTags) tags.set(id, { x: cx + t.x, y: cy + t.y });
    }

    const hPx = Math.ceil(H);
    // 폭은 CSS 100% 로 두고(정수 px 지정 시 서브픽셀 잔차로 2px 스크롤 오버플로) 높이만 지정한다
    stage.style.height = hPx + 'px';
    svg.setAttribute('width', String(W));
    svg.setAttribute('height', String(hPx));
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + hPx);
    hub.style.left = cx.toFixed(1) + 'px';
    hub.style.top = cy.toFixed(1) + 'px';

    wrap.querySelectorAll<HTMLButtonElement>('.wheel-node').forEach((el) => {
      const id = el.dataset.skillId ?? '';
      const br = el.dataset.skillBranch ?? '';
      const show = !mobile || br === branchId;
      el.hidden = !show;
      const p = pos.get(id);
      if (!p) return;
      el.style.left = p.x.toFixed(1) + 'px';
      el.style.top = p.y.toFixed(1) + 'px';
    });
    wrap.querySelectorAll<HTMLElement>('.wheel-branch-tag').forEach((el) => {
      const br = el.dataset.branchTag ?? '';
      el.hidden = mobile;
      const t = tags.get(br);
      if (t) {
        el.style.left = t.x.toFixed(1) + 'px';
        el.style.top = t.y.toFixed(1) + 'px';
      }
    });
    const centerOf = (id: string): { x: number; y: number } | undefined =>
      id === '__hub__' ? { x: cx, y: cy } : pos.get(id);
    svg.querySelectorAll<SVGLineElement>('line.wheel-link').forEach((ln) => {
      const br = ln.dataset.linkBranch ?? '';
      const show = !mobile || br === branchId;
      ln.style.display = show ? '' : 'none';
      if (!show) return;
      const a = centerOf(ln.dataset.linkFrom ?? '');
      const b = centerOf(ln.dataset.linkTo ?? '');
      if (!a || !b) return;
      ln.setAttribute('x1', a.x.toFixed(1));
      ln.setAttribute('y1', a.y.toFixed(1));
      ln.setAttribute('x2', b.x.toFixed(1));
      ln.setAttribute('y2', b.y.toFixed(1));
    });
  }

  private createDebugUi(): void {
    // ?debug=1 로 들어오면 적 HP 1을 기본으로 켠다 (버튼으로 끌 수 있음)
    this.debugEnemyHp1 = true;
    const toggle = document.createElement('button');
    toggle.id = 'btn-debug-toggle'; toggle.type = 'button'; toggle.className = 'btn';
    toggle.textContent = '디버그';
    // 접근성·표시 상태: 열림 여부를 aria-pressed 로 알리고 테마 색으로 살짝 강조한다
    toggle.setAttribute('aria-pressed', 'false');
    toggle.setAttribute('aria-controls', 'debug-panel');
    toggle.title = '디버그 패널 열기/닫기';
    document.getElementById('game-hud-row')!.appendChild(toggle);
    const panel = document.createElement('div');
    panel.id = 'debug-panel'; panel.className = 'hud-panel';
    // 기본은 접힌 상태로 시작한다 (인게임 진입 후 '디버그' 버튼으로 연다)
    panel.classList.add('hidden');
    const header = document.createElement('div');
    header.className = 'hud-header';
    const title = document.createElement('span'); title.textContent = '디버그';
    const state = document.createElement('span');
    state.id = 'debug-state'; state.className = 'mono'; state.textContent = '1x';
    header.appendChild(title); header.appendChild(state);
    panel.appendChild(header);
    const grid = document.createElement('div');
    grid.className = 'debug-grid';
    panel.appendChild(grid);
    const mkBtn = (id: string, label: string, fn: () => void): void => {
      const b = document.createElement('button');
      b.id = id; b.type = 'button'; b.className = 'btn'; b.textContent = label;
      b.addEventListener('click', fn);
      grid.appendChild(b);
    };
    toggle.addEventListener('click', () => {
      this.debugPanelWanted = !this.debugPanelWanted;
      toggle.setAttribute('aria-pressed', this.debugPanelWanted ? 'true' : 'false');
      this.syncDebugPanel();
    });
    mkBtn('btn-debug-speed', '배속 전환', () => {
      this.speedIdx = (this.speedIdx + 1) % this.cfg.game.debug.speeds.length;
      this.updateDebugState();
    });
    mkBtn('btn-debug-levelup', '강제 레벨업', () => {
      if (!this.started || this.over) return;
      this.gainExp(this.expNeeded());
    });
    mkBtn('btn-debug-spawn', '적 대량 스폰', () => {
      for (let i = 0; i < this.cfg.game.debug.spawnBurst; i++) this.spawnEnemy(false);
      showToast('디버그: 적 ' + this.cfg.game.debug.spawnBurst + '체 스폰');
    });
    mkBtn('btn-debug-invincible', '무적 토글', () => {
      this.invincible = !this.invincible;
      this.updateDebugState();
    });
    mkBtn('btn-debug-hp1', '적 HP 1 토글', () => {
      this.debugEnemyHp1 = !this.debugEnemyHp1;
      if (this.debugEnemyHp1) {
        // 켤 때 이미 살아 있는 적에게도 즉시 적용 (이미 1 이하면 그대로)
        const en = this.enemies;
        for (let i = 0; i < en.cap; i++) {
          if (en.active[i] !== 0 && en.hp[i] > 1) {
            en.hp[i] = 1;
            if (en.boss[i] >= 0) this.bossMaxHp = 1;
          }
        }
      }
      this.updateDebugState();
    });
    // 보스 소환 디버그 — bosses 배열 순서(등장 순서)가 바뀌어도 id 로 찾는다
    const bossIdx = (id: string): number => this.cfg.game.bosses.findIndex((b) => b.id === id);
    mkBtn('btn-debug-golem', '분류기 골렘 소환', () => { if (this.started && !this.over) this.spawnBoss(bossIdx('sorting_golem')); });
    mkBtn('btn-debug-boss', '반송왕 소환', () => { if (this.started && !this.over) this.spawnBoss(bossIdx('return_king')); });
    mkBtn('btn-debug-warden', '보관소 감시자 소환', () => { if (this.started && !this.over) this.spawnBoss(bossIdx('archive_warden')); });
    mkBtn('btn-debug-librarian', '사서 소환', () => { if (this.started && !this.over) this.spawnBoss(bossIdx('forgetting_librarian')); });
    mkBtn('btn-debug-final-boss', '최종 보스 소환', () => {
      if (this.started && !this.over) this.spawnBoss(this.finalBossIdx(this.stage().id));
    });
    mkBtn('btn-debug-evolve', '승급 강제', () => {
      if (!this.started || this.over) return;
      // 보유 첫 무기를 Lv.8 + 대응 패시브 Lv.1로 만들고 상자 지급
      for (let i = 0; i < this.weaponLevel.length; i++) {
        const evo = this.evolutionByWeapon[i];
        if (this.weaponLevel[i] > 0 && evo && this.evolved[i] === 0) {
          this.weaponLevel[i] = this.cfg.game.weaponMaxLevel;
          const pIdx = this.cfg.game.passives.findIndex((pp) => pp.id === evo.passiveId);
          if (pIdx >= 0 && this.passiveLevel[pIdx] === 0) {
            this.passiveLevel[pIdx] = 1; this.markDiscovered('passives', evo.passiveId); this.recomputeStats();
          }
          break;
        }
      }
      this.pendingChests++;
      this.pumpPopups();
    });
    mkBtn('btn-debug-fusion', '결합 강제', () => {
      if (!this.started || this.over) return;
      // 아직 합체하지 않은 첫 합체 쌍을 Lv.8(미진화)로 만들고 레벨업 선택지를 연다
      for (const fi of this.fusionIdxList) {
        if (this.weaponLevel[fi] > 0) continue;
        const a = this.fusionPairA[fi]; const b = this.fusionPairB[fi];
        this.weaponLevel[a] = this.cfg.game.weaponMaxLevel;
        this.weaponLevel[b] = this.cfg.game.weaponMaxLevel;
        this.evolved[a] = 0; this.evolved[b] = 0;
        for (const idx of [a, b]) {
          if (this.weaponFirstTimeSec[idx] < 0) this.weaponFirstTimeSec[idx] = this.gameTime;
          this.markDiscovered('weapons', this.cfg.game.weapons[idx].id);
        }
        this.recomputeStats();
        this.pendingLevels++;
        this.pumpPopups();
        showToast('디버그: 결합 조건 충족 — 레벨업 선택지에서 결합 카드 확인');
        return;
      }
    });
    mkBtn('btn-debug-vfx', '화면 효과 미리보기', () => {
      if (this.started && !this.over) this.previewWeaponEffects(false);
    });
    mkBtn('btn-debug-vfx-evo', '승급 화면 효과', () => {
      if (this.started && !this.over) this.previewWeaponEffects(true);
    });
    mkBtn('btn-debug-chest', '상자 지급', () => {
      if (!this.started || this.over) return;
      this.pendingChests++;
      this.pumpPopups();
    });
    mkBtn('btn-debug-stamps', '기념 우표 +100', () => {
      this.save.addStamps(100);
      this.hudCache = ''; this.updateHud(true);
      showToast('디버그: 기념 우표 ' + this.save.data.commemorativeStamps + '개');
    });
    mkBtn('btn-debug-field-items', '아이템 소환', () => {
      if (!this.started || this.over) return;
      this.spawnFieldItemRing();
      showToast('디버그: 필드 아이템 4종 소환');
    });
    mkBtn('btn-debug-delivery', '긴급 배달 소환', () => {
      if (!this.started || this.over) return;
      // 다음 발동 시각을 기다리지 않고 즉시 소환한다 (이미 활성 미션이면 새 위치로 다시 소환)
      // 소환 순간의 미션 토스트(우선순위 1)가 안내를 겸한다
      this.startDeliveryMission();
    });
    mkBtn('btn-debug-destruct-mailbox', '우체통 소환', () => {
      if (!this.started || this.over) return;
      const kIdx = this.cfg.game.destructibles.kinds.findIndex((k) => k.id === 'mailbox');
      if (kIdx < 0) return;
      this.spawnDestructibleAt(kIdx, this.px + 110, this.py);
      showToast('디버그: 낡은 우체통 소환');
    });
    mkBtn('btn-debug-destruct-parcel', '소포 소환', () => {
      if (!this.started || this.over) return;
      const kIdx = this.cfg.game.destructibles.kinds.findIndex((k) => k.id === 'parcel');
      if (kIdx < 0) return;
      this.spawnDestructibleAt(kIdx, this.px + 110, this.py);
      showToast('디버그: 방치된 소포 소환');
    });
    mkBtn('btn-debug-addressee-parcel', '수취인 소포 소환', () => {
      if (!this.started || this.over) return;
      if (this.parcelCarried) { showToast('디버그: 이미 소포를 운반 중입니다'); return; }
      // 이름표 달린 소포를 플레이어 바로 옆에 놓는다 (줍기·배달·열어보기 테스트 편의)
      this.spawnAddresseeParcelAt(this.px + 110, this.py);
      showToast('디버그: 수취인 지정 소포 소환');
    });
    mkBtn('btn-debug-parcel-return', '소포 반송 시험', () => {
      if (!this.started || this.over) return;
      // 자동 반송 경로 시험: 소포를 바로 집게 하고 운반 상한을 2초로 줄인다
      // (감속 해제·다음 등장 타이머 재설정이 실제 returnAddresseeParcel로 돈다)
      if (!this.parcelCarried) {
        this.spawnAddresseeParcelAt(this.px, this.py);
        this.pickupAddresseeParcel();
      }
      this.parcelCarryTimer = Math.min(this.parcelCarryTimer, 2);
      showToast('디버그: 2초 뒤 소포 자동 반송', 1); // 디버그 전용: 운반 토스트(priority 1)에 가려지지 않게
    });
    mkBtn('btn-debug-route', '노선 도장', () => {
      if (!this.started || this.over) return;
      // 지나온 길을 기다리지 않고 원형 노선을 심어 고리 판정을 즉시 시험한다
      this.debugRouteBurst();
    });
    mkBtn('btn-debug-fever', '피버 발동', () => {
      if (!this.started || this.over) return;
      // 게이지 충전을 기다리지 않고 즉시 특급 피버를 발동한다 (발동 연출·배율은 본게임과 동일)
      this.startFever();
    });
    mkBtn('btn-debug-stage-env', '환경 기믹 발동', () => {
      if (!this.started || this.over || this.envDef === null) return;
      // 주기·첫 발동 시각을 기다리지 않고 지금 바로 발동한다 (다음 주기는 지금부터 다시 센다)
      this.startStageEnv(true);
      showToast('디버그: ' + this.envDef.name + ' 발동');
    });
    mkBtn('btn-debug-overtime', '연장 근무 진입', () => {
      if (!this.started || this.over || this.overtimeActive || this.overtimeOfferOpen) return;
      // 15분 도달과 같은 조건으로 연장 근무 선택 모달을 즉시 띄운다 (정시 퇴근·연장 시작 모두 여기서 선택)
      this.gameTime = Math.max(this.gameTime, this.cfg.game.runDurationSec);
      this.openOvertimeOffer(false);
    });
    document.body.appendChild(panel);
    this.updateDebugState();
    // 메인 메뉴·배달원/근무지 선택 화면에서는 보이지 않게 시작한다 (인게임 진입 시에도 접힘)
    this.debugUiCreated = true;
    this.syncDebugPanel();
  }

  /**
   * 디버그 패널(?debug=1)은 실제 플레이 중에만, 그리고 사용자가 열었을 때만 보인다.
   * 메인 메뉴·캐릭터/근무지 선택·결과 화면에서는 게임 UI를 가리지 않도록 숨긴다.
   * 레벨업·상자·진화·일시정지 모달이 떠 있는 동안(paused)도 딤 뒤로 비치지 않게 함께 숨긴다.
   * 매 프레임 호출되어도 표시 상태가 그대로면 DOM 을 건드리지 않는다.
   */
  private syncDebugPanel(): void {
    const panel = document.getElementById('debug-panel');
    if (!panel) return;
    const show = this.debugPanelWanted && this.started && !this.over && !this.paused;
    if (show === this.debugPanelShown) return;
    this.debugPanelShown = show;
    panel.classList.toggle('hidden', !show);
  }

  /**
   * 디버그(?debug=1) 전용: 업그레이드한 무기 이펙트 6종을 플레이어 주변에 한 번씩 재생한다.
   * 판정·데미지 없이 "화면에 어떻게 그려지는지"만 확인하는 검사용 도구다.
   */
  private previewWeaponEffects(evolved: boolean): void {
    const px = this.px; const py = this.py;
    // 실제 수명(빔 0.16~0.22초, 충격파 0.34~0.62초)은 눈으로 확인하기에 짧아
    // 미리보기에서만 6초로 늘린다 — 모양·색·퍼짐은 실제와 같은 함수가 그린다.
    const PREVIEW_SEC = 6;
    this.effects.spawn(EFFECT_STAMP, px - 195, py - 90, 123, PREVIEW_SEC, evolved, Math.random());
    this.effects.spawn(EFFECT_BLADE, px - 60, py + 120, 111, PREVIEW_SEC, evolved, Math.random());
    this.effects.spawn(EFFECT_HOURGLASS, px + 180, py - 105, 150, PREVIEW_SEC, evolved, Math.random());
    this.effects.spawn(EFFECT_STEAM, px + 210, py + 90, 150, PREVIEW_SEC, evolved, Math.random());
    this.effects.spawn(EFFECT_INK, px - 240, py + 15, 69, PREVIEW_SEC, evolved, Math.random());
    const first = this.beamCursor;
    this.addBeam(px - 345, py - 225, px + 345, py - 195, 0, evolved); // 빨간 펜 레이저
    this.addBeam(px - 315, py + 240, px + 105, py + 195, 1, evolved); // 전보 번개
    for (let k = 0; k < 2; k++) this.beamTtl[(first + k) % MAX_BEAMS] = PREVIEW_SEC;
    showToast('디버그: 무기 화면 효과' + (evolved ? ' (승급)' : '') + ' 6종 미리보기');
  }

  private updateDebugState(): void {
    const el = document.getElementById('debug-state');
    if (el) {
      el.textContent = this.cfg.game.debug.speeds[this.speedIdx] + 'x' +
        (this.invincible ? ' · 무적' : '') +
        (this.debugEnemyHp1 ? ' · 적 HP 1' : '');
    }
  }

  /**
   * 런 상태를 초기화한다. preserveDaily=true 는 「다시 배달하기」·일일 출격처럼
   * 일일 상태(오버라이드·변형)를 유지한 채 런만 다시 시작할 때만 쓴다.
   */
  private resetRun(preserveDaily = false): void {
    // 직전 런·메뉴 전환에서 남은 묶어 저장(도감 발견 등)을 먼저 확정한다
    this.save.flushScheduledSave();
    if (!preserveDaily) this.clearDailyState();
    // 광고 (E10): 판당 사용 플래그(부활·2배)와 보상형 시청 기록을 초기화하고 인게임 배너를 내린다
    this.closeAdReviveModal();
    this.ad.onRunStart();
    this.runBaseAward = 0;
    this.resultAwardTotal = 0;
    this.rngState = ((Date.now() ^ Math.floor(performance.now() * 1000)) >>> 0) || 0x9e3779b9; // 매 런 재시딩 (일일은 뒤에서 고정 시드 덮어씀)
    this.enemies.clear(); this.projectiles.clear(); this.stamps.clear();
    this.particles.clear(); this.dmgNums.clear(); this.zones.clearZones(); this.inkTtl.fill(0);
    this.beamTtl.fill(0); this.effects.clear(); this.zoneEvolved.fill(0);
    // 필드 드롭 아이템 풀·시간 정지·전역 자석·화면 플래시 초기화
    this.fieldItems.clear();
    // 맵 파괴 오브젝트 풀·스폰 타이머 초기화 (다음 등장은 firstSpawnSec 뒤)
    this.destructibles.clear();
    this.destructSpawnTimer = this.cfg.game.destructibles.firstSpawnSec;
    this.destructStampsThisRun = 0;
    // 수취인 지정 소포 상태·타이머 초기화 (다음 등장은 firstSpawnSec 뒤)
    this.clearAddresseeParcel();
    this.parcelSpawnTimer = this.cfg.game.addresseeParcel.firstSpawnSec;
    this.parcelStampsThisRun = 0;
    this.runNewLetters = [];
    // 배달 노선 궤적·쿨타임·폭발 자국 초기화
    this.clearDeliveryRoute();
    // 무기 확장 1차 파생 상태(궤도 재타격·반송 엽서·지뢰·낙하 소포·노선 고리) 초기화
    this.clearWave1State();
    this.feverExpCarry = 0;
    this.quickExpCarry = 0;
    this.timeStopSec = 0; this.magnetAllSec = 0; this.bombFlashTtl = 0;
    this.timeStopUiText = '';
    this.timeStopBannerTopDirty = true;
    document.getElementById('time-stop-overlay')?.classList.add('hidden');
    // 연속 처치 피버 게이지·지속 시간·HUD 초기화
    this.resetFever();
    // 긴급 배달 미션 상태·배너·방향 표시기 초기화 (다음 미션은 firstAtSec 뒤)
    this.clearDeliveryMission();
    this.deliveryNextAtSec = this.cfg.game.deliveryMission.firstAtSec;
    // 근무지별 환경 기믹 초기화 (현재 스테이지 기준 · 다음 발동은 firstAtSec 뒤)
    this.resetStageEnv();
    // 연장 근무 상태·배율·배지·선택 모달 깨끗이 초기화
    this.resetOvertime();
    this.px = 0; this.py = 0; this.faceX = 1; this.faceY = 0;
    this.gameTime = 0; this.level = 1; this.exp = 0; this.kills = 0;
    this.pendingLevels = 0; this.over = false; this.iframe = 0;
    // 전설 「회생 우표」 이번 판 사용 여부도 새 런에서 초기화한다
    this.reviveUsed = false;
    this.waxSlowTimer = 0; this.waxSlowFactor = 0;
    // 「이어서 배달」 자동 저장 기준·이번 판 지급 누계를 새 런으로 되돌린다
    this.checkpointAtSec = 0; this.checkpointMinute = 0;
    this.runStampsGained = 0; this.letterFragmentsGained = 0;
    // 복구 횟수는 새 런에서 0 — 복구로 시작한 런은 applyCheckpoint 가 1 올려 잡는다
    this.resumeCount = 0;
    // 숙련 의뢰: 판정 카운터·달성 목록을 새 런 기준으로 비운다
    this.masteryRun = createMasteryRunState();
    this.masteryCheckTimer = 0;
    this.runNewMastery.length = 0;
    this.clearDashState();
    // 캐릭터 스킬: 선택 배달원의 스킬 세트를 읽고 쿨타임·지속 효과를 시작 상태(준비 완료)로 비운다
    this.skillSet = this.cfg.game.characterSkills[this.cfg.game.characters[this.selectedCharacterIdx()].id] ?? null;
    this.clearSkillState();
    this.rerollsLeft = 3;
    this.pinnedLevelUpSlots.clear(); // 카드 고정(핀) 표시도 판 단위 — 새 판에서 비운다
    this.pinsLeft = LEVELUP_PIN_PER_RUN; // 잠금 횟수는 판당 고정 — 새 판에서 3회로 재설정
    this.resetLevelUpCardMode();
    // 제외·건너뛰기: 판당 횟수와 제외 목록은 판 단위로만 유지된다
    this.banishLeft = this.cfg.game.levelUp.banishPerRun;
    this.skipLeft = this.cfg.game.levelUp.skipPerRun;
    this.banishedIds.length = 0; this.currentLevelUpChoices.length = 0;
    this.weaponBanished.fill(0);
    // 배달원 고유 규칙 타이머·이번 판 기여 통계 초기화
    this.ruleThornsTimer = 0; this.ruleHighlightTimer = 0;
    this.ruleChipHudKind = -1; this.ruleChipHudActive = 0; this.ruleChipHudA = -1; this.ruleChipHudB = -1;
    this.ruleMinjunGuaranteeCount = 0; this.ruleMinjunPickedCount = 0;
    this.ruleHangyeolDashes = 0; this.ruleHangyeolInkHits = 0; this.ruleHangyeolInkDamage = 0;
    this.ruleJesseBonusDamage = 0;
    this.ruleElizabethReflectCount = 0; this.ruleElizabethReflectDamage = 0;
    this.ruleRecoBonusDamage = 0;
    this.ruleNovaFeverCount = 0; this.ruleNovaFeverSec = 0; this.ruleNovaBonusSec = 0;
    this.levelUpPopupOpen = false; this.closeQuickCodex(); this.closeLevelUpRecipes(); this.updateLevelUpControls();
    this.pendingChests = 0; this.pendingClear = false; this.metaAwarded = false;
    // 배달 일지: 이번 판 기여분·결과 표시용 목록을 초기화한다
    this.journalRun.survivalSec = 0; this.journalRun.kills = 0;
    this.journalRun.deliveries = 0; this.journalRun.fieldItems = 0;
    this.journalRun.fevers = 0; this.journalRun.evolutions = 0;
    this.journalRun.evolvedWeapons = 0;
    this.firstEvolutionSec = -1;
    this.runNewAchievements.length = 0;
    this.runNewRecords = [];
    this.firstShiftChecked = false;
    this.eventIdx = 0; this.eventWarned = false; this.spawnDebt = 0;
    this.evolved.fill(0); this.chestActive.fill(0); this.bossSpawned.fill(0);
    this.bossKilled.fill(0);
    this.bossEnemyId = -1; this.bossDefIdx = -1; this.bossState = 0;
    this.chestRevealOpen = false; this.chestRevealAction = 'none'; this.chestRevealWeaponIdx = -1;
    this.pendingChestChoice.length = 0;
    document.getElementById('chest-reveal-modal')?.classList.add('hidden');
    document.getElementById('chest-reveal-modal')?.classList.remove('is-opening');
    this.shakeAmp = 0; this.shakeDur = 0; this.shakeTimeLeft = 0; this.critShakeCooldown = 0;
    this.resetJuiceState(); // PR #122 타격 연출 잔류 상태 비우기
    this.bossSlowMoSec = 0; this.bossFinishPopupsPending = false;
    this.killStreak = 0; this.killStreakTimer = 0; this.lastStreakMilestone = 0;
    this.hideBossIndicator();
    if (this.evolutionStampTimer !== null) {
      clearTimeout(this.evolutionStampTimer);
      this.evolutionStampTimer = null;
    }
    document.getElementById('evolution-stamp')?.classList.add('hidden');
    document.getElementById('boss-hud')?.classList.add('hidden');
    this.spawnTimer = this.cfg.game.tuning.initialSpawnDelaySec;
    this.eliteTimer = this.cfg.game.spawn.eliteFirstSec * this.stage().eliteFirstMul;
    this.eliteCount = 0; this.cartDir = 1;
    // 해금 A안: 이번 런의 해금 상태를 초기화하고 다음 도달 시각을 재계산한다
    this.runUnlockedStageNames.length = 0;
    this.nextUnlockAtSec = this.nextUnlockReachSec();
    this.weaponLevel.fill(0); this.weaponTimer.fill(0); this.passiveLevel.fill(0);
    this.zoneWeaponIdx.fill(-1);
    this.weaponDamage.fill(0); this.weaponFirstTimeSec.fill(-1);
    const ch = this.cfg.game.characters[this.selectedCharacterIdx()];
    const startIdx = this.cfg.game.weapons.findIndex((w) => w.id === ch.startWeaponId);
    const startWeaponIdx = startIdx >= 0 ? startIdx : 0;
    // 선택 캐릭터 시작 무기 — 특급 배달(5분)은 시작 무기 Lv.3부터 출발한다
    const runQuick = this.quick();
    this.weaponLevel[startWeaponIdx] = runQuick ? runQuick.startingWeaponLevel : 1;
    this.weaponFirstTimeSec[startWeaponIdx] = 0;
    this.weaponOrder.length = 0; this.weaponOrder.push(startWeaponIdx);
    this.maxHp = 0; this.hp = 0;
    this.recomputeStats(); // 영구 강화(최대 체력 포함) 반영
    this.hp = this.maxHp;
    this.buildHudOpen = false;
    this.hudCache = '';
    this.updateHud(true);
    this.updateRuleChipHud(true);
    this.syncNightSurchargeUi();
    this.syncDailyHudChip();
    this.render();
  }

  /** 야간 할증 모드 저장값 복원 및 버튼·인게임 HUD 칩 동기화 */
  private syncNightSurchargeUi(): void {
    const btn = document.getElementById('btn-night-surcharge');
    if (btn) {
      // 문구는 버튼 안 마크업(제목·보조 문구)이 그린다 — 여기서는 상태만 바꾼다
      btn.classList.toggle('is-on', this.nightSurcharge);
      btn.setAttribute('aria-pressed', this.nightSurcharge ? 'true' : 'false');
    }
    const chip = document.getElementById('night-surcharge-chip');
    if (chip) chip.classList.toggle('hidden', !this.nightSurcharge);
  }

  /* ---------------- 5분 퀵 모드 「특급 배달」 ---------------- */

  /** 특급 배달(5분 퀵 모드) 설정 — 이번 런이 특급 배달일 때만 game.quickMode, 정규 배달이면 null */
  private quick(): QuickModeConfig | null {
    return this.runQuickMode ? this.cfg.game.quickMode : null;
  }

  /** 지표 로깅용 모드 이름 — 일일 > 특급 > 정규 */
  private analyticsMode(): string {
    return this.dailyRunActive ? 'daily' : this.runQuickMode ? 'quick' : 'normal';
  }

  private logRunStart(resumed: boolean): void {
    logEvent('run_start', {
      mode: this.analyticsMode(),
      stageId: this.stage().id,
      characterId: this.cfg.game.characters[this.selectedCharacterIdx()].id,
      nightSurcharge: this.nightSurcharge,
      resumed,
      totalRunsBefore: this.save.data.totalRuns,
    });
  }

  /** 이번 런의 제한 시간(초) — 특급 배달 300초 · 정규 900초 */
  private runDurationSec(): number {
    const q = this.quick();
    return q ? q.runDurationSec : this.cfg.game.runDurationSec;
  }

  /** 이번 런의 무기 슬롯 상한 — 특급 배달 4 · 정규 6 (패시브 슬롯은 game.passiveSlots 유지) */
  private weaponSlotLimit(): number {
    const q = this.quick();
    return q ? q.weaponSlots : this.cfg.game.weaponSlots;
  }

  /** 메뉴에서 배달 모드 선택을 바꾸고 저장한다 — 다음 출격부터 적용된다 */
  private setQuickModeSelected(on: boolean): void {
    this.quickModeSelected = on;
    try {
      AppStorage.setItem(QUICK_MODE_STORAGE_KEY, on ? this.cfg.game.quickMode.id : RUN_MODE_NORMAL);
    } catch (_) { /* 저장 불가 환경 무시 */ }
    this.syncQuickModeUi();
    this.syncMenuSelection();
  }

  /** 배달 모드 토글(정규 15분 / 특급 5분) 상태 동기화 */
  private syncQuickModeUi(): void {
    const normalBtn = document.getElementById('btn-mode-normal');
    const expressBtn = document.getElementById('btn-mode-express');
    if (normalBtn) {
      normalBtn.classList.toggle('is-on', !this.quickModeSelected);
      normalBtn.setAttribute('aria-pressed', this.quickModeSelected ? 'false' : 'true');
    }
    if (expressBtn) {
      expressBtn.classList.toggle('is-on', this.quickModeSelected);
      expressBtn.setAttribute('aria-pressed', this.quickModeSelected ? 'true' : 'false');
    }
    const buildBox = document.getElementById('quick-build-box');
    if (buildBox) {
      buildBox.classList.toggle('hidden', !this.quickModeSelected);
      buildBox.querySelectorAll<HTMLButtonElement>('[data-build-dir]').forEach((btn) => {
        const dir = btn.dataset.buildDir || '';
        const on = dir === this.quickBuildDirSelected;
        btn.classList.toggle('is-on', on);
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
        if (!btn.dataset.bound) {
          btn.dataset.bound = '1';
          btn.addEventListener('click', () => {
            this.quickBuildDirSelected = this.quickBuildDirSelected === dir ? '' : dir;
            try { AppStorage.setItem(QUICK_BUILD_STORAGE_KEY, this.quickBuildDirSelected); } catch (_) { /* 무시 */ }
            this.syncQuickModeUi();
          });
        }
      });
    }
    // 인게임 HUD 칩 문구 — 이름과 보상 배율을 engine.json 값에서 만든다
    const chip = document.getElementById('quick-mode-chip');
    if (chip) {
      const q = this.cfg.game.quickMode;
      chip.textContent = t('특급 배달 · 보상 {pct}%', { pct: Math.round(q.rewardMultiplier * 100) });
    }
  }

  /**
   * 이번 런 모드에서 이 보스의 등장 시각(초).
   * 특급 배달: 맵 전용 최종 보스(stageId 일치)만 finalBossSpawnSec(270초)로 앞당기고,
   * 공통 보스(3:30·7:00·10:00)는 원래 시각 그대로 — 300초 안에 오는 3:30만 등장하고
   * 7:00·10:00은 Infinity(런이 끝나기 전에 오지 않는다). 정규 배달은 항상 def.spawnSec.
   */
  private bossSpawnSec(def: BossDef): number {
    const q = this.quick();
    if (!q) return def.spawnSec;
    if (def.stageId !== undefined && def.stageId === this.stage().id) return q.finalBossSpawnSec;
    return def.spawnSec <= q.runDurationSec ? def.spawnSec : Infinity;
  }

  /** 이번 런 모드에서 이 보스의 HP 배율 — 특급 배달은 맵 전용 최종 보스만 finalBossHpMultiplier(×0.40) */
  private bossHpMul(def: BossDef): number {
    const q = this.quick();
    if (q && def.stageId !== undefined && def.stageId === this.stage().id) return q.finalBossHpMultiplier;
    return 1;
  }

  /** 일일 런 로컬 상태를 모두 지운다 — 일반 선택 값(save.selectedCharacter·stageIdx)은 건드리지 않는다 */
  private clearDailyState(): void {
    this.dailyRunActive = false;
    this.dailyMod = null;
    this.dailyCharIdx = -1;
    this.dailyStageIdx = -1;
    this.dailyRunDateKey = '';
  }

  /** 일일 배달원 후보 — 현재 세이브에서 해금된 배달원 인덱스만 (오름차순) */
  private dailyCharCandidates(): number[] {
    const out: number[] = [];
    const chars = this.cfg.game.characters;
    for (let i = 0; i < chars.length; i++) {
      if (this.save.isUnlocked(chars[i].id)) out.push(i);
    }
    if (out.length === 0) out.push(0);
    return out;
  }

  /** 일일 근무지 후보 — 현재 세이브에서 해금된 근무지 인덱스만 (오름차순) */
  private dailyStageCandidates(): number[] {
    const out: number[] = [];
    for (let i = 0; i < STAGES.length; i++) {
      if (this.unlockedStageIds.has(STAGES[i].id)) out.push(i);
    }
    if (out.length === 0) out.push(0);
    return out;
  }

  /** 현재 세이브 해금 상태 기준 오늘의 일일 특급 배달 구성 */
  private todayDailyInfo(now = new Date()): DailyChallengeInfo {
    return getTodayDailyChallenge(this.dailyCharCandidates(), this.dailyStageCandidates(), now);
  }

  /**
   * 일일 특급 배달 출격(다시 배달하기 포함) — 오늘(날짜가 바뀌었으면 그 날)의 구성으로
   * 런 로컬 오버라이드를 세우고 고정 시드를 놓은 뒤 런을 초기화한다.
   */
  private startDailyRun(): void {
    const info = this.todayDailyInfo();
    this.dailyInfo = info;
    // 일일 특급 배달은 고정 구성·규칙이라 배달 모드 선택과 섞지 않는다 — 항상 정규 배달(15분) 규칙
    this.runQuickMode = false;
    this.dailyRunActive = true;
    this.dailyMod = info.modifier;
    this.dailyCharIdx = info.charIdx;
    this.dailyStageIdx = info.stageIdx;
    this.dailyRunDateKey = info.dateKey;
    this.clearCheckpoint();
    this.resetRun(true);
    this.rngState = info.seed;
    this.markStartWeaponDiscovered();
    this.logRunStart(false);
  }

  /** 일일 특급 배달 준비 카드 갱신 — 오늘 날짜와 현재 해금 상태 기준 */
  private renderDailyChallengeCard(): void {
    const info = this.todayDailyInfo();
    // 일일 런 진행 중에는 런 시작 시각의 dailyInfo(날짜·시드)를 오늘 정보로 덮어쓰지 않는다
    if (!this.dailyRunActive) this.dailyInfo = info;
    const rec = loadDailyRecord(info.dateKey);
    const status = document.getElementById('daily-card-status');
    const meta = document.getElementById('daily-card-meta');
    const desc = document.getElementById('daily-card-desc');
    const ch = this.cfg.game.characters[info.charIdx];
    const st = STAGES[info.stageIdx];
    if (status) {
      // 상태도 아이콘으로 — 완료=소인 자국 · 최고 기록=시계+시간 · 미완료=모래시계
      status.textContent = '';
      status.classList.toggle('is-cleared', rec.cleared);
      let label = '미완료';
      let icon: MapIconName = 'hourglass';
      let num = '';
      if (rec.cleared) {
        label = '오늘 완료!';
        icon = 'postmark';
      } else if (rec.bestSec > 0) {
        const mm = Math.floor(rec.bestSec / 60);
        const ss = String(Math.floor(rec.bestSec % 60)).padStart(2, '0');
        label = '최고 ' + mm + '분 ' + ss + '초';
        icon = 'clock';
        num = mm + ':' + ss;
      }
      status.setAttribute('role', 'img');
      status.setAttribute('aria-label', label);
      status.title = label;
      status.appendChild(createMapIcon(icon));
      if (num) {
        const b = document.createElement('b');
        b.className = 'chip-num';
        b.textContent = num;
        status.appendChild(b);
      }
    }
    if (meta) {
      // 후보는 해금된 것만 뽑으므로 항상 실명이다 — 방어적으로 한 번 더 가린다
      const charName = this.save.isUnlocked(ch.id) ? ch.name : '???';
      const stageName = this.isStageUnlocked(info.stageIdx) ? st.name : '???';
      const label = charName + ' · ' + stageName + ' · ' + info.modifier.name;
      meta.textContent = '';
      meta.setAttribute('role', 'img');
      meta.setAttribute('aria-label', label);
      meta.title = info.modifier.name + ' — ' + info.modifier.desc;
      meta.append(
        createCharPortrait(info.charIdx, 34), createIconSep(),
        createStageStamp(info.stageIdx, 30), createIconSep(),
        createMapIcon(dailyModifierIcon(info.modifier.id)),
      );
    }
    if (desc) desc.textContent = info.modifier.desc;
  }

  private syncDailyHudChip(): void {
    const chip = document.getElementById('daily-run-chip');
    if (!chip) return;
    if (this.dailyRunActive && this.dailyMod) {
      chip.textContent = '오늘의 특급 · ' + this.dailyMod.name;
      chip.classList.remove('hidden');
    } else {
      chip.classList.add('hidden');
    }
  }

  private metaBonus(id: string): number {
    const def = this.cfg.game.meta.upgrades.find((u) => u.id === id);
    if (!def) return 0;
    return def.perLevel * Math.min(this.save.upgradeLevel(id), def.costs.length);
  }

  /** 무기 확장 1·2차 파생 상태를 모두 비운다 (런 시작·복구 뒤 재생성 — 체크포인트 스키마 무관). */
  private clearWave1State(): void {
    this.orbitHitCd.fill(0);
    this.orbitInterceptTimer.fill(0);
    this.summonUnitOnRoute = false;
    this.boomActive.fill(0); this.boomHitCount.fill(0); this.boomCursor = 0;
    this.mineActive.fill(0); this.mineSerial = 0;
    this.artyActive.fill(0); this.artyCursor = 0;
    this.linkPolyCount = 0; this.linkLoopActive = false;
    // 2차 파생 상태
    this.volleyActive.fill(0); this.volleyLeft.fill(0); this.volleyTimer.fill(0);
    this.tapeStick.fill(0);
    this.cartPassLeft.fill(0); this.cartDirX.fill(0); this.cartStartX.fill(0); this.cartTravel.fill(0);
    // 3차(Wave 3) 파생 상태
    this.bounceActive.fill(0); this.bounceCursor = 0;
    this.vortexActive.fill(0); this.vortexCursor = 0;
    this.turretActive.fill(0); this.turretSerial = 0;
    this.slashActive.fill(0); this.slashCursor = 0;
    this.arcActive.fill(0); this.arcCursor = 0;
    this.spiralActive.fill(0); this.spiralCursor = 0;
    this.ricoActive.fill(0); this.ricoCursor = 0;
    // 4차(Wave 4) 파생 상태
    this.poleActive.fill(0); this.poleSerial = 0;
    this.sweepActive.fill(0); this.sweepCursor = 0;
    this.clusterActive.fill(0); this.clusterCursor = 0;
    this.enemyMarkTimer.fill(0);
    this.sweepHitCd.fill(0);
    this.pendHitCd.fill(0);
    this.pendActive.fill(0); this.pendCursor = 0;
    this.decoyActive.fill(0); this.decoyCursor = 0;
  }

  /** 현재 선택된 배달원의 고유 규칙 수치를 스칼라 캐시에 동기화한다 (핫패스 프로퍼티·문자열 분기 제거) */
  private syncCharacterRuleParams(): void {
    const r = this.cfg.game.characters[this.selectedCharacterIdx()].rule;
    this.activeRuleKind = RULE_NONE;
    this.ruleMinjunGuarantee = 0;
    this.ruleDashCdMul = 1;
    this.ruleDashInkDur = 0; this.ruleDashInkDmg = 0;
    this.ruleDashInkRadius = 0; this.ruleDashInkDrops = 0;
    this.ruleJesseMaxWeapons = 0; this.ruleJesseDmgPerWeapon = 0; this.ruleJesseActiveBonus = 0;
    this.ruleThornsWindowSec = 0; this.ruleThornsReflectRatio = 0; this.ruleThornsRadiusPx = 0;
    this.ruleRecoDmgMul = 1; this.ruleRecoLoopMul = 1;
    this.ruleNovaDurBonusSec = 0; this.ruleNovaExtraHaste = 0;
    switch (r.kind) {
      case 'specialist':
        this.activeRuleKind = RULE_SPECIALIST;
        this.ruleMinjunGuarantee = r.guaranteedOwnedWeaponCards;
        break;
      case 'dashInk':
        this.activeRuleKind = RULE_DASH_INK;
        this.ruleDashCdMul = Math.max(0.1, 1 - r.dashCooldownReduction);
        this.ruleDashInkDur = r.inkDurationSec;
        this.ruleDashInkDmg = r.inkDamage;
        this.ruleDashInkRadius = r.inkRadiusPx;
        this.ruleDashInkDrops = r.inkDrops;
        break;
      case 'lightLoadout':
        this.activeRuleKind = RULE_LIGHT_LOADOUT;
        this.ruleJesseMaxWeapons = r.maxWeapons;
        this.ruleJesseDmgPerWeapon = r.damagePerWeapon;
        break;
      case 'thorns':
        this.activeRuleKind = RULE_THORNS;
        this.ruleThornsWindowSec = r.windowSec;
        this.ruleThornsReflectRatio = r.reflectRatio;
        this.ruleThornsRadiusPx = r.reflectRadiusPx;
        break;
      case 'routeMaster':
        this.activeRuleKind = RULE_ROUTE_MASTER;
        this.ruleRecoDmgMul = 1 + r.routeDamageBonus;
        this.ruleRecoLoopMul = Math.max(0.1, 1 - r.loopThresholdReduction);
        break;
      case 'overclockFever':
        this.activeRuleKind = RULE_OVERCLOCK_FEVER;
        this.ruleNovaDurBonusSec = r.feverDurationBonusSec;
        this.ruleNovaExtraHaste = r.feverExtraHaste;
        break;
    }
  }

  private recomputeStats(): void {
    const p = this.cfg.game.passives;
    const lv = this.passiveLevel;
    this.syncCharacterRuleParams();
    // 제시 고유 규칙(경량 무장): 보유 무기가 maxWeapons 이하일 때 보유 무기 1종당 피해 배율 가산
    if (this.activeRuleKind === RULE_LIGHT_LOADOUT) {
      const owned = this.ownedWeapons();
      this.ruleJesseActiveBonus = (owned >= 1 && owned <= this.ruleJesseMaxWeapons)
        ? owned * this.ruleJesseDmgPerWeapon : 0;
    }
    // 배달원 고유 특성 보너스 (engine.json characters[].trait) — 메타 강화·패시브·제시 규칙과 합산
    const curChar = this.cfg.game.characters[this.selectedCharacterIdx()];
    const tr = curChar.trait;
    // 숙련 의뢰 완료 퍼크 — 그 배달원으로 출전할 때만 고유 특성(tr.*)과 같은 식에 합산한다
    const perk = masteryPerkForCharacter(curChar.id, this.save.data.mastery.completed);
    const pk = (stat: MasteryPerk['stat']): number => (perk !== null && perk.stat === stat ? perk.amount : 0);
    const dm = this.dailyRunActive ? this.dailyMod : null;
    // 연속 처치 피버: 발동 중이면 이동 속도 +20% · 무기 쿨타임 ×0.80 (노바는 피버 중 추가 -15%)
    const fever = this.cfg.game.fever;
    const feverOn = this.feverActiveSec > 0;
    const feverCdMul = feverOn
      ? fever.cooldownMul * (this.activeRuleKind === RULE_OVERCLOCK_FEVER ? 1 - this.ruleNovaExtraHaste : 1)
      : 1;
    // 노바 궁극기 「오버클럭」: 지속 중 무기 쿨타임 배율 가산 (피버와 곱연산)
    const overclockMul = this.skillOverclockSec > 0 ? this.skillOverclockCdMul : 1;
    this.dmgMul = 1 + p[0].perLevel * lv[0] + this.metaBonus('attack') + (tr.attack ?? 0) + pk('attack')
      + this.ruleJesseActiveBonus + (dm ? dm.playerDmgBonus : 0);
    // 신규 노드 「야간 특급」: 피버 중 공격력 추가 배율 (PR #121)
    if (feverOn) this.dmgMul *= 1 + this.metaBonus('night_express');
    this.speedMul = (1 + p[1].perLevel * lv[1] + this.metaBonus('speed')
      + this.metaBonus('nimble_steps') + this.metaBonus('wind_ride') + (tr.speed ?? 0) + pk('speed')
      + (dm ? dm.playerSpeedBonus : 0)) *
      (feverOn ? 1 + fever.speedBonus + this.metaBonus('sprint') : 1);
    this.cdMul = Math.max(this.cfg.game.tuning.minCooldownMultiplier,
      (1 - p[2].perLevel * lv[2] - this.metaBonus('haste') - (tr.haste ?? 0) - pk('haste')) *
      feverCdMul * overclockMul * (dm ? dm.playerCdMul : 1));
    this.critChance = this.cfg.projectile.critChance + p[3].perLevel * lv[3] + this.metaBonus('crit') + (tr.crit ?? 0)
      + pk('crit') + (dm ? dm.critBonus : 0);
    // 신규 노드 「황금 눈」: 피버 중 치명타 확률 추가 (PR #121)
    if (feverOn) this.critChance += this.metaBonus('golden_eye');
    // 신규 전설 「필살의 인주」: 치명타 확률 +12%p (PR #121)
    if (this.save.upgradeLevel(LEGEND_FARSIGHT_ID) > 0) this.critChance += FARSIGHT_CRIT_CHANCE;
    this.armor = p[4].perLevel * lv[4] + this.metaBonus('armor') + (tr.armor ?? 0) + pk('armor');
    this.magnetRadius = this.cfg.game.baseMagnetRadius *
      (1 + p[5].perLevel * lv[5] + this.metaBonus('magnet') + (tr.magnet ?? 0) + pk('magnet')) *
      this.envMagnetActive;
    // 전설 「전지적 자석」 — 기존 자석 범위 식 전체에 ×3 을 곱한다 (PR #119)
    if (this.save.upgradeLevel(LEGEND_MAGNET_ID) > 0) this.magnetRadius *= ALL_SEEING_MAGNET_MULT;
    this.regenPerSec = this.cfg.game.tuning.regenPerLevel * lv[6] + this.metaBonus('regen');
    // 신규 노드 「우산 챙기기」: 적 탄환 차단 확률 가산 (PR #121)
    this.blockChance = p[7].perLevel * lv[7] + this.metaBonus('umbrella');
    // 무기 확장 1차 패시브 4종 — 기존 0~7 인덱스 코드는 그대로 두고 id 로 찾아 적용
    // (분류함=모든 무기 범위, 우편 저울=적 넉백 거리, 우표 묶음=경험치 획득량, 도장 인주=치명타 피해)
    let areaP = 0; let knockP = 0; let expP = 0; let critP = 0;
    for (let i = 8; i < p.length; i++) {
      const l = lv[i];
      if (l <= 0) continue;
      switch (p[i].id) {
        case 'sorting_box': areaP = p[i].perLevel * l; break;
        case 'postal_scale': knockP = p[i].perLevel * l; break;
        case 'stamp_bundle': expP = p[i].perLevel * l; break;
        case 'ink_pad': critP = p[i].perLevel * l; break;
        default: break;
      }
    }
    // 신규 노드 「확성기」·「전령 나팔」·「분류 로봇」 / 「무거운 도장」 → 범위·밀어내기 가산 (PR #121)
    this.areaPassiveMul = 1 + areaP + this.metaBonus('area')
      + this.metaBonus('loudspeaker') + this.metaBonus('horn') + this.metaBonus('sorter_bot');
    this.knockbackPassiveMul = 1 + knockP + this.metaBonus('knockback')
      + this.metaBonus('heavy_stamp') + this.metaBonus('sorter_bot');
    // 신규 전설 「천하 분류대」: 범위 ×1.25 · 밀어내기 ×1.3 (PR #121)
    if (this.save.upgradeLevel(LEGEND_SORTER_ID) > 0) {
      this.areaPassiveMul *= GRAND_SORTER_AREA_MUL;
      this.knockbackPassiveMul *= GRAND_SORTER_KB_MUL;
    }
    this.expPassiveMul = 1 + expP + this.metaBonus('exp') + (dm ? dm.expBonus : 0);
    this.critMul = this.cfg.projectile.critMultiplier + critP + this.metaBonus('crit_damage')
      + this.metaBonus('weak_spot');
    // 신규 전설 「필살의 인주」: 치명타 피해 +50%p (PR #121)
    if (this.save.upgradeLevel(LEGEND_FARSIGHT_ID) > 0) this.critMul += FARSIGHT_CRIT_DMG;
    const newMax = Math.round(this.cfg.player.maxHp *
      (1 + p[6].perLevel * lv[6] + this.metaBonus('vitality') + (tr.vitality ?? 0) + pk('vitality'))
      * (dm ? dm.maxHpMul : 1));
    if (newMax > this.maxHp && this.maxHp > 0) this.hp += newMax - this.maxHp;
    this.maxHp = newMax;
    if (this.hp > this.maxHp) this.hp = this.maxHp;
  }

  /* ---------------- 일시정지 / 종료 ---------------- */

  private togglePause(): void {
    if (!this.started || this.over || this.cardPopup.isOpen || this.chestRevealOpen
      || this.overtimeOfferOpen || this.parcelOpenOfferOpen || this.adReviveOfferOpen) return;
    if (this.paused) this.resumeGame();
    else this.pauseGame('잠시 배달을 멈췄습니다.');
  }

  private pauseGame(reason: string): void {
    this.paused = true;
    this.audio.stopBgm();
    this.input.resetAll();
    this.accumulator = 0; this.lastRafMs = 0;
    document.getElementById('pause-reason')!.textContent = t(reason);
    // 현재 출격 중인 배달원 이름·고유 특성·고유 규칙
    const ch = this.cfg.game.characters[this.selectedCharacterIdx()];
    const pauseTrait = document.getElementById('pause-trait');
    if (pauseTrait) pauseTrait.textContent = ch.name + ' · ' + ch.passiveLabel;
    const pauseRule = document.getElementById('pause-rule');
    if (pauseRule) pauseRule.textContent = this.formatCharacterRuleDesc(ch);
    this.renderPauseBuild();
    // 일시정지 시점의 도감 발견 기록까지 바로 저장해 두어 창을 닫아도 남게 한다
    this.save.flushScheduledSave();
    // 연장 근무 중에만 [연장 근무 종료 (결과 보기)] 버튼을 보여 준다
    document.getElementById('btn-overtime-finish')?.classList.toggle('hidden', !this.overtimeActive);
    document.getElementById('pause-modal')!.classList.remove('hidden');
    this.syncTossExitUi();
    // 상단 HUD 무기 슬롯 탭으로 열린 일시정지면 그 무기의 조합표 드로어를 펼쳐 보여 준다
    this.applyPauseRecipeFocus();
    // 일시정지 모달을 여는 순간에도 체크포인트를 남긴다 (여기서 창을 닫아도 이어서 배달할 수 있다)
    this.writeCheckpoint();
    // 메모리 캐시에 반영된 세이브·체크포인트 쓰기를 백엔드로 내보낸다(비동기 백엔드 대비 — 웹은 동기 기록).
    void AppStorage.flush();
  }

  private resumeGame(): void {
    if (this.over) return;
    this.hideExitConfirm();
    document.getElementById('pause-modal')!.classList.add('hidden');
    this.paused = false; this.lastRafMs = 0; this.accumulator = 0;
    if (this.started) this.startStageBgm();
  }

  /* ---------------- 첫 실행 1회 AI 고지 (E13) ---------------- */

  /** settings.aiNoticeSeen 이 true 가 아니면 #ai-notice-modal 을 보여 준다(타이틀 진입 후 1회) */
  private maybeShowAiNotice(): void {
    const modal = document.getElementById('ai-notice-modal');
    if (!modal) return;
    const seen = this.save.data.settings.aiNoticeSeen === true;
    modal.classList.toggle('hidden', seen);
  }

  /** [확인] — 다시 보지 않음으로 저장하고 모달을 닫는다 */
  private confirmAiNotice(): void {
    this.save.data.settings.aiNoticeSeen = true;
    this.save.save();
    void AppStorage.flush();
    document.getElementById('ai-notice-modal')?.classList.add('hidden');
  }

  /* ---------------- 앱인토스 종료 확인 — backEvent · Screen.close (E6) ---------------- */

  /** 일시정지 모달의 [배달 그만두고 나가기] 는 Screen.close 브리지가 있을 때만 보인다 (웹은 숨김) */
  private syncTossExitUi(): void {
    document.getElementById('btn-pause-quit')?.classList.toggle('hidden', !isTossScreenAvailable());
  }

  /** backEvent 시점 상태 스냅샷 — 순수 라우팅 함수(resolveBackAction)의 입력 */
  private backRoutingState(): BackRoutingState {
    const settingsModal = document.getElementById('settings-modal');
    const settingsOpen = this.menu ? this.menu.isSettingsOpen() : !!settingsModal && !settingsModal.classList.contains('hidden');
    const exitConfirmModal = document.getElementById('exit-confirm-modal');
    return {
      phase: this.over ? 'result' : (this.started ? 'run' : 'menu'),
      menuScreen: this.menu ? this.menu.getScreen() : 'title',
      settingsOpen,
      exitConfirmOpen: !!exitConfirmModal && !exitConfirmModal.classList.contains('hidden'),
      blockingModalOpen: this.cardPopup.isOpen || this.chestRevealOpen || this.overtimeOfferOpen
        || this.parcelOpenOfferOpen || this.unlockConfirmCharId !== null || this.adReviveOfferOpen,
    };
  }

  /**
   * 앱인토스 뒤로가기(backEvent) 한 번 — 모달 닫기 → 설정 닫기 → 결과면 메뉴로 → 전투면 일시정지+종료 확인
   * → 하위 메뉴면 MENU_BACK_EVENT 1스텝 뒤로 → 최상위 타이틀에서만 종료 확인 모달.
   */
  private handleBackEvent(): void {
    // 레벨업 조합표 미니 팝업 → 뒤로가기는 이 팝업만 닫는다 (뒤의 레벨업 선택은 그대로)
    if (this.levelUpRecipeOpen) { this.closeLevelUpRecipes(); return; }
    // 인게임 도감 미니 팝업 → 뒤로가기는 이 팝업만 닫는다 (뒤의 레벨업 선택은 그대로)
    if (this.quickCodexOpen) { this.closeQuickCodex(); return; }
    const action: BackAction = resolveBackAction(this.backRoutingState());
    switch (action) {
      case 'close-exit-confirm': this.continueFromExitConfirm(); break;
      case 'close-settings': this.menu?.closeSettings(); break;
      case 'noop': break;
      case 'result-to-menu': document.getElementById('btn-to-select')?.click(); break;
      case 'pause-and-confirm-exit': this.requestExitConfirm(); break;
      case 'menu-step-back': this.menu?.goBack(); break;
      case 'confirm-exit-from-title': this.requestExitConfirm(); break;
    }
  }

  /**
   * 종료 확인 모달(#exit-confirm-modal) 표시.
   * 전투 중이면 일시정지 + 체크포인트 저장 뒤 묻고, 타이틀이면 바로 묻는다.
   * 상단 X 버튼은 두지 않는다 — 앱인토스 내비게이션 바가 처리(검수 반려 방지).
   */
  private requestExitConfirm(): void {
    if (this.over) return;
    const inRun = this.started;
    if (inRun) {
      if (!this.paused) this.pauseGame('잠시 배달을 멈췄습니다.');
      // 일시정지 저장이 팝업·일일 런 가드로 거부됐으면 한 번 더 시도 — 성공한 경우에만 「저장돼요」 안내
      if (this.checkpoint.read() === null) this.writeCheckpoint();
      void AppStorage.flush();
    }
    const saved = inRun && !this.dailyRunActive && this.checkpoint.read() !== null;
    const title = document.getElementById('exit-confirm-title');
    const desc = document.getElementById('exit-confirm-desc');
    if (title) title.textContent = inRun ? '배달을 그만두고 나갈까요?' : '시간 우체국을 나갈까요?';
    if (desc) {
      desc.textContent = inRun
        ? (saved
          ? '지금 나가도 진행 중인 배달은 저장돼요.\n타이틀의 「이어서 배달」로 다시 이어갈 수 있어요.'
          : '지금 나가면 이번 배달은 이어할 수 없어요.')
        : '언제든 다시 찾아올 수 있어요.';
    }
    clearToast();
    document.getElementById('exit-confirm-modal')?.classList.remove('hidden');
  }

  /** 종료 확인 모달 닫기 ([계속 달리기] · 뒤로가기) */
  private hideExitConfirm(): void {
    document.getElementById('exit-confirm-modal')?.classList.add('hidden');
  }

  /** [계속 달리기] — 모달을 닫고 전투 중이면 일시정지 해제(타이틀이면 그대로 머문다) */
  private continueFromExitConfirm(): void {
    this.hideExitConfirm();
    if (this.started && !this.over) this.resumeGame();
  }

  /** [나가기] — 체크포인트를 유지한 채 Screen.close({ confirm: true }) 로 앱을 닫는다(토스 확인 바텀시트) */
  private confirmExit(): void {
    if (this.started && !this.over && !this.dailyRunActive) {
      this.save.flushScheduledSave();
      this.writeCheckpoint();
      void AppStorage.flush();
    }
    this.hideExitConfirm();
    void closeScreen({ confirm: true });
  }

  private endRun(cleared: boolean, librarianBonus = false): void {
    if (this.over) return;
    this.hideExitConfirm();
    // 결과 화면 위에 인게임 토스트(배달 시작·레벨업·알림 등)가 남아 버튼을 가리지 않게 비운다
    clearToast();
    // 런 정상 종료(클리어·사망·연장 종료) — 「이어서 배달」 기록을 즉시 지운다
    this.clearCheckpoint();
    // 연장 근무 중에는 클리어가 이미 인정된 상태 → 사망·종료 모두 배달 완료(cleared)로 기록한다
    const wasOvertime = this.overtimeActive;
    const clearedFinal = cleared || wasOvertime;
    this.lastRunCleared = clearedFinal;
    const overtimeSec = wasOvertime ? Math.max(0, this.gameTime - this.overtimeStartSec) : 0;
    const overtimeAward = this.overtimeAwardStamps;
    // 지표: 런 종료 1회 기록(완주율 분모·분자, 진화 도달, 첫 진화 시각)
    logEvent('run_end', {
      mode: this.analyticsMode(),
      stageId: this.stage().id,
      characterId: this.cfg.game.characters[this.selectedCharacterIdx()].id,
      cleared: clearedFinal,
      overtime: wasOvertime,
      survivalSec: Math.floor(this.gameTime),
      level: this.level,
      kills: this.kills,
      evolutions: this.journalRun.evolutions,
      firstEvolutionSec: this.firstEvolutionSec,
      nightSurcharge: this.nightSurcharge,
    });
    this.over = true; this.paused = true;
    // 광고 (E10): 판 종료 1회 — runsFinished++ 저장 (전면 빈도 계산). 이 판이 일일 특급이었는지도 기억
    this.ad.onRunFinished(this.dailyRunActive);
    this.pauseRecipeFocusWeapon = null;
    this.bossFinishPopupsPending = false;
    this.timeStopSec = 0; this.magnetAllSec = 0; this.bombFlashTtl = 0;
    this.ruleThornsTimer = 0; this.ruleHighlightTimer = 0;
    this.timeStopUiText = '';
    this.clearDashState();
    this.clearSkillState();
    document.getElementById('time-stop-overlay')?.classList.add('hidden');
    this.resetFever();
    this.clearDeliveryMission();
    this.clearAddresseeParcel();
    // 배달 노선 궤적·쿨타임·폭발 자국도 함께 회수한다 (발동·피해 통계는 결과용으로 보존)
    this.clearDeliveryRoute(true);
    this.resetStageEnv();
    // 맵 파괴 오브젝트도 전부 풀 회수·타이머 초기화
    this.destructibles.clear();
    this.destructSpawnTimer = this.cfg.game.destructibles.firstSpawnSec;
    // 연장 근무 상태·배율·배지 초기화
    this.resetOvertime();
    this.syncDebugPanel();
    this.audio.stopBgm();
    this.input.resetAll();
    // 메타 보상 (1회만): 클리어 100 (+사서 처치 50) / 사망 floor(생존 분 × 5)
    let award = 0;
    let baseAward = 0;
    if (!this.metaAwarded) {
      this.metaAwarded = true;
      const meta = this.cfg.game.meta;
      const runQuick = this.quick();
      // 2배 대상 baseAward — 클리어/사망 기본 + 사서 처치 + 야간 할증 + 명예 우표 + 특급 배달 보상 배율(quickMode.rewardMultiplier).
      // 일일 첫 클리어 +50 · 업적 보상은 여기 포함되지 않는다 (PR E §6.3)
      baseAward = computeBaseAward({
        cleared: clearedFinal,
        librarianBonus,
        gameTime: this.gameTime,
        clearStamps: meta.clearStamps,
        librarianBonusStamps: meta.librarianBonusStamps,
        deathStampsPerMinute: meta.deathStampsPerMinute,
        nightSurcharge: this.nightSurcharge,
        nightMul: NIGHT_STAMP_MUL,
        honorBonus: this.metaBonus('honor_stamp'),
        quickRewardMultiplier: runQuick ? runQuick.rewardMultiplier : null,
      });
      award = baseAward;
      // 일일 특급 배달 정산(레코드 저장 + 첫 클리어 +50) — 연장 근무 경로와 함께 정확히 1회
      award += this.settleDailyClear(clearedFinal);
      const d = this.save.data;
      d.totalRuns++;
      if (clearedFinal) d.totalClears++;
      if (this.gameTime > d.bestSurvivalSec) d.bestSurvivalSec = Math.floor(this.gameTime);
      this.save.addStamps(award); // 저장 포함
      // 배달 일지: 누적·근무지별 기록 반영(런당 1회) → 신기록 문구·업적 해금
      this.journalRun.survivalSec = this.gameTime;
      this.runNewRecords = commitRun(d, {
        ...this.runDeltas(),
        stageId: this.stage().id,
        cleared: clearedFinal,
        level: this.level,
      });
      // 이번 판으로 조건을 채운 업적(클리어 업적 포함)을 결과 화면에 함께 보여 준다
      this.grantAchievements(false);
      this.save.save();
    } else if (wasOvertime) {
      // 연장 근무 종료(사망·일시정지 메뉴 종료): 클리어 인정·클리어 우표는 연장 진입 때 1회 반영됐다.
      // 여기서는 누적 기록·최종 생존/처치/레벨 기록만 반영하고 clears·클리어 우표는 다시 주지 않는다.
      const d = this.save.data;
      if (this.gameTime > d.bestSurvivalSec) d.bestSurvivalSec = Math.floor(this.gameTime);
      this.journalRun.survivalSec = this.gameTime;
      this.runNewRecords.push(...commitRun(d, {
        ...this.runDeltas(),
        stageId: this.stage().id,
        cleared: true,
        level: this.level,
      }, { skipClear: true }));
      this.grantAchievements(false);
      this.save.save();
      award = overtimeAward;
      // 연장 근무 종료 정산도 결과 2배 1회 대상 (일일 특급은 버튼 비활성)
      baseAward = overtimeAward;
    }
    // 결과 화면 2배 대상 금액 — 결과 화면이 끝날 때까지 보관한다
    this.runBaseAward = baseAward;
    // 런 종료 저장(우표·기록·업적)을 백엔드로 내보낸다 — 창을 바로 닫아도 남게.
    void AppStorage.flush();
    // 결과 화면에서 해금 안내 칩은 보여 주지 않지만, 런 종료 시점의 해금 판정(저장 포함)은 그대로 수행한다
    this.checkStageUnlock();
    // 결과 수치는 2배 받기 뒤에도 다시 그린다 — 구성 요소를 보관하고 refreshResultStats() 로 생성
    this.resultWasOvertime = wasOvertime;
    this.resultOvertimeSec = overtimeSec;
    this.resultAwardTotal = award;
    document.getElementById('death-pill')!.textContent = t(clearedFinal ? '배달 완료 영수증' : '반송장');
    document.getElementById('death-title')!.textContent = t(clearedFinal ? '새벽 배달 완료!' : '배달 실패… 반송 처리');
    this.refreshResultStats();
    // 특급 배달(5분)로 끝난 판은 결과 화면 상단에 모드·보상 배율 배지를 띄운다
    const runQuickBadge = this.quick();
    const modeBadge = document.getElementById('death-mode-badge');
    if (modeBadge) {
      modeBadge.classList.toggle('hidden', !runQuickBadge);
      if (runQuickBadge) {
        modeBadge.textContent = t('특급 배달 · 보상 {pct}%', { pct: Math.round(runQuickBadge.rewardMultiplier * 100) });
      }
    }
    this.hudCache = '';
    this.renderDeathReport();
    document.getElementById('death-overlay')!.classList.remove('hidden');
    // 결과 화면 광고 UI — 2배 버튼(광고 보고 우표 2배 받기) · 전면 안내 문구 · 전면/보상형 미리 로드 (E10)
    this.setupResultAdUi();
    const tuning = this.cfg.game.tuning;
    this.audio.playTone(clearedFinal ? tuning.endRunClearToneHz : tuning.endRunFailToneHz,
      tuning.endRunToneSec, tuning.endRunToneGain, 'triangle');
  }

  /**
   * 일일 특급 배달 정산 — 레코드 저장과 첫 클리어 +50 보너스를 정확히 1회 반영한다.
   * endRun 일반 분기와 beginOvertime 클리어 지급 양쪽에서 호출하며,
   * 날짜 키는 런 시작 시각의 값(dailyRunDateKey)으로 고정해 자정 이후 종료도 섞이지 않게 한다.
   * 반환값: 이번 정산으로 추가 지급할 우표(첫 클리어 +50 또는 0).
   */
  private settleDailyClear(cleared: boolean): number {
    if (!this.dailyRunActive) return 0;
    const dateKey = this.dailyRunDateKey || this.dailyInfo.dateKey;
    const rec = loadDailyRecord(dateKey);
    const firstClear = cleared && !rec.cleared;
    saveDailyRecord({
      dateKey,
      cleared: rec.cleared || cleared,
      bestSec: Math.max(rec.bestSec, Math.floor(this.gameTime)),
    });
    this.renderDailyChallengeCard();
    return firstClear ? DAILY_CLEAR_BONUS_STAMPS : 0;
  }

  /* ---------------- 결과 화면 광고 UI · 전면 · 배너 (E10) ---------------- */

  /**
   * 결과 화면 핵심 수치 4칸(생존·레벨·처치·우표)과 다음 해금 칩을 현재 값으로 다시 그린다.
   * 2배 받기로 보유 우표가 늘면 이 함수를 다시 불러 「+N / 보유 N」을 즉시 갱신한다.
   */
  private refreshResultStats(): void {
    const mm = Math.floor(this.gameTime / 60);
    const ss = Math.floor(this.gameTime % 60);
    const setText = (id: string, text: string): void => {
      const el = document.getElementById(id);
      if (el) el.textContent = text;
    };
    setText('death-stat-survival', t('{m}분 {s}초', { m: mm, s: ss }));
    const overtimeEl = document.getElementById('death-stat-overtime');
    if (overtimeEl) {
      overtimeEl.classList.toggle('hidden', !this.resultWasOvertime);
      if (this.resultWasOvertime) {
        const om = Math.floor(this.resultOvertimeSec / 60);
        const os = Math.floor(this.resultOvertimeSec % 60);
        overtimeEl.textContent = t('연장 {m}분 {s}초', { m: om, s: os });
      }
    }
    setText('death-stat-level', 'Lv.' + this.level);
    setText('death-stat-kills', this.kills.toLocaleString('ko-KR'));
    setText('death-stat-stamps', '+' + this.resultAwardTotal.toLocaleString('ko-KR'));
    setText('death-stat-owned', t('보유 {n}', { n: this.save.data.commemorativeStamps.toLocaleString('ko-KR') }));
  }

  /** 결과 화면 광고 UI — 2배 버튼·전면 안내 문구 갱신 + 광고 미리 로드 */
  private setupResultAdUi(): void {
    this.refreshResultAdUi();
    if (this.ad.canOfferDouble({ over: true, isDaily: this.dailyRunActive, baseAward: this.runBaseAward })) {
      this.ad.preloadRewarded();
    }
    if (this.ad.canShowInterstitial()) this.ad.preloadInterstitial();
  }

  /** 2배 버튼과 전면 안내 문구를 현재 정책 상태·사용 플래그로 다시 그린다 */
  private refreshResultAdUi(): void {
    const isDaily = this.dailyRunActive;
    const canDouble = this.ad.canOfferDouble({ over: true, isDaily, baseAward: this.runBaseAward });
    const btn = document.getElementById('btn-ad-double') as HTMLButtonElement | null;
    if (btn) {
      if (this.ad.getDoubleAdUsed()) {
        // 판당 1회 사용 완료 — 버튼을「받기 완료」로 바꿔 보여 준다
        btn.classList.remove('hidden');
        btn.disabled = true;
        btn.textContent = t('받기 완료');
      } else if (canDouble) {
        btn.classList.remove('hidden');
        btn.disabled = false;
        btn.textContent = t('광고 보고 우표 2배 받기 (+{n}장)', { n: this.runBaseAward });
      } else {
        btn.classList.add('hidden');
        btn.disabled = false;
      }
    }
    // 전면 안내 — 노출 가능한 판(광고 제거 패스 미보유 · 2판 이상 · 2판 간격 · 보상형 미시청 · 일일 아님)
    const canInterstitial = this.ad.canShowInterstitial();
    document.getElementById('ad-interstitial-notice')?.classList.toggle('hidden', !canInterstitial);
  }

  /** 보상형 ② 결과 2배 클릭 — userEarnedReward 를 받았을 때만 baseAward 만큼 한 번 더 지급 */
  private async onAdDoubleClick(): Promise<void> {
    if (!this.over || this.ad.isShowing() || this.ad.getDoubleAdUsed()) return;
    const btn = document.getElementById('btn-ad-double') as HTMLButtonElement | null;
    if (btn) {
      btn.disabled = true;
      btn.textContent = t('광고 불러오는 중…');
    }
    const res = await this.ad.requestDouble();
    if (!this.over) return;
    if (res === 'rewarded') {
      const bonus = doubleAwardBonus(this.runBaseAward);
      if (bonus > 0) {
        this.save.addStamps(bonus);
        this.save.save();
        void AppStorage.flush();
        this.resultAwardTotal += bonus;
        this.refreshResultStats();
      }
      this.refreshResultAdUi(); // 「받기 완료」 + 같은 결과 화면 전면 금지(안내 숨김)
      return;
    }
    if (res === 'busy') {
      this.refreshResultAdUi();
      return;
    }
    if (res === 'dismissed') showToast('광고를 끝까지 봐야 우표를 받을 수 있어요');
    else showToast('광고를 불러오지 못했어요');
    // 실패·중도 닫기 → 다시 시도 가능(제한 지면·재고 부족 쿨다운이면 버튼이 숨겨진다)
    this.refreshResultAdUi();
  }

  /** 결과 화면 [다시 배달하기] — (전면 광고 뒤) 다음 판 시작 */
  private restartFromResult(): void {
    document.getElementById('death-overlay')!.classList.add('hidden');
    if (this.dailyRunActive) {
      // 다시 배달하기: 오늘(날짜가 바뀌었으면 그 날) 일일 구성으로 고정 시드를 다시 놓고 출격한다
      this.startDailyRun();
    } else {
      this.clearCheckpoint();
      this.resetRun();
    }
    this.markStartWeaponDiscovered();
    this.paused = false; this.lastRafMs = 0; this.accumulator = 0;
    this.syncDebugPanel();
    this.startStageBgm();
    this.syncAdBanner();
  }

  /** 결과 화면 [배달원 선택으로] — (전면 광고 뒤) 메뉴로 복귀 */
  private returnToSelectFromResult(): void {
    document.getElementById('death-overlay')!.classList.add('hidden');
    document.getElementById('game-hud')!.classList.add('hidden');
    document.getElementById('start-overlay')!.classList.remove('hidden');
    this.hideExitConfirm();
    this.started = false; this.paused = true;
    // 일일 런 로컬 상태를 먼저 지워 메뉴 요약·다음 출격이 일반 선택으로 돌아가게 한다
    this.clearDailyState();
    this.syncDebugPanel();
    this.updateDashHud(true);
    this.audio.stopBgm();
    // 복구로만 열렸던 근무지라면(미해금) 선택 화면에 잠긴 카드가 '선택됨'으로 남지 않게 되돌린다
    if (!this.isStageUnlocked(this.stageIdx)) {
      const unlockedIdx = STAGES.findIndex((s) => this.unlockedStageIds.has(s.id));
      this.stageIdx = unlockedIdx >= 0 ? unlockedIdx : 0;
    }
    this.renderStageSelect();
    this.renderCharacterSelect();
    this.syncMenuSelection();
    this.resetRun();
    this.refreshResumeButton();
    this.syncAdBanner();
  }

  /** 메뉴 화면(타이틀·배달원·근무지·강화·도감·기록·상점)이 보일 때만 배너를 붙인다 — 인게임·결과 화면 미표시 */
  private syncAdBanner(): void {
    const startOverlay = document.getElementById('start-overlay');
    const menuVisible = !!startOverlay && !startOverlay.classList.contains('hidden');
    const wantBanner = menuVisible && !this.started && !this.over;
    this.ad.syncBanner(wantBanner);
  }

  /**
   * 인앱결제(IAP) 복구 — 미결 주문 지급·완료/환불 주문 대조(PR F · iap-product-plan §5.4).
   * 부팅 직후가 아니라 메뉴 첫 화면이 뜬 뒤 한 번 돌려 첫 화면 10초 제약을 방해하지 않는다.
   * 지원 환경(VITE_TOSS_IAP_LIVE + 브리지)이 아니면 아무 것도 하지 않는다(웹·PC).
   */
  private scheduleIapRecovery(): void {
    if (!this.shop.isSupported()) return;
    window.setTimeout(() => { void this.shop.runRecovery(); }, 1200);
  }

  /* ---------------- 「이어서 배달」 체크포인트 ---------------- */

  /**
   * 지금 런 상태를 체크포인트로 만든다 — 풀·투사체·파티클·파괴물·바닥 오브젝트는 담지 않는다.
   * 장비는 인덱스가 아닌 engine.json id 로 적어, 설정 순서가 바뀌어도 복구가 어긋나지 않는다.
   */
  private buildCheckpoint(): RunCheckpoint {
    const g = this.cfg.game;
    const weapons: { id: string; level: number; firstSec: number }[] = [];
    const evolvedIds: string[] = [];
    // 슬롯 순서(획득 순)대로 적는다 — 합체는 먼저 소모한 무기의 자리(첫 번째 슬롯)에 들어간다
    const slotOrder = this.orderedOwnedWeaponIdx();
    for (const i of slotOrder) {
      if (this.weaponLevel[i] <= 0) continue;
      weapons.push({
        id: g.weapons[i].id,
        level: this.weaponLevel[i],
        // 무기별 첫 획득 시각 — 복구 판의 딜량 리포트 DPS 분모를 실제와 맞춘다
        firstSec: Math.max(0, Math.min(this.weaponFirstTimeSec[i] < 0 ? 0 : this.weaponFirstTimeSec[i], this.gameTime)),
      });
      if (this.evolved[i] === 1) evolvedIds.push(g.weapons[i].id);
    }
    const passives: { id: string; level: number }[] = [];
    for (let i = 0; i < this.passiveLevel.length; i++) {
      if (this.passiveLevel[i] > 0) {
        passives.push({ id: g.passives[i].id, level: this.passiveLevel[i] });
      }
    }
    return {
      version: RUN_CHECKPOINT_VERSION,
      savedAt: Date.now(),
      charId: g.characters[this.selectedCharacterIdx()].id,
      stageId: this.stage().id,
      mode: this.runQuickMode ? this.cfg.game.quickMode.id : RUN_MODE_NORMAL,
      overtime: this.overtimeActive,
      overtimeStartSec: this.overtimeActive ? this.overtimeStartSec : 0,
      overtimeAwardStamps: this.overtimeActive ? this.overtimeAwardStamps : 0,
      elapsedSec: this.gameTime,
      rngState: this.rngState >>> 0,
      hp: this.hp,
      maxHp: this.maxHp,
      level: this.level,
      exp: this.exp,
      nextExp: this.expNeeded(),
      weapons,
      passives,
      evolvedIds,
      banishedIds: this.banishedIds.slice(),
      banishLeft: this.banishLeft,
      skipLeft: this.skipLeft,
      pinLeft: this.pinsLeft,
      kills: this.kills,
      runStamps: this.runStampsGained,
      deliveredCount: this.journalRun.deliveries,
      letterFragmentsGained: this.letterFragmentsGained,
      // 보스별 처치 여부 — 복구 시 이것만 보고 재소환을 건너뛴다
      bossKilled: Array.from(this.bossKilled, (v) => v === 1),
      // 판당 우표 상한 소진량 — 복구로 상한이 리셋되면 무한 파밍이 된다
      destructStampsThisRun: this.destructStampsThisRun,
      parcelStampsThisRun: this.parcelStampsThisRun,
      resumeCount: this.resumeCount,
      // v3 필수 필드(하크 Major 4) — 부활 직후 일시정지 → 이어서 배달 복구로 판당 1회가 리셋되지 않게
      reviveAdUsed: this.ad.getReviveAdUsed(),
      doubleAdUsed: this.ad.getDoubleAdUsed(),
      // 숙련 의뢰 카운터 — 복구한 런에서도 같은 판정이 이어진다 (무기 수는 equipment 에서 파생)
      mastery: {
        parcelsDelivered: this.masteryRun.parcelsDelivered,
        parcelsOpened: this.masteryRun.parcelsOpened,
        hitsTaken: this.masteryRun.hitsTaken,
        missionsCleared: this.masteryRun.missionsCleared,
        banishesUsed: this.masteryRun.banishesUsed,
        skipsUsed: this.masteryRun.skipsUsed,
        evolutions: this.masteryRun.evolutions,
      },
    };
  }

  /**
   * 현재 런을 체크포인트로 저장한다. 팝업·종료 상태에서는 쓰지 않는다
   * (팝업은 복구 대상이 아니므로 닫힌 뒤 저장해야 상태가 어긋나지 않는다).
   */
  private writeCheckpoint(): boolean {
    // 일일 런은 체크포인트를 만들지 않는다 — 복구하면 일일 상태(변형·보상·칩)가 소실되므로 차단
    if (this.dailyRunActive) return false;
    if (!this.started || this.over || this.hp <= 0) return false;
    if (this.pendingLevels > 0 || this.cardPopup.isOpen || this.chestRevealOpen
      || this.overtimeOfferOpen || this.parcelOpenOfferOpen || this.adReviveOfferOpen) return false;
    const ok = this.checkpoint.write(this.buildCheckpoint());
    if (ok) {
      this.writeCheckpointNightFlag();
      this.checkpointAtSec = this.gameTime;
      this.checkpointMinute = Math.floor(this.gameTime / 60);
    }
    return ok;
  }

  /**
   * 체크포인트와 함께 그 런의 야간 할증 모드를 별도 키에 고정한다 — 이어하기 때
   * 저장 시점의 모드로 되돌리기 위함(체크포인트 v2 JSON 스키마는 그대로 둔다).
   */
  private writeCheckpointNightFlag(): void {
    try {
      AppStorage.setItem(NIGHT_CHECKPOINT_KEY, this.nightSurcharge ? '1' : '0');
    } catch (_) { /* 저장 불가 환경 무시 */ }
  }

  /**
   * 1분 경계 도달 + 15초 주기 자동 저장. 경과 15초 전에는 레벨 2 이상일 때만 저장해
   * 0초대의 무의미한 쓰기를 막는다 (engine.json 수치가 아닌 저장 정책).
   */
  private maybeCheckpoint(): void {
    if (this.dailyRunActive) return;
    if (!this.started || this.over || this.paused || this.hp <= 0) return;
    if (this.cardPopup.isOpen || this.chestRevealOpen || this.overtimeOfferOpen
      || this.parcelOpenOfferOpen) return;
    const minutePassed = Math.floor(this.gameTime / 60) > this.checkpointMinute;
    const periodic = this.gameTime - this.checkpointAtSec >= CHECKPOINT_PERIOD_SEC;
    if (!minutePassed && !periodic) return;
    if (this.gameTime < CHECKPOINT_MIN_SEC && this.level < 2) return;
    this.writeCheckpoint();
  }

  /** 런 종료·새 런 시작 시 즉시 폐기한다 (타이틀의 「이어서 배달」도 함께 숨긴다). */
  private clearCheckpoint(): void {
    this.checkpoint.clear();
    try { AppStorage.removeItem(NIGHT_CHECKPOINT_KEY); } catch (_) { /* 저장 불가 환경 무시 */ }
    this.checkpointAtSec = 0;
    this.checkpointMinute = 0;
    this.refreshResumeButton();
  }

  /**
   * 타이틀 화면 「이어서 배달」 카드 — 유효한 체크포인트가 있을 때만 보이고
   * 배달원 · 근무지 · 경과 시간(MM:SS) · 레벨을 적는다.
   */
  private refreshResumeButton(): void {
    const btn = document.getElementById('btn-menu-resume') as HTMLButtonElement | null;
    if (!btn) return;
    const detail = document.getElementById('menu-resume-detail');
    const cp = this.checkpoint.read();
    if (!cp) {
      btn.classList.add('hidden');
      btn.disabled = false;
      btn.removeAttribute('title');
      if (detail) detail.textContent = '';
      return;
    }
    const charDef = this.cfg.game.characters.find((c) => c.id === cp.charId);
    const stage = STAGES.find((s) => s.id === cp.stageId);
    const charName = charDef ? charDef.name : cp.charId;
    const time = formatElapsed(cp.elapsedSec);
    const modeText = cp.mode === this.cfg.game.quickMode.id ? ' · ' + this.cfg.game.quickMode.name : '';
    // 남은 복구 횟수 — 판당 MAX_RUN_RESUMES 회. 다 쓰면 카드는 남기되 누를 수 없게 둔다
    const left = Math.max(0, MAX_RUN_RESUMES - cp.resumeCount);
    const limitText = left > 0 ? ' · 이어하기 ' + left + '/' + MAX_RUN_RESUMES : ' · 이어하기 횟수 소진';
    if (detail) {
      detail.textContent = charName + ' · ' + (stage ? stage.name : cp.stageId) + modeText +
        ' · ' + time + ' · 레벨 ' + cp.level + (cp.overtime ? ' · 연장 근무' : '') + limitText;
    }
    btn.disabled = left <= 0;
    btn.classList.remove('hidden');
    const aria = '이어서 배달 — ' + charName + ' ' + time + ' 레벨 ' + cp.level + modeText
      + (left > 0 ? ' (이어하기 ' + left + '번 남음)' : ' (이어하기 횟수 소진)');
    btn.setAttribute('aria-label', aria);
    if (left > 0) btn.removeAttribute('title');
    else btn.setAttribute('title', '이어하기 ' + MAX_RUN_RESUMES + '번을 모두 썼습니다 — 새 배달로 시작해 주세요');
  }

  /** 「이어서 배달」 진입 — 저장된 배달원·근무지를 고르고 새 런 위에 저장 상태를 덮어쓴다. */
  private resumeRun(cp: RunCheckpoint): void {
    // 판당 복구 상한 — 다 쓴 기록은 복구하지 않는다 (적 풀 정리 + 3초 무적 반복 익스플로잇 차단)
    if (cp.resumeCount >= MAX_RUN_RESUMES) {
      this.refreshResumeButton();
      showToast('이어서 배달은 ' + MAX_RUN_RESUMES + '회까지만 — 새 배달로 시작해 주세요');
      return;
    }
    // 저장된 배달 모드로 이어간다 — 정규/특급을 섞어 복구하지 않는다 (구 기록 mode 없음 = 정규)
    this.runQuickMode = cp.mode === this.cfg.game.quickMode.id;
    this.quickFirstCardGuaranteed = cp.elapsedSec > 60;
    this.runQuickBuildDir = this.quickBuildDirSelected;
    this.save.data.selectedCharacter = cp.charId;
    const stageIdx = STAGES.findIndex((s) => s.id === cp.stageId);
    if (stageIdx >= 0) {
      this.stageIdx = stageIdx;
      // 저장 당시 출근했던 근무지다 — 이 런을 이어가는 동안만 유효하고,
      // 메타 세이브의 근무지 해금(unlockedStageIds)에는 영구 반영하지 않는다
      try {
        AppStorage.setItem(STAGE_STORAGE_KEY, cp.stageId);
      } catch (_) { /* 저장 불가 환경 무시 */ }
    }
    // 이 런의 야간 할증 모드는 저장 시점 값으로 고정한다 — 메뉴 토글을 바꿔도 이어하기 런의
    // 배율·보상이 달라지지 않게(체크포인트 v2 스키마 무변경 · 별도 키). 키가 없는 옛 기록은 현재 토글 값을 쓴다.
    let lockedNight: string | null = null;
    try { lockedNight = AppStorage.getItem(NIGHT_CHECKPOINT_KEY); } catch (_) { /* 저장 불가 환경 무시 */ }
    if (lockedNight === '1' || lockedNight === '0') this.nightSurcharge = lockedNight === '1';
    this.resetRun();
    this.applyCheckpoint(cp);
    this.logRunStart(true);
    this.markStartWeaponDiscovered();
    this.syncNightSurchargeUi();
    document.getElementById('start-overlay')!.classList.add('hidden');
    document.getElementById('game-hud')!.classList.remove('hidden');
    // 인게임 진입 — 메뉴 배너 내림 (E10)
    this.syncAdBanner();
    this.started = true; this.paused = false; this.lastRafMs = 0; this.accumulator = 0;
    this.hudCache = '';
    this.updateHud(true);
    this.render();
    this.syncDebugPanel();
    this.syncMenuSelection();
    this.startStageBgm();
    // 복구를 쓴 사실을 즉시 기록한다 — 저장 없이 창을 닫아도 같은 기록으로 다시 복구해
    // 무제한 '적 풀 정리 + 3초 무적'을 반복하는 길을 막는다 (기록이 곧 resumeCount 포함)
    if (!this.writeCheckpoint()) {
      // 레벨업 대기·팝업 열림 같은 가드로 거부되면 resumeCount 가 오른 기록이 남지 않아
      // 같은 기록으로 3회째 복구할 수 있다 — 이때만 가드 없이 직접 기록한다 (PR #68 사후 리뷰 Minor)
      if (this.checkpoint.write(this.buildCheckpoint())) {
        this.writeCheckpointNightFlag();
        this.checkpointAtSec = this.gameTime;
        this.checkpointMinute = Math.floor(this.gameTime / 60);
      }
    }
  }

  /**
   * 저장된 최소 상태를 새 런(resetRun) 위에 덮어쓴다. 풀은 비어 있고 적은
   * 현재 경과 시간의 웨이브 규칙에 따라 곧 새로 스폰된다 — 크래시·중복 스폰 없음.
   */
  private applyCheckpoint(cp: RunCheckpoint): void {
    const g = this.cfg.game;
    this.gameTime = cp.elapsedSec;
    this.rngState = cp.rngState >>> 0;
    // 복구를 썼다 — 저장본의 사용 횟수 + 1 (2회를 다 쓰면 더는 복구할 수 없다)
    this.resumeCount = cp.resumeCount + 1;
    // 체크포인트 v3 필수 필드 — 판당 광고 부활·2배 사용 여부를 되살린다(복구로 판당 1회가 리셋되지 않게, Major 4)
    this.ad.applyCheckpointFlags(cp.reviveAdUsed, cp.doubleAdUsed);
    // 판당 상한 소진량도 같이 되살린다 (새 런 0에서 다시 시작하면 파괴물·소포 우표를 무한히 반복 수급할 수 있다)
    this.destructStampsThisRun = cp.destructStampsThisRun;
    this.parcelStampsThisRun = cp.parcelStampsThisRun;
    this.level = cp.level;
    // 다음 레벨 필요 경험치는 현재 설정에서 다시 계산한다 (저장 뒤 설정이 바뀌어도 안전)
    const need = this.expNeeded();
    this.exp = cp.exp < need ? cp.exp : 0;
    this.kills = cp.kills;
    this.journalRun.kills = cp.kills;
    this.journalRun.deliveries = cp.deliveredCount;
    this.runStampsGained = cp.runStamps;
    this.letterFragmentsGained = cp.letterFragmentsGained;
    // 숙련 의뢰 카운터 복원 — 예전 v1 체크포인트(mastery 없음)는 보수적 기본값으로 채워진다
    this.masteryRun = {
      elapsedSec: cp.elapsedSec,
      weapons: 0,
      maxWeapons: 0,
      parcelsDelivered: cp.mastery.parcelsDelivered,
      parcelsOpened: cp.mastery.parcelsOpened,
      hitsTaken: cp.mastery.hitsTaken,
      missionsCleared: cp.mastery.missionsCleared,
      banishesUsed: cp.mastery.banishesUsed,
      skipsUsed: cp.mastery.skipsUsed,
      evolutions: cp.mastery.evolutions,
    };
    this.runNewMastery.length = 0;
    this.masteryCheckTimer = 0;

    this.buildHudOpen = false;
    this.weaponLevel.fill(0); this.passiveLevel.fill(0); this.evolved.fill(0);
    this.weaponFirstTimeSec.fill(-1);
    this.weaponOrder.length = 0;
    for (const w of cp.weapons) {
      const idx = g.weapons.findIndex((def) => def.id === w.id);
      if (idx < 0) continue;
      this.weaponLevel[idx] = w.level;
      // 무기별 첫 획득 시각을 그대로 살린다 — 0으로 근사하면 복구 판 DPS가 실제보다 낮게 나온다
      this.weaponFirstTimeSec[idx] = Math.max(0, Math.min(w.firstSec, cp.elapsedSec));
      // 합체 무기는 id 그대로 weapons[] 에 실려 오므로 별도 필드 없이 그대로 복구된다
      if (!this.weaponOrder.includes(idx)) this.weaponOrder.push(idx);
      this.markDiscovered('weapons', w.id);
    }
    for (const p of cp.passives) {
      const idx = g.passives.findIndex((def) => def.id === p.id);
      if (idx >= 0) {
        this.passiveLevel[idx] = p.level;
        this.markDiscovered('passives', p.id);
      }
    }
    for (const id of cp.evolvedIds) {
      const idx = g.weapons.findIndex((def) => def.id === id);
      if (idx >= 0) {
        this.evolved[idx] = 1;
        this.markDiscovered('evolutions', 'evo:' + id);
      }
    }
    this.banishedIds.length = 0;
    this.weaponBanished.fill(0);
    for (const id of cp.banishedIds) {
      this.banishedIds.push(id);
      if (id.startsWith('w:')) {
        const wIdx = g.weapons.findIndex((def) => def.id === id.slice(2));
        if (wIdx >= 0) this.weaponBanished[wIdx] = 1;
      }
    }
    this.banishLeft = cp.banishLeft;
    this.skipLeft = cp.skipLeft;
    this.pinsLeft = cp.pinLeft;
    // 진화 누계는 진화한 무기 수와 같다 (무기 하나는 한 번만 진화한다)
    let evolvedCount = 0;
    for (let i = 0; i < this.evolved.length; i++) if (this.evolved[i] === 1) evolvedCount++;
    this.journalRun.evolutions = evolvedCount;
    this.journalRun.evolvedWeapons = evolvedCount;

    // 체력: 패시브·메타·캐릭터 특성으로 최대 체력을 다시 계산한 뒤 저장값을 채운다
    this.maxHp = 0; this.hp = 0;
    this.recomputeStats();
    this.hp = Math.min(this.maxHp, Math.max(1, cp.hp));

    // 복구 직후 3초 무적 — 저장 시점의 적 밀집 속에서 곧바로 피격되지 않게 한다
    this.iframe = Math.max(this.iframe, CHECKPOINT_RESUME_INVULN_SEC);
    this.clearDashState();
    this.clearSkillState();

    // 연장 근무 복원: 클리어 우표는 진입 때 이미 반영됐으므로 metaAwarded 를 유지한다
    if (cp.overtime) {
      const ot = g.overtime;
      this.metaAwarded = true;
      this.overtimeActive = true;
      this.overtimeStartSec = cp.overtimeStartSec;
      this.overtimeAwardStamps = cp.overtimeAwardStamps;
      this.overtimeStep = -1; // 다음 고정 스텝에서 경과 시간 기준으로 단계·배율을 다시 계산한다
      this.updateOvertime();
      this.overtimeEliteTimer = ot.eliteIntervalSec;
    }

    // 이미 처치한 보스만 재소환에서 뺀다 — 미처치 보스는 elapsedSec 이 spawnSec 을 넘었어도 다시 등장한다
    // (사서·반송왕을 일시정지→새로고침으로 건너뛰던 익스플로잇 차단. 살아 있던 보스는 HP 전량으로 재소환된다)
    // 이 맵에 등장하는 보스(공통 + 맵 전용 최종 보스)만 복원 대상 — 다른 맵 전용 보스 인덱스는 스폰 루프에서 걸러진다
    const cpStageId = this.stage().id;
    for (let i = 0; i < g.bosses.length; i++) {
      if (!this.bossInStage(i, cpStageId)) continue;
      this.bossKilled[i] = cp.bossKilled[i] ? 1 : 0;
      this.bossSpawned[i] = this.bossKilled[i] === 1 ? 1 : 0;
    }
    // 같은 맵의 후순위 보스 등장 시각을 지난 복구라면 선순위 보스는 슬롯이 밀려난 뒤다 — 미처치
    // 기록이어도 다시 소환하지 않는다 (같은 프레임 소환→「물러납니다」 토스트 방지, PR #68 사후 리뷰 Minor)
    for (let i = 0; i < g.bosses.length; i++) {
      if (!this.bossInStage(i, cpStageId)) continue;
      for (let j = i + 1; j < g.bosses.length; j++) {
        if (!this.bossInStage(j, cpStageId)) continue;
        if (cp.elapsedSec >= this.bossSpawnSec(g.bosses[j])) { this.bossSpawned[i] = 1; break; }
      }
    }
    // 1분 생존 업적은 이미 지난 판정이다 — 복구 때 다시 알리지 않는다
    this.firstShiftChecked = cp.elapsedSec >= 60;
    this.nextUnlockAtSec = this.nextUnlockReachSec();

    // 스폰·이벤트 타이머: 새 런의 '첫 등장' 시각이 아니라 현재 시간 기준 주기로 다시 센다
    // (특급 배달은 game.quickMode.spawn 곡선 · 제한 시간도 이번 런 모드 기준)
    const cpSpawn = this.quick() ? this.quick()!.spawn : g.spawn;
    const tRatio = Math.min(1, cp.elapsedSec / this.runDurationSec());
    this.spawnTimer = cpSpawn.intervalStartSec +
      (cpSpawn.intervalEndSec - cpSpawn.intervalStartSec) * tRatio;
    this.eliteTimer = g.spawn.eliteIntervalSec;
    this.destructSpawnTimer = g.destructibles.firstSpawnSec;
    this.parcelSpawnTimer = g.addresseeParcel.firstSpawnSec;
    this.deliveryNextAtSec = cp.elapsedSec + g.deliveryMission.intervalSec;
    this.checkpointAtSec = cp.elapsedSec;
    this.checkpointMinute = Math.floor(cp.elapsedSec / 60);
    this.hudCache = '';
    this.updateHud(true);
  }

  /* ---------------- 연장 근무(엔드리스) ---------------- */

  /** 연장 근무 상태·배율·배지·선택 모달을 모두 초기 상태로 되돌린다 (resetRun·endRun 공용). */
  private resetOvertime(): void {
    this.overtimeActive = false;
    this.overtimeStartSec = 0;
    this.overtimeStep = 0;
    this.overtimeHpMul = 1;
    this.overtimeSpeedMul = 1;
    this.overtimeSpawnIntervalMul = 1;
    this.overtimeEliteTimer = 0;
    this.overtimeAwardStamps = 0;
    this.overtimeOfferOpen = false;
    this.overtimeOfferLibrarian = false;
    if (this.overtimeUnlockTimer !== null) {
      clearTimeout(this.overtimeUnlockTimer);
      this.overtimeUnlockTimer = null;
    }
    const modal = document.getElementById('overtime-modal');
    if (modal) {
      modal.classList.add('hidden');
      modal.classList.remove('is-locked');
      for (const b of modal.querySelectorAll<HTMLButtonElement>('.overtime-choice')) b.disabled = false;
    }
    this.hudEl('game-overtime-badge')?.classList.add('hidden');
    document.getElementById('btn-overtime-finish')?.classList.add('hidden');
  }

  /**
   * 15분 클리어(생존 15분) 또는 망각의 사서 처치 직후: 결과 화면 대신 연장 근무 선택 모달을 띄운다.
   * 모달이 열린 동안 게임은 일시정지되고, 350ms 입력 잠금(choiceLockMs)으로 오입력을 막는다.
   */
  private openOvertimeOffer(librarianBonus: boolean): void {
    if (!this.started || this.over || this.overtimeActive || this.overtimeOfferOpen) return;
    // 특급 배달(5분)은 연장 근무 없이 300초 생존·최종 보스 처치 즉시 클리어 결과 화면으로 끝낸다
    if (this.quick()) { this.endRun(true, librarianBonus); return; }
    const modal = document.getElementById('overtime-modal');
    if (!modal) {
      // DOM 이 없는 비정상 환경에서는 기존 정시 퇴근 흐름으로 안전하게 떨어진다
      this.endRun(true, librarianBonus);
      return;
    }
    this.overtimeOfferOpen = true;
    this.overtimeOfferLibrarian = librarianBonus;
    this.paused = true;
    this.input.resetAll();
    this.accumulator = 0; this.lastRafMs = 0;
    this.pinnedLevelUpSlots.clear();
    this.resetLevelUpCardMode();
    if (this.cardPopup.isOpen) this.cardPopup.close();
    this.closeQuickCodex();
    this.closeLevelUpRecipes();
    modal.classList.remove('hidden');
    modal.classList.add('is-locked');
    const buttons = Array.from(modal.querySelectorAll<HTMLButtonElement>('.overtime-choice'));
    for (const b of buttons) b.disabled = true;
    const lockMs = this.cfg.game.overtime.choiceLockMs;
    if (this.overtimeUnlockTimer !== null) clearTimeout(this.overtimeUnlockTimer);
    const unlock = (): void => {
      this.overtimeUnlockTimer = null;
      if (!this.overtimeOfferOpen) return;
      modal.classList.remove('is-locked');
      for (const b of buttons) b.disabled = false;
    };
    if (lockMs <= 0) unlock();
    else this.overtimeUnlockTimer = setTimeout(unlock, lockMs);
    this.hudCache = '';
    this.updateHud(true);
    this.syncDebugPanel();
  }

  /** 선택 모달을 닫고 상태만 정리한다 (선택 처리 직전 호출). */
  private closeOvertimeOffer(): void {
    this.overtimeOfferOpen = false;
    this.overtimeOfferLibrarian = false;
    if (this.overtimeUnlockTimer !== null) {
      clearTimeout(this.overtimeUnlockTimer);
      this.overtimeUnlockTimer = null;
    }
    const modal = document.getElementById('overtime-modal');
    if (modal) {
      modal.classList.add('hidden');
      modal.classList.remove('is-locked');
      for (const b of modal.querySelectorAll<HTMLButtonElement>('.overtime-choice')) b.disabled = false;
    }
  }

  private isOvertimeLocked(): boolean {
    const modal = document.getElementById('overtime-modal');
    return !!modal && modal.classList.contains('is-locked');
  }

  /** 「정시 퇴근 (결과 보기)」 — 기존 클리어 결과 화면을 그대로 실행한다. */
  private onOvertimeLeave(): void {
    if (!this.overtimeOfferOpen || this.isOvertimeLocked()) return;
    const librarianBonus = this.overtimeOfferLibrarian;
    this.closeOvertimeOffer();
    this.endRun(true, librarianBonus);
  }

  /** 「연장 근무 시작」 */
  private onOvertimeStart(): void {
    if (!this.overtimeOfferOpen || this.isOvertimeLocked()) return;
    const librarianBonus = this.overtimeOfferLibrarian;
    this.closeOvertimeOffer();
    this.beginOvertime(librarianBonus);
  }

  /**
   * 연장 근무 진입: 클리어 인정·클리어 우표·클리어 업적을 지금 1회만 반영하고,
   * 결과 화면으로 끝내지 않고 같은 런을 연장 근무 상태로 이어 간다.
   */
  private beginOvertime(librarianBonus: boolean): void {
    const meta = this.cfg.game.meta;
    const d = this.save.data;
    this.metaAwarded = true;
    // 일일 특급 배달이면 클리어 정산(레코드 저장 + 첫 클리어 +50)을 연장 진입 시 정확히 1회 반영한다
    // (야간 할증 ×1.6 은 기존 클리어 보상에만 적용, 일일 첫 클리어 +50 은 고정 가산)
    // 신규 노드 「명예 우표」: 클리어 정산 기념 우표 가산 (PR #121)
    const award = Math.round(
      (meta.clearStamps + (librarianBonus ? meta.librarianBonusStamps : 0))
      * (this.nightSurcharge ? NIGHT_STAMP_MUL : 1)
      * (1 + this.metaBonus('honor_stamp'))
    ) + this.settleDailyClear(true);
    this.overtimeAwardStamps = award;
    d.totalRuns++;
    d.totalClears++;
    this.save.addStamps(award); // 저장 포함
    // 클리어 인정(근무지 클리어 횟수·최단 클리어)을 먼저 1회 반영한다
    this.runNewRecords.push(...commitClear(d, {
      stageId: this.stage().id,
      clearSec: this.gameTime,
    }));
    // 클리어 업적(본관 정복자 등) 즉시 해금 — 누적 기록은 아직 반영 전이므로 live=false 뷰 그대로 확인한다
    this.grantAchievements(false);
    this.save.save();

    const ot = this.cfg.game.overtime;
    this.overtimeActive = true;
    this.overtimeStartSec = this.gameTime;
    this.overtimeStep = 0;
    this.overtimeHpMul = 1;
    this.overtimeSpeedMul = 1;
    this.overtimeSpawnIntervalMul = 1;
    this.overtimeEliteTimer = ot.eliteIntervalSec;

    this.paused = false;
    this.lastRafMs = 0; this.accumulator = 0;
    this.hudCache = '';
    this.updateHud(true);
    this.syncDebugPanel();
  }

  /** 연장 근무 경과 시간으로 난이도 단계·곱연산 배율을 갱신한다 (고정 스텝마다). */
  private updateOvertime(): void {
    const ot = this.cfg.game.overtime;
    const elapsed = Math.max(0, this.gameTime - this.overtimeStartSec);
    const step = Math.floor(elapsed / ot.stepSec);
    if (step === this.overtimeStep) return;
    this.overtimeStep = step;
    this.overtimeHpMul = Math.pow(ot.hpMulPerStep, step);
    this.overtimeSpeedMul = Math.pow(ot.speedMulPerStep, step);
    this.overtimeSpawnIntervalMul = Math.pow(ot.spawnIntervalMulPerStep, step);
  }

  /* ---------------- 경험치 / 레벨업 ---------------- */

  private expNeeded(): number {
    // 신규 노드 「우표 수집가」: 레벨업 필요 경험치 감소 (PR #121)
    const base = this.cfg.game.expBase + this.level * this.cfg.game.expPerLevel;
    return Math.max(1, Math.round(base * (1 - this.metaBonus('stamp_collector'))));
  }

  private gainExp(amount: number): void {
    // 특급 배달(5분): 경험치 입력에 ×expMultiplier + 소수 잔량 carry — 버리지 않고 다음 획득에 이월한다
    const runQuick = this.quick();
    if (runQuick) {
      const total = amount * runQuick.expMultiplier + this.quickExpCarry;
      const whole = Math.floor(total + 1e-9);
      this.quickExpCarry = total - whole;
      amount = whole;
    }
    this.exp += amount;
    const levelBefore = this.level;
    while (this.exp >= this.expNeeded()) {
      this.exp -= this.expNeeded();
      this.level++;
      this.pendingLevels++;
    }
    if (this.level > levelBefore) {
      // PR #122: 레벨업 때 플레이어·주변 적이 살짝 찌그러졌다 탄성 있게 원복 + 레벨 칩 HUD 펀치
      this.squashPlayer(0.22);
      this.squashNearbyEnemies(320);
      this.punchHud('game-level', 'hud-punch-pop');
    }
    this.pumpPopups();
  }

  /** 팝업 우선순위: 레벨업 → 소포 상자(개봉 연출 → 진화) → 사서 클리어 → 재개 */
  private pumpPopups(): void {
    // 보스 피니시 슬로우모션이 끝나기 전에는 팝업을 열지 않는다 (열면 paused로 슬로우모션이 동결된다)
    if (this.bossFinishPopupsPending) return;
    if (this.cardPopup.isOpen || this.chestRevealOpen || this.overtimeOfferOpen
      || this.parcelOpenOfferOpen || this.over || !this.started) return;
    if (this.pendingLevels > 0) {
      if (this.levelUpPool().length === 0) {
        // 보유 무기·보조 장비가 모두 만렙이고 가능한 진화·합체도 없을 때 — 회복 카드 3장 반복 팝업 대신
        // 남은 레벨업을 한 번에 자동 보급하고 다음 팝업(상자·클리어·재개)으로 넘어간다.
        const count = this.pendingLevels;
        this.pendingLevels = 0;
        const supply = this.grantEmptyPoolLevelUps(count);
        this.hudCache = '';
        this.updateHud(true);
      } else {
        this.openLevelUp();
        return;
      }
    }
    if (this.pendingChests > 0) { this.openChest(); return; }
    if (this.pendingChestChoice.length > 0) {
      const candidates = this.pendingChestChoice.slice();
      this.pendingChestChoice.length = 0;
      this.openEvolutionChoice(candidates);
      return;
    }
    if (this.pendingClear) {
      this.pendingClear = false;
      // 사서 처치 클리어: 바로 결과 화면을 띄우지 않고 연장 근무 선택 모달을 먼저 띄운다
      this.openOvertimeOffer(true);
      return;
    }
    if (this.paused) {
      this.paused = false; this.lastRafMs = 0; this.accumulator = 0;
    }
  }

  /* ---------------- 소포 상자 / 진화 ---------------- */

  private dropChest(x: number, y: number): void {
    for (let i = 0; i < this.chestActive.length; i++) {
      if (this.chestActive[i] === 0) {
        this.chestActive[i] = 1; this.chestX[i] = x; this.chestY[i] = y;
        return;
      }
    }
    // 풀 고갈 시 즉시 개봉 큐로 (보상 유실 방지)
    this.pendingChests++;
  }

  private evolutionCandidates(): number[] {
    const out: number[] = [];
    for (let i = 0; i < this.weaponLevel.length; i++) {
      const evo = this.evolutionByWeapon[i];
      if (!evo || this.evolved[i] === 1) continue;
      if (this.weaponLevel[i] < this.cfg.game.weaponMaxLevel) continue;
      const pIdx = this.evoPassiveIdx[i];
      if (pIdx < 0 || this.passiveLevel[pIdx] < 1) continue;
      out.push(i);
    }
    return out;
  }

  private openChest(): void {
    this.pendingChests--;
    const candidates = this.evolutionCandidates();
    if (candidates.length === 0) {
      // 진화 불가: 기념 우표로 대체 — 개봉 연출 모달에 보상 표시
      const fb = this.addRunStamps(this.cfg.game.meta.chestFallbackStamps);
      this.hudCache = ''; this.updateHud(true);
      this.showChestRevealModal('fallback', -1, fb);
      return;
    }
    if (candidates.length === 1) {
      // 진화 성공: 결과를 모달에 표시하고 계속하기에서 evolve()(소인·스탯·토스트) 적용
      this.showChestRevealModal('evolve', candidates[0], 0);
      return;
    }
    // 2개 이상: 개봉 안내 모달 → 계속하기에서 기존 진화 선택 팝업(cardPopup) 연결
    this.pendingChestChoice.length = 0;
    for (let i = 0; i < candidates.length; i++) this.pendingChestChoice.push(candidates[i]);
    this.showChestRevealModal('choice', -1, 0);
  }

  /** 소포 상자 개봉 연출 모달 표시 — 모달이 열려 있는 동안 게임은 일시정지된다. */
  private showChestRevealModal(kind: 'evolve' | 'choice' | 'fallback',
    weaponIdx: number, fallbackStamps: number): void {
    const modal = document.getElementById('chest-reveal-modal');
    if (!modal) return; // DOM 이 없으면(비정상 환경) 열 수 없음 — 상태만 변경
    const title = document.getElementById('chest-reveal-title')!;
    const result = document.getElementById('chest-reveal-result')!;
    const iconWrap = document.getElementById('chest-reveal-icon-wrap')!;
    const iconEl = document.getElementById('chest-reveal-result-icon')!;
    const headline = document.getElementById('chest-reveal-headline')!;
    const weaponEl = document.getElementById('chest-reveal-weapon')!;
    const stampEl = document.getElementById('chest-reveal-stamp')!;
    const descEl = document.getElementById('chest-reveal-desc')!;
    title.textContent = '소포 상자 개봉!';
    this.chestRevealAction = kind;
    this.chestRevealWeaponIdx = kind === 'evolve' ? weaponIdx : -1;
    if (kind === 'evolve') {
      const w = this.cfg.game.weapons[weaponIdx];
      const evo = this.evolutionByWeapon[weaponIdx]!;
      result.classList.remove('hidden');
      iconWrap.classList.remove('hidden');
      applySkillIcon(iconEl, 'evo:' + w.id);
      headline.className = 'chest-reveal-headline is-success';
      headline.textContent = '승급 성공!';
      weaponEl.classList.remove('hidden');
      weaponEl.textContent = w.name + ' → ' + evo.name;
      stampEl.classList.remove('hidden');
      stampEl.textContent = evo.stampText;
      descEl.classList.add('hidden');
      descEl.textContent = '';
    } else if (kind === 'fallback') {
      result.classList.remove('hidden');
      iconWrap.classList.add('hidden');
      headline.className = 'chest-reveal-headline is-reward';
      headline.textContent = '기념 우표 +' + fallbackStamps;
      weaponEl.classList.add('hidden'); weaponEl.textContent = '';
      stampEl.classList.add('hidden'); stampEl.textContent = '';
      descEl.classList.remove('hidden');
      descEl.textContent = '승급 조건을 채우지 못해 기념 우표로 대신 지급했습니다.';
    } else {
      result.classList.add('hidden');
      descEl.classList.remove('hidden');
      descEl.textContent = '승급할 무기를 고르는 화면이 이어서 열립니다.';
    }
    // 개봉 애니메이션 재시작 (매번 흔들림 → 열림)
    modal.classList.remove('hidden');
    modal.classList.remove('is-opening');
    void modal.offsetWidth;
    modal.classList.add('is-opening');
    this.chestRevealOpen = true;
    this.paused = true;
    this.input.resetAll();
    this.accumulator = 0; this.lastRafMs = 0;
  }

  /** 개봉 모달 [계속하기] — 닫힌 뒤 진화 적용/진화 선택 팝업 등 다음 흐름을 잇는다. */
  private onChestRevealContinue(): void {
    if (!this.chestRevealOpen) return;
    const modal = document.getElementById('chest-reveal-modal');
    modal?.classList.add('hidden');
    modal?.classList.remove('is-opening');
    this.chestRevealOpen = false;
    const action = this.chestRevealAction;
    const weaponIdx = this.chestRevealWeaponIdx;
    this.chestRevealAction = 'none';
    this.chestRevealWeaponIdx = -1;
    if (action === 'evolve' && weaponIdx >= 0) {
      this.evolve(weaponIdx);
    }
    // choice 는 pendingChestChoice 를 pumpPopups 가 이어서 진화 선택 팝업으로 연다.
    this.pumpPopups();
  }

  /** 진화 후보 2개 이상: 기존 PopupGuard(350ms/pointerup) 선택 팝업 재사용 (최대 3장 표시) */
  private openEvolutionChoice(candidates: number[]): void {
    this.closeQuickCodex();
    this.closeLevelUpRecipes();
    const choices: Choice[] = candidates.slice(0, 3).map((i) => {
      const evo = this.evolutionByWeapon[i]!;
      const w = this.cfg.game.weapons[i];
      const passive = this.cfg.game.passives.find((pp) => pp.id === evo.passiveId);
      return {
        id: 'evo:' + i, tag: '승급 가능',
        axis: this.weaponAxisLabel(w),
        axisIcon: axisIconForWeapon(w) ?? undefined,
        name: w.name + ' → ' + evo.name,
        sub: '「' + evo.stampText + '」 · ' + (passive ? passive.name : '') + '과 함께 승급',
        iconId: 'evo:' + w.id
      };
    });
    document.getElementById('card-popup-title')!.textContent =
      t('소포 상자 개봉! 승급할 무기를 고르세요');
    // 표시 카드(evo:i)로 currentLevelUpChoices 동기화 — 직전 레벨업 카드가 남지 않게 (PR #82)
    // levelUpPopupOpen=false 라 리롤·제외 버튼은 기존 가드대로 숨김.
    this.pinnedLevelUpSlots.clear();
    this.resetLevelUpCardMode();
    this.setCurrentLevelUpChoices(choices);
    this.levelUpPopupOpen = false; this.updateLevelUpControls();
    this.cardPopup.setCards(choices);
    this.paused = true;
    this.input.resetAll();
    this.accumulator = 0; this.lastRafMs = 0;
    this.cardPopup.open();
  }

  private evolve(weaponIdx: number): void {
    const evo = this.evolutionByWeapon[weaponIdx];
    if (!evo || this.evolved[weaponIdx] === 1) return;
    this.evolved[weaponIdx] = 1;
    // 도감 발견: 진화 무기 키 'evo:<weaponId>'
    this.markDiscovered('evolutions', 'evo:' + this.cfg.game.weapons[weaponIdx].id);
    // 배달 일지: 진화 누적·이번 판 진화 무기 수 (시간의 추적자 · 완전체 풀세트)
    this.journalRun.evolutions++;
    if (this.firstEvolutionSec < 0) this.firstEvolutionSec = Math.floor(this.gameTime);
    logEvent('evolution', {
      kind: 'evolution',
      mode: this.analyticsMode(),
      weaponId: this.cfg.game.weapons[weaponIdx].id,
      evolutionId: 'evo:' + this.cfg.game.weapons[weaponIdx].id,
      atSec: Math.floor(this.gameTime),
      runEvolutionIndex: this.journalRun.evolutions,
    });
    // 숙련 의뢰: 이번 판 진화 횟수 (레코 — 잔상을 남긴 자)
    this.masteryRun.evolutions++;
    let evolvedCount = 0;
    for (let i = 0; i < this.evolved.length; i++) if (this.evolved[i] === 1) evolvedCount++;
    this.journalRun.evolvedWeapons = evolvedCount;
    this.grantAchievements();
    this.startShake(6.75, 0.28);
    // PR #122: 진화 순간 — 찰나 히트스톱 + 미세 줌 + 스쿼시 & 스트레치
    this.triggerHitstop(JUICE_HITSTOP_FUSION_SEC);
    this.triggerPunchZoom();
    this.squashPlayer(0.22);
    this.showEvolutionStamp(evo);
    this.audio.playStampNoise();
    this.audio.playTone(this.cfg.game.tuning.endRunClearToneHz,
      this.cfg.game.tuning.endRunToneSec, this.cfg.game.tuning.endRunToneGain, 'triangle');
    this.hudCache = ''; this.updateHud(true);
  }

  private showEvolutionStamp(evo: { stampText: string }): void {
    const el = document.getElementById('evolution-stamp');
    const text = document.getElementById('evolution-stamp-text');
    if (!el || !text) return;
    text.textContent = evo.stampText;
    el.classList.remove('hidden');
    el.classList.remove('show');
    void el.offsetWidth; // 애니메이션 재시작
    el.classList.add('show');
    // 연속 진화 시 이전 타이머가 새 소인을 조기 숨기지 않도록 취소 후 재설정
    if (this.evolutionStampTimer !== null) clearTimeout(this.evolutionStampTimer);
    this.evolutionStampTimer = setTimeout(() => {
      this.evolutionStampTimer = null;
      el.classList.add('hidden');
      el.classList.remove('show');
    }, this.cfg.game.tuning.evolutionStampDisplayMs);
  }

  private ownedWeapons(): number {
    let n = 0;
    for (let i = 0; i < this.weaponLevel.length; i++) if (this.weaponLevel[i] > 0) n++;
    return n;
  }

  private ownedPassives(): number {
    let n = 0;
    for (let i = 0; i < this.passiveLevel.length; i++) if (this.passiveLevel[i] > 0) n++;
    return n;
  }

  /**
   * 보유 무기 인덱스를 슬롯 순서(획득 순)로 돌려준다.
   * 합체 무기는 소모한 두 무기 중 먼저 자리한 무기(첫 번째 슬롯)의 자리에 들어간다.
   */
  private orderedOwnedWeaponIdx(): number[] {
    const out: number[] = [];
    for (let k = 0; k < this.weaponOrder.length; k++) {
      const idx = this.weaponOrder[k];
      if (idx >= 0 && idx < this.weaponLevel.length && this.weaponLevel[idx] > 0 && !out.includes(idx)) {
        out.push(idx);
      }
    }
    for (let i = 0; i < this.weaponLevel.length; i++) {
      if (this.weaponLevel[i] > 0 && !out.includes(i)) out.push(i);
    }
    return out;
  }

  /** 합체 전용 무기(engine.json weapons[].fusionOnly)인지 */
  private isFusionWeaponIdx(idx: number): boolean {
    return idx >= 0 && idx < this.cfg.game.weapons.length
      && this.cfg.game.weapons[idx].fusionOnly === true;
  }

  /** 무기 표시 이름 — 진화했으면 진화명, 합체 무기는 합체명(w.name) 그대로 */
  private weaponDisplayName(idx: number): string {
    const evo = this.evolutionByWeapon[idx];
    if (this.evolved[idx] === 1 && evo) return evo.name;
    return this.cfg.game.weapons[idx].name;
  }

  /** 무기 표시 아이콘 id — 진화 'evo:<id>' · 합체 'fuse:<A>+<B>' · 일반 '<id>' */
  private weaponDisplayIconId(idx: number): string {
    const w = this.cfg.game.weapons[idx];
    const evo = this.evolutionByWeapon[idx];
    if (this.evolved[idx] === 1 && evo) return 'evo:' + w.id;
    const f = this.fusionByWeapon[idx];
    if (f) return 'fuse:' + f.weaponA + '+' + f.weaponB;
    return w.id;
  }

  /**
   * 합체 카드 자격: 합체 무기 미보유 + 두 재료 무기 모두 Lv.8 + 둘 다 미진화.
   * 한쪽이라도 이미 진화했으면 합체 카드는 뜨지 않는다.
   */
  private fusionChoiceEligible(fusionIdx: number): boolean {
    const g = this.cfg.game;
    if (this.fusionByWeapon[fusionIdx] === null) return false;
    if (this.weaponLevel[fusionIdx] > 0) return false;
    const a = this.fusionPairA[fusionIdx]; const b = this.fusionPairB[fusionIdx];
    if (a < 0 || b < 0) return false;
    if (this.weaponLevel[a] < g.weaponMaxLevel || this.weaponLevel[b] < g.weaponMaxLevel) return false;
    if (this.evolved[a] === 1 || this.evolved[b] === 1) return false;
    return true;
  }

  /* ---------------- 레벨업 카드 도감 보기 — 인게임 무기 도감 미니 팝업 ---------------- */

  /** 레벨업 카드별 도감 버튼 표시·문구 동기화 — 무기(w:)·합체(fuse:)·보조 장비(p:) 카드에만 보인다(회복·진화 선택 카드 없음) */
  private syncCodexButtons(): void {
    for (const btn of document.querySelectorAll<HTMLButtonElement>('#card-list .card-codex-btn')) {
      const card = this.currentLevelUpChoices[Number(btn.dataset.codexSlot)];
      const usable = !!card && (card.id.startsWith('w:') || card.id.startsWith('p:') || card.id.startsWith('fuse:'));
      btn.classList.toggle('hidden', !usable);
      if (usable) btn.setAttribute('aria-label', card.name + ' 도감 보기');
    }
  }

  /**
   * 레벨업 카드의 도감 버튼 → 인게임 무기 도감 미니 팝업.
   * 카드를 선택하지 않고 장비 상세(역할·수치·진화/합체 레시피)만 #codex-quick-modal 에 띄운다.
   * 뒤의 레벨업 선택 팝업·일시정지 상태는 건드리지 않는다 — 닫으면 그대로 카드를 고를 수 있다.
   */
  private openQuickCodex(slot: number): void {
    const card = this.currentLevelUpChoices[slot];
    const modal = document.getElementById('codex-quick-modal');
    if (!card || !modal || !this.cardPopup.isOpen) return;
    if (!this.buildQuickCodexContent(card)) return;
    this.closeLevelUpRecipes();
    this.quickCodexOpen = true;
    modal.classList.remove('hidden');
    const box = modal.querySelector<HTMLElement>('.codex-quick-box');
    if (box) box.scrollTop = 0;
    document.getElementById('btn-codex-quick-close')?.focus({ preventScroll: true });
  }

  /** 인게임 도감 미니 팝업 닫기 — 레벨업 선택 팝업·일시정지 상태는 그대로 둔다 */
  private closeQuickCodex(): void {
    if (!this.quickCodexOpen) return;
    this.quickCodexOpen = false;
    document.getElementById('codex-quick-modal')?.classList.add('hidden');
  }

  /** 도감 미니 팝업 머리(아이콘·분류 배지·이름) — 도감 카드와 같은 배지(.codex-badge + 아이콘) */
  private fillQuickCodexHead(iconId: string, name: string, kinds: Array<'evo' | 'fusion' | 'route'>): void {
    const iconWrap = document.getElementById('codex-quick-icon');
    const badgesEl = document.getElementById('codex-quick-badges');
    const titleEl = document.getElementById('codex-quick-title');
    if (!iconWrap || !badgesEl || !titleEl) return;
    iconWrap.textContent = '';
    iconWrap.appendChild(this.createCodexIcon(iconId, 'lg'));
    badgesEl.textContent = '';
    for (const kind of kinds) {
      const badge = document.createElement('span');
      badge.className = 'codex-badge ' + (kind === 'evo' ? 'is-evo' : kind === 'fusion' ? 'is-fusion' : 'is-route');
      badge.textContent = kind === 'evo' ? '승급' : kind === 'fusion' ? '결합' : '배달 노선';
      badge.prepend(createCodexBadgeIcon(kind));
      badgesEl.appendChild(badge);
    }
    titleEl.textContent = name;
  }

  /** 기본 수치 한 줄 — 피해 · 재사용 (레벨업 카드 sub 과 같은 문구) */
  private makeQuickCodexStats(w: WeaponDef): HTMLElement {
    const row = document.createElement('div');
    row.className = 'codex-quick-stats';
    const label = document.createElement('span');
    label.className = 'codex-quick-stats-label';
    label.textContent = '기본 수치';
    const value = document.createElement('span');
    appendHighlightedText(value, '피해 ' + w.damage + ' · 재사용 ' + w.cooldownSec + '초');
    row.append(label, value);
    return row;
  }

  /**
   * 레벨업 카드 한 장의 도감 팝업 내용을 채운다.
   * · 무기(w:) — 역할·수치 + 도감 드로어(진화/합체 조합, 미발견 결과는 ???)
   * · 합체(fuse:) — 합체 효과·수치 + 합체 조합식·재료 무기(도감 합체 드로어 재사용)
   * · 보조 장비(p:) — 효과 + 이 장비로 진화하는 무기 목록(미발견 ???)
   */
  private buildQuickCodexContent(card: Choice): boolean {
    const g = this.cfg.game;
    const body = document.getElementById('codex-quick-body');
    if (!body) return false;
    body.textContent = '';
    if (card.id.startsWith('w:')) {
      const idx = Number(card.id.slice(2));
      const w = g.weapons[idx];
      if (!w) return false;
      const evo = this.evolutionByWeapon[idx];
      const kinds: Array<'evo' | 'fusion' | 'route'> = [];
      if (evo && this.evolved[idx] !== 1) kinds.push('evo');
      if (this.isRouteLinkWeapon(w)) kinds.push('route');
      this.fillQuickCodexHead(card.iconId ?? w.id, card.name, kinds);
      const role = document.createElement('div');
      role.className = 'codex-quick-role';
      appendHighlightedText(role, w.role);
      body.append(role, this.makeQuickCodexStats(w), this.buildCodexWeaponDrawer(idx));
      return true;
    }
    if (card.id.startsWith('fuse:')) {
      const fi = Number(card.id.slice(5));
      const f = this.fusionByWeapon[fi];
      const w = g.weapons[fi];
      if (!f || !w) return false;
      const kinds: Array<'evo' | 'fusion' | 'route'> = ['fusion'];
      if (this.isRouteLinkWeapon(w)) kinds.push('route');
      this.fillQuickCodexHead(card.iconId ?? 'fuse:' + f.weaponA + '+' + f.weaponB, f.name, kinds);
      const desc = document.createElement('div');
      desc.className = 'codex-quick-desc';
      appendHighlightedText(desc, f.desc);
      body.append(desc, this.makeQuickCodexStats(w), this.buildCodexFusionDrawer(fi));
      return true;
    }
    if (card.id.startsWith('p:')) {
      const idx = Number(card.id.slice(2));
      const p = g.passives[idx];
      if (!p) return false;
      this.fillQuickCodexHead(p.id, p.name, []);
      const desc = document.createElement('div');
      desc.className = 'codex-quick-desc';
      appendHighlightedText(desc, p.desc);
      body.append(desc, this.buildQuickCodexPassiveLinks(idx));
      return true;
    }
    return false;
  }

  /** 보조 장비 도감 팝업 — 이 보조 장비로 진화하는 무기 목록(기본 → 진화, 미발견은 ???) */
  private buildQuickCodexPassiveLinks(passiveIdx: number): HTMLElement {
    const links = document.createElement('div');
    links.className = 'codex-evlinks';
    const label = document.createElement('span');
    label.className = 'codex-recipe-label';
    label.textContent = '이 보조 장비로 승급하는 무기';
    links.appendChild(label);
    const mats = this.evolutionMatsForPassive(passiveIdx);
    for (const m of mats) {
      const row = document.createElement('div');
      row.className = 'codex-evlink';
      row.appendChild(this.makeCodexRecipePart(m.baseIconId, m.name, '', !this.isDiscovered('weapons', m.baseIconId)));
      const arrow = document.createElement('span');
      arrow.className = 'codex-op codex-arrow';
      arrow.textContent = '→';
      row.appendChild(arrow);
      row.appendChild(this.makeCodexRecipePart(m.evoIconId, m.evoName, 'codex-part-evo',
        !this.isDiscovered('evolutions', m.evoIconId)));
      links.appendChild(row);
    }
    if (mats.length === 0) {
      const none = document.createElement('span');
      none.className = 'codex-none';
      none.textContent = '승급 무기 없음';
      links.appendChild(none);
    }
    return links;
  }

  /** 보조 장비 카드 「진화 재료」 — 이 패시브로 진화하는 미진화 무기를 기본 아이콘 → 진화 아이콘 순서로 수집 */
  private evolutionMatsForPassive(passiveIdx: number): EvoMat[] {
    const passive = this.cfg.game.passives[passiveIdx];
    const mats: EvoMat[] = [];
    if (!passive) return mats;
    for (let i = 0; i < this.cfg.game.weapons.length; i++) {
      const evo = this.evolutionByWeapon[i];
      if (!evo || evo.passiveId !== passive.id || this.evolved[i] === 1) continue;
      const w = this.cfg.game.weapons[i];
      mats.push({ baseIconId: w.id, evoIconId: 'evo:' + w.id, name: w.name, evoName: evo.name });
    }
    return mats;
  }

  /**
   * 카드 id('w:3' / 'p:1')를 이번 판 제외 목록의 키('w:<engine id>' / 'p:<engine id>')로 바꾼다.
   * 제외는 인덱스가 아니라 engine.json 장비 id 로 남겨 설정 순서 변경에 영향받지 않게 한다.
   */
  private banishKeyForCard(cardId: string): string | null {
    const g = this.cfg.game;
    if (cardId.startsWith('w:')) {
      const def = g.weapons[Number(cardId.slice(2))];
      return def ? 'w:' + def.id : null;
    }
    if (cardId.startsWith('p:')) {
      const def = g.passives[Number(cardId.slice(2))];
      return def ? 'p:' + def.id : null;
    }
    return null;
  }

  /** 현재 선택한 배달원의 선호 무기 id 집합 — 미보유 신규 무기 후보 하드 필터(14종) */
  private preferredWeaponIdSet(): Set<string> {
    const ch = this.cfg.game.characters[this.selectedCharacterIdx()];
    return new Set(ch ? ch.preferredWeaponIds : []);
  }

  /** 레벨업 후보 풀 (현재 빌드 상태 기준 — 리롤·제외 후에도 같은 상태로 재구성된다) */
  private levelUpPool(): Choice[] {
    const g = this.cfg.game;
    const preferredIds = this.preferredWeaponIdSet();
    const pool: Choice[] = [];
    for (let i = 0; i < g.weapons.length; i++) {
      const lv = this.weaponLevel[i];
      const w = g.weapons[i];
      if (this.banishedIds.includes('w:' + w.id)) continue; // 이번 판 제외한 장비
      if (w.fusionOnly === true) continue; // 합체 무기는 합체 카드로만 획득 (일반 후보 풀 제외)
      if (lv === 0 && w.startOnly) continue; // 타 캐릭터 시작 무기 획득 불가
      // 선호 무기 풀 하드 필터 — 미보유(신규) 무기 카드는 현재 배달원의 preferredWeaponIds 14종만 등장.
      // 이미 보유한 무기(lv > 0)의 강화 카드와 진화·합체 카드는 이 필터 대상이 아니다(풀 밖이어도 항상 등장).
      if (lv === 0 && !preferredIds.has(w.id)) continue;
      if (lv === 0 && this.ownedWeapons() >= this.weaponSlotLimit()) continue;
      if (lv >= g.weaponMaxLevel) continue;
      pool.push({
        id: 'w:' + i,
        tag: lv === 0 ? '새 무기' : '무기 ' + lv + ' → ' + (lv + 1) + '레벨',
        axis: this.weaponAxisLabel(w),
        axisIcon: axisIconForWeapon(w) ?? undefined,
        name: this.evolved[i] === 1 && this.evolutionByWeapon[i]
          ? this.evolutionByWeapon[i]!.name : w.name,
        sub: w.role + ' · 피해 ' + w.damage + ' · 재사용 ' + w.cooldownSec + '초',
        iconId: this.evolved[i] === 1 && this.evolutionByWeapon[i]
          ? 'evo:' + w.id : w.id
      });
    }
    for (let i = 0; i < g.passives.length; i++) {
      const lv = this.passiveLevel[i];
      const p = g.passives[i];
      if (this.banishedIds.includes('p:' + p.id)) continue; // 이번 판 제외한 보조 장비
      if (lv === 0 && this.ownedPassives() >= g.passiveSlots) continue;
      if (lv >= g.passiveMaxLevel) continue;
      pool.push({
        id: 'p:' + i,
        tag: lv === 0 ? '새 보조 장비' : '보조 ' + lv + ' → ' + (lv + 1) + '레벨',
        name: p.name, sub: p.desc,
        iconId: p.id
      });
    }
    // 합체 카드 — 지정 쌍 두 무기가 모두 Lv.8·미진화일 때 합체 카드 1장 (진화 카드와 같은 우선순위)
    for (const fi of this.fusionIdxList) {
      if (!this.fusionChoiceEligible(fi)) continue;
      const f = this.fusionByWeapon[fi]!;
      const w = g.weapons[fi];
      pool.push({
        id: 'fuse:' + fi,
        tag: '결합',
        axis: this.weaponAxisLabel(w),
        axisIcon: axisIconForWeapon(w) ?? undefined,
        name: f.name,
        sub: f.desc,
        iconId: 'fuse:' + f.weaponA + '+' + f.weaponB
      });
    }
    return pool;
  }

  /** 후보가 모자랄 때 채우는 회복 폴백 카드 (제외 버튼 없는 보급 카드) */
  private healFallbackChoice(): Choice {
    return {
      id: 'heal', tag: '보급', name: '우체국 커피',
      sub: '체력 +' + this.cfg.game.tuning.healAmount + ' 회복', iconId: 'heal'
    };
  }

  /** 카드 후보가 이미 보유 중인 무기(lv > 0) 강화 카드인지 */
  private isOwnedWeaponCardId(cardId: string): boolean {
    if (!cardId.startsWith('w:')) return false;
    const idx = Number(cardId.slice(2));
    return idx >= 0 && idx < this.weaponLevel.length && this.weaponLevel[idx] > 0;
  }

  /** 레벨업 카드 추첨 가중치 — 보유 중인 무기(lv > 0)는 engine.json ownedWeaponWeight(×2), 나머지는 1 */
  private choiceDrawWeight(c: Choice): number {
    let w = this.isOwnedWeaponCardId(c.id) ? this.cfg.game.levelUp.ownedWeaponWeight : 1;
    if (this.runQuickMode && this.runQuickBuildDir && c.id.startsWith('w:')) {
      const def = this.cfg.game.weapons[Number(c.id.slice(2))];
      if (def && QUICK_BUILD_DIRS[this.runQuickBuildDir]?.includes(def.behavior)) w *= 3;
    }
    return w;
  }

  /** 비복원 가중치 추첨에서 1장 인덱스를 뽑는다 (비핫패스 전용) */
  private pickWeightedChoiceIdx(list: readonly Choice[]): number {
    let total = 0;
    for (let i = 0; i < list.length; i++) total += this.choiceDrawWeight(list[i]);
    if (total <= 0) return (this.nextRand() * list.length) | 0;
    let roll = this.nextRand() * total;
    for (let i = 0; i < list.length; i++) {
      roll -= this.choiceDrawWeight(list[i]);
      if (roll < 0) return i;
    }
    return list.length - 1;
  }

  /**
   * 후보 풀에서 3장 가중치 추첨.
   * - 보유 중인 무기(lv > 0) 카드는 ownedWeaponWeight(×2) 가중치를 받는다.
   * - 민준 고유 규칙(specialist): 강화 가능한 보유 무기가 후보에 있으면 최소 N장(1장)을 보장한다
   *   (보유 무기가 모두 만렙이거나 제외되어 후보에 없으면 일반 풀로 폴백).
   *   리롤로 직전 3장이 제외돼 후보에 보유 무기 카드가 없을 때는 보장을 우선해
   *   제외됐던 보유 무기 강화 카드까지 다시 허용한다.
   * - excludeIds(직전 표시 3장) 제외 및 count(기본 3) 미만 시 제외 해제·회복 카드 폴백 규칙은 그대로 유지한다.
   * - count 는 카드 고정(핀) 리롤에서 고정되지 않은 슬롯 수만큼만 뽑을 때 쓴다(기본 3 = 기존과 동일).
   */
  private drawLevelUpChoices(pool: Choice[], excludeIds: readonly string[], count = 3): Choice[] {
    // 합체 카드: 자격을 갖춘 동안 항상 선택지에 포함한다(진화 카드와 같은 우선순위).
    // 거절(다른 카드 선택)하면 다음 레벨업에 다시 제안되지만 강제하지는 않는다.
    // 합체 2종 이상이 동시에 자격을 갖추면 합체 카드가 2장 이상(최대 3장) 표시된다 — 현행 유지 확정
    //   (PR #82 결정 기록: 뮤즈 Minor 1 · Gemini 동의).
    const fusionChoices = pool.filter((c) => c.id.startsWith('fuse:'));
    const normalPool = fusionChoices.length > 0
      ? pool.filter((c) => !c.id.startsWith('fuse:')) : pool;
    let candidates = excludeIds.length > 0
      ? normalPool.filter((c) => !excludeIds.includes(c.id))
      : normalPool.slice();
    if (candidates.length < count) candidates = normalPool.slice();
    const remaining = candidates.slice();
    const choices: Choice[] = [];
    for (const fc of fusionChoices) { if (choices.length < count) choices.push(fc); }
    let guaranteedAdded = 0;
    // P1 특급 빌드 계획감: 특급 배달 첫 레벨업(60초 이내)에는 보유 무기 강화 카드 1장 보장
    if (this.runQuickMode && !this.quickFirstCardGuaranteed && this.gameTime <= 60 && choices.length < count) {
      const ownedPool = remaining.filter((c) => this.isOwnedWeaponCardId(c.id));
      if (ownedPool.length > 0) {
        const picked = ownedPool[this.pickWeightedChoiceIdx(ownedPool)];
        remaining.splice(remaining.indexOf(picked), 1);
        choices.push(picked);
        guaranteedAdded++;
        this.quickFirstCardGuaranteed = true;
      }
    }
    if (this.activeRuleKind === RULE_SPECIALIST && this.ruleMinjunGuarantee > 0) {
      const want = Math.min(count - choices.length, this.ruleMinjunGuarantee);
      let ownedPool = remaining.filter((c) => this.isOwnedWeaponCardId(c.id));
      if (ownedPool.length === 0 && excludeIds.length > 0) {
        // 리롤: 직전 3장 제외 때문에 후보에 보유 무기 강화 카드가 하나도 없으면
        // '항상 1장 보장'을 우선해 제외됐던 보유 무기 강화 카드까지 다시 허용한다.
        ownedPool = normalPool.filter((c) => this.isOwnedWeaponCardId(c.id));
      }
      while (guaranteedAdded < want && ownedPool.length > 0) {
        const pickIdx = this.pickWeightedChoiceIdx(ownedPool);
        const picked = ownedPool[pickIdx];
        ownedPool.splice(pickIdx, 1);
        const remIdx = remaining.indexOf(picked);
        if (remIdx >= 0) remaining.splice(remIdx, 1);
        choices.push(picked);
        guaranteedAdded++;
        this.quickFirstCardGuaranteed = true;
      }
    }
    // 게임필 셔플 백: 남은 칸은 주머니에서 뽑아 특정 카드 가뭄을 막는다.
    // 보장 카드로 이미 뽑힌 카드는 주머니에서도 1장 빼서 주기를 맞춘다.
    for (const c of choices) this.cardBag.consume(c.id);
    const bagPool = new Map<string, number>();
    for (const c of remaining) bagPool.set(c.id, Math.max(1, Math.round(this.choiceDrawWeight(c))));
    const shownIds = new Set(choices.map((c) => c.id));
    while (choices.length < count && remaining.length > 0) {
      const pickedId = this.cardBag.draw(bagPool, shownIds, () => this.nextRand());
      const pickIdx = pickedId === null ? this.pickWeightedChoiceIdx(remaining)
        : remaining.findIndex((c) => c.id === pickedId);
      const idx = pickIdx >= 0 ? pickIdx : this.pickWeightedChoiceIdx(remaining);
      choices.push(remaining[idx]);
      shownIds.add(remaining[idx].id);
      remaining.splice(idx, 1);
    }
    if (guaranteedAdded > 0) {
      this.ruleMinjunGuaranteeCount++;
      this.ruleHighlightTimer = 1.6;
      // 보장 카드가 항상 첫 번째 칸에만 고정되지 않도록 뽑힌 카드를 섞는다
      for (let i = choices.length - 1; i > 0; i--) {
        const j = (this.nextRand() * (i + 1)) | 0;
        const tmp = choices[i]; choices[i] = choices[j]; choices[j] = tmp;
      }
    }
    while (choices.length < count) choices.push(this.healFallbackChoice());
    return choices;
  }

  /**
   * 제외한 카드 자리를 채울 후보 1장 (보유 무기 가중치 ×2 동일 적용).
   * 표시 중인 다른 카드·제외한 카드는 새 후보에서 빼고, 남은 후보가 없으면 회복 폴백 카드를 쓴다.
   */
  private drawBanishReplacement(pool: Choice[], excludeIds: readonly string[]): Choice {
    const candidates = pool.filter((c) => !excludeIds.includes(c.id));
    if (candidates.length === 0) return this.healFallbackChoice();
    if (this.activeRuleKind === RULE_SPECIALIST && this.ruleMinjunGuarantee > 0) {
      const keptOwned = excludeIds.some((id, idx) =>
        idx < excludeIds.length - 1 && this.isOwnedWeaponCardId(id));
      if (!keptOwned) {
        const ownedCandidates = candidates.filter((c) => this.isOwnedWeaponCardId(c.id));
        if (ownedCandidates.length > 0) {
          return ownedCandidates[this.pickWeightedChoiceIdx(ownedCandidates)];
        }
      }
    }
    const bagPool = new Map<string, number>();
    for (const c of candidates) bagPool.set(c.id, Math.max(1, Math.round(this.choiceDrawWeight(c))));
    const pickedId = this.cardBag.draw(bagPool, new Set(excludeIds), () => this.nextRand());
    const found = pickedId === null ? undefined : candidates.find((c) => c.id === pickedId);
    return found ?? candidates[this.pickWeightedChoiceIdx(candidates)];
  }

  /** 조합식 색 계산에 쓰는 이번 판 진행 상태 (승급 보조·승급 완료·결합 완료·합체 쌍) */
  private levelUpRecipeContext() {
    const fusionPairs = this.fusionIdxList.map((fi) => ({
      fi, a: this.fusionPairA[fi], b: this.fusionPairB[fi],
    }));
    return {
      evoPassiveIdx: this.evoPassiveIdx,
      evolved: this.evolved,
      weaponLevel: this.weaponLevel,
      fusionPairs,
    };
  }

  /** 현재 표시 카드 목록을 보관·동기화한다 (제외 시 그 자리만 교체하기 위해) */
  private setCurrentLevelUpChoices(choices: readonly Choice[]): void {
    this.currentLevelUpChoices.length = 0;
    for (const c of choices) this.currentLevelUpChoices.push(c);
    // 같은 승급·결합 조합식에 엮인 카드끼리 같은 색 — 조합표 팝업 행도 이 색을 따라간다
    const colors = assignLevelUpRecipeColors(choices.map((c) => c.id), this.levelUpRecipeContext());
    this.currentLevelUpRecipeColors = colors;
    for (let i = 0; i < choices.length; i++) choices[i].recipeGroup = colors.cardGroups[i] ?? -1;
  }

  /**
   * 레벨업 후보 풀이 비었을 때(보유 무기·보조 장비 모두 만렙, 가능한 진화·합체 없음) 남은 레벨업을
   * 한 번에 자동 보급한다 — 체력 회복, 이미 가득 차 회복이 버려진 회차는 소량 기념 우표 보너스로 전환.
   */
  private grantEmptyPoolLevelUps(count: number): { healed: number; stamps: number } {
    if (count <= 0) return { healed: 0, stamps: 0 };
    const heal = this.cfg.game.tuning.healAmount;
    const bonus = Math.max(1, Math.floor(this.cfg.game.levelUp.skipStampReward / 2));
    let healed = 0;
    let wasted = 0;
    for (let i = 0; i < count; i++) {
      const before = this.hp;
      this.hp = Math.min(this.maxHp, this.hp + heal);
      const gained = this.hp - before;
      healed += gained;
      if (gained < 1) wasted++;
    }
    const stamps = wasted > 0 ? this.addRunStamps(wasted * bonus) : 0;
    return { healed: Math.round(healed), stamps };
  }

  private openLevelUp(): void {
    this.pinnedLevelUpSlots.clear(); // 새 레벨업 선택창 — 카드 고정(핀) 표시만 초기화, 남은 잠금 횟수(pinsLeft)는 판 단위 유지
    this.resetLevelUpCardMode();
    const choices = this.drawLevelUpChoices(this.levelUpPool(), []);
    this.setCurrentLevelUpChoices(choices);
    // 지금 처리 중인 회차의 레벨 — 대량 레벨업 때 this.level 은 최종 레벨이라 회차별로 올라가게 계산한다
    // (pendingLevels 는 이번 회차를 포함한 남은 횟수: 첫 회차 = level - pendingLevels + 1)
    const currentStepLevel = Math.max(2, this.level - this.pendingLevels + 1);
    document.getElementById('card-popup-title')!.textContent = this.pendingLevels > 1
      ? t('레벨 업! {level}레벨 (남은 {n}회) — 능력을 고르세요', { level: currentStepLevel, n: this.pendingLevels })
      : t('레벨 업! {level}레벨 — 능력을 고르세요', { level: currentStepLevel });
    this.levelUpPopupOpen = true;
    this.updateLevelUpControls();
    this.cardPopup.setCards(choices);
    this.paused = true;
    this.input.resetAll();
    this.accumulator = 0; this.lastRafMs = 0;
    this.cardPopup.open();
  }

  /**
   * 레벨업 모달의 리롤·건너뛰기·제외 버튼 상태를 한 번에 동기화한다
   * (레벨업 팝업에서만 표시 — 소포 상자 진화 선택에서는 모두 숨김).
   */
  private updateLevelUpControls(): void {
    const lv = this.cfg.game.levelUp;
    const reroll = document.getElementById('btn-card-reroll') as HTMLButtonElement | null;
    if (reroll) {
      reroll.classList.toggle('hidden', !this.levelUpPopupOpen);
      this.setActionCountBadge(reroll, this.rerollsLeft);
      reroll.setAttribute('aria-label', '다시 뽑기 (남은 ' + this.rerollsLeft + '회)');
      // 카드가 모두 고정되어 있으면 다시 뽑아도 바뀔 자리가 없다 — 비활성 + 안내 title
      const allPinned = this.allShownLevelUpCardsPinned();
      reroll.disabled = this.rerollsLeft <= 0 || allPinned;
      reroll.title = this.rerollsLeft <= 0 ? '다시 뽑기 횟수를 다 썼어요'
        : allPinned ? '모든 카드가 고정되어 있어요' : '카드를 다시 뽑습니다';
    }
    const skip = document.getElementById('btn-card-skip') as HTMLButtonElement | null;
    if (skip) {
      skip.classList.toggle('hidden', !this.levelUpPopupOpen);
      this.setActionCountBadge(skip, this.skipLeft);
      skip.setAttribute('aria-label', '건너뛰기 (남은 ' + this.skipLeft + '회)');
      skip.title = '레벨업 1회를 건너뜁니다 — 기념 우표 +' + lv.skipStampReward
        + ' · 체력 +' + lv.skipHealAmount;
      skip.disabled = this.skipLeft <= 0;
    }
    const autoAll = document.getElementById('btn-card-auto-all') as HTMLButtonElement | null;
    if (autoAll) {
      // 다중 레벨업(남은 2회 이상)일 때만 — 남은 회차를 한 번에 자동 선택한다
      autoAll.classList.toggle('hidden', !(this.levelUpPopupOpen && this.pendingLevels >= 2));
      autoAll.textContent = t('남은 {n}회 자동 선택', { n: this.pendingLevels });
    }
    this.syncLevelUpModeButtons();
    this.syncCodexButtons();
    this.syncPinMarks();
    this.renderLevelUpRecipes();
  }

  /** 액션 버튼·카운터 안의 숫자 배지(.action-count-badge)만 갱신한다 — 아이콘·라벨은 그대로 */
  private setActionCountBadge(el: HTMLElement, count: number): void {
    const badge = el.querySelector<HTMLElement>('.action-count-badge');
    if (badge) badge.textContent = String(Math.max(0, count));
  }

  /**
   * 레벨업 모달 상단 조합표 아이콘(#btn-levelup-recipes)과 조합표 팝업(#levelup-recipe-modal) 본문을 그린다.
   * 보유 무기 조합식 + 미보유(아직 못 얻은) 무기 조합식을 표시하고 현재 카드 매칭을 강조한다.
   * 표시할 조합식이 0건이거나 레벨업 팝업이 아니면(진화 선택 등) 아이콘을 숨기고 팝업도 닫는다.
   */
  private renderLevelUpRecipes(): void {
    const btn = document.getElementById('btn-levelup-recipes');
    const dot = document.getElementById('levelup-recipe-dot');
    const body = document.getElementById('levelup-recipe-body');
    if (!btn || !dot || !body) return;
    if (!this.levelUpPopupOpen) {
      btn.classList.add('hidden');
      dot.classList.add('hidden');
      body.replaceChildren();
      this.closeLevelUpRecipes();
      return;
    }
    const g = this.cfg.game;
    const offeredIds = new Set(this.currentLevelUpChoices.map((c) => c.id));
    const rows: HTMLElement[] = [];
    let fusionMatch = false; // 결합 재료가 카드에 등장한 행이 하나라도 있으면 아이콘에 점 표시

    // 조합식 부품 한 칸 — [아이콘 + 이름]. 모르는(미보유·미진화·미합체) 부품은 아이콘 없이 '?'만 둔다.
    const makePart = (iconId: string | null, name: string | null): HTMLElement => {
      const part = document.createElement('span');
      part.className = 'lr-part';
      if (!iconId || name === null) {
        part.classList.add('is-unknown');
        const q = document.createElement('span');
        q.className = 'lr-ico is-unknown';
        q.textContent = '?';
        part.appendChild(q);
        return part;
      }
      const ico = document.createElement('span');
      ico.className = 'lr-ico';
      ico.setAttribute('aria-hidden', 'true');
      const icon = document.createElement('span');
      if (applySkillIcon(icon, iconId)) {
        ico.appendChild(icon);
      } else {
        ico.classList.add('is-unknown');
        ico.textContent = '?';
      }
      const nameEl = document.createElement('span');
      nameEl.className = 'lr-part-name';
      nameEl.textContent = name;
      part.append(ico, nameEl);
      return part;
    };
    const makeOp = (text: string, arrow = false): HTMLElement => {
      const op = document.createElement('span');
      op.className = 'lr-op' + (arrow ? ' lr-arrow' : '');
      op.textContent = text;
      return op;
    };
    const makeParts = (a: HTMLElement, b: HTMLElement, c: HTMLElement): HTMLElement => {
      const parts = document.createElement('span');
      parts.className = 'lr-parts';
      parts.append(a, makeOp('+'), b, makeOp('→', true), c);
      return parts;
    };
    // 지금 뜬 카드와 같은 조합식인 행 — 카드와 같은 색 번호를 행의 부품 박스에 입힌다(배지·분홍 배경 없음)
    const applyRecipeColor = (row: HTMLElement, recipeKey: string): void => {
      const group = this.currentLevelUpRecipeColors.recipeGroups[recipeKey];
      if (typeof group === 'number' && group >= 0) {
        row.classList.add('is-recipe-linked');
        row.dataset.recipeGroup = String(group);
      }
    };

    // 1) 보유 무기의 1:1 진화 보조 장비
    for (let i = 0; i < g.weapons.length; i++) {
      if (this.weaponLevel[i] <= 0 || this.evolved[i] === 1) continue;
      const evo = this.evolutionByWeapon[i];
      if (!evo) continue;
      const pIdx = this.evoPassiveIdx[i];
      if (pIdx < 0) continue;
      const pDef = g.passives[pIdx];
      const hasPassive = this.passiveLevel[pIdx] > 0;
      const evolved = this.evolved[i] === 1;
      const row = document.createElement('div');
      row.className = 'lr-row lr-row-recipe';
      const parts = makeParts(
        makePart(g.weapons[i].id, g.weapons[i].name),
        makePart(hasPassive ? pDef.id : null, hasPassive ? pDef.name : null),
        makePart(evolved ? 'evo:' + g.weapons[i].id : null, evolved ? evo.name : null),
      );
      row.append(parts);
      applyRecipeColor(row, 'evo:' + i);
      rows.push(row);
    }

    // 2) 보유 무기가 재료로 포함된 무기+무기 합체 레시피
    const prefSet = new Set(g.characters[this.selectedCharacterIdx()].preferredWeaponIds);
    for (let k = 0; k < this.fusionIdxList.length; k++) {
      const fi = this.fusionIdxList[k];
      if (this.weaponLevel[fi] > 0) continue; // 이미 합체 완료
      const f = this.fusionByWeapon[fi];
      if (!f) continue;
      const a = this.fusionPairA[fi];
      const b = this.fusionPairB[fi];
      if (a < 0 || b < 0) continue;
      if (this.evolved[a] === 1 || this.evolved[b] === 1) continue; // 한쪽이라도 진화한 재료는 합체 불가
      const hasA = this.weaponLevel[a] > 0 && this.evolved[a] === 0;
      const hasB = this.weaponLevel[b] > 0 && this.evolved[b] === 0;
      if (!hasA && !hasB) continue;
      const partnerIdx = hasA ? b : a;
      const partnerDef = g.weapons[partnerIdx];
      // 상대 무기를 미보유 상태이고 현재 배달원 선호 풀에도 없으면 표시 생략
      if (!(hasA && hasB) && !prefSet.has(partnerDef.id)) continue;
      const isMatch = !(hasA && hasB) && offeredIds.has('w:' + partnerIdx);
      if (isMatch) fusionMatch = true; // 결합 재료가 카드에 등장 → 조합표 아이콘 점 표시
      const done = this.weaponLevel[fi] > 0;
      const row = document.createElement('div');
      row.className = 'lr-row lr-row-recipe';
      const parts = makeParts(
        makePart(hasA ? g.weapons[a].id : null, hasA ? g.weapons[a].name : null),
        makePart(hasB ? g.weapons[b].id : null, hasB ? g.weapons[b].name : null),
        makePart(done ? 'fuse:' + f.weaponA + '+' + f.weaponB : null, done ? f.name : null),
      );
      row.append(parts);
      applyRecipeColor(row, 'fusion:' + fi);
      rows.push(row);
    }

    // 3) 미보유(아직 못 얻은) 무기 조합식 — 접힌 details 안에 모아 둔다 (기본 닫힘)
    const lockedRows: HTMLElement[] = [];
    // 3-1) 미보유 무기의 1:1 진화 보조 장비
    for (let i = 0; i < g.weapons.length; i++) {
      if (this.weaponLevel[i] > 0 || this.evolved[i] === 1) continue;
      const evo = this.evolutionByWeapon[i];
      if (!evo) continue;
      const pIdx = this.evoPassiveIdx[i];
      if (pIdx < 0) continue;
      const pDef = g.passives[pIdx];
      const ownsPassive = this.passiveLevel[pIdx] > 0;
      const row = document.createElement('div');
      row.className = 'lr-row lr-row-recipe is-locked';
      // 미보유 무기·진화 결과는 '?', 보유 중인 보조 장비만 아이콘·이름
      const parts = makeParts(
        makePart(null, null),
        makePart(ownsPassive ? pDef.id : null, ownsPassive ? pDef.name : null),
        makePart(null, null),
      );
      row.append(parts);
      applyRecipeColor(row, 'evo:' + i);
      lockedRows.push(row);
    }
    // 3-2) 둘 다 미보유인 무기+무기 합체 레시피
    for (let k = 0; k < this.fusionIdxList.length; k++) {
      const fi = this.fusionIdxList[k];
      if (this.weaponLevel[fi] > 0) continue; // 이미 합체 완료
      const f = this.fusionByWeapon[fi];
      if (!f) continue;
      const a = this.fusionPairA[fi];
      const b = this.fusionPairB[fi];
      if (a < 0 || b < 0) continue;
      if (this.evolved[a] === 1 || this.evolved[b] === 1) continue; // 한쪽이라도 진화한 재료는 합체 불가
      const hasA = this.weaponLevel[a] > 0 && this.evolved[a] === 0;
      const hasB = this.weaponLevel[b] > 0 && this.evolved[b] === 0;
      if (hasA || hasB) continue; // 한쪽이라도 보유 중이면 위 2)에서 처리
      const isMatch = offeredIds.has('w:' + a) || offeredIds.has('w:' + b);
      const ownedA = this.weaponLevel[a] > 0 || this.evolved[a] === 1;
      const ownedB = this.weaponLevel[b] > 0 || this.evolved[b] === 1;
      const done = this.weaponLevel[fi] > 0;
      const row = document.createElement('div');
      row.className = 'lr-row lr-row-recipe is-locked';
      const parts = makeParts(
        makePart(ownedA ? g.weapons[a].id : null, ownedA ? g.weapons[a].name : null),
        makePart(ownedB ? g.weapons[b].id : null, ownedB ? g.weapons[b].name : null),
        makePart(done ? 'fuse:' + f.weaponA + '+' + f.weaponB : null, done ? f.name : null),
      );
      if (isMatch) fusionMatch = true;
      row.append(parts);
      applyRecipeColor(row, 'fusion:' + fi);
      lockedRows.push(row);
    }

    const ownedCount = rows.length;
    const totalCount = ownedCount + lockedRows.length;
    if (totalCount === 0) {
      btn.classList.add('hidden');
      dot.classList.add('hidden');
      body.replaceChildren();
      this.closeLevelUpRecipes();
      return;
    }
    btn.classList.remove('hidden');
    dot.classList.toggle('hidden', !fusionMatch);
    const allRows: HTMLElement[] = rows.slice();
    if (lockedRows.length > 0) {
      const details = document.createElement('details');
      details.className = 'lr-locked-details';
      const summary = document.createElement('summary');
      summary.className = 'lr-locked-summary';
      const label = document.createElement('span');
      label.className = 'lr-locked-label';
      label.textContent = '미보유 무기 조합식 ' + lockedRows.length + '건';
      const chevron = document.createElement('span');
      chevron.className = 'lr-locked-chevron';
      chevron.setAttribute('aria-hidden', 'true');
      chevron.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 9l6 6 6-6"/></svg>';
      summary.append(label, chevron);
      const list = document.createElement('div');
      list.className = 'lr-locked-list';
      list.append(...lockedRows);
      details.append(summary, list);
      allRows.push(details);
    }
    body.replaceChildren(...allRows);
  }

  /**
   * 레벨업 모달 상단 조합표 아이콘 → 조합표 미니 팝업(#levelup-recipe-modal).
   * 카드를 선택하지 않고 보유·미보유 조합식만 띄운다. 뒤의 레벨업 선택 팝업·일시정지·모드 상태는 그대로 둔다.
   */
  private openLevelUpRecipes(): void {
    const modal = document.getElementById('levelup-recipe-modal');
    if (!modal || !this.levelUpPopupOpen || !this.cardPopup.isOpen) return;
    this.renderLevelUpRecipes();
    const btn = document.getElementById('btn-levelup-recipes');
    if (!btn || btn.classList.contains('hidden')) return;
    this.closeQuickCodex();
    this.levelUpRecipeOpen = true;
    modal.classList.remove('hidden');
    const box = modal.querySelector<HTMLElement>('.levelup-recipe-box');
    if (box) box.scrollTop = 0;
    document.getElementById('btn-levelup-recipe-close')?.focus({ preventScroll: true });
  }

  /** 조합표 미니 팝업 닫기 — 레벨업 선택 팝업·일시정지·모드 상태는 그대로 둔다 */
  private closeLevelUpRecipes(): void {
    if (!this.levelUpRecipeOpen) return;
    this.levelUpRecipeOpen = false;
    document.getElementById('levelup-recipe-modal')?.classList.add('hidden');
  }

  /** 레벨업 카드 제외 가능 여부 — 무기(w:)·보조 장비(p:)만 (합체·회복·진화 선택 카드는 제외 불가) */
  private isBanishableChoice(card: Choice): boolean {
    return card.id !== 'heal' && !card.id.startsWith('evo:') && !card.id.startsWith('fuse:');
  }

  /** 레벨업 카드 고정 가능 여부 — 무기(w:)·합체(fuse:)·보조 장비(p:) 카드만 (회복·진화 선택 카드 없음) */
  private isPinnableChoice(card: Choice): boolean {
    return isPinnableCardId(card.id);
  }

  /** 지금 표시 중인 카드로 그 모드를 켤 수 있는지 — 레벨업 팝업에서만, 대상 카드가 1장 이상 있어야 한다 */
  private levelUpModeAvailable(mode: 'pin' | 'banish'): boolean {
    if (!this.levelUpPopupOpen) return false;
    const cards = this.currentLevelUpChoices;
    if (mode === 'pin') {
      // 잠금 횟수가 남았거나 이미 고정된 카드가 있으면 모드 진입 가능 — 0회여도 고정 카드 해제용으로 가능
      return cards.some((c) => this.isPinnableChoice(c))
        && (this.pinsLeft > 0 || hasPinnedCard(this.pinnedLevelUpSlots, cards));
    }
    return this.banishLeft > 0 && cards.some((c) => this.isBanishableChoice(c));
  }

  /** [잠금]·[제외] 모드 토글 — 상호배타(normal | pin | banish). 같은 버튼을 다시 누르면 normal */
  private toggleLevelUpCardMode(mode: 'pin' | 'banish'): void {
    if (!this.levelUpPopupOpen || !this.cardPopup.isOpen || !this.levelUpModeAvailable(mode)) return;
    this.levelUpCardMode = this.levelUpCardMode === mode ? 'normal' : mode;
    this.updateLevelUpControls();
  }

  /** 모드 초기화 — 팝업을 열고 닫거나 리롤·제외·선택할 때 항상 normal 로 돌아간다 */
  private resetLevelUpCardMode(): void {
    this.levelUpCardMode = 'normal';
  }

  /**
   * 모드 상태에서 카드 탭 — PopupCardModal 이 선택(close→applyChoice) 대신 이걸 먼저 부른다.
   * pin: 고정은 잠금 1회 차감·해제는 차감 없음(모드 유지), banish: 카드 제외(성공 시 normal 자동 복귀).
   * 불가 카드(회복·진화·합체)는 무시하고 팝업을 유지한다. 처리했으면 true — 카드 선택으로 넘어가지 않는다.
   */
  private handleLevelUpModeCardTap(cardId: string): boolean {
    if (!this.levelUpPopupOpen || !this.cardPopup.isOpen || this.levelUpCardMode === 'normal') return false;
    const slot = this.currentLevelUpChoices.findIndex((c) => c.id === cardId);
    if (slot < 0) return false;
    const card = this.currentLevelUpChoices[slot];
    if (!card) return false;
    if (this.levelUpCardMode === 'pin') {
      if (this.isPinnableChoice(card)) this.togglePinLevelUpCard(slot);
      return true;
    }
    if (this.isBanishableChoice(card)) this.banishLevelUpCard(slot);
    return true;
  }

  /**
   * 하단 [잠금]·[제외 N] 모드 토글 상태 · 카드별 모드 대상 흐림을 한 번에 동기화한다.
   * 레벨업 팝업이 아니거나(진화 선택 등) 대상 카드가 없으면 모드를 normal 로 되돌리고 행을 숨긴다.
   */
  private syncLevelUpModeButtons(): void {
    const active = this.levelUpPopupOpen;
    if (!active) this.levelUpCardMode = 'normal';
    else if (this.levelUpCardMode !== 'normal' && !this.levelUpModeAvailable(this.levelUpCardMode)) this.levelUpCardMode = 'normal';

    const pinCards = active && this.currentLevelUpChoices.some((c) => this.isPinnableChoice(c));
    const pinnedExists = active && hasPinnedCard(this.pinnedLevelUpSlots, this.currentLevelUpChoices);
    const pinAvailable = pinCards && (this.pinsLeft > 0 || pinnedExists);
    const banishAvailable = active && this.currentLevelUpChoices.some((c) => this.isBanishableChoice(c));
    const pinBtn = document.getElementById('btn-mode-pin') as HTMLButtonElement | null;
    const banishBtn = document.getElementById('btn-mode-banish') as HTMLButtonElement | null;
    const row = document.getElementById('card-mode-row');
    if (pinBtn) {
      // 고정 가능 카드가 있으면 버튼은 보인다 — 잠금 횟수 0회(고정 카드 없음)면 disabled + 안내 title
      pinBtn.classList.toggle('hidden', !pinCards);
      const on = pinAvailable && this.levelUpCardMode === 'pin';
      pinBtn.classList.toggle('is-active', on);
      pinBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
      pinBtn.setAttribute('aria-label', '잠금 모드 (남은 ' + this.pinsLeft + '회)');
      this.setActionCountBadge(pinBtn, this.pinsLeft);
      const pinDisabled = this.pinsLeft <= 0 && !pinnedExists;
      pinBtn.disabled = pinDisabled;
      pinBtn.title = pinDisabled ? '잠금 횟수를 다 썼어요'
        : on ? '다시 누르면 잠금 모드를 끕니다' : '켜고 카드를 눌러 고정·해제';
    }
    if (banishBtn) {
      banishBtn.classList.toggle('hidden', !banishAvailable);
      const on = banishAvailable && this.levelUpCardMode === 'banish';
      banishBtn.classList.toggle('is-active', on);
      banishBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
      banishBtn.setAttribute('aria-label', '제외 모드 (남은 ' + this.banishLeft + '회)');
      this.setActionCountBadge(banishBtn, this.banishLeft);
      banishBtn.disabled = this.banishLeft <= 0;
      banishBtn.title = this.banishLeft <= 0 ? '제외 횟수를 다 썼어요'
        : on ? '다시 누르면 제외 모드를 끕니다' : '켜고 카드를 눌러 제외';
    }
    if (row) row.classList.toggle('hidden', !(active && (pinCards || banishAvailable)));

    // 모드 상태 표시 + 대상이 아닌 카드(회복·진화·합체 · 잠금 0회의 미고정 카드)는 흐림
    const modal = document.getElementById('card-popup-modal');
    if (modal) {
      modal.classList.toggle('card-mode-pin', active && this.levelUpCardMode === 'pin');
      modal.classList.toggle('card-mode-banish', active && this.levelUpCardMode === 'banish');
    }
    Array.from(document.querySelectorAll<HTMLElement>('#card-list .card-cell')).forEach((cell, slot) => {
      const card = this.currentLevelUpChoices[slot];
      const visible = active && !!card;
      const targetable = this.levelUpCardMode === 'pin'
        ? (visible && this.isPinnableChoice(card)
          && (this.pinsLeft > 0 || this.pinnedLevelUpSlots.has(slot)))
        : this.levelUpCardMode === 'banish' ? (visible && this.isBanishableChoice(card))
          : false;
      cell.classList.toggle('is-mode-target', visible && this.levelUpCardMode !== 'normal' && targetable);
      cell.classList.toggle('is-mode-blocked', visible && this.levelUpCardMode !== 'normal' && !targetable);
    });
  }

  /** 고정된 카드의 상태 표시 — 버튼 없이 시각 표시만 (.is-pinned 황동 테두리 + 좌상단 인주 빨강 압정 배지) */
  private syncPinMarks(): void {
    Array.from(document.querySelectorAll<HTMLElement>('#card-list .card-cell')).forEach((cell, slot) => {
      const card = this.currentLevelUpChoices[slot];
      const pinned = this.levelUpPopupOpen && !!card && this.isPinnableChoice(card) && this.pinnedLevelUpSlots.has(slot);
      cell.classList.toggle('is-pinned', pinned);
      const mark = cell.querySelector<HTMLElement>('.card-pin-mark');
      if (mark) mark.classList.toggle('hidden', !pinned);
      const btn = cell.querySelector<HTMLButtonElement>('.card-btn');
      if (btn) btn.dataset.pinned = pinned ? 'true' : 'false';
    });
  }

  /**
   * 카드 고정(핀) 토글 — 새로 고정하면 잠금 횟수 1 차감, 이미 고정된 카드의 해제는 차감 없음.
   * 잠금 횟수가 0이면 고정된 카드만 해제할 수 있고, 새 고정 탭은 짧은 토스트로 막는다.
   * 잠금 횟수를 다 쓰고 고정 카드도 없으면 모드를 normal 로 되돌린다(고정 카드가 남아 있으면 해제하도록 모드 유지).
   */
  private togglePinLevelUpCard(slot: number): void {
    if (!this.levelUpPopupOpen || !this.cardPopup.isOpen) return;
    const card = this.currentLevelUpChoices[slot];
    if (!card || !this.isPinnableChoice(card)) return;
    const res = togglePinnedSlotWithCharge(this.pinnedLevelUpSlots, slot, this.currentLevelUpChoices, this.pinsLeft);
    if (!res.changed) {
      showToast('잠금 횟수를 다 썼어요.');
      return;
    }
    this.pinsLeft = res.pinsLeft;
    if (this.pinsLeft === 0 && !hasPinnedCard(this.pinnedLevelUpSlots, this.currentLevelUpChoices)) {
      this.resetLevelUpCardMode();
    }
    this.updateLevelUpControls();
  }

  /** 표시 중인 레벨업 카드가 모두 고정되어 있는지 (다시 뽑을 자리가 없는지) */
  private allShownLevelUpCardsPinned(): boolean {
    return allShownPinned(this.pinnedLevelUpSlots, this.currentLevelUpChoices,
      this.levelUpPopupOpen && this.cardPopup.isOpen);
  }

  /**
   * 레벨업 카드 다시 뽑기: 고정(핀)된 카드는 같은 슬롯에 그대로 두고, 고정되지 않은 슬롯만
   * 남은 풀(고정된 카드 id + 직전 미고정 카드 id 제외)에서 재추첨한다. 리롤 횟수는 1 차감.
   * 규칙은 LevelUpPin.ts 순수 함수(rerollPinnedChoices)에 있다.
   */
  private rerollLevelUp(): void {
    if (!this.levelUpPopupOpen || !this.cardPopup.isOpen || this.rerollsLeft <= 0) return;
    if (this.allShownLevelUpCardsPinned()) return; // 모두 고정 — 버튼 비활성, 횟수 차감 없음
    if (this.cardPopup.inputLocked()) {
      showToast('잠시만요, 곧 선택할 수 있어요.');
      return;
    }
    const result = rerollPinnedChoices(
      this.currentLevelUpChoices,
      this.pinnedLevelUpSlots,
      this.levelUpPool(),
      (pool, excludeIds, count) => this.drawLevelUpChoices(pool, excludeIds, count),
      () => this.healFallbackChoice(),
    );
    if (!result.spent) return;
    this.rerollsLeft--;
    this.resetLevelUpCardMode(); // 리롤하면 모드는 normal 로 복귀
    // 고정 슬롯 정리 — 실제로 유지된 슬롯만 남긴다
    this.pinnedLevelUpSlots.clear();
    for (const i of result.pinnedSlots) this.pinnedLevelUpSlots.add(i);
    this.setCurrentLevelUpChoices(result.next);
    this.cardPopup.setCards(result.next);
    this.updateLevelUpControls();
    this.cardPopup.relock(); // 새 카드 오선택 방지: 350ms 잠금·무장 초기화 재적용
  }

  /**
   * 카드 제외(Banish): 그 장비를 이번 판 후보에서 영구 제외하고, 그 자리만 남은 풀에서 다시 뽑아
   * 3장을 채운다 (다른 2장·방금 제외한 카드는 그대로/빠짐). 남은 후보가 없으면 회복 카드로 채운다.
   */
  private banishLevelUpCard(slot: number): void {
    if (!this.levelUpPopupOpen || !this.cardPopup.isOpen || this.banishLeft <= 0) return;
    const target = this.currentLevelUpChoices[slot];
    if (!target || target.id === 'heal' || target.id.startsWith('evo:') || target.id.startsWith('fuse:')) return;
    if (this.cardPopup.inputLocked()) {
      showToast('잠시만요, 곧 선택할 수 있어요.');
      return;
    }
    this.banishLeft--;
    this.resetLevelUpCardMode(); // 1회 제외 후 자동으로 normal 모드 복귀 (오작동 방지)
    this.pinnedLevelUpSlots.delete(slot); // 제외한 카드의 고정은 자동 해제
    // 숙련 의뢰: 카드 제외 사용 횟수 (레코 — 이건 내 취향이 아니다)
    this.masteryRun.banishesUsed++;
    // 제외 목록에는 인덱스가 아니라 engine.json 장비 id 로 남긴다
    const banishedKey = this.banishKeyForCard(target.id);
    if (banishedKey && !this.banishedIds.includes(banishedKey)) this.banishedIds.push(banishedKey);
    if (target.id.startsWith('w:')) {
      const wIdx = Number(target.id.slice(2));
      if (wIdx >= 0 && wIdx < this.weaponBanished.length) this.weaponBanished[wIdx] = 1;
    }
    // 교체 후보에서는 표시 중인 다른 카드와 제외한 카드를 뺀다
    const keep: string[] = [];
    for (let i = 0; i < this.currentLevelUpChoices.length; i++) {
      if (i !== slot) keep.push(this.currentLevelUpChoices[i].id);
    }
    keep.push(target.id);
    const next = this.currentLevelUpChoices.slice();
    next[slot] = this.drawBanishReplacement(this.levelUpPool(), keep);
    this.setCurrentLevelUpChoices(next);
    this.cardPopup.setCards(next);
    this.updateLevelUpControls();
    this.cardPopup.relock(); // 카드 교체 직후 오선택 방지: 350ms 잠금 재적용
    const lv = this.cfg.game.levelUp;
    this.audio.playTone(lv.banishToneHz, lv.banishToneSec, lv.banishToneGain, 'sawtooth');
  }

  /**
   * 레벨업 건너뛰기(Skip): 레벨업 1회를 소비하고 기념 우표·체력을 받는다.
   * 모달을 닫은 뒤 applyChoice 와 같은 흐름으로 다음 팝업(남은 레벨업·상자·클리어)을 잇는다.
   */
  private skipLevelUp(): void {
    if (!this.levelUpPopupOpen || !this.cardPopup.isOpen || this.skipLeft <= 0) return;
    if (this.cardPopup.inputLocked()) {
      showToast('잠시만요, 곧 선택할 수 있어요.');
      return;
    }
    const lv = this.cfg.game.levelUp;
    this.skipLeft--;
    this.resetLevelUpCardMode();
    this.pinnedLevelUpSlots.clear(); // 건너뛰기로 선택창을 닫으면 고정 초기화
    // 숙련 의뢰: 건너뛰기 사용 횟수 (레코 — 이건 내 취향이 아니다)
    this.masteryRun.skipsUsed++;
    this.pendingLevels = Math.max(0, this.pendingLevels - 1);
    const skipGranted = this.addRunStamps(lv.skipStampReward);
    const before = this.hp;
    this.hp = Math.min(this.maxHp, this.hp + lv.skipHealAmount);
    const healed = Math.round(this.hp - before);
    this.levelUpPopupOpen = false; this.updateLevelUpControls();
    this.audio.playTone(lv.skipToneHz, lv.skipToneSec, lv.skipToneGain, 'triangle');
    this.cardPopup.close();
    this.hudCache = '';
    this.pumpPopups();
    this.updateHud(true);
    // 건너뛰기로 레벨업 1회를 마쳤다 — 다음 팝업이 없으면 체크포인트를 남긴다
    this.writeCheckpoint();
  }

  /**
   * 카드 1장의 상태 효과만 반영한다 (pendingLevels·팝업 전환·효과음 제외).
   * 반환값이 true면 진화 선택(applyChoice 가 팝업을 잇지 않고 빠져나가는 기존 흐름).
   */
  private applyChoiceEffect(cardId: string): boolean {
    if (cardId === 'heal') {
      this.hp = Math.min(this.maxHp, this.hp + this.cfg.game.tuning.healAmount);
    } else if (cardId.startsWith('w:')) {
      const idx = Number(cardId.slice(2));
      const wDef = this.cfg.game.weapons[idx];
      // 합체 무기는 Lv.8 고정 · 추가 진화 불가 — 어떤 경로로도 레벨을 올리지 않는다
      if (wDef && wDef.fusionOnly !== true && this.weaponLevel[idx] < this.cfg.game.weaponMaxLevel) {
        const wasOwned = this.weaponLevel[idx] > 0;
        // 새 무기 최초 획득 시각 — DPS 분모(무기 획득 후 경과 시간) 기준
        if (!wasOwned) {
          if (this.weaponFirstTimeSec[idx] < 0) {
            this.weaponFirstTimeSec[idx] = this.gameTime;
          }
          if (!this.weaponOrder.includes(idx)) this.weaponOrder.push(idx);
        }
        this.weaponLevel[idx]++;
        // 도감 발견: 실제로 손에 넣은 무기 (이미 발결했으면 Set 조회로 걸러 저장 예약 없음)
        this.markDiscovered('weapons', wDef.id);
        if (wasOwned && this.activeRuleKind === RULE_SPECIALIST) {
          this.ruleMinjunPickedCount++;
        }
        // 숙련 의뢰: 무기 편성 제약은 '한 번이라도 보유한 최대 무기 수'로 판정한다
        const owned = this.ownedWeapons();
        if (owned > this.masteryRun.maxWeapons) this.masteryRun.maxWeapons = owned;
        // 제시 고유 규칙(경량 무장): 보유 무기 종수가 바뀌면 공격력 배율을 즉시 재계산한다
        this.recomputeStats();
      }
    } else if (cardId.startsWith('fuse:')) {
      // 합체 카드 수락: 두 무기 소모 → 합체 무기 Lv.8 고정 (첫 번째 슬롯 · 다른 슬롯 1개 빔)
      this.applyFusion(Number(cardId.slice(5)));
    } else if (cardId.startsWith('evo:')) {
      this.evolve(Number(cardId.slice(4)));
      return true;
    } else if (cardId.startsWith('p:')) {
      const idx = Number(cardId.slice(2));
      if (this.passiveLevel[idx] < this.cfg.game.passiveMaxLevel) {
        this.passiveLevel[idx]++;
        // 도감 발견: 손에 넣은 보조 장비
        this.markDiscovered('passives', this.cfg.game.passives[idx].id);
        this.recomputeStats();
      }
    }
    return false;
  }

  private applyChoice(cardId: string): void {
    this.closeQuickCodex();
    this.closeLevelUpRecipes();
    this.resetLevelUpCardMode();
    this.pinnedLevelUpSlots.clear(); // 카드 선택으로 선택창을 닫으면 고정 초기화
    this.levelUpPopupOpen = false; this.updateLevelUpControls();
    this.audio.playTone(this.cfg.audio.cardToneHz, this.cfg.audio.toneDurationSec, this.cfg.audio.toneGain, 'triangle');
    // PR #122: 카드 선택 완료로 배달 복귀 — 플레이어·주변 적 스쿼시와 레벨 칩 펀치가 함께 재생된다
    this.squashPlayer(0.22);
    this.squashNearbyEnemies(320);
    this.punchHud('game-level', 'hud-punch-pop');
    if (this.applyChoiceEffect(cardId)) {
      this.pumpPopups();
      this.updateHud(true);
      // 진화 선택 완료도 레벨업 흐름의 끝 — 저장 지점에 포함한다
      this.writeCheckpoint();
      return;
    }
    this.pendingLevels--;
    this.hudCache = '';
    this.pumpPopups();
    this.updateHud(true);
    // 레벨업 완료(카드 선택·회복 직후) — 남은 레벨업·상자 팝업이 없을 때만 저장된다
    this.writeCheckpoint();
  }

  /** 자동 선택 우선순위: ① 합체 ② 보유 무기 강화 ③ 보유 보조 장비 강화 ④ 새 무기 ⑤ 새 보조 장비 ⑥ 회복 */
  private autoPickChoiceRank(c: Choice): number {
    if (c.id.startsWith('fuse:')) return 0;
    if (c.id.startsWith('w:')) {
      const idx = Number(c.id.slice(2));
      return idx >= 0 && idx < this.weaponLevel.length && this.weaponLevel[idx] > 0 ? 1 : 3;
    }
    if (c.id.startsWith('p:')) {
      const idx = Number(c.id.slice(2));
      return idx >= 0 && idx < this.passiveLevel.length && this.passiveLevel[idx] > 0 ? 2 : 4;
    }
    return 5;
  }

  /**
   * 「남은 N회 자동 선택」 — 남아 있는 pendingLevels 만큼 카드 3장을 뽑아 우선순위대로 1장을 골라
   * 상태를 일괄 반영한다(매 회차 팝업을 열고 닫지 않는다). 풀이 비면 남은 회차는 한 번에 자동 보급.
   */
  private autoPickRemainingLevelUps(): void {
    if (!this.levelUpPopupOpen || !this.cardPopup.isOpen || this.pendingLevels < 2) return;
    if (this.cardPopup.inputLocked()) {
      showToast('잠시만요, 곧 선택할 수 있어요.');
      return;
    }
    const total = this.pendingLevels;
    let weaponPicks = 0; let passivePicks = 0; let fusePicks = 0; let healPicks = 0;
    let supplyLevels = 0; let supplyHealed = 0; let supplyStamps = 0;
    let guard = 0;
    while (this.pendingLevels > 0 && guard++ < 128) {
      const pool = this.levelUpPool();
      if (pool.length === 0) {
        const count = this.pendingLevels;
        const supply = this.grantEmptyPoolLevelUps(count);
        supplyLevels += count; supplyHealed += supply.healed; supplyStamps += supply.stamps;
        this.pendingLevels = 0;
        break;
      }
      const choices = this.drawLevelUpChoices(pool, []);
      let best = choices[0];
      let bestRank = this.autoPickChoiceRank(best);
      for (let i = 1; i < choices.length; i++) {
        const rank = this.autoPickChoiceRank(choices[i]);
        if (rank < bestRank) { best = choices[i]; bestRank = rank; }
      }
      if (best.id.startsWith('fuse:')) fusePicks++;
      else if (best.id.startsWith('w:')) weaponPicks++;
      else if (best.id.startsWith('p:')) passivePicks++;
      else healPicks++;
      this.applyChoiceEffect(best.id);
      this.pendingLevels--;
    }
    this.resetLevelUpCardMode();
    this.pinnedLevelUpSlots.clear(); // 자동 선택으로 선택창을 닫으면 고정 초기화
    this.levelUpPopupOpen = false;
    this.updateLevelUpControls();
    this.cardPopup.close();
    this.audio.playTone(this.cfg.audio.cardToneHz, this.cfg.audio.toneDurationSec, this.cfg.audio.toneGain, 'triangle');
    let summary = '남은 ' + total + '회 자동 선택 완료 — 무기 ' + weaponPicks + ' · 보조 ' + passivePicks;
    if (fusePicks > 0) summary += ' · 결합 ' + fusePicks;
    if (healPicks > 0) summary += ' · 회복 ' + healPicks;
    if (supplyLevels > 0) {
      summary += ' · 자동 보급 ' + supplyLevels + '회 (체력 +' + supplyHealed
        + (supplyStamps > 0 ? ' · 기념 우표 +' + supplyStamps : '') + ')';
    }
    this.hudCache = '';
    this.pumpPopups();
    this.updateHud(true);
    this.writeCheckpoint();
  }

  /**
   * 합체 수락 처리 — 두 재료 무기를 소모해 합체 무기 1개가 먼저 자리한 무기의 슬롯(첫 번째 슬롯)에 들어가고
   * 다른 한 슬롯은 비워진다(새 무기를 받을 자리). 합체 무기는 Lv.8 고정 · 추가 진화 불가이며
   * 소모한 두 무기의 진화는 이 판에서 사라진다.
   */
  private applyFusion(fusionIdx: number): boolean {
    const g = this.cfg.game;
    const f = this.fusionByWeapon[fusionIdx];
    if (!f) return false;
    if (!this.fusionChoiceEligible(fusionIdx)) return false;
    const a = this.fusionPairA[fusionIdx]; const b = this.fusionPairB[fusionIdx];
    const max = g.weaponMaxLevel;
    // 슬롯 순서: 두 소모 슬롯 중 먼저 자리한 쪽이 합체 자리가 되고 둘째 소모 슬롯은 비운다
    const nextOrder: number[] = [];
    let placed = false;
    for (let k = 0; k < this.weaponOrder.length; k++) {
      const idx = this.weaponOrder[k];
      if (idx === a || idx === b) {
        if (!placed) { nextOrder.push(fusionIdx); placed = true; }
        continue;
      }
      nextOrder.push(idx);
    }
    if (!placed) nextOrder.unshift(fusionIdx);
    this.weaponOrder.length = 0;
    for (const idx of nextOrder) this.weaponOrder.push(idx);
    // 누적 딜량·첫 획득 시각 승계 (딜량 리포트의 합체 무기 DPS 분모)
    const tA = this.weaponFirstTimeSec[a]; const tB = this.weaponFirstTimeSec[b];
    let firstSec = this.gameTime;
    if (tA >= 0) firstSec = Math.min(firstSec, tA);
    if (tB >= 0) firstSec = Math.min(firstSec, tB);
    this.weaponDamage[fusionIdx] += this.weaponDamage[a] + this.weaponDamage[b];
    this.weaponDamage[a] = 0; this.weaponDamage[b] = 0;
    this.weaponFirstTimeSec[fusionIdx] = firstSec;
    this.weaponFirstTimeSec[a] = -1; this.weaponFirstTimeSec[b] = -1;
    // 두 무기 소모 → 합체 무기 Lv.8 고정
    this.weaponLevel[a] = 0; this.weaponLevel[b] = 0;
    this.weaponTimer[a] = 0; this.weaponTimer[b] = 0;
    this.evolved[a] = 0; this.evolved[b] = 0;
    this.weaponLevel[fusionIdx] = max;
    this.weaponTimer[fusionIdx] = 0;
    this.orbitInterceptTimer[fusionIdx] = 0;
    // 도감 발견: 합체 무기 (weapons[]의 fusionOnly 항목 id)
    this.markDiscovered('weapons', g.weapons[fusionIdx].id);
    if (this.firstEvolutionSec < 0) this.firstEvolutionSec = Math.floor(this.gameTime);
    logEvent('evolution', {
      kind: 'fusion',
      mode: this.analyticsMode(),
      weaponId: g.weapons[a].id + '+' + g.weapons[b].id,
      evolutionId: g.weapons[fusionIdx].id,
      atSec: Math.floor(this.gameTime),
      runEvolutionIndex: this.journalRun.evolutions + 1,
    });
    // 무기 수 변화(제시 경량 무장 등)·장비 스탯 즉시 반영
    this.recomputeStats();
    this.startShake(6.75, 0.28);
    // PR #122: 합체 순간 — 찰나 히트스톱 + 미세 줌 + 스쿼시 & 스트레치
    this.triggerHitstop(JUICE_HITSTOP_FUSION_SEC);
    this.triggerPunchZoom();
    this.squashPlayer(0.22);
    this.showEvolutionStamp(f);
    this.audio.playStampNoise(0.2);
    this.audio.playTone(g.tuning.endRunClearToneHz, g.tuning.endRunToneSec, g.tuning.endRunToneGain, 'triangle');
    this.hudCache = ''; this.updateHud(true);
    return true;
  }

  /* ---------------- 스폰 ---------------- */

  private spawnEnemy(elite: boolean, atX?: number, atY?: number, forceKind?: number): number {
    const g = this.cfg.game;
    // 보스 슬롯 예약: 아직 등장하지 않은 보스가 있으면 적 풀 마지막 1칸을 비워 둔다.
    // (보스가 살아 있으면 다음 보스는 그 슬롯을 교체하므로 예약 불필요)
    const stage = this.stage();
    if (this.bossEnemyId < 0) {
      let bossPending = false;
      for (let i = 0; i < g.bosses.length; i++) {
        if (!this.bossInStage(i, stage.id)) continue;
        // 이번 런 모드에서 아직 등장할 보스가 남아 있을 때만 풀 마지막 칸을 예약한다
        // (특급 배달은 300초 뒤에 오는 7:00·10:00 보스가 Infinity 라 예약되지 않는다)
        if (this.bossSpawned[i] === 0 && this.bossSpawnSec(g.bosses[i]) < Infinity) { bossPending = true; break; }
      }
      if (bossPending && this.enemies.count >= this.enemies.cap - 1) return -1;
    }
    const minutes = this.gameTime / 60;
    // PR #114: 맵별 일반 적 완전 분리 — spawnWeightMul <= 0인 적은 해금 시각과 무관하게 스폰 후보에서 제외한다.
    // (본관은 본관 10종만, 한양은 한양 4종, 서부는 서부 4종만 나온다)
    // 강제 종류(스테이지 시간대 이벤트)도 그 맵에 없는 적이면 무시하고 정상 추첨으로 돌린다.
    const forcedKind = forceKind !== undefined && forceKind >= 0 && forceKind < g.enemies.length
      && (stage.spawnWeightMul[forceKind] ?? 1) > 0 ? forceKind : -1;
    let totalWeight = 0;
    for (let i = 0; i < g.enemies.length; i++) {
      const mul = stage.spawnWeightMul[i] ?? 1;
      if (mul <= 0 || this.gameTime < g.enemies[i].unlockSec) continue;
      totalWeight += g.enemies[i].spawnWeight * mul;
    }
    let kind = 0;
    if (forcedKind >= 0) {
      kind = forcedKind;
    } else {
      // 스테이지는 unlockSec 0인 적을 최소 1종 양수 배율로 보장한다(Stages.ts 검증) — 방어적으로 0이면 스폰 생략
      if (totalWeight <= 0) return -1;
      let roll = this.nextRand() * totalWeight;
      let picked = -1;
      for (let i = 0; i < g.enemies.length; i++) {
        const mul = stage.spawnWeightMul[i] ?? 1;
        if (mul <= 0 || this.gameTime < g.enemies[i].unlockSec) continue;
        picked = i;
        roll -= g.enemies[i].spawnWeight * mul;
        if (roll < 0) break;
      }
      if (picked < 0) return -1;
      kind = picked;
    }
    const def = g.enemies[kind];
    // 스폰 링은 현재 논리 화면(짧은 변 1440)의 모서리보다 항상 밖에 둔다 —
    // 화면 안에서 적이 갑자기 나타나는 팝인 방지. 논리 화면이 작아지는
    // 창 크기에서도 최소 engine.json enemy.spawnMinDist 만큼은 띄운다.
    const diag = Math.max(this.cfg.enemy.spawnMinDist,
      Math.hypot(this.vp.logicalW, this.vp.logicalH) * 0.5);
    const dist = diag + g.spawn.ringExtraPx + this.nextRand() * g.spawn.ringJitterPx;
    const a = this.nextRand() * Math.PI * 2;
    const x = atX !== undefined ? atX : this.px + Math.cos(a) * dist;
    const y = atY !== undefined ? atY : this.py + Math.sin(a) * dist;
    // [의도 확인] stage.enemyHpMul(황야 ×1.15)은 엘리트에게도 그대로 곱한다.
    // 엘리트는 eliteHpMultiplier(×12)·시간 스케일과 이 스테이지 배율을 함께 받아
    // 황야 엘리트가 본관 엘리트보다 단단해진다(황야 엘리트 실효 ×1.15) — 스테이지
    // 차등이 보스에서만 사라지고 잡몹·엘리트에서 남는 의도된 동작이며 수치는 현행 유지.
    // 특급 배달(5분)은 분당 HP 스케일만 game.quickMode.spawn.hpScalePerMinute 로 바꾼다
    const runQuick = this.quick();
    const hpScalePerMinute = runQuick ? runQuick.spawn.hpScalePerMinute : g.spawn.hpScalePerMinute;
    const hpMul = (1 + minutes * hpScalePerMinute)
      * (elite ? g.spawn.eliteHpMultiplier : 1) * stage.enemyHpMul * this.overtimeHpMul
      * (this.nightSurcharge ? NIGHT_HP_MUL : 1)
      * (this.dailyRunActive && this.dailyMod ? this.dailyMod.enemyHpMul : 1);
    // 테스트 모드(?debug=1) 적 HP 1 — 일반 플레이는 debugEnemyHp1=false 라 기존 값 그대로
    const enemyHp = this.debugEnemyHp1 ? 1 : def.hp * hpMul;
    const id = this.enemies.spawn(
      x, y,
      def.radius * (elite ? g.spawn.eliteRadiusMultiplier : 1),
      def.speed * (1 + minutes * g.spawn.speedScalePerMinute) * stage.enemySpeedMul
        * (this.nightSurcharge ? NIGHT_SPEED_MUL : 1)
        * (this.dailyRunActive && this.dailyMod ? this.dailyMod.enemySpeedMul : 1),
      enemyHp, kind
    );
    if (id < 0) return -1;
    this.enemies.elite[id] = elite ? 1 : 0;
    // 엘리트 전용 아트 2종(반송된 소포/녹슨 우체통)을 등장 순서대로 번갈아 배정
    const eliteIdx = this.eliteCount & 1;
    this.enemies.art[id] = elite
      ? ART_ID.ELITE_BASE + eliteIdx
      : ART_ID.ENEMY_BASE + kind;
    // 도감 발견: 실제로 런에 등장한 적만 기록한다 (엘리트는 전용 카드 artFrame · 일반은 적 id)
    if (elite) {
      const eliteFrame = g.eliteArtFrames[eliteIdx];
      if (eliteFrame) this.markDiscovered('elites', eliteFrame);
    } else {
      this.markDiscovered('enemies', def.id);
    }
    this.enemyFaceLeft[id] = 0; this.enemyMoving[id] = 0;
    this.tapeStick[id] = 0; // 슬롯 재사용 시 이전 테이프 감김 창 초기화
    // 위상은 시뮬레이션 RNG를 소모하지 않는 해시로 (PR-A Minor: RNG 열 오염 방지)
    this.enemyPhase[id] = (((id + 1) * 2654435761 + (++this.spawnSerial) * 40503) >>> 0) / 4294967296 * Math.PI * 2;
    this.enemies.damage[id] = def.damage * (elite ? g.spawn.eliteDamageMultiplier : 1);
    this.enemies.expValue[id] = elite
      ? (this.eliteCount % 2 === 0 ? g.spawn.eliteExpA : g.spawn.eliteExpB) : def.exp;
    this.enemies.rangedCd[id] = def.rangedCooldownSec;
    return id;
  }

  /** PR-B: 스테이지별 시간대 스폰 이벤트. 총량은 spawnDebt로 일반 스폰에서 차감. */
  private updateSpawnEvents(): void {
    const events = this.stage().events;
    if (this.eventIdx >= events.length) return;
    const ev = events[this.eventIdx];
    if (!this.eventWarned && this.gameTime >= ev.atSec - 3) {
      this.eventWarned = true;
    }
    if (this.gameTime < ev.atSec) return;
    if (this.bossEnemyId >= 0) return; // 보스전과 겹치면 종료 후 발동 (연기)
    this.eventIdx++; this.eventWarned = false;
    const diag = Math.hypot(this.vp.logicalW, this.vp.logicalH) * 0.5
      + this.cfg.game.spawn.ringExtraPx;
    const baseA = this.nextRand() * Math.PI * 2;
    let spawned = 0;
    for (let n = 0; n < ev.count; n++) {
      let x = this.px; let y = this.py;
      const t = ev.count > 1 ? n / (ev.count - 1) - 0.5 : 0;
      if (ev.form === 'line') {
        x += Math.cos(baseA) * diag - Math.sin(baseA) * t * diag * 1.2;
        y += Math.sin(baseA) * diag + Math.cos(baseA) * t * diag * 1.2;
      } else if (ev.form === 'sides') {
        const side = n % 2 === 0 ? 1 : -1;
        x += Math.cos(baseA) * diag * side - Math.sin(baseA) * t * diag;
        y += Math.sin(baseA) * diag * side + Math.cos(baseA) * t * diag;
      } else if (ev.form === 'cross') {
        const a = baseA + (n % 2) * Math.PI / 2 + (n % 4 >= 2 ? Math.PI : 0);
        x += Math.cos(a) * diag; y += Math.sin(a) * diag;
      } else if (ev.form === 'ring') {
        const a = baseA + n / ev.count * Math.PI * 2;
        // ring 반경은 diag 이상 — 세로 긴 화면에서도 화면 밖에서 등장 (PR-B Minor)
        x += Math.cos(a) * diag; y += Math.sin(a) * diag;
      } else { // cluster
        const a = baseA + t * 0.9;
        x += Math.cos(a) * diag; y += Math.sin(a) * diag;
      }
      const id = this.spawnEnemy(false, x, y, ev.kind);
      if (id >= 0) {
        spawned++;
        if (ev.speedMul) this.enemies.speed[id] *= ev.speedMul;
      }
    }
    this.spawnDebt += spawned;
  }

  /* ---------------- 보스 ---------------- */

  /** 이 보스가 해당 스테이지에 등장하는가 — stageId 없는 공통 보스는 모든 맵, stageId 있는 보스는 그 맵 전용(13:00 최종). */
  private bossInStage(defIdx: number, stageId: string): boolean {
    const def = this.cfg.game.bosses[defIdx];
    return def !== undefined && (def.stageId === undefined || def.stageId === stageId);
  }

  /** 그 스테이지의 13:00 최종 보스(stageId 전용 보스) 인덱스 — 없으면 -1 */
  private finalBossIdx(stageId: string): number {
    return this.cfg.game.bosses.findIndex((b) => b.stageId === stageId);
  }

  private spawnBoss(defIdx: number): void {
    const def = this.cfg.game.bosses[defIdx];
    if (!def) return;
    if (this.bossEnemyId >= 0) {
      // 보스 슬롯은 1개 — 후순위 보스(13:00 최종 보스) 등장 시 남은 선순위 보스
      // (반송왕)는 보상 없이 퇴장시키고 HUD를 교체한다. 같은/선순위 보스 재소환은 무시.
      if (defIdx <= this.bossDefIdx) return;
      const oldDef = this.cfg.game.bosses[this.bossDefIdx];
      this.enemies.release(this.bossEnemyId);
      this.bossEnemyId = -1; this.bossDefIdx = -1; this.bossState = 0;
      this.hideBossIndicator();
    }
    const a = this.nextRand() * Math.PI * 2;
    const off = this.cfg.game.tuning.bossSpawnOffsetPx;
    const sx = this.px + Math.cos(a) * off;
    const sy = this.py + Math.sin(a) * off;
    // 테스트 모드(?debug=1) 보스 HP 1 — 두 spawn 경로(재시도 포함) 모두 같은 값 사용
    // 특급 배달(5분)은 맵 전용 최종 보스만 HP ×0.40 (본관 망각의 사서 60,000 → 24,000)
    const bossHp = this.debugEnemyHp1 ? 1 : def.hp * this.bossHpMul(def);
    let id = this.enemies.spawn(
      sx, sy, def.radius, def.speed, bossHp,
      this.cfg.game.tuning.bossSpriteKind); // kind는 원거리 판정용 (아트는 boss 인덱스로 배정)
    if (id < 0) {
      // 슬롯 예약에도 풀이 꽉 찼으면 가장 먼 일반 적 1체를 회수해 자리를 만든다
      const en = this.enemies;
      let farId = -1; let farSq = -1;
      for (let i = 0; i < en.cap; i++) {
        if (en.active[i] === 0 || en.boss[i] >= 0) continue;
        const dx = en.x[i] - this.px; const dy = en.y[i] - this.py;
        const dSq = dx * dx + dy * dy;
        if (dSq > farSq) { farSq = dSq; farId = i; }
      }
      if (farId >= 0) {
        en.release(farId);
        id = en.spawn(sx, sy, def.radius, def.speed, bossHp,
          this.cfg.game.tuning.bossSpriteKind);
      }
    }
    if (id < 0) return; // bossSpawned 미설정 — 다음 스텝에 재시도
    this.enemies.boss[id] = defIdx;
    this.enemyFaceLeft[id] = 0; this.enemyMoving[id] = 0;
    this.tapeStick[id] = 0;
    this.enemies.art[id] = ART_ID.BOSS_BASE + defIdx;
    this.enemies.damage[id] = def.damage;
    this.enemies.expValue[id] = def.exp;
    this.bossEnemyId = id;
    this.bossDefIdx = defIdx;
    this.bossMaxHp = bossHp; // HP 1 모드에서는 페이즈·보스 HUD 비율도 1 기준
    this.bossSpawned[defIdx] = 1;
    // 도감 발견: 실제로 등장한 보스
    this.markDiscovered('bosses', def.id);
    this.bossPatternTimer = def.patternIntervalSec;
    this.bossPatternIdx = 0; this.bossPhase = 0; this.bossRepeat = 0; this.bossFanTimer = 0;
    this.bossState = 0;
    document.getElementById('boss-name')!.textContent = def.name;
    document.getElementById('boss-hud')!.classList.remove('hidden');
    this.hudCache = '';
    // PR #122: 보스 등장 순간 — 미세 줌(펀치 줌)이 살짝 당겼다가 원복한다
    this.triggerPunchZoom();
    this.audio.setBossMode(true);
  }

  private onBossDeath(defIdx: number, x: number, y: number): void {
    const def = this.cfg.game.bosses[defIdx];
    // 처치 사실을 남긴다 — 복구한 판에서 이 보스만 재소환 대상에서 빠진다
    this.bossKilled[defIdx] = 1;
    this.audio.setBossMode(false);
    this.bossEnemyId = -1; this.bossDefIdx = -1; this.bossState = 0;
    this.hideBossIndicator();
    document.getElementById('boss-hud')?.classList.add('hidden');
    this.hudCache = '';
    // 보스 격파 슬로우모션 피니시 + 대형 「배달 완료」 소인 연출
    if (!this.prefersReducedMotion) {
      this.bossSlowMoSec = BOSS_SLOWMO_SEC;
      this.startShake(8.25, 0.32);
    }
    // PR #122: 보스 격파 — 찰나 히트스톱 + 미세 줌 + 붉은 소인 파동·종이 잔해(보스 등급)
    this.triggerHitstop(JUICE_HITSTOP_BOSS_SEC);
    this.triggerPunchZoom();
    this.spawnJuiceKillBurst(x, y, 2);
    this.squashPlayer();
    this.effects.spawn(EFFECT_STAMP, x, y, 240, 0.65, true, Math.random());
    this.showEvolutionStamp({ stampText: '배달 완료 — ' + def.name + ' 격파!' });
    this.audio.playTone(784, 0.22, 0.08);
    setTimeout(() => this.audio.playTone(988, 0.18, 0.06), 90);
    setTimeout(() => this.audio.playTone(1319, 0.26, 0.06), 180);
    if (def.stageId === this.stage().id && !this.overtimeActive && this.hp > 0) {
      // 이 맵의 13:00 최종 보스: 상자 3개 즉시 개봉 큐 → 전부 처리 후 클리어(연장 근무 선택 모달, +50 보너스)
      // 피니시 슬로우모션이 남아 있으면 개봉 모달을 바로 열지 않는다 — 열면 paused로 동결되어
      // 소인이 모달에 가리고 슬로우모션이 연장 근무 시작까지 밀린다. 모션이 끝나면 fixedUpdate에서 pumpPopups.
      // reduced-motion이면 슬로우모션이 없으므로(bossSlowMoSec=0) 여기서 바로 연다.
      this.pendingChests += this.cfg.game.meta.bossChestCount;
      this.pendingClear = true;
      if (this.bossSlowMoSec > 0) this.bossFinishPopupsPending = true;
      else this.pumpPopups();
    } else {
      for (let i = 0; i < this.cfg.game.meta.bossChestCount; i++) {
        this.dropChest(x + (i - 1) * 66, y + (i % 2) * 54 - 27);
      }
    }
  }

  /** 보스 패턴 상태머신. 이동 속도는 적 루프에서 bossState를 보고 적용한다. */
  private updateBoss(dt: number): void {
    const id = this.bossEnemyId;
    if (id < 0 || this.enemies.active[id] === 0) return;
    const def = this.cfg.game.bosses[this.bossDefIdx];
    const en = this.enemies;
    // PR-C 페이즈 전환 (HP 수치 무변경, 패턴 구성·간격만 변경)
    const tun0 = this.cfg.game.tuning;
    const ratio = en.hp[id] / this.bossMaxHp;
    const phase = ratio <= tun0.bossPhase2HpRatio ? 2
      : ratio <= tun0.bossPhase1HpRatio ? 1 : 0;
    if (phase > this.bossPhase) {
      this.bossPhase = phase;
      this.startShake(6, 0.3);
      this.hudCache = '';
    }
    if (this.bossFanTimer > 0) { // 부채꼴 2연발 (페이즈2)
      this.bossFanTimer -= dt;
      if (this.bossFanTimer <= 0) this.fireAimedFan(def, id);
    }

    if (this.bossState === 1) { // 돌진 예고 → 돌진 개시
      this.bossStateTimer -= dt;
      if (this.bossStateTimer <= 0) {
        const dx = this.px - en.x[id]; const dy = this.py - en.y[id];
        const d = Math.hypot(dx, dy) || 1;
        this.bossDashVx = dx / d * def.dashSpeed;
        this.bossDashVy = dy / d * def.dashSpeed;
        this.bossState = 2;
        this.bossStateTimer = def.dashSec;
        this.startShake(4.5, 0.2);
      }
      return;
    }
    if (this.bossState === 2) { // 돌진 중
      this.bossStateTimer -= dt;
      if (this.bossStateTimer <= 0) {
        // PR-C: 페이즈1 이상 반송왕 돌진 2연속 (방향 재조준 예고)
        if (this.bossPhase >= 1 && this.bossRepeat < 1) {
          this.bossRepeat++;
          this.bossState = 1;
          this.bossStateTimer = def.telegraphSec;
          showToast(def.name + ' 다시 돌진을 준비합니다!');
        } else { this.bossState = 0; this.bossRepeat = 0; }
      }
      return;
    }
    if (this.bossState === 3) { // 소인 찍기 예고 → 착탄
      this.bossStateTimer -= dt;
      if (this.bossStateTimer <= 0) {
        this.bossState = 0;
        this.startShake(5.25, 0.26);
        this.addBeam(this.bossAoeX - def.aoeRadius, this.bossAoeY,
          this.bossAoeX + def.aoeRadius, this.bossAoeY, 0);
        const dx = this.px - this.bossAoeX; const dy = this.py - this.bossAoeY;
        if (dx * dx + dy * dy <= def.aoeRadius * def.aoeRadius) {
          this.damagePlayer(def.aoeDamage, id);
        }
        // PR-C: 페이즈2 소인 찍기 3연속 (위치 순차 예고)
        if (this.bossPhase >= 2 && this.bossRepeat < 2) {
          this.bossRepeat++;
          this.bossState = 3;
          // 소인 찍기 전용 예고(돌진 telegraphSec과 분리 — 기본 이속으로 95px 반경을 벗어날 수 있게)
          this.bossStateTimer = def.postmarkTelegraphSec;
          this.bossAoeX = this.px; this.bossAoeY = this.py;
          // 연속 2·3회째는 토스트 생략 (예고 원으로 표시, PR-C Minor 중복 방지)
        } else this.bossRepeat = 0;
      }
      return;
    }

    this.bossPatternTimer -= dt;
    if (this.bossPatternTimer > 0) return;
    this.bossPatternTimer = def.patternIntervalSec
      * (this.bossPhase >= 2 ? tun0.bossPhase2IntervalMul
        : this.bossPhase >= 1 ? tun0.bossPhase1IntervalMul : 1);
    // 패턴 순서는 engine.json bosses[].pattern 데이터대로 순환
    const pattern = def.pattern[this.bossPatternIdx % def.pattern.length];
    this.bossPatternIdx++;
    const pr = this.projectiles;
    const tun = this.cfg.game.tuning;

    switch (pattern) {
      case 'dash': { // 돌진 예고
        this.bossState = 1;
        this.bossStateTimer = def.telegraphSec;
        showToast(def.name + ' 돌진을 준비합니다!');
        break;
      }
      case 'parcelRain': { // 택배 비: 플레이어 주변 상공에서 낙하
        for (let n = 0; n < def.projectileCount; n++) {
          const x = this.px + (this.nextRand() - 0.5) * tun.bossParcelRainSpreadPx;
          const pid = pr.spawn(x, this.py - tun.bossParcelRainHeightPx, 0,
            def.projectileSpeed, tun.bossParcelRainProjectileRadius,
            tun.bossParcelRainProjectileTtlSec);
          if (pid >= 0) {
            pr.hostile[pid] = 1; pr.damage[pid] = def.projectileDamage;
            pr.targetId[pid] = id; pr.targetGen[pid] = en.generation[id];
          }
        }
        break;
      }
      case 'postmark': { // 소인 찍기 예고 — 전용 예고 시간(postmarkTelegraphSec)
        this.bossState = 3;
        this.bossStateTimer = def.postmarkTelegraphSec;
        this.bossAoeX = this.px; this.bossAoeY = this.py;
        break;
      }
      case 'radial': { // 전방위 탄막
        for (let n = 0; n < def.projectileCount; n++) {
          // PR-C: 페이즈1 이상 나선 오프셋 (발사마다 회전)
          const a = n / def.projectileCount * Math.PI * 2 +
            this.nextRand() * tun.bossRadialJitterRad
            + (this.bossPhase >= 1 ? this.bossPatternIdx * tun.bossSpiralStepRad : 0);
          const pid = pr.spawn(en.x[id], en.y[id],
            Math.cos(a) * def.projectileSpeed, Math.sin(a) * def.projectileSpeed,
            tun.bossRadialProjectileRadius, tun.bossRadialProjectileTtlSec);
          if (pid >= 0) {
            pr.hostile[pid] = 1; pr.damage[pid] = def.projectileDamage;
            pr.targetId[pid] = id; pr.targetGen[pid] = en.generation[id];
          }
        }
        break;
      }
      case 'summon': { // 소환
        for (let n = 0; n < def.summonCount; n++) {
          const a = n / def.summonCount * Math.PI * 2;
          this.spawnEnemy(false,
            en.x[id] + Math.cos(a) * tun.bossSummonOffsetPx,
            en.y[id] + Math.sin(a) * tun.bossSummonOffsetPx);
        }
        break;
      }
      case 'aimedFan': { // 조준 부채꼴 탄막
        this.fireAimedFan(def, id);
        // PR-C: 페이즈2 부채꼴 2연발
        if (this.bossPhase >= 2) this.bossFanTimer = tun.bossAimedFanRepeatSec;
        break;
      }
    }
  }

  /** PR-C: 조준 부채꼴 1회 발사 (2연발 재사용) */
  private fireAimedFan(def: (typeof this.cfg.game.bosses)[number], id: number): void {
    const en = this.enemies;
    const pr = this.projectiles;
    const tun = this.cfg.game.tuning;
    const base = Math.atan2(this.py - en.y[id], this.px - en.x[id]);
    const half = (tun.bossAimedFanCount - 1) / 2;
    for (let n = -half; n <= half; n++) {
      const a = base + n * tun.bossAimedFanStepRad;
      const spd = def.projectileSpeed * tun.bossAimedSpeedMultiplier;
      const pid = pr.spawn(en.x[id], en.y[id],
        Math.cos(a) * spd, Math.sin(a) * spd,
        tun.bossRadialProjectileRadius, tun.bossRadialProjectileTtlSec);
      if (pid >= 0) {
        pr.hostile[pid] = 1; pr.damage[pid] = def.projectileDamage;
        pr.targetId[pid] = id; pr.targetGen[pid] = en.generation[id];
      }
    }
  }

  /* ---------------- 피해 ---------------- */

  /** 적에게 피해를 주고 실제로 HP에서 줄어든 양(과잉 피해 제외)을 돌려준다 */
  private damageEnemy(id: number, rawDamage: number, knockX: number, knockY: number,
    forceCrit: boolean, weaponIdx: number, flat = false): number {
    const en = this.enemies;
    if (en.active[id] === 0) return 0;
    // 정예·보스 여부 — 신규 노드 「특급 소포」·「우선 배달」 조건 (PR #121)
    const isHeavy = en.boss[id] >= 0 || en.elite[id] === 1;
    // flat: 공격력 배율·치명타를 타지 않는 고정 피해 (특급 소인 폭탄 전용)
    // 신규 노드 「우선 배달」: 정예·보스 상대 치명타 확률 가산 (PR #121)
    const critChanceEff = this.critChance + (isHeavy ? this.metaBonus('priority_delivery') : 0);
    const isCrit = !flat && (forceCrit || this.nextRand() < critChanceEff);
    // 전설 「황금 소인」: 치명타가 터진 공격의 20%가 한 번 더 터져 피해 2배 (치명타 피해에 곱연산)
    const isGolden = isCrit && this.save.upgradeLevel(LEGEND_GOLDEN_ID) > 0
      && this.nextRand() < GOLDEN_STAMP_CHANCE;
    if (isCrit && this.critShakeCooldown <= 0) {
      // 잦은 연타로 화면이 계속 떨리지 않도록 짧은 쿨다운을 둔 약한 흔들림
      this.startShake(isGolden ? 4 : 3, 0.15);
      this.critShakeCooldown = 0.28;
    }
    let dmg = flat ? rawDamage
      : rawDamage * this.dmgMul * (isCrit ? this.critMul : 1) * (isGolden ? GOLDEN_STAMP_MULT : 1);
    // 신규 노드 「특급 소포」: 정예·보스에게 주는 피해 가산 (PR #121)
    if (!flat && isHeavy) dmg *= 1 + this.metaBonus('heavy_parcel');
    // 무기별 누적 피해 — 실제로 HP에서 줄어든 양(과잉 피해 제외). 핫패스에서는 숫자 누적만 한다.
    const dealtRaw = dmg < en.hp[id] ? dmg : en.hp[id];
    const dealt = dealtRaw > 0 ? dealtRaw : 0;
    if (weaponIdx >= 0 && weaponIdx < this.weaponDamage.length) {
      this.weaponDamage[weaponIdx] += dealt;
    }
    if (!flat && dealt > 0 && this.ruleJesseActiveBonus > 0 && this.dmgMul > 0) {
      this.ruleJesseBonusDamage += dealt * (this.ruleJesseActiveBonus / this.dmgMul);
    }
    en.hp[id] -= dmg;
    en.hitFlash[id] = this.cfg.enemy.hitFlashSec;
    // PR #122: 맞은 순간 적이 살짝 찌그러졌다 탄성 있게 원복 (스쿼시 & 스트레치)
    this.squashEnemy(id);
    // 신규 노드 「예리한 가위」: 치명타 시 둔화 · 「붉은 낙인」: 치명타 시 주변 전염 (PR #121)
    if (isCrit && !flat) {
      const slow = Math.min(0.9, this.metaBonus('sharp_scissors'));
      if (slow > 0) {
        en.slowFactor[id] = Math.max(en.slowFactor[id], slow);
        en.slowTimer[id] = Math.max(en.slowTimer[id], SHARP_SCISSORS_SLOW_SEC);
      }
      const markRatio = this.metaBonus('red_mark');
      if (markRatio > 0) {
        this.critSplash(en.x[id], en.y[id], RED_MARK_RADIUS_PX, dmg * markRatio, id);
      }
    }
    // 신규 노드 「충격 완화」: 넉백된 적을 확률로 둔화 (PR #121)
    if (!flat && (knockX !== 0 || knockY !== 0)) {
      const absorbChance = this.metaBonus('shock_absorb');
      if (absorbChance > 0 && this.nextRand() < absorbChance) {
        en.slowFactor[id] = Math.max(en.slowFactor[id], SHOCK_ABSORB_SLOW_FACTOR);
        en.slowTimer[id] = Math.max(en.slowTimer[id], SHOCK_ABSORB_SLOW_SEC);
      }
    }
    // 보스 넉백 배율 (engine.json tuning, 기본 0 = 넉백 없음) + 우편 저울 패시브(적 넉백 거리)
    // 문서 세단기 괴물·먹물 도깨비·가시 선인장 소포(일반 적)는 묵직해서 넉백을 일부만 받는다
    let kbMul = (en.boss[id] >= 0 ? this.cfg.game.tuning.bossKnockbackMultiplier : 1)
      * this.knockbackPassiveMul;
    if (en.boss[id] < 0 && en.elite[id] === 0) {
      const kbTun = this.cfg.game.tuning;
      const kbId = this.cfg.game.enemies[en.kind[id]]?.id;
      if (kbId === 'shredder_mite') kbMul *= kbTun.shredderKnockbackMul;
      else if (kbId === 'meokmul_dokkaebi') kbMul *= kbTun.meokmulKnockbackMul;
      else if (kbId === 'cactus_parcel') kbMul *= kbTun.cactusParcelKnockbackMul;
      else if (kbId === 'barnacle_parcel') kbMul *= kbTun.barnacleKnockbackMul;
      else if (kbId === 'quarantine_bot') kbMul *= kbTun.quarantineBotKnockbackMul;
    }
    en.x[id] += knockX * kbMul; en.y[id] += knockY * kbMul;
    this.dmgNums.spawn(en.x[id], en.y[id] + this.cfg.projectile.damageNumberOffsetY,
      Math.max(1, Math.round(dmg)), isCrit, isGolden);
    const ptCfg = this.cfg.particle;
    for (let k = 0; k < this.cfg.game.tuning.hitParticleCount; k++) {
      this.particles.spawn(en.x[id], en.y[id],
        (this.nextRand() - 0.5) * ptCfg.speedSpread,
        (this.nextRand() - 0.5) * ptCfg.speedSpread,
        ptCfg.lifeMinSec + this.nextRand() * (ptCfg.lifeMaxSec - ptCfg.lifeMinSec),
        (this.nextRand() * this.cfg.colors.particles.length) | 0);
    }
    // 황금 소인 연출 — 황금빛(팔레트 3번 #FDE047) 입자를 몇 개 더 튀긴다
    if (isGolden) {
      const goldColor = Math.min(3, this.cfg.colors.particles.length - 1);
      for (let k = 0; k < 5; k++) {
        this.particles.spawn(en.x[id], en.y[id],
          (this.nextRand() - 0.5) * ptCfg.speedSpread * 1.4,
          (this.nextRand() - 0.5) * ptCfg.speedSpread * 1.4,
          ptCfg.lifeMinSec + this.nextRand() * (ptCfg.lifeMaxSec - ptCfg.lifeMinSec),
          goldColor);
      }
    }
    if (en.hp[id] <= 0) {
      const ex = en.x[id]; const ey = en.y[id];
      const expVal = en.expValue[id];
      const wasElite = en.elite[id] === 1;
      const bossIdx = en.boss[id];
      const deadKind = en.kind[id];
      en.release(id);
      // PR #122: 처치된 슬롯을 다음 적이 재사용할 때 이전 스쿼시 잔류가 남지 않게 비운다
      this.juiceEnemySquashSec[id] = 0;
      this.juiceEnemySquashAmp[id] = 0;
      // 신규 노드 「치명 폭발」: 치명타로 적을 처치하면 주변에 폭발 (PR #121)
      if (isCrit && !flat) {
        const boomRatio = this.metaBonus('crit_boom');
        if (boomRatio > 0) this.critSplash(ex, ey, CRIT_BOOM_RADIUS_PX, dmg * boomRatio, -1);
      }
      this.orbitHitCd[id] = 0; // 궤도 재타격 쿨타임·테이프 창·대시 잉크 쿨이 슬롯 재사용된 새 적에게 남지 않게
      this.tapeStick[id] = 0;
      this.dashInkHitCd[id] = 0;
      const deadId = this.cfg.game.enemies[deadKind]?.id;
      // PR #122: 소인 파동·종이 잔해 — 엘리트·특수 몹 처치에만. 보스는 onBossDeath 에서.
      // 일반 몹 전체에는 남발하지 않는다 (후반 400마리 렉 방지)
      if (bossIdx < 0) {
        if (wasElite) this.spawnJuiceKillBurst(ex, ey, 1);
        else if (deadId !== undefined && JUICE_SPECIAL_ENEMY_IDS.indexOf(deadId) >= 0) {
          this.spawnJuiceKillBurst(ex, ey, 0);
        }
        // PR #122: 찰나 히트스톱 — 엘리트 막타에만. 일반 몹 처치에는 걸지 않는다
        if (wasElite) this.triggerHitstop(JUICE_HITSTOP_ELITE_SEC);
      }
      // PR-A: 잉크 괴물·먹물 도깨비 사망 시 감속 웅덩이 (피해 없음, 동시 상한 유지)
      if (bossIdx < 0 && !wasElite
        && (deadId === 'ink_blob' || deadId === 'meokmul_dokkaebi' || deadId === 'barnacle_parcel')) {
        for (let i = 0; i < this.inkTtl.length; i++) {
          if (this.inkTtl[i] <= 0) {
            this.inkX[i] = ex; this.inkY[i] = ey;
            this.inkTtl[i] = this.cfg.game.tuning.inkPuddleTtlSec;
            break;
          }
        }
      }
      // 문서 세단기 괴물(일반 적): 처치 시 짧은 사거리의 종이 파편을 사방으로 뿜는다
      if (bossIdx < 0 && !wasElite && deadId === 'shredder_mite') {
        this.spawnShredderFragments(ex, ey);
      }
      // 가시 선인장 소포(일반 적): 처치 시 마른 가시 파편을 사방으로 발사한다
      if (bossIdx < 0 && !wasElite && deadId === 'cactus_parcel') {
        this.spawnCactusSpines(ex, ey);
      }
      // 깨진 모래시계 정령(일반 적): 처치 시 시간 정지 파동 — 반경 내 다른 일반 적을 강하게 묶는다
      if (bossIdx < 0 && !wasElite && deadId === 'broken_hourglass') {
        this.applyHourglassDeathWave(ex, ey);
      }
      // 검역 봇(일반 적): 처치 시 충격파 — 반경 내 다른 일반 적을 밀쳐낸다 (PR #116)
      if (bossIdx < 0 && !wasElite && deadId === 'quarantine_bot') {
        this.applyQuarantineShockWave(ex, ey);
      }
      // 시간 균열체(일반 적): 처치 시 시간 정지 파동 — 반경 내 다른 일반 적을 짧게 멈춘다 (PR #116)
      if (bossIdx < 0 && !wasElite && deadId === 'chrono_glitch') {
        this.applyChronoGlitchDeathWave(ex, ey);
      }
      if (bossIdx >= 0) this.onBossDeath(bossIdx, ex, ey);
      else if (wasElite) this.dropChest(ex, ey);
      this.kills++;
      // 신규 노드 「황금 우표」: 정예·보스 처치 시 기념 우표 지급 (PR #121)
      if (wasElite || bossIdx >= 0) {
        const goldStamps = Math.floor(this.metaBonus('golden_stamp'));
        if (goldStamps > 0) this.addRunStamps(goldStamps);
      }
      // 배달 일지: 한 판 처치 수 — 500체 업적(백전노장 집배원)만 즉시 확인한다
      this.journalRun.kills = this.kills;
      let achievementToasted = false;
      if (this.kills >= 500 && !this.save.data.achievements.unlocked.veteran_500) {
        achievementToasted = this.grantAchievements().length > 0;
      }
      // 연속 처치 콤보 마일스톤 (4초 내 연속 처치 유지, 50/100/200/300/500/1000 도달 시 배너)
      // 업적 확인 뒤에 띄운다 — 같은 처치에서 업적 토스트(우선순위 2)가 겹치면 같은 우선순위로 큐잉해
      // 업적 토스트가 끝난 뒤 콤보 토스트가 이어 표시되게 한다(우선순위 1이면 업적 토스트에 즉시 덮여 사라진다).
      this.killStreak++;
      this.killStreakTimer = KILL_STREAK_WINDOW_SEC;
      for (let m = 0; m < KILL_STREAK_MILESTONES.length; m++) {
        const ms = KILL_STREAK_MILESTONES[m];
        if (this.killStreak === ms && ms > this.lastStreakMilestone) {
          this.lastStreakMilestone = ms;
          this.audio.playTone(660 + m * 55, 0.14, 0.06);
          const tag = ms >= 500 ? '우체국 전설의 페이스!'
            : ms >= 200 ? '특급 집배원 폭주!'
            : '특급 연속 배달!';
          // PR #122 HUD 펀치 — 연속 처치(콤보) 칩 통 튀어오름
          this.punchHud('game-kills', 'hud-punch-pop');
          break;
        }
      }
      // 연속 처치 피버: 종류별 게이지 충전 (일반·엘리트·보스)
      this.addFeverCharge(bossIdx >= 0 ? 2 : wasElite ? 1 : 0);
      const tun = this.cfg.game.tuning;
      const tier = expVal >= tun.stampTierHighExp ? 2 : expVal >= tun.stampTierMidExp ? 1 : 0;
      const sid = this.stamps.spawn(ex, ey, tier, expVal);
      if (sid >= 0) {
        this.stamps.expValue[sid] = expVal;
        // 표시 전용: 우표 아이콘 종류 — 일반 적·보스는 적/보스 종류 기반 매핑,
        // 엘리트는 기존 경험치 값 매핑(15·20)
        this.stamps.kind[sid] = wasElite
          ? expStampKindForExp(expVal)
          : expStampKindForEnemy(
            bossIdx >= 0 ? (this.cfg.game.bosses[bossIdx]?.id ?? '') : (this.cfg.game.enemies[deadKind]?.id ?? ''),
            expVal);
      }
      // 필드 드롭 아이템 4종: 보스/엘리트/일반 확률·가중치는 engine.json game.fieldItems
      this.tryDropFieldItem(ex, ey, bossIdx >= 0 ? 2 : wasElite ? 1 : 0);
    }
    return dealt;
  }

  /**
   * 신규 노드 「붉은 낙인」·「치명 폭발」: 원형 반경 안의 다른 적에게 고정 피해(치명타·배율 없음)를 준다.
   * 적 공간 해시(이번 프레임 위치)를 순회하고, 이미 처치된 칸은 건너뛴다. (PR #121)
   */
  private critSplash(cx: number, cy: number, radius: number, flatDamage: number, excludeId: number): void {
    if (flatDamage <= 0) return;
    const en = this.enemies;
    const grid = this.enemyGrid;
    const shift = grid.cellShift;
    const range = Math.max(1, Math.ceil(radius / this.cfg.grid.cellSize));
    const baseCx = Math.floor(cx) >> shift;
    const baseCy = Math.floor(cy) >> shift;
    const rSq = radius * radius;
    for (let oy = -range; oy <= range; oy++) {
      const cyCell = baseCy + oy;
      for (let ox = -range; ox <= range; ox++) {
        const cxCell = baseCx + ox;
        let j = grid.getHead(cxCell, cyCell);
        while (j !== -1) {
          const next = grid.nextNode[j];
          if (j !== excludeId && en.active[j] === 1
            && grid.entityCellX[j] === cxCell && grid.entityCellY[j] === cyCell) {
            const dx = en.x[j] - cx; const dy = en.y[j] - cy;
            if (dx * dx + dy * dy <= rSq) {
              this.damageEnemy(j, flatDamage, 0, 0, false, -1, true);
            }
          }
          j = next;
        }
      }
    }
  }

  /** 적대 탄환을 적이 쏜 탄으로 지정한다(종류는 ProjectilePool.hostileKind) */
  private assignHostileShot(pid: number, damage: number, enemyId: number, gen: number, kind: number): void {
    const pr = this.projectiles;
    pr.hostile[pid] = 1;
    pr.damage[pid] = damage;
    pr.targetId[pid] = enemyId;
    pr.targetGen[pid] = gen;
    pr.hostileKind[pid] = kind;
  }

  /** 문서 세단기 괴물 사망: 짧은 사거리의 종이 파편을 사방으로 느리게 뿜는다(일반 적 전용) */
  private spawnShredderFragments(x: number, y: number): void {
    const t = this.cfg.game.tuning;
    const n = Math.max(1, Math.round(t.shredderFragmentCount));
    const baseA = this.nextRand() * Math.PI * 2;
    for (let k = 0; k < n; k++) {
      const a = baseA + (k / n) * Math.PI * 2;
      const pid = this.projectiles.spawn(x, y,
        Math.cos(a) * t.shredderFragmentSpeed, Math.sin(a) * t.shredderFragmentSpeed,
        t.shredderFragmentRadius, t.shredderFragmentTtlSec);
      if (pid >= 0) {
        // 발사자(세단기)는 이미 죽었으므로 targetId=-1 (피해·처치 귀속 없음)
        this.assignHostileShot(pid, t.shredderFragmentDamage, -1, -1, HOSTILE_SHOT_PAPER);
      }
    }
    // 찢긴 종이 가루가 가볍게 튀는 연출
    for (let k = 0; k < 6; k++) {
      const pa = this.nextRand() * Math.PI * 2;
      const sp = 90 + this.nextRand() * 90;
      this.particles.spawn(x, y, Math.cos(pa) * sp, Math.sin(pa) * sp,
        0.3 + this.nextRand() * 0.25, 4);
    }
  }

  /** 가시 선인장 소포 사망: 마른 가시 파편을 사방으로 쏜다(일반 적 전용) */
  private spawnCactusSpines(x: number, y: number): void {
    const t = this.cfg.game.tuning;
    const n = Math.max(1, Math.round(t.cactusSpineCount));
    const baseA = this.nextRand() * Math.PI * 2;
    for (let k = 0; k < n; k++) {
      const a = baseA + (k / n) * Math.PI * 2;
      const pid = this.projectiles.spawn(x, y,
        Math.cos(a) * t.cactusSpineSpeed, Math.sin(a) * t.cactusSpineSpeed,
        t.cactusSpineRadius, t.cactusSpineTtlSec);
      if (pid >= 0) {
        // 발사자(선인장 소포)는 이미 죽었으므로 targetId=-1 (피해·처치 귀속 없음)
        this.assignHostileShot(pid, t.cactusSpineDamage, -1, -1, HOSTILE_SHOT_THORN);
      }
    }
    // 흙먼지가 가볍게 튀는 연출
    for (let k = 0; k < 6; k++) {
      const pa = this.nextRand() * Math.PI * 2;
      const sp = 80 + this.nextRand() * 90;
      this.particles.spawn(x, y, Math.cos(pa) * sp, Math.sin(pa) * sp,
        0.3 + this.nextRand() * 0.25, 5);
    }
  }

  /** 깨진 모래시계 정령 사망: 반경 내 다른 일반 적을 강하게 묶고 모래빛 원형 파동을 낸다 */
  private applyHourglassDeathWave(x: number, y: number): void {
    const t = this.cfg.game.tuning;
    const r = t.brokenHourglassWaveRadiusPx;
    const r2 = r * r;
    const en = this.enemies;
    for (let j = 0; j < en.cap; j++) {
      if (en.active[j] === 0) continue;
      // 다른 일반 적만 — 보스·엘리트는 대상이 아니다
      if (en.boss[j] >= 0 || en.elite[j] === 1) continue;
      const dx = en.x[j] - x; const dy = en.y[j] - y;
      if (dx * dx + dy * dy > r2) continue;
      en.slowFactor[j] = Math.max(en.slowFactor[j], t.brokenHourglassWaveSlowFactor);
      en.slowTimer[j] = Math.max(en.slowTimer[j], t.brokenHourglassWaveSlowSec);
    }
    // 모래빛 원형 파동 — 기존 황금 모래시계 이펙트를 파동 반경에 맞춰 재사용(시드 결정론)
    this.effects.spawn(EFFECT_HOURGLASS, x, y, r, 0.9, false, (x * 0.013 + y * 0.007 + this.gameTime * 0.37) % 1);
  }

  /** 검역 봇 사망(PR #116): 충격파로 반경 내 다른 일반 적을 바깥쪽으로 밀쳐낸다 — 보스·엘리트는 대상이 아니다 */
  private applyQuarantineShockWave(x: number, y: number): void {
    const t = this.cfg.game.tuning;
    const r = t.quarantineShockRadiusPx;
    const r2 = r * r;
    const en = this.enemies;
    for (let j = 0; j < en.cap; j++) {
      if (en.active[j] === 0) continue;
      if (en.boss[j] >= 0 || en.elite[j] === 1) continue;
      const dx = en.x[j] - x; const dy = en.y[j] - y;
      const d2 = dx * dx + dy * dy;
      if (d2 > r2) continue;
      const d = Math.sqrt(d2);
      const k = 1 - d / r; // 가까울수록 강하게
      if (d > 0.01) {
        en.x[j] += dx / d * t.quarantineShockKnockPx * k;
        en.y[j] += dy / d * t.quarantineShockKnockPx * k;
      }
    }
    // 청록 충격파 링 — 기존 증기 이펙트를 반경에 맞춰 재사용(시드 결정론)
    this.effects.spawn(EFFECT_STEAM, x, y, r, 0.55, false, (x * 0.011 + y * 0.009 + this.gameTime * 0.41) % 1);
    // 밀려난 먼지·전기 불꽃 연출
    for (let k = 0; k < 7; k++) {
      const pa = (k / 7) * Math.PI * 2 + this.nextRand() * 0.4;
      const sp = 90 + this.nextRand() * 80;
      this.particles.spawn(x, y, Math.cos(pa) * sp, Math.sin(pa) * sp,
        0.3 + this.nextRand() * 0.2, 2);
    }
  }

  /** 시간 균열체 사망(PR #116): 반경 내 다른 일반 적을 짧게 멈추는 시간 파동 — 보스·엘리트는 대상이 아니다 */
  private applyChronoGlitchDeathWave(x: number, y: number): void {
    const t = this.cfg.game.tuning;
    const r = t.chronoGlitchWaveRadiusPx;
    const r2 = r * r;
    const en = this.enemies;
    for (let j = 0; j < en.cap; j++) {
      if (en.active[j] === 0) continue;
      if (en.boss[j] >= 0 || en.elite[j] === 1) continue;
      const dx = en.x[j] - x; const dy = en.y[j] - y;
      if (dx * dx + dy * dy > r2) continue;
      en.slowFactor[j] = Math.max(en.slowFactor[j], t.chronoGlitchWaveSlowFactor);
      en.slowTimer[j] = Math.max(en.slowTimer[j], t.chronoGlitchWaveSlowSec);
    }
    this.effects.spawn(EFFECT_HOURGLASS, x, y, r, 0.9, false, (x * 0.017 + y * 0.005 + this.gameTime * 0.31) % 1);
  }

  /** 엘리자베스 고유 규칙(증기 반격): 받은 피해 비율을 공격한 적(또는 반경 내 근접 적)에게 고정 피해로 반사 */
  private reflectThornsDamage(reflectDmg: number, attackerId: number): void {
    if (reflectDmg <= 0) return;
    const en = this.enemies;
    let target = (attackerId >= 0 && attackerId < en.cap && en.active[attackerId] === 1)
      ? attackerId : -1;
    if (target < 0) {
      let bestSq = this.ruleThornsRadiusPx * this.ruleThornsRadiusPx;
      for (let i = 0; i < en.cap; i++) {
        if (en.active[i] === 0) continue;
        const dx = en.x[i] - this.px; const dy = en.y[i] - this.py;
        const dSq = dx * dx + dy * dy;
        if (dSq <= bestSq) { bestSq = dSq; target = i; }
      }
    }
    this.effects.spawn(EFFECT_STEAM, this.px, this.py, 87, 0.35, false, Math.random());
    if (target < 0) return;
    // 번개(kind 1)가 아닌 직선 빔(kind 0) — 증기 반격 연출
    this.addBeam(this.px, this.py, en.x[target], en.y[target], 0, false);
    const dx = en.x[target] - this.px; const dy = en.y[target] - this.py;
    const d = Math.hypot(dx, dy) || 1;
    const kf = this.cfg.game.tuning.knockbackDistanceFactor;
    const dealt = this.damageEnemy(target, reflectDmg,
      dx / d * 135 * kf, dy / d * 135 * kf, false, -1, true);
    this.ruleElizabethReflectCount++;
    this.ruleElizabethReflectDamage += dealt;
  }

  private damagePlayer(raw: number, attackerId = -1): void {
    // 대시 중에는 피해를 받지 않는다 (dashInvuln — 대시가 끝난 뒤 남은 시간까지 무적)
    if (this.invincible || this.iframe > 0 || this.dashInvuln > 0 || this.over) return;
    const dmg = Math.max(Math.ceil(raw * this.cfg.game.tuning.playerDamageFloorRatio), raw - this.armor);
    this.hp -= dmg;
    // 숙련 의뢰: 실제로 피해가 들어간 횟수 (제시 — 한 대만 맞으면 끝)
    this.masteryRun.hitsTaken++;
    this.startShake(5.25, 0.22);
    // PR #122: 피격 순간 — 플레이어 스쿼시 & 스트레치 + 체력바 HUD 펀치
    this.squashPlayer();
    this.punchHud('game-hp-track', 'hud-punch-hp');
    // 신규 노드 「강철 우편함」: 피격 후 무적 시간 가산 (PR #121)
    this.iframe = this.cfg.game.playerIframeSec + this.metaBonus('iron_box');
    this.poses.noteHit(); // 렌더 전용: 피격 포즈(Pose4)
    const ht = this.cfg.game.tuning;
    this.audio.playTone(ht.playerHitToneHz, ht.playerHitToneSec, ht.playerHitToneGain, 'sawtooth');
    // 엘리자베스 고유 규칙(증기 반격): 피격 후 windowSec 활성 + 받은 피해 100% 반사
    if (dmg > 0 && this.activeRuleKind === RULE_THORNS) {
      this.ruleThornsTimer = this.ruleThornsWindowSec;
      this.reflectThornsDamage(dmg * this.ruleThornsReflectRatio, attackerId);
    }
    if (this.hp <= 0) {
      // 전설 「회생 우표」: 한 판 1회 — 체력 0이 될 때 최대 체력 50%로 되살아나고 2초 무적
      // (복구한 런은 resetRun 이 reviveUsed 를 false 로 되돌리므로 미사용 상태로 시작한다 — 의도된 동작)
      if (this.save.upgradeLevel(LEGEND_REVIVE_ID) > 0 && !this.reviveUsed) {
        this.reviveUsed = true;
        this.hp = Math.round(this.maxHp * REVIVE_HP_RATIO);
        this.iframe = REVIVE_IFRAME_SEC;
        this.startShake(4, 0.25);
        this.hudCache = '';
        return;
      }
      // 보상형 광고 ① 사망 부활 (E10 · 판당 1회) — 전설 체크 다음 · endRun(false) 앞에서 모달을 제시한다.
      // (endRun 은 over=true · 보상 확정 · 체크포인트 삭제를 하므로 반드시 그 전에 물어야 한다)
      if (this.ad.canOfferRevive({ over: this.over, isDaily: this.dailyRunActive })) {
        this.openAdReviveOffer();
        return;
      }
      this.hp = 0;
      this.endRun(false);
    }
    this.hudCache = '';
  }

  /* ---------------- 보상형 광고 ① 사망 부활 (E10) ---------------- */

  /**
   * 사망 부활 모달 제시 — hp <= 0 직후 endRun 앞에서만 부른다.
   * 광고 표시 전까지 시뮬레이션을 멈추고(모달 중 일시정지) 입력을 막는다. 보상형 광고를 미리 로드한다.
   */
  private openAdReviveOffer(): void {
    this.adReviveOfferOpen = true;
    this.paused = true;
    this.audio.stopBgm();
    this.input.resetAll();
    this.accumulator = 0; this.lastRafMs = 0;
    const btn = document.getElementById('btn-ad-revive-watch') as HTMLButtonElement | null;
    if (btn) {
      btn.disabled = false;
      btn.textContent = t('광고 보고 이어 달리기');
    }
    clearToast();
    document.getElementById('ad-revive-modal')?.classList.remove('hidden');
    this.ad.preloadRewarded();
    this.hudCache = '';
  }

  /** 부활 모달 닫기(공통) — 모달 요소·버튼 상태만 되돌린다 */
  private closeAdReviveModal(): void {
    this.adReviveOfferOpen = false;
    document.getElementById('ad-revive-modal')?.classList.add('hidden');
    const btn = document.getElementById('btn-ad-revive-watch') as HTMLButtonElement | null;
    if (btn) {
      btn.disabled = false;
      btn.textContent = t('광고 보고 이어 달리기');
    }
  }

  /** [광고 보고 이어 달리기] — userEarnedReward 를 실제로 받았을 때만 부활을 지급한다 */
  private async onAdReviveWatch(): Promise<void> {
    if (!this.adReviveOfferOpen || this.ad.isShowing()) return;
    const btn = document.getElementById('btn-ad-revive-watch') as HTMLButtonElement | null;
    if (btn) {
      btn.disabled = true;
      btn.textContent = '광고 불러오는 중…';
    }
    const res = await this.ad.requestRevive();
    if (!this.adReviveOfferOpen) return; // 그 사이 판이 끝났다면 무시
    if (res === 'busy') return;
    if (res === 'rewarded') {
      this.grantAdRevive();
      return;
    }
    // 중도 닫기(dismissed) · 실패 · 취소 → 기존 endRun(false)
    if (res === 'dismissed') showToast('광고를 끝까지 봐야 이어서 달릴 수 있어요');
    else showToast('광고를 불러오지 못했어요');
    this.closeAdReviveModal();
    this.hp = 0;
    this.endRun(false);
  }

  /** [여기서 마치기] — 광고 거절 → 기존 endRun(false) */
  private declineAdRevive(): void {
    if (!this.adReviveOfferOpen) return;
    this.closeAdReviveModal();
    this.hp = 0;
    this.endRun(false);
  }

  /**
   * 보상형 부활 지급 — hp = round(maxHp × 0.5) · 무적 2초(REVIVE_HP_RATIO · REVIVE_IFRAME_SEC 재사용)
   * · 반경 320px 적 탄환 제거 + 반경 260px 적 넉백 220px · reviveAdUsed = true(컨트롤러).
   */
  private grantAdRevive(): void {
    this.closeAdReviveModal();
    this.hp = Math.round(this.maxHp * REVIVE_HP_RATIO);
    this.iframe = REVIVE_IFRAME_SEC;
    this.applyAdRevivePush();
    this.startShake(4, 0.25);
    this.paused = false; this.lastRafMs = 0; this.accumulator = 0;
    this.hudCache = '';
    this.updateHud(true);
    if (this.started) this.startStageBgm();
    // 부활 직후 체크포인트를 즉시 남긴다 — reviveAdUsed=true 가 저장돼 판당 1회가 유지된다 (Major 4)
    this.writeCheckpoint();
    void AppStorage.flush();
  }

  /** 부활 충격파 — 반경 320px 적 탄환 제거 · 반경 260px 적을 220px 밖으로 밀어낸다 */
  private applyAdRevivePush(): void {
    const pr = this.projectiles;
    const clearSq = AD_REVIVE_BULLET_CLEAR_RADIUS_PX * AD_REVIVE_BULLET_CLEAR_RADIUS_PX;
    for (let p = 0; p < pr.cap; p++) {
      if (pr.active[p] === 0 || pr.hostile[p] !== 1) continue;
      const dx = pr.x[p] - this.px; const dy = pr.y[p] - this.py;
      if (dx * dx + dy * dy <= clearSq) pr.release(p);
    }
    const en = this.enemies;
    const pushSq = AD_REVIVE_ENEMY_KNOCK_RADIUS_PX * AD_REVIVE_ENEMY_KNOCK_RADIUS_PX;
    for (let id = 0; id < en.cap; id++) {
      if (en.active[id] === 0) continue;
      const dx = en.x[id] - this.px; const dy = en.y[id] - this.py;
      const dSq = dx * dx + dy * dy;
      if (dSq > pushSq) continue;
      const d = Math.max(1, Math.sqrt(dSq));
      en.x[id] += dx / d * AD_REVIVE_ENEMY_KNOCK_DISTANCE_PX;
      en.y[id] += dy / d * AD_REVIVE_ENEMY_KNOCK_DISTANCE_PX;
    }
    // 연출: 소인 충격파 링(수치·판정 무관)
    this.effects.spawn(EFFECT_STAMP, this.px, this.py, AD_REVIVE_BULLET_CLEAR_RADIUS_PX, 0.45, true, Math.random());
  }

  /** 화면 흔들림 예약 — 진행 중인 흔들림보다 약하면 무시한다. (렌더 전용, 시뮬레이션 무영향) */
  private startShake(amp: number, durSec: number): void {
    if (!this.screenShake || this.prefersReducedMotion) return;
    const remaining = this.shakeTimeLeft > 0 && this.shakeDur > 0
      ? this.shakeAmp * (this.shakeTimeLeft / this.shakeDur) : 0;
    if (amp >= remaining) {
      this.shakeAmp = amp; this.shakeDur = durSec; this.shakeTimeLeft = durSec;
    }
  }

  /* ---------------- PR #122 타격 연출 6종 (히트스톱·비네트·미세 줌·스쿼시&스트레치·소인 파동/잔해·HUD 펀치) ---------------- */

  /** 타격 연출이 지금 발동할 수 있는지 — 토글 ON + 모션 줄이기(reduced-motion) 아님 */
  private juiceOn(): boolean {
    return this.juiceFx && !this.prefersReducedMotion;
  }

  /** 설정 버튼(textContent·aria-pressed)을 저장값에 맞춘다 */
  private syncJuiceToggleUi(): void {
    const btn = document.getElementById('btn-juice-toggle');
    if (!btn) return;
    btn.textContent = t(this.juiceFx ? '연출 켜짐' : '연출 꺼짐');
    btn.setAttribute('aria-pressed', this.juiceFx ? 'true' : 'false');
  }

  /**
   * 타격 연출 OFF·런 초기화 — 여섯 이펙트의 잔류 상태를 전부 비운다.
   * (히트스톱·미세 줌·스쿼시&스트레치·소인 파동/잔해·비네트·HUD 펀치)
   */
  private resetJuiceState(): void {
    this.juiceHitstopSec = 0;
    this.juiceHitstopCooldown = 0;
    this.juiceZoomSec = 0;
    this.juiceZoomAmt = JUICE_ZOOM_AMT;
    this.juicePlayerSquashSec = 0;
    this.juicePlayerSquashAmp = JUICE_SQUASH_PLAYER_AMP;
    this.juiceEnemySquashSec.fill(0);
    this.juiceEnemySquashAmp.fill(0);
    this.juiceFxPool.clear();
    this.juiceVignetteKey = '';
    this.updateJuiceVignette();
    this.clearHudPunches();
  }

  /** 찰나 히트스톱 — 재발동 쿨다운(0.4초) 중이면 무시해 연달아 끊기지 않게 한다 */
  private triggerHitstop(sec: number): void {
    if (!this.juiceOn() || this.juiceHitstopCooldown > 0) return;
    this.juiceHitstopSec = Math.max(this.juiceHitstopSec, sec);
    this.juiceHitstopCooldown = JUICE_HITSTOP_COOLDOWN_SEC;
  }

  /** 미세 줌(펀치 줌) — 1.04배로 당겼다가 부드럽게 원복. 남은 배율이 더 클 때만 덮어쓴다 */
  private triggerPunchZoom(amt = JUICE_ZOOM_AMT): void {
    if (!this.juiceOn()) return;
    const cur = this.juiceZoomSec > 0 && this.juiceZoomDur > 0
      ? this.juiceZoomAmt * (this.juiceZoomSec / this.juiceZoomDur) : 0;
    if (amt >= cur) {
      this.juiceZoomAmt = amt;
      this.juiceZoomDur = JUICE_ZOOM_DUR;
      this.juiceZoomSec = JUICE_ZOOM_DUR;
    }
  }

  /** 스쿼시 & 스트레치 — 플레이어 */
  private squashPlayer(amp = JUICE_SQUASH_PLAYER_AMP): void {
    if (!this.juiceOn()) return;
    this.juicePlayerSquashSec = JUICE_SQUASH_DUR;
    this.juicePlayerSquashAmp = amp;
  }

  /** 스쿼시 & 스트레치 — 적 1체 (적 슬롯 id). 맞은 순간 살짝 찌그러졌다 탄성 있게 원복 */
  private squashEnemy(id: number, amp = JUICE_SQUASH_ENEMY_AMP): void {
    if (!this.juiceOn()) return;
    if (id < 0 || id >= this.juiceEnemySquashSec.length) return;
    this.juiceEnemySquashSec[id] = JUICE_SQUASH_DUR;
    this.juiceEnemySquashAmp[id] = amp;
  }

  /** 레벨업 순간 — 플레이어 반경 안 적도 함께 살짝 찌그러뜨린다 */
  private squashNearbyEnemies(radiusPx: number, amp = JUICE_SQUASH_ENEMY_AMP): void {
    if (!this.juiceOn()) return;
    const en = this.enemies;
    const r2 = radiusPx * radiusPx;
    for (let i = 0; i < en.cap; i++) {
      if (en.active[i] === 0) continue;
      const dx = en.x[i] - this.px; const dy = en.y[i] - this.py;
      if (dx * dx + dy * dy <= r2) {
        this.juiceEnemySquashSec[i] = JUICE_SQUASH_DUR;
        this.juiceEnemySquashAmp[i] = amp;
      }
    }
  }

  /**
   * 소인 파동·종이 잔해 — 엘리트(tier 1)·보스(tier 2)·특수 몹(tier 0) 처치 자리에만.
   * 일반 몹 전체에 남발하지 않고, 화면 밖 멀리서 죽은 경우는 생략한다(후반 400마리 렉 방지).
   */
  private spawnJuiceKillBurst(x: number, y: number, tier: number): void {
    if (!this.juiceOn()) return;
    const lw = this.vp.logicalW; const lh = this.vp.logicalH;
    const camX = this.px - lw * 0.5; const camY = this.py - lh * 0.5;
    const margin = 180;
    if (x < camX - margin || x > camX + lw + margin || y < camY - margin || y > camY + lh + margin) return;
    const radius = tier >= 2 ? 150 : tier === 1 ? 96 : 62;
    const count = tier >= 2 ? 18 : tier === 1 ? 11 : 6;
    this.juiceFxPool.spawnKillBurst(x, y, radius, count, tier);
  }

  /** HUD 펀치 — 해당 HUD 요소에 CSS 애니메이션 클래스를 다시 붙여 한 번 재생 */
  private punchHud(id: string, cls: string): void {
    if (!this.juiceOn()) return;
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.remove(cls);
    void el.offsetWidth; // 애니메이션 재시작
    el.classList.add(cls);
  }

  /** HUD 펀치 잔류 클래스 제거 (OFF·런 초기화) */
  private clearHudPunches(): void {
    document.querySelectorAll('.hud-punch-hp, .hud-punch-pop').forEach((el) => {
      el.classList.remove('hud-punch-hp', 'hud-punch-pop');
    });
  }

  /**
   * 가장자리 비네트 — 가운데는 완전 투명(시야 무영향), 바깥 테두리만 물든다.
   * 저체력(30% 이하) = 붉은 맥박 / 보스 등장 = 먹빛 / 시간 정지 = 청록. 상태가 바뀔 때만 DOM을 쓴다.
   */
  private updateJuiceVignette(): void {
    const el = document.getElementById('juice-vignette');
    if (!el) return;
    const active = this.juiceOn() && this.started && !this.over && !this.paused;
    const hpRatio = this.maxHp > 0 ? this.hp / this.maxHp : 1;
    const low = active && this.hp > 0 && hpRatio <= JUICE_VIGNETTE_HP_RATIO;
    const bossOn = active && this.bossEnemyId >= 0 && this.enemies.active[this.bossEnemyId] === 1;
    const stopOn = active && this.timeStopSec > 0;
    if (!low && !bossOn && !stopOn) {
      if (this.juiceVignetteKey !== 'off') {
        this.juiceVignetteKey = 'off';
        el.classList.add('hidden');
        el.style.background = '';
        el.dataset.vignette = 'off';
      }
      return;
    }
    // 붉은 맥박은 0.05 단위로 양자화한 알파로 캐시 키를 만든다 (매 프레임 DOM 쓰기 방지)
    const pulse = low
      ? Math.round((0.22 + 0.26 * (0.5 + 0.5 * Math.sin(this.gameTime * 5.6))) * 20) / 20 : 0;
    const key = (low ? 'L' + pulse.toFixed(2) : '') + (bossOn ? 'B' : '') + (stopOn ? 'T' : '');
    if (key === this.juiceVignetteKey) return;
    this.juiceVignetteKey = key;
    const layers: string[] = [];
    if (low) {
      // 56%까지 완전 투명 → 화면 가장자리만 인주 빨강
      layers.push('radial-gradient(ellipse at center, rgba(176, 47, 30, 0) 56%, rgba(176, 47, 30, '
        + (pulse * 0.85).toFixed(2) + ') 100%)');
    }
    if (bossOn) {
      layers.push('radial-gradient(ellipse at center, rgba(20, 16, 13, 0) 58%, rgba(20, 16, 13, '
        + (stopOn ? 0.42 : 0.36).toFixed(2) + ') 100%)');
    }
    if (stopOn) {
      layers.push('radial-gradient(ellipse at center, rgba(30, 78, 84, 0) 58%, rgba(30, 78, 84, '
        + (bossOn ? 0.5 : 0.42).toFixed(2) + ') 100%)');
    }
    el.style.background = layers.join(', ');
    el.dataset.vignette = low
      ? 'low-hp' + (bossOn ? '+boss' : '') + (stopOn ? '+time-stop' : '')
      : (bossOn ? (stopOn ? 'boss+time-stop' : 'boss') : 'time-stop');
    el.classList.remove('hidden');
  }

  /* ---------------- 긴급 회피(대시) ---------------- */

  /** 현재 배달원 규칙(한결 -20%)·일일 변형(초고속 특급 -25%)이 반영된 실제 대시 쿨타임(초) */
  private effectiveDashCooldownSec(): number {
    // 신규 노드 「급한 발걸음」·전설 「무한 질주」: 대시 쿨타임 배율 (PR #121)
    const metaMul = Math.max(0.1, 1 - this.metaBonus('quick_pace'))
      * (this.save.upgradeLevel(LEGEND_DASH_ID) > 0 ? ENDLESS_DASH_CD_MUL : 1);
    return this.cfg.game.dash.cooldownSec * this.ruleDashCdMul * metaMul
      * (this.dailyRunActive && this.dailyMod ? this.dailyMod.dashCdMul : 1);
  }

  /** 한결 고유 규칙(먹빛 보법): 대시 경로 지점에 일정 시간 유지되는 잉크 자국 1칸 배치 */
  private spawnDashInk(x: number, y: number): void {
    if (this.ruleDashInkDur <= 0 || this.ruleDashInkDmg <= 0) return;
    const slot = this.dashInkCursor;
    this.dashInkCursor = (this.dashInkCursor + 1) % MAX_DASH_INKS;
    if (this.dashInkActive[slot] === 0) this.dashInkAliveCount++;
    this.dashInkActive[slot] = 1;
    this.dashInkX[slot] = x;
    this.dashInkY[slot] = y;
    this.dashInkTtl[slot] = this.ruleDashInkDur;
    this.dashInkDur[slot] = this.ruleDashInkDur;
  }

  /** 한결 대시 잉크 자국 수명·피격 판정 (60Hz 핫패스 — 고정 배열·공간 그리드만 사용, 할당 없음) */
  private updateDashInks(dt: number): void {
    if (this.dashInkAliveCount <= 0) return; // 잉크 자국이 없으면 피격 쿨타임 루프도 건너뛴다
    const cds = this.dashInkHitCd;
    for (let i = 0; i < cds.length; i++) {
      if (cds[i] > 0) cds[i] = Math.max(0, cds[i] - dt);
    }
    const en = this.enemies;
    const grid = this.enemyGrid;
    const shift = grid.cellShift;
    const r = this.ruleDashInkRadius;
    const range = Math.max(1, Math.ceil(r / this.cfg.grid.cellSize));
    for (let i = 0; i < MAX_DASH_INKS; i++) {
      if (this.dashInkActive[i] === 0) continue;
      this.dashInkTtl[i] -= dt;
      if (this.dashInkTtl[i] <= 0) {
        this.dashInkActive[i] = 0;
        this.dashInkAliveCount = Math.max(0, this.dashInkAliveCount - 1);
        // 마지막 잉크가 사라지면 남은 피격 쿨타임도 함께 정리한다 (다음 대시 잉크가 곧바로 적중하도록)
        if (this.dashInkAliveCount === 0) this.dashInkHitCd.fill(0);
        continue;
      }
      const ix = this.dashInkX[i]; const iy = this.dashInkY[i];
      const baseCx = Math.floor(ix) >> shift;
      const baseCy = Math.floor(iy) >> shift;
      for (let oy = -range; oy <= range; oy++) {
        const cyCell = baseCy + oy;
        for (let ox = -range; ox <= range; ox++) {
          const cxCell = baseCx + ox;
          let j = grid.getHead(cxCell, cyCell);
          while (j !== -1) {
            const next = grid.nextNode[j];
            if (en.active[j] === 1 && cds[j] <= 0 &&
              grid.entityCellX[j] === cxCell && grid.entityCellY[j] === cyCell) {
              const dx = en.x[j] - ix; const dy = en.y[j] - iy;
              const sumR = en.radius[j] + r;
              if (dx * dx + dy * dy <= sumR * sumR) {
                cds[j] = this.ruleDashInkDur;
                const dealt = this.damageEnemy(j, this.ruleDashInkDmg, 0, 0, false, -1);
                this.ruleHangyeolInkHits++;
                this.ruleHangyeolInkDamage += dealt;
              }
            }
            j = next;
          }
        }
      }
    }
  }

  /**
   * 대시 발동 요청(키보드 Space/Shift · 모바일 대시 버튼 공용).
   * 반환값은 '이 입력을 소비했는지'다 — 진행 중이 아니면 false라 Space의 기본 동작을 막지 않는다.
   * 발동 조건: 진행 중이고 일시정지·레벨업 팝업·상자 개봉·사망/클리어 화면이 아닐 때.
   * 쿨타임이 남아 있으면 발동하지 않는다(입력만 소비).
   */
  private requestDash(): boolean {
    if (!this.started || this.paused || this.over || this.cardPopup.isOpen
      || this.chestRevealOpen || this.overtimeOfferOpen) {
      return false;
    }
    if (this.dashCd > 0 || this.dashSec > 0) { this.dashBufferSec = 0.12; return true; } // 게임필: 입력 버퍼
    const d = this.cfg.game.dash;
    // 방향: 현재 입력 이동 방향, 입력이 없으면 바라보는 방향 — 정규화
    let dx = this.input.moveX;
    let dy = this.input.moveY;
    if (dx === 0 && dy === 0) { dx = this.faceX; dy = this.faceY; }
    const m = Math.hypot(dx, dy);
    if (m > 0.0001) { dx /= m; dy /= m; } else { dx = 1; dy = 0; }
    this.dashDirX = dx; this.dashDirY = dy;
    this.faceX = dx; this.faceY = dy;
    this.dashSec = d.durationSec;
    this.dashCd = this.effectiveDashCooldownSec(); // 쿨타임은 발동 순간부터 센다 (한결 -20%)
    // 신규 노드 「긴급 회피」·전설 「무한 질주」: 대시 무적 시간 가산 (PR #121)
    const dashInvuln = d.invulnSec + this.metaBonus('emergency_dodge')
      + (this.save.upgradeLevel(LEGEND_DASH_ID) > 0 ? ENDLESS_DASH_INVULN_SEC : 0);
    if (dashInvuln > this.dashInvuln) this.dashInvuln = dashInvuln;
    // 한결 고유 규칙(먹빛 보법): 출발점 잉크 자국 + 대시 경로 분할 생성 예약
    if (this.activeRuleKind === RULE_DASH_INK && this.ruleDashInkDmg > 0) {
      this.ruleHangyeolDashes++;
      this.spawnDashInk(this.px, this.py);
      this.dashInkDropsLeft = Math.max(0, this.ruleDashInkDrops - 1);
      this.dashInkDropTimer = this.dashInkDropsLeft > 0
        ? d.durationSec / this.dashInkDropsLeft : 0;
    }
    // 잔상 버퍼를 비우고 출발 지점을 첫 잔상으로 남긴다
    this.dashTrailTtl.fill(0);
    this.dashTrailIdx = 0;
    this.dashTrailTimer = 0;
    this.spawnDashAfterimage();
    // 발밑 먼지(버스트): 대시 반대 방향으로 튀어 나간다
    const pc = this.cfg.particle;
    for (let k = 0; k < d.burstParticleCount; k++) {
      this.particles.spawn(this.px, this.py,
        -dx * pc.speedSpread * (0.4 + this.nextRand()) + (this.nextRand() - 0.5) * pc.speedSpread,
        -dy * pc.speedSpread * (0.4 + this.nextRand()) + (this.nextRand() - 0.5) * pc.speedSpread,
        (pc.lifeMinSec + this.nextRand() * (pc.lifeMaxSec - pc.lifeMinSec)) * 0.6,
        (this.nextRand() * this.cfg.colors.particles.length) | 0);
    }
    this.startShake(d.shakeAmp, d.shakeSec);
    this.audio.playTone(d.toneHz, d.toneSec, d.toneGain, 'triangle');
    this.updateDashHud(true);
    return true;
  }

  /** 대시 잔상 한 장을 링 버퍼에 남긴다 (수명은 engine.json afterimageMs) */
  private spawnDashAfterimage(): void {
    const n = this.dashTrailTtl.length;
    if (n === 0) return;
    const i = this.dashTrailIdx % n;
    this.dashTrailX[i] = this.px;
    this.dashTrailY[i] = this.py;
    this.dashTrailTtl[i] = this.cfg.game.dash.afterimageMs / 1000;
    this.dashTrailIdx = (i + 1) % n;
  }

  /** 대시 상태·쿨타임·잔상·잉크 자국·버튼 표시 초기화 (런 리셋·종료 공용) */
  private clearDashState(): void {
    this.dashBufferSec = 0;
    this.dashSec = 0;
    this.dashCd = 0;
    this.dashInvuln = 0;
    this.dashDirX = 1; this.dashDirY = 0;
    this.dashTrailIdx = 0; this.dashTrailTimer = 0;
    this.dashTrailTtl.fill(0);
    this.dashInkActive.fill(0);
    this.dashInkTtl.fill(0);
    this.dashInkHitCd.fill(0);
    this.dashInkCursor = 0;
    this.dashInkDropTimer = 0;
    this.dashInkDropsLeft = 0;
    this.dashInkAliveCount = 0;
    this.updateDashHud(true);
  }

  /**
   * 대시 버튼 HUD — 준비 완료/남은 쿨타임(초)과 원형 게이지·aria-label·title을 맞춘다.
   * 렌더마다 불리므로 캐시 키로 DOM 갱신을 줄인다. 진행 중이 아니면(메뉴·사망·일시정지)
   * .hidden으로 감춘다. PC·터치 모두 같은 버튼을 보여 주고, PC는 Space/Shift 키도 그대로 작동한다.
   */
  private updateDashHud(force = false): void {
    const btn = this.hudEl('btn-dash') as HTMLButtonElement | null;
    if (!btn) return;
    const effCd = this.effectiveDashCooldownSec();
    const ready = this.dashCd <= 0;
    const visible = this.started && !this.over && !this.paused;
    const remain = Math.max(0, this.dashCd);
    const ratio = ready ? 1 : Math.max(0, Math.min(1, 1 - remain / effCd));
    // 매 프레임 문자열을 만들지 않도록 숫자 키로 비교하고, 문구는 바뀔 때만 만든다
    const key = (visible ? 100000 : 0) + (ready ? 10000 : 0) +
      Math.round(remain * 10) * 100 + Math.round(ratio * 40);
    if (!force && key === this.dashHudKey) return;
    this.dashHudKey = key;
    const label = ready ? '준비 완료' : remain.toFixed(1) + '초 후';
    btn.classList.toggle('is-ready', ready);
    btn.classList.toggle('hidden', !visible);
    btn.setAttribute('aria-label', '긴급 회피 대시 · ' + label);
    btn.title = '긴급 회피 대시 (Space / Shift 키) — ' + label;
    const ring = this.hudEl('btn-dash-ring');
    if (ring) ring.style.strokeDashoffset = (DASH_RING_LENGTH * (1 - ratio)).toFixed(2);
    const sec = this.hudEl('btn-dash-sec');
    if (sec) sec.textContent = ready ? '' : remain.toFixed(1);
  }

  /* ---------------- 캐릭터 액티브 스킬 (일반 Q + 궁극기 E) ---------------- */

  /**
   * 스킬 발동 요청(키보드 Q/E · 모바일 스킬 버튼 공용).
   * 반환값은 '이 입력을 소비했는지'다 — 진행 중이 아니면 false라 키 기본 동작을 막지 않는다.
   * 발동 조건은 대시와 같고(진행 중 · 팝업/모달 아님), 쿨타임이 남으면 발동하지 않는다(입력만 소비).
   * 대시와는 독립 상태라 대시 중에도 발동할 수 있다.
   */
  private requestSkill(slot: 0 | 1): boolean {
    if (!this.started || this.paused || this.over || this.cardPopup.isOpen
      || this.chestRevealOpen || this.overtimeOfferOpen || this.parcelOpenOfferOpen) {
      return false;
    }
    const set = this.skillSet;
    if (!set) return true;
    const cd = slot === 0 ? this.skillNormalCd : this.skillUltCd;
    if (cd > 0) return true; // 쿨타임 중 — 입력만 소비
    this.castSkill(slot, slot === 0 ? set.normal : set.ultimate);
    return true;
  }

  /** 스킬 쿨타임·지속 효과·버프를 모두 비운다 (런 리셋 · 종료 · 이어서 배달 복구 공용) */
  private clearSkillState(): void {
    this.skillNormalCd = 0;
    this.skillUltCd = 0;
    this.skillAuraSec = 0; this.skillAuraTickCd = 0; this.skillAuraKind = SKILL_AURA_NONE; this.skillAuraSpin = 0;
    this.skillRapidSec = 0; this.skillRapidCd = 0;
    this.skillDroneSec = 0; this.skillDroneCd = 0; this.skillDroneAngle = 0;
    this.skillOverclockSec = 0; this.skillOverclockCdMul = 1;
    this.skillNormalHudKey = -1; this.skillUltHudKey = -1;
    this.syncSkillButtons();
    this.updateSkillHud(true);
  }

  /** 선택 배달원 스킬 아이콘을 버튼에 반영 (스킬 세트가 바뀔 때만 호출) */
  private syncSkillButtons(): void {
    const set = this.skillSet;
    const icoN = document.getElementById('btn-skill-normal-ico');
    const icoU = document.getElementById('btn-skill-ult-ico');
    if (icoN) {
      if (set) applySkillIcon(icoN, set.normal.icon);
      else icoN.classList.add('hidden');
    }
    if (icoU) {
      if (set) applySkillIcon(icoU, set.ultimate.icon);
      else icoU.classList.add('hidden');
    }
  }

  /** 가장 가까운 목표(적 우선 · 없으면 파괴 오브젝트) 방향. 목표가 없으면 이동/바라보는 방향 */
  private skillAimAngle(maxRange: number): number {
    const target = this.nearestEnemy(this.px, this.py, maxRange);
    if (target >= 0) {
      return Math.atan2(this.enemies.y[target] - this.py, this.enemies.x[target] - this.px);
    }
    if (target < -1) {
      const dIdx = -target - DESTRUCT_TARGET_OFFSET;
      return Math.atan2(this.destructibles.y[dIdx] - this.py, this.destructibles.x[dIdx] - this.px);
    }
    let dx = this.input.moveX; let dy = this.input.moveY;
    if (dx === 0 && dy === 0) { dx = this.faceX; dy = this.faceY; }
    const m = Math.hypot(dx, dy);
    return m > 0.0001 ? Math.atan2(dy, dx) : Math.atan2(this.faceY, this.faceX);
  }

  /** 부채꼴 피해 + 둔화 (한결 먹물 파도) — 그리드 조회, 고정 스텝 핫패스에서 호출될 수 있어 할당 없음 */
  private coneDamage(cx: number, cy: number, angle: number, radius: number, halfAngle: number,
    damage: number, knockback: number, slowFactor: number, slowSec: number): void {
    const en = this.enemies;
    const grid = this.enemyGrid;
    const shift = grid.cellShift;
    const range = Math.max(1, Math.ceil(radius / this.cfg.grid.cellSize));
    const baseCx = Math.floor(cx) >> shift;
    const baseCy = Math.floor(cy) >> shift;
    const rSq = radius * radius;
    const cosHalf = Math.cos(halfAngle);
    const dirX = Math.cos(angle); const dirY = Math.sin(angle);
    const kf = this.cfg.game.tuning.knockbackDistanceFactor;
    for (let oy = -range; oy <= range; oy++) {
      const cyCell = baseCy + oy;
      for (let ox = -range; ox <= range; ox++) {
        const cxCell = baseCx + ox;
        let j = grid.getHead(cxCell, cyCell);
        while (j !== -1) {
          const next = grid.nextNode[j];
          if (en.active[j] === 1 && grid.entityCellX[j] === cxCell && grid.entityCellY[j] === cyCell) {
            const dx = en.x[j] - cx; const dy = en.y[j] - cy;
            const dSq = dx * dx + dy * dy;
            if (dSq <= rSq) {
              const d = Math.sqrt(dSq) || 1;
              const dot = (dx * dirX + dy * dirY) / d;
              if (dot >= cosHalf || d < 36) {
                if (slowFactor > 0) {
                  en.slowFactor[j] = Math.max(en.slowFactor[j], slowFactor);
                  en.slowTimer[j] = Math.max(en.slowTimer[j], slowSec);
                }
                this.damageEnemy(j, damage, dx / d * knockback * kf, dy / d * knockback * kf, false, -1);
              }
            }
          }
          j = next;
        }
      }
    }
  }

  /** 민준 궁극기 — 화면 안 낙하 소포 예약 1발 (기존 항공 낙하 소포 풀 재사용) */
  private spawnSkillShell(x: number, y: number, radius: number, damage: number,
    knockback: number, fallSec: number): void {
    const slot = this.artyCursor;
    this.artyCursor = (this.artyCursor + 1) % MAX_ARTILLERY;
    this.artyActive[slot] = 1;
    this.artyX[slot] = x; this.artyY[slot] = y;
    this.artyTtl[slot] = fallSec; this.artyTotal[slot] = fallSec;
    this.artyDamage[slot] = damage; this.artyRadius[slot] = radius;
    this.artyKnockback[slot] = knockback; this.artyWeaponIdx[slot] = -1;
    this.artyEvolved[slot] = 1;
  }

  /**
   * 스킬 발동 — 쿨타임을 걸고 kind 별 효과를 실행한다.
   * 기존 시스템(투사체·폭발·장판·둔화·넉백·유도탄·잔상 검·피버)을 재사용한다.
   */
  private castSkill(slot: 0 | 1, def: CharacterSkillDef): void {
    const isUlt = slot === 1;
    if (isUlt) this.skillUltCd = def.cooldownSec;
    else this.skillNormalCd = def.cooldownSec;

    switch (def.kind) {
      case 'parcelToss': {
        const range = def.range ?? 700;
        const spd = def.projectileSpeed ?? 600;
        const angle = this.skillAimAngle(range);
        const id = this.projectiles.spawn(this.px, this.py,
          Math.cos(angle) * spd, Math.sin(angle) * spd, 22, Math.max(0.15, range / spd));
        if (id >= 0) {
          const pr = this.projectiles;
          pr.weaponIdx[id] = SKILL_PROJ_PARCEL;
          pr.evolved[id] = 1;
          pr.damage[id] = def.damage ?? 0;
          pr.pierce[id] = 0;
          pr.blastRadius[id] = def.radius ?? 150;
          pr.knockback[id] = def.knockback ?? 0;
          pr.homing[id] = 0;
          pr.targetId[id] = -1; pr.targetGen[id] = -1;
          pr.hostile[id] = 0;
        }
        break;
      }
      case 'parcelBarrage': {
        const count = Math.min(MAX_ARTILLERY, Math.max(1, Math.floor(def.count ?? 10)));
        const halfW = this.vp.logicalW * 0.5 * ARTILLERY_VIEW_SPREAD;
        const halfH = this.vp.logicalH * 0.5 * ARTILLERY_VIEW_SPREAD;
        const en = this.enemies;
        // 화면 안 활성 적을 저수조 샘플링으로 최대 count개 선택 — 남는 발수는 화면 곳곳에 흩어 배치
        const picked: number[] = [];
        let seen = 0;
        for (let i = 0; i < en.cap; i++) {
          if (en.active[i] === 0) continue;
          if (Math.abs(en.x[i] - this.px) > halfW || Math.abs(en.y[i] - this.py) > halfH) continue;
          seen++;
          if (picked.length < count) picked.push(i);
          else {
            const r = (this.nextRand() * seen) | 0;
            if (r < count) picked[r] = i;
          }
        }
        const scatter = def.scatterPx ?? 0;
        const radius = def.radius ?? 120;
        const damage = def.damage ?? 0;
        const knockback = def.knockback ?? 0;
        const fallSec = Math.max(0.05, def.fallSec ?? ARTILLERY_FALL_SEC);
        for (let n = 0; n < count; n++) {
          let tx: number; let ty: number;
          if (n < picked.length) {
            const e = picked[n];
            tx = en.x[e] + (this.nextRand() * 2 - 1) * scatter;
            ty = en.y[e] + (this.nextRand() * 2 - 1) * scatter;
          } else {
            tx = this.px + (this.nextRand() * 2 - 1) * halfW;
            ty = this.py + (this.nextRand() * 2 - 1) * halfH;
          }
          this.spawnSkillShell(tx, ty, radius, damage, knockback, fallSec);
        }
        break;
      }
      case 'inkWave': {
        const reach = def.radius ?? 480;
        const half = def.halfAngleRad ?? 0.6;
        const angle = this.skillAimAngle(reach);
        this.coneDamage(this.px, this.py, angle, reach, half, def.damage ?? 0, def.knockback ?? 0,
          def.slowFactor ?? 0, def.slowSec ?? 0);
        // 먹물 파도 연출: 부채꼴 방향을 따라 작은 잉크 물결 3개를 겹치지 않게 이어 그린다
        for (let k = 0; k < 3; k++) {
          const d = reach * (0.3 + k * 0.25);
          this.effects.spawn(EFFECT_INK, this.px + Math.cos(angle) * d, this.py + Math.sin(angle) * d,
            reach * 0.16, 0.34 + k * 0.04, true, this.nextRand());
        }
        const pc = this.cfg.particle;
        for (let k = 0; k < 14; k++) {
          const a = angle + (this.nextRand() * 2 - 1) * half;
          const d = reach * (0.1 + this.nextRand() * 0.5);
          const sp = pc.speedSpread * (0.2 + this.nextRand() * 0.4);
          this.particles.spawn(this.px + Math.cos(a) * d, this.py + Math.sin(a) * d,
            Math.cos(a) * sp, Math.sin(a) * sp,
            pc.lifeMinSec + this.nextRand() * (pc.lifeMaxSec - pc.lifeMinSec),
            (this.nextRand() * this.cfg.colors.particles.length) | 0);
        }
        break;
      }
      case 'inkMaelstrom': {
        this.skillAuraKind = SKILL_AURA_INK;
        this.skillAuraSec = def.durationSec ?? 4;
        this.skillAuraTickCd = 0.08;
        this.skillAuraSpin = 0;
        // 중심(플레이어)을 가리지 않도록 테두리를 따라 잉크 회오리 조각 3개를 배치한다
        const r0 = def.radius ?? 200;
        for (let k = 0; k < 3; k++) {
          const a = (k / 3) * Math.PI * 2;
          this.effects.spawn(EFFECT_INK, this.px + Math.cos(a) * r0 * 0.72, this.py + Math.sin(a) * r0 * 0.72,
            r0 * 0.42, 0.55, true, k / 3);
        }
        break;
      }
      case 'pierceShot': {
        const reach = def.range ?? 1200;
        const angle = this.skillAimAngle(reach);
        const ex = this.px + Math.cos(angle) * reach;
        const ey = this.py + Math.sin(angle) * reach;
        this.addBeam(this.px, this.py, ex, ey, 0, true);
        this.damageSegment(this.px, this.py, ex, ey, def.radius ?? 24, def.damage ?? 0,
          def.knockback ?? 0, 0, 0, -1);
        const pc = this.cfg.particle;
        for (let k = 0; k < 6; k++) {
          const a = angle + (this.nextRand() * 2 - 1) * 0.35;
          const sp = pc.speedSpread * (0.3 + this.nextRand() * 0.4);
          this.particles.spawn(this.px, this.py, Math.cos(a) * sp, Math.sin(a) * sp,
            pc.lifeMinSec + this.nextRand() * (pc.lifeMaxSec - pc.lifeMinSec),
            (this.nextRand() * this.cfg.colors.particles.length) | 0);
        }
        break;
      }
      case 'rapidFire': {
        this.skillRapidSec = def.durationSec ?? 4;
        this.skillRapidCd = 0.04;
        break;
      }
      case 'steamBurst': {
        const r = def.radius ?? 240;
        this.effects.spawn(EFFECT_STEAM, this.px, this.py, r, 0.5, false, Math.random());
        this.aoeDamage(this.px, this.py, r, def.damage ?? 0, def.knockback ?? 0,
          def.slowFactor ?? 0, def.slowSec ?? 0, -1);
        this.squashNearbyEnemies(r, 0.12);
        break;
      }
      case 'steamBlast': {
        const r = def.radius ?? 480;
        this.effects.spawn(EFFECT_STEAM, this.px, this.py, r, 0.65, true, Math.random());
        this.effects.spawn(EFFECT_STAMP, this.px, this.py, r * 0.9, 0.4, true, Math.random());
        this.aoeDamage(this.px, this.py, r, def.damage ?? 0, def.knockback ?? 0, 0, 0, -1);
        this.squashNearbyEnemies(r, 0.2);
        this.startShake(6.5, 0.24);
        break;
      }
      case 'afterimageSlash': {
        const r = def.radius ?? 240;
        this.effects.spawn(EFFECT_BLADE, this.px, this.py, r, 0.36, true, Math.random());
        this.aoeDamage(this.px, this.py, r, def.damage ?? 0, def.knockback ?? 0, 0, 0, -1);
        this.squashNearbyEnemies(r, 0.14);
        break;
      }
      case 'endlessAfterimage': {
        this.skillAuraKind = SKILL_AURA_AFTERIMAGE;
        this.skillAuraSec = def.durationSec ?? 4;
        this.skillAuraTickCd = 0.05;
        this.skillAuraSpin = this.skillAimAngle(def.radius ?? 250);
        break;
      }
      case 'droneSummon': {
        this.skillDroneSec = def.durationSec ?? 5;
        this.skillDroneCd = 0.05;
        this.skillDroneAngle = 0;
        break;
      }
      case 'overclock': {
        this.skillOverclockSec = def.durationSec ?? 6;
        this.skillOverclockCdMul = def.cooldownMul ?? 1;
        this.recomputeStats();
        const bonus = def.feverBonusSec ?? 0;
        if (this.feverActiveSec > 0) {
          this.feverActiveSec += bonus;
        } else {
          this.startFever(); // 피버 강화: 즉시 피버 발동
          if (bonus > 0) this.feverActiveSec += bonus;
          this.recomputeStats();
        }
        break;
      }
      default: break;
    }

    // 공통 발동 연출 — startShake·squashPlayer·triggerPunchZoom·triggerHitstop 모두
    // 화면 흔들림 설정·타격 연출 OFF·prefers-reduced-motion 을 각자 존중한다.
    this.audio.playTone(isUlt ? 660 : 520, isUlt ? 0.22 : 0.14, isUlt ? 0.06 : 0.045, 'triangle');
    this.startShake(isUlt ? 5.5 : 2.6, isUlt ? 0.22 : 0.12);
    this.squashPlayer(isUlt ? 0.18 : 0.1);
    if (isUlt) { this.triggerPunchZoom(); this.triggerHitstop(0.05); }
    this.updateSkillHud(true);
  }

  /**
   * 고정 스텝: 스킬 쿨타임·지속형 오라(먹물 소용돌이·무한 잔상)·연속 사격·드론 소환·오버클럭.
   * 적 그리드가 이번 프레임 위치로 갱신된 뒤(updateDashInks 옆) 호출된다.
   */
  private updateSkills(dt: number): void {
    if (this.skillNormalCd > 0) this.skillNormalCd = Math.max(0, this.skillNormalCd - dt);
    if (this.skillUltCd > 0) this.skillUltCd = Math.max(0, this.skillUltCd - dt);
    const set = this.skillSet;
    if (!set) return;
    const ult = set.ultimate;
    const normal = set.normal;

    if (this.skillAuraSec > 0) {
      this.skillAuraSec = Math.max(0, this.skillAuraSec - dt);
      this.skillAuraTickCd -= dt;
      const tickSec = Math.max(0.05, ult.tickSec ?? 0.4);
      let guard = 0;
      while (this.skillAuraTickCd <= 0 && guard < 3) {
        this.skillAuraTickCd += tickSec;
        guard++;
        if (this.skillAuraKind === SKILL_AURA_INK) {
          const r = ult.radius ?? 200;
          this.aoeDamage(this.px, this.py, r, ult.damage ?? 0, ult.knockback ?? 0,
            ult.slowFactor ?? 0, ult.slowSec ?? 0, -1);
          // 회오리 조각 3개가 돌면서 테두리를 채운다 (플레이어는 가운데 비어 있음)
          this.skillAuraSpin += 0.9;
          for (let k = 0; k < 3; k++) {
            const a = this.skillAuraSpin + (k / 3) * Math.PI * 2;
            this.effects.spawn(EFFECT_INK, this.px + Math.cos(a) * r * 0.72, this.py + Math.sin(a) * r * 0.72,
              r * 0.42, Math.min(0.55, tickSec + 0.1), true, (this.gameTime * 0.31 + k * 0.21) % 1);
          }
        } else if (this.skillAuraKind === SKILL_AURA_AFTERIMAGE) {
          const count = Math.max(1, Math.floor(ult.count ?? 3));
          const r = ult.radius ?? 240;
          this.skillAuraSpin += 0.85;
          for (let k = 0; k < count; k++) {
            const a = this.skillAuraSpin + (k / count) * Math.PI * 2;
            this.executeSlashArc(this.px, this.py, a, r, 0.9, ult.damage ?? 0, ult.knockback ?? 0, -1, true);
          }
        }
      }
      if (this.skillAuraSec <= 0) { this.skillAuraKind = SKILL_AURA_NONE; this.skillAuraTickCd = 0; }
    }

    if (this.skillRapidSec > 0) {
      this.skillRapidSec = Math.max(0, this.skillRapidSec - dt);
      this.skillRapidCd -= dt;
      const tickSec = Math.max(0.04, ult.tickSec ?? 0.16);
      const reach = ult.range ?? 1200;
      let guard = 0;
      while (this.skillRapidCd <= 0 && guard < 3) {
        this.skillRapidCd += tickSec;
        guard++;
        const angle = this.skillAimAngle(reach);
        const ex = this.px + Math.cos(angle) * reach;
        const ey = this.py + Math.sin(angle) * reach;
        this.addBeam(this.px, this.py, ex, ey, 0, true);
        this.damageSegment(this.px, this.py, ex, ey, ult.radius ?? 22, ult.damage ?? 0,
          ult.knockback ?? 0, 0, 0, -1);
      }
      if (this.skillRapidSec <= 0) this.skillRapidCd = 0;
    }

    if (this.skillDroneSec > 0) {
      this.skillDroneSec = Math.max(0, this.skillDroneSec - dt);
      this.skillDroneCd -= dt;
      const tickSec = Math.max(0.05, normal.tickSec ?? 0.35);
      let guard = 0;
      while (this.skillDroneCd <= 0 && guard < 2) {
        this.skillDroneCd += tickSec;
        guard++;
        this.skillDroneAngle += 1.1;
        const n = Math.max(1, Math.floor(normal.count ?? 2));
        for (let k = 0; k < n; k++) {
          const oa = this.skillDroneAngle + (k / n) * Math.PI * 2;
          const ux = this.px + Math.cos(oa) * SUMMON_ORBIT_RADIUS_PX;
          const uy = this.py + Math.sin(oa) * SUMMON_ORBIT_RADIUS_PX;
          const target = this.nearestEnemy(ux, uy, normal.range ?? 1100);
          if (target === -1) continue;
          const isEnemy = target >= 0;
          const tx = isEnemy ? this.enemies.x[target] : this.destructibles.x[-target - DESTRUCT_TARGET_OFFSET];
          const ty = isEnemy ? this.enemies.y[target] : this.destructibles.y[-target - DESTRUCT_TARGET_OFFSET];
          const a = Math.atan2(ty - uy, tx - ux);
          const spd = normal.projectileSpeed ?? 600;
          const id = this.projectiles.spawn(ux, uy, Math.cos(a) * spd, Math.sin(a) * spd, 8, 2.2);
          if (id < 0) continue;
          const pr = this.projectiles;
          pr.weaponIdx[id] = SKILL_PROJ_DRONE;
          pr.evolved[id] = 1;
          pr.damage[id] = normal.damage ?? 0;
          pr.pierce[id] = 0;
          pr.blastRadius[id] = 0;
          pr.knockback[id] = normal.knockback ?? 0;
          pr.homing[id] = 1;
          if (isEnemy) { pr.targetId[id] = target; pr.targetGen[id] = this.enemies.generation[target]; }
          else { pr.targetId[id] = -1; pr.targetGen[id] = -1; }
          pr.hostile[id] = 0;
        }
      }
      if (this.skillDroneSec <= 0) this.skillDroneCd = 0;
    }

    if (this.skillOverclockSec > 0) {
      this.skillOverclockSec = Math.max(0, this.skillOverclockSec - dt);
      if (this.skillOverclockSec <= 0) {
        this.skillOverclockSec = 0;
        this.skillOverclockCdMul = 1;
        this.recomputeStats();
      }
    }
  }

  /** 스킬 버튼 1개의 준비/쿨타임 링·남은 초·aria-label을 갱신 (슬롯 0=일반 · 1=궁극기) */
  private updateSkillButtonHud(slot: 0 | 1, def: CharacterSkillDef | null, cd: number,
    visible: boolean, force: boolean): void {
    const btn = this.hudEl(slot === 0 ? 'btn-skill-normal' : 'btn-skill-ult') as HTMLButtonElement | null;
    if (!btn) return;
    const ready = cd <= 0;
    const effCd = def ? def.cooldownSec : 1;
    const remain = Math.max(0, cd);
    const ratio = ready ? 1 : Math.max(0, Math.min(1, 1 - remain / effCd));
    const key = (visible ? 100000 : 0) + (ready ? 10000 : 0) +
      Math.round(remain * 10) * 100 + Math.round(ratio * 40) + Math.round(effCd);
    if (!force && key === (slot === 0 ? this.skillNormalHudKey : this.skillUltHudKey)) return;
    if (slot === 0) this.skillNormalHudKey = key; else this.skillUltHudKey = key;
    const label = ready ? '준비 완료' : remain.toFixed(1) + '초 후';
    const prefix = slot === 0 ? '일반 스킬' : '궁극기';
    const keyName = slot === 0 ? 'Q' : 'E';
    const name = def ? def.name : '';
    btn.classList.toggle('is-ready', ready);
    btn.classList.toggle('hidden', !visible);
    btn.setAttribute('aria-label', prefix + (name ? ' ' + name : '') + ' · ' + label + ' (' + keyName + ' 키)');
    btn.title = prefix + ' · ' + name + ' (' + keyName + ' 키) — ' + label + (def && def.desc ? ' · ' + def.desc : '');
    const ring = this.hudEl(slot === 0 ? 'btn-skill-normal-ring' : 'btn-skill-ult-ring');
    if (ring) ring.style.strokeDashoffset = (SKILL_RING_LENGTH * (1 - ratio)).toFixed(2);
    const sec = this.hudEl(slot === 0 ? 'btn-skill-normal-sec' : 'btn-skill-ult-sec');
    if (sec) sec.textContent = ready ? '' : remain.toFixed(1);
  }

  /**
   * 스킬 버튼 HUD — 대시 버튼과 같은 규칙(진행 중에만 표시, PC·터치 공통).
   * 렌더마다 불리므로 캐시 키로 DOM 갱신을 줄인다.
   */
  private updateSkillHud(force = false): void {
    const set = this.skillSet;
    const visible = this.started && !this.over && !this.paused;
    this.updateSkillButtonHud(0, set ? set.normal : null, this.skillNormalCd, visible, force);
    this.updateSkillButtonHud(1, set ? set.ultimate : null, this.skillUltCd, visible, force);
  }

  /* ---------------- 필드 드롭 아이템 4종 ---------------- */

  /**
   * 처치 시 확률 판정 후 4종(대형 자석 우표·회복 소포·황금 모래시계·특급 소인 폭탄) 중
   * 하나를 가중 추첨해 고정 풀에 배치한다. tier: 0=일반 1=엘리트 2=보스.
   */
  private tryDropFieldItem(x: number, y: number, tier: 0 | 1 | 2): void {
    const fi = this.cfg.game.fieldItems;
    const chance = tier === 2 ? fi.bossDropChance
      : tier === 1 ? fi.eliteDropChance : fi.normalDropChance;
    this.tryDropFieldItemChance(x, y, chance);
  }

  /** 확률을 직접 받는 필드 드롭 공통 경로 — 파괴 오브젝트의 종류별 드롭 확률도 여기로 들어온다 */
  private tryDropFieldItemChance(x: number, y: number, chance: number): void {
    const fi = this.cfg.game.fieldItems;
    // 신규 노드 「행운의 우표」: 필드 드롭 확률 가산 (PR #121)
    if (chance > 0) chance *= 1 + this.metaBonus('lucky_stamp');
    if (chance <= 0 || this.nextRand() >= chance) return;
    const w = fi.weights;
    const total = w.magnet + w.heal + w.hourglass + w.bomb;
    if (total <= 0) return;
    let roll = this.nextRand() * total;
    let kind = FIELD_ITEM_BOMB;
    if (roll < w.magnet) kind = FIELD_ITEM_MAGNET;
    else if ((roll -= w.magnet) < w.heal) kind = FIELD_ITEM_HEAL;
    else if ((roll -= w.heal) < w.hourglass) kind = FIELD_ITEM_HOURGLASS;
    this.fieldItems.spawn(x, y, kind, Math.random() * Math.PI * 2);
  }

  /** ?debug=1 아이템 소환: 플레이어 주변 4방향(위·오른쪽·아래·왼쪽)에 4종을 하나씩 배치 */
  private spawnFieldItemRing(): void {
    const r = this.cfg.game.fieldItems.debugSpawnRadius;
    this.fieldItems.spawn(this.px, this.py - r, FIELD_ITEM_MAGNET, Math.random() * Math.PI * 2);
    this.fieldItems.spawn(this.px + r, this.py, FIELD_ITEM_HEAL, Math.random() * Math.PI * 2);
    this.fieldItems.spawn(this.px, this.py + r, FIELD_ITEM_HOURGLASS, Math.random() * Math.PI * 2);
    this.fieldItems.spawn(this.px - r, this.py, FIELD_ITEM_BOMB, Math.random() * Math.PI * 2);
  }

  /** 아이템 획득 효과 적용 (획득 즉시) */
  private applyFieldItem(kind: number): void {
    const fi = this.cfg.game.fieldItems;
    // 배달 일지: 필드 아이템 획득 누적 (시공간 수집가 업적 즉시 판정)
    this.journalRun.fieldItems++;
    this.grantAchievements();
    // 신규 노드 「알뜰 우표」: 필드 아이템 지속·회복 효과 가산 (PR #121)
    const thrifty = 1 + this.metaBonus('thrifty_stamp');
    if (kind === FIELD_ITEM_MAGNET) {
      // 맵 전체의 모든 활성 경험치 우표를 강하게 끌어와 흡수하는 전역 자석 모드
      this.magnetAllSec = Math.max(this.magnetAllSec, fi.magnetAllSec * thrifty);
      this.audio.playTone(fi.magnetToneHz, fi.pickupToneSec, fi.pickupToneGain, 'triangle');
    } else if (kind === FIELD_ITEM_HEAL) {
      // 신규 노드 「비상식량」: 회복 소포 회복량 가산 (PR #121)
      const heal = Math.max(fi.healAmount, this.maxHp * fi.healRatio)
        * (1 + this.metaBonus('emergency_ration')) * thrifty;
      const before = this.hp;
      this.hp = Math.min(this.maxHp, this.hp + heal);
      const actual = Math.round(this.hp - before);
      this.audio.playTone(fi.healToneHz, fi.pickupToneSec, fi.pickupToneGain, 'sine');
      this.hudCache = ''; this.updateHud(true);
    } else if (kind === FIELD_ITEM_HOURGLASS) {
      this.timeStopSec = Math.max(this.timeStopSec, fi.timeStopSec * thrifty);
      this.audio.playTone(fi.hourglassToneHz, fi.pickupToneSec, fi.pickupToneGain, 'triangle');
    } else if (kind === FIELD_ITEM_BOMB) {
      this.applyFieldBomb();
    }
  }

  /**
   * 특급 소인 폭탄: 현재 시야 안의 일반 적은 즉시 처치(처치 수·경험치 우표 정상 반영),
   * 엘리트·보스는 고정 큰 피해. 화면 플래시·큰 소인·파티클·약한 화면 흔들림.
   */
  private applyFieldBomb(): void {
    const fi = this.cfg.game.fieldItems;
    const lw = this.vp.logicalW;
    const lh = this.vp.logicalH;
    const camX = Math.round(this.px - lw * 0.5);
    const camY = Math.round(this.py - lh * 0.5);
    const margin = fi.bombViewMarginPx;
    const x0 = camX - margin; const x1 = camX + lw + margin;
    const y0 = camY - margin; const y1 = camY + lh + margin;
    const en = this.enemies;
    for (let i = 0; i < en.cap; i++) {
      if (en.active[i] === 0) continue;
      if (en.x[i] < x0 || en.x[i] > x1 || en.y[i] < y0 || en.y[i] > y1) continue;
      const heavy = en.elite[i] === 1 || en.boss[i] >= 0;
      // 일반 적은 즉시 처치(현재 체력+1 고정 피해), 엘리트·보스는 고정 큰 피해
      const dmg = heavy ? fi.bombDamage : en.hp[i] + 1;
      this.damageEnemy(i, dmg, 0, 0, false, -1, true);
    }
    // 시야 안의 파괴 오브젝트도 고정 큰 피해 (처치 수·경험치·피버 무관)
    const dsBomb = this.destructibles;
    for (let i = 0; i < dsBomb.cap; i++) {
      if (dsBomb.active[i] === 0) continue;
      if (dsBomb.x[i] < x0 || dsBomb.x[i] > x1 || dsBomb.y[i] < y0 || dsBomb.y[i] > y1) continue;
      this.damageDestructible(i, fi.bombDamage, -1, false, true);
    }
    this.bombFlashTtl = fi.bombFlashSec;
    this.startShake(fi.bombShakeAmp, fi.bombShakeSec);
    // PR #122: 폭탄 폭발 — 찰나 히트스톱 + 플레이어 스쿼시
    this.triggerHitstop(JUICE_HITSTOP_BOMB_SEC);
    this.squashPlayer(0.18);
    // 화면을 덮는 큰 소인 충격파 (시각 효과만) + 시야 곳곳 파티클
    this.effects.spawn(EFFECT_STAMP, this.px, this.py, Math.max(lw, lh) * 0.56, 0.46, true, Math.random());
    const pc = this.cfg.particle;
    for (let k = 0; k < fi.bombParticleCount; k++) {
      const px = x0 + this.nextRand() * (x1 - x0);
      const py = y0 + this.nextRand() * (y1 - y0);
      this.particles.spawn(px, py,
        (this.nextRand() - 0.5) * pc.speedSpread * 2,
        (this.nextRand() - 0.5) * pc.speedSpread * 2,
        pc.lifeMinSec + this.nextRand() * (pc.lifeMaxSec - pc.lifeMinSec),
        (this.nextRand() * this.cfg.colors.particles.length) | 0);
    }
    this.audio.playTone(fi.bombToneHz, fi.pickupToneSec * 1.6, fi.pickupToneGain * 1.4, 'sawtooth');
    this.hudCache = ''; this.updateHud(true);
  }

  /* ---------------- 맵 파괴 오브젝트 (낡은 우체통·방치된 소포) ---------------- */

  /**
   * 진행 중 스폰 타이머·회수 판정. 일시정지·팝업 중에는 고정 스텝 자체가 멈추므로
   * 타이머도 멈추고, 황금 모래시계(시간 정지) 중에도 적 스폰과 같이 멈춘다.
   * 플레이어가 despawnDistPx 이상 멀어지면 풀로 회수한다.
   */
  private updateDestructibles(dt: number, timeFrozen: boolean): void {
    const dc = this.cfg.game.destructibles;
    const ds = this.destructibles;
    const despawnSq = dc.despawnDistPx * dc.despawnDistPx;
    for (let i = 0; i < ds.cap; i++) {
      if (ds.active[i] === 0) continue;
      if (ds.hitFlash[i] > 0) ds.hitFlash[i] = Math.max(0, ds.hitFlash[i] - dt);
      const dx = ds.x[i] - this.px;
      const dy = ds.y[i] - this.py;
      if (dx * dx + dy * dy >= despawnSq) ds.release(i);
    }
    if (timeFrozen) return;
    this.destructSpawnTimer -= dt;
    if (this.destructSpawnTimer > 0) return;
    this.destructSpawnTimer += dc.spawnIntervalSec;
    if (this.destructSpawnTimer <= 0) this.destructSpawnTimer = dc.spawnIntervalSec;
    if (ds.count >= dc.maxAlive) return;
    this.trySpawnDestructible();
  }

  /** 플레이어 기준 minDistPx~maxDistPx 원형 범위의 빈 자리에 한 개 배치 (기존 오브젝트와 minGapPx 이상) */
  private trySpawnDestructible(): void {
    const dc = this.cfg.game.destructibles;
    const ds = this.destructibles;
    if (ds.count >= dc.maxAlive) return;
    for (let attempt = 0; attempt < 12; attempt++) {
      const angle = this.nextRand() * Math.PI * 2;
      const dist = dc.minDistPx + this.nextRand() * Math.max(0, dc.maxDistPx - dc.minDistPx);
      const x = this.px + Math.cos(angle) * dist;
      const y = this.py + Math.sin(angle) * dist;
      if (!this.isDestructibleSpotFree(x, y)) continue;
      this.spawnDestructibleAt(this.rollDestructibleKind(), x, y);
      return;
    }
  }

  /** 종류 가중치(engine.json kinds[].weight) 누적 추첨 — 2종 동률 가중치면 반반 */
  private rollDestructibleKind(): number {
    const kinds = this.cfg.game.destructibles.kinds;
    let total = 0;
    for (let i = 0; i < kinds.length; i++) total += kinds[i].weight;
    let roll = this.nextRand() * total;
    for (let i = 0; i < kinds.length; i++) {
      roll -= kinds[i].weight;
      if (roll < 0) return i;
    }
    return kinds.length - 1;
  }

  /** 기존 오브젝트(파괴물·필드 아이템·소포 상자·배달 우체통)와 minGapPx 이상 떨어졌는지 */
  private isDestructibleSpotFree(x: number, y: number): boolean {
    const gap = this.cfg.game.destructibles.minGapPx;
    const gapSq = gap * gap;
    const ds = this.destructibles;
    for (let i = 0; i < ds.cap; i++) {
      if (ds.active[i] === 0) continue;
      const dx = ds.x[i] - x; const dy = ds.y[i] - y;
      if (dx * dx + dy * dy < gapSq) return false;
    }
    const fit = this.fieldItems;
    for (let i = 0; i < fit.cap; i++) {
      if (fit.active[i] === 0) continue;
      const dx = fit.x[i] - x; const dy = fit.y[i] - y;
      if (dx * dx + dy * dy < gapSq) return false;
    }
    for (let i = 0; i < this.chestActive.length; i++) {
      if (this.chestActive[i] === 0) continue;
      const dx = this.chestX[i] - x; const dy = this.chestY[i] - y;
      if (dx * dx + dy * dy < gapSq) return false;
    }
    if (this.deliveryActive) {
      const dx = this.deliveryX - x; const dy = this.deliveryY - y;
      if (dx * dx + dy * dy < gapSq) return false;
    }
    // 수취인 지정 소포(바닥에 놓였거나 운반 중인 수취인)와도 겹치지 않게 한다
    if (this.parcelActive) {
      const dx = this.parcelX - x; const dy = this.parcelY - y;
      if (dx * dx + dy * dy < gapSq) return false;
    }
    if (this.parcelCarried) {
      const dx = this.parcelRecipientX - x; const dy = this.parcelRecipientY - y;
      if (dx * dx + dy * dy < gapSq) return false;
    }
    return true;
  }

  /** 파괴 오브젝트를 지정 좌표에 배치 (종류 인덱스는 engine.json kinds 순서) */
  private spawnDestructibleAt(kindIdx: number, x: number, y: number): number {
    const kinds = this.cfg.game.destructibles.kinds;
    if (kindIdx < 0 || kindIdx >= kinds.length) return -1;
    const kd = kinds[kindIdx];
    return this.destructibles.spawn(x, y, kindIdx, kd.hp, kd.radius);
  }

  /**
   * 파괴 오브젝트 피해. 적 피해(damageEnemy)와 달리 처치 수·경험치 우표·피버 게이지·소포 상자·
   * 배달 일지 처치 수·보스 판정에 전혀 관여하지 않는다. HP 0이면 파괴해 보상을 지급한다.
   */
  private damageDestructible(id: number, rawDamage: number, weaponIdx: number,
    forceCrit = false, flat = false): void {
    const ds = this.destructibles;
    if (ds.active[id] === 0) return;
    const dc = this.cfg.game.destructibles;
    const isCrit = !flat && (forceCrit || this.nextRand() < this.critChance);
    // 전설 「황금 소인」 — 파괴 오브젝트에도 적과 같은 규칙(치명타 뒤 20% 확률·피해 2배)을 적용한다
    const isGolden = isCrit && this.save.upgradeLevel(LEGEND_GOLDEN_ID) > 0
      && this.nextRand() < GOLDEN_STAMP_CHANCE;
    const dmg = flat ? rawDamage
      : rawDamage * this.dmgMul * (isCrit ? this.critMul : 1) * (isGolden ? GOLDEN_STAMP_MULT : 1);
    // 파괴물 피해는 무기 딜량 리포트에 넣지 않는다 (적 대상 DPS만 집계)
    void weaponIdx;
    ds.hp[id] -= dmg;
    ds.hitFlash[id] = dc.hitFlashSec;
    this.dmgNums.spawn(ds.x[id], ds.y[id] + this.cfg.projectile.damageNumberOffsetY,
      Math.max(1, Math.round(dmg)), isCrit, isGolden);
    const ptCfg = this.cfg.particle;
    for (let k = 0; k < this.cfg.game.tuning.hitParticleCount; k++) {
      this.particles.spawn(ds.x[id], ds.y[id],
        (this.nextRand() - 0.5) * ptCfg.speedSpread,
        (this.nextRand() - 0.5) * ptCfg.speedSpread,
        ptCfg.lifeMinSec + this.nextRand() * (ptCfg.lifeMaxSec - ptCfg.lifeMinSec),
        (this.nextRand() * this.cfg.colors.particles.length) | 0);
    }
    if (ds.hp[id] <= 0) this.destroyDestructible(id);
  }

  /**
   * 파괴 보상: 기념 우표(종류별 0~1개, 판당 상한 rewardStampCapPerRun) ·
   * 체력 회복(최대 한도) · 확률적 필드 아이템 1종 · 파편·효과음·토스트.
   * 메타 재화가 판 수입을 지배하지 않도록 상한을 넘으면 우표 없이 나머지 보상만 준다.
   */
  private destroyDestructible(id: number): void {
    const ds = this.destructibles;
    const dc = this.cfg.game.destructibles;
    const kindIdx = ds.kind[id];
    const kd = dc.kinds[kindIdx];
    if (!kd) { ds.release(id); return; }
    const x = ds.x[id]; const y = ds.y[id];
    ds.release(id);
    const stampRoom = Math.max(0,
      dc.rewardStampCapPerRun - this.destructStampsThisRun);
    const grantedStamps = this.addRunStamps(Math.min(kd.rewardStamps, stampRoom));
    this.destructStampsThisRun += grantedStamps;
    let healed = 0;
    if (kd.rewardHeal > 0 && this.hp > 0) {
      const before = this.hp;
      this.hp = Math.min(this.maxHp, this.hp + kd.rewardHeal);
      healed = Math.round(this.hp - before);
    }
    // 기존 필드 드롭 아이템 경로·풀 재사용 (확률은 종류별 fieldDropChance)
    this.tryDropFieldItemChance(x, y, kd.fieldDropChance);
    const ptCfg = this.cfg.particle;
    for (let k = 0; k < dc.destroyParticleCount; k++) {
      this.particles.spawn(x, y,
        (this.nextRand() - 0.5) * ptCfg.speedSpread * 1.6,
        (this.nextRand() - 0.5) * ptCfg.speedSpread * 1.6,
        ptCfg.lifeMinSec + this.nextRand() * (ptCfg.lifeMaxSec - ptCfg.lifeMinSec),
        (this.nextRand() * this.cfg.colors.particles.length) | 0);
    }
    this.audio.playTone(dc.destroyToneHz, dc.destroyToneSec, dc.destroyToneGain, 'triangle');
    this.hudCache = ''; this.updateHud(true);
  }

  /** 시간 정지 테두리·배너 DOM 동기화 (렌더마다 호출, 텍스트는 바뀔 때만 갱신) */
  private updateTimeStopUi(): void {
    const el = document.getElementById('time-stop-overlay');
    const secEl = document.getElementById('time-stop-sec');
    if (!el || !secEl) return;
    const active = this.started && !this.over && !this.paused && this.timeStopSec > 0;
    if (!active) {
      if (this.timeStopUiText !== '') {
        el.classList.add('hidden');
        this.timeStopUiText = '';
      }
      return;
    }
    const text = this.timeStopSec.toFixed(1) + 's';
    if (text !== this.timeStopUiText || this.timeStopBannerTopDirty) {
      if (this.timeStopUiText === '' || this.timeStopBannerTopDirty) {
        // 표시 직후·리사이즈 뒤 상단 HUD의 실제 하단 아래로 배너를 내려 겹치지 않게 한다
        const banner = document.getElementById('time-stop-banner');
        const hud = document.getElementById('game-hud');
        if (banner && hud) {
          banner.style.top = Math.max(108, Math.round(hud.getBoundingClientRect().bottom) + 12) + 'px';
        }
        this.timeStopBannerTopDirty = false;
      }
      this.timeStopUiText = text;
      secEl.textContent = text;
      el.classList.remove('hidden');
    }
  }

  /* ---------------- 연속 처치 피버 (러시 게이지) ---------------- */

  /**
   * 처치 시 게이지 충전 — 피버가 꺼져 있을 때만 쌓이고, 마지막 처치 뒤 decayDelaySec
   * 동안 유지되다가 초당 decayPerSec씩 감소한다. 가득 차면 즉시 특급 피버가 발동한다.
   * tier: 0=일반 1=엘리트 2=보스
   */
  private addFeverCharge(tier: 0 | 1 | 2): void {
    const f = this.cfg.game.fever;
    if (this.feverActiveSec > 0) return; // 발동 중에는 충전하지 않는다 (10초 뒤 0에서 다시 시작)
    // 신규 노드 「피버 메신저」: 게이지 획득량 가산 (PR #121)
    const gain = (tier === 2 ? f.bossGain : tier === 1 ? f.eliteGain : f.killGain)
      * (1 + this.metaBonus('fever_charge'));
    this.feverDecayTimer = f.decayDelaySec;
    this.feverGauge = Math.min(f.maxGauge, this.feverGauge + gain);
    if (this.feverGauge >= f.maxGauge) this.startFever();
  }

  /** 신규 노드 「회복 우표」: 체력 50% 이하일 때 초당 재생 가산 (PR #121) */
  private effectiveRegenPerSec(): number {
    const low = this.hp > 0 && this.hp <= this.maxHp * 0.5 ? this.metaBonus('heal_stamp') : 0;
    return this.regenPerSec + low;
  }

  /** 현재 배달원 규칙(노바 +2초)이 반영된 피버 지속 시간(초) */
  private effectiveFeverDurationSec(): number {
    // 신규 노드 「연장 근무」: 피버 지속 시간 가산 (PR #121)
    return this.cfg.game.fever.durationSec + this.ruleNovaDurBonusSec
      + this.metaBonus('fever_duration');
  }

  /** 특급 피버 발동: 이동·공격 속도는 recomputeStats가, 획득 경험치는 경험치 획득 경로가 배율을 본다. */
  private startFever(): void {
    const f = this.cfg.game.fever;
    const dur = this.effectiveFeverDurationSec();
    this.feverGauge = f.maxGauge;
    this.feverActiveSec = dur;
    this.feverDecayTimer = 0;
    // 배달 일지: 특급 피버 발동 누적 (피버 타임 업적 즉시 판정)
    this.journalRun.fevers++;
    if (this.activeRuleKind === RULE_OVERCLOCK_FEVER) this.ruleNovaFeverCount++;
    this.grantAchievements();
    this.recomputeStats();
    this.startShake(f.shakeAmp, f.shakeSec);
    this.audio.playTone(f.toneHz, f.toneSec, f.toneGain, 'triangle');
    this.audio.setFeverLayer(true);
  }

  /**
   * 고정 스텝: 피버 지속 시간 감소·종료·게이지 감쇠.
   * 일시정지·팝업은 고정 스텝 자체가 멈추므로 호출되지 않고,
   * 황금 모래시계(시간 정지) 중에는 호출부에서 건너뛰어 둘 다 멈춘다.
   */
  private updateFever(dt: number): void {
    const f = this.cfg.game.fever;
    if (this.feverActiveSec > 0) {
      if (this.activeRuleKind === RULE_OVERCLOCK_FEVER) {
        const prev = this.feverActiveSec;
        const next = Math.max(0, prev - dt);
        const b = this.ruleNovaDurBonusSec;
        this.ruleNovaFeverSec += prev - next;
        this.ruleNovaBonusSec += Math.max(0, Math.min(prev, b) - Math.min(next, b));
      }
      this.feverActiveSec -= dt;
      if (this.feverActiveSec <= 0) {
        this.feverActiveSec = 0;
        this.feverGauge = 0; // 지속 시간이 끝나면 게이지를 0으로 초기화하고 다시 충전 가능 상태
        this.feverDecayTimer = 0;
        this.recomputeStats(); // 이동 속도·쿨타임 배율 원복
        this.audio.setFeverLayer(false);
      }
      return;
    }
    if (this.feverGauge <= 0) return;
    if (this.feverDecayTimer > 0) {
      this.feverDecayTimer = Math.max(0, this.feverDecayTimer - dt);
      return;
    }
    this.feverGauge = Math.max(0, this.feverGauge - f.decayPerSec * dt);
  }

  /** 피버 게이지·타이머·HUD 상태 초기화 (런 리셋·종료 공용) */
  private resetFever(): void {
    this.audio.setFeverLayer(false);
    this.feverGauge = 0;
    this.feverActiveSec = 0;
    this.feverDecayTimer = 0;
    this.feverHudKey = -1;
    this.updateFeverHud(true);
  }

  /**
   * 상단 HUD 피버 게이지 — 평소에는 충전률(%), 발동 중에는 남은 시간 카운트다운과
   * 주황-황금 빛남(is-active). 렌더마다 불리므로 캐시 키 비교로 DOM 갱신을 줄인다.
   */
  private updateFeverHud(force = false): void {
    const bar = this.hudEl('fever-bar');
    const fill = this.hudEl('fever-fill');
    const label = this.hudEl('fever-label');
    if (!bar || !fill || !label) return;
    const f = this.cfg.game.fever;
    const active = this.feverActiveSec > 0;
    const pct = active ? 100
      : Math.max(0, Math.min(100, this.feverGauge / f.maxGauge * 100));
    // 매 프레임 문자열을 만들지 않도록 숫자 키로 비교하고, 문구는 바뀔 때만 만든다
    const key = active
      ? 1000000 + Math.round(this.feverActiveSec * 10)
      : Math.round(pct * 10);
    if (!force && key === this.feverHudKey) return;
    this.feverHudKey = key;
    const text = active
      ? t('특급 피버 {sec}s', { sec: this.feverActiveSec.toFixed(1) })
      : t('피버 {pct}%', { pct: Math.round(pct) });
    fill.style.width = pct + '%';
    label.textContent = text;
    bar.classList.toggle('is-active', active);
  }

  /* ---------------- 근무지별 환경 기믹 (engine.json game.stageEnv) ---------------- */

  /**
   * 현재 근무지의 기믹 정의를 읽어 초기 상태로 되돌린다 (resetRun·endRun 공용).
   * 다른 스테이지의 기믹은 읽지 않으므로 현재 스테이지의 기믹만 동작한다.
   */
  private resetStageEnv(): void {
    const def = this.cfg.game.stageEnv[this.stage().id] ?? null;
    this.envDef = def;
    this.envActive = false;
    this.envTimer = def ? def.firstAtSec : Infinity;
    this.envRemainSec = 0;
    this.envDirX = 0; this.envDirY = 0; this.envDirLabel = '';
    this.envEnemySpeedActive = 1;
    this.envSpawnIntervalActive = 1;
    this.envMagnetActive = 1;
    this.envWindPlayerPx = def !== null && def.kind === 'gust' ? def.windPlayerPxPerSec : 0;
    this.envWindProjectilePx = def !== null && def.kind === 'gust' ? def.windProjectilePxPerSec : 0;
    this.envBannerShown = false;
    this.envBannerText = '';
    this.envBannerBelowDelivery = false;
    this.envBannerBelowTimestop = false;
    const banner = document.getElementById('stage-env-banner');
    if (banner) {
      banner.classList.add('hidden');
      banner.classList.remove('is-below-delivery', 'is-below-timestop',
        'env-closingBell', 'env-gust', 'env-sandstorm');
    }
  }

  /**
   * 고정 스텝: 기믹 발동 주기(발동 시작 간격)와 지속 시간.
   * 호출부에서 시간 정지(timeFrozen) 중에는 부르지 않고, 일시정지·레벨업/상자 팝업 중에는
   * 고정 스텝 자체가 멈추므로 타이머도 멈춘다.
   */
  private updateStageEnv(dt: number): void {
    const def = this.envDef;
    if (def === null) return;
    if (this.envActive) {
      this.envRemainSec -= dt;
      // 부동소수 잔차로 한 스텝 늦게 끝나지 않도록 아주 작은 여유를 둔다
      if (this.envRemainSec <= 1e-6) this.endStageEnv();
    }
    this.envTimer -= dt;
    if (this.envTimer <= 1e-6) {
      this.envTimer += def.periodSec;
      if (this.envTimer <= 0) this.envTimer = def.periodSec;
      this.startStageEnv();
    }
  }

  /** 기믹 발동: 지속 시간을 걸고 종류별 효과 배율을 켠다. debug=true면 다음 주기를 지금부터 다시 센다 */
  private startStageEnv(debug = false): void {
    const def = this.envDef;
    if (def === null) return;
    if (debug) this.envTimer = def.periodSec;
    this.envActive = true;
    this.envRemainSec = def.durationSec;
    if (def.kind === 'gust') {
      // 상·하·좌·우 중 무작위 방향 — 발동 순간 고정해 지속 중 흔들리지 않는다
      const dir = (this.nextRand() * 4) | 0;
      if (dir === 0) { this.envDirX = 1; this.envDirY = 0; this.envDirLabel = '→'; }
      else if (dir === 1) { this.envDirX = -1; this.envDirY = 0; this.envDirLabel = '←'; }
      else if (dir === 2) { this.envDirX = 0; this.envDirY = -1; this.envDirLabel = '↑'; }
      else { this.envDirX = 0; this.envDirY = 1; this.envDirLabel = '↓'; }
    } else if (def.kind === 'closingBell') {
      this.envEnemySpeedActive = def.enemySpeedMul;
      this.envSpawnIntervalActive = def.spawnIntervalMul;
    } else {
      this.envEnemySpeedActive = def.enemySpeedMul;
      this.envMagnetActive = def.magnetRadiusMul;
    }
    this.recomputeStats();
    this.audio.playTone(def.startToneHz, def.toneSec, def.toneGain,
      def.kind === 'closingBell' ? 'triangle' : def.kind === 'gust' ? 'sine' : 'sawtooth');
  }

  /** 기믹 종료: 효과 배율을 원복하고 종료음을 낸다 */
  private endStageEnv(): void {
    if (!this.envActive) return;
    const def = this.envDef;
    this.envActive = false;
    this.envRemainSec = 0;
    this.envEnemySpeedActive = 1;
    this.envSpawnIntervalActive = 1;
    this.envMagnetActive = 1;
    this.envDirX = 0; this.envDirY = 0; this.envDirLabel = '';
    this.recomputeStats();
    if (def !== null) this.audio.playTone(def.endToneHz, def.toneSec, def.toneGain, 'sine');
  }

  /** 환경 기믹 배너 DOM 동기화 (렌더마다 호출 — 표시 상태·문구·겹침 위치가 바뀔 때만 갱신) */
  private updateStageEnvBanner(): void {
    const banner = document.getElementById('stage-env-banner');
    const textEl = document.getElementById('stage-env-banner-text');
    if (!banner || !textEl) return;
    const def = this.envDef;
    const active = this.envActive && def !== null && this.started && !this.over && !this.paused;
    if (!active) {
      if (this.envBannerShown) {
        banner.classList.add('hidden');
        this.envBannerShown = false;
      }
      return;
    }
    if (!this.envBannerShown) {
      // 표시 직후 상단 HUD의 실제 하단 아래로 내려 모바일에서도 겹치지 않게 한다
      const hud = document.getElementById('game-hud');
      const hudBottom = hud ? hud.getBoundingClientRect().bottom : 0;
      banner.style.top = Math.max(108, Math.round(hudBottom) + 12) + 'px';
      banner.classList.remove('hidden');
      banner.classList.remove('env-closingBell', 'env-gust', 'env-sandstorm');
      banner.classList.add('env-' + def.kind);
      this.envBannerShown = true;
      this.envBannerText = '';
      this.envBannerBelowDelivery = false;
      this.envBannerBelowTimestop = false;
    }
    const text = def.kind === 'gust' ? def.banner + ' ' + this.envDirLabel : def.banner;
    if (text !== this.envBannerText) {
      this.envBannerText = text;
      textEl.textContent = text;
    }
    // 긴급 배달 배너·시간 정지 배너와 동시에 뜨면 그 아래로 내린다
    const belowDelivery = this.deliveryActive;
    if (belowDelivery !== this.envBannerBelowDelivery) {
      this.envBannerBelowDelivery = belowDelivery;
      banner.classList.toggle('is-below-delivery', belowDelivery);
    }
    const belowTs = this.timeStopSec > 0;
    if (belowTs !== this.envBannerBelowTimestop) {
      this.envBannerBelowTimestop = belowTs;
      banner.classList.toggle('is-below-timestop', belowTs);
    }
  }

  /* ---------------- 긴급 배달 미션 (돌발 목적지 퀘스트) ---------------- */

  /**
   * 미션 주기·남은 시간·배달 완료 판정 — 고정 스텝에서 돈다 (벤치 씬은 GameScene을 쓰지 않아
   * ?bench=1에는 미션이 개입하지 않는다).
   * 황금 모래시계(timeStopSec > 0) 중에는 미션 남은 시간이 줄지 않고 새 미션도 뜨지 않는다.
   * 일시정지·레벨업 팝업 중에는 고정 스텝 자체가 멈추므로 남은 시간도 멈춘다.
   * 배달 판정은 시간 정지 중에도 정상 동작한다 (모래시계로 포위를 뚫고 도착하는 재미).
   */
  private updateDeliveryMission(dt: number, timeFrozen: boolean): void {
    const dm = this.cfg.game.deliveryMission;
    if (!this.deliveryActive) {
      if (!timeFrozen && this.gameTime >= this.deliveryNextAtSec) this.startDeliveryMission();
      return;
    }
    const dx = this.px - this.deliveryX;
    const dy = this.py - this.deliveryY;
    if (dx * dx + dy * dy <= dm.pickupRadius * dm.pickupRadius) {
      this.completeDeliveryMission();
      return;
    }
    if (timeFrozen) return;
    this.deliveryRemainSec -= dt;
    if (this.deliveryRemainSec <= 0) {
      // 제한 시간 초과: 페널티 없이 미션만 취소한다
      this.deliveryRemainSec = 0;
      this.clearDeliveryMission();
      this.deliveryNextAtSec = this.gameTime + dm.intervalSec;
      this.audio.playTone(dm.failToneHz, dm.toneSec * 1.4, dm.toneGain, 'sawtooth');
    }
  }

  /**
   * 미션 발동: 플레이어 기준 spawnMinDist~spawnMaxDist 거리의 임의 방향(화면 밖)에
   * 수취인 우체통을 놓고 40초 카운트다운을 건다.
   */
  private startDeliveryMission(): void {
    const dm = this.cfg.game.deliveryMission;
    const angle = this.nextRand() * Math.PI * 2;
    const dist = dm.spawnMinDist +
      this.nextRand() * Math.max(0, dm.spawnMaxDist - dm.spawnMinDist);
    this.deliveryX = this.px + Math.cos(angle) * dist;
    this.deliveryY = this.py + Math.sin(angle) * dist;
    this.deliveryActive = true;
    this.deliveryRemainSec = dm.durationSec;
    this.deliveryBannerSec = -1;
    this.deliveryBannerTopSet = false;
    this.deliveryBannerWarn = false;
    this.hideDeliveryIndicator();
    this.audio.playTone(dm.spawnToneHz, dm.toneSec, dm.toneGain, 'triangle');
  }

  /**
   * 배달 완료: 전역 자석(맵 전체 경험치 우표 일괄 흡수) + 체력 회복 + 기념 우표.
   * 소인 충격파·파티클·화면 흔들림·효과음은 연출 전용(engine.json 수치).
   */
  private completeDeliveryMission(): void {
    const dm = this.cfg.game.deliveryMission;
    const x = this.deliveryX; const y = this.deliveryY;
    // 배달 일지: 긴급 배달 완료 누적 (특급 배송왕 업적 즉시 판정)
    this.journalRun.deliveries++;
    // 숙련 의뢰: 긴급 배달 완료 횟수 (엘리자베스 — 나 잡아 봐라, 급행 배달)
    this.masteryRun.missionsCleared++;
    this.grantAchievements();
    this.clearDeliveryMission();
    this.deliveryNextAtSec = this.gameTime + dm.intervalSec;
    // 대형 자석 우표와 같은 경로(전역 자석)로 맵 전체 우표를 끌어온다
    this.magnetAllSec = Math.max(this.magnetAllSec, dm.magnetAllSec);
    const before = this.hp;
    this.hp = Math.min(this.maxHp, this.hp + dm.rewardHeal);
    const healed = Math.round(this.hp - before);
    const deliveryGranted = this.addRunStamps(dm.rewardStamps);
    this.hudCache = ''; this.updateHud(true);
    // 소인 충격파 + 파티클 + 약한 화면 흔들림 (렌더 전용)
    this.effects.spawn(EFFECT_STAMP, x, y, dm.pickupRadius * 2.1, 0.42, true, Math.random());
    const pc = this.cfg.particle;
    for (let k = 0; k < dm.completeParticleCount; k++) {
      this.particles.spawn(x, y,
        (this.nextRand() - 0.5) * pc.speedSpread * 2.4,
        (this.nextRand() - 0.5) * pc.speedSpread * 2.4,
        pc.lifeMinSec + this.nextRand() * (pc.lifeMaxSec - pc.lifeMinSec),
        (this.nextRand() * this.cfg.colors.particles.length) | 0);
    }
    this.startShake(dm.completeShakeAmp, dm.completeShakeSec);
    this.audio.playTone(dm.toneHz, dm.toneSec, dm.toneGain, 'triangle');
  }

  /** 미션 상태·배너·방향 표시기 초기화 (완료·시간 초과·런 리셋/종료 공용) */
  private clearDeliveryMission(): void {
    this.deliveryActive = false;
    this.deliveryRemainSec = 0;
    this.deliveryBannerSec = -1;
    this.deliveryBannerWarn = false;
    this.deliveryBannerShifted = false;
    const banner = document.getElementById('delivery-banner');
    if (banner) {
      banner.classList.add('hidden');
      banner.classList.remove('is-warning');
      banner.classList.remove('is-below-timestop');
    }
    this.hideDeliveryIndicator();
  }

  /** 배달 방향 표시기 숨김 (완료·시간 초과·화면 안·리셋 시) */
  private hideDeliveryIndicator(): void {
    if (this.deliveryIndicatorShown) {
      document.getElementById('delivery-indicator')?.classList.add('hidden');
      this.deliveryIndicatorShown = false;
    }
    this.deliveryIndicatorMeters = -1;
  }

  /**
   * 미션 배너 DOM 동기화 (렌더마다 호출). 남은 시간 정수 초·경고 상태가 바뀔 때만 갱신하고,
   * 시간 정지 배너가 함께 뜰 때는 클래스 토글(transform)만으로 그 아래로 내린다.
   */
  private updateDeliveryBanner(): void {
    const banner = document.getElementById('delivery-banner');
    const secEl = document.getElementById('delivery-banner-sec');
    if (!banner || !secEl) return;
    const dm = this.cfg.game.deliveryMission;
    const active = this.deliveryActive && this.started && !this.over && !this.paused;
    if (!active) {
      if (this.deliveryBannerSec !== -1) {
        banner.classList.add('hidden');
        this.deliveryBannerSec = -1;
      }
      return;
    }
    const sec = Math.max(0, Math.ceil(this.deliveryRemainSec));
    if (!this.deliveryBannerTopSet) {
      // 표시 직후·리사이즈 뒤 상단 HUD의 실제 하단 아래로 내려 겹치지 않게 한다
      const hud = document.getElementById('game-hud');
      const hudBottom = hud ? hud.getBoundingClientRect().bottom : 0;
      banner.style.top = Math.max(108, Math.round(hudBottom) + 12) + 'px';
      this.deliveryBannerTopSet = true;
    }
    if (sec !== this.deliveryBannerSec) {
      if (this.deliveryBannerSec === -1) banner.classList.remove('hidden');
      this.deliveryBannerSec = sec;
      secEl.textContent = sec + 's';
    }
    const shift = this.timeStopSec > 0;
    if (shift !== this.deliveryBannerShifted) {
      this.deliveryBannerShifted = shift;
      banner.classList.toggle('is-below-timestop', shift);
    }
    const warn = sec <= dm.warnSec;
    if (warn !== this.deliveryBannerWarn) {
      this.deliveryBannerWarn = warn;
      banner.classList.toggle('is-warning', warn);
    }
  }

  /**
   * 우체통이 화면 밖일 때 화면 가장자리에 방향 화살표 + 「수취인 18m」 표시.
   * 매 프레임 DOM 스타일 변경은 transform만 사용하고, 문자열은 거리 정수 m가 바뀔 때만 갱신한다.
   */
  private updateDeliveryIndicator(baseCamX: number, baseCamY: number, lw: number, lh: number): void {
    if (!this.deliveryActive || !this.started || this.over) {
      this.hideDeliveryIndicator();
      return;
    }
    const dm = this.cfg.game.deliveryMission;
    const bx = this.deliveryX - baseCamX;
    const by = this.deliveryY - baseCamY;
    const margin = dm.indicatorViewMarginPx;
    if (bx >= -margin && bx <= lw + margin && by >= -margin && by <= lh + margin) {
      this.hideDeliveryIndicator();
      return;
    }
    const el = document.getElementById('delivery-indicator');
    const arrow = document.getElementById('delivery-indicator-arrow');
    const label = document.getElementById('delivery-indicator-label');
    if (!el || !arrow || !label) return;

    const dx = this.deliveryX - this.px;
    const dy = this.deliveryY - this.py;
    const dist = Math.sqrt(dx * dx + dy * dy);
    const meters = Math.max(1, Math.round(dist / dm.pxPerM));
    if (!this.deliveryIndicatorShown) {
      // 상단 HUD 아래로 내리고, 보스 방향 표시기가 함께 떠 있으면 그 아래로 한 칸 더 내린다
      const hud = document.getElementById('game-hud');
      const hudBottom = hud ? hud.getBoundingClientRect().bottom : 0;
      this.deliveryIndicatorTopInset =
        Math.max(54, hudBottom + 16) + (this.bossIndicatorShown ? 34 : 0);
      el.classList.remove('hidden');
      this.deliveryIndicatorShown = true;
      this.deliveryIndicatorMeters = meters;
      const text = '수취인 ' + meters + 'm';
      label.textContent = text;
      this.deliveryIndicatorLabelLen = text.length;
      this.deliveryIndicatorHalfW = Math.max(44, el.offsetWidth * 0.5);
      this.deliveryIndicatorHalfH = Math.max(13, el.offsetHeight * 0.5);
    } else {
      if (this.deliveryIndicatorTopDirty) {
        // 운반 칩 등으로 HUD 높이가 바뀐 뒤에는 상단 인셋을 다시 잰다
        const hud = document.getElementById('game-hud');
        const hudBottom = hud ? hud.getBoundingClientRect().bottom : 0;
        this.deliveryIndicatorTopInset =
          Math.max(54, hudBottom + 16) + (this.bossIndicatorShown ? 34 : 0);
      }
      if (meters !== this.deliveryIndicatorMeters) {
        // 거리 정수 m가 바뀔 때만 문자열 갱신. 폭은 글자 수가 바뀔 때만 다시 측정해
        // 동기 레이아웃(offsetWidth)을 거리 변화마다 강제하지 않는다.
        this.deliveryIndicatorMeters = meters;
        const text = '수취인 ' + meters + 'm';
        label.textContent = text;
        if (text.length !== this.deliveryIndicatorLabelLen) {
          this.deliveryIndicatorLabelLen = text.length;
          this.deliveryIndicatorHalfW = Math.max(44, el.offsetWidth * 0.5);
          this.deliveryIndicatorHalfH = Math.max(13, el.offsetHeight * 0.5);
        }
      }
    }
    this.deliveryIndicatorTopDirty = false;

    // CSS 픽셀 기준 가장자리 안쪽 직사각형에 레이캐스트 (보스 표시기와 같은 방식)
    const cssW = this.vp.cssW; const cssH = this.vp.cssH;
    const cx = cssW * 0.5; const cy = cssH * 0.5;
    const hw = this.deliveryIndicatorHalfW; const hh = this.deliveryIndicatorHalfH;
    const left = hw + 8; const right = cssW - hw - 8;
    const top = this.deliveryIndicatorTopInset + hh;
    const bottom = cssH - hh - 10;
    let tx = Infinity; let ty = Infinity;
    if (dx > 0) tx = (right - cx) / dx; else if (dx < 0) tx = (left - cx) / dx;
    if (dy > 0) ty = (bottom - cy) / dy; else if (dy < 0) ty = (top - cy) / dy;
    const t = Math.min(tx, ty);
    let ix = cx + dx * t; let iy = cy + dy * t;
    if (!(ix >= left && ix <= right)) ix = Math.max(left, Math.min(right, ix));
    if (!(iy >= top && iy <= bottom)) iy = Math.max(top, Math.min(bottom, iy));
    const itx = Math.round(ix - hw); const ity = Math.round(iy - hh);
    if (itx !== this.deliveryIndicatorTx || ity !== this.deliveryIndicatorTy) {
      this.deliveryIndicatorTx = itx; this.deliveryIndicatorTy = ity;
      el.style.transform = 'translate3d(' + itx + 'px,' + ity + 'px,0)';
    }
    const angle = Math.round(Math.atan2(dy, dx) * 100) / 100;
    if (angle !== this.deliveryIndicatorAngle) {
      this.deliveryIndicatorAngle = angle;
      arrow.style.transform = 'rotate(' + angle + 'rad)';
    }
  }

  /* ---------------- 수취인 지정 소포 + 미배달 편지 조각 ---------------- */

  /**
   * 수취인 지정 소포 주기·줍기·수취인 도착 판정 — 고정 스텝에서 돈다.
   * 소포는 동시에 1개만 유지한다(바닥에 있거나 운반 중이면 새로 스폰하지 않는다).
   * 등장 타이머는 진행 중(시간 정지 아님)이고 소포가 없을 때만 흐른다.
   * 도착 판정은 시간 정지 중에도 동작한다 (모래시계로 포위를 뚫고 배달하는 재미).
   */
  private updateAddresseeParcel(dt: number, timeFrozen: boolean): void {
    const ap = this.cfg.game.addresseeParcel;
    if (this.parcelCarried) {
      const dx = this.px - this.parcelRecipientX;
      const dy = this.py - this.parcelRecipientY;
      if (dx * dx + dy * dy <= ap.recipientRadius * ap.recipientRadius) {
        this.completeAddresseeDelivery();
        return;
      }
      // 운반 시간 상한 — 수취인이 멀어져도 감속이 무기한 유지되지 않게 자동 반송한다.
      // 시간 정지 중에는 도착 판정만 동작하고 상한 타이머는 멈춘다.
      if (!timeFrozen) {
        this.parcelCarryTimer -= dt;
        if (this.parcelCarryTimer <= 0) this.returnAddresseeParcel();
      }
      return;
    }
    if (this.parcelActive) {
      const dx = this.px - this.parcelX;
      const dy = this.py - this.parcelY;
      const dSq = dx * dx + dy * dy;
      if (dSq >= ap.despawnDistPx * ap.despawnDistPx) {
        // 너무 멀어지면 회수 — 다음 등장은 intervalSec 뒤부터 다시 센다
        this.parcelActive = false;
        this.parcelSpawnTimer = ap.spawnIntervalSec;
        return;
      }
      if (dSq <= ap.pickupRadius * ap.pickupRadius) this.pickupAddresseeParcel();
      return;
    }
    if (timeFrozen) return;
    this.parcelSpawnTimer -= dt;
    if (this.parcelSpawnTimer > 0) return;
    this.spawnAddresseeParcel();
    this.parcelSpawnTimer = ap.spawnIntervalSec;
  }

  /** 플레이어 기준 minDistPx~maxDistPx 원형 범위의 빈 자리에 수취인 지정 소포 1개 배치 */
  private spawnAddresseeParcel(): boolean {
    const ap = this.cfg.game.addresseeParcel;
    for (let attempt = 0; attempt < 16; attempt++) {
      const angle = this.nextRand() * Math.PI * 2;
      const dist = ap.minDistPx + this.nextRand() * Math.max(0, ap.maxDistPx - ap.minDistPx);
      const x = this.px + Math.cos(angle) * dist;
      const y = this.py + Math.sin(angle) * dist;
      if (!this.isAddresseeParcelSpotFree(x, y)) continue;
      this.spawnAddresseeParcelAt(x, y);
      return true;
    }
    return false;
  }

  /** 기존 오브젝트(파괴물·필드 아이템·소포 상자·배달 우체통·수취인)와 minGapPx 이상 떨어졌는지 */
  private isAddresseeParcelSpotFree(x: number, y: number): boolean {
    const gap = this.cfg.game.addresseeParcel.minGapPx;
    const gapSq = gap * gap;
    const ds = this.destructibles;
    for (let i = 0; i < ds.cap; i++) {
      if (ds.active[i] === 0) continue;
      const dx = ds.x[i] - x; const dy = ds.y[i] - y;
      if (dx * dx + dy * dy < gapSq) return false;
    }
    const fit = this.fieldItems;
    for (let i = 0; i < fit.cap; i++) {
      if (fit.active[i] === 0) continue;
      const dx = fit.x[i] - x; const dy = fit.y[i] - y;
      if (dx * dx + dy * dy < gapSq) return false;
    }
    for (let i = 0; i < this.chestActive.length; i++) {
      if (this.chestActive[i] === 0) continue;
      const dx = this.chestX[i] - x; const dy = this.chestY[i] - y;
      if (dx * dx + dy * dy < gapSq) return false;
    }
    if (this.deliveryActive) {
      const dx = this.deliveryX - x; const dy = this.deliveryY - y;
      if (dx * dx + dy * dy < gapSq) return false;
    }
    if (this.parcelCarried) {
      const dx = this.parcelRecipientX - x; const dy = this.parcelRecipientY - y;
      if (dx * dx + dy * dy < gapSq) return false;
    }
    return true;
  }

  /**
   * 이름표 달린 소포를 지정 좌표에 놓는다.
   * 수취인은 다음에 완성할 미배달 편지의 받는 이 — 모든 편지를 완성한 뒤에는 무작위.
   */
  private spawnAddresseeParcelAt(x: number, y: number): number {
    const next = nextIncompleteLetter(this.save.data.letters.completed);
    this.parcelRecipientIdx = next
      ? LETTERS.findIndex((l) => l.id === next.id)
      : (this.nextRand() * LETTERS.length) | 0;
    if (this.parcelRecipientIdx < 0) this.parcelRecipientIdx = 0;
    this.parcelX = x; this.parcelY = y;
    this.parcelActive = true;
    const ap = this.cfg.game.addresseeParcel;
    this.audio.playTone(ap.spawnToneHz, ap.toneSec, ap.toneGain, 'triangle');
    return this.parcelRecipientIdx;
  }

  private parcelRecipientName(): string {
    const def = LETTERS[this.parcelRecipientIdx];
    return def ? def.recipient : '';
  }

  /**
   * 소포 줍기 — 운반 시작. 수취인 위치를 플레이어 기준 400~650px 임의 방향으로 정한다.
   * 이 순간부터 이동 속도가 carrySpeedMul 만큼 느려진다(고정 스텝 이동에서 적용).
   */
  private pickupAddresseeParcel(): void {
    const ap = this.cfg.game.addresseeParcel;
    this.parcelActive = false;
    this.parcelCarried = true;
    this.parcelCarryTimer = ap.carryTimeoutSec;
    const angle = this.nextRand() * Math.PI * 2;
    const dist = ap.recipientMinDistPx +
      this.nextRand() * Math.max(0, ap.recipientMaxDistPx - ap.recipientMinDistPx);
    this.parcelRecipientX = this.px + Math.cos(angle) * dist;
    this.parcelRecipientY = this.py + Math.sin(angle) * dist;
    this.hideParcelIndicator();
    this.hideParcelRecipientTag();
    this.audio.playTone(ap.spawnToneHz, ap.toneSec, ap.toneGain, 'triangle');
    this.hudCache = ''; this.updateHud(true);
  }

  /** 운반 시간 상한 초과 — 보상 없이 자동 반송하고 다음 등장은 간격 뒤부터 센다 */
  private returnAddresseeParcel(): void {
    const ap = this.cfg.game.addresseeParcel;
    this.parcelCarried = false;
    this.parcelCarryTimer = 0;
    this.parcelSpawnTimer = ap.spawnIntervalSec;
    this.hideParcelIndicator();
    this.hideParcelRecipientTag();
    this.audio.playTone(ap.openToneHz, ap.toneSec, ap.toneGain, 'triangle');
    this.hudCache = ''; this.updateHud(true);
  }

  /**
   * 배달 완료: 미배달 편지 조각 1개 + 기념 우표(판당 상한) + 체력 회복.
   * 조각이 모이면 미배달 편지 한 통이 완성되어 도감에 영구 보관된다.
   */
  private completeAddresseeDelivery(): void {
    const ap = this.cfg.game.addresseeParcel;
    const x = this.parcelRecipientX; const y = this.parcelRecipientY;
    const name = this.parcelRecipientName();
    this.parcelCarried = false;
    this.parcelCarryTimer = 0;
    this.hideParcelIndicator();
    this.hideParcelRecipientTag();
    // 숙련 의뢰: 뜯지 않고 배달한 횟수 (민준 — 뜯지 마시오, 배달 중)
    this.masteryRun.parcelsDelivered++;
    // 1) 미배달 편지 조각 +1 (모이면 편지 완성)
    const res = this.collectLetterFragment();
    // 2) 기념 우표 — 판당 상한 stampCapPerRun 초과분은 주지 않는다
    const stampRoom = Math.max(0, ap.stampCapPerRun - this.parcelStampsThisRun);
    const stamps = this.addRunStamps(Math.min(ap.deliverStamps, stampRoom));
    this.parcelStampsThisRun += stamps;
    // 3) 체력 회복 (최대 한도)
    let healed = 0;
    if (this.hp > 0) {
      const before = this.hp;
      this.hp = Math.min(this.maxHp, this.hp + ap.deliverHeal);
      healed = Math.round(this.hp - before);
    }
    // 편지 조각·완성은 즉시 저장한다 — 런이 갑자기 끝나도 남도록
    this.save.save();
    // 연출: 소인 충격파 + 파티클 + 약한 흔들림 + 효과음
    this.effects.spawn(EFFECT_STAMP, x, y, ap.recipientRadius * 2.2, 0.42, true, Math.random());
    const pc = this.cfg.particle;
    for (let k = 0; k < ap.completeParticleCount; k++) {
      this.particles.spawn(x, y,
        (this.nextRand() - 0.5) * pc.speedSpread * 2.4,
        (this.nextRand() - 0.5) * pc.speedSpread * 2.4,
        pc.lifeMinSec + this.nextRand() * (pc.lifeMaxSec - pc.lifeMinSec),
        (this.nextRand() * this.cfg.colors.particles.length) | 0);
    }
    this.startShake(ap.completeShakeAmp, ap.completeShakeSec);
    this.audio.playTone(ap.toneHz, ap.toneSec, ap.toneGain, 'triangle');
    this.hudCache = ''; this.updateHud(true);
  }

  /**
   * 미배달 편지 조각 1개 추가 — 조각이 fragmentsPerLetter개가 되면 다음 미완성 편지가
   * 완성되어 도감에 영구 보관되고 조각 수는 0으로 돌아간다. 모든 편지를 완성한 뒤에는
   * 조각을 더하지 않는다(added=false).
   */
  private collectLetterFragment(): {
    added: boolean; completedLetter: LetterDef | null; fragments: number; goal: number;
  } {
    const goal = this.cfg.game.addresseeParcel.fragmentsPerLetter;
    const L = this.save.data.letters;
    const next = nextIncompleteLetter(L.completed);
    if (!next) return { added: false, completedLetter: null, fragments: 0, goal };
    L.fragments += 1;
    this.letterFragmentsGained += 1;
    let completedLetter: LetterDef | null = null;
    if (L.fragments >= goal) {
      completedLetter = next;
      L.completed.push(next.id);
      L.fragments = 0;
      this.runNewLetters.push(next);
    }
    return { added: true, completedLetter, fragments: L.fragments, goal };
  }

  /** 소포·운반·표시기·모달 상태를 모두 초기 상태로 되돌린다 (resetRun·endRun 공용) */
  private clearAddresseeParcel(): void {
    this.parcelActive = false;
    this.parcelCarried = false;
    this.parcelCarryTimer = 0;
    this.parcelCarryHintShown = false;
    this.closeParcelOpenOffer();
    this.hideParcelIndicator();
    this.hideParcelRecipientTag();
    if (this.parcelChipShown) this.invalidateHudAnchoredUi();
    document.getElementById('parcel-carry-chip')?.classList.add('hidden');
    this.parcelChipShown = false; this.parcelChipName = '';
    document.getElementById('btn-parcel-open')?.classList.add('hidden');
    this.parcelOpenBtnShown = false;
    this.parcelTagName = ''; this.parcelTagMeters = -1;
    this.parcelIndicatorMeters = -1; this.parcelIndicatorName = '';
  }

  /**
   * 운반 중 [열어보기] 버튼·F/E 키 — 실수로 눌러 손해 보지 않도록 확인 모달을 먼저 띄운다.
   * 염려 350ms 입력 잠금(popupInputLockMs)을 건다. 키 입력을 소비했으면 true.
   */
  private requestParcelOpen(): boolean {
    if (!this.parcelCarried || !this.started || this.over || this.paused) return false;
    if (this.cardPopup.isOpen || this.chestRevealOpen || this.overtimeOfferOpen
      || this.parcelOpenOfferOpen) return false;
    const modal = document.getElementById('parcel-open-modal');
    if (!modal) return false;
    const ap = this.cfg.game.addresseeParcel;
    this.parcelOpenOfferOpen = true;
    this.paused = true;
    this.input.resetAll();
    this.accumulator = 0; this.lastRafMs = 0;
    const desc = document.getElementById('parcel-open-desc');
    if (desc) {
      desc.textContent = '「' + this.parcelRecipientName() + '님」께 배달 중인 소포입니다.\n'
        + '지금 열면 편지 조각은 사라지고, 대신 체력 +' + ap.openHeal
        + '와 레벨업 ' + ap.openLevels + '회를 얻습니다.';
    }
    modal.classList.remove('hidden');
    modal.classList.add('is-locked');
    const buttons = Array.from(modal.querySelectorAll<HTMLButtonElement>('.parcel-open-choice'));
    for (const b of buttons) b.disabled = true;
    const lockMs = this.cfg.ui.popupInputLockMs;
    if (this.parcelOpenUnlockTimer !== null) clearTimeout(this.parcelOpenUnlockTimer);
    const unlock = (): void => {
      this.parcelOpenUnlockTimer = null;
      if (!this.parcelOpenOfferOpen) return;
      modal.classList.remove('is-locked');
      for (const b of buttons) b.disabled = false;
    };
    if (lockMs <= 0) unlock();
    else this.parcelOpenUnlockTimer = setTimeout(unlock, lockMs);
    return true;
  }

  private isParcelOpenLocked(): boolean {
    const modal = document.getElementById('parcel-open-modal');
    return !!modal && modal.classList.contains('is-locked');
  }

  /** 확인 모달을 닫고 상태만 정리한다 (확정·취소·리셋 공용) */
  private closeParcelOpenOffer(): void {
    this.parcelOpenOfferOpen = false;
    if (this.parcelOpenUnlockTimer !== null) {
      clearTimeout(this.parcelOpenUnlockTimer);
      this.parcelOpenUnlockTimer = null;
    }
    const modal = document.getElementById('parcel-open-modal');
    if (modal) {
      modal.classList.add('hidden');
      modal.classList.remove('is-locked');
      for (const b of modal.querySelectorAll<HTMLButtonElement>('.parcel-open-choice')) b.disabled = false;
    }
  }

  /** 「그만두기 (계속 배달)」 — 모달만 닫고 운반을 이어 간다 */
  private cancelParcelOpen(): void {
    if (!this.parcelOpenOfferOpen || this.isParcelOpenLocked()) return;
    this.closeParcelOpenOffer();
    this.pumpPopups();
  }

  /**
   * 「열어보기」 확정 — 편지 조각 없이 즉시 보상(체력 회복 + 레벨업 openLevels회).
   * 레벨업이 발생하면 기존 레벨업 카드 팝업이 이어서 열린다(pumpPopups).
   */
  private confirmOpenAddresseeParcel(): void {
    if (!this.parcelOpenOfferOpen || this.isParcelOpenLocked()) return;
    this.closeParcelOpenOffer();
    if (!this.parcelCarried) { this.pumpPopups(); return; }
    const ap = this.cfg.game.addresseeParcel;
    this.parcelCarried = false;
    this.parcelCarryTimer = 0;
    this.hideParcelIndicator();
    this.hideParcelRecipientTag();
    // 숙련 의뢰: 뜯어보기 횟수 (뜯으면 '뜯지 마시오, 배달 중' 조건은 이번 판에서 깨진다)
    this.masteryRun.parcelsOpened++;
    let healed = 0;
    if (this.hp > 0) {
      const before = this.hp;
      this.hp = Math.min(this.maxHp, this.hp + ap.openHeal);
      healed = Math.round(this.hp - before);
    }
    this.audio.playTone(ap.openToneHz, ap.toneSec, ap.toneGain, 'sawtooth');
    this.hudCache = ''; this.updateHud(true);
    // 즉시 레벨업: 현재 레벨 필요 경험치만큼 지급 → 레벨업 카드 팝업으로 이어진다
    for (let i = 0; i < ap.openLevels; i++) this.gainExp(this.expNeeded());
    // 레벨업이 없을 때(openLevels=0)에도 일시정지를 풀고 다음 팝업으로 잇는다
    this.pumpPopups();
  }

  /** HUD 높이가 바뀔 때(운반 칩 표시 토글) 그 아래에 붙는 배너·표시기 위치를 다시 재게 한다 */
  private invalidateHudAnchoredUi(): void {
    this.deliveryBannerTopSet = false;
    this.envBannerShown = false;
    this.deliveryIndicatorTopDirty = true;
    this.parcelIndicatorShown = false;
    this.parcelTagShown = false;
    this.timeStopBannerTopDirty = true;
  }

  /**
   * 수취인 지정 소포 HUD — 운반 칩·[열어보기] 버튼·수취인 이름표/방향 표시기.
   * 렌더마다 호출되며, 표시 여부·문자열이 바뀔 때만 DOM을 갱신한다.
   */
  private updateAddresseeHud(baseCamX: number, baseCamY: number, lw: number, lh: number): void {
    const ap = this.cfg.game.addresseeParcel;
    const carrying = this.parcelCarried && this.started && !this.over;
    const visible = carrying && !this.paused;
    const name = this.parcelRecipientName();
    // 1) HUD 운반 칩: "○○님께 배달 중"
    const chipName = document.getElementById('parcel-carry-name');
    if (visible !== this.parcelChipShown) {
      this.parcelChipShown = visible;
      document.getElementById('parcel-carry-chip')?.classList.toggle('hidden', !visible);
      if (visible && chipName) {
        const text = name + '님께 배달 중';
        chipName.textContent = text;
        this.parcelChipName = text;
      }
      this.invalidateHudAnchoredUi();
    } else if (visible && chipName) {
      const text = name + '님께 배달 중';
      if (text !== this.parcelChipName) { this.parcelChipName = text; chipName.textContent = text; }
    }
    // 2) [열어보기] 버튼 (운반 중 · 일시정지 아님)
    if (visible !== this.parcelOpenBtnShown) {
      this.parcelOpenBtnShown = visible;
      document.getElementById('btn-parcel-open')?.classList.toggle('hidden', !visible);
    }
    // 3) 수취인 표시 — 화면 안이면 이름표+거리, 화면 밖이면 가장자리 방향 표시기
    if (!carrying) {
      this.hideParcelIndicator();
      this.hideParcelRecipientTag();
      return;
    }
    const rx = this.parcelRecipientX - baseCamX;
    const ry = this.parcelRecipientY - baseCamY;
    const margin = ap.indicatorViewMarginPx;
    const onScreen = rx >= -margin && rx <= lw + margin && ry >= -margin && ry <= lh + margin;
    if (onScreen) {
      this.hideParcelIndicator();
      this.updateParcelRecipientTag(rx, ry);
    } else {
      this.hideParcelRecipientTag();
      this.updateParcelIndicator(baseCamX, baseCamY, lw, lh);
    }
  }

  /** 화면 안 수취인 이름표 — 청록 우체통 위에 "○○님 · 12m"를 띄운다 */
  private updateParcelRecipientTag(rx: number, ry: number): void {
    const el = document.getElementById('parcel-recipient-tag');
    const nameEl = document.getElementById('parcel-recipient-tag-name');
    const distEl = document.getElementById('parcel-recipient-tag-dist');
    if (!el || !nameEl || !distEl) return;
    const ap = this.cfg.game.addresseeParcel;
    const name = this.parcelRecipientName();
    const dx = this.parcelRecipientX - this.px;
    const dy = this.parcelRecipientY - this.py;
    const meters = Math.max(1, Math.round(Math.sqrt(dx * dx + dy * dy) / ap.pxPerM));
    if (!this.parcelTagShown) {
      nameEl.textContent = name + '님';
      distEl.textContent = meters + 'm';
      this.parcelTagName = name; this.parcelTagMeters = meters;
      el.classList.remove('hidden');
      this.parcelTagShown = true;
      const hud = document.getElementById('game-hud');
      const hudBottom = hud ? hud.getBoundingClientRect().bottom : 0;
      this.parcelTagMinY = Math.round(hudBottom) + 4;
      this.parcelTagHalfW = el.offsetWidth * 0.5;
      this.parcelTagHalfH = el.offsetHeight * 0.5;
    } else {
      if (name !== this.parcelTagName) { this.parcelTagName = name; nameEl.textContent = name + '님'; }
      if (meters !== this.parcelTagMeters) { this.parcelTagMeters = meters; distEl.textContent = meters + 'm'; }
    }
    const scaleX = this.vp.cssW / this.vp.logicalW;
    const scaleY = this.vp.cssH / this.vp.logicalH;
    const cx = rx * scaleX;
    const cy = ry * scaleY;
    const hw = this.parcelTagHalfW; const hh = this.parcelTagHalfH;
    // 우체통(문패) 위에 이름표를 띄운다 — 화면 밖으로 나가지 않게 안전 범위로 묶는다
    let tx = Math.round(cx - hw);
    if (tx < 4) tx = 4;
    else if (tx > this.vp.cssW - hw * 2 - 4) tx = Math.round(this.vp.cssW - hw * 2 - 4);
    let ty = Math.round(cy - hh - 87 * scaleY);
    if (ty < this.parcelTagMinY) ty = Math.round(cy + 42 * scaleY);
    if (ty < this.parcelTagMinY) ty = this.parcelTagMinY;
    if (ty > this.vp.cssH - hh * 2 - 4) ty = Math.round(this.vp.cssH - hh * 2 - 4);
    if (tx !== this.parcelTagTx || ty !== this.parcelTagTy) {
      this.parcelTagTx = tx; this.parcelTagTy = ty;
      el.style.transform = 'translate3d(' + tx + 'px,' + ty + 'px,0)';
    }
  }

  private hideParcelRecipientTag(): void {
    if (!this.parcelTagShown && this.parcelTagMeters === -1) return;
    document.getElementById('parcel-recipient-tag')?.classList.add('hidden');
    this.parcelTagShown = false;
    this.parcelTagMeters = -1;
  }

  /**
   * 수취인이 화면 밖일 때 화면 가장자리에 방향 화살표 + "○○님 18m" 표시.
   * 매 프레임 DOM 스타일 변경은 transform만 사용하고, 문자열은 바뀔 때만 갱신한다.
   */
  private updateParcelIndicator(baseCamX: number, baseCamY: number, lw: number, lh: number): void {
    if (!this.parcelCarried || !this.started || this.over) {
      this.hideParcelIndicator();
      return;
    }
    const ap = this.cfg.game.addresseeParcel;
    const bx = this.parcelRecipientX - baseCamX;
    const by = this.parcelRecipientY - baseCamY;
    const margin = ap.indicatorViewMarginPx;
    if (bx >= -margin && bx <= lw + margin && by >= -margin && by <= lh + margin) {
      this.hideParcelIndicator();
      return;
    }
    const el = document.getElementById('parcel-indicator');
    const arrow = document.getElementById('parcel-indicator-arrow');
    const label = document.getElementById('parcel-indicator-label');
    if (!el || !arrow || !label) return;
    const dx = this.parcelRecipientX - this.px;
    const dy = this.parcelRecipientY - this.py;
    const dist = Math.sqrt(dx * dx + dy * dy);
    const meters = Math.max(1, Math.round(dist / ap.pxPerM));
    const name = this.parcelRecipientName();
    const text = name + '님 ' + meters + 'm';
    if (!this.parcelIndicatorShown) {
      // 상단 HUD 아래로 내리고, 보스·긴급 배달 표시기가 함께 떠 있으면 그 아래로 내린다
      const hud = document.getElementById('game-hud');
      const hudBottom = hud ? hud.getBoundingClientRect().bottom : 0;
      const stackKey = (this.bossIndicatorShown ? 'b' : '') + (this.deliveryIndicatorShown ? 'd' : '');
      this.parcelIndicatorStackKey = stackKey;
      this.parcelIndicatorTopInset = Math.max(54, hudBottom + 16) + stackKey.length * 34;
      el.classList.remove('hidden');
      this.parcelIndicatorShown = true;
      this.parcelIndicatorMeters = meters;
      this.parcelIndicatorName = name;
      label.textContent = text;
      this.parcelIndicatorLabelLen = text.length;
      this.parcelIndicatorHalfW = Math.max(44, el.offsetWidth * 0.5);
      this.parcelIndicatorHalfH = Math.max(13, el.offsetHeight * 0.5);
    } else {
      const stackKey = (this.bossIndicatorShown ? 'b' : '') + (this.deliveryIndicatorShown ? 'd' : '');
      if (stackKey !== this.parcelIndicatorStackKey) {
        const hud = document.getElementById('game-hud');
        const hudBottom = hud ? hud.getBoundingClientRect().bottom : 0;
        this.parcelIndicatorStackKey = stackKey;
        this.parcelIndicatorTopInset = Math.max(54, hudBottom + 16) + stackKey.length * 34;
      }
      if (meters !== this.parcelIndicatorMeters || name !== this.parcelIndicatorName) {
        this.parcelIndicatorMeters = meters;
        this.parcelIndicatorName = name;
        label.textContent = text;
        if (text.length !== this.parcelIndicatorLabelLen) {
          this.parcelIndicatorLabelLen = text.length;
          this.parcelIndicatorHalfW = Math.max(44, el.offsetWidth * 0.5);
          this.parcelIndicatorHalfH = Math.max(13, el.offsetHeight * 0.5);
        }
      }
    }

    // CSS 픽셀 기준 가장자리 안쪽 직사각형에 레이캐스트 (긴급 배달 표시기와 같은 방식)
    const cssW = this.vp.cssW; const cssH = this.vp.cssH;
    const cx = cssW * 0.5; const cy = cssH * 0.5;
    const hw = this.parcelIndicatorHalfW; const hh = this.parcelIndicatorHalfH;
    const left = hw + 8; const right = cssW - hw - 8;
    const top = this.parcelIndicatorTopInset + hh;
    const bottom = cssH - hh - 10;
    let tx = Infinity; let ty = Infinity;
    if (dx > 0) tx = (right - cx) / dx; else if (dx < 0) tx = (left - cx) / dx;
    if (dy > 0) ty = (bottom - cy) / dy; else if (dy < 0) ty = (top - cy) / dy;
    const t = Math.min(tx, ty);
    let ix = cx + dx * t; let iy = cy + dy * t;
    if (!(ix >= left && ix <= right)) ix = Math.max(left, Math.min(right, ix));
    if (!(iy >= top && iy <= bottom)) iy = Math.max(top, Math.min(bottom, iy));
    const itx = Math.round(ix - hw); const ity = Math.round(iy - hh);
    if (itx !== this.parcelIndicatorTx || ity !== this.parcelIndicatorTy) {
      this.parcelIndicatorTx = itx; this.parcelIndicatorTy = ity;
      el.style.transform = 'translate3d(' + itx + 'px,' + ity + 'px,0)';
    }
    const angle = Math.round(Math.atan2(dy, dx) * 100) / 100;
    if (angle !== this.parcelIndicatorAngle) {
      this.parcelIndicatorAngle = angle;
      arrow.style.transform = 'rotate(' + angle + 'rad)';
    }
  }

  private hideParcelIndicator(): void {
    if (!this.parcelIndicatorShown && this.parcelIndicatorMeters === -1) return;
    document.getElementById('parcel-indicator')?.classList.add('hidden');
    this.parcelIndicatorShown = false;
    this.parcelIndicatorMeters = -1;
    this.parcelIndicatorName = '';
  }

  /* ---------------- 배달 노선 그리기 (우편 노선 · 소인 폭발) ---------------- */

  /**
   * 궤적·쿨타임·폭발 자국·안내 상태를 초기화한다 (resetRun·endRun 공용).
   * keepStats=true(endRun)면 발동 횟수·누적 피해를 남긴다 — 결과 화면과
   * 판 종료 후 검증 읽기가 가능해야 한다. 통계 초기화는 resetRun에서만.
   */
  private clearDeliveryRoute(keepStats = false): void {
    this.routeCount = 0;
    this.routeCd = 0;
    if (!keepStats) { this.routeBursts = 0; this.routeDamage = 0; }
    this.routeBurstTtl = 0;
    this.routePolyCount = 0;
    this.routeHintShown = false;
  }

  /** 궤적 버퍼에서 가장 오래된 점을 버린다 (점은 기록 시각 오름차순으로 유지된다) */
  private shiftRoutePoint(): void {
    const n = this.routeCount;
    if (n <= 0) return;
    for (let i = 1; i < n; i++) {
      this.routeX[i - 1] = this.routeX[i];
      this.routeY[i - 1] = this.routeY[i];
      this.routeT[i - 1] = this.routeT[i];
    }
    this.routeCount = n - 1;
  }

  private pushRoutePoint(x: number, y: number, t: number): void {
    if (this.routeCount >= this.routeX.length) this.shiftRoutePoint();
    const i = this.routeCount;
    this.routeX[i] = x; this.routeY[i] = y; this.routeT[i] = t;
    this.routeCount = i + 1;
  }

  /**
   * 배달 노선 갱신 — 이동한 뒤 위치로 궤적을 남기고(샘플 간격 sampleDistPx), 남아 있는 점으로
   * 고리 닫힘을 본다. 일시정지·팝업·사망은 고정 스텝 자체가 멈춰 기록도 멈춘다.
   * 황금 모래시계의 시간 정지 중에는 플레이어가 실제로 움직이므로 기록은 이어 가되,
   * 만료와 소인 판정만 멈춘다 — 시간이 얼면 잉크도 마르지 않는다.
   * 쿨타임 중에는 궤적만 남고 다시 닫혀도 터지지 않는다.
   */
  private updateDeliveryRoute(dt: number, timeFrozen: boolean): void {
    const rt = this.cfg.game.deliveryRoute;
    if (this.routeCd > 0) this.routeCd = Math.max(0, this.routeCd - dt);
    if (this.routeBurstTtl > 0) this.routeBurstTtl = Math.max(0, this.routeBurstTtl - dt);
    // 1) 궤적 기록 — 샘플 간격만큼 움직였을 때만 한 점을 남긴다
    const n = this.routeCount;
    let pushed = false;
    if (n === 0) {
      this.pushRoutePoint(this.px, this.py, this.gameTime);
      pushed = true;
    } else {
      const dx = this.px - this.routeX[n - 1];
      const dy = this.py - this.routeY[n - 1];
      if (dx * dx + dy * dy >= rt.sampleDistPx * rt.sampleDistPx) {
        this.pushRoutePoint(this.px, this.py, this.gameTime);
        pushed = true;
      }
    }
    if (timeFrozen) {
      // 시간이 얼면 잉크도 마르지 않는다 — 기록 시각을 dt만큼 밀어 점 나이를 고정한다
      // (렌더 페이드·만료·해제 순간 일괄 만료 방지)
      for (let i = 0; i < this.routeCount; i++) this.routeT[i] += dt;
      return;
    }
    // 2) 수명(trailSec)이 지난 점은 버린다
    while (this.routeCount > 0 && this.gameTime - this.routeT[0] > rt.trailSec) {
      this.shiftRoutePoint();
    }
    // 3) 고리 판정은 새 점이 붙었을 때만 — 매 프레임 다각형을 계산하지 않는다
    if (pushed && this.routeCd <= 0) this.tryRouteClosure();
  }

  /** 현재 배달원 규칙(레코 20% 완화)이 반영된 배달 노선 최소 고리 길이·면적 */
  private effectiveRouteMinLoopLength(): number {
    return this.cfg.game.deliveryRoute.minLoopLengthPx * this.ruleRecoLoopMul;
  }

  private effectiveRouteMinLoopArea(): number {
    return this.cfg.game.deliveryRoute.minLoopAreaPx * this.ruleRecoLoopMul;
  }

  /**
   * 고리 닫힘 판정 — 현재 위치가 minLoopAgeSec 이상 지난 궤적 점의 closureRadiusPx 안으로
   * 들어오고, 그 점부터 지금까지의 경로가 최소 길이·최소 면적을 넘으면 고리로 본다.
   * 지나간 선을 가로지른 경우도 같은 규칙으로 닫힌 것으로 보고, 제자리 왕복·실타래는
   * 면적 조건에서 걸러진다. 가장 오래된 후보(큰 고리)부터 보고, 조건을 못 넘으면 더 최근
   * 후보로 넘어간다.
   */
  private tryRouteClosure(): boolean {
    const rt = this.cfg.game.deliveryRoute;
    const minLen = this.effectiveRouteMinLoopLength();
    const minArea = this.effectiveRouteMinLoopArea();
    const n = this.routeCount;
    if (n < 4) return false;
    const closeSq = rt.closureRadiusPx * rt.closureRadiusPx;
    for (let i = 0; i < n - 2; i++) {
      const age = this.gameTime - this.routeT[i];
      if (age < rt.minLoopAgeSec) break; // 뒤의 점은 더 최근이다
      const dx = this.px - this.routeX[i];
      const dy = this.py - this.routeY[i];
      if (dx * dx + dy * dy > closeSq) continue;
      // 경로 길이: i → 마지막 점 → 현재 위치
      let len = 0;
      for (let k = i + 1; k < n; k++) {
        len += Math.hypot(this.routeX[k] - this.routeX[k - 1], this.routeY[k] - this.routeY[k - 1]);
      }
      len += Math.hypot(this.px - this.routeX[n - 1], this.py - this.routeY[n - 1]);
      if (len < minLen) continue;
      // 면적(신발끈 공식): i → 마지막 점 → 현재 위치를 잇는 다각형
      let area2 = 0;
      let prevX = this.routeX[i]; let prevY = this.routeY[i];
      for (let k = i + 1; k < n; k++) {
        area2 += prevX * this.routeY[k] - this.routeX[k] * prevY;
        prevX = this.routeX[k]; prevY = this.routeY[k];
      }
      area2 += prevX * this.py - this.px * prevY;
      if (Math.abs(area2) * 0.5 < minArea) continue;
      this.triggerRouteBurst(i, Math.abs(area2) * 0.5);
      return true;
    }
    return false;
  }

  /**
   * 소인 폭발 — 닫힌 고리(startIdx번 점 → 현재 위치)를 다각형으로 보고 안쪽 적 전체에
   * 피해·넉백을 준다. 후보 적은 적 그리드에서 고리 경계 상자 범위로 추린 뒤 point-in-polygon
   * 으로 판정한다. 파괴 오브젝트는 건드리지 않는다 — 기념 우표 수입을 늘리지 않기 위해서다.
   */
  private triggerRouteBurst(startIdx: number, loopArea: number): void {
    const rt = this.cfg.game.deliveryRoute;
    const n = this.routeCount;
    // 1) 고리 다각형 좌표 (렌더 자국과 판정이 같은 좌표를 쓴다)
    const polyX = this.routePolyX; const polyY = this.routePolyY;
    let m = 0;
    let minX = this.px; let maxX = this.px;
    let minY = this.py; let maxY = this.py;
    let sumX = 0; let sumY = 0;
    for (let k = startIdx; k < n; k++) {
      const x = this.routeX[k]; const y = this.routeY[k];
      polyX[m] = x; polyY[m] = y; m++;
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
      sumX += x; sumY += y;
    }
    polyX[m] = this.px; polyY[m] = this.py; m++;
    sumX += this.px; sumY += this.py;
    const cx = sumX / m; const cy = sumY / m;
    this.routePolyCount = m;
    // 2) 그리드에서 경계 상자 안의 적만 후보로 삼아 안쪽만 때린다
    const en = this.enemies;
    const grid = this.enemyGrid;
    const shift = grid.cellShift;
    const minCX = Math.floor(minX) >> shift; const maxCX = Math.floor(maxX) >> shift;
    const minCY = Math.floor(minY) >> shift; const maxCY = Math.floor(maxY) >> shift;
    const kf = this.cfg.game.tuning.knockbackDistanceFactor;
    // 피해는 경과 시간에 비례해 자란다 (레코 고유 규칙: 노선 고리 피해 +30%)
    const burstDamage = rt.damage * (1 + rt.damageGrowthPerMin * this.gameTime / 60)
      * this.ruleRecoDmgMul;
    let hits = 0;
    for (let cellY = minCY; cellY <= maxCY; cellY++) {
      for (let cellX = minCX; cellX <= maxCX; cellX++) {
        let j = grid.getHead(cellX, cellY);
        while (j !== -1) {
          const next = grid.nextNode[j];
          if (en.active[j] === 1 &&
            grid.entityCellX[j] === cellX && grid.entityCellY[j] === cellY &&
            pointInPolygon(en.x[j], en.y[j], polyX, polyY, m)) {
            const ex = en.x[j] - cx; const ey = en.y[j] - cy;
            const d = Math.max(1, Math.hypot(ex, ey));
            const dealt = this.damageEnemy(j, burstDamage,
              ex / d * rt.knockback * kf, ey / d * rt.knockback * kf, false, -1);
            this.routeDamage += dealt;
            if (this.activeRuleKind === RULE_ROUTE_MASTER && this.ruleRecoDmgMul > 1) {
              this.ruleRecoBonusDamage += dealt * ((this.ruleRecoDmgMul - 1) / this.ruleRecoDmgMul);
            }
            hits++;
          }
          j = next;
        }
      }
    }
    if (this.activeRuleKind === RULE_ROUTE_MASTER) this.ruleHighlightTimer = 1.5;
    // 3) 연출: 인주 소인 도장(고리 면적에 맞춘 크기) + 파티클 + 흔들림 + 효과음
    const eqR = Math.max(84, Math.sqrt(loopArea / Math.PI));
    this.effects.spawn(EFFECT_STAMP, cx, cy, eqR, rt.burstEffectSec, true, Math.random());
    const pc = this.cfg.particle;
    for (let k = 0; k < rt.burstParticleCount; k++) {
      const a = this.nextRand() * Math.PI * 2;
      const sp = pc.speedSpread * (0.35 + this.nextRand() * 0.65);
      this.particles.spawn(cx + Math.cos(a) * eqR * 0.3, cy + Math.sin(a) * eqR * 0.3,
        Math.cos(a) * sp, Math.sin(a) * sp,
        pc.lifeMinSec + this.nextRand() * (pc.lifeMaxSec - pc.lifeMinSec),
        (this.nextRand() * this.cfg.colors.particles.length) | 0);
    }
    this.startShake(rt.burstShakeAmp, rt.burstShakeSec);
    this.audio.playTone(rt.burstToneHz, rt.burstToneSec, rt.burstToneGain, 'triangle');
    if (hits >= 3) this.audio.playTone(rt.burstToneHz * 1.5, rt.burstToneSec * 1.4, rt.burstToneGain * 0.8, 'sine');
    // 4) 궤적을 비우고 쿨타임을 건다 (쿨타임 동안은 다시 닫혀도 터지지 않는다)
    this.routeCount = 0;
    this.routeCd = rt.cooldownSec;
    this.routeBurstTtl = rt.burstEffectSec;
    this.routeBursts++;
  }

  /**
   * 디버그(?debug=1) 전용: 플레이어 자리에서 시작하는 원형 노선을 궤적 버퍼에 심고
   * 실제 고리 판정 경로를 그대로 돌린다 — 판정·피해·연출이 본게임과 같은 코드로 돈다.
   */
  private debugRouteBurst(): void {
    const radius = Math.max(this.effectiveRouteMinLoopLength() / (Math.PI * 2), 60);
    const seg = 16;
    this.routeCount = 0;
    this.routeCd = 0;
    const now = this.gameTime;
    // 원의 오른쪽 끝이 지금 플레이어 위치 — 첫 점과 현재 위치가 겹쳐 고리가 닫힌다
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      const age = 1.4 * (1 - i / seg);
      this.pushRoutePoint(this.px - radius + Math.cos(a) * radius,
        this.py + Math.sin(a) * radius, now - age);
    }
    if (this.tryRouteClosure()) showToast('디버그: 노선 도장 발동');
    else showToast('디버그: 노선 고리가 성립하지 않았습니다');
  }

  private addBeam(x1: number, y1: number, x2: number, y2: number, kind: number,
    evolved = false): void {
    const i = this.beamCursor;
    this.beamCursor = (this.beamCursor + 1) % MAX_BEAMS;
    this.beamX1[i] = x1; this.beamY1[i] = y1;
    this.beamX2[i] = x2; this.beamY2[i] = y2;
    const bt = this.cfg.game.tuning;
    this.beamTtl[i] = kind === 0 ? bt.beamLaserTtlSec : bt.beamChainTtlSec;
    this.beamKind[i] = kind;
    this.beamEvolved[i] = evolved ? 1 : 0;
    // 시각 전용 지그재그 오프셋 — 시뮬레이션 RNG(this.nextRand) 를 소모하지 않는다
    const base = i * 8;
    for (let s = 0; s < 8; s++) this.beamJitter[base + s] = Math.random();
  }

  /** 그리드 범위 내 적에게 광역 피해. 중심/반경 기준. */
  private aoeDamage(cx: number, cy: number, radius: number, damage: number,
    knockback: number, slowFactor: number, slowSec: number, weaponIdx: number): void {
    const en = this.enemies;
    const grid = this.enemyGrid;
    const shift = grid.cellShift;
    const range = Math.max(1, Math.ceil(radius / this.cfg.grid.cellSize));
    const baseCx = Math.floor(cx) >> shift;
    const baseCy = Math.floor(cy) >> shift;
    const rSq = radius * radius;
    for (let oy = -range; oy <= range; oy++) {
      const cyCell = baseCy + oy;
      for (let ox = -range; ox <= range; ox++) {
        const cxCell = baseCx + ox;
        let j = grid.getHead(cxCell, cyCell);
        while (j !== -1) {
          const next = grid.nextNode[j];
          if (en.active[j] === 1 && grid.entityCellX[j] === cxCell && grid.entityCellY[j] === cyCell) {
            const dx = en.x[j] - cx; const dy = en.y[j] - cy;
            const dSq = dx * dx + dy * dy;
            if (dSq <= rSq) {
              const d = Math.sqrt(dSq) || 1;
              if (slowFactor > 0) {
                en.slowFactor[j] = Math.max(en.slowFactor[j], slowFactor);
                en.slowTimer[j] = Math.max(en.slowTimer[j], slowSec);
              }
              this.damageEnemy(j, damage, dx / d * knockback * this.cfg.game.tuning.knockbackDistanceFactor, dy / d * knockback * this.cfg.game.tuning.knockbackDistanceFactor, false, weaponIdx);
            }
          }
          j = next;
        }
      }
    }
    // 파괴 오브젝트(적 그리드 밖의 별도 풀) — 같은 중심·반경 기준으로 피해를 준다
    const ds = this.destructibles;
    for (let i = 0; i < ds.cap; i++) {
      if (ds.active[i] === 0) continue;
      const dx = ds.x[i] - cx; const dy = ds.y[i] - cy;
      if (dx * dx + dy * dy <= rSq) this.damageDestructible(i, damage, weaponIdx);
    }
  }

  /**
   * 가장 가까운 목표. 적을 우선하고 파괴 오브젝트는 같은 거리에서 약하게 후순위(×1.25)다.
   * 반환 코드: -1 없음 · 0 이상 적 인덱스 · -(id+2) 파괴 오브젝트 인덱스.
   */
  private nearestEnemy(x: number, y: number, maxDist: number): number {
    const en = this.enemies;
    let best = -1; let bestScore = maxDist * maxDist;
    for (let i = 0; i < en.cap; i++) {
      if (en.active[i] === 0) continue;
      const dx = en.x[i] - x; const dy = en.y[i] - y;
      const dSq = dx * dx + dy * dy;
      if (dSq < bestScore) { bestScore = dSq; best = i; }
    }
    const maxSq = maxDist * maxDist;
    const biasSq = 1.25 * 1.25;
    const ds = this.destructibles;
    for (let i = 0; i < ds.cap; i++) {
      if (ds.active[i] === 0) continue;
      const dx = ds.x[i] - x; const dy = ds.y[i] - y;
      const dSq = dx * dx + dy * dy;
      if (dSq <= maxSq && dSq * biasSq < bestScore) {
        bestScore = dSq * biasSq; best = -(i + DESTRUCT_TARGET_OFFSET);
      }
    }
    return best;
  }

  /**
   * 사거리 안에서 HP가 가장 높은 목표. 파괴 오브젝트는 HP×0.75로 약하게 후순위다.
   * 반환 코드는 nearestEnemy와 같다.
   */
  private highestHpEnemy(maxDist: number): number {
    const en = this.enemies;
    let best = -1; let bestHp = -1;
    const maxSq = maxDist * maxDist;
    for (let i = 0; i < en.cap; i++) {
      if (en.active[i] !== 1 || en.hp[i] <= bestHp) continue;
      const dx = en.x[i] - this.px; const dy = en.y[i] - this.py;
      if (dx * dx + dy * dy <= maxSq) { bestHp = en.hp[i]; best = i; }
    }
    const ds = this.destructibles;
    for (let i = 0; i < ds.cap; i++) {
      if (ds.active[i] === 0) continue;
      const dx = ds.x[i] - this.px; const dy = ds.y[i] - this.py;
      if (dx * dx + dy * dy > maxSq) continue;
      const effHp = ds.hp[i] * 0.75;
      if (effHp > bestHp) { bestHp = effHp; best = -(i + DESTRUCT_TARGET_OFFSET); }
    }
    return best;
  }

  /* ---------------- 무기 발사 ---------------- */

  private fireWeapon(idx: number): void {
    const g = this.cfg.game;
    const w = g.weapons[idx];
    const lv = this.weaponLevel[idx];
    const evo = this.evolved[idx] === 1 ? this.evolutionByWeapon[idx] : null;
    // 합체 무기 — 진화와 같은 배율 구조(피해·쿨타임·개수·범위)에 합체별 특화 파라미터를 더한다
    const fusion = this.fusionByWeapon[idx];
    const enhanced = evo !== null || fusion !== null; // 진화급 시각 강조(금테·소인)
    const dmg = w.damage * g.growthDamage[lv - 1]
      * (evo ? evo.damageMul : fusion ? fusion.damageMul : 1);
    const levelBonus = (lv >= g.tuning.bonusLevelA ? 1 : 0) + (lv >= g.tuning.bonusLevelB ? 1 : 0);
    const countBonus = evo ? evo.countBonus : fusion ? fusion.countBonus : 0;
    const pierceBonus = evo ? evo.pierceBonus : fusion ? fusion.pierceBonus : 0;
    const chainBonus = evo ? evo.chainBonus : fusion ? fusion.chainBonus : 0;
    const bonus = levelBonus + countBonus;
    const areaMul = (1 + levelBonus * g.tuning.areaBonusPerBonusLevel)
      * (evo ? evo.areaMul : fusion ? fusion.areaMul : 1) * this.areaPassiveMul;
    const pr = this.projectiles;

    switch (w.behavior) {
      case 'bomb':
      case 'homing': {
        const target = this.nearestEnemy(this.px, this.py, w.range);
        if (target === -1) return; // -1 = 목표 없음 (파괴 오브젝트는 -(id+2) 코드)
        const targetIsEnemy = target >= 0;
        const targetX = targetIsEnemy ? this.enemies.x[target]
          : this.destructibles.x[-target - DESTRUCT_TARGET_OFFSET];
        const targetY = targetIsEnemy ? this.enemies.y[target]
          : this.destructibles.y[-target - DESTRUCT_TARGET_OFFSET];
        const targetTag = this.weaponTag[idx];
        // 2차 폭발형 2종(우체통 미사일·봉인 왁스 도장)은 레벨 보너스(4·7레벨)를 개수가 아니라
        // 범위(areaMul)로 반영한다 — 개수는 기본 + 진화 countBonus 만 (기존 폭발·유도형은 그대로 bonus).
        const count = w.count + ((targetTag === WEAPON_TAG_POSTBOX_MISSILE || targetTag === WEAPON_TAG_WAX_SEAL)
          ? countBonus : bonus);
        for (let n = 0; n < count; n++) {
          const spread = (n - (count - 1) / 2) * g.tuning.projectileSpreadRad;
          const baseA = Math.atan2(targetY - this.py, targetX - this.px);
          const a = baseA + spread;
          const id = pr.spawn(this.px, this.py,
            Math.cos(a) * w.projectileSpeed, Math.sin(a) * w.projectileSpeed,
            w.radius, w.ttlSec);
          if (id < 0) break;
          pr.weaponIdx[id] = idx; pr.evolved[id] = enhanced ? 1 : 0;
          pr.damage[id] = dmg;
          pr.pierce[id] = w.pierce + pierceBonus;
          pr.blastRadius[id] = w.blastRadius * areaMul;
          pr.knockback[id] = w.knockback;
          if (w.behavior === 'homing') {
            pr.homing[id] = 1;
            if (targetIsEnemy) {
              pr.targetId[id] = target;
              pr.targetGen[id] = this.enemies.generation[target];
            } else {
              // 제자리 고정 오브젝트 — 유도 없이 낙하 지점으로 직진해도 명중한다
              pr.targetId[id] = -1; pr.targetGen[id] = -1;
            }
          }
        }
        break;
      }
      case 'spread': {
        const count = w.count + levelBonus * g.tuning.spreadBonusPerBonusLevel + countBonus;
        if (this.weaponTag[idx] === WEAPON_TAG_TYPEWRITER) {
          // 2차 변형(전신 타자기): 전방위가 아니라 가장 가까운 적(없으면 바라보는 방향) 쪽 부채꼴로 연사
          const target = this.nearestEnemy(this.px, this.py, w.range);
          let baseA: number;
          if (target !== -1) {
            const tx = target >= 0 ? this.enemies.x[target]
              : this.destructibles.x[-target - DESTRUCT_TARGET_OFFSET];
            const ty = target >= 0 ? this.enemies.y[target]
              : this.destructibles.y[-target - DESTRUCT_TARGET_OFFSET];
            baseA = Math.atan2(ty - this.py, tx - this.px);
          } else {
            baseA = Math.atan2(this.faceY, this.faceX);
          }
          const half = w.fanHalfAngleRad ?? 0.55;
          for (let n = 0; n < count; n++) {
            const t = count > 1 ? n / (count - 1) - 0.5 : 0; // -0.5 ~ +0.5
            const a = baseA + t * 2 * half;
            const id = pr.spawn(this.px, this.py,
              Math.cos(a) * w.projectileSpeed, Math.sin(a) * w.projectileSpeed,
              w.radius, w.ttlSec);
            if (id < 0) break;
            pr.weaponIdx[id] = idx; pr.evolved[id] = this.evolved[idx];
            pr.damage[id] = dmg; pr.pierce[id] = w.pierce + (evo ? evo.pierceBonus : 0); pr.knockback[id] = w.knockback;
          }
          break;
        }
        const offset = this.nextRand() * Math.PI * 2;
        for (let n = 0; n < count; n++) {
          const a = offset + n / count * Math.PI * 2;
          const id = pr.spawn(this.px, this.py,
            Math.cos(a) * w.projectileSpeed, Math.sin(a) * w.projectileSpeed,
            w.radius, w.ttlSec);
          if (id < 0) break;
          pr.weaponIdx[id] = idx; pr.evolved[id] = this.evolved[idx];
          pr.damage[id] = dmg; pr.pierce[id] = w.pierce + (evo ? evo.pierceBonus : 0); pr.knockback[id] = w.knockback;
        }
        break;
      }
      case 'cart': {
        this.cartDir = -this.cartDir;
        const startX = this.px - this.cartDir * (this.vp.logicalW * 0.5 + g.tuning.cartSpawnOffsetPx);
        const id = pr.spawn(startX, this.py, this.cartDir * w.projectileSpeed, 0,
          w.radius * areaMul, w.ttlSec);
        if (id >= 0) {
          pr.weaponIdx[id] = idx; pr.evolved[id] = this.evolved[idx];
          pr.damage[id] = dmg; pr.pierce[id] = w.pierce + (evo ? evo.pierceBonus : 0); pr.knockback[id] = w.knockback;
          if (this.weaponTag[idx] === WEAPON_TAG_TIME_TRAIN) {
            // 2차 변형(시간 우편 열차): 화면을 passes 회 횡단 — 끝에 닿으면 반대편에서 되돌아와 다시 건넌다
            const passes = Math.max(1, Math.floor(w.passes ?? TIME_TRAIN_DEFAULT_PASSES));
            this.cartStartX[id] = startX;
            this.cartDirX[id] = this.cartDir;
            this.cartTravel[id] = 2 * (this.vp.logicalW * 0.5 + g.tuning.cartSpawnOffsetPx);
            this.cartPassLeft[id] = passes - 1;
          }
        }
        break;
      }
      case 'chain': {
        let fromX = this.px; let fromY = this.py;
        let jumpRange = w.range;
        let visited = 0;
        // 2차 변형(만년필 잉크 채찍) · 합체 「먹빛 전신 회선」: 번개 대신 잉크빛 채찍 빔(kind 2)을 그린다
        const chainBeamKind = this.weaponTag[idx] === WEAPON_TAG_INK_WHIP || fusion !== null ? 2 : 1;
        const maxChain = Math.min(w.chain + levelBonus + (evo ? evo.chainBonus : fusion ? fusion.chainBonus : 0),
          g.tuning.maxChainTargets, this.chainVisited.length);
        // 연쇄 피해 감쇠 — 무기 chainFalloff(기본 1 = 감쇠 없음). 합체는 점프마다 95% (감쇠 5%)
        const falloff = w.chainFalloff ?? 1;
        let jumpMul = 1;
        for (let c = 0; c < maxChain; c++) {
          const target = this.nearestUnvisited(fromX, fromY, jumpRange, visited);
          if (target === -1) break; // -1 = 목표 없음 · -(id+2) = 파괴 오브젝트
          this.chainVisited[visited++] = target;
          const jumpDmg = dmg * jumpMul;
          jumpMul *= falloff;
          if (target >= 0) {
            this.addBeam(fromX, fromY, this.enemies.x[target], this.enemies.y[target], chainBeamKind,
              enhanced);
            fromX = this.enemies.x[target]; fromY = this.enemies.y[target];
            jumpRange = w.blastRadius * areaMul;
            this.damageEnemy(target, jumpDmg, 0, 0, false, idx);
          } else {
            // 번개 연쇄가 파괴 오브젝트로 이어질 때
            const dIdx = -target - DESTRUCT_TARGET_OFFSET;
            const ds = this.destructibles;
            this.addBeam(fromX, fromY, ds.x[dIdx], ds.y[dIdx], chainBeamKind, enhanced);
            fromX = ds.x[dIdx]; fromY = ds.y[dIdx];
            jumpRange = w.blastRadius * areaMul;
            this.damageDestructible(dIdx, jumpDmg, idx);
          }
        }
        break;
      }
      case 'beam': {
        const target = this.highestHpEnemy(w.range);
        if (target === -1) return;
        if (target >= 0) {
          this.addBeam(this.px, this.py, this.enemies.x[target], this.enemies.y[target], 0,
            enhanced);
          this.damageEnemy(target, dmg, 0, 0, this.nextRand() < g.tuning.beamCritChance, idx);
        } else {
          const dIdx = -target - DESTRUCT_TARGET_OFFSET;
          const ds = this.destructibles;
          this.addBeam(this.px, this.py, ds.x[dIdx], ds.y[dIdx], 0, enhanced);
          this.damageDestructible(dIdx, dmg, idx, this.nextRand() < g.tuning.beamCritChance);
        }
        break;
      }
      case 'trail': {
        const slot = this.zones.spawnZone(this.px, this.py, w.radius * areaMul, w.ttlSec,
          dmg * g.tuning.trailDpsMultiplier, w.slowFactor);
        // 진화(만년필의 바다)·합체(먹빛 봉인 노선) 금테 표시 — 장판 풀 칸에 여부만 기억한다
        if (slot >= 0) {
          this.zoneEvolved[slot] = enhanced ? 1 : 0;
          this.zoneWeaponIdx[slot] = idx;
        }
        break;
      }
      case 'radial': {
        // 렌더 전용: 예전의 가로 직선 빔 대신 무기별 근접 이펙트를 그린다.
        // 판정·반경·데미지·넉백은 아래 aoeDamage 한 줄 그대로다.
        const radius = w.radius * areaMul;
        const evolved = this.evolved[idx] === 1;
        if (this.weaponTag[idx] === WEAPON_TAG_BIKE_BELL) {
          // 2차 변형(우편 자전거 벨): 즉시 1타 + 남은 (hits-1)타를 짧은 간격으로 예약해 "3연타" 충격파
          const hits = Math.max(1, Math.floor(w.hits ?? 1)) + (evo ? evo.countBonus : 0);
          this.ringBell(radius, dmg, w.knockback, evolved, idx);
          const left = hits - 1;
          if (left > 0) {
            let slot = -1; let oldest = -Infinity;
            for (let i = 0; i < MAX_VOLLEYS; i++) {
              if (this.volleyActive[i] === 0) { slot = i; break; }
              if (this.volleyTimer[i] > oldest) { oldest = this.volleyTimer[i]; slot = i; }
            }
            const interval = Math.max(0.02, w.hitIntervalSec ?? 0.12);
            this.volleyActive[slot] = 1; this.volleyLeft[slot] = left;
            this.volleyTimer[slot] = interval; this.volleyInterval[slot] = interval;
            this.volleyRadius[slot] = radius; this.volleyDamage[slot] = dmg;
            this.volleyKnockback[slot] = w.knockback; this.volleyWeaponIdx[slot] = idx;
            this.volleyEvolved[slot] = this.evolved[idx];
          }
          break;
        }
        if (w.id === 'postmark_stamp') {
          this.effects.spawn(EFFECT_STAMP, this.px, this.py, radius, 0.42, evolved, Math.random());
          this.squashPlayer(0.14); // PR #122: 도장 내려찍기 스쿼시 & 스트레치
        } else {
          this.effects.spawn(EFFECT_BLADE, this.px, this.py, radius, 0.34, evolved, Math.random());
        }
        this.aoeDamage(this.px, this.py, radius, dmg, w.knockback, 0, 0, idx);
        break;
      }
      case 'slowPulse': {
        // 렌더 전용: 모래시계·증기 우산은 기존에 시각 효과가 없었다.
        const radius = w.radius * areaMul;
        const evolved = this.evolved[idx] === 1;
        if (w.id === 'hourglass') {
          this.effects.spawn(EFFECT_HOURGLASS, this.px, this.py, radius, 0.62, evolved, Math.random());
        } else {
          this.effects.spawn(EFFECT_STEAM, this.px, this.py, radius, 0.5, evolved, Math.random());
        }
        this.aoeDamage(this.px, this.py, radius, dmg, 0, w.slowFactor, w.slowSec, idx);
        break;
      }
      /* ---- 무기 확장 1차 8종 (새 행동 축) ---- */
      case 'orbit': {
        // 회전 궤도 — 상시 회전(updateOrbitSweep)이 담당하고, 발사 타이머마다 즉시 한 번 더 훑는다.
        // 반경은 화면 규칙대로 70px 고정 (w.radius) — 진화는 궤도 수(countBonus)·피해 배율로 반영
        this.orbitSweepFor(idx, dmg, w.radius, w.count + bonus, w.knockback);
        break;
      }
      case 'boomerang': {
        const count = w.count + bonus;
        const target = this.nearestEnemy(this.px, this.py, w.range);
        let baseA: number;
        if (target !== -1) {
          const tx = target >= 0 ? this.enemies.x[target]
            : this.destructibles.x[-target - DESTRUCT_TARGET_OFFSET];
          const ty = target >= 0 ? this.enemies.y[target]
            : this.destructibles.y[-target - DESTRUCT_TARGET_OFFSET];
          baseA = Math.atan2(ty - this.py, tx - this.px);
        } else {
          baseA = Math.atan2(this.faceY, this.faceX);
        }
        const speed = w.projectileSpeed;
        const travel = w.range * areaMul; // 나가는 거리 — 돌아오는 길까지 함께 때린다
        for (let n = 0; n < count; n++) {
          const spread = count > 1 ? (n - (count - 1) / 2) * 0.28 : 0;
          const a = baseA + spread;
          this.spawnBoomerang(Math.cos(a) * speed, Math.sin(a) * speed,
            w.radius * areaMul, w.ttlSec, speed, travel, dmg, w.knockback, idx,
            this.evolved[idx] === 1);
        }
        break;
      }
      case 'mine': {
        // 발밑에 지뢰 1개 설치 — 최대 수(w.count + 보너스)를 넘으면 가장 오래된 지뢰를 교체
        const maxMines = Math.min(MAX_MINES, w.count + bonus);
        let active = 0; let oldest = -1; let oldestOrder = Infinity; let empty = -1;
        for (let i = 0; i < MAX_MINES; i++) {
          if (this.mineActive[i] === 0) { if (empty < 0) empty = i; continue; }
          active++;
          if (this.mineOrder[i] < oldestOrder) { oldestOrder = this.mineOrder[i]; oldest = i; }
        }
        const slot = active >= maxMines ? oldest : empty;
        if (slot >= 0) {
          this.mineActive[slot] = 1;
          this.mineX[slot] = this.px; this.mineY[slot] = this.py;
          this.mineArm[slot] = MINE_ARM_SEC; this.mineAge[slot] = 0;
          this.mineOrder[slot] = ++this.mineSerial;
          this.mineDamage[slot] = dmg; this.mineBlast[slot] = w.blastRadius * areaMul;
          this.mineTrigger[slot] = w.radius * areaMul; this.mineKnockback[slot] = w.knockback;
          this.mineWeaponIdx[slot] = idx; this.mineEvolved[slot] = this.evolved[idx];
        }
        break;
      }
      case 'summon': {
        // 소환 유닛은 1기 상한 유지(화면 규칙) — 레벨 보너스(4·7레벨)는 유닛 수가 아니라 공격 사거리로 반영한다
        // (보너스 1당 +25%: 320 → 400 → 480. areaMul의 레벨 보너스분(18%)은 여기서 빼 중복 가산을 막고,
        // 진화·합체 areaMul·분류함 areaPassiveMul은 그대로 곱한다)
        const count = 1;
        const evolved = enhanced;
        const atkRange = w.range * (1 + levelBonus * SUMMON_BONUS_RANGE_PER_LEVEL)
          * (evo ? evo.areaMul : fusion ? fusion.areaMul : 1) * this.areaPassiveMul;
        // 합체 「전국 집배망」: 소환체가 배달 노선 궤적을 따라 순찰한다 (노선이 없으면 기존 궤도)
        const patrol = fusion !== null && fusion.summonRouteBonus !== undefined;
        const routeBonus = patrol ? (fusion!.summonRouteBonus ?? 0) : 0;
        for (let k = 0; k < count; k++) {
          let ux: number; let uy: number;
          if (patrol) {
            this.computeSummonUnitPos(idx);
            ux = this.summonUnitX; uy = this.summonUnitY;
          } else {
            const a = this.gameTime * 1.1 + (k / count) * Math.PI * 2;
            ux = this.px + Math.cos(a) * SUMMON_ORBIT_RADIUS_PX;
            uy = this.py + Math.sin(a) * SUMMON_ORBIT_RADIUS_PX;
          }
          const target = this.nearestEnemy(ux, uy, atkRange);
          if (target === -1) continue;
          if (target >= 0) {
            const tx = this.enemies.x[target]; const ty = this.enemies.y[target];
            this.addBeam(ux, uy, tx, ty, 1, evolved);
            const dx = tx - ux; const dy = ty - uy;
            const d = Math.hypot(dx, dy) || 1;
            // 「전국 집배망」: 노선 위에 있는 적에게는 추가 피해 (summonRouteBonus)
            const hitDmg = routeBonus > 0 && this.isPointOnRoute(tx, ty) ? dmg * (1 + routeBonus) : dmg;
            this.damageEnemy(target, hitDmg,
              dx / d * w.knockback * g.tuning.knockbackDistanceFactor,
              dy / d * w.knockback * g.tuning.knockbackDistanceFactor, false, idx);
          } else {
            const dIdx = -target - DESTRUCT_TARGET_OFFSET;
            const ds = this.destructibles;
            this.addBeam(ux, uy, ds.x[dIdx], ds.y[dIdx], 1, evolved);
            this.damageDestructible(dIdx, dmg, idx);
          }
        }
        break;
      }
      case 'knockback': {
        // 플레이어 주변 AoE 충격파 — 넉백 거리 = w.knockback × knockbackDistanceFactor(0.12) × 우편 저울
        const radius = w.radius * areaMul;
        this.effects.spawn(EFFECT_STEAM, this.px, this.py, radius, 0.42, this.evolved[idx] === 1, Math.random());
        this.aoeDamage(this.px, this.py, radius, dmg, w.knockback, 0, 0, idx);
        this.startShake(3.3, 0.16);
        break;
      }
      case 'intercept': {
        // 2초마다 반경 INTERCEPT_RANGE_PX 안의 적 투사체를 가까운 것부터 count발까지 삭제 — 도장이 찍혀 지워지는 연출 필수
        const count = w.count + bonus;
        const evolved = this.evolved[idx] === 1;
        const rangeSq = INTERCEPT_RANGE_PX * INTERCEPT_RANGE_PX;
        for (let n = 0; n < count; n++) {
          const pr = this.projectiles;
          let best = -1; let bestSq = Infinity;
          for (let p = 0; p < pr.cap; p++) {
            if (pr.active[p] === 0 || pr.hostile[p] !== 1) continue;
            const dx = pr.x[p] - this.px; const dy = pr.y[p] - this.py;
            const dSq = dx * dx + dy * dy;
            if (dSq > rangeSq) continue; // 사거리 밖(화면 밖·보스 원거리 투사체)은 건드리지 않는다
            if (dSq < bestSq) { bestSq = dSq; best = p; }
          }
          if (best < 0) break;
          this.effects.spawn(EFFECT_STAMP, pr.x[best], pr.y[best], 45, 0.3, evolved, Math.random());
          const pc = this.cfg.particle;
          for (let k = 0; k < 6; k++) {
            const a = this.nextRand() * Math.PI * 2;
            const sp = pc.speedSpread * (0.25 + this.nextRand() * 0.45);
            this.particles.spawn(pr.x[best], pr.y[best], Math.cos(a) * sp, Math.sin(a) * sp,
              pc.lifeMinSec + this.nextRand() * (pc.lifeMaxSec - pc.lifeMinSec),
              (this.nextRand() * this.cfg.colors.particles.length) | 0);
          }
          pr.release(best);
        }
        break;
      }
      case 'artillery': {
        // 화면(뷰포트) 무작위 위치에 count발 예약 — 짧은 낙하 지연 뒤 반경 폭발
        const count = w.count + bonus;
        const halfW = this.vp.logicalW * 0.5 * ARTILLERY_VIEW_SPREAD;
        const halfH = this.vp.logicalH * 0.5 * ARTILLERY_VIEW_SPREAD;
        for (let n = 0; n < count; n++) {
          const slot = this.artyCursor;
          this.artyCursor = (this.artyCursor + 1) % MAX_ARTILLERY;
          this.artyActive[slot] = 1;
          this.artyX[slot] = this.px + (this.nextRand() * 2 - 1) * halfW;
          this.artyY[slot] = this.py + (this.nextRand() * 2 - 1) * halfH;
          this.artyTtl[slot] = ARTILLERY_FALL_SEC; this.artyTotal[slot] = ARTILLERY_FALL_SEC;
          this.artyDamage[slot] = dmg; this.artyRadius[slot] = w.blastRadius * areaMul;
          this.artyKnockback[slot] = w.knockback; this.artyWeaponIdx[slot] = idx;
          this.artyEvolved[slot] = this.evolved[idx];
        }
        break;
      }
      case 'route-link': {
        // 현재 배달 노선 궤적(+현재 위치)이 고리 조건을 만족할 때만 고리 안 적을 지속 피해
        const area = this.routeLinkPolygon();
        if (area <= 0) { this.linkLoopActive = false; break; }
        this.linkLoopActive = true;
        // 피해는 고리 면적 비례 (기준 면적 4000px² = 1배, 최대 1.5배)
        const factor = Math.min(ROUTE_LINK_MAX_AREA_FACTOR,
          Math.max(1, area / ROUTE_LINK_AREA_UNIT_PX2));
        this.aoePolygonDamage(this.linkPolyX, this.linkPolyY, this.linkPolyCount, dmg * factor, idx);
        break;
      }
      /* ---- 무기 확장 3차(Wave 3) 8종 (신규 행동 축) ---- */
      case 'bounce': {
        const count = w.count + bonus;
        const target = this.nearestEnemy(this.px, this.py, w.range);
        let baseA: number;
        if (target !== -1) {
          const tx = target >= 0 ? this.enemies.x[target]
            : this.destructibles.x[-target - DESTRUCT_TARGET_OFFSET];
          const ty = target >= 0 ? this.enemies.y[target]
            : this.destructibles.y[-target - DESTRUCT_TARGET_OFFSET];
          baseA = Math.atan2(ty - this.py, tx - this.px);
        } else {
          baseA = this.nextRand() * Math.PI * 2;
        }
        const spd = w.projectileSpeed * (enhanced ? 1.15 : 1);
        const bounces = w.pierce + pierceBonus;
        for (let n = 0; n < count; n++) {
          const slot = this.bounceCursor;
          this.bounceCursor = (this.bounceCursor + 1) % MAX_BOUNCE;
          const a = baseA + (n - (count - 1) / 2) * 0.35;
          this.bounceActive[slot] = 1;
          this.bounceX[slot] = this.px; this.bounceY[slot] = this.py;
          this.bounceVx[slot] = Math.cos(a) * spd; this.bounceVy[slot] = Math.sin(a) * spd;
          this.bounceR[slot] = w.radius * areaMul;
          this.bounceTtl[slot] = w.ttlSec;
          this.bounceDmg[slot] = dmg; this.bounceKb[slot] = w.knockback;
          this.bounceLeft[slot] = bounces;
          this.bounceWeaponIdx[slot] = idx; this.bounceEvolved[slot] = enhanced ? 1 : 0;
          this.bounceLastEnemy[slot] = -1;
        }
        break;
      }
      case 'vortex': {
        const count = w.count + countBonus;
        const target = this.nearestEnemy(this.px, this.py, w.range);
        let tx = this.px + this.faceX * 165;
        let ty = this.py + this.faceY * 165;
        if (target !== -1) {
          tx = target >= 0 ? this.enemies.x[target]
            : this.destructibles.x[-target - DESTRUCT_TARGET_OFFSET];
          ty = target >= 0 ? this.enemies.y[target]
            : this.destructibles.y[-target - DESTRUCT_TARGET_OFFSET];
        }
        for (let n = 0; n < count; n++) {
          const slot = this.vortexCursor;
          this.vortexCursor = (this.vortexCursor + 1) % MAX_VORTEX;
          const ox = n === 0 ? 0 : (this.nextRand() * 2 - 1) * 135;
          const oy = n === 0 ? 0 : (this.nextRand() * 2 - 1) * 135;
          this.vortexActive[slot] = 1;
          this.vortexX[slot] = tx + ox; this.vortexY[slot] = ty + oy;
          this.vortexR[slot] = w.radius * areaMul;
          this.vortexTtl[slot] = w.ttlSec; this.vortexTotal[slot] = w.ttlSec;
          this.vortexDmg[slot] = dmg; this.vortexTickCd[slot] = 0.05;
          this.vortexSlow[slot] = w.slowFactor; this.vortexSlowSec[slot] = w.slowSec;
          this.vortexWeaponIdx[slot] = idx; this.vortexEvolved[slot] = enhanced ? 1 : 0;
        }
        break;
      }
      case 'aura': {
        const r = w.radius * areaMul;
        this.aoeDamage(this.px, this.py, r, dmg, w.knockback, w.slowFactor, w.slowSec, idx);
        break;
      }
      case 'turret': {
        const maxTurrets = Math.min(MAX_TURRETS, w.count + bonus);
        let active = 0; let oldest = -1; let oldestOrder = Infinity; let empty = -1;
        for (let i = 0; i < MAX_TURRETS; i++) {
          if (this.turretActive[i] === 0) { if (empty < 0) empty = i; continue; }
          active++;
          if (this.turretOrder[i] < oldestOrder) { oldestOrder = this.turretOrder[i]; oldest = i; }
        }
        const slot = active >= maxTurrets ? oldest : empty;
        if (slot >= 0) {
          this.turretActive[slot] = 1;
          this.turretX[slot] = this.px; this.turretY[slot] = this.py;
          this.turretTtl[slot] = w.ttlSec; this.turretTotal[slot] = w.ttlSec;
          this.turretFireInterval[slot] = TURRET_FIRE_INTERVAL_SEC * (enhanced ? 0.72 : 1);
          this.turretFireCd[slot] = 0.15;
          this.turretRange[slot] = w.range * areaMul;
          this.turretDmg[slot] = dmg;
          this.turretSpeed[slot] = w.projectileSpeed;
          this.turretKb[slot] = w.knockback;
          this.turretPierce[slot] = w.pierce + pierceBonus;
          this.turretOrder[slot] = ++this.turretSerial;
          this.turretWeaponIdx[slot] = idx;
          this.turretEvolved[slot] = enhanced ? 1 : 0;
        }
        break;
      }
      case 'slash': {
        const target = this.nearestEnemy(this.px, this.py, w.range * areaMul);
        let baseA: number;
        if (target !== -1) {
          const tx = target >= 0 ? this.enemies.x[target]
            : this.destructibles.x[-target - DESTRUCT_TARGET_OFFSET];
          const ty = target >= 0 ? this.enemies.y[target]
            : this.destructibles.y[-target - DESTRUCT_TARGET_OFFSET];
          baseA = Math.atan2(ty - this.py, tx - this.px);
        } else {
          baseA = Math.atan2(this.faceY, this.faceX);
        }
        const r = w.radius * areaMul;
        const half = w.fanHalfAngleRad ?? 0.95;
        const swings = Math.min(4, w.count + countBonus + (levelBonus >= 2 ? 1 : 0));
        for (let s = 0; s < swings; s++) {
          const a = baseA + (s / swings) * Math.PI * 2;
          this.executeSlashArc(this.px, this.py, a, r, half, dmg, w.knockback, idx, enhanced);
        }
        break;
      }
      case 'arc': {
        const count = w.count + bonus;
        const target = this.nearestEnemy(this.px, this.py, w.range);
        let dirX = this.faceX >= 0 ? 1 : -1;
        if (target !== -1) {
          const tx = target >= 0 ? this.enemies.x[target]
            : this.destructibles.x[-target - DESTRUCT_TARGET_OFFSET];
          dirX = tx >= this.px ? 1 : -1;
        }
        const spd = w.projectileSpeed;
        const pierce = w.pierce + (evo ? evo.pierceBonus : 0);
        for (let n = 0; n < count; n++) {
          const slot = this.arcCursor;
          this.arcCursor = (this.arcCursor + 1) % MAX_ARCS;
          const spread = (n - (count - 1) / 2) * 0.28;
          const vx = (dirX * (0.55 + spread * 0.45) + (this.nextRand() - 0.5) * 0.12) * spd;
          const vy = -(1.15 + Math.abs(spread) * 0.15) * spd;
          this.arcActive[slot] = 1;
          this.arcX[slot] = this.px; this.arcY[slot] = this.py;
          this.arcVx[slot] = vx; this.arcVy[slot] = vy;
          this.arcR[slot] = w.radius * areaMul;
          this.arcBlast[slot] = w.blastRadius * areaMul;
          this.arcTtl[slot] = w.ttlSec;
          this.arcDmg[slot] = dmg; this.arcKb[slot] = w.knockback;
          this.arcPierce[slot] = pierce;
          this.arcWeaponIdx[slot] = idx; this.arcEvolved[slot] = enhanced ? 1 : 0;
          this.arcLastEnemy[slot] = -1;
        }
        break;
      }
      case 'spiral': {
        const count = w.count + bonus;
        const baseA = this.gameTime * 1.7;
        const pierce = w.pierce + (evo ? evo.pierceBonus : 0);
        for (let n = 0; n < count; n++) {
          const slot = this.spiralCursor;
          this.spiralCursor = (this.spiralCursor + 1) % MAX_SPIRALS;
          this.spiralActive[slot] = 1;
          this.spiralOx[slot] = this.px; this.spiralOy[slot] = this.py;
          this.spiralAngle[slot] = baseA + (n / count) * Math.PI * 2;
          this.spiralDist[slot] = 24;
          this.spiralAngSpd[slot] = SPIRAL_ANGULAR_SPEED * (enhanced ? 1.2 : 1);
          this.spiralRadSpd[slot] = w.projectileSpeed;
          this.spiralR[slot] = w.radius * areaMul;
          this.spiralTtl[slot] = w.ttlSec;
          this.spiralDmg[slot] = dmg; this.spiralKb[slot] = w.knockback;
          this.spiralPierce[slot] = pierce;
          this.spiralWeaponIdx[slot] = idx; this.spiralEvolved[slot] = enhanced ? 1 : 0;
          this.spiralLastEnemy[slot] = -1;
        }
        break;
      }
      case 'ricochet': {
        const target = this.nearestEnemy(this.px, this.py, w.range);
        if (target === -1) return;
        const tx = target >= 0 ? this.enemies.x[target]
          : this.destructibles.x[-target - DESTRUCT_TARGET_OFFSET];
        const ty = target >= 0 ? this.enemies.y[target]
          : this.destructibles.y[-target - DESTRUCT_TARGET_OFFSET];
        const baseA = Math.atan2(ty - this.py, tx - this.px);
        const count = w.count + countBonus + (levelBonus >= 2 ? 1 : 0);
        const bounces = w.chain + levelBonus + chainBonus;
        const spd = w.projectileSpeed * (enhanced ? 1.15 : 1);
        for (let n = 0; n < count; n++) {
          const slot = this.ricoCursor;
          this.ricoCursor = (this.ricoCursor + 1) % MAX_RICOCHETS;
          const a = baseA + (n - (count - 1) / 2) * 0.22;
          this.ricoActive[slot] = 1;
          this.ricoX[slot] = this.px; this.ricoY[slot] = this.py;
          this.ricoVx[slot] = Math.cos(a) * spd; this.ricoVy[slot] = Math.sin(a) * spd;
          this.ricoSpeed[slot] = spd;
          this.ricoR[slot] = w.radius * areaMul;
          this.ricoTtl[slot] = w.ttlSec;
          this.ricoDmg[slot] = dmg; this.ricoKb[slot] = w.knockback;
          this.ricoRange[slot] = w.blastRadius * areaMul;
          this.ricoLeft[slot] = bounces;
          this.ricoWeaponIdx[slot] = idx; this.ricoEvolved[slot] = enhanced ? 1 : 0;
          this.ricoLastEnemy[slot] = -1;
        }
        break;
      }
      /* ---- 무기 확장 4차(Wave 4) 8종 (전략·상태이상 행동 축) ---- */
      case 'tether': {
        const maxPoles = Math.min(MAX_POLES, w.count + bonus);
        let active = 0; let oldest = -1; let oldestOrder = Infinity; let empty = -1;
        for (let i = 0; i < MAX_POLES; i++) {
          if (this.poleActive[i] === 0) { if (empty < 0) empty = i; continue; }
          active++;
          if (this.poleOrder[i] < oldestOrder) { oldestOrder = this.poleOrder[i]; oldest = i; }
        }
        const slot = active >= maxPoles ? oldest : empty;
        if (slot >= 0) {
          this.poleActive[slot] = 1;
          this.poleX[slot] = this.px; this.poleY[slot] = this.py;
          this.poleTtl[slot] = w.ttlSec; this.poleTotal[slot] = w.ttlSec;
          this.poleDmg[slot] = dmg; this.poleTickCd[slot] = 0.05;
          this.poleOrder[slot] = ++this.poleSerial;
          this.poleWeaponIdx[slot] = idx; this.poleEvolved[slot] = enhanced ? 1 : 0;
        }
        break;
      }
      case 'sweep': {
        const count = Math.min(4, w.count + countBonus + (levelBonus >= 2 ? 1 : 0));
        const baseA = this.gameTime * 1.3;
        const len = w.radius * areaMul;
        const angSpd = (Math.PI * 2 / Math.max(0.5, w.ttlSec)) * (enhanced ? 1.25 : 1);
        for (let n = 0; n < count; n++) {
          const slot = this.sweepCursor;
          this.sweepCursor = (this.sweepCursor + 1) % MAX_SWEEPS;
          this.sweepActive[slot] = 1;
          this.sweepAngle[slot] = baseA + (n / count) * Math.PI * 2;
          this.sweepAngSpd[slot] = angSpd;
          this.sweepLen[slot] = len;
          this.sweepTtl[slot] = w.ttlSec; this.sweepTotal[slot] = w.ttlSec;
          this.sweepTickCd[slot] = 0.02;
          this.sweepDmg[slot] = dmg; this.sweepKb[slot] = w.knockback;
          this.sweepWeaponIdx[slot] = idx; this.sweepEvolved[slot] = enhanced ? 1 : 0;
        }
        break;
      }
      case 'flame': {
        const target = this.nearestEnemy(this.px, this.py, w.range * areaMul);
        let baseA: number;
        if (target !== -1) {
          const tx = target >= 0 ? this.enemies.x[target]
            : this.destructibles.x[-target - DESTRUCT_TARGET_OFFSET];
          const ty = target >= 0 ? this.enemies.y[target]
            : this.destructibles.y[-target - DESTRUCT_TARGET_OFFSET];
          baseA = Math.atan2(ty - this.py, tx - this.px);
        } else {
          baseA = Math.atan2(this.faceY, this.faceX);
        }
        const count = w.count + levelBonus * 2 + (evo ? evo.countBonus : 0);
        const half = w.fanHalfAngleRad ?? 0.42;
        const pierce = w.pierce + (evo ? evo.pierceBonus : 0);
        for (let n = 0; n < count; n++) {
          const a = baseA + (this.nextRand() * 2 - 1) * half;
          const spd = w.projectileSpeed * (0.8 + this.nextRand() * 0.4);
          const pid = pr.spawn(this.px, this.py, Math.cos(a) * spd, Math.sin(a) * spd,
            w.radius * areaMul, w.ttlSec * (0.75 + this.nextRand() * 0.35));
          if (pid < 0) break;
          pr.weaponIdx[pid] = idx; pr.evolved[pid] = enhanced ? 1 : 0;
          pr.damage[pid] = dmg; pr.pierce[pid] = pierce; pr.knockback[pid] = w.knockback;
        }
        break;
      }
      case 'cluster': {
        const target = this.nearestEnemy(this.px, this.py, w.range);
        if (target === -1) return;
        const tx = target >= 0 ? this.enemies.x[target]
          : this.destructibles.x[-target - DESTRUCT_TARGET_OFFSET];
        const ty = target >= 0 ? this.enemies.y[target]
          : this.destructibles.y[-target - DESTRUCT_TARGET_OFFSET];
        const a = Math.atan2(ty - this.py, tx - this.px);
        const slot = this.clusterCursor;
        this.clusterCursor = (this.clusterCursor + 1) % MAX_CLUSTERS;
        this.clusterActive[slot] = 1;
        this.clusterX[slot] = this.px; this.clusterY[slot] = this.py;
        this.clusterVx[slot] = Math.cos(a) * w.projectileSpeed;
        this.clusterVy[slot] = Math.sin(a) * w.projectileSpeed;
        this.clusterR[slot] = w.radius * areaMul;
        this.clusterBlast[slot] = w.blastRadius * areaMul;
        this.clusterSubCount[slot] = Math.min(10, w.count + levelBonus + countBonus);
        this.clusterTtl[slot] = w.ttlSec;
        this.clusterDmg[slot] = dmg; this.clusterKb[slot] = w.knockback;
        this.clusterWeaponIdx[slot] = idx; this.clusterEvolved[slot] = enhanced ? 1 : 0;
        break;
      }
      case 'mark': {
        const maxTargets = Math.min(this.chainVisited.length, w.count + levelBonus + countBonus);
        const r = w.range * areaMul;
        let visited = 0;
        for (let k = 0; k < maxTargets; k++) {
          const target = this.nearestUnvisited(this.px, this.py, r, visited);
          if (target === -1) break;
          this.chainVisited[visited++] = target;
          if (target >= 0) {
            const ex = this.enemies.x[target]; const ey = this.enemies.y[target];
            this.addBeam(this.px, this.py, ex, ey, 0, enhanced);
            if (this.enemyMarkTimer[target] > 0) {
              // 표식 처형 폭발!
              this.enemyMarkTimer[target] = 0;
              this.effects.spawn(EFFECT_STAMP, ex, ey, w.blastRadius * areaMul, 0.32, enhanced, Math.random());
              this.aoeDamage(ex, ey, w.blastRadius * areaMul, dmg * 1.45, w.knockback, w.slowFactor, w.slowSec, idx);
            } else {
              this.enemyMarkTimer[target] = w.ttlSec;
              this.damageEnemy(target, dmg, 0, 0, false, idx);
            }
          } else {
            const dIdx = -target - DESTRUCT_TARGET_OFFSET;
            this.addBeam(this.px, this.py, this.destructibles.x[dIdx], this.destructibles.y[dIdx], 0, enhanced);
            this.damageDestructible(dIdx, dmg, idx);
          }
        }
        break;
      }
      case 'wipe': {
        const r = w.radius * areaMul;
        this.effects.spawn(EFFECT_STAMP, this.px, this.py, r, 0.52, enhanced, Math.random());
        this.aoeDamage(this.px, this.py, r, dmg, w.knockback, w.slowFactor, w.slowSec, idx);
        this.startShake(4.8, 0.22);
        this.squashPlayer(0.16); // PR #122: 파동 내려찍기 스쿼시 & 스트레치
        break;
      }
      case 'pendulum': {
        const count = Math.min(2, w.count + countBonus);
        const baseA = Math.atan2(this.faceY, this.faceX);
        const len = w.radius * areaMul;
        const headR = w.blastRadius * areaMul;
        for (let n = 0; n < count; n++) {
          const slot = this.pendCursor;
          this.pendCursor = (this.pendCursor + 1) % MAX_PENDULUMS;
          this.pendActive[slot] = 1;
          this.pendBaseAngle[slot] = baseA + n * Math.PI;
          this.pendPhase[slot] = -Math.PI * 0.5;
          this.pendLen[slot] = len;
          this.pendHeadR[slot] = headR;
          this.pendTtl[slot] = w.ttlSec; this.pendTotal[slot] = w.ttlSec;
          this.pendTickCd[slot] = 0.02;
          this.pendDmg[slot] = dmg; this.pendKb[slot] = w.knockback;
          this.pendWeaponIdx[slot] = idx; this.pendEvolved[slot] = enhanced ? 1 : 0;
        }
        break;
      }
      case 'decoy': {
        const count = Math.min(MAX_DECOYS, w.count + countBonus);
        for (let n = 0; n < count; n++) {
          const slot = this.decoyCursor;
          this.decoyCursor = (this.decoyCursor + 1) % MAX_DECOYS;
          const ox = n === 0 ? 0 : (this.nextRand() * 2 - 1) * 105;
          const oy = n === 0 ? 0 : (this.nextRand() * 2 - 1) * 105;
          this.decoyActive[slot] = 1;
          this.decoyX[slot] = this.px + ox; this.decoyY[slot] = this.py + oy;
          this.decoyTtl[slot] = w.ttlSec; this.decoyTotal[slot] = w.ttlSec;
          this.decoyPullR[slot] = w.radius * areaMul;
          this.decoyBlastR[slot] = w.blastRadius * areaMul;
          this.decoyDmg[slot] = dmg; this.decoyKb[slot] = w.knockback;
          this.decoyWeaponIdx[slot] = idx; this.decoyEvolved[slot] = enhanced ? 1 : 0;
        }
        break;
      }
    }
  }

  /* ---------------- 무기 확장 1차 8종 동작 ---------------- */

  /** 궤도 무기 전부를 현재 레벨·진화·합체 기준으로 한 번 훑는다 (매 고정 스텝 — 상시 회전). */
  private updateOrbitSweep(): void {
    const g = this.cfg.game;
    for (let idx = 0; idx < g.weapons.length; idx++) {
      const w = g.weapons[idx];
      if (w.behavior !== 'orbit' || this.weaponLevel[idx] === 0) continue;
      const lv = this.weaponLevel[idx];
      const evo = this.evolved[idx] === 1 ? this.evolutionByWeapon[idx] : null;
      const fusion = this.fusionByWeapon[idx];
      const dmg = w.damage * g.growthDamage[lv - 1]
        * (evo ? evo.damageMul : fusion ? fusion.damageMul : 1);
      const levelBonus = (lv >= g.tuning.bonusLevelA ? 1 : 0) + (lv >= g.tuning.bonusLevelB ? 1 : 0);
      const bonus = levelBonus + (evo ? evo.countBonus : fusion ? fusion.countBonus : 0);
      // 궤도 반경은 70px 고정 (화면 규칙) — 궤도 수·피해에 진화·합체 보정을 반영
      this.orbitSweepFor(idx, dmg, w.radius, w.count + bonus, w.knockback);
    }
  }

  /** 궤도체 각각이 닿은 적에게 피해 — 같은 적은 ORBIT_HIT_INTERVAL_SEC 마다 한 번. */
  private orbitSweepFor(idx: number, dmg: number, radius: number, count: number,
    knockback: number): void {
    const en = this.enemies;
    const grid = this.enemyGrid;
    const shift = grid.cellShift;
    const cellSize = this.cfg.grid.cellSize;
    const kf = this.cfg.game.tuning.knockbackDistanceFactor;
    const bodyR = 24; // 궤도체 판정 반경(px)
    // 합체 「반송 우편함 요새」: 궤도 열쇠가 적 투사체를 요격한다 (fusions[].orbitInterceptCooldownSec 주기)
    const fusion = this.fusionByWeapon[idx];
    const interceptCd = fusion ? fusion.orbitInterceptCooldownSec : undefined;
    const pr = this.projectiles;
    for (let k = 0; k < count; k++) {
      const a = this.gameTime * ORBIT_ANGULAR_SPEED + (k / count) * Math.PI * 2;
      const ox = this.px + Math.cos(a) * radius;
      const oy = this.py + Math.sin(a) * radius;
      // 키에 닿은 적 투사체 요격 — 닿는 순간 도장이 찍혀 지워진다 (아군 투사체·공격은 그대로)
      if (interceptCd !== undefined && this.orbitInterceptTimer[idx] <= 0) {
        let best = -1; let bestSq = Infinity;
        for (let p = 0; p < pr.cap; p++) {
          if (pr.active[p] === 0 || pr.hostile[p] !== 1) continue;
          const pdx = pr.x[p] - ox; const pdy = pr.y[p] - oy;
          const rr = bodyR + pr.radius[p] + ORBIT_INTERCEPT_PAD_PX;
          const dSq = pdx * pdx + pdy * pdy;
          if (dSq <= rr * rr && dSq < bestSq) { bestSq = dSq; best = p; }
        }
        if (best >= 0) {
          this.effects.spawn(EFFECT_STAMP, pr.x[best], pr.y[best], 45, 0.3, true, Math.random());
          const pc = this.cfg.particle;
          for (let q = 0; q < 6; q++) {
            const pa = this.nextRand() * Math.PI * 2;
            const sp = pc.speedSpread * (0.25 + this.nextRand() * 0.45);
            this.particles.spawn(pr.x[best], pr.y[best], Math.cos(pa) * sp, Math.sin(pa) * sp,
              pc.lifeMinSec + this.nextRand() * (pc.lifeMaxSec - pc.lifeMinSec),
              (this.nextRand() * this.cfg.colors.particles.length) | 0);
          }
          pr.release(best);
          this.orbitInterceptTimer[idx] = interceptCd;
        }
      }
      const baseCx = Math.floor(ox) >> shift; const baseCy = Math.floor(oy) >> shift;
      const range = Math.max(1, Math.ceil(bodyR / cellSize));
      for (let cy = baseCy - range; cy <= baseCy + range; cy++) {
        for (let cx = baseCx - range; cx <= baseCx + range; cx++) {
          let j = grid.getHead(cx, cy);
          while (j !== -1) {
            const next = grid.nextNode[j];
            if (en.active[j] === 1 && this.orbitHitCd[j] <= 0 &&
              grid.entityCellX[j] === cx && grid.entityCellY[j] === cy) {
              const dx = en.x[j] - ox; const dy = en.y[j] - oy;
              const sumR = en.radius[j] + bodyR;
              if (dx * dx + dy * dy <= sumR * sumR) {
                this.orbitHitCd[j] = ORBIT_HIT_INTERVAL_SEC;
                const ex = en.x[j] - this.px; const ey = en.y[j] - this.py;
                const d = Math.max(1, Math.hypot(ex, ey));
                this.damageEnemy(j, dmg, ex / d * knockback * kf, ey / d * knockback * kf, false, idx);
              }
            }
            j = next;
          }
        }
      }
    }
  }

  private spawnBoomerang(vx: number, vy: number, radius: number, ttl: number, speed: number,
    travel: number, damage: number, knockback: number, weaponIdx: number, evolved: boolean): number {
    // 링 버퍼: 가득 차면 가장 오래된 칸을 덮어쓴다
    const id = this.boomCursor;
    this.boomCursor = (this.boomCursor + 1) % MAX_BOOMERANGS;
    this.boomActive[id] = 1;
    this.boomX[id] = this.px; this.boomY[id] = this.py;
    this.boomVx[id] = vx; this.boomVy[id] = vy;
    this.boomTtl[id] = ttl; this.boomOutLeft[id] = travel;
    this.boomSpeed[id] = speed; this.boomDamage[id] = damage;
    this.boomRadius[id] = radius; this.boomKnockback[id] = knockback;
    this.boomPhase[id] = 0; this.boomWeaponIdx[id] = weaponIdx;
    this.boomEvolved[id] = evolved ? 1 : 0;
    this.boomHitCount[id] = 0;
    return id;
  }

  private boomHasHit(p: number, targetId: number): boolean {
    const base = p * BOOMERANG_HIT_MAX;
    const n = this.boomHitCount[p];
    for (let i = 0; i < n; i++) if (this.boomHitIds[base + i] === targetId) return true;
    return false;
  }

  private boomRecordHit(p: number, targetId: number): void {
    const n = this.boomHitCount[p];
    if (n < BOOMERANG_HIT_MAX) {
      this.boomHitIds[p * BOOMERANG_HIT_MAX + n] = targetId;
      this.boomHitCount[p] = n + 1;
    }
  }

  /** 반송 엽서 왕복 — 나가서 travel 만큼 간 뒤 플레이어에게 유도로 돌아온다 (관통 ∞, 왕복 각각 피해). */
  private updateBoomerangs(dt: number): void {
    const g = this.cfg.game;
    const en = this.enemies;
    const grid = this.enemyGrid;
    const shift = grid.cellShift;
    const kf = g.tuning.knockbackDistanceFactor;
    const ds = this.destructibles;
    for (let p = 0; p < MAX_BOOMERANGS; p++) {
      if (this.boomActive[p] === 0) continue;
      this.boomTtl[p] -= dt;
      if (this.boomTtl[p] <= 0) { this.boomActive[p] = 0; continue; }
      if (this.boomPhase[p] === 0) {
        const step = this.boomSpeed[p] * dt;
        this.boomX[p] += this.boomVx[p] * dt;
        this.boomY[p] += this.boomVy[p] * dt;
        this.boomOutLeft[p] -= step;
        if (this.boomOutLeft[p] <= 0) {
          // 꺾어서 플레이어에게 돌아온다 — 돌아올 때 같은 적을 다시 때린다
          this.boomPhase[p] = 1;
          this.boomHitCount[p] = 0;
        }
      } else {
        const dx = this.px - this.boomX[p];
        const dy = this.py - this.boomY[p];
        const d = Math.hypot(dx, dy) || 1;
        if (d <= BOOMERANG_RETURN_RADIUS_PX) { this.boomActive[p] = 0; continue; }
        this.boomVx[p] = dx / d * this.boomSpeed[p];
        this.boomVy[p] = dy / d * this.boomSpeed[p];
        this.boomX[p] += this.boomVx[p] * dt;
        this.boomY[p] += this.boomVy[p] * dt;
      }
      const spd = Math.hypot(this.boomVx[p], this.boomVy[p]) || 1;
      const kx = this.boomVx[p] / spd * this.boomKnockback[p] * kf;
      const ky = this.boomVy[p] / spd * this.boomKnockback[p] * kf;
      const pcx = Math.floor(this.boomX[p]) >> shift;
      const pcy = Math.floor(this.boomY[p]) >> shift;
      for (let oy = -1; oy <= 1; oy++) {
        const cy = pcy + oy;
        for (let ox = -1; ox <= 1; ox++) {
          const cx = pcx + ox;
          let j = grid.getHead(cx, cy);
          while (j !== -1) {
            const next = grid.nextNode[j];
            if (en.active[j] === 1 && grid.entityCellX[j] === cx && grid.entityCellY[j] === cy
              && !this.boomHasHit(p, j)) {
              const dx = en.x[j] - this.boomX[p]; const dy = en.y[j] - this.boomY[p];
              const sumR = en.radius[j] + this.boomRadius[p];
              if (dx * dx + dy * dy <= sumR * sumR) {
                this.boomRecordHit(p, j);
                this.damageEnemy(j, this.boomDamage[p], kx, ky, false, this.boomWeaponIdx[p]);
              }
            }
            j = next;
          }
        }
      }
      // 파괴 오브젝트도 같은 규칙 (코드 -(id+2))으로 때린다
      for (let d = 0; d < ds.cap; d++) {
        if (ds.active[d] === 0) continue;
        const code = -(d + DESTRUCT_TARGET_OFFSET);
        if (this.boomHasHit(p, code)) continue;
        const dx = ds.x[d] - this.boomX[p]; const dy = ds.y[d] - this.boomY[p];
        const sumR = ds.radius[d] + this.boomRadius[p];
        if (dx * dx + dy * dy <= sumR * sumR) {
          this.boomRecordHit(p, code);
          this.damageDestructible(d, this.boomDamage[p], this.boomWeaponIdx[p]);
        }
      }
    }
  }

  /** 등기 봉투 지뢰 — 무장(MINE_ARM_SEC) 뒤 적이 닿으면 폭발해 반경 피해. */
  private updateMines(dt: number): void {
    const en = this.enemies;
    for (let i = 0; i < MAX_MINES; i++) {
      if (this.mineActive[i] === 0) continue;
      this.mineAge[i] += dt;
      if (this.mineArm[i] > 0) { this.mineArm[i] -= dt; continue; }
      let trig = false;
      for (let j = 0; j < en.cap; j++) {
        if (en.active[j] === 0) continue;
        const dx = en.x[j] - this.mineX[i]; const dy = en.y[j] - this.mineY[i];
        const rr = this.mineTrigger[i] + en.radius[j] + MINE_TRIGGER_PAD_PX;
        if (dx * dx + dy * dy <= rr * rr) { trig = true; break; }
      }
      if (!trig) continue;
      this.mineActive[i] = 0;
      const x = this.mineX[i]; const y = this.mineY[i];
      const radius = this.mineBlast[i];
      this.effects.spawn(EFFECT_STAMP, x, y, radius, 0.36, this.mineEvolved[i] === 1, Math.random());
      const mw = this.mineWeaponIdx[i] >= 0 ? this.cfg.game.weapons[this.mineWeaponIdx[i]] : null;
      this.aoeDamage(x, y, radius, this.mineDamage[i], this.mineKnockback[i],
        mw ? mw.slowFactor : 0, mw ? mw.slowSec : 0, this.mineWeaponIdx[i]);
      this.startShake(3.75, 0.16);
    }
  }

  /** 항공 낙하 소포 — ARTILLERY_FALL_SEC 뒤 예약 지점에 반경 폭발. */
  private updateArtillery(dt: number): void {
    for (let i = 0; i < MAX_ARTILLERY; i++) {
      if (this.artyActive[i] === 0) continue;
      this.artyTtl[i] -= dt;
      if (this.artyTtl[i] > 0) continue;
      this.artyActive[i] = 0;
      const x = this.artyX[i]; const y = this.artyY[i]; const r = this.artyRadius[i];
      this.effects.spawn(EFFECT_STAMP, x, y, r, 0.38, this.artyEvolved[i] === 1, Math.random());
      this.aoeDamage(x, y, r, this.artyDamage[i], this.artyKnockback[i], 0, 0, this.artyWeaponIdx[i]);
      const pc = this.cfg.particle;
      for (let k = 0; k < 8; k++) {
        const a = this.nextRand() * Math.PI * 2;
        const sp = pc.speedSpread * (0.3 + this.nextRand() * 0.6);
        this.particles.spawn(x + Math.cos(a) * r * 0.3, y + Math.sin(a) * r * 0.3,
          Math.cos(a) * sp, Math.sin(a) * sp,
          pc.lifeMinSec + this.nextRand() * (pc.lifeMaxSec - pc.lifeMinSec),
          (this.nextRand() * this.cfg.colors.particles.length) | 0);
      }
      this.startShake(3.75, 0.16);
    }
  }

  /* ---------------- 무기 확장 2차 7종 동작 ---------------- */

  /** 우편 자전거 벨 한 타 — 플레이어 중심 충격파 + 황동 종소리 이펙트. */
  private ringBell(radius: number, dmg: number, knockback: number, evolved: boolean, idx: number): void {
    this.effects.spawn(EFFECT_BELL, this.px, this.py, radius, 0.26, evolved, Math.random());
    this.aoeDamage(this.px, this.py, radius, dmg, knockback, 0, 0, idx);
  }

  /**
   * 2차 파생 상태 갱신(매 고정 스텝): 테이프 감김 창 감쇠 + 우편 자전거 벨 예약 연속 타격.
   */
  private updateWave2(dt: number): void {
    // 소포 테이프 롤 — 적별 "감긴 창" 감쇠 (0보다 크면 다음 테이프 타격에 고정)
    const ts = this.tapeStick;
    for (let i = 0; i < ts.length; i++) {
      if (ts[i] > 0) ts[i] = Math.max(0, ts[i] - dt);
    }
    // 우편 자전거 벨 — 예약된 나머지 연타를 interval 간격으로 발동
    for (let i = 0; i < MAX_VOLLEYS; i++) {
      if (this.volleyActive[i] === 0) continue;
      this.volleyTimer[i] -= dt;
      while (this.volleyActive[i] === 1 && this.volleyTimer[i] <= 0) {
        this.ringBell(this.volleyRadius[i], this.volleyDamage[i], this.volleyKnockback[i],
          this.volleyEvolved[i] === 1, this.volleyWeaponIdx[i]);
        this.volleyLeft[i]--;
        if (this.volleyLeft[i] === 0) {
          this.volleyActive[i] = 0;
        } else {
          this.volleyTimer[i] += this.volleyInterval[i];
        }
      }
    }
  }

  /* ---------------- 무기 확장 3차(Wave 3) 8종 동작 ---------------- */

  /** 재단기 칼날(slash): (cx,cy) 기준 angle±half 부채꼴 안의 적·파괴 오브젝트를 베고 호 이펙트를 등록 */
  private executeSlashArc(cx: number, cy: number, angle: number, radius: number, halfAngle: number,
    damage: number, knockback: number, weaponIdx: number, evolved: boolean): void {
    const slot = this.slashCursor;
    this.slashCursor = (this.slashCursor + 1) % MAX_SLASHES;
    this.slashActive[slot] = 1;
    this.slashX[slot] = cx; this.slashY[slot] = cy;
    this.slashAngle[slot] = angle; this.slashR[slot] = radius;
    this.slashHalf[slot] = halfAngle;
    this.slashTtl[slot] = 0.24; this.slashTotal[slot] = 0.24;
    this.slashEvolved[slot] = evolved ? 1 : 0;

    const en = this.enemies;
    const grid = this.enemyGrid;
    const shift = grid.cellShift;
    const range = Math.max(1, Math.ceil(radius / this.cfg.grid.cellSize));
    const baseCx = Math.floor(cx) >> shift;
    const baseCy = Math.floor(cy) >> shift;
    const rSq = radius * radius;
    const cosHalf = Math.cos(halfAngle);
    const dirX = Math.cos(angle); const dirY = Math.sin(angle);
    const kf = this.cfg.game.tuning.knockbackDistanceFactor;
    for (let oy = -range; oy <= range; oy++) {
      const cyCell = baseCy + oy;
      for (let ox = -range; ox <= range; ox++) {
        const cxCell = baseCx + ox;
        let j = grid.getHead(cxCell, cyCell);
        while (j !== -1) {
          const next = grid.nextNode[j];
          if (en.active[j] === 1 && grid.entityCellX[j] === cxCell && grid.entityCellY[j] === cyCell) {
            const dx = en.x[j] - cx; const dy = en.y[j] - cy;
            const dSq = dx * dx + dy * dy;
            if (dSq <= rSq) {
              const d = Math.sqrt(dSq) || 1;
              const dot = (dx * dirX + dy * dirY) / d;
              if (dot >= cosHalf || d < 36) {
                this.damageEnemy(j, damage, dx / d * knockback * kf, dy / d * knockback * kf, false, weaponIdx);
              }
            }
          }
          j = next;
        }
      }
    }
    const ds = this.destructibles;
    if (ds.count > 0) {
      for (let d = 0; d < ds.cap; d++) {
        if (ds.active[d] === 0) continue;
        const dx = ds.x[d] - cx; const dy = ds.y[d] - cy;
        const dSq = dx * dx + dy * dy;
        if (dSq <= rSq) {
          const dist = Math.sqrt(dSq) || 1;
          if ((dx * dirX + dy * dirY) / dist >= cosHalf || dist < 36) {
            this.damageDestructible(d, damage, weaponIdx);
          }
        }
      }
    }
  }

  /** Wave 3 신규 8종 고정 스텝 업데이트 (할당 0) */
  private updateWave3(dt: number): void {
    const en = this.enemies;
    const grid = this.enemyGrid;
    const shift = grid.cellShift;
    const cellSize = this.cfg.grid.cellSize;
    const kf = this.cfg.game.tuning.knockbackDistanceFactor;
    const lw = this.vp.logicalW; const lh = this.vp.logicalH;
    const camX = this.px - lw * 0.5; const camY = this.py - lh * 0.5;

    // 1) 반송 고무공(bounce) — 화면 경계 반사 + 관통 타격
    for (let i = 0; i < MAX_BOUNCE; i++) {
      if (this.bounceActive[i] === 0) continue;
      this.bounceTtl[i] -= dt;
      if (this.bounceTtl[i] <= 0) { this.bounceActive[i] = 0; continue; }
      let nx = this.bounceX[i] + this.bounceVx[i] * dt;
      let ny = this.bounceY[i] + this.bounceVy[i] * dt;
      const r = this.bounceR[i];
      let bounced = false;
      if (nx < camX + r && this.bounceVx[i] < 0) { nx = camX + r; this.bounceVx[i] = -this.bounceVx[i]; bounced = true; }
      else if (nx > camX + lw - r && this.bounceVx[i] > 0) { nx = camX + lw - r; this.bounceVx[i] = -this.bounceVx[i]; bounced = true; }
      if (ny < camY + r && this.bounceVy[i] < 0) { ny = camY + r; this.bounceVy[i] = -this.bounceVy[i]; bounced = true; }
      else if (ny > camY + lh - r && this.bounceVy[i] > 0) { ny = camY + lh - r; this.bounceVy[i] = -this.bounceVy[i]; bounced = true; }
      if (bounced) {
        this.bounceLastEnemy[i] = -1;
        this.bounceLeft[i]--;
        if (this.bounceLeft[i] < 0) { this.bounceActive[i] = 0; continue; }
      }
      this.bounceX[i] = nx; this.bounceY[i] = ny;
      const cx0 = Math.floor(nx) >> shift; const cy0 = Math.floor(ny) >> shift;
      const cr = Math.max(1, Math.ceil(r / cellSize));
      const spd = Math.hypot(this.bounceVx[i], this.bounceVy[i]) || 1;
      for (let oy = -cr; oy <= cr; oy++) {
        for (let ox = -cr; ox <= cr; ox++) {
          let j = grid.getHead(cx0 + ox, cy0 + oy);
          while (j !== -1) {
            const next = grid.nextNode[j];
            if (en.active[j] === 1 && j !== this.bounceLastEnemy[i]
              && grid.entityCellX[j] === cx0 + ox && grid.entityCellY[j] === cy0 + oy) {
              const dx = en.x[j] - nx; const dy = en.y[j] - ny;
              const sumR = en.radius[j] + r;
              if (dx * dx + dy * dy <= sumR * sumR) {
                this.bounceLastEnemy[i] = j;
                this.damageEnemy(j, this.bounceDmg[i],
                  this.bounceVx[i] / spd * this.bounceKb[i] * kf,
                  this.bounceVy[i] / spd * this.bounceKb[i] * kf, false, this.bounceWeaponIdx[i]);
              }
            }
            j = next;
          }
        }
      }
      // 파괴 가능 오브젝트 충돌 (bounce)
      const dsB = this.destructibles;
      if (dsB.count > 0) {
        for (let d = 0; d < dsB.cap; d++) {
          if (dsB.active[d] === 0) continue;
          const hitCode = -(d + DESTRUCT_TARGET_OFFSET);
          if (this.bounceLastEnemy[i] === hitCode) continue;
          const dx = dsB.x[d] - nx; const dy = dsB.y[d] - ny;
          const sumR = dsB.radius[d] + r;
          if (dx * dx + dy * dy <= sumR * sumR) {
            this.bounceLastEnemy[i] = hitCode;
            this.damageDestructible(d, this.bounceDmg[i], this.bounceWeaponIdx[i]);
            break;
          }
        }
      }
    }

    // 2) 기송관 소용돌이(vortex) — 주변 적 흡인 + 주기 피해
    for (let i = 0; i < MAX_VORTEX; i++) {
      if (this.vortexActive[i] === 0) continue;
      this.vortexTtl[i] -= dt;
      if (this.vortexTtl[i] <= 0) { this.vortexActive[i] = 0; continue; }
      const vx = this.vortexX[i]; const vy = this.vortexY[i]; const r = this.vortexR[i];
      const rSq = r * r;
      const cx0 = Math.floor(vx) >> shift; const cy0 = Math.floor(vy) >> shift;
      const cr = Math.max(1, Math.ceil(r / cellSize));
      const pull = VORTEX_PULL_SPEED_PX * (this.vortexEvolved[i] === 1 ? 1.35 : 1) * dt;
      for (let oy = -cr; oy <= cr; oy++) {
        for (let ox = -cr; ox <= cr; ox++) {
          let j = grid.getHead(cx0 + ox, cy0 + oy);
          while (j !== -1) {
            const next = grid.nextNode[j];
            if (en.active[j] === 1 && grid.entityCellX[j] === cx0 + ox && grid.entityCellY[j] === cy0 + oy) {
              const dx = vx - en.x[j]; const dy = vy - en.y[j];
              const dSq = dx * dx + dy * dy;
              if (dSq > 36 && dSq <= rSq) {
                const d = Math.sqrt(dSq);
                const mul = en.boss[j] >= 0 ? 0.2 : (en.elite[j] === 1 ? 0.45 : 1);
                const step = Math.min(d - 6, pull * mul);
                en.x[j] += dx / d * step;
                en.y[j] += dy / d * step;
              }
            }
            j = next;
          }
        }
      }
      this.vortexTickCd[i] -= dt;
      if (this.vortexTickCd[i] <= 0) {
        this.vortexTickCd[i] = VORTEX_TICK_SEC;
        this.aoeDamage(vx, vy, r, this.vortexDmg[i], 0,
          this.vortexSlow[i], this.vortexSlowSec[i], this.vortexWeaponIdx[i]);
      }
    }

    // 3) 자동 분류 포탑(turret) — 사거리 내 최근접 적에게 자동 사격
    const pr = this.projectiles;
    for (let i = 0; i < MAX_TURRETS; i++) {
      if (this.turretActive[i] === 0) continue;
      this.turretTtl[i] -= dt;
      if (this.turretTtl[i] <= 0) { this.turretActive[i] = 0; continue; }
      this.turretFireCd[i] -= dt;
      if (this.turretFireCd[i] <= 0) {
        const tx = this.turretX[i]; const ty = this.turretY[i];
        const target = this.nearestEnemy(tx, ty, this.turretRange[i]);
        if (target !== -1) {
          const ex = target >= 0 ? en.x[target] : this.destructibles.x[-target - DESTRUCT_TARGET_OFFSET];
          const ey = target >= 0 ? en.y[target] : this.destructibles.y[-target - DESTRUCT_TARGET_OFFSET];
          const a = Math.atan2(ey - ty, ex - tx);
          const spd = this.turretSpeed[i];
          const pid = pr.spawn(tx, ty, Math.cos(a) * spd, Math.sin(a) * spd, 9, 1.1);
          if (pid >= 0) {
            pr.weaponIdx[pid] = this.turretWeaponIdx[i];
            pr.evolved[pid] = this.turretEvolved[i];
            pr.damage[pid] = this.turretDmg[i];
            pr.pierce[pid] = this.turretPierce[i];
            pr.knockback[pid] = this.turretKb[i];
          }
          this.turretFireCd[i] = this.turretFireInterval[i];
        } else {
          this.turretFireCd[i] = 0.15;
        }
      }
    }

    // 4) 재단기 칼날(slash) 시각 이펙트 수명 감쇠
    for (let i = 0; i < MAX_SLASHES; i++) {
      if (this.slashActive[i] === 0) continue;
      this.slashTtl[i] -= dt;
      if (this.slashTtl[i] <= 0) this.slashActive[i] = 0;
    }

    // 5) 황동 추(arc) — 중력 포물선 낙하 + 관통 + 종료 시 소형 충격파
    for (let i = 0; i < MAX_ARCS; i++) {
      if (this.arcActive[i] === 0) continue;
      this.arcTtl[i] -= dt;
      this.arcVy[i] += ARC_GRAVITY_PX * dt;
      const nx = this.arcX[i] + this.arcVx[i] * dt;
      const ny = this.arcY[i] + this.arcVy[i] * dt;
      this.arcX[i] = nx; this.arcY[i] = ny;
      const r = this.arcR[i];
      const cx0 = Math.floor(nx) >> shift; const cy0 = Math.floor(ny) >> shift;
      const cr = Math.max(1, Math.ceil(r / cellSize));
      const spd = Math.hypot(this.arcVx[i], this.arcVy[i]) || 1;
      let hitEnd = false;
      for (let oy = -cr; oy <= cr && !hitEnd; oy++) {
        for (let ox = -cr; ox <= cr && !hitEnd; ox++) {
          let j = grid.getHead(cx0 + ox, cy0 + oy);
          while (j !== -1) {
            const next = grid.nextNode[j];
            if (en.active[j] === 1 && j !== this.arcLastEnemy[i]
              && grid.entityCellX[j] === cx0 + ox && grid.entityCellY[j] === cy0 + oy) {
              const dx = en.x[j] - nx; const dy = en.y[j] - ny;
              const sumR = en.radius[j] + r;
              if (dx * dx + dy * dy <= sumR * sumR) {
                this.arcLastEnemy[i] = j;
                this.damageEnemy(j, this.arcDmg[i],
                  this.arcVx[i] / spd * this.arcKb[i] * kf,
                  this.arcVy[i] / spd * this.arcKb[i] * kf, false, this.arcWeaponIdx[i]);
                if (this.arcPierce[i] > 0) this.arcPierce[i]--;
                else { hitEnd = true; break; }
              }
            }
            j = next;
          }
        }
      }
      // 파괴 가능 오브젝트 충돌 (arc)
      if (!hitEnd && this.destructibles.count > 0) {
        const dsA = this.destructibles;
        for (let d = 0; d < dsA.cap; d++) {
          if (dsA.active[d] === 0) continue;
          const hitCode = -(d + DESTRUCT_TARGET_OFFSET);
          if (this.arcLastEnemy[i] === hitCode) continue;
          const dx = dsA.x[d] - nx; const dy = dsA.y[d] - ny;
          const sumR = dsA.radius[d] + r;
          if (dx * dx + dy * dy <= sumR * sumR) {
            this.arcLastEnemy[i] = hitCode;
            this.damageDestructible(d, this.arcDmg[i], this.arcWeaponIdx[i]);
            if (this.arcPierce[i] > 0) this.arcPierce[i]--;
            else hitEnd = true;
            break;
          }
        }
      }
      if (hitEnd || this.arcTtl[i] <= 0) {
        if (this.arcBlast[i] > 0) {
          this.aoeDamage(nx, ny, this.arcBlast[i], this.arcDmg[i] * 0.6, this.arcKb[i] * 0.5, 0, 0, this.arcWeaponIdx[i]);
        }
        this.arcActive[i] = 0;
      }
    }

    // 6) 태엽 스프링(spiral) — 나선 확산 궤적 + 관통
    for (let i = 0; i < MAX_SPIRALS; i++) {
      if (this.spiralActive[i] === 0) continue;
      this.spiralTtl[i] -= dt;
      if (this.spiralTtl[i] <= 0) { this.spiralActive[i] = 0; continue; }
      this.spiralAngle[i] += this.spiralAngSpd[i] * dt;
      this.spiralDist[i] += this.spiralRadSpd[i] * dt;
      const nx = this.spiralOx[i] + Math.cos(this.spiralAngle[i]) * this.spiralDist[i];
      const ny = this.spiralOy[i] + Math.sin(this.spiralAngle[i]) * this.spiralDist[i];
      const r = this.spiralR[i];
      const cx0 = Math.floor(nx) >> shift; const cy0 = Math.floor(ny) >> shift;
      const cr = Math.max(1, Math.ceil(r / cellSize));
      let consumed = false;
      for (let oy = -cr; oy <= cr && !consumed; oy++) {
        for (let ox = -cr; ox <= cr && !consumed; ox++) {
          let j = grid.getHead(cx0 + ox, cy0 + oy);
          while (j !== -1) {
            const next = grid.nextNode[j];
            if (en.active[j] === 1 && j !== this.spiralLastEnemy[i]
              && grid.entityCellX[j] === cx0 + ox && grid.entityCellY[j] === cy0 + oy) {
              const dx = en.x[j] - nx; const dy = en.y[j] - ny;
              const sumR = en.radius[j] + r;
              if (dx * dx + dy * dy <= sumR * sumR) {
                this.spiralLastEnemy[i] = j;
                this.damageEnemy(j, this.spiralDmg[i],
                  Math.cos(this.spiralAngle[i]) * this.spiralKb[i] * kf,
                  Math.sin(this.spiralAngle[i]) * this.spiralKb[i] * kf, false, this.spiralWeaponIdx[i]);
                if (this.spiralPierce[i] > 0) this.spiralPierce[i]--;
                else { this.spiralActive[i] = 0; consumed = true; break; }
              }
            }
            j = next;
          }
        }
      }
      // 파괴 가능 오브젝트 충돌 (spiral)
      if (!consumed && this.destructibles.count > 0) {
        const dsS = this.destructibles;
        for (let d = 0; d < dsS.cap; d++) {
          if (dsS.active[d] === 0) continue;
          const hitCode = -(d + DESTRUCT_TARGET_OFFSET);
          if (this.spiralLastEnemy[i] === hitCode) continue;
          const dx = dsS.x[d] - nx; const dy = dsS.y[d] - ny;
          const sumR = dsS.radius[d] + r;
          if (dx * dx + dy * dy <= sumR * sumR) {
            this.spiralLastEnemy[i] = hitCode;
            this.damageDestructible(d, this.spiralDmg[i], this.spiralWeaponIdx[i]);
            if (this.spiralPierce[i] > 0) this.spiralPierce[i]--;
            else this.spiralActive[i] = 0;
            break;
          }
        }
      }
    }

    // 7) 우표 동전(ricochet) — 적 명중 시 인근 다른 적으로 도탄
    for (let i = 0; i < MAX_RICOCHETS; i++) {
      if (this.ricoActive[i] === 0) continue;
      this.ricoTtl[i] -= dt;
      if (this.ricoTtl[i] <= 0) { this.ricoActive[i] = 0; continue; }
      const nx = this.ricoX[i] + this.ricoVx[i] * dt;
      const ny = this.ricoY[i] + this.ricoVy[i] * dt;
      this.ricoX[i] = nx; this.ricoY[i] = ny;
      const r = this.ricoR[i];
      const cx0 = Math.floor(nx) >> shift; const cy0 = Math.floor(ny) >> shift;
      const cr = Math.max(1, Math.ceil(r / cellSize));
      let hitEnemy = -1;
      for (let oy = -cr; oy <= cr && hitEnemy < 0; oy++) {
        for (let ox = -cr; ox <= cr && hitEnemy < 0; ox++) {
          let j = grid.getHead(cx0 + ox, cy0 + oy);
          while (j !== -1) {
            const next = grid.nextNode[j];
            if (en.active[j] === 1 && j !== this.ricoLastEnemy[i]
              && grid.entityCellX[j] === cx0 + ox && grid.entityCellY[j] === cy0 + oy) {
              const dx = en.x[j] - nx; const dy = en.y[j] - ny;
              const sumR = en.radius[j] + r;
              if (dx * dx + dy * dy <= sumR * sumR) {
                hitEnemy = j;
                break;
              }
            }
            j = next;
          }
        }
      }
      if (hitEnemy >= 0) {
        const spd = this.ricoSpeed[i] || 1;
        this.damageEnemy(hitEnemy, this.ricoDmg[i],
          this.ricoVx[i] / spd * this.ricoKb[i] * kf,
          this.ricoVy[i] / spd * this.ricoKb[i] * kf, false, this.ricoWeaponIdx[i]);
        this.ricoLastEnemy[i] = hitEnemy;
        if (this.ricoLeft[i] > 0) {
          this.ricoLeft[i]--;
          // hitEnemy 를 제외한 인근 가장 가까운 적 탐색
          const bRange = this.ricoRange[i];
          const bRangeSq = bRange * bRange;
          const bCr = Math.max(1, Math.ceil(bRange / cellSize));
          let nextTarget = -1; let bestSq = bRangeSq;
          for (let oy = -bCr; oy <= bCr; oy++) {
            for (let ox = -bCr; ox <= bCr; ox++) {
              let k = grid.getHead(cx0 + ox, cy0 + oy);
              while (k !== -1) {
                const nk = grid.nextNode[k];
                if (en.active[k] === 1 && k !== hitEnemy
                  && grid.entityCellX[k] === cx0 + ox && grid.entityCellY[k] === cy0 + oy) {
                  const dx = en.x[k] - nx; const dy = en.y[k] - ny;
                  const dSq = dx * dx + dy * dy;
                  if (dSq < bestSq) { bestSq = dSq; nextTarget = k; }
                }
                k = nk;
              }
            }
          }
          if (nextTarget >= 0) {
            const a = Math.atan2(en.y[nextTarget] - ny, en.x[nextTarget] - nx);
            this.ricoVx[i] = Math.cos(a) * spd;
            this.ricoVy[i] = Math.sin(a) * spd;
          } else {
            this.ricoActive[i] = 0;
          }
        } else {
          this.ricoActive[i] = 0;
        }
      } else if (this.destructibles.count > 0) {
        // 파괴 가능 오브젝트 충돌 (ricochet) — 명중 후 인근 적으로 도탄 가능
        const dsR = this.destructibles;
        for (let d = 0; d < dsR.cap; d++) {
          if (dsR.active[d] === 0) continue;
          const hitCode = -(d + DESTRUCT_TARGET_OFFSET);
          if (this.ricoLastEnemy[i] === hitCode) continue;
          const dx = dsR.x[d] - nx; const dy = dsR.y[d] - ny;
          const sumR = dsR.radius[d] + r;
          if (dx * dx + dy * dy <= sumR * sumR) {
            this.damageDestructible(d, this.ricoDmg[i], this.ricoWeaponIdx[i]);
            this.ricoLastEnemy[i] = hitCode;
            if (this.ricoLeft[i] > 0) {
              this.ricoLeft[i]--;
              const nextEnemy = this.nearestEnemy(nx, ny, this.ricoRange[i]);
              if (nextEnemy >= 0) {
                const spd = this.ricoSpeed[i] || 1;
                const a = Math.atan2(en.y[nextEnemy] - ny, en.x[nextEnemy] - nx);
                this.ricoVx[i] = Math.cos(a) * spd;
                this.ricoVy[i] = Math.sin(a) * spd;
              } else {
                this.ricoActive[i] = 0;
              }
            } else {
              this.ricoActive[i] = 0;
            }
            break;
          }
        }
      }
    }
  }

  /** Wave 3 지면 층 렌더: 먹향로 상시 오라 · 기송관 소용돌이 · 자동 분류 포탑 */
  private renderWave3Ground(ctx: CanvasRenderingContext2D, camX: number, camY: number, lw: number, lh: number): void {
    const g = this.cfg.game;
    const fxDim = this.effectDim ? 0.35 : 1;
    // 먹향로(aura) 상시 오라 링 — 진화·합체(울림 먹향 성역) areaMul 모두 반영
    for (let idx = 0; idx < g.weapons.length; idx++) {
      const w = g.weapons[idx];
      if (w.behavior !== 'aura' || this.weaponLevel[idx] === 0) continue;
      const lv = this.weaponLevel[idx];
      const evo = this.evolved[idx] === 1 ? this.evolutionByWeapon[idx] : null;
      const fusion = this.fusionByWeapon[idx];
      const enhanced = evo !== null || fusion !== null;
      const levelBonus = (lv >= g.tuning.bonusLevelA ? 1 : 0) + (lv >= g.tuning.bonusLevelB ? 1 : 0);
      const areaMul = (1 + levelBonus * g.tuning.areaBonusPerBonusLevel)
        * (evo ? evo.areaMul : fusion ? fusion.areaMul : 1) * this.areaPassiveMul;
      const r = w.radius * areaMul;
      const sx = this.px - camX; const sy = this.py - camY;
      ctx.save();
      ctx.globalAlpha = 0.22 * fxDim;
      ctx.fillStyle = enhanced ? '#d97706' : '#3b4a6b';
      ctx.beginPath(); ctx.arc(sx, sy, r, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 0.55 * fxDim;
      ctx.strokeStyle = enhanced ? '#f59e0b' : '#64748b';
      ctx.lineWidth = enhanced ? 3.75 : 2.7;
      ctx.setLineDash([12, 9]);
      ctx.lineDashOffset = -this.gameTime * 42;
      ctx.beginPath(); ctx.arc(sx, sy, r, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
    // 기송관 소용돌이(vortex)
    for (let i = 0; i < MAX_VORTEX; i++) {
      if (this.vortexActive[i] === 0) continue;
      const sx = this.vortexX[i] - camX; const sy = this.vortexY[i] - camY;
      const r = this.vortexR[i];
      if (sx < -r || sx > lw + r || sy < -r || sy > lh + r) continue;
      const evo = this.vortexEvolved[i] === 1;
      const fade = Math.min(1, this.vortexTtl[i] / 0.35);
      ctx.save();
      ctx.translate(sx, sy);
      ctx.globalAlpha = 0.24 * fade * fxDim;
      ctx.fillStyle = evo ? '#f59e0b' : '#0ea5e9';
      ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 0.7 * fade * fxDim;
      ctx.strokeStyle = evo ? '#fde68a' : '#38bdf8';
      ctx.lineWidth = 3;
      const rot = this.gameTime * 5.2 + i;
      for (let k = 0; k < 3; k++) {
        const a0 = rot + k * (Math.PI * 2 / 3);
        ctx.beginPath(); ctx.arc(0, 0, r * (0.4 + k * 0.2), a0, a0 + 1.4); ctx.stroke();
      }
      ctx.restore();
    }
    // 자동 분류 포탑(turret)
    for (let i = 0; i < MAX_TURRETS; i++) {
      if (this.turretActive[i] === 0) continue;
      const sx = this.turretX[i] - camX; const sy = this.turretY[i] - camY;
      if (sx < -48 || sx > lw + 48 || sy < -48 || sy > lh + 48) continue;
      const evo = this.turretEvolved[i] === 1;
      const ratio = Math.max(0, this.turretTtl[i] / Math.max(0.1, this.turretTotal[i]));
      ctx.save();
      ctx.translate(sx, sy);
      ctx.fillStyle = evo ? '#b45309' : '#475569';
      ctx.strokeStyle = evo ? '#fde68a' : '#e2e8f0';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.rect(-15, -15, 30, 30); ctx.fill(); ctx.stroke();
      ctx.fillStyle = evo ? '#fef08a' : '#38bdf8';
      ctx.beginPath(); ctx.arc(0, 0, 6.75, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = evo ? '#f59e0b' : '#94a3b8';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0, 0, 22.5, -Math.PI * 0.5, -Math.PI * 0.5 + ratio * Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
  }

  /** Wave 3 공중/투사체 층 렌더: 반송 고무공 · 재단기 칼날 · 황동 추 · 태엽 스프링 · 우표 동전 */
  private renderWave3Air(ctx: CanvasRenderingContext2D, camX: number, camY: number, lw: number, lh: number): void {
    const fxDim = this.effectDim ? 0.35 : 1;
    // 반송 고무공(bounce)
    for (let i = 0; i < MAX_BOUNCE; i++) {
      if (this.bounceActive[i] === 0) continue;
      const sx = this.bounceX[i] - camX; const sy = this.bounceY[i] - camY;
      const r = this.bounceR[i];
      if (sx < -r - 12 || sx > lw + r + 12 || sy < -r - 12 || sy > lh + r + 12) continue;
      const evo = this.bounceEvolved[i] === 1;
      ctx.fillStyle = evo ? '#f59e0b' : '#ef4444';
      ctx.strokeStyle = evo ? '#fef3c7' : '#211a14';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(sx, sy, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    // 황동 추(arc)
    for (let i = 0; i < MAX_ARCS; i++) {
      if (this.arcActive[i] === 0) continue;
      const sx = this.arcX[i] - camX; const sy = this.arcY[i] - camY;
      const r = this.arcR[i];
      if (sx < -r - 12 || sx > lw + r + 12 || sy < -r - 12 || sy > lh + r + 12) continue;
      const evo = this.arcEvolved[i] === 1;
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(this.gameTime * 8 + i);
      ctx.fillStyle = evo ? '#fbbf24' : '#b45309';
      ctx.strokeStyle = '#211a14';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-r * 0.7, -r); ctx.lineTo(r * 0.7, -r);
      ctx.lineTo(r, r); ctx.lineTo(-r, r); ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.restore();
    }
    // 태엽 스프링(spiral)
    for (let i = 0; i < MAX_SPIRALS; i++) {
      if (this.spiralActive[i] === 0) continue;
      const sx = this.spiralOx[i] + Math.cos(this.spiralAngle[i]) * this.spiralDist[i] - camX;
      const sy = this.spiralOy[i] + Math.sin(this.spiralAngle[i]) * this.spiralDist[i] - camY;
      const r = this.spiralR[i];
      if (sx < -r - 12 || sx > lw + r + 12 || sy < -r - 12 || sy > lh + r + 12) continue;
      const evo = this.spiralEvolved[i] === 1;
      ctx.strokeStyle = evo ? '#f59e0b' : '#cbd5e1';
      ctx.lineWidth = 3.75;
      ctx.beginPath(); ctx.arc(sx, sy, r, 0, Math.PI * 1.65); ctx.stroke();
    }
    // 우표 동전(ricochet)
    for (let i = 0; i < MAX_RICOCHETS; i++) {
      if (this.ricoActive[i] === 0) continue;
      const sx = this.ricoX[i] - camX; const sy = this.ricoY[i] - camY;
      const r = this.ricoR[i];
      if (sx < -r - 12 || sx > lw + r + 12 || sy < -r - 12 || sy > lh + r + 12) continue;
      const evo = this.ricoEvolved[i] === 1;
      ctx.fillStyle = evo ? '#fde047' : '#eab308';
      ctx.strokeStyle = '#854d0e';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(sx, sy, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    // 재단기 칼날(slash) 호 이펙트
    for (let i = 0; i < MAX_SLASHES; i++) {
      if (this.slashActive[i] === 0) continue;
      const sx = this.slashX[i] - camX; const sy = this.slashY[i] - camY;
      const r = this.slashR[i];
      if (sx < -r - 18 || sx > lw + r + 18 || sy < -r - 18 || sy > lh + r + 18) continue;
      const alpha = Math.max(0, this.slashTtl[i] / Math.max(0.01, this.slashTotal[i])) * fxDim;
      const evo = this.slashEvolved[i] === 1;
      const a0 = this.slashAngle[i] - this.slashHalf[i];
      const a1 = this.slashAngle[i] + this.slashHalf[i];
      ctx.save();
      ctx.globalAlpha = 0.28 * alpha;
      ctx.fillStyle = evo ? '#fbbf24' : '#e2e8f0';
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.arc(sx, sy, r, a0, a1); ctx.closePath(); ctx.fill();
      ctx.globalAlpha = 0.9 * alpha;
      ctx.strokeStyle = evo ? '#f59e0b' : '#f8fafc';
      ctx.lineWidth = evo ? 7.5 : 5.25;
      ctx.beginPath(); ctx.arc(sx, sy, r, a0, a1); ctx.stroke();
      ctx.restore();
    }
  }

  /* ---------------- 무기 확장 4차(Wave 4) 8종 동작 ---------------- */

  /** 선분 (x1,y1)-(x2,y2) 반폭 halfW 안의 모든 적에게 피해 (전신주 테더·시곗바늘 스윕 공용, 무할당) */
  private damageSegment(x1: number, y1: number, x2: number, y2: number, halfW: number,
    damage: number, knockback: number, slowFactor: number, slowSec: number, weaponIdx: number,
    hitCd?: Float32Array, hitIntervalSec = 0): void {
    const en = this.enemies;
    const grid = this.enemyGrid;
    const shift = grid.cellShift;
    const minX = Math.floor(Math.min(x1, x2) - halfW - 24) >> shift;
    const maxX = Math.floor(Math.max(x1, x2) + halfW + 24) >> shift;
    const minY = Math.floor(Math.min(y1, y2) - halfW - 24) >> shift;
    const maxY = Math.floor(Math.max(y1, y2) + halfW + 24) >> shift;
    const vx = x2 - x1; const vy = y2 - y1;
    const lenSq = vx * vx + vy * vy || 1;
    const kf = this.cfg.game.tuning.knockbackDistanceFactor;
    for (let cy = minY; cy <= maxY; cy++) {
      for (let cx = minX; cx <= maxX; cx++) {
        let j = grid.getHead(cx, cy);
        while (j !== -1) {
          const next = grid.nextNode[j];
          if (en.active[j] === 1 && (!hitCd || hitCd[j] <= 0)
            && grid.entityCellX[j] === cx && grid.entityCellY[j] === cy) {
            const px = en.x[j] - x1; const py = en.y[j] - y1;
            const t = Math.max(0, Math.min(1, (px * vx + py * vy) / lenSq));
            const dx = en.x[j] - (x1 + vx * t);
            const dy = en.y[j] - (y1 + vy * t);
            const hitR = halfW + en.radius[j];
            if (dx * dx + dy * dy <= hitR * hitR) {
              const d = Math.hypot(dx, dy) || 1;
              if (hitCd && hitIntervalSec > 0) hitCd[j] = hitIntervalSec;
              if (slowFactor > 0) {
                en.slowFactor[j] = Math.max(en.slowFactor[j], slowFactor);
                en.slowTimer[j] = Math.max(en.slowTimer[j], slowSec);
              }
              this.damageEnemy(j, damage, dx / d * knockback * kf, dy / d * knockback * kf, false, weaponIdx);
            }
          }
          j = next;
        }
      }
    }
  }

  /** 시계 추(pendulum) 적별 재타격 쿨타임 적용 원형 타격 (무할당) */
  private pendulumHitAoE(cx: number, cy: number, radius: number, damage: number,
    knockback: number, weaponIdx: number): void {
    const en = this.enemies;
    const grid = this.enemyGrid;
    const shift = grid.cellShift;
    const range = Math.max(1, Math.ceil(radius / this.cfg.grid.cellSize));
    const baseCx = Math.floor(cx) >> shift;
    const baseCy = Math.floor(cy) >> shift;
    const rSq = radius * radius;
    const kf = this.cfg.game.tuning.knockbackDistanceFactor;
    for (let oy = -range; oy <= range; oy++) {
      const cyCell = baseCy + oy;
      for (let ox = -range; ox <= range; ox++) {
        const cxCell = baseCx + ox;
        let j = grid.getHead(cxCell, cyCell);
        while (j !== -1) {
          const next = grid.nextNode[j];
          if (en.active[j] === 1 && this.pendHitCd[j] <= 0
            && grid.entityCellX[j] === cxCell && grid.entityCellY[j] === cyCell) {
            const dx = en.x[j] - cx; const dy = en.y[j] - cy;
            const sumR = radius + en.radius[j];
            if (dx * dx + dy * dy <= sumR * sumR) {
              this.pendHitCd[j] = PENDULUM_HIT_INTERVAL_SEC;
              const d = Math.hypot(dx, dy) || 1;
              this.damageEnemy(j, damage, dx / d * knockback * kf, dy / d * knockback * kf, false, weaponIdx);
            }
          }
          j = next;
        }
      }
    }
    const ds = this.destructibles;
    if (ds.count > 0) {
      for (let d = 0; d < ds.cap; d++) {
        if (ds.active[d] === 0) continue;
        const dx = ds.x[d] - cx; const dy = ds.y[d] - cy;
        if (dx * dx + dy * dy <= rSq) this.damageDestructible(d, damage, weaponIdx);
      }
    }
  }

  /** Wave 4 신규 8종 고정 스텝 업데이트 (할당 0) */
  private updateWave4(dt: number): void {
    const en = this.enemies;
    const grid = this.enemyGrid;
    const shift = grid.cellShift;
    const cellSize = this.cfg.grid.cellSize;
    const pr = this.projectiles;

    // 바코드 표식 · 회전빔/시계 추 적별 재타격 쿨타임 감쇠
    for (let i = 0; i < this.enemyMarkTimer.length; i++) {
      if (this.enemyMarkTimer[i] > 0) {
        this.enemyMarkTimer[i] = en.active[i] === 1 ? Math.max(0, this.enemyMarkTimer[i] - dt) : 0;
      }
      if (this.sweepHitCd[i] > 0) this.sweepHitCd[i] = Math.max(0, this.sweepHitCd[i] - dt);
      if (this.pendHitCd[i] > 0) this.pendHitCd[i] = Math.max(0, this.pendHitCd[i] - dt);
    }

    // 1) 전신주(tether) — 플레이어↔전신주 전류선 피해
    const maxLinkSq = POLE_LINK_MAX_PX * POLE_LINK_MAX_PX;
    for (let i = 0; i < MAX_POLES; i++) {
      if (this.poleActive[i] === 0) continue;
      this.poleTtl[i] -= dt;
      if (this.poleTtl[i] <= 0) { this.poleActive[i] = 0; continue; }
      this.poleTickCd[i] -= dt;
      if (this.poleTickCd[i] <= 0) {
        this.poleTickCd[i] = POLE_TICK_SEC;
        const dx = this.poleX[i] - this.px; const dy = this.poleY[i] - this.py;
        if (dx * dx + dy * dy <= maxLinkSq) {
          const pw = this.poleWeaponIdx[i] >= 0 ? this.cfg.game.weapons[this.poleWeaponIdx[i]] : null;
          this.damageSegment(this.px, this.py, this.poleX[i], this.poleY[i], 21,
            this.poleDmg[i], 9, pw ? pw.slowFactor : 0, pw ? pw.slowSec : 0, this.poleWeaponIdx[i]);
        }
      }
    }

    // 2) 우체국 시곗바늘(sweep) — 회전 레이저 스윕
    for (let i = 0; i < MAX_SWEEPS; i++) {
      if (this.sweepActive[i] === 0) continue;
      this.sweepTtl[i] -= dt;
      if (this.sweepTtl[i] <= 0) { this.sweepActive[i] = 0; continue; }
      this.sweepAngle[i] += this.sweepAngSpd[i] * dt;
      this.sweepTickCd[i] -= dt;
      if (this.sweepTickCd[i] <= 0) {
        this.sweepTickCd[i] = SWEEP_TICK_SEC;
        const x2 = this.px + Math.cos(this.sweepAngle[i]) * this.sweepLen[i];
        const y2 = this.py + Math.sin(this.sweepAngle[i]) * this.sweepLen[i];
        this.damageSegment(this.px, this.py, x2, y2, 18,
          this.sweepDmg[i], this.sweepKb[i], 0, 0, this.sweepWeaponIdx[i],
          this.sweepHitCd, SWEEP_HIT_INTERVAL_SEC);
      }
    }

    // 3) 집속 소포(cluster) — 명중/만료 시 폭발 + 자탄 분열
    for (let i = 0; i < MAX_CLUSTERS; i++) {
      if (this.clusterActive[i] === 0) continue;
      this.clusterTtl[i] -= dt;
      const nx = this.clusterX[i] + this.clusterVx[i] * dt;
      const ny = this.clusterY[i] + this.clusterVy[i] * dt;
      this.clusterX[i] = nx; this.clusterY[i] = ny;
      const r = this.clusterR[i];
      const cx0 = Math.floor(nx) >> shift; const cy0 = Math.floor(ny) >> shift;
      const cr = Math.max(1, Math.ceil(r / cellSize));
      let detonate = this.clusterTtl[i] <= 0;
      for (let oy = -cr; oy <= cr && !detonate; oy++) {
        for (let ox = -cr; ox <= cr && !detonate; ox++) {
          let j = grid.getHead(cx0 + ox, cy0 + oy);
          while (j !== -1) {
            const next = grid.nextNode[j];
            if (en.active[j] === 1 && grid.entityCellX[j] === cx0 + ox && grid.entityCellY[j] === cy0 + oy) {
              const dx = en.x[j] - nx; const dy = en.y[j] - ny;
              const sumR = en.radius[j] + r;
              if (dx * dx + dy * dy <= sumR * sumR) { detonate = true; break; }
            }
            j = next;
          }
        }
      }
      // 파괴 가능 오브젝트 충돌 (cluster)
      if (!detonate && this.destructibles.count > 0) {
        const dsC = this.destructibles;
        for (let d = 0; d < dsC.cap; d++) {
          if (dsC.active[d] === 0) continue;
          const dx = dsC.x[d] - nx; const dy = dsC.y[d] - ny;
          const sumR = dsC.radius[d] + r;
          if (dx * dx + dy * dy <= sumR * sumR) { detonate = true; break; }
        }
      }
      if (detonate) {
        const wIdx = this.clusterWeaponIdx[i];
        const evo = this.clusterEvolved[i];
        const dmg = this.clusterDmg[i];
        const blast = this.clusterBlast[i];
        const kb = this.clusterKb[i];
        const sub = this.clusterSubCount[i];
        this.clusterActive[i] = 0;
        this.blastOnImpact(nx, ny, blast, dmg, kb, wIdx, evo);
        for (let s = 0; s < sub; s++) {
          const a = (s / sub) * Math.PI * 2 + this.nextRand() * 0.35;
          const pid = pr.spawn(nx, ny, Math.cos(a) * 315, Math.sin(a) * 315, 9, 0.45);
          if (pid < 0) break;
          pr.weaponIdx[pid] = wIdx; pr.evolved[pid] = evo;
          pr.damage[pid] = dmg * 0.55; pr.blastRadius[pid] = blast * 0.65;
          pr.knockback[pid] = kb * 0.5;
        }
      }
    }

    // 4) 시계 추(pendulum) — 좌우 진자 왕복 타격
    for (let i = 0; i < MAX_PENDULUMS; i++) {
      if (this.pendActive[i] === 0) continue;
      this.pendTtl[i] -= dt;
      if (this.pendTtl[i] <= 0) { this.pendActive[i] = 0; continue; }
      this.pendPhase[i] += 5.2 * dt;
      this.pendTickCd[i] -= dt;
      if (this.pendTickCd[i] <= 0) {
        this.pendTickCd[i] = PENDULUM_TICK_SEC;
        const a = this.pendBaseAngle[i] + Math.sin(this.pendPhase[i]) * 1.1;
        const hx = this.px + Math.cos(a) * this.pendLen[i];
        const hy = this.py + Math.sin(a) * this.pendLen[i];
        this.pendulumHitAoE(hx, hy, this.pendHeadR[i], this.pendDmg[i], this.pendKb[i], this.pendWeaponIdx[i]);
      }
    }

    // 5) 미끼 우체통(decoy) — 주변 적 유인 후 만료 시 광역 자폭
    for (let i = 0; i < MAX_DECOYS; i++) {
      if (this.decoyActive[i] === 0) continue;
      this.decoyTtl[i] -= dt;
      const dx0 = this.decoyX[i]; const dy0 = this.decoyY[i];
      if (this.decoyTtl[i] <= 0) {
        this.decoyActive[i] = 0;
        this.effects.spawn(EFFECT_STAMP, dx0, dy0, this.decoyBlastR[i], 0.44, this.decoyEvolved[i] === 1, Math.random());
        const dw = this.decoyWeaponIdx[i] >= 0 ? this.cfg.game.weapons[this.decoyWeaponIdx[i]] : null;
        this.aoeDamage(dx0, dy0, this.decoyBlastR[i], this.decoyDmg[i], this.decoyKb[i],
          dw ? dw.slowFactor : 0, dw ? dw.slowSec : 0, this.decoyWeaponIdx[i]);
        this.startShake(3.6, 0.16);
        continue;
      }
      const pullR = this.decoyPullR[i];
      const pullRSq = pullR * pullR;
      const cx0 = Math.floor(dx0) >> shift; const cy0 = Math.floor(dy0) >> shift;
      const cr = Math.max(1, Math.ceil(pullR / cellSize));
      const stepBase = DECOY_PULL_SPEED_PX * dt;
      for (let oy = -cr; oy <= cr; oy++) {
        for (let ox = -cr; ox <= cr; ox++) {
          let j = grid.getHead(cx0 + ox, cy0 + oy);
          while (j !== -1) {
            const next = grid.nextNode[j];
            if (en.active[j] === 1 && grid.entityCellX[j] === cx0 + ox && grid.entityCellY[j] === cy0 + oy) {
              const ex = dx0 - en.x[j]; const ey = dy0 - en.y[j];
              const dSq = ex * ex + ey * ey;
              if (dSq > 225 && dSq <= pullRSq) {
                const d = Math.sqrt(dSq);
                const mul = en.boss[j] >= 0 ? 0.15 : (en.elite[j] === 1 ? 0.45 : 1);
                en.x[j] += ex / d * stepBase * mul;
                en.y[j] += ey / d * stepBase * mul;
              }
            }
            j = next;
          }
        }
      }
    }
  }

  /** Wave 4 지면 층 렌더: 전신주 테더 · 미끼 우체통 */
  private renderWave4Ground(ctx: CanvasRenderingContext2D, camX: number, camY: number, lw: number, lh: number): void {
    const fxDim = this.effectDim ? 0.35 : 1;
    const maxLinkSq = POLE_LINK_MAX_PX * POLE_LINK_MAX_PX;
    const psx = this.px - camX; const psy = this.py - camY;
    for (let i = 0; i < MAX_POLES; i++) {
      if (this.poleActive[i] === 0) continue;
      const sx = this.poleX[i] - camX; const sy = this.poleY[i] - camY;
      const evo = this.poleEvolved[i] === 1;
      const dx = this.poleX[i] - this.px; const dy = this.poleY[i] - this.py;
      if (dx * dx + dy * dy <= maxLinkSq) {
        ctx.save();
        ctx.globalAlpha = 0.72 * fxDim;
        ctx.strokeStyle = evo ? '#fbbf24' : '#38bdf8';
        ctx.lineWidth = evo ? 5.25 : 3.3;
        ctx.beginPath(); ctx.moveTo(psx, psy); ctx.lineTo(sx, sy); ctx.stroke();
        ctx.restore();
      }
      if (sx < -36 || sx > lw + 36 || sy < -36 || sy > lh + 36) continue;
      ctx.fillStyle = evo ? '#d97706' : '#0284c7';
      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 2.7;
      ctx.beginPath(); ctx.arc(sx, sy, 10.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    for (let i = 0; i < MAX_DECOYS; i++) {
      if (this.decoyActive[i] === 0) continue;
      const sx = this.decoyX[i] - camX; const sy = this.decoyY[i] - camY;
      const pullR = this.decoyPullR[i];
      if (sx < -pullR || sx > lw + pullR || sy < -pullR || sy > lh + pullR) continue;
      const evo = this.decoyEvolved[i] === 1;
      const ratio = Math.max(0, this.decoyTtl[i] / Math.max(0.1, this.decoyTotal[i]));
      ctx.save();
      ctx.globalAlpha = 0.16 * fxDim;
      ctx.fillStyle = evo ? '#f59e0b' : '#ef4444';
      ctx.beginPath(); ctx.arc(sx, sy, pullR, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 0.9;
      ctx.fillStyle = evo ? '#d97706' : '#dc2626';
      ctx.strokeStyle = '#fef2f2';
      ctx.lineWidth = 3;
      ctx.fillRect(sx - 13.5, sy - 18, 27, 33);
      ctx.strokeRect(sx - 13.5, sy - 18, 27, 33);
      ctx.strokeStyle = '#fde047';
      ctx.beginPath(); ctx.arc(sx, sy, 24, -Math.PI * 0.5, -Math.PI * 0.5 + ratio * Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
  }

  /** Wave 4 공중 층 렌더: 시곗바늘 회전빔 · 집속 소포 · 시계 추 · 바코드 표식 */
  private renderWave4Air(ctx: CanvasRenderingContext2D, camX: number, camY: number, lw: number, lh: number): void {
    const fxDim = this.effectDim ? 0.35 : 1;
    const psx = this.px - camX; const psy = this.py - camY;
    // 시곗바늘 회전빔(sweep)
    for (let i = 0; i < MAX_SWEEPS; i++) {
      if (this.sweepActive[i] === 0) continue;
      const evo = this.sweepEvolved[i] === 1;
      const x2 = psx + Math.cos(this.sweepAngle[i]) * this.sweepLen[i];
      const y2 = psy + Math.sin(this.sweepAngle[i]) * this.sweepLen[i];
      ctx.save();
      ctx.globalAlpha = 0.85 * fxDim;
      ctx.strokeStyle = evo ? '#f59e0b' : '#f43f5e';
      ctx.lineWidth = evo ? 7.5 : 4.8;
      ctx.beginPath(); ctx.moveTo(psx, psy); ctx.lineTo(x2, y2); ctx.stroke();
      ctx.restore();
    }
    // 집속 소포(cluster)
    for (let i = 0; i < MAX_CLUSTERS; i++) {
      if (this.clusterActive[i] === 0) continue;
      const sx = this.clusterX[i] - camX; const sy = this.clusterY[i] - camY;
      const r = this.clusterR[i];
      if (sx < -r - 12 || sx > lw + r + 12 || sy < -r - 12 || sy > lh + r + 12) continue;
      const evo = this.clusterEvolved[i] === 1;
      ctx.fillStyle = evo ? '#f59e0b' : '#b45309';
      ctx.strokeStyle = '#fef3c7';
      ctx.lineWidth = 3;
      ctx.fillRect(sx - r, sy - r, r * 2, r * 2);
      ctx.strokeRect(sx - r, sy - r, r * 2, r * 2);
    }
    // 시계 추(pendulum)
    for (let i = 0; i < MAX_PENDULUMS; i++) {
      if (this.pendActive[i] === 0) continue;
      const evo = this.pendEvolved[i] === 1;
      const a = this.pendBaseAngle[i] + Math.sin(this.pendPhase[i]) * 1.1;
      const hx = psx + Math.cos(a) * this.pendLen[i];
      const hy = psy + Math.sin(a) * this.pendLen[i];
      const hr = this.pendHeadR[i];
      ctx.save();
      ctx.globalAlpha = 0.9 * fxDim;
      ctx.strokeStyle = evo ? '#fde68a' : '#cbd5e1';
      ctx.lineWidth = 3.75;
      ctx.beginPath(); ctx.moveTo(psx, psy); ctx.lineTo(hx, hy); ctx.stroke();
      ctx.fillStyle = evo ? '#f59e0b' : '#d97706';
      ctx.strokeStyle = '#211a14';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(hx, hy, hr * 0.55, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.restore();
    }
    // 바코드 표식(mark)
    const en = this.enemies;
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 3;
    for (let i = 0; i < en.cap; i++) {
      if (en.active[i] === 0 || this.enemyMarkTimer[i] <= 0) continue;
      const sx = en.x[i] - camX; const sy = en.y[i] - camY - en.radius[i] - 12;
      if (sx < -24 || sx > lw + 24 || sy < -24 || sy > lh + 24) continue;
      ctx.beginPath(); ctx.arc(sx, sy, 7.5, 0, Math.PI * 2); ctx.stroke();
    }
  }

  /**
   * 소포 테이프 롤 장판 — 원 안의 적에게 장판 피해를 주고 50% 감속(slowSec 1초).
   * 테이프에 이미 감긴 일반 적(tapeStick > 0)이 다시 맞으면 완전히 고정(slowFactor 1, pinSec)된다.
   * 보스·엘리트는 장판 2초·쿨 1.8초로 재타격이 이어지면 영구 고정되므로 고정에서 면제하고
   * 50% 감속(slowFactor, slowSec)만 적용한다.
   */
  private tapeZoneTick(cx: number, cy: number, radius: number, damage: number,
    slowFactor: number, slowSec: number, pinSec: number, weaponIdx: number): void {
    const en = this.enemies;
    const grid = this.enemyGrid;
    const shift = grid.cellShift;
    const range = Math.max(1, Math.ceil(radius / this.cfg.grid.cellSize));
    const baseCx = Math.floor(cx) >> shift;
    const baseCy = Math.floor(cy) >> shift;
    const rSq = radius * radius;
    for (let oy = -range; oy <= range; oy++) {
      const cyCell = baseCy + oy;
      for (let ox = -range; ox <= range; ox++) {
        const cxCell = baseCx + ox;
        let j = grid.getHead(cxCell, cyCell);
        while (j !== -1) {
          const next = grid.nextNode[j];
          if (en.active[j] === 1 && grid.entityCellX[j] === cxCell && grid.entityCellY[j] === cyCell) {
            const dx = en.x[j] - cx; const dy = en.y[j] - cy;
            if (dx * dx + dy * dy <= rSq) {
              const heavy = en.boss[j] >= 0 || en.elite[j] === 1;
              if (this.tapeStick[j] > 0 && !heavy) {
                // 이미 테이프에 감긴 일반 적 — 고정
                en.slowFactor[j] = Math.max(en.slowFactor[j], 1);
                en.slowTimer[j] = Math.max(en.slowTimer[j], pinSec);
              } else {
                // 첫 타격 또는 보스·엘리트(고정 면제) — 50% 감속만
                en.slowFactor[j] = Math.max(en.slowFactor[j], slowFactor);
                en.slowTimer[j] = Math.max(en.slowTimer[j], slowSec);
              }
              this.tapeStick[j] = slowSec;
              this.damageEnemy(j, damage, 0, 0, false, weaponIdx);
            }
          }
          j = next;
        }
      }
    }
    const ds = this.destructibles;
    for (let i = 0; i < ds.cap; i++) {
      if (ds.active[i] === 0) continue;
      const dx = ds.x[i] - cx; const dy = ds.y[i] - cy;
      if (dx * dx + dy * dy <= rSq) this.damageDestructible(i, damage, weaponIdx);
    }
  }

  /**
   * 폭발형 투사체 착탄 처리 — 기존 aoeDamage 그대로 + 봉인 왁스 도장은 착탄 지점에 장판을 남긴다.
   */
  private blastOnImpact(x: number, y: number, radius: number, damage: number,
    knockback: number, weaponIdx: number, evolved: number): void {
    this.aoeDamage(x, y, radius, damage, knockback, 0, 0, weaponIdx);
    if (weaponIdx >= 0 && this.weaponTag[weaponIdx] === WEAPON_TAG_WAX_SEAL) {
      const w = this.cfg.game.weapons[weaponIdx];
      const zoneSec = w.zoneSec ?? 2;
      const slot = this.zones.spawnZone(x, y, radius, zoneSec,
        damage * WAX_SEAL_ZONE_DPS_MUL, w.slowFactor);
      if (slot >= 0) {
        this.zoneWeaponIdx[slot] = weaponIdx;
        this.zoneEvolved[slot] = evolved;
      }
    }
  }

  /**
   * 배달 노선 궤적(+현재 위치)에서 '실제로 닫힌 구간'만 골라 linkPolyX/Y 를 채운다.
   * 소인 폭발(tryRouteClosure)과 같은 기준(engine.json game.deliveryRoute)을 공유한다:
   * 현재 위치가 minLoopAgeSec 이상 지난 궤적 점의 closureRadiusPx 안에 있을 때(그 점 → 현재)
   * 그 구간의 길이 ≥ minLoopLengthPx · 면적 ≥ minLoopAreaPx 인 후보만 고리로 본다.
   * 후보가 여럿이면 가장 오래된 점(큰 고리)부터 검토하고, 조건을 못 넘으면 더 최근 후보로 넘어간다.
   * 닫힘 후보가 없으면(뱀길) · 제자리 실타래처럼 면적이 모자라면 0 을 돌려 발동하지 않는다.
   */
  private routeLinkPolygon(): number {
    const rt = this.cfg.game.deliveryRoute;
    const minLen = this.effectiveRouteMinLoopLength();
    const minArea = this.effectiveRouteMinLoopArea();
    const n = this.routeCount;
    this.linkPolyCount = 0;
    if (n < 4) return 0;
    const closeSq = rt.closureRadiusPx * rt.closureRadiusPx;
    for (let i = 0; i < n - 2; i++) {
      const age = this.gameTime - this.routeT[i];
      if (age < rt.minLoopAgeSec) break; // 뒤의 점은 더 최근이다
      const cdx = this.px - this.routeX[i];
      const cdy = this.py - this.routeY[i];
      if (cdx * cdx + cdy * cdy > closeSq) continue;
      // 경로 길이: i → 마지막 점 → 현재 위치
      let len = 0;
      for (let k = i + 1; k < n; k++) {
        len += Math.hypot(this.routeX[k] - this.routeX[k - 1], this.routeY[k] - this.routeY[k - 1]);
      }
      len += Math.hypot(this.px - this.routeX[n - 1], this.py - this.routeY[n - 1]);
      if (len < minLen) continue;
      // 면적(신발끈 공식): i → 마지막 점 → 현재 위치 → i (닫는 변 포함)
      let area2 = 0;
      let prevX = this.routeX[i]; let prevY = this.routeY[i];
      for (let k = i + 1; k < n; k++) {
        area2 += prevX * this.routeY[k] - this.routeX[k] * prevY;
        prevX = this.routeX[k]; prevY = this.routeY[k];
      }
      area2 += prevX * this.py - this.px * prevY;
      area2 += this.px * this.routeY[i] - this.routeX[i] * this.py;
      const area = Math.abs(area2) * 0.5;
      if (area < minArea) continue;
      // 다각형 좌표: i번 점 → 마지막 점 → 현재 위치 (렌더·피해 판정이 같은 좌표를 쓴다)
      const polyX = this.linkPolyX; const polyY = this.linkPolyY;
      let m = 0;
      for (let k = i; k < n; k++) {
        polyX[m] = this.routeX[k]; polyY[m] = this.routeY[k]; m++;
      }
      polyX[m] = this.px; polyY[m] = this.py; m++;
      this.linkPolyCount = m;
      return area;
    }
    return 0;
  }

  /** 다각형 안쪽 적 전체에 피해 (route-link) — 그리드 경계 상자 후보를 point-in-polygon 으로 거른다. */
  private aoePolygonDamage(polyX: Float32Array, polyY: Float32Array, m: number,
    damage: number, weaponIdx: number): void {
    if (m < 3) return;
    let minX = polyX[0]; let maxX = polyX[0]; let minY = polyY[0]; let maxY = polyY[0];
    for (let k = 1; k < m; k++) {
      const x = polyX[k]; const y = polyY[k];
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
    }
    const en = this.enemies;
    const grid = this.enemyGrid;
    const shift = grid.cellShift;
    const minCX = Math.floor(minX) >> shift; const maxCX = Math.floor(maxX) >> shift;
    const minCY = Math.floor(minY) >> shift; const maxCY = Math.floor(maxY) >> shift;
    for (let cy = minCY; cy <= maxCY; cy++) {
      for (let cx = minCX; cx <= maxCX; cx++) {
        let j = grid.getHead(cx, cy);
        while (j !== -1) {
          const next = grid.nextNode[j];
          if (en.active[j] === 1 &&
            grid.entityCellX[j] === cx && grid.entityCellY[j] === cy &&
            pointInPolygon(en.x[j], en.y[j], polyX, polyY, m)) {
            this.damageEnemy(j, damage, 0, 0, false, weaponIdx);
          }
          j = next;
        }
      }
    }
  }

  /**
   * 「전국 집배망」 소환체 위치 — 배달 노선 궤적(routeX/Y, 오래된 점 → 최신 점)을
   * MAIL_NET_PATROL_SPEED_PX 로 왕복 순찰한다. 궤적이 없으면(2점 미만) 플레이어 주위 궤도(기존 소환체).
   * 결과는 summonUnitX/Y · summonUnitOnRoute 에 쓴다 (fireWeapon·render 공용).
   */
  private computeSummonUnitPos(idx: number): void {
    const n = this.routeCount;
    if (n >= 2) {
      let total = 0;
      for (let k = 1; k < n; k++) {
        total += Math.hypot(this.routeX[k] - this.routeX[k - 1], this.routeY[k] - this.routeY[k - 1]);
      }
      if (total >= 1) {
        const phase = (this.gameTime * MAIL_NET_PATROL_SPEED_PX) % (2 * total);
        const dist = phase <= total ? phase : 2 * total - phase; // 왕복(0 → total → 0)
        let acc = 0;
        for (let k = 1; k < n; k++) {
          const x0 = this.routeX[k - 1]; const y0 = this.routeY[k - 1];
          const x1 = this.routeX[k]; const y1 = this.routeY[k];
          const seg = Math.hypot(x1 - x0, y1 - y0);
          if (acc + seg >= dist) {
            const t = seg > 0 ? (dist - acc) / seg : 0;
            this.summonUnitX = x0 + (x1 - x0) * t;
            this.summonUnitY = y0 + (y1 - y0) * t;
            this.summonUnitOnRoute = true;
            return;
          }
          acc += seg;
        }
        this.summonUnitX = this.routeX[n - 1]; this.summonUnitY = this.routeY[n - 1];
        this.summonUnitOnRoute = true;
        return;
      }
    }
    // 노선 궤적이 없을 때는 기존 소환체처럼 플레이어 주위를 돈다
    const a = this.gameTime * 1.1;
    this.summonUnitX = this.px + Math.cos(a) * SUMMON_ORBIT_RADIUS_PX;
    this.summonUnitY = this.py + Math.sin(a) * SUMMON_ORBIT_RADIUS_PX;
    this.summonUnitOnRoute = false;
    void idx;
  }

  /** 「전국 집배망」 노선 위 판정 — 배달 노선 궤적 선에서 MAIL_NET_ROUTE_HALF_WIDTH_PX 안에 있는가 */
  private isPointOnRoute(x: number, y: number): boolean {
    const n = this.routeCount;
    if (n < 2) return false;
    const hwSq = MAIL_NET_ROUTE_HALF_WIDTH_PX * MAIL_NET_ROUTE_HALF_WIDTH_PX;
    for (let k = 1; k < n; k++) {
      const ax = this.routeX[k - 1]; const ay = this.routeY[k - 1];
      const bx = this.routeX[k]; const by = this.routeY[k];
      const vx = bx - ax; const vy = by - ay;
      const lenSq = vx * vx + vy * vy;
      let t = lenSq > 0 ? ((x - ax) * vx + (y - ay) * vy) / lenSq : 0;
      if (t < 0) t = 0; else if (t > 1) t = 1;
      const dx = x - (ax + vx * t); const dy = y - (ay + vy * t);
      if (dx * dx + dy * dy <= hwSq) return true;
    }
    return false;
  }

  private nearestUnvisited(x: number, y: number, maxDist: number, visitedCount: number): number {
    const en = this.enemies;
    let best = -1; let bestScore = maxDist * maxDist;
    for (let i = 0; i < en.cap; i++) {
      if (en.active[i] === 0) continue;
      let seen = false;
      for (let v = 0; v < visitedCount; v++) {
        if (this.chainVisited[v] === i) { seen = true; break; }
      }
      if (seen) continue;
      const dx = en.x[i] - x; const dy = en.y[i] - y;
      const dSq = dx * dx + dy * dy;
      if (dSq < bestScore) { bestScore = dSq; best = i; }
    }
    // 번개 연쇄는 파괴 오브젝트도 방문 대상에 넣는다 (적보다 약하게 후순위 ×1.25)
    const maxSq = maxDist * maxDist;
    const biasSq = 1.25 * 1.25;
    const ds = this.destructibles;
    for (let i = 0; i < ds.cap; i++) {
      if (ds.active[i] === 0) continue;
      const code = -(i + DESTRUCT_TARGET_OFFSET);
      let seen = false;
      for (let v = 0; v < visitedCount; v++) {
        if (this.chainVisited[v] === code) { seen = true; break; }
      }
      if (seen) continue;
      const dx = ds.x[i] - x; const dy = ds.y[i] - y;
      const dSq = dx * dx + dy * dy;
      if (dSq <= maxSq && dSq * biasSq < bestScore) {
        bestScore = dSq * biasSq; best = code;
      }
    }
    return best;
  }

  /* ---------------- 고정 스텝 ---------------- */

  private fixedUpdate(dt: number): void {
    const g = this.cfg.game;
    this.gameTime += dt;
    // 배달 일지: 1분 생존 업적(첫 출근) — 런 중 한 번만 확인한다
    if (!this.firstShiftChecked && this.gameTime >= 60) {
      this.firstShiftChecked = true;
      this.grantAchievements();
    }
    this.poses.update(dt); // 포즈 타이머만 진행 (게임 수치·판정 없음)
    // 「이어서 배달」 자동 저장: 1분 경계 + 15초 주기 (0초대·저레벨 초반은 건너뛴다)
    this.maybeCheckpoint();
    // 숙련 의뢰 판정: 0.5초마다 (매 프레임 판정하지 않는다 — 조건 판정은 카운터 비교뿐)
    if (this.masteryCheckTimer > 0) this.masteryCheckTimer -= dt;
    if (this.masteryCheckTimer <= 0) {
      this.masteryCheckTimer = 0.5;
      this.checkMastery();
    }
    if (this.shakeTimeLeft > 0) {
      this.shakeTimeLeft -= dt;
      if (this.shakeTimeLeft <= 0) { this.shakeTimeLeft = 0; this.shakeAmp = 0; }
    }
    if (this.critShakeCooldown > 0) this.critShakeCooldown -= dt;
    // PR #122 타격 연출 — 미세 줌·스쿼시&스트레치 타이머와 소인 파동/잔해 갱신 (고정 스텝)
    if (this.juiceZoomSec > 0) this.juiceZoomSec = Math.max(0, this.juiceZoomSec - dt);
    if (this.juicePlayerSquashSec > 0) this.juicePlayerSquashSec = Math.max(0, this.juicePlayerSquashSec - dt);
    if (this.juiceEnemySquashSec.length > 0) {
      const enSq = this.juiceEnemySquashSec;
      const enAct = this.enemies.active;
      for (let i = 0; i < enSq.length; i++) {
        if (enSq[i] > 0) enSq[i] = enAct[i] === 0 ? 0 : Math.max(0, enSq[i] - dt);
      }
    }
    if (this.juiceFxPool.rippleAlive > 0 || this.juiceFxPool.debrisAlive > 0) this.juiceFxPool.update(dt);
    // 필드 드롭 아이템 타이머: 폭탄 플래시·황금 모래시계(시간 정지)·전역 자석
    if (this.bombFlashTtl > 0) this.bombFlashTtl = Math.max(0, this.bombFlashTtl - dt);
    if (this.timeStopSec > 0) {
      this.timeStopSec = Math.max(0, this.timeStopSec - dt);
    }
    const timeFrozen = this.timeStopSec > 0;
    if (!this.overtimeActive) {
      // 보스 피니시(슬로우모션) 중이면 클리어도 잠시 미룬다 — 피니시 종료 후 사서 클리어(+50 보너스) 흐름으로 이어진다
      if (this.gameTime >= this.runDurationSec() && !this.bossFinishPopupsPending) {
        // 제한 시간 클리어: 바로 결과 화면이 아니라 연장 근무 선택 모달을 먼저 띄운다
        // (특급 배달은 openOvertimeOffer 가 모달 없이 바로 클리어 결과로 끝낸다)
        this.openOvertimeOffer(false);
        return;
      }
    } else {
      // 연장 근무 경과 시간으로 난이도 단계·배율 갱신
      this.updateOvertime();
    }
    // 해금 A안: 도달 시각(기본 10분)을 넘는 순간 해금·저장·토스트 (런 중 1회).
    // endRun은 죽음·클리어 시 재확인용으로 남겨 두어, 런 중에 도달하지 못한 경우도 처리한다.
    if (this.gameTime >= this.nextUnlockAtSec) {
      this.nextUnlockAtSec = Infinity; // 이번 런의 해금 판정은 여기서 끝 — 중복 토스트 방지
      this.checkStageUnlock(true);
    }
    if (this.iframe > 0) this.iframe -= dt;
    if (this.waxSlowTimer > 0) {
      this.waxSlowTimer = Math.max(0, this.waxSlowTimer - dt);
      if (this.waxSlowTimer === 0) this.waxSlowFactor = 0;
    }
    if (this.ruleThornsTimer > 0) this.ruleThornsTimer = Math.max(0, this.ruleThornsTimer - dt);
    if (this.ruleHighlightTimer > 0) this.ruleHighlightTimer = Math.max(0, this.ruleHighlightTimer - dt);
    // 긴급 회피 타이머: 무적·쿨타임은 고정 스텝에서만 흐른다 (일시정지·팝업 중 정지)
    if (this.dashInvuln > 0) this.dashInvuln = Math.max(0, this.dashInvuln - dt);
    if (this.dashCd > 0) this.dashCd = Math.max(0, this.dashCd - dt);
    // 게임필 대시 입력 버퍼: 쿨타임 직전에 누른 입력을 기억해 준비되는 순간 발동 (코요테 응용)
    if (this.dashBufferSec > 0) {
      this.dashBufferSec = Math.max(0, this.dashBufferSec - dt);
      if (this.dashBufferSec > 0 && this.dashCd <= 0 && this.dashSec <= 0) {
        this.dashBufferSec = 0;
        this.requestDash();
      }
    }
    if (this.stampStreakTimer > 0) {
      this.stampStreakTimer = Math.max(0, this.stampStreakTimer - dt);
      if (this.stampStreakTimer === 0) this.stampStreak = 0;
    }
    for (let i = 0; i < this.dashTrailTtl.length; i++) {
      if (this.dashTrailTtl[i] > 0) this.dashTrailTtl[i] = Math.max(0, this.dashTrailTtl[i] - dt);
    }
    const regenPerSec = this.effectiveRegenPerSec();
    if (regenPerSec > 0 && this.hp > 0) {
      this.hp = Math.min(this.maxHp, this.hp + regenPerSec * dt);
    }

    // 연속 처치 피버: 지속 시간·게이지 감쇠 (시간 정지 중에는 둘 다 멈춘다)
    if (!timeFrozen) this.updateFever(dt);
    // 근무지별 환경 기믹: 주기·지속 시간 타이머 (시간 정지 중에는 멈춘다)
    if (!timeFrozen) this.updateStageEnv(dt);

    // 플레이어 이동 (PR-A 잉크 웅덩이 위에서는 감속만, 피해 없음)
    this.input.sample();
    let inkSlow = 1;
    for (let i = 0; i < this.inkTtl.length; i++) {
      if (this.inkTtl[i] <= 0) continue;
      this.inkTtl[i] -= dt;
      const idx = this.px - this.inkX[i]; const idy = this.py - this.inkY[i];
      const ir = g.tuning.inkPuddleRadiusPx;
      if (idx * idx + idy * idy <= ir * ir) inkSlow = 1 - g.tuning.inkPuddleSlowFactor;
    }
    // 수취인 지정 소포 운반 중에는 이동이 조금 느려지고, 봉인 왁스 탄에 맞으면 잠시 둔화된다
    const carrySlow = this.parcelCarried ? g.addresseeParcel.carrySpeedMul : 1;
    const waxSlow = this.waxSlowTimer > 0 ? 1 - this.waxSlowFactor : 1;
    const speed = this.cfg.player.speed * this.speedMul * inkSlow * waxSlow * carrySlow;
    if (this.dashSec > 0) {
      // 대시 중: 대시 방향으로만 이동하고 입력에 의한 방향 전환은 잠근다 (경계 처리는 일반 이동과 같다)
      const dashCfg = this.cfg.game.dash;
      this.dashSec = Math.max(0, this.dashSec - dt);
      // 신규 노드 「잔상 달리기」: 대시 이동 속도 가산 (PR #121)
      const dashSpeed = this.cfg.player.speed * this.speedMul * dashCfg.speedMul
        * (1 + this.metaBonus('afterimage_run')) * carrySlow;
      this.px += this.dashDirX * dashSpeed * dt;
      this.py += this.dashDirY * dashSpeed * dt;
      this.dashTrailTimer -= dt;
      if (this.dashTrailTimer <= 0) {
        // 지속 시간 동안 잔상을 고르게 나누어 남긴다
        this.dashTrailTimer += dashCfg.durationSec / Math.max(1, dashCfg.afterimageCount);
        this.spawnDashAfterimage();
      }
      // 한결 고유 규칙(먹빛 보법): 대시 이동 경로를 따라 잉크 자국을 분할 생성
      if (this.dashInkDropsLeft > 0) {
        const stepSec = dashCfg.durationSec / Math.max(1, this.ruleDashInkDrops - 1);
        this.dashInkDropTimer -= dt;
        while (this.dashInkDropsLeft > 0 && this.dashInkDropTimer <= 0) {
          this.spawnDashInk(this.px, this.py);
          this.dashInkDropsLeft--;
          this.dashInkDropTimer += stepSec;
        }
      }
    } else {
      this.px += this.input.moveX * speed * dt;
      this.py += this.input.moveY * speed * dt;
      if (this.input.moveX !== 0 || this.input.moveY !== 0) {
        const m = Math.hypot(this.input.moveX, this.input.moveY) || 1;
        this.faceX = this.input.moveX / m;
        this.faceY = this.input.moveY / m;
      }
    }
    // 한양 돌풍: 발동 중이면 플레이어가 바람 방향으로 밀린다 (windPlayerPxPerSec)
    if (this.envActive && (this.envDirX !== 0 || this.envDirY !== 0)) {
      this.px += this.envDirX * this.envWindPlayerPx * dt;
      this.py += this.envDirY * this.envWindPlayerPx * dt;
    }

    // 긴급 배달 미션: 발동 주기·남은 시간·배달 완료 판정 (이동 뒤 위치로 판정)
    this.updateDeliveryMission(dt, timeFrozen);
    // 수취인 지정 소포: 등장 타이머·줍기·수취인 도착 판정 (이동 뒤 위치로 판정)
    this.updateAddresseeParcel(dt, timeFrozen);
    // 맵 파괴 오브젝트: 회수·등장 타이머 (일시정지·팝업 중에는 고정 스텝이 멈춰 타이머도 멈춘다)
    this.updateDestructibles(dt, timeFrozen);

    // 스폰·보스 패턴은 황금 모래시계의 시간 정지 중 정지한다 (플레이어 이동·무기·우표 흡수는 정상)
    if (!timeFrozen) {
      // 스폰 (시간에 따라 간격 감소·배치 증가) — 특급 배달은 game.quickMode.spawn 곡선 사용
      const runQuick = this.quick();
      const spawnCfg = runQuick ? runQuick.spawn : g.spawn;
      const tRatio = Math.min(1, this.gameTime / this.runDurationSec());
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        let interval = (spawnCfg.intervalStartSec +
          (spawnCfg.intervalEndSec - spawnCfg.intervalStartSec) * tRatio)
          * this.stage().spawnIntervalMul * this.envSpawnIntervalActive
          * this.overtimeSpawnIntervalMul
          * (this.nightSurcharge ? NIGHT_SPAWN_INTERVAL_MUL : 1)
          * (this.dailyRunActive && this.dailyMod ? this.dailyMod.spawnIntervalMul : 1);
        // 연장 근무: 단계가 올라가도 스폰 간격이 하한 아래로 내려가지 않게 막는다
        if (this.overtimeActive) interval = Math.max(g.overtime.minSpawnIntervalSec, interval);
        this.spawnTimer += interval;
        let batch = Math.round(spawnCfg.batchStart +
          (spawnCfg.batchEnd - spawnCfg.batchStart) * tRatio);
        // PR-B: 이벤트 스폰 총량을 일반 스폰에서 차감해 총량 유지
        if (this.spawnDebt > 0) {
          // 배치당 차감 상한 — 이벤트 직후 긴 공백 방지, 총량은 부채로 유지 (PR-B Minor)
          const cut = Math.min(batch, this.spawnDebt,
            Math.ceil(batch * g.tuning.spawnDebtCutMaxRatio));
          batch -= cut; this.spawnDebt -= cut;
        }
        for (let i = 0; i < batch; i++) this.spawnEnemy(false);
      }
      this.eliteTimer -= dt;
      if (this.eliteTimer <= 0) {
        this.eliteTimer += g.spawn.eliteIntervalSec;
        this.spawnEnemy(true);
        this.eliteCount++;
      }
      // 연장 근무: eliteIntervalSec 마다 추가 엘리트 스폰 (시간 정지 중에는 멈춘다)
      if (this.overtimeActive) {
        this.overtimeEliteTimer -= dt;
        if (this.overtimeEliteTimer <= 0) {
          this.overtimeEliteTimer += g.overtime.eliteIntervalSec;
          let extraSpawned = 0;
          for (let i = 0; i < g.overtime.eliteCountPerWave; i++) {
            if (this.spawnEnemy(true) >= 0) { this.eliteCount++; extraSpawned++; }
          }
        }
      }

      // PR-B 스테이지 스폰 이벤트 (예고 3초 → 발동, 보스전 중이면 연기)
      this.updateSpawnEvents();

      // 보스 스폰 — 공통 보스(3:30·7:00·10:00) + 이 맵 전용 13:00 최종 보스만
      // (특급 배달은 맵 전용 최종 보스가 270초 · 300초 안에 오지 않는 보스는 Infinity 로 건너뜀)
      const bossStageId = this.stage().id;
      for (let i = 0; i < g.bosses.length; i++) {
        if (!this.bossInStage(i, bossStageId)) continue;
        if (this.bossSpawned[i] === 0 && this.gameTime >= this.bossSpawnSec(g.bosses[i])) {
          this.spawnBoss(i);
        }
      }
      this.updateBoss(dt);
      if (this.over) return;
    }

    // 적 이동 + 그리드 등록 (시간 정지 중에는 위치 고정 — 무기 판정용 그리드만 재구성)
    const en = this.enemies;
    const grid = this.enemyGrid;
    const shift = grid.cellShift;
    // 환경 기믹(마감 벨 상승·모래폭풍 감속)·연장 근무 이동속도 배율 — 기존 slowMul·moveMul과 곱해진다
    const envSpd = this.envEnemySpeedActive * this.overtimeSpeedMul;
    const pCx = Math.floor(this.px) >> shift;
    const pCy = Math.floor(this.py) >> shift;
    const pRadius = this.cfg.player.radius;
    grid.clear();
    if (timeFrozen) {
      for (let i = 0; i < en.cap; i++) {
        if (en.active[i] === 0) continue;
        if (en.hitFlash[i] > 0) en.hitFlash[i] = Math.max(0, en.hitFlash[i] - dt);
        grid.insert(i, en.x[i], en.y[i]);
      }
    } else {
      for (let i = 0; i < en.cap; i++) {
        if (en.active[i] === 0) continue;
        if (en.hitFlash[i] > 0) en.hitFlash[i] = Math.max(0, en.hitFlash[i] - dt);
        if (en.contactCd[i] > 0) en.contactCd[i] -= dt;
        let slowMul = 1;
        if (en.slowTimer[i] > 0) {
          en.slowTimer[i] -= dt;
          slowMul = 1 - en.slowFactor[i];
          if (en.slowTimer[i] <= 0) en.slowFactor[i] = 0;
        }
        const dx = this.px - en.x[i];
        const dy = this.py - en.y[i];
        const dist = Math.hypot(dx, dy);
        const def = g.enemies[en.kind[i]];
        const isNormal = en.boss[i] < 0 && en.elite[i] === 0;
        let moveMul = 1;
        // 일반 몹 고유 기믹: 주기적 순간 가속(만료 우표·깨진 모래시계·회전초 우편 뭉치)과 돌진 속도(폭주 분류 카트·폭주 파발마·증기 기관차 몹)
        let gimmickSpeedMul = 1;
        let chargeDash = false;
        if (en.boss[i] >= 0) {
          // 보스: 예고 중 정지, 돌진 중 고정 속도, 그 외 추격
          if (this.bossState === 1 || this.bossState === 3) moveMul = 0;
          else if (this.bossState === 2) {
            en.vx[i] = this.bossDashVx; en.vy[i] = this.bossDashVy;
            en.x[i] += en.vx[i] * dt; en.y[i] += en.vy[i] * dt;
            grid.insert(i, en.x[i], en.y[i]);
            continue;
          }
        }
        // 돌진형 3종(폭주 분류 카트·폭주 파발마·증기 기관차 몹): 사거리 안에 들면 예고(정지) → 직선 돌진(배율) → 쿨타임
        if (isNormal) {
          const ct = g.tuning;
          let trigger = 0; let tele = 0; let dash = 0; let dashMul = 0; let cooldown = 0;
          if (def.id === 'runaway_cart') {
            trigger = ct.runawayCartTriggerDistPx; tele = ct.runawayCartTelegraphSec;
            dash = ct.runawayCartDashSec; dashMul = ct.runawayCartDashSpeedMul; cooldown = ct.runawayCartCooldownSec;
          } else if (def.id === 'runaway_pabalma') {
            trigger = ct.runawayPabalmaTriggerDistPx; tele = ct.runawayPabalmaTelegraphSec;
            dash = ct.runawayPabalmaDashSec; dashMul = ct.runawayPabalmaDashSpeedMul; cooldown = ct.runawayPabalmaCooldownSec;
          } else if (def.id === 'steam_loco_mob') {
            trigger = ct.steamLocoMobTriggerDistPx; tele = ct.steamLocoMobTelegraphSec;
            dash = ct.steamLocoMobDashSec; dashMul = ct.steamLocoMobDashSpeedMul; cooldown = ct.steamLocoMobCooldownSec;
          } else if (def.id === 'compass_crab') {
            trigger = ct.compassCrabTriggerDistPx; tele = ct.compassCrabTelegraphSec;
            dash = ct.compassCrabDashSec; dashMul = ct.compassCrabDashSpeedMul; cooldown = ct.compassCrabCooldownSec;
          }
          if (trigger > 0) {
            if (en.aiState[i] === 0) {
              if (en.aiTimer[i] > 0) en.aiTimer[i] = Math.max(0, en.aiTimer[i] - dt);
              if (dist <= trigger && dist > 1 && en.aiTimer[i] <= 0) {
                en.aiState[i] = 1;
                en.aiTimer[i] = tele;
                en.vx[i] = 0; en.vy[i] = 0;
              }
            }
            if (en.aiState[i] === 1) {
              en.aiTimer[i] -= dt;
              moveMul = 0;
              if (en.aiTimer[i] <= 0) {
                en.aiState[i] = 2;
                en.aiTimer[i] = dash;
                en.aiDirX[i] = dist > 0.01 ? dx / dist : 1;
                en.aiDirY[i] = dist > 0.01 ? dy / dist : 0;
              }
            }
            if (en.aiState[i] === 2) {
              en.aiTimer[i] -= dt;
              chargeDash = true;
              gimmickSpeedMul = dashMul;
              if (en.aiTimer[i] <= 0) {
                en.aiState[i] = 0;
                en.aiTimer[i] = cooldown;
              }
            }
          }
        }
        // 만료 우표 유령: 3.5초마다 0.7초 동안 1.9배 순간 가속 (개체 위상으로 타이밍 분산)
        if (isNormal && def.id === 'expired_stamp') {
          const period = g.tuning.expiredStampBurstPeriodSec;
          const phase = ((this.gameTime + this.enemyPhase[i]) % period + period) % period;
          if (phase < g.tuning.expiredStampBurstSec) gimmickSpeedMul = g.tuning.expiredStampBurstSpeedMul;
        }
        // 깨진 모래시계 정령: 4초마다 1초 동안 1.65배 시간 왜곡 가속
        if (isNormal && def.id === 'broken_hourglass') {
          const period = g.tuning.brokenHourglassPeriodSec;
          const phase = ((this.gameTime + this.enemyPhase[i]) % period + period) % period;
          if (phase < g.tuning.brokenHourglassBurstSec) gimmickSpeedMul = g.tuning.brokenHourglassBurstSpeedMul;
        }
        // 회전초 우편 뭉치: 3.2초마다 0.8초 동안 1.85배 가속하며 굴러온다 (개체 위상으로 타이밍 분산)
        if (isNormal && def.id === 'tumble_mail') {
          const period = g.tuning.tumbleMailBurstPeriodSec;
          const phase = ((this.gameTime + this.enemyPhase[i]) % period + period) % period;
          if (phase < g.tuning.tumbleMailBurstSec) gimmickSpeedMul = g.tuning.tumbleMailBurstSpeedMul;
        }
        // 데이터 패킷(PR #116): 3초마다 0.6초 동안 2배 글리치 가속
        if (isNormal && def.id === 'data_packet') {
          const period = g.tuning.dataPacketBurstPeriodSec;
          const phase = ((this.gameTime + this.enemyPhase[i]) % period + period) % period;
          if (phase < g.tuning.dataPacketBurstSec) gimmickSpeedMul = g.tuning.dataPacketBurstSpeedMul;
        }
        // 시간 균열체(PR #116): 3.6초 주기 중 1초 가속, 나머지 구간 감속 — 속도를 계속 변조한다
        if (isNormal && def.id === 'chrono_glitch') {
          const period = g.tuning.chronoGlitchPeriodSec;
          const phase = ((this.gameTime + this.enemyPhase[i]) % period + period) % period;
          gimmickSpeedMul = phase < g.tuning.chronoGlitchBurstSec
            ? g.tuning.chronoGlitchAccelSpeedMul : g.tuning.chronoGlitchDecelSpeedMul;
        }
        if (def.rangedRange > 0 && dist < def.rangedRange) {
          moveMul = g.tuning.rangedMoveMultiplier;
          en.rangedCd[i] -= dt;
          if (en.rangedCd[i] <= 0 && dist > 1) {
            en.rangedCd[i] = def.rangedCooldownSec;
            const projSpeed = g.tuning.rangedProjectileSpeed;
            const projRadius = g.tuning.rangedProjectileRadius;
            const projTtl = g.tuning.rangedProjectileTtlSec;
            if (isNormal && def.id === 'sealed_wax') {
              // 봉인 왁스 정령: 끈적한 왁스 탄(hostileKind=1) — 피격 시 플레이어 둔화
              const pid = this.projectiles.spawn(en.x[i], en.y[i],
                dx / dist * projSpeed, dy / dist * projSpeed, projRadius, projTtl);
              if (pid >= 0) {
                this.assignHostileShot(pid, en.damage[i], i, en.generation[i], HOSTILE_SHOT_WAX);
              }
            } else if (isNormal && def.id === 'overdue_notice') {
              // 연체 독촉장: 붉은 도장 탄 3발을 부채꼴로 발사 (탄당 피해는 def.damage 기준 배율)
              const shots = Math.round(g.tuning.overdueFanShots);
              const mid = (shots - 1) * 0.5;
              const baseA = Math.atan2(dy, dx);
              for (let k = 0; k < shots; k++) {
                const a = baseA + (k - mid) * g.tuning.overdueFanStepRad;
                const pid = this.projectiles.spawn(en.x[i], en.y[i],
                  Math.cos(a) * projSpeed, Math.sin(a) * projSpeed, projRadius, projTtl);
                if (pid >= 0) {
                  this.assignHostileShot(pid, en.damage[i] * g.tuning.overdueShotDamageMul,
                    i, en.generation[i], HOSTILE_SHOT_STAMP);
                }
              }
            } else if (isNormal && def.id === 'beacon_ember') {
              // 봉수 불씨: 붉은 불씨 탄 3발을 부채꼴로 발사 (탄당 피해는 def.damage 기준 배율)
              const shots = Math.round(g.tuning.beaconEmberShots);
              const mid = (shots - 1) * 0.5;
              const baseA = Math.atan2(dy, dx);
              for (let k = 0; k < shots; k++) {
                const a = baseA + (k - mid) * g.tuning.beaconEmberStepRad;
                const pid = this.projectiles.spawn(en.x[i], en.y[i],
                  Math.cos(a) * projSpeed, Math.sin(a) * projSpeed, projRadius, projTtl);
                if (pid >= 0) {
                  this.assignHostileShot(pid, en.damage[i] * g.tuning.beaconEmberShotDamageMul,
                    i, en.generation[i], HOSTILE_SHOT_EMBER);
                }
              }
            } else if (isNormal && def.id === 'cannon_beacon') {
              // 항해 신호탄(PR #116): 놋쇠 포탄 3발을 부채꼴로 발사 (탄당 피해는 def.damage 기준 배율)
              const shots = Math.round(g.tuning.cannonBeaconShots);
              const mid = (shots - 1) * 0.5;
              const baseA = Math.atan2(dy, dx);
              for (let k = 0; k < shots; k++) {
                const a = baseA + (k - mid) * g.tuning.cannonBeaconStepRad;
                const pid = this.projectiles.spawn(en.x[i], en.y[i],
                  Math.cos(a) * projSpeed, Math.sin(a) * projSpeed, projRadius, projTtl);
                if (pid >= 0) {
                  this.assignHostileShot(pid, en.damage[i] * g.tuning.cannonBeaconShotDamageMul,
                    i, en.generation[i], HOSTILE_SHOT_CANNON);
                }
              }
            } else if (isNormal && def.id === 'spam_drone') {
              // 광고 드론(PR #116): 보랏빛 신호 레이저 1발을 직선 발사
              const pid = this.projectiles.spawn(en.x[i], en.y[i],
                dx / dist * projSpeed, dy / dist * projSpeed, projRadius, projTtl);
              if (pid >= 0) {
                this.assignHostileShot(pid, en.damage[i] * g.tuning.spamDroneShotDamageMul,
                  i, en.generation[i], HOSTILE_SHOT_LASER);
              }
            } else {
              const pid = this.projectiles.spawn(en.x[i], en.y[i],
                dx / dist * projSpeed,
                dy / dist * projSpeed,
                projRadius, projTtl);
              if (pid >= 0) {
                this.assignHostileShot(pid, en.damage[i], i, en.generation[i], 0);
              }
            }
          }
        }
        if (chargeDash) {
          // 돌진은 예고 끝에 고정한 방향으로만 직진한다
          en.vx[i] = en.aiDirX[i] * en.speed[i] * gimmickSpeedMul * slowMul * envSpd;
          en.vy[i] = en.aiDirY[i] * en.speed[i] * gimmickSpeedMul * slowMul * envSpd;
        } else if (dist > 0.01) {
          const moveSpd = en.speed[i] * slowMul * moveMul * envSpd * gimmickSpeedMul;
          en.vx[i] = dx / dist * moveSpd;
          en.vy[i] = dy / dist * moveSpd;
          // PR-A: 찢어진 사진은 진행 방향 수직 사인파로 지그재그 접근
          if (def.id === 'torn_photo' && isNormal) {
            const sway = Math.sin(this.gameTime * g.tuning.tornPhotoZigzagFreqHz
              * Math.PI * 2 + this.enemyPhase[i])
              * en.speed[i] * g.tuning.tornPhotoZigzagSpeedRatio * slowMul * envSpd;
            en.vx[i] += -dy / dist * sway;
            en.vy[i] += dx / dist * sway;
          }
          // PR #114: 장계 두루마리·현상수배지도 진행 방향 수직 사인파로 흔들리며 접근
          if (isNormal && (def.id === 'janggye_scroll' || def.id === 'wanted_poster')) {
            const isJanggye = def.id === 'janggye_scroll';
            const ratio = isJanggye ? g.tuning.janggyeScrollSwayRatio : g.tuning.wantedPosterSwayRatio;
            const freqHz = isJanggye ? g.tuning.janggyeScrollSwayFreqHz : g.tuning.wantedPosterSwayFreqHz;
            const sway = Math.sin(this.gameTime * freqHz * Math.PI * 2 + this.enemyPhase[i])
              * en.speed[i] * ratio * slowMul * envSpd;
            en.vx[i] += -dy / dist * sway;
            en.vy[i] += dx / dist * sway;
          }
          // PR #116: 유리병 편지(해류 드리프트)·광고 드론(비행 흔들림) — 진행 방향 수직 사인파
          if (isNormal && (def.id === 'bottle_mail' || def.id === 'spam_drone')) {
            const isBottle = def.id === 'bottle_mail';
            const ratio = isBottle ? g.tuning.bottleMailSwayRatio : g.tuning.spamDroneSwayRatio;
            const freqHz = isBottle ? g.tuning.bottleMailSwayFreqHz : g.tuning.spamDroneSwayFreqHz;
            const sway = Math.sin(this.gameTime * freqHz * Math.PI * 2 + this.enemyPhase[i])
              * en.speed[i] * ratio * slowMul * envSpd;
            en.vx[i] += -dy / dist * sway;
            en.vy[i] += dx / dist * sway;
          }
        } else {
          en.vx[i] = 0; en.vy[i] = 0;
        }
        en.x[i] += en.vx[i] * dt;
        en.y[i] += en.vy[i] * dt;
        grid.insert(i, en.x[i], en.y[i]);
      }

      // 적 분리 (9칸)
      const sepForce = this.cfg.enemy.separationStrength * dt;
      for (let i = 0; i < en.cap; i++) {
        if (en.active[i] === 0) continue;
        const baseCx = grid.entityCellX[i];
        const baseCy = grid.entityCellY[i];
        for (let oy = -1; oy <= 1; oy++) {
          const cy = baseCy + oy;
          for (let ox = -1; ox <= 1; ox++) {
            const cx = baseCx + ox;
            let j = grid.getHead(cx, cy);
            while (j !== -1) {
              const next = grid.nextNode[j];
              if (j > i && en.active[j] === 1 &&
                grid.entityCellX[j] === cx && grid.entityCellY[j] === cy) {
                const dx = en.x[j] - en.x[i];
                const dy = en.y[j] - en.y[i];
                const minD = en.radius[i] + en.radius[j];
                const dSq = dx * dx + dy * dy;
                if (dSq < minD * minD && dSq > 0.0001) {
                  const d = Math.sqrt(dSq);
                  const push = Math.min((minD - d) * 0.5, sepForce);
                  en.x[i] -= dx / d * push; en.y[i] -= dy / d * push;
                  en.x[j] += dx / d * push; en.y[j] += dy / d * push;
                }
              }
              j = next;
            }
          }
        }
      }

      // 플레이어 접촉 피해 (적별 쿨타임 + i-frame)
      for (let oy = -1; oy <= 1; oy++) {
        const cy = pCy + oy;
        for (let ox = -1; ox <= 1; ox++) {
          const cx = pCx + ox;
          let j = grid.getHead(cx, cy);
          while (j !== -1) {
            const next = grid.nextNode[j];
            if (en.active[j] === 1 && grid.entityCellX[j] === cx && grid.entityCellY[j] === cy) {
              const dx = en.x[j] - this.px;
              const dy = en.y[j] - this.py;
              const minD = pRadius + en.radius[j];
              const dSq = dx * dx + dy * dy;
              if (dSq < minD * minD) {
                if (dSq > 0.0001) {
                  const d = Math.sqrt(dSq);
                  en.x[j] += dx / d * (minD - d);
                  en.y[j] += dy / d * (minD - d);
                }
                if (en.contactCd[j] <= 0) {
                  en.contactCd[j] = g.enemyContactCooldownSec;
                  this.damagePlayer(en.damage[j], j);
                  if (this.over) return;
                }
              }
            }
            j = next;
          }
        }
      }
    }

    // 배달 노선: 이동 뒤 위치로 궤적을 남기고(적 그리드가 이번 프레임 위치로 갱신된 뒤),
    // 고리가 닫혔으면 안쪽 적에게 소인 폭발을 터뜨린다.
    this.updateDeliveryRoute(dt, timeFrozen);

    // 무기 자동 발사
    for (let i = 0; i < g.weapons.length; i++) {
      if (this.weaponLevel[i] === 0) continue;
      this.weaponTimer[i] -= dt;
      let guard = 0;
      while (this.weaponTimer[i] <= 0 && guard < g.tuning.weaponFireGuard) {
        this.fireWeapon(i);
        this.poses.noteAttack(); // 렌더 전용: 무기 발사 직후 공격 포즈(Pose3)
        const lv = this.weaponLevel[i];
        const evoCd = this.evolved[i] === 1 && this.evolutionByWeapon[i]
          ? this.evolutionByWeapon[i]!.cooldownMul : 1;
        const fusionCd = this.fusionByWeapon[i] ? this.fusionByWeapon[i]!.cooldownMul : 1;
        this.weaponTimer[i] += g.weapons[i].cooldownSec * g.growthCooldown[lv - 1] * this.cdMul * evoCd * fusionCd;
        guard++;
      }
      if (this.weaponTimer[i] < -g.tuning.weaponTimerDebtClampSec) this.weaponTimer[i] = 0;
    }

    // 투사체
    const pr = this.projectiles;
    for (let p = 0; p < pr.cap; p++) {
      if (pr.active[p] === 0) continue;
      // 시간 정지 중에는 적 탄환(hostile)의 이동·수명·피격 판정이 모두 멈춘다
      if (timeFrozen && pr.hostile[p] === 1) continue;
      if (pr.homing[p] === 1) {
        const t = pr.targetId[p];
        if (t >= 0 && en.active[t] === 1 && en.generation[t] === pr.targetGen[p]) {
          const dx = en.x[t] - pr.x[p];
          const dy = en.y[t] - pr.y[p];
          const d = Math.hypot(dx, dy) || 1;
          const spd = Math.hypot(pr.vx[p], pr.vy[p]) || 1;
          const steer = g.tuning.homingSteerPerSec * dt;
          pr.vx[p] += (dx / d * spd - pr.vx[p]) * steer;
          pr.vy[p] += (dy / d * spd - pr.vy[p]) * steer;
          const ns = Math.hypot(pr.vx[p], pr.vy[p]) || 1;
          pr.vx[p] = pr.vx[p] / ns * spd;
          pr.vy[p] = pr.vy[p] / ns * spd;
        }
      }
      pr.x[p] += (pr.vx[p] + this.envDirX * (pr.hostile[p] === 1 ? 0 : this.envWindProjectilePx)) * dt;
      pr.y[p] += (pr.vy[p] + this.envDirY * (pr.hostile[p] === 1 ? 0 : this.envWindProjectilePx)) * dt;
      // 연체 독촉장 도장 탄: 비행 중 가벼운 좌우 부유 흔들림(누적 표류 없이 진폭 고정)
      if (pr.hostile[p] === 1 && pr.hostileKind[p] === HOSTILE_SHOT_STAMP) {
        const wt2 = g.tuning;
        const pspd = Math.hypot(pr.vx[p], pr.vy[p]) || 1;
        const wPh = this.gameTime * wt2.overdueWobbleFreqHz * Math.PI * 2 + p * 1.7;
        const wob = Math.cos(wPh) * wt2.overdueWobbleAmpPx * wt2.overdueWobbleFreqHz * Math.PI * 2 * dt;
        pr.x[p] += -pr.vy[p] / pspd * wob;
        pr.y[p] += pr.vx[p] / pspd * wob;
      }
      // PR #114 봉수 불씨의 붉은 불씨 탄: 비행 중 가볍게 일렁이는 부유 흔들림
      if (pr.hostile[p] === 1 && pr.hostileKind[p] === HOSTILE_SHOT_EMBER) {
        const wt3 = g.tuning;
        const pspd3 = Math.hypot(pr.vx[p], pr.vy[p]) || 1;
        const wPh3 = this.gameTime * wt3.beaconEmberWobbleFreqHz * Math.PI * 2 + p * 1.3;
        const wob3 = Math.cos(wPh3) * wt3.beaconEmberWobbleAmpPx * wt3.beaconEmberWobbleFreqHz * Math.PI * 2 * dt;
        pr.x[p] += -pr.vy[p] / pspd3 * wob3;
        pr.y[p] += pr.vx[p] / pspd3 * wob3;
      }
      // PR #116 항해 신호탄의 놋쇠 포탄: 비행 중 가볍게 흔들리는 포탄 궤적
      if (pr.hostile[p] === 1 && pr.hostileKind[p] === HOSTILE_SHOT_CANNON) {
        const wt4 = g.tuning;
        const pspd4 = Math.hypot(pr.vx[p], pr.vy[p]) || 1;
        const wPh4 = this.gameTime * wt4.cannonBeaconWobbleFreqHz * Math.PI * 2 + p * 1.1;
        const wob4 = Math.cos(wPh4) * wt4.cannonBeaconWobbleAmpPx * wt4.cannonBeaconWobbleFreqHz * Math.PI * 2 * dt;
        pr.x[p] += -pr.vy[p] / pspd4 * wob4;
        pr.y[p] += pr.vx[p] / pspd4 * wob4;
      }
      pr.ttl[p] -= dt;
      if (pr.ttl[p] <= 0) {
        // 스킬 소포(민준 「특급 소포」): 사거리 끝에 닿아도 그 자리에서 터뜨린다
        if (pr.weaponIdx[p] === SKILL_PROJ_PARCEL && pr.blastRadius[p] > 0) {
          const bx = pr.x[p]; const by = pr.y[p];
          const br = pr.blastRadius[p]; const bd = pr.damage[p]; const bk = pr.knockback[p];
          pr.release(p);
          this.effects.spawn(EFFECT_STAMP, bx, by, br, 0.36, true, Math.random());
          this.squashNearbyEnemies(br, 0.16);
          this.startShake(3.4, 0.14);
          this.blastOnImpact(bx, by, br, bd, bk, -1, 1);
        } else {
          pr.release(p);
        }
        continue;
      }

      // 2차 변형(시간 우편 열차): 화면 끝에 닿으면 반대편에서 되돌아와 다시 횡단한다
      if (pr.hostile[p] === 0 && pr.weaponIdx[p] >= 0
        && this.weaponTag[pr.weaponIdx[p]] === WEAPON_TAG_TIME_TRAIN) {
        if ((pr.x[p] - this.cartStartX[p]) * this.cartDirX[p] >= this.cartTravel[p]) {
          if (this.cartPassLeft[p] > 0) {
            this.cartPassLeft[p]--;
            this.cartStartX[p] = pr.x[p]; // 화면 끝에서 바로 되돌아와 반대로 다시 건넌다
            pr.vx[p] = -pr.vx[p];
            this.cartDirX[p] = -this.cartDirX[p];
            pr.hitCount[p] = 0; // 새 횡단은 같은 적을 다시 때린다
          } else {
            pr.release(p);
            continue;
          }
        }
      }

      if (pr.hostile[p] === 1) {
        const dx = this.px - pr.x[p];
        const dy = this.py - pr.y[p];
        const minD = pRadius + pr.radius[p];
        if (dx * dx + dy * dy <= minD * minD) {
          const blocked = this.nextRand() < this.blockChance;
          const hostileDamage = pr.damage[p];
          const hostileKind = pr.hostileKind[p];
          const srcId = pr.targetId[p];
          const srcGen = pr.targetGen[p];
          const attacker = (srcId >= 0 && srcId < en.cap && en.active[srcId] === 1
            && en.generation[srcId] === srcGen) ? srcId : -1;
          pr.release(p);
          if (!blocked) {
            const canBeHit = !this.invincible && this.iframe <= 0 && this.dashInvuln <= 0;
            // 봉인 왁스 탄: 실제로 맞으면 1.5초 동안 30% 둔화 (무적 시간 중 피격은 갱신하지 않는다)
            if (hostileKind === HOSTILE_SHOT_WAX && canBeHit) {
              const wt = g.tuning;
              this.waxSlowTimer = Math.max(this.waxSlowTimer, wt.sealedWaxSlowSec);
              this.waxSlowFactor = Math.max(this.waxSlowFactor, wt.sealedWaxSlowFactor);
            }
            this.damagePlayer(hostileDamage, attacker);
            if (this.over) return;
          }
        }
        continue;
      }

      const pcx = Math.floor(pr.x[p]) >> shift;
      const pcy = Math.floor(pr.y[p]) >> shift;
      const cellRange = Math.max(1, Math.ceil(pr.radius[p] / this.cfg.grid.cellSize));
      let consumed = false;
      for (let oy = -cellRange; oy <= cellRange && !consumed; oy++) {
        const cy = pcy + oy;
        for (let ox = -cellRange; ox <= cellRange && !consumed; ox++) {
          const cx = pcx + ox;
          let j = grid.getHead(cx, cy);
          while (j !== -1) {
            const next = grid.nextNode[j];
            if (en.active[j] === 1 && !pr.hasHit(p, j) &&
              !(pr.hitCount[p] >= PROJECTILE_HIT_LIST_MAX && en.lastHitSeq[j] === pr.seq[p]) &&
              grid.entityCellX[j] === cx && grid.entityCellY[j] === cy) {
              const dx = en.x[j] - pr.x[p];
              const dy = en.y[j] - pr.y[p];
              const sumR = en.radius[j] + pr.radius[p];
              if (dx * dx + dy * dy <= sumR * sumR) {
                pr.recordHit(p, j);
                en.lastHitSeq[j] = pr.seq[p];
                const projDamage = pr.damage[p];
                const projWeaponIdx = pr.weaponIdx[p];
                const projKnockback = pr.knockback[p];
                const projBlast = pr.blastRadius[p];
                const projX = pr.x[p]; const projY = pr.y[p];
                const spd = Math.hypot(pr.vx[p], pr.vy[p]) || 1;
                const kx = pr.vx[p] / spd * projKnockback * g.tuning.knockbackDistanceFactor;
                const ky = pr.vy[p] / spd * projKnockback * g.tuning.knockbackDistanceFactor;
                if (projBlast > 0) {
                  const projEvolved = pr.evolved[p];
                  pr.release(p);
                  if (projWeaponIdx === SKILL_PROJ_PARCEL) {
                    this.effects.spawn(EFFECT_STAMP, projX, projY, projBlast, 0.36, true, Math.random());
                    this.squashNearbyEnemies(projBlast, 0.16);
                    this.startShake(3.4, 0.14);
                  }
                  this.blastOnImpact(projX, projY, projBlast,
                    projDamage, projKnockback, projWeaponIdx, projEvolved);
                  consumed = true;
                } else {
                  // 상태이상 감속 — 직격 투사체에도 slowFactor가 선언된 무기(봉랍 토치 등)는 명중 시 감속을 건다
                  if (projWeaponIdx >= 0) {
                    const projW = g.weapons[projWeaponIdx];
                    if (projW.slowFactor > 0) {
                      en.slowFactor[j] = Math.max(en.slowFactor[j], projW.slowFactor);
                      en.slowTimer[j] = Math.max(en.slowTimer[j], projW.slowSec);
                    }
                  }
                  this.damageEnemy(j, projDamage, kx, ky, false, projWeaponIdx);
                  if (pr.pierce[p] > 0) {
                    pr.pierce[p]--;
                  } else {
                    pr.release(p);
                    consumed = true;
                  }
                }
                if (consumed) break;
              }
            }
            j = next;
          }
        }
      }
      // 직격: 적 그리드에 닿지 않았으면 파괴 오브젝트와의 충돌을 검사한다
      if (!consumed && pr.active[p] === 1) {
        const dsProj = this.destructibles;
        if (dsProj.count > 0) {
          for (let d = 0; d < dsProj.cap; d++) {
            if (dsProj.active[d] === 0) continue;
            const hitCode = -(d + DESTRUCT_TARGET_OFFSET);
            if (pr.hasHit(p, hitCode)) continue;
            const dx = dsProj.x[d] - pr.x[p];
            const dy = dsProj.y[d] - pr.y[p];
            const sumR = dsProj.radius[d] + pr.radius[p];
            if (dx * dx + dy * dy > sumR * sumR) continue;
            pr.recordHit(p, hitCode);
            const projDamage = pr.damage[p];
            const projWeaponIdx = pr.weaponIdx[p];
            const projBlast = pr.blastRadius[p];
            const projX = pr.x[p]; const projY = pr.y[p];
            if (projBlast > 0) {
              const projEvolved = pr.evolved[p];
              pr.release(p);
              this.blastOnImpact(projX, projY, projBlast,
                projDamage, pr.knockback[p], projWeaponIdx, projEvolved);
            } else {
              this.damageDestructible(d, projDamage, projWeaponIdx);
              if (pr.pierce[p] > 0) pr.pierce[p]--;
              else pr.release(p);
            }
            break;
          }
        }
      }
    }

    // 장판 (잉크 웅덩이)
    const z = this.zones;
    for (let i = 0; i < z.cap; i++) {
      if (z.active[i] === 0) continue;
      z.ttl[i] -= dt;
      if (z.ttl[i] <= 0) { z.releaseZone(i); continue; }
      z.tickCd[i] -= dt;
      if (z.tickCd[i] <= 0) {
        z.tickCd[i] = g.tuning.zoneTickSec;
        const zWidx = this.zoneWeaponIdx[i];
        if (zWidx >= 0 && (this.weaponTag[zWidx] === WEAPON_TAG_TAPE_ROLL
          || this.weaponTag[zWidx] === WEAPON_TAG_INK_SEAL_ROUTE)) {
          // 소포 테이프 롤 — 50% 감속(slowSec 1초) + 이미 감긴 일반 적은 고정(pinSec), 보스·엘리트는 고정 면제
          // 합체 「먹빛 봉인 노선」 — 같은 규칙에 느린 감속(55%·1.2초) + 짧은 속박(0.8초)을 무기 수치대로 적용
          const tw = g.weapons[zWidx];
          this.tapeZoneTick(z.x[i], z.y[i], z.radius[i], z.dps[i] * g.tuning.zoneTickSec,
            tw.slowFactor, tw.slowSec, tw.pinSec ?? tw.slowSec, zWidx);
        } else {
          this.aoeDamage(z.x[i], z.y[i], z.radius[i], z.dps[i] * g.tuning.zoneTickSec, 0,
            z.slowFactor[i], g.tuning.zoneSlowSec, zWidx);
        }
      }
    }

    // 무기 확장 1차 — 궤도체(상시 회전) · 반송 엽서 · 지뢰 · 항공 낙하 소포
    for (let i = 0; i < this.orbitHitCd.length; i++) {
      if (this.orbitHitCd[i] > 0) this.orbitHitCd[i] = Math.max(0, this.orbitHitCd[i] - dt);
    }
    for (let i = 0; i < this.orbitInterceptTimer.length; i++) {
      if (this.orbitInterceptTimer[i] > 0) this.orbitInterceptTimer[i] = Math.max(0, this.orbitInterceptTimer[i] - dt);
    }
    this.updateOrbitSweep();
    this.updateBoomerangs(dt);
    this.updateMines(dt);
    this.updateArtillery(dt);
    this.updateWave2(dt);
    this.updateWave3(dt);
    this.updateWave4(dt);
    this.updateDashInks(dt);
    this.updateSkills(dt);
    if (this.killStreakTimer > 0) {
      this.killStreakTimer -= dt;
      if (this.killStreakTimer <= 0) {
        this.killStreakTimer = 0;
        this.killStreak = 0;
        this.lastStreakMilestone = 0;
      }
    }
    // 보스 피니시 슬로우모션 종료(tick에서 실시간으로 0.45초 감소) — 미뤄 둔 소포 상자·클리어 팝업을 이제 연다
    if (this.bossFinishPopupsPending && this.bossSlowMoSec <= 0) {
      this.bossFinishPopupsPending = false;
      if (!this.over) this.pumpPopups();
    }

    // 우표 자석/수집
    const st = this.stamps;
    const sGrid = this.stampGrid;
    sGrid.clear();
    for (let i = 0; i < st.cap; i++) {
      if (st.active[i] === 1) sGrid.insert(i, st.x[i], st.y[i]);
    }
    const magRange = Math.max(1, Math.ceil(this.magnetRadius / this.cfg.grid.cellSize));
    const magSq = this.magnetRadius * this.magnetRadius;
    const pickSq = this.cfg.stamp.pickupRadius * this.cfg.stamp.pickupRadius;
    // 대형 자석 우표: 남은 시간 동안 맵 전체의 모든 활성 우표를 강한 속도로 끌어와 흡수한다
    if (this.magnetAllSec > 0) this.magnetAllSec = Math.max(0, this.magnetAllSec - dt);
    const magnetAll = this.magnetAllSec > 0;
    const magSpd = (magnetAll ? g.fieldItems.magnetSpeed : this.cfg.stamp.magnetSpeed) * dt;
    let gained = 0;
    let collectedStamps = 0; // 게임필 줍기 연출용 수집 개수
    // 자석에 붙은 우표(전역 자석 중이면 모든 활성 우표)는 그리드 조회 범위 밖으로 밀려나도 계속 따라온다
    for (let i = 0; i < st.cap; i++) {
      if (st.active[i] === 0) continue;
      if (!magnetAll && st.magnetized[i] === 0) continue;
      if (magnetAll) st.magnetized[i] = 1;
      const dx = this.px - st.x[i];
      const dy = this.py - st.y[i];
      const dSq = dx * dx + dy * dy;
      if (dSq <= pickSq) {
        gained += st.expValue[i]; collectedStamps++;
        st.release(i);
      } else {
        const invD = 1 / (Math.sqrt(dSq) || 1);
        st.x[i] += dx * invD * magSpd;
        st.y[i] += dy * invD * magSpd;
      }
    }
    if (!magnetAll) {
      for (let oy = -magRange; oy <= magRange; oy++) {
        const cy = pCy + oy;
        for (let ox = -magRange; ox <= magRange; ox++) {
          const cx = pCx + ox;
          let s = sGrid.getHead(cx, cy);
          while (s !== -1) {
            const next = sGrid.nextNode[s];
            if (st.active[s] === 1 && st.magnetized[s] === 0 &&
              sGrid.entityCellX[s] === cx && sGrid.entityCellY[s] === cy) {
              const dx = this.px - st.x[s];
              const dy = this.py - st.y[s];
              const dSq = dx * dx + dy * dy;
              if (dSq <= pickSq) {
                gained += st.expValue[s]; collectedStamps++;
                st.release(s);
              } else if (dSq <= magSq) {
                st.magnetized[s] = 1;
                const invD = 1 / (Math.sqrt(dSq) || 1);
                st.x[s] += dx * invD * magSpd;
                st.y[s] += dy * invD * magSpd;
              }
            }
            s = next;
          }
        }
      }
    }
    // 피버 발동 중에는 획득 경험치 ×expMultiplier, 우표 묶음 패시브는 항상 ×expPassiveMul.
    // 소수 잔량은 버리지 않고 다음 획득에 더한다 (경험치 1개씩 주울 때도 배율이 실제로 적용되도록).
    if (gained > 0) {
      // 게임필 줍기 연출 5단계 중 Pop·파티클·연속 획득 음정 상승 (판정 무변경, 연출 전용)
      if (this.juiceOn() && collectedStamps > 0) {
        this.stampStreak = Math.min(24, this.stampStreak + collectedStamps);
        this.stampStreakTimer = 0.9;
        const step = Math.min(12, this.stampStreak);
        const penta = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26, 28][step];
        this.audio.playTone(660 * Math.pow(2, penta / 12), 0.09, 0.035, 'triangle');
        const pc = this.cfg.particle;
        const burst = Math.min(10, 2 + collectedStamps);
        for (let k = 0; k < burst; k++) {
          const a = this.nextRand() * Math.PI * 2;
          const sp = pc.speedSpread * (0.35 + this.nextRand() * 0.5);
          this.particles.spawn(this.px, this.py - 10, Math.cos(a) * sp, Math.sin(a) * sp - 40,
            (pc.lifeMinSec + this.nextRand() * (pc.lifeMaxSec - pc.lifeMinSec)) * 0.55,
            (this.nextRand() * this.cfg.colors.particles.length) | 0);
        }
      }
      const mult = this.expPassiveMul * (this.feverActiveSec > 0 ? this.cfg.game.fever.expMultiplier : 1);
      const total = gained * mult + this.feverExpCarry;
      const whole = Math.floor(total);
      this.feverExpCarry = total - whole;
      if (whole > 0) this.gainExp(whole);
    }

    // 소포 상자 획득
    const chestPickSq = g.tuning.chestPickupRadius * g.tuning.chestPickupRadius;
    for (let i = 0; i < this.chestActive.length; i++) {
      if (this.chestActive[i] === 0) continue;
      const dx = this.px - this.chestX[i];
      const dy = this.py - this.chestY[i];
      if (dx * dx + dy * dy <= chestPickSq) {
        this.chestActive[i] = 0;
        this.pendingChests++;
      }
    }
    if (this.pendingChests > 0) this.pumpPopups();

    // 필드 드롭 아이템 획득 (픽업 반경) — 시간 정지 중에도 정상 동작
    const fit = this.fieldItems;
    const itemPickSq = g.fieldItems.pickupRadius * g.fieldItems.pickupRadius;
    for (let i = 0; i < fit.cap; i++) {
      if (fit.active[i] === 0) continue;
      const dx = this.px - fit.x[i];
      const dy = this.py - fit.y[i];
      if (dx * dx + dy * dy <= itemPickSq) {
        const kind = fit.kind[i];
        fit.release(i);
        this.applyFieldItem(kind);
      }
    }

    // 파티클/데미지 숫자/빔 수명
    const pt = this.particles;
    for (let i = 0; i < pt.cap; i++) {
      if (pt.active[i] === 0) continue;
      pt.x[i] += pt.vx[i] * dt; pt.y[i] += pt.vy[i] * dt;
      pt.life[i] -= dt;
      if (pt.life[i] <= 0) pt.release(i);
    }
    const dn = this.dmgNums;
    for (let i = 0; i < dn.cap; i++) {
      if (dn.active[i] === 0) continue;
      dn.y[i] += dn.vy[i] * dt;
      dn.life[i] -= dt;
      if (dn.life[i] <= 0) dn.release(i);
    }
    for (let i = 0; i < MAX_BEAMS; i++) {
      if (this.beamTtl[i] > 0) this.beamTtl[i] -= dt;
    }
    this.effects.update(dt);
  }

  /* ---------------- 렌더 ---------------- */

  /** PR #169 안 3: 이미지를 (dx,dy,dw,dh)에 cover 크롭으로 꽉 채워 그린다 — 비율 유지(찌그러짐 없음), 초점으로 크롭 위치 선택 */
  private drawFloorCover(ctx: CanvasRenderingContext2D, img: HTMLImageElement, dx: number, dy: number,
    dw: number, dh: number, focusX = 0.5, focusY = 0.5): void {
    const iw = img.naturalWidth; const ih = img.naturalHeight;
    if (iw <= 0 || ih <= 0 || dw <= 0 || dh <= 0) return;
    const scale = Math.max(dw / iw, dh / ih);
    const sw = Math.min(iw, dw / scale); const sh = Math.min(ih, dh / scale);
    const sx = Math.max(0, Math.min(iw - sw, focusX * (iw - sw)));
    const sy = Math.max(0, Math.min(ih - sh, focusY * (ih - sh)));
    ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
  }

  /** PR #169 안 3: 가장자리 비네트 그라디언트(단위 원 좌표) — 시안의 타원 프로필 smoothstep(중앙 45%→모서리 105%)을 스톱 9개로 근사 */
  private makeFloorVignette(ctx: CanvasRenderingContext2D): CanvasGradient {
    const s2 = Math.SQRT2;
    const g = ctx.createRadialGradient(0, 0, 0.45 * s2, 0, 0, 1.05 * s2);
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      const smooth = t * t * (3 - 2 * t);
      g.addColorStop(t, `rgba(${FLOOR_VIGNETTE_COLOR}, ${(FLOOR_VIGNETTE_MAX_ALPHA * smooth).toFixed(4)})`);
    }
    return g;
  }

  /** 스테이지 바닥 패턴 192px 타일을 오프스크린 캔버스에 1회 그려 패턴으로 반환 */
  private bakeFloorPattern(stage: StageDef): CanvasPattern | null {
    const tile = 192;
    const c = document.createElement('canvas');
    c.width = tile; c.height = tile;
    const g = c.getContext('2d');
    if (g === null) return null;
    g.strokeStyle = stage.accent;
    g.lineWidth = 3;
    g.beginPath();
    if (stage.pattern === 'post') {
      // 봉투 윤곽 + 플랩 대각선
      g.rect(51, 66, 90, 60);
      g.moveTo(51, 66); g.lineTo(96, 102);
      g.lineTo(141, 66);
    } else if (stage.pattern === 'hanok') {
      // 기와 곡선 2줄
      for (let row = 0; row < 2; row++) {
        const baseY = 72 + row * 54;
        for (let i = 0; i < 4; i++) {
          g.moveTo(24 + i * 42, baseY);
          g.arc(45 + i * 42, baseY, 21, Math.PI, 0);
        }
      }
    } else if (stage.pattern === 'desert') {
      // 모래 물결 + 선인장 실루엣 획
      g.moveTo(18, 132);
      g.quadraticCurveTo(66, 108, 114, 132);
      g.quadraticCurveTo(150, 150, 180, 132);
      g.moveTo(144, 87); g.lineTo(144, 45);
      g.moveTo(144, 63); g.lineTo(126, 63);
      g.lineTo(126, 48);
      g.moveTo(144, 72); g.lineTo(162, 72);
      g.lineTo(162, 57);
    } else if (stage.pattern === 'harbor') {
      // 물결 2줄 + 나침반 원·바늘 + 닻 획 (PR #116)
      g.moveTo(18, 118);
      g.quadraticCurveTo(48, 100, 78, 118);
      g.quadraticCurveTo(108, 136, 138, 118);
      g.quadraticCurveTo(162, 103, 180, 116);
      g.moveTo(30, 150);
      g.quadraticCurveTo(60, 132, 90, 150);
      g.quadraticCurveTo(120, 168, 150, 150);
      g.moveTo(144, 58); g.arc(126, 58, 18, 0, Math.PI * 2);
      g.moveTo(126, 44); g.lineTo(126, 72);
      g.moveTo(118, 52); g.lineTo(134, 52);
      g.moveTo(42, 42); g.lineTo(42, 74);
      g.moveTo(32, 54); g.lineTo(52, 54);
      g.arc(42, 74, 14, 0.15 * Math.PI, 0.85 * Math.PI);
    } else if (stage.pattern === 'orbit') {
      // 궤도(orbit): 육각형 2개 + 회로선·노드 획 (PR #116)
      for (let i = 0; i < 6; i++) {
        const a = Math.PI / 6 + i * Math.PI / 3;
        const hx = 68 + Math.cos(a) * 30;
        const hy = 74 + Math.sin(a) * 30;
        if (i === 0) g.moveTo(hx, hy); else g.lineTo(hx, hy);
      }
      g.closePath();
      for (let i = 0; i < 6; i++) {
        const a = Math.PI / 6 + i * Math.PI / 3;
        const hx = 146 + Math.cos(a) * 22;
        const hy = 142 + Math.sin(a) * 22;
        if (i === 0) g.moveTo(hx, hy); else g.lineTo(hx, hy);
      }
      g.closePath();
      g.moveTo(98, 74); g.lineTo(132, 74); g.lineTo(146, 88);
      g.moveTo(146, 120); g.lineTo(146, 100);
      g.moveTo(68, 104); g.lineTo(68, 138); g.lineTo(112, 138);
      g.moveTo(112, 138); g.arc(112, 138, 3, 0, Math.PI * 2);
      g.moveTo(132, 74); g.arc(132, 74, 3, 0, Math.PI * 2);
      g.moveTo(68, 138); g.arc(68, 138, 3, 0, Math.PI * 2);
    }
    g.stroke();
    return this.ctx.createPattern(c, 'repeat');
  }

  /** 보스 방향 표시기 숨김 (보스 사망·화면 안·리셋 시) */
  private hideBossIndicator(): void {
    if (this.bossIndicatorShown) {
      document.getElementById('boss-indicator')?.classList.add('hidden');
      this.bossIndicatorShown = false;
    }
    this.bossIndicatorDefIdx = -1;
    this.bossIndicatorMeters = -1;
  }

  /**
   * 보스가 화면 밖일 때 화면 가장자리에 방향 화살표 + 「이름 거리m」 표시.
   * 매 프레임 DOM 스타일 변경은 transform만 사용하고, 문자열은 거리 정수 m가 바뀔 때만 갱신한다.
   */
  private updateBossIndicator(baseCamX: number, baseCamY: number, lw: number, lh: number): void {
    const id = this.bossEnemyId;
    const en = this.enemies;
    if (!this.started || this.over || id < 0 || this.bossDefIdx < 0 || en.active[id] === 0) {
      this.hideBossIndicator();
      return;
    }
    const bx = en.x[id] - baseCamX;
    const by = en.y[id] - baseCamY;
    const margin = BOSS_INDICATOR_VIEW_MARGIN;
    if (bx >= -margin && bx <= lw + margin && by >= -margin && by <= lh + margin) {
      this.hideBossIndicator();
      return;
    }
    const el = document.getElementById('boss-indicator');
    const arrow = document.getElementById('boss-indicator-arrow');
    const label = document.getElementById('boss-indicator-label');
    if (!el || !arrow || !label) return;

    const dx = en.x[id] - this.px;
    const dy = en.y[id] - this.py;
    const dist = Math.sqrt(dx * dx + dy * dy);
    const meters = Math.max(1, Math.round(dist / BOSS_INDICATOR_PX_PER_M));
    if (!this.bossIndicatorShown) {
      // 상단 HUD(보스 HP 바 포함) 아래로 내려서 잘리지 않게 한다
      const hud = document.getElementById('game-hud');
      const hudBottom = hud ? hud.getBoundingClientRect().bottom : 0;
      this.bossIndicatorTopInset = Math.max(54, hudBottom + 16);
      el.classList.remove('hidden');
      this.bossIndicatorShown = true;
      this.bossIndicatorDefIdx = this.bossDefIdx;
      this.bossIndicatorMeters = meters;
      const text = this.cfg.game.bosses[this.bossDefIdx].name + ' ' + meters + 'm';
      label.textContent = text;
      this.bossIndicatorLabelLen = text.length;
      this.bossIndicatorHalfW = Math.max(44, el.offsetWidth * 0.5);
      this.bossIndicatorHalfH = Math.max(13, el.offsetHeight * 0.5);
    } else if (meters !== this.bossIndicatorMeters || this.bossDefIdx !== this.bossIndicatorDefIdx) {
      // 거리 정수 m·보스 종류가 바뀔 때만 문자열 갱신. 폭은 라벨 길이가 바뀔 때만
      // 다시 재 동기 레이아웃(offsetWidth)을 거리 변화마다 강제하지 않는다.
      this.bossIndicatorDefIdx = this.bossDefIdx;
      this.bossIndicatorMeters = meters;
      const text = this.cfg.game.bosses[this.bossDefIdx].name + ' ' + meters + 'm';
      label.textContent = text;
      if (text.length !== this.bossIndicatorLabelLen) {
        this.bossIndicatorLabelLen = text.length;
        this.bossIndicatorHalfW = Math.max(44, el.offsetWidth * 0.5);
        this.bossIndicatorHalfH = Math.max(13, el.offsetHeight * 0.5);
      }
    }

    // CSS 픽셀 기준 가장자리 안쪽 직사각형에 레이캐스트 (논리→CSS 배율은 등비라 방향 벡터 그대로 사용)
    const cssW = this.vp.cssW; const cssH = this.vp.cssH;
    const cx = cssW * 0.5; const cy = cssH * 0.5;
    const hw = this.bossIndicatorHalfW; const hh = this.bossIndicatorHalfH;
    const left = hw + 8; const right = cssW - hw - 8;
    const top = this.bossIndicatorTopInset + hh;
    const bottom = cssH - hh - 10;
    let tx = Infinity; let ty = Infinity;
    if (dx > 0) tx = (right - cx) / dx; else if (dx < 0) tx = (left - cx) / dx;
    if (dy > 0) ty = (bottom - cy) / dy; else if (dy < 0) ty = (top - cy) / dy;
    const t = Math.min(tx, ty);
    let ix = cx + dx * t; let iy = cy + dy * t;
    if (!(ix >= left && ix <= right)) ix = Math.max(left, Math.min(right, ix));
    if (!(iy >= top && iy <= bottom)) iy = Math.max(top, Math.min(bottom, iy));
    const itx = Math.round(ix - hw); const ity = Math.round(iy - hh);
    if (itx !== this.bossIndicatorTx || ity !== this.bossIndicatorTy) {
      this.bossIndicatorTx = itx; this.bossIndicatorTy = ity;
      el.style.transform = 'translate3d(' + itx + 'px,' + ity + 'px,0)';
    }
    const angle = Math.round(Math.atan2(dy, dx) * 100) / 100;
    if (angle !== this.bossIndicatorAngle) {
      this.bossIndicatorAngle = angle;
      arrow.style.transform = 'rotate(' + angle + 'rad)';
    }
  }

  private render(): void {
    const ctx = this.ctx;
    const vp = this.vp;
    const lw = vp.logicalW; const lh = vp.logicalH;
    // PR #122 미세 줌(펀치 줌) — 보스 등장·처치·합체/진화 순간에만 1.04배로 당겼다가 부드럽게 원복.
    // 화면 중심(lw/2, lh/2)을 고정한 채 월드·캔버스만 확대한다 (DOM HUD·모달 무영향)
    let punchZoom = 1;
    if (this.juiceOn() && this.started && !this.paused && !this.over
      && this.juiceZoomSec > 0 && this.juiceZoomDur > 0) {
      const k = Math.min(1, this.juiceZoomSec / this.juiceZoomDur);
      punchZoom = 1 + this.juiceZoomAmt * k * k;
    }
    if (punchZoom > 1.0005) {
      ctx.setTransform(vp.scaleX * punchZoom, 0, 0, vp.scaleY * punchZoom,
        vp.scaleX * lw * 0.5 * (1 - punchZoom), vp.scaleY * lh * 0.5 * (1 - punchZoom));
    } else {
      ctx.setTransform(vp.scaleX, 0, 0, vp.scaleY, 0, 0);
    }
    const atlasGap = Math.max(vp.scaleX, vp.scaleY) - this.atlas.scale;
    ctx.imageSmoothingEnabled = !vp.isIntegerScale || atlasGap > 0.05;
    const stage = this.stage();
    ctx.fillStyle = stage.floor;
    ctx.fillRect(0, 0, lw, lh);
    const baseCamX = Math.round(this.px - lw * 0.5);
    const baseCamY = Math.round(this.py - lh * 0.5);
    // 화면 흔들림: 캔버스 카메라 오프셋에만 적용 (HUD·모달은 DOM이라 무영향)
    let shakeX = 0; let shakeY = 0;
    if (this.started && !this.paused && !this.over &&
      this.shakeTimeLeft > 0 && this.shakeDur > 0 &&
      this.screenShake && !this.prefersReducedMotion) {
      const k = this.shakeTimeLeft / this.shakeDur;
      const a = this.shakeAmp * k;
      shakeX = Math.round((Math.random() * 2 - 1) * a);
      shakeY = Math.round((Math.random() * 2 - 1) * a);
    }
    const camX = baseCamX + shakeX;
    const camY = baseCamY + shakeY;
    this.updateBossIndicator(baseCamX, baseCamY, lw, lh);
    this.updateDeliveryIndicator(baseCamX, baseCamY, lw, lh);
    this.updateAddresseeHud(baseCamX, baseCamY, lw, lh);
    this.updateDeliveryBanner();
    this.updateStageEnvBanner();
    const cell = this.cfg.grid.cellSize;
    const stageIdx = this.activeStageIdx();
    // PR #115: 스테이지별 AI 일러스트 배경 타일(384px, 이음매 없는 반복)을 createPattern으로 채운다.
    // 이미지 로드 전·실패 시에는 아래 절차 패턴(192px)으로 폴백한다. 패턴은 스테이지 인덱스별로
    // 1회 만들어 캐시하므로 매 프레임 재생성하지 않는다.
    // PR #169 안 3: fillRect(stage.floor) 다음에 ① 일러스트 언더레이 ② 보강 타일(60%) ③ 격자선(95%)
    //   ④ 가장자리 비네트 ⑤ 엣지 프레임 순서로 깐다. 타일 미로드(폴백)면 새 레이어는 그리지 않고 예전
    //   절차 패턴 외관을 그대로 유지한다. 일러스트·엣지 프레임만 로드 실패하면 조용히 건너뛴다.
    const layerTune = FLOOR_LAYER_TUNING[stage.pattern];
    const tileImg = this.floorTileSheet.image(stage.pattern);
    let tileDrawn = false;
    if (tileImg !== null) {
      let tilePattern = this.floorTilePatterns[stageIdx] ?? null;
      if (tilePattern === null) {
        tilePattern = ctx.createPattern(tileImg, 'repeat');
        if (tilePattern !== null) {
          this.floorTilePatterns[stageIdx] = tilePattern;
          this.floorTileSizes[stageIdx] = tileImg.naturalWidth || FLOOR_TILE_SIZE;
        }
      }
      if (tilePattern !== null) {
        // ① 일러스트 언더레이 — 화면 기준 cover 크롭(찌그러짐 없음), 맵별 불투명도
        const illusImg = this.floorTileSheet.illustration(stage.pattern);
        if (illusImg !== null) {
          ctx.globalAlpha = layerTune.illustAlpha;
          this.drawFloorCover(ctx, illusImg, 0, 0, lw, lh);
          ctx.globalAlpha = 1;
        }
        // ② 보강 타일 패턴 — 기존 격자 스크롤과 같은 오프셋 정렬
        const tile = this.floorTileSizes[stageIdx] || FLOOR_TILE_SIZE;
        const offX = -(((camX % tile) + tile) % tile);
        const offY = -(((camY % tile) + tile) % tile);
        if (typeof tilePattern.setTransform === 'function') {
          tilePattern.setTransform(new DOMMatrix().translate(offX, offY));
        }
        ctx.globalAlpha = FLOOR_TILE_ALPHA;
        ctx.fillStyle = tilePattern;
        ctx.fillRect(0, 0, lw, lh);
        ctx.globalAlpha = 1;
        tileDrawn = true;
      }
    }
    // ③ 격자선: 배경 타일 위에 그려 텍스처에 파묻히지 않게 한다 (타일 미로드 폴백에서는 예전처럼
    // 격자선 → 반투명 획 패턴 순서라 외관이 그대로다 — PR #115). 안 3에서는 95% 불투명.
    ctx.strokeStyle = stage.tileLine;
    ctx.lineWidth = 1.5;
    if (tileDrawn) ctx.globalAlpha = FLOOR_GRID_ALPHA;
    ctx.beginPath();
    for (let x = -(camX & (cell - 1)); x <= lw; x += cell) {
      ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, lh);
    }
    for (let y = -(camY & (cell - 1)); y <= lh; y += cell) {
      ctx.moveTo(0, y + 0.5); ctx.lineTo(lw, y + 0.5);
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
    // ④ 가장자리 비네트(중앙 45% 반경 투명 → 모서리 최대 10% #241a10) → ⑤ 엣지 프레임
    if (tileDrawn) {
      const vKey = lw + 'x' + lh;
      if (this.floorVignette === null || this.floorVignetteKey !== vKey) {
        this.floorVignette = this.makeFloorVignette(ctx);
        this.floorVignetteKey = vKey;
      }
      // 단위 원 좌표(반지름 1 = 화면 반폭/반높이)로 그려 타원형 radial 프로필을 만든다
      ctx.save();
      ctx.translate(lw * 0.5, lh * 0.5);
      ctx.scale(lw * 0.5, lh * 0.5);
      ctx.fillStyle = this.floorVignette;
      ctx.fillRect(-1, -1, 2, 2);
      ctx.restore();
      const edgeImg = this.floorTileSheet.edgeFrame(stage.pattern);
      if (edgeImg !== null) {
        // 16:9 프레임을 cover 크롭(세로 모바일 화면에서는 중앙이 복잡해지지 않게 약화)
        const portrait = lh > lw;
        ctx.globalAlpha = layerTune.edgeAlpha * (portrait ? layerTune.edgeAlphaPortrait : 1);
        this.drawFloorCover(ctx, edgeImg, 0, 0, lw, lh);
        ctx.globalAlpha = 1;
      }
    }

    // 스테이지 절차 패턴(폴백): 192px 타일을 오프스크린 캔버스에 1회 베이킹해
    // createPattern으로 채운다 (매 프레임 타일별 path 재구성 방지 — PR #6 Major)
    if (!tileDrawn) {
      if (this.floorPatternStageIdx !== stageIdx || this.floorPattern === null) {
        this.floorPattern = this.bakeFloorPattern(stage);
        this.floorPatternStageIdx = stageIdx;
      }
      if (this.floorPattern !== null) {
        const tile = 192;
        const offX = -(((camX % tile) + tile) % tile);
        const offY = -(((camY % tile) + tile) % tile);
        if (typeof this.floorPattern.setTransform === 'function') {
          this.floorPattern.setTransform(new DOMMatrix().translate(offX, offY));
        }
        ctx.fillStyle = this.floorPattern;
        ctx.fillRect(0, 0, lw, lh);
      }
    }

    // 장판 (가시성 토글 시 옅게 — 보스 예고 원은 아래에서 제외)
    // 잉크 웅덩이 장판은 시각은 항상 동일한 층(가시성 토글은 dim 배율로만 반영)
    const dimMul = this.effectDim ? 0.35 : 1;
    // 한양 돌풍: 바람 줄무늬 (지면 위·개체 아래 층)
    if (this.envActive && this.envDef !== null && this.envDef.kind === 'gust') {
      drawWindStreaks(ctx, lw, lh, this.gameTime, this.envDirX, this.envDirY,
        this.envDef, this.prefersReducedMotion, dimMul);
    }
    const z = this.zones;
    for (let i = 0; i < z.cap; i++) {
      if (z.active[i] === 0) continue;
      const sx = z.x[i] - camX; const sy = z.y[i] - camY;
      if (sx < -z.radius[i] || sx > lw + z.radius[i] || sy < -z.radius[i] || sy > lh + z.radius[i]) continue;
      // 장판 수명 끝자락은 부드럽게 사라진다 (ttl 비율은 렌더에만 사용)
      const fade = Math.min(1, z.ttl[i] / 0.5);
      const zTag = this.zoneWeaponIdx[i] >= 0 ? this.weaponTag[this.zoneWeaponIdx[i]] : WEAPON_TAG_NONE;
      if (zTag === WEAPON_TAG_TAPE_ROLL || zTag === WEAPON_TAG_INK_SEAL_ROUTE) {
        drawTapeZone(ctx, sx, sy, z.radius[i], this.zoneEvolved[i] === 1, fade, dimMul);
      } else if (zTag === WEAPON_TAG_WAX_SEAL) {
        drawWaxZone(ctx, sx, sy, z.radius[i], this.zoneEvolved[i] === 1, fade, dimMul);
      } else {
        drawInkZone(ctx, sx, sy, z.radius[i], this.zoneEvolved[i] === 1, fade, dimMul);
      }
    }
    // 한결 고유 규칙(먹빛 보법): 대시 경로에 남는 잉크 자국 렌더
    if (this.dashInkAliveCount > 0) {
      const inkR = this.ruleDashInkRadius;
      for (let i = 0; i < MAX_DASH_INKS; i++) {
        if (this.dashInkActive[i] === 0) continue;
        const sx = this.dashInkX[i] - camX; const sy = this.dashInkY[i] - camY;
        if (sx < -inkR || sx > lw + inkR || sy < -inkR || sy > lh + inkR) continue;
        const fade = Math.min(1, this.dashInkTtl[i] / Math.max(0.15, this.dashInkDur[i] * 0.5));
        drawInkZone(ctx, sx, sy, inkR, false, fade, dimMul);
      }
    }
    // PR-A 잉크 웅덩이 (감속 지형 — 가시성 토글과 무관하게 식별 가능하게)
    ctx.globalAlpha = 1;
    for (let i = 0; i < this.inkTtl.length; i++) {
      if (this.inkTtl[i] <= 0) continue;
      const sx = this.inkX[i] - camX; const sy = this.inkY[i] - camY;
      const r = this.cfg.game.tuning.inkPuddleRadiusPx;
      if (sx < -r || sx > lw + r || sy < -r || sy > lh + r) continue;
      ctx.fillStyle = 'rgba(30, 27, 75, 0.45)';
      ctx.beginPath(); ctx.ellipse(sx, sy, r, r * 0.62, 0, 0, Math.PI * 2); ctx.fill();
      // 어두운 바닥에서도 식별되도록 외곽선 (PR-A Minor)
      ctx.strokeStyle = 'rgba(165, 180, 252, 0.85)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(sx, sy, r, r * 0.62, 0, 0, Math.PI * 2); ctx.stroke();
    }
    // 배달 노선 (지면 층 — 적 아래): 지나온 길의 우편 노선 선과 소인 폭발 자국
    const routeCfg = this.cfg.game.deliveryRoute;
    const routeCdMul = this.routeCd > 0
      ? routeCfg.cooldownTrailAlpha / routeCfg.trailAlpha : 1;
    drawRouteTrail(ctx, this.routeX, this.routeY, this.routeT, this.routeCount,
      this.gameTime, routeCfg.trailSec, routeCfg.trailAlpha, routeCfg.trailWidthPx,
      routeCdMul, camX, camY);
    if (this.routeCd <= 0 && this.routeCount >= 10) {
      let trailLen = 0;
      for (let i = 1; i < this.routeCount; i++) trailLen += Math.hypot(this.routeX[i] - this.routeX[i - 1], this.routeY[i] - this.routeY[i - 1]);
      if (trailLen >= this.effectiveRouteMinLoopLength()) {
        for (let i = 0; i < this.routeCount - 2; i++) {
          if (this.gameTime - this.routeT[i] < routeCfg.minLoopAgeSec) break;
          const dist = Math.hypot(this.px - this.routeX[i], this.py - this.routeY[i]);
          const hintRange = routeCfg.closureRadiusPx * 3.2;
          if (dist <= hintRange) {
            drawRouteClosureHint(ctx, this.routeX[i], this.routeY[i], this.px, this.py, this.gameTime, camX, camY, 1 - dist / hintRange * 0.6);
            break;
          }
        }
      }
    }
    if (this.routeBurstTtl > 0) {
      drawRouteBurstOutline(ctx, this.routePolyX, this.routePolyY, this.routePolyCount,
        this.routeBurstTtl, routeCfg.burstEffectSec, camX, camY);
    }
    // 배달 표지판(route-link): 노선 고리 안 지속 피해 — 노선 선과 구분되는 점묘 패턴
    for (let i = 0; i < this.cfg.game.weapons.length; i++) {
      if (this.cfg.game.weapons[i].behavior !== 'route-link' || this.weaponLevel[i] === 0) continue;
      const loopArea = this.routeLinkPolygon();
      if (loopArea <= 0) break;
      const polyX = this.linkPolyX; const polyY = this.linkPolyY; const m = this.linkPolyCount;
      let minX = polyX[0]; let maxX = polyX[0]; let minY = polyY[0]; let maxY = polyY[0];
      for (let k = 1; k < m; k++) {
        if (polyX[k] < minX) minX = polyX[k]; if (polyX[k] > maxX) maxX = polyX[k];
        if (polyY[k] < minY) minY = polyY[k]; if (polyY[k] > maxY) maxY = polyY[k];
      }
      const bw = maxX - minX; const bh = maxY - minY;
      // 후보 점 수가 ~120 이하가 되게 간격을 정한다 (프레임당 계산 상한)
      const step = Math.max(30, Math.sqrt(Math.max(1, bw * bh) / 120));
      ctx.fillStyle = '#2c5a60';
      ctx.globalAlpha = dimMul * (0.42 + 0.22 * Math.sin(this.gameTime * 4.5));
      for (let gy = minY + step * 0.5; gy < maxY; gy += step) {
        for (let gx = minX + step * 0.5; gx < maxX; gx += step) {
          if (!pointInPolygon(gx, gy, polyX, polyY, m)) continue;
          const sx = gx - camX; const sy = gy - camY;
          if (sx < -6 || sx > lw + 6 || sy < -6 || sy > lh + 6) continue;
          ctx.beginPath(); ctx.arc(sx, sy, 3.3, 0, Math.PI * 2); ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
      break;
    }
    // Wave 3 지면 층 (먹향로 오라 · 기송관 소용돌이 · 자동 분류 포탑)
    this.renderWave3Ground(ctx, camX, camY, lw, lh);
    // Wave 4 지면 층 (전신주 테더 · 미끼 우체통)
    this.renderWave4Ground(ctx, camX, camY, lw, lh);
    // 등기 봉투 지뢰(지면 층): 봉투 모양 + 무장 표시등
    for (let i = 0; i < MAX_MINES; i++) {
      if (this.mineActive[i] === 0) continue;
      const sx = this.mineX[i] - camX; const sy = this.mineY[i] - camY;
      if (sx < -45 || sx > lw + 45 || sy < -45 || sy > lh + 45) continue;
      const armed = this.mineArm[i] <= 0;
      const evo = this.mineEvolved[i] === 1;
      ctx.save();
      ctx.translate(sx, sy);
      // 등기 봉투 지뢰 스프라이트(뮤즈 작화) — 로드 전에는 기존 도형 폴백
      // 무장 깜빡임 하한 0.55(0.775±0.225) — 무장 전 0.4와 겹치지 않게 (PR #82 Minor 1)
      ctx.globalAlpha = armed ? (0.775 + 0.225 * Math.sin(this.gameTime * 8 + i)) : 0.4;
      if (this.fieldSprites.draw(ctx, 'registered_mine', 0, 0, evo)) {
        ctx.restore();
        continue;
      }
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#f2e8d5';
      ctx.strokeStyle = evo ? '#9a7a3a' : '#b02f1e';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.rect(-13.5, -9, 27, 18); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-13.5, -9); ctx.lineTo(0, 1.5); ctx.lineTo(13.5, -9); ctx.stroke();
      ctx.globalAlpha = armed ? (0.55 + 0.45 * Math.sin(this.gameTime * 8 + i)) : 0.35;
      ctx.fillStyle = armed ? '#b02f1e' : '#9a7a3a';
      ctx.beginPath(); ctx.arc(0, -18, 3.9, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    // 항공 낙하 소포(artillery) 예고: 낙하 지점으로 좁혀드는 원 + 내리꽂는 소포 표식
    for (let i = 0; i < MAX_ARTILLERY; i++) {
      if (this.artyActive[i] === 0) continue;
      const sx = this.artyX[i] - camX; const sy = this.artyY[i] - camY;
      const r = this.artyRadius[i];
      if (sx < -r || sx > lw + r || sy < -r || sy > lh + r) continue;
      const t = 1 - Math.max(0, Math.min(1, this.artyTtl[i] / this.artyTotal[i]));
      ctx.strokeStyle = '#b02f1e';
      ctx.lineWidth = 2;
      ctx.globalAlpha = 0.35 + 0.5 * t;
      ctx.beginPath(); ctx.arc(sx, sy, r, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.arc(sx, sy, r * (1.15 - 0.4 * t), 0, Math.PI * 2); ctx.stroke();
      const fallY = sy - (1 - t) * 240;
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = '#9a7a3a';
      ctx.fillRect(sx - 9, fallY - 9, 18, 18);
      ctx.strokeStyle = '#211a14'; ctx.lineWidth = 1.5;
      ctx.strokeRect(sx - 9, fallY - 9, 18, 18);
      ctx.globalAlpha = 1;
    }
    // 소포 상자
    for (let i = 0; i < this.chestActive.length; i++) {
      if (this.chestActive[i] === 0) continue;
      const sx = this.chestX[i] - camX; const sy = this.chestY[i] - camY;
      if (sx < -45 || sx > lw + 45 || sy < -45 || sy > lh + 45) continue;
      ctx.fillStyle = '#B45309';
      ctx.strokeStyle = this.cfg.colors.outline;
      ctx.lineWidth = 3;
      ctx.fillRect(sx - 21, sy - 16.5, 42, 33);
      ctx.strokeRect(sx - 21, sy - 16.5, 42, 33);
      ctx.strokeStyle = '#FDE68A';
      ctx.beginPath();
      ctx.moveTo(sx - 21, sy); ctx.lineTo(sx + 21, sy);
      ctx.moveTo(sx, sy - 16.5); ctx.lineTo(sx, sy + 16.5);
      ctx.stroke();
    }
    // 긴급 배달 미션 배달 구역 (지면 층 — 적 아래): 반짝이는 원형 배달 구역
    if (this.deliveryActive) {
      const gx = this.deliveryX - camX; const gy = this.deliveryY - camY;
      const dm = this.cfg.game.deliveryMission;
      const cull = dm.pickupRadius + 24;
      if (gx > -cull && gx < lw + cull && gy > -cull && gy < lh + cull) {
        drawDeliveryZone(ctx, gx, gy, dm.pickupRadius, this.gameTime);
      }
    }
    // 수취인 지정 소포: 수취인 도착 구역 (지면 층 — 적 아래)
    if (this.parcelCarried) {
      const gx = this.parcelRecipientX - camX; const gy = this.parcelRecipientY - camY;
      const ap = this.cfg.game.addresseeParcel;
      const cull = ap.recipientRadius + 24;
      if (gx > -cull && gx < lw + cull && gy > -cull && gy < lh + cull) {
        drawAddresseeZone(ctx, gx, gy, ap.recipientRadius, this.gameTime);
      }
    }
    // 반송왕 소인 찍기 예고 원
    if (this.bossState === 3 && this.bossDefIdx >= 0) {
      const r = this.cfg.game.bosses[this.bossDefIdx].aoeRadius;
      ctx.fillStyle = 'rgba(220, 38, 38, 0.28)';
      ctx.beginPath();
      ctx.arc(this.bossAoeX - camX, this.bossAoeY - camY, r, 0, Math.PI * 2);
      ctx.fill();
      // 가시성: 흰 외곽 링 + 붉은 링 이중으로 배경과 분리
      ctx.strokeStyle = 'rgba(255, 247, 237, 0.95)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(this.bossAoeX - camX, this.bossAoeY - camY, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(220, 38, 38, 0.95)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(this.bossAoeX - camX, this.bossAoeY - camY, r, 0, Math.PI * 2);
      ctx.stroke();
      // 게임필 시선 유도: 예고 진행 링이 중심으로 좁혀지며 남은 시간을 보여준다
      const teleTotal = Math.max(0.01, this.cfg.game.bosses[this.bossDefIdx].postmarkTelegraphSec);
      const teleRatio = Math.max(0, Math.min(1, this.bossStateTimer / teleTotal));
      const pulse = 0.6 + 0.4 * Math.sin(this.gameTime * 10);
      ctx.strokeStyle = 'rgba(255, 247, 237, ' + (0.55 + 0.4 * pulse).toFixed(2) + ')';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(this.bossAoeX - camX, this.bossAoeY - camY, Math.max(4, r * teleRatio), 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(220, 38, 38, ' + pulse.toFixed(2) + ')';
      ctx.beginPath();
      ctx.arc(this.bossAoeX - camX, this.bossAoeY - camY, 5 + pulse * 3, 0, Math.PI * 2);
      ctx.fill();
    }

    const atlas = this.atlas;
    const img = atlas.source;

    const st = this.stamps;
    const iconSheet = this.expStamps;
    // 성능: 우표가 많으면 글로우를 정적 링 1개로 간소화 (펄스 sin·이중 arc 생략)
    let stampActive = 0;
    for (let i = 0; i < st.cap; i++) if (st.active[i] !== 0) stampActive++;
    const stampGlowFull = stampActive <= STAMP_GLOW_FULL_MAX;
    for (let i = 0; i < st.cap; i++) {
      if (st.active[i] === 0) continue;
      // P0 가시성: 경험치 우표 아래 청록 글로우 링 — 적(붉은 그림자)과 색으로 구분
      const ex = st.x[i] - camX;
      // 게임필 줍기 연출 Bob: 자석에 붙기 전 우표는 둥실 떠 있다 (렌더 전용)
      const bobY = this.juiceOn() && st.magnetized[i] === 0
        ? Math.sin(this.gameTime * 3.2 + i * 0.9) * 2.4 : 0;
      const ey = st.y[i] - camY + bobY;
      if (ex > -30 && ex < lw + 30 && ey > -30 && ey < lh + 30) {
        if (stampGlowFull) {
          const pulse = 0.5 + 0.5 * Math.sin(this.gameTime * 4 + i * 0.7);
          ctx.fillStyle = 'rgba(45, 212, 191, ' + (0.16 + pulse * 0.12).toFixed(2) + ')';
          ctx.beginPath(); ctx.arc(ex, ey, 13 + pulse * 2, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = 'rgba(13, 148, 136, 0.85)'; ctx.lineWidth = 1.6;
          ctx.beginPath(); ctx.arc(ex, ey, 11 + pulse * 2, 0, Math.PI * 2); ctx.stroke();
        } else {
          ctx.strokeStyle = 'rgba(13, 148, 136, 0.7)'; ctx.lineWidth = 1.4;
          ctx.beginPath(); ctx.arc(ex, ey, 11, 0, Math.PI * 2); ctx.stroke();
        }
      }
      // 아이콘 아틀라스가 준비됐고 종류가 지정된 우표는 이미지로, 아니면 기존 사각형으로 그린다
      if (iconSheet.draw(ctx, st.kind[i], ex, ey, lw, lh)) continue;
      this.drawSprite(ctx, camX, camY, lw, lh, SPRITE_ID.STAMP_BASE + st.tier[i], st.x[i], st.y[i] + bobY);
    }
    // 필드 드롭 아이템 4종: 부유 애니메이션과 함께 스탬프 위·적 아래에 그린다
    const fit = this.fieldItems;
    const fiCfg = this.cfg.game.fieldItems;
    const itemCull = fiCfg.drawRadius + 18 + fiCfg.floatAmpPx;
    for (let i = 0; i < fit.cap; i++) {
      if (fit.active[i] === 0) continue;
      const sx = fit.x[i] - camX;
      const sy = fit.y[i] - camY;
      if (sx < -itemCull || sx > lw + itemCull || sy < -itemCull || sy > lh + itemCull) continue;
      const bob = Math.sin(this.gameTime * fiCfg.floatHz * Math.PI * 2 + fit.phase[i]) * fiCfg.floatAmpPx;
      drawFieldItem(ctx, sx, sy, fit.kind[i], fiCfg.drawRadius, bob);
    }
    // 수취인 지정 소포: 바닥에 놓인 이름표 달린 소포 (부유·청록 점선 링)
    if (this.parcelActive) {
      const ap = this.cfg.game.addresseeParcel;
      const bob = Math.sin(this.gameTime * ap.floatHz * Math.PI * 2) * ap.floatAmpPx;
      drawAddresseeParcel(ctx, this.parcelX - camX, this.parcelY - camY,
        ap.drawRadius, bob, this.gameTime, lw, lh);
    }
    // 맵 파괴 오브젝트 2종 (낡은 우체통·방치된 소포) — 지면 고정, 컬링·HP 바·피격 플래시 포함
    const dsr = this.destructibles;
    if (dsr.count > 0) {
      const dcfg = this.cfg.game.destructibles;
      for (let i = 0; i < dsr.cap; i++) {
        if (dsr.active[i] === 0) continue;
        const hpRatio = dsr.maxHp[i] > 0 ? dsr.hp[i] / dsr.maxHp[i] : 0;
        const hitRatio = dcfg.hitFlashSec > 0 ? dsr.hitFlash[i] / dcfg.hitFlashSec : 0;
        drawDestructible(ctx, dsr.x[i] - camX, dsr.y[i] - camY, dsr.kind[i], dsr.radius[i],
          hpRatio, hitRatio, lw, lh,
          dcfg.hpBarWidthPx, dcfg.hpBarHeightPx, dcfg.hpBarOffsetPx);
      }
    }
    const en = this.enemies;
    const tuning = this.cfg.game.tuning;
    if (this.artAtlas.ready) {
      // 실제 아트: 이동 방향 좌우 반전 + 피격 플래시(흰 실루엣) + 발밑 그림자
      for (let i = 0; i < en.cap; i++) {
        if (en.active[i] === 0) continue;
        const height = en.boss[i] >= 0 ? tuning.bossSpriteHeightPx
          : en.elite[i] === 1 ? tuning.eliteSpriteHeightPx
          : tuning.enemySpriteHeightPx;
        let cx = en.x[i] - camX;
        let cy = en.y[i] - camY;
        if (cx < -height || cx > lw + height || cy < -height || cy > lh + height) continue;
        const isNormalEnemy = en.boss[i] < 0 && en.elite[i] === 0;
        const gimmickDef = isNormalEnemy ? this.cfg.game.enemies[en.kind[i]] : null;
        // 돌진형 4종(폭주 분류 카트·폭주 파발마·증기 기관차 몹·나침반 꽃게)은 예고 중 제자리에서 덜컹거린다
        if (gimmickDef && en.aiState[i] === 1
          && (gimmickDef.id === 'runaway_cart' || gimmickDef.id === 'runaway_pabalma'
            || gimmickDef.id === 'steam_loco_mob' || gimmickDef.id === 'compass_crab')) {
          cx += Math.sin(this.gameTime * 70) * 3.5;
          cy += Math.cos(this.gameTime * 63) * 2.5;
        }
        // P0 가시성: 적 발밑 그림자를 진하게 + 붉은 테두리 링으로 배경과 실루엣 분리
        ctx.fillStyle = 'rgba(42, 31, 29, 0.34)';
        ctx.beginPath();
        ctx.ellipse(cx, cy + height * 0.42, height * 0.36, height * 0.12, 0, 0, Math.PI * 2);
        ctx.fill();
        // 성능: 적이 많으면 일반 적 링 생략 (보스·엘리트는 항상 표시)
        if (en.boss[i] >= 0 || en.elite[i] === 1 || en.count <= ENEMY_RING_FULL_MAX) {
          ctx.strokeStyle = en.boss[i] >= 0 ? 'rgba(176, 47, 30, 0.9)' : 'rgba(176, 47, 30, 0.45)';
          ctx.lineWidth = en.boss[i] >= 0 ? 2.4 : 1.4;
          ctx.beginPath();
          ctx.ellipse(cx, cy + height * 0.42, height * 0.36, height * 0.12, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
        // 이동 중이면 기본/이동 포즈 교대 (인덱스 위상 분산), 정지 시 기본 포즈.
        // 반전·이동 판정은 같은 히스테리시스를 쓴다: |vx| 8px/s를 넘을 때만 방향 전환,
        // 속력 8px/s 초과에서 이동 시작·2px/s 미만에서 정지 — 정지 근처 흔들림 방지.
        if (en.vx[i] < -12) this.enemyFaceLeft[i] = 1;
        else if (en.vx[i] > 12) this.enemyFaceLeft[i] = 0;
        const speedSq = en.vx[i] * en.vx[i] + en.vy[i] * en.vy[i];
        if (speedSq > 144) this.enemyMoving[i] = 1;
        else if (speedSq < 9) this.enemyMoving[i] = 0;
        // PR #122 스쿼시 & 스트레치 — 맞은 순간 살짝 찌그러졌다 탄성 있게 원복 (발밑 기준 · 감쇠 진동)
        const enSq = this.juiceOn() ? this.juiceEnemySquashSec[i] : 0;
        if (enSq > 0) {
          const sk = Math.min(1, enSq / JUICE_SQUASH_DUR);
          const osc = Math.cos((1 - sk) * Math.PI * 2.5) * sk * sk;
          const amp = this.juiceEnemySquashAmp[i];
          const footY = cy + height * 0.5;
          ctx.save();
          ctx.translate(cx, footY);
          ctx.scale(1 + amp * 0.85 * osc, 1 - amp * osc);
          ctx.translate(-cx, -footY);
          this.artAtlas.draw(ctx, en.art[i], this.poses.enemy(i, this.enemyMoving[i] === 1), cx, cy, height,
            this.enemyFaceLeft[i] === 1, en.hitFlash[i] > 0, lw, lh);
          ctx.restore();
        } else {
          this.artAtlas.draw(ctx, en.art[i], this.poses.enemy(i, this.enemyMoving[i] === 1), cx, cy, height,
            this.enemyFaceLeft[i] === 1, en.hitFlash[i] > 0, lw, lh);
        }
        // 일반 몹 고유 기믹 연출(경고 링·가속 잔상·시간 왜곡 링 — 렌더 전용)
        if (gimmickDef) {
          this.drawEnemyGimmickCue(ctx, cx, cy, height, gimmickDef.id,
            en.aiState[i], en.aiTimer[i], en.aiDirX[i], en.aiDirY[i],
            en.vx[i], en.vy[i], this.enemyPhase[i]);
        }
      }
    } else {
      // 아트 로드 전 플레이스홀더 폴백
      for (let i = 0; i < en.cap; i++) {
        if (en.active[i] === 0) continue;
        const sid = (en.hitFlash[i] > 0 ? SPRITE_ID.ENEMY_FLASH_BASE : SPRITE_ID.ENEMY_BASE) + (en.kind[i] % 4);
        // 엘리트(반경 큼)는 아틀라스 스프라이트를 확대해 그린다
        const scale = en.radius[i] / this.cfg.enemy.radius;
        if (scale > 1.2) {
          const dw = Math.round(atlas.dw[sid] * scale);
          const dh = Math.round(atlas.dh[sid] * scale);
          const dx = (en.x[i] - camX - dw / 2) | 0;
          const dy = (en.y[i] - camY - dh / 2) | 0;
          if (dx > -dw && dx < lw && dy > -dh && dy < lh) {
            ctx.drawImage(img, atlas.sx[sid], atlas.sy[sid], atlas.sw[sid], atlas.sh[sid], dx, dy, dw, dh);
          }
        } else {
          this.drawSprite(ctx, camX, camY, lw, lh, sid, en.x[i], en.y[i]);
        }
      }
    }

    // 연속 처치 피버: 플레이어 발밑 황금·주황 오라 링 (렌더 전용 — 판정·밸런스 무영향)
    if (this.feverActiveSec > 0 && this.started && !this.over) {
      const fv = this.cfg.game.fever;
      const pulse = 0.5 + 0.5 * Math.sin(this.gameTime * fv.auraPulseHz * Math.PI * 2);
      const auraR = fv.auraRadiusPx + pulse * fv.auraPulsePx;
      const ax = this.px - camX; const ay = this.py - camY;
      ctx.fillStyle = 'rgba(251, 191, 36, 0.10)';
      ctx.beginPath(); ctx.arc(ax, ay, auraR, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(249, 115, 22, ' + (0.45 + pulse * 0.35).toFixed(2) + ')';
      ctx.lineWidth = fv.auraWidthPx;
      ctx.beginPath(); ctx.arc(ax, ay, auraR, 0, Math.PI * 2); ctx.stroke();
    }
    // 엘리자베스 고유 규칙(증기 반격): 피격 후 1초 반사 활성 중 플레이어 둘레 증기 오라
    if (this.ruleThornsTimer > 0 && this.started && !this.over) {
      const ax = this.px - camX; const ay = this.py - camY;
      const ratio = this.ruleThornsWindowSec > 0
        ? Math.min(1, this.ruleThornsTimer / this.ruleThornsWindowSec) : 1;
      ctx.save();
      ctx.globalAlpha = 0.35 + 0.45 * ratio;
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.arc(ax, ay, 36 + (1 - ratio) * 6, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
    // 긴급 회피(대시) 잔상 트레일 — 플레이어 뒤에 옅은 고스트로 겹쳐 그린다 (렌더 전용)
    if (this.artAtlas.ready && this.dashTrailTtl.length > 0) {
      const dcfg = this.cfg.game.dash;
      drawDashAfterimages(ctx, this.artAtlas,
        ART_ID.CHARACTER_BASE + this.selectedCharacterIdx(), this.poses.player(true),
        this.dashTrailX, this.dashTrailY, this.dashTrailTtl,
        camX, camY, tuning.playerSpriteHeightPx, this.dashDirX < 0,
        dcfg.afterimageAlpha, dcfg.afterimageMs / 1000, lw, lh);
    }
    // 게임필 다이제틱 UI: 체력을 발밑 링으로 표시 — HUD로 시선이 가지 않게 (렌더 전용)
    if (this.started && !this.over && this.maxHp > 0) {
      const hx = this.px - camX; const hy = this.py - camY + 26;
      const ratio = Math.max(0, Math.min(1, this.hp / this.maxHp));
      const lowPulse = ratio < 0.3 ? 0.55 + 0.45 * Math.sin(this.gameTime * 8) : 1;
      ctx.save();
      ctx.lineWidth = 4; ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(42, 31, 29, 0.35)';
      ctx.beginPath(); ctx.ellipse(hx, hy, 24, 8, 0, 0, Math.PI * 2); ctx.stroke();
      if (ratio > 0) {
        ctx.globalAlpha = lowPulse;
        ctx.strokeStyle = ratio < 0.3 ? '#dc2626' : ratio < 0.6 ? '#d97706' : '#0d9488';
        ctx.beginPath();
        ctx.ellipse(hx, hy, 24, 8, 0, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio);
        ctx.stroke();
      }
      ctx.restore();
    }
    // 플레이어 (i-frame 깜빡임 + 방향 표시)
    // 피격 포즈(Pose4 160ms) 구간은 깜빡임으로 숨기지 않는다 — 피격 피드백이 포즈로 보장되고,
    // 이후 i-frame 구간에서만 깜빡인다.
    const blink = this.iframe > 0 && !this.poses.hitActive() &&
      ((this.gameTime * 16) | 0) % 2 === 0;
    if (!blink) {
      if (this.artAtlas.ready) {
        const height = tuning.playerSpriteHeightPx;
        const cx = this.px - camX;
        const cy = this.py - camY;
        ctx.fillStyle = 'rgba(42, 31, 29, 0.22)';
        ctx.beginPath();
        ctx.ellipse(cx, cy + height * 0.42, height * 0.32, height * 0.1, 0, 0, Math.PI * 2);
        ctx.fill();
        // PR #122 스쿼시 & 스트레치 — 피격·레벨업·도장/파동 내려찍기 순간 발밑 기준으로 찌그러졌다 원복
        const pSq = this.juiceOn() ? this.juicePlayerSquashSec : 0;
        if (pSq > 0) {
          const sk = Math.min(1, pSq / JUICE_SQUASH_DUR);
          const osc = Math.cos((1 - sk) * Math.PI * 2.5) * sk * sk;
          const amp = this.juicePlayerSquashAmp;
          const footY = cy + height * 0.5;
          ctx.save();
          ctx.translate(cx, footY);
          ctx.scale(1 + amp * 0.85 * osc, 1 - amp * osc);
          ctx.translate(-cx, -footY);
          this.artAtlas.draw(ctx, ART_ID.CHARACTER_BASE + this.selectedCharacterIdx(),
            this.poses.player(this.input.moveX !== 0 || this.input.moveY !== 0),
            cx, cy, height, this.faceX < 0, false, lw, lh);
          ctx.restore();
        } else {
          this.artAtlas.draw(ctx, ART_ID.CHARACTER_BASE + this.selectedCharacterIdx(),
            this.poses.player(this.input.moveX !== 0 || this.input.moveY !== 0),
            cx, cy, height, this.faceX < 0, false, lw, lh);
        }
      } else {
        this.drawSprite(ctx, camX, camY, lw, lh, SPRITE_ID.PLAYER, this.px, this.py);
        ctx.fillStyle = this.cfg.colors.playerAccent;
        ctx.beginPath();
        ctx.arc(this.px - camX + this.faceX * 24, this.py - camY + this.faceY * 24, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // PR #122 소인 파동·종이/우표 잔해 — 엘리트·보스·특수 몹 처치 자리에 퍼진다 (풀 상한 8+48)
    if (this.juiceOn()) this.juiceFxPool.render(ctx, camX, camY, lw, lh);
    // 긴급 배달 미션 수취인 우체통 (적·플레이어 위 층 — 항상 목표가 보이도록)
    if (this.deliveryActive) {
      const gx = this.deliveryX - camX; const gy = this.deliveryY - camY;
      const dm = this.cfg.game.deliveryMission;
      const cull = dm.drawRadius * 3;
      if (gx > -cull && gx < lw + cull && gy > -cull && gy < lh + cull) {
        drawDeliveryPostbox(ctx, gx, gy, dm.drawRadius, this.gameTime,
          dm.floatAmpPx, dm.sparkleCount);
      }
    }
    // 수취인 지정 소포: 문패 단 수취인 우체통 (적·플레이어 위 층)
    if (this.parcelCarried) {
      const gx = this.parcelRecipientX - camX; const gy = this.parcelRecipientY - camY;
      const ap = this.cfg.game.addresseeParcel;
      const cull = ap.recipientRadius * 3;
      if (gx > -cull && gx < lw + cull && gy > -cull && gy < lh + cull) {
        drawAddresseePostbox(ctx, gx, gy, ap.recipientRadius, this.gameTime,
          ap.floatAmpPx, ap.sparkleCount);
      }
    }
    // 봉인 왁스 둔화: 플레이어 발밑에 끈적한 황금빛 왁스 테 (남은 시간만큼 진해진다)
    if (this.waxSlowTimer > 0 && this.started && !this.over) {
      const ax = this.px - camX; const ay = this.py - camY + 22;
      const dur = Math.max(0.01, tuning.sealedWaxSlowSec);
      const ratio = Math.min(1, this.waxSlowTimer / dur);
      ctx.save();
      ctx.globalAlpha = 0.35 + 0.4 * ratio;
      ctx.strokeStyle = '#D97706';
      ctx.lineWidth = 4;
      ctx.setLineDash([9, 6]);
      ctx.beginPath(); ctx.ellipse(ax, ay, 32, 13, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }
    if (this.invincible) {
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.8)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(this.px - camX, this.py - camY, 30, 0, Math.PI * 2);
      ctx.stroke();
    }
    // 근무지 환경 기믹 캔버스 연출 (플레이어 위 층)
    if (this.envActive && this.envDef !== null) {
      const pcx = this.px - camX; const pcy = this.py - camY;
      if (this.envDef.kind === 'closingBell') {
        const elapsed = this.envDef.durationSec - this.envRemainSec;
        drawBellPulse(ctx, pcx, pcy, elapsed, this.envDef, this.prefersReducedMotion, dimMul);
      } else if (this.envDef.kind === 'gust') {
        drawWindDirection(ctx, pcx, pcy, this.envDirX, this.envDirY, this.gameTime,
          this.envDef, this.prefersReducedMotion, dimMul);
      }
    }

    // 견습 집배원(summon): 플레이어 주위를 도는 자율 유닛 · 회전 우편함 열쇠(orbit): 궤도선 + 회전하는 열쇠
    // 합체 「전국 집배망」(summon)은 배달 노선을 따라 순찰, 「반송 우편함 요새」(orbit)는 열쇠 수·금테에 합체 보정
    for (let i = 0; i < this.cfg.game.weapons.length; i++) {
      const w = this.cfg.game.weapons[i];
      if (this.weaponLevel[i] === 0) continue;
      if (w.behavior !== 'summon' && w.behavior !== 'orbit') continue;
      const lv = this.weaponLevel[i];
      const evo = this.evolved[i] === 1 ? this.evolutionByWeapon[i] : null;
      const fusion = this.fusionByWeapon[i];
      const levelBonus = (lv >= tuning.bonusLevelA ? 1 : 0) + (lv >= tuning.bonusLevelB ? 1 : 0);
      const count = w.behavior === 'summon' ? 1
        : w.count + levelBonus + (evo ? evo.countBonus : fusion ? fusion.countBonus : 0);
      const evolved = this.evolved[i] === 1 || fusion !== null;
      if (w.behavior === 'summon') {
        const patrol = fusion !== null && fusion.summonRouteBonus !== undefined;
        if (patrol) this.computeSummonUnitPos(i);
        for (let k = 0; k < count; k++) {
          let wx: number; let wy: number;
          if (patrol) {
            wx = this.summonUnitX; wy = this.summonUnitY;
          } else {
            const a = this.gameTime * 1.1 + (k / count) * Math.PI * 2;
            wx = this.px + Math.cos(a) * SUMMON_ORBIT_RADIUS_PX;
            wy = this.py + Math.sin(a) * SUMMON_ORBIT_RADIUS_PX;
          }
          const ux = wx - camX;
          const uy = wy - camY;
          // 견습 집배원 스프라이트(뮤즈 작화) — 로드 전에는 기존 도형 폴백
          if (this.fieldSprites.draw(ctx, 'apprentice_postman', ux, uy, evolved)) continue;
          ctx.fillStyle = '#2c5a60';
          ctx.beginPath(); ctx.arc(ux, uy, 13.5, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = evolved ? '#f59e0b' : '#211a14'; ctx.lineWidth = 2; ctx.stroke();
          ctx.fillStyle = '#f2e8d5';
          ctx.beginPath(); ctx.arc(ux, uy - 1.5, 6.75, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#b02f1e';
          ctx.fillRect(ux - 10.5, uy - 13.5, 21, 6);
          ctx.fillStyle = '#9a7a3a';
          ctx.fillRect(ux + 9, uy - 3, 7.5, 10.5);
        }
      } else {
        // 궤도 반경은 70px 고정 (w.radius) — 분류함·레벨·진화·합체로 늘리지 않는다
        const orbitR = w.radius;
        const cx = this.px - camX; const cy = this.py - camY;
        // 반투명 궤도선 (화면 규칙: 반경 고정 + 궤도선)
        ctx.strokeStyle = 'rgba(44, 90, 96, 0.32)';
        ctx.lineWidth = 2.25;
        ctx.setLineDash([7.5, 9]);
        ctx.beginPath(); ctx.arc(cx, cy, orbitR, 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([]);
        for (let k = 0; k < count; k++) {
          const a = this.gameTime * ORBIT_ANGULAR_SPEED + (k / count) * Math.PI * 2;
          const ox = cx + Math.cos(a) * orbitR;
          const oy = cy + Math.sin(a) * orbitR;
          ctx.save();
          ctx.translate(ox, oy);
          ctx.rotate(a + Math.PI * 0.5);
          // 회전 우편함 열쇠 스프라이트(뮤즈 작화, 셀은 열쇠 손잡이가 위) — 로드 전에는 기존 도형 폴백
          if (!this.fieldSprites.draw(ctx, 'mailbox_key', 0, 0, evolved)) {
            ctx.fillStyle = '#d9b25a';
            ctx.strokeStyle = evolved ? '#f59e0b' : '#211a14';
            ctx.lineWidth = 2;
            ctx.beginPath(); ctx.arc(0, -12, 7.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            ctx.fillRect(-3.75, -4.5, 7.5, 19.5); ctx.strokeRect(-3.75, -4.5, 7.5, 19.5);
            ctx.fillRect(3.75, 7.5, 7.5, 4.5); ctx.strokeRect(3.75, 7.5, 7.5, 4.5);
          }
          ctx.restore();
        }
      }
    }

    const pr = this.projectiles;
    // 스킬 아이콘은 64px 셀을 36~78px(논리 px · 시야 2배 월드 기준)로 그리므로 이 구간만 스무딩을 켠다.
    const smoothingWas = ctx.imageSmoothingEnabled;
    ctx.imageSmoothingEnabled = true;
    for (let i = 0; i < pr.cap; i++) {
      if (pr.active[i] === 0) continue;
      // 무기 투사체는 스킬 아이콘으로 (적 탄환은 weaponIdx=-1이라 기존 스프라이트 유지)
      if (pr.weaponIdx[i] === SKILL_PROJ_PARCEL) {
        // 스킬 소포(민준 「특급 소포») — 택배 상자 도형
        const sx = pr.x[i] - camX; const sy = pr.y[i] - camY;
        if (sx > -60 && sx < lw + 60 && sy > -60 && sy < lh + 60) {
          ctx.save();
          ctx.translate(sx, sy);
          ctx.rotate(Math.sin(this.gameTime * 14 + i) * 0.08);
          ctx.fillStyle = '#b07a3c';
          ctx.strokeStyle = '#211a14';
          ctx.lineWidth = 2.5;
          ctx.fillRect(-20, -16, 40, 32);
          ctx.strokeRect(-20, -16, 40, 32);
          ctx.fillStyle = '#f2e8d5';
          ctx.fillRect(-4, -16, 8, 32);
          ctx.fillStyle = '#b02f1e';
          ctx.fillRect(-20, -4, 40, 7);
          ctx.restore();
        }
        continue;
      }
      if (pr.weaponIdx[i] === SKILL_PROJ_DRONE) {
        // 스킬 드론 유도탄(노바 「드론 소환」) — 청록 광구
        const sx = pr.x[i] - camX; const sy = pr.y[i] - camY;
        if (sx > -40 && sx < lw + 40 && sy > -40 && sy < lh + 40) {
          ctx.save();
          ctx.globalAlpha = 0.4;
          ctx.fillStyle = '#5eead4';
          ctx.beginPath(); ctx.arc(sx, sy, 14, 0, Math.PI * 2); ctx.fill();
          ctx.globalAlpha = 1;
          ctx.fillStyle = '#99f6e4';
          ctx.strokeStyle = '#211a14';
          ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(sx, sy, 7, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
          ctx.restore();
        }
        continue;
      }
      if (this.projIcons.draw(ctx, pr.weaponIdx[i], pr.evolved[i],
        pr.x[i] - camX, pr.y[i] - camY, pr.vx[i], pr.vy[i], lw, lh)) continue;
      // 2차 무기(아이콘 미매핑) — 캔버스 도형 폴백
      const pTag = pr.weaponIdx[i] >= 0 ? this.weaponTag[pr.weaponIdx[i]] : WEAPON_TAG_NONE;
      if (pTag === WEAPON_TAG_TIME_TRAIN) {
        const sx = pr.x[i] - camX; const sy = pr.y[i] - camY;
        if (sx > -120 && sx < lw + 120 && sy > -90 && sy < lh + 90) {
          drawTimeTrain(ctx, sx, sy, pr.radius[i], pr.vx[i], pr.evolved[i] === 1);
        }
        continue;
      }
      if (pTag === WEAPON_TAG_TYPEWRITER || pTag === WEAPON_TAG_POSTBOX_MISSILE || pTag === WEAPON_TAG_WAX_SEAL) {
        const sx = pr.x[i] - camX; const sy = pr.y[i] - camY;
        drawWave2Projectile(ctx, sx, sy,
          pTag === WEAPON_TAG_TYPEWRITER ? 1 : pTag === WEAPON_TAG_POSTBOX_MISSILE ? 2 : 3,
          pr.vx[i], pr.vy[i], pr.evolved[i] === 1, pr.radius[i]);
        continue;
      }
      // 고유 기믹 적대 탄환(왁스 탄·도장 탄·종이 파편) — 종류별 도형으로 그린다
      if (pr.hostile[i] === 1 && pr.hostileKind[i] !== 0) {
        drawEnemyShot(ctx, pr.x[i] - camX, pr.y[i] - camY, pr.hostileKind[i],
          pr.radius[i], pr.vx[i], pr.vy[i], this.gameTime);
        continue;
      }
      if (pr.radius[i] > 18) {
        // 아이콘 로드 전 폴백: 우편 마차를 큰 사각형으로 표시
        const sx = pr.x[i] - camX; const sy = pr.y[i] - camY;
        ctx.fillStyle = '#92400E';
        ctx.strokeStyle = this.cfg.colors.outline;
        ctx.lineWidth = 2;
        ctx.fillRect(sx - 39, sy - 24, 78, 48);
        ctx.strokeRect(sx - 39, sy - 24, 78, 48);
        ctx.fillStyle = '#FDE68A';
        ctx.fillRect(sx - 27, sy - 15, 54, 18);
      } else {
        this.drawSprite(ctx, camX, camY, lw, lh, SPRITE_ID.PROJECTILE, pr.x[i], pr.y[i]);
      }
    }
    ctx.imageSmoothingEnabled = smoothingWas;

    // 반송 엽서(boomerang) — 나가는/돌아오는 왕복 엽서
    for (let i = 0; i < MAX_BOOMERANGS; i++) {
      if (this.boomActive[i] === 0) continue;
      const sx = this.boomX[i] - camX; const sy = this.boomY[i] - camY;
      if (sx < -45 || sx > lw + 45 || sy < -45 || sy > lh + 45) continue;
      const a = Math.atan2(this.boomVy[i], this.boomVx[i]);
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(a);
      const r = this.boomRadius[i] + 9;
      const evo = this.boomEvolved[i] === 1;
      ctx.fillStyle = evo ? '#fde68a' : '#f2e8d5';
      ctx.strokeStyle = evo ? '#b45309' : '#b02f1e';
      ctx.lineWidth = 2;
      ctx.fillRect(-r, -r * 0.65, r * 2, r * 1.3);
      ctx.strokeRect(-r, -r * 0.65, r * 2, r * 1.3);
      ctx.beginPath(); ctx.moveTo(-r, -r * 0.65); ctx.lineTo(0, 0); ctx.lineTo(r, -r * 0.65); ctx.stroke();
      ctx.restore();
    }
    // Wave 3 공중/투사체 층 (반송 고무공 · 황동 추 · 태엽 스프링 · 우표 동전 · 재단기 칼날)
    this.renderWave3Air(ctx, camX, camY, lw, lh);
    // Wave 4 공중/투사체 층 (시곗바늘 회전빔 · 집속 소포 · 시계 추 · 바코드 표식)
    this.renderWave4Air(ctx, camX, camY, lw, lh);

    // 빔/번개·파티클 (가시성 토글 시 옅게)
    const fxDim = this.effectDim ? 0.35 : 1;
    const bt = this.cfg.game.tuning;
    for (let i = 0; i < MAX_BEAMS; i++) {
      const ttl = this.beamTtl[i];
      if (ttl <= 0) continue;
      const maxTtl = this.beamKind[i] === 0 ? bt.beamLaserTtlSec : bt.beamChainTtlSec;
      const alpha = fxDim * Math.min(1, Math.max(0, ttl / maxTtl));
      const x1 = this.beamX1[i] - camX; const y1 = this.beamY1[i] - camY;
      const x2 = this.beamX2[i] - camX; const y2 = this.beamY2[i] - camY;
      if (this.beamKind[i] === 0) {
        drawLaserBeam(ctx, x1, y1, x2, y2, alpha, this.beamEvolved[i] === 1);
      } else if (this.beamKind[i] === 2) {
        drawInkWhipBeam(ctx, x1, y1, x2, y2, alpha, this.beamEvolved[i] === 1,
          this.beamJitter, i * 8);
      } else {
        drawLightningBeam(ctx, x1, y1, x2, y2, alpha, this.beamEvolved[i] === 1,
          this.beamJitter, i * 8);
      }
    }
    // 비투사체 무기 이펙트 (소인·검기·모래시계·증기) — 빔 위에 얹어 잘 보이게
    this.effects.render(ctx, camX, camY, lw, lh, fxDim);
    ctx.globalAlpha = fxDim;

    const pt = this.particles;
    for (let i = 0; i < pt.cap; i++) {
      if (pt.active[i] === 1) this.drawSprite(ctx, camX, camY, lw, lh, SPRITE_ID.PARTICLE_BASE + pt.colorIdx[i], pt.x[i], pt.y[i]);
    }
    ctx.globalAlpha = 1;
    if (this.damageNumbers) {
      const dn = this.dmgNums;
      for (let i = 0; i < dn.cap; i++) {
        if (dn.active[i] === 0) continue;
        const sx = dn.x[i] - camX; const sy = dn.y[i] - camY;
        if (sx > -45 && sx < lw + 45 && sy > -30 && sy < lh + 30) {
          this.numAtlas.drawInt(ctx, dn.value[i], sx, sy, dn.isCrit[i] === 1, dn.isGolden[i] === 1);
        }
      }
    }

    // 특급 소인 폭탄: 화면 전체가 잠깐 밝아지는 플래시 (렌더 전용, globalAlpha만 사용)
    if (this.bombFlashTtl > 0 && this.cfg.game.fieldItems.bombFlashSec > 0) {
      ctx.globalAlpha = Math.min(1, this.bombFlashTtl / this.cfg.game.fieldItems.bombFlashSec) * 0.55;
      ctx.fillStyle = '#FEF9C3';
      ctx.fillRect(0, 0, lw, lh);
      ctx.globalAlpha = 1;
    }
    // 황야 모래폭풍: 화면 가장자리에서 번지는 반투명 모래 안개 (가독성 해치지 않게 가장자리만)
    if (this.envActive && this.envDef !== null && this.envDef.kind === 'sandstorm') {
      const elapsed = this.envDef.durationSec - this.envRemainSec;
      const edgeFade = Math.min(1, elapsed / 0.5, this.envRemainSec / 0.5);
      drawSandstormFog(ctx, lw, lh, this.gameTime, this.envDef,
        this.prefersReducedMotion, dimMul * Math.max(0, edgeFade));
    }

    if (this.input.joyActive) {
      const jr = this.cfg.input.joystickRadius;
      ctx.fillStyle = 'rgba(42, 31, 29, 0.22)';
      ctx.strokeStyle = 'rgba(255, 251, 235, 0.72)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(this.input.joyOriginX, this.input.joyOriginY, jr, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(250, 204, 21, 0.85)';
      ctx.beginPath();
      ctx.arc(this.input.joyKnobX, this.input.joyKnobY, this.cfg.input.joystickKnobRadius, 0, Math.PI * 2);
      ctx.fill();
    }
    this.updateTimeStopUi();
    this.updateJuiceVignette();
    this.updateFeverHud();
    this.updateDashHud();
    this.updateSkillHud();
    this.updateRuleChipHud();
  }

  /** 일반 몹 고유 기믹의 캔버스 연출 (렌더 전용 — 시뮬레이션·판정에 관여하지 않는다) */
  private drawEnemyGimmickCue(ctx: CanvasRenderingContext2D, cx: number, cy: number,
    height: number, defId: string, aiState: number, aiTimer: number,
    dirX: number, dirY: number, vx: number, vy: number, phase: number): void {
    const tun = this.cfg.game.tuning;
    const t = this.gameTime;
    const baseR = height * 0.46;
    if (defId === 'runaway_cart' || defId === 'runaway_pabalma' || defId === 'steam_loco_mob'
      || defId === 'compass_crab') {
      const isPabalma = defId === 'runaway_pabalma';
      const isLoco = defId === 'steam_loco_mob';
      const isCrab = defId === 'compass_crab';
      const teleSec = isPabalma ? tun.runawayPabalmaTelegraphSec
        : isLoco ? tun.steamLocoMobTelegraphSec
          : isCrab ? tun.compassCrabTelegraphSec : tun.runawayCartTelegraphSec;
      if (aiState === 1) {
        // 돌진 예고: 좁혀드는 점선 경고 링 (카트=노랑→빨강, 파발마=주황→빨강, 기관차=증기 흰색→빨강)
        const total = Math.max(0.001, teleSec);
        const k = Math.min(1, Math.max(0, 1 - aiTimer / total));
        const r = baseR * (1.55 - 0.45 * k);
        ctx.save();
        ctx.globalAlpha = 0.55 + 0.35 * Math.abs(Math.sin(t * 26));
        ctx.strokeStyle = k < 0.55 ? (isPabalma ? '#FB923C' : isLoco ? '#E5E7EB' : isCrab ? '#5EEAD4' : '#FACC15') : '#DC2626';
        ctx.lineWidth = 4.5;
        ctx.setLineDash([10, 7]);
        ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = 0.85;
        ctx.strokeStyle = '#DC2626';
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(cx, cy, baseR * 0.9, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
        if (isLoco) {
          // 증기 기관차: 예고 중 몸 주변에 하얀 증기가 모락모락
          ctx.save();
          ctx.globalAlpha = 0.5;
          ctx.fillStyle = '#F8FAFC';
          const puff = Math.min(1, 1 - aiTimer / total);
          for (let k2 = 0; k2 < 3; k2++) {
            const pr2 = baseR * (0.55 + 0.35 * k2) * (0.7 + 0.5 * puff);
            ctx.beginPath();
            ctx.arc(cx + (k2 - 1) * baseR * 0.5, cy - baseR * (0.75 + 0.25 * k2) - puff * baseR * 0.3,
              pr2 * 0.42, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        }
      } else if (aiState === 2) {
        // 돌진 중: 진행 반대 방향으로 속도선 3줄
        ctx.save();
        ctx.globalAlpha = 0.55;
        ctx.strokeStyle = isPabalma ? '#EA580C' : isLoco ? '#E2E8F0' : isCrab ? '#14B8A6' : '#F59E0B';
        ctx.lineWidth = 3;
        for (let k = -1; k <= 1; k++) {
          const ox = -dirY * k * baseR * 0.6;
          const oy = dirX * k * baseR * 0.6;
          ctx.beginPath();
          ctx.moveTo(cx - dirX * baseR * 1.1 + ox, cy - dirY * baseR * 1.1 + oy);
          ctx.lineTo(cx - dirX * baseR * 2.2 + ox, cy - dirY * baseR * 2.2 + oy);
          ctx.stroke();
        }
        ctx.restore();
      }
      return;
    }
    if (defId === 'expired_stamp') {
      const period = tun.expiredStampBurstPeriodSec;
      const ph = ((t + phase) % period + period) % period;
      if (ph < tun.expiredStampBurstSec) {
        // 순간 가속: 진행 반대쪽으로 노란 잔상 3겹이 퍼진다
        const spd = Math.hypot(vx, vy) || 1;
        const nx = vx / spd; const ny = vy / spd;
        ctx.save();
        ctx.fillStyle = '#FDE68A';
        for (let k = 1; k <= 3; k++) {
          const off = baseR * 0.5 * k;
          ctx.globalAlpha = 0.32 - k * 0.08;
          ctx.beginPath();
          ctx.ellipse(cx - nx * off, cy - ny * off, baseR * 0.52, baseR * 0.3, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
      return;
    }
    if (defId === 'broken_hourglass') {
      const period = tun.brokenHourglassPeriodSec;
      const ph = ((t + phase) % period + period) % period;
      if (ph < tun.brokenHourglassBurstSec) {
        // 시간 왜곡 가속: 황금 모래빛 회전 링
        ctx.save();
        ctx.globalAlpha = 0.75;
        ctx.strokeStyle = '#F59E0B';
        ctx.lineWidth = 3.5;
        ctx.setLineDash([6, 8]);
        ctx.lineDashOffset = -t * 40;
        ctx.beginPath(); ctx.arc(cx, cy, baseR * 1.2, 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }
      return;
    }
    if (defId === 'tumble_mail') {
      const period = tun.tumbleMailBurstPeriodSec;
      const ph = ((t + phase) % period + period) % period;
      if (ph < tun.tumbleMailBurstSec) {
        // 가속 굴러오기: 진행 반대쪽으로 흙먼지 잔상 3겹 + 구르는 회전 호
        const spd = Math.hypot(vx, vy) || 1;
        const nx = vx / spd; const ny = vy / spd;
        ctx.save();
        ctx.fillStyle = '#D6B98C';
        for (let k = 1; k <= 3; k++) {
          const off = baseR * 0.55 * k;
          ctx.globalAlpha = 0.34 - k * 0.08;
          ctx.beginPath();
          ctx.ellipse(cx - nx * off, cy - ny * off, baseR * 0.55, baseR * 0.34, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 0.7;
        ctx.strokeStyle = '#B58A55';
        ctx.lineWidth = 3;
        ctx.setLineDash([7, 7]);
        ctx.lineDashOffset = -t * 60;
        ctx.beginPath(); ctx.arc(cx, cy, baseR * 1.15, 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }
      return;
    }
    if (defId === 'data_packet') {
      const period = tun.dataPacketBurstPeriodSec;
      const ph = ((t + phase) % period + period) % period;
      if (ph < tun.dataPacketBurstSec) {
        // 글리치 가속: 진행 반대쪽으로 청록 픽셀 잔상이 흩어진다
        const spd = Math.hypot(vx, vy) || 1;
        const nx = vx / spd; const ny = vy / spd;
        ctx.save();
        ctx.fillStyle = '#67E8F9';
        for (let k = 1; k <= 4; k++) {
          const off = baseR * 0.5 * k;
          ctx.globalAlpha = 0.36 - k * 0.07;
          ctx.fillRect(cx - nx * off - baseR * 0.16, cy - ny * off - baseR * 0.16, baseR * 0.32, baseR * 0.32);
        }
        ctx.restore();
      }
      return;
    }
    if (defId === 'chrono_glitch') {
      const period = tun.chronoGlitchPeriodSec;
      const ph = ((t + phase) % period + period) % period;
      const accel = ph < tun.chronoGlitchBurstSec;
      // 가속=보랏빛 회전 링, 감속=옅은 청회 점선 링 (속도 변조를 색으로 구분)
      ctx.save();
      ctx.globalAlpha = accel ? 0.8 : 0.45;
      ctx.strokeStyle = accel ? '#7C3AED' : '#94A3B8';
      ctx.lineWidth = accel ? 3.5 : 2.2;
      ctx.setLineDash(accel ? [6, 8] : [3, 9]);
      ctx.lineDashOffset = accel ? -t * 60 : t * 22;
      ctx.beginPath(); ctx.arc(cx, cy, baseR * (accel ? 1.22 : 1.1), 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
      if (accel) {
        // 가속 중 진행 반대쪽으로 연보라 잔상 2겹
        const spd = Math.hypot(vx, vy) || 1;
        const nx = vx / spd; const ny = vy / spd;
        ctx.fillStyle = '#C4B5FD';
        for (let k = 1; k <= 2; k++) {
          ctx.globalAlpha = 0.3 - k * 0.08;
          ctx.beginPath();
          ctx.ellipse(cx - nx * baseR * 0.6 * k, cy - ny * baseR * 0.6 * k, baseR * 0.5, baseR * 0.3, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }
  }

  private drawSprite(ctx: CanvasRenderingContext2D, camX: number, camY: number,
    lw: number, lh: number, sid: number, wx: number, wy: number): void {
    const atlas = this.atlas;
    const dx = (wx - camX - atlas.halfW[sid]) | 0;
    const dy = (wy - camY - atlas.halfH[sid]) | 0;
    if (dx > -atlas.dw[sid] && dx < lw && dy > -atlas.dh[sid] && dy < lh) {
      ctx.drawImage(atlas.source, atlas.sx[sid], atlas.sy[sid], atlas.sw[sid], atlas.sh[sid],
        dx, dy, atlas.dw[sid], atlas.dh[sid]);
    }
  }

  /* ---------------- HUD / 루프 ---------------- */

  private updateHud(force: boolean): void {
    const mm = Math.floor(this.gameTime / 60);
    const ss = Math.floor(this.gameTime % 60);
    const timer = (mm < 10 ? '0' : '') + mm + ':' + (ss < 10 ? '0' : '') + ss;
    const hpText = t('체력 {hp}/{max}', { hp: Math.ceil(this.hp), max: this.maxHp });
    const bossHp = this.bossEnemyId >= 0 && this.enemies.active[this.bossEnemyId] === 1
      ? Math.ceil(this.enemies.hp[this.bossEnemyId]) : -1;
    const overtimeOn = this.overtimeActive;
    const expNeed = this.expNeeded();
    // 상단 HUD 키에는 타이머·처치·체력 등 자주 바뀌는 값만 넣는다.
    // 빌드 HUD(무기·패시브·진화)는 전용 숫자 키로 분리해, 이 키가 바뀌어도
    // 빌드 DOM 전체를 다시 만들지 않는다 (renderBuildHud 참고).
    const key = timer + '|' + this.level + '|' + hpText + '|' + this.kills + '|' +
      this.exp + '/' + expNeed +
      '|' + this.save.data.commemorativeStamps + '|' + bossHp +
      '|' + (overtimeOn ? 'ot' : '') + '|' + (this.runQuickMode ? 'q' : '');
    if (!force && key === this.hudCache) {
      this.renderBuildHud();
      return;
    }
    this.hudCache = key;
    this.hudEl('game-timer')!.textContent = timer;
    // HUD 타이머 옆 연장 근무 배지 — 연장 근무 중에만 보인다
    this.hudEl('game-overtime-badge')?.classList.toggle('hidden', !overtimeOn);
    // 특급 배달(5분) HUD 칩 — 특급 배달 런에만 보인다
    this.hudEl('quick-mode-chip')?.classList.toggle('hidden', !this.runQuickMode);
    this.hudEl('game-level')!.textContent = t('레벨 {level}', { level: this.level });
    this.hudEl('game-hp-text')!.textContent = hpText;
    this.hudEl('game-kills')!.textContent = t('처치 {n}', { n: this.kills });
    this.hudEl('game-stamps')!.textContent =
      t('기념 우표 {n}', { n: this.save.data.commemorativeStamps });
    if (bossHp >= 0) {
      this.hudEl('boss-hp-fill')!.style.width =
        Math.max(0, bossHp / this.bossMaxHp * 100) + '%';
    }
    this.hudEl('game-exp-fill')!.style.width =
      Math.min(100, this.exp / expNeed * 100) + '%';
    this.hudEl('game-hp-fill')!.style.width =
      Math.max(0, this.hp / this.maxHp * 100) + '%';
    this.renderBuildHud();
  }

  /**
   * 보유 무기·보조 장비 HUD — 아이콘 중심의 콤팩트 칩(아이콘 32px + 모서리 레벨 뱃지).
   * 예전 레벨 핍 8칸은 칩을 넓혀 빌드 30개일 때 3열×10줄로 화면 위쪽을 덮었다.
   * 이제 12개까지는 모두 보여 주고, 넘으면 첫 12개 + 「빌드 N ▼」 토글로 접어 둔다.
   * 무기·패시브 레벨·진화 스냅샷과 비교해 바뀔 때만 DOM을 다시 만든다(60Hz 핫패스 무할당).
   * 진화·합체는 진화 아이콘 + 황동 테두리 + 금빛 ★ 뱃지로 강조한다.
   */
  private renderBuildHud(): void {
    const wLen = this.weaponLevel.length;
    const pLen = this.passiveLevel.length;
    if (this.buildHudSnapshot === null ||
      this.buildHudSnapshot.length !== wLen * 2 + pLen) {
      this.buildHudSnapshot = new Uint8Array(wLen * 2 + pLen).fill(255);
    }
    const snap = this.buildHudSnapshot;
    let changed = false;
    for (let i = 0; i < wLen; i++) {
      if (snap[i] !== this.weaponLevel[i] || snap[wLen + i] !== this.evolved[i]) {
        changed = true; break;
      }
    }
    if (!changed) {
      for (let i = 0; i < pLen; i++) {
        if (snap[wLen * 2 + i] !== this.passiveLevel[i]) { changed = true; break; }
      }
    }
    if (!changed) return;
    const el = this.hudEl('game-build');
    if (!el) return;
    snap.set(this.weaponLevel, 0);
    snap.set(this.evolved, wLen);
    snap.set(this.passiveLevel, wLen * 2);
    const g = this.cfg.game;
    const slotOrder = this.orderedOwnedWeaponIdx();
    // 총 보유 수(무기 + 패시브) — 접기 토글 라벨의 「빌드 N」이자 펼침 여부의 기준이다
    let total = 0;
    for (const i of slotOrder) if (this.weaponLevel[i] > 0) total++;
    for (let i = 0; i < g.passives.length; i++) if (this.passiveLevel[i] > 0) total++;
    const collapsible = total > BUILD_HUD_VISIBLE_LIMIT;
    const open = collapsible && this.buildHudOpen;
    const visible = collapsible && !open ? BUILD_HUD_VISIBLE_LIMIT : total;
    const frag = document.createDocumentFragment();
    let shown = 0;
    const addItem = (iconId: string, label: string, level: number, max: number, evolved: boolean, passive: boolean, weaponId?: string, evoHint = ''): void => {
      if (shown >= visible) return;
      shown++;
      const item = document.createElement('div');
      item.className = 'build-item' + (evolved ? ' is-evolved' : '') + (passive ? ' is-passive' : '');
      // 합체 무기: 합체 아이콘 1개(첫 무기 + 금테·소인 + 둘째 무기 겹침)만 표시
      if (iconId.startsWith('fuse:')) item.classList.add('is-fused');
      if (weaponId) {
        // 보유 무기 슬롯은 탭 가능 — 누르면 일시정지하면서 이 무기의 조합표 드로어를 펼친다
        item.classList.add('is-tappable');
        item.dataset.weaponId = weaponId;
        item.setAttribute('role', 'button');
        item.tabIndex = 0;
        item.setAttribute('aria-label', label + ' ' + level + '레벨' + (evolved ? ' (승급)' : '') + (evoHint ? ' · ' + evoHint : '') + ' — 조합표 보기');
        item.title = label + ' ' + level + '/' + max + '레벨' + (evoHint ? ' · ' + evoHint : '') + ' — 탭하면 승급·결합 조합표';
      } else {
        item.setAttribute('role', 'img');
        item.setAttribute('aria-label', label + ' ' + level + '레벨' + (evolved ? ' (승급)' : '') + (evoHint ? ' · ' + evoHint : ''));
        item.title = label + ' ' + level + '/' + max + '레벨' + (evoHint ? ' · ' + evoHint : '');
      }
      const iconWrap = document.createElement('span');
      iconWrap.className = 'build-icon';
      const icon = document.createElement('span');
      iconWrap.appendChild(icon);
      applySkillIcon(icon, iconId);
      item.appendChild(iconWrap);
      // 레벨 뱃지 — 작은 숫자 하나, 진화·합체는 ★ 하나로 대신한다
      const lv = document.createElement('span');
      lv.className = 'build-lv';
      lv.textContent = evolved ? '★' : String(level);
      item.appendChild(lv);
      // 승급 힌트: 슬롯 안 모서리의 초소형 기호 배지 — 뜻은 title·aria-label 이 전한다
      if (evoHint) {
        const state: EvoBadgeState = evoHint === '승급 가능!' ? 'ready' : evoHint === '승급 임박' ? 'soon' : 'need';
        item.classList.add(state === 'need' ? 'is-evo-need' : 'is-evo-near');
        const badge = document.createElement('span');
        badge.className = 'build-evo-badge is-' + state;
        badge.dataset.evoState = state;
        badge.setAttribute('aria-hidden', 'true');
        badge.appendChild(createEvoBadgeGlyph(state));
        item.appendChild(badge);
      }
      frag.appendChild(item);
    };
    // 슬롯 순서(획득 순)대로 그린다 — 합체 무기는 먼저 소모한 무기의 자리(첫 번째 슬롯)에 들어간다
    for (const i of slotOrder) {
      const lv = this.weaponLevel[i];
      if (lv <= 0) continue;
      const evo = this.evolutionByWeapon[i];
      const evolved = this.evolved[i] === 1 && !!evo;
      const fused = this.isFusionWeaponIdx(i);
      // 진화 힌트 판정: 미진화 + 진화 레시피 존재 + (Lv.최대-1 이상이거나 패시브 보유)
      let evoHint = '';
      const evoDef = this.evolutionByWeapon[i];
      if (evoDef && !evolved && !fused) {
        const pIdx = this.evoPassiveIdx[i];
        const passiveReady = pIdx >= 0 && this.passiveLevel[pIdx] >= 1;
        if (lv >= g.weaponMaxLevel && passiveReady) evoHint = '승급 가능!';
        else if (lv >= g.weaponMaxLevel - 1 && passiveReady) evoHint = '승급 임박';
        else if (lv >= g.weaponMaxLevel && !passiveReady) evoHint = '재료 필요';
      }
      addItem(this.weaponDisplayIconId(i), this.weaponDisplayName(i), lv, g.weaponMaxLevel, evolved || fused, false, g.weapons[i].id, evoHint);
    }
    for (let i = 0; i < g.passives.length; i++) {
      const lv = this.passiveLevel[i];
      if (lv <= 0) continue;
      addItem(g.passives[i].id, g.passives[i].name, lv, g.passiveMaxLevel, false, true);
    }
    if (collapsible) {
      const toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.className = 'build-toggle';
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      toggle.setAttribute('aria-label', open ? '보유 능력 접기' : '보유 능력 ' + total + '개 모두 보기');
      toggle.textContent = open ? '접기 ▲' : '빌드 ' + total + ' ▼';
      frag.appendChild(toggle);
    }
    el.classList.toggle('is-open', open);
    el.replaceChildren(frag);
  }

  /* ---------------- 딜량 리포트 (일시정지 · 결과) ---------------- */

  private fmtDamage(n: number): string {
    return Math.round(n).toLocaleString('ko-KR');
  }

  private fmtShare(share: number): string {
    if (!(share > 0)) return '0%';
    if (share >= 10) return Math.round(share) + '%';
    return (Math.round(share * 10) / 10) + '%';
  }

  /** DPS 표시 — 10 미만은 소수 첫째 자리까지(적 HP 1 테스트 모드에서도 0으로 보이지 않게) */
  private fmtDps(dps: number): string {
    if (dps >= 10) return Math.round(dps).toLocaleString('ko-KR');
    return (Math.round(dps * 10) / 10).toLocaleString('ko-KR');
  }

  /** 무기별 DPS — 해당 무기 최초 획득 뒤 흐른 시간 기준(최소 1초) */
  private weaponDps(idx: number): number {
    const first = this.weaponFirstTimeSec[idx];
    const elapsed = Math.max(1, this.gameTime - (first >= 0 ? first : 0));
    return this.weaponDamage[idx] / elapsed;
  }

  private totalWeaponDamage(): number {
    let total = 0;
    for (let i = 0; i < this.weaponDamage.length; i++) total += this.weaponDamage[i];
    return total;
  }

  /** 보유 무기 인덱스 — 누적 딜량 높은 순(동률이면 무기 슬롯 순) */
  private ownedWeaponSortedByDamage(): number[] {
    const out: number[] = [];
    for (let i = 0; i < this.weaponLevel.length; i++) {
      if (this.weaponLevel[i] > 0) out.push(i);
    }
    out.sort((a, b) => this.weaponDamage[b] - this.weaponDamage[a] || a - b);
    return out;
  }

  private buildStatHead(titleText: string, total: number, subText = '', rightExtra: HTMLElement | null = null): HTMLElement {
    const head = document.createElement('div');
    head.className = 'pb-section-head';
    const title = document.createElement('span');
    title.className = 'pb-section-title';
    title.textContent = titleText;
    const right = document.createElement('span');
    if (subText) {
      right.className = 'pb-sub';
      right.textContent = subText;
    } else {
      right.className = 'pb-total';
      right.append('총 피해 ');
      const b = document.createElement('b');
      b.textContent = this.fmtDamage(total);
      right.append(b);
    }
    if (rightExtra) {
      const group = document.createElement('span');
      group.className = 'pb-head-right';
      group.append(right, rightExtra);
      head.append(title, group);
    } else {
      head.append(title, right);
    }
    return head;
  }

  /** 무기 한 줄(아이콘 + 이름/레벨 + 피해량 + DPS + 비중 막대) — 일시정지·결과 화면 공용 */
  private buildDamageRow(idx: number, total: number): HTMLElement {
    const g = this.cfg.game;
    const w = g.weapons[idx];
    const evo = this.evolutionByWeapon[idx];
    const evolved = this.evolved[idx] === 1 && !!evo;
    const enhanced = evolved || this.isFusionWeaponIdx(idx);
    const name = this.weaponDisplayName(idx);
    const dmg = this.weaponDamage[idx];
    const dps = this.weaponDps(idx);
    const share = total > 0 ? dmg / total * 100 : 0;

    const row = document.createElement('div');
    row.className = 'dmg-row' + (enhanced ? ' is-evolved' : '');
    row.dataset.weaponId = w.id;
    row.setAttribute('aria-label',
      name + ' Lv.' + this.weaponLevel[idx] + ' · 피해 ' + this.fmtDamage(dmg) +
      ' · DPS ' + this.fmtDps(dps) + ' · 비중 ' + this.fmtShare(share));
    // 무기 줄 탭 → 그 줄 바로 아래에 이 무기의 진화·합체 조합식 드로어를 토글한다
    row.setAttribute('role', 'button');
    row.tabIndex = 0;
    row.setAttribute('aria-expanded', 'false');
    row.title = '탭하면 이 무기의 승급·결합 조합표를 펼칩니다';
    row.addEventListener('click', () => this.toggleDamageRecipeDrawer(row, idx));
    row.addEventListener('keydown', (e: KeyboardEvent) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      this.toggleDamageRecipeDrawer(row, idx);
    });

    const ico = document.createElement('span');
    ico.className = 'dmg-ico';
    const icon = document.createElement('span');
    applySkillIcon(icon, this.weaponDisplayIconId(idx));
    ico.appendChild(icon);

    const main = document.createElement('div');
    main.className = 'dmg-main';
    const line = document.createElement('div');
    line.className = 'dmg-line';
    const nameEl = document.createElement('span');
    nameEl.className = 'dmg-name';
    nameEl.textContent = name;
    const lvEl = document.createElement('span');
    lvEl.className = 'dmg-lv';
    lvEl.textContent = 'Lv.' + this.weaponLevel[idx];
    const pctEl = document.createElement('span');
    pctEl.className = 'dmg-pct';
    pctEl.textContent = this.fmtShare(share);
    const caretEl = document.createElement('span');
    caretEl.className = 'dmg-caret';
    caretEl.setAttribute('aria-hidden', 'true');
    caretEl.textContent = '▼';
    line.append(nameEl, lvEl, pctEl, caretEl);
    const bar = document.createElement('div');
    bar.className = 'dmg-bar';
    const fill = document.createElement('span');
    fill.className = 'dmg-bar-fill';
    fill.style.width = (dmg > 0 ? Math.min(100, Math.max(2, share)) : 0) + '%';
    bar.appendChild(fill);
    main.append(line, bar);

    const nums = document.createElement('div');
    nums.className = 'dmg-nums';
    const totalEl = document.createElement('span');
    totalEl.className = 'dmg-total';
    totalEl.textContent = this.fmtDamage(dmg);
    const dpsEl = document.createElement('span');
    dpsEl.className = 'dmg-dps';
    dpsEl.textContent = this.fmtDps(dps) + ' DPS';
    nums.append(totalEl, dpsEl);

    row.append(ico, main, nums);
    return row;
  }

  /* ---------------- 무기 조합표 드로어 (일시정지 · 결과 · 상단 HUD · 도감) ---------------- */

  /**
   * 무기 하나로 진행할 수 있는 조합식 — 1:1 진화 1건 + 이 무기가 참여하는 합체 레시피 전부.
   * 합체 전용 무기(합체 결과)를 누르면 그 무기 자신의 합체 레시피(A + B → 자신)를 돌려준다.
   * maskUnowned=true(인게임 일시정지·HUD)에서는 PR #108 규칙대로 미보유 아이템을 `?`로 가린다.
   */
  private weaponRecipesFor(weaponIdx: number, opts: { maskUnowned: boolean }): WeaponRecipeSet {
    const evo = this.evolutionByWeapon[weaponIdx] ?? null;
    const passiveIdx = evo ? this.evoPassiveIdx[weaponIdx] : -1;
    const fusions: number[] = [];
    for (const fi of this.fusionIdxList) {
      if (this.fusionPairA[fi] === weaponIdx || this.fusionPairB[fi] === weaponIdx) fusions.push(fi);
    }
    if (this.fusionByWeapon[weaponIdx] && !fusions.includes(weaponIdx)) fusions.push(weaponIdx);
    return { evo, passiveIdx, fusions, maskUnowned: opts.maskUnowned };
  }

  /**
   * 합체 조합 한 줄 (.lr-row) — 일시정지·HUD 드로어용.
   * 인게임에서는 미보유 재료·미완료 결과를 `?`로 가리고, 현재 상태 배지를 붙인다.
   */
  private buildFusionRecipeRow(fi: number, maskUnowned: boolean): HTMLElement {
    const g = this.cfg.game;
    const f = this.fusionByWeapon[fi];
    const a = this.fusionPairA[fi]; const b = this.fusionPairB[fi];
    const row = document.createElement('div');
    if (!f || a < 0 || b < 0) return row;
    const done = this.weaponLevel[fi] > 0;
    const ownedA = this.weaponLevel[a] > 0 || this.evolved[a] === 1;
    const ownedB = this.weaponLevel[b] > 0 || this.evolved[b] === 1;
    const hasA = this.weaponLevel[a] > 0 && this.evolved[a] === 0;
    const hasB = this.weaponLevel[b] > 0 && this.evolved[b] === 0;
    const evolvedBlocked = !done && (this.evolved[a] === 1 || this.evolved[b] === 1);
    const ready = !done && !evolvedBlocked
      && this.weaponLevel[a] >= g.weaponMaxLevel && this.weaponLevel[b] >= g.weaponMaxLevel;
    const aName = (!maskUnowned || ownedA) ? g.weapons[a].name : '?';
    const bName = (!maskUnowned || ownedB) ? g.weapons[b].name : '?';
    const fName = (!maskUnowned || done) ? f.name : '?';
    let tag = '미보유';
    let tagCls = 'lr-tag is-locked';
    let locked = true;
    if (done) { tag = '결합 완료'; tagCls = 'lr-tag is-fusion is-done'; locked = false; }
    else if (evolvedBlocked) { tag = '결합 불가'; tagCls = 'lr-tag is-locked'; locked = true; }
    else if (ready) { tag = '결합 가능'; tagCls = 'lr-tag is-fusion is-ready'; locked = false; }
    else if (hasA && hasB) { tag = '양쪽 보유'; tagCls = 'lr-tag is-fusion'; locked = false; }
    else if (hasA || hasB) { tag = '재료 필요'; tagCls = 'lr-tag is-fusion'; locked = false; }
    row.className = 'lr-row' + (locked ? ' is-locked' : '');
    row.dataset.fusionId = f.weaponId;
    const parts = document.createElement('span');
    parts.className = 'lr-parts';
    parts.textContent = aName + ' + ' + bName + ' → ' + fName;
    const badge = document.createElement('span');
    badge.className = tagCls;
    badge.textContent = tag;
    row.append(parts, badge);
    row.setAttribute('aria-label', parts.textContent + ' · ' + tag);
    return row;
  }

  /** 일시정지·결과 화면 무기 줄 바로 아래에 펼치는 조합표 드로어 (진화 + 합체) */
  private buildDamageRecipeDrawer(weaponIdx: number): HTMLElement {
    const g = this.cfg.game;
    const w = g.weapons[weaponIdx];
    const recipes = this.weaponRecipesFor(weaponIdx, { maskUnowned: true });
    const drawer = document.createElement('div');
    drawer.className = 'dmg-recipe-drawer';
    drawer.dataset.weaponId = w.id;
    drawer.setAttribute('role', 'region');
    drawer.setAttribute('aria-label', this.weaponDisplayName(weaponIdx) + ' 조합표');
    if (!recipes.evo && recipes.fusions.length === 0) {
      const none = document.createElement('div');
      none.className = 'recipe-drawer-none';
      none.textContent = '진행 가능한 조합식이 없습니다.';
      drawer.appendChild(none);
      return drawer;
    }
    if (recipes.evo) {
      const evoBlock = document.createElement('div');
      evoBlock.className = 'recipe-block';
      const title = document.createElement('div');
      title.className = 'recipe-block-title';
      title.textContent = '승급 조합';
      evoBlock.append(title, this.buildEvoRow(weaponIdx, recipes.evo));
      drawer.appendChild(evoBlock);
    } else {
      const evoBlock = document.createElement('div');
      evoBlock.className = 'recipe-block';
      const title = document.createElement('div');
      title.className = 'recipe-block-title';
      title.textContent = '승급 조합';
      const none = document.createElement('div');
      none.className = 'recipe-drawer-none';
      none.textContent = '승급 없음';
      evoBlock.append(title, none);
      drawer.appendChild(evoBlock);
    }
    const fusBlock = document.createElement('div');
    fusBlock.className = 'recipe-block';
    const fusTitle = document.createElement('div');
    fusTitle.className = 'recipe-block-title';
    fusTitle.textContent = '결합 조합';
    fusBlock.appendChild(fusTitle);
    if (recipes.fusions.length > 0) {
      for (const fi of recipes.fusions) fusBlock.appendChild(this.buildFusionRecipeRow(fi, true));
    } else {
      const none = document.createElement('div');
      none.className = 'recipe-drawer-none';
      none.textContent = '참여하는 결합 조합식 없음';
      fusBlock.appendChild(none);
    }
    drawer.appendChild(fusBlock);
    return drawer;
  }

  /** 무기 줄 클릭 — 같은 줄을 다시 누르면 닫고, 다른 줄을 누르면 기존 드로어를 닫고 새로 연다 */
  private toggleDamageRecipeDrawer(row: HTMLElement, weaponIdx: number): void {
    const wid = this.cfg.game.weapons[weaponIdx].id;
    const next = row.nextElementSibling as HTMLElement | null;
    if (next && next.classList.contains('dmg-recipe-drawer') && next.dataset.weaponId === wid) {
      next.remove();
      row.classList.remove('is-recipe-open');
      row.setAttribute('aria-expanded', 'false');
      const caret = row.querySelector('.dmg-caret');
      if (caret) caret.textContent = '▼';
      return;
    }
    this.openDamageRecipeDrawer(row, weaponIdx, false);
  }

  /** 드로어 열기 — 한 목록에 하나만 열어 둔다 */
  private openDamageRecipeDrawer(row: HTMLElement, weaponIdx: number, scroll: boolean): void {
    const list = row.parentElement;
    if (!list) return;
    for (const el of Array.from(list.children)) {
      if (el.classList.contains('dmg-recipe-drawer')) el.remove();
      if (el.classList.contains('dmg-row') && el.classList.contains('is-recipe-open')) {
        el.classList.remove('is-recipe-open');
        el.setAttribute('aria-expanded', 'false');
        const caret = el.querySelector('.dmg-caret');
        if (caret) caret.textContent = '▼';
      }
    }
    const drawer = this.buildDamageRecipeDrawer(weaponIdx);
    row.after(drawer);
    row.classList.add('is-recipe-open');
    row.setAttribute('aria-expanded', 'true');
    const caret = row.querySelector('.dmg-caret');
    if (caret) caret.textContent = '▲';
    if (scroll && typeof drawer.scrollIntoView === 'function') drawer.scrollIntoView({ block: 'nearest' });
  }

  /** 상단 HUD 무기 슬롯 탭 → 게임을 멈추고 그 무기의 조합표 드로어가 펼쳐진 일시정지 화면을 연다 */
  private openWeaponRecipeFromHud(weaponId: string): void {
    if (!this.started || this.over) return;
    if (this.cardPopup.isOpen || this.chestRevealOpen || this.overtimeOfferOpen || this.parcelOpenOfferOpen) return;
    const idx = this.cfg.game.weapons.findIndex((w) => w.id === weaponId);
    if (idx < 0 || this.weaponLevel[idx] <= 0) return;
    this.pauseRecipeFocusWeapon = idx;
    if (this.paused) {
      document.getElementById('pause-modal')!.classList.remove('hidden');
      this.renderPauseBuild();
      this.applyPauseRecipeFocus();
    } else {
      this.pauseGame('무기 조합표 — 잠시 배달을 멈췄습니다.');
    }
  }

  /** pauseGame이 모달을 보여 준 뒤, HUD에서 고른 무기의 조합표 드로어를 펼치고 보이도록 스크롤한다 */
  private applyPauseRecipeFocus(): void {
    const idx = this.pauseRecipeFocusWeapon;
    this.pauseRecipeFocusWeapon = null;
    if (idx === null || idx < 0) return;
    const wrap = document.getElementById('pause-build');
    if (!wrap) return;
    const wid = this.cfg.game.weapons[idx].id;
    const row = wrap.querySelector<HTMLElement>('#pause-dmg-section .dmg-row[data-weapon-id="' + wid + '"]');
    if (!row) return;
    this.openDamageRecipeDrawer(row, idx, true);
  }

  private buildDamageList(total: number): HTMLElement {
    const list = document.createElement('div');
    list.className = 'pb-weapon-list';
    const order = this.ownedWeaponSortedByDamage();
    if (order.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'pb-empty';
      empty.textContent = '보유한 무기가 없습니다.';
      list.appendChild(empty);
      return list;
    }
    for (const idx of order) list.appendChild(this.buildDamageRow(idx, total));
    // 배달 노선 소인 — 무기가 아니라 이동 동선 피해라 별도 줄로 노출한다
    if (this.routeBursts > 0) list.appendChild(this.buildRouteDamageRow(total));
    return list;
  }

  /** 배달 노선 소인 한 줄(발동 횟수 + 누적 피해 + DPS + 비중) — 무기 줄과 같은 서식 */
  private buildRouteDamageRow(weaponTotal: number): HTMLElement {
    const dmg = this.routeDamage;
    const dps = dmg / Math.max(1, this.gameTime);
    const share = weaponTotal + dmg > 0 ? dmg / (weaponTotal + dmg) * 100 : 0;
    const row = document.createElement('div');
    row.className = 'dmg-row';
    row.dataset.weaponId = 'delivery-route';
    row.setAttribute('aria-label',
      '배달 노선 도장 · 발동 ' + this.routeBursts + '회 · 피해 ' + this.fmtDamage(dmg) +
      ' · DPS ' + this.fmtDps(dps) + ' · 비중 ' + this.fmtShare(share));
    const ico = document.createElement('span');
    ico.className = 'dmg-ico';
    const icon = document.createElement('span');
    applySkillIcon(icon, 'postmark_stamp'); // 소인 스탬프 아이콘 재사용 (빈 아이콘 자리 방지)
    ico.appendChild(icon);
    const main = document.createElement('div');
    main.className = 'dmg-main';
    const line = document.createElement('div');
    line.className = 'dmg-line';
    const nameEl = document.createElement('span');
    nameEl.className = 'dmg-name';
    nameEl.textContent = '배달 노선 도장';
    const lvEl = document.createElement('span');
    lvEl.className = 'dmg-lv';
    lvEl.textContent = '발동 ' + this.routeBursts + '회';
    const pctEl = document.createElement('span');
    pctEl.className = 'dmg-pct';
    pctEl.textContent = this.fmtShare(share);
    line.append(nameEl, lvEl, pctEl);
    const bar = document.createElement('div');
    bar.className = 'dmg-bar';
    const fill = document.createElement('span');
    fill.className = 'dmg-bar-fill';
    fill.style.width = (dmg > 0 ? Math.min(100, Math.max(2, share)) : 0) + '%';
    bar.appendChild(fill);
    main.append(line, bar);
    const nums = document.createElement('div');
    nums.className = 'dmg-nums';
    const totalEl = document.createElement('span');
    totalEl.className = 'dmg-total';
    totalEl.textContent = this.fmtDamage(dmg);
    const dpsEl = document.createElement('span');
    dpsEl.className = 'dmg-dps';
    dpsEl.textContent = this.fmtDps(dps) + ' DPS';
    nums.append(totalEl, dpsEl);
    row.append(ico, main, nums);
    return row;
  }

  /** 진화 조합 한 줄: 무기 + 대응 패시브 → 진화 무기 (보유/미보유/진화 완료 상태) */
  private buildEvoRow(idx: number, evo: EvolutionDef): HTMLElement {
    const g = this.cfg.game;
    const w = g.weapons[idx];
    const pIdx = this.evoPassiveIdx[idx];
    const passive = pIdx >= 0 ? g.passives[pIdx] : null;
    const passiveLv = pIdx >= 0 ? this.passiveLevel[pIdx] : 0;
    const passiveOwned = passiveLv >= 1;
    const evolved = this.evolved[idx] === 1;
    const weaponOwned = this.weaponLevel[idx] > 0 || this.evolved[idx] === 1;
    const state = evolved ? 'evolved' : !weaponOwned ? 'unowned' : passiveOwned ? 'ready' : 'locked';
    const row = document.createElement('div');
    row.className = 'evo-row is-' + state;
    row.dataset.weaponId = w.id;

    const parts = document.createElement('div');
    parts.className = 'evo-parts';
    // 미보유 슬롯은 실제 아이콘·이름을 감추고 '?'만 보여준다 (unknown = true)
    const mkPart = (kind: string, iconId: string, name: string, lvText: string, unknown = false): HTMLElement => {
      const part = document.createElement('span');
      part.className = 'evo-part is-' + kind;
      const ico = document.createElement('span');
      ico.className = 'evo-ico' + (unknown ? ' is-unknown' : '');
      if (unknown) {
        ico.textContent = '?';
      } else {
        const icon = document.createElement('span');
        applySkillIcon(icon, iconId);
        ico.appendChild(icon);
      }
      const nameEl = document.createElement('span');
      nameEl.className = 'evo-part-name';
      nameEl.textContent = unknown ? '?' : name;
      part.append(ico, nameEl);
      if (!unknown && lvText) {
        const lvEl = document.createElement('span');
        lvEl.className = 'evo-part-lv';
        lvEl.textContent = lvText;
        part.appendChild(lvEl);
      }
      return part;
    };
    const mkOp = (text: string): HTMLElement => {
      const op = document.createElement('span');
      op.className = 'evo-op';
      op.textContent = text;
      return op;
    };

    const weaponPart = mkPart('weapon', w.id, w.name,
      weaponOwned ? 'Lv.' + this.weaponLevel[idx] : '', !weaponOwned);
    const passivePart = mkPart('passive', passive ? passive.id : evo.passiveId,
      passive ? passive.name : evo.passiveId, passiveOwned ? 'Lv.' + passiveLv : '', !passiveOwned);
    if (!passiveOwned) passivePart.classList.add('is-missing');
    const resultPart = mkPart('result', 'evo:' + w.id, evo.name, '', !evolved);
    parts.append(weaponPart, mkOp('+'), passivePart, mkOp('→'), resultPart);

    const badge = document.createElement('span');
    badge.className = 'evo-badge';
    badge.textContent = evolved ? '승급 완료' : !weaponOwned ? '미보유' : passiveOwned ? '재료 보유' : '보조 미보유';
    row.setAttribute('aria-label',
      (weaponOwned ? w.name : '?') + ' + ' + (passiveOwned ? (passive ? passive.name : evo.passiveId) : '?')
      + ' → ' + (evolved ? evo.name : '?') + ' · ' + badge.textContent);
    row.append(parts, badge);
    return row;
  }

  /** 일시정지 모달의 현재 빌드 요약(무기별 딜량·DPS + 진화 조합표)을 그린다 */
  private renderPauseBuild(): void {
    const wrap = document.getElementById('pause-build');
    if (!wrap) return;
    const g = this.cfg.game;
    const total = this.totalWeaponDamage();
    const root = document.createElement('div');
    root.className = 'pb-root';

    const dmgSection = document.createElement('section');
    dmgSection.className = 'pb-section';
    dmgSection.id = 'pause-dmg-section';
    dmgSection.append(this.buildStatHead('무기별 딜량 · DPS', total), this.buildDamageList(total));
    root.appendChild(dmgSection);

    const evoSection = document.createElement('section');
    evoSection.className = 'pb-section';
    evoSection.id = 'pause-evo-section';
    const evoList = document.createElement('div');
    evoList.className = 'pb-evo-list';
    let evoCount = 0;
    // 보유 무기 행 먼저
    for (let i = 0; i < g.weapons.length; i++) {
      if (this.weaponLevel[i] <= 0 && this.evolved[i] !== 1) continue;
      const evo = this.evolutionByWeapon[i];
      if (!evo) continue;
      evoList.appendChild(this.buildEvoRow(i, evo));
      evoCount++;
    }
    // 미보유 무기 조합식 — 보유 무기 행 뒤에 구분 라벨과 함께 표시
    const evoLockedRows: HTMLElement[] = [];
    for (let i = 0; i < g.weapons.length; i++) {
      if (this.weaponLevel[i] > 0 || this.evolved[i] === 1) continue;
      const evo = this.evolutionByWeapon[i];
      if (!evo) continue;
      evoLockedRows.push(this.buildEvoRow(i, evo));
    }
    if (evoLockedRows.length > 0) {
      const sep = document.createElement('div');
      sep.className = 'pb-sublabel';
      sep.textContent = '미보유 무기 조합식 (' + evoLockedRows.length + '건)';
      evoList.append(sep, ...evoLockedRows);
      evoCount += evoLockedRows.length;
    }
    if (evoCount === 0) {
      const empty = document.createElement('div');
      empty.className = 'pb-empty';
      empty.textContent = '승급 가능한 무기가 없습니다.';
      evoList.appendChild(empty);
    }
    evoSection.append(
      this.buildStatHead('승급 조합표', 0, 'Lv.8 + 보조 장비 + 소포 상자'), evoList);
    root.appendChild(evoSection);

    // 무기+무기 합체 조합표 (보유 무기 관련 행 먼저 · 둘 다 미보유인 합체 조합식도 표시)
    const fuseSection = document.createElement('section');
    fuseSection.className = 'pb-section';
    fuseSection.id = 'pause-fusion-section';
    const fuseList = document.createElement('div');
    fuseList.className = 'pb-evo-list';
    const prefSet = new Set(g.characters[this.selectedCharacterIdx()].preferredWeaponIds);
    const fuseOwnedRows: HTMLElement[] = [];
    const fuseLockedRows: HTMLElement[] = [];
    for (let k = 0; k < this.fusionIdxList.length; k++) {
      const fi = this.fusionIdxList[k];
      const f = this.fusionByWeapon[fi];
      if (!f) continue;
      const a = this.fusionPairA[fi];
      const b = this.fusionPairB[fi];
      if (a < 0 || b < 0) continue;
      const done = this.weaponLevel[fi] > 0;
      if (!done && (this.evolved[a] === 1 || this.evolved[b] === 1)) continue; // 한쪽이라도 진화한 재료는 합체 불가
      const hasA = this.weaponLevel[a] > 0 && this.evolved[a] === 0;
      const hasB = this.weaponLevel[b] > 0 && this.evolved[b] === 0;
      // 미보유 재료·미완료 합체 결과는 '?'로 가린다 (합체 완료 시에만 결과 이름 표시)
      const aName = (this.weaponLevel[a] > 0 || this.evolved[a] === 1) ? g.weapons[a].name : '?';
      const bName = (this.weaponLevel[b] > 0 || this.evolved[b] === 1) ? g.weapons[b].name : '?';
      const fName = done ? f.name : '?';
      if (!done && !hasA && !hasB) {
        // 둘 다 미보유인 합체 조합식 — 구분 라벨 아래에 표시
        const row = document.createElement('div');
        row.className = 'lr-row is-locked';
        const parts = document.createElement('span');
        parts.className = 'lr-parts';
        parts.textContent = aName + ' + ' + bName + ' → ' + fName;
        const badge = document.createElement('span');
        badge.className = 'lr-tag is-locked';
        badge.textContent = '미보유';
        row.append(parts, badge);
        fuseLockedRows.push(row);
        continue;
      }
      if (!done && !(hasA && hasB)) {
        const partnerId = hasA ? g.weapons[b].id : g.weapons[a].id;
        if (!prefSet.has(partnerId)) continue;
      }
      const row = document.createElement('div');
      row.className = 'lr-row';
      const parts = document.createElement('span');
      parts.className = 'lr-parts';
      parts.textContent = aName + ' + ' + bName + ' → ' + fName;
      const badge = document.createElement('span');
      const ready = !done && hasA && hasB
        && this.weaponLevel[a] >= g.weaponMaxLevel && this.weaponLevel[b] >= g.weaponMaxLevel;
      badge.className = 'lr-tag is-fusion' + (done ? ' is-done' : ready ? ' is-ready' : '');
      badge.textContent = done ? '결합 완료' : ready ? '결합 가능' : (hasA && hasB ? '양쪽 보유' : '재료 필요');
      row.append(parts, badge);
      fuseOwnedRows.push(row);
    }
    fuseList.append(...fuseOwnedRows);
    if (fuseLockedRows.length > 0) {
      const sep = document.createElement('div');
      sep.className = 'pb-sublabel';
      sep.textContent = '미보유 무기 조합식 (' + fuseLockedRows.length + '건)';
      fuseList.append(sep, ...fuseLockedRows);
    }
    const fuseCount = fuseOwnedRows.length + fuseLockedRows.length;
    if (fuseCount > 0) {
      fuseSection.append(
        this.buildStatHead('결합 조합표', 0, '무기 Lv.8 + 무기 Lv.8'), fuseList);
      root.appendChild(fuseSection);
    }

    wrap.replaceChildren(root);
    wrap.scrollTop = 0;
  }

  /**
   * 인게임 HUD 고유 규칙 상태 칩 — 숫자 필드 캐시(종류·활성·값)로 비교해 값이 바뀔 때만 문자열·DOM을 갱신한다
   * (60Hz 렌더 핫패스에서 문자열 할당 없음). 발동·활성 상태에서는 .is-active 강조를 켠다.
   */
  private updateRuleChipHud(force = false): void {
    const chip = document.getElementById('char-rule-chip');
    const textEl = document.getElementById('char-rule-text');
    const iconEl = document.getElementById('char-rule-icon');
    if (!chip || !textEl) return;
    let active = false;
    let valA = 0;
    let valB = 0;
    switch (this.activeRuleKind) {
      case RULE_SPECIALIST: {
        const maxLv = this.cfg.game.weaponMaxLevel;
        let hasUpgradable = false;
        for (let i = 0; i < this.weaponLevel.length; i++) {
          const lv = this.weaponLevel[i];
          if (lv > 0 && lv < maxLv && this.weaponBanished[i] === 0) {
            hasUpgradable = true; break;
          }
        }
        const hi = this.ruleHighlightTimer > 0;
        active = hi || hasUpgradable;
        valA = (hi ? 2 : hasUpgradable ? 1 : 0);
        valB = this.ruleMinjunGuaranteeCount;
        break;
      }
      case RULE_DASH_INK: {
        active = this.dashSec > 0 || this.dashInkAliveCount > 0;
        valA = active ? 0 : Math.round(Math.max(0, this.dashCd) * 10);
        valB = this.ruleHangyeolInkHits;
        break;
      }
      case RULE_LIGHT_LOADOUT: {
        const owned = this.ownedWeapons();
        active = this.ruleJesseActiveBonus > 0;
        valA = owned;
        valB = Math.round(this.ruleJesseActiveBonus * 100);
        break;
      }
      case RULE_THORNS: {
        active = this.ruleThornsTimer > 0;
        valA = active ? Math.ceil(this.ruleThornsTimer * 10) : 0;
        valB = this.ruleElizabethReflectCount;
        break;
      }
      case RULE_ROUTE_MASTER: {
        active = this.routeBurstTtl > 0 || this.ruleHighlightTimer > 0 || this.linkLoopActive;
        valA = active ? 0 : Math.round(Math.max(0, this.routeCd) * 10);
        valB = this.routeBursts;
        break;
      }
      case RULE_OVERCLOCK_FEVER: {
        active = this.feverActiveSec > 0;
        valA = active ? Math.ceil(this.feverActiveSec * 10) : Math.round(this.feverGauge);
        valB = this.ruleNovaFeverCount;
        break;
      }
      default:
        break;
    }
    const act = active ? 1 : 0;
    if (!force && this.ruleChipHudKind === this.activeRuleKind && this.ruleChipHudActive === act
      && this.ruleChipHudA === valA && this.ruleChipHudB === valB) return;
    this.ruleChipHudKind = this.activeRuleKind;
    this.ruleChipHudActive = act;
    this.ruleChipHudA = valA;
    this.ruleChipHudB = valB;
    const ch = this.cfg.game.characters[this.selectedCharacterIdx()];
    const ruleName = ch.rule.name;
    let label = ruleName;
    switch (this.activeRuleKind) {
      case RULE_SPECIALIST:
        // 「보장」 대신 「확정」 용어로 통일 (동현 님 2026-12-24 지시)
        label = valA === 2
          ? ruleName + ' · 강화 카드 확정! (' + this.ruleMinjunGuaranteeCount + '회)'
          : valA === 1
          ? ruleName + ' · 강화 카드 1장 확정'
          : ruleName + ' · 보유 무기 모두 최대 레벨';
        break;
      case RULE_DASH_INK:
        label = active
          ? ruleName + ' · 경로 잉크 자국 발동!'
          : valA <= 0
          ? ruleName + ' · 대시 준비 (-' + Math.round((1 - this.ruleDashCdMul) * 100) + '%)'
          : ruleName + ' · 대시 ' + (valA / 10).toFixed(1) + 's';
        break;
      case RULE_LIGHT_LOADOUT:
        label = active
          ? ruleName + ' · 피해 +' + valB + '% (' + valA + '/' + this.ruleJesseMaxWeapons + '종)'
          : ruleName + ' · 비활성 (' + valA + '/' + this.ruleJesseMaxWeapons + '종 초과)';
        break;
      case RULE_THORNS:
        label = active
          ? ruleName + ' · 반사 발동 ' + (valA / 10).toFixed(1) + 's'
          : ruleName + ' · 피격 반사 대기';
        break;
      case RULE_ROUTE_MASTER:
        label = active
          ? ruleName + ' · 고리 발동! (' + this.routeBursts + '회)'
          : valA > 0
          ? ruleName + ' · 쿨 ' + (valA / 10).toFixed(1) + 's (+' + Math.round((this.ruleRecoDmgMul - 1) * 100) + '%)'
          : ruleName + ' · 고리 준비 (+' + Math.round((this.ruleRecoDmgMul - 1) * 100) + '%)';
        break;
      case RULE_OVERCLOCK_FEVER:
        label = active
          ? ruleName + ' · 발동 ' + (valA / 10).toFixed(1) + 's (쿨 -' + Math.round(this.ruleNovaExtraHaste * 100) + '%)'
          : ruleName + ' · 대기 (+' + this.ruleNovaDurBonusSec + '초)';
        break;
      default:
        break;
    }
    textEl.textContent = label;
    if (iconEl) applySkillIcon(iconEl, 'rule_' + ch.id);
    chip.classList.toggle('is-active', active);
  }

  /**
   * 결과 화면 상단: 이번 판 배달원 고유 규칙 기여 1줄 요약.
   * 스페셜리스트는 보장·선택이 모두 0회면 한 일이 없으므로 줄 자체를 숨긴다(null).
   */
  private buildCharacterRuleResultRow(): HTMLElement | null {
    const ch = this.cfg.game.characters[this.selectedCharacterIdx()];
    const r = ch.rule;
    if (r.kind === 'specialist'
      && this.ruleMinjunGuaranteeCount === 0 && this.ruleMinjunPickedCount === 0) {
      return null;
    }
    const box = document.createElement('div');
    box.id = 'death-rule-summary';
    box.className = 'death-rule-summary';
    const tag = document.createElement('b');
    tag.textContent = '고유 규칙 [' + r.name + ']';
    let detail = '';
    switch (r.kind) {
      case 'specialist':
        tag.textContent = r.name;
        detail = ' · 보장 ' + this.ruleMinjunGuaranteeCount +
          '회 · 선택 ' + this.ruleMinjunPickedCount + '회';
        break;
      case 'dashInk':
        detail = ' — 대시 ' + this.ruleHangyeolDashes + '회 · 잉크 자국 적중 ' +
          this.ruleHangyeolInkHits + '회 · 누적 피해 ' + this.fmtDamage(this.ruleHangyeolInkDamage);
        break;
      case 'lightLoadout': {
        const owned = this.ownedWeapons();
        const activePct = owned >= 1 && owned <= r.maxWeapons
          ? '+' + Math.round(owned * r.damagePerWeapon * 100) + '%' : '비활성';
        detail = ' — 추가 피해 ' + this.fmtDamage(this.ruleJesseBonusDamage) +
          ' (최종 보유 무기 ' + owned + '종 · ' + activePct + ')';
        break;
      }
      case 'thorns':
        detail = ' — 반사 발동 ' + this.ruleElizabethReflectCount +
          '회 · 반사 피해 ' + this.fmtDamage(this.ruleElizabethReflectDamage);
        break;
      case 'routeMaster':
        detail = ' — 고리 폭발 ' + this.routeBursts + '회 · 노선 총 피해 ' +
          this.fmtDamage(this.routeDamage) + ' (규칙 보너스 +' +
          this.fmtDamage(this.ruleRecoBonusDamage) + ')';
        break;
      case 'overclockFever': {
        detail = ' — 피버 발동 ' + this.ruleNovaFeverCount + '회 · 누적 지속 ' +
          this.ruleNovaFeverSec.toFixed(1) + '초 (연장 보너스 +' +
          this.ruleNovaBonusSec.toFixed(1) + '초)';
        break;
      }
    }
    box.append(tag, detail);
    return box;
  }

  /**
   * 결과 화면 공유 아이콘 — 「무기별 최종 딜량」 헤더 오른쪽 (인라인 SVG · 44×44 터치 영역).
   * 결과 공유: Web Share API, 미지원 환경은 클립보드 복사 폴백.
   * 공유 카드 목록은 칩 DOM 대신 보유 무기(진화·합체 표기 포함) + 보조 장비에서 직접 만든다.
   */
  private buildResultShareButton(): HTMLButtonElement {
    const g = this.cfg.game;
    const charName = g.characters[this.selectedCharacterIdx()].name;
    const shareBtn = document.createElement('button');
    shareBtn.type = 'button';
    shareBtn.className = 'build-summary-share';
    shareBtn.setAttribute('aria-label', '공유');
    shareBtn.title = '공유';
    shareBtn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">'
      + '<path class="ico-accent" d="M12 14.6V4.4"/>'
      + '<path class="ico-accent" d="M7.9 8.5 12 4.4l4.1 4.1"/>'
      + '<path d="M5 12.6v5.5A1.9 1.9 0 0 0 6.9 20h10.2a1.9 1.9 0 0 0 1.9-1.9v-5.5"/>'
      + '</svg>';
    shareBtn.addEventListener('click', async () => {
      logEvent('share_click', { mode: this.analyticsMode(), level: this.level });
      const weapons: string[] = [];
      for (const i of this.orderedOwnedWeaponIdx()) {
        if (this.weaponLevel[i] <= 0) continue;
        const evolved = this.evolved[i] === 1 && !!this.evolutionByWeapon[i];
        weapons.push((evolved || this.isFusionWeaponIdx(i) ? '★ ' : '')
          + this.weaponDisplayName(i) + ' Lv.' + this.weaponLevel[i]);
      }
      for (let i = 0; i < g.passives.length; i++) {
        if (this.passiveLevel[i] <= 0) continue;
        weapons.push(g.passives[i].name + ' Lv.' + this.passiveLevel[i]);
      }
      if (!weapons.length) weapons.push('보유 무기 없음');
      const lines = ['시간 우체국 ' + charName + ' · 레벨 ' + this.level + ' · 처치 ' + this.kills, ...weapons];
      const text = lines.join('\n');
      const ok = await shareCardImage({
        cleared: this.lastRunCleared, characterName: charName, stageName: this.stage().name,
        modeName: this.quick()?.name ?? '정규 배달', level: this.level, kills: this.kills,
        survivalSec: this.gameTime, weapons, letterTitle: this.runNewLetters[0]?.title,
      }, text);
      if (ok) { logEvent('share_result', { result: 'card_image' }); return; }
      try {
        if (navigator.share) {
          await navigator.share({ title: t('시간 우체국'), text });
          logEvent('share_result', { result: 'shared' });
        } else {
          await navigator.clipboard.writeText(text);
          showToast('빌드를 복사했어요');
          logEvent('share_result', { result: 'copied' });
        }
      } catch (_) {
        logEvent('share_result', { result: 'cancelled' });
      }
    });
    return shareBtn;
  }

  /**
   * 결과 화면의 「이번 판 빌드」 요약 — 보유한 보조 장비를 아이콘 타일(아이콘 + Lv.N)로 그린다.
   * 무기 이름·레벨은 바로 아래 「무기별 최종 딜량」과 중복이라 칩을 만들지 않는다(2026-12-24 동현 님 지시).
   * 보조 장비 이름·레벨은 aria-label·title 로 전하고(스크린리더/롱프레스), 아이콘·Lv 표기는 장식으로 숨긴다.
   * 보유한 보조 장비가 없으면 섹션 자체를 그리지 않는다.
   */
  private buildBuildSummarySection(): HTMLElement | null {
    const g = this.cfg.game;
    const chips = document.createElement('div');
    chips.className = 'build-summary-chips';
    for (let i = 0; i < g.passives.length; i++) {
      if (this.passiveLevel[i] <= 0) continue;
      const chip = document.createElement('span');
      chip.className = 'build-summary-chip is-passive';
      const label = g.passives[i].name + ' Lv.' + this.passiveLevel[i];
      chip.setAttribute('role', 'img');
      chip.setAttribute('aria-label', label);
      chip.title = label;
      const ico = document.createElement('span');
      ico.className = 'build-chip-ico';
      ico.setAttribute('aria-hidden', 'true');
      if (applySkillIcon(ico, g.passives[i].id)) chip.appendChild(ico);
      const lv = document.createElement('span');
      lv.className = 'build-chip-lv';
      lv.setAttribute('aria-hidden', 'true');
      lv.textContent = 'Lv.' + this.passiveLevel[i];
      chip.appendChild(lv);
      chips.appendChild(chip);
    }
    if (!chips.childElementCount) return null;
    const section = document.createElement('section');
    section.className = 'pb-section build-summary';
    section.id = 'death-build-summary';
    const head = document.createElement('div');
    head.className = 'pb-section-head';
    const title = document.createElement('span');
    title.className = 'pb-section-title';
    title.textContent = '이번 판 빌드';
    // 2026-12-24 동현 님 지시: 배달원·레벨·처치는 바로 위 4칸 수치와 중복이라 헤더에는 제목만 남긴다
    head.append(title);
    section.append(head, chips);
    return section;
  }


  /** 클리어 보상: 답장 편지 봉투 연출 */
  private buildLetterRewardSection(): HTMLElement | null {
    if (!this.lastRunCleared) return null;
    const completed = LETTERS.filter((l) => this.save.data.letters.completed.includes(l.id));
    const fresh = this.runNewLetters[0];
    const letter = fresh ?? (completed.length
      ? completed[Math.max(0, this.save.data.totalClears - 1) % completed.length]
      : nextIncompleteLetter(this.save.data.letters.completed));
    if (!letter) return null;
    const section = document.createElement('section');
    section.className = 'pb-section letter-reward';
    const env = document.createElement('div');
    env.className = 'letter-envelope';
    env.setAttribute('aria-label', '답장 편지 봉투');
    const flap = document.createElement('div'); flap.className = 'letter-flap';
    const seal = document.createElement('div'); seal.className = 'letter-seal'; seal.textContent = '完';
    const to = document.createElement('div'); to.className = 'letter-to';
    to.textContent = fresh ? '새 편지 완성!' : completed.length ? '답장이 도착했어요' : '다음 배달 예고';
    const title = document.createElement('div'); title.className = 'letter-title';
    title.textContent = '「' + letter.title + '」';
    const excerpt = document.createElement('p'); excerpt.className = 'letter-excerpt';
    excerpt.textContent = (fresh || completed.length)
      ? letter.body.split('\n\n')[0].slice(0, 90) + '…'
      : letter.blurb + ' — 소포를 배달해 조각을 모아 보세요.';
    env.append(flap, seal, to, title, excerpt);
    section.appendChild(env);
    return section;
  }

  private renderDeathReport(): void {
    const wrap = document.getElementById('death-report');
    if (!wrap) return;
    const total = this.totalWeaponDamage();
    const parts: HTMLElement[] = [];
    const letterReward = this.buildLetterRewardSection();
    if (letterReward) parts.push(letterReward);
    const buildSummary = this.buildBuildSummarySection();
    if (buildSummary) parts.push(buildSummary);
    const ruleRow = this.buildCharacterRuleResultRow();
    if (ruleRow) parts.push(ruleRow);
    // 이번 판에 새로 달성한 업적·신기록이 있으면 딜량 위에 먼저 보여 준다
    const journalSection = this.buildJournalResultSection();
    if (journalSection) parts.push(journalSection);
    const section = document.createElement('section');
    section.className = 'pb-section';
    section.id = 'death-dmg-section';
    // 공유 아이콘은 어느 판에서나 항상 보이도록 「무기별 최종 딜량」 헤더 오른쪽에 둔다
    section.append(this.buildStatHead('무기별 최종 딜량', total, '', this.buildResultShareButton()), this.buildDamageList(total));
    parts.push(section);
    wrap.replaceChildren(...parts);
    wrap.scrollTop = 0;
  }

  /** 결과 화면 상단 '배달 일지' 섹션 — 이번 판 업적 달성·신기록·편지 완성 목록 (없으면 null) */
  private buildJournalResultSection(): HTMLElement | null {
    if (this.runNewAchievements.length === 0 && this.runNewRecords.length === 0
      && this.runNewLetters.length === 0 && this.runNewMastery.length === 0) return null;
    const section = document.createElement('section');
    section.className = 'pb-section';
    section.id = 'death-journal-section';

    const head = document.createElement('div');
    head.className = 'pb-section-head';
    const title = document.createElement('span');
    title.className = 'pb-section-title';
    title.textContent = '기록 · 업적';
    const right = document.createElement('span');
    right.className = 'pb-sub';
    right.textContent = '이번 판 새 기록';
    head.append(title, right);

    const list = document.createElement('div');
    list.className = 'journal-result-list';
    const addRow = (label: string, text: string, cls: string): void => {
      const row = document.createElement('div');
      row.className = 'journal-result-row ' + cls;
      const name = document.createElement('span');
      name.className = 'journal-result-name';
      name.textContent = label;
      const value = document.createElement('span');
      value.className = 'journal-result-value';
      value.textContent = text;
      row.append(name, value);
      list.append(row);
    };
    for (const def of this.runNewAchievements) {
      addRow('업적 달성', def.name + ' · 기념 우표 +' + def.reward, 'is-achievement');
    }
    for (const label of this.runNewRecords) {
      addRow('신기록', label, 'is-record');
    }
    for (const letter of this.runNewLetters) {
      addRow('편지 완성', '「' + letter.title + '」 — 우체국 도감 > 편지에서 읽어 보세요', 'is-letter');
    }
    // 숙련 의뢰 달성 — 보상(칭호 + 기념 우표 +50)을 문구에 함께 적는다
    for (const def of this.runNewMastery) {
      addRow('숙련 의뢰', def.name + ' · 칭호 「' + def.title + '」 · 기념 우표 +' + def.rewardStamps, 'is-mastery');
    }

    section.append(head, list);
    return section;
  }

  private tick(nowMs: number): void {
    requestAnimationFrame(this.boundTick);
    // 패널 표시는 게임 상태(시작·모달·종료)에 따라 달라진다 — 상태가 그대로면 sync 내부에서 즉시 빠진다
    if (this.debugUiCreated) this.syncDebugPanel();
    if (!this.started || this.paused || this.over) {
      if (this.started) this.render();
      return;
    }
    if (this.lastRafMs === 0) {
      this.lastRafMs = nowMs;
      this.render();
      return;
    }
    let rawDt = (nowMs - this.lastRafMs) * 0.001;
    this.lastRafMs = nowMs;
    if (rawDt < 0) rawDt = 0;
    const clamped = Math.min(rawDt, this.cfg.loop.maxFrameDeltaSec);
    let slowMul = 1;
    if (this.bossSlowMoSec > 0) {
      this.bossSlowMoSec = Math.max(0, this.bossSlowMoSec - clamped);
      slowMul = BOSS_SLOWMO_SCALE;
    }
    // PR #122 찰나 히트스톱 — 남은 시간 동안 시뮬레이션 누적을 멈추고 화면만 다시 그린다.
    // 쿨다운은 실시간(clamped)으로 흐르고, 히트스톱 잔여 시간도 실시간으로 줄어든다.
    if (this.juiceHitstopCooldown > 0) this.juiceHitstopCooldown = Math.max(0, this.juiceHitstopCooldown - clamped);
    if (this.juiceHitstopSec > 0) {
      this.juiceHitstopSec = Math.max(0, this.juiceHitstopSec - clamped);
      this.render();
      if (nowMs - this.lastHudMs >= this.cfg.ui.hudRefreshMs) {
        this.lastHudMs = nowMs;
        this.updateHud(false);
      }
      return;
    }
    const speed = this.cfg.game.debug.speeds[this.speedIdx];
    this.accumulator += clamped * speed * slowMul;
    const fixedDt = 1 / this.cfg.loop.fixedHz;
    // 1배속은 maxSubSteps 그대로, 디버그 배속일 때만 배율 적용
    const maxSteps = speed === 1
      ? this.cfg.loop.maxSubSteps
      : Math.ceil(this.cfg.loop.maxSubSteps * speed);
    let steps = 0;
    while (this.accumulator >= fixedDt && steps < maxSteps && !this.paused && !this.over) {
      this.fixedUpdate(fixedDt);
      this.accumulator -= fixedDt;
      steps++;
    }
    if (steps >= maxSteps) this.accumulator = 0;
    this.render();
    if (nowMs - this.lastHudMs >= this.cfg.ui.hudRefreshMs) {
      this.lastHudMs = nowMs;
      this.updateHud(false);
    }
  }

  startLoop(): void {
    requestAnimationFrame(this.boundTick);
  }
}

export function startGameScene(cfg: EngineConfig, menu: MenuControllerHandle | null = null): GameScene {
  const scene = new GameScene(cfg, menu);
  scene.startLoop();
  return scene;
}
