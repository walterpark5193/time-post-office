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
 *
 * Minor 3 반영:
 *  - BGM tick 재시도는 제스처 밖이므로 `unlock()` 대신 `resume()`만 호출한다
 *    (확인음 `unlockToneHz` 가 BGM 중간에 울리지 않게). 진행 중 resume 이 있으면 건너뛴다.
 *  - `setBgmMuted(false)` 는 BGM 을 스스로 재시작하지 않는다 — 런 상태를 아는 GameScene 이 건다.
 *
 * 배경 음악 · 효과음 분리 (접근성 — 별도 켜기/끄기):
 *  - `bgmMuted` 는 BGM tick 만, `sfxMuted` 는 playTone(효과음·알림음)만 막는다.
 *  - BGM 음도 오실레이터로 절차 생성하지만 내부 전용 `playBgmTone` 으로 분리해
 *    sfxMuted 가 true 여도 BGM 은 계속 나온다.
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
  /** 배경 음악(BGM tick)만 끈다 */
  bgmMuted = false;
  /** 효과음·알림음(playTone)만 끈다 */
  sfxMuted = false;
  private bgmTimer: ReturnType<typeof setInterval> | null = null;
  /** resume() 진행 중 표시 — tick 재시도와 제스처 unlock 이 겹치지 않게 한다. */
  private resumePending = false;
  private bgmStep = 0;
  /** 마스터 체인: 동시 발음 클리핑 방지용 컴프레서 + 마스터 게인 */
  private master: GainNode | null = null;
  private activeVoices = 0;
  private static readonly MAX_VOICES = 24;
  private bgmRootHz = 0;
  private bgmScale: readonly number[] = [];
  private bossMode = false;
  private feverLayer = false;
  private tempoMul = 1;
  private bgmTimeout: ReturnType<typeof setTimeout> | null = null;
  private static readonly BOSS_SCALE: readonly number[] = [1, 1.189, 1.335, 1.498, 1.782, 2];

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
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -18; comp.knee.value = 18; comp.ratio.value = 8;
        comp.attack.value = 0.003; comp.release.value = 0.18;
        const master = ctx.createGain(); master.gain.value = 0.9;
        master.connect(comp); comp.connect(ctx.destination);
        this.master = master;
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
    this.resumePending = true;
    return new Promise<boolean>((resolve) => {
      let settled = false;
      const finish = (ok: boolean): void => {
        if (settled) return;
        settled = true;
        this.resumePending = false;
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

  /**
   * BGM tick 전용 잠금 해제 재시도 — 제스처 밖 호출이므로 `resume()` 만 시도한다.
   * 확인음(unlockToneHz)을 울리지 않고, 진행 중인 resume 이 있으면 건너뛴다.
   * 성공 시 상태 갱신은 ctx.onstatechange 에 맡긴다.
   */
  private resumeQuietly(): void {
    const ctx = this.ctx;
    if (!ctx || this.resumePending || isRunning(ctx)) return;
    this.resumePending = true;
    const done = (): void => { this.resumePending = false; };
    // resume 이 영영 안 끝나도 다음 tick 이 막히지 않게 시간을 끊는다
    const timer = setTimeout(done, RESUME_TIMEOUT_MS);
    try {
      ctx.resume().then(
        () => { clearTimeout(timer); done(); },
        () => { clearTimeout(timer); done(); }
      );
    } catch (_) {
      clearTimeout(timer);
      done();
    }
  }

  setBgmMuted(muted: boolean): void {
    this.bgmMuted = muted;
    if (muted) this.stopBgm();
  }

  setSfxMuted(muted: boolean): void {
    this.sfxMuted = muted;
  }

  /**
   * 스테이지 BGM — 음원 파일 없이 WebAudio 오실레이터로 절차 생성한다.
   * 420ms 간격으로 음계를 순환하고, 4스텝마다 루트 베이스를 깐다.
   * 음소거·일시정지·종료 시 stopBgm()으로 멈춘다.
   */
  startBgm(rootHz: number, scale: readonly number[], tempoMul = 1): void {
    this.stopBgm();
    if (this.bgmMuted || scale.length === 0) return;
    this.bgmRootHz = rootHz; this.bgmScale = scale; this.tempoMul = tempoMul; this.bgmStep = 0;
    const tick = (): void => {
      if (this.ctx && !isRunning(this.ctx)) this.resumeQuietly();
      const step = this.bgmStep++;
      const scaleNow = this.bossMode ? AudioUnlock.BOSS_SCALE : this.bgmScale;
      const bar = Math.floor(step / scaleNow.length);
      const ratio = scaleNow[step % scaleNow.length];
      if (this.bossMode) {
        this.playBgmTone(this.bgmRootHz * ratio, 0.26, 0.07, 'sawtooth');
        if (step % 2 === 0) this.playBgmTone(this.bgmRootHz * 0.5, 0.34, 0.09, 'square');
        if (step % 8 === 6) this.playBgmTone(this.bgmRootHz * 2.378, 0.2, 0.04, 'sawtooth');
      } else {
        const octave = bar % 2 === 1 && step % 2 === 0 ? 2 : 1;
        this.playBgmTone(this.bgmRootHz * ratio * octave, 0.38, 0.085, 'triangle');
        if (bar >= 1 && step % 2 === 1) this.playBgmTone(this.bgmRootHz * ratio * 1.5, 0.3, 0.032, 'sine');
        if (step % 4 === 0) this.playBgmTone(this.bgmRootHz * 0.5, 0.8, 0.055, 'sine');
      }
      if (this.feverLayer) {
        const arp = [2, 2.52, 3, 4][step % 4];
        this.playBgmTone(this.bgmRootHz * arp, 0.16, 0.045, 'sine');
        if (step % 4 === 2) this.playBgmTone(this.bgmRootHz * 6, 0.12, 0.025, 'triangle');
      }
      const baseMs = this.bossMode ? 280 : 420;
      this.bgmTimeout = setTimeout(tick, baseMs / this.tempoMul / (this.feverLayer ? 1.12 : 1));
    };
    tick();
  }
  setBossMode(on: boolean): void { this.bossMode = on; }
  setFeverLayer(on: boolean): void { this.feverLayer = on; }

  stopBgm(): void {
    if (this.bgmTimer !== null) {
      clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
    if (this.bgmTimeout !== null) { clearTimeout(this.bgmTimeout); this.bgmTimeout = null; }
  }

  /** 효과음·알림음 경로 — sfxMuted 로 막는다. */
  playTone(freq: number, durationSec: number, gainLevel: number, type?: OscillatorType): void {
    if (this.sfxMuted) return;
    this.playOsc(freq, durationSec, gainLevel, type);
  }

  /** BGM 전용 경로 — bgmMuted 로만 막는다 (sfxMuted 영향 없음). */
  private playBgmTone(freq: number, durationSec: number, gainLevel: number, type?: OscillatorType): void {
    if (this.bgmMuted) return;
    this.playOsc(freq, durationSec, gainLevel, type);
  }

  /** 도장 쾅 — 필터드 노이즈 버스트 (진화·합체 순간, 우체국 테마) */
  playStampNoise(gainLevel = 0.16): void {
    if (this.sfxMuted || !this.unlocked || !this.ctx || this.ctx.state !== 'running') return;
    if (this.activeVoices >= AudioUnlock.MAX_VOICES) return;
    try {
      const ctx = this.ctx; const now = ctx.currentTime; const dur = 0.14;
      const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
      const src = ctx.createBufferSource(); src.buffer = buffer;
      const filter = ctx.createBiquadFilter(); filter.type = 'lowpass';
      filter.frequency.setValueAtTime(900, now);
      filter.frequency.exponentialRampToValueAtTime(180, now + dur);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(gainLevel, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      src.connect(filter); filter.connect(gain);
      gain.connect(this.master ?? ctx.destination);
      this.activeVoices++;
      src.onended = () => { this.activeVoices = Math.max(0, this.activeVoices - 1); };
      src.start(now);
    } catch (_) { /* 오디오 예외 무시 */ }
  }

  private playOsc(freq: number, durationSec: number, gainLevel: number, type?: OscillatorType): void {
    if (!this.unlocked || !this.ctx || this.ctx.state !== 'running') return;
    if (this.activeVoices >= AudioUnlock.MAX_VOICES) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(Math.max(gainLevel, 0.0002), now + Math.min(0.008, durationSec * 0.2));
      gain.gain.setValueAtTime(gainLevel, now + durationSec * 0.6);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
      osc.connect(gain);
      gain.connect(this.master ?? this.ctx.destination);
      this.activeVoices++;
      osc.onended = () => { this.activeVoices = Math.max(0, this.activeVoices - 1); };
      osc.start(now);
      osc.stop(now + durationSec);
    } catch (_) {
      // 오디오 예외 무시
    }
  }
}
