/**
 * [MODULE: src/platform/iap.ts]
 * 앱인토스(토스 미니앱) 인앱결제 SDK 안전 래퍼 — E15 / PR F.
 *
 *  공식 문서(2026-12-26 확인, @apps-in-toss/web-framework `IAP` 네임스페이스):
 *    · `IAP.getProductItemList()` → `Promise<{ products: [{ sku, displayName, displayAmount, iconUrl, description }] } | undefined>`
 *    · `IAP.createOneTimePurchaseOrder({ options: { sku, processProductGrant }, onEvent, onError })` → cleanup `() => void`
 *        — `processProductGrant({ orderId })` 가 `true`(또는 `Promise<true>`)를 돌려줘야 지급 완료로 처리된다.
 *          30초 안에 true 가 아니면 「환불을 신청해주세요」 페이지가 뜰 수 있다.
 *        — `onEvent({ type: 'success', data: { orderId, ... } })` · `onError(error)`.
 *    · `IAP.getPendingOrders()` → `Promise<{ orders: [{ orderId, sku, paymentCompletedDate }] } | undefined>`
 *    · `IAP.completeProductGrant({ orderId })` → `Promise<boolean | undefined>`
 *    · `IAP.getCompletedOrRefundedOrders({ key })` → `Promise<{ hasNext, nextKey, orders: [{ orderId, sku, status: 'COMPLETED'|'REFUNDED', date }] } | undefined>`
 *        — 한 페이지 최대 50건, `hasNext`/`nextKey` 페이지네이션.
 *
 *  ── 안전 기본값(disabled) — VITE_TOSS_IAP_LIVE=true 일 때만 라이브 브리지 호출 ──
 *    · 빌드 플래그가 없으면 **아무 SDK 도 부르지 않는다**(isIapSupported() = false). 웹·PC 빌드와 지금의
 *      GitHub Pages 가 이 상태다 — 상점 버튼은 숨겨지고 결제 버튼도 없다.
 *    · 라이브 플래그가 true 이고 브리지(앱인토스 연결 시 main.ts 에서 `setTossIapBridge({ IAP })`,
 *      또는 전역 `window.__TPO_TOSS_IAP__`)가 있을 때만 실제 IAP 함수를 호출한다.
 *    · 테스트·로컬 스모크: `setIapLiveForTests(true)` + `setTossIapBridge(모의 브리지)` 로 같은 흐름을 검증한다.
 *    · 실제 SKU ID·가격·상품명은 콘솔 등록값을 `getProductItemList` 응답으로만 쓴다(코드에 하드코딩하지 않는다).
 *
 *  이 모듈은 「SDK 호출 + 응답 정리」까지만 맡는다. 지급 확정(flush 후 확정)·주문 원장·환불 회수·미결 복구
 *  흐름은 `src/game/ShopController.ts` 와 `src/save/SaveManager.ts` 가 정한다. 단위 테스트: tests/iap.test.ts.
 */

/* ───────────────────────── 타입 (공식 SDK 부분집합) ───────────────────────── */

export interface IapErrorInfo {
  code: string;
  message: string;
}

export interface IapProductItem {
  sku: string;
  displayName: string;
  /** 통화 단위가 포함된 가격 문자열(예: "1,000원") — 화면에는 이 값을 그대로 쓴다 */
  displayAmount: string;
  iconUrl?: string;
  description?: string;
}

export interface IapPendingOrder {
  orderId: string;
  sku: string;
  paymentCompletedDate?: string;
}

export interface IapCompletedOrRefundedOrder {
  orderId: string;
  sku: string;
  status: 'COMPLETED' | 'REFUNDED' | string;
  date?: string;
}

export interface IapCompletedOrRefundedResult {
  hasNext?: boolean;
  nextKey?: string | null;
  orders?: IapCompletedOrRefundedOrder[];
}

export interface IapPurchaseSuccessData {
  orderId: string;
  displayName?: string;
  displayAmount?: string;
  amount?: number;
  currency?: string;
  fraction?: number;
  miniAppIconUrl?: string | null;
}

export interface IapPurchaseEvent {
  type: string;
  data?: IapPurchaseSuccessData;
}

export interface IapCreateOrderParams {
  options: {
    sku: string;
    processProductGrant: (params: { orderId: string }) => boolean | Promise<boolean>;
  };
  onEvent: (event: IapPurchaseEvent) => void | Promise<void>;
  onError: (error: unknown) => void | Promise<void>;
}

interface IapSupportedFn {
  isSupported?: () => boolean;
}

/** 앱인토스 SDK `IAP` 네임스페이스 (이 래퍼가 쓰는 함수만) */
export interface TossIapSdk {
  getProductItemList?: (() => Promise<{ products?: IapProductItem[] } | undefined>) & IapSupportedFn;
  createOneTimePurchaseOrder?: ((params: IapCreateOrderParams) => (() => void) | void) & IapSupportedFn;
  getPendingOrders?: (() => Promise<{ orders?: IapPendingOrder[] } | undefined>) & IapSupportedFn;
  completeProductGrant?: ((params: { orderId: string }) => Promise<boolean | undefined>) & IapSupportedFn;
  getCompletedOrRefundedOrders?: ((params?: { key?: string | null }) => Promise<IapCompletedOrRefundedResult | undefined>) & IapSupportedFn;
}

/** main.ts · 테스트가 넘기는 앱인토스 IAP SDK 브리지 (SDK 모듈의 `IAP` 를 그대로 넘긴다) */
export interface TossIapBridge {
  IAP?: TossIapSdk | null;
}

declare global {
  interface Window {
    /** 앱인토스 IAP 브리지 주입구 — main.ts(setTossIapBridge) 또는 로컬 스모크(모의 브리지)가 채운다 */
    __TPO_TOSS_IAP__?: TossIapBridge;
  }
}

/* ───────────────────────── 상수 ───────────────────────── */

/** 결제·지급 처리 제한 시간(ms) — SDK 지급 콜백은 30초 안에 true 를 돌려줘야 한다(iap-product-plan §1) */
export const IAP_GRANT_TIMEOUT_MS = 20_000;
/** getCompletedOrRefundedOrders 페이지 최대 조회 수(한 페이지 50건 · 무한 루프 방지) */
export const IAP_MAX_ORDER_PAGES = 20;

/** 앱인토스 IAP 오류 코드(문서 확인값) — 화면 안내 분기에 쓴다 */
export const IAP_ERROR_USER_CANCELED = 'USER_CANCELED';
export const IAP_ERROR_ITEM_ALREADY_OWNED = 'ITEM_ALREADY_OWNED';
export const IAP_ERROR_KOREAN_ACCOUNT_ONLY = 'KOREAN_ACCOUNT_ONLY';
export const IAP_ERROR_UNSUPPORTED_APP_VERSION = 'UNSUPPORTED_APP_VERSION';
export const IAP_ERROR_NETWORK = 'NETWORK_ERROR';
export const IAP_ERROR_PAYMENT_PENDING = 'PAYMENT_PENDING';

/** 운영 브리지로 전환하는 빌드 플래그·환경 변수 이름 */
export const IAP_ENV_KEYS = Object.freeze({
  /** 'true' 일 때만 라이브 IAP 브리지를 호출한다 — 기본(없음)은 disabled(웹·PC 안전 모드) */
  liveFlag: 'VITE_TOSS_IAP_LIVE',
});

export type TossIapEnv = Readonly<Record<string, string | undefined>>;

/** Vite `import.meta.env` — Node 단위 테스트 번들에는 없어서 빈 객체로 폴백한다 */
function readBuildEnv(): TossIapEnv {
  try {
    const env = import.meta.env as unknown as TossIapEnv | undefined;
    return env ?? {};
  } catch (_) {
    return {};
  }
}

/** 빌드 환경 값으로 라이브 전환 여부를 정한다(순수 함수) — 'true' 가 아니면 항상 false */
export function resolveIapLive(env: TossIapEnv): boolean {
  const raw = env[IAP_ENV_KEYS.liveFlag];
  return typeof raw === 'string' && raw.trim() === 'true';
}

let cachedLive: boolean | null = null;
let liveOverrideForTests: boolean | null = null;

/** 현재 빌드가 라이브 IAP 모드인가 — 기본은 false(disabled 안전 모드) */
export function isIapLive(): boolean {
  if (liveOverrideForTests !== null) return liveOverrideForTests;
  if (cachedLive === null) cachedLive = resolveIapLive(readBuildEnv());
  return cachedLive;
}

/** 테스트 전용 — 라이브 플래그 강제(true/false) · null 이면 빌드 환경값으로 복귀 */
export function setIapLiveForTests(live: boolean | null): void {
  liveOverrideForTests = live;
  cachedLive = null;
}

/* ───────────────────────── 브리지 주입 ───────────────────────── */

let injectedBridge: TossIapBridge | null = null;

/** 앱인토스 IAP SDK 브리지 설정. null 이면 해제(disabled). */
export function setTossIapBridge(bridge: TossIapBridge | null): void {
  injectedBridge = bridge;
}

/** 주입된 브리지 → 없으면 브라우저 전역 주입구(스모크·테스트용) → 없으면 null */
export function getTossIapBridge(): TossIapBridge | null {
  if (injectedBridge) return injectedBridge;
  if (typeof window !== 'undefined' && window && window.__TPO_TOSS_IAP__) return window.__TPO_TOSS_IAP__;
  return null;
}

function getIapSdk(): TossIapSdk | null {
  return getTossIapBridge()?.IAP ?? null;
}

function fnSupported(fn: unknown): boolean {
  if (typeof fn !== 'function') return false;
  const f = fn as IapSupportedFn;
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

/**
 * 인앱결제를 쓸 수 있는 환경인지 — 라이브 플래그 + 브리지 + 상품 목록·결제 함수 지원.
 * false 면 상점 버튼을 아예 숨기고 결제 버튼도 만들지 않는다(iap-product-plan §5.2).
 */
export function isIapSupported(): boolean {
  if (!isIapLive()) return false;
  const sdk = getIapSdk();
  if (!sdk) return false;
  return fnSupported(sdk.getProductItemList) && fnSupported(sdk.createOneTimePurchaseOrder);
}

/* ───────────────────────── 오류 정리 ───────────────────────── */

/** SDK 오류(unknown)에서 코드·메시지를 안전하게 뽑는다. 형식이 어떻든 예외를 던지지 않는다. */
export function extractIapError(err: unknown): IapErrorInfo {
  let code = '';
  let message = '';
  const pickCode = (v: unknown): string => {
    if (typeof v === 'string' && v.trim().length > 0) return v.trim();
    if (typeof v === 'number' && Number.isFinite(v)) return String(Math.trunc(v));
    return '';
  };
  if (typeof err === 'string') {
    // 오류 코드 문자열만 온 경우(예: 'USER_CANCELED')는 코드로, 그 밖은 메시지로
    if (/^[A-Z][A-Z0-9_]{2,}$/.test(err.trim())) code = err.trim();
    else message = err;
  } else if (err && typeof err === 'object') {
    const e = err as Record<string, unknown>;
    const nested = ['error', 'data', 'detail', 'cause']
      .map((k) => (e[k] && typeof e[k] === 'object' ? e[k] as Record<string, unknown> : null))
      .filter((v): v is Record<string, unknown> => v !== null);
    for (const c of [e.code, e.errorCode, e.name, ...nested.flatMap((n) => [n.code, n.errorCode])]) {
      const picked = pickCode(c);
      if (picked) { code = picked; break; }
    }
    for (const m of [e.message, ...nested.map((n) => n.message)]) {
      if (typeof m === 'string' && m.length > 0) { message = m; break; }
    }
    if (!message) {
      try {
        message = JSON.stringify(err).slice(0, 200);
      } catch (_) {
        message = '';
      }
    }
  }
  return { code, message };
}

/* ───────────────────────── API 래퍼 ───────────────────────── */

export interface IapFetchResult<T> {
  /** 이 환경에서 IAP 를 쓸 수 있는지(라이브 + 브리지) */
  supported: boolean;
  data: T;
  error: IapErrorInfo | null;
  /** getCompletedOrRefundedOrders 전용 — 페이지 상한(IAP_MAX_ORDER_PAGES)에 닿아 뒤 주문이 잘렸는지 */
  truncated?: boolean;
}

function normalizeProduct(raw: unknown): IapProductItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const sku = typeof r.sku === 'string' ? r.sku.trim() : (typeof r.productId === 'string' ? r.productId.trim() : '');
  if (!sku) return null;
  const displayName = typeof r.displayName === 'string' ? r.displayName : '';
  const displayAmount = typeof r.displayAmount === 'string' ? r.displayAmount : '';
  const item: IapProductItem = { sku, displayName, displayAmount };
  if (typeof r.iconUrl === 'string') item.iconUrl = r.iconUrl;
  if (typeof r.description === 'string') item.description = r.description;
  return item;
}

/** 상품 목록 조회 — 콘솔에 등록된 상품/가격은 이 응답으로만 받는다(하드코딩 금지) */
export async function fetchProductItems(): Promise<IapFetchResult<IapProductItem[]>> {
  if (!isIapSupported()) return { supported: false, data: [], error: null };
  const sdk = getIapSdk()!;
  try {
    const res = await sdk.getProductItemList!();
    const list = res && Array.isArray(res.products) ? res.products : [];
    const products: IapProductItem[] = [];
    const seen = new Set<string>();
    for (const raw of list) {
      const item = normalizeProduct(raw);
      if (!item || seen.has(item.sku)) continue;
      seen.add(item.sku);
      products.push(item);
    }
    return { supported: true, data: products, error: null };
  } catch (err) {
    return { supported: true, data: [], error: extractIapError(err) };
  }
}

export interface IapPurchaseRequest {
  sku: string;
  processProductGrant: (params: { orderId: string }) => boolean | Promise<boolean>;
  onEvent?: (event: IapPurchaseEvent) => void | Promise<void>;
  onError?: (error: unknown) => void | Promise<void>;
}

export interface IapPurchaseHandle {
  /** 결제 흐름 종료 — 반드시 호출해 SDK 리소스를 해제한다 */
  cleanup: () => void;
}

let activePurchaseCleanup: (() => void) | null = null;

/** 결제 흐름이 진행 중인지 — 버튼 잠금·중복 결제 방지 */
export function isIapPurchasing(): boolean {
  return activePurchaseCleanup !== null;
}

/**
 * 일회성 결제 요청 — 지원하지 않거나 이미 진행 중이면 null.
 * 반환된 핸들의 cleanup() 을 결제 흐름이 끝나면(onEvent·onError 뒤) 반드시 불러야 한다.
 */
export function createOrderPurchase(request: IapPurchaseRequest): IapPurchaseHandle | null {
  if (!isIapSupported()) return null;
  if (activePurchaseCleanup !== null) return null;
  const sdk = getIapSdk()!;
  let cleaned = false;
  let sdkCleanup: (() => void) | null = null;
  const cleanup = (): void => {
    if (cleaned) return;
    cleaned = true;
    try { sdkCleanup?.(); } catch (_) { /* 해제 실패 무시 */ }
    sdkCleanup = null;
    if (activePurchaseCleanup === cleanup) activePurchaseCleanup = null;
  };
  activePurchaseCleanup = cleanup;
  try {
    const unsub = sdk.createOneTimePurchaseOrder!({
      options: { sku: request.sku, processProductGrant: request.processProductGrant },
      onEvent: (event) => {
        try { void request.onEvent?.(event); } catch (_) { /* 콜백 오류 무시 */ }
      },
      onError: (error) => {
        try { void request.onError?.(error); } catch (_) { /* 콜백 오류 무시 */ }
      },
    });
    if (typeof unsub === 'function') sdkCleanup = unsub;
    if (cleaned) { try { unsub?.(); } catch (_) { /* 무시 */ } }
  } catch (err) {
    // 동기 예외(UNSUPPORTED_APP_VERSION 등) — onError 로 넘기고 정리
    try { void request.onError?.(err); } catch (_) { /* 무시 */ }
    cleanup();
  }
  return { cleanup };
}

function sanitizePendingOrders(raw: unknown): IapPendingOrder[] {
  if (!Array.isArray(raw)) return [];
  const out: IapPendingOrder[] = [];
  const seen = new Set<string>();
  for (const o of raw) {
    if (!o || typeof o !== 'object') continue;
    const r = o as Record<string, unknown>;
    const orderId = typeof r.orderId === 'string' ? r.orderId.trim() : '';
    const sku = typeof r.sku === 'string' ? r.sku.trim() : '';
    if (!orderId || !sku || seen.has(orderId)) continue;
    seen.add(orderId);
    const item: IapPendingOrder = { orderId, sku };
    if (typeof r.paymentCompletedDate === 'string') item.paymentCompletedDate = r.paymentCompletedDate;
    out.push(item);
  }
  return out;
}

/** 미결 주문 조회 — getPendingOrders 미지원 버전이면 빈 목록(에러 아님) */
export async function fetchPendingOrders(): Promise<IapFetchResult<IapPendingOrder[]>> {
  if (!isIapSupported()) return { supported: false, data: [], error: null };
  const sdk = getIapSdk()!;
  if (typeof sdk.getPendingOrders !== 'function' || !fnSupported(sdk.getPendingOrders)) {
    return { supported: true, data: [], error: null };
  }
  try {
    const res = await sdk.getPendingOrders();
    return { supported: true, data: res ? sanitizePendingOrders(res.orders) : [], error: null };
  } catch (err) {
    return { supported: true, data: [], error: extractIapError(err) };
  }
}

/** 미결 주문의 지급 완료 처리 — true 일 때만 토스에 지급 완료로 기록된다 */
export async function completeProductGrant(orderId: string): Promise<boolean> {
  const id = typeof orderId === 'string' ? orderId.trim() : '';
  if (!id || !isIapSupported()) return false;
  const sdk = getIapSdk()!;
  if (typeof sdk.completeProductGrant !== 'function' || !fnSupported(sdk.completeProductGrant)) return false;
  try {
    const ok = await sdk.completeProductGrant({ orderId: id });
    return ok === true;
  } catch (_) {
    return false;
  }
}

function sanitizeCompletedOrRefundedOrders(raw: unknown): IapCompletedOrRefundedOrder[] {
  if (!Array.isArray(raw)) return [];
  const out: IapCompletedOrRefundedOrder[] = [];
  for (const o of raw) {
    if (!o || typeof o !== 'object') continue;
    const r = o as Record<string, unknown>;
    const orderId = typeof r.orderId === 'string' ? r.orderId.trim() : '';
    const sku = typeof r.sku === 'string' ? r.sku.trim() : '';
    const status = typeof r.status === 'string' ? r.status.trim().toUpperCase() : '';
    if (!orderId || !sku || !status) continue;
    const item: IapCompletedOrRefundedOrder = { orderId, sku, status };
    if (typeof r.date === 'string') item.date = r.date;
    out.push(item);
  }
  return out;
}

/**
 * 완료·환불 주문 전체 조회(페이지네이션 포함) — 기기 변경·재설치 복원과 구매 우표 원장 대조의 근거.
 *  · 같은 orderId 가 여러 번 오면 환불(REFUNDED)을 우선한다.
 *  · getCompletedOrRefundedOrders 미지원 버전이면 빈 목록(에러 아님).
 *  · 페이지 상한(IAP_MAX_ORDER_PAGES = 20페이지 · 최대 1,000건)에 닿아 뒤 주문이 잘리면
 *    `truncated: true` 로 돌려주고 console.warn 으로 경고한다(조용한 절단 금지 — PR #177 사후 판정 Minor ①).
 */
export async function fetchCompletedOrRefundedOrders(): Promise<IapFetchResult<IapCompletedOrRefundedOrder[]>> {
  if (!isIapSupported()) return { supported: false, data: [], error: null, truncated: false };
  const sdk = getIapSdk()!;
  const fetchPage = sdk.getCompletedOrRefundedOrders;
  if (typeof fetchPage !== 'function' || !fnSupported(fetchPage)) {
    return { supported: true, data: [], error: null, truncated: false };
  }
  const byId = new Map<string, IapCompletedOrRefundedOrder>();
  let key: string | null = null;
  let truncated = false;
  try {
    for (let page = 0; page < IAP_MAX_ORDER_PAGES; page++) {
      const res: IapCompletedOrRefundedResult | undefined = await fetchPage(key ? { key } : undefined);
      if (!res) break; // undefined — 미지원 버전
      for (const order of sanitizeCompletedOrRefundedOrders(res.orders)) {
        const prev = byId.get(order.orderId);
        if (!prev || (prev.status !== 'REFUNDED' && order.status === 'REFUNDED')) byId.set(order.orderId, order);
      }
      if (!res.hasNext || !res.nextKey) break;
      key = res.nextKey;
      // 마지막 허용 페이지에서도 다음 페이지가 남아 있으면 잘린 것이다
      if (page === IAP_MAX_ORDER_PAGES - 1) truncated = true;
    }
    if (truncated) {
      console.warn(
        `[iap] getCompletedOrRefundedOrders 페이지 상한(${IAP_MAX_ORDER_PAGES}페이지) 도달 — 주문 ${byId.size}건까지만 읽고 이후 페이지는 대조에서 제외했습니다(truncated)`,
      );
    }
    return { supported: true, data: [...byId.values()], error: null, truncated };
  } catch (err) {
    return { supported: true, data: [...byId.values()], error: extractIapError(err), truncated };
  }
}

/** 테스트 전용 — 진행 중 결제 정리 + 브리지·라이브 강제값 제거 */
export function resetIapForTests(): void {
  try { activePurchaseCleanup?.(); } catch (_) { /* 무시 */ }
  activePurchaseCleanup = null;
  injectedBridge = null;
  liveOverrideForTests = null;
  cachedLive = null;
}
