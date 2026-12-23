/**
 * QA 코어 테스트 A — SpatialGrid / Pools(전 풀) / DailyChallenge / Letters / Mastery
 * 실행: npx esbuild tests/qa-core.test.ts --bundle --platform=node --format=esm \
 *         --outfile=/tmp/qa-core.mjs && node --test /tmp/qa-core.mjs
 * DOM 의존 없음. DailyChallenge 저장은 AppStorage 인메모리 백엔드 스텁으로 검증한다.
 *
 * 잔존 잠재 버그 7건은 2026-12-24 수정 완료 — 아래 회귀 테스트로 고정한다.
 */
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { SpatialGrid } from '../src/core/SpatialGrid.ts';
import {
  EnemyPool, ProjectilePool, StampPool, ParticlePool, DamageNumberPool,
  HazardZonePool, FieldItemPool, DestructiblePool, PROJECTILE_HIT_LIST_MAX,
} from '../src/ecs/Pools.ts';
import {
  DAILY_MODIFIERS, DAILY_STORAGE_KEY, DAILY_CLEAR_BONUS_STAMPS,
  getTodayDailyChallenge, loadDailyRecord, saveDailyRecord,
} from '../src/game/DailyChallenge.ts';
import { AppStorage, resetForTests, setBackend, preloadAll } from '../src/save/AppStorage.ts';
import {
  LETTERS, createDefaultLetters, nextIncompleteLetter, sanitizeLetters,
} from '../src/game/Letters.ts';
import {
  MASTERY_CONTRACTS, createDefaultMastery, sanitizeMastery, createMasteryRunState,
  masteryForCharacter, masteryPerkForCharacter, orderedContracts,
  type MasteryRunState,
} from '../src/game/Mastery.ts';

/* ================= SpatialGrid ================= */

/** 버킷 체인을 따라가며 idx 목록 수집 (순환 시 상한에서 중단) */
function chain(grid: SpatialGrid, cx: number, cy: number): number[] {
  const out: number[] = [];
  let cur = grid.getHead(cx, cy);
  while (cur !== -1 && out.length < 10000) {
    out.push(cur);
    cur = grid.nextNode[cur];
  }
  return out;
}

describe('SpatialGrid', () => {
  test('빈 그리드 getHead 는 -1, clear 후에도 -1', () => {
    const g = new SpatialGrid(16, 7, 2048);
    assert.equal(g.getHead(0, 0), -1);
    assert.equal(g.getHead(-5, 99), -1);
    g.clear(); g.clear();
    assert.equal(g.getHead(0, 0), -1);
  });

  test('같은 셀 insert 는 LIFO 체인으로 연결된다', () => {
    const g = new SpatialGrid(16, 7, 2048);
    g.insert(0, 10, 10); g.insert(1, 20, 20); g.insert(2, 127, 0);
    assert.deepEqual(chain(g, 0, 0), [2, 1, 0]);
    assert.equal(g.nextNode[0], -1);
  });

  test('셀 경계: 127.9→셀0, 128→셀1, 음수 -0.1→셀-1, -128→셀-1, -129→셀-2', () => {
    const g = new SpatialGrid(16, 7, 2048);
    g.insert(0, 127.9, 0); g.insert(1, 128, 0);
    g.insert(2, -0.1, 0); g.insert(3, -128, 0); g.insert(4, -129, 0);
    assert.deepEqual([g.entityCellX[0], g.entityCellX[1], g.entityCellX[2],
      g.entityCellX[3], g.entityCellX[4]], [0, 1, -1, -1, -2]);
    assert.deepEqual(chain(g, 0, 0), [0]);
    assert.deepEqual(chain(g, 1, 0), [1]);
    assert.deepEqual(chain(g, -1, 0).sort(), [2, 3]);
    assert.deepEqual(chain(g, -2, 0), [4]);
  });

  test('entityCellX/Y 가 insert 좌표의 셀을 기록한다 (큰 좌표 포함)', () => {
    const g = new SpatialGrid(16, 7, 2048);
    g.insert(5, 1_000_000, -1_000_000);
    assert.equal(g.entityCellX[5], 7812);
    assert.equal(g.entityCellY[5], -7813); // floor(-1000000)>>7
    assert.deepEqual(chain(g, 7812, -7813), [5]);
  });

  test('clear 하면 이전 체인이 사라지고 같은 idx 재insert 가 깨끗하다', () => {
    const g = new SpatialGrid(16, 7, 2048);
    g.insert(0, 10, 10); g.insert(1, 10, 10);
    g.clear();
    assert.equal(g.getHead(0, 0), -1);
    g.insert(2, 10, 10);
    assert.deepEqual(chain(g, 0, 0), [2]); // 옛 0,1 이 부활하지 않음
    g.clear();
    g.insert(0, 300, 10); // 다른 셀로 이동 insert
    assert.equal(g.getHead(0, 0), -1);
    assert.deepEqual(chain(g, 2, 0), [0]);
  });

  test('해시 충돌(tableSize=1): 다른 셀 엔티티가 같은 체인에 섞이고 entityCell 로 거를 수 있다', () => {
    const g = new SpatialGrid(16, 7, 1);
    g.insert(0, 10, 10);      // 셀 (0,0)
    g.insert(1, 500, 10);     // 셀 (3,0)
    g.insert(2, 10, 500);     // 셀 (0,3)
    const all = chain(g, 0, 0);
    assert.deepEqual(all, [2, 1, 0]);
    const only00 = all.filter((i) => g.entityCellX[i] === 0 && g.entityCellY[i] === 0);
    assert.deepEqual(only00, [0]);
  });

  test('cellShift 가 셀 크기를 결정한다 (shift=0 이면 1px 셀)', () => {
    const g = new SpatialGrid(16, 0, 2048);
    g.insert(0, 5.9, 7.1);
    assert.equal(g.entityCellX[0], 5);
    assert.equal(g.entityCellY[0], 7);
    assert.equal(g.cellShift, 0);
  });

  test('대량 insert 후 전 셀 체인 합계가 insert 수와 같다', () => {
    const g = new SpatialGrid(400, 7, 2048);
    for (let i = 0; i < 400; i++) g.insert(i, (i % 20) * 128 + 1, Math.floor(i / 20) * 128 + 1);
    let total = 0;
    for (let cx = 0; cx < 20; cx++) for (let cy = 0; cy < 20; cy++) {
      total += chain(g, cx, cy).filter(
        (i) => g.entityCellX[i] === cx && g.entityCellY[i] === cy).length;
    }
    assert.equal(total, 400);
  });

  test('같은 idx 중복 insert 는 무시된다 (자기 순환 없음)', () => {
    const g = new SpatialGrid(16, 7, 2048);
    g.insert(0, 10, 10); g.insert(0, 10, 10); g.insert(1, 10, 10);
    assert.deepEqual(chain(g, 0, 0), [1, 0]);
    g.clear(); g.insert(0, 10, 10);
    assert.deepEqual(chain(g, 0, 0), [0]);
  });
});

/* ================= EnemyPool ================= */

describe('EnemyPool', () => {
  const spawn = (p: EnemyPool) => p.spawn(10, 20, 16, 60, 100, 3);

  test('spawn 은 0부터 순차 id, 필드 초기화, count/freeTop 추적', () => {
    const p = new EnemyPool(4, 'skip');
    assert.equal(p.count, 0); assert.equal(p.freeTop, 4);
    const a = spawn(p); const b = spawn(p);
    assert.deepEqual([a, b], [0, 1]);
    assert.equal(p.count, 2); assert.equal(p.freeTop, 2);
    assert.equal(p.active[a], 1);
    assert.equal(p.x[a], 10); assert.equal(p.y[a], 20);
    assert.equal(p.radius[a], 16); assert.equal(p.speed[a], 60);
    assert.equal(p.hp[a], 100); assert.equal(p.kind[a], 3);
    assert.equal(p.boss[a], -1); assert.equal(p.lastHitSeq[a], -1);
    assert.equal(p.elite[a], 0); assert.equal(p.art[a], 0);
    assert.equal(p.generation[a], 1);
  });

  test('가득 차면 skip=-1, recycleOldest=가장 오래된 비보스 재사용', () => {
    const ps = new EnemyPool(2, 'skip');
    spawn(ps); spawn(ps);
    assert.equal(spawn(ps), -1); assert.equal(ps.count, 2);
    const pr = new EnemyPool(2, 'recycleOldest');
    const a = spawn(pr); spawn(pr);
    assert.equal(spawn(pr), a); assert.equal(pr.count, 2);
    pr.boss[0] = 1; pr.boss[1] = 1;
    assert.equal(spawn(pr), -1); // 전부 보스면 재사용 안 함
  });

  test('release 후 respawn 은 마지막 해제 슬롯 재사용(LIFO) + 잔류 필드 전부 리셋 + generation 증가', () => {
    const p = new EnemyPool(4, 'skip');
    const a = spawn(p); const b = spawn(p);
    // 잔류 상태 오염
    p.vx[a] = 9; p.damage[a] = 9; p.expValue[a] = 9; p.slowTimer[a] = 9;
    p.slowFactor[a] = 0.5; p.rangedCd[a] = 9; p.contactCd[a] = 9; p.hitFlash[a] = 9;
    p.lastHitSeq[a] = 42; p.elite[a] = 1; p.boss[a] = 2; p.art[a] = 7;
    p.aiState[a] = 2; p.aiTimer[a] = 9; p.aiDirX[a] = 1; p.aiDirY[a] = 1;
    p.release(b); p.release(a);
    assert.equal(p.count, 0);
    assert.equal(p.aiState[a], 0); // release 시점에도 기믹 상태 비움
    const c = spawn(p);
    assert.equal(c, a); // LIFO
    assert.equal(p.generation[c], 2);
    for (const arr of [p.vx, p.vy, p.damage, p.expValue, p.slowTimer, p.slowFactor,
      p.rangedCd, p.contactCd, p.hitFlash, p.aiTimer, p.aiDirX, p.aiDirY]) {
      assert.equal(arr[c], 0);
    }
    assert.equal(p.lastHitSeq[c], -1); assert.equal(p.elite[c], 0);
    assert.equal(p.boss[c], -1); assert.equal(p.art[c], 0); assert.equal(p.aiState[c], 0);
  });

  test('이중 release·비활성 release 는 count 를 오염시키지 않는다', () => {
    const p = new EnemyPool(3, 'skip');
    const a = spawn(p);
    p.release(a); p.release(a); p.release(2);
    assert.equal(p.count, 0); assert.equal(p.freeTop, 3);
    assert.deepEqual([spawn(p), spawn(p), spawn(p), spawn(p)], [a, 1, 2, -1]);
  });

  test('clear 후 전 슬롯 재사용 가능, generation 은 리셋되지 않고 계속 증가', () => {
    const p = new EnemyPool(3, 'skip');
    spawn(p); spawn(p);
    p.clear();
    assert.equal(p.count, 0); assert.equal(p.freeTop, 3);
    assert.deepEqual([...p.active], [0, 0, 0]);
    const a = spawn(p);
    assert.equal(a, 0);
    assert.equal(p.generation[a], 2);
  });

  test('cap=1 / cap=0 경계', () => {
    const p1 = new EnemyPool(1, 'skip');
    assert.equal(spawn(p1), 0); assert.equal(spawn(p1), -1);
    p1.release(0); assert.equal(spawn(p1), 0);
    const p0 = new EnemyPool(0, 'skip');
    assert.equal(spawn(p0), -1); assert.equal(p0.count, 0);
  });

  test('Float32 저장 정밀도 (x=0.1 → fround)', () => {
    const p = new EnemyPool(1, 'skip');
    const a = p.spawn(0.1, 0, 1, 1, 1, 0);
    assert.equal(p.x[a], Math.fround(0.1));
  });

  test('release(범위 밖 id) 는 무시된다 (freeStack·count 불변)', () => {
    const p = new EnemyPool(2, 'skip');
    spawn(p);
    p.release(-1); p.release(2); p.release(999);
    assert.equal(p.count, 1);
    assert.equal(spawn(p), 1);
  });
});

/* ================= ProjectilePool ================= */

describe('ProjectilePool', () => {
  const spawn = (p: ProjectilePool) => p.spawn(1, 2, 30, 40, 6, 1.5);

  test('spawn 초기화 + seq 단조 증가 (release·clear 를 거쳐도 계속 증가)', () => {
    const p = new ProjectilePool(3, 'skip');
    const a = spawn(p); const b = spawn(p);
    assert.deepEqual([a, b], [0, 1]);
    assert.equal(p.seq[a], 1); assert.equal(p.seq[b], 2);
    assert.equal(p.vx[a], 30); assert.equal(p.ttl[a], 1.5);
    assert.equal(p.targetId[a], -1); assert.equal(p.targetGen[a], -1);
    assert.equal(p.weaponIdx[a], -1); assert.equal(p.evolved[a], 0);
    assert.equal(p.hostile[a], 0); assert.equal(p.hitCount[a], 0);
    p.release(a);
    const c = spawn(p);
    assert.equal(c, a); assert.equal(p.seq[c], 3);
    p.clear();
    const d = spawn(p);
    assert.equal(p.seq[d], 4); // clear 가 seq 를 되돌리지 않음
  });

  test('가득 차면 skip=-1, recycleOldest=가장 오래된 것 재사용', () => {
    const ps = new ProjectilePool(1, 'skip');
    spawn(ps); assert.equal(spawn(ps), -1); assert.equal(ps.count, 1);
    const pr = new ProjectilePool(2, 'recycleOldest');
    const a = spawn(pr); spawn(pr);
    assert.equal(spawn(pr), a); assert.equal(pr.count, 2);
  });

  test('관통 히트 목록: recordHit/hasHit, 상한 16 초과분은 버려진다', () => {
    const p = new ProjectilePool(2, 'skip');
    const a = spawn(p);
    assert.equal(p.hasHit(a, 7), false);
    p.recordHit(a, 7); p.recordHit(a, 8);
    assert.equal(p.hasHit(a, 7), true);
    assert.equal(p.hasHit(a, 8), true);
    assert.equal(p.hasHit(a, 9), false);
    for (let e = 0; e < 30; e++) p.recordHit(a, 100 + e);
    assert.equal(p.hitCount[a], PROJECTILE_HIT_LIST_MAX);
    assert.equal(p.hasHit(a, 100 + 13), true);  // 2 + 14 = 16번째까지 기록
    assert.equal(p.hasHit(a, 100 + 14), false); // 상한 초과분 미기록
  });

  test('recordHit 중복 기록은 슬롯을 소모한다 (중복 방지는 호출측 hasHit 책임)', () => {
    const p = new ProjectilePool(1, 'skip');
    const a = spawn(p);
    p.recordHit(a, 5); p.recordHit(a, 5);
    assert.equal(p.hitCount[a], 2);
    assert.equal(p.hasHit(a, 5), true);
  });

  test('respawn 시 히트 목록·잔류 필드 리셋', () => {
    const p = new ProjectilePool(1, 'skip');
    const a = spawn(p);
    p.recordHit(a, 7);
    p.damage[a] = 99; p.pierce[a] = 3; p.homing[a] = 1; p.targetId[a] = 7;
    p.targetGen[a] = 2; p.blastRadius[a] = 50; p.knockback[a] = 9;
    p.hostile[a] = 1; p.hostileKind[a] = 2; p.weaponIdx[a] = 4; p.evolved[a] = 1;
    p.release(a);
    const b = spawn(p);
    assert.equal(b, a);
    assert.equal(p.hitCount[b], 0);
    assert.equal(p.hasHit(b, 7), false);
    assert.equal(p.damage[b], 0); assert.equal(p.pierce[b], 0); assert.equal(p.homing[b], 0);
    assert.equal(p.targetId[b], -1); assert.equal(p.blastRadius[b], 0);
    assert.equal(p.hostile[b], 0); assert.equal(p.hostileKind[b], 0);
    assert.equal(p.weaponIdx[b], -1); assert.equal(p.evolved[b], 0);
  });

  test('clear 는 weaponIdx/evolved/hostile 을 리셋하고 이중 release 는 무해', () => {
    const p = new ProjectilePool(2, 'skip');
    const a = spawn(p);
    p.weaponIdx[a] = 3; p.evolved[a] = 1; p.hostile[a] = 1; p.hostileKind[a] = 1;
    p.clear();
    assert.equal(p.count, 0);
    assert.equal(p.weaponIdx[a], -1); assert.equal(p.evolved[a], 0);
    assert.equal(p.hostile[a], 0); assert.equal(p.hostileKind[a], 0);
    p.release(a); p.release(a);
    assert.equal(p.count, 0); assert.equal(p.freeTop, 2);
  });
});

/* ================= StampPool ================= */

describe('StampPool', () => {
  test('spawn 기본값: expValue 미지정 시 tier+1, kind=255, magnetized=0', () => {
    const p = new StampPool(4, 'recycleOldest');
    const a = p.spawn(0, 0, 0); const b = p.spawn(0, 0, 2);
    assert.equal(p.expValue[a], 1);
    assert.equal(p.expValue[b], 3);
    assert.equal(p.kind[a], 255);
    assert.equal(p.magnetized[a], 0);
    assert.equal(p.count, 2);
  });

  test('expValue 명시값 사용, 0·음수·NaN 은 tier+1 로 폴백', () => {
    const p = new StampPool(8, 'skip');
    assert.equal(p.expValue[p.spawn(0, 0, 0, 7.5)], 7.5);
    assert.equal(p.expValue[p.spawn(0, 0, 1, 0)], 2);
    assert.equal(p.expValue[p.spawn(0, 0, 1, -5)], 2);
    assert.equal(p.expValue[p.spawn(0, 0, 1, NaN)], 2);
  });

  test('recycleOldest 포화 시 가장 가까운 우표에 경험치 병합, -1 반환, count 불변', () => {
    const p = new StampPool(2, 'recycleOldest');
    const near = p.spawn(100, 100, 0);   // exp 1
    const far = p.spawn(1000, 1000, 0);  // exp 1
    const r = p.spawn(110, 100, 0, 5);
    assert.equal(r, -1);
    assert.equal(p.count, 2);
    assert.equal(p.expValue[near], 6);
    assert.equal(p.expValue[far], 1);
  });

  test('병합으로 exp>=3 이 되면 tier 가 2로 승급, 미만이면 유지, tier2 는 강등 없음', () => {
    const p = new StampPool(3, 'recycleOldest');
    const a = p.spawn(0, 0, 1, 1.5);
    p.spawn(500, 0, 2, 10);
    p.spawn(1000, 0, 0);
    p.spawn(1, 0, 0, 1); // a 에 병합 → 2.5 < 3
    assert.equal(p.expValue[a], 2.5);
    assert.equal(p.tier[a], 1);
    p.spawn(1, 0, 0, 1); // a 에 병합 → 3.5 >= 3
    assert.equal(p.tier[a], 2);
    p.spawn(501, 0, 0, 1); // tier2 우표에 병합
    assert.equal(p.tier[1], 2);
  });

  test('병합 거리 동률이면 낮은 인덱스 우표에 병합', () => {
    const p = new StampPool(2, 'recycleOldest');
    const a = p.spawn(-10, 0, 0);
    const b = p.spawn(10, 0, 0);
    p.spawn(0, 0, 0, 4);
    assert.equal(p.expValue[a], 5);
    assert.equal(p.expValue[b], 1);
  });

  test('skip 포화 시 병합 없이 -1, 경험치 소실', () => {
    const p = new StampPool(1, 'skip');
    const a = p.spawn(0, 0, 0);
    assert.equal(p.spawn(0, 0, 0, 9), -1);
    assert.equal(p.expValue[a], 1);
    assert.equal(p.count, 1);
  });

  test('release 후 respawn 은 kind/magnetized 리셋, clear 후 재사용', () => {
    const p = new StampPool(2, 'recycleOldest');
    const a = p.spawn(0, 0, 0);
    p.kind[a] = 3; p.magnetized[a] = 1;
    p.release(a); p.release(a);
    assert.equal(p.count, 0);
    const b = p.spawn(5, 5, 1);
    assert.equal(b, a);
    assert.equal(p.kind[b], 255); assert.equal(p.magnetized[b], 0);
    p.spawn(0, 0, 0);
    p.clear();
    assert.equal(p.count, 0); assert.equal(p.freeTop, 2);
    assert.equal(p.spawn(0, 0, 0), 0);
  });

  test('cap=0 recycleOldest 도 -1 (병합 대상 없음)', () => {
    const p = new StampPool(0, 'recycleOldest');
    assert.equal(p.spawn(0, 0, 0), -1);
    assert.equal(p.count, 0);
  });
});

/* ================= ParticlePool / DamageNumberPool (FIFO recycle) ================= */

describe('ParticlePool', () => {
  const spawn = (p: ParticlePool, x = 0) => p.spawn(x, 1, 2, 3, 0.5, 4);

  test('spawn 필드 초기화와 순차 id', () => {
    const p = new ParticlePool(3, 'recycleOldest');
    const a = spawn(p, 10);
    assert.equal(a, 0);
    assert.equal(p.x[a], 10); assert.equal(p.y[a], 1);
    assert.equal(p.vx[a], 2); assert.equal(p.vy[a], 3);
    assert.equal(p.life[a], 0.5); assert.equal(p.colorIdx[a], 4);
    assert.equal(p.count, 1);
  });

  test('recycleOldest: 포화 시 가장 오래된 것부터 순서대로 재사용', () => {
    const p = new ParticlePool(3, 'recycleOldest');
    const a = spawn(p, 1); const b = spawn(p, 2); const c = spawn(p, 3);
    const d = spawn(p, 4); // a 재사용
    assert.equal(d, a); assert.equal(p.x[d], 4); assert.equal(p.count, 3);
    const e = spawn(p, 5); // 다음은 b
    assert.equal(e, b);
    const f = spawn(p, 6); // 다음은 c
    assert.equal(f, c);
    assert.deepEqual([...p.active], [1, 1, 1]);
  });

  test('중간 release 후 포화 재사용은 남은 것 중 가장 오래된 것', () => {
    const p = new ParticlePool(3, 'recycleOldest');
    const a = spawn(p, 1); const b = spawn(p, 2); const c = spawn(p, 3);
    p.release(b);
    const d = spawn(p, 4); // 빈 슬롯 b 재사용, FIFO 꼬리로
    assert.equal(d, b);
    const e = spawn(p, 5); // 가장 오래된 a 재사용 (d 아님)
    assert.equal(e, a);
    const f = spawn(p, 6); // 다음 c
    assert.equal(f, c);
  });

  test('head/tail/유일 원소 release 후에도 FIFO 가 깨지지 않는다', () => {
    const p = new ParticlePool(2, 'recycleOldest');
    const a = spawn(p, 1); const b = spawn(p, 2);
    p.release(a); // head 제거
    const c = spawn(p, 3);
    assert.equal(c, a);
    const d = spawn(p, 4); // b 가 가장 오래됨
    assert.equal(d, b);
    p.release(c); p.release(d); // 전부 제거
    assert.equal(p.count, 0);
    const e = spawn(p, 5);
    assert.equal(p.count, 1);
    p.release(e); p.release(e); // 이중 release 무해
    assert.equal(p.count, 0); assert.equal(p.freeTop, 2);
  });

  test('skip 포화 시 -1, clear 후 FIFO 순서 초기화', () => {
    const ps = new ParticlePool(1, 'skip');
    spawn(ps);
    assert.equal(spawn(ps), -1);
    assert.equal(ps.count, 1);

    const p = new ParticlePool(2, 'recycleOldest');
    spawn(p, 1); spawn(p, 2);
    p.clear();
    assert.equal(p.count, 0); assert.equal(p.freeTop, 2);
    const a = spawn(p, 10); const b = spawn(p, 20);
    assert.deepEqual([a, b], [0, 1]);
    assert.equal(spawn(p, 30), a); // clear 이전 순서가 남지 않음
  });

  test('cap=0 은 양 정책 모두 -1', () => {
    assert.equal(spawn(new ParticlePool(0, 'recycleOldest')), -1);
    assert.equal(spawn(new ParticlePool(0, 'skip')), -1);
  });
});

describe('DamageNumberPool', () => {
  const mk = (cap: number, pol: 'skip' | 'recycleOldest' = 'recycleOldest') =>
    new DamageNumberPool(cap, -60, 0.8, pol);

  test('spawn 기본값: vy=riseSpeedY, life=defaultLife, crit/golden 플래그', () => {
    const p = mk(4);
    const a = p.spawn(10, 20, 123, true);
    assert.equal(a, 0);
    assert.equal(p.vy[a], -60);
    assert.equal(p.life[a], Math.fround(0.8));
    assert.equal(p.value[a], 123);
    assert.equal(p.isCrit[a], 1); assert.equal(p.isGolden[a], 0);
    const b = p.spawn(0, 0, 5, false, true);
    assert.equal(p.isCrit[b], 0); assert.equal(p.isGolden[b], 1);
  });

  test('value 는 Int32 로 절삭된다 (소수·음수)', () => {
    const p = mk(2);
    assert.equal(p.value[p.spawn(0, 0, 3.9, false)], 3);
    assert.equal(p.value[p.spawn(0, 0, -3.9, false)], -3);
  });

  test('recycleOldest FIFO 재사용 + 재사용 슬롯 플래그 리셋', () => {
    const p = mk(2);
    const a = p.spawn(0, 0, 1, true, true);
    const b = p.spawn(0, 0, 2, false);
    const c = p.spawn(0, 0, 3, false); // a 재사용
    assert.equal(c, a);
    assert.equal(p.value[c], 3);
    assert.equal(p.isCrit[c], 0); assert.equal(p.isGolden[c], 0);
    assert.equal(p.count, 2);
    assert.equal(p.spawn(0, 0, 4, false), b);
  });

  test('skip 포화 -1, clear 는 isGolden 까지 리셋, 이중 release 무해', () => {
    const ps = mk(1, 'skip');
    ps.spawn(0, 0, 1, false);
    assert.equal(ps.spawn(0, 0, 2, false), -1);

    const p = mk(2);
    const a = p.spawn(0, 0, 1, true, true);
    p.clear();
    assert.equal(p.count, 0); assert.equal(p.isGolden[a], 0);
    assert.deepEqual([...p.active], [0, 0]);
    p.release(a);
    assert.equal(p.count, 0); assert.equal(p.freeTop, 2);
    assert.equal(p.spawn(0, 0, 9, false), 0);
  });

  test('cap=0 은 -1', () => {
    assert.equal(mk(0).spawn(0, 0, 1, false), -1);
  });
});

/* ================= HazardZonePool ================= */

describe('HazardZonePool', () => {
  test('spawnZone 순차 슬롯·필드 초기화·angle/tickCd 리셋', () => {
    const p = new HazardZonePool(3, 'skip');
    const a = p.spawnZone(10, 20, 80, 5, 12, 0.5);
    assert.equal(a, 0);
    assert.equal(p.x[a], 10); assert.equal(p.radius[a], 80);
    assert.equal(p.ttl[a], 5); assert.equal(p.dps[a], 12);
    assert.equal(p.slowFactor[a], 0.5);
    assert.equal(p.angle[a], 0); assert.equal(p.tickCd[a], 0);
    assert.equal(p.count, 1);
    p.angle[a] = 1.2; p.tickCd[a] = 0.3;
    p.releaseZone(a);
    const b = p.spawnZone(0, 0, 10, 1, 1, 0);
    assert.equal(b, a);
    assert.equal(p.angle[b], 0); assert.equal(p.tickCd[b], 0);
  });

  test('빈 슬롯은 낮은 인덱스부터 채운다 (중간 해제 슬롯 우선)', () => {
    const p = new HazardZonePool(4, 'skip');
    p.spawnZone(0, 0, 1, 9, 1, 0); p.spawnZone(0, 0, 1, 9, 1, 0); p.spawnZone(0, 0, 1, 9, 1, 0);
    p.releaseZone(1);
    assert.equal(p.spawnZone(0, 0, 1, 9, 1, 0), 1);
    assert.equal(p.count, 3);
  });

  test('포화 시 skip=-1, recycleOldest=최저 ttl 재사용 (동률이면 낮은 인덱스)', () => {
    const ps = new HazardZonePool(2, 'skip');
    ps.spawnZone(0, 0, 1, 3, 1, 0); ps.spawnZone(0, 0, 1, 3, 1, 0);
    assert.equal(ps.spawnZone(0, 0, 1, 3, 1, 0), -1);
    assert.equal(ps.count, 2);
    const p = new HazardZonePool(3, 'recycleOldest');
    p.spawnZone(0, 0, 1, 5, 1, 0);
    p.spawnZone(0, 0, 1, 2, 1, 0); // 최저 ttl
    p.spawnZone(0, 0, 1, 8, 1, 0);
    const r = p.spawnZone(99, 99, 1, 7, 1, 0);
    assert.equal(r, 1);
    assert.equal(p.x[r], 99); assert.equal(p.ttl[r], 7);
    assert.equal(p.count, 3);
    const q = new HazardZonePool(2, 'recycleOldest');
    q.spawnZone(0, 0, 1, 3, 1, 0); q.spawnZone(0, 0, 1, 3, 1, 0);
    assert.equal(q.spawnZone(0, 0, 1, 3, 1, 0), 0);
  });

  test('releaseZone 이중 호출·clearZones 후 재사용', () => {
    const p = new HazardZonePool(2, 'skip');
    const a = p.spawnZone(0, 0, 1, 5, 1, 0);
    p.releaseZone(a); p.releaseZone(a);
    assert.equal(p.count, 0);
    p.spawnZone(0, 0, 1, 5, 1, 0); p.spawnZone(0, 0, 1, 5, 1, 0);
    p.clearZones();
    assert.equal(p.count, 0);
    assert.deepEqual([...p.active], [0, 0]);
    assert.equal(p.spawnZone(0, 0, 1, 5, 1, 0), 0);
  });

  test('initBench: 원 궤도 배치, cap 초과분 절삭, 0개 허용', () => {
    const p = new HazardZonePool(4, 'skip');
    p.initBench(4, 100, 30, 1000, 2000);
    assert.equal(p.count, 4);
    assert.deepEqual([...p.active], [1, 1, 1, 1]);
    assert.equal(p.x[0], 1100); assert.equal(p.y[0], 2000); // angle 0
    assert.ok(Math.abs(p.x[1] - 1000) < 1e-3);             // angle π/2
    assert.ok(Math.abs(p.y[1] - 2100) < 1e-3);
    assert.equal(p.radius[2], 30);
    p.initBench(99, 100, 30, 0, 0); // cap 으로 절삭
    assert.equal(p.count, 4);
    p.initBench(0, 100, 30, 0, 0);
    assert.equal(p.count, 0);
    assert.deepEqual([...p.active], [0, 0, 0, 0]);
  });

  test('cap=0 spawnZone 은 -1', () => {
    assert.equal(new HazardZonePool(0, 'skip').spawnZone(0, 0, 1, 1, 1, 0), -1);
  });
});

/* ================= FieldItemPool ================= */

describe('FieldItemPool', () => {
  test('커서 순서대로 슬롯 배정, kind/phase 저장', () => {
    const p = new FieldItemPool(4, 'skip');
    assert.deepEqual([p.spawn(1, 2, 3, 0.5), p.spawn(0, 0, 1, 0), p.spawn(0, 0, 2, 0)], [0, 1, 2]);
    assert.equal(p.kind[0], 3); assert.equal(p.phase[0], 0.5);
    assert.equal(p.count, 3);
  });

  test('해제된 중간 슬롯은 커서가 한 바퀴 돌아올 때 재사용된다', () => {
    const p = new FieldItemPool(4, 'skip');
    p.spawn(0, 0, 0, 0); p.spawn(0, 0, 0, 0); p.spawn(0, 0, 0, 0); // 0,1,2 cursor=3
    p.release(1);
    assert.equal(p.spawn(0, 0, 0, 0), 3); // 커서 위치 우선
    assert.equal(p.spawn(0, 0, 0, 0), 1); // wrap 후 빈 슬롯
    assert.equal(p.count, 4);
  });

  test('skip 포화 시 -1, 기존 항목 불변', () => {
    const p = new FieldItemPool(2, 'skip');
    p.spawn(10, 0, 1, 0); p.spawn(20, 0, 2, 0);
    assert.equal(p.spawn(30, 0, 3, 0), -1);
    assert.equal(p.x[0], 10); assert.equal(p.count, 2);
  });

  test('recycleOldest: 커서가 아니라 실제 배치 순서(seq) 가장 오래된 칸 덮어씀', () => {
    const p = new FieldItemPool(3, 'recycleOldest');
    p.spawn(1, 0, 0, 0); p.spawn(2, 0, 0, 0); p.spawn(3, 0, 0, 0); // seq 0,1,2
    p.release(0);
    assert.equal(p.spawn(4, 0, 0, 0), 0); // 빈 칸 재사용, seq=3 (가장 최신)
    // 포화: 가장 오래된 seq 는 슬롯1(seq1)
    assert.equal(p.spawn(5, 0, 0, 0), 1);
    assert.equal(p.x[1], 5);
    assert.equal(p.count, 3);
    assert.equal(p.spawn(6, 0, 0, 0), 2); // 다음 오래된 seq2
  });

  test('clear 는 커서·seq 초기화, 이중 release 무해', () => {
    const p = new FieldItemPool(3, 'recycleOldest');
    p.spawn(0, 0, 0, 0); p.spawn(0, 0, 0, 0);
    p.clear();
    assert.equal(p.count, 0);
    assert.equal(p.spawn(0, 0, 0, 0), 0);
    p.release(0); p.release(0);
    assert.equal(p.count, 0);
  });

  test('cap=0 + recycleOldest 에서 spawn 은 -1', () => {
    assert.equal(new FieldItemPool(0, 'recycleOldest').spawn(0, 0, 0, 0), -1);
  });
});

/* ================= DestructiblePool ================= */

describe('DestructiblePool', () => {
  test('spawn 초기화: hp=maxHp, hitFlash=0, 순차 id', () => {
    const p = new DestructiblePool(3, 'skip');
    const a = p.spawn(10, 20, 1, 50, 24);
    assert.equal(a, 0);
    assert.equal(p.hp[a], 50); assert.equal(p.maxHp[a], 50);
    assert.equal(p.radius[a], 24); assert.equal(p.kind[a], 1);
    assert.equal(p.hitFlash[a], 0);
    assert.equal(p.count, 1);
  });

  test('skip 포화 -1, release 후 LIFO 재사용 + hitFlash 리셋', () => {
    const p = new DestructiblePool(2, 'skip');
    const a = p.spawn(0, 0, 0, 10, 1); const b = p.spawn(0, 0, 0, 10, 1);
    assert.equal(p.spawn(0, 0, 0, 10, 1), -1);
    p.hitFlash[a] = 0.2;
    p.release(b); p.release(a);
    assert.equal(p.count, 0);
    const c = p.spawn(0, 0, 0, 10, 1);
    assert.equal(c, a);
    assert.equal(p.hitFlash[c], 0);
  });

  test('recycleOldest: 가장 오래된(seq 최소) 칸 덮어씀, count 유지, 이후 release/spawn 정상', () => {
    const p = new DestructiblePool(3, 'recycleOldest');
    p.spawn(1, 0, 0, 10, 1); p.spawn(2, 0, 0, 10, 1); p.spawn(3, 0, 0, 10, 1);
    p.release(0);
    assert.equal(p.spawn(4, 0, 0, 10, 1), 0); // 빈 칸, seq 최신
    assert.equal(p.spawn(5, 0, 0, 10, 1), 1); // seq 최소인 슬롯1 덮어씀
    assert.equal(p.x[1], 5);
    assert.equal(p.count, 3);
    p.release(1);
    assert.equal(p.count, 2);
    assert.equal(p.spawn(6, 0, 0, 10, 1), 1); // 해제된 칸 재사용
    assert.equal(p.count, 3);
  });

  test('clear 후 재사용·이중 release 무해', () => {
    const p = new DestructiblePool(2, 'recycleOldest');
    p.spawn(0, 0, 0, 10, 1); p.spawn(0, 0, 0, 10, 1);
    p.clear();
    assert.equal(p.count, 0);
    assert.deepEqual([...p.active], [0, 0]);
    assert.equal(p.spawn(0, 0, 0, 10, 1), 0);
    p.release(0); p.release(0);
    assert.equal(p.count, 0);
  });

  test('cap=0 + recycleOldest 에서 spawn 은 -1', () => {
    assert.equal(new DestructiblePool(0, 'recycleOldest').spawn(0, 0, 0, 10, 1), -1);
  });
});

/* ================= DailyChallenge ================= */

describe('DailyChallenge', () => {
  const CHARS = [0, 1, 2, 3, 4, 5];
  const STAGES = [0, 1, 2, 3, 4];

  test('같은 날짜·같은 해금 상태면 항상 같은 구성 (시각 무관)', () => {
    const a = getTodayDailyChallenge(CHARS, STAGES, new Date(2026, 11, 24, 0, 0, 1));
    const b = getTodayDailyChallenge(CHARS, STAGES, new Date(2026, 11, 24, 23, 59, 59));
    assert.deepEqual(a, b);
    assert.equal(a.dateKey, '2026-12-24');
  });

  test('골든값 고정: 2026-12-24 / 2026-01-01 구성 (시드 매핑 회귀 방지)', () => {
    const a = getTodayDailyChallenge(CHARS, STAGES, new Date(2026, 11, 24));
    assert.equal(a.seed, 1981501949);
    assert.equal(a.charIdx, 5);
    assert.equal(a.stageIdx, 2);
    assert.ok(DAILY_MODIFIERS.includes(a.modifier)); // 변형 규칙 수 확장 시 매핑이 바뀌므로 id 고정 안 함
    const b = getTodayDailyChallenge(CHARS, STAGES, new Date(2026, 0, 1));
    assert.equal(b.seed, 1176725558);
    assert.equal(b.charIdx, 2);
    assert.equal(b.stageIdx, 1);
    assert.ok(DAILY_MODIFIERS.includes(b.modifier));
    assert.equal(b.dateKey, '2026-01-01'); // 월·일 0 패딩
  });

  test('후보가 제한되면 잠긴 배달원·근무지는 나오지 않는다 (1년 전수)', () => {
    for (let i = 0; i < 365; i++) {
      const r = getTodayDailyChallenge([2, 5], [1, 3], new Date(2026, 0, 1 + i));
      assert.ok(r.charIdx === 2 || r.charIdx === 5, r.dateKey);
      assert.ok(r.stageIdx === 1 || r.stageIdx === 3, r.dateKey);
      assert.ok(DAILY_MODIFIERS.includes(r.modifier));
      assert.ok(r.seed > 0);
    }
  });

  test('후보 1개면 항상 그 후보, 빈 후보면 0 폴백', () => {
    for (let i = 0; i < 30; i++) {
      const r = getTodayDailyChallenge([4], [2], new Date(2026, 5, 1 + i));
      assert.equal(r.charIdx, 4);
      assert.equal(r.stageIdx, 2);
    }
    const empty = getTodayDailyChallenge([], [], new Date(2026, 11, 24));
    assert.equal(empty.charIdx, 0);
    assert.equal(empty.stageIdx, 0);
    assert.ok(DAILY_MODIFIERS.includes(empty.modifier));
  });

  test('2년 동안 변형 규칙 전종·배달원 6명·근무지 5곳이 모두 등장한다', () => {
    const mods = new Set<string>(); const chars = new Set<number>(); const stages = new Set<number>();
    for (let i = 0; i < 730; i++) {
      const r = getTodayDailyChallenge(CHARS, STAGES, new Date(2026, 0, 1 + i));
      mods.add(r.modifier.id); chars.add(r.charIdx); stages.add(r.stageIdx);
    }
    assert.equal(mods.size, DAILY_MODIFIERS.length);
    assert.equal(chars.size, 6);
    assert.equal(stages.size, 5);
  });

  test('날짜 경계: 연말→연초, 윤년 2/29 dateKey', () => {
    assert.equal(getTodayDailyChallenge(CHARS, STAGES, new Date(2026, 11, 31)).dateKey, '2026-12-31');
    assert.equal(getTodayDailyChallenge(CHARS, STAGES, new Date(2027, 0, 1)).dateKey, '2027-01-01');
    assert.equal(getTodayDailyChallenge(CHARS, STAGES, new Date(2028, 1, 29)).dateKey, '2028-02-29');
  });

  test('DAILY_MODIFIERS 정의 무결성: 고유 id, 수치 유한·배율 양수, 핵심 수치 고정', () => {
    assert.ok(DAILY_MODIFIERS.length >= 4);
    assert.equal(new Set(DAILY_MODIFIERS.map((m) => m.id)).size, DAILY_MODIFIERS.length);
    const mulKeys = ['enemySpeedMul', 'dashCdMul', 'enemyHpMul', 'playerCdMul',
      'spawnIntervalMul', 'maxHpMul'] as const;
    for (const m of DAILY_MODIFIERS) {
      assert.ok(m.name.length > 0 && m.desc.length > 0, m.id);
      for (const k of mulKeys) assert.ok(Number.isFinite(m[k]) && m[k] > 0, `${m.id}.${k}`);
      for (const k of ['playerSpeedBonus', 'playerDmgBonus', 'expBonus', 'critBonus'] as const) {
        assert.ok(Number.isFinite(m[k]) && m[k] >= 0, `${m.id}.${k}`);
      }
    }
    const byId = Object.fromEntries(DAILY_MODIFIERS.map((m) => [m.id, m]));
    assert.equal(byId.express_rush.playerSpeedBonus, 0.2);
    assert.equal(byId.express_rush.dashCdMul, 0.75);
    assert.equal(byId.heavy_mail.enemyHpMul, 1.25);
    assert.equal(byId.rapid_dispatch.playerCdMul, 0.82);
    assert.equal(byId.glass_courier.maxHpMul, 0.8);
    assert.equal(byId.glass_courier.critBonus, 0.1);
    assert.equal(DAILY_STORAGE_KEY, 'time_post_office_daily_v1');
    assert.equal(DAILY_CLEAR_BONUS_STAMPS, 50);
  });

  test('save/load 라운드트립, 다른 날짜 기록은 기본값으로 취급', () => {
    resetForTests();
    assert.deepEqual(loadDailyRecord('2026-12-24'),
      { dateKey: '2026-12-24', cleared: false, bestSec: 0 });
    saveDailyRecord({ dateKey: '2026-12-24', cleared: true, bestSec: 187.5 });
    assert.deepEqual(loadDailyRecord('2026-12-24'),
      { dateKey: '2026-12-24', cleared: true, bestSec: 187.5 });
    assert.deepEqual(loadDailyRecord('2026-12-25'),
      { dateKey: '2026-12-25', cleared: false, bestSec: 0 });
    // 같은 키 덮어쓰기
    saveDailyRecord({ dateKey: '2026-12-25', cleared: false, bestSec: 42 });
    assert.equal(loadDailyRecord('2026-12-25').bestSec, 42);
    assert.equal(loadDailyRecord('2026-12-24').cleared, false);
  });

  test('손상·변조된 저장값 정제: 깨진 JSON, cleared 비불리언, bestSec 비수치/NaN/무한', () => {
    const seedRaw = (raw: string) => { resetForTests(); AppStorage.setItem(DAILY_STORAGE_KEY, raw); };
    seedRaw('{broken json');
    assert.deepEqual(loadDailyRecord('2026-12-24'),
      { dateKey: '2026-12-24', cleared: false, bestSec: 0 });
    seedRaw(JSON.stringify({ dateKey: '2026-12-24', cleared: 1, bestSec: 'fast' }));
    assert.deepEqual(loadDailyRecord('2026-12-24'),
      { dateKey: '2026-12-24', cleared: false, bestSec: 0 });
    seedRaw('{"dateKey":"2026-12-24","cleared":true,"bestSec":1e999}'); // JSON 파싱 시 Infinity
    assert.equal(loadDailyRecord('2026-12-24').bestSec, 0);
    assert.equal(loadDailyRecord('2026-12-24').cleared, true);
    seedRaw(JSON.stringify({ dateKey: '2026-12-24' })); // 필드 누락
    assert.deepEqual(loadDailyRecord('2026-12-24'),
      { dateKey: '2026-12-24', cleared: false, bestSec: 0 });
    seedRaw('null');
    assert.equal(loadDailyRecord('2026-12-24').cleared, false);
    seedRaw(JSON.stringify({ dateKey: '2026-12-24', cleared: true, bestSec: -3 }));
    assert.equal(loadDailyRecord('2026-12-24').bestSec, -3); // 음수는 클램프 없이 유지(현행 동작)
  });

  test('인메모리 백엔드 preload 후에도 기록을 읽는다 (부팅 경로)', async () => {
    resetForTests();
    const store = new Map<string, string>([
      [DAILY_STORAGE_KEY, JSON.stringify({ dateKey: '2026-12-24', cleared: true, bestSec: 99 })],
    ]);
    setBackend({
      name: 'memory',
      getItem: (k) => store.get(k) ?? null,
      setItem: (k, v) => { store.set(k, v); },
      removeItem: (k) => { store.delete(k); },
    });
    assert.equal(await preloadAll(1000), true);
    assert.deepEqual(loadDailyRecord('2026-12-24'),
      { dateKey: '2026-12-24', cleared: true, bestSec: 99 });
    saveDailyRecord({ dateKey: '2026-12-24', cleared: true, bestSec: 88 });
    assert.equal(await AppStorage.flush(), true);
    assert.equal(JSON.parse(store.get(DAILY_STORAGE_KEY)!).bestSec, 88);
    resetForTests();
  });
});

/* ================= Letters ================= */

describe('Letters', () => {
  test('편지 정의 무결성: 고유 id/수취인, 필드 비어 있지 않음, 서명 분리', () => {
    assert.ok(LETTERS.length >= 5);
    assert.equal(new Set(LETTERS.map((l) => l.id)).size, LETTERS.length);
    assert.equal(new Set(LETTERS.map((l) => l.recipient)).size, LETTERS.length);
    for (const l of LETTERS) {
      assert.ok(l.title.length > 0 && l.recipient.length > 0, l.id);
      assert.ok(l.blurb.length > 0, l.id);
      assert.ok(l.body.length > 80, l.id);
      assert.ok(l.body.includes('\n\n—'), l.id); // 본문/서명 분리
    }
  });

  test('createDefaultLetters 는 매번 새 객체', () => {
    const a = createDefaultLetters();
    a.completed.push('x'); a.fragments = 9;
    assert.deepEqual(createDefaultLetters(), { completed: [], fragments: 0 });
  });

  test('nextIncompleteLetter: 빈 목록→첫 편지, 순서 무관, 전부 완성→null, 미지 id 무시', () => {
    assert.equal(nextIncompleteLetter([])?.id, LETTERS[0].id);
    assert.equal(nextIncompleteLetter([LETTERS[1].id, LETTERS[0].id])?.id, LETTERS[2].id);
    assert.equal(nextIncompleteLetter(LETTERS.map((l) => l.id)), null);
    assert.equal(nextIncompleteLetter(['unknown_id'])?.id, LETTERS[0].id);
    assert.equal(nextIncompleteLetter([...LETTERS.map((l) => l.id), 'extra']), null);
  });

  test('sanitizeLetters: 비객체 입력은 전부 기본값', () => {
    for (const raw of [null, undefined, 42, 'x', true, [1, 2]]) {
      assert.deepEqual(sanitizeLetters(raw, 3), { completed: [], fragments: 0 });
    }
    assert.deepEqual(sanitizeLetters({}, 3), { completed: [], fragments: 0 });
    assert.deepEqual(sanitizeLetters({ completed: 'nope', fragments: 'x' }, 3),
      { completed: [], fragments: 0 });
  });

  test('sanitizeLetters: 정의된 id만·중복 제거·입력 순서 유지', () => {
    const out = sanitizeLetters({
      completed: [LETTERS[2].id, 'bogus', LETTERS[0].id, LETTERS[2].id, 7, null, LETTERS[4].id],
      fragments: 1,
    }, 3);
    assert.deepEqual(out.completed, [LETTERS[2].id, LETTERS[0].id, LETTERS[4].id]);
    assert.equal(out.fragments, 1);
  });

  test('sanitizeLetters: 조각 수는 0 이상 목표 미만 정수 (클램프·내림·이상값 0)', () => {
    const f = (fragments: unknown, goal = 3) => sanitizeLetters({ completed: [], fragments }, goal).fragments;
    assert.equal(f(2), 2);
    assert.equal(f(3), 2);      // 목표 도달값은 목표-1 로 클램프
    assert.equal(f(999), 2);
    assert.equal(f(1.9), 1);
    assert.equal(f(0), 0);
    assert.equal(f(-2), 0);
    assert.equal(f(NaN), 0);
    assert.equal(f(Infinity), 0);
    assert.equal(f('2'), 0);
    assert.equal(f(5, 10), 5);
    assert.equal(f(9.9, 10), 9);
  });

  test('sanitizeLetters: 목표 경계 — goal 1·0·음수·소수', () => {
    const f = (goal: number) => sanitizeLetters({ completed: [], fragments: 5 }, goal).fragments;
    assert.equal(f(1), 0);    // 조각 1개로 완성되는 설정이면 진행 중 조각 없음
    assert.equal(f(0), 0);
    assert.equal(f(-3), 0);
    assert.equal(f(0.5), 0);
    assert.equal(f(3.9), 2);  // goal=floor(3.9)=3 → 최대 2
  });

  test('sanitizeLetters: 전부 완성하면 조각 수는 0으로 강제', () => {
    const out = sanitizeLetters(
      { completed: LETTERS.map((l) => l.id), fragments: 2 }, 3);
    assert.equal(out.completed.length, LETTERS.length);
    assert.equal(out.fragments, 0);
  });

  test('sanitizeLetters fragmentsPerLetter=NaN 이어도 fragments 는 정수', () => {
    const out = sanitizeLetters({ completed: [], fragments: 2 }, NaN);
    assert.equal(Number.isInteger(out.fragments), true);
  });
});

/* ================= Mastery ================= */

describe('Mastery', () => {
  const byId = (id: string) => MASTERY_CONTRACTS.find((d) => d.id === id)!;
  const state = (patch: Partial<MasteryRunState>): MasteryRunState =>
    ({ ...createMasteryRunState(), ...patch });

  test('의뢰 6종 정의 무결성: 고유 id/배달원, 보상 50, 퍼크 축·수치·문구', () => {
    assert.equal(MASTERY_CONTRACTS.length, 6);
    assert.equal(new Set(MASTERY_CONTRACTS.map((d) => d.id)).size, 6);
    assert.equal(new Set(MASTERY_CONTRACTS.map((d) => d.characterId)).size, 6);
    const stats = new Set(['attack', 'speed', 'haste', 'crit', 'armor', 'magnet', 'vitality']);
    for (const d of MASTERY_CONTRACTS) {
      assert.equal(d.rewardStamps, 50, d.id);
      assert.ok(stats.has(d.perk.stat), d.id);
      assert.ok(d.perk.amount > 0 && d.perk.label.length > 0, d.id);
      assert.ok(d.name && d.cond && d.target && d.title, d.id);
    }
    assert.deepEqual(MASTERY_CONTRACTS.map((d) => d.characterId),
      ['minjun', 'hangyeol', 'jesse', 'elizabeth', 'reco', 'nova']);
  });

  test('createDefaultMastery/createMasteryRunState 는 매번 새 객체·전부 0', () => {
    const a = createDefaultMastery();
    a.completed.x = 't';
    assert.deepEqual(createDefaultMastery(), { completed: {} });
    assert.deepEqual(createMasteryRunState(), {
      elapsedSec: 0, weapons: 0, maxWeapons: 0, parcelsDelivered: 0, parcelsOpened: 0,
      hitsTaken: 0, missionsCleared: 0, banishesUsed: 0, skipsUsed: 0, evolutions: 0,
    });
  });

  test('sanitizeMastery: 정의된 id의 비어 있지 않은 문자열만 유지', () => {
    assert.deepEqual(sanitizeMastery(null), { completed: {} });
    assert.deepEqual(sanitizeMastery([1]), { completed: {} });
    assert.deepEqual(sanitizeMastery('x'), { completed: {} });
    assert.deepEqual(sanitizeMastery({}), { completed: {} });
    assert.deepEqual(sanitizeMastery({ completed: [] }), { completed: {} });
    assert.deepEqual(sanitizeMastery({ completed: null }), { completed: {} });
    const out = sanitizeMastery({
      completed: {
        minjun_parcel3: '2026-12-24T00:00:00Z',
        jesse_no_hit: '',            // 빈 문자열 제거
        reco_selective: 123,         // 비문자열 제거
        unknown_contract: '2026-01-01',
      },
      extra: true,
    });
    assert.deepEqual(out, { completed: { minjun_parcel3: '2026-12-24T00:00:00Z' } });
  });

  test('민준: 소포 3통·뜯기 0회 경계와 broken/progress/ratio', () => {
    const d = byId('minjun_parcel3');
    assert.equal(d.done(state({ parcelsDelivered: 2 })), false);
    assert.equal(d.done(state({ parcelsDelivered: 3 })), true);
    assert.equal(d.done(state({ parcelsDelivered: 9 })), true);
    assert.equal(d.done(state({ parcelsDelivered: 3, parcelsOpened: 1 })), false);
    assert.equal(d.broken!(state({ parcelsOpened: 0 })), '');
    assert.ok(d.broken!(state({ parcelsOpened: 1 })).length > 0);
    assert.equal(d.progress(state({ parcelsDelivered: 2, parcelsOpened: 0 })),
      '소포 2/3통 · 뜯어보기 0회');
    assert.equal(d.progress(state({ parcelsDelivered: 9 })), '소포 3/3통 · 뜯어보기 0회');
    assert.equal(d.ratio(state({ parcelsDelivered: 0 })), 0);
    assert.equal(d.ratio(state({ parcelsDelivered: 3 })), 1);
    assert.equal(d.ratio(state({ parcelsDelivered: 99 })), 1);
  });

  test('한결: 240초·최대 무기 1~2정 경계 (0정·3정은 실패)', () => {
    const d = byId('hangyeol_two_weapons');
    assert.equal(d.done(state({ elapsedSec: 239.9, maxWeapons: 2 })), false);
    assert.equal(d.done(state({ elapsedSec: 240, maxWeapons: 2 })), true);
    assert.equal(d.done(state({ elapsedSec: 240, maxWeapons: 1 })), true);
    assert.equal(d.done(state({ elapsedSec: 240, maxWeapons: 0 })), false);
    assert.equal(d.done(state({ elapsedSec: 999, maxWeapons: 3 })), false);
    assert.equal(d.broken!(state({ maxWeapons: 2 })), '');
    assert.ok(d.broken!(state({ maxWeapons: 3 })).includes('3정'));
    assert.equal(d.progress(state({ elapsedSec: 61, weapons: 2, maxWeapons: 2 })),
      '01:01 / 04:00 · 무기 2정(최대 2정)');
    assert.equal(d.ratio(state({ elapsedSec: 120 })), 0.5);
    assert.equal(d.ratio(state({ elapsedSec: -10 })), 0);
    assert.equal(d.ratio(state({ elapsedSec: 9999 })), 1);
  });

  test('제시: 150초·피격 0회 경계', () => {
    const d = byId('jesse_no_hit');
    assert.equal(d.done(state({ elapsedSec: 149.9 })), false);
    assert.equal(d.done(state({ elapsedSec: 150 })), true);
    assert.equal(d.done(state({ elapsedSec: 150, hitsTaken: 1 })), false);
    assert.equal(d.broken!(state({ hitsTaken: 0 })), '');
    assert.ok(d.broken!(state({ hitsTaken: 2 })).includes('2회'));
    assert.equal(d.progress(state({ elapsedSec: 0 })), '00:00 / 02:30 · 피격 0회');
    assert.equal(d.ratio(state({ elapsedSec: 75 })), 0.5);
  });

  test('엘리자베스: 긴급 배달 3회, broken 없음', () => {
    const d = byId('elizabeth_mission3');
    assert.equal(d.done(state({ missionsCleared: 2 })), false);
    assert.equal(d.done(state({ missionsCleared: 3 })), true);
    assert.equal(d.broken, undefined);
    assert.equal(d.progress(state({ missionsCleared: 5 })), '긴급 배달 3/3회');
    assert.equal(d.ratio(state({ missionsCleared: 3 })), 1);
  });

  test('레코: 제외 3·건너뛰기 3·240초 모두 필요, ratio 는 셋 중 최소', () => {
    const d = byId('reco_selective');
    const full = { elapsedSec: 240, banishesUsed: 3, skipsUsed: 3 };
    assert.equal(d.done(state(full)), true);
    assert.equal(d.done(state({ ...full, banishesUsed: 2 })), false);
    assert.equal(d.done(state({ ...full, skipsUsed: 2 })), false);
    assert.equal(d.done(state({ ...full, elapsedSec: 239 })), false);
    assert.equal(d.broken, undefined);
    assert.equal(d.progress(state({ elapsedSec: 240, banishesUsed: 9, skipsUsed: 1 })),
      '04:00 / 04:00 · 제외 3/3 · 건너뛰기 1/3');
    assert.equal(d.ratio(state({ elapsedSec: 240, banishesUsed: 3, skipsUsed: 0 })), 0);
    assert.equal(d.ratio(state({ elapsedSec: 120, banishesUsed: 3, skipsUsed: 3 })), 0.5);
    assert.equal(d.ratio(state(full)), 1);
  });

  test('노바: 240초·최대 무기 정확히 1정', () => {
    const d = byId('nova_drone_only');
    assert.equal(d.done(state({ elapsedSec: 240, maxWeapons: 1 })), true);
    assert.equal(d.done(state({ elapsedSec: 240, maxWeapons: 0 })), false);
    assert.equal(d.done(state({ elapsedSec: 240, maxWeapons: 2 })), false);
    assert.equal(d.done(state({ elapsedSec: 239, maxWeapons: 1 })), false);
    assert.equal(d.broken!(state({ maxWeapons: 1 })), '');
    assert.ok(d.broken!(state({ maxWeapons: 2 })).length > 0);
    assert.equal(d.progress(state({ elapsedSec: 600, weapons: 1, maxWeapons: 1 })),
      '10:00 / 04:00 · 무기 1정(최대 1정)');
  });

  test('progress 시계 포맷: 소수 초 내림, 음수는 00:00', () => {
    const d = byId('jesse_no_hit');
    assert.equal(d.progress(state({ elapsedSec: 59.9 })), '00:59 / 02:30 · 피격 0회');
    assert.equal(d.progress(state({ elapsedSec: -5 })), '00:00 / 02:30 · 피격 0회');
  });

  test('masteryForCharacter / masteryPerkForCharacter', () => {
    assert.equal(masteryForCharacter('minjun')?.id, 'minjun_parcel3');
    assert.equal(masteryForCharacter('nobody'), null);
    assert.equal(masteryForCharacter(''), null);
    assert.equal(masteryPerkForCharacter('minjun', {}), null);
    assert.equal(masteryPerkForCharacter('minjun', { minjun_parcel3: '' }), null);
    assert.deepEqual(
      masteryPerkForCharacter('minjun', { minjun_parcel3: '2026-12-24' }),
      { stat: 'magnet', amount: 0.2, label: '자석 범위 +20%' });
    // 다른 배달원 완료 기록으로는 퍼크가 열리지 않음
    assert.equal(masteryPerkForCharacter('nova', { minjun_parcel3: '2026-12-24' }), null);
    assert.equal(masteryPerkForCharacter('nobody', { minjun_parcel3: 'x' }), null);
  });

  test('orderedContracts: 입력 순서 우선 + 누락 의뢰 뒤에 추가, 미지 id 무시', () => {
    assert.deepEqual(orderedContracts([]).map((d) => d.id),
      MASTERY_CONTRACTS.map((d) => d.id));
    const reordered = orderedContracts(['nova', 'minjun']);
    assert.deepEqual(reordered.slice(0, 2).map((d) => d.characterId), ['nova', 'minjun']);
    assert.equal(reordered.length, 6);
    assert.equal(new Set(reordered.map((d) => d.id)).size, 6);
    const withUnknown = orderedContracts(['ghost', 'jesse']);
    assert.equal(withUnknown[0].characterId, 'jesse');
    assert.equal(withUnknown.length, 6);
    const full = orderedContracts(['nova', 'reco', 'elizabeth', 'jesse', 'hangyeol', 'minjun']);
    assert.deepEqual(full.map((d) => d.characterId),
      ['nova', 'reco', 'elizabeth', 'jesse', 'hangyeol', 'minjun']);
  });

  test('orderedContracts 중복 characterId 는 한 번만 반환', () => {
    const out = orderedContracts(['minjun', 'minjun', 'nova', 'nova']);
    assert.equal(out.length, 6);
    assert.equal(new Set(out.map((d) => d.id)).size, 6);
  });
});
