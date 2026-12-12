import type { BenchConfig } from '../config/types';

/* =========================================================================
   [MODULE: src/bench/BenchMetrics.ts]
   Minor 전면 반영:
   - 링버퍼 2400 슬롯 (240Hz × 10초)
   - 클램프 전 원본 rawDt 기록
   - <30fps 지속 판정: 최근 1초 이동 평균 FPS < 30 구간의 최대 연속 길이 (O(1) 슬라이딩)
   - 업데이트/렌더 p95 ms (Zero-Alloc 인플레이스 퀵정렬)
   ========================================================================= */
export function sortFloat32InPlace(arr: Float32Array, lo: number, hi: number): void {
  if (lo >= hi) return;
  const pivot = arr[(lo + hi) >> 1];
  let i = lo;
  let j = hi;
  while (i <= j) {
    while (arr[i] < pivot) i++;
    while (arr[j] > pivot) j--;
    if (i <= j) {
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
      i++;
      j--;
    }
  }
  if (lo < j) sortFloat32InPlace(arr, lo, j);
  if (i < hi) sortFloat32InPlace(arr, i, hi);
}

export class BenchMetrics {
  private readonly cfg: BenchConfig;
  private readonly bufSize: number;
  private readonly frameTimeSec: Float32Array;
  private readonly frameDt: Float32Array;
  private readonly frameUpdMs: Float32Array;
  private readonly frameRndMs: Float32Array;
  private readonly sortUpdBuf: Float32Array;
  private readonly sortRndBuf: Float32Array;

  private head!: number;
  filled!: number;
  elapsedGameSec!: number;
  private maTail!: number;
  private maCount!: number;
  private maSumDt!: number;
  lowFpsStreakSec!: number;
  maxLowFpsStreakSec!: number;
  avgFps10s!: number;
  minFps10s!: number;
  avgUpdMs!: number;
  p95UpdMs!: number;
  maxUpdMs!: number;
  avgRndMs!: number;
  p95RndMs!: number;
  maxRndMs!: number;
  completedOnce!: boolean;
  constructor(benchCfg: BenchConfig) {
    this.cfg = benchCfg;
    this.bufSize = benchCfg.ringBufferSize; // 2400
    this.frameTimeSec = new Float32Array(this.bufSize);
    this.frameDt = new Float32Array(this.bufSize);
    this.frameUpdMs = new Float32Array(this.bufSize);
    this.frameRndMs = new Float32Array(this.bufSize);
    this.sortUpdBuf = new Float32Array(this.bufSize);
    this.sortRndBuf = new Float32Array(this.bufSize);
    this.reset();
  }

  reset() {
    this.head = 0;
    this.filled = 0;
    this.elapsedGameSec = 0;

    // 최근 1초 이동 평균용 O(1) 슬라이딩 포인터
    this.maTail = 0;
    this.maCount = 0;
    this.maSumDt = 0;

    this.lowFpsStreakSec = 0;
    this.maxLowFpsStreakSec = 0;
    this.avgFps10s = 0;
    this.minFps10s = 0;
    this.avgUpdMs = 0;
    this.p95UpdMs = 0;
    this.maxUpdMs = 0;
    this.avgRndMs = 0;
    this.p95RndMs = 0;
    this.maxRndMs = 0;
    this.completedOnce = false;
  }

  recordFrame(gameSec: number, rawDtSec: number, updMs: number, rndMs: number): void {
    this.elapsedGameSec = gameSec;
    const idx = this.head;

    // 링버퍼 덮어쓰기 직전 슬라이딩 윈도우 tail 보호
    if (this.filled === this.bufSize && this.maCount > 0 && idx === this.maTail) {
      this.maSumDt -= this.frameDt[this.maTail];
      this.maTail = (this.maTail + 1) % this.bufSize;
      this.maCount--;
    }

    this.frameTimeSec[idx] = gameSec;
    this.frameDt[idx] = rawDtSec;
    this.frameUpdMs[idx] = updMs;
    this.frameRndMs[idx] = rndMs;

    this.head = (idx + 1) % this.bufSize;
    if (this.filled < this.bufSize) this.filled++;

    // 최근 1초 이동 평균 갱신 (클램프 전 원본 rawDt 기준)
    this.maSumDt += rawDtSec;
    this.maCount++;
    const lowWin = this.cfg.lowFpsWindowSec;
    while (this.maCount > 1 && (this.maSumDt - this.frameDt[this.maTail]) >= lowWin) {
      this.maSumDt -= this.frameDt[this.maTail];
      this.maTail = (this.maTail + 1) % this.bufSize;
      this.maCount--;
    }

    if (this.maSumDt >= lowWin && this.maCount > 0) {
      const rolling1sFps = this.maCount / this.maSumDt;
      if (rolling1sFps < this.cfg.failLowFpsThreshold) {
        this.lowFpsStreakSec += rawDtSec;
        if (this.lowFpsStreakSec > this.maxLowFpsStreakSec) {
          this.maxLowFpsStreakSec = this.lowFpsStreakSec;
        }
      } else {
        this.lowFpsStreakSec = 0;
      }
    }
  }

  computeWindow(): void {
    if (this.filled === 0) return;
    const cutoff = this.elapsedGameSec - this.cfg.windowSec;
    let sumDt = 0;
    let maxDt = 0;
    let sumUpd = 0;
    let maxUpd = 0;
    let sumRnd = 0;
    let maxRnd = 0;
    let n = 0;

    for (let i = 0; i < this.filled; i++) {
      const idx = (this.head - 1 - i + this.bufSize) % this.bufSize;
      if (this.frameTimeSec[idx] < cutoff) break;
      const dt = this.frameDt[idx];
      const u = this.frameUpdMs[idx];
      const r = this.frameRndMs[idx];
      sumDt += dt;
      if (dt > maxDt) maxDt = dt;
      sumUpd += u;
      if (u > maxUpd) maxUpd = u;
      sumRnd += r;
      if (r > maxRnd) maxRnd = r;
      this.sortUpdBuf[n] = u;
      this.sortRndBuf[n] = r;
      n++;
    }

    if (n > 0 && sumDt > 0) {
      sortFloat32InPlace(this.sortUpdBuf, 0, n - 1);
      sortFloat32InPlace(this.sortRndBuf, 0, n - 1);
      const p95Idx = Math.min(n - 1, Math.floor((n - 1) * 0.95));

      this.avgFps10s = n / sumDt;
      this.minFps10s = maxDt > 0 ? 1.0 / maxDt : 0;
      this.avgUpdMs = sumUpd / n;
      this.p95UpdMs = this.sortUpdBuf[p95Idx];
      this.maxUpdMs = maxUpd;
      this.avgRndMs = sumRnd / n;
      this.p95RndMs = this.sortRndBuf[p95Idx];
      this.maxRndMs = maxRnd;
    }
  }

  isPassing(isMobile: boolean): boolean {
    const b = this.cfg;
    const targetFps = isMobile ? b.passMobileFps : b.passDesktopFps;
    return (
      this.avgFps10s >= targetFps &&
      this.maxLowFpsStreakSec < b.failLowFpsDurationSec &&
      this.avgUpdMs <= b.passUpdateMs &&
      this.p95UpdMs <= b.passUpdateMs &&
      this.avgRndMs <= b.passRenderMs &&
      this.p95RndMs <= b.passRenderMs
    );
  }
}
