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
    this.speed = new Float32Array(cap);
    this.hp = new Float32Array(cap);
    this.kind = new Uint8Array(cap);
    this.hitFlash = new Float32Array(cap);
    this.freeStack = new Int16Array(cap);
    this.freeTop = cap;
    for (let i = 0; i < cap; i++) this.freeStack[i] = cap - 1 - i;
  }

  spawn(x: number, y: number, radius: number, speed: number, hp: number, kind: number): number {
    if (this.freeTop === 0) return -1; // policy: skip
    const id = this.freeStack[--this.freeTop];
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
    this.count++;
    return id;
  }

  release(id: number): void {
    if (this.active[id] === 0) return;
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
    this.freeStack = new Int16Array(cap);
    this.freeTop = cap;
    for (let i = 0; i < cap; i++) this.freeStack[i] = cap - 1 - i;
  }

  spawn(x: number, y: number, vx: number, vy: number, radius: number, ttl: number): number {
    if (this.freeTop === 0) return -1; // policy: skip
    const id = this.freeStack[--this.freeTop];
    this.active[id] = 1;
    this.x[id] = x;
    this.y[id] = y;
    this.vx[id] = vx;
    this.vy[id] = vy;
    this.radius[id] = radius;
    this.ttl[id] = ttl;
    this.count++;
    return id;
  }

  release(id: number): void {
    if (this.active[id] === 0) return;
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

export class StampPool {
  readonly cap: number;
  private readonly policy: PoolExhaustionPolicy;
  count: number;
  readonly active: Uint8Array;
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly tier: Uint8Array;
  readonly magnetized: Uint8Array;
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
    this.magnetized = new Uint8Array(cap);
    this.freeStack = new Int16Array(cap);
    this.freeTop = cap;
    for (let i = 0; i < cap; i++) this.freeStack[i] = cap - 1 - i;
  }

  spawn(x: number, y: number, tier: number): number {
    if (this.freeTop === 0) return -1; // policy: skip
    const id = this.freeStack[--this.freeTop];
    this.active[id] = 1;
    this.x[id] = x;
    this.y[id] = y;
    this.tier[id] = tier;
    this.magnetized[id] = 0;
    this.count++;
    return id;
  }

  release(id: number): void {
    if (this.active[id] === 0) return;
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
    if (this.active[id] === 0) return;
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

  spawn(x: number, y: number, value: number, isCrit: boolean): number {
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
    this.fifoPushTail(id);
    this.count++;
    return id;
  }

  release(id: number): void {
    if (this.active[id] === 0) return;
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

export class HazardZonePool {
  readonly cap: number;
  private readonly policy: PoolExhaustionPolicy;
  count: number;
  readonly active: Uint8Array;
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly radius: Float32Array;
  readonly angle: Float32Array;
  constructor(cap: number, policy: PoolExhaustionPolicy) {
    this.cap = cap;
    this.policy = policy;
    this.count = 0;
    this.active = new Uint8Array(cap);
    this.x = new Float32Array(cap);
    this.y = new Float32Array(cap);
    this.radius = new Float32Array(cap);
    this.angle = new Float32Array(cap);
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
