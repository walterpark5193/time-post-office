/**
 * [MODULE: src/save/RunCheckpoint.ts]
 * 「이어서 배달」 체크포인트형 런 복구 — 메타 세이브(SaveManager)와 **키를 완전히 분리**한
 * 별도 저장소에 최소 런 상태(~20필드)만 남긴다.
 *
 *   · 전체 SoA 풀/158필드 스냅샷이 아니라 체크포인트형 복구다. 적·투사체·파티클·이펙트·
 *     파괴물·바닥 오브젝트 풀은 저장하지 않는다 (복구 뒤 현재 경과 시간의 웨이브 규칙으로
 *     새로 스폰된다).
 *   · version(1) 검증 + 필수 필드 타입·범위·무기/패시브 ID 유효성 검사를 통과한 기록만 쓴다.
 *     버전 불일치·손상 JSON·누락·범위 밖 필드는 크래시 없이 조용히 폐기한다(원본 보호를 위해
 *     미래 버전만은 지우지 않는다).
 *   · 저장 시점은 GameScene 이 정한다(레벨업 완료·1분 경계/15초 주기·일시정지). 이 모듈은
 *     읽기/쓰기/폐기와 검증만 담당하고 게임 수치·밸런스에 관여하지 않는다.
 */

/** 체크포인트 저장 키 — 메타 세이브 키(time_post_office_save_v1)와 별개 */
export const RUN_CHECKPOINT_KEY = 'time_post_office_run_checkpoint_v1';
/** 체크포인트 스키마 버전 — 형식이 바뀌면 올리고 sanitize 규칙도 함께 고친다 */
export const RUN_CHECKPOINT_VERSION = 1;

/**
 * 숙련 의뢰 추적 상태(추가 필드) — 복구한 런에서도 의뢰 판정이 어긋나지 않게 최소 카운터만 싣는다.
 * 이 필드가 없는 예전 v1 체크포인트도 그대로 읽는다(아래 CONSERVATIVE_MASTERY).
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

/**
 * mastery 가 없는 예전 체크포인트를 복구할 때 쓰는 값.
 * 이미 지나간 판에서 무슨 일이 있었는지 알 수 없으므로 "이미 깨졌다" 쪽으로 보수적으로 둔다 —
 * 뜯어보기·피격을 0으로 두면 조건을 지키지 않은 판에 보상을 주게 되기 때문이다.
 * (배달·임무·진화 횟수는 0이어도 목표를 일부러 덜어 주지 않을 뿐이라 안전하다.)
 */
export const CONSERVATIVE_MASTERY: RunCheckpointMastery = {
  parcelsDelivered: 0, parcelsOpened: 1, hitsTaken: 1, missionsCleared: 0,
  banishesUsed: 0, skipsUsed: 0, evolutions: 0,
};

export interface RunCheckpointSlot {
  /** engine.json game.weapons[].id / game.passives[].id */
  id: string;
  /** 1 이상 최대 레벨 이하 */
  level: number;
}

export interface RunCheckpoint {
  version: number;
  /** 저장 시각(epoch ms) — 표시·정렬용. 복구 판정에는 쓰지 않는다 */
  savedAt: number;
  charId: string;
  stageId: string;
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
  weapons: RunCheckpointSlot[];
  passives: RunCheckpointSlot[];
  /** 이번 판에 진화를 마친 무기 id — 없으면 복구 뒤 같은 무기를 다시 진화할 수 있다 */
  evolvedIds: string[];
  banishedIds: string[];
  banishLeft: number;
  skipLeft: number;
  kills: number;
  /** 이번 판 지급 누계(기념 우표·배달 완료 수·편지 조각) — 결과·검증 표시용 */
  runStamps: number;
  deliveredCount: number;
  letterFragmentsGained: number;
  /** 숙련 의뢰 추적 카운터 (v1 추가 필드 — 없으면 CONSERVATIVE_MASTERY) */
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
  banishPerRun: number;
  skipPerRun: number;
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

/** 'w:3' / 'p:1' 형태의 카드 제외 id — 실제 장비 인덱스 범위까지 확인한다 */
function readBanishedIds(raw: unknown, rules: CheckpointRules): string[] | null {
  if (!isStringArray(raw)) return null;
  const out: string[] = [];
  for (const id of raw) {
    const m = /^([wp]):(\d+)$/.exec(id);
    if (!m) return null;
    const idx = Number(m[2]);
    const limit = m[1] === 'w' ? rules.weaponIds.length : rules.passiveIds.length;
    if (!Number.isInteger(idx) || idx < 0 || idx >= limit) return null;
    if (!out.includes(id)) out.push(id);
  }
  return out;
}

/** 숙련 의뢰 카운터 검증: 0 이상 정수 5개. 없거나 어긋나면 null. */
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
  // 버전 불일치(구버전·누락·문자열)는 폐기 — 형식이 다르면 필드 의미를 신뢰할 수 없다
  if (raw.version !== RUN_CHECKPOINT_VERSION) return null;

  const { charId, stageId } = raw;
  if (typeof charId !== 'string' || !rules.characterIds.includes(charId)) return null;
  if (typeof stageId !== 'string' || !rules.stageIds.includes(stageId)) return null;
  if (typeof raw.overtime !== 'boolean') return null;

  const elapsedSec = raw.elapsedSec;
  if (!isNumIn(elapsedSec, 0, rules.maxElapsedSec)) return null;
  const elapsed = elapsedSec as number;

  const overtimeStartSec = raw.overtimeStartSec;
  if (!isNumIn(overtimeStartSec, 0, elapsed)) return null;
  if (!raw.overtime && overtimeStartSec !== 0) return null;
  if (!isIntIn(raw.overtimeAwardStamps, 0, 100000)) return null;
  if (!raw.overtime && raw.overtimeAwardStamps !== 0) return null;

  if (!isIntIn(raw.rngState, 0, 0xffffffff)) return null;
  if (!isNumIn(raw.savedAt, 0, Number.MAX_SAFE_INTEGER)) return null;

  const maxHp = raw.maxHp;
  const hp = raw.hp;
  if (!isNumIn(maxHp, 1, 100000)) return null;
  // 체력 0 이하로 저장된 기록은 이미 끝난 런이다 — 복구하면 즉시 사망 상태가 된다
  if (!isNumIn(hp, 1, maxHp as number)) return null;

  if (!isIntIn(raw.level, 1, 99)) return null;
  if (!isNumIn(raw.nextExp, 1, 100000)) return null;
  if (!isNumIn(raw.exp, 0, (raw.nextExp as number) - 1e-6)) return null;

  const weapons = readSlots(raw.weapons, rules.weaponIds, rules.weaponMaxLevel, rules.weaponSlots);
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
  if (!isIntIn(raw.kills, 0, 100000000)) return null;
  if (!isIntIn(raw.runStamps, 0, 100000000)) return null;
  if (!isIntIn(raw.deliveredCount, 0, 1000000)) return null;
  if (!isIntIn(raw.letterFragmentsGained, 0, 1000000)) return null;
  // 숙련 의뢰 카운터: 없으면(이 릴리스 이전 v1 체크포인트) 보수적 기본값, 있는데 틀렸으면 폐기
  let mastery: RunCheckpointMastery;
  if (raw.mastery === undefined) {
    mastery = { ...CONSERVATIVE_MASTERY };
  } else {
    const parsedMastery = readMastery(raw.mastery);
    if (parsedMastery === null) return null;
    mastery = parsedMastery;
  }

  return {
    version: RUN_CHECKPOINT_VERSION,
    savedAt: raw.savedAt as number,
    charId,
    stageId,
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
    kills: raw.kills as number,
    runStamps: raw.runStamps as number,
    deliveredCount: raw.deliveredCount as number,
    letterFragmentsGained: raw.letterFragmentsGained as number,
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
      raw = window.localStorage.getItem(RUN_CHECKPOINT_KEY);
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
      window.localStorage.setItem(RUN_CHECKPOINT_KEY, JSON.stringify(cp));
      return true;
    } catch (_) {
      return false;
    }
  }

  clear(): void {
    try {
      window.localStorage.removeItem(RUN_CHECKPOINT_KEY);
    } catch (_) { /* 저장 불가 환경 무시 */ }
  }

  /** 저장된 원본 문자열을 그대로 읽는다 — 검증 스위트가 스키마 필드를 직접 확인할 때 쓴다 */
  raw(): string | null {
    try {
      return window.localStorage.getItem(RUN_CHECKPOINT_KEY);
    } catch (_) {
      return null;
    }
  }
}
