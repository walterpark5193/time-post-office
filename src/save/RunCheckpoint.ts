/**
 * [MODULE: src/save/RunCheckpoint.ts]
 * 「이어서 배달」 체크포인트형 런 복구 — 메타 세이브(SaveManager)와 **키를 완전히 분리**한
 * 별도 저장소에 최소 런 상태(~28필드)만 남긴다.
 *
 *   · 전체 SoA 풀/158필드 스냅샷이 아니라 체크포인트형 복구다. 적·투사체·파티클·이펙트·
 *     파괴물·바닥 오브젝트 풀은 저장하지 않는다 (복구 뒤 현재 경과 시간의 웨이브 규칙으로
 *     새로 스폰된다).
 *   · version(2) 검증 + 필수 필드 타입·범위·무기/패시브 ID 유효성 검사를 통과한 기록만 쓴다.
 *     버전 불일치(구버전 v1 포함)·손상 JSON·누락·범위 밖 필드는 크래시 없이 조용히 폐기한다
 *     (원본 보호를 위해 미래 버전만은 지우지 않는다).
 *   · 저장 시점은 GameScene 이 정한다(레벨업 완료·1분 경계/15초 주기·일시정지). 이 모듈은
 *     읽기/쓰기/폐기와 검증만 담당하고 게임 수치·밸런스에 관여하지 않는다.
 *
 * v2(PR #66 사후 리뷰 Major 3·Minor 3)에서 늘어난 필드
 *   · bossKilled[]        — 보스별 처치 여부. 복구 시 **처치한 보스만** 재소환에서 뺀다
 *                           (미처치 보스를 elapsedSec 만으로 건너뛰던 익스플로잇 차단).
 *                           PR #127(맵별 13:00 최종 보스 4종)으로 bosses 4종→8종이 되어 길이가 8이 됐다 —
 *                           구 체크포인트(길이 4)는 길이 검증에서 오류 없이 폐기된다(clear, 버전 2 유지).
 *   · destructStampsThisRun / parcelStampsThisRun — 판당 우표 상한(각 12) 소진량. 복구로
 *                           상한이 리셋되던 무한 파밍 차단.
 *   · resumeCount         — 이 런에 이미 쓴 복구 횟수(0~2). 3번째 복구를 막는 판당 상한.
 *   · weapons[].firstSec  — 무기별 첫 획득 시각(초). 복구 판의 무기별 DPS 분모를 실제로 맞춘다.
 *   · banishedIds         — 'w:3' 인덱스가 아니라 engine.json 장비 id('w:ink_puddle')로 저장해
 *                           설정 순서가 바뀌어도 다른 카드가 제외되지 않게 한다.
 * 추가(PR #130 5분 퀵 모드, version 2 유지 — 선택 필드)
 *   · mode               — 'normal' = 정규 배달(15분) · game.quickMode.id('express') = 특급 배달(5분).
 *                           모드를 섞어 복구하지 않도록 저장한다. 이 필드가 없는 구 체크포인트는 정규로 본다.
 *
 * v3(PR E 광고, 하크 Major 4) — 판당 광고 사용 플래그를 **필수 필드**로 추가
 *   · reviveAdUsed       — 이번 판에서 보상형 광고 부활을 이미 썼는지. 부활 직후 일시정지 → 체크포인트 →
 *                           「이어서 배달」 복구로 판당 1회가 리셋되지 않게 한다.
 *   · doubleAdUsed       — 이번 판에서 결과 2배 광고를 이미 썼는지(결과 화면 전용 · 향후 복구 경로 보호).
 *   · v2 기록(필드 없음)은 used=true 로 마이그레이션한다 — 구 기록으로 복구해 부활·2배를 다시 쓰는 길을
 *     막기 위함이다(진행 데이터는 그대로 보존). v3 기록에서 두 필드가 빠지거나 불리언이 아니면 폐기한다.
 *
 * v3 선택 필드 추가(2026-12-24 레벨업 잠금 횟수 — 버전 3 유지)
 *   · pinLeft            — 이번 판 남은 레벨업 카드 잠금(고정) 횟수(0..LEVELUP_PIN_PER_RUN=3).
 *                           v3 기록에 필드가 없으면(이 필드가 생기기 전 기록) 기본값 LEVELUP_PIN_PER_RUN으로 채우고,
 *                           있으면 0..LEVELUP_PIN_PER_RUN 정수만 통과시킨다(범위 밖·소수·문자열은 폐기).
 */
import { AppStorage } from './AppStorage';
import { LEVELUP_PIN_PER_RUN } from '../game/LevelUpPin';

/** 체크포인트 저장 키 — 메타 세이브 키(time_post_office_save_v1)와 별개 */
export const RUN_CHECKPOINT_KEY = 'time_post_office_run_checkpoint_v1';
/** 체크포인트 스키마 버전 — 형식이 바뀌면 올리고 sanitize 규칙도 함께 고친다 */
export const RUN_CHECKPOINT_VERSION = 3;
/** 이전 스키마 버전(v2) — reviveAdUsed·doubleAdUsed 필드가 없다. used=true 로 v3 로 승격한다 */
export const RUN_CHECKPOINT_VERSION_V2 = 2;
/** 정규 배달(15분) 체크포인트 mode 값 — 필드가 없는 구 기록도 정규로 본다 */
export const RUN_MODE_NORMAL = 'normal';
/**
 * 한 런에서 허용하는 최대 복구 횟수 — 일시정지→새로고침→이어서 배달을 반복해
 * 적 풀 정리 + 3초 무적으로 위기를 넘기는 「비상 탈출」을 2회로 묶는다.
 */
export const MAX_RUN_RESUMES = 2;

/**
 * 숙련 의뢰 추적 상태(추가 필드) — 복구한 런에서도 의뢰 판정이 어긋나지 않게 최소 카운터만 싣는다.
 * v2 부터는 **필수 필드**다: 카운터 없이 복구하면 '이미 깨졌는지'를 알 수 없어
 * 조건을 지키지 않은 판에 보상을 줄 수 있으므로, 없는 기록은 버전·필드 검사에서 폐기한다.
 * (v1 기록은 버전 검사에서 먼저 폐기되므로 보수적 기본값을 따로 두지 않는다.)
 */
export interface RunCheckpointMastery {
  parcelsDelivered: number;
  parcelsOpened: number;
  hitsTaken: number;
  missionsCleared: number;
  banishesUsed: number;
  skipsUsed: number;
  evolutions: number;
}

export interface RunCheckpointSlot {
  /** engine.json game.weapons[].id / game.passives[].id */
  id: string;
  /** 1 이상 최대 레벨 이하 */
  level: number;
}

export interface RunCheckpointWeaponSlot extends RunCheckpointSlot {
  /** 이번 판에서 이 무기를 처음 얻은 시각(초) — 결과 화면 무기별 DPS 분모 */
  firstSec: number;
}

export interface RunCheckpoint {
  version: number;
  /** 저장 시각(epoch ms) — 표시·정렬용. 복구 판정에는 쓰지 않는다 */
  savedAt: number;
  charId: string;
  stageId: string;
  /**
   * 배달 모드 — 'normal' = 정규 배달(15분), 그 밖(engine.json game.quickMode.id, 예 'express') = 특급 배달(5분).
   * 모드를 섞어 복구하지 않도록 함께 저장한다. 이 필드가 없는 구 체크포인트는 정규로 취급한다.
   */
  mode: string;
  /** 연장 근무 중이었는지 · 연장 근무 시작 시각(초) · 연장 진입 때 이미 지급한 우표 */
  overtime: boolean;
  overtimeStartSec: number;
  overtimeAwardStamps: number;
  elapsedSec: number;
  /** GameScene xorshift 난수 상태 (0~0xFFFFFFFF) */
  rngState: number;
  hp: number;
  maxHp: number;
  level: number;
  exp: number;
  /** 다음 레벨까지 필요 경험치 — 형식 검증용(복구 값은 현재 설정에서 다시 계산) */
  nextExp: number;
  /** 보유 무기 — firstSec 은 이번 판 첫 획득 시각(초) */
  weapons: RunCheckpointWeaponSlot[];
  passives: RunCheckpointSlot[];
  /** 이번 판에 진화를 마친 무기 id — 없으면 복구 뒤 같은 무기를 다시 진화할 수 있다 */
  evolvedIds: string[];
  /** 이번 판 제외한 장비 — 'w:<무기 id>' / 'p:<패시브 id>' (engine.json 순서 무관) */
  banishedIds: string[];
  banishLeft: number;
  skipLeft: number;
  /** 이번 판 남은 레벨업 카드 잠금(고정) 횟수 (0..LEVELUP_PIN_PER_RUN) — v3 선택 필드 */
  pinLeft: number;
  kills: number;
  /** 이번 판 지급 누계(기념 우표·배달 완료 수·편지 조각) — 결과·검증 표시용 */
  runStamps: number;
  deliveredCount: number;
  letterFragmentsGained: number;
  /** 보스별 처치 여부 (engine.json game.bosses 순서) — 처치한 보스만 재소환을 건너뛴다 */
  bossKilled: boolean[];
  /** 이번 판 파괴 보상으로 지급한 기념 우표 수 (판당 상한 rewardStampCapPerRun 판정) */
  destructStampsThisRun: number;
  /** 이번 판 소포 배달로 지급한 기념 우표 수 (판당 상한 stampCapPerRun 판정) */
  parcelStampsThisRun: number;
  /** 이 런에 이미 쓴 복구 횟수 (0~MAX_RUN_RESUMES) — 3번째 복구를 막는다 */
  resumeCount: number;
  /** 이번 판에서 광고 부활을 이미 썼는지 — v3 필수 필드(구 v2 기록은 true 로 마이그레이션) */
  reviveAdUsed: boolean;
  /** 이번 판에서 결과 2배 광고를 이미 썼는지 — v3 필수 필드(구 v2 기록은 true 로 마이그레이션) */
  doubleAdUsed: boolean;
  /** 숙련 의뢰 추적 카운터 */
  mastery: RunCheckpointMastery;
}

/** 검증에 쓰는 현재 설정값 — 엔진 밖(설정)에서 온 유효 ID·상한만 받는다. */
export interface CheckpointRules {
  characterIds: readonly string[];
  stageIds: readonly string[];
  weaponIds: readonly string[];
  passiveIds: readonly string[];
  weaponMaxLevel: number;
  passiveMaxLevel: number;
  weaponSlots: number;
  passiveSlots: number;
  /** 특급 배달(5분) 모드 id — 체크포인트 mode 허용값 */
  quickModeId: string;
  /** 특급 배달 무기 슬롯 상한 — 특급 체크포인트는 이 값으로 검증한다 */
  quickWeaponSlots: number;
  /** 특급 배달 제한 시간(초) — 특급 체크포인트 elapsedSec 상한 */
  quickRunDurationSec: number;
  banishPerRun: number;
  skipPerRun: number;
  /** engine.json game.bosses 길이 — bossKilled 배열 길이 검증 */
  bossCount: number;
  /** 판당 파괴 보상 우표 상한 / 판당 소포 배달 우표 상한 */
  destructStampCapPerRun: number;
  parcelStampCapPerRun: number;
  /** 복구를 허용하는 최대 경과 시간(초) — 연장 근무를 넉넉히 포함한 상한 */
  maxElapsedSec: number;
}

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isIntIn(v: unknown, min: number, max: number): boolean {
  return typeof v === 'number' && Number.isFinite(v) && Number.isInteger(v) && v >= min && v <= max;
}

function isNumIn(v: unknown, min: number, max: number): boolean {
  return typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
}

function isStringArray(v: unknown): v is string[] {
  return Array.isArray(v) && v.every((x) => typeof x === 'string' && x.length > 0);
}

/** 장비 목록 검증: 중복 없음 · 유효 ID · 1~최대 레벨 · 슬롯 수 이하 */
function readSlots(
  raw: unknown, ids: readonly string[], maxLevel: number, slots: number,
): RunCheckpointSlot[] | null {
  if (!Array.isArray(raw) || raw.length > slots) return null;
  const out: RunCheckpointSlot[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!isObj(item)) return null;
    const id = item.id;
    const level = item.level;
    if (typeof id !== 'string' || !ids.includes(id) || seen.has(id)) return null;
    if (!isIntIn(level, 1, maxLevel)) return null;
    seen.add(id);
    out.push({ id, level: level as number });
  }
  return out;
}

/**
 * 무기 목록 검증 — readSlots 규칙 + 첫 획득 시각(firstSec) 은 0 이상 저장 시각 이하.
 * firstSec 이 없거나 범위 밖인 기록은 폐기한다(복구 판 DPS 를 0초 근사로 되돌리지 않는다).
 */
function readWeaponSlots(
  raw: unknown, rules: CheckpointRules, elapsed: number, slots: number,
): RunCheckpointWeaponSlot[] | null {
  if (!Array.isArray(raw) || raw.length > slots) return null;
  const out: RunCheckpointWeaponSlot[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!isObj(item)) return null;
    const id = item.id;
    const level = item.level;
    const firstSec = item.firstSec;
    if (typeof id !== 'string' || !rules.weaponIds.includes(id) || seen.has(id)) return null;
    if (!isIntIn(level, 1, rules.weaponMaxLevel)) return null;
    if (!isNumIn(firstSec, 0, elapsed)) return null;
    seen.add(id);
    out.push({ id, level: level as number, firstSec: firstSec as number });
  }
  return out;
}

/** 'w:<무기 id>' / 'p:<패시브 id>' 형태의 카드 제외 목록 — engine.json 에 있는 id 인지 확인한다 */
function readBanishedIds(raw: unknown, rules: CheckpointRules): string[] | null {
  if (!isStringArray(raw)) return null;
  const out: string[] = [];
  for (const id of raw) {
    const m = /^([wp]):(.+)$/.exec(id);
    if (!m) return null;
    const ids = m[1] === 'w' ? rules.weaponIds : rules.passiveIds;
    if (!ids.includes(m[2])) return null;
    if (!out.includes(id)) out.push(id);
  }
  return out;
}

/** 보스별 처치 여부 — engine.json bosses 길이와 같은 boolean 배열만 받는다 (현재 8종 — PR #127) */
function readBossKilled(raw: unknown, rules: CheckpointRules): boolean[] | null {
  if (!Array.isArray(raw) || raw.length !== rules.bossCount) return null;
  const out: boolean[] = [];
  for (const v of raw) {
    if (typeof v !== 'boolean') return null;
    out.push(v);
  }
  return out;
}

/** 숙련 의뢰 카운터 검증: 0 이상 정수 7개. 없거나 어긋나면 null. */
function readMastery(raw: unknown): RunCheckpointMastery | null {
  if (!isObj(raw)) return null;
  const out: RunCheckpointMastery = {
    parcelsDelivered: 0, parcelsOpened: 0, hitsTaken: 0, missionsCleared: 0,
    banishesUsed: 0, skipsUsed: 0, evolutions: 0,
  };
  for (const key of Object.keys(out) as (keyof RunCheckpointMastery)[]) {
    const v = raw[key];
    if (!isIntIn(v, 0, 1000000)) return null;
    out[key] = v as number;
  }
  return out;
}

/**
 * 체크포인트 원본을 검증해 정규화한다. 하나라도 어긋나면 null(폐기).
 * 크래시 없이 조용히 버리는 것이 원칙이므로 예외를 던지지 않는다.
 */
export function sanitizeRunCheckpoint(raw: unknown, rules: CheckpointRules): RunCheckpoint | null {
  if (!isObj(raw)) return null;
  // 버전 불일치(구버전 v1·누락·문자열)는 폐기 — 형식이 다르면 필드 의미를 신뢰할 수 없다
  // v2 는 v3 로 마이그레이션한다(필드 없는 구 기록 → reviveAdUsed·doubleAdUsed = true).
  const rawVersion = raw.version;
  if (rawVersion !== RUN_CHECKPOINT_VERSION && rawVersion !== RUN_CHECKPOINT_VERSION_V2) return null;
  const isV2 = rawVersion === RUN_CHECKPOINT_VERSION_V2;

  const { charId, stageId } = raw;
  if (typeof charId !== 'string' || !rules.characterIds.includes(charId)) return null;
  if (typeof stageId !== 'string' || !rules.stageIds.includes(stageId)) return null;
  // 배달 모드: 구 체크포인트(mode 없음)는 정규 — 모르는 값이면 폐기한다
  const mode = raw.mode === undefined ? RUN_MODE_NORMAL : raw.mode;
  if (mode !== RUN_MODE_NORMAL && mode !== rules.quickModeId) return null;
  const isQuickMode = mode === rules.quickModeId;
  if (typeof raw.overtime !== 'boolean') return null;
  // 특급 배달은 연장 근무가 없다 — 연장 중 저장된 기록은 정규 전용이므로 섞지 않는다
  if (isQuickMode && raw.overtime) return null;

  const elapsedSec = raw.elapsedSec;
  if (!isNumIn(elapsedSec, 0, rules.maxElapsedSec)) return null;
  const elapsed = elapsedSec as number;
  // 특급 배달은 제한 시간(300초) 안에서만 저장된다
  if (isQuickMode && elapsed > rules.quickRunDurationSec) return null;

  const overtimeStartSec = raw.overtimeStartSec;
  if (!isNumIn(overtimeStartSec, 0, elapsed)) return null;
  if (!raw.overtime && overtimeStartSec !== 0) return null;
  if (!isIntIn(raw.overtimeAwardStamps, 0, 100000)) return null;
  if (!raw.overtime && raw.overtimeAwardStamps !== 0) return null;

  if (!isIntIn(raw.rngState, 1, 0xffffffff)) return null;
  if (!isNumIn(raw.savedAt, 0, Number.MAX_SAFE_INTEGER)) return null;

  const maxHp = raw.maxHp;
  const hp = raw.hp;
  if (!isNumIn(maxHp, 1, 10000)) return null;
  // 체력 0 이하로 저장된 기록은 이미 끝난 런이다 — 복구하면 즉시 사망 상태가 된다
  if (!isNumIn(hp, 1, maxHp as number)) return null;

  if (!isIntIn(raw.level, 1, 99)) return null;
  if (!isNumIn(raw.nextExp, 1, 100000)) return null;
  if (!isNumIn(raw.exp, 0, (raw.nextExp as number) - 1e-6)) return null;

  const weapons = readWeaponSlots(raw.weapons, rules, elapsed,
    isQuickMode ? rules.quickWeaponSlots : rules.weaponSlots);
  if (weapons === null || weapons.length === 0) return null;
  const passives = readSlots(raw.passives, rules.passiveIds, rules.passiveMaxLevel, rules.passiveSlots);
  if (passives === null) return null;

  const evolvedIds = raw.evolvedIds;
  if (!isStringArray(evolvedIds)) return null;
  const ownedWeapons = new Set(weapons.map((w) => w.id));
  for (const id of evolvedIds) {
    // 진화는 보유한 무기에서만 일어난다 — 목록에 없는 무기의 진화 표시는 손상으로 본다
    if (!rules.weaponIds.includes(id) || !ownedWeapons.has(id)) return null;
  }

  const banishedIds = readBanishedIds(raw.banishedIds, rules);
  if (banishedIds === null) return null;
  if (!isIntIn(raw.banishLeft, 0, rules.banishPerRun)) return null;
  if (!isIntIn(raw.skipLeft, 0, rules.skipPerRun)) return null;
  // 잠금(고정) 잔여 횟수 — v3 선택 필드: 없으면 기본값, 있으면 0..LEVELUP_PIN_PER_RUN 정수만
  let pinLeft: number;
  if (raw.pinLeft === undefined) {
    pinLeft = LEVELUP_PIN_PER_RUN;
  } else if (!isIntIn(raw.pinLeft, 0, LEVELUP_PIN_PER_RUN)) {
    return null;
  } else {
    pinLeft = raw.pinLeft as number;
  }
  if (!isIntIn(raw.kills, 0, 100000000)) return null;
  if (!isIntIn(raw.runStamps, 0, 100000000)) return null;
  if (!isIntIn(raw.deliveredCount, 0, 1000000)) return null;
  if (!isIntIn(raw.letterFragmentsGained, 0, 1000000)) return null;

  const bossKilled = readBossKilled(raw.bossKilled, rules);
  if (bossKilled === null) return null;
  // 판당 상한을 넘겨 저장된 값은 상한 초과 파밍의 흔적이므로 폐기한다
  if (!isIntIn(raw.destructStampsThisRun, 0, rules.destructStampCapPerRun)) return null;
  if (!isIntIn(raw.parcelStampsThisRun, 0, rules.parcelStampCapPerRun)) return null;
  if (!isIntIn(raw.resumeCount, 0, MAX_RUN_RESUMES)) return null;
  // v3 필수 필드 — 광고 부활·2배 사용 여부. v2 구 기록은 「이미 씀(true)」으로 마이그레이션해
  // 복구로 판당 1회가 리셋되지 않게 한다. v3 에서 빠졌거나 불리언이 아니면 폐기.
  let reviveAdUsed: boolean;
  let doubleAdUsed: boolean;
  if (isV2) {
    reviveAdUsed = true;
    doubleAdUsed = true;
  } else {
    if (typeof raw.reviveAdUsed !== 'boolean' || typeof raw.doubleAdUsed !== 'boolean') return null;
    reviveAdUsed = raw.reviveAdUsed;
    doubleAdUsed = raw.doubleAdUsed;
  }

  // 숙련 의뢰 카운터: v2 부터 필수 — 없거나 틀리면 폐기
  const mastery = readMastery(raw.mastery);
  if (mastery === null) return null;
  // 개연성 검증 — 경과 시간으로 도달 불가능한 조작 수치 폐기 (상한은 실측보다 넉넉히)
  if ((raw.level as number) > 5 + elapsed / 4) return null;
  if ((raw.kills as number) > 200 + elapsed * 30) return null;
  if ((raw.runStamps as number) > 500 + elapsed * 2) return null;
  if ((raw.deliveredCount as number) > 20 + elapsed / 10) return null;
  if ((raw.letterFragmentsGained as number) > 20 + elapsed / 20) return null;
  if (bossKilled.filter(Boolean).length > 1 + elapsed / 180) return null;
  if (mastery.hitsTaken > 100 + elapsed * 2) return null;
  if (mastery.parcelsDelivered > 20 + elapsed / 10) return null;
  if (mastery.evolutions > weapons.length) return null;
  for (const id of evolvedIds) {
    const w = weapons.find((x) => x.id === id);
    if (!w || w.level < rules.weaponMaxLevel) return null;
  }

  return {
    version: RUN_CHECKPOINT_VERSION,
    savedAt: raw.savedAt as number,
    charId,
    stageId,
    mode,
    overtime: raw.overtime,
    overtimeStartSec: overtimeStartSec as number,
    overtimeAwardStamps: raw.overtimeAwardStamps as number,
    elapsedSec: elapsed,
    rngState: raw.rngState as number,
    hp: hp as number,
    maxHp: maxHp as number,
    level: raw.level as number,
    exp: raw.exp as number,
    nextExp: raw.nextExp as number,
    weapons,
    passives,
    evolvedIds: evolvedIds.slice(),
    banishedIds,
    banishLeft: raw.banishLeft as number,
    skipLeft: raw.skipLeft as number,
    pinLeft,
    kills: raw.kills as number,
    runStamps: raw.runStamps as number,
    deliveredCount: raw.deliveredCount as number,
    letterFragmentsGained: raw.letterFragmentsGained as number,
    bossKilled,
    destructStampsThisRun: raw.destructStampsThisRun as number,
    parcelStampsThisRun: raw.parcelStampsThisRun as number,
    resumeCount: raw.resumeCount as number,
    reviveAdUsed,
    doubleAdUsed,
    mastery,
  };
}

/** 경과 시간 ←→ MM:SS (60분 이상은 분이 두 자리를 넘어도 그대로 표기) */
export function formatElapsed(sec: number): string {
  const total = Math.max(0, Math.floor(sec));
  const mm = Math.floor(total / 60);
  const ss = total % 60;
  return (mm < 10 ? '0' : '') + mm + ':' + (ss < 10 ? '0' : '') + ss;
}

/**
 * 체크포인트 읽기/쓰기/폐기. localStorage 접근 예외(사생활 보호 모드·용량 초과)도
 * 게임을 멈추지 않고 false/null 로 흘린다 — 런 자체는 체크포인트 없이 계속된다.
 */
export class RunCheckpointStore {
  constructor(private readonly rules: CheckpointRules) {}

  /** 유효한 체크포인트만 돌려준다. 무효한 값은 조용히 폐기(삭제)한다. */
  read(): RunCheckpoint | null {
    let raw: string | null = null;
    try {
      raw = AppStorage.getItem(RUN_CHECKPOINT_KEY);
    } catch (_) {
      return null;
    }
    if (raw === null) return null;
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch (_) {
      this.clear(); // 손상 JSON → 폐기
      return null;
    }
    // 미래 버전은 이 코드가 해석할 수 없다 — 원본 보호를 위해 지우지 않고 무시만 한다
    if (isObj(parsed) && typeof parsed.version === 'number'
      && parsed.version > RUN_CHECKPOINT_VERSION) return null;
    const cp = sanitizeRunCheckpoint(parsed, this.rules);
    if (cp === null) {
      this.clear();
      return null;
    }
    return cp;
  }

  write(cp: RunCheckpoint): boolean {
    try {
      AppStorage.setItem(RUN_CHECKPOINT_KEY, JSON.stringify(cp));
      return true;
    } catch (_) {
      return false;
    }
  }

  clear(): void {
    try {
      AppStorage.removeItem(RUN_CHECKPOINT_KEY);
    } catch (_) { /* 저장 불가 환경 무시 */ }
  }

  /** 저장된 원본 문자열을 그대로 읽는다 — 검증 스위트가 스키마 필드를 직접 확인할 때 쓴다 */
  raw(): string | null {
    try {
      return AppStorage.getItem(RUN_CHECKPOINT_KEY);
    } catch (_) {
      return null;
    }
  }
}
