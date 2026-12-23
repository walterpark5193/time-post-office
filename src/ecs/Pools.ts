import type { PoolExhaustionPolicy } from '../config/types';

/* =========================================================================
   [MODULE: src/ecs/Pools.ts]
   전량 TypedArray SoA 고정 풀 + engine.json 풀 고갈 정책(skip / recycleOldest)
   - ParticlePool, DamageNumberPool: Int16Array 침입형 이중 연결 FIFO로 O(1) 최장수 재사용
   ========================================================================= */
export class EnemyPool {
  readonly cap: number;
  private readonly policy: PoolExhaustionPolicy;
  count: number;
  readonly active: Uint8Array;
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly vx: Float32Array;
  readonly vy: Float32Array;
  readonly radius: Float32Array;
  readonly speed: Float32Array;
  readonly hp: Float32Array;
  readonly kind: Uint8Array;
  readonly hitFlash: Float32Array;
  /** 1단계 본게임: 접촉 쿨타임/피해/경험치/둔화/원거리 타이머 */
  readonly contactCd: Float32Array;
  readonly damage: Float32Array;
  readonly expValue: Float32Array;
  readonly slowTimer: Float32Array;
  readonly slowFactor: Float32Array;
  readonly rangedCd: Float32Array;
  readonly lastHitSeq: Int32Array;
  /** 2단계: 엘리트 여부(소포 상자 드롭) / 보스 정의 인덱스(-1=일반) */
  readonly elite: Uint8Array;
  readonly boss: Int8Array;
  /** 아트 아틀라스 프레임 id (ArtAtlas ART_ID, 스폰 시 GameScene이 배정) */
  readonly art: Uint8Array;
  /** 슬롯 재사용 세대 — 유도 투사체가 옛 목표를 쫓지 않도록 */
  readonly generation: Int32Array;
  /** 일반 몹 고유 기믹 AI 상태(0=추격/대기, 1=돌진 예고, 2=직선 돌진) · 남은 타이머(초) · 돌진 방향 단위벡터 */
  readonly aiState: Uint8Array;
  readonly aiTimer: Float32Array;
  readonly aiDirX: Float32Array;
  readonly aiDirY: Float32Array;
  private readonly freeStack: Int16Array;
  freeTop: number;
  private readonly seq: Int32Array;
  private nextSeq: number;
  constructor(cap: number, policy: PoolExhaustionPolicy) {
    this.cap = cap;
    this.policy = policy;
    this.count = 0;
    this.active = new Uint8Array(cap);
    this.x = new Float32Array(cap);
    this.y = new Float32Array(cap);
    this.vx = new Float32Array(cap);
    this.vy = new Float32Array(cap);
    this.radius = new Float32Array(cap);
    this.speed = new Float32Array(cap);
    this.hp = new Float32Array(cap);
    this.kind = new Uint8Array(cap);
    this.hitFlash = new Float32Array(cap);
    this.contactCd = new Float32Array(cap);
    this.damage = new Float32Array(cap);
    this.expValue = new Float32Array(cap);
    this.slowTimer = new Float32Array(cap);
    this.slowFactor = new Float32Array(cap);
    this.rangedCd = new Float32Array(cap);
    this.lastHitSeq = new Int32Array(cap);
    this.elite = new Uint8Array(cap);
    this.boss = new Int8Array(cap).fill(-1);
    this.art = new Uint8Array(cap);
    this.generation = new Int32Array(cap);
    this.aiState = new Uint8Array(cap);
    this.aiTimer = new Float32Array(cap);
    this.aiDirX = new Float32Array(cap);
    this.aiDirY = new Float32Array(cap);
    this.freeStack = new Int16Array(cap);
    this.freeTop = cap;
    for (let i = 0; i < cap; i++) this.freeStack[i] = cap - 1 - i;
    this.seq = new Int32Array(cap);
    this.nextSeq = 1;
  }

  spawn(x: number, y: number, radius: number, speed: number, hp: number, kind: number): number {
    let id: number;
    if (this.freeTop === 0) {
      if (this.policy !== 'recycleOldest' || this.cap === 0) return -1; // policy: skip
      id = -1;
      for (let i = 0; i < this.cap; i++) {
        if (this.active[i] === 0 || this.boss[i] >= 0) continue; // 보스는 재사용하지 않는다
        if (id < 0 || this.seq[i] < this.seq[id]) id = i;
      }
      if (id < 0) return -1;
      this.count--; // 아래에서 다시 센다
    } else {
      id = this.freeStack[--this.freeTop];
    }
    this.seq[id] = this.nextSeq++;
    this.active[id] = 1;
    this.x[id] = x;
    this.y[id] = y;
    this.vx[id] = 0;
    this.vy[id] = 0;
    this.radius[id] = radius;
    this.speed[id] = speed;
    this.hp[id] = hp;
    this.kind[id] = kind;
    this.hitFlash[id] = 0;
    this.contactCd[id] = 0;
    this.damage[id] = 0;
    this.expValue[id] = 0;
    this.slowTimer[id] = 0;
    this.slowFactor[id] = 0;
    this.rangedCd[id] = 0;
    this.lastHitSeq[id] = -1;
    this.elite[id] = 0;
    this.boss[id] = -1;
    this.art[id] = 0;
    this.generation[id]++;
    this.aiState[id] = 0;
    this.aiTimer[id] = 0;
    this.aiDirX[id] = 0;
    this.aiDirY[id] = 0;
    this.count++;
    return id;
  }

  release(id: number): void {
    if (id < 0 || id >= this.cap || this.active[id] === 0) return;
    this.active[id] = 0;
    // 슬롯 재사용 시 이전 적의 기믹 상태가 남지 않게 즉시 비운다
    this.aiState[id] = 0;
    this.aiTimer[id] = 0;
    this.aiDirX[id] = 0;
    this.aiDirY[id] = 0;
    this.freeStack[this.freeTop++] = id;
    this.count--;
  }

  clear() {
    this.active.fill(0);
    this.aiState.fill(0);
    this.aiTimer.fill(0);
    this.aiDirX.fill(0);
    this.aiDirY.fill(0);
    this.count = 0;
    this.freeTop = this.cap;
    for (let i = 0; i < this.cap; i++) this.freeStack[i] = this.cap - 1 - i;
  }
}

/** 관통 투사체가 이미 맞힌 적 목록 상한 (투사체당) */
export const PROJECTILE_HIT_LIST_MAX = 16;

export class ProjectilePool {
  readonly cap: number;
  private readonly policy: PoolExhaustionPolicy;
  count: number;
  readonly active: Uint8Array;
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly vx: Float32Array;
  readonly vy: Float32Array;
  readonly radius: Float32Array;
  readonly ttl: Float32Array;
  /** 1단계 본게임: 피해/관통/유도/폭발/넉백/적대 여부/고유 번호 */
  readonly damage: Float32Array;
  readonly pierce: Int16Array;
  readonly homing: Uint8Array;
  readonly targetId: Int16Array;
  /** 유도 목표의 세대 번호 (EnemyPool.generation 대조) */
  readonly targetGen: Int32Array;
  /** 관통 히트 목록: hitIds[id * MAX + n], n < hitCount[id] */
  readonly hitIds: Int16Array;
  readonly hitCount: Uint8Array;
  readonly blastRadius: Float32Array;
  readonly knockback: Float32Array;
  readonly hostile: Uint8Array;
  /** 적대 탄환 종류(hostile=1일 때): 0=일반, 1=봉인 왁스 탄(피격 시 감속), 2=연체 독촉장 도장 탄(부유), 3=세단기 종이 파편 */
  readonly hostileKind: Uint8Array;
  readonly seq: Int32Array;
  /** 발사한 무기 인덱스 (−1 = 무기 투사체 아님: 적 탄환·환경 탄) — 렌더링 전용 */
  readonly weaponIdx: Int8Array;
  /** 스폰 시점의 진화 여부 (0/1) — 렌더링 전용, 시뮬레이션에는 쓰지 않는다 */
  readonly evolved: Uint8Array;
  private nextSeq: number;
  private readonly freeStack: Int16Array;
  freeTop: number;
  constructor(cap: number, policy: PoolExhaustionPolicy) {
    this.cap = cap;
    this.policy = policy;
    this.count = 0;
    this.active = new Uint8Array(cap);
    this.x = new Float32Array(cap);
    this.y = new Float32Array(cap);
    this.vx = new Float32Array(cap);
    this.vy = new Float32Array(cap);
    this.radius = new Float32Array(cap);
    this.ttl = new Float32Array(cap);
    this.damage = new Float32Array(cap);
    this.pierce = new Int16Array(cap);
    this.homing = new Uint8Array(cap);
    this.targetId = new Int16Array(cap);
    this.targetGen = new Int32Array(cap);
    this.hitIds = new Int16Array(cap * PROJECTILE_HIT_LIST_MAX);
    this.hitCount = new Uint8Array(cap);
    this.blastRadius = new Float32Array(cap);
    this.knockback = new Float32Array(cap);
    this.hostile = new Uint8Array(cap);
    this.hostileKind = new Uint8Array(cap);
    this.seq = new Int32Array(cap);
    this.weaponIdx = new Int8Array(cap).fill(-1);
    this.evolved = new Uint8Array(cap);
    this.nextSeq = 1;
    this.freeStack = new Int16Array(cap);
    this.freeTop = cap;
    for (let i = 0; i < cap; i++) this.freeStack[i] = cap - 1 - i;
  }

  spawn(x: number, y: number, vx: number, vy: number, radius: number, ttl: number): number {
    let id: number;
    if (this.freeTop === 0) {
      if (this.policy !== 'recycleOldest' || this.cap === 0) return -1; // policy: skip
      id = -1;
      for (let i = 0; i < this.cap; i++) {
        if (this.active[i] === 0) continue;
        if (id < 0 || this.seq[i] < this.seq[id]) id = i;
      }
      if (id < 0) return -1;
      this.count--;
    } else {
      id = this.freeStack[--this.freeTop];
    }
    this.active[id] = 1;
    this.x[id] = x;
    this.y[id] = y;
    this.vx[id] = vx;
    this.vy[id] = vy;
    this.radius[id] = radius;
    this.ttl[id] = ttl;
    this.damage[id] = 0;
    this.pierce[id] = 0;
    this.homing[id] = 0;
    this.targetId[id] = -1;
    this.targetGen[id] = -1;
    this.hitCount[id] = 0;
    this.blastRadius[id] = 0;
    this.knockback[id] = 0;
    this.hostile[id] = 0;
    this.hostileKind[id] = 0;
    this.seq[id] = this.nextSeq++;
    this.weaponIdx[id] = -1;
    this.evolved[id] = 0;
    this.count++;
    return id;
  }

  /** 관통 히트 목록에 이미 있는 적인지 (할당 없음) */
  hasHit(id: number, enemyId: number): boolean {
    const base = id * PROJECTILE_HIT_LIST_MAX;
    const n = this.hitCount[id];
    for (let i = 0; i < n; i++) {
      if (this.hitIds[base + i] === enemyId) return true;
    }
    return false;
  }

  recordHit(id: number, enemyId: number): void {
    const n = this.hitCount[id];
    if (n < PROJECTILE_HIT_LIST_MAX) {
      this.hitIds[id * PROJECTILE_HIT_LIST_MAX + n] = enemyId;
      this.hitCount[id] = n + 1;
    }
  }

  release(id: number): void {
    if (id < 0 || id >= this.cap || this.active[id] === 0) return;
    this.active[id] = 0;
    this.freeStack[this.freeTop++] = id;
    this.count--;
  }

  clear() {
    this.active.fill(0);
    this.weaponIdx.fill(-1);
    this.evolved.fill(0);
    this.hostile.fill(0);
    this.hostileKind.fill(0);
    this.count = 0;
    this.freeTop = this.cap;
    for (let i = 0; i < this.cap; i++) this.freeStack[i] = this.cap - 1 - i;
  }
}

export class StampPool {
  readonly cap: number;
  private readonly policy: PoolExhaustionPolicy;
  count: number;
  readonly active: Uint8Array;
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly tier: Uint8Array;
  /** 아이콘 종류(0..6) — 표시 전용. 255 = 미지정(기존 tier 사각형 폴백) */
  readonly kind: Uint8Array;
  readonly magnetized: Uint8Array;
  readonly expValue: Float32Array;
  private readonly freeStack: Int16Array;
  freeTop: number;
  constructor(cap: number, policy: PoolExhaustionPolicy) {
    this.cap = cap;
    this.policy = policy;
    this.count = 0;
    this.active = new Uint8Array(cap);
    this.x = new Float32Array(cap);
    this.y = new Float32Array(cap);
    this.tier = new Uint8Array(cap);
    this.kind = new Uint8Array(cap);
    this.magnetized = new Uint8Array(cap);
    this.expValue = new Float32Array(cap);
    this.freeStack = new Int16Array(cap);
    this.freeTop = cap;
    for (let i = 0; i < cap; i++) this.freeStack[i] = cap - 1 - i;
  }

  /**
   * 우표 스폰. 풀이 가득 차면 정책에 따라:
   * - recycleOldest: 가장 가까운 활성 우표에 경험치를 병합하고 -1을 돌려준다
   *   (호출측이 expValue를 덮어쓰지 않도록. 정지 플레이로 풀이 포화해도 경험치가 사라지지 않는다)
   * - skip: 그대로 버린다
   * expValue를 넘기면 그 값을, 아니면 tier+1을 쓴다.
   */
  spawn(x: number, y: number, tier: number, expValue?: number): number {
    const value = expValue !== undefined && expValue > 0 ? expValue : tier + 1;
    if (this.freeTop === 0) {
      if (this.policy !== 'recycleOldest') return -1; // policy: skip
      let best = -1; let bestSq = Infinity;
      for (let i = 0; i < this.cap; i++) {
        if (this.active[i] === 0) continue;
        const dx = this.x[i] - x; const dy = this.y[i] - y;
        const dSq = dx * dx + dy * dy;
        if (dSq < bestSq) { bestSq = dSq; best = i; }
      }
      if (best < 0) return -1;
      this.expValue[best] += value;
      if (this.tier[best] < 2 && this.expValue[best] >= 3) this.tier[best] = 2;
      return -1; // 병합 완료 — 호출측은 새 칸으로 취급하지 않는다
    }
    const id = this.freeStack[--this.freeTop];
    this.active[id] = 1;
    this.x[id] = x;
    this.y[id] = y;
    this.tier[id] = tier;
    this.kind[id] = 255; // 호출측이 아이콘 종류를 지정하지 않으면 기존 사각형으로 그린다
    this.magnetized[id] = 0;
    this.expValue[id] = value;
    this.count++;
    return id;
  }

  release(id: number): void {
    if (id < 0 || id >= this.cap || this.active[id] === 0) return;
    this.active[id] = 0;
    this.freeStack[this.freeTop++] = id;
    this.count--;
  }

  clear() {
    this.active.fill(0);
    this.count = 0;
    this.freeTop = this.cap;
    for (let i = 0; i < this.cap; i++) this.freeStack[i] = this.cap - 1 - i;
  }
}

export class ParticlePool {
  readonly cap: number;
  private readonly policy: PoolExhaustionPolicy;
  count: number;
  readonly active: Uint8Array;
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly vx: Float32Array;
  readonly vy: Float32Array;
  readonly life: Float32Array;
  private readonly maxLife: Float32Array;
  readonly colorIdx: Uint8Array;
  private readonly freeStack: Int16Array;
  freeTop: number;
  private readonly fifoPrev: Int16Array;
  private readonly fifoNext: Int16Array;
  private fifoHead: number;
  private fifoTail: number;
  constructor(cap: number, policy: PoolExhaustionPolicy) {
    this.cap = cap;
    this.policy = policy; // "recycleOldest"
    this.count = 0;
    this.active = new Uint8Array(cap);
    this.x = new Float32Array(cap);
    this.y = new Float32Array(cap);
    this.vx = new Float32Array(cap);
    this.vy = new Float32Array(cap);
    this.life = new Float32Array(cap);
    this.maxLife = new Float32Array(cap);
    this.colorIdx = new Uint8Array(cap);
    this.freeStack = new Int16Array(cap);
    this.freeTop = cap;
    this.fifoPrev = new Int16Array(cap);
    this.fifoNext = new Int16Array(cap);
    this.fifoHead = -1;
    this.fifoTail = -1;
    this.clear();
  }

  private fifoPushTail(id: number): void {
    this.fifoPrev[id] = this.fifoTail;
    this.fifoNext[id] = -1;
    if (this.fifoTail !== -1) this.fifoNext[this.fifoTail] = id;
    else this.fifoHead = id;
    this.fifoTail = id;
  }

  private fifoUnlink(id: number): void {
    const p = this.fifoPrev[id];
    const n = this.fifoNext[id];
    if (p !== -1) this.fifoNext[p] = n;
    else this.fifoHead = n;
    if (n !== -1) this.fifoPrev[n] = p;
    else this.fifoTail = p;
    this.fifoPrev[id] = -1;
    this.fifoNext[id] = -1;
  }

  spawn(x: number, y: number, vx: number, vy: number, life: number, colorIdx: number): number {
    if (this.freeTop === 0) {
      if (this.policy === 'recycleOldest' && this.fifoHead !== -1) {
        this.release(this.fifoHead);
      } else {
        return -1;
      }
    }
    const id = this.freeStack[--this.freeTop];
    this.active[id] = 1;
    this.x[id] = x;
    this.y[id] = y;
    this.vx[id] = vx;
    this.vy[id] = vy;
    this.life[id] = life;
    this.maxLife[id] = life;
    this.colorIdx[id] = colorIdx;
    this.fifoPushTail(id);
    this.count++;
    return id;
  }

  release(id: number): void {
    if (id < 0 || id >= this.cap || this.active[id] === 0) return;
    this.active[id] = 0;
    this.fifoUnlink(id);
    this.freeStack[this.freeTop++] = id;
    this.count--;
  }

  clear() {
    this.active.fill(0);
    this.fifoPrev.fill(-1);
    this.fifoNext.fill(-1);
    this.fifoHead = -1;
    this.fifoTail = -1;
    this.count = 0;
    this.freeTop = this.cap;
    for (let i = 0; i < this.cap; i++) this.freeStack[i] = this.cap - 1 - i;
  }
}

export class DamageNumberPool {
  readonly cap: number;
  private readonly riseSpeedY: number;
  private readonly defaultLife: number;
  private readonly policy: PoolExhaustionPolicy;
  count: number;
  readonly active: Uint8Array;
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly vy: Float32Array;
  readonly life: Float32Array;
  readonly value: Int32Array;
  readonly isCrit: Uint8Array;
  /** 황금 소인(전설)으로 한 번 더 터진 피해 숫자 — 렌더 전용(황금 열) */
  readonly isGolden: Uint8Array;
  private readonly freeStack: Int16Array;
  freeTop: number;
  private readonly fifoPrev: Int16Array;
  private readonly fifoNext: Int16Array;
  private fifoHead: number;
  private fifoTail: number;
  constructor(cap: number, riseSpeedY: number, lifeSec: number, policy: PoolExhaustionPolicy) {
    this.cap = cap;
    this.riseSpeedY = riseSpeedY;
    this.defaultLife = lifeSec;
    this.policy = policy; // "recycleOldest"
    this.count = 0;
    this.active = new Uint8Array(cap);
    this.x = new Float32Array(cap);
    this.y = new Float32Array(cap);
    this.vy = new Float32Array(cap);
    this.life = new Float32Array(cap);
    this.value = new Int32Array(cap);
    this.isCrit = new Uint8Array(cap);
    this.isGolden = new Uint8Array(cap);
    this.freeStack = new Int16Array(cap);
    this.freeTop = cap;
    this.fifoPrev = new Int16Array(cap);
    this.fifoNext = new Int16Array(cap);
    this.fifoHead = -1;
    this.fifoTail = -1;
    this.clear();
  }

  private fifoPushTail(id: number): void {
    this.fifoPrev[id] = this.fifoTail;
    this.fifoNext[id] = -1;
    if (this.fifoTail !== -1) this.fifoNext[this.fifoTail] = id;
    else this.fifoHead = id;
    this.fifoTail = id;
  }

  private fifoUnlink(id: number): void {
    const p = this.fifoPrev[id];
    const n = this.fifoNext[id];
    if (p !== -1) this.fifoNext[p] = n;
    else this.fifoHead = n;
    if (n !== -1) this.fifoPrev[n] = p;
    else this.fifoTail = p;
    this.fifoPrev[id] = -1;
    this.fifoNext[id] = -1;
  }

  spawn(x: number, y: number, value: number, isCrit: boolean, isGolden = false): number {
    if (this.freeTop === 0) {
      if (this.policy === 'recycleOldest' && this.fifoHead !== -1) {
        this.release(this.fifoHead);
      } else {
        return -1;
      }
    }
    const id = this.freeStack[--this.freeTop];
    this.active[id] = 1;
    this.x[id] = x;
    this.y[id] = y;
    this.vy[id] = this.riseSpeedY;
    this.life[id] = this.defaultLife;
    this.value[id] = value;
    this.isCrit[id] = isCrit ? 1 : 0;
    this.isGolden[id] = isGolden ? 1 : 0;
    this.fifoPushTail(id);
    this.count++;
    return id;
  }

  release(id: number): void {
    if (id < 0 || id >= this.cap || this.active[id] === 0) return;
    this.active[id] = 0;
    this.fifoUnlink(id);
    this.freeStack[this.freeTop++] = id;
    this.count--;
  }

  clear() {
    this.active.fill(0);
    this.isGolden.fill(0);
    this.fifoPrev.fill(-1);
    this.fifoNext.fill(-1);
    this.fifoHead = -1;
    this.fifoTail = -1;
    this.count = 0;
    this.freeTop = this.cap;
    for (let i = 0; i < this.cap; i++) this.freeStack[i] = this.cap - 1 - i;
  }
}

export class HazardZonePool {
  readonly cap: number;
  private readonly policy: PoolExhaustionPolicy;
  count: number;
  readonly active: Uint8Array;
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly radius: Float32Array;
  readonly angle: Float32Array;
  /** 1단계 본게임 장판: 지속시간/초당피해/둔화/틱 타이머 */
  readonly ttl: Float32Array;
  readonly dps: Float32Array;
  readonly slowFactor: Float32Array;
  readonly tickCd: Float32Array;
  constructor(cap: number, policy: PoolExhaustionPolicy) {
    this.cap = cap;
    this.policy = policy;
    this.count = 0;
    this.active = new Uint8Array(cap);
    this.x = new Float32Array(cap);
    this.y = new Float32Array(cap);
    this.radius = new Float32Array(cap);
    this.angle = new Float32Array(cap);
    this.ttl = new Float32Array(cap);
    this.dps = new Float32Array(cap);
    this.slowFactor = new Float32Array(cap);
    this.tickCd = new Float32Array(cap);
  }

  /** 본게임 장판 스폰. 빈 슬롯이 없으면 가장 오래된(낮은 ttl) 장판을 재사용한다. */
  spawnZone(x: number, y: number, radius: number, ttl: number, dps: number, slowFactor: number): number {
    let slot = -1;
    let oldestTtl = Infinity;
    for (let i = 0; i < this.cap; i++) {
      if (this.active[i] === 0) { slot = i; break; }
      if (this.policy === 'recycleOldest' && this.ttl[i] < oldestTtl) { oldestTtl = this.ttl[i]; slot = i; }
    }
    if (slot < 0) return -1;
    if (this.active[slot] === 0) this.count++;
    this.active[slot] = 1;
    this.x[slot] = x; this.y[slot] = y; this.radius[slot] = radius;
    this.angle[slot] = 0; this.ttl[slot] = ttl; this.dps[slot] = dps;
    this.slowFactor[slot] = slowFactor; this.tickCd[slot] = 0;
    return slot;
  }

  releaseZone(id: number): void {
    if (id < 0 || id >= this.cap || this.active[id] === 0) return;
    this.active[id] = 0;
    this.count--;
  }

  clearZones(): void {
    this.active.fill(0);
    this.count = 0;
  }

  initBench(count: number, orbitRadius: number, zoneRadius: number, playerX: number, playerY: number): void {
    const n = Math.min(count, this.cap);
    this.active.fill(0);
    this.count = n;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      this.active[i] = 1;
      this.angle[i] = a;
      this.radius[i] = zoneRadius;
      this.x[i] = playerX + Math.cos(a) * orbitRadius;
      this.y[i] = playerY + Math.sin(a) * orbitRadius;
    }
  }
}

/**
 * 필드 드롭 아이템 풀 (대형 자석 우표 · 회복 소포 · 황금 모래시계 · 특급 소인 폭탄)
 * 고정 TypedArray SoA — 픽업/렌더 핫패스에서 객체·배열 할당 없음.
 * 빈 칸이 있으면 커서부터 빈 칸을 쓰고, 가득 차면 정책(engine.json
 * pools.exhaustionPolicy.fieldItems)에 따라 가장 오래된(seq 최소) 칸을
 * 덮어쓰거나(recycleOldest) 스폰을 건너뛴다(skip, -1 반환).
 */
export class FieldItemPool {
  readonly cap: number;
  private readonly policy: PoolExhaustionPolicy;
  count: number;
  readonly active: Uint8Array;
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly kind: Uint8Array;
  /** 부유 애니메이션 위상 (렌더 전용, 스폰 시 1회 배정) */
  readonly phase: Float32Array;
  /** 배치 순서 — 가득 찼을 때 가장 오래된 칸을 확인하기 위한 일련번호 */
  private readonly seq: Int32Array;
  private nextSeq: number;
  private cursor: number;
  constructor(cap: number, policy: PoolExhaustionPolicy) {
    this.cap = cap;
    this.policy = policy;
    this.count = 0;
    this.active = new Uint8Array(cap);
    this.x = new Float32Array(cap);
    this.y = new Float32Array(cap);
    this.kind = new Uint8Array(cap);
    this.phase = new Float32Array(cap);
    this.seq = new Int32Array(cap);
    this.nextSeq = 0;
    this.cursor = 0;
  }

  spawn(x: number, y: number, kind: number, phase: number): number {
    if (this.cap === 0) return -1;
    let slot = -1;
    for (let n = 0; n < this.cap; n++) {
      const i = (this.cursor + n) % this.cap;
      if (this.active[i] === 0) { slot = i; break; }
    }
    if (slot < 0) {
      if (this.policy !== 'recycleOldest') return -1; // policy: skip
      // 커서 위치가 아니라 실제 배치 순서(seq)가 가장 오래된 칸을 덮어쓴다
      slot = 0;
      for (let i = 1; i < this.cap; i++) {
        if (this.seq[i] < this.seq[slot]) slot = i;
      }
    } else {
      this.count++;
    }
    this.cursor = (slot + 1) % this.cap;
    this.active[slot] = 1;
    this.x[slot] = x;
    this.y[slot] = y;
    this.kind[slot] = kind;
    this.phase[slot] = phase;
    this.seq[slot] = this.nextSeq++;
    return slot;
  }

  release(id: number): void {
    if (id < 0 || id >= this.cap || this.active[id] === 0) return;
    this.active[id] = 0;
    this.count--;
  }

  clear(): void {
    this.active.fill(0);
    this.count = 0;
    this.cursor = 0;
    this.nextSeq = 0;
  }
}

/**
 * 맵 파괴 오브젝트 풀 (낡은 우체통 · 방치된 소포) — 고정 TypedArray SoA, 핫패스 할당 없음.
 * 적 풀과 완전히 분리된 풀이라 처치 수·경험치·피버·보스 판정에 관여하지 않는다.
 * 칸 수는 engine.json pools.destructibles, 가득 차면 정책
 * (pools.exhaustionPolicy.destructibles)에 따라 건너뛰거나(skip) 가장 오래된
 * 칸을 덮어쓴다(recycleOldest).
 */
export class DestructiblePool {
  readonly cap: number;
  private readonly policy: PoolExhaustionPolicy;
  count: number;
  readonly active: Uint8Array;
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly kind: Uint8Array;
  readonly hp: Float32Array;
  readonly maxHp: Float32Array;
  readonly radius: Float32Array;
  readonly hitFlash: Float32Array;
  private readonly freeStack: Int16Array;
  private freeTop: number;
  /** 배치 순서 — recycleOldest 때 가장 오래된 칸을 확인하기 위한 일련번호 */
  private readonly seq: Int32Array;
  private nextSeq: number;
  constructor(cap: number, policy: PoolExhaustionPolicy) {
    this.cap = cap;
    this.policy = policy;
    this.count = 0;
    this.active = new Uint8Array(cap);
    this.x = new Float32Array(cap);
    this.y = new Float32Array(cap);
    this.kind = new Uint8Array(cap);
    this.hp = new Float32Array(cap);
    this.maxHp = new Float32Array(cap);
    this.radius = new Float32Array(cap);
    this.hitFlash = new Float32Array(cap);
    this.freeStack = new Int16Array(cap);
    this.freeTop = cap;
    for (let i = 0; i < cap; i++) this.freeStack[i] = cap - 1 - i;
    this.seq = new Int32Array(cap);
    this.nextSeq = 0;
  }

  spawn(x: number, y: number, kind: number, hp: number, radius: number): number {
    if (this.cap === 0) return -1;
    let id: number;
    if (this.freeTop === 0) {
      if (this.policy !== 'recycleOldest') return -1; // policy: skip
      id = 0;
      for (let i = 1; i < this.cap; i++) {
        if (this.seq[i] < this.seq[id]) id = i;
      }
      this.count--; // 아래에서 다시 세어 덮어쓰기 전후 개수를 맞춘다
    } else {
      id = this.freeStack[--this.freeTop];
    }
    this.active[id] = 1;
    this.x[id] = x;
    this.y[id] = y;
    this.kind[id] = kind;
    this.hp[id] = hp;
    this.maxHp[id] = hp;
    this.radius[id] = radius;
    this.hitFlash[id] = 0;
    this.seq[id] = this.nextSeq++;
    this.count++;
    return id;
  }

  release(id: number): void {
    if (id < 0 || id >= this.cap || this.active[id] === 0) return;
    this.active[id] = 0;
    this.freeStack[this.freeTop++] = id;
    this.count--;
  }

  clear(): void {
    this.active.fill(0);
    this.count = 0;
    this.freeTop = this.cap;
    for (let i = 0; i < this.cap; i++) this.freeStack[i] = this.cap - 1 - i;
    this.nextSeq = 0;
  }
}
