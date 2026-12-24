/**
 * [MODULE: src/platform/ads.ts]
 * 앱인토스(토스 미니앱) 인앱 광고 SDK 안전 래퍼 — E10.
 *
 *  공식 문서(2026-12-24 확인, @apps-in-toss/web-framework 3.x `Ads` 네임스페이스):
 *    · 전체 화면 광고(전면·보상형 공용): `Ads.loadFullScreenAd({ options: { adGroupId }, onEvent, onError })`
 *        → onEvent({ type: 'loaded' }) 뒤에만 표시할 수 있다. 반환값은 구독 해제 함수.
 *      `Ads.showFullScreenAd({ options: { adGroupId: 同一 }, onEvent, onError })`
 *        → requested · show · impression · clicked · dismissed · failedToShow · userEarnedReward.
 *        한 번 표시한 광고는 다시 표시할 수 없다(load → show → 다음 load).
 *        **리워드는 userEarnedReward 이벤트를 받았을 때만 지급한다** — dismissed 만으로 지급 금지.
 *    · 배너: `Ads.initializeBanner({ callbacks })` 1회 → `Ads.attachBanner(adGroupId, target, { theme, tone, variant, callbacks })`
 *        → 반환값 `{ destroy() }` 또는 `Ads.destroyBanner(slotId)` · `Ads.destroyAllBanners()`.
 *        (문구형 기본 높이 88px · 컨테이너 width 100% · 콘텐츠 너비 240px 미만이면 미노출)
 *    · `isSupported()` 가드 — 토스앱 버전(전체 화면 5.227.0+ / 배너 5.241.0+)이 낮으면 미지원.
 *
 *  SDK 설치(@apps-in-toss/web-framework)는 콘솔 appName 확정 전까지 보류(PR A~E 동일).
 *  그래서 PR C(`src/platform/screen.ts`)와 같은 방식으로 브리지를 주입받는다:
 *    · 앱인토스 연결 시 main.ts 에서 `setTossAdsBridge({ Ads })` 한 줄.
 *    · 테스트·로컬 스모크: 전역 `window.__TPO_TOSS_ADS__` 에 같은 모양의 모의 브리지 주입.
 *    · 웹(GitHub Pages · 로컬)에는 브리지가 없어 **에러 없는 no-op 폴백**(로드 false · 표시 unsupported ·
 *      배너 false). 광고 UI 는 호출측(AdController)이 isSupported 로 숨긴다.
 *
 *  이 모듈은 「SDK 호출 + 이벤트를 결과로 정리」까지만 맡는다. 노출 빈도·보상 정책·쿨다운은
 *  `src/game/AdController.ts` 가 정한다. 단위 테스트: tests/ads.test.ts.
 */
import { getAdIds } from './adIds';

/* ───────────────────────── 타입 (공식 SDK 3.x 부분집합) ───────────────────────── */

export interface AdErrorInfo {
  /** SDK 오류 코드 — 1003 재고 부족(no fill) · 1005 제한된 지면(restricted placement) */
  code: number;
  message: string;
  domain?: string;
}

export interface AdRewardInfo {
  unitType: string;
  unitAmount: number;
}

export interface AdLoadEvent {
  type: 'loaded';
}

export type AdShowEvent =
  | { type: 'requested' | 'show' | 'impression' | 'clicked' | 'dismissed' | 'failedToShow' }
  | { type: 'userEarnedReward'; data?: { unitType?: string; unitAmount?: number } }
  | { type: string; data?: { unitType?: string; unitAmount?: number } };

export interface AdLoadParams {
  options: { adGroupId: string };
  onEvent: (event: AdLoadEvent) => void;
  onError: (error: unknown) => void;
}

export interface AdShowParams {
  options: { adGroupId: string };
  onEvent: (event: AdShowEvent) => void;
  onError: (error: unknown) => void;
}

export interface AdInitializeBannerParams {
  callbacks?: {
    onInitialized?: () => void;
    onInitializationFailed?: (error: unknown) => void;
  };
}

export interface AdBannerErrorPayload {
  error?: unknown;
}

export interface AdBannerCallbacks {
  onAdRendered?: (payload: unknown) => void;
  onAdImpression?: (payload: unknown) => void;
  onAdViewable?: (payload: unknown) => void;
  onAdClicked?: (payload: unknown) => void;
  onNoFill?: (payload: unknown) => void;
  onAdFailedToRender?: (payload: AdBannerErrorPayload | unknown) => void;
}

export interface AdAttachBannerOptions {
  theme?: 'auto' | 'light' | 'dark';
  tone?: 'blackAndWhite' | 'grey';
  variant?: 'card' | 'expanded';
  callbacks?: AdBannerCallbacks;
}

export interface AdAttachBannerResult {
  destroy: () => void;
}

interface AdSupportedFn {
  isSupported?: () => boolean;
}

/** 앱인토스 SDK `Ads` 네임스페이스 (이 래퍼가 쓰는 함수만) */
export interface TossAdsSdk {
  loadFullScreenAd?: ((params: AdLoadParams) => (() => void) | void) & AdSupportedFn;
  showFullScreenAd?: ((params: AdShowParams) => (() => void) | void) & AdSupportedFn;
  initializeBanner?: ((params: AdInitializeBannerParams) => void) & AdSupportedFn;
  attachBanner?: ((adGroupId: string, target: string | HTMLElement, options?: AdAttachBannerOptions) => AdAttachBannerResult) & AdSupportedFn;
  destroyBanner?: ((slotId: string) => void) & AdSupportedFn;
  destroyAllBanners?: (() => void) & AdSupportedFn;
}

/** main.ts · 테스트가 넘기는 앱인토스 광고 SDK 브리지 (SDK 모듈의 `Ads` 를 그대로 넘긴다) */
export interface TossAdsBridge {
  Ads?: TossAdsSdk | null;
}

declare global {
  interface Window {
    /** 앱인토스 광고 브리지 주입구 — main.ts(setTossAdsBridge) 또는 로컬 스모크(모의 브리지)가 채운다 */
    __TPO_TOSS_ADS__?: TossAdsBridge;
  }
}

/* ───────────────────────── 상수 ───────────────────────── */

/** 전체 화면 광고 로드 최대 대기(ms) — SDK 가 응답하지 않아도 버튼이 영원히 잠기지 않게 */
export const AD_LOAD_TIMEOUT_MS = 8000;
/** 재고 부족(no fill) 오류 코드 */
export const AD_ERROR_NO_FILL = 1003;
/** 제한된 지면(restricted placement) 오류 코드 — 광고 버튼을 숨긴다 */
export const AD_ERROR_RESTRICTED_PLACEMENT = 1005;

export type FullScreenAdKind = 'rewarded' | 'interstitial';

export interface AdLoadResult {
  loaded: boolean;
  error: AdErrorInfo | null;
  /** 브리지 없음·isSupported false → false (에러 아님) */
  supported: boolean;
}

export type FullScreenShowStatus = 'rewarded' | 'dismissed' | 'failed' | 'unsupported' | 'not-loaded' | 'busy';

export interface FullScreenShowResult {
  /**
   * rewarded = userEarnedReward 를 실제로 받았다(보상 지급 가능) ·
   * dismissed = 표시 후 닫힘(보상 없음 — 리워드 광고 중도 닫기, 또는 전면 광고 정상 종료) ·
   * failed = failedToShow / onError / 예외 · unsupported/not-loaded/busy = 표시 시도 전 차단.
   */
  status: FullScreenShowStatus;
  /** userEarnedReward 이벤트를 실제로 받았을 때만 true */
  rewardEarned: boolean;
  reward: AdRewardInfo | null;
  error: AdErrorInfo | null;
}

/* ───────────────────────── 브리지 주입 ───────────────────────── */

let injectedBridge: TossAdsBridge | null = null;
let loadTimeoutMs = AD_LOAD_TIMEOUT_MS;

/** 앱인토스 광고 SDK 브리지 설정. null 이면 해제(웹 no-op). */
export function setTossAdsBridge(bridge: TossAdsBridge | null): void {
  injectedBridge = bridge;
}

/** 주입된 브리지 → 없으면 브라우저 전역 주입구(스모크·테스트용) → 없으면 null */
export function getTossAdsBridge(): TossAdsBridge | null {
  if (injectedBridge) return injectedBridge;
  if (typeof window !== 'undefined' && window && window.__TPO_TOSS_ADS__) {
    return window.__TPO_TOSS_ADS__;
  }
  return null;
}

function getAdsSdk(): TossAdsSdk | null {
  const ads = getTossAdsBridge()?.Ads;
  return ads ?? null;
}

function fnSupported(fn: unknown): boolean {
  if (typeof fn !== 'function') return false;
  const f = fn as AdSupportedFn;
  if (typeof f.isSupported === 'function') {
    try {
      return f.isSupported() === true;
    } catch (_) {
      return false;
    }
  }
  // 모의 브리지처럼 isSupported 가 없는 경우 — 함수가 있으면 지원으로 본다
  return true;
}

/** 전체 화면 광고(전면·보상형)를 쓸 수 있는 환경인지 (웹 = false) */
export function isFullScreenAdSupported(): boolean {
  const sdk = getAdsSdk();
  if (!sdk) return false;
  return fnSupported(sdk.loadFullScreenAd) && fnSupported(sdk.showFullScreenAd);
}

/** 배너 광고를 쓸 수 있는 환경인지 (웹 = false) */
export function isBannerAdSupported(): boolean {
  const sdk = getAdsSdk();
  if (!sdk) return false;
  return fnSupported(sdk.initializeBanner) && fnSupported(sdk.attachBanner);
}

/** 광고 SDK 오류(unknown)에서 코드·메시지를 안전하게 뽑는다. 형식이 어떻든 예외를 던지지 않는다. */
export function extractAdError(err: unknown): AdErrorInfo {
  const pickCode = (v: unknown): number | null => {
    if (typeof v === 'number' && Number.isFinite(v)) return Math.trunc(v);
    if (typeof v === 'string' && /^\d+$/.test(v.trim())) return Number(v.trim());
    return null;
  };
  let code = 0;
  let message = '';
  let domain: string | undefined;
  if (typeof err === 'number' && Number.isFinite(err)) {
    code = Math.trunc(err);
  } else if (typeof err === 'string') {
    message = err;
  } else if (err && typeof err === 'object') {
    const e = err as Record<string, unknown>;
    const errObj = e.error && typeof e.error === 'object' ? e.error as Record<string, unknown> : null;
    const dataObj = e.data && typeof e.data === 'object' ? e.data as Record<string, unknown> : null;
    const detailObj = e.detail && typeof e.detail === 'object' ? e.detail as Record<string, unknown> : null;
    for (const c of [e.code, e.errorCode, e.statusCode, errObj?.code, dataObj?.code, detailObj?.code]) {
      const n = pickCode(c);
      if (n !== null) { code = n; break; }
    }
    for (const m of [e.message, errObj?.message, dataObj?.message, detailObj?.message]) {
      if (typeof m === 'string' && m.length > 0) { message = m; break; }
    }
    if (typeof e.domain === 'string') domain = e.domain;
    if (!message) {
      try {
        message = JSON.stringify(err).slice(0, 200);
      } catch (_) {
        message = '';
      }
    }
  }
  return domain ? { code, message, domain } : { code, message };
}

/* ───────────────────────── 전체 화면 광고 상태 ───────────────────────── */

interface FullScreenSlotState {
  loaded: boolean;
  loadPromise: Promise<AdLoadResult> | null;
}

const slotState: Record<FullScreenAdKind, FullScreenSlotState> = {
  rewarded: { loaded: false, loadPromise: null },
  interstitial: { loaded: false, loadPromise: null },
};

let showingKind: FullScreenAdKind | null = null;
let activeShowCleanup: (() => void) | null = null;

interface BannerState {
  initialized: boolean;
  initPromise: Promise<boolean> | null;
  handle: AdAttachBannerResult | null;
}
const bannerState: BannerState = { initialized: false, initPromise: null, handle: null };

export function isRewardedLoaded(): boolean {
  return slotState.rewarded.loaded;
}

export function isInterstitialLoaded(): boolean {
  return slotState.interstitial.loaded;
}

export function isAdShowing(): boolean {
  return showingKind !== null;
}

function loadFullScreen(kind: FullScreenAdKind): Promise<AdLoadResult> {
  const st = slotState[kind];
  if (!isFullScreenAdSupported()) return Promise.resolve({ loaded: false, error: null, supported: false });
  if (st.loaded) return Promise.resolve({ loaded: true, error: null, supported: true });
  if (st.loadPromise) return st.loadPromise;

  const sdk = getAdsSdk()!;
  const adGroupId = getAdIds()[kind];
  let resolveFn!: (r: AdLoadResult) => void;
  const promise = new Promise<AdLoadResult>((resolve) => { resolveFn = resolve; });
  st.loadPromise = promise;

  let done = false;
  let cleanup: (() => void) | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const finish = (res: AdLoadResult): void => {
    if (done) return;
    done = true;
    if (timer !== null) { clearTimeout(timer); timer = null; }
    try {
      if (typeof cleanup === 'function') cleanup();
    } catch (_) { /* 해제 실패 무시 */ }
    st.loaded = res.loaded;
    if (st.loadPromise === promise) st.loadPromise = null;
    resolveFn(res);
  };

  timer = setTimeout(() => {
    finish({ loaded: false, error: { code: 0, message: '광고 로드 시간 초과' }, supported: true });
  }, loadTimeoutMs);

  try {
    const unsub = sdk.loadFullScreenAd!({
      options: { adGroupId },
      onEvent: (event) => {
        if (event && event.type === 'loaded') finish({ loaded: true, error: null, supported: true });
      },
      onError: (error) => {
        finish({ loaded: false, error: extractAdError(error), supported: true });
      },
    });
    if (typeof unsub === 'function') {
      cleanup = unsub;
      if (done) { try { unsub(); } catch (_) { /* 무시 */ } }
    }
  } catch (err) {
    finish({ loaded: false, error: extractAdError(err), supported: true });
  }
  return promise;
}

/** 보상형 광고 미리 로드 — 이미 로드됨·진행 중이면 그 결과를 돌려준다 */
export function loadRewarded(): Promise<AdLoadResult> {
  return loadFullScreen('rewarded');
}

/** 전면 광고 미리 로드 */
export function loadInterstitial(): Promise<AdLoadResult> {
  return loadFullScreen('interstitial');
}

function showFullScreen(kind: FullScreenAdKind): Promise<FullScreenShowResult> {
  const st = slotState[kind];
  const empty = (status: FullScreenShowStatus, error: AdErrorInfo | null = null): FullScreenShowResult =>
    ({ status, rewardEarned: false, reward: null, error });
  if (!isFullScreenAdSupported()) return Promise.resolve(empty('unsupported'));
  if (showingKind !== null) return Promise.resolve(empty('busy'));
  if (!st.loaded) return Promise.resolve(empty('not-loaded'));

  const sdk = getAdsSdk()!;
  const adGroupId = getAdIds()[kind];
  showingKind = kind;
  st.loaded = false; // 한 번 표시한 광고는 다시 표시할 수 없다 — 다음 load 가 필요하다

  return new Promise<FullScreenShowResult>((resolve) => {
    let settled = false;
    let rewardEarned = false;
    let reward: AdRewardInfo | null = null;
    let cleanup: (() => void) | null = null;

    const finish = (terminal: 'dismissed' | 'failed', error: AdErrorInfo | null): void => {
      if (settled) return;
      settled = true;
      try {
        if (typeof cleanup === 'function') cleanup();
      } catch (_) { /* 해제 실패 무시 */ }
      cleanup = null;
      activeShowCleanup = null;
      showingKind = null;
      // 보상을 이미 받은 뒤라면 뒤늦은 오류가 와도 rewarded 로 확정한다
      const status: FullScreenShowStatus = rewardEarned ? 'rewarded' : terminal;
      resolve({ status, rewardEarned, reward, error: rewardEarned ? null : error });
    };

    activeShowCleanup = () => finish('failed', { code: 0, message: '광고 표시 정리' });

    try {
      const unsub = sdk.showFullScreenAd!({
        options: { adGroupId },
        onEvent: (event) => {
          if (!event || typeof event.type !== 'string') return;
          if (event.type === 'userEarnedReward') {
            // 보상형 광고에서만 리워드 이벤트를 인정한다 — 전면 광고는 보상형이 아니다
            if (kind !== 'rewarded') return;
            rewardEarned = true;
            const data = (event as { data?: { unitType?: unknown; unitAmount?: unknown } }).data;
            reward = {
              unitType: data && typeof data.unitType === 'string' ? data.unitType : '',
              unitAmount: data && typeof data.unitAmount === 'number' ? data.unitAmount : 0,
            };
            return;
          }
          if (event.type === 'dismissed') finish('dismissed', null);
          else if (event.type === 'failedToShow') finish('failed', null);
        },
        onError: (error) => finish('failed', extractAdError(error)),
      });
      if (typeof unsub === 'function') {
        cleanup = unsub;
        if (settled) { try { unsub(); } catch (_) { /* 무시 */ } }
      }
    } catch (err) {
      finish('failed', extractAdError(err));
    }
  });
}

/**
 * 보상형 광고 표시 — 표시가 끝(dismissed·failedToShow·onError)나면 결과를 돌려준다.
 * `rewardEarned === true` 는 userEarnedReward 이벤트를 실제로 받았을 때만이다.
 */
export function showRewarded(): Promise<FullScreenShowResult> {
  return showFullScreen('rewarded');
}

/** 전면 광고 표시 — 정상 종료는 status 'dismissed' */
export function showInterstitial(): Promise<FullScreenShowResult> {
  return showFullScreen('interstitial');
}

/* ───────────────────────── 배너 광고 ───────────────────────── */

/** 배너 SDK 초기화 1회 — 이미 초기화됐으면 즉시 true */
export function initializeBanner(): Promise<boolean> {
  if (!isBannerAdSupported()) return Promise.resolve(false);
  if (bannerState.initialized) return Promise.resolve(true);
  if (bannerState.initPromise) return bannerState.initPromise;
  const sdk = getAdsSdk()!;

  let resolveFn!: (ok: boolean) => void;
  const promise = new Promise<boolean>((resolve) => { resolveFn = resolve; });
  bannerState.initPromise = promise;

  let done = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const finish = (ok: boolean): void => {
    if (done) return;
    done = true;
    if (timer !== null) { clearTimeout(timer); timer = null; }
    bannerState.initialized = ok;
    if (bannerState.initPromise === promise) bannerState.initPromise = null;
    resolveFn(ok);
  };
  timer = setTimeout(() => finish(false), loadTimeoutMs);
  try {
    sdk.initializeBanner!({
      callbacks: {
        onInitialized: () => finish(true),
        onInitializationFailed: () => finish(false),
      },
    });
  } catch (_) {
    finish(false);
  }
  return promise;
}

/**
 * 배너를 DOM 요소에 부착한다 — initializeBanner() 성공 뒤에만 동작한다.
 * 반환값은 핸들 획득 여부이며, 실제 렌더 완료는 options.callbacks.onAdRendered 로 온다.
 */
export function attachBanner(target: string | HTMLElement, options: AdAttachBannerOptions = {}): boolean {
  if (!isBannerAdSupported() || !bannerState.initialized) return false;
  if (bannerState.handle) return true; // 같은 요소 재부착은 SDK 가 기존 핸들을 돌려준다 — 중복 부착 방지
  const sdk = getAdsSdk()!;
  try {
    const handle = sdk.attachBanner!(getAdIds().banner, target, options);
    if (!handle || typeof handle.destroy !== 'function') return false;
    bannerState.handle = handle;
    return true;
  } catch (err) {
    console.error('[ads] attachBanner 실패', err);
    return false;
  }
}

/** 부착된 배너 제거(핸들의 destroy) */
export function destroyBanner(): boolean {
  const handle = bannerState.handle;
  bannerState.handle = null;
  if (!handle) return false;
  try {
    handle.destroy();
    return true;
  } catch (_) {
    return false;
  }
}

/** 붙어 있는 모든 배너 제거 — 우리 핸들 + SDK 전체 정리 */
export function destroyAllBanners(): boolean {
  destroyBanner();
  const sdk = getAdsSdk();
  if (!sdk || !fnSupported(sdk.destroyAllBanners)) return false;
  try {
    sdk.destroyAllBanners!();
    return true;
  } catch (_) {
    return false;
  }
}

export function isBannerAttached(): boolean {
  return bannerState.handle !== null;
}

/* ───────────────────────── 정리 ───────────────────────── */

/**
 * 광고 표시 중 구독을 정리하고 붙은 배너를 모두 제거한다(pagehide·앱 종료·테스트 초기화).
 * 브리지 주입은 유지한다. 로드 상태는 초기화한다(다음 화면에서 다시 load).
 */
export function cleanupAds(): void {
  try {
    activeShowCleanup?.();
  } catch (_) { /* 무시 */ }
  activeShowCleanup = null;
  showingKind = null;
  destroyAllBanners();
  bannerState.initialized = false;
  bannerState.initPromise = null;
  slotState.rewarded.loaded = false;
  slotState.rewarded.loadPromise = null;
  slotState.interstitial.loaded = false;
  slotState.interstitial.loadPromise = null;
}

/** 테스트 전용 — 정리 + 브리지 제거 + 로드 타임아웃 기본값 복원 */
export function resetAdsForTests(): void {
  cleanupAds();
  injectedBridge = null;
  loadTimeoutMs = AD_LOAD_TIMEOUT_MS;
}

/** 테스트 전용 — 로드 타임아웃 단축 */
export function setAdLoadTimeoutMsForTests(ms: number): void {
  loadTimeoutMs = ms;
}
