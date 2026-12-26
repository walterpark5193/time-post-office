/**
 * [MODULE: src/save/OrderLedger.ts]
 * 인앱결제 주문 원장 — `time_post_office_orders_v1` (하크 Major 2·3 · iap-product-plan §5.1).
 *
 *  SaveData(v9) 밖의 별도 키다 — `importCode`(저장 코드 가져오기)가 이 키를 건드리지 않으므로
 *  남의 코드를 가져와도 주문 기록·환불 회수 이력이 섞이지 않는다.
 *
 *  구조
 *    · processed       : 지급을 확정한 orderId (최근 200건). 여기 있으면 다시 지급하지 않는다.
 *    · grantedByOrder  : orderId → 그 주문으로 실제 지급한 기념 우표 수(비소모품은 0)
 *                        — 「구매 우표 원장」 대비 기지급분. 재지급은 이 값이 없는 주문만 한다.
 *    · skuByOrder      : orderId → sku — 환불 시 영구 권한(purchases)을 남은 유효 주문으로 다시 계산한다.
 *    · refundedOrders  : 환불 회수(우표 차감·권한 회수)를 처리한 orderId — 한 주문은 한 번만 회수한다.
 *    · lastReconciledAtIso : getCompletedOrRefundedOrders 대조를 마지막으로 돌린 시각(ISO 8601)
 *
 *  쓰기 규약: 지급·환불 확정은 반드시 `await AppStorage.flush()` 성공 뒤에만 한다(Major 1) —
 *  SaveManager.grantPurchase / revokePurchase 가 이 원장을 SaveData 와 같은 flush 에 태워 확정한다.
 */
import { AppStorage } from './AppStorage';
import { getIapSku } from '../platform/iapCatalog';

/** 주문 원장 저장 키 — AppStorage.APP_STORAGE_KEYS 에 등록되어 있다 */
export const ORDERS_STORAGE_KEY = 'time_post_office_orders_v1';
/** 지급 확정 orderId 보관 상한(최근 200건) */
export const ORDERS_MAX_PROCESSED = 200;
/** 환불 회수 orderId 보관 상한 */
export const ORDERS_MAX_REFUNDED = 500;
/** 주문별 지급 수량·sku 기록 상한 */
export const ORDERS_MAX_ORDER_RECORDS = 500;

export interface OrderLedger {
  processed: string[];
  grantedByOrder: Record<string, number>;
  skuByOrder: Record<string, string>;
  refundedOrders: string[];
  lastReconciledAtIso: string;
}

export function createDefaultOrderLedger(): OrderLedger {
  return { processed: [], grantedByOrder: {}, skuByOrder: {}, refundedOrders: [], lastReconciledAtIso: '' };
}

function cleanId(v: unknown): string {
  if (typeof v !== 'string') return '';
  const s = v.trim();
  return /^[A-Za-z0-9._:-]{1,128}$/.test(s) ? s : '';
}

function cleanSku(v: unknown): string {
  if (typeof v !== 'string') return '';
  const s = v.trim();
  return /^[A-Za-z0-9_.-]{1,64}$/.test(s) ? s : '';
}

/** 저장된 원장 JSON 정제 — 아는 모양만 남기고 중복·비정상 값은 버린다 */
export function sanitizeOrderLedger(raw: unknown): OrderLedger {
  const out = createDefaultOrderLedger();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  const src = raw as Record<string, unknown>;
  if (Array.isArray(src.processed)) {
    const seen = new Set<string>();
    for (const v of src.processed) {
      const id = cleanId(v);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      out.processed.push(id);
    }
    if (out.processed.length > ORDERS_MAX_PROCESSED) out.processed = out.processed.slice(-ORDERS_MAX_PROCESSED);
  }
  if (Array.isArray(src.refundedOrders)) {
    const seen = new Set<string>();
    for (const v of src.refundedOrders) {
      const id = cleanId(v);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      out.refundedOrders.push(id);
    }
    if (out.refundedOrders.length > ORDERS_MAX_REFUNDED) out.refundedOrders = out.refundedOrders.slice(-ORDERS_MAX_REFUNDED);
  }
  if (src.grantedByOrder && typeof src.grantedByOrder === 'object' && !Array.isArray(src.grantedByOrder)) {
    for (const [k, v] of Object.entries(src.grantedByOrder as Record<string, unknown>)) {
      const id = cleanId(k);
      if (!id || typeof v !== 'number' || !Number.isFinite(v)) continue;
      out.grantedByOrder[id] = Math.min(1_000_000, Math.max(0, Math.floor(v)));
    }
  }
  if (src.skuByOrder && typeof src.skuByOrder === 'object' && !Array.isArray(src.skuByOrder)) {
    for (const [k, v] of Object.entries(src.skuByOrder as Record<string, unknown>)) {
      const id = cleanId(k);
      const sku = cleanSku(v);
      if (!id || !sku) continue;
      out.skuByOrder[id] = sku;
    }
  }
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
    grantedByOrder: { ...ledger.grantedByOrder },
    skuByOrder: { ...ledger.skuByOrder },
    refundedOrders: [...ledger.refundedOrders],
    lastReconciledAtIso: ledger.lastReconciledAtIso,
  };
}

/** 원장 내용을 제자리에서 되돌린다(참조 유지 — SaveManager 캐시와 같은 객체) */
export function restoreOrderLedger(target: OrderLedger, snapshot: OrderLedger): void {
  target.processed = [...snapshot.processed];
  target.grantedByOrder = { ...snapshot.grantedByOrder };
  target.skuByOrder = { ...snapshot.skuByOrder };
  target.refundedOrders = [...snapshot.refundedOrders];
  target.lastReconciledAtIso = snapshot.lastReconciledAtIso;
}

/**
 * 지급 확정을 원장에 기록한다(메모리) — orderId 를 processed 에 넣고 지급 우표 수·sku 를 남긴다.
 * processed 는 최근 ORDERS_MAX_PROCESSED 건만 유지하고, 그 밖의 주문별 기록도 함께 정리한다.
 */
export function recordGrantedOrder(ledger: OrderLedger, orderId: string, sku: string, stampsGranted: number): void {
  const id = cleanId(orderId);
  if (!id) return;
  if (!ledger.processed.includes(id)) ledger.processed.push(id);
  if (ledger.processed.length > ORDERS_MAX_PROCESSED) {
    ledger.processed = ledger.processed.slice(-ORDERS_MAX_PROCESSED);
  }
  ledger.grantedByOrder[id] = Math.min(1_000_000, Math.max(0, Math.floor(stampsGranted)));
  ledger.skuByOrder[id] = sku;
  trimOrderRecords(ledger);
}

/** 지급 확정 기록이 남아 있는가 — processed 에 있거나 지급 수량 기록이 있어야 한다 */
export function isOrderGranted(ledger: OrderLedger, orderId: string): boolean {
  return ledger.processed.includes(orderId) || Object.prototype.hasOwnProperty.call(ledger.grantedByOrder, orderId);
}

/** 환불 회수 처리 표시 — refundedOrders 에 한 번만 넣는다 */
export function recordRefundedOrder(ledger: OrderLedger, orderId: string, sku?: string): void {
  const id = cleanId(orderId);
  if (!id) return;
  if (!ledger.refundedOrders.includes(id)) ledger.refundedOrders.push(id);
  if (ledger.refundedOrders.length > ORDERS_MAX_REFUNDED) {
    ledger.refundedOrders = ledger.refundedOrders.slice(-ORDERS_MAX_REFUNDED);
  }
  if (sku && !ledger.skuByOrder[id]) ledger.skuByOrder[id] = sku;
  trimOrderRecords(ledger);
}

function trimOrderRecords(ledger: OrderLedger): void {
  // 주문별 기록(grantedByOrder · skuByOrder) — 최근 순서(processed · refundedOrders)에 있는 것만 남긴다
  const keep = new Set<string>([...ledger.processed, ...ledger.refundedOrders]);
  const keys = Object.keys(ledger.grantedByOrder);
  const all = new Set<string>([...keys, ...Object.keys(ledger.skuByOrder)]);
  if (all.size <= ORDERS_MAX_ORDER_RECORDS) {
    for (const k of all) if (!keep.has(k)) { delete ledger.grantedByOrder[k]; delete ledger.skuByOrder[k]; }
    return;
  }
  const ordered = [...new Set<string>([...ledger.refundedOrders, ...ledger.processed])].slice(-ORDERS_MAX_ORDER_RECORDS);
  const keepSet = new Set(ordered);
  for (const k of all) {
    if (!keepSet.has(k) || !keep.has(k)) { delete ledger.grantedByOrder[k]; delete ledger.skuByOrder[k]; }
  }
}

export interface PurchaseEntitlements {
  adFree: boolean;
  starterPack: boolean;
  stampBoost: boolean;
}

/**
 * 지금 유효한 영구 권한 — `processed − refundedOrders` 의 주문을 skuByOrder 로 되짚어 계산한다.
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
    if (refunded.has(orderId) || !ledger.processed.includes(orderId)) continue;
    const def = getIapSku(sku);
    if (!def) continue;
    if (def.grantsStarterPack) starterPack = true;
    if (def.grantsAdFree) adFree = true;
  }
  return { adFree, starterPack, stampBoost: false };
}

/** 원장에 지급·환불로 남는 주문이 하나라도 있는지 — importCode 유료 우표 복제 차단 판정용 */
export function hasAnyOrderHistory(ledger: OrderLedger): boolean {
  return ledger.processed.length > 0 || ledger.refundedOrders.length > 0
    || Object.keys(ledger.grantedByOrder).length > 0;
}
