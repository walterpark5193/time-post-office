/**
 * src/config/types.ts
 * engine.json 의 모든 수치에 대한 타입 정의.
 * 확정 사항(기획서 v1.2)의 수치는 engine.json 에서만 바꾼다 — 코드에 하드코딩하지 않는다.
 */

export type PoolExhaustionPolicy = 'skip' | 'recycleOldest';

export interface LoopConfig {
  fixedHz: number;
  maxSubSteps: number;
  maxFrameDeltaSec: number;
}

export interface ViewportConfig {
  logicalShortSide: number;
  maxDprDesktop: number;
  maxDprMobile: number;
  maxAtlasScale: number;
  orientationResizeDelayMs: number;
}

export interface PoolExhaustionPolicyConfig {
  enemies: PoolExhaustionPolicy;
  projectiles: PoolExhaustionPolicy;
  stamps: PoolExhaustionPolicy;
  particles: PoolExhaustionPolicy;
  damageNumbers: PoolExhaustionPolicy;
  hazardZones: PoolExhaustionPolicy;
  fieldItems: PoolExhaustionPolicy;
  destructibles: PoolExhaustionPolicy;
}

export interface PoolsConfig {
  enemies: number;
  projectiles: number;
  stamps: number;
  particles: number;
  damageNumbers: number;
  hazardZones: number;
  fieldItems: number;
  /** 맵 파괴 오브젝트 풀 칸 수 (game.destructibles.maxAlive 이하로 스폰) */
  destructibles: number;
  exhaustionPolicy: PoolExhaustionPolicyConfig;
}

export interface GridConfig {
  cellSize: number;
  cellShift: number;
  tableSize: number;
}

export interface PlayerConfig {
  speed: number;
  radius: number;
  maxHp: number;
}

export interface EnemyConfig {
  baseSpeed: number;
  radius: number;
  benchHp: number;
  hitFlashSec: number;
  separationStrength: number;
  zeroOverlapPush: number;
  spawnMinDist: number;
  spawnMaxDist: number;
}

export interface ProjectileConfig {
  speed: number;
  radius: number;
  benchAngleStepRad: number;
  spawnOffsetMin: number;
  spawnOffsetMax: number;
  ttlMinSec: number;
  ttlSec: number;
  benchDamage: number;
  damageMin: number;
  damageMax: number;
  critChance: number;
  critMultiplier: number;
  damageNumberSpawnChance: number;
  damageNumberOffsetY: number;
}

export interface ParticleConfig {
  sizePx: number;
  benchHitCount: number;
  speedSpread: number;
  lifeMinSec: number;
  lifeMaxSec: number;
}

export interface DamageNumberConfig {
  riseSpeedY: number;
  lifeSec: number;
  glyphW: number;
  glyphH: number;
  advance: number;
}

export interface StampConfig {
  radius: number;
  magnetRadius: number;
  pickupRadius: number;
  magnetSpeed: number;
  spawnMinRadius: number;
  spreadRadius: number;
}

export interface HazardZoneConfig {
  radius: number;
  orbitRadius: number;
  orbitSpeedRad: number;
}

export interface InputConfig {
  joystickRadius: number;
  joystickKnobRadius: number;
  deadzoneRatio: number;
  maxSpeedRatio: number;
  doubleTapBlockMs: number;
}

export interface UiConfig {
  popupInputLockMs: number;
  hudRefreshMs: number;
  toastDurationMs: number;
}

export interface AudioConfig {
  unlockToneHz: number;
  cardToneHz: number;
  toneDurationSec: number;
  toneGain: number;
}

export interface BenchConfig {
  targetEnemies: number;
  targetProjectiles: number;
  targetStamps: number;
  targetZones: number;
  windowSec: number;
  lowFpsWindowSec: number;
  ringBufferSize: number;
  passDesktopFps: number;
  passMobileFps: number;
  failLowFpsThreshold: number;
  failLowFpsDurationSec: number;
  passUpdateMs: number;
  passRenderMs: number;
}

export interface SaveConfig {
  storageKey: string;
  backupKey: string;
  /** 벤치 전용 저장 키 — 본게임 저장과 분리 (Hark Minor) */
  benchStorageKey: string;
  benchBackupKey: string;
  benchCorruptTestStashKey: string;
  /** 벤치 손상 테스트 실행 전에 현재 저장을 보관하는 별도 키 (?bench=1 전용) */
  corruptTestStashKey: string;
  currentVersion: number;
  cardTestRewardStamps: number;
}

export interface EngineColors {
  bgFloor: string;
  bgTileLine: string;
  outline: string;
  player: string;
  playerBag: string;
  playerAccent: string;
  /** 일반 적 26종 기본 채색 (engine.json game.enemies 순서 — 본관 10·한양 4·서부 4·항구 4·궤도 4) */
  enemies: string[];
  /** 일반 적 26종 포인트 채색 */
  enemyAccents: string[];
  enemyFlashFill: string;
  enemyFlashAccent: string;
  enemyFlashStroke: string;
  projectile: string;
  projectileCore: string;
  /** 우표 3종 */
  stamps: string[];
  stampInners: string[];
  zoneFill: string;
  zoneInnerFill: string;
  zoneStroke: string;
  particles: string[];
}

export interface EngineConfig {
  loop: LoopConfig;
  viewport: ViewportConfig;
  pools: PoolsConfig;
  grid: GridConfig;
  player: PlayerConfig;
  enemy: EnemyConfig;
  projectile: ProjectileConfig;
  particle: ParticleConfig;
  damageNumber: DamageNumberConfig;
  stamp: StampConfig;
  hazardZone: HazardZoneConfig;
  input: InputConfig;
  ui: UiConfig;
  audio: AudioConfig;
  bench: BenchConfig;
  save: SaveConfig;
  game: GameConfig;
  colors: EngineColors;
}

/* ------------------------------------------------------------------ *
 * 저장 데이터 (localStorage v3 스키마 — v2에서 메타 필드 추가)
 * ------------------------------------------------------------------ */

export interface SaveSettings {
  showSpatialGrid: boolean;
  spamPopupEnabled: boolean;
  /** v9: 첫 실행 1회 AI 고지(#ai-notice-modal)를 확인했는지 (E13) */
  aiNoticeSeen: boolean;
}

/** v9 저장 뼈대: 유료 권한(앱인토스 인앱결제) — PR F 가 실제 지급 결과를 채운다 */
export interface SavePurchases {
  adFree: boolean;
  starterPack: boolean;
  stampBoost: boolean;
}

/** v9 저장 뼈대: 광고 노출 상태(앱인토스 광고) — PR E 가 실제 판별 결과를 채운다 */
export interface SaveAdState {
  runsFinished: number;
  lastInterstitialRun: number;
}

/** 배달 일지(v5): 근무지 하나의 최고 기록 */
export interface StageRecord {
  /** 클리어 횟수 */
  clears: number;
  /** 최고 생존 시간(초) */
  bestSurvivalSec: number;
  /** 한 판 최다 처치 수 */
  bestKills: number;
  /** 최단 클리어 시간(초) — 0이면 아직 클리어 기록이 없다 */
  bestClearSec: number;
  /** 최고 레벨 */
  bestLevel: number;
}

/** 배달 일지(v5): 누적 기록 + 근무지(stage id)별 최고 기록 */
export interface SaveRecords {
  totalKills: number;
  totalDeliveries: number;
  totalFieldItems: number;
  totalFevers: number;
  totalEvolutions: number;
  bestKills: number;
  bestEvolvedWeapons: number;
  stages: Record<string, StageRecord>;
}

/** 배달 일지(v5): 업적 id → 해금 시각(ISO 8601) */
export interface SaveAchievements {
  unlocked: Record<string, string>;
}

/** 미배달 편지(v6): 완성한 편지 id(완성 순서)와 모으는 중인 조각 수 */
export interface SaveLetters {
  /** 완성한 편지 id 목록 (완성 순서) */
  completed: string[];
  /** 다음 편지에 모으는 중인 조각 수 (0 ~ fragmentsPerLetter-1) */
  fragments: number;
}

/** 숙련 의뢰(v7): 완료한 의뢰 id -> 완료 시각(ISO). 보상은 칭호뿐이라 수치는 저장하지 않는다. */
export interface SaveMastery {
  completed: Record<string, string>;
}

/**
 * 도감 발견(v8): 실제로 얻거나 마주친 항목 id만 기록한다.
 * 도감은 이 목록에 있는 항목만 실제 이름·아이콘·설명을 보여 주고, 나머지는 ???로 가린다.
 */
export interface SaveDiscovered {
  /** 손에 넣은 무기 id (일반 무기 + 합체 무기 · 진화 무기는 evolutions에 따로 기록) */
  weapons: string[];
  /** 진화한 진화 무기 키 'evo:<weaponId>' */
  evolutions: string[];
  /** 손에 넣은 보조 장비 id */
  passives: string[];
  /** 마주친 일반 적 id */
  enemies: string[];
  /** 마주친 엘리트 아트 프레임 id (game.eliteArtFrames) */
  elites: string[];
  /** 마주친 보스 id */
  bosses: string[];
}

export interface SaveData {
  version: number;
  commemorativeStamps: number;
  /** v3 메타: 해금된 캐릭터 id 목록 (민준 기본) */
  unlockedCharacters: string[];
  selectedCharacter: string;
  totalRuns: number;
  totalClears: number;
  bestSurvivalSec: number;
  /** v4 메타: 영구 강화 id -> 단계 */
  permanentUpgrades: Record<string, number>;
  /** v5 메타: 배달 일지 — 누적·근무지별 최고 기록 */
  records: SaveRecords;
  /** v5 메타: 배달 일지 — 업적 해금 상태 */
  achievements: SaveAchievements;
  /** v6: 미배달 편지 — 완성한 편지와 모으는 중인 조각 수 */
  letters: SaveLetters;
  /** v7: 숙련 의뢰 — 완료한 의뢰 id(완료 시각) */
  mastery: SaveMastery;
  /** v8: 도감 발견 — 실제로 얻거나 마주친 항목 id만 기록 */
  discovered: SaveDiscovered;
  benchRunsCompleted: number;
  bestDesktopAvgFps: number;
  bestMobileAvgFps: number;
  lastCardChoice: string;
  settings: SaveSettings;
  /**
   * v9: 유료 권한(앱인토스 인앱결제) 뼈대 — { adFree, starterPack, stampBoost }.
   * v9 이상 세이브에는 항상 존재한다(기본값 모두 false). v8 이하 시드 설정의 단위 테스트를 위해
   * 타입은 선택으로 두고, v9 기본값·마이그레이션에서만 채운다.
   */
  purchases?: SavePurchases;
  /** v9: 광고 노출 상태 뼈대 — { runsFinished, lastInterstitialRun }. v9 이상 세이브에는 항상 존재 */
  adState?: SaveAdState;
  updatedAtIso: string;
}

export type LoadStatus = 'default' | 'ok' | 'migrated' | 'corrupted' | 'futureVersion';

export interface LoadResult {
  status: LoadStatus;
  message: string;
}

export interface ImportResult {
  fromVersion: number;
  toVersion: number;
}

/* ------------------------------------------------------------------ *
 * 뷰포트 메트릭 (논리 짧은 변 1440px + 실제 backing 픽셀 — 시야 2배 기준)
 * ------------------------------------------------------------------ */

export interface ViewportMetrics {
  cssW: number;
  cssH: number;
  logicalW: number;
  logicalH: number;
  backingW: number;
  backingH: number;
  dpr: number;
  scaleX: number;
  scaleY: number;
  isIntegerScale: boolean;
  isMobile: boolean;
}

/* ------------------------------------------------------------------ *
 * 1단계 본게임 (플레이 코어 + 레벨업/무기 성장)
 * ------------------------------------------------------------------ */

export type WeaponBehavior =
  | 'bomb' | 'homing' | 'chain' | 'trail' | 'radial'
  | 'spread' | 'cart' | 'slowPulse' | 'beam'
  // 무기 확장 1차 8종 — 새 행동 축 (engine.json game.weapons[].behavior)
  | 'orbit' | 'boomerang' | 'mine' | 'summon'
  | 'knockback' | 'intercept' | 'artillery' | 'route-link'
  // 무기 확장 3차(Wave 3) 8종 — 신규 행동 축
  | 'bounce' | 'vortex' | 'aura' | 'turret'
  | 'slash' | 'arc' | 'spiral' | 'ricochet'
  // 무기 확장 4차(Wave 4) 8종 — 전략·상태이상 행동 축
  | 'tether' | 'sweep' | 'flame' | 'cluster'
  | 'mark' | 'wipe' | 'pendulum' | 'decoy';

export interface GameEnemyDef {
  id: string; name: string;
  /** atlas-v2 기본 포즈 프레임 이름 (ArtAtlas가 순서·존재 검증) */
  artFrame: string; hp: number; speed: number; damage: number;
  exp: number; radius: number; unlockSec: number;
  /** 해금 후 종류 선택 가중치 (누적 가중 추첨) */
  spawnWeight: number;
  rangedRange: number; rangedCooldownSec: number;
}

export interface WeaponDef {
  id: string; name: string; role: string; behavior: WeaponBehavior;
  /** Lv.1 기본 피해 (제안 수치 — Walter 확정 전) */
  damage: number;
  /** Lv.1 기본 쿨타임 초 (제안 수치) */
  cooldownSec: number;
  projectileSpeed: number; radius: number; blastRadius: number;
  /** 자동 조준 사거리 (0이면 자기 중심) */
  range: number;
  count: number; pierce: number; chain: number; ttlSec: number;
  slowFactor: number; slowSec: number; knockback: number;
  /** true면 캐릭터 시작 무기 전용 — 레벨업 풀에서 신규 획득 불가 (보유 시 강화만) */
  startOnly: boolean;
  /* ---- 무기 확장 2차 7종(기존 행동 변형) 선택 필드 — engine.json에 있을 때만 읽는다 ---- */
  /** 한 번 발사에 연속 발동하는 타격 횟수 (기본 1) — 우편 자전거 벨 3연타 */
  hits?: number;
  /** 연속 타격 사이 간격(초) */
  hitIntervalSec?: number;
  /** 착탄 뒤 남는 장판 지속(초) — 봉인 왁스 도장 */
  zoneSec?: number;
  /** 테이프에 감긴 적을 고정하는 시간(초) — 소포 테이프 롤 */
  pinSec?: number;
  /** 전방 부채꼴 반각(rad) — 전신 타자기 */
  fanHalfAngleRad?: number;
  /** 화면 횡단 횟수 — 시간 우편 열차 */
  passes?: number;
  /* ---- 합체 진화 4종(무기+무기) 전용 ---- */
  /** true면 합체로만 획득하는 합체 무기 — 일반 레벨업 후보 풀에서 제외하고 Lv.8 고정·추가 진화 불가 */
  fusionOnly?: boolean;
  /** 연쇄 점프마다 피해 배율 (0 초과 1 이하, 없으면 1 = 감쇠 없음) — 합체 「먹빛 전신 회선」 */
  chainFalloff?: number;
}

/** 진화 정의 (2단계, 수치 제안값): 무기 Lv.8 + 대응 패시브 Lv.1 이상 + 소포 상자 */
export interface EvolutionDef {
  weaponId: string; passiveId: string; name: string;
  /** 진화 시 화면에 찍히는 소인 문구 */
  stampText: string;
  damageMul: number; cooldownMul: number; countBonus: number;
  areaMul: number; pierceBonus: number; chainBonus: number;
}

/**
 * 합체 진화 정의 (무기 Lv.8 + 무기 Lv.8 → 합체 무기 1개, 패시브 불필요).
 * weaponA + weaponB 를 소모해 weaponId(weapons[] 끝의 fusionOnly 무기)를 얻는다.
 * 수치는 진화와 같은 배율 구조에, 합체별 특화 파라미터를 선택 필드로 둔다.
 */
export interface FusionDef {
  /** 합체 무기 id (game.weapons[].fusionOnly === true) */
  weaponId: string;
  /** 소모할 무기 쌍 (engine.json game.weapons[].id) — behavior 는 weaponA 것을 재사용한다 */
  weaponA: string; weaponB: string;
  name: string;
  /** 합체 수락 시 화면에 찍히는 소인 문구 */
  stampText: string;
  /** 카드 설명 한 줄 */
  desc: string;
  damageMul: number; cooldownMul: number; countBonus: number;
  areaMul: number; pierceBonus: number; chainBonus: number;
  /** 「반송 우편함 요새」: 궤도 열쇠가 적 투사체를 요격하는 주기(초) */
  orbitInterceptCooldownSec?: number;
  /** 「전국 집배망」: 노선 위 적에게 주는 추가 피해 비율 (0.3 = +30%) */
  summonRouteBonus?: number;
}

/** 보스 패턴 종류 — engine.json bosses[].pattern 순서대로 순환 실행 */
export type BossPattern =
  | 'dash' | 'parcelRain' | 'postmark'
  | 'radial' | 'summon' | 'aimedFan';

/** 보스 정의 (2단계, HP·패턴 수치 제안값 — 사서 HP 8,000은 기획 v1.2) */
export interface BossDef {
  id: string; name: string; spawnSec: number;
  /**
   * 맵 전용 최종 보스(13:00) — STAGES id 중 하나. 있으면 그 맵에서만 등장하고,
   * 그 맵의 13:00 최종 보스가 된다(처치 시 즉시 클리어·사서 보너스 우표).
   * 없으면 모든 맵 공통 보스(3:30·7:00·10:00).
   */
  stageId?: string;
  /** atlas-v2 기본 포즈 프레임 이름 (ArtAtlas가 순서·존재 검증) */
  artFrame: string;
  hp: number; speed: number; damage: number; radius: number; exp: number;
  patternIntervalSec: number;
  /** 반송왕 돌진 */
  dashSpeed: number; dashSec: number; telegraphSec: number;
  /** 택배 비 / 탄막 공통 */
  projectileCount: number; projectileSpeed: number; projectileDamage: number;
  /** 반송왕 소인 찍기 */
  aoeRadius: number; aoeDamage: number;
  /** 소인 찍기 전용 예고 시간(초). 돌진 telegraphSec과 분리 (0이면 미사용) */
  postmarkTelegraphSec: number;
  /** 소환 (사서·감시자) */
  summonCount: number;
  /** 소환 패턴 토스트에 붙는 문구 (없으면 '부하들을 불러냅니다!') */
  summonToast?: string;
  /** 패턴 순환 순서 (engine.json 데이터 — 코드에 보스별 분기 하드코딩 금지) */
  pattern: BossPattern[];
}

/** 배달원 고유 특성 수치 보너스 — 해당 키가 없으면 0으로 본다. */
export interface CharacterTrait {
  /** 공격력 배율 가산 (0.1 = +10%) */
  attack?: number;
  /** 이동 속도 배율 가산 */
  speed?: number;
  /** 공격 쿨타임 배율 감산 */
  haste?: number;
  /** 치명타 확률 가산 */
  crit?: number;
  /** 받는 피해 고정 감산 */
  armor?: number;
  /** 자석 획득 범위 배율 가산 */
  magnet?: number;
  /** 최대 체력 배율 가산 */
  vitality?: number;
}

/** 배달원 고유 규칙 종류 — engine.json game.characters[].rule.kind */
export type CharacterRuleKind =
  | 'specialist'
  | 'dashInk'
  | 'lightLoadout'
  | 'thorns'
  | 'routeMaster'
  | 'overclockFever';

/** 민준: 레벨업 카드 중 N장은 보유 중인 무기 강화 카드 보장(전부 만렙이면 일반 풀 폴백) */
export interface SpecialistRule {
  kind: 'specialist';
  name: string;
  guaranteedOwnedWeaponCards: number;
}

/** 한결: 대시 쿨타임 감소 + 대시 경로에 일정 시간 남는 잉크 자국 생성 */
export interface DashInkRule {
  kind: 'dashInk';
  name: string;
  dashCooldownReduction: number;
  inkDurationSec: number;
  inkDamage: number;
  inkRadiusPx: number;
  inkDrops: number;
}

/** 제시: 보유 무기가 maxWeapons 이하일 때 보유 무기 1종당 피해 배율 가산 */
export interface LightLoadoutRule {
  kind: 'lightLoadout';
  name: string;
  maxWeapons: number;
  damagePerWeapon: number;
}

/** 엘리자베스: 피격 후 windowSec 동안 활성 상태 + 받은 피해 비율을 공격한 적(또는 근접 적)에게 반사 */
export interface ThornsRule {
  kind: 'thorns';
  name: string;
  windowSec: number;
  reflectRatio: number;
  reflectRadiusPx: number;
}

/** 레코: 배달 노선 고리 피해 보너스 + 최소 고리 길이·면적 기준 완화 */
export interface RouteMasterRule {
  kind: 'routeMaster';
  name: string;
  routeDamageBonus: number;
  loopThresholdReduction: number;
}

/** 노바: 피버 지속 시간 연장 + 피버 발동 중 공격 쿨타임 추가 감소 */
export interface OverclockFeverRule {
  kind: 'overclockFever';
  name: string;
  feverDurationBonusSec: number;
  feverExtraHaste: number;
}

export type CharacterRule =
  | SpecialistRule
  | DashInkRule
  | LightLoadoutRule
  | ThornsRule
  | RouteMasterRule
  | OverclockFeverRule;

/** 캐릭터 액티브 스킬 종류 — engine.json game.characterSkills.<id>.normal/ultimate.kind */
export type CharacterSkillKind =
  | 'parcelToss' | 'parcelBarrage'
  | 'inkWave' | 'inkMaelstrom'
  | 'pierceShot' | 'rapidFire'
  | 'steamBurst' | 'steamBlast'
  | 'afterimageSlash' | 'endlessAfterimage'
  | 'droneSummon' | 'overclock';

/**
 * 캐릭터 액티브 스킬 정의 1개 (일반 스킬 또는 궁극기).
 * 수치는 전부 engine.json 에서 읽고, 쓰지 않는 필드는 생략한다(kind 별 필수 키는 loadConfig 검증).
 */
export interface CharacterSkillDef {
  id: string;
  kind: CharacterSkillKind;
  name: string;
  /** 도감·툴팁 한 줄 설명 */
  desc: string;
  /** 기존 skill-icons 아틀라스 아이콘 id (예: parcel_box, evo:parcel_box) */
  icon: string;
  cooldownSec: number;
  /** 피해 (지속형은 1틱 피해) */
  damage?: number;
  /** 영향 반경(폭발·오라·베기) 또는 관통탄·연사 절반 폭 */
  radius?: number;
  /** 사거리(투척·관통·연사·드론 유도) */
  range?: number;
  projectileSpeed?: number;
  knockback?: number;
  slowFactor?: number;
  slowSec?: number;
  /** 부채꼴 먹물 파도 좌우 각도(rad) */
  halfAngleRad?: number;
  /** 개수(폭격 발수·잔상 동시 베기 수·드론 일제 발수) */
  count?: number;
  /** 지속 시간(지속형 스킬·버프) */
  durationSec?: number;
  /** 발동 간격(지속형 틱·연사·드론 일제) */
  tickSec?: number;
  /** 낙하 폭격 착탄까지의 지연(초) */
  fallSec?: number;
  /** 낙하 폭격 착탄 지점 흩어짐(px) */
  scatterPx?: number;
  /** 오버클럭: 지속 중 무기 쿨타임 배율 (1 미만이면 빨라진다) */
  cooldownMul?: number;
  /** 오버클럭: 피버 지속 추가 시간(초) */
  feverBonusSec?: number;
}

/** 캐릭터 1명의 스킬 세트 — 일반 스킬 정확히 1개 + 궁극기 정확히 1개 */
export interface CharacterSkillSet {
  normal: CharacterSkillDef;
  ultimate: CharacterSkillDef;
}

export interface CharacterDef {
  id: string; name: string; era: string; startWeaponId: string;
  /**
   * 레벨업 신규 무기 후보로 등장하는 선호 무기 풀(길이 14 · 비시작 일반 무기 id).
   * 미보유 무기 카드는 이 목록에 속한 것만 등장하고, 이미 보유한 무기의 강화·진화·합체 카드는 영향을 받지 않는다.
   */
  preferredWeaponIds: string[];
  /** atlas-v2 기본 포즈(Pose1) 프레임 이름 (ArtAtlas가 순서·존재 검증) */
  artFrame: string;
  /** 기념 우표 해금 비용 (제안값, 0=기본 해금) */
  unlockCost: number; desc: string;
  /** 배달원 카드·일시정지 상단에 보여 주는 고유 특성 한 줄 */
  passiveLabel: string;
  /** 고유 특성 수치 (recomputeStats에서 메타 강화·패시브와 합산) */
  trait: CharacterTrait;
  /** 배달원 고유 규칙 정의 (수치는 전부 engine.json에서 읽는다) */
  rule: CharacterRule;
}

export interface MetaUpgradeDef {
  id: string; name: string; desc: string;
  /** 단계당 배율 가산 (예: 0.03 = +3%/단계) */
  perLevel: number;
  /** 단계별 비용 (기념 우표), 길이 = 최대 단계 */
  costs: number[];
}

export interface MetaConfig {
  /** 클리어 기념 우표 · 맵별 13:00 최종 보스 처치 추가 보너스 우표 */
  clearStamps: number; librarianBonusStamps: number;
  deathStampsPerMinute: number; chestFallbackStamps: number;
  bossChestCount: number;
  /** 영구 강화 (Walter 승인 2026-12-12, 밸런스 에이전트 자체 승인) */
  upgrades: MetaUpgradeDef[];
}

export interface PassiveDef {
  id: string; name: string; desc: string; perLevel: number;
}

export interface GameSpawnConfig {
  intervalStartSec: number; intervalEndSec: number;
  batchStart: number; batchEnd: number; ringExtraPx: number;
  eliteFirstSec: number; eliteIntervalSec: number;
  eliteHpMultiplier: number; eliteDamageMultiplier: number;
  eliteRadiusMultiplier: number;
  hpScalePerMinute: number; speedScalePerMinute: number;
  ringJitterPx: number; eliteExpA: number; eliteExpB: number;
}

/** 필드 드롭 아이템 4종 가중치 (합 > 0, 0 이상 숫자) */
export interface FieldItemWeights {
  magnet: number; heal: number; hourglass: number; bomb: number;
}

/** 필드 드롭 아이템 4종 — engine.json game.fieldItems (수치는 여기서만 바꾼다) */
export interface FieldItemsConfig {
  /** 픽업 반경 (논리 px) */
  pickupRadius: number;
  /** 캔버스에 그리는 배지 반지름 (논리 px) */
  drawRadius: number;
  /** 부유 애니메이션 진폭(px)·주파수(Hz) — 렌더 전용 */
  floatAmpPx: number; floatHz: number;
  /** 일반/엘리트/보스 처치 시 드롭 확률 (0~1) */
  normalDropChance: number; eliteDropChance: number; bossDropChance: number;
  /** 4종 중 하나를 고르는 가중치 */
  weights: FieldItemWeights;
  /** 대형 자석 우표: 맵 전체 우표 흡인 속도(px/s)·전역 자석 유지 시간(초) */
  magnetSpeed: number; magnetAllSec: number;
  /** 회복 소포: 고정 회복량 + 최대 체력 비율(둘 중 큰 값) */
  healAmount: number; healRatio: number;
  /** 황금 모래시계: 적 동결 지속 시간(초) */
  timeStopSec: number;
  /** 특급 소인 폭탄: 엘리트·보스에게 입히는 고정 피해, 시야 여유 마진(px) */
  bombDamage: number; bombViewMarginPx: number;
  /** 특급 소인 폭탄: 화면 플래시 시간(초)·화면 흔들림·파티클 수 */
  bombFlashSec: number; bombShakeAmp: number; bombShakeSec: number; bombParticleCount: number;
  /** ?debug=1 아이템 소환 버튼이 플레이어 주변에 배치하는 반지름(px) */
  debugSpawnRadius: number;
  /** 획득 효과음 (수명·게인 공통, 종류별 주파수) */
  pickupToneSec: number; pickupToneGain: number;
  magnetToneHz: number; healToneHz: number; hourglassToneHz: number; bombToneHz: number;
}

/**
 * 긴급 배달 미션 (돌발 목적지 퀘스트) — engine.json game.deliveryMission.
 * 빨간/황동 우체통이 플레이어 주변 화면 밖에 나타나고, 제한 시간 안에 배달 구역에 닿으면
 * 전역 자석·체력 회복·기념 우표를 준다. 수치는 여기서만 바꾼다.
 */
export interface DeliveryMissionConfig {
  /** 첫 미션 발동 시각(초) · 미션 종료 뒤 다음 미션까지 간격(초) */
  firstAtSec: number; intervalSec: number;
  /** 미션 제한 시간(초) — 황금 모래시계 시간 정지·일시정지 중에는 줄지 않는다 */
  durationSec: number;
  /** 플레이어 기준 우체통 생성 거리 범위(논리 px) — 화면 밖에 놓이도록 */
  spawnMinDist: number; spawnMaxDist: number;
  /** 배달 완료 판정 반경(논리 px) */
  pickupRadius: number;
  /** 완료 보상: 기념 우표·체력 회복·전역 자석 유지 시간(초) */
  rewardStamps: number; rewardHeal: number; magnetAllSec: number;
  /** 캔버스 렌더: 우체통 배지 반지름·부유 애니메이션(렌더 전용) */
  drawRadius: number; floatAmpPx: number; floatHz: number;
  /** 배달 구역을 도는 반짝임 개수 (렌더 전용) */
  sparkleCount: number;
  /** 방향 표시기: 화면 밖 판정 여유(논리 px) · 거리 환산(논리 px = 1m) */
  indicatorViewMarginPx: number; pxPerM: number;
  /** 남은 시간이 이 값 이하로 줄면 배너를 경고 색으로 강조(초) */
  warnSec: number;
  /** 완료 연출: 파티클 수·화면 흔들림(렌더 전용) */
  completeParticleCount: number; completeShakeAmp: number; completeShakeSec: number;
  /** 효과음: 완료·등장·시간 초과 주파수, 공통 수명·게인 */
  toneHz: number; spawnToneHz: number; failToneHz: number;
  toneSec: number; toneGain: number;
}

/**
 * 수취인 지정 소포 + 미배달 편지 조각 — engine.json game.addresseeParcel.
 * 판 중 일정 간격으로 수취인 이름이 적힌 소포가 한 개 나타난다. 줍던 동안엔 이동이
 * 조금 느려지고, 지정 수취인에게 배달하면 미배달 편지 조각과 보상을 받는다.
 * 그 자리에서 열어보면 편지 조각은 사라지지만 즉시 보상(체력·레벨업)을 얻는다.
 * 수치는 여기서만 바꾼다.
 */
export interface AddresseeParcelConfig {
  /** 첫 등장 시각(초) · 소포가 해소(배달·개봉·회수)된 뒤 다음 등장까지 간격(초) */
  firstSpawnSec: number; spawnIntervalSec: number;
  /** 플레이어 기준 생성 거리 범위 (논리 px) */
  minDistPx: number; maxDistPx: number;
  /** 기존 오브젝트와의 최소 간격(px) · 플레이어가 이 거리 이상 멀어지면 풀로 회수(px) */
  minGapPx: number; despawnDistPx: number;
  /** 줍기 판정 반경 (논리 px) */
  pickupRadius: number;
  /** 운반 중 이동 속도 배율 (1 미만 — 조금 느려진다) */
  carrySpeedMul: number;
  /** 운반 시간 상한(초) — 넘기면 소포가 자동 반송되어 감속이 풀린다 (시간 정지 중엔 멈춘다) */
  carryTimeoutSec: number;
  /** 수취인 위치: 플레이어 기준 거리 범위 (논리 px) · 도착 판정 반경 (논리 px) */
  recipientMinDistPx: number; recipientMaxDistPx: number; recipientRadius: number;
  /** 캔버스 렌더: 소포 배지 반지름·부유 애니메이션(렌더 전용)·수취인 우체통 주변 반짝임 개수 */
  drawRadius: number; floatAmpPx: number; floatHz: number; sparkleCount: number;
  /** 방향 표시기: 화면 밖 판정 여유(논리 px) · 거리 환산(논리 px = 1m) */
  indicatorViewMarginPx: number; pxPerM: number;
  /** 배달 완료 보상: 기념 우표·체력 회복·판당 기념 우표 상한 */
  deliverStamps: number; deliverHeal: number; stampCapPerRun: number;
  /** 열어보기 보상: 체력 회복·즉시 레벨업 횟수 (편지 조각은 없다) */
  openHeal: number; openLevels: number;
  /** 미배달 편지 한 통을 완성하는 조각 수 */
  fragmentsPerLetter: number;
  /** 완료 연출: 파티클 수·화면 흔들림(진폭·시간) */
  completeParticleCount: number; completeShakeAmp: number; completeShakeSec: number;
  /** 효과음: 배달 완료·등장·열기 주파수, 공통 수명·게인 */
  toneHz: number; spawnToneHz: number; openToneHz: number;
  toneSec: number; toneGain: number;
}

/**
 * 배달 노선 그리기 — engine.json game.deliveryRoute.
 * 플레이어가 지나간 자리가 trailSec 동안 '우편 노선' 선으로 남고, 그 선이 닫힌 고리가 되면
 * 고리 안쪽 적 전체에 소인 폭발(광역 피해·넉백)이 터진다. 이동 동선 자체가 공격이 된다.
 * 발동에는 쿨타임이 있고, 발동하면 궤적을 비운다. 수치는 여기서만 바꾼다.
 */
export interface DeliveryRouteConfig {
  /** 궤적 샘플 간격(논리 px) — 플레이어가 이만큼 움직일 때마다 점을 남긴다 */
  sampleDistPx: number;
  /** 궤적이 남아 있는 시간(초) · 궤적 버퍼 최대 점 수 */
  trailSec: number; maxPoints: number;
  /** 고리 판정: 현재 위치가 이 반경 안으로 들어와야 닫힌 것으로 본다 (논리 px) */
  closureRadiusPx: number;
  /** 고리 후보가 될 점의 최소 나이(초) — 방금 지나온 점으로는 닫히지 않는다 (0.2 현행 유지 확정 · PR #82 결정 기록) */
  minLoopAgeSec: number;
  /** 고리 성립 최소 경로 길이(px) · 최소 면적(px²) — 제자리 왕복·실타래는 걸러진다 */
  minLoopLengthPx: number; minLoopAreaPx: number;
  /** 소인 폭발: 고리 안쪽 적 피해량(공격력 배율 적용) · 넉백 */
  damage: number; knockback: number;
  /** 피해 시간 성장: 경과 1분마다 damage에 더해지는 비율 (중후반 적 체력 대응) */
  damageGrowthPerMin: number;
  /** 결과 토스트를 띄울 최소 적중 수 (첫 안내 이후 — 잦은 0~1체 토스트 방지) */
  toastMinHits: number;
  /** 발동 쿨타임(초) — 이 동안은 다시 닫혀도 터지지 않는다 */
  cooldownSec: number;
  /** 캔버스 렌더: 노선 선 굵기(논리 px)·최대 불투명도·쿨타임 중 불투명도 (렌더 전용) */
  trailWidthPx: number; trailAlpha: number; cooldownTrailAlpha: number;
  /** 폭발 자국의 고리 윤곽이 남는 시간(초) (렌더 전용) */
  burstEffectSec: number;
  /** 폭발 연출: 파티클 수·화면 흔들림(진폭·시간) */
  burstParticleCount: number; burstShakeAmp: number; burstShakeSec: number;
  /** 효과음: 소인 폭발 주파수·수명·게인 */
  burstToneHz: number; burstToneSec: number; burstToneGain: number;
}

/** 본게임 튜닝 상수 — 코드 하드코딩 금지, 전부 engine.json game.tuning */
export interface GameTuningConfig {
  healAmount: number; regenPerLevel: number; minCooldownMultiplier: number;
  initialSpawnDelaySec: number; hitParticleCount: number;
  playerDamageFloorRatio: number;
  playerHitToneHz: number; playerHitToneSec: number; playerHitToneGain: number;
  endRunClearToneHz: number; endRunFailToneHz: number;
  endRunToneSec: number; endRunToneGain: number;
  beamLaserTtlSec: number; beamChainTtlSec: number; knockbackDistanceFactor: number;
  bonusLevelA: number; bonusLevelB: number;
  areaBonusPerBonusLevel: number; spreadBonusPerBonusLevel: number;
  projectileSpreadRad: number; cartSpawnOffsetPx: number;
  beamCritChance: number; trailDpsMultiplier: number;
  /** 연쇄 방문 배열 상한 — 무기 chain + 보너스 2가 이를 넘으면 로드 거부 */
  maxChainTargets: number;
  homingSteerPerSec: number;
  rangedMoveMultiplier: number; rangedProjectileSpeed: number;
  rangedProjectileRadius: number; rangedProjectileTtlSec: number;
  weaponFireGuard: number; weaponTimerDebtClampSec: number;
  zoneTickSec: number; zoneSlowSec: number;
  stampTierMidExp: number; stampTierHighExp: number;
  chestPoolSize: number; chestPickupRadius: number;
  evolutionStampDisplayMs: number; bossSpawnOffsetPx: number;
  /** 보스 넉백 배율 (0=넉백 없음) */
  bossKnockbackMultiplier: number;
  bossSpriteKind: number;
  /** 아트 스프라이트 표시 높이 (논리 px) */
  playerSpriteHeightPx: number; enemySpriteHeightPx: number;
  eliteSpriteHeightPx: number; bossSpriteHeightPx: number;
  bossParcelRainSpreadPx: number; bossParcelRainHeightPx: number;
  bossParcelRainProjectileRadius: number; bossParcelRainProjectileTtlSec: number;
  bossRadialProjectileRadius: number; bossRadialProjectileTtlSec: number;
  bossRadialJitterRad: number; bossSummonOffsetPx: number;
  bossAimedFanCount: number; bossAimedFanStepRad: number;
  bossAimedSpeedMultiplier: number;
  /** PR-A 적 행동: 찢어진 사진 지그재그(수직 속도 비율·주기 Hz) */
  tornPhotoZigzagSpeedRatio: number; tornPhotoZigzagFreqHz: number;
  /** PR-A 적 행동: 잉크 괴물 사망 웅덩이(피해 없음, 플레이어 감속만) */
  inkPuddleRadiusPx: number; inkPuddleTtlSec: number;
  inkPuddleSlowFactor: number; inkPuddleMaxActive: number;
  /** 일반 몹 고유 기믹 6종 */
  /** 봉인 왁스 정령: 왁스 탄 피격 시 플레이어 이동 둔화(지속 초·감속 비율) */
  sealedWaxSlowSec: number; sealedWaxSlowFactor: number;
  /** 만료 우표 유령: 주기적 순간 가속(주기 초·지속 초·속도 배율) */
  expiredStampBurstPeriodSec: number; expiredStampBurstSec: number; expiredStampBurstSpeedMul: number;
  /** 폭주 분류 카트: 접근 시 예고 후 직선 돌진(발동 거리·예고 초·돌진 초·속도 배율·쿨타임 초) */
  runawayCartTriggerDistPx: number; runawayCartTelegraphSec: number; runawayCartDashSec: number;
  runawayCartDashSpeedMul: number; runawayCartCooldownSec: number;
  /** 연체 독촉장: 부채꼴 도장 탄(발 수·간격 rad·탄당 피해 배율·부유 진폭 px·부유 주기 Hz) */
  overdueFanShots: number; overdueFanStepRad: number; overdueShotDamageMul: number;
  overdueWobbleAmpPx: number; overdueWobbleFreqHz: number;
  /** 문서 세단기 괴물: 넉백 저항 배율·사망 시 종이 파편(발 수·피해·속도·반지름·수명 초) */
  shredderKnockbackMul: number; shredderFragmentCount: number; shredderFragmentDamage: number;
  shredderFragmentSpeed: number; shredderFragmentRadius: number; shredderFragmentTtlSec: number;
  /** 깨진 모래시계 정령: 시간 왜곡 가속(주기·지속 초·배율) · 사망 시 주변 정지 파동(반경·감속·지속 초) */
  brokenHourglassPeriodSec: number; brokenHourglassBurstSec: number; brokenHourglassBurstSpeedMul: number;
  brokenHourglassWaveRadiusPx: number; brokenHourglassWaveSlowFactor: number; brokenHourglassWaveSlowSec: number;
  /** PR #114 신규 일반 적 8종(한양 4·서부 4) 고유 기믹 */
  /** 장계 두루마리: 좌우 사인파 흔들림(진행 수직 속도 비율·주기 Hz) */
  janggyeScrollSwayRatio: number; janggyeScrollSwayFreqHz: number;
  /** 먹물 도깨비: 넉백 저항 배율(사망 시 먹물 웅덩이는 inkPuddle* 재사용) */
  meokmulKnockbackMul: number;
  /** 폭주 파발마: 접근 시 예고 후 직선 돌진(발동 거리·예고 초·돌진 초·속도 배율·쿨타임 초) */
  runawayPabalmaTriggerDistPx: number; runawayPabalmaTelegraphSec: number; runawayPabalmaDashSec: number;
  runawayPabalmaDashSpeedMul: number; runawayPabalmaCooldownSec: number;
  /** 봉수 불씨: 붉은 불씨 탄 부채꼴(발 수·간격 rad·탄당 피해 배율·부유 진폭 px·부유 주기 Hz) */
  beaconEmberShots: number; beaconEmberStepRad: number; beaconEmberShotDamageMul: number;
  beaconEmberWobbleAmpPx: number; beaconEmberWobbleFreqHz: number;
  /** 현상수배지: 좌우 사인파 흔들림(진행 수직 속도 비율·주기 Hz) */
  wantedPosterSwayRatio: number; wantedPosterSwayFreqHz: number;
  /** 회전초 우편 뭉치: 주기적 가속 굴러오기(주기 초·지속 초·속도 배율) */
  tumbleMailBurstPeriodSec: number; tumbleMailBurstSec: number; tumbleMailBurstSpeedMul: number;
  /** 가시 선인장 소포: 넉백 저항 배율·사망 시 가시 파편(발 수·피해·속도·반지름·수명 초) */
  cactusParcelKnockbackMul: number; cactusSpineCount: number; cactusSpineDamage: number;
  cactusSpineSpeed: number; cactusSpineRadius: number; cactusSpineTtlSec: number;
  /** 증기 기관차 몹: 접근 시 증기 경고 후 직선 돌진(발동 거리·예고 초·돌진 초·속도 배율·쿨타임 초) */
  steamLocoMobTriggerDistPx: number; steamLocoMobTelegraphSec: number; steamLocoMobDashSec: number;
  steamLocoMobDashSpeedMul: number; steamLocoMobCooldownSec: number;
  /** PR #116 대항해 항구 — 유리병 편지: 해류 드리프트 사인파 흔들림(진행 수직 속도 비율·주기 Hz) */
  bottleMailSwayRatio: number; bottleMailSwayFreqHz: number;
  /** 따개비 소포: 넉백 저항 배율(사망 시 물보라 감속 웅덩이는 inkPuddle* 공용) */
  barnacleKnockbackMul: number;
  /** 나침반 꽃게: 접근 시 옆걸음 경고 후 직선 돌진(발동 거리·예고 초·돌진 초·속도 배율·쿨타임 초) */
  compassCrabTriggerDistPx: number; compassCrabTelegraphSec: number; compassCrabDashSec: number;
  compassCrabDashSpeedMul: number; compassCrabCooldownSec: number;
  /** 항해 신호탄: 놋쇠 포탄 부채꼴(발 수·간격 rad·탄당 피해 배율·부유 진폭 px·부유 주기 Hz) */
  cannonBeaconShots: number; cannonBeaconStepRad: number; cannonBeaconShotDamageMul: number;
  cannonBeaconWobbleAmpPx: number; cannonBeaconWobbleFreqHz: number;
  /** PR #116 미래 궤도 우체국 — 데이터 패킷: 주기적 글리치 가속(주기 초·지속 초·속도 배율) */
  dataPacketBurstPeriodSec: number; dataPacketBurstSec: number; dataPacketBurstSpeedMul: number;
  /** 광고 드론: 비행 사인파 흔들림(진행 수직 속도 비율·주기 Hz)·신호 레이저 피해 배율 */
  spamDroneSwayRatio: number; spamDroneSwayFreqHz: number; spamDroneShotDamageMul: number;
  /** 검역 봇: 넉백 저항 배율·사망 충격파 반경 px·밀쳐내는 거리 px */
  quarantineBotKnockbackMul: number; quarantineShockRadiusPx: number; quarantineShockKnockPx: number;
  /** 시간 균열체: 속도 변조 주기(주기 초·가속 지속 초·가속/감속 배율)·사망 정지 파동(반경 px·둔화 비율·지속 초) */
  chronoGlitchPeriodSec: number; chronoGlitchBurstSec: number;
  chronoGlitchAccelSpeedMul: number; chronoGlitchDecelSpeedMul: number;
  chronoGlitchWaveRadiusPx: number; chronoGlitchWaveSlowFactor: number; chronoGlitchWaveSlowSec: number;
  /** PR-C 보스 페이즈: HP 비율 경계·패턴 간격 배율·부채꼴 2연발 간격 */
  bossPhase1HpRatio: number; bossPhase2HpRatio: number;
  bossPhase1IntervalMul: number; bossPhase2IntervalMul: number;
  bossAimedFanRepeatSec: number;
  /** PR-C 나선 탄막 발사마다 회전 오프셋(rad) */
  bossSpiralStepRad: number;
  /** PR-B spawnDebt 배치당 차감 상한 비율 (0~1) */
  spawnDebtCutMaxRatio: number;
}

/** PR-B 스테이지별 시간대 스폰 이벤트 (수치는 engine.json game.stageEvents) */
export type SpawnEventForm = 'line' | 'sides' | 'cross' | 'ring' | 'cluster';
export interface SpawnEventDef {
  atSec: number; form: SpawnEventForm;
  /** engine.json enemies 인덱스 — 해당 스테이지에 배치된(spawnWeightMul > 0) 적이어야 한다 (Stages.ts 검증) */
  kind: number; count: number; label: string;
  /** 스폰 직후 이동속도 배율 (기습용, 기본 1) */
  speedMul?: number;
}

/**
 * 연속 처치 피버(러시 게이지) — engine.json game.fever.
 * 짧은 시간 안에 적을 몰아 처치하면 게이지가 차고, 가득 차면 10초간
 * 이동 속도·공격 쿨타임·획득 경험치가 강화된다. 수치는 여기서만 바꾼다.
 */
export interface FeverConfig {
  /** 게이지 최대치 — 이 값에 도달하는 순간 피버가 발동한다 */
  maxGauge: number;
  /** 처치 종류별 게이지 충전량 (일반·엘리트·보스) */
  killGain: number; eliteGain: number; bossGain: number;
  /** 마지막 처치 후 감쇠가 시작되기까지의 유예(초) · 감쇠 속도(초당 게이지) */
  decayDelaySec: number; decayPerSec: number;
  /** 피버 지속 시간(초) — 끝나면 게이지가 0으로 초기화된다 */
  durationSec: number;
  /** 발동 중 효과: 이동 속도 배율 가산(+0.2 = +20%) · 무기 쿨타임 배율 · 경험치 배율 */
  speedBonus: number; cooldownMul: number; expMultiplier: number;
  /** 캔버스 플레이어 오라 링 (렌더 전용): 기본 반지름·맥동 폭·선 두께·맥동 주기(Hz) */
  auraRadiusPx: number; auraPulsePx: number; auraWidthPx: number; auraPulseHz: number;
  /** 발동 연출: 화면 흔들림(진폭·시간) · 효과음(주파수·수명·게인) */
  shakeAmp: number; shakeSec: number;
  toneHz: number; toneSec: number; toneGain: number;
}

/**
 * 긴급 회피(대시) — engine.json game.dash.
 * 짧게 튀어나가며 그동안 피해를 받지 않는다. 쿨타임은 발동 순간부터 흐른다.
 * 이동 거리 ≈ player.speed × speedMul(패시브) × speedMul(이 값) × durationSec.
 */
export interface DashConfig {
  /** 재발동까지 기다리는 시간(초) — 발동 순간부터 센다 */
  cooldownSec: number;
  /** 대시 지속 시간(초) — 이 동안 입력 방향 전환이 잠긴다 */
  durationSec: number;
  /** 대시 중 이동 속도 배율 (기본 이동속도 기준) */
  speedMul: number;
  /** 발동 순간부터의 무적 시간(초) — 0이면 무적 없음 */
  invulnSec: number;
  /** 잔상(고스트) 개수 상한(고정 배열 크기) · 잔상이 사라지기까지 걸리는 시간(ms) */
  afterimageCount: number; afterimageMs: number;
  /** 잔상 최대 불투명도 (0~1) */
  afterimageAlpha: number;
  /** 발동 시 발밑 먼지 파티클 개수 */
  burstParticleCount: number;
  /** 발동 연출: 화면 흔들림(진폭·시간) · 효과음(주파수·수명·게인) */
  shakeAmp: number; shakeSec: number;
  toneHz: number; toneSec: number; toneGain: number;
}

/**
 * 레벨업 카드 제외(Banish)·건너뛰기(Skip) — engine.json game.levelUp.
 * 두 횟수 모두 판(run) 단위이며 resetRun()에서 초기화한다. 저장 형식은 바뀌지 않는다
 * (건너뛰기 보상만 기존 기념 우표 저장 경로로 기록된다).
 */
export interface LevelUpConfig {
  /** 판당 카드 제외 횟수 — 0이면 카드별 제외 버튼이 비활성 */
  banishPerRun: number;
  /** 판당 레벨업 건너뛰기 횟수 — 0이면 건너뛰기 버튼이 비활성 */
  skipPerRun: number;
  /** 이미 보유 중인 무기(lv > 0) 카드의 추첨 가중치 배율 (기본 2) */
  ownedWeaponWeight: number;
  /** 건너뛰기 1회당 기념 우표 보상 */
  skipStampReward: number;
  /** 건너뛰기 1회당 체력 회복량 (최대 체력 한도) */
  skipHealAmount: number;
  /** 효과음: 제외(낮은 톤) · 건너뛰기(높은 톤) 주파수·수명·게인 */
  banishToneHz: number; banishToneSec: number; banishToneGain: number;
  skipToneHz: number; skipToneSec: number; skipToneGain: number;
}

/**
 * 맵 파괴 오브젝트 (낡은 우체통 · 방치된 소포) — engine.json game.destructibles.
 * 진행 중에만 일정 간격으로 플레이어 주변에 나타나는 제자리 고정 오브젝트다.
 * 적이 아니므로 처치 수·경험치 우표·피버 게이지·엘리트 상자·일지 처치 수·보스 판정에
 * 포함되지 않는다. 부서지면 종류별 보상(기념 우표·체력)과 확률적 필드 아이템 드롭을 준다.
 */
export interface DestructibleKindDef {
  id: string; name: string;
  /** 최대 HP */ hp: number;
  /** 판정·그리기 반지름 (논리 px) */ radius: number;
  /** 파괴 보상: 기념 우표·체력 회복(최대 한도) */
  rewardStamps: number; rewardHeal: number;
  /** 파괴 시 기존 필드 아이템 1종 드롭 확률 (0~1) */
  fieldDropChance: number;
  /** 종류 선택 가중치 (누적 가중 추첨) */ weight: number;
}

export interface DestructiblesConfig {
  /** 첫 등장 시각(초) · 등장 간격(초) — 진행 중에만 흐른다 */
  firstSpawnSec: number; spawnIntervalSec: number;
  /** 동시 최대 개체 수 (pools.destructibles 이하 정수) */ maxAlive: number;
  /** 플레이어 기준 생성 거리 범위 (논리 px) */
  minDistPx: number; maxDistPx: number;
  /** 기존 오브젝트(파괴물·필드 아이템·상자·배달 우체통)와의 최소 간격 (px) */ minGapPx: number;
  /** 플레이어가 이 거리 이상 멀어지면 풀로 회수 (px) */ despawnDistPx: number;
  /** 파괴 보상으로 한 판에 받을 수 있는 기념 우표 상한 (메타 수입 폭주 방지) */
  rewardStampCapPerRun: number;
  /** 피격 시 깜빡임 지속 시간(초) — 렌더 전용 */ hitFlashSec: number;
  /** 파괴 시 파편 파티클 수 — 렌더 전용 */ destroyParticleCount: number;
  /** 남은 HP 바 (렌더 전용): 폭·높이·윗변 오프셋(px) */
  hpBarWidthPx: number; hpBarHeightPx: number; hpBarOffsetPx: number;
  /** 파괴 효과음 (주파수 Hz·수명 초·게인) */
  destroyToneHz: number; destroyToneSec: number; destroyToneGain: number;
  /** 종류 2종 (mailbox 낡은 우체통 · parcel 방치된 소포) */
  kinds: DestructibleKindDef[];
}

/**
 * 근무지별 환경 기믹 — engine.json game.stageEnv.<stageId>.
 * 세 근무지에 각각 하나의 주기적 기믹을 둔다. 타이머는 진행 중에만 흐르고
 * 일시정지·레벨업/상자 팝업·시간 정지 중에는 멈춘다. 현재 스테이지의 기믹만 동작한다.
 */
export type StageEnvKind = 'closingBell' | 'gust' | 'sandstorm';

interface StageEnvCommon {
  /** 표시 이름 (예: 마감 벨) */
  name: string;
  /** 첫 발동 시각(초) · 발동 주기(초, 발동 시작 간격) · 지속 시간(초) */
  firstAtSec: number; periodSec: number; durationSec: number;
  /** 발동 배너 문구 (돌풍은 방향 화살표를 런타임에 덧붙인다) */
  banner: string;
  /** 발동·종료 효과음 (주파수 Hz·수명 초·게인) */
  startToneHz: number; endToneHz: number; toneSec: number; toneGain: number;
}

/** 본관 「마감 벨」: 8초간 적 이동속도·스폰 간격 배율 + 종소리 파동 연출 */
export interface ClosingBellEnvDef extends StageEnvCommon {
  kind: 'closingBell';
  /** 발동 중 적 이동 속도 배율 */
  enemySpeedMul: number;
  /** 발동 중 스폰 간격 배율 (1 미만이면 더 몰려옴) */
  spawnIntervalMul: number;
  /** 벨 파동 연출: 확산 속도(px/s)·최대 반지름(px)·선 두께(px)·동시 파동 수 */
  pulseSpeedPxPerSec: number; pulseMaxRadiusPx: number; pulseWidthPx: number; pulseCount: number;
}

/** 한양 「돌풍」: 상·하·좌·우 무작위 방향으로 플레이어·투사체 밀림 + 바람 줄무늬 연출 */
export interface GustEnvDef extends StageEnvCommon {
  kind: 'gust';
  /** 바람 방향으로 밀리는 플레이어 이동 속도(px/s) */
  windPlayerPxPerSec: number;
  /** 바람 방향으로 쏠리는 플레이어 투사체 속도(px/s) */
  windProjectilePxPerSec: number;
  /** 바람 줄무늬 연출: 개수·길이(px)·이동 속도(px/s)·투명도·선 두께(px) */
  streakCount: number; streakLengthPx: number; streakSpeedPx: number;
  streakAlpha: number; streakWidthPx: number;
  /** 플레이어 앞 방향 갈매기 표시: 크기(px)·간격(px) */
  arrowSizePx: number; arrowGapPx: number;
}

/** 황야 「모래폭풍」: 적 감속·자석 흡인 반경 확대 + 가장자리 모래 안개 연출 */
export interface SandstormEnvDef extends StageEnvCommon {
  kind: 'sandstorm';
  /** 발동 중 적 이동 속도 배율 */
  enemySpeedMul: number;
  /** 발동 중 자석 우표 흡인 반경 배율 */
  magnetRadiusMul: number;
  /** 모래 안개 연출: 가장자리 깊이(px)·최대 불투명도·모래 알갱이 수·이동 속도(px/s) */
  fogDepthPx: number; fogAlpha: number; speckCount: number; speckSpeedPx: number;
}

export type StageEnvDef = ClosingBellEnvDef | GustEnvDef | SandstormEnvDef;

/**
 * 15분 클리어 후 연장 근무(엔드리스) — engine.json game.overtime.
 * 연장 근무를 시작한 시점부터 stepSec마다 적 HP·이동속도·스폰 간격 배율이
 * 한 단계씩 곱연산으로 오른다. eliteIntervalSec마다 엘리트를 추가로 스폰한다.
 */
export interface OvertimeConfig {
  /** 난이도 배율이 한 단계 오르는 간격(초) — 연장 근무 경과 시간 기준 */
  stepSec: number;
  /** 한 단계당 적 HP 배율 (곱연산 누적, 1 초과) */
  hpMulPerStep: number;
  /** 한 단계당 적 이동속도 배율 (곱연산 누적, 1 초과) */
  speedMulPerStep: number;
  /** 한 단계당 스폰 간격 배율 (곱연산 누적, 0 초과 1 미만) */
  spawnIntervalMulPerStep: number;
  /** 스폰 간격 하한(초) — 단계가 올라가도 이 값 아래로 내려가지 않는다 */
  minSpawnIntervalSec: number;
  /** 추가 엘리트 스폰 간격(초) — 연장 근무 경과 시간 기준 */
  eliteIntervalSec: number;
  /** 한 번에 추가로 스폰하는 엘리트 수 */
  eliteCountPerWave: number;
  /** 연장 근무 선택 모달의 오입력 방지 입력 잠금(ms) */
  choiceLockMs: number;
}

/**
 * 5분 퀵 모드 「특급 배달」 — engine.json game.quickMode.
 * 정규 배달(15분)은 기존 game.* 수치를 그대로 쓰고, 이 블록은 특급 배달에서만
 * 제한 시간·무기 슬롯·시작 무기 레벨·경험치 배율·스폰 곡선·최종 보스·보상 배율을 덮어쓴다.
 */
export interface QuickModeConfig {
  /** 모드 식별자 — 체크포인트 mode 필드·로컬 저장 값으로 쓴다 (예: express) */
  id: string;
  /** 표시 이름 (예: 특급 배달) */
  name: string;
  /** 런 제한 시간(초) — 300초 생존 클리어 */
  runDurationSec: number;
  /** 무기 슬롯 상한 — 패시브 슬롯은 game.passiveSlots 유지 */
  weaponSlots: number;
  /** 시작 무기 레벨 */
  startingWeaponLevel: number;
  /** 경험치 획득 배율 — gainExp 입력에 곱하고 소수 잔량은 이월 */
  expMultiplier: number;
  /** 스폰 곡선(간격·배치·분당 HP 스케일) — 나머지 스폰 수치(엘리트 등)는 game.spawn 유지 */
  spawn: {
    intervalStartSec: number;
    intervalEndSec: number;
    batchStart: number;
    batchEnd: number;
    hpScalePerMinute: number;
  };
  /** 맵별 최종 보스(stageId 일치) 등장 시각(초) — 공통 보스 3:30은 그대로 */
  finalBossSpawnSec: number;
  /** 맵별 최종 보스 HP 배율 — 다른 보스에는 적용하지 않는다 */
  finalBossHpMultiplier: number;
  /** 런 종료 시 획득 기념 우표 배율 (반올림) */
  rewardMultiplier: number;
}

export interface GameConfig {
  runDurationSec: number;
  /** 15분 클리어 후 연장 근무(엔드리스) 모드 */
  overtime: OvertimeConfig;
  /** 5분 퀵 모드 「특급 배달」 — 정규 배달은 기존 수치 그대로 */
  quickMode: QuickModeConfig;
  playerIframeSec: number;
  enemyContactCooldownSec: number;
  baseMagnetRadius: number;
  expBase: number; expPerLevel: number;
  weaponSlots: number; passiveSlots: number;
  weaponMaxLevel: number; passiveMaxLevel: number;
  growthDamage: number[]; growthCooldown: number[];
  spawn: GameSpawnConfig;
  enemies: GameEnemyDef[];
  eliteArtFrames: string[];
  weapons: WeaponDef[];
  passives: PassiveDef[];
  evolutions: EvolutionDef[];
  /** 합체 진화 4종 (무기+무기) — evolutions[] 와 별도 분류 */
  fusions: FusionDef[];
  bosses: BossDef[];
  characters: CharacterDef[];
  /** 캐릭터 id별 액티브 스킬 세트 (일반 스킬 1 + 궁극기 1, 캐릭터 6명 = 12종) */
  characterSkills: Record<string, CharacterSkillSet>;
  meta: MetaConfig;
  tuning: GameTuningConfig;
  /** 필드 드롭 아이템 4종 (대형 자석 우표·회복 소포·황금 모래시계·특급 소인 폭탄) */
  fieldItems: FieldItemsConfig;
  /** 긴급 배달 미션 (돌발 목적지 퀘스트) */
  deliveryMission: DeliveryMissionConfig;
  /** 수취인 지정 소포 + 미배달 편지 조각 */
  addresseeParcel: AddresseeParcelConfig;
  /** 배달 노선 그리기 — 지나온 길이 고리로 닫히면 소인 폭발 */
  deliveryRoute: DeliveryRouteConfig;
  /** 연속 처치 피버 (러시 게이지) */
  fever: FeverConfig;
  /** 긴급 회피(대시) — 쿨타임·무적·잔상 연출 */
  dash: DashConfig;
  /** 레벨업 카드 제외·건너뛰기 (판당 횟수·보상) */
  levelUp: LevelUpConfig;
  /** 맵 파괴 오브젝트 (낡은 우체통·방치된 소포) — 스폰·보상·연출 */
  destructibles: DestructiblesConfig;
  /** 스테이지 id별 스폰 이벤트 (PR-B Minor: Stages.ts 하드코딩에서 이관) */
  stageEvents: Record<string, SpawnEventDef[]>;
  /** 스테이지 id별 환경 기믹 (본관 마감 벨·한양 돌풍·황야 모래폭풍) */
  stageEnv: Record<string, StageEnvDef>;
  debug: { spawnBurst: number; speeds: number[] };
}
