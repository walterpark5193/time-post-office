import engineConfig from './engine.json';
import type { EngineConfig } from './types';
import { STAGE_IDS } from '../game/Stages';

/**
 * src/config/loadConfig.ts
 * engine.json 단일 진입점 + 런타임 필수 키 검사 (Hark Minor).
 * JSON 오타·누락·정책 문자열 오류를 컴파일러가 못 잡으므로 로드 시점에 검증한다.
 */

function fail(path: string, want: string): never {
  throw new Error('[engine.json] ' + path + ' — ' + want + ' 필요');
}

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function num(obj: Record<string, unknown>, key: string, path: string, positive = false): void {
  const v = obj[key];
  if (typeof v !== 'number' || !Number.isFinite(v)) fail(path + '.' + key, '유한한 숫자');
  if (positive && (v as number) <= 0) fail(path + '.' + key, '양수');
}

function str(obj: Record<string, unknown>, key: string, path: string): void {
  if (typeof obj[key] !== 'string' || (obj[key] as string).length === 0) {
    fail(path + '.' + key, '비어 있지 않은 문자열');
  }
}

function section(root: Record<string, unknown>, key: string): Record<string, unknown> {
  const v = root[key];
  if (!isObj(v)) fail(key, '객체');
  return v as Record<string, unknown>;
}

function numArray(obj: Record<string, unknown>, key: string, path: string, len: number): void {
  const v = obj[key];
  if (!Array.isArray(v) || v.length !== len) fail(path + '.' + key, '길이 ' + len + ' 배열');
  for (let i = 0; i < len; i++) {
    if (typeof v[i] !== 'number' || !Number.isFinite(v[i]) || v[i] <= 0) {
      fail(path + '.' + key + '[' + i + ']', '양수');
    }
  }
}

const POLICIES = ['skip', 'recycleOldest'];
const BEHAVIORS = ['bomb', 'homing', 'chain', 'trail', 'radial', 'spread', 'cart', 'slowPulse', 'beam',
  'orbit', 'boomerang', 'mine', 'summon', 'knockback', 'intercept', 'artillery', 'route-link',
  'bounce', 'vortex', 'aura', 'turret', 'slash', 'arc', 'spiral', 'ricochet',
  'tether', 'sweep', 'flame', 'cluster', 'mark', 'wipe', 'pendulum', 'decoy'];
const BOSS_PATTERNS = ['dash', 'parcelRain', 'postmark', 'radial', 'summon', 'aimedFan'];
const SPAWN_EVENT_FORMS = ['line', 'sides', 'cross', 'ring', 'cluster'];
// 배달원 고유 특성 수치 키 (CharacterTrait와 동기화)
const TRAIT_KEYS = ['attack', 'speed', 'haste', 'crit', 'armor', 'magnet', 'vitality'];
const CHARACTER_RULE_KINDS = [
  'specialist', 'dashInk', 'lightLoadout', 'thorns', 'routeMaster', 'overclockFever'
];
// 배달원별 선호 무기 풀(하드 필터 26종 — Wave 6 합체 24종 + 시작 무기 융합 6종 = 융합 30종, 공통 48종 전원 합체 참여)
const PREFERRED_POOL_SIZE = 26;        // 캐릭터당 선호 무기 수
const PREFERRED_MIN_CHARS = 3;         // 비시작 일반 무기당 최소 등장 캐릭터 수
const PREFERRED_MAX_CHARS = 4;         // 비시작 일반 무기당 최대 등장 캐릭터 수
const PREFERRED_FUSIONS_PER_CHAR_MIN = 8;  // 캐릭터당 합체 쌍이 모두 풀에 포함되는 최소 합체 수
const PREFERRED_FUSION_CHARS_MIN = 2;      // 합체 1종당 둘 다 선호하는 최소 캐릭터 수 (시작 무기 융합은 1명)
const FUSION_MAX_PARTICIPANTS = 2;     // 한 무기가 참여할 수 있는 융합 최대 수 (시작 무기 융합 추가로 2개 허용)
const PREFERRED_MAX_SAME_BEHAVIOR = 2; // 캐릭터 풀 안 같은 behavior 최대 종수
const PREFERRED_EVO_PASSIVE_MIN = 10;  // 진화 패시브(시작 무기 포함) 최소 종수
const PREFERRED_EVO_PASSIVE_MAX = 12;  // 진화 패시브(시작 무기 포함) 최대 종수
const PREFERRED_MAX_SAME_PASSIVE = 6;  // 단일 진화 패시브 최대 종수

export function validateEngineConfig(raw: unknown): EngineConfig {
  if (!isObj(raw)) fail('(root)', '객체');
  const root = raw as Record<string, unknown>;

  const loop = section(root, 'loop');
  num(loop, 'fixedHz', 'loop', true); num(loop, 'maxSubSteps', 'loop', true);
  num(loop, 'maxFrameDeltaSec', 'loop', true);

  const viewport = section(root, 'viewport');
  for (const k of ['logicalShortSide', 'maxDprDesktop', 'maxDprMobile', 'maxAtlasScale', 'orientationResizeDelayMs']) {
    num(viewport, k, 'viewport', true);
  }

  const pools = section(root, 'pools');
  for (const k of ['enemies', 'projectiles', 'stamps', 'particles', 'damageNumbers', 'hazardZones', 'fieldItems', 'destructibles']) {
    num(pools, k, 'pools', true);
  }
  const policy = section(pools, 'exhaustionPolicy');
  for (const k of ['enemies', 'projectiles', 'stamps', 'particles', 'damageNumbers', 'hazardZones', 'fieldItems', 'destructibles']) {
    if (!POLICIES.includes(policy[k] as string)) {
      fail('pools.exhaustionPolicy.' + k, "'skip' | 'recycleOldest'");
    }
  }

  for (const k of ['enemies', 'projectiles', 'stamps', 'particles', 'damageNumbers', 'hazardZones', 'fieldItems', 'destructibles']) {
    if (!Number.isInteger(pools[k])) fail('pools.' + k, '정수 (고정 풀 칸 수)');
  }

  const grid = section(root, 'grid');
  num(grid, 'cellSize', 'grid', true); num(grid, 'cellShift', 'grid', true);
  num(grid, 'tableSize', 'grid', true);
  if ((grid.cellSize as number) !== 1 << (grid.cellShift as number)) {
    fail('grid.cellSize', '2^cellShift 와 일치');
  }

  for (const name of ['player', 'enemy', 'projectile', 'particle', 'damageNumber',
    'stamp', 'hazardZone', 'input', 'ui', 'audio', 'bench']) {
    const sec = section(root, name);
    for (const k of Object.keys(sec)) num(sec, k, name);
  }

  const save = section(root, 'save');
  for (const k of ['storageKey', 'backupKey', 'corruptTestStashKey',
    'benchStorageKey', 'benchBackupKey', 'benchCorruptTestStashKey']) {
    str(save, k, 'save');
  }
  if (save.storageKey === save.benchStorageKey) {
    fail('save.benchStorageKey', '본게임 storageKey 와 다른 키');
  }
  num(save, 'currentVersion', 'save', true);
  num(save, 'cardTestRewardStamps', 'save');

  const colors = section(root, 'colors');
  for (const k of ['bgFloor', 'bgTileLine', 'outline', 'player', 'playerBag', 'playerAccent',
    'enemyFlashFill', 'enemyFlashAccent', 'enemyFlashStroke', 'projectile', 'projectileCore',
    'zoneFill', 'zoneInnerFill', 'zoneStroke']) {
    str(colors, k, 'colors');
  }
  for (const k of ['enemies', 'enemyAccents', 'stamps', 'stampInners', 'particles']) {
    if (!Array.isArray(colors[k]) || (colors[k] as unknown[]).length === 0) {
      fail('colors.' + k, '비어 있지 않은 배열');
    }
  }

  const game = section(root, 'game');
  for (const k of ['runDurationSec', 'playerIframeSec', 'enemyContactCooldownSec',
    'baseMagnetRadius', 'expBase', 'expPerLevel', 'weaponSlots', 'passiveSlots',
    'weaponMaxLevel', 'passiveMaxLevel']) {
    num(game, k, 'game', true);
  }
  numArray(game, 'growthDamage', 'game', game.weaponMaxLevel as number);
  numArray(game, 'growthCooldown', 'game', game.weaponMaxLevel as number);

  const spawn = section(game, 'spawn');
  for (const k of Object.keys(spawn)) num(spawn, k, 'game.spawn');

  // 15분 클리어 후 연장 근무(엔드리스) — 난이도 단계 배율·추가 엘리트·모달 잠금 검증
  const overtime = section(game, 'overtime');
  for (const k of ['stepSec', 'hpMulPerStep', 'speedMulPerStep', 'spawnIntervalMulPerStep',
    'minSpawnIntervalSec', 'eliteIntervalSec']) {
    num(overtime, k, 'game.overtime', true);
  }
  for (const k of ['eliteCountPerWave', 'choiceLockMs']) num(overtime, k, 'game.overtime');
  if ((overtime.hpMulPerStep as number) <= 1) fail('game.overtime.hpMulPerStep', '1 초과');
  if ((overtime.speedMulPerStep as number) <= 1) fail('game.overtime.speedMulPerStep', '1 초과');
  const otSpawnMul = overtime.spawnIntervalMulPerStep as number;
  if (otSpawnMul <= 0 || otSpawnMul >= 1) {
    fail('game.overtime.spawnIntervalMulPerStep', '0 초과 1 미만');
  }
  if ((overtime.minSpawnIntervalSec as number) > (spawn.intervalEndSec as number)) {
    fail('game.overtime.minSpawnIntervalSec', 'game.spawn.intervalEndSec 이하');
  }
  const otElites = overtime.eliteCountPerWave as number;
  if (!Number.isInteger(otElites) || otElites < 1 || otElites > 8) {
    fail('game.overtime.eliteCountPerWave', '1 이상 8 이하 정수');
  }
  if ((overtime.choiceLockMs as number) < 0 || (overtime.choiceLockMs as number) > 2000) {
    fail('game.overtime.choiceLockMs', '0 이상 2000 이하');
  }

  // 5분 퀵 모드 「특급 배달」(game.quickMode) — 정규 배달(900초)보다 짧고 모든 수치가 양수여야 한다.
  // 정규 모드 동작·수치는 이 블록과 무관하게 그대로다.
  const quick = section(game, 'quickMode');
  const qp = 'game.quickMode';
  str(quick, 'id', qp); str(quick, 'name', qp);
  for (const k of ['runDurationSec', 'weaponSlots', 'startingWeaponLevel', 'expMultiplier',
    'finalBossSpawnSec', 'finalBossHpMultiplier', 'rewardMultiplier']) {
    num(quick, k, qp, true);
  }
  const qDuration = quick.runDurationSec as number;
  if (qDuration >= (game.runDurationSec as number)) fail(qp + '.runDurationSec', 'game.runDurationSec 미만');
  if ((quick.weaponSlots as number) > (game.weaponSlots as number)) {
    fail(qp + '.weaponSlots', 'game.weaponSlots 이하');
  }
  if ((quick.weaponSlots as number) < 1 || (quick.weaponSlots as number) % 1 !== 0) {
    fail(qp + '.weaponSlots', '1 이상 정수');
  }
  if ((quick.startingWeaponLevel as number) > (game.weaponMaxLevel as number)) {
    fail(qp + '.startingWeaponLevel', 'game.weaponMaxLevel 이하');
  }
  if ((quick.startingWeaponLevel as number) % 1 !== 0) fail(qp + '.startingWeaponLevel', '정수');
  if ((quick.expMultiplier as number) < 1) fail(qp + '.expMultiplier', '1 이상');
  if ((quick.finalBossSpawnSec as number) >= qDuration) {
    fail(qp + '.finalBossSpawnSec', 'runDurationSec 미만 (생존 클리어 전에 등장)');
  }
  if ((quick.finalBossHpMultiplier as number) > 1) fail(qp + '.finalBossHpMultiplier', '1 이하');
  if ((quick.rewardMultiplier as number) > 1) fail(qp + '.rewardMultiplier', '1 이하');
  const qspawn = section(quick, 'spawn');
  for (const k of ['intervalStartSec', 'intervalEndSec', 'batchStart', 'batchEnd', 'hpScalePerMinute']) {
    num(qspawn, k, qp + '.spawn', true);
  }
  if ((qspawn.intervalEndSec as number) > (qspawn.intervalStartSec as number)) {
    fail(qp + '.spawn.intervalEndSec', 'intervalStartSec 이하 (후반으로 갈수록 빨라진다)');
  }
  if ((qspawn.batchEnd as number) < (qspawn.batchStart as number)) {
    fail(qp + '.spawn.batchEnd', 'batchStart 이상 (후반으로 갈수록 많아진다)');
  }

  const enemies = game.enemies;
  if (!Array.isArray(enemies) || enemies.length === 0) fail('game.enemies', '비어 있지 않은 배열');
  const enemyIds = new Set<string>();
  enemies.forEach((e, i) => {
    if (!isObj(e)) fail('game.enemies[' + i + ']', '객체');
    const o = e as Record<string, unknown>;
    str(o, 'id', 'game.enemies[' + i + ']'); str(o, 'name', 'game.enemies[' + i + ']');
    str(o, 'artFrame', 'game.enemies[' + i + ']');
    if (enemyIds.has(o.id as string)) fail('game.enemies[' + i + '].id', '중복 없는 id');
    enemyIds.add(o.id as string);
    for (const k of ['hp', 'speed', 'damage', 'exp', 'radius']) num(o, k, 'game.enemies[' + i + ']', true);
    for (const k of ['unlockSec', 'rangedRange', 'rangedCooldownSec']) num(o, k, 'game.enemies[' + i + ']');
    num(o, 'spawnWeight', 'game.enemies[' + i + ']', true);
  });
  // 아트 로드 전 플레이스홀더가 적 종류 index로 colors.enemies/enemyAccents를 참조한다
  for (const k of ['enemies', 'enemyAccents']) {
    if ((colors[k] as unknown[]).length < enemies.length) {
      fail('colors.' + k, 'game.enemies 수 이상');
    }
  }

  const eliteArtFrames = game.eliteArtFrames;
  if (!Array.isArray(eliteArtFrames) || eliteArtFrames.length !== 2 ||
    eliteArtFrames.some((f) => typeof f !== 'string' || f.length === 0)) {
    fail('game.eliteArtFrames', '비어 있지 않은 문자열 2개 배열');
  }

  const weapons = game.weapons;
  if (!Array.isArray(weapons) || weapons.length < 2) fail('game.weapons', '시작 무기 + 공통 무기 배열');
  const weaponIds = new Set<string>();
  weapons.forEach((w, i) => {
    if (!isObj(w)) fail('game.weapons[' + i + ']', '객체');
    const o = w as Record<string, unknown>;
    str(o, 'id', 'game.weapons[' + i + ']'); str(o, 'name', 'game.weapons[' + i + ']');
    str(o, 'role', 'game.weapons[' + i + ']');
    if (!BEHAVIORS.includes(o.behavior as string)) {
      fail('game.weapons[' + i + '].behavior', BEHAVIORS.join(' | '));
    }
    if (weaponIds.has(o.id as string)) fail('game.weapons[' + i + '].id', '중복 없는 id');
    weaponIds.add(o.id as string);
    if (typeof o.startOnly !== 'boolean') fail('game.weapons[' + i + '].startOnly', 'boolean');
    num(o, 'damage', 'game.weapons[' + i + ']', true);
    num(o, 'cooldownSec', 'game.weapons[' + i + ']', true);
    for (const k of ['projectileSpeed', 'radius', 'blastRadius', 'count', 'pierce',
      'chain', 'ttlSec', 'slowFactor', 'slowSec', 'knockback', 'range']) {
      num(o, k, 'game.weapons[' + i + ']');
    }
    // 무기 확장 2차 변형 옵션(선택 필드) — 있으면 양수·유한한 숫자인지 검증
    for (const k of ['hits', 'zoneSec', 'pinSec', 'fanHalfAngleRad', 'passes']) {
      if (o[k] !== undefined) num(o, k, 'game.weapons[' + i + ']', true);
    }
    if (o.hitIntervalSec !== undefined) num(o, 'hitIntervalSec', 'game.weapons[' + i + ']');
    // 합체 진화 4종(무기+무기) — 합체 전용 무기 플래그·연쇄 감쇠 배율 검증
    if (o.fusionOnly !== undefined && typeof o.fusionOnly !== 'boolean') {
      fail('game.weapons[' + i + '].fusionOnly', 'boolean');
    }
    if (o.chainFalloff !== undefined) {
      num(o, 'chainFalloff', 'game.weapons[' + i + ']', true);
      if ((o.chainFalloff as number) > 1) fail('game.weapons[' + i + '].chainFalloff', '1 이하');
    }
  });

  const passives = game.passives;
  if (!Array.isArray(passives) || passives.length === 0) fail('game.passives', '비어 있지 않은 배열');
  const passiveIds = new Set<string>();
  passives.forEach((p, i) => {
    if (!isObj(p)) fail('game.passives[' + i + ']', '객체');
    const o = p as Record<string, unknown>;
    str(o, 'id', 'game.passives[' + i + ']'); str(o, 'name', 'game.passives[' + i + ']');
    str(o, 'desc', 'game.passives[' + i + ']');
    if (passiveIds.has(o.id as string)) fail('game.passives[' + i + '].id', '중복 없는 id');
    passiveIds.add(o.id as string);
    num(o, 'perLevel', 'game.passives[' + i + ']', true);
  });

  const tuning = section(game, 'tuning');
  for (const k of Object.keys(tuning)) num(tuning, k, 'game.tuning');
  for (const k of ['healAmount', 'maxChainTargets', 'weaponFireGuard', 'bonusLevelA', 'bonusLevelB',
    'bossSpawnOffsetPx', 'bossParcelRainSpreadPx', 'bossParcelRainHeightPx',
    'bossParcelRainProjectileRadius', 'bossParcelRainProjectileTtlSec',
    'bossRadialProjectileRadius', 'bossRadialProjectileTtlSec', 'bossSummonOffsetPx',
    'bossAimedFanCount', 'bossAimedSpeedMultiplier',
    'playerSpriteHeightPx', 'enemySpriteHeightPx',
    'eliteSpriteHeightPx', 'bossSpriteHeightPx']) {
    num(tuning, k, 'game.tuning', true);
  }
  // 보스 넉백 배율: 0 허용, 음수 금지
  num(tuning, 'bossKnockbackMultiplier', 'game.tuning');
  if ((tuning.bossKnockbackMultiplier as number) < 0) {
    fail('game.tuning.bossKnockbackMultiplier', '0 이상');
  }
  if ((tuning.playerDamageFloorRatio as number) < 0 ||
      (tuning.playerDamageFloorRatio as number) > 1) {
    fail('game.tuning.playerDamageFloorRatio', '0 이상 1 이하 (방어력 적용 뒤 최소 피해 비율)');
  }
  if ((tuning.spawnDebtCutMaxRatio as number) <= 0 ||
      (tuning.spawnDebtCutMaxRatio as number) > 1) {
    fail('game.tuning.spawnDebtCutMaxRatio', '0 초과 1 이하');
  }
  // 일반 몹 고유 기믹 6종: 0 이하인 지속시간·주기·배율을 거부한다
  for (const k of ['sealedWaxSlowSec', 'sealedWaxSlowFactor',
    'expiredStampBurstPeriodSec', 'expiredStampBurstSec', 'expiredStampBurstSpeedMul',
    'runawayCartTriggerDistPx', 'runawayCartTelegraphSec', 'runawayCartDashSec',
    'runawayCartDashSpeedMul', 'runawayCartCooldownSec',
    'overdueFanShots', 'overdueFanStepRad', 'overdueShotDamageMul',
    'overdueWobbleAmpPx', 'overdueWobbleFreqHz',
    'shredderKnockbackMul', 'shredderFragmentCount', 'shredderFragmentDamage',
    'shredderFragmentSpeed', 'shredderFragmentRadius', 'shredderFragmentTtlSec',
    'brokenHourglassPeriodSec', 'brokenHourglassBurstSec', 'brokenHourglassBurstSpeedMul',
    'brokenHourglassWaveRadiusPx', 'brokenHourglassWaveSlowFactor', 'brokenHourglassWaveSlowSec']) {
    if ((tuning[k] as number) <= 0) fail('game.tuning.' + k, '0 초과 (양수)');
  }
  for (const k of ['sealedWaxSlowFactor', 'shredderKnockbackMul', 'brokenHourglassWaveSlowFactor']) {
    if ((tuning[k] as number) > 1) fail('game.tuning.' + k, '0 초과 1 이하');
  }
  if (!Number.isInteger(tuning.overdueFanShots) || (tuning.overdueFanShots as number) < 1) {
    fail('game.tuning.overdueFanShots', '1 이상 정수');
  }
  if (!Number.isInteger(tuning.shredderFragmentCount) || (tuning.shredderFragmentCount as number) < 1) {
    fail('game.tuning.shredderFragmentCount', '1 이상 정수');
  }
  // PR #114 신규 일반 적 8종(한양 4·서부 4) 고유 기믹: 0 이하인 주기·배율을 거부한다
  for (const k of ['janggyeScrollSwayRatio', 'janggyeScrollSwayFreqHz',
    'meokmulKnockbackMul',
    'runawayPabalmaTriggerDistPx', 'runawayPabalmaTelegraphSec', 'runawayPabalmaDashSec',
    'runawayPabalmaDashSpeedMul', 'runawayPabalmaCooldownSec',
    'beaconEmberShots', 'beaconEmberStepRad', 'beaconEmberShotDamageMul',
    'beaconEmberWobbleAmpPx', 'beaconEmberWobbleFreqHz',
    'wantedPosterSwayRatio', 'wantedPosterSwayFreqHz',
    'tumbleMailBurstPeriodSec', 'tumbleMailBurstSec', 'tumbleMailBurstSpeedMul',
    'cactusParcelKnockbackMul', 'cactusSpineCount', 'cactusSpineDamage',
    'cactusSpineSpeed', 'cactusSpineRadius', 'cactusSpineTtlSec',
    'steamLocoMobTriggerDistPx', 'steamLocoMobTelegraphSec', 'steamLocoMobDashSec',
    'steamLocoMobDashSpeedMul', 'steamLocoMobCooldownSec']) {
    if ((tuning[k] as number) <= 0) fail('game.tuning.' + k, '0 초과 (양수)');
  }
  for (const k of ['meokmulKnockbackMul', 'beaconEmberShotDamageMul', 'cactusParcelKnockbackMul']) {
    if ((tuning[k] as number) > 1) fail('game.tuning.' + k, '0 초과 1 이하');
  }
  for (const k of ['beaconEmberShots', 'cactusSpineCount']) {
    if (!Number.isInteger(tuning[k]) || (tuning[k] as number) < 1) {
      fail('game.tuning.' + k, '1 이상 정수');
    }
  }

  // PR #116 신규 일반 적 8종(대항해 항구 4·미래 궤도 우체국 4) 고유 기믹: 0 이하인 주기·배율을 거부한다
  for (const k of ['bottleMailSwayRatio', 'bottleMailSwayFreqHz', 'barnacleKnockbackMul',
    'compassCrabTriggerDistPx', 'compassCrabTelegraphSec', 'compassCrabDashSec',
    'compassCrabDashSpeedMul', 'compassCrabCooldownSec',
    'cannonBeaconShots', 'cannonBeaconStepRad', 'cannonBeaconShotDamageMul',
    'cannonBeaconWobbleAmpPx', 'cannonBeaconWobbleFreqHz',
    'dataPacketBurstPeriodSec', 'dataPacketBurstSec', 'dataPacketBurstSpeedMul',
    'spamDroneSwayRatio', 'spamDroneSwayFreqHz', 'spamDroneShotDamageMul',
    'quarantineBotKnockbackMul', 'quarantineShockRadiusPx', 'quarantineShockKnockPx',
    'chronoGlitchPeriodSec', 'chronoGlitchBurstSec', 'chronoGlitchAccelSpeedMul',
    'chronoGlitchDecelSpeedMul', 'chronoGlitchWaveRadiusPx',
    'chronoGlitchWaveSlowFactor', 'chronoGlitchWaveSlowSec']) {
    if ((tuning[k] as number) <= 0) fail('game.tuning.' + k, '0 초과 (양수)');
  }
  for (const k of ['bottleMailSwayRatio', 'barnacleKnockbackMul', 'cannonBeaconShotDamageMul',
    'spamDroneSwayRatio', 'spamDroneShotDamageMul', 'quarantineBotKnockbackMul',
    'chronoGlitchWaveSlowFactor']) {
    if ((tuning[k] as number) > 1) fail('game.tuning.' + k, '0 초과 1 이하');
  }
  if (!Number.isInteger(tuning.cannonBeaconShots) || (tuning.cannonBeaconShots as number) < 1) {
    fail('game.tuning.cannonBeaconShots', '1 이상 정수');
  }
  // 스테이지 스폰 이벤트 (PR-B Minor 이관분)
  const stageEvents = section(game, 'stageEvents');
  for (const stageId of Object.keys(stageEvents)) {
    if (!STAGE_IDS.includes(stageId)) {
      fail('game.stageEvents.' + stageId, 'STAGES id 중 하나 (' + STAGE_IDS.join('/') + ')');
    }
  }
  for (const stageId of STAGE_IDS) {
    if (!(stageId in stageEvents)) fail('game.stageEvents.' + stageId, '스테이지별 이벤트 배열');
  }
  for (const [stageId, list] of Object.entries(stageEvents)) {
    if (!Array.isArray(list)) fail('game.stageEvents.' + stageId, '배열');
    list.forEach((ev, i) => {
      const p = 'game.stageEvents.' + stageId + '[' + i + ']';
      if (!isObj(ev)) fail(p, '객체');
      const o = ev as Record<string, unknown>;
      num(o, 'atSec', p, true); num(o, 'kind', p); num(o, 'count', p, true);
      if (!Number.isInteger(o.kind) || (o.kind as number) < 0 ||
          (o.kind as number) >= enemies.length) {
        fail(p + '.kind', '0 이상 ' + enemies.length + ' 미만 정수 (enemies 인덱스)');
      }
      str(o, 'label', p);
      if (!SPAWN_EVENT_FORMS.includes(o.form as string)) fail(p + '.form', '이벤트 형태');
      if (o.speedMul !== undefined) num(o, 'speedMul', p, true);
    });
  }
  if (!Number.isInteger(tuning.bossAimedFanCount) ||
      (tuning.bossAimedFanCount as number) % 2 === 0) {
    fail('game.tuning.bossAimedFanCount', '양의 홀수 정수');
  }
  // 스테이지별 환경 기믹 (game.stageEnv) — 주기·지속·종류별 효과·연출 수치 검증
  const stageEnv = section(game, 'stageEnv');
  const ENV_KINDS = ['closingBell', 'gust', 'sandstorm'];
  for (const stageId of Object.keys(stageEnv)) {
    if (!STAGE_IDS.includes(stageId)) {
      fail('game.stageEnv.' + stageId, 'STAGES id 중 하나 (' + STAGE_IDS.join('/') + ')');
    }
  }
  for (const stageId of STAGE_IDS) {
    if (!(stageId in stageEnv)) fail('game.stageEnv.' + stageId, '스테이지별 환경 기믹');
  }
  for (const [stageId, env] of Object.entries(stageEnv)) {
    const p = 'game.stageEnv.' + stageId;
    if (!isObj(env)) fail(p, '객체');
    const o = env as Record<string, unknown>;
    if (!ENV_KINDS.includes(o.kind as string)) fail(p + '.kind', ENV_KINDS.join(' | '));
    str(o, 'name', p); str(o, 'banner', p);
    num(o, 'firstAtSec', p, true); num(o, 'periodSec', p, true); num(o, 'durationSec', p, true);
    num(o, 'startToneHz', p, true); num(o, 'endToneHz', p, true);
    num(o, 'toneSec', p, true); num(o, 'toneGain', p, true);
    if ((o.durationSec as number) >= (o.periodSec as number)) {
      fail(p + '.durationSec', 'periodSec 미만 (발동이 겹치지 않도록)');
    }
    if (o.kind === 'closingBell') {
      num(o, 'enemySpeedMul', p, true); num(o, 'spawnIntervalMul', p, true);
      num(o, 'pulseSpeedPxPerSec', p, true); num(o, 'pulseMaxRadiusPx', p, true);
      num(o, 'pulseWidthPx', p, true); num(o, 'pulseCount', p);
      const pc = o.pulseCount as number;
      if (!Number.isInteger(pc) || pc < 1 || pc > 8) fail(p + '.pulseCount', '1 이상 8 이하 정수');
    } else if (o.kind === 'gust') {
      num(o, 'windPlayerPxPerSec', p, true); num(o, 'windProjectilePxPerSec', p, true);
      for (const k of ['streakCount', 'streakLengthPx', 'streakSpeedPx', 'streakAlpha',
        'streakWidthPx', 'arrowSizePx', 'arrowGapPx']) num(o, k, p);
      const sc = o.streakCount as number;
      if (!Number.isInteger(sc) || sc < 0 || sc > 64) fail(p + '.streakCount', '0 이상 64 이하 정수');
      for (const k of ['streakLengthPx', 'streakSpeedPx', 'streakWidthPx', 'arrowSizePx', 'arrowGapPx']) {
        if ((o[k] as number) <= 0) fail(p + '.' + k, '양수');
      }
      if ((o.streakAlpha as number) < 0 || (o.streakAlpha as number) > 1) {
        fail(p + '.streakAlpha', '0 이상 1 이하');
      }
    } else {
      num(o, 'enemySpeedMul', p, true); num(o, 'magnetRadiusMul', p, true);
      num(o, 'fogDepthPx', p, true); num(o, 'fogAlpha', p, true);
      num(o, 'speckCount', p); num(o, 'speckSpeedPx', p);
      if ((o.magnetRadiusMul as number) < 1) fail(p + '.magnetRadiusMul', '1 이상');
      if ((o.fogAlpha as number) < 0 || (o.fogAlpha as number) > 1) fail(p + '.fogAlpha', '0 이상 1 이하');
      const spc = o.speckCount as number;
      if (!Number.isInteger(spc) || spc < 0 || spc > 80) fail(p + '.speckCount', '0 이상 80 이하 정수');
      if ((o.speckSpeedPx as number) < 0) fail(p + '.speckSpeedPx', '0 이상');
    }
  }
  // 연쇄 방문 배열 상한: 무기 chain + 레벨 보너스 최대 2가 상한을 넘으면 거부
  weapons.forEach((w, i) => {
    const o = w as Record<string, unknown>;
    if ((o.chain as number) + 2 > (tuning.maxChainTargets as number)) {
      fail('game.weapons[' + i + '].chain', 'maxChainTargets - 2 이하');
    }
  });

  // 2단계: 진화/보스/캐릭터/메타 — 참조 id 무결성까지 검증
  const evolutions = game.evolutions;
  if (!Array.isArray(evolutions) || evolutions.length === 0) fail('game.evolutions', '비어 있지 않은 배열');
  const evoWeapons = new Set<string>();
  evolutions.forEach((e, i) => {
    if (!isObj(e)) fail('game.evolutions[' + i + ']', '객체');
    const o = e as Record<string, unknown>;
    str(o, 'weaponId', 'game.evolutions[' + i + ']');
    str(o, 'passiveId', 'game.evolutions[' + i + ']');
    str(o, 'name', 'game.evolutions[' + i + ']');
    str(o, 'stampText', 'game.evolutions[' + i + ']');
    if (!weaponIds.has(o.weaponId as string)) fail('game.evolutions[' + i + '].weaponId', '존재하는 무기 id');
    if ((weapons.find((w) => isObj(w) && w.id === o.weaponId) as Record<string, unknown>).fusionOnly === true) {
      fail('game.evolutions[' + i + '].weaponId', '융합 전용 무기는 추가 승급 불가');
    }
    if (!passiveIds.has(o.passiveId as string)) fail('game.evolutions[' + i + '].passiveId', '존재하는 패시브 id');
    if (evoWeapons.has(o.weaponId as string)) fail('game.evolutions[' + i + '].weaponId', '무기당 승급 1종');
    evoWeapons.add(o.weaponId as string);
    for (const k of ['damageMul', 'cooldownMul', 'areaMul']) num(o, k, 'game.evolutions[' + i + ']', true);
    for (const k of ['countBonus', 'pierceBonus', 'chainBonus']) {
      num(o, k, 'game.evolutions[' + i + ']');
      if (!Number.isInteger(o[k]) || (o[k] as number) < 0) {
        fail('game.evolutions[' + i + '].' + k, '0 이상 정수');
      }
    }
    // 연쇄 상한: 무기 chain + 레벨 보너스 최대 2 + 진화 chainBonus가
    // 방문 배열 상한(maxChainTargets)을 넘으면 거부
    const weapon = weapons.find((w) => isObj(w) && w.id === o.weaponId) as Record<string, unknown>;
    if ((weapon.chain as number) + 2 + (o.chainBonus as number) >
        (tuning.maxChainTargets as number)) {
      fail('game.evolutions[' + i + '].chainBonus',
        '무기 chain + 2 + chainBonus <= maxChainTargets');
    }
  });

  // 합체 진화 30종 (game.fusions) — 무기 쌍 → 합체 무기. 진화와 별도 분류
  // 한 무기는 최대 2개 융합의 재료가 될 수 있다 (시작 무기 융합 6종이 기존 공통 무기와 짝을 이루는 구조).
  // 같은 무기 쌍의 융합은 중복될 수 없다.
  const fusions = game.fusions;
  if (!Array.isArray(fusions) || fusions.length === 0) fail('game.fusions', '비어 있지 않은 배열');
  const fusionWeaponIds = new Set<string>();
  const fusionPairUsed = new Set<string>();
  const fusionUseCount = new Map<string, number>();
  fusions.forEach((f, i) => {
    const p = 'game.fusions[' + i + ']';
    if (!isObj(f)) fail(p, '객체');
    const o = f as Record<string, unknown>;
    for (const k of ['weaponId', 'weaponA', 'weaponB', 'name', 'stampText', 'desc']) str(o, k, p);
    const wid = o.weaponId as string;
    const wa = o.weaponA as string;
    const wb = o.weaponB as string;
    if (!weaponIds.has(wid)) fail(p + '.weaponId', '존재하는 무기 id');
    if (fusionWeaponIds.has(wid)) fail(p + '.weaponId', '융합 무기당 정의 1종');
    fusionWeaponIds.add(wid);
    const defW = weapons.find((w) => isObj(w) && w.id === wid) as Record<string, unknown>;
    if (defW.fusionOnly !== true) fail(p + '.weaponId', 'fusionOnly 무기 id');
    if (wa === wb) fail(p + '.weaponB', 'weaponA 와 다른 무기 id');
    const pairKey = [wa, wb].sort().join('+');
    if (fusionPairUsed.has(pairKey)) fail(p, '같은 무기 쌍의 융합 중복');
    fusionPairUsed.add(pairKey);
    for (const [key, val] of [['weaponA', wa], ['weaponB', wb]] as [string, string][]) {
      if (!weaponIds.has(val)) fail(p + '.' + key, '존재하는 무기 id');
      const src = weapons.find((w) => isObj(w) && w.id === val) as Record<string, unknown>;
      if (src.fusionOnly === true) fail(p + '.' + key, '일반 무기 id (융합 무기는 재료가 될 수 없다)');
      const use = (fusionUseCount.get(val) ?? 0) + 1;
      if (use > FUSION_MAX_PARTICIPANTS) {
        fail(p + '.' + key, '다른 융합과 합쳐 한 무기당 융합 참여 최대 ' + FUSION_MAX_PARTICIPANTS + '개 (현재 ' + use + '개)');
      }
      fusionUseCount.set(val, use);
    }
    const srcA = weapons.find((w) => isObj(w) && w.id === wa) as Record<string, unknown>;
    if (defW.behavior !== srcA.behavior) fail(p + '.weaponId', 'weaponA 의 behavior 재사용');
    for (const k of ['damageMul', 'cooldownMul', 'areaMul']) num(o, k, p, true);
    for (const k of ['countBonus', 'pierceBonus', 'chainBonus']) {
      num(o, k, p);
      if (!Number.isInteger(o[k]) || (o[k] as number) < 0) fail(p + '.' + k, '0 이상 정수');
    }
    if (o.orbitInterceptCooldownSec !== undefined) num(o, 'orbitInterceptCooldownSec', p, true);
    if (o.summonRouteBonus !== undefined) {
      num(o, 'summonRouteBonus', p);
      if ((o.summonRouteBonus as number) < 0 || (o.summonRouteBonus as number) > 5) {
        fail(p + '.summonRouteBonus', '0 이상 5 이하');
      }
    }
    // 연쇄 상한: 합체 무기 chain + 레벨 보너스 2 + chainBonus <= maxChainTargets
    if ((defW.chain as number) + 2 + (o.chainBonus as number) > (tuning.maxChainTargets as number)) {
      fail(p + '.chainBonus', '융합 무기 chain + 2 + chainBonus <= maxChainTargets');
    }
  });
  // fusionOnly 무기는 반드시 합체 정의 1종에 연결돼야 한다 (누락된 합체 전용 무기 금지)
  weapons.forEach((w, i) => {
    const o = w as Record<string, unknown>;
    if (o.fusionOnly === true && !fusionWeaponIds.has(o.id as string)) {
      fail('game.weapons[' + i + '].fusionOnly', 'game.fusions[].weaponId 와 연결된 융합 무기');
    }
  });

  const bosses = game.bosses;
  if (!Array.isArray(bosses) || bosses.length === 0) fail('game.bosses', '비어 있지 않은 배열');
  const bossIds = new Set<string>();
  // 맵별 최종 보스 등장 시각(13:00) — stageId 가 있는 보스는 이 시각의 맵 전용 최종 보스다
  const FINAL_BOSS_SPAWN_SEC = 780;
  const bossesByStage = new Map<string, number[]>();
  for (const sid of STAGE_IDS) bossesByStage.set(sid, []);
  let prevBossSpawnSec = -1;
  bosses.forEach((b, i) => {
    if (!isObj(b)) fail('game.bosses[' + i + ']', '객체');
    const o = b as Record<string, unknown>;
    str(o, 'id', 'game.bosses[' + i + ']'); str(o, 'name', 'game.bosses[' + i + ']');
    str(o, 'artFrame', 'game.bosses[' + i + ']');
    // stageId 는 선택 필드 — 있으면 STAGES id 중 하나여야 하고 그 맵 전용 13:00 최종 보스
    if (o.stageId !== undefined) {
      if (typeof o.stageId !== 'string' || !STAGE_IDS.includes(o.stageId)) {
        fail('game.bosses[' + i + '].stageId', 'STAGES id 중 하나 (' + STAGE_IDS.join('/') + ')');
      }
    }
    if (bossIds.has(o.id as string)) fail('game.bosses[' + i + '].id', '중복 없는 id');
    bossIds.add(o.id as string);
    if (o.summonToast !== undefined) str(o, 'summonToast', 'game.bosses[' + i + ']');
    for (const k of ['spawnSec', 'hp', 'speed', 'damage', 'radius', 'exp', 'patternIntervalSec']) {
      num(o, k, 'game.bosses[' + i + ']', true);
    }
    for (const k of ['dashSpeed', 'dashSec', 'telegraphSec', 'postmarkTelegraphSec', 'projectileCount', 'projectileSpeed',
      'projectileDamage', 'aoeRadius', 'aoeDamage', 'summonCount']) {
      num(o, k, 'game.bosses[' + i + ']');
    }
    if (!Array.isArray(o.pattern) || o.pattern.length === 0) {
      fail('game.bosses[' + i + '].pattern', '비어 있지 않은 배열');
    }
    (o.pattern as unknown[]).forEach((p, j) => {
      if (!BOSS_PATTERNS.includes(p as string)) {
        fail('game.bosses[' + i + '].pattern[' + j + ']', BOSS_PATTERNS.join(' | '));
      }
    });
    // 소인 찍기(postmark) 패턴 보스는 전용 예고 시간이 0보다 큰 유한한 숫자여야 한다 (PR #78 Minor 1)
    // — pattern 에 postmark 가 없으면 값이 없거나 0이어도 통과(forgetting_librarian 0).
    if ((o.pattern as unknown[]).includes('postmark')) {
      const pt = o.postmarkTelegraphSec;
      if (typeof pt !== 'number' || !Number.isFinite(pt) || pt <= 0) {
        fail('game.bosses[' + i + '].postmarkTelegraphSec', 'postmark 패턴 보스는 0보다 큰 유한한 숫자');
      }
    }
    // 배열 순서 = 등장 순서 — 같은 시각의 맵 전용 최종 보스(13:00) 5종이 나란히 올 수 있어 비감소로 본다.
    // 같은 맵 안에서는 아래에서 엄격히 증가하는지 따로 확인한다.
    const spawnSec = o.spawnSec as number;
    if (spawnSec < prevBossSpawnSec) {
      fail('game.bosses[' + i + '].spawnSec', '배열 순서대로 비감소 (등장 순서)');
    }
    prevBossSpawnSec = spawnSec;
    if (o.stageId === undefined) {
      // 공통 보스(3:30·7:00·10:00)는 13:00 최종 보스가 될 수 없다 — 맵마다 13:00 최종 보스는 정확히 1종
      if (spawnSec === FINAL_BOSS_SPAWN_SEC) {
        fail('game.bosses[' + i + '].stageId', '13:00 최종 보스는 맵 전용(stageId)이어야 함');
      }
    } else {
      if (spawnSec !== FINAL_BOSS_SPAWN_SEC) {
        fail('game.bosses[' + i + '].spawnSec', '맵 전용 최종 보스는 ' + FINAL_BOSS_SPAWN_SEC + ' (13:00)');
      }
      (bossesByStage.get(o.stageId as string) as number[]).push(i);
    }
  });
  // 맵마다 13:00 최종 보스(stageId 전용 보스)가 정확히 1종 · 같은 맵 안의 보스 등장 순서는 엄격히 증가
  for (const sid of STAGE_IDS) {
    const own = bossesByStage.get(sid) as number[];
    if (own.length !== 1) {
      fail('game.bosses', '스테이지 ' + sid + ' 전용 13:00 최종 보스가 정확히 1종이어야 함 (현재 ' + own.length + '종)');
    }
    let prevStageSpawn = -1;
    for (let i = 0; i < bosses.length; i++) {
      const o = bosses[i] as Record<string, unknown>;
      if (o.stageId !== undefined && o.stageId !== sid) continue;
      const spawnSec = o.spawnSec as number;
      if (spawnSec <= prevStageSpawn) {
        fail('game.bosses[' + i + '].spawnSec', '스테이지 ' + sid + ' 안에서 배열 순서대로 엄격히 증가 (등장 순서)');
      }
      prevStageSpawn = spawnSec;
    }
  }

  const characters = game.characters;
  if (!Array.isArray(characters) || characters.length === 0) fail('game.characters', '비어 있지 않은 배열');
  const charIds = new Set<string>();
  characters.forEach((c, i) => {
    if (!isObj(c)) fail('game.characters[' + i + ']', '객체');
    const o = c as Record<string, unknown>;
    str(o, 'id', 'game.characters[' + i + ']'); str(o, 'name', 'game.characters[' + i + ']');
    str(o, 'era', 'game.characters[' + i + ']'); str(o, 'desc', 'game.characters[' + i + ']');
    str(o, 'artFrame', 'game.characters[' + i + ']');
    str(o, 'passiveLabel', 'game.characters[' + i + ']');
    const traitPath = 'game.characters[' + i + '].trait';
    if (!isObj(o.trait)) fail(traitPath, '객체');
    const trait = o.trait as Record<string, unknown>;
    const traitKeys = Object.keys(trait);
    if (traitKeys.length === 0) fail(traitPath, '하나 이상의 특성 수치');
    for (const k of traitKeys) {
      const p = traitPath + '.' + k;
      if (!TRAIT_KEYS.includes(k)) fail(p, TRAIT_KEYS.join(' | ') + ' 중 하나');
      const v = trait[k];
      if (typeof v !== 'number' || !Number.isFinite(v)) fail(p, '유한한 숫자');
      if ((v as number) < 0) fail(p, '0 이상');
      if (k === 'haste' && (v as number) >= 1) fail(p, '1 미만 (쿨타임 배율이 0 이하가 되지 않도록)');
    }
    if (charIds.has(o.id as string)) fail('game.characters[' + i + '].id', '중복 없는 id');
    charIds.add(o.id as string);
    if (!weaponIds.has(o.startWeaponId as string)) {
      fail('game.characters[' + i + '].startWeaponId', '존재하는 무기 id');
    }
    num(o, 'unlockCost', 'game.characters[' + i + ']');
    const rulePath = 'game.characters[' + i + '].rule';
    if (!isObj(o.rule)) fail(rulePath, '객체');
    const rule = o.rule as Record<string, unknown>;
    if (!CHARACTER_RULE_KINDS.includes(rule.kind as string)) {
      fail(rulePath + '.kind', CHARACTER_RULE_KINDS.join(' | '));
    }
    str(rule, 'name', rulePath);
    switch (rule.kind) {
      case 'specialist': {
        num(rule, 'guaranteedOwnedWeaponCards', rulePath, true);
        const gc = rule.guaranteedOwnedWeaponCards as number;
        if (!Number.isInteger(gc) || gc < 1 || gc > 3) {
          fail(rulePath + '.guaranteedOwnedWeaponCards', '1 이상 3 이하 정수');
        }
        break;
      }
      case 'dashInk': {
        num(rule, 'dashCooldownReduction', rulePath);
        const red = rule.dashCooldownReduction as number;
        if (red < 0 || red >= 1) fail(rulePath + '.dashCooldownReduction', '0 이상 1 미만');
        num(rule, 'inkDurationSec', rulePath, true);
        num(rule, 'inkDamage', rulePath, true);
        num(rule, 'inkRadiusPx', rulePath, true);
        num(rule, 'inkDrops', rulePath, true);
        const drops = rule.inkDrops as number;
        if (!Number.isInteger(drops) || drops < 1 || drops > 16) {
          fail(rulePath + '.inkDrops', '1 이상 16 이하 정수');
        }
        break;
      }
      case 'lightLoadout': {
        num(rule, 'maxWeapons', rulePath, true);
        const mw = rule.maxWeapons as number;
        if (!Number.isInteger(mw) || mw < 1 || mw > (game.weaponSlots as number)) {
          fail(rulePath + '.maxWeapons', '1 이상 weaponSlots 이하 정수');
        }
        num(rule, 'damagePerWeapon', rulePath, true);
        break;
      }
      case 'thorns': {
        num(rule, 'windowSec', rulePath, true);
        num(rule, 'reflectRatio', rulePath, true);
        num(rule, 'reflectRadiusPx', rulePath, true);
        break;
      }
      case 'routeMaster': {
        num(rule, 'routeDamageBonus', rulePath, true);
        num(rule, 'loopThresholdReduction', rulePath);
        const lr = rule.loopThresholdReduction as number;
        if (lr < 0 || lr >= 1) fail(rulePath + '.loopThresholdReduction', '0 이상 1 미만');
        break;
      }
      case 'overclockFever': {
        num(rule, 'feverDurationBonusSec', rulePath);
        if ((rule.feverDurationBonusSec as number) < 0) {
          fail(rulePath + '.feverDurationBonusSec', '0 이상');
        }
        num(rule, 'feverExtraHaste', rulePath);
        const eh = rule.feverExtraHaste as number;
        if (eh < 0 || eh >= 1) fail(rulePath + '.feverExtraHaste', '0 이상 1 미만');
        break;
      }
    }
  });

  // ── 캐릭터 액티브 스킬(game.characterSkills) 검증 ──
  // 구조: 캐릭터 id 키마다 normal 1 + ultimate 1 — 캐릭터 전원 정확히 1세트, 12종 id 중복 없음.
  // 쿨타임은 양수(300초 이하), kind 별로 실행에 필요한 수치를 모두 요구한다(수치는 전부 engine.json).
  const CHARACTER_SKILL_KINDS = [
    'parcelToss', 'parcelBarrage', 'inkWave', 'inkMaelstrom', 'pierceShot', 'rapidFire',
    'steamBurst', 'steamBlast', 'afterimageSlash', 'endlessAfterimage', 'droneSummon', 'overclock'
  ];
  const csPath = 'game.characterSkills';
  if (!isObj(game.characterSkills)) fail(csPath, '객체');
  const charSkills = game.characterSkills as Record<string, unknown>;
  const charSkillKeys = Object.keys(charSkills);
  for (const k of charSkillKeys) {
    if (!charIds.has(k)) fail(csPath + '.' + k, '존재하는 캐릭터 id');
  }
  const skillIds = new Set<string>();
  characters.forEach((c) => {
    if (!isObj(c)) return;
    const cid = c.id as string;
    const sp = csPath + '.' + cid;
    const set = charSkills[cid];
    if (!isObj(set)) fail(sp, '객체 (normal·ultimate 정확히 1개씩)');
    if (Object.keys(set).length !== 2 || !isObj(set.normal) || !isObj(set.ultimate)) {
      fail(sp, 'normal·ultimate 정확히 1개씩');
    }
    for (const slot of ['normal', 'ultimate'] as const) {
      const p = sp + '.' + slot;
      const sk = set[slot] as Record<string, unknown>;
      str(sk, 'id', p); str(sk, 'name', p); str(sk, 'desc', p); str(sk, 'icon', p);
      if (skillIds.has(sk.id as string)) fail(p + '.id', '12종 사이에 중복 없는 id');
      skillIds.add(sk.id as string);
      if (!CHARACTER_SKILL_KINDS.includes(sk.kind as string)) {
        fail(p + '.kind', CHARACTER_SKILL_KINDS.join(' | '));
      }
      num(sk, 'cooldownSec', p, true);
      if ((sk.cooldownSec as number) > 300) fail(p + '.cooldownSec', '300 이하 (초)');
      const pos = (k: string): void => { num(sk, k, p, true); };
      const nonneg = (k: string): void => {
        num(sk, k, p);
        if ((sk[k] as number) < 0) fail(p + '.' + k, '0 이상');
      };
      const ratio = (k: string): void => {
        num(sk, k, p);
        const v = sk[k] as number;
        if (v <= 0 || v >= 1) fail(p + '.' + k, '0 초과 1 미만');
      };
      const intRange = (k: string, lo: number, hi: number): void => {
        num(sk, k, p, true);
        const v = sk[k] as number;
        if (v % 1 !== 0 || v < lo || v > hi) fail(p + '.' + k, lo + ' 이상 ' + hi + ' 이하 정수');
      };
      switch (sk.kind as string) {
        case 'parcelToss':
          pos('damage'); pos('radius'); pos('range'); pos('projectileSpeed'); nonneg('knockback');
          break;
        case 'parcelBarrage':
          pos('damage'); pos('radius'); pos('fallSec'); nonneg('scatterPx'); nonneg('knockback');
          intRange('count', 1, 24);
          break;
        case 'inkWave':
          pos('damage'); pos('radius'); pos('halfAngleRad'); pos('slowSec'); nonneg('knockback');
          if ((sk.halfAngleRad as number) > Math.PI) fail(p + '.halfAngleRad', 'π 이하 (rad)');
          ratio('slowFactor');
          break;
        case 'inkMaelstrom':
          pos('damage'); pos('radius'); pos('durationSec'); pos('tickSec'); pos('slowSec');
          nonneg('knockback'); ratio('slowFactor');
          if ((sk.tickSec as number) > (sk.durationSec as number)) fail(p + '.tickSec', 'durationSec 이하');
          break;
        case 'pierceShot':
          pos('damage'); pos('radius'); pos('range'); nonneg('knockback');
          break;
        case 'rapidFire':
          pos('damage'); pos('radius'); pos('range'); pos('durationSec'); pos('tickSec'); nonneg('knockback');
          if ((sk.tickSec as number) > (sk.durationSec as number)) fail(p + '.tickSec', 'durationSec 이하');
          break;
        case 'steamBurst':
          pos('damage'); pos('radius'); pos('slowSec'); nonneg('knockback'); ratio('slowFactor');
          break;
        case 'steamBlast':
          pos('damage'); pos('radius'); nonneg('knockback');
          break;
        case 'afterimageSlash':
          pos('damage'); pos('radius'); nonneg('knockback');
          break;
        case 'endlessAfterimage':
          pos('damage'); pos('radius'); pos('durationSec'); pos('tickSec'); nonneg('knockback');
          intRange('count', 1, 8);
          break;
        case 'droneSummon':
          pos('damage'); pos('range'); pos('projectileSpeed'); pos('durationSec'); pos('tickSec');
          nonneg('knockback'); intRange('count', 1, 4);
          break;
        case 'overclock':
          pos('durationSec'); nonneg('feverBonusSec');
          num(sk, 'cooldownMul', p);
          if ((sk.cooldownMul as number) <= 0 || (sk.cooldownMul as number) > 1) {
            fail(p + '.cooldownMul', '0 초과 1 이하');
          }
          break;
        default: break;
      }
    }
  });
  if (charSkillKeys.length !== characters.length) {
    fail(csPath, '캐릭터 수와 같은 스킬 세트 수 (' + characters.length + ')');
  }

  // ── 배달원별 선호 무기 풀(preferredWeaponIds) 검증 ──
  // 캐릭터마다 26종 · 비시작 일반 무기(!startOnly && !fusionOnly)만 · 중복 없음.
  // 비시작 일반 무기 48종은 각각 3~4명의 풀에 등장(총 6명×26 = 156칸), 캐릭터마다 합체 쌍이
  // 모두 풀에 포함되는 공통 융합 최소 8종 + 시작 무기 융합 1종(그 캐릭터 시작 무기 + 선호 풀 파트너).
  // 같은 behavior 최대 2종 · 진화 패시브(시작 무기 포함) 9~10종 · 단일 패시브 최대 3종.
  const normalWeaponIds: string[] = [];
  const weaponBehavior = new Map<string, string>();
  weapons.forEach((w) => {
    if (!isObj(w)) return;
    const id = w.id as string;
    weaponBehavior.set(id, w.behavior as string);
    if (w.startOnly !== true && w.fusionOnly !== true) normalWeaponIds.push(id);
  });
  const normalWeaponIdSet = new Set(normalWeaponIds);
  const evoPassiveByWeapon = new Map<string, string>();
  (evolutions as unknown[]).forEach((e) => {
    if (!isObj(e)) return;
    evoPassiveByWeapon.set(e.weaponId as string, e.passiveId as string);
  });
  const preferredByChar = new Map<string, string[]>();
  characters.forEach((c, i) => {
    if (!isObj(c)) return;
    const o = c as Record<string, unknown>;
    const p = 'game.characters[' + i + '].preferredWeaponIds';
    const raw = o.preferredWeaponIds;
    if (!Array.isArray(raw) || raw.length !== PREFERRED_POOL_SIZE) {
      fail(p, '길이 ' + PREFERRED_POOL_SIZE + ' 배열 (선호 무기 풀)');
    }
    const ids: string[] = [];
    const seen = new Set<string>();
    raw.forEach((v, k) => {
      if (typeof v !== 'string' || !normalWeaponIdSet.has(v)) {
        fail(p + '[' + k + ']', '존재하는 비시작 일반 무기 id (!startOnly && !fusionOnly)');
      }
      if (seen.has(v)) fail(p + '[' + k + ']', '중복 없는 무기 id');
      seen.add(v);
      ids.push(v);
    });
    preferredByChar.set(o.id as string, ids);
    // 캐릭터 풀 안 같은 behavior 최대 2종
    const behCount = new Map<string, number>();
    for (const id of ids) {
      const b = weaponBehavior.get(id) ?? '';
      behCount.set(b, (behCount.get(b) ?? 0) + 1);
    }
    for (const [b, n] of behCount) {
      if (n > PREFERRED_MAX_SAME_BEHAVIOR) {
        fail(p, '같은 behavior 는 최대 ' + PREFERRED_MAX_SAME_BEHAVIOR + '종 (' + b + ' ' + n + '종)');
      }
    }
    // 진화 패시브(시작 무기 포함) 9~10종 · 단일 패시브 최대 3종
    const startId = o.startWeaponId as string;
    const startPassive = evoPassiveByWeapon.get(startId);
    if (startPassive === undefined) fail(p, '시작 무기 ' + startId + ' 의 승급 패시브 정의');
    const passiveList: string[] = [startPassive as string];
    for (const id of ids) {
      const ps = evoPassiveByWeapon.get(id);
      if (ps === undefined) fail(p, '무기 ' + id + ' 의 승급 패시브 정의');
      passiveList.push(ps as string);
    }
    const passCount = new Map<string, number>();
    for (const pid of passiveList) passCount.set(pid, (passCount.get(pid) ?? 0) + 1);
    if (passCount.size < PREFERRED_EVO_PASSIVE_MIN || passCount.size > PREFERRED_EVO_PASSIVE_MAX) {
      fail(p, '승급 패시브(시작 무기 포함) ' + PREFERRED_EVO_PASSIVE_MIN + '~'
        + PREFERRED_EVO_PASSIVE_MAX + '종 (현재 ' + passCount.size + '종)');
    }
    for (const [pid, n] of passCount) {
      if (n > PREFERRED_MAX_SAME_PASSIVE) {
        fail(p, '단일 승급 패시브 최대 ' + PREFERRED_MAX_SAME_PASSIVE + '종 (' + pid + ' ' + n + '종)');
      }
    }
  });
  // 교차 검증 — 비시작 일반 무기 48종 각각 3~4명 풀에 등장 (총 156 = 6명 × 26종)
  const coverCount = new Map<string, number>();
  for (const id of normalWeaponIds) coverCount.set(id, 0);
  for (const ids of preferredByChar.values()) {
    for (const id of ids) coverCount.set(id, (coverCount.get(id) ?? 0) + 1);
  }
  for (const id of normalWeaponIds) {
    const n = coverCount.get(id) ?? 0;
    if (n < PREFERRED_MIN_CHARS || n > PREFERRED_MAX_CHARS) {
      fail('game.characters[].preferredWeaponIds', '비시작 무기 ' + id + ' 등장 캐릭터 '
        + PREFERRED_MIN_CHARS + '~' + PREFERRED_MAX_CHARS + '명 (현재 ' + n + '명)');
    }
  }
  // 합체 쌍 — 캐릭터마다 융합 쌍이 모두 풀(시작 무기 포함)에 들어오는 융합 최소 N종 · 공통 융합은 둘 다 선호하는 캐릭터 최소 2명
  // 시작 무기(startOnly)가 낀 융합은 그 캐릭터의 시작 무기 + 선호 풀의 파트너로만 도달할 수 있으므로 1명이면 충분하다.
  const startOnlyIds = new Set<string>();
  weapons.forEach((w) => { if (isObj(w) && w.startOnly === true) startOnlyIds.add(w.id as string); });
  const fusionCharCount = new Map<string, number>();
  (fusions as unknown[]).forEach((f) => {
    if (!isObj(f)) return;
    fusionCharCount.set(f.weaponId as string, 0);
  });
  characters.forEach((c, i) => {
    if (!isObj(c)) return;
    const o = c as Record<string, unknown>;
    const set = new Set(preferredByChar.get(o.id as string) ?? []);
    const startId = o.startWeaponId as string;
    let covered = 0;
    (fusions as unknown[]).forEach((f) => {
      if (!isObj(f)) return;
      const hasA = set.has(f.weaponA as string) || startId === f.weaponA;
      const hasB = set.has(f.weaponB as string) || startId === f.weaponB;
      if (hasA && hasB) {
        covered++;
        fusionCharCount.set(f.weaponId as string, (fusionCharCount.get(f.weaponId as string) ?? 0) + 1);
      }
    });
    if (covered < PREFERRED_FUSIONS_PER_CHAR_MIN) {
      fail('game.characters[' + i + '].preferredWeaponIds', '융합 쌍이 모두 풀에 포함되는 융합 최소 '
        + PREFERRED_FUSIONS_PER_CHAR_MIN + '종 (현재 ' + covered + '종)');
    }
  });
  (fusions as unknown[]).forEach((f, i) => {
    if (!isObj(f)) return;
    const o = f as Record<string, unknown>;
    const n = fusionCharCount.get(o.weaponId as string) ?? 0;
    const involvesStart = startOnlyIds.has(o.weaponA as string) || startOnlyIds.has(o.weaponB as string);
    const need = involvesStart ? 1 : PREFERRED_FUSION_CHARS_MIN;
    if (n < need) {
      fail('game.fusions[' + i + ']', involvesStart
        ? '시작 무기 융합의 파트너가 그 캐릭터 선호 풀에 없다 (현재 ' + n + '명)'
        : '둘 다 선호하는 캐릭터 최소 ' + PREFERRED_FUSION_CHARS_MIN + '명 (현재 ' + n + '명)');
    }
  });

  const meta = section(game, 'meta');
  for (const k of ['clearStamps', 'librarianBonusStamps', 'deathStampsPerMinute',
    'chestFallbackStamps', 'bossChestCount']) {
    num(meta, k, 'game.meta', true);
  }
  if (!Array.isArray(meta.upgrades) || meta.upgrades.length === 0) {
    fail('game.meta.upgrades', '비어 있지 않은 배열');
  }
  const upgradeIds = new Set<string>();
  (meta.upgrades as unknown[]).forEach((u, i) => {
    if (!isObj(u)) fail('game.meta.upgrades[' + i + ']', '객체');
    const o = u as Record<string, unknown>;
    str(o, 'id', 'game.meta.upgrades[' + i + ']');
    str(o, 'name', 'game.meta.upgrades[' + i + ']');
    str(o, 'desc', 'game.meta.upgrades[' + i + ']');
    if (upgradeIds.has(o.id as string)) fail('game.meta.upgrades[' + i + '].id', '중복 없는 id');
    upgradeIds.add(o.id as string);
    num(o, 'perLevel', 'game.meta.upgrades[' + i + ']');
    if (!Array.isArray(o.costs) || o.costs.length === 0 ||
        !(o.costs as unknown[]).every((c) => typeof c === 'number' && c > 0)) {
      fail('game.meta.upgrades[' + i + '].costs', '양수 배열');
    }
  });

  // 필드 드롭 아이템 4종 (game.fieldItems) — 수치·확률·가중치 검증
  const fieldItems = section(game, 'fieldItems');
  const FIELD_ITEM_NUM_KEYS = [
    'pickupRadius', 'drawRadius', 'floatAmpPx', 'floatHz',
    'normalDropChance', 'eliteDropChance', 'bossDropChance',
    'magnetSpeed', 'magnetAllSec', 'healAmount', 'healRatio', 'timeStopSec',
    'bombDamage', 'bombViewMarginPx', 'bombFlashSec', 'bombShakeAmp', 'bombShakeSec',
    'bombParticleCount', 'debugSpawnRadius', 'pickupToneSec', 'pickupToneGain',
    'magnetToneHz', 'healToneHz', 'hourglassToneHz', 'bombToneHz'
  ];
  for (const k of FIELD_ITEM_NUM_KEYS) num(fieldItems, k, 'game.fieldItems');
  for (const k of ['pickupRadius', 'drawRadius', 'floatHz', 'magnetSpeed', 'magnetAllSec',
    'healAmount', 'timeStopSec', 'bombDamage', 'bombParticleCount', 'debugSpawnRadius',
    'pickupToneSec', 'pickupToneGain']) {
    num(fieldItems, k, 'game.fieldItems', true);
  }
  for (const k of ['floatAmpPx', 'healRatio', 'bombViewMarginPx', 'bombFlashSec',
    'bombShakeAmp', 'bombShakeSec', 'magnetToneHz', 'healToneHz', 'hourglassToneHz', 'bombToneHz']) {
    if ((fieldItems[k] as number) < 0) fail('game.fieldItems.' + k, '0 이상');
  }
  for (const k of ['normalDropChance', 'eliteDropChance', 'bossDropChance']) {
    const v = fieldItems[k] as number;
    if (v < 0 || v > 1) fail('game.fieldItems.' + k, '0 이상 1 이하 확률');
  }
  const weights = section(fieldItems, 'weights');
  let weightTotal = 0;
  for (const k of ['magnet', 'heal', 'hourglass', 'bomb']) {
    num(weights, k, 'game.fieldItems.weights');
    if ((weights[k] as number) < 0) fail('game.fieldItems.weights.' + k, '0 이상');
    weightTotal += weights[k] as number;
  }
  if (weightTotal <= 0) fail('game.fieldItems.weights', '가중치 합 양수');

  // 긴급 배달 미션 (game.deliveryMission) — 주기·제한 시간·거리·보상·렌더·사운드 검증
  const delivery = section(game, 'deliveryMission');
  const DELIVERY_NUM_KEYS = [
    'firstAtSec', 'intervalSec', 'durationSec', 'spawnMinDist', 'spawnMaxDist',
    'pickupRadius', 'rewardStamps', 'rewardHeal', 'magnetAllSec',
    'drawRadius', 'floatAmpPx', 'floatHz', 'sparkleCount',
    'indicatorViewMarginPx', 'pxPerM', 'warnSec',
    'completeParticleCount', 'completeShakeAmp', 'completeShakeSec',
    'toneHz', 'spawnToneHz', 'failToneHz', 'toneSec', 'toneGain'
  ];
  for (const k of DELIVERY_NUM_KEYS) num(delivery, k, 'game.deliveryMission');
  for (const k of ['firstAtSec', 'intervalSec', 'durationSec', 'spawnMinDist', 'spawnMaxDist',
    'pickupRadius', 'drawRadius', 'floatHz', 'pxPerM', 'toneSec', 'toneGain']) {
    num(delivery, k, 'game.deliveryMission', true);
  }
  for (const k of ['rewardStamps', 'rewardHeal', 'magnetAllSec', 'floatAmpPx', 'warnSec',
    'completeParticleCount', 'completeShakeAmp', 'completeShakeSec']) {
    if ((delivery[k] as number) < 0) fail('game.deliveryMission.' + k, '0 이상');
  }
  if ((delivery.spawnMaxDist as number) < (delivery.spawnMinDist as number)) {
    fail('game.deliveryMission.spawnMaxDist', 'spawnMinDist 이상');
  }
  if ((delivery.sparkleCount as number) < 0 || (delivery.sparkleCount as number) > 12) {
    fail('game.deliveryMission.sparkleCount', '0 이상 12 이하');
  }

  // 수취인 지정 소포 + 미배달 편지 조각 (game.addresseeParcel) — 주기·거리·운반·보상·연출 검증
  const addresseeParcel = section(game, 'addresseeParcel');
  const PARCEL_NUM_KEYS = [
    'firstSpawnSec', 'spawnIntervalSec', 'minDistPx', 'maxDistPx', 'minGapPx', 'despawnDistPx',
    'pickupRadius', 'carrySpeedMul', 'carryTimeoutSec', 'recipientMinDistPx', 'recipientMaxDistPx', 'recipientRadius',
    'drawRadius', 'floatAmpPx', 'floatHz', 'sparkleCount', 'indicatorViewMarginPx', 'pxPerM',
    'deliverStamps', 'deliverHeal', 'stampCapPerRun', 'openHeal', 'openLevels', 'fragmentsPerLetter',
    'completeParticleCount', 'completeShakeAmp', 'completeShakeSec',
    'toneHz', 'spawnToneHz', 'openToneHz', 'toneSec', 'toneGain'
  ];
  for (const k of PARCEL_NUM_KEYS) num(addresseeParcel, k, 'game.addresseeParcel');
  for (const k of ['spawnIntervalSec', 'minDistPx', 'maxDistPx', 'despawnDistPx', 'pickupRadius',
    'carrySpeedMul', 'carryTimeoutSec', 'recipientMinDistPx', 'recipientMaxDistPx', 'recipientRadius', 'drawRadius',
    'floatHz', 'pxPerM', 'fragmentsPerLetter', 'toneHz', 'toneSec', 'toneGain']) {
    num(addresseeParcel, k, 'game.addresseeParcel', true);
  }
  for (const k of ['firstSpawnSec', 'minGapPx', 'floatAmpPx', 'indicatorViewMarginPx',
    'deliverStamps', 'deliverHeal', 'stampCapPerRun', 'openHeal', 'openLevels',
    'completeParticleCount', 'completeShakeAmp', 'completeShakeSec', 'spawnToneHz', 'openToneHz']) {
    if ((addresseeParcel[k] as number) < 0) fail('game.addresseeParcel.' + k, '0 이상');
  }
  if ((addresseeParcel.sparkleCount as number) % 1 !== 0 ||
      (addresseeParcel.sparkleCount as number) < 0 || (addresseeParcel.sparkleCount as number) > 12) {
    fail('game.addresseeParcel.sparkleCount', '0 이상 12 이하 정수');
  }
  if ((addresseeParcel.carrySpeedMul as number) >= 1) {
    fail('game.addresseeParcel.carrySpeedMul', '1 미만 (운반 중 감속)');
  }
  if ((addresseeParcel.maxDistPx as number) < (addresseeParcel.minDistPx as number)) {
    fail('game.addresseeParcel.maxDistPx', 'minDistPx 이상');
  }
  if ((addresseeParcel.despawnDistPx as number) <= (addresseeParcel.maxDistPx as number)) {
    fail('game.addresseeParcel.despawnDistPx', 'maxDistPx 초과 (생성 직후 회수 방지)');
  }
  if ((addresseeParcel.recipientMaxDistPx as number) < (addresseeParcel.recipientMinDistPx as number)) {
    fail('game.addresseeParcel.recipientMaxDistPx', 'recipientMinDistPx 이상');
  }
  for (const k of ['deliverStamps', 'stampCapPerRun', 'openLevels', 'fragmentsPerLetter']) {
    if ((addresseeParcel[k] as number) % 1 !== 0) fail('game.addresseeParcel.' + k, '정수');
  }
  if ((addresseeParcel.fragmentsPerLetter as number) > 99) {
    fail('game.addresseeParcel.fragmentsPerLetter', '99 이하 (편지 한 통의 조각 수)');
  }
  if ((addresseeParcel.openLevels as number) > 9) {
    fail('game.addresseeParcel.openLevels', '9 이하 (열어보기 즉시 레벨업 횟수)');
  }

  // 배달 노선 그리기 (game.deliveryRoute) — 궤적·고리 판정·폭발·쿨타임·연출 수치 검증
  const route = section(game, 'deliveryRoute');
  const ROUTE_NUM_KEYS = [
    'sampleDistPx', 'trailSec', 'maxPoints', 'closureRadiusPx', 'minLoopAgeSec',
    'minLoopLengthPx', 'minLoopAreaPx', 'damage', 'damageGrowthPerMin', 'toastMinHits',
    'knockback', 'cooldownSec',
    'trailWidthPx', 'trailAlpha', 'cooldownTrailAlpha', 'burstEffectSec',
    'burstParticleCount', 'burstShakeAmp', 'burstShakeSec',
    'burstToneHz', 'burstToneSec', 'burstToneGain'
  ];
  for (const k of ROUTE_NUM_KEYS) num(route, k, 'game.deliveryRoute');
  for (const k of ['sampleDistPx', 'trailSec', 'maxPoints', 'closureRadiusPx',
    'minLoopLengthPx', 'damage', 'burstEffectSec', 'burstToneHz', 'burstToneSec',
    'burstToneGain']) {
    num(route, k, 'game.deliveryRoute', true);
  }
  for (const k of ['minLoopAgeSec', 'minLoopAreaPx', 'knockback', 'burstParticleCount',
    'burstShakeAmp', 'burstShakeSec']) {
    if ((route[k] as number) < 0) fail('game.deliveryRoute.' + k, '0 이상');
  }
  if ((route.cooldownSec as number) < 0) fail('game.deliveryRoute.cooldownSec', '0 이상');
  if ((route.trailWidthPx as number) <= 0) fail('game.deliveryRoute.trailWidthPx', '양수 (선 굵기)');
  for (const k of ['trailAlpha', 'cooldownTrailAlpha']) {
    const v = route[k] as number;
    if (v <= 0 || v > 1) fail('game.deliveryRoute.' + k, '0 초과 1 이하 (불투명도)');
  }
  if ((route.cooldownTrailAlpha as number) > (route.trailAlpha as number)) {
    fail('game.deliveryRoute.cooldownTrailAlpha', 'trailAlpha 이하 (쿨타임 중엔 더 옅게)');
  }
  for (const k of ['maxPoints', 'burstParticleCount', 'toastMinHits']) {
    if ((route[k] as number) % 1 !== 0) fail('game.deliveryRoute.' + k, '정수');
  }
  if ((route.damageGrowthPerMin as number) < 0) {
    fail('game.deliveryRoute.damageGrowthPerMin', '0 이상');
  }
  if ((route.toastMinHits as number) < 1) {
    fail('game.deliveryRoute.toastMinHits', '1 이상');
  }
  if ((route.maxPoints as number) > 512) {
    fail('game.deliveryRoute.maxPoints', '512 이하 (궤적 버퍼 상한)');
  }
  // 궤적 시간 안에 버퍼가 넘치지 않아야 고리가 trailSec 만큼 유지된다
  // (기본 이동 속도 기준 소요 점 수보다 여유 있게 — maxPoints 가 모자라면 오래된 점이 밀려난다)
  const baseSpeed = (root.player as Record<string, unknown>).speed as number;
  const needPoints = Math.ceil((route.trailSec as number) * baseSpeed / (route.sampleDistPx as number));
  if ((route.maxPoints as number) < needPoints) {
    fail('game.deliveryRoute.maxPoints', 'sampleDistPx·trailSec 기준 점 수(' + needPoints + ') 이상');
  }
  if ((route.minLoopLengthPx as number) < (route.closureRadiusPx as number) * 2) {
    fail('game.deliveryRoute.minLoopLengthPx', 'closureRadiusPx×2 이상 (닫힘 반경보다 긴 고리)');
  }
  if ((route.minLoopAgeSec as number) >= (route.trailSec as number)) {
    fail('game.deliveryRoute.minLoopAgeSec', 'trailSec 미만 (남아 있는 점으로만 닫힌다)');
  }
  if ((route.closureRadiusPx as number) >= (route.minLoopLengthPx as number)) {
    fail('game.deliveryRoute.closureRadiusPx', 'minLoopLengthPx 미만');
  }
  // 배달원 고유 규칙(routeMaster) 완화 뒤에도 최소 고리 길이가 닫힘 반경×2 이상인지 확인
  characters.forEach((c, i) => {
    const rule = (c as Record<string, unknown>).rule as Record<string, unknown>;
    if (rule.kind === 'routeMaster') {
      const effLen = (route.minLoopLengthPx as number) * (1 - (rule.loopThresholdReduction as number));
      if (effLen < (route.closureRadiusPx as number) * 2) {
        fail('game.characters[' + i + '].rule.loopThresholdReduction',
          '완화 후 minLoopLengthPx 가 closureRadiusPx×2 이상이어야 함');
      }
    }
  });

  // 연속 처치 피버 (game.fever) — 게이지·감쇠·지속 시간·배율·연출 수치 검증
  const fever = section(game, 'fever');
  const FEVER_NUM_KEYS = [
    'maxGauge', 'killGain', 'eliteGain', 'bossGain', 'decayDelaySec', 'decayPerSec',
    'durationSec', 'speedBonus', 'cooldownMul', 'expMultiplier',
    'auraRadiusPx', 'auraPulsePx', 'auraWidthPx', 'auraPulseHz',
    'shakeAmp', 'shakeSec', 'toneHz', 'toneSec', 'toneGain'
  ];
  for (const k of FEVER_NUM_KEYS) num(fever, k, 'game.fever');
  for (const k of ['maxGauge', 'durationSec', 'auraRadiusPx', 'auraWidthPx', 'auraPulseHz',
    'toneHz', 'toneSec', 'toneGain']) {
    num(fever, k, 'game.fever', true);
  }
  for (const k of ['killGain', 'eliteGain', 'bossGain', 'decayDelaySec', 'decayPerSec',
    'auraPulsePx', 'shakeAmp', 'shakeSec']) {
    if ((fever[k] as number) < 0) fail('game.fever.' + k, '0 이상');
  }
  if ((fever.killGain as number) <= 0) fail('game.fever.killGain', '양수 (게이지가 차지 않는다)');
  if ((fever.speedBonus as number) < 0 || (fever.speedBonus as number) >= 1) {
    fail('game.fever.speedBonus', '0 이상 1 미만 (이동 속도 배율 가산)');
  }
  if ((fever.cooldownMul as number) <= 0 || (fever.cooldownMul as number) > 1) {
    fail('game.fever.cooldownMul', '0 초과 1 이하 (쿨타임 배율)');
  }
  if ((fever.expMultiplier as number) < 1) fail('game.fever.expMultiplier', '1 이상 (경험치 배율)');

  // 긴급 회피(대시) (game.dash) — 쿨타임·지속·속도·무적·잔상·연출 수치 검증
  const dash = section(game, 'dash');
  const DASH_NUM_KEYS = [
    'cooldownSec', 'durationSec', 'speedMul', 'invulnSec',
    'afterimageCount', 'afterimageMs', 'afterimageAlpha', 'burstParticleCount',
    'shakeAmp', 'shakeSec', 'toneHz', 'toneSec', 'toneGain'
  ];
  for (const k of DASH_NUM_KEYS) num(dash, k, 'game.dash');
  for (const k of ['cooldownSec', 'durationSec', 'speedMul', 'toneHz', 'toneSec', 'toneGain']) {
    num(dash, k, 'game.dash', true);
  }
  for (const k of ['invulnSec', 'afterimageMs', 'afterimageAlpha', 'burstParticleCount',
    'shakeAmp', 'shakeSec']) {
    if ((dash[k] as number) < 0) fail('game.dash.' + k, '0 이상');
  }
  if ((dash.speedMul as number) < 1) fail('game.dash.speedMul', '1 이상 (기본 이동보다 빨라야 한다)');
  if ((dash.afterimageAlpha as number) > 1) fail('game.dash.afterimageAlpha', '1 이하 (불투명도)');
  // 잔상은 고정 배열이라 개수 상한을 둔다 (렌더 핫패스 할당 방지)
  if ((dash.afterimageCount as number) < 0 || (dash.afterimageCount as number) > 16) {
    fail('game.dash.afterimageCount', '0 이상 16 이하 (정수)');
  }
  if ((dash.afterimageCount as number) % 1 !== 0) {
    fail('game.dash.afterimageCount', '정수 (고정 배열 크기)');
  }

  // 레벨업 카드 제외·건너뛰기 (game.levelUp) — 판당 횟수·보유 무기 가중치·보상·효과음 수치 검증
  const levelUp = section(game, 'levelUp');
  const LEVELUP_NUM_KEYS = [
    'banishPerRun', 'skipPerRun', 'ownedWeaponWeight', 'skipStampReward', 'skipHealAmount',
    'banishToneHz', 'banishToneSec', 'banishToneGain',
    'skipToneHz', 'skipToneSec', 'skipToneGain'
  ];
  for (const k of LEVELUP_NUM_KEYS) num(levelUp, k, 'game.levelUp');
  if ((levelUp.ownedWeaponWeight as number) < 1) {
    fail('game.levelUp.ownedWeaponWeight', '1 이상');
  }
  for (const k of ['banishToneHz', 'banishToneSec', 'banishToneGain',
    'skipToneHz', 'skipToneSec', 'skipToneGain']) {
    num(levelUp, k, 'game.levelUp', true);
  }
  // 횟수·보상은 버튼 라벨에 그대로 쓰고 소모 횟수라 정수여야 하며, 판당 상한을 둔다
  for (const k of ['banishPerRun', 'skipPerRun', 'skipStampReward', 'skipHealAmount']) {
    if ((levelUp[k] as number) < 0) fail('game.levelUp.' + k, '0 이상');
    if ((levelUp[k] as number) % 1 !== 0) fail('game.levelUp.' + k, '정수');
  }
  if ((levelUp.banishPerRun as number) > 9) fail('game.levelUp.banishPerRun', '9 이하 (판당 제외 횟수)');
  if ((levelUp.skipPerRun as number) > 9) fail('game.levelUp.skipPerRun', '9 이하 (판당 건너뛰기 횟수)');

  // 맵 파괴 오브젝트 (game.destructibles) — 스폰 주기·거리·종류별 HP·보상·확률 검증
  const destructibles = section(game, 'destructibles');
  const DESTRUCT_NUM_KEYS = [
    'firstSpawnSec', 'spawnIntervalSec', 'maxAlive', 'minDistPx', 'maxDistPx',
    'minGapPx', 'despawnDistPx', 'rewardStampCapPerRun', 'hitFlashSec', 'destroyParticleCount',
    'hpBarWidthPx', 'hpBarHeightPx', 'hpBarOffsetPx',
    'destroyToneHz', 'destroyToneSec', 'destroyToneGain'
  ];
  for (const k of DESTRUCT_NUM_KEYS) num(destructibles, k, 'game.destructibles');
  for (const k of ['spawnIntervalSec', 'minDistPx', 'maxDistPx', 'despawnDistPx',
    'destroyToneHz', 'destroyToneSec', 'destroyToneGain']) {
    num(destructibles, k, 'game.destructibles', true);
  }
  for (const k of ['firstSpawnSec', 'minGapPx', 'hitFlashSec', 'destroyParticleCount',
    'hpBarWidthPx', 'hpBarHeightPx', 'hpBarOffsetPx']) {
    if ((destructibles[k] as number) < 0) fail('game.destructibles.' + k, '0 이상');
  }
  if ((destructibles.maxAlive as number) % 1 !== 0 ||
      (destructibles.maxAlive as number) < 1 ||
      (destructibles.maxAlive as number) > (pools.destructibles as number)) {
    fail('game.destructibles.maxAlive', '1 이상 pools.destructibles 이하 정수');
  }
  if ((destructibles.rewardStampCapPerRun as number) < 0 ||
      (destructibles.rewardStampCapPerRun as number) % 1 !== 0) {
    fail('game.destructibles.rewardStampCapPerRun', '0 이상 정수 (판당 기념 우표 상한)');
  }
  if ((destructibles.maxDistPx as number) < (destructibles.minDistPx as number)) {
    fail('game.destructibles.maxDistPx', 'minDistPx 이상');
  }
  if ((destructibles.despawnDistPx as number) <= (destructibles.maxDistPx as number)) {
    fail('game.destructibles.despawnDistPx', 'maxDistPx 초과 (생성 직후 회수 방지)');
  }
  const destructKinds = destructibles.kinds;
  if (!Array.isArray(destructKinds) || destructKinds.length === 0) {
    fail('game.destructibles.kinds', '비어 있지 않은 배열');
  }
  const destructKindIds = new Set<string>();
  let destructWeightTotal = 0;
  destructKinds.forEach((kd, i) => {
    const p = 'game.destructibles.kinds[' + i + ']';
    if (!isObj(kd)) fail(p, '객체');
    const o = kd as Record<string, unknown>;
    str(o, 'id', p); str(o, 'name', p);
    if (destructKindIds.has(o.id as string)) fail(p + '.id', '중복 없는 id');
    destructKindIds.add(o.id as string);
    num(o, 'hp', p, true); num(o, 'radius', p, true); num(o, 'weight', p, true);
    num(o, 'rewardStamps', p); num(o, 'rewardHeal', p); num(o, 'fieldDropChance', p);
    for (const k of ['rewardStamps', 'rewardHeal']) {
      if ((o[k] as number) < 0 || (o[k] as number) % 1 !== 0) fail(p + '.' + k, '0 이상 정수');
      else if ((o[k] as number) > 999) fail(p + '.' + k, '999 이하');
    }
    if ((o.fieldDropChance as number) < 0 || (o.fieldDropChance as number) > 1) {
      fail(p + '.fieldDropChance', '0 이상 1 이하 확률');
    }
    destructWeightTotal += o.weight as number;
  });
  if (destructWeightTotal <= 0) fail('game.destructibles.kinds', '가중치 합 양수');

  const debug = section(game, 'debug');
  num(debug, 'spawnBurst', 'game.debug', true);
  if (!Array.isArray(debug.speeds) || debug.speeds.length === 0) {
    fail('game.debug.speeds', '비어 있지 않은 배열');
  }

  return raw as unknown as EngineConfig;
}

export const CONFIG: EngineConfig = validateEngineConfig(engineConfig);
