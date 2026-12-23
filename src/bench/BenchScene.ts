import type { EngineConfig, ViewportMetrics } from '../config/types';
import { AudioUnlock } from '../audio/AudioUnlock';
import { SaveManager } from '../save/SaveManager';
import { AppStorage } from '../save/AppStorage';
import { SpatialGrid } from '../core/SpatialGrid';
import {
  DamageNumberPool,
  EnemyPool,
  HazardZonePool,
  ParticlePool,
  ProjectilePool,
  StampPool
} from '../ecs/Pools';
import { BitmapNumberAtlas } from '../render/BitmapNumberAtlas';
import { SPRITE_ID, SpriteAtlas } from '../render/SpriteAtlas';
import { InputManager } from '../input/InputManager';
import { PopupCardModal } from '../ui/PopupGuard';
import { BenchMetrics } from './BenchMetrics';
import { buildViteRepoSnippets } from '../ui/repoSnippets';
import type { RepoSnippets } from '../ui/repoSnippets';
import { copyTextSafe, showToast } from '../utils/uiHelpers';

/** HUD DOM 노드 (Major 3: 값이 바뀔 때만 갱신) */
interface HudElements {
  avgFps: HTMLElement;
  minFps: HTMLElement;
  updMs: HTMLElement;
  rndMs: HTMLElement;
  entities: HTMLElement;
  subpools: HTMLElement;
  viewport: HTMLElement;
  audioSave: HTMLElement;
  verdict: HTMLElement;
  dot: HTMLElement;
}

interface HudPrevState {
  avgFps: string;
  minFps: string;
  updMs: string;
  rndMs: string;
  entities: string;
  subpools: string;
  viewport: string;
  audioSave: string;
  verdictText: string;
  verdictState: string;
}

/* =========================================================================
   [MODULE: src/bench/BenchScene.ts + src/core/Engine.ts]
   ========================================================================= */
export class BenchScene {
  private readonly cfg: EngineConfig;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;

  readonly audio: AudioUnlock;
  readonly save: SaveManager;
  readonly atlas: SpriteAtlas;
  private readonly numAtlas: BitmapNumberAtlas;

  private readonly enemies: EnemyPool;
  private readonly projectiles: ProjectilePool;
  private readonly stamps: StampPool;
  private readonly particles: ParticlePool;
  private readonly dmgNums: DamageNumberPool;
  private readonly zones: HazardZonePool;

  private readonly enemyGrid: SpatialGrid;
  private readonly stampGrid: SpatialGrid;
  private readonly stampMagnetCellRange: number;

  readonly vp: ViewportMetrics;
  private readonly hudEls: HudElements;
  private readonly hudPrev: HudPrevState;
  private readonly boundTick: (nowMs: number) => void;

  private px: number;
  private py: number;
  private readonly pSpeed: number;
  private readonly pRadius: number;

  private readonly fixedDt: number;
  private readonly maxSubSteps: number;
  private accumulator: number;
  private lastRafMs: number;
  gameTime: number;
  private benchStartGameTime: number;
  private projFireAngle: number;
  private rngState: number;

  started: boolean;
  paused: boolean;
  private wasPausedBeforeModal: boolean;
  showSpatialGrid: boolean;
  private lastHudUpdateMs: number;
  readonly isBenchUrl: boolean;

  readonly metrics: BenchMetrics;
  private readonly input: InputManager;
  private readonly cardPopup: PopupCardModal;
  constructor(cfg: EngineConfig) {
    this.cfg = cfg;
    this.canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
    this.ctx = this.canvas.getContext('2d', { alpha: false }) as CanvasRenderingContext2D;

    this.audio = new AudioUnlock(cfg.audio);
    // Hark Minor: 벤치는 본게임과 다른 저장 키를 쓴다 (?bench=1 공개 시 본게임 저장 오염 방지)
    this.save = new SaveManager({
      ...cfg.save,
      storageKey: cfg.save.benchStorageKey,
      backupKey: cfg.save.benchBackupKey,
      corruptTestStashKey: cfg.save.benchCorruptTestStashKey
    }, cfg.game.addresseeParcel.fragmentsPerLetter);
    const loadRes = this.save.load();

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

    // Minor: 자석 조회 반경 동적 셀 수 = ceil(magnetRadius / cellSize)
    this.stampMagnetCellRange = Math.max(1, Math.ceil(cfg.stamp.magnetRadius / cfg.grid.cellSize));

    this.vp = {
      cssW: 1,
      cssH: 1,
      logicalW: cfg.viewport.logicalShortSide,
      logicalH: cfg.viewport.logicalShortSide,
      backingW: cfg.viewport.logicalShortSide,
      backingH: cfg.viewport.logicalShortSide,
      dpr: 1,
      scaleX: 1,
      scaleY: 1,
      isIntegerScale: true,
      isMobile: false
    };

    // HUD DOM 노드 캐싱 + 상태 변경 시에만 갱신하기 위한 이전 값 캐시 (Major 3)
    this.hudEls = {
      avgFps: document.getElementById('m-avg-fps')!,
      minFps: document.getElementById('m-min-fps')!,
      updMs: document.getElementById('m-upd-ms')!,
      rndMs: document.getElementById('m-rnd-ms')!,
      entities: document.getElementById('m-entities')!,
      subpools: document.getElementById('m-subpools')!,
      viewport: document.getElementById('m-viewport')!,
      audioSave: document.getElementById('m-audio-save')!,
      verdict: document.getElementById('bench-verdict')!,
      dot: document.getElementById('status-dot')!
    };
    this.hudPrev = {
      avgFps: '',
      minFps: '',
      updMs: '',
      rndMs: '',
      entities: '',
      subpools: '',
      viewport: '',
      audioSave: '',
      verdictText: '',
      verdictState: ''
    };

    this.boundTick = this.tick.bind(this);

    this.px = 0;
    this.py = 0;
    this.pSpeed = cfg.player.speed;
    this.pRadius = cfg.player.radius;

    this.fixedDt = 1.0 / cfg.loop.fixedHz;
    this.maxSubSteps = cfg.loop.maxSubSteps;
    this.accumulator = 0;
    this.lastRafMs = 0;
    this.gameTime = 0;
    this.benchStartGameTime = 0;
    this.projFireAngle = 0;
    this.rngState = 0x12345678;

    this.started = false;
    this.paused = true;
    this.wasPausedBeforeModal = false;
    this.showSpatialGrid = Boolean(this.save.data.settings.showSpatialGrid);
    this.lastHudUpdateMs = 0;
    this.isBenchUrl = new URLSearchParams(window.location.search).get('bench') === '1';

    this.metrics = new BenchMetrics(cfg.bench);

    this.input = new InputManager(
      this.canvas,
      cfg.input,
      () => this.vp,
      () => this.togglePause('사용자 단축키(ESC/P)')
    );

    this.cardPopup = new PopupCardModal(cfg.ui.popupInputLockMs, (cardId: string): void => {
      this.audio.playTone(cfg.audio.cardToneHz, cfg.audio.toneDurationSec, cfg.audio.toneGain, 'triangle');
      this.save.data.lastCardChoice = cardId;
      this.save.data.commemorativeStamps += cfg.save.cardTestRewardStamps;
      this.save.save();
      showToast('카드 [' + cardId + '] down→up 선택 완료 (+' + cfg.save.cardTestRewardStamps + ' 기념 우표)');
      if (!this.wasPausedBeforeModal) this.resumeGame();
    });

    this.bindLifecycle();
    this.bindUI();
    this.resize();
    this.initBenchEntities();
    this.updateHudDom();

    if (loadRes.status === 'corrupted' || loadRes.status === 'futureVersion' || loadRes.status === 'migrated') {
      showToast(loadRes.message);
    }
  }

  private nextRand(): number {
    let x = this.rngState;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.rngState = x >>> 0;
    return this.rngState / 4294967296;
  }

  private detectMobile(): boolean {
    // Minor: matchMedia('(pointer: coarse)') 우선 + iPad Pro(MacIntel + maxTouchPoints > 1) 포함
    const isCoarse = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
    const isIpadPro = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
    const isMobileUa = /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    return isCoarse || isIpadPro || isMobileUa;
  }

  resize(): void {
    const cssW = Math.max(1, window.innerWidth);
    const cssH = Math.max(1, window.innerHeight);
    const isMobile = this.detectMobile();
    const dprCap = isMobile ? this.cfg.viewport.maxDprMobile : this.cfg.viewport.maxDprDesktop;
    const dpr = Math.min(window.devicePixelRatio || 1, dprCap);
    const shortSide = this.cfg.viewport.logicalShortSide;

    let logicalW, logicalH;
    if (cssW >= cssH) {
      logicalH = shortSide;
      logicalW = Math.round(shortSide * (cssW / cssH));
    } else {
      logicalW = shortSide;
      logicalH = Math.round(shortSide * (cssH / cssW));
    }

    const backingW = Math.max(1, Math.round(cssW * dpr));
    const backingH = Math.max(1, Math.round(cssH * dpr));

    this.canvas.width = backingW;
    this.canvas.height = backingH;
    this.canvas.style.width = cssW + 'px';
    this.canvas.style.height = cssH + 'px';

    const scaleX = backingW / logicalW;
    const scaleY = backingH / logicalH;
    const isIntegerScale =
      Math.abs(scaleX - Math.round(scaleX)) < 0.001 &&
      Math.abs(scaleY - Math.round(scaleY)) < 0.001;

    this.vp.cssW = cssW;
    this.vp.cssH = cssH;
    this.vp.logicalW = logicalW;
    this.vp.logicalH = logicalH;
    this.vp.backingW = backingW;
    this.vp.backingH = backingH;
    this.vp.dpr = dpr;
    this.vp.scaleX = scaleX;
    this.vp.scaleY = scaleY;
    this.vp.isIntegerScale = isIntegerScale;
    this.vp.isMobile = isMobile;

    // Minor 배율: 실제 backing/logical 배율로 아틀라스 & 숫자 아틀라스 베이킹
    const bakeScale = Math.max(scaleX, scaleY);
    this.atlas.bake(bakeScale);
    this.numAtlas.bake(bakeScale);

    this.render();
  }

  private initBenchEntities(): void {
    this.enemies.clear();
    this.projectiles.clear();
    this.stamps.clear();
    this.particles.clear();
    this.dmgNums.clear();
    this.px = 0;
    this.py = 0;

    const b = this.cfg.bench;
    for (let i = 0; i < b.targetEnemies; i++) {
      this.spawnBenchEnemy();
    }
    for (let i = 0; i < b.targetProjectiles; i++) {
      this.spawnBenchProjectile();
    }
    for (let i = 0; i < b.targetStamps; i++) {
      this.spawnBenchStamp();
    }
    this.zones.initBench(
      b.targetZones,
      this.cfg.hazardZone.orbitRadius,
      this.cfg.hazardZone.radius,
      this.px,
      this.py
    );
    this.benchStartGameTime = this.gameTime;
    this.metrics.reset();
  }

  // Minor 벤치 스폰: 화면 밖 링에서 스폰 (논리 화면 모서리 + 60px 기준)
  // 뷰포트가 넓어져도(짧은 변 1440) 적이 화면 안에서 튀어나오지 않게 링을 화면 크기에 맞춘다.
  private spawnBenchEnemy(): void {
    const eCfg = this.cfg.enemy;
    const angle = this.nextRand() * Math.PI * 2;
    const ring = Math.max(eCfg.spawnMinDist,
      Math.hypot(this.vp.logicalW, this.vp.logicalH) * 0.5 + 60);
    const dist = ring + this.nextRand() * (eCfg.spawnMaxDist - eCfg.spawnMinDist);
    const x = this.px + Math.cos(angle) * dist;
    const y = this.py + Math.sin(angle) * dist;
    const kind = (this.nextRand() * this.cfg.colors.enemies.length) | 0;
    this.enemies.spawn(x, y, eCfg.radius, eCfg.baseSpeed, eCfg.benchHp, kind);
  }

  private spawnBenchProjectile(): void {
    const pCfg = this.cfg.projectile;
    this.projFireAngle += pCfg.benchAngleStepRad;
    const a = this.projFireAngle;
    const offset = pCfg.spawnOffsetMin + this.nextRand() * (pCfg.spawnOffsetMax - pCfg.spawnOffsetMin);
    const x = this.px + Math.cos(a) * offset;
    const y = this.py + Math.sin(a) * offset;
    const vx = Math.cos(a) * pCfg.speed;
    const vy = Math.sin(a) * pCfg.speed;
    const ttl = pCfg.ttlMinSec + this.nextRand() * pCfg.ttlSec;
    this.projectiles.spawn(x, y, vx, vy, pCfg.radius, ttl);
  }

  private spawnBenchStamp(): void {
    const sCfg = this.cfg.stamp;
    const a = this.nextRand() * Math.PI * 2;
    const r = sCfg.spawnMinRadius + Math.sqrt(this.nextRand()) * sCfg.spreadRadius;
    const x = this.px + Math.cos(a) * r;
    const y = this.py + Math.sin(a) * r;
    const tier = (this.nextRand() * this.cfg.colors.stamps.length) | 0;
    this.stamps.spawn(x, y, tier);
  }

  private bindLifecycle(): void {
    window.addEventListener('resize', () => this.resize());
    window.addEventListener('orientationchange', () => {
      setTimeout(() => this.resize(), this.cfg.viewport.orientationResizeDelayMs);
    });

    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.started && !this.paused) {
        this.pauseGame('탭 전환(visibilitychange) 자동 일시정지 — 스폰 폭주 차단');
      }
    });

    window.addEventListener('blur', () => {
      if (this.started && !this.paused) {
        this.pauseGame('포커스 이탈(blur) 자동 일시정지 — 타이머·누적기 동결');
      }
    });
  }

  private bindUI(): void {
    const startOverlay = document.getElementById('start-overlay') as HTMLElement;
    if (this.isBenchUrl) {
      document.getElementById('mode-pill')!.textContent = 'QUERY MODE: ?bench=1 ACTIVE';
    }

    // 벤치 씬은 아트 아틀라스 로드 게이트 대상이 아니다 — index.html의 초기 비활성
    // (아트 로딩 대기) 상태를 즉시 해제하고 벤치 문구로 되돌린다.
    const startBtn = document.getElementById('btn-start-bench') as HTMLButtonElement;
    startBtn.disabled = false;
    startBtn.textContent = this.isBenchUrl ? '벤치마크 시작 (?bench=1 · Audio Unlock)' : '벤치마크 시작';

    startBtn.addEventListener('pointerup', async () => {
      const ok = await this.audio.unlock();
      startOverlay.classList.add('hidden');
      this.started = true;
      this.paused = false;
      this.lastRafMs = 0;
      this.accumulator = 0;
      this.benchStartGameTime = this.gameTime;
      this.metrics.reset();
      this.updateHudDom();
      showToast(ok ? 'AudioContext running 확인 · 10초 벤치 시작' : '오디오 미지원/잠금 상태 · 10초 벤치 시작');
    });

    document.getElementById('btn-pause')!.addEventListener('click', () => {
      if (!this.started) return;
      this.togglePause('상단 일시정지 버튼');
    });

    document.getElementById('btn-resume')!.addEventListener('click', () => {
      this.resumeGame();
    });

    document.getElementById('btn-grid-toggle')!.addEventListener('click', () => {
      this.showSpatialGrid = !this.showSpatialGrid;
      this.save.data.settings.showSpatialGrid = this.showSpatialGrid;
      this.save.save();
      this.updateHudDom();
      showToast('128px 공간 해시 그리드 표시: ' + (this.showSpatialGrid ? 'ON' : 'OFF'));
    });

    document.getElementById('btn-bench-reset')!.addEventListener('click', async () => {
      await this.audio.unlock();
      this.initBenchEntities();
      this.resumeGame();
      this.updateHudDom();
      showToast('10초 스트레스 벤치마크 리셋');
    });

    document.getElementById('btn-copy-bench')!.addEventListener('click', () => {
      this.metrics.computeWindow();
      const m = this.metrics;
      const targetFps = this.vp.isMobile ? this.cfg.bench.passMobileFps : this.cfg.bench.passDesktopFps;
      const passed = m.isPassing(this.vp.isMobile);
      const report = [
        '[시간 우체국 Phase 0 v0.2 벤치마크 리포트]',
        '기기모드: ' + (this.vp.isMobile ? 'Mobile' : 'Desktop') +
          ' | 논리: ' + this.vp.logicalW + 'x' + this.vp.logicalH +
          ' | DPR: ' + this.vp.dpr.toFixed(2) +
          ' | 아틀라스: ' + (this.atlas.isImageBitmap ? 'ImageBitmap' : 'Canvas') + ' ' + this.atlas.scale.toFixed(2) + 'x',
        '부하: 적 ' + this.enemies.count + ' / 투사체 ' + this.projectiles.count + ' / 우표 ' + this.stamps.count + ' / 장판 ' + this.zones.count,
        '자석: ' + this.cfg.stamp.magnetRadius + 'px (Lv.5 최악 · 기본 ' + this.cfg.game.baseMagnetRadius + 'px) · 조회 ' +
          (this.stampMagnetCellRange * 2 + 1) + 'x' + (this.stampMagnetCellRange * 2 + 1) + '칸',
        '10초 평균 FPS: ' + m.avgFps10s.toFixed(1) + ' (기준 >=' + targetFps + ')',
        '10초 최저 FPS: ' + m.minFps10s.toFixed(1) + ' | 최근1초MA <30fps 최대지속: ' + m.maxLowFpsStreakSec.toFixed(2) + 's (기준 <1.00s)',
        '업데이트 avg / p95 / max: ' + m.avgUpdMs.toFixed(2) + ' / ' + m.p95UpdMs.toFixed(2) + ' / ' + m.maxUpdMs.toFixed(2) + ' ms (기준 <=4.0ms)',
        '렌더 avg / p95 / max: ' + m.avgRndMs.toFixed(2) + ' / ' + m.p95RndMs.toFixed(2) + ' / ' + m.maxRndMs.toFixed(2) + ' ms (기준 <=8.0ms)',
        '※ 렌더 ms는 CPU 제출 시간, GPU 미포함',
        '최종 판정: ' + (passed ? 'PASS' : 'FAIL / WebGL 검토')
      ].join('\n');
      const ok = copyTextSafe(report);
      showToast(ok ? '벤치마크 리포트를 클립보드에 복사했습니다.' : '복사 권한이 제한되었습니다.');
    });

    // 카드 선택 350ms 엄격 가드 테스트 (열기 전 일시정지 상태 보존)
    document.getElementById('btn-card-test')!.addEventListener('click', () => {
      if (!this.started) return;
      this.wasPausedBeforeModal = this.paused;
      if (!this.paused) this.pauseGame('카드 선택 팝업 테스트', true);
      this.cardPopup.open();
    });

    // 저장 / Base64 모달 (Minor: 열기 전이 일시정지였으면 닫아도 일시정지 유지)
    const saveModal = document.getElementById('save-modal') as HTMLElement;
    const saveCodeInput = document.getElementById('save-code-input') as HTMLTextAreaElement;
    const openSaveModal = (fromPauseModal: boolean): void => {
      this.wasPausedBeforeModal = fromPauseModal ? true : this.paused;
      if (this.started && !this.paused) this.pauseGame('저장 데이터 관리', true);
      this.renderSaveSummary();
      saveCodeInput.value = this.save.exportCode();
      saveModal.classList.remove('hidden');
    };

    document.getElementById('btn-save-modal')!.addEventListener('click', () => openSaveModal(false));
    document.getElementById('btn-pause-to-save')!.addEventListener('click', () => {
      document.getElementById('pause-modal')!.classList.add('hidden');
      openSaveModal(true);
    });
    document.getElementById('btn-close-save')!.addEventListener('click', () => {
      saveModal.classList.add('hidden');
      if (!this.started) return;
      if (this.wasPausedBeforeModal) {
        document.getElementById('pause-modal')!.classList.remove('hidden');
      } else {
        this.resumeGame();
      }
    });
    document.getElementById('btn-save-export')!.addEventListener('click', () => {
      saveCodeInput.value = this.save.exportCode();
      showToast('현재 저장 데이터를 Base64로 내보냈습니다.');
    });
    document.getElementById('btn-save-copy')!.addEventListener('click', () => {
      const ok = copyTextSafe(saveCodeInput.value);
      showToast(ok ? 'Base64 저장 코드가 복사되었습니다.' : '복사에 실패했습니다.');
    });
    document.getElementById('btn-save-import')!.addEventListener('click', () => {
      try {
        const res = this.save.importCode(saveCodeInput.value);
        this.showSpatialGrid = Boolean(this.save.data.settings.showSpatialGrid);
        this.renderSaveSummary();
        this.updateHudDom();
        showToast('불러오기 완료 (v' + res.fromVersion + ' → v' + res.toVersion + ')');
      } catch (err) {
        showToast('불러오기 거부: ' + (err as Error).message);
      }
    });
    document.getElementById('btn-save-test-v1')!.addEventListener('click', () => {
      const sampleV1 = JSON.stringify({ version: 1, stamps: 120, runs: 3, showGrid: true });
      saveCodeInput.value = window.btoa(sampleV1);
      showToast('v1 샘플 입력 완료. [불러오기]로 v1→v2 마이그레이션 확인');
    });
    document.getElementById('btn-save-test-v99')!.addEventListener('click', () => {
      const sampleV99 = JSON.stringify({ version: 99, commemorativeStamps: 9999 });
      saveCodeInput.value = window.btoa(sampleV99);
      showToast('미래버전(v99) 샘플 입력. [불러오기]로 거부 동작 확인');
    });
    // Minor 5: 손상 테스트는 ?bench=1 에서만 노출하고, 실행 전 현재 저장을 별도 키에 보관한다.
    const corruptTestBtn = document.getElementById('btn-save-test-corrupt')!;
    if (!this.isBenchUrl) {
      corruptTestBtn.classList.add('hidden');
    } else {
      corruptTestBtn.addEventListener('click', () => {
        try {
          const stashed = this.save.stashBeforeCorruptTest();
          AppStorage.setItem(this.cfg.save.benchStorageKey, '{BROKEN_JSON:::');
          const res = this.save.load();
          this.renderSaveSummary();
          showToast(
            res.message +
              (stashed ? ' (직전 저장은 ' + this.cfg.save.benchCorruptTestStashKey + ' 에 보관)' : ' (기존 stash 보존)')
          );
        } catch (_) {
          showToast('localStorage 접근이 제한된 환경입니다.');
        }
      });
    }

    const restoreStashBtn = document.getElementById('btn-save-restore-stash');
    if (restoreStashBtn) {
      if (!this.isBenchUrl) {
        restoreStashBtn.classList.add('hidden');
      } else {
        restoreStashBtn.addEventListener('click', () => {
          const ok = this.save.restoreStash();
          this.renderSaveSummary();
          this.updateHudDom();
          showToast(ok ? '손상 테스트 전 저장으로 복원했습니다.' : '복원할 stash가 없습니다.');
        });
      }
    }

    // Vite + TS 저장소 구성 뷰어 모달 (열기 전 일시정지 상태 유지)
    const viteModal = document.getElementById('vite-modal') as HTMLElement;
    const viteCodeView = document.getElementById('vite-code-view') as HTMLElement;
    const viteTabs = Array.from(document.querySelectorAll<HTMLButtonElement>('.vite-tab'));
    const snippets = buildViteRepoSnippets();
    let currentTab = 'pkg';

    const renderViteTab = (tab: string): void => {
      currentTab = tab;
      viteCodeView.textContent = snippets[tab as keyof RepoSnippets];
      viteTabs.forEach((b) => {
        if (b.dataset.tab === tab) b.classList.add('active');
        else b.classList.remove('active');
      });
    };

    viteTabs.forEach((b) => {
      b.addEventListener('click', () => renderViteTab(b.dataset.tab || 'pkg'));
    });
    document.getElementById('btn-export-vite')!.addEventListener('click', () => {
      this.wasPausedBeforeModal = this.paused;
      if (this.started && !this.paused) this.pauseGame('Vite 설정 확인', true);
      renderViteTab(currentTab);
      viteModal.classList.remove('hidden');
    });
    document.getElementById('btn-close-vite')!.addEventListener('click', () => {
      viteModal.classList.add('hidden');
      if (this.started && !this.wasPausedBeforeModal) this.resumeGame();
    });
    document.getElementById('btn-copy-vite')!.addEventListener('click', () => {
      const ok = copyTextSafe(snippets[currentTab as keyof RepoSnippets]);
      showToast(ok ? '선택한 파일 코드를 복사했습니다.' : '복사에 실패했습니다.');
    });
  }

  private renderSaveSummary(): void {
    const d = this.save.data;
    const backupText = this.save.hasBackup() ? '있음 (' + this.cfg.save.backupKey + ')' : '없음';
    const lockText = this.save.writeLockedFutureVersion ? ' [미래버전 쓰기잠금]' : '';
    document.getElementById('save-summary')!.innerHTML =
      '<div>스키마: <b>v' + d.version + '</b>' + lockText + ' | 기념 우표: <b>' + d.commemorativeStamps + '</b></div>' +
      '<div>벤치 완료: <b>' + d.benchRunsCompleted + '회</b> | 최근 카드: <b>' + d.lastCardChoice + '</b></div>' +
      '<div>최고 기록(PC/모바일): <b>' + d.bestDesktopAvgFps.toFixed(1) + ' / ' + d.bestMobileAvgFps.toFixed(1) + ' fps</b> | 백업: <b>' + backupText + '</b></div>';
  }

  private togglePause(reason: string): void {
    if (this.cardPopup.isOpen) return;
    // Minor 6: 모달(저장·Vite 뷰어·카드·시작 오버레이)이 열려 있으면 ESC/P 로 재개/일시정지 토글을 막는다.
    //          (저장 창 뒤에서 게임이 재개되던 문제)
    if (this.isBlockingModalOpen()) return;
    if (this.paused) this.resumeGame();
    else this.pauseGame(reason, false);
  }

  /** 화면에 떠 있는 모달이 하나라도 있으면 true. */
  private isBlockingModalOpen(): boolean {
    const ids = ['save-modal', 'vite-modal', 'card-popup-modal', 'start-overlay'];
    for (const id of ids) {
      const el = document.getElementById(id);
      if (el && !el.classList.contains('hidden')) return true;
    }
    return false;
  }

  pauseGame(reason: string, hidePauseModal?: boolean): void {
    this.paused = true;
    this.input.resetAll();
    this.accumulator = 0;
    this.lastRafMs = 0;
    if (!hidePauseModal) {
      document.getElementById('pause-reason')!.textContent = reason || '일시정지됨';
      document.getElementById('pause-modal')!.classList.remove('hidden');
    }
    document.getElementById('btn-pause')!.textContent = '재개';
    this.updateHudDom();
  }

  resumeGame(): void {
    document.getElementById('pause-modal')!.classList.add('hidden');
    this.paused = false;
    this.lastRafMs = 0;
    this.accumulator = 0;
    document.getElementById('btn-pause')!.textContent = '일시정지';
    this.updateHudDom();
  }

  /* -----------------------------------------------------------------------
     고정 60Hz 물리·충돌·풀 업데이트 (Zero-Allocation Hot Path)
     ----------------------------------------------------------------------- */
  private fixedUpdate(dt: number): void {
    this.gameTime += dt;

    // 1) 플레이어 이동 (150 px/s)
    this.input.sample();
    this.px += this.input.moveX * this.pSpeed * dt;
    this.py += this.input.moveY * this.pSpeed * dt;

    // 2) 장판 3개 궤도 업데이트
    const z = this.zones;
    const zSpeed = this.cfg.hazardZone.orbitSpeedRad;
    const zOrbit = this.cfg.hazardZone.orbitRadius;
    for (let i = 0; i < z.count; i++) {
      z.angle[i] += zSpeed * dt;
      z.x[i] = this.px + Math.cos(z.angle[i]) * zOrbit;
      z.y[i] = this.py + Math.sin(z.angle[i]) * zOrbit;
    }

    // 3) 적 추적 이동 및 128px 공간 해시 등록
    const en = this.enemies;
    const eGrid = this.enemyGrid;
    eGrid.clear();

    for (let i = 0; i < en.cap; i++) {
      if (en.active[i] === 0) continue;
      const dx = this.px - en.x[i];
      const dy = this.py - en.y[i];
      const distSq = dx * dx + dy * dy;
      if (distSq > 0.01) {
        const invD = 1.0 / Math.sqrt(distSq);
        en.vx[i] = dx * invD * en.speed[i];
        en.vy[i] = dy * invD * en.speed[i];
      } else {
        en.vx[i] = 0;
        en.vy[i] = 0;
      }
      en.x[i] += en.vx[i] * dt;
      en.y[i] += en.vy[i] * dt;
      if (en.hitFlash[i] > 0) {
        en.hitFlash[i] -= dt;
        if (en.hitFlash[i] < 0) en.hitFlash[i] = 0;
      }
      eGrid.insert(i, en.x[i], en.y[i]);
    }

    // 4) 적끼리 겹침 분리 — 128px 공간 해시 주변 9칸
    const sepForce = this.cfg.enemy.separationStrength * dt;
    const zeroPush = this.cfg.enemy.zeroOverlapPush;
    const shift = eGrid.cellShift;
    const nextNode = eGrid.nextNode;
    const eCellX = eGrid.entityCellX;
    const eCellY = eGrid.entityCellY;

    for (let i = 0; i < en.cap; i++) {
      if (en.active[i] === 0) continue;
      const ix = en.x[i];
      const iy = en.y[i];
      const ir = en.radius[i];
      const baseCx = eCellX[i];
      const baseCy = eCellY[i];

      for (let oy = -1; oy <= 1; oy++) {
        const cy = baseCy + oy;
        for (let ox = -1; ox <= 1; ox++) {
          const cx = baseCx + ox;
          let j = eGrid.getHead(cx, cy);
          while (j !== -1) {
            if (j > i && en.active[j] === 1 && eCellX[j] === cx && eCellY[j] === cy) {
              const dx = en.x[j] - ix;
              const dy = en.y[j] - iy;
              const minD = ir + en.radius[j];
              const dSq = dx * dx + dy * dy;
              if (dSq < minD * minD) {
                if (dSq > 0.0001) {
                  const d = Math.sqrt(dSq);
                  const overlap = (minD - d) * 0.5;
                  const push = overlap < sepForce ? overlap : sepForce;
                  const nx = dx / d;
                  const ny = dy / d;
                  en.x[i] -= nx * push;
                  en.y[i] -= ny * push;
                  en.x[j] += nx * push;
                  en.y[j] += ny * push;
                } else {
                  en.x[i] -= zeroPush;
                  en.x[j] += zeroPush;
                }
              }
            }
            j = nextNode[j];
          }
        }
      }
    }

    // 5) 플레이어-적 충돌 (반경 12px, 주변 9칸)
    const pCx = Math.floor(this.px) >> shift;
    const pCy = Math.floor(this.py) >> shift;
    for (let oy = -1; oy <= 1; oy++) {
      const cy = pCy + oy;
      for (let ox = -1; ox <= 1; ox++) {
        const cx = pCx + ox;
        let j = eGrid.getHead(cx, cy);
        while (j !== -1) {
          if (en.active[j] === 1 && eCellX[j] === cx && eCellY[j] === cy) {
            const dx = en.x[j] - this.px;
            const dy = en.y[j] - this.py;
            const minD = this.pRadius + en.radius[j];
            const dSq = dx * dx + dy * dy;
            if (dSq < minD * minD && dSq > 0.0001) {
              const d = Math.sqrt(dSq);
              const push = minD - d;
              en.x[j] += (dx / d) * push;
              en.y[j] += (dy / d) * push;
            }
          }
          j = nextNode[j];
        }
      }
    }

    // 6) 투사체 이동 + 적 충돌 (Major 2: 반드시 en.active[j] === 1 선확인!)
    const pr = this.projectiles;
    const pt = this.particles;
    const dn = this.dmgNums;
    const pCfg = this.cfg.projectile;
    const ptCfg = this.cfg.particle;
    const eHitFlashSec = this.cfg.enemy.hitFlashSec;
    const ptColorCount = this.cfg.colors.particles.length;

    for (let p = 0; p < pr.cap; p++) {
      if (pr.active[p] === 0) continue;
      pr.x[p] += pr.vx[p] * dt;
      pr.y[p] += pr.vy[p] * dt;
      pr.ttl[p] -= dt;
      if (pr.ttl[p] <= 0) {
        pr.release(p);
        continue;
      }

      const ppx = pr.x[p];
      const ppy = pr.y[p];
      const ppr = pr.radius[p];
      const pcx = Math.floor(ppx) >> shift;
      const pcy = Math.floor(ppy) >> shift;
      let hit = false;

      for (let oy = -1; oy <= 1 && !hit; oy++) {
        const cy = pcy + oy;
        for (let ox = -1; ox <= 1 && !hit; ox++) {
          const cx = pcx + ox;
          let j = eGrid.getHead(cx, cy);
          while (j !== -1) {
            // Major 2: 같은 스텝에서 이미 해제된 적(active === 0) 피격 원천 차단
            if (en.active[j] === 1 && eCellX[j] === cx && eCellY[j] === cy) {
              const dx = en.x[j] - ppx;
              const dy = en.y[j] - ppy;
              const sumR = en.radius[j] + ppr;
              if (dx * dx + dy * dy <= sumR * sumR) {
                hit = true;
                en.hitFlash[j] = eHitFlashSec;

                // 파티클 (exhaustionPolicy: recycleOldest — 풀 가득 차도 안전 재사용)
                for (let k = 0; k < ptCfg.benchHitCount; k++) {
                  const pLife = ptCfg.lifeMinSec + this.nextRand() * (ptCfg.lifeMaxSec - ptCfg.lifeMinSec);
                  pt.spawn(
                    ppx,
                    ppy,
                    (this.nextRand() - 0.5) * ptCfg.speedSpread,
                    (this.nextRand() - 0.5) * ptCfg.speedSpread,
                    pLife,
                    (this.nextRand() * ptColorCount) | 0
                  );
                }

                // 데미지 숫자 (exhaustionPolicy: recycleOldest)
                if (this.nextRand() < pCfg.damageNumberSpawnChance) {
                  const isCrit = this.nextRand() < pCfg.critChance;
                  const dmg = (pCfg.damageMin + this.nextRand() * (pCfg.damageMax - pCfg.damageMin)) | 0;
                  dn.spawn(en.x[j], en.y[j] + pCfg.damageNumberOffsetY, isCrit ? (dmg * pCfg.critMultiplier) | 0 : dmg, isCrit);
                }

                en.hp[j] -= pCfg.benchDamage;
                if (en.hp[j] <= 0) {
                  en.release(j);
                }
                pr.release(p);
                break;
              }
            }
            j = nextNode[j];
          }
        }
      }
    }

    // 7) 우표 128px 공간 해시 등록 및 동적 반경 자석·수집 (Minor: ceil(magnetRadius / 128))
    const st = this.stamps;
    const sGrid = this.stampGrid;
    sGrid.clear();
    for (let i = 0; i < st.cap; i++) {
      if (st.active[i] === 0) continue;
      sGrid.insert(i, st.x[i], st.y[i]);
    }

    const sNext = sGrid.nextNode;
    const sCellX = sGrid.entityCellX;
    const sCellY = sGrid.entityCellY;
    const magRange = this.stampMagnetCellRange; // ceil(144 / 64) = 3 => 7x7 조회
    const magSq = this.cfg.stamp.magnetRadius * this.cfg.stamp.magnetRadius;
    const pickSq = this.cfg.stamp.pickupRadius * this.cfg.stamp.pickupRadius;
    const magSpd = this.cfg.stamp.magnetSpeed * dt;

    for (let oy = -magRange; oy <= magRange; oy++) {
      const cy = pCy + oy;
      for (let ox = -magRange; ox <= magRange; ox++) {
        const cx = pCx + ox;
        let s = sGrid.getHead(cx, cy);
        while (s !== -1) {
          if (st.active[s] === 1 && sCellX[s] === cx && sCellY[s] === cy) {
            const dx = this.px - st.x[s];
            const dy = this.py - st.y[s];
            const dSq = dx * dx + dy * dy;
            if (dSq <= pickSq) {
              st.release(s);
            } else if (dSq <= magSq || st.magnetized[s] === 1) {
              st.magnetized[s] = 1;
              const invD = 1.0 / Math.sqrt(dSq);
              st.x[s] += dx * invD * magSpd;
              st.y[s] += dy * invD * magSpd;
            }
          }
          s = sNext[s];
        }
      }
    }

    // 8) 파티클 & 데미지 숫자 수명 업데이트
    for (let i = 0; i < pt.cap; i++) {
      if (pt.active[i] === 0) continue;
      pt.x[i] += pt.vx[i] * dt;
      pt.y[i] += pt.vy[i] * dt;
      pt.life[i] -= dt;
      if (pt.life[i] <= 0) pt.release(i);
    }

    for (let i = 0; i < dn.cap; i++) {
      if (dn.active[i] === 0) continue;
      dn.y[i] += dn.vy[i] * dt;
      dn.life[i] -= dt;
      if (dn.life[i] <= 0) dn.release(i);
    }

    // 9) 벤치 목표 부하 유지 (exhaustionPolicy: skip 시 freeTop === 0이면 중단)
    const b = this.cfg.bench;
    while (en.count < b.targetEnemies && en.freeTop > 0) this.spawnBenchEnemy();
    while (pr.count < b.targetProjectiles && pr.freeTop > 0) this.spawnBenchProjectile();
    while (st.count < b.targetStamps && st.freeTop > 0) this.spawnBenchStamp();

    // 10초 벤치 완료 시 최고 기록 자동 저장 (1회)
    if (!this.metrics.completedOnce && (this.gameTime - this.benchStartGameTime) >= b.windowSec) {
      this.metrics.completedOnce = true;
      this.metrics.computeWindow();
      this.save.data.benchRunsCompleted += 1;
      if (this.vp.isMobile) {
        if (this.metrics.avgFps10s > this.save.data.bestMobileAvgFps) {
          this.save.data.bestMobileAvgFps = Number(this.metrics.avgFps10s.toFixed(1));
        }
      } else {
        if (this.metrics.avgFps10s > this.save.data.bestDesktopAvgFps) {
          this.save.data.bestDesktopAvgFps = Number(this.metrics.avgFps10s.toFixed(1));
        }
      }
      this.save.save();
    }
  }

  /* -----------------------------------------------------------------------
     HTML5 Canvas 2D 렌더 (Major 5 + Minor 배율)
     - 단일 ImageBitmap 아틀라스 + 9인자 drawImage (정수 목적지 좌표)
     - 비정수 배율일 때 imageSmoothingEnabled = true
     - shadowBlur / filter / createRadialGradient / fillText 0회
     ----------------------------------------------------------------------- */
  private render(): void {
    const ctx = this.ctx;
    const vp = this.vp;
    const lw = vp.logicalW;
    const lh = vp.logicalH;

    ctx.setTransform(vp.scaleX, 0, 0, vp.scaleY, 0, 0);
    // Minor 3: 아틀라스가 실제 배율만큼 구워지지 못했으면( maxAtlasScale 클램프 )
    //          최근접 확대 대신 스무딩을 켜서 계단힘을 줄인다.
    const atlasScaleGap = Math.max(vp.scaleX, vp.scaleY) - this.atlas.scale;
    ctx.imageSmoothingEnabled = !vp.isIntegerScale || atlasScaleGap > 0.05;

    // 1) 바닥 단색
    ctx.fillStyle = this.cfg.colors.bgFloor;
    ctx.fillRect(0, 0, lw, lh);

    const camX = Math.round(this.px - lw * 0.5);
    const camY = Math.round(this.py - lh * 0.5);

    // 2) 128px 타일 선
    const cellSize = this.cfg.grid.cellSize;
    const startX = -(camX & (cellSize - 1));
    const startY = -(camY & (cellSize - 1));
    ctx.strokeStyle = this.showSpatialGrid ? 'rgba(37, 99, 235, 0.28)' : this.cfg.colors.bgTileLine;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = startX; x <= lw; x += cellSize) {
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, lh);
    }
    for (let y = startY; y <= lh; y += cellSize) {
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(lw, y + 0.5);
    }
    ctx.stroke();

    if (this.showSpatialGrid) {
      const pCellX = (Math.floor(this.px) >> this.cfg.grid.cellShift) * cellSize;
      const pCellY = (Math.floor(this.py) >> this.cfg.grid.cellShift) * cellSize;
      // 적 9칸(3x3) + 자석 동적 범위(7x7) 시각화
      const mr = this.stampMagnetCellRange;
      const mSpan = (mr * 2 + 1) * cellSize;
      ctx.strokeStyle = 'rgba(217, 119, 6, 0.45)';
      ctx.lineWidth = 1;
      ctx.strokeRect((pCellX - mr * cellSize - camX) | 0, (pCellY - mr * cellSize - camY) | 0, mSpan, mSpan);

      ctx.fillStyle = 'rgba(37, 99, 235, 0.10)';
      ctx.fillRect((pCellX - cellSize - camX) | 0, (pCellY - cellSize - camY) | 0, cellSize * 3, cellSize * 3);
      ctx.strokeStyle = 'rgba(37, 99, 235, 0.70)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect((pCellX - cellSize - camX) | 0, (pCellY - cellSize - camY) | 0, cellSize * 3, cellSize * 3);
    }

    // 단일 아틀라스 참조 및 UV 배열 캐시
    const atlas = this.atlas;
    const img = atlas.source;
    const aSx = atlas.sx;
    const aSy = atlas.sy;
    const aSw = atlas.sw;
    const aSh = atlas.sh;
    const aDw = atlas.dw;
    const aDh = atlas.dh;
    const aHw = atlas.halfW;
    const aHh = atlas.halfH;

    // 3) 장판 3개 (9인자 drawImage)
    const z = this.zones;
    const zId = SPRITE_ID.ZONE;
    const zDw = aDw[zId];
    const zDh = aDh[zId];
    const zHw = aHw[zId];
    const zHh = aHh[zId];
    const zSx = aSx[zId];
    const zSy = aSy[zId];
    const zSw = aSw[zId];
    const zSh = aSh[zId];
    for (let i = 0; i < z.count; i++) {
      const dx = (z.x[i] - camX - zHw) | 0;
      const dy = (z.y[i] - camY - zHh) | 0;
      if (dx > -zDw && dx < lw && dy > -zDh && dy < lh) {
        ctx.drawImage(img, zSx, zSy, zSw, zSh, dx, dy, zDw, zDh);
      }
    }

    // 4) 우표 500개 (9인자 drawImage)
    const st = this.stamps;
    const stBase = SPRITE_ID.STAMP_BASE;
    const stDw = aDw[stBase];
    const stDh = aDh[stBase];
    const stHw = aHw[stBase];
    const stHh = aHh[stBase];
    for (let i = 0; i < st.cap; i++) {
      if (st.active[i] === 0) continue;
      const dx = (st.x[i] - camX - stHw) | 0;
      const dy = (st.y[i] - camY - stHh) | 0;
      if (dx > -stDw && dx < lw && dy > -stDh && dy < lh) {
        const sid = stBase + st.tier[i];
        ctx.drawImage(img, aSx[sid], aSy[sid], aSw[sid], aSh[sid], dx, dy, stDw, stDh);
      }
    }

    // 5) 적 150체 (9인자 drawImage)
    const en = this.enemies;
    const enBase = SPRITE_ID.ENEMY_BASE;
    const enFBase = SPRITE_ID.ENEMY_FLASH_BASE;
    const enDw = aDw[enBase];
    const enDh = aDh[enBase];
    const enHw = aHw[enBase];
    const enHh = aHh[enBase];
    for (let i = 0; i < en.cap; i++) {
      if (en.active[i] === 0) continue;
      const dx = (en.x[i] - camX - enHw) | 0;
      const dy = (en.y[i] - camY - enHh) | 0;
      if (dx > -enDw && dx < lw && dy > -enDh && dy < lh) {
        const sid = (en.hitFlash[i] > 0 ? enFBase : enBase) + en.kind[i];
        ctx.drawImage(img, aSx[sid], aSy[sid], aSw[sid], aSh[sid], dx, dy, enDw, enDh);
      }
    }

    // 6) 플레이어 (9인자 drawImage)
    const pId = SPRITE_ID.PLAYER;
    ctx.drawImage(
      img,
      aSx[pId], aSy[pId], aSw[pId], aSh[pId],
      (this.px - camX - aHw[pId]) | 0,
      (this.py - camY - aHh[pId]) | 0,
      aDw[pId], aDh[pId]
    );

    // 7) 투사체 300개 (9인자 drawImage)
    const pr = this.projectiles;
    const prId = SPRITE_ID.PROJECTILE;
    const prDw = aDw[prId];
    const prDh = aDh[prId];
    const prHw = aHw[prId];
    const prHh = aHh[prId];
    const prSx = aSx[prId];
    const prSy = aSy[prId];
    const prSw = aSw[prId];
    const prSh = aSh[prId];
    for (let i = 0; i < pr.cap; i++) {
      if (pr.active[i] === 0) continue;
      const dx = (pr.x[i] - camX - prHw) | 0;
      const dy = (pr.y[i] - camY - prHh) | 0;
      if (dx > -prDw && dx < lw && dy > -prDh && dy < lh) {
        ctx.drawImage(img, prSx, prSy, prSw, prSh, dx, dy, prDw, prDh);
      }
    }

    // 8) 파티클 (9인자 drawImage)
    const pt = this.particles;
    const ptBase = SPRITE_ID.PARTICLE_BASE;
    const ptDw = aDw[ptBase];
    const ptDh = aDh[ptBase];
    const ptHw = aHw[ptBase];
    const ptHh = aHh[ptBase];
    for (let i = 0; i < pt.cap; i++) {
      if (pt.active[i] === 0) continue;
      const dx = (pt.x[i] - camX - ptHw) | 0;
      const dy = (pt.y[i] - camY - ptHh) | 0;
      if (dx > -ptDw && dx < lw && dy > -ptDh && dy < lh) {
        const sid = ptBase + pt.colorIdx[i];
        ctx.drawImage(img, aSx[sid], aSy[sid], aSw[sid], aSh[sid], dx, dy, ptDw, ptDh);
      }
    }

    // 9) 데미지 숫자 (비트맵 아틀라스 9인자 drawImage, fillText 0회)
    const dn = this.dmgNums;
    for (let i = 0; i < dn.cap; i++) {
      if (dn.active[i] === 0) continue;
      const sx = dn.x[i] - camX;
      const sy = dn.y[i] - camY;
      if (sx > -30 && sx < lw + 30 && sy > -20 && sy < lh + 20) {
        this.numAtlas.drawInt(ctx, dn.value[i], sx, sy, dn.isCrit[i] === 1);
      }
    }

    // 10) 모바일 플로팅 조이스틱 오버레이
    if (this.input.joyActive) {
      const jx = this.input.joyOriginX | 0;
      const jy = this.input.joyOriginY | 0;
      const kx = this.input.joyKnobX | 0;
      const ky = this.input.joyKnobY | 0;
      const jr = this.cfg.input.joystickRadius;

      ctx.fillStyle = 'rgba(42, 31, 29, 0.22)';
      ctx.strokeStyle = 'rgba(255, 251, 235, 0.72)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(jx, jy, jr, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = 'rgba(250, 204, 21, 0.35)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(jx, jy, (jr * this.cfg.input.maxSpeedRatio) | 0, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = 'rgba(250, 204, 21, 0.85)';
      ctx.beginPath();
      ctx.arc(kx, ky, this.cfg.input.joystickKnobRadius, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /* -----------------------------------------------------------------------
     Major 3: 상태·문자열이 실제로 변경된 필드만 DOM 갱신
     ----------------------------------------------------------------------- */
  private updateHudDom(): void {
    this.metrics.computeWindow();
    const m = this.metrics;
    const b = this.cfg.bench;
    const h = this.hudEls;
    const prev = this.hudPrev;
    const elapsedBench = Math.max(0, this.gameTime - this.benchStartGameTime);

    const nextAvg = m.filled > 0 ? m.avgFps10s.toFixed(1) : '--.-';
    if (nextAvg !== prev.avgFps) { prev.avgFps = nextAvg; h.avgFps.textContent = nextAvg; }

    const nextMin = m.filled > 0 ? m.minFps10s.toFixed(1) : '--.-';
    if (nextMin !== prev.minFps) { prev.minFps = nextMin; h.minFps.textContent = nextMin; }

    const nextUpd = m.filled > 0 ? m.avgUpdMs.toFixed(2) + ' / ' + m.p95UpdMs.toFixed(2) + 'ms' : '-- / -- ms';
    if (nextUpd !== prev.updMs) { prev.updMs = nextUpd; h.updMs.textContent = nextUpd; }

    const nextRnd = m.filled > 0 ? m.avgRndMs.toFixed(2) + ' / ' + m.p95RndMs.toFixed(2) + 'ms' : '-- / -- ms';
    if (nextRnd !== prev.rndMs) { prev.rndMs = nextRnd; h.rndMs.textContent = nextRnd; }

    const nextEnt =
      '적 ' + this.enemies.count + '/' + this.enemies.cap +
      ' · 탄 ' + this.projectiles.count + '/' + this.projectiles.cap +
      ' · 우표 ' + this.stamps.count + '/' + this.stamps.cap +
      ' · 장판 ' + this.zones.count;
    if (nextEnt !== prev.entities) { prev.entities = nextEnt; h.entities.textContent = nextEnt; }

    const nextSub =
      '파티클 ' + this.particles.count + '/' + this.particles.cap +
      ' · 데미지 ' + this.dmgNums.count + '/' + this.dmgNums.cap +
      ' · 1sMA<30 ' + m.maxLowFpsStreakSec.toFixed(2) + 's';
    if (nextSub !== prev.subpools) { prev.subpools = nextSub; h.subpools.textContent = nextSub; }

    const nextVp =
      (this.vp.isMobile ? '모바일 ' : 'PC ') + this.vp.logicalW + 'x' + this.vp.logicalH +
      ' · DPR ' + this.vp.dpr.toFixed(2) +
      ' · ' + (this.atlas.isImageBitmap ? 'BMP ' : 'CVS ') + this.atlas.scale.toFixed(2) + 'x';
    if (nextVp !== prev.viewport) { prev.viewport = nextVp; h.viewport.textContent = nextVp; }

    const nextAud =
      '오디오: ' + (this.audio.unlocked ? '실행' : '잠김') +
      ' · 저장 v' + this.save.data.version +
      ' · 자석 ' + (this.stampMagnetCellRange * 2 + 1) + 'x' + (this.stampMagnetCellRange * 2 + 1) +
      ' · 그리드:' + (this.showSpatialGrid ? 'ON' : 'OFF');
    if (nextAud !== prev.audioSave) { prev.audioSave = nextAud; h.audioSave.textContent = nextAud; }

    let nextState = 'idle';
    let nextVerdictText = '대기';
    if (!this.started || this.paused) {
      nextState = 'idle';
      nextVerdictText = this.started ? '일시정지' : '대기';
    } else if (elapsedBench < b.windowSec) {
      nextState = 'measuring';
      nextVerdictText = '측정 ' + elapsedBench.toFixed(1) + 's/10s';
    } else if (m.isPassing(this.vp.isMobile)) {
      nextState = 'pass';
      nextVerdictText = 'PASS';
    } else {
      nextState = 'fail';
      nextVerdictText = '미달(WebGL검토)';
    }

    if (nextVerdictText !== prev.verdictText) {
      prev.verdictText = nextVerdictText;
      h.verdict.textContent = nextVerdictText;
    }
    if (nextState !== prev.verdictState) {
      prev.verdictState = nextState;
      h.verdict.className = nextState === 'idle' ? 'verdict-badge mono' : 'verdict-badge mono ' + nextState;
      h.dot.className = nextState === 'idle' ? 'status-dot' : 'status-dot ' + nextState;
    }
  }

  /* -----------------------------------------------------------------------
     메인 requestAnimationFrame 루프 (사전 바인딩 콜백 — 클로저 0)
     Minor: 클램프 전 원본 rawDt를 BenchMetrics에 기록
     ----------------------------------------------------------------------- */
  private tick(nowMs: number): void {
    requestAnimationFrame(this.boundTick);

    if (!this.started || this.paused) {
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

    // 물리 누적기만 안전 클램프, 계측은 클램프 전 rawDt 사용
    const clampedDt = rawDt > this.cfg.loop.maxFrameDeltaSec ? this.cfg.loop.maxFrameDeltaSec : rawDt;
    this.accumulator += clampedDt;

    const tUpd0 = performance.now();
    let steps = 0;
    while (this.accumulator >= this.fixedDt && steps < this.maxSubSteps) {
      this.fixedUpdate(this.fixedDt);
      this.accumulator -= this.fixedDt;
      steps++;
    }
    if (steps === this.maxSubSteps && this.accumulator > this.fixedDt) {
      this.accumulator = 0;
    }
    const updMs = performance.now() - tUpd0;

    const tRnd0 = performance.now();
    this.render();
    const rndMs = performance.now() - tRnd0;

    this.metrics.recordFrame(this.gameTime, rawDt, updMs, rndMs);

    if (nowMs - this.lastHudUpdateMs >= this.cfg.ui.hudRefreshMs) {
      this.lastHudUpdateMs = nowMs;
      this.updateHudDom();
    }
  }

  startLoop(): void {
    requestAnimationFrame(this.boundTick);
  }
}

/**
 * ?bench=1 진입점 — src/main.ts 가 동적 import 로만 호출한다.
 * 본게임 번들에는 이 파일(과 벤치 측정 코드)이 포함되지 않는다.
 */
export function startBenchScene(cfg: EngineConfig): BenchScene {
  const scene = new BenchScene(cfg);
  scene.startLoop();
  return scene;
}
