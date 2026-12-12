import type { EngineConfig, ViewportMetrics } from '../config/types';
import { AudioUnlock } from '../audio/AudioUnlock';
import { SpatialGrid } from '../core/SpatialGrid';
import {
  DamageNumberPool, EnemyPool, HazardZonePool, ParticlePool, ProjectilePool, StampPool,
  PROJECTILE_HIT_LIST_MAX
} from '../ecs/Pools';
import { BitmapNumberAtlas } from '../render/BitmapNumberAtlas';
import { SPRITE_ID, SpriteAtlas } from '../render/SpriteAtlas';
import { InputManager } from '../input/InputManager';
import { PopupCardModal } from '../ui/PopupGuard';
import { showToast } from '../utils/uiHelpers';

/**
 * [MODULE: src/game/GameScene.ts] 1단계 플레이 코어 + 레벨업/무기 성장
 * - 60Hz 고정 스텝, TypedArray SoA 풀, 64px 공간 해시 (Phase 0 엔진 재사용)
 * - 핫패스(고정 스텝/렌더)에서 객체·배열·클로저 생성 없음.
 *   레벨업 카드 후보 구성 같은 비핫패스에서만 할당한다.
 * - 무기/패시브/적 수치는 전부 engine.json game 섹션 데이터 테이블.
 * - 범위 밖: 진화, 보스, 메타, 실제 아트.
 */

interface Choice { id: string; tag: string; name: string; sub: string }

const MAX_BEAMS = 32;

export class GameScene {
  private readonly cfg: EngineConfig;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly audio: AudioUnlock;
  private readonly atlas: SpriteAtlas;
  private readonly numAtlas: BitmapNumberAtlas;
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
  private faceX = 1; private faceY = 0;
  // 진행
  private gameTime = 0;
  private level = 1; private exp = 0; private kills = 0;
  private pendingLevels = 0;
  private started = false; private paused = true; private over = false;
  private accumulator = 0; private lastRafMs = 0;
  private spawnTimer = 0; private eliteTimer = 0; private eliteCount = 0;
  private rngState = 0x9e3779b9;
  // 빌드
  private readonly weaponLevel: Uint8Array;
  private readonly weaponTimer: Float32Array;
  private readonly passiveLevel: Uint8Array;
  private cartDir = 1;
  // 파생 스탯 (패시브 변경 시에만 재계산)
  private dmgMul = 1; private speedMul = 1; private cdMul = 1;
  private critChance = 0; private armor = 0; private magnetRadius = 64;
  private regenPerSec = 0; private blockChance = 0;
  // 디버그
  private speedIdx = 0; private invincible = false;
  // 빔/번개 시각 효과 (고정 배열)
  private readonly beamX1 = new Float32Array(MAX_BEAMS);
  private readonly beamY1 = new Float32Array(MAX_BEAMS);
  private readonly beamX2 = new Float32Array(MAX_BEAMS);
  private readonly beamY2 = new Float32Array(MAX_BEAMS);
  private readonly beamTtl = new Float32Array(MAX_BEAMS);
  private readonly beamKind = new Uint8Array(MAX_BEAMS); // 0=레이저 1=번개
  private beamCursor = 0;
  private readonly chainVisited: Int16Array;
  private lastHudMs = 0;
  private hudCache = '';

  constructor(cfg: EngineConfig) {
    this.cfg = cfg;
    this.canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
    this.ctx = this.canvas.getContext('2d', { alpha: false }) as CanvasRenderingContext2D;
    this.audio = new AudioUnlock(cfg.audio);
    this.atlas = new SpriteAtlas(cfg);
    this.numAtlas = new BitmapNumberAtlas(cfg.damageNumber, cfg.colors.outline, cfg.viewport.maxAtlasScale);
    const pol = cfg.pools.exhaustionPolicy;
    this.enemies = new EnemyPool(cfg.pools.enemies, pol.enemies);
    this.projectiles = new ProjectilePool(cfg.pools.projectiles, pol.projectiles);
    this.stamps = new StampPool(cfg.pools.stamps, pol.stamps);
    this.particles = new ParticlePool(cfg.pools.particles, pol.particles);
    this.dmgNums = new DamageNumberPool(cfg.pools.damageNumbers, cfg.damageNumber.riseSpeedY, cfg.damageNumber.lifeSec, pol.damageNumbers);
    this.zones = new HazardZonePool(cfg.pools.hazardZones, pol.hazardZones);
    this.enemyGrid = new SpatialGrid(cfg.pools.enemies, cfg.grid.cellShift, cfg.grid.tableSize);
    this.stampGrid = new SpatialGrid(cfg.pools.stamps, cfg.grid.cellShift, cfg.grid.tableSize);
    this.chainVisited = new Int16Array(cfg.game.tuning.maxChainTargets);
    this.weaponLevel = new Uint8Array(cfg.game.weapons.length);
    this.weaponTimer = new Float32Array(cfg.game.weapons.length);
    this.passiveLevel = new Uint8Array(cfg.game.passives.length);
    this.vp = {
      cssW: 1, cssH: 1, logicalW: cfg.viewport.logicalShortSide,
      logicalH: cfg.viewport.logicalShortSide, backingW: cfg.viewport.logicalShortSide,
      backingH: cfg.viewport.logicalShortSide, dpr: 1, scaleX: 1, scaleY: 1,
      isIntegerScale: true, isMobile: false
    };
    this.boundTick = this.tick.bind(this);
    this.input = new InputManager(this.canvas, cfg.input, () => this.vp, () => this.togglePause());
    this.cardPopup = new PopupCardModal(cfg.ui.popupInputLockMs, (cardId) => this.applyChoice(cardId));
    this.bindLifecycle();
    this.bindUi();
    this.resize();
    this.resetRun();
  }

  /* ---------------- 초기화 / UI ---------------- */

  private nextRand(): number {
    let x = this.rngState;
    x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
    this.rngState = x >>> 0;
    return this.rngState / 4294967296;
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
    const bake = Math.max(vp.scaleX, vp.scaleY);
    this.atlas.bake(bake); this.numAtlas.bake(bake);
    this.render();
  }

  private bindLifecycle(): void {
    window.addEventListener('resize', () => this.resize());
    window.addEventListener('orientationchange', () => {
      setTimeout(() => this.resize(), this.cfg.viewport.orientationResizeDelayMs);
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.started && !this.paused && !this.over) this.pauseGame('탭 전환 자동 일시정지');
    });
    window.addEventListener('blur', () => {
      if (this.started && !this.paused && !this.over) this.pauseGame('포커스 이탈 자동 일시정지');
    });
  }

  private bindUi(): void {
    document.getElementById('btn-start-bench')!.addEventListener('pointerup', async () => {
      await this.audio.unlock();
      document.getElementById('start-overlay')!.classList.add('hidden');
      document.getElementById('game-hud')!.classList.remove('hidden');
      this.started = true; this.paused = false; this.lastRafMs = 0; this.accumulator = 0;
      showToast('배달 시작! 이동만 하면 공격은 자동입니다.');
    });
    document.getElementById('btn-game-pause')!.addEventListener('click', () => this.togglePause());
    document.getElementById('btn-resume')!.addEventListener('click', () => this.resumeGame());
    document.getElementById('btn-restart')!.addEventListener('click', () => {
      document.getElementById('death-overlay')!.classList.add('hidden');
      this.resetRun();
      this.paused = false; this.lastRafMs = 0; this.accumulator = 0;
    });
    // 디버그 버튼/패널은 ?debug=1일 때만 생성한다 (일반 플레이에는 DOM 자체가 없음)
    if (new URLSearchParams(window.location.search).get('debug') === '1') {
      this.createDebugUi();
    }
  }

  private createDebugUi(): void {
    const toggle = document.createElement('button');
    toggle.id = 'btn-debug-toggle'; toggle.type = 'button'; toggle.className = 'btn';
    toggle.textContent = '디버그';
    document.getElementById('game-hud-row')!.appendChild(toggle);
    const panel = document.createElement('div');
    panel.id = 'debug-panel'; panel.className = 'hud-panel';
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
    toggle.addEventListener('click', () => panel.classList.toggle('hidden'));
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
    document.body.appendChild(panel);
    this.updateDebugState();
  }

  private updateDebugState(): void {
    const el = document.getElementById('debug-state');
    if (el) {
      el.textContent = this.cfg.game.debug.speeds[this.speedIdx] + 'x' +
        (this.invincible ? ' · 무적' : '');
    }
  }

  private resetRun(): void {
    this.enemies.clear(); this.projectiles.clear(); this.stamps.clear();
    this.particles.clear(); this.dmgNums.clear(); this.zones.clearZones();
    this.beamTtl.fill(0);
    this.px = 0; this.py = 0; this.faceX = 1; this.faceY = 0;
    this.gameTime = 0; this.level = 1; this.exp = 0; this.kills = 0;
    this.pendingLevels = 0; this.over = false; this.iframe = 0;
    this.spawnTimer = this.cfg.game.tuning.initialSpawnDelaySec; this.eliteTimer = this.cfg.game.spawn.eliteFirstSec;
    this.eliteCount = 0; this.cartDir = 1;
    this.weaponLevel.fill(0); this.weaponTimer.fill(0); this.passiveLevel.fill(0);
    this.weaponLevel[0] = 1; // 시작 무기: 택배 상자
    this.recomputeStats();
    this.maxHp = this.cfg.player.maxHp;
    this.hp = this.maxHp;
    this.hudCache = '';
    this.updateHud(true);
    this.render();
  }

  private recomputeStats(): void {
    const p = this.cfg.game.passives;
    const lv = this.passiveLevel;
    this.dmgMul = 1 + p[0].perLevel * lv[0];
    this.speedMul = 1 + p[1].perLevel * lv[1];
    this.cdMul = Math.max(this.cfg.game.tuning.minCooldownMultiplier, 1 - p[2].perLevel * lv[2]);
    this.critChance = this.cfg.projectile.critChance + p[3].perLevel * lv[3];
    this.armor = p[4].perLevel * lv[4];
    this.magnetRadius = this.cfg.game.baseMagnetRadius * (1 + p[5].perLevel * lv[5]);
    this.regenPerSec = this.cfg.game.tuning.regenPerLevel * lv[6];
    this.blockChance = p[7].perLevel * lv[7];
    const newMax = Math.round(this.cfg.player.maxHp * (1 + p[6].perLevel * lv[6]));
    if (newMax > this.maxHp && this.maxHp > 0) this.hp += newMax - this.maxHp;
    this.maxHp = newMax;
    if (this.hp > this.maxHp) this.hp = this.maxHp;
  }

  /* ---------------- 일시정지 / 종료 ---------------- */

  private togglePause(): void {
    if (!this.started || this.over || this.cardPopup.isOpen) return;
    if (this.paused) this.resumeGame();
    else this.pauseGame('사용자 요청으로 일시정지됨');
  }

  private pauseGame(reason: string): void {
    this.paused = true;
    this.input.resetAll();
    this.accumulator = 0; this.lastRafMs = 0;
    document.getElementById('pause-reason')!.textContent = reason;
    document.getElementById('pause-modal')!.classList.remove('hidden');
  }

  private resumeGame(): void {
    if (this.over) return;
    document.getElementById('pause-modal')!.classList.add('hidden');
    this.paused = false; this.lastRafMs = 0; this.accumulator = 0;
  }

  private endRun(cleared: boolean): void {
    this.over = true; this.paused = true;
    this.input.resetAll();
    const mm = Math.floor(this.gameTime / 60);
    const ss = Math.floor(this.gameTime % 60);
    document.getElementById('death-pill')!.textContent = cleared ? '배달 완료 영수증' : '반송장';
    document.getElementById('death-title')!.textContent = cleared ? '새벽 배달 완료!' : '배달 실패… 반송 처리';
    document.getElementById('death-desc')!.textContent =
      '생존 ' + mm + '분 ' + ss + '초 · Lv.' + this.level + ' · 처치 ' + this.kills + '체';
    document.getElementById('death-overlay')!.classList.remove('hidden');
    const t = this.cfg.game.tuning;
    this.audio.playTone(cleared ? t.endRunClearToneHz : t.endRunFailToneHz,
      t.endRunToneSec, t.endRunToneGain, 'triangle');
  }

  /* ---------------- 경험치 / 레벨업 ---------------- */

  private expNeeded(): number {
    return this.cfg.game.expBase + this.level * this.cfg.game.expPerLevel;
  }

  private gainExp(amount: number): void {
    this.exp += amount;
    while (this.exp >= this.expNeeded()) {
      this.exp -= this.expNeeded();
      this.level++;
      this.pendingLevels++;
    }
    if (this.pendingLevels > 0 && !this.cardPopup.isOpen && !this.over) {
      this.openLevelUp();
    }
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

  private openLevelUp(): void {
    const g = this.cfg.game;
    const pool: Choice[] = [];
    for (let i = 1; i < g.weapons.length; i++) {
      const lv = this.weaponLevel[i];
      if (lv === 0 && this.ownedWeapons() >= g.weaponSlots) continue;
      if (lv >= g.weaponMaxLevel) continue;
      const w = g.weapons[i];
      pool.push({
        id: 'w:' + i,
        tag: lv === 0 ? '새 무기' : '무기 Lv.' + lv + ' → ' + (lv + 1),
        name: w.name,
        sub: w.role + ' · 피해 ' + w.damage + ' · 쿨 ' + w.cooldownSec + '초 (Lv.1 기준)'
      });
    }
    // 시작 무기 강화도 후보에 포함
    if (this.weaponLevel[0] < g.weaponMaxLevel) {
      const w = g.weapons[0];
      pool.push({
        id: 'w:0', tag: '무기 Lv.' + this.weaponLevel[0] + ' → ' + (this.weaponLevel[0] + 1),
        name: w.name, sub: w.role + ' · 피해 ' + w.damage + ' · 쿨 ' + w.cooldownSec + '초 (Lv.1 기준)'
      });
    }
    for (let i = 0; i < g.passives.length; i++) {
      const lv = this.passiveLevel[i];
      if (lv === 0 && this.ownedPassives() >= g.passiveSlots) continue;
      if (lv >= g.passiveMaxLevel) continue;
      const p = g.passives[i];
      pool.push({
        id: 'p:' + i,
        tag: lv === 0 ? '새 패시브' : '패시브 Lv.' + lv + ' → ' + (lv + 1),
        name: p.name, sub: p.desc
      });
    }
    // 후보 섞기 (비핫패스)
    for (let i = pool.length - 1; i > 0; i--) {
      const j = (this.nextRand() * (i + 1)) | 0;
      const tmp = pool[i]; pool[i] = pool[j]; pool[j] = tmp;
    }
    const choices = pool.slice(0, 3);
    while (choices.length < 3) {
      choices.push({ id: 'heal', tag: '보급', name: '우체국 커피', sub: 'HP +' + g.tuning.healAmount + ' 회복' });
    }
    document.getElementById('card-popup-title')!.textContent =
      '레벨 업! Lv.' + this.level + ' — 하나를 고르세요';
    this.cardPopup.setCards(choices);
    this.paused = true;
    this.input.resetAll();
    this.accumulator = 0; this.lastRafMs = 0;
    this.cardPopup.open();
  }

  private applyChoice(cardId: string): void {
    this.audio.playTone(this.cfg.audio.cardToneHz, this.cfg.audio.toneDurationSec, this.cfg.audio.toneGain, 'triangle');
    if (cardId === 'heal') {
      this.hp = Math.min(this.maxHp, this.hp + this.cfg.game.tuning.healAmount);
    } else if (cardId.startsWith('w:')) {
      const idx = Number(cardId.slice(2));
      if (this.weaponLevel[idx] < this.cfg.game.weaponMaxLevel) this.weaponLevel[idx]++;
    } else if (cardId.startsWith('p:')) {
      const idx = Number(cardId.slice(2));
      if (this.passiveLevel[idx] < this.cfg.game.passiveMaxLevel) {
        this.passiveLevel[idx]++;
        this.recomputeStats();
      }
    }
    this.pendingLevels--;
    this.hudCache = '';
    if (this.pendingLevels > 0 && !this.over) {
      this.openLevelUp();
    } else {
      this.paused = false; this.lastRafMs = 0; this.accumulator = 0;
    }
    this.updateHud(true);
  }

  /* ---------------- 스폰 ---------------- */

  private spawnEnemy(elite: boolean): void {
    const g = this.cfg.game;
    const minutes = this.gameTime / 60;
    // 해금된 종류별 spawnWeight 누적 가중 추첨 (engine.json 표)
    let totalWeight = 0;
    for (let i = 0; i < g.enemies.length; i++) {
      if (this.gameTime >= g.enemies[i].unlockSec) totalWeight += g.enemies[i].spawnWeight;
    }
    let kind = 0;
    let roll = this.nextRand() * totalWeight;
    for (let i = 0; i < g.enemies.length; i++) {
      if (this.gameTime < g.enemies[i].unlockSec) continue;
      roll -= g.enemies[i].spawnWeight;
      kind = i;
      if (roll < 0) break;
    }
    const def = g.enemies[kind];
    const diag = Math.hypot(this.vp.logicalW, this.vp.logicalH) * 0.5;
    const dist = diag + g.spawn.ringExtraPx + this.nextRand() * g.spawn.ringJitterPx;
    const a = this.nextRand() * Math.PI * 2;
    const x = this.px + Math.cos(a) * dist;
    const y = this.py + Math.sin(a) * dist;
    const hpMul = (1 + minutes * g.spawn.hpScalePerMinute) * (elite ? g.spawn.eliteHpMultiplier : 1);
    const id = this.enemies.spawn(
      x, y,
      def.radius * (elite ? g.spawn.eliteRadiusMultiplier : 1),
      def.speed * (1 + minutes * g.spawn.speedScalePerMinute),
      def.hp * hpMul, kind
    );
    if (id < 0) return;
    this.enemies.damage[id] = def.damage * (elite ? g.spawn.eliteDamageMultiplier : 1);
    this.enemies.expValue[id] = elite
      ? (this.eliteCount % 2 === 0 ? g.spawn.eliteExpA : g.spawn.eliteExpB) : def.exp;
    this.enemies.rangedCd[id] = def.rangedCooldownSec;
  }

  /* ---------------- 피해 ---------------- */

  private damageEnemy(id: number, rawDamage: number, knockX: number, knockY: number, forceCrit: boolean): void {
    const en = this.enemies;
    if (en.active[id] === 0) return;
    const isCrit = forceCrit || this.nextRand() < this.critChance;
    const dmg = rawDamage * this.dmgMul * (isCrit ? this.cfg.projectile.critMultiplier : 1);
    en.hp[id] -= dmg;
    en.hitFlash[id] = this.cfg.enemy.hitFlashSec;
    en.x[id] += knockX; en.y[id] += knockY;
    this.dmgNums.spawn(en.x[id], en.y[id] + this.cfg.projectile.damageNumberOffsetY,
      Math.max(1, Math.round(dmg)), isCrit);
    const ptCfg = this.cfg.particle;
    for (let k = 0; k < this.cfg.game.tuning.hitParticleCount; k++) {
      this.particles.spawn(en.x[id], en.y[id],
        (this.nextRand() - 0.5) * ptCfg.speedSpread,
        (this.nextRand() - 0.5) * ptCfg.speedSpread,
        ptCfg.lifeMinSec + this.nextRand() * (ptCfg.lifeMaxSec - ptCfg.lifeMinSec),
        (this.nextRand() * this.cfg.colors.particles.length) | 0);
    }
    if (en.hp[id] <= 0) {
      const ex = en.x[id]; const ey = en.y[id];
      const expVal = en.expValue[id];
      en.release(id);
      this.kills++;
      const tun = this.cfg.game.tuning;
      const tier = expVal >= tun.stampTierHighExp ? 2 : expVal >= tun.stampTierMidExp ? 1 : 0;
      const sid = this.stamps.spawn(ex, ey, tier);
      if (sid >= 0) this.stamps.expValue[sid] = expVal;
    }
  }

  private damagePlayer(raw: number): void {
    if (this.invincible || this.iframe > 0 || this.over) return;
    const dmg = Math.max(Math.ceil(raw * this.cfg.game.tuning.playerDamageFloorRatio), raw - this.armor);
    this.hp -= dmg;
    this.iframe = this.cfg.game.playerIframeSec;
    const ht = this.cfg.game.tuning;
    this.audio.playTone(ht.playerHitToneHz, ht.playerHitToneSec, ht.playerHitToneGain, 'sawtooth');
    if (this.hp <= 0) {
      this.hp = 0;
      this.endRun(false);
    }
    this.hudCache = '';
  }

  private addBeam(x1: number, y1: number, x2: number, y2: number, kind: number): void {
    const i = this.beamCursor;
    this.beamCursor = (this.beamCursor + 1) % MAX_BEAMS;
    this.beamX1[i] = x1; this.beamY1[i] = y1;
    this.beamX2[i] = x2; this.beamY2[i] = y2;
    const bt = this.cfg.game.tuning;
    this.beamTtl[i] = kind === 0 ? bt.beamLaserTtlSec : bt.beamChainTtlSec;
    this.beamKind[i] = kind;
  }

  /** 그리드 범위 내 적에게 광역 피해. 중심/반경 기준. */
  private aoeDamage(cx: number, cy: number, radius: number, damage: number,
    knockback: number, slowFactor: number, slowSec: number): void {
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
              this.damageEnemy(j, damage, dx / d * knockback * this.cfg.game.tuning.knockbackDistanceFactor, dy / d * knockback * this.cfg.game.tuning.knockbackDistanceFactor, false);
            }
          }
          j = next;
        }
      }
    }
  }

  private nearestEnemy(x: number, y: number, maxDist: number): number {
    const en = this.enemies;
    let best = -1; let bestSq = maxDist * maxDist;
    for (let i = 0; i < en.cap; i++) {
      if (en.active[i] === 0) continue;
      const dx = en.x[i] - x; const dy = en.y[i] - y;
      const dSq = dx * dx + dy * dy;
      if (dSq < bestSq) { bestSq = dSq; best = i; }
    }
    return best;
  }

  private highestHpEnemy(maxDist: number): number {
    const en = this.enemies;
    let best = -1; let bestHp = -1;
    const maxSq = maxDist * maxDist;
    for (let i = 0; i < en.cap; i++) {
      if (en.active[i] !== 1 || en.hp[i] <= bestHp) continue;
      const dx = en.x[i] - this.px; const dy = en.y[i] - this.py;
      if (dx * dx + dy * dy <= maxSq) { bestHp = en.hp[i]; best = i; }
    }
    return best;
  }

  /* ---------------- 무기 발사 ---------------- */

  private fireWeapon(idx: number): void {
    const g = this.cfg.game;
    const w = g.weapons[idx];
    const lv = this.weaponLevel[idx];
    const dmg = w.damage * g.growthDamage[lv - 1];
    const bonus = (lv >= g.tuning.bonusLevelA ? 1 : 0) + (lv >= g.tuning.bonusLevelB ? 1 : 0);
    const areaMul = 1 + bonus * g.tuning.areaBonusPerBonusLevel;
    const pr = this.projectiles;

    switch (w.behavior) {
      case 'bomb':
      case 'homing': {
        const target = this.nearestEnemy(this.px, this.py, w.range);
        if (target < 0) return;
        const count = w.count + bonus;
        for (let n = 0; n < count; n++) {
          const spread = (n - (count - 1) / 2) * g.tuning.projectileSpreadRad;
          const baseA = Math.atan2(this.enemies.y[target] - this.py, this.enemies.x[target] - this.px);
          const a = baseA + spread;
          const id = pr.spawn(this.px, this.py,
            Math.cos(a) * w.projectileSpeed, Math.sin(a) * w.projectileSpeed,
            w.radius, w.ttlSec);
          if (id < 0) break;
          pr.damage[id] = dmg;
          pr.pierce[id] = w.pierce;
          pr.blastRadius[id] = w.blastRadius * areaMul;
          pr.knockback[id] = w.knockback;
          if (w.behavior === 'homing') {
            pr.homing[id] = 1; pr.targetId[id] = target;
            pr.targetGen[id] = this.enemies.generation[target];
          }
        }
        break;
      }
      case 'spread': {
        const count = w.count + bonus * g.tuning.spreadBonusPerBonusLevel;
        const offset = this.nextRand() * Math.PI * 2;
        for (let n = 0; n < count; n++) {
          const a = offset + n / count * Math.PI * 2;
          const id = pr.spawn(this.px, this.py,
            Math.cos(a) * w.projectileSpeed, Math.sin(a) * w.projectileSpeed,
            w.radius, w.ttlSec);
          if (id < 0) break;
          pr.damage[id] = dmg; pr.pierce[id] = w.pierce; pr.knockback[id] = w.knockback;
        }
        break;
      }
      case 'cart': {
        this.cartDir = -this.cartDir;
        const startX = this.px - this.cartDir * (this.vp.logicalW * 0.5 + g.tuning.cartSpawnOffsetPx);
        const id = pr.spawn(startX, this.py, this.cartDir * w.projectileSpeed, 0,
          w.radius * areaMul, w.ttlSec);
        if (id >= 0) {
          pr.damage[id] = dmg; pr.pierce[id] = w.pierce; pr.knockback[id] = w.knockback;
        }
        break;
      }
      case 'chain': {
        let fromX = this.px; let fromY = this.py;
        let jumpRange = w.range;
        let visited = 0;
        const maxChain = Math.min(w.chain + bonus, g.tuning.maxChainTargets, this.chainVisited.length);
        for (let c = 0; c < maxChain; c++) {
          const target = this.nearestUnvisited(fromX, fromY, jumpRange, visited);
          if (target < 0) break;
          this.chainVisited[visited++] = target;
          this.addBeam(fromX, fromY, this.enemies.x[target], this.enemies.y[target], 1);
          fromX = this.enemies.x[target]; fromY = this.enemies.y[target];
          jumpRange = w.blastRadius * areaMul;
          this.damageEnemy(target, dmg, 0, 0, false);
        }
        break;
      }
      case 'beam': {
        const target = this.highestHpEnemy(w.range);
        if (target < 0) return;
        this.addBeam(this.px, this.py, this.enemies.x[target], this.enemies.y[target], 0);
        this.damageEnemy(target, dmg, 0, 0, this.nextRand() < g.tuning.beamCritChance);
        break;
      }
      case 'trail': {
        this.zones.spawnZone(this.px, this.py, w.radius * areaMul, w.ttlSec,
          dmg * g.tuning.trailDpsMultiplier, w.slowFactor);
        break;
      }
      case 'radial': {
        this.addBeam(this.px - w.radius * areaMul, this.py, this.px + w.radius * areaMul, this.py, 1);
        this.aoeDamage(this.px, this.py, w.radius * areaMul, dmg, w.knockback, 0, 0);
        break;
      }
      case 'slowPulse': {
        this.aoeDamage(this.px, this.py, w.radius * areaMul, dmg, 0, w.slowFactor, w.slowSec);
        break;
      }
    }
  }

  private nearestUnvisited(x: number, y: number, maxDist: number, visitedCount: number): number {
    const en = this.enemies;
    let best = -1; let bestSq = maxDist * maxDist;
    for (let i = 0; i < en.cap; i++) {
      if (en.active[i] === 0) continue;
      let seen = false;
      for (let v = 0; v < visitedCount; v++) {
        if (this.chainVisited[v] === i) { seen = true; break; }
      }
      if (seen) continue;
      const dx = en.x[i] - x; const dy = en.y[i] - y;
      const dSq = dx * dx + dy * dy;
      if (dSq < bestSq) { bestSq = dSq; best = i; }
    }
    return best;
  }

  /* ---------------- 고정 스텝 ---------------- */

  private fixedUpdate(dt: number): void {
    const g = this.cfg.game;
    this.gameTime += dt;
    if (this.gameTime >= g.runDurationSec) {
      this.endRun(true);
      return;
    }
    if (this.iframe > 0) this.iframe -= dt;
    if (this.regenPerSec > 0 && this.hp > 0) {
      this.hp = Math.min(this.maxHp, this.hp + this.regenPerSec * dt);
    }

    // 플레이어 이동
    this.input.sample();
    const speed = this.cfg.player.speed * this.speedMul;
    this.px += this.input.moveX * speed * dt;
    this.py += this.input.moveY * speed * dt;
    if (this.input.moveX !== 0 || this.input.moveY !== 0) {
      const m = Math.hypot(this.input.moveX, this.input.moveY) || 1;
      this.faceX = this.input.moveX / m;
      this.faceY = this.input.moveY / m;
    }

    // 스폰 (시간에 따라 간격 감소·배치 증가)
    const tRatio = Math.min(1, this.gameTime / g.runDurationSec);
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      const interval = g.spawn.intervalStartSec +
        (g.spawn.intervalEndSec - g.spawn.intervalStartSec) * tRatio;
      this.spawnTimer += interval;
      const batch = Math.round(g.spawn.batchStart +
        (g.spawn.batchEnd - g.spawn.batchStart) * tRatio);
      for (let i = 0; i < batch; i++) this.spawnEnemy(false);
    }
    this.eliteTimer -= dt;
    if (this.eliteTimer <= 0) {
      this.eliteTimer += g.spawn.eliteIntervalSec;
      this.spawnEnemy(true);
      this.eliteCount++;
      showToast('엘리트 등장! 반송된 소포가 다가옵니다.');
    }

    // 적 이동 + 그리드 등록
    const en = this.enemies;
    const grid = this.enemyGrid;
    grid.clear();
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
      let moveMul = 1;
      if (def.rangedRange > 0 && dist < def.rangedRange) {
        moveMul = g.tuning.rangedMoveMultiplier;
        en.rangedCd[i] -= dt;
        if (en.rangedCd[i] <= 0 && dist > 1) {
          en.rangedCd[i] = def.rangedCooldownSec;
          const pid = this.projectiles.spawn(en.x[i], en.y[i],
            dx / dist * g.tuning.rangedProjectileSpeed,
            dy / dist * g.tuning.rangedProjectileSpeed,
            g.tuning.rangedProjectileRadius, g.tuning.rangedProjectileTtlSec);
          if (pid >= 0) {
            this.projectiles.hostile[pid] = 1;
            this.projectiles.damage[pid] = en.damage[i];
          }
        }
      }
      if (dist > 0.01) {
        en.vx[i] = dx / dist * en.speed[i] * slowMul * moveMul;
        en.vy[i] = dy / dist * en.speed[i] * slowMul * moveMul;
      } else {
        en.vx[i] = 0; en.vy[i] = 0;
      }
      en.x[i] += en.vx[i] * dt;
      en.y[i] += en.vy[i] * dt;
      grid.insert(i, en.x[i], en.y[i]);
    }

    // 적 분리 (9칸)
    const shift = grid.cellShift;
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
    const pCx = Math.floor(this.px) >> shift;
    const pCy = Math.floor(this.py) >> shift;
    const pRadius = this.cfg.player.radius;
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
                this.damagePlayer(en.damage[j]);
                if (this.over) return;
              }
            }
          }
          j = next;
        }
      }
    }

    // 무기 자동 발사
    for (let i = 0; i < g.weapons.length; i++) {
      if (this.weaponLevel[i] === 0) continue;
      this.weaponTimer[i] -= dt;
      let guard = 0;
      while (this.weaponTimer[i] <= 0 && guard < g.tuning.weaponFireGuard) {
        this.fireWeapon(i);
        const lv = this.weaponLevel[i];
        this.weaponTimer[i] += g.weapons[i].cooldownSec * g.growthCooldown[lv - 1] * this.cdMul;
        guard++;
      }
      if (this.weaponTimer[i] < -g.tuning.weaponTimerDebtClampSec) this.weaponTimer[i] = 0;
    }

    // 투사체
    const pr = this.projectiles;
    for (let p = 0; p < pr.cap; p++) {
      if (pr.active[p] === 0) continue;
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
      pr.x[p] += pr.vx[p] * dt;
      pr.y[p] += pr.vy[p] * dt;
      pr.ttl[p] -= dt;
      if (pr.ttl[p] <= 0) { pr.release(p); continue; }

      if (pr.hostile[p] === 1) {
        const dx = this.px - pr.x[p];
        const dy = this.py - pr.y[p];
        const minD = pRadius + pr.radius[p];
        if (dx * dx + dy * dy <= minD * minD) {
          const blocked = this.nextRand() < this.blockChance;
          const hostileDamage = pr.damage[p];
          pr.release(p);
          if (!blocked) {
            this.damagePlayer(hostileDamage);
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
                const projKnockback = pr.knockback[p];
                const projBlast = pr.blastRadius[p];
                const projX = pr.x[p]; const projY = pr.y[p];
                const spd = Math.hypot(pr.vx[p], pr.vy[p]) || 1;
                const kx = pr.vx[p] / spd * projKnockback * g.tuning.knockbackDistanceFactor;
                const ky = pr.vy[p] / spd * projKnockback * g.tuning.knockbackDistanceFactor;
                if (projBlast > 0) {
                  pr.release(p);
                  this.aoeDamage(projX, projY, projBlast,
                    projDamage, projKnockback, 0, 0);
                  consumed = true;
                } else {
                  this.damageEnemy(j, projDamage, kx, ky, false);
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
        this.aoeDamage(z.x[i], z.y[i], z.radius[i], z.dps[i] * g.tuning.zoneTickSec, 0,
          z.slowFactor[i], g.tuning.zoneSlowSec);
      }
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
    const magSpd = this.cfg.stamp.magnetSpeed * dt;
    let gained = 0;
    // 자석에 붙은 우표는 그리드 조회 범위 밖으로 밀려나도 계속 따라오도록 별도 루프
    for (let i = 0; i < st.cap; i++) {
      if (st.active[i] === 0 || st.magnetized[i] === 0) continue;
      const dx = this.px - st.x[i];
      const dy = this.py - st.y[i];
      const dSq = dx * dx + dy * dy;
      if (dSq <= pickSq) {
        gained += st.expValue[i];
        st.release(i);
      } else {
        const invD = 1 / (Math.sqrt(dSq) || 1);
        st.x[i] += dx * invD * magSpd;
        st.y[i] += dy * invD * magSpd;
      }
    }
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
              gained += st.expValue[s];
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
    if (gained > 0) this.gainExp(gained);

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
  }

  /* ---------------- 렌더 ---------------- */

  private render(): void {
    const ctx = this.ctx;
    const vp = this.vp;
    const lw = vp.logicalW; const lh = vp.logicalH;
    ctx.setTransform(vp.scaleX, 0, 0, vp.scaleY, 0, 0);
    const atlasGap = Math.max(vp.scaleX, vp.scaleY) - this.atlas.scale;
    ctx.imageSmoothingEnabled = !vp.isIntegerScale || atlasGap > 0.05;
    ctx.fillStyle = this.cfg.colors.bgFloor;
    ctx.fillRect(0, 0, lw, lh);
    const camX = Math.round(this.px - lw * 0.5);
    const camY = Math.round(this.py - lh * 0.5);
    const cell = this.cfg.grid.cellSize;
    ctx.strokeStyle = this.cfg.colors.bgTileLine;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = -(camX & (cell - 1)); x <= lw; x += cell) {
      ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, lh);
    }
    for (let y = -(camY & (cell - 1)); y <= lh; y += cell) {
      ctx.moveTo(0, y + 0.5); ctx.lineTo(lw, y + 0.5);
    }
    ctx.stroke();

    // 장판
    const z = this.zones;
    for (let i = 0; i < z.cap; i++) {
      if (z.active[i] === 0) continue;
      const sx = z.x[i] - camX; const sy = z.y[i] - camY;
      if (sx < -z.radius[i] || sx > lw + z.radius[i] || sy < -z.radius[i] || sy > lh + z.radius[i]) continue;
      ctx.fillStyle = 'rgba(30, 58, 95, 0.35)';
      ctx.beginPath(); ctx.arc(sx, sy, z.radius[i], 0, Math.PI * 2); ctx.fill();
    }

    const atlas = this.atlas;
    const img = atlas.source;

    const st = this.stamps;
    for (let i = 0; i < st.cap; i++) {
      if (st.active[i] === 1) this.drawSprite(ctx, camX, camY, lw, lh, SPRITE_ID.STAMP_BASE + st.tier[i], st.x[i], st.y[i]);
    }
    const en = this.enemies;
    for (let i = 0; i < en.cap; i++) {
      if (en.active[i] === 0) continue;
      const sid = (en.hitFlash[i] > 0 ? SPRITE_ID.ENEMY_FLASH_BASE : SPRITE_ID.ENEMY_BASE) + en.kind[i];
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

    // 플레이어 (i-frame 깜빡임 + 방향 표시)
    const blink = this.iframe > 0 && ((this.gameTime * 16) | 0) % 2 === 0;
    if (!blink) {
      this.drawSprite(ctx, camX, camY, lw, lh, SPRITE_ID.PLAYER, this.px, this.py);
      ctx.fillStyle = this.cfg.colors.playerAccent;
      ctx.beginPath();
      ctx.arc(this.px - camX + this.faceX * 16, this.py - camY + this.faceY * 16, 3, 0, Math.PI * 2);
      ctx.fill();
    }
    if (this.invincible) {
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.8)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(this.px - camX, this.py - camY, 20, 0, Math.PI * 2);
      ctx.stroke();
    }

    const pr = this.projectiles;
    for (let i = 0; i < pr.cap; i++) {
      if (pr.active[i] === 0) continue;
      if (pr.radius[i] > 12) {
        // 우편 마차: 큰 사각형으로 표시
        const sx = pr.x[i] - camX; const sy = pr.y[i] - camY;
        ctx.fillStyle = '#92400E';
        ctx.strokeStyle = this.cfg.colors.outline;
        ctx.lineWidth = 2;
        ctx.fillRect(sx - 26, sy - 16, 52, 32);
        ctx.strokeRect(sx - 26, sy - 16, 52, 32);
        ctx.fillStyle = '#FDE68A';
        ctx.fillRect(sx - 18, sy - 10, 36, 12);
      } else {
        this.drawSprite(ctx, camX, camY, lw, lh, SPRITE_ID.PROJECTILE, pr.x[i], pr.y[i]);
      }
    }

    // 빔/번개
    for (let i = 0; i < MAX_BEAMS; i++) {
      if (this.beamTtl[i] <= 0) continue;
      ctx.strokeStyle = this.beamKind[i] === 0 ? 'rgba(220, 38, 38, 0.9)' : 'rgba(56, 189, 248, 0.9)';
      ctx.lineWidth = this.beamKind[i] === 0 ? 3 : 2;
      ctx.beginPath();
      ctx.moveTo(this.beamX1[i] - camX, this.beamY1[i] - camY);
      ctx.lineTo(this.beamX2[i] - camX, this.beamY2[i] - camY);
      ctx.stroke();
    }

    const pt = this.particles;
    for (let i = 0; i < pt.cap; i++) {
      if (pt.active[i] === 1) this.drawSprite(ctx, camX, camY, lw, lh, SPRITE_ID.PARTICLE_BASE + pt.colorIdx[i], pt.x[i], pt.y[i]);
    }
    const dn = this.dmgNums;
    for (let i = 0; i < dn.cap; i++) {
      if (dn.active[i] === 0) continue;
      const sx = dn.x[i] - camX; const sy = dn.y[i] - camY;
      if (sx > -30 && sx < lw + 30 && sy > -20 && sy < lh + 20) {
        this.numAtlas.drawInt(ctx, dn.value[i], sx, sy, dn.isCrit[i] === 1);
      }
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
    const hpText = 'HP ' + Math.ceil(this.hp) + '/' + this.maxHp;
    const key = timer + '|' + this.level + '|' + hpText + '|' + this.kills + '|' +
      this.exp + '/' + this.expNeeded() + '|' + this.weaponLevel.join(',') +
      '|' + this.passiveLevel.join(',');
    if (!force && key === this.hudCache) return;
    this.hudCache = key;
    document.getElementById('game-timer')!.textContent = timer;
    document.getElementById('game-level')!.textContent = 'Lv.' + this.level;
    document.getElementById('game-hp-text')!.textContent = hpText;
    document.getElementById('game-kills')!.textContent = '처치 ' + this.kills;
    document.getElementById('game-exp-fill')!.style.width =
      Math.min(100, this.exp / this.expNeeded() * 100) + '%';
    document.getElementById('game-hp-fill')!.style.width =
      Math.max(0, this.hp / this.maxHp * 100) + '%';
    let build = '';
    for (let i = 0; i < this.cfg.game.weapons.length; i++) {
      if (this.weaponLevel[i] > 0) {
        build += this.cfg.game.weapons[i].name + ' Lv.' + this.weaponLevel[i] + '  ';
      }
    }
    for (let i = 0; i < this.cfg.game.passives.length; i++) {
      if (this.passiveLevel[i] > 0) {
        build += this.cfg.game.passives[i].name + ' Lv.' + this.passiveLevel[i] + '  ';
      }
    }
    document.getElementById('game-build')!.textContent = build;
  }

  private tick(nowMs: number): void {
    requestAnimationFrame(this.boundTick);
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
    const speed = this.cfg.game.debug.speeds[this.speedIdx];
    this.accumulator += clamped * speed;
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

export function startGameScene(cfg: EngineConfig): GameScene {
  const scene = new GameScene(cfg);
  scene.startLoop();
  return scene;
}
