/**
 * [MODULE: src/utils/autofit.ts]
 * 번역문이 길어져 버튼·라벨·카드 밖으로 삐져나오지 않게 맞추는 유틸 (HTML 요소 · 캔버스 텍스트 공용).
 *
 * 규칙 (i18n 자동 축소):
 *   ① 글자 크기를 단계적으로 줄인다 (base → base×stepRatio … 가독성 하한까지).
 *   ② 하한에 닿아도 넘치면 가로 장평(scaleX)만 줄인다 (최소 장평 minScaleX).
 *   ③ 그래도 넘치면 더 줄이지 않고 overflow=true — 호출부가 말줄임(…)으로 자른다.
 *
 *  · HTML: `data-autofit` 속성이 붙은 요소를 `refreshAutoFit()` 이 찾아 fitText() 를 건다.
 *    ResizeObserver 로 크기가 바뀔 때(모달 열림·회전·언어 전환) 다시 맞춘다.
 *  · 캔버스: fitCanvasText() 로 계산하고 drawFittedText() 로 그린다.
 *  · DOM 없이 동작하는 순수 계산(computeTextFit)은 Node 단위 테스트에서 그대로 검증한다.
 */

export interface FitTextOptions {
  /** 글자 크기 하한 비율 (base 대비). 기본 0.68 */
  minFontScale?: number;
  /** 글자 크기 절대 하한(px). 기본 10 */
  minFontPx?: number;
  /** 한 단계 축소 비율. 기본 0.92 */
  stepRatio?: number;
  /** 가로 장평 하한. 기본 0.78 */
  minScaleX?: number;
}

export interface FitTextResult {
  /** 적용할 글자 크기(px) */
  fontPx: number;
  /** 적용할 가로 장평 (1 = 그대로) */
  scaleX: number;
  /** 하한까지 줄여도 넘쳐 말줄임이 필요한 상태 */
  overflow: boolean;
}

const DEFAULT_OPTS: Required<FitTextOptions> = {
  minFontScale: 0.68,
  minFontPx: 10,
  stepRatio: 0.92,
  minScaleX: 0.78,
};

function withDefaults(opts?: FitTextOptions): Required<FitTextOptions> {
  return { ...DEFAULT_OPTS, ...(opts ?? {}) };
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

const round1 = (n: number): number => Math.round(n * 10) / 10;
const round3 = (n: number): number => Math.round(n * 1000) / 1000;

/**
 * 순수 계산 — 기준 글자 크기(baseFontPx)에서 잰 자연 폭(naturalWidth)이
 * 쓸 수 있는 폭(availableWidth) 안에 들어오도록 글자 크기·장평을 정한다.
 *
 *  - 들어오면 그대로 (fontPx=base, scaleX=1).
 *  - 넘치면 stepRatio 로 단계 축소 → 하한(minFontPx / base×minFontScale)에서 멈춤.
 *  - 하한에서도 넘치면 scaleX = available / width (≥ minScaleX).
 *  - minScaleX 로도 안 들어오면 overflow=true (말줄임 필요).
 */
export function computeTextFit(
  naturalWidth: number,
  availableWidth: number,
  baseFontPx: number,
  opts?: FitTextOptions,
): FitTextResult {
  const o = withDefaults(opts);
  const base = baseFontPx > 0 ? baseFontPx : 16;
  if (!(availableWidth > 0) || !(naturalWidth > 0)) {
    return { fontPx: round1(base), scaleX: 1, overflow: false };
  }
  if (naturalWidth <= availableWidth + 0.5) {
    return { fontPx: round1(base), scaleX: 1, overflow: false };
  }
  const floorPx = Math.max(o.minFontPx, base * o.minFontScale);
  const step = clamp(o.stepRatio, 0.5, 0.99);
  let px = base;
  while (px > floorPx + 0.01) {
    const next = Math.max(floorPx, px * step);
    if (next >= px - 0.01) break;
    px = next;
    if (naturalWidth * (px / base) <= availableWidth + 0.5) break;
  }
  const widthAt = naturalWidth * (px / base);
  if (widthAt <= availableWidth + 0.5) {
    return { fontPx: round1(px), scaleX: 1, overflow: false };
  }
  let scaleX = availableWidth / widthAt;
  let overflow = false;
  if (scaleX < o.minScaleX) {
    scaleX = o.minScaleX;
    overflow = true;
  }
  return { fontPx: round1(px), scaleX: round3(clamp(scaleX, 0.1, 1)), overflow };
}

/**
 * 캔버스 텍스트용 — measureAt(px) 가 그 글자 크기에서의 텍스트 폭을 재는 함수.
 * fitText() 와 같은 규칙(축소 → 장평 → 한계)으로 계산만 한다.
 */
export function fitCanvasText(
  text: string,
  maxWidth: number,
  baseFontPx: number,
  measureAt: (px: number) => number,
  opts?: FitTextOptions,
): FitTextResult {
  const o = withDefaults(opts);
  const base = baseFontPx > 0 ? baseFontPx : 16;
  const full = measureAt(base);
  if (!(maxWidth > 0) || !(full > 0) || full <= maxWidth + 0.5) {
    return { fontPx: round1(base), scaleX: 1, overflow: false };
  }
  const floorPx = Math.max(o.minFontPx, base * o.minFontScale);
  const step = clamp(o.stepRatio, 0.5, 0.99);
  let px = base;
  let width = full;
  while (px > floorPx + 0.01) {
    const nextPx = Math.max(floorPx, px * step);
    if (nextPx >= px - 0.01) break;
    px = nextPx;
    width = measureAt(px);
    if (width <= maxWidth + 0.5) break;
  }
  if (width <= maxWidth + 0.5) return { fontPx: round1(px), scaleX: 1, overflow: false };
  let scaleX = maxWidth / width;
  let overflow = false;
  if (scaleX < o.minScaleX) {
    scaleX = o.minScaleX;
    overflow = true;
  }
  return { fontPx: round1(px), scaleX: round3(clamp(scaleX, 0.1, 1)), overflow };
}

/** 글자 수 기준 말줄임 — maxWidth(장평 적용 후 폭)에 들어갈 만큼만 남기고 … 를 붙인다. */
export function truncateTextToWidth(
  text: string,
  maxWidth: number,
  measure: (s: string) => number,
): string {
  if (measure(text) <= maxWidth) return text;
  const ellipsis = '…';
  if (measure(ellipsis) > maxWidth) return '';
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (measure(text.slice(0, mid) + ellipsis) <= maxWidth) lo = mid;
    else hi = mid - 1;
  }
  return text.slice(0, lo).trimEnd() + ellipsis;
}

/* ------------------------------------------------------------------ *
 *  캔버스 도우미
 * ------------------------------------------------------------------ */

let measureCtx: CanvasRenderingContext2D | null = null;

function getMeasureCtx(): CanvasRenderingContext2D | null {
  if (measureCtx) return measureCtx;
  if (typeof document === 'undefined') return null;
  try {
    const c = document.createElement('canvas');
    c.width = 8; c.height = 8;
    measureCtx = c.getContext('2d');
  } catch (_) {
    measureCtx = null;
  }
  return measureCtx;
}

export interface DrawFittedOptions extends FitTextOptions {
  /** 픽셀 크기 → ctx.font 문자열. 기본은 sans-serif */
  fontFor?: (px: number) => string;
  /** ctx.fillStyle 을 바꾸지 않고 그대로 쓴다 */
  ctx: CanvasRenderingContext2D;
}

/**
 * 캔버스에 한 줄 텍스트를 맞춰 그린다.
 *  - maxWidth 안에 들어오게 글자 크기·가로 장평을 조정하고
 *  - 한계에도 넘치면 말줄임으로 자른다.
 * 반환값은 실제로 적용한 계산 결과.
 */
export function drawFittedText(
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  baseFontPx: number,
  opts: DrawFittedOptions,
): FitTextResult {
  const { ctx, fontFor } = opts;
  const buildFont = fontFor ?? ((px: number) => `${px}px sans-serif`);
  // fitCanvasText 의 measureAt(px) 는 같은 문자열의 폭만 잰다.
  const fit = fitCanvasText(text, maxWidth, baseFontPx, (px) => {
    ctx.font = buildFont(px);
    return ctx.measureText(text).width;
  }, opts);
  let drawText = text;
  if (fit.overflow) {
    drawText = truncateTextToWidth(text, maxWidth / fit.scaleX, (s) => {
      ctx.font = buildFont(fit.fontPx);
      return ctx.measureText(s).width;
    });
  }
  ctx.font = buildFont(fit.fontPx);
  ctx.save();
  ctx.translate(x, y);
  if (fit.scaleX !== 1) ctx.scale(fit.scaleX, 1);
  ctx.fillText(drawText, 0, 0);
  ctx.restore();
  return fit;
}

/* ------------------------------------------------------------------ *
 *  HTML 요소 도우미
 * ------------------------------------------------------------------ */

function isDom(): boolean {
  return typeof window !== 'undefined' && typeof document !== 'undefined';
}

function measureElementText(el: HTMLElement, fontPx: number, fontFamily: string, weight: string, style: string, letterSpacing: number): number {
  const ctx = getMeasureCtx();
  const text = (el.textContent ?? '').trim();
  if (!ctx) {
    // 캔버스가 없는 환경 — scrollWidth 근사
    return el.scrollWidth;
  }
  ctx.font = `${style} ${weight} ${fontPx}px ${fontFamily}`;
  const w = ctx.measureText(text).width;
  return w + Math.max(0, text.length - 1) * letterSpacing;
}

/**
 * HTML 요소 하나를 폭에 맞춘다. `data-autofit` 요소에 자동으로 걸리고,
 * 직접 부를 수도 있다(동적으로 textContent 를 바꾼 뒤).
 * 기준 글자 크기는 처음 만난 시점의 computed font-size 를 dataset.fitBase 에 보관한다.
 */
export function fitText(el: HTMLElement, opts?: FitTextOptions): FitTextResult | null {
  if (!isDom()) return null;
  const cs = window.getComputedStyle(el);
  const currentPx = parseFloat(el.style.fontSize) || parseFloat(cs.fontSize) || 14;
  if (!el.dataset.fitBase) el.dataset.fitBase = String(parseFloat(cs.fontSize) || currentPx);
  const basePx = parseFloat(el.dataset.fitBase) || currentPx;
  const padX = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
  const borderX = (parseFloat(cs.borderLeftWidth) || 0) + (parseFloat(cs.borderRightWidth) || 0);
  const avail = el.clientWidth - padX - borderX;
  if (!(avail > 0)) return null;
  const ls = parseFloat(cs.letterSpacing) || 0;
  const natural = measureElementText(el, basePx, cs.fontFamily, cs.fontWeight, cs.fontStyle, ls);
  const fit = computeTextFit(natural, avail, basePx, opts);
  const nextFont = `${fit.fontPx}px`;
  if (el.style.fontSize !== nextFont) el.style.fontSize = nextFont;
  const nextTransform = fit.scaleX < 0.999 ? `scaleX(${fit.scaleX})` : '';
  if (el.style.transform !== nextTransform) el.style.transform = nextTransform;
  el.classList.toggle('is-fit-truncated', fit.overflow);
  return fit;
}

let resizeObserver: ResizeObserver | null = null;
let textObserver: MutationObserver | null = null;
const observed = new WeakSet<HTMLElement>();
let fitRaf = 0;
const queued = new Set<HTMLElement>();

function scheduleFit(el: HTMLElement): void {
  queued.add(el);
  if (fitRaf) return;
  fitRaf = window.requestAnimationFrame(() => {
    fitRaf = 0;
    const list = Array.from(queued);
    queued.clear();
    for (const item of list) {
      if (item.isConnected) fitText(item);
    }
  });
}

function ensureObserver(): ResizeObserver | null {
  if (!isDom()) return null;
  if (resizeObserver) return resizeObserver;
  if (typeof ResizeObserver === 'undefined') return null;
  resizeObserver = new ResizeObserver((entries) => {
    for (const entry of entries) {
      const el = entry.target as HTMLElement;
      scheduleFit(el);
    }
  });
  return resizeObserver;
}

function ensureTextObserver(): MutationObserver | null {
  if (!isDom() || typeof MutationObserver === 'undefined') return null;
  if (textObserver) return textObserver;
  textObserver = new MutationObserver((records) => {
    for (const record of records) {
      const target = record.target as HTMLElement;
      const el = target.closest?.('[data-autofit]') as HTMLElement | null;
      if (el) scheduleFit(el);
    }
  });
  return textObserver;
}

/**
 * root 안의 `[data-autofit]` 요소를 찾아 ResizeObserver 에 걸고 한 번 맞춘다.
 * 모달이 숨김 상태(폭 0)였다가 열리면 크기가 바뀌며 자동으로 다시 맞춰지고,
 * 요소 안 글자가 바뀌면(characterData) 다시 맞춘다.
 */
export function refreshAutoFit(root: ParentNode = document): void {
  if (!isDom()) return;
  const observer = ensureObserver();
  const texts = ensureTextObserver();
  const els = root.querySelectorAll<HTMLElement>('[data-autofit]');
  els.forEach((el) => {
    if (observer && !observed.has(el)) {
      observed.add(el);
      observer.observe(el);
      texts?.observe(el, { childList: true, characterData: true, subtree: true });
    }
    fitText(el);
  });
}

/** 글꼴 로딩이 끝나면 다시 맞춘다 — 폰트 폴백 글리프 폭이 달라질 수 있다. */
export function initAutoFit(): void {
  if (!isDom()) return;
  const run = (): void => refreshAutoFit(document);
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', run, { once: true });
  } else {
    run();
  }
  const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
  if (fonts && fonts.ready) void fonts.ready.then(run);
  // 숨겨진 탭에서 돌아왔을 때(폭이 바뀌었을 수 있음) 한 번 더
  window.addEventListener('resize', run);
}
