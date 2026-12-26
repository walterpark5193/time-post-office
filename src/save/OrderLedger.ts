/**
 * [MODULE: src/save/OrderLedger.ts]
 * 인앱결제 주문 원장 — `time_post_office_orders_v1` (하크 Major 2·3 · iap-product-plan §5.1 · PR #177 사후 판정 Major ①②).
 *
 *  SaveData(v9) 밖의 별도 키다 — `importCode`(저장 코드 가져오기)가 이 키를 건드리지 않으므로
 *  남의 코드를 가져와도 주문 기록·환불 회수 이력이 섞이지 않는다.
 *
 *  구조 (스키마 v1 — 필드만 추가하고 기존 키 이름은 유지한다 · 구 원장은 sanitize 가 복원)
 *    · processed       : 최근 지급 확정 orderId (최근 200건 — 최근 목록)
 *    · grantedOrders   : 지급 확정한 모든 orderId — 재지급 판정(멱등·reconcile 스킵·환불 차감)용.
 *                        processed 200건 상한 정리와 분리되어 보존된다(안전 상한 ORDERS_MAX_GRANTED).
 *    · permanentOrders : 비소모품(영구 권한: ad_free_pass·starter_pack) 주문 orderId — 상한 정리 예외.
 *                        영구 권한 계산(activeEntitlements)이 상한 밖으로 밀리지 않게 별도 보존한다.
 *    · grantedByOrder  : orderId → 그 주문으로 실제 지급한 기념 우표 수(비소모품은 0) — 환불 차감 근거
 *    · skuByOrder      : orderId → sku — 영구 권한 재계산·환불 차감
 *    · refundedOrders  : 환불 회수(우표 차감·권한 회수)를 처리한 orderId — 한 주문은 한 번만 회수한다.
 *    · lastReconciledAtIso : getCompletedOrRefundedOrders 대조를 마지막으로 돌린 시각(ISO 8601)
 *
 *  orderId 규약 (Major ①): `normalizeOrderId` 하나만 쓴다 — 앞뒤 공백 제거, 1~128자의 공백·제어문자 없는
 *  출력 가능 아스키(0x21~0x7E, 예: `/`·`+`·`=`·`@` 허용), 예약된 객체 키(`__proto__`·`constructor`·`prototype`) 거부.
 *  공식 문서의 orderId 는 uuid v7 이지만 실결제 형식이 확정 전이므로 문자셋을 넓혀 두고,
 *  기록할 수 없는 orderId 는 SaveManager.grantPurchase/revokePurchase 가 **부작용 없이 false** 로 거부한다.
 *
 *  쓰기 규약: 지급·환불 확정은 반드시 `await AppStorage.flush()` 성공 뒤에만 한다(Major 1) —
 *  SaveManager.grantPurchase / revokePurchase 가 이 원장을 SaveData 와 같은 flush 에 태워 확정한다.
 */
import { AppStorage } from './AppStorage';
import { getIapSku } from '../platform/iapCatalog';

/** 주문 원장 저장 키 — AppStorage.APP_STORAGE_KEYS 에 등록되어 있다 */
export const ORDERS_STORAGE_KEY = 'time_post_office_orders_v1';
/** 최근 지급 확정 orderId 보관 상한(최근 200건) — grantedOrders 와 분리된 최근 목록 */
export const ORDERS_MAX_PROCESSED = 200;
/** 지급 확정 전체 orderId 안전 상한 — 비소모품(permanentOrders)은 이 상한에서도 제외한다 */
export const ORDERS_MAX_GRANTED = 5000;
/** 환불 회수 orderId 안전 상한 — 비소모품 주문의 환불 기록은 제외한다 */
export const ORDERS_MAX_REFUNDED = 5000;
/** orderId 길이 상한(문자 수) */
export const ORDERS_MAX_ORDER_ID_LENGTH = 128;

export interface OrderLedger {
  processed: string[];
  grantedOrders: string[];
  permanentOrders: string[];
  grantedByOrder: Record<string, number>;
  skuByOrder: Record<string, string>;
  refundedOrders: string[];
  lastReconciledAtIso: string;
}

export function createDefaultOrderLedger(): OrderLedger {
  return {
    processed: [],
    grantedOrders: [],
    permanentOrders: [],
    grantedByOrder: {},
    skuByOrder: {},
    refundedOrders: [],
    lastReconciledAtIso: '',
  };
}

/** orderId 로 쓸 수 없는 예약된 객체 키 — grantedByOrder·skuByOrder 는 일반 객체라 프로토타입 키를 거부한다 */
const RESERVED_ORDER_IDS: ReadonlySet<string> = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * orderId 정규화 — 앞뒤 공백을 제거하고 1~128자의 공백·제어문자 없는 출력 가능 아스키(0x21~0x7E)만 통과시킨다.
 * 통과하지 못하면 '' — 이 값이 '' 면 지급·회수·기록을 모두 거부한다(조용히 버려지지 않는다).
 */
export function normalizeOrderId(v: unknown): string {
  if (typeof v !== 'string') return '';
  const s = v.trim();
  if (s.length < 1 || s.length > ORDERS_MAX_ORDER_ID_LENGTH) return '';
  if (RESERVED_ORDER_IDS.has(s)) return '';
  return /^[\x21-\x7E]+$/.test(s) ? s : '';
}

function cleanSku(v: unknown): string {
  if (typeof v !== 'string') return '';
  const s = v.trim();
  return /^[A-Za-z0-9_.-]{1,64}$/.test(s) ? s : '';
}

function pushUniqueId(target: string[], v: unknown): void {
  const id = normalizeOrderId(v);
  if (!id || target.includes(id)) return;
  target.push(id);
}

function isPermanentSku(sku: string | undefined | null): boolean {
  const def = getIapSku(sku ?? '');
  return def !== null && def.type === 'NON_CONSUMABLE';
}

/** 저장된 원장 JSON 정제 — 아는 모양만 남기고 중복·비정상 값은 버린다. 구 원장(grantedOrders·permanentOrders 없음)은 복원한다 */
export function sanitizeOrderLedger(raw: unknown): OrderLedger {
  const out = createDefaultOrderLedger();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  const src = raw as Record<string, unknown>;
  if (Array.isArray(src.processed)) {
    for (const v of src.processed) pushUniqueId(out.processed, v);
    if (out.processed.length > ORDERS_MAX_PROCESSED) out.processed = out.processed.slice(-ORDERS_MAX_PROCESSED);
  }
  if (Array.isArray(src.refundedOrders)) {
    for (const v of src.refundedOrders) pushUniqueId(out.refundedOrders, v);
  }
  if (src.grantedByOrder && typeof src.grantedByOrder === 'object' && !Array.isArray(src.grantedByOrder)) {
    for (const [k, v] of Object.entries(src.grantedByOrder as Record<string, unknown>)) {
      const id = normalizeOrderId(k);
      if (!id || typeof v !== 'number' || !Number.isFinite(v)) continue;
      out.grantedByOrder[id] = Math.min(1_000_000, Math.max(0, Math.floor(v)));
    }
  }
  if (src.skuByOrder && typeof src.skuByOrder === 'object' && !Array.isArray(src.skuByOrder)) {
    for (const [k, v] of Object.entries(src.skuByOrder as Record<string, unknown>)) {
      const id = normalizeOrderId(k);
      const sku = cleanSku(v);
      if (!id || !sku) continue;
      out.skuByOrder[id] = sku;
    }
  }
  // grantedOrders — 구 원장(필드 없음)은 지급 확정 기록인 processed ∪ grantedByOrder 키에서 복원한다
  if (Array.isArray(src.grantedOrders)) {
    for (const v of src.grantedOrders) pushUniqueId(out.grantedOrders, v);
  } else {
    for (const id of out.processed) pushUniqueId(out.grantedOrders, id);
    for (const id of Object.keys(out.grantedByOrder)) pushUniqueId(out.grantedOrders, id);
  }
  // permanentOrders — 저장값 + skuByOrder 의 비소모품 주문(지급·환불 기록이 있는 것)은 상한 정리에서 제외한다
  if (Array.isArray(src.permanentOrders)) {
    for (const v of src.permanentOrders) pushUniqueId(out.permanentOrders, v);
  }
  for (const [id, sku] of Object.entries(out.skuByOrder)) {
    if (!isPermanentSku(sku)) continue;
    const known = out.grantedOrders.includes(id) || out.refundedOrders.includes(id) || out.permanentOrders.includes(id)
      || Object.prototype.hasOwnProperty.call(out.grantedByOrder, id);
    if (known) pushUniqueId(out.permanentOrders, id);
  }
  for (const id of out.permanentOrders) {
    // 지급 기록이 있는 영구 주문은 grantedOrders 에도 남긴다(환불만 된 주문은 제외 — 다시 지급하지 않는다)
    if (out.grantedOrders.includes(id)) continue;
    if (Object.prototype.hasOwnProperty.call(out.grantedByOrder, id)) pushUniqueId(out.grantedOrders, id);
  }
  trimGrantedOrders(out);
  trimRefundedOrders(out);
  trimOrderRecords(out);
  if (typeof src.lastReconciledAtIso === 'string') out.lastReconciledAtIso = src.lastReconciledAtIso;
  return out;
}

/** AppStorage 에서 원장을 읽는다 — 없거나 손상이면 빈 원장 */
export function loadOrderLedger(): OrderLedger {
  try {
    const raw = AppStorage.getItem(ORDERS_STORAGE_KEY);
    if (!raw) return createDefaultOrderLedger();
    return sanitizeOrderLedger(JSON.parse(raw));
  } catch (_) {
    return createDefaultOrderLedger();
  }
}

/** 원장을 AppStorage 쓰기 큐에 넣는다(확정은 호출측이 flush() 성공으로 확인한다) */
export function saveOrderLedger(ledger: OrderLedger): boolean {
  try {
    AppStorage.setItem(ORDERS_STORAGE_KEY, JSON.stringify(ledger));
    return true;
  } catch (_) {
    return false;
  }
}

/**원장 깊은 복사 — flush 실패 시 롤백용 스냅샷 */
export function cloneOrderLedger(ledger: OrderLedger): OrderLedger {
  return {
    processed: [...ledger.processed],
    grantedOrders: [...ledger.grantedOrders],
    permanentOrders: [...ledger.permanentOrders],
    grantedByOrder: { ...ledger.grantedByOrder },
    skuByOrder: { ...ledger.skuByOrder },
    refundedOrders: [...ledger.refundedOrders],
    lastReconciledAtIso: ledger.lastReconciledAtIso,
  };
}

/** 원장 내용을 제자리에서 되돌린다(참조 유지 — SaveManager 캐시와 같은 객체) */
export function restoreOrderLedger(target: OrderLedger, snapshot: OrderLedger): void {
  target.processed = [...snapshot.processed];
  target.grantedOrders = [...snapshot.grantedOrders];
  target.permanentOrders = [...snapshot.permanentOrders];
  target.grantedByOrder = { ...snapshot.grantedByOrder };
  target.skuByOrder = { ...snapshot.skuByOrder };
  target.refundedOrders = [...snapshot.refundedOrders];
  target.lastReconciledAtIso = snapshot.lastReconciledAtIso;
}

/**
 * 지급 확정을 원장에 기록한다(메모리) — orderId 를 processed(최근 200건)·grantedOrders(상한과 분리된 전체)에 넣고
 * 지급 우표 수·sku 를 남긴다. 비소모품 주문은 permanentOrders 에도 남겨 상한 정리에서 제외한다.
 * 기록할 수 없는 orderId(정규화 실패)는 아무 것도 바꾸지 않는다 — 호출측(SaveManager)이 먼저 거부한다.
 */
export function recordGrantedOrder(ledger: OrderLedger, orderId: string, sku: string, stampsGranted: number): void {
  const id = normalizeOrderId(orderId);
  if (!id) return;
  if (!ledger.processed.includes(id)) ledger.processed.push(id);
  if (ledger.processed.length > ORDERS_MAX_PROCESSED) {
    ledger.processed = ledger.processed.slice(-ORDERS_MAX_PROCESSED);
  }
  pushUniqueId(ledger.grantedOrders, id); // 재지급 판정 기록 — processed 200건 상한 정리와 분리
  if (isPermanentSku(sku)) pushUniqueId(ledger.permanentOrders, id); // 비소모품 — 상한 정리 제외
  trimGrantedOrders(ledger);
  ledger.grantedByOrder[id] = Math.min(1_000_000, Math.max(0, Math.floor(stampsGranted)));
  ledger.skuByOrder[id] = sku;
  trimOrderRecords(ledger);
}

/** 지급 확정 기록이 남아 있는가 — processed·grantedOrders(상한과 분리)·grantedByOrder 어디든 있으면 지급됨 */
export function isOrderGranted(ledger: OrderLedger, orderId: string): boolean {
  const id = normalizeOrderId(orderId);
  if (!id) return false;
  return ledger.processed.includes(id) || ledger.grantedOrders.includes(id)
    || Object.prototype.hasOwnProperty.call(ledger.grantedByOrder, id);
}

/** 환불 회수 처리 표시 — refundedOrders 에 한 번만 넣는다. 비소모품 주문의 환불 기록은 상한 정리에서 제외한다 */
export function recordRefundedOrder(ledger: OrderLedger, orderId: string, sku?: string): void {
  const id = normalizeOrderId(orderId);
  if (!id) return;
  pushUniqueId(ledger.refundedOrders, id);
  if (sku && !ledger.skuByOrder[id]) ledger.skuByOrder[id] = sku;
  if (isPermanentSku(ledger.skuByOrder[id])) pushUniqueId(ledger.permanentOrders, id);
  trimRefundedOrders(ledger);
  trimOrderRecords(ledger);
}

/** grantedOrders 안전 상한 정리 — 비소모품(permanentOrders)은 절대 빼지 않고 오래된 비영구 주문부터 뺀다 */
function trimGrantedOrders(ledger: OrderLedger): void {
  if (ledger.grantedOrders.length <= ORDERS_MAX_GRANTED) return;
  let excess = ledger.grantedOrders.length - ORDERS_MAX_GRANTED;
  const permanent = new Set(ledger.permanentOrders);
  const drop = new Set<string>();
  for (const id of ledger.grantedOrders) {
    if (excess <= 0) break;
    if (permanent.has(id)) continue;
    drop.add(id);
    excess--;
  }
  if (drop.size === 0) return;
  ledger.grantedOrders = ledger.grantedOrders.filter((id) => !drop.has(id));
}

/** refundedOrders 안전 상한 정리 — 비소모품 주문의 환불 기록은 빼지 않는다(권한 부활·이중 차감 방지) */
function trimRefundedOrders(ledger: OrderLedger): void {
  if (ledger.refundedOrders.length <= ORDERS_MAX_REFUNDED) return;
  let excess = ledger.refundedOrders.length - ORDERS_MAX_REFUNDED;
  const permanent = new Set(ledger.permanentOrders);
  const drop = new Set<string>();
  for (const id of ledger.refundedOrders) {
    if (excess <= 0) break;
    if (permanent.has(id)) continue;
    drop.add(id);
    excess--;
  }
  if (drop.size === 0) return;
  ledger.refundedOrders = ledger.refundedOrders.filter((id) => !drop.has(id));
}

function trimOrderRecords(ledger: OrderLedger): void {
  // 주문별 기록(grantedByOrder · skuByOrder) — 지급 확정(grantedOrders)·환불(refundedOrders)·영구(permanentOrders)에 있는 것만 남긴다
  const keep = new Set<string>([...ledger.grantedOrders, ...ledger.refundedOrders, ...ledger.permanentOrders]);
  for (const k of Object.keys(ledger.grantedByOrder)) {
    if (!keep.has(k)) delete ledger.grantedByOrder[k];
  }
  for (const k of Object.keys(ledger.skuByOrder)) {
    if (!keep.has(k)) delete ledger.skuByOrder[k];
  }
}

export interface PurchaseEntitlements {
  adFree: boolean;
  starterPack: boolean;
  stampBoost: boolean;
}

/**
 * 지금 유효한 영구 권한 — 지급 확정(grantedOrders · 상한 정리와 분리)에서 refundedOrders 를 뺀 주문을
 * skuByOrder 로 되짚어 계산한다.
 *  · ad_free_pass → adFree
 *  · starter_pack → starterPack + adFree(스타터 팩은 광고 제거를 포함한다)
 *  · stampBoost 는 1차 5 SKU 에 없다(2차 후보 — 항상 false, 기존 값은 SaveManager 가 보존)
 * 환불 회수 때 purchases 를 이 함수 결과로 다시 칠한다.
 */
export function activeEntitlements(ledger: OrderLedger): PurchaseEntitlements {
  let adFree = false;
  let starterPack = false;
  const refunded = new Set(ledger.refundedOrders);
  for (const [orderId, sku] of Object.entries(ledger.skuByOrder)) {
    if (refunded.has(orderId) || !isOrderGranted(ledger, orderId)) continue;
    const def = getIapSku(sku);
    if (!def) continue;
    if (def.grantsStarterPack) starterPack = true;
    if (def.grantsAdFree) adFree = true;
  }
  return { adFree, starterPack, stampBoost: false };
}

/** 원장에 지급·환불로 남는 주문이 하나라도 있는지 — importCode 유료 우표 복제 차단 판정용 */
export function hasAnyOrderHistory(ledger: OrderLedger): boolean {
  return ledger.processed.length > 0 || ledger.grantedOrders.length > 0 || ledger.permanentOrders.length > 0
    || ledger.refundedOrders.length > 0 || Object.keys(ledger.grantedByOrder).length > 0;
}
