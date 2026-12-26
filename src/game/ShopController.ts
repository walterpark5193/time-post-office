/**
 * [MODULE: src/game/ShopController.ts]
 * 인앱결제 상점 흐름 제어 (PR F · iap-product-plan §5.3~§5.5).
 *
 *  · 상품 목록 — `IAP.getProductItemList()` 응답 중 1차 5 SKU(iapCatalog)만 남긴다.
 *    이름·설명·가격(displayAmount)·아이콘은 응답 값을 그대로 쓴다(가격 하드코딩 없음).
 *  · 결제 — `IAP.createOneTimePurchaseOrder({ sku, processProductGrant })`.
 *    `processProductGrant({ orderId })` 는 `save.grantPurchase(sku, orderId)` 를 부른다 —
 *    그 안에서 지급 → `await AppStorage.flush()` 성공 후에만 true(하크 Major 1).
 *  · 미결 주문 복구 — 앱 시작 뒤 한 번 `IAP.getPendingOrders()` → 지급 → flush 성공 확인 →
 *    `IAP.completeProductGrant({ orderId })`. 지급 실패·flush 실패면 완료 처리하지 않는다.
 *  · 완료·환불 주문 대조 — `IAP.getCompletedOrRefundedOrders()` → `save.reconcileOrders(orders)`
 *    (기기 변경·재설치 재지급 + 환불 회수, 하크 Major 2·3).
 *  · 음악 정지·재개는 UI(ShopScreen → GameScene)가 onPurchaseStart/onPurchaseEnd 로 맡는다
 *    (iap-product-plan §5.3: 결제 중 앱 기능은 잠시 멈춘다).
 *
 *  이 모듈은 DOM 을 모른다 — 순수 흐름이라 단위 테스트(tests/iap.test.ts)로 검증한다.
 */
import {
  IAP_ERROR_ITEM_ALREADY_OWNED,
  IAP_ERROR_KOREAN_ACCOUNT_ONLY,
  IAP_ERROR_PAYMENT_PENDING,
  IAP_ERROR_UNSUPPORTED_APP_VERSION,
  IAP_ERROR_USER_CANCELED,
  completeProductGrant,
  createOrderPurchase,
  extractIapError,
  fetchCompletedOrRefundedOrders,
  fetchPendingOrders,
  fetchProductItems,
  isIapSupported,
  type IapErrorInfo,
  type IapProductItem,
} from '../platform/iap';
import { IAP_SKU_ORDER, getIapSku, isConsumableSku, type IapSkuDefinition } from '../platform/iapCatalog';
import type { SavePurchases } from '../config/types';
import type { ReconcileSummary } from '../save/SaveManager';

/** ShopController 가 쓰는 저장소 포트 — SaveManager 가 그대로 만족한다 */
export interface ShopSavePort {
  data: { commemorativeStamps: number; purchases?: SavePurchases };
  ensurePurchases(): SavePurchases;
  hasAdFree(): boolean;
  grantPurchase(sku: string, orderId: string): Promise<boolean>;
  revokePurchase(orderId: string, sku: string): Promise<boolean>;
  reconcileOrders(orders: readonly { orderId: string; sku: string; status: string; date?: string }[]): Promise<ReconcileSummary>;
}

export type ShopPurchaseStatus =
  | 'success'
  | 'canceled'
  | 'already-owned'
  | 'unsupported'
  | 'busy'
  | 'unknown-sku'
  | 'failed';

export interface ShopPurchaseResult {
  status: ShopPurchaseStatus;
  sku: string;
  orderId?: string;
  error?: IapErrorInfo | null;
}

export interface ShopRecoveryReport {
  /** 미결 주문 중 이번에 지급 완료한 orderId */
  pendingGranted: string[];
  /** 미결 주문 중 지급 실패로 남긴 orderId */
  pendingFailed: string[];
  /** 대조 결과 */
  reconcile: ReconcileSummary | null;
  /** 대조에 쓴 완료·환불 주문 수 */
  reconciledOrders: number;
  /** 완료·환불 주문 조회가 페이지 상한(20페이지 · 1,000건)에 닿아 일부 주문이 대조에서 빠졌는지(PR #177 Minor ①) */
  historyTruncated: boolean;
}

/** 오류 코드 → 화면 안내 i18n 키(한국어 원문). null 이면 조용히 넘긴다(사용자 취소) */
export function shopErrorMessageKey(code: string | null | undefined): string | null {
  switch (code) {
    case IAP_ERROR_USER_CANCELED:
      return null;
    case IAP_ERROR_ITEM_ALREADY_OWNED:
      return '이미 구매한 상품입니다.';
    case IAP_ERROR_KOREAN_ACCOUNT_ONLY:
      return '한국 계정에서만 구매할 수 있습니다.';
    case IAP_ERROR_UNSUPPORTED_APP_VERSION:
      return '토스 앱을 최신 버전으로 업데이트해 주세요.';
    case IAP_ERROR_PAYMENT_PENDING:
      return '결제가 처리 중입니다. 잠시 후 다시 확인해 주세요.';
    default:
      return '결제를 완료하지 못했습니다. 잠시 후 다시 시도해 주세요.';
  }
}

/** 상품 카드 하나 — 1차 5 SKU 정의 + 서버 응답(이름·설명·가격·아이콘) */
export interface ShopProductView {
  sku: string;
  definition: IapSkuDefinition;
  item: IapProductItem;
  /** 비소모품 보유 중 → 「구매 완료」 로 잠금 */
  owned: boolean;
  /** 광고 제거 패스를 이미 보유(스타터 팩 카드의 「광고 제거 이미 보유」 배지) */
  adFreeAlreadyOwned: boolean;
  consumable: boolean;
}

/** 상품 목록을 1차 5 SKU 순서로 정리 — 콘솔에 없는 SKU·모르는 SKU 는 노출하지 않는다 */
export function buildShopProductViews(
  products: readonly IapProductItem[],
  purchases: SavePurchases | undefined | null,
): ShopProductView[] {
  const bySku = new Map<string, IapProductItem>();
  for (const item of products) {
    if (item && typeof item.sku === 'string' && !bySku.has(item.sku)) bySku.set(item.sku, item);
  }
  const adFreeOwned = purchases?.adFree === true || purchases?.starterPack === true;
  const out: ShopProductView[] = [];
  for (const sku of IAP_SKU_ORDER) {
    const definition = getIapSku(sku);
    const item = bySku.get(sku);
    if (!definition || !item) continue;
    const consumable = isConsumableSku(sku);
    const owned = !consumable && ((sku === 'ad_free_pass' && adFreeOwned) || (sku === 'starter_pack' && purchases?.starterPack === true));
    out.push({
      sku,
      definition,
      item,
      owned,
      adFreeAlreadyOwned: sku === 'starter_pack' && purchases?.adFree === true,
      consumable,
    });
  }
  return out;
}

export interface ShopControllerOptions {
  onPurchasesChanged?: () => void;
  onChange?: () => void;
}

export class ShopController {
  private products: IapProductItem[] = [];
  private productsLoaded = false;
  private productsLoading = false;
  private productsError: IapErrorInfo | null = null;
  private purchasing = false;
  private lastErrorCode: string | null = null;
  private recoveryStarted = false;
  private recoveryReport: ShopRecoveryReport | null = null;

  constructor(private readonly save: ShopSavePort, private readonly opts: ShopControllerOptions = {}) {}

  /* ── 환경 ── */

  isSupported(): boolean {
    return isIapSupported();
  }

  isPurchasing(): boolean {
    return this.purchasing;
  }

  getLastErrorCode(): string | null {
    return this.lastErrorCode;
  }

  getRecoveryReport(): ShopRecoveryReport | null {
    return this.recoveryReport;
  }

  /* ── 상품 목록 ── */

  getRawProducts(): readonly IapProductItem[] {
    return this.products;
  }

  areProductsLoaded(): boolean {
    return this.productsLoaded;
  }

  isLoadingProducts(): boolean {
    return this.productsLoading;
  }

  getProductsError(): IapErrorInfo | null {
    return this.productsError;
  }

  /** 상품 카드 목록 — 1차 5 SKU ∩ 서버 응답, 지금 보유 권한 반영 */
  getProductViews(): ShopProductView[] {
    return buildShopProductViews(this.products, this.save.data.purchases);
  }

  /** 상품 목록 다시 불러오기 — 지원하지 않는 환경이면 빈 목록(에러 아님) */
  async loadProducts(): Promise<boolean> {
    if (!isIapSupported()) {
      this.products = [];
      this.productsLoaded = false;
      this.productsError = null;
      return false;
    }
    if (this.productsLoading) return this.productsLoaded;
    this.productsLoading = true;
    this.productsError = null;
    try {
      const res = await fetchProductItems();
      this.products = res.data;
      this.productsLoaded = res.error === null;
      this.productsError = res.error;
      return res.error === null;
    } finally {
      this.productsLoading = false;
      this.opts.onChange?.();
    }
  }

  /* ── 결제 ── */

  /**
   * 결제 요청 — 결제가 끝나면(onEvent success · onError · 동기 예외) 결과를 돌려준다.
   *  · 이미 보유한 비소모품은 결제 전에 막는다(already-owned).
   *  · 지급은 processProductGrant → save.grantPurchase(sku, orderId) 가 flush 성공 후에만 true.
   *  · 지급이 false 면 토스가 미결 주문으로 남긴다 — 다음 복구 흐름(runRecovery)이 다시 지급한다.
   */
  async purchase(sku: string): Promise<ShopPurchaseResult> {
    if (!isIapSupported()) return { status: 'unsupported', sku };
    if (this.purchasing) return { status: 'busy', sku };
    const def = getIapSku(sku);
    if (!def) return { status: 'unknown-sku', sku };
    const purchases = this.save.ensurePurchases();
    if (def.sku === 'starter_pack' && purchases.starterPack) {
      this.lastErrorCode = IAP_ERROR_ITEM_ALREADY_OWNED;
      return { status: 'already-owned', sku, error: { code: IAP_ERROR_ITEM_ALREADY_OWNED, message: '' } };
    }
    if (def.sku === 'ad_free_pass' && this.save.hasAdFree()) {
      this.lastErrorCode = IAP_ERROR_ITEM_ALREADY_OWNED;
      return { status: 'already-owned', sku, error: { code: IAP_ERROR_ITEM_ALREADY_OWNED, message: '' } };
    }
    this.purchasing = true;
    this.lastErrorCode = null;
    this.opts.onChange?.();
    try {
      return await this.runPurchase(def.sku);
    } finally {
      this.purchasing = false;
      this.opts.onChange?.();
    }
  }

  private runPurchase(sku: string): Promise<ShopPurchaseResult> {
    return new Promise<ShopPurchaseResult>((resolve) => {
      let settled = false;
      let handle: { cleanup: () => void } | null = null;
      const finish = (result: ShopPurchaseResult): void => {
        if (settled) return;
        settled = true;
        resolve(result);
        // 동기 콜백이면 handle 대입 전일 수 있어 마이크로태스크에서 정리한다
        queueMicrotask(() => handle?.cleanup());
      };
      handle = createOrderPurchase({
        sku,
        processProductGrant: ({ orderId }) => this.save.grantPurchase(sku, orderId),
        onEvent: (event) => {
          if (event && event.type === 'success') {
            const orderId = event.data && typeof event.data.orderId === 'string' ? event.data.orderId : undefined;
            this.opts.onPurchasesChanged?.();
            finish({ status: 'success', sku, orderId });
          }
        },
        onError: (err) => {
          const info = extractIapError(err);
          this.lastErrorCode = info.code || null;
          if (info.code === IAP_ERROR_ITEM_ALREADY_OWNED) {
            finish({ status: 'already-owned', sku, error: info });
            return;
          }
          if (info.code === IAP_ERROR_USER_CANCELED) {
            finish({ status: 'canceled', sku, error: info });
            return;
          }
          finish({ status: 'failed', sku, error: info });
        },
      });
      if (!handle) {
        settled = true;
        resolve({ status: 'unsupported', sku });
      }
    });
  }

  /* ── 미결 주문 복구 · 완료/환불 주문 대조 ── */

  /**
   * 앱 시작 뒤 메뉴 첫 화면이 뜬 다음 한 번 부른다(iap-product-plan §5.4).
   *   1) 미결 주문(getPendingOrders) → 지급(processed 멱등) → flush 성공 확인 → completeProductGrant
   *   2) 완료·환불 주문(getCompletedOrRefundedOrders) → save.reconcileOrders
   * 지원하지 않는 환경·이미 실행했으면 아무 것도 하지 않는다.
   */
  async runRecovery(): Promise<ShopRecoveryReport | null> {
    if (!isIapSupported()) return null;
    if (this.recoveryStarted) return this.recoveryReport;
    this.recoveryStarted = true;
    const report: ShopRecoveryReport = {
      pendingGranted: [], pendingFailed: [], reconcile: null, reconciledOrders: 0, historyTruncated: false,
    };
    try {
      const pending = await fetchPendingOrders();
      for (const order of pending.data) {
        const granted = await this.save.grantPurchase(order.sku, order.orderId);
        if (!granted) {
          report.pendingFailed.push(order.orderId);
          continue;
        }
        const completed = await completeProductGrant(order.orderId);
        if (completed) report.pendingGranted.push(order.orderId);
        else report.pendingFailed.push(order.orderId); // 지급은 됐지만 완료 통지 실패 — 다음 시작에 다시 시도
      }
      const history = await fetchCompletedOrRefundedOrders();
      report.historyTruncated = history.truncated === true; // 페이지 상한에 닿아 잘렸으면 보고에 남긴다
      if (history.data.length > 0) {
        report.reconcile = await this.save.reconcileOrders(history.data);
        report.reconciledOrders = history.data.length;
      }
      if (report.pendingGranted.length > 0 || (report.reconcile && (report.reconcile.granted.length > 0 || report.reconcile.revoked.length > 0))) {
        this.opts.onPurchasesChanged?.();
      }
    } catch (err) {
      // 복구 실패가 게임을 막지 않는다 — 다음 시작에 다시 시도
      console.warn('[iap] 복구 흐름 오류', err);
    }
    this.recoveryReport = report;
    this.opts.onChange?.();
    return report;
  }
}
