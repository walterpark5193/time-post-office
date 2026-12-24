/**
 * 체크포인트 v3 — reviveAdUsed · doubleAdUsed 필수 필드 (PR E · 하크 Major 4) + 중첩 부활 하네스
 *   실행: npm run test:checkpoint-v3  (esbuild 번들 → node --test)
 *
 *  검증 항목:
 *   · RUN_CHECKPOINT_VERSION = 3 · v3 기록 왕복(store write→read)에서 두 플래그 보존
 *   · v3 필수 필드 — 누락 · 불리언 아님 → 폐기(null)
 *   · v2 구 기록(필드 없음) → v3 로 마이그레이션, reviveAdUsed · doubleAdUsed = true(이미 씀)
 *   · store: v2 원본은 읽으면 v3 로 승격(삭제 안 함) · v1 폐기 · v4(미래) 원본 보존
 *   · 중첩 하네스 1회: 전설 「회생 우표」 · 광고 부활 · 체크포인트 복구(MAX_RUN_RESUMES 2)가
 *       겹칠 때 한 판 최대 부활 횟수 — 전수 탐색으로 최댓값 확인 · v3 가 광고 부활 재사용을 막는 것 확인
 */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import engineConfig from '../src/config/engine.json';
import {
  sanitizeRunCheckpoint, RunCheckpointStore, RUN_CHECKPOINT_KEY, RUN_CHECKPOINT_VERSION,
  RUN_CHECKPOINT_VERSION_V2, RUN_MODE_NORMAL, MAX_RUN_RESUMES,
  type CheckpointRules, type RunCheckpoint,
} from '../src/save/RunCheckpoint.ts';
import { AppStorage } from '../src/save/AppStorage.ts';
import { AdController } from '../src/game/AdController.ts';
import { setTossAdsBridge, resetAdsForTests } from '../src/platform/ads.ts';
import { SaveManager } from '../src/save/SaveManager.ts';
import { STAGES, STAGE_IDS } from '../src/game/Stages.ts';

const g = globalThis as any;
g.window ??= { btoa: g.btoa, atob: g.atob, addEventListener: () => {} };
g.document ??= { addEventListener: () => {}, hidden: false };

const game = (engineConfig as any).game;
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
const W0 = rules.weaponIds[0];
const P0 = rules.passiveIds[0];
assert.ok(STAGES.length > 0);

function makeV3(over: Record<string, unknown> = {}): any {
  return {
    version: RUN_CHECKPOINT_VERSION, savedAt: 1_700_000_000_000,
    charId: rules.characterIds[0], stageId: 'hq', mode: RUN_MODE_NORMAL,
    overtime: false, overtimeStartSec: 0, overtimeAwardStamps: 0,
    elapsedSec: 300, rngState: 12345, hp: 50, maxHp: 100,
    level: 10, exp: 5, nextExp: 50,
    weapons: [{ id: W0, level: 3, firstSec: 0 }],
    passives: [{ id: P0, level: 2 }],
    evolvedIds: [], banishedIds: [], banishLeft: 3, skipLeft: 2, pinLeft: 2,
    kills: 500, runStamps: 20, deliveredCount: 2, letterFragmentsGained: 1,
    bossKilled: Array(rules.bossCount).fill(false),
    destructStampsThisRun: 4, parcelStampsThisRun: 6, resumeCount: 1,
    reviveAdUsed: false, doubleAdUsed: false,
    mastery: { parcelsDelivered: 2, parcelsOpened: 1, hitsTaken: 3, missionsCleared: 1, banishesUsed: 2, skipsUsed: 1, evolutions: 0 },
    ...over,
  };
}

function makeV2(over: Record<string, unknown> = {}): any {
  const cp = makeV3(over);
  cp.version = RUN_CHECKPOINT_VERSION_V2;
  delete cp.reviveAdUsed;
  delete cp.doubleAdUsed;
  return cp;
}

// 항상 보상을 주는 모의 광고 브리지
function installRewardingAds(): void {
  const sdk = {
    loadFullScreenAd: Object.assign((p: any) => { setTimeout(() => p.onEvent({ type: 'loaded' }), 0); return () => {}; }, { isSupported: () => true }),
    showFullScreenAd: Object.assign((p: any) => {
      setTimeout(() => { p.onEvent({ type: 'userEarnedReward', data: { unitType: 'coin', unitAmount: 1 } }); p.onEvent({ type: 'dismissed' }); }, 0);
      return () => {};
    }, { isSupported: () => true }),
  };
  setTossAdsBridge({ Ads: sdk });
}

beforeEach(() => {
  resetAdsForTests();
});

/* ═══════════════════════ 스키마 ═══════════════════════ */

test('체크포인트 v3: 버전 3 · 보상형 부활/2배 플래그가 필수 필드로 왕복 보존', () => {
  assert.equal(RUN_CHECKPOINT_VERSION, 3);
  assert.equal(RUN_CHECKPOINT_VERSION_V2, 2);
  const store = new RunCheckpointStore(rules);
  store.clear();
  const cp = sanitizeRunCheckpoint(makeV3({ reviveAdUsed: true, doubleAdUsed: false }), rules)!;
  assert.ok(cp);
  assert.equal(cp.version, 3);
  assert.equal(cp.reviveAdUsed, true);
  assert.equal(cp.doubleAdUsed, false);
  assert.equal(store.write(cp), true);
  const back = store.read()!;
  assert.deepEqual(back, cp);
  assert.equal(back.reviveAdUsed, true);
  assert.equal(back.doubleAdUsed, false);
  // false/false 왕복
  const cp2 = sanitizeRunCheckpoint(makeV3({ reviveAdUsed: false, doubleAdUsed: true }), rules)!;
  assert.equal(store.write(cp2), true);
  const back2 = store.read()!;
  assert.equal(back2.reviveAdUsed, false);
  assert.equal(back2.doubleAdUsed, true);
  store.clear();
});

test('체크포인트 v3 필수 필드: 누락 · null · 문자열 · 숫자 → 폐기(복구 불가)', () => {
  const noRevive = makeV3(); delete noRevive.reviveAdUsed;
  assert.equal(sanitizeRunCheckpoint(noRevive, rules), null);
  const noDouble = makeV3(); delete noDouble.doubleAdUsed;
  assert.equal(sanitizeRunCheckpoint(noDouble, rules), null);
  for (const bad of ['yes', 0, 1, null, undefined, {}, []]) {
    assert.equal(sanitizeRunCheckpoint(makeV3({ reviveAdUsed: bad }), rules), null);
    assert.equal(sanitizeRunCheckpoint(makeV3({ doubleAdUsed: bad }), rules), null);
  }
});

test('체크포인트 pinLeft(레벨업 잠금 잔여 횟수): v3 왕복 보존 · 누락 시 기본값 3 · 0..3 정수만 통과', () => {
  // v3 선택 필드 — 왕복 보존 (0..LEVELUP_PIN_PER_RUN)
  for (const pinLeft of [0, 1, 2, 3]) {
    const cp = sanitizeRunCheckpoint(makeV3({ pinLeft }), rules)!;
    assert.ok(cp, `pinLeft=${pinLeft} 이 통과하지 않았다`);
    assert.equal(cp.pinLeft, pinLeft);
    const store = new RunCheckpointStore(rules);
    assert.equal(store.write(cp), true);
    assert.equal(store.read()!.pinLeft, pinLeft);
    store.clear();
  }
  // 기존 v3 체크포인트(필드 없음) — 기본값 LEVELUP_PIN_PER_RUN(3)으로 채운다
  const legacy = makeV3(); delete legacy.pinLeft;
  const filled = sanitizeRunCheckpoint(legacy, rules)!;
  assert.ok(filled);
  assert.equal(filled.pinLeft, 3);
  assert.equal(filled.version, 3);
  assert.equal(filled.banishLeft, 3);
  // v2 구 기록에도 pinLeft 는 기본값 3
  const legacyV2 = makeV2(); delete legacyV2.pinLeft;
  assert.equal(sanitizeRunCheckpoint(legacyV2, rules)!.pinLeft, 3);
  // 범위 밖 · 정수 아님 · 문자열 · null 은 폐기
  for (const bad of [-1, 4, 1.5, '3', null, true, NaN, {}]) {
    assert.equal(sanitizeRunCheckpoint(makeV3({ pinLeft: bad }), rules), null, `pinLeft=${JSON.stringify(bad)} 이 통과했다`);
  }
});

test('체크포인트 v2 → v3 마이그레이션: 필드 없는 구 기록은 used=true 로 승격 · 진행 데이터 보존', () => {
  const migrated = sanitizeRunCheckpoint(makeV2({ elapsedSec: 420, hp: 37, resumeCount: 1 }), rules)!;
  assert.ok(migrated);
  assert.equal(migrated.version, 3);
  assert.equal(migrated.reviveAdUsed, true);
  assert.equal(migrated.doubleAdUsed, true);
  assert.equal(migrated.elapsedSec, 420);
  assert.equal(migrated.hp, 37);
  assert.equal(migrated.resumeCount, 1);
  assert.deepEqual(migrated.weapons, [{ id: W0, level: 3, firstSec: 0 }]);
});

test('store: v2 원본은 읽을 때 v3 로 승격(삭제 안 함) · v1 폐기 · v4 미래 버전은 원본 보존', () => {
  const store = new RunCheckpointStore(rules);
  store.clear();
  // v2
  const v2raw = JSON.stringify(makeV2({ reviveAdUsed: false, doubleAdUsed: false }));
  AppStorage.setItem(RUN_CHECKPOINT_KEY, v2raw);
  const cp = store.read()!;
  assert.ok(cp);
  assert.equal(cp.version, 3);
  assert.equal(cp.reviveAdUsed, true);
  assert.equal(cp.doubleAdUsed, true);
  assert.ok(store.raw() !== null); // 읽기만으로 지우지 않는다
  // v1 → 폐기
  const v1 = makeV2();
  v1.version = 1;
  AppStorage.setItem(RUN_CHECKPOINT_KEY, JSON.stringify(v1));
  assert.equal(store.read(), null);
  assert.equal(store.raw(), null);
  // v4 미래 버전 → 무시(원본 보존)
  const future = JSON.stringify(makeV3({ version: 4 }));
  AppStorage.setItem(RUN_CHECKPOINT_KEY, future);
  assert.equal(store.read(), null);
  assert.equal(store.raw(), future);
  // v3 필드 누락은 손상으로 폐기
  const broken = makeV3(); delete broken.reviveAdUsed;
  AppStorage.setItem(RUN_CHECKPOINT_KEY, JSON.stringify(broken));
  assert.equal(store.read(), null);
  assert.equal(store.raw(), null);
  store.clear();
});

/* ═══════════════════════ 중첩 부활 하네스 ═══════════════════════ */

interface HarnessCounts {
  legendRevives: number;
  adRevives: number;
  resumes: number;
  deathRevives: number;
}

/**
 * 전수 탐색 — 한 판에서 가능한 모든 선택(부활 후 계속 / 일시정지→이어서 배달 복구)을 탐색해
 * 최대 부활 횟수를 구한다. 모델은 GameScene 실제 규칙을 그대로 옮긴 것:
 *   · 전설 「회생 우표」: 판당 1회(reviveUsed) — resetRun 이 false 로 되돌리므로 체크포인트 복구 때마다 다시 1회 가능
 *   · 광고 부활: 판당 1회 — 체크포인트 v3 reviveAdUsed 로 저장되어 복구해도 유지(Major 4)
 *   · 체크포인트 복구: MAX_RUN_RESUMES(2)회 — resumeCount 를 1 올리고 hp 복원 · reviveUsed 리셋
 */
function exploreMaxRevives(persistAdFlag: boolean): HarnessCounts {
  let best: HarnessCounts = { legendRevives: 0, adRevives: 0, resumes: 0, deathRevives: 0 };

  const dfs = (s: { reviveUsed: boolean; reviveAdUsed: boolean; resumeCount: number }, c: HarnessCounts): void => {
    // ① 일시정지 → 체크포인트 저장 → 「이어서 배달」 복구 (남은 횟수가 있으면)
    if (s.resumeCount < MAX_RUN_RESUMES) {
      const savedFlag = persistAdFlag ? s.reviveAdUsed : false; // v3 가 아니면 플래그가 사라진다고 가정한 대조군
      const cp = sanitizeRunCheckpoint(makeV3({
        resumeCount: s.resumeCount, reviveAdUsed: savedFlag, doubleAdUsed: false,
      }), rules)!;
      // resumeRun: resetRun(reviveUsed=false, 플래그 초기화) → applyCheckpoint(플래그 복원 · resumeCount+1)
      dfs({
        reviveUsed: false,
        reviveAdUsed: cp.reviveAdUsed,
        resumeCount: cp.resumeCount + 1,
      }, { ...c, resumes: c.resumes + 1 });
    }
    // ② 사망 — 전설 회생 우표 → 광고 부활 → 둘 다 없으면 판 종료
    if (!s.reviveUsed) {
      dfs({ ...s, reviveUsed: true }, { ...c, legendRevives: c.legendRevives + 1, deathRevives: c.deathRevives + 1 });
      return;
    }
    if (!s.reviveAdUsed) {
      dfs({ ...s, reviveAdUsed: true }, { ...c, adRevives: c.adRevives + 1, deathRevives: c.deathRevives + 1 });
      return;
    }
    // 판 종료 — 최댓값 갱신
    if (c.deathRevives > best.deathRevives
      || (c.deathRevives === best.deathRevives && c.resumes > best.resumes)) {
      best = { ...c };
    }
  };

  dfs({ reviveUsed: false, reviveAdUsed: false, resumeCount: 0 }, { legendRevives: 0, adRevives: 0, resumes: 0, deathRevives: 0 });
  return best;
}

test('중첩 하네스(전수 탐색): 한 판 최대 사망 부활 4회 = 전설 3 + 광고 1 · 체크포인트 복구 2회(총 6회 회생) — v3 가 광고 부활 재사용을 막는다', () => {
  const v3 = exploreMaxRevives(true);
  assert.equal(v3.deathRevives, 4);
  assert.equal(v3.legendRevives, 1 + MAX_RUN_RESUMES); // 3 (복구 때마다 resetRun 이 reviveUsed=false)
  assert.equal(v3.adRevives, 1);                        // v3 reviveAdUsed — 복구로 리셋되지 않는다
  assert.equal(v3.resumes, MAX_RUN_RESUMES);            // 2
  assert.equal(v3.legendRevives + v3.adRevives + v3.resumes, 6); // 총 회생(복구 포함) 6회

  // 대조군: 체크포인트가 광고 부활 플래그를 저장하지 않으면(v3 이전 가정) 복구마다 광고 부활이 되살아난다
  const legacy = exploreMaxRevives(false);
  assert.equal(legacy.adRevives, 1 + MAX_RUN_RESUMES);  // 3
  assert.equal(legacy.deathRevives, 6);                 // 전설 3 + 광고 3
  assert.ok(legacy.deathRevives > v3.deathRevives);     // v3 가 실제로 중복 부활을 막는다
});

test('중첩 하네스(실제 모듈 시뮬레이션): AdController + sanitizeRunCheckpoint 로 그리디 최대 경로 — 부활 4 · 복구 2', async () => {
  installRewardingAds();
  const sm = new SaveManager({
    storageKey: 'cpv3_harness_save', backupKey: 'cpv3_harness_save_b',
    currentVersion: 9, corruptTestStashKey: 'cpv3_harness_save_s',
  } as any, 5);
  sm.load();
  const ad = new AdController(sm);
  const counts = { legendRevives: 0, adRevives: 0, resumes: 0 };
  let reviveUsed = false;
  let resumeCount = 0;
  let lives = 0;

  ad.onRunStart();
  for (;;) {
    lives++;
    reviveUsed = false;
    // ① 전설 「회생 우표」 (판당 1회 · resetRun 마다 리셋)
    reviveUsed = true;
    counts.legendRevives++;
    // ② 광고 부활 — 컨트롤러 정책(판당 1회 · v3 플래그)
    if (ad.canOfferRevive({ over: false, isDaily: false })) {
      const r = await ad.requestRevive();
      assert.equal(r, 'rewarded');
      counts.adRevives++;
    }
    // ③ 체크포인트 저장 → 「이어서 배달」 복구 (남은 횟수)
    if (resumeCount < MAX_RUN_RESUMES) {
      const raw = makeV3({
        resumeCount, reviveAdUsed: ad.getReviveAdUsed(), doubleAdUsed: ad.getDoubleAdUsed(),
        hp: Math.round(100 * 0.5),
      });
      const cp = sanitizeRunCheckpoint(raw, rules)!;
      assert.ok(cp);
      // resumeRun: resetRun → applyCheckpoint
      ad.onRunStart();
      ad.applyCheckpointFlags(cp.reviveAdUsed, cp.doubleAdUsed);
      resumeCount = cp.resumeCount + 1;
      counts.resumes++;
      continue;
    }
    // ④ 더 쓸 부활 없음 → 사망 → 판 종료
    assert.equal(ad.canOfferRevive({ over: false, isDaily: false }), false);
    ad.onRunFinished(false);
    break;
  }
  assert.equal(lives, 1 + MAX_RUN_RESUMES); // 3
  assert.deepEqual(counts, { legendRevives: 3, adRevives: 1, resumes: 2 });
  assert.equal(sm.data.adState!.runsFinished, 1); // 판 종료 1회만 카운트
  assert.equal(ad.getReviveAdUsed(), true);       // 마지막 복구 뒤에도 유지
});

test('v2 구 체크포인트로 복구하면 광고 부활은 이미 쓴 것으로 처리된다(중복 방지)', async () => {
  installRewardingAds();
  const sm = new SaveManager({
    storageKey: 'cpv3_legacy_save', backupKey: 'cpv3_legacy_save_b',
    currentVersion: 9, corruptTestStashKey: 'cpv3_legacy_save_s',
  } as any, 5);
  sm.load();
  const ad = new AdController(sm);
  const legacyCp = sanitizeRunCheckpoint(makeV2(), rules)!;
  assert.equal(legacyCp.reviveAdUsed, true);
  ad.onRunStart();
  ad.applyCheckpointFlags(legacyCp.reviveAdUsed, legacyCp.doubleAdUsed);
  assert.equal(ad.canOfferRevive({ over: false, isDaily: false }), false);
  // 새 v3 체크포인트를 쓰면 미사용(false) 상태는 그대로 복원된다
  const freshCp = sanitizeRunCheckpoint(makeV3({ reviveAdUsed: false, doubleAdUsed: false }), rules)!;
  ad.onRunStart();
  ad.applyCheckpointFlags(freshCp.reviveAdUsed, freshCp.doubleAdUsed);
  assert.equal(ad.canOfferRevive({ over: false, isDaily: false }), true);
});
