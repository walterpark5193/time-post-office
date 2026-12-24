/**
 * QA B — 저장/진행 시스템 (RunCheckpoint · SaveManager · Journal · SkillTree · Stages)
 *   실행: npx esbuild tests/qa-save.test.ts --bundle --platform=node --format=esm \
 *           --outfile=/tmp/qa-save.mjs && node --test /tmp/qa-save.mjs
 *
 * 원칙: 실제 API·engine.json 값 기준. 손상/악용 입력은 크래시 없이 폐기·정제돼야 한다.
 * 현재 동작이 스펙과 어긋나는 지점은 `BUG:` 주석과 함께 현행 동작으로 고정(characterization)해
 * 수정 시 테스트가 먼저 깨지게 한다.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import engineConfig from '../src/config/engine.json';
import {
  sanitizeRunCheckpoint, formatElapsed, RunCheckpointStore,
  RUN_CHECKPOINT_KEY, RUN_CHECKPOINT_VERSION, RUN_MODE_NORMAL, MAX_RUN_RESUMES,
  type CheckpointRules, type RunCheckpoint,
} from '../src/save/RunCheckpoint.ts';
import { SaveManager, createDefaultDiscovered } from '../src/save/SaveManager.ts';
import { AppStorage, APP_STORAGE_KEYS } from '../src/save/AppStorage.ts';
import { LETTERS } from '../src/game/Letters.ts';
import { MASTERY_CONTRACTS } from '../src/game/Mastery.ts';
import {
  ACHIEVEMENTS, ACHIEVEMENT_REWARD_TOTAL, achievementById, buildRecordView,
  commitClear, commitRun, createDefaultAchievements, createDefaultRecords,
  createStageRecord, findNewlyUnlocked, formatClock, formatDuration, formatProgress,
  sanitizeAchievements, sanitizeRecords,
} from '../src/game/Journal.ts';
import {
  LEGEND_COST, LEGEND_LOCK_REASON, LEGEND_MAX_LEVEL, NEED_PREV_REASON, NEED_TRUNK_REASON,
  SKILL_TREE, branchNodeIds, branchTierId, isLegendId, isLegendRevealed,
  isSkillNodeRevealed, legendDef, legendLockReason, skillCosts, skillNodeLockReason,
  skillNodeParentId, skillNodeSlot,
} from '../src/game/SkillTree.ts';
import {
  STAGES, STAGE_IDS, STAGE_STORAGE_KEY, STAGE_UNLOCK_STORAGE_KEY,
  BGM_STORAGE_KEY, SFX_STORAGE_KEY, EFFECT_DIM_STORAGE_KEY,
  DAMAGE_NUMBER_STORAGE_KEY, SCREEN_SHAKE_STORAGE_KEY, JUICE_FX_STORAGE_KEY,
} from '../src/game/Stages.ts';

// Node 에는 window/document 가 없다 — exportCode(btoa/atob)·scheduleSave(리스너)용 최소 스텁
const g = globalThis as any;
g.window ??= { btoa: g.btoa, atob: g.atob, addEventListener: () => {} };
g.document ??= { addEventListener: () => {}, hidden: false };

const game = (engineConfig as any).game;
let keySeq = 0;
function newSaveManager(fragmentsPerLetter = 5): SaveManager {
  const n = ++keySeq;
  return new SaveManager({
    storageKey: `qa_save_${n}`, backupKey: `qa_save_${n}_backup`,
    currentVersion: 8, corruptTestStashKey: `qa_save_${n}_stash`,
  } as any, fragmentsPerLetter);
}
const saveKeyOf = (sm: SaveManager) => `qa_save_${keySeq}`; // 직전 생성분 (load 테스트 전용)

/* ================= RunCheckpoint ================= */

const rules: CheckpointRules = {
  characterIds: game.characters.map((c: any) => c.id),
  stageIds: STAGE_IDS,
  weaponIds: game.weapons.map((w: any) => w.id),
  passiveIds: game.passives.map((p: any) => p.id),
  weaponMaxLevel: game.weaponMaxLevel,
  passiveMaxLevel: game.passiveMaxLevel,
  weaponSlots: game.weaponSlots,
  passiveSlots: game.passiveSlots,
  quickModeId: game.quickMode.id,
  quickWeaponSlots: game.quickMode.weaponSlots,
  quickRunDurationSec: game.quickMode.runDurationSec,
  banishPerRun: game.levelUp.banishPerRun,
  skipPerRun: game.levelUp.skipPerRun,
  bossCount: game.bosses.length,
  destructStampCapPerRun: game.destructibles.rewardStampCapPerRun,
  parcelStampCapPerRun: game.addresseeParcel.stampCapPerRun,
  maxElapsedSec: game.runDurationSec + 3600,
};
const W0 = rules.weaponIds[0], W1 = rules.weaponIds[1], P0 = rules.passiveIds[0];

function validCp(over: Record<string, unknown> = {}): any {
  return {
    version: RUN_CHECKPOINT_VERSION, savedAt: 1_700_000_000_000,
    charId: rules.characterIds[0], stageId: 'hq', mode: RUN_MODE_NORMAL,
    overtime: false, overtimeStartSec: 0, overtimeAwardStamps: 0,
    elapsedSec: 300, rngState: 12345, hp: 80, maxHp: 100,
    level: 10, exp: 5, nextExp: 50,
    weapons: [{ id: W0, level: 3, firstSec: 0 }, { id: W1, level: 1, firstSec: 120 }],
    passives: [{ id: P0, level: 2 }],
    evolvedIds: [], banishedIds: [], banishLeft: 3, skipLeft: 2, pinLeft: 3,
    kills: 500, runStamps: 20, deliveredCount: 2, letterFragmentsGained: 1,
    bossKilled: Array(rules.bossCount).fill(false),
    destructStampsThisRun: 4, parcelStampsThisRun: 6, resumeCount: 1,
    reviveAdUsed: false, doubleAdUsed: false,
    mastery: { parcelsDelivered: 2, parcelsOpened: 1, hitsTaken: 3, missionsCleared: 1, banishesUsed: 2, skipsUsed: 1, evolutions: 0 },
    ...over,
  };
}
const bad = (over: Record<string, unknown>) =>
  assert.equal(sanitizeRunCheckpoint(validCp(over), rules), null, JSON.stringify(over));

test('checkpoint: 유효 기록 통과 + 필드 보존', () => {
  const cp = sanitizeRunCheckpoint(validCp(), rules)!;
  assert.ok(cp);
  assert.equal(cp.version, RUN_CHECKPOINT_VERSION); assert.equal(cp.version, 3); assert.equal(cp.elapsedSec, 300);
  assert.equal(cp.reviveAdUsed, false); assert.equal(cp.doubleAdUsed, false);
  assert.deepEqual(cp.weapons[0], { id: W0, level: 3, firstSec: 0 });
  assert.equal(cp.mastery.hitsTaken, 3);
});
test('checkpoint: 비객체/배열/null/문자열 폐기 (예외 없음)', () => {
  for (const raw of [null, undefined, 42, 'x', [], true, NaN])
    assert.equal(sanitizeRunCheckpoint(raw, rules), null);
});
test('checkpoint: 버전 불일치 폐기 (v1·v4·문자열·누락·소수) — v2 는 v3 로 마이그레이션', () => {
  for (const version of [0, 1, 4, 99, '2', 2.5, NaN, undefined, null]) bad({ version });
  // v2 구 기록(필드 없음) → v3 · reviveAdUsed·doubleAdUsed = true(이미 씀으로 간주)
  const legacy = validCp({ version: 2 });
  delete legacy.reviveAdUsed; delete legacy.doubleAdUsed;
  const migrated = sanitizeRunCheckpoint(legacy, rules)!;
  assert.ok(migrated);
  assert.equal(migrated.version, RUN_CHECKPOINT_VERSION);
  assert.equal(migrated.reviveAdUsed, true); assert.equal(migrated.doubleAdUsed, true);
  assert.equal(migrated.elapsedSec, 300);
  // v3 필수 필드 — 누락·불리언 아님 폐기
  const noField = validCp(); delete noField.reviveAdUsed;
  assert.equal(sanitizeRunCheckpoint(noField, rules), null);
  const noDouble = validCp(); delete noDouble.doubleAdUsed;
  assert.equal(sanitizeRunCheckpoint(noDouble, rules), null);
  bad({ reviveAdUsed: 'yes' }); bad({ doubleAdUsed: 1 }); bad({ reviveAdUsed: null });
});
test('checkpoint: mode 누락=정규, 모르는 값/null 폐기, 특급 허용', () => {
  const noMode = validCp(); delete noMode.mode;
  assert.equal(sanitizeRunCheckpoint(noMode, rules)!.mode, 'normal');
  assert.ok(sanitizeRunCheckpoint(validCp({ mode: rules.quickModeId, elapsedSec: 200 }), rules));
  for (const mode of ['hard', '', null, 0, 'NORMAL']) bad({ mode });
});
test('checkpoint: 캐릭터/스테이지 미등록 id 폐기', () => {
  bad({ charId: 'nobody' }); bad({ charId: 1 }); bad({ stageId: 'moon' }); bad({ stageId: '' });
});
test('checkpoint: 수치 필드 NaN/Infinity/문자열 폐기', () => {
  for (const f of ['elapsedSec', 'hp', 'maxHp', 'level', 'exp', 'nextExp', 'rngState',
    'savedAt', 'kills', 'runStamps', 'banishLeft', 'skipLeft', 'resumeCount'])
    for (const v of [NaN, Infinity, -Infinity, '10', null, undefined]) bad({ [f]: v });
});
test('checkpoint: 음수/범위초과 폐기', () => {
  bad({ elapsedSec: -1 }); bad({ elapsedSec: rules.maxElapsedSec + 1 });
  bad({ kills: -1 }); bad({ runStamps: -1 }); bad({ deliveredCount: -1 });
  bad({ letterFragmentsGained: 1_000_001 }); bad({ savedAt: -1 });
  bad({ level: 0 }); bad({ level: 100 }); bad({ level: 1.5 });
  bad({ level: 99 }); // 300초에 99레벨은 개연성 검증에서 폐기
  assert.ok(sanitizeRunCheckpoint(validCp({ level: 99, elapsedSec: rules.maxElapsedSec }), rules));
  assert.ok(sanitizeRunCheckpoint(validCp({ elapsedSec: rules.maxElapsedSec }), rules));
});
test('checkpoint: hp 경계 — 0/음수/maxHp 초과 폐기, 소수·만피 허용', () => {
  bad({ hp: 0 }); bad({ hp: 0.5 }); bad({ hp: -5 }); bad({ hp: 101 });
  bad({ maxHp: 0 }); bad({ maxHp: 10_001 });
  assert.ok(sanitizeRunCheckpoint(validCp({ hp: 1 }), rules));
  assert.ok(sanitizeRunCheckpoint(validCp({ hp: 100 }), rules));
});
test('checkpoint: exp 는 nextExp 미만이어야 한다', () => {
  bad({ exp: 50 }); bad({ exp: 51 }); bad({ exp: -1 }); bad({ nextExp: 0 });
  assert.ok(sanitizeRunCheckpoint(validCp({ exp: 49.9 }), rules));
});
test('checkpoint: rngState uint32 경계', () => {
  bad({ rngState: 0 }); // xorshift 고정점
  assert.ok(sanitizeRunCheckpoint(validCp({ rngState: 0xffffffff }), rules));
  bad({ rngState: 0x100000000 }); bad({ rngState: -1 }); bad({ rngState: 1.5 });
});
test('checkpoint: 무기 — 빈 목록/중복/미등록/레벨범위/firstSec 범위 폐기', () => {
  bad({ weapons: [] }); bad({ weapons: 'x' });
  bad({ weapons: [{ id: W0, level: 1, firstSec: 0 }, { id: W0, level: 2, firstSec: 0 }] });
  bad({ weapons: [{ id: 'nope', level: 1, firstSec: 0 }] });
  bad({ weapons: [{ id: W0, level: 0, firstSec: 0 }] });
  bad({ weapons: [{ id: W0, level: rules.weaponMaxLevel + 1, firstSec: 0 }] });
  bad({ weapons: [{ id: W0, level: 1.5, firstSec: 0 }] });
  bad({ weapons: [{ id: W0, level: 1 }] });                       // firstSec 누락
  bad({ weapons: [{ id: W0, level: 1, firstSec: 301 }] });       // elapsed 초과
  bad({ weapons: [{ id: W0, level: 1, firstSec: NaN }] });
  bad({ weapons: [null] }); bad({ weapons: [{ level: 1, firstSec: 0 }] });
});
test('checkpoint: 무기/패시브 슬롯 초과 폐기 (정규 기준)', () => {
  const many = rules.weaponIds.slice(0, rules.weaponSlots + 1)
    .map((id) => ({ id, level: 1, firstSec: 0 }));
  bad({ weapons: many });
  const manyP = rules.passiveIds.slice(0, rules.passiveSlots + 1).map((id) => ({ id, level: 1 }));
  bad({ passives: manyP });
  bad({ passives: [{ id: P0, level: rules.passiveMaxLevel + 1 }] });
  bad({ passives: [{ id: W0, level: 1 }] }); // 무기 id 를 패시브로
  assert.ok(sanitizeRunCheckpoint(validCp({ passives: [] }), rules));
});
test('checkpoint: 특급 — 시간/슬롯/연장근무 규칙이 정규와 다르다', () => {
  const q = { mode: rules.quickModeId };
  assert.ok(sanitizeRunCheckpoint(validCp({ ...q, elapsedSec: rules.quickRunDurationSec }), rules));
  bad({ ...q, elapsedSec: rules.quickRunDurationSec + 1 });
  bad({ ...q, elapsedSec: 200, overtime: true, overtimeStartSec: 100 });
  const five = rules.weaponIds.slice(0, rules.quickWeaponSlots + 1)
    .map((id) => ({ id, level: 1, firstSec: 0 }));
  if (rules.quickWeaponSlots < rules.weaponSlots) {
    bad({ ...q, elapsedSec: 200, weapons: five });
    assert.ok(sanitizeRunCheckpoint(validCp({ weapons: five }), rules)); // 정규는 허용
  }
});
test('checkpoint: 연장 근무 일관성 — 비연장인데 시작시각/지급우표 있으면 폐기', () => {
  bad({ overtimeStartSec: 10 }); bad({ overtimeAwardStamps: 5 });
  bad({ overtime: 'yes' });
  bad({ overtime: true, overtimeStartSec: 301 }); // elapsed 초과
  assert.ok(sanitizeRunCheckpoint(validCp(
    { overtime: true, overtimeStartSec: 250, overtimeAwardStamps: 10 }), rules));
});
test('checkpoint: evolvedIds — 보유 무기만, 미등록/미보유 폐기', () => {
  const maxed = [{ id: W0, level: rules.weaponMaxLevel, firstSec: 0 }];
  assert.ok(sanitizeRunCheckpoint(validCp({ weapons: maxed, evolvedIds: [W0] }), rules));
  bad({ evolvedIds: [W0] }); // 최대 레벨 아닌 무기의 진화 표시는 조작으로 폐기
  bad({ evolvedIds: [rules.weaponIds[5]] }); bad({ evolvedIds: ['nope'] });
  bad({ evolvedIds: 'x' }); bad({ evolvedIds: [1] }); bad({ evolvedIds: [''] });
});
test('checkpoint: banishedIds — w:/p: 접두+등록 id 만, 중복은 제거', () => {
  const cp = sanitizeRunCheckpoint(validCp(
    { banishedIds: [`w:${W0}`, `w:${W0}`, `p:${P0}`] }), rules)!;
  assert.deepEqual(cp.banishedIds, [`w:${W0}`, `p:${P0}`]);
  bad({ banishedIds: [W0] }); bad({ banishedIds: ['w:nope'] });
  bad({ banishedIds: [`p:${W0}`] }); bad({ banishedIds: ['x:' + W0] });
});
test('checkpoint: banish/skip 잔여는 판당 상한 이내', () => {
  bad({ banishLeft: rules.banishPerRun + 1 }); bad({ skipLeft: rules.skipPerRun + 1 });
  bad({ banishLeft: -1 }); bad({ skipLeft: 1.5 });
  assert.ok(sanitizeRunCheckpoint(validCp(
    { banishLeft: rules.banishPerRun, skipLeft: rules.skipPerRun }), rules));
});
test('checkpoint: pinLeft(잠금 잔여) 0..3 정수 · 누락 시 기본값 3', () => {
  bad({ pinLeft: 4 }); bad({ pinLeft: -1 }); bad({ pinLeft: 1.5 }); bad({ pinLeft: '3' }); bad({ pinLeft: null });
  for (const n of [0, 1, 2, 3]) assert.equal(sanitizeRunCheckpoint(validCp({ pinLeft: n }), rules)!.pinLeft, n);
  const legacy = validCp(); delete legacy.pinLeft;
  assert.equal(sanitizeRunCheckpoint(legacy, rules)!.pinLeft, 3);
});
test('checkpoint: bossKilled — 길이=보스 수, boolean 만', () => {
  bad({ bossKilled: Array(rules.bossCount - 1).fill(false) });
  bad({ bossKilled: Array(rules.bossCount + 1).fill(false) });
  bad({ bossKilled: Array(rules.bossCount).fill(0) });
  bad({ bossKilled: 'x' });
  const killed = Array(rules.bossCount).fill(false); killed[0] = true;
  assert.deepEqual(sanitizeRunCheckpoint(validCp({ bossKilled: killed }), rules)!.bossKilled, killed);
});
test('checkpoint: 판당 우표 상한·복구 횟수 상한 초과 폐기 (파밍 악용 차단)', () => {
  bad({ destructStampsThisRun: rules.destructStampCapPerRun + 1 });
  bad({ parcelStampsThisRun: rules.parcelStampCapPerRun + 1 });
  bad({ resumeCount: MAX_RUN_RESUMES + 1 }); bad({ resumeCount: -1 });
  assert.ok(sanitizeRunCheckpoint(validCp({ resumeCount: MAX_RUN_RESUMES }), rules));
});
test('checkpoint: mastery 필수 7카운터 — 누락/음수/소수/과대 폐기, 추가 필드 무시', () => {
  const m = validCp().mastery;
  bad({ mastery: undefined }); bad({ mastery: null }); bad({ mastery: [] });
  for (const k of Object.keys(m)) {
    const miss = { ...m }; delete miss[k]; bad({ mastery: miss });
    bad({ mastery: { ...m, [k]: -1 } }); bad({ mastery: { ...m, [k]: 1.5 } });
    bad({ mastery: { ...m, [k]: NaN } }); bad({ mastery: { ...m, [k]: 1_000_001 } });
  }
  const cp = sanitizeRunCheckpoint(validCp({ mastery: { ...m, hack: 999 } }), rules)!;
  assert.equal((cp.mastery as any).hack, undefined);
});
test('checkpoint: 악용 추가 필드는 출력에서 제거된다 (키 집합 고정)', () => {
  const cp = sanitizeRunCheckpoint(validCp(
    { commemorativeStamps: 999999, purchases: { all: true }, isAdmin: true }), rules)!;
  assert.deepEqual(Object.keys(cp).sort(), Object.keys(validCp()).sort());
  assert.equal((cp as any).commemorativeStamps, undefined);
});
test('checkpoint: 입력 원본을 변형하지 않고 배열을 복사한다', () => {
  const raw = validCp({ weapons: [{ id: W0, level: rules.weaponMaxLevel, firstSec: 0 }], evolvedIds: [W0] });
  const cp = sanitizeRunCheckpoint(raw, rules)!;
  cp.evolvedIds.push(W1); cp.bossKilled[0] = true; cp.weapons[0].level = 8;
  assert.deepEqual(raw.evolvedIds, [W0]); assert.equal(raw.bossKilled[0], false);
  assert.equal(raw.weapons[0].level, rules.weaponMaxLevel);
});
test('checkpoint 개연성: 경과 시간으로 불가능한 조작 수치 폐기', () => {
  bad({ kills: 100_000 });            // 300초 상한 200+9000
  bad({ runStamps: 100_000 });
  bad({ deliveredCount: 1000 });
  bad({ letterFragmentsGained: 1000 });
  bad({ bossKilled: Array(rules.bossCount).fill(true) }); // 300초에 전 보스 처치 불가
  bad({ mastery: { ...validCp().mastery, hitsTaken: 100_000 } });
  bad({ mastery: { ...validCp().mastery, evolutions: 99 } }); // 보유 무기 수 초과
  assert.ok(sanitizeRunCheckpoint(validCp({ kills: 9000, level: 80 }), rules));
});
test('checkpoint store: write→read 라운드트립, clear 후 null', () => {
  const store = new RunCheckpointStore(rules);
  store.clear(); assert.equal(store.read(), null);
  const cp = sanitizeRunCheckpoint(validCp(), rules)!;
  assert.equal(store.write(cp), true);
  assert.deepEqual(store.read(), cp);
  store.clear(); assert.equal(store.read(), null); assert.equal(store.raw(), null);
});
test('checkpoint store: 손상 JSON·구버전은 폐기(삭제), 미래 버전은 원본 보존', () => {
  const store = new RunCheckpointStore(rules);
  AppStorage.setItem(RUN_CHECKPOINT_KEY, '{broken');
  assert.equal(store.read(), null); assert.equal(store.raw(), null);
  AppStorage.setItem(RUN_CHECKPOINT_KEY, JSON.stringify(validCp({ version: 1 })));
  assert.equal(store.read(), null); assert.equal(store.raw(), null);
  const future = JSON.stringify(validCp({ version: RUN_CHECKPOINT_VERSION + 1 }));
  AppStorage.setItem(RUN_CHECKPOINT_KEY, future);
  assert.equal(store.read(), null); assert.equal(store.raw(), future); // 지우지 않음
  AppStorage.setItem(RUN_CHECKPOINT_KEY, JSON.stringify(validCp({ hp: -1 })));
  assert.equal(store.read(), null); assert.equal(store.raw(), null);
  store.clear();
});
test('formatElapsed: MM:SS 경계', () => {
  assert.equal(formatElapsed(0), '00:00'); assert.equal(formatElapsed(59.9), '00:59');
  assert.equal(formatElapsed(60), '01:00'); assert.equal(formatElapsed(900), '15:00');
  assert.equal(formatElapsed(3661), '61:01'); assert.equal(formatElapsed(-5), '00:00');
});

/* ================= SaveManager: migrate ================= */

test('migrate: null/비객체/배열은 기본값', () => {
  const sm = newSaveManager();
  for (const raw of [null, undefined, 42, 'x', true]) {
    const d = sm.migrate(raw);
    assert.equal(d.version, 8); assert.equal(d.selectedCharacter, 'minjun');
    assert.deepEqual(d.unlockedCharacters, ['minjun']); assert.equal(d.commemorativeStamps, 0);
  }
});
test('migrate v0: stamps/runs/showGrid 승계', () => {
  const d = newSaveManager().migrate({ stamps: 42, runs: 3, showGrid: true });
  assert.equal(d.commemorativeStamps, 42); assert.equal(d.benchRunsCompleted, 3);
  assert.equal(d.settings.showSpatialGrid, true); assert.equal(d.version, 8);
});
test('migrate v1: stamps→commemorativeStamps, runs→benchRunsCompleted', () => {
  const d = newSaveManager().migrate({ version: 1, stamps: 77, runs: 2, showGrid: false });
  assert.equal(d.commemorativeStamps, 77); assert.equal(d.benchRunsCompleted, 2);
  assert.equal(d.settings.spamPopupEnabled, false);
});
test('migrate v2: 우표·설정 보존 + 캐릭터 필드 기본값 병합', () => {
  const d = newSaveManager().migrate({ version: 2, commemorativeStamps: 55,
    benchRunsCompleted: 1, settings: { showSpatialGrid: true, spamPopupEnabled: true } });
  assert.equal(d.commemorativeStamps, 55); assert.equal(d.settings.spamPopupEnabled, true);
  assert.deepEqual(d.unlockedCharacters, ['minjun']); assert.equal(d.totalRuns, 0);
});
test('migrate v3: 해금/선택/누적 보존 + permanentUpgrades 병합', () => {
  const d = newSaveManager().migrate({ version: 3, commemorativeStamps: 9,
    unlockedCharacters: ['minjun', 'nova'], selectedCharacter: 'nova',
    totalRuns: 10, totalClears: 2, bestSurvivalSec: 800 });
  assert.equal(d.selectedCharacter, 'nova'); assert.equal(d.totalClears, 2);
  assert.deepEqual(d.permanentUpgrades, {});
});
test('migrate v4: permanentUpgrades 보존 + records/achievements 병합, 레거시 기록 시드', () => {
  const d = newSaveManager().migrate({ version: 4, commemorativeStamps: 9,
    permanentUpgrades: { attack: 3 }, totalClears: 2, bestSurvivalSec: 700 });
  assert.deepEqual(d.permanentUpgrades, { attack: 3 });
  assert.equal(d.records.stages[STAGES[0].id].clears, 2);
  assert.equal(d.records.stages[STAGES[0].id].bestSurvivalSec, 700);
  assert.deepEqual(d.achievements, { unlocked: {} });
});
test('migrate v5: records/achievements 보존 + letters 병합 (시드 재실행 없음)', () => {
  const records = createDefaultRecords();
  records.stages.hanyang = { ...createStageRecord(), clears: 1, bestSurvivalSec: 900 };
  const d = newSaveManager().migrate({ version: 5, records, totalClears: 5, bestSurvivalSec: 900,
    achievements: { unlocked: { first_shift: '2026-01-01' } } });
  assert.equal(d.records.stages.hanyang.clears, 1);
  assert.equal(d.records.stages[STAGES[0].id], undefined); // 이미 기록 있으면 시드 안 함
  assert.equal(d.achievements.unlocked.first_shift, '2026-01-01');
  assert.deepEqual(d.letters, { completed: [], fragments: 0 });
});
test('migrate v6: letters 보존 + mastery 병합', () => {
  const d = newSaveManager().migrate({ version: 6,
    letters: { completed: [LETTERS[0].id, 'bogus_letter'], fragments: 3 } });
  assert.deepEqual(d.letters, { completed: [LETTERS[0].id], fragments: 3 }); // 미지 편지 제거
  assert.deepEqual(d.mastery, { completed: {} });
});
test('migrate v7: mastery 보존 + discovered 빈 목록 병합', () => {
  const id = MASTERY_CONTRACTS[0].id;
  const d = newSaveManager().migrate({ version: 7,
    mastery: { completed: { [id]: '2026-01-01T00:00:00Z', bogus_quest: '2026-01-01' } } });
  assert.deepEqual(d.mastery.completed, { [id]: '2026-01-01T00:00:00Z' });
  assert.deepEqual(d.discovered, createDefaultDiscovered());
});
test('migrate v8: 전 필드 라운드트립 (기본값 저장→마이그레이션 동일)', () => {
  const sm = newSaveManager();
  const orig = sm.createDefault();
  orig.commemorativeStamps = 321; orig.totalRuns = 7;
  const d = sm.migrate(JSON.parse(JSON.stringify(orig)));
  assert.equal(d.commemorativeStamps, 321); assert.equal(d.totalRuns, 7);
  assert.deepEqual(d.discovered, orig.discovered);
});
test('migrate: 각 구버전에서 우표가 사라지지 않는다 (v0~v8)', () => {
  const sm = newSaveManager();
  for (let v = 0; v <= 8; v++) {
    const raw: any = v <= 1 ? { version: v, stamps: 100 + v }
      : { version: v, commemorativeStamps: 100 + v };
    assert.equal(sm.migrate(raw).commemorativeStamps, 100 + v, `v${v}`);
    assert.equal(sm.migrate(raw).version, 8);
  }
});
test('migrate: 음수/NaN/Infinity/문자열 수치 정제', () => {
  const d = newSaveManager().migrate({ version: 8, commemorativeStamps: -5,
    totalRuns: NaN, totalClears: Infinity, bestSurvivalSec: '900',
    benchRunsCompleted: -2, permanentUpgrades: { a: -1, b: 2.7, c: '3', d: NaN, e: 0 } });
  assert.equal(d.commemorativeStamps, 0); assert.equal(d.totalRuns, 0);
  assert.equal(d.totalClears, 0); assert.equal(d.bestSurvivalSec, 0);
  assert.equal(d.benchRunsCompleted, 0);
  assert.deepEqual(d.permanentUpgrades, { b: 2 }); // 양수만, 내림
});
test('migrate: 소수 우표/횟수는 내림, bestSurvivalSec 소수는 유지', () => {
  const d = newSaveManager().migrate({ version: 8, commemorativeStamps: 10.9,
    totalRuns: 3.9, bestSurvivalSec: 612.5 });
  assert.equal(d.commemorativeStamps, 10); assert.equal(d.totalRuns, 3);
  assert.equal(d.bestSurvivalSec, 612.5);
});
test('migrate: unlockedCharacters 정제 — 비문자열 제거, minjun 보장, 선택 검증', () => {
  const sm = newSaveManager();
  assert.deepEqual(sm.migrate({ version: 8, unlockedCharacters: [] }).unlockedCharacters, ['minjun']);
  assert.deepEqual(sm.migrate({ version: 8, unlockedCharacters: 'nova' }).unlockedCharacters, ['minjun']);
  assert.deepEqual(sm.migrate({ version: 8,
    unlockedCharacters: ['nova', 42, '', null] }).unlockedCharacters, ['minjun', 'nova']);
  // 해금 안 된 캐릭터 선택은 minjun 으로 되돌린다
  assert.equal(sm.migrate({ version: 8, unlockedCharacters: ['minjun'],
    selectedCharacter: 'nova' }).selectedCharacter, 'minjun');
  assert.equal(sm.migrate({ version: 8, selectedCharacter: 42 }).selectedCharacter, 'minjun');
});
test('migrate: unlockedCharacters 중복 제거 + 형식 검증', () => {
  const d = newSaveManager().migrate({ version: 8,
    unlockedCharacters: ['nova', 'nova', 'minjun', 'minjun', 'BAD ID!', 'x'.repeat(40)] });
  assert.deepEqual(d.unlockedCharacters, ['nova', 'minjun']);
});
test('migrate: discovered 정제 — 중복/빈값/비문자열 제거, 미지 kind 무시', () => {
  const d = newSaveManager().migrate({ version: 8, discovered: {
    weapons: [W0, W0, '', 42, W1], enemies: 'x', bogus: ['a'] } });
  assert.deepEqual(d.discovered.weapons, [W0, W1]);
  assert.deepEqual(d.discovered.enemies, []);
  assert.equal((d.discovered as any).bogus, undefined);
});
test('migrate: discovered.evolutions 의 evo: 접두 id 보존 (재접속 시 진화 발견 유지)', () => {
  const d = newSaveManager().migrate({ version: 8, discovered: {
    evolutions: ['evo:' + W0, 'evo:' + W0, 'evo:BAD ID!', 'fuse:' + W0, W1],
    weapons: ['evo:' + W0] } });
  assert.deepEqual(d.discovered.evolutions, ['evo:' + W0, W1]);
  // 진화 외 종류는 접두 id를 허용하지 않는다
  assert.deepEqual(d.discovered.weapons, []);
});
test('migrate: purchases 는 boolean 키만 보존, 없으면 필드 자체가 없다', () => {
  const sm = newSaveManager();
  assert.equal(sm.migrate({ version: 8 }).purchases, undefined);
  assert.deepEqual(sm.migrate({ version: 8,
    purchases: { a: true, b: 'yes', c: false } }).purchases, { a: true, c: false });
  assert.equal(sm.migrate({ version: 8, purchases: [] }).purchases, undefined);
});
test('migrate: 악용 추가 필드 제거, settings 강제 boolean', () => {
  const d = newSaveManager().migrate({ version: 8, isAdmin: true,
    settings: { showSpatialGrid: 'yes' }, lastCardChoice: 42 });
  assert.equal((d as any).isAdmin, undefined);
  assert.equal(d.settings.showSpatialGrid, true);
  assert.equal(d.settings.spamPopupEnabled, false);
  assert.equal(d.lastCardChoice, 'none');
});

/* ================= SaveManager: load/save ================= */

test('load: 저장 없음 → default + 즉시 저장', () => {
  const sm = newSaveManager();
  assert.equal(sm.load().status, 'default');
  assert.ok(AppStorage.getItem(saveKeyOf(sm)));
  assert.equal(sm.load().status, 'ok'); // 방금 저장한 v8 재로드
});
test('load: 손상 JSON → corrupted + 원본 백업 + 기본값 복구', () => {
  const sm = newSaveManager(); const key = saveKeyOf(sm);
  AppStorage.setItem(key, '{broken json');
  const r = sm.load();
  assert.equal(r.status, 'corrupted'); assert.ok(r.message.includes('백업'));
  assert.equal(sm.hasBackup(), true);
  assert.equal(AppStorage.getItem(key + '_backup'), '{broken json');
  assert.equal(sm.data.commemorativeStamps, 0);
  assert.equal(JSON.parse(AppStorage.getItem(key)!).version, 8); // 기본값으로 재저장
});
test('load: 비객체 JSON(배열/숫자/null)도 손상으로 처리', () => {
  for (const raw of ['[1,2]', '42', 'null', '"str"']) {
    const sm = newSaveManager();
    AppStorage.setItem(saveKeyOf(sm), raw);
    assert.equal(sm.load().status, 'corrupted', raw);
  }
});
test('load: 미래 버전 → 거부 + 쓰기 잠금 + 원본 보존', () => {
  const sm = newSaveManager(); const key = saveKeyOf(sm);
  const future = JSON.stringify({ version: 99, commemorativeStamps: 777 });
  AppStorage.setItem(key, future);
  const r = sm.load();
  assert.equal(r.status, 'futureVersion');
  assert.equal(sm.writeLockedFutureVersion, true);
  sm.data.commemorativeStamps = 1;
  assert.equal(sm.save(), false);                       // 덮어쓰기 차단
  assert.equal(AppStorage.getItem(key), future);        // 원본 그대로
});
test('load: 구버전 → migrated 상태 + 현재 버전으로 재저장', () => {
  const sm = newSaveManager(); const key = saveKeyOf(sm);
  AppStorage.setItem(key, JSON.stringify({ version: 3, commemorativeStamps: 64,
    unlockedCharacters: ['minjun', 'jesse'], selectedCharacter: 'jesse' }));
  const r = sm.load();
  assert.equal(r.status, 'migrated'); assert.ok(r.message.includes('v3'));
  assert.equal(sm.data.commemorativeStamps, 64);
  assert.equal(JSON.parse(AppStorage.getItem(key)!).version, 8);
});
test('save→load 라운드트립: 우표/강화/해금 유지', () => {
  const sm = newSaveManager(); const key = saveKeyOf(sm);
  sm.data.commemorativeStamps = 500;
  assert.equal(sm.buyUpgrade('attack', [50, 90]), true);
  assert.equal(sm.unlockCharacter('nova', 100), true);
  const sm2 = new SaveManager({ storageKey: key, backupKey: key + '_backup',
    currentVersion: 8, corruptTestStashKey: key + '_stash' } as any);
  assert.equal(sm2.load().status, 'ok');
  assert.equal(sm2.data.commemorativeStamps, 350);
  assert.equal(sm2.upgradeLevel('attack'), 1);
  assert.equal(sm2.isUnlocked('nova'), true);
});
test('stash: 최초 원본만 보관, restore 후 stash 비움', () => {
  const sm = newSaveManager(); const key = saveKeyOf(sm);
  assert.equal(sm.stashBeforeCorruptTest(), false); // 저장 없음
  sm.data.commemorativeStamps = 111; sm.save();
  assert.equal(sm.stashBeforeCorruptTest(), true);
  sm.data.commemorativeStamps = 222; sm.save();
  assert.equal(sm.stashBeforeCorruptTest(), false); // 두 번째는 덮지 않음
  assert.equal(sm.hasStash(), true);
  assert.equal(sm.restoreStash(), true);
  assert.equal(sm.data.commemorativeStamps, 111);
  assert.equal(sm.hasStash(), false);
  assert.equal(sm.restoreStash(), false);
  assert.ok(key.length > 0);
});

/* ================= SaveManager: 경제/해금 ================= */

test('buyUpgrade: 단계별 비용 차감, 최대 단계·잔액 부족 시 무차감 false', () => {
  const sm = newSaveManager(); sm.data.commemorativeStamps = 200;
  assert.equal(sm.buyUpgrade('attack', [50, 90, 135]), true);
  assert.equal(sm.data.commemorativeStamps, 150); assert.equal(sm.upgradeLevel('attack'), 1);
  assert.equal(sm.buyUpgrade('attack', [50, 90, 135]), true);
  assert.equal(sm.data.commemorativeStamps, 60);
  assert.equal(sm.buyUpgrade('attack', [50, 90, 135]), false); // 135 부족
  assert.equal(sm.data.commemorativeStamps, 60); assert.equal(sm.upgradeLevel('attack'), 2);
  sm.data.commemorativeStamps = 1000;
  assert.equal(sm.buyUpgrade('attack', [50, 90, 135]), true);
  assert.equal(sm.buyUpgrade('attack', [50, 90, 135]), false); // 최대 단계
  assert.equal(sm.buyUpgrade('attack', []), false);            // 비용표 없음
  assert.equal(sm.upgradeLevel('never_bought'), 0);
});
test('buyUpgrade: 잔액 정확히 비용과 같으면 구매 가능, 0원 비용 허용', () => {
  const sm = newSaveManager(); sm.data.commemorativeStamps = 50;
  assert.equal(sm.buyUpgrade('x', [50]), true); assert.equal(sm.data.commemorativeStamps, 0);
  assert.equal(sm.buyUpgrade('y', [0]), true); assert.equal(sm.upgradeLevel('y'), 1);
});
test('buyUpgrade: NaN/음수/Infinity 비용은 무차감 false (잔액 오염 차단)', () => {
  for (const cost of [NaN, -50, Infinity]) {
    const sm = newSaveManager(); sm.data.commemorativeStamps = 100;
    assert.equal(sm.buyUpgrade('x', [cost]), false);
    assert.equal(sm.data.commemorativeStamps, 100);
    assert.equal(sm.upgradeLevel('x'), 0);
    assert.equal(sm.unlockCharacter('nova', cost), false);
    assert.equal(sm.data.commemorativeStamps, 100);
  }
});
test('unlockCharacter/selectCharacter: 부족·이미해금·미해금 선택 차단', () => {
  const sm = newSaveManager(); sm.data.commemorativeStamps = 30;
  assert.equal(sm.unlockCharacter('nova', 100), false);
  assert.equal(sm.data.commemorativeStamps, 30); assert.equal(sm.isUnlocked('nova'), false);
  assert.equal(sm.unlockCharacter('minjun', 0), false); // 이미 해금
  assert.equal(sm.selectCharacter('nova'), false);
  sm.data.commemorativeStamps = 100;
  assert.equal(sm.unlockCharacter('nova', 100), true);
  assert.equal(sm.data.commemorativeStamps, 0);
  assert.equal(sm.selectCharacter('nova'), true);
  assert.equal(sm.data.selectedCharacter, 'nova');
});
test('addStamps: 내림·음수 클램프·디바운스 flush', () => {
  const sm = newSaveManager(); const key = saveKeyOf(sm);
  sm.addStamps(10.9); assert.equal(sm.data.commemorativeStamps, 10);
  sm.addStamps(-4); assert.equal(sm.data.commemorativeStamps, 6);
  sm.addStamps(-999); assert.equal(sm.data.commemorativeStamps, 0);
  sm.addStamps(7); sm.flushScheduledSave();
  assert.equal(JSON.parse(AppStorage.getItem(key)!).commemorativeStamps, 7);
});
test('addStamps: NaN/Infinity 무시, 1회 지급·잔액 상한', () => {
  const sm = newSaveManager(); sm.data.commemorativeStamps = 100;
  sm.addStamps(NaN); sm.addStamps(Infinity);
  assert.equal(sm.data.commemorativeStamps, 100);
  sm.addStamps(10_000_000);
  assert.equal(sm.data.commemorativeStamps, 100 + 20_000); // 1회 상한
  sm.data.commemorativeStamps = 999_999; sm.addStamps(20_000);
  assert.equal(sm.data.commemorativeStamps, 1_000_000);    // 잔액 상한
  sm.flushScheduledSave();
});
test('markDiscovered: 신규만 true, 중복·빈 id 는 false', () => {
  const sm = newSaveManager();
  assert.equal(sm.markDiscovered('weapons', W0), true);
  assert.equal(sm.markDiscovered('weapons', W0), false);
  assert.equal(sm.markDiscovered('weapons', ''), false);
  assert.equal(sm.markDiscovered('bosses', W0), true); // kind 별 독립
  sm.flushScheduledSave();
});

/* ================= SaveManager: import/export ================= */

test('export→import 라운드트립 (한글 포함 UTF-8 안전)', () => {
  const a = newSaveManager();
  a.data.commemorativeStamps = 432; a.data.lastCardChoice = '한글카드';
  a.data.permanentUpgrades = { attack: 2 };
  const code = a.exportCode();
  const b = newSaveManager();
  const r = b.importCode(code);
  assert.equal(r.fromVersion, 8); assert.equal(r.toVersion, 8);
  assert.equal(b.data.commemorativeStamps, 432);
  assert.equal(b.data.lastCardChoice, '한글카드');
  assert.equal(b.upgradeLevel('attack'), 2);
});
test('import: 공백 트림, 빈 코드·깨진 base64·비객체·미래 버전은 throw + 기존 데이터 유지', () => {
  const sm = newSaveManager(); sm.data.commemorativeStamps = 55;
  assert.throws(() => sm.importCode(''));
  assert.throws(() => sm.importCode('   '));
  assert.throws(() => sm.importCode('!!!not-base64!!!'));
  assert.throws(() => sm.importCode(g.btoa('[1,2]')));
  assert.throws(() => sm.importCode(g.btoa(JSON.stringify({ version: 99 }))));
  assert.equal(sm.data.commemorativeStamps, 55);
  const code = '  ' + sm.exportCode() + '\n';
  assert.equal(newSaveManager().importCode(code).toVersion, 8);
});
test('import: 구버전 코드는 마이그레이션해 복원', () => {
  const sm = newSaveManager();
  const code = g.btoa(JSON.stringify({ version: 1, stamps: 88, runs: 1 }));
  const r = sm.importCode(code);
  assert.equal(r.fromVersion, 1); assert.equal(sm.data.commemorativeStamps, 88);
});
test('import 보안: 가져온 purchases 불신(현재 기기분만 유지) + 잔액 동결', () => {
  const sm = newSaveManager();
  sm.data.commemorativeStamps = 100;
  (sm.data as any).purchases = { remove_ads: true };
  const incoming = { ...sm.createDefault(), commemorativeStamps: 99999,
    purchases: { stamp_pack: true, remove_ads: false } };
  sm.importCode(g.btoa(JSON.stringify(incoming)));
  assert.equal(sm.data.commemorativeStamps, 100); // 유료 우표 복제 방지
  assert.deepEqual(sm.data.purchases, { remove_ads: true }); // 위조 stamp_pack 획득 차단
});
test('import 보안: 가져오는 쪽에만 purchases 있어도 잔액 동결', () => {
  const sm = newSaveManager(); sm.data.commemorativeStamps = 40;
  const incoming = { ...sm.createDefault(), commemorativeStamps: 5000,
    purchases: { stamp_pack: true } };
  sm.importCode(g.btoa(JSON.stringify(incoming)));
  assert.equal(sm.data.commemorativeStamps, 40);
  assert.equal(sm.data.purchases, undefined); // 가져온 권한은 인정하지 않는다
});
test('import: purchases 없는 순수 진행 코드는 잔액까지 전체 복원', () => {
  const sm = newSaveManager(); sm.data.commemorativeStamps = 40;
  const incoming = { ...sm.createDefault(), commemorativeStamps: 5000 };
  sm.importCode(g.btoa(JSON.stringify(incoming)));
  assert.equal(sm.data.commemorativeStamps, 5000);
  assert.equal(sm.data.purchases, undefined);
});

/* ================= Journal ================= */

function fakeData(over: Record<string, unknown> = {}): any {
  return { totalRuns: 0, bestSurvivalSec: 0,
    records: createDefaultRecords(), achievements: createDefaultAchievements(), ...over };
}
const runSummary = (over: Record<string, unknown> = {}): any => ({
  stageId: 'hq', cleared: false, survivalSec: 300, kills: 100, deliveries: 1,
  fieldItems: 2, fevers: 1, evolutions: 1, evolvedWeapons: 1, level: 12, ...over });

test('journal sanitizeRecords: 음수/NaN/문자열/소수 정제, 미지 스테이지·키 제거', () => {
  const r = sanitizeRecords({ totalKills: 100.9, totalDeliveries: -3, totalFevers: NaN,
    totalEvolutions: '5', bogus: 9, stages: {
      hq: { clears: 2, bestSurvivalSec: 900.7, bestKills: -1, bestClearSec: 800, bestLevel: 30 },
      moon: { clears: 99 }, hanyang: 'x' } });
  assert.equal(r.totalKills, 100); assert.equal(r.totalDeliveries, 0);
  assert.equal(r.totalFevers, 0); assert.equal(r.totalEvolutions, 0);
  assert.deepEqual(r.stages.hq, { clears: 2, bestSurvivalSec: 900, bestKills: 0, bestClearSec: 800, bestLevel: 30 });
  assert.equal(r.stages.moon, undefined); assert.equal(r.stages.hanyang, undefined);
  assert.equal((r as any).bogus, undefined);
});
test('journal sanitizeRecords/Achievements: 비객체 입력은 기본값', () => {
  for (const raw of [null, undefined, 42, [], 'x']) {
    assert.deepEqual(sanitizeRecords(raw), createDefaultRecords());
    assert.deepEqual(sanitizeAchievements(raw), createDefaultAchievements());
  }
});
test('journal sanitizeAchievements: 정의된 id+비어있지 않은 문자열만', () => {
  const a = sanitizeAchievements({ unlocked: {
    first_shift: '2026-01-01T00:00:00Z', bogus_ach: '2026-01-01',
    veteran_500: 123, fever_rush: '' } });
  assert.deepEqual(a.unlocked, { first_shift: '2026-01-01T00:00:00Z' });
});
test('journal commitRun: 누적 합산 + 근무지 최고기록 + 첫 판은 신기록 문구 없음', () => {
  const data = fakeData();
  const labels = commitRun(data, runSummary());
  assert.deepEqual(labels, []);
  assert.equal(data.records.totalKills, 100);
  assert.equal(data.records.totalDeliveries, 1);
  assert.equal(data.records.bestKills, 100);
  assert.deepEqual(data.records.stages.hq,
    { clears: 0, bestSurvivalSec: 300, bestKills: 100, bestClearSec: 0, bestLevel: 12 });
  commitRun(data, runSummary({ kills: 50, survivalSec: 200, level: 9 }));
  assert.equal(data.records.totalKills, 150);          // 누적은 계속 더해진다
  assert.equal(data.records.stages.hq.bestKills, 100); // 최고기록은 유지
  assert.equal(data.records.stages.hq.bestSurvivalSec, 300);
});
test('journal commitRun: 신기록 경신 시에만 문구, 동률은 문구·갱신 없음', () => {
  const data = fakeData();
  commitRun(data, runSummary());
  const labels = commitRun(data, runSummary({ kills: 200, survivalSec: 400, level: 15 }));
  assert.ok(labels.some((l) => l.includes('200'))); assert.ok(labels.length >= 3);
  assert.deepEqual(commitRun(data, runSummary({ kills: 200, survivalSec: 400, level: 15 })), []);
});
test('journal commitRun: 클리어 인정·최단 클리어·skipClear(연장 근무)', () => {
  const data = fakeData();
  commitRun(data, runSummary({ cleared: true, survivalSec: 900 }));
  assert.equal(data.records.stages.hq.clears, 1);
  assert.equal(data.records.stages.hq.bestClearSec, 900);
  const labels = commitRun(data, runSummary({ cleared: true, survivalSec: 850 }));
  assert.equal(data.records.stages.hq.clears, 2);
  assert.equal(data.records.stages.hq.bestClearSec, 850);
  assert.ok(labels.some((l) => l.includes('최단 클리어')));
  commitRun(data, runSummary({ cleared: true, survivalSec: 700 }), { skipClear: true });
  assert.equal(data.records.stages.hq.clears, 2);      // skipClear 는 클리어 미반영
  assert.equal(data.records.stages.hq.bestClearSec, 850);
  commitRun(data, runSummary({ cleared: true, survivalSec: 880 }));
  assert.equal(data.records.stages.hq.bestClearSec, 850); // 느린 클리어는 최단 유지
});
test('journal commitRun: 음수/소수 기여분 클램프·내림', () => {
  const data = fakeData();
  commitRun(data, runSummary({ kills: -50, deliveries: 1.9, survivalSec: -10, level: 3.7 }));
  assert.equal(data.records.totalKills, 0);
  assert.equal(data.records.totalDeliveries, 1);
  assert.equal(data.records.stages.hq.bestSurvivalSec, 0);
  assert.equal(data.records.stages.hq.bestLevel, 3);
});
test('journal commitRun: 미등록 stageId 유령 기록 없음, evolvedWeapons floor', () => {
  const data = fakeData();
  commitRun(data, runSummary({ stageId: 'nope', cleared: true, evolvedWeapons: 2.7 }));
  assert.equal(data.records.stages.nope, undefined);
  assert.equal(data.records.bestEvolvedWeapons, 2);
  commitClear(data, { stageId: 'nope', clearSec: 900 });
  assert.equal(data.records.stages.nope, undefined);
});
test('journal commitClear: 클리어만 먼저 반영, 최단 갱신 문구', () => {
  const data = fakeData();
  assert.deepEqual(commitClear(data, { stageId: 'west', clearSec: 900 }), []);
  assert.equal(data.records.stages.west.clears, 1);
  assert.equal(data.records.totalKills, 0); // 누적은 건드리지 않음
  const labels = commitClear(data, { stageId: 'west', clearSec: 800.9 });
  assert.equal(data.records.stages.west.bestClearSec, 800);
  assert.ok(labels.some((l) => l.includes('최단 클리어')));
  commitClear(data, { stageId: 'west', clearSec: -5 });
  assert.equal(data.records.stages.west.clears, 3);
  assert.equal(data.records.stages.west.bestClearSec, 800); // 0초는 최단으로 치지 않음
});
test('journal buildRecordView: 런 기여분 합산, best 는 max, 원본 누적 불변', () => {
  const data = fakeData({ totalRuns: 4, bestSurvivalSec: 500 });
  data.records.totalKills = 1000; data.records.bestKills = 300;
  const view = buildRecordView(data, { survivalSec: 600, kills: 250, deliveries: 2,
    fieldItems: 0, fevers: 1, evolutions: 2, evolvedWeapons: 3 });
  assert.equal(view.totalKills, 1250); assert.equal(view.bestKills, 300);
  assert.equal(view.bestSurvivalSec, 600); assert.equal(view.bestEvolvedWeapons, 3);
  assert.equal(data.records.totalKills, 1000); // 뷰는 원본을 바꾸지 않는다
  const idle = buildRecordView(data);
  assert.equal(idle.totalKills, 1000); assert.equal(idle.bestSurvivalSec, 500);
});
test('journal 업적 정의 무결성: 14종·id 유일·보상/목표 양수·합계 일치', () => {
  assert.equal(ACHIEVEMENTS.length, 14);
  assert.equal(new Set(ACHIEVEMENTS.map((a) => a.id)).size, 14);
  for (const a of ACHIEVEMENTS) {
    assert.ok(a.reward > 0 && a.target > 0 && a.name && a.desc, a.id);
    assert.equal(achievementById(a.id), a);
  }
  assert.equal(ACHIEVEMENT_REWARD_TOTAL,
    ACHIEVEMENTS.reduce((n, a) => n + a.reward, 0));
  assert.equal(achievementById('nope'), undefined);
  // 스테이지 클리어 업적은 실제 스테이지와 1:1
  for (const s of STAGES) assert.ok(achievementById('clear_' + s.id), s.id);
});
test('journal findNewlyUnlocked: 목표 도달(경계 포함)만, 이미 해금은 제외', () => {
  const data = fakeData({ bestSurvivalSec: 60 });
  data.records.bestKills = 499;
  const ids = findNewlyUnlocked(buildRecordView(data), {}).map((a) => a.id);
  assert.ok(ids.includes('first_shift'));       // 60/60 경계 도달
  assert.ok(!ids.includes('veteran_500'));      // 499/500 미달
  const again = findNewlyUnlocked(buildRecordView(data), { first_shift: '2026-01-01' });
  assert.ok(!again.some((a) => a.id === 'first_shift'));
  assert.deepEqual(findNewlyUnlocked(buildRecordView(fakeData()), {}), []);
});
test('journal formatProgress/formatDuration/formatClock 경계', () => {
  const def = achievementById('first_shift')!;
  assert.equal(formatProgress(def, buildRecordView(fakeData({ bestSurvivalSec: 37 }))), '37/60초');
  assert.equal(formatProgress(def, buildRecordView(fakeData({ bestSurvivalSec: 9999 }))), '60/60초');
  assert.equal(formatDuration(37), '37초'); assert.equal(formatDuration(754), '12분 34초');
  assert.equal(formatDuration(-1), '0초');
  assert.equal(formatClock(754), '12:34'); assert.equal(formatClock(5), '00:05');
  assert.equal(formatClock(3600), '60:00');
});

/* ================= SkillTree ================= */

const levelOf = (levels: Record<string, number>) => (id: string) => levels[id] ?? 0;

test('skilltree 구조: 6계열×7노드+전설6=48, id 전부 유일·겹침 없음', () => {
  assert.equal(SKILL_TREE.length, 6);
  const normal = SKILL_TREE.flatMap(branchNodeIds);
  const legends = SKILL_TREE.map((b) => b.legend.id);
  assert.equal(normal.length, 42); assert.equal(new Set(normal).size, 42);
  assert.equal(new Set(legends).size, 6);
  assert.equal(normal.filter((id) => legends.includes(id)).length, 0);
  assert.deepEqual(SKILL_TREE.map((b) => b.angleDeg), [0, 60, 120, 180, 240, 300]);
  for (const b of SKILL_TREE) {
    assert.match(b.color, /^#[0-9a-f]{6}$/i);
    assert.equal(b.legend.branch, b.id);
    assert.equal(b.legend.cost, LEGEND_COST);
    assert.ok(b.name && b.shortName && b.desc && b.legend.name && b.legend.desc);
  }
});
test('skilltree ↔ engine.json meta.upgrades 1:1 (누락/유령 노드 없음, 비용 양수·증가)', () => {
  const ups = game.meta.upgrades as any[];
  const treeIds = new Set(SKILL_TREE.flatMap(branchNodeIds));
  assert.deepEqual(new Set(ups.map((u) => u.id)), treeIds);
  for (const u of ups) {
    assert.ok(u.costs.length >= 1, u.id);
    for (let i = 0; i < u.costs.length; i++) {
      assert.ok(Number.isInteger(u.costs[i]) && u.costs[i] > 0, `${u.id}[${i}]`);
      if (i > 0) assert.ok(u.costs[i] > u.costs[i - 1], `${u.id} 비용 증가`);
    }
  }
});
test('skilltree 조회: slot/tier/parent 체인 일관성 (전 계열)', () => {
  for (const b of SKILL_TREE) {
    const [t1, t2, t3, a1, a2, b1, b2] = branchNodeIds(b);
    assert.equal(branchTierId(b, 'T1'), t1); assert.equal(branchTierId(b, 'B2'), b2);
    assert.equal(skillNodeSlot(t3)!.tier, 'T3');
    assert.equal(skillNodeSlot(t3)!.branch, b);
    assert.equal(skillNodeParentId(t1), null);
    assert.equal(skillNodeParentId(t2), t1); assert.equal(skillNodeParentId(t3), t2);
    assert.equal(skillNodeParentId(a1), t3); assert.equal(skillNodeParentId(a2), a1);
    assert.equal(skillNodeParentId(b1), t3); assert.equal(skillNodeParentId(b2), b1);
    assert.equal(isLegendId(b.legend.id), true);
    assert.equal(legendDef(b.legend.id), b.legend);
  }
  assert.equal(skillNodeSlot('nope'), null);
  assert.equal(skillNodeParentId('nope'), null);
  assert.equal(isLegendId('attack'), false);
  assert.equal(legendDef('nope'), null);
});
test('skilltree 잠금: T1 개방, T2/T3/A2/B2 는 앞 노드 3단계, A1/B1 은 T3 1단계', () => {
  for (const b of SKILL_TREE) {
    const [t1, t2, t3, a1, a2, b1, b2] = branchNodeIds(b);
    const none = levelOf({});
    assert.equal(skillNodeLockReason(t1, none), null);
    assert.equal(skillNodeLockReason(t2, none), NEED_PREV_REASON);
    assert.equal(skillNodeLockReason(a1, none), NEED_TRUNK_REASON);
    assert.equal(skillNodeLockReason(t2, levelOf({ [t1]: 2 })), NEED_PREV_REASON);
    assert.equal(skillNodeLockReason(t2, levelOf({ [t1]: 3 })), null);
    assert.equal(skillNodeLockReason(t3, levelOf({ [t1]: 5, [t2]: 3 })), null);
    assert.equal(skillNodeLockReason(a1, levelOf({ [t3]: 1 })), null);
    assert.equal(skillNodeLockReason(b1, levelOf({ [t3]: 1 })), null);
    assert.equal(skillNodeLockReason(a2, levelOf({ [a1]: 2 })), NEED_PREV_REASON);
    assert.equal(skillNodeLockReason(a2, levelOf({ [a1]: 3 })), null);
    assert.equal(skillNodeLockReason(b2, levelOf({ [b1]: 3 })), null);
  }
});
test('skilltree 잠금: 이미 찍은 노드는 조건 무관 개방 (기존 세이브 호환)', () => {
  const b = SKILL_TREE[0];
  const [, , , , a2] = branchNodeIds(b);
  assert.equal(skillNodeLockReason(a2, levelOf({ [a2]: 1 })), null);
  assert.equal(legendLockReason(b.legend.id, levelOf({ [b.legend.id]: 1 })), null);
});
test('skilltree 전설 잠금: 줄기 3노드 3단계 + 양 갈래 1단계 모두 필요', () => {
  for (const b of SKILL_TREE) {
    const [t1, t2, t3, a1, , b1] = branchNodeIds(b);
    const full = { [t1]: 3, [t2]: 3, [t3]: 3, [a1]: 1, [b1]: 1 };
    assert.equal(legendLockReason(b.legend.id, levelOf(full)), null, b.id);
    for (const drop of [t1, t2, t3, a1, b1]) {
      const partial = { ...full, [drop]: drop === a1 || drop === b1 ? 0 : 2 };
      assert.equal(legendLockReason(b.legend.id, levelOf(partial)), LEGEND_LOCK_REASON,
        `${b.id} without ${drop}`);
    }
  }
});
test('skilltree 공개: 찍은 노드+다음 노드까지만, 그 너머는 숨김', () => {
  const b = SKILL_TREE[0];
  const [t1, t2, t3, a1, a2] = branchNodeIds(b);
  const none = levelOf({});
  assert.equal(isSkillNodeRevealed(t1, none), true);
  assert.equal(isSkillNodeRevealed(t2, none), false);
  assert.equal(isSkillNodeRevealed(t3, none), false);
  assert.equal(isSkillNodeRevealed(t2, levelOf({ [t1]: 1 })), true);  // 부모 찍음
  assert.equal(isSkillNodeRevealed(t3, levelOf({ [t1]: 1 })), false); // 두 칸 너머 숨김
  assert.equal(isSkillNodeRevealed(a1, levelOf({ [t3]: 1 })), true);
  assert.equal(isSkillNodeRevealed(a2, levelOf({ [t3]: 1 })), false);
  assert.equal(isSkillNodeRevealed(a2, levelOf({ [a1]: 3 })), true);  // 잠금 해제면 공개
  assert.equal(isLegendRevealed(b.legend.id, none), false);
  assert.equal(isLegendRevealed(b.legend.id, levelOf({ [t3]: 1 })), true);
});
test('skilltree 비용: 전설 [300] 단일, 일반은 engine 비용표, 미지는 빈 배열', () => {
  const byId = new Map((game.meta.upgrades as any[]).map((u) => [u.id, u]));
  for (const b of SKILL_TREE) {
    assert.deepEqual(skillCosts(b.legend.id, byId), [LEGEND_COST]);
    for (const id of branchNodeIds(b))
      assert.deepEqual(skillCosts(id, byId), byId.get(id).costs);
  }
  assert.deepEqual(skillCosts('nope', byId), []);
  assert.equal(LEGEND_MAX_LEVEL, 1);
});
test('skilltree 전설 구매 경로: buyUpgrade 로 1회만, 재구매 차단', () => {
  const byId = new Map((game.meta.upgrades as any[]).map((u) => [u.id, u]));
  const sm = newSaveManager(); sm.data.commemorativeStamps = LEGEND_COST;
  const id = SKILL_TREE[0].legend.id;
  assert.equal(sm.buyUpgrade(id, skillCosts(id, byId)), true);
  assert.equal(sm.data.commemorativeStamps, 0);
  sm.data.commemorativeStamps = 9999;
  assert.equal(sm.buyUpgrade(id, skillCosts(id, byId)), false); // 최대 1단계
});
test('skilltree 미지 id: 잠금 사유 null·공개 true (비용표가 없어 구매는 불가)', () => {
  assert.equal(skillNodeLockReason('nope', levelOf({})), null);
  assert.equal(legendLockReason('nope', levelOf({})), null);
  assert.equal(isSkillNodeRevealed('nope', levelOf({})), true);
  assert.equal(isLegendRevealed('nope', levelOf({})), true);
});

/* ================= Stages ================= */

test('stages 구조: 5종·id 유일·STAGE_IDS 파생 일치·표시 필드 완비', () => {
  assert.equal(STAGES.length, 5);
  assert.deepEqual([...STAGE_IDS], STAGES.map((s) => s.id));
  assert.equal(new Set(STAGE_IDS).size, 5);
  assert.equal(new Set(STAGES.map((s) => s.pattern)).size, 5);
  for (const s of STAGES) {
    assert.ok(s.name && s.era && s.desc, s.id);
    assert.match(s.floor, /^#[0-9A-Fa-f]{6}$/);
    assert.match(s.tileLine, /^#[0-9A-Fa-f]{6}$/);
    assert.ok(s.bgmRootHz > 0 && s.bgmScale.length >= 4);
    assert.ok(s.bgmScale.every((n) => Number.isFinite(n) && n > 0));
  }
});
test('stages 해금 체인: 본관 개방 → 이후 직전 스테이지 600초 도달', () => {
  assert.equal(STAGES[0].unlockAfterStageId, null);
  assert.equal(STAGES[0].unlockReachSec, 0);
  for (let i = 1; i < STAGES.length; i++) {
    assert.equal(STAGES[i].unlockAfterStageId, STAGES[i - 1].id);
    assert.equal(STAGES[i].unlockReachSec, 600);
  }
});
test('stages 스폰 배율: 길이=적 종류 수, 적마다 정확히 한 스테이지, 오프너 존재', () => {
  const enemies = game.enemies as any[];
  for (const s of STAGES) {
    assert.equal(s.spawnWeightMul.length, enemies.length, s.id);
    assert.ok(s.spawnWeightMul.every((n) => Number.isFinite(n) && n >= 0), s.id);
    assert.ok(s.spawnWeightMul.some((n, i) => n > 0 && enemies[i].unlockSec === 0),
      `${s.id} 시작 스폰`);
  }
  enemies.forEach((e, i) => {
    const owners = STAGES.filter((s) => s.spawnWeightMul[i] > 0);
    assert.equal(owners.length, 1, `${e.id} 소유 스테이지`);
  });
  // 맵별 전용 적 수: 본관 10 + 나머지 각 4 = 26
  assert.deepEqual(STAGES.map((s) => s.spawnWeightMul.filter((n) => n > 0).length),
    [10, 4, 4, 4, 4]);
});
test('stages 이벤트: 자기 맵 적만 호출, kind 범위 내', () => {
  for (const s of STAGES) {
    assert.ok(s.events.length > 0, s.id);
    for (const ev of s.events) {
      assert.ok(Number.isInteger(ev.kind) && ev.kind >= 0 && ev.kind < game.enemies.length);
      assert.ok(s.spawnWeightMul[ev.kind] > 0, `${s.id} event kind ${ev.kind}`);
    }
  }
});
test('stages 난이도 배율: 양수·유한, HP 비감소·스폰간격 비증가 (후반일수록 어려움)', () => {
  for (const s of STAGES)
    for (const m of [s.enemySpeedMul, s.enemyHpMul, s.spawnIntervalMul, s.eliteFirstMul])
      assert.ok(Number.isFinite(m) && m > 0, s.id);
  for (let i = 1; i < STAGES.length; i++) {
    assert.ok(STAGES[i].enemyHpMul >= STAGES[i - 1].enemyHpMul);
    assert.ok(STAGES[i].spawnIntervalMul <= STAGES[i - 1].spawnIntervalMul);
  }
  assert.equal(STAGES[0].enemyHpMul, 1); assert.equal(STAGES[0].spawnIntervalMul, 1);
});
test('stages 저장 키: 전부 유일하고 APP_STORAGE_KEYS 에 등록됨 (preload 누락 방지)', () => {
  const keys = [STAGE_STORAGE_KEY, STAGE_UNLOCK_STORAGE_KEY, BGM_STORAGE_KEY,
    SFX_STORAGE_KEY, EFFECT_DIM_STORAGE_KEY, DAMAGE_NUMBER_STORAGE_KEY,
    SCREEN_SHAKE_STORAGE_KEY, JUICE_FX_STORAGE_KEY];
  assert.equal(new Set(keys).size, keys.length);
  for (const k of keys) assert.ok(APP_STORAGE_KEYS.includes(k), k);
  assert.ok(APP_STORAGE_KEYS.includes(RUN_CHECKPOINT_KEY));
});
