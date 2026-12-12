import type { AudioConfig } from '../config/types';

/**
 * [MODULE: src/audio/AudioUnlock.ts]
 * 첫 사용자 입력(시작 탭)에서 AudioContext 를 잠금 해제한다.
 *
 * Minor 2 반영:
 *  - 무음 1샘플 버퍼를 `await resume()` **전에** 재생한다. (구형 iOS Safari 는
 *    제스처 콜스택 밖에서 시작한 소스를 버려 잠금이 풀리지 않는다)
 *  - `resume()` 은 300ms 타임아웃과 경쟁시킨다. resume 이 멈춰도 시작 버튼이
 *    무반응이 되지 않고, 늦게 풀리면 onstatechange 로 unlocked 가 갱신된다.
 *  - `unlocked` 는 resume 결과와 ctx.state === 'running' 을 확인한 뒤에만 true.
 */
const RESUME_TIMEOUT_MS = 300;

/** AudioContext.state 비교 — await 이후 TS narrowing 이 끼어들지 않게 함수로 분리 */
function isRunning(ctx: AudioContext): boolean {
  return ctx.state === 'running';
}

export class AudioUnlock {
  private readonly cfg: AudioConfig;
  ctx: AudioContext | null = null;
  unlocked = false;

  constructor(audioCfg: AudioConfig) {
    this.cfg = audioCfg;
  }

  /** 사용자 제스처(pointerup/click) 핸들러 안에서 호출해야 한다. */
  async unlock(): Promise<boolean> {
    if (this.unlocked && this.ctx && this.ctx.state === 'running') {
      return true;
    }
    try {
      const Ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return false;

      if (!this.ctx) {
        const ctx = new Ctor();
        // 늦게라도 running 이 되면 HUD 표시를 맞춘다 (resume 타임아웃 이후 포함)
        ctx.onstatechange = () => {
          if (ctx.state === 'running') this.unlocked = true;
        };
        this.ctx = ctx;
      }
      const ctx = this.ctx;

      // 1) 제스처 콜스택 안에서 무음 버퍼를 먼저 재생 (구형 iOS 잠금 해제)
      this.playSilentPulse(ctx);

      // 2) resume() 이 멈춰도 300ms 안에 빠져나온다
      if (!isRunning(ctx)) {
        const resumed = await this.resumeWithTimeout(ctx, RESUME_TIMEOUT_MS);
        if (!resumed) {
          this.unlocked = isRunning(ctx);
          return this.unlocked;
        }
      }

      if (isRunning(ctx)) {
        this.unlocked = true;
        this.playTone(this.cfg.unlockToneHz, this.cfg.toneDurationSec, this.cfg.toneGain, 'triangle');
        return true;
      }
      this.unlocked = false;
      return false;
    } catch (_) {
      this.unlocked = false;
      return false;
    }
  }

  /** 1샘플 무음 버퍼 재생 — 예외는 전부 무시한다. */
  private playSilentPulse(ctx: AudioContext): void {
    try {
      const buffer = ctx.createBuffer(1, 1, 22050);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);
      source.start(0);
    } catch (_) {
      // 무음 버퍼 재생 실패는 잠금 해제 시도 자체를 막지 않는다
    }
  }

  /** resume() 결과를 ms 안에서 확정한다 (멈춘 Promise 로 시작 버튼이 묶이지 않게). */
  private resumeWithTimeout(ctx: AudioContext, ms: number): Promise<boolean> {
    return new Promise<boolean>((resolve) => {
      let settled = false;
      const finish = (ok: boolean): void => {
        if (settled) return;
        settled = true;
        resolve(ok);
      };
      const timer = setTimeout(() => finish(ctx.state === 'running'), ms);
      ctx.resume().then(
        () => {
          clearTimeout(timer);
          finish(ctx.state === 'running');
        },
        () => {
          clearTimeout(timer);
          finish(false);
        }
      );
    });
  }

  playTone(freq: number, durationSec: number, gainLevel: number, type?: OscillatorType): void {
    if (!this.unlocked || !this.ctx || this.ctx.state !== 'running') return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(gainLevel, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + durationSec);
    } catch (_) {
      // 오디오 예외 무시
    }
  }
}
