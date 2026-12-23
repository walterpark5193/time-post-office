import type { InputConfig, ViewportMetrics } from '../config/types';

/* =========================================================================
   [MODULE: src/input/InputManager.ts]
   PC WASD+방향키(대각선 정규화) + ESC/P 일시정지 + Space/Shift 긴급 회피(대시)
        + Q 일반 스킬 / E 궁극기(운반 중 E는 소포 열어보기 우선) + F/E 수취인 지정 소포 열어보기
   모바일 플로팅 조이스틱 (Pointer Events + pointerId, 60px, 데드존 10%, 50% 최대)
   대시는 '요청'만 넘기고 발동 판정(진행 중·쿨타임·팝업)은 GameScene이 한다.
   소포 열어보기도 '요청'만 넘기고(운반 중·일시정지 아님 판정은 GameScene) 소비 여부만 돌려받는다.
   ========================================================================= */
export class InputManager {
  private readonly canvas: HTMLCanvasElement;
  private readonly cfg: InputConfig;
  private readonly getViewportMetrics: () => ViewportMetrics;
  private readonly onPauseToggle: () => void;
  /** 대시 요청 — true를 돌려주면 이 키 입력을 소비한다(페이지 스크롤·버튼 클릭 방지) */
  private readonly onDashRequest: () => boolean;
  /** 수취인 지정 소포 열어보기 요청 (F/E) — true를 돌려주면 키 입력을 소비한다 */
  private readonly onParcelOpenRequest: () => boolean;
  /** 캐릭터 스킬 요청 (0=일반 Q · 1=궁극기 E) — true를 돌려주면 키 입력을 소비한다 */
  private readonly onSkillRequest: (slot: 0 | 1) => boolean;

  private kUp: boolean;
  private kDown: boolean;
  private kLeft: boolean;
  private kRight: boolean;

  joyActive: boolean;
  private joyPointerId: number;
  joyOriginX: number;
  joyOriginY: number;
  joyKnobX: number;
  joyKnobY: number;
  private joyVecX: number;
  private joyVecY: number;

  moveX: number;
  moveY: number;
  constructor(canvas: HTMLCanvasElement, inputCfg: InputConfig, getViewportMetrics: () => ViewportMetrics, onPauseToggle: () => void, onDashRequest?: () => boolean, onParcelOpenRequest?: () => boolean, onSkillRequest?: (slot: 0 | 1) => boolean) {
    this.canvas = canvas;
    this.cfg = inputCfg;
    this.getViewportMetrics = getViewportMetrics;
    this.onPauseToggle = onPauseToggle;
    // 벤치 씬처럼 대시·소포·스킬이 없는 화면은 콜백 없이 만든다 (키 입력은 그대로 통과)
    this.onDashRequest = onDashRequest ?? (() => false);
    this.onParcelOpenRequest = onParcelOpenRequest ?? (() => false);
    this.onSkillRequest = onSkillRequest ?? (() => false);

    this.kUp = false;
    this.kDown = false;
    this.kLeft = false;
    this.kRight = false;

    this.joyActive = false;
    this.joyPointerId = -1;
    this.joyOriginX = 0;
    this.joyOriginY = 0;
    this.joyKnobX = 0;
    this.joyKnobY = 0;
    this.joyVecX = 0;
    this.joyVecY = 0;

    this.moveX = 0;
    this.moveY = 0;

    this.bindEvents();
  }

  bindEvents(): void {
    window.addEventListener('keydown', (e: KeyboardEvent) => {
      if (e.code === 'KeyW' || e.code === 'ArrowUp') this.kUp = true;
      else if (e.code === 'KeyS' || e.code === 'ArrowDown') this.kDown = true;
      else if (e.code === 'KeyA' || e.code === 'ArrowLeft') this.kLeft = true;
      else if (e.code === 'KeyD' || e.code === 'ArrowRight') this.kRight = true;
      else if ((e.code === 'Escape' || e.code === 'KeyP') && !e.repeat) {
        this.onPauseToggle();
      }
      else if ((e.code === 'Space' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') && !e.repeat) {
        // 진행 중일 때만 소비한다 — 메뉴·일시정지에서는 Space의 기본 동작(스크롤·버튼 클릭)을 건드리지 않는다
        if (this.onDashRequest()) e.preventDefault();
      }
      else if (e.code === 'KeyQ' && !e.repeat) {
        // 일반 스킬 — 진행 중일 때만 소비한다 (메뉴 등에서는 기본 동작 유지)
        if (this.onSkillRequest(0)) e.preventDefault();
      }
      else if (e.code === 'KeyE' && !e.repeat) {
        // 궁극기(E) — 운반 중에는 소포 열어보기(E)가 우선한다(기존 키 중복 규칙 유지)
        if (this.onParcelOpenRequest()) e.preventDefault();
        else if (this.onSkillRequest(1)) e.preventDefault();
      }
      else if (e.code === 'KeyF' && !e.repeat) {
        // 운반 중일 때만 소비한다 — 그 밖에는 키 기본 동작을 건드리지 않는다
        if (this.onParcelOpenRequest()) e.preventDefault();
      }
    });

    window.addEventListener('keyup', (e: KeyboardEvent) => {
      if (e.code === 'KeyW' || e.code === 'ArrowUp') this.kUp = false;
      else if (e.code === 'KeyS' || e.code === 'ArrowDown') this.kDown = false;
      else if (e.code === 'KeyA' || e.code === 'ArrowLeft') this.kLeft = false;
      else if (e.code === 'KeyD' || e.code === 'ArrowRight') this.kRight = false;
    });

    this.canvas.addEventListener('pointerdown', (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (this.joyActive) return;
      e.preventDefault();
      const vp = this.getViewportMetrics();
      const lx = (e.clientX / vp.cssW) * vp.logicalW;
      const ly = (e.clientY / vp.cssH) * vp.logicalH;
      this.joyActive = true;
      this.joyPointerId = e.pointerId;
      this.joyOriginX = lx;
      this.joyOriginY = ly;
      this.joyKnobX = lx;
      this.joyKnobY = ly;
      this.joyVecX = 0;
      this.joyVecY = 0;
      try {
        this.canvas.setPointerCapture(e.pointerId);
      } catch (_) {}
    }, { passive: false });

    this.canvas.addEventListener('pointermove', (e: PointerEvent) => {
      if (!this.joyActive || e.pointerId !== this.joyPointerId) return;
      e.preventDefault();
      const vp = this.getViewportMetrics();
      const lx = (e.clientX / vp.cssW) * vp.logicalW;
      const ly = (e.clientY / vp.cssH) * vp.logicalH;
      const dx = lx - this.joyOriginX;
      const dy = ly - this.joyOriginY;
      const dist = Math.hypot(dx, dy);
      const maxR = this.cfg.joystickRadius;

      if (dist > 0.0001) {
        const nx = dx / dist;
        const ny = dy / dist;
        const clamped = dist > maxR ? maxR : dist;
        this.joyKnobX = this.joyOriginX + nx * clamped;
        this.joyKnobY = this.joyOriginY + ny * clamped;

        const ratio = clamped / maxR;
        const dz = this.cfg.deadzoneRatio;
        const full = this.cfg.maxSpeedRatio;
        if (ratio < dz) {
          this.joyVecX = 0;
          this.joyVecY = 0;
        } else if (ratio >= full) {
          this.joyVecX = nx;
          this.joyVecY = ny;
        } else {
          const mag = (ratio - dz) / (full - dz);
          this.joyVecX = nx * mag;
          this.joyVecY = ny * mag;
        }
      } else {
        this.joyKnobX = this.joyOriginX;
        this.joyKnobY = this.joyOriginY;
        this.joyVecX = 0;
        this.joyVecY = 0;
      }
    }, { passive: false });

    const releaseJoystick = (e: PointerEvent): void => {
      if (!this.joyActive || e.pointerId !== this.joyPointerId) return;
      this.resetJoystick();
    };
    this.canvas.addEventListener('pointerup', releaseJoystick);
    this.canvas.addEventListener('pointercancel', releaseJoystick);

    this.canvas.addEventListener('touchmove', (e: TouchEvent) => {
      e.preventDefault();
    }, { passive: false });
    document.addEventListener('gesturestart', (e: Event) => {
      e.preventDefault();
    }, { passive: false });
    let lastTouchEnd = 0;
    this.canvas.addEventListener('touchend', (e: TouchEvent) => {
      const now = performance.now();
      if (now - lastTouchEnd <= this.cfg.doubleTapBlockMs) e.preventDefault();
      lastTouchEnd = now;
    }, { passive: false });
  }

  resetAll(): void {
    this.kUp = false;
    this.kDown = false;
    this.kLeft = false;
    this.kRight = false;
    this.resetJoystick();
  }

  resetJoystick(): void {
    this.joyActive = false;
    this.joyPointerId = -1;
    this.joyVecX = 0;
    this.joyVecY = 0;
  }

  sample(): void {
    let kx = (this.kRight ? 1 : 0) - (this.kLeft ? 1 : 0);
    let ky = (this.kDown ? 1 : 0) - (this.kUp ? 1 : 0);
    if (kx !== 0 || ky !== 0) {
      if (kx !== 0 && ky !== 0) {
        kx *= 0.70710678;
        ky *= 0.70710678;
      }
      this.moveX = kx;
      this.moveY = ky;
    } else if (this.joyActive) {
      this.moveX = this.joyVecX;
      this.moveY = this.joyVecY;
    } else {
      this.moveX = 0;
      this.moveY = 0;
    }
  }
}
