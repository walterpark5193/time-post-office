/**
 * 인앱결제(PR F) 단위 테스트 — IAP 어댑터 · 주문 원장 · 지급(flush 보장) · 환불 회수 · 대조 · 상점 컨트롤러
 *   실행: npm run test:iap  (esbuild 번들 → node --test)
 *
 *  검증 항목:
 *   · iapCatalog — 1차 5 SKU(광고 제거 영구 · 스타터 팩 · 우표 300/1,000/3,000) · 2차 후보 미포함
 *   · iap 안전 기본값 — VITE_TOSS_IAP_LIVE=true + 브리지가 있을 때만 지원(웹·PC 는 disabled)
 *   · iap SDK 래퍼 — 상품 목록 · 결제(processProductGrant·success·오류) · 미결 주문 · 완료 통지 · 완료/환불 페이지네이션
 *   · 주문 원장 time_post_office_orders_v1 — 중복 지급 방지(processed) · grantedByOrder·skuByOrder·refundedOrders
 *   · grantPurchase — 지급은 AppStorage.flush() 성공 후에만 확정(하크 Major 1) · 실패 시 롤백 · 멱등
 *   · revokePurchase — 환불 회수: 보유분 차감 · 0에서 멈춤 · 주문당 1회 · 영구 권한 재계산(하크 Major 3)
 *   · reconcileOrders — 기기 변경·재설치 재지급 + 환불 회수, 완료/환불 중복 처리 0 (하크 Major 2·3)
 *   · importCode — 주문 이력이 있는 기기는 가져온 코드로 우표 잔액을 덮지 않는다(복제 방지)
 *   · ShopController — 상품 카드(섹션·보유·광고 제거 이미 보유) · 결제 흐름 · 미결 복구 · 오류 문구
 *   · 광고 제거 패스 ↔ AdController — 보유 시 전면·배너 비노출, 보상형은 선택 시청 유지(정책 함수)
 *   · index.html · MenuController · GameScene · main.css 정적 연결
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { SaveManager } from '../src/save/SaveManager.ts';
import { AppStorage, resetForTests, setBackend } from '../src/save/AppStorage.ts';
import {
  IAP_SKUS, IAP_SKU_IDS, IAP_SKU_ORDER, getIapSku, isKnownIapSku, skuStampAmount, isConsumableSku,
} from '../src/platform/iapCatalog.ts';
import {
  IAP_ENV_KEYS, IAP_ERROR_ITEM_ALREADY_OWNED, IAP_ERROR_KOREAN_ACCOUNT_ONLY, IAP_ERROR_PAYMENT_PENDING,
  IAP_ERROR_UNSUPPORTED_APP_VERSION, IAP_ERROR_USER_CANCELED, IAP_MAX_ORDER_PAGES,
  completeProductGrant, createOrderPurchase, extractIapError, fetchCompletedOrRefundedOrders, fetchPendingOrders,
  fetchProductItems, isIapLive, isIapPurchasing, isIapSupported, resetIapForTests, resolveIapLive,
  setIapLiveForTests, setTossIapBridge, type IapCreateOrderParams, type IapProductItem, type TossIapSdk,
} from '../src/platform/iap.ts';
import {
  ORDERS_STORAGE_KEY, ORDERS_MAX_PROCESSED, activeEntitlements, createDefaultOrderLedger, hasAnyOrderHistory,
  isOrderGranted, loadOrderLedger, normalizeOrderId, recordGrantedOrder, recordRefundedOrder, sanitizeOrderLedger,
} from '../src/save/OrderLedger.ts';
import {
  ShopController, buildShopProductViews, shopErrorMessageKey, type ShopSavePort,
} from '../src/game/ShopController.ts';
import { AdController, canOfferRewardedRevive, canShowInterstitial, isAdFreeFromPurchases } from '../src/game/AdController.ts';

const g = globalThis as any;
g.window ??= { btoa: g.btoa, atob: g.atob, addEventListener: () => {} };
g.document ??= { addEventListener: () => {}, hidden: false };

const root = process.cwd();
const read = (rel: string): string => fs.readFileSync(path.join(root, rel), 'utf8');
const html = read('index.html');
const css = read('src/styles/main.css');
const game = read('src/game/GameScene.ts');
const menu = read('src/ui/MenuController.ts');
const shopScreen = read('src/ui/ShopScreen.ts');
const iapSrc = read('src/platform/iap.ts');

/* ───────────────────────── 가짜 백엔드 / 가짜 IAP SDK ───────────────────────── */

type FakeOpts = {
  delayMs?: number;
  shouldFailSet?: (key: string, value: string | null) => boolean;
};

function makeFakeBackend(initial: Record<string, string> = {}, opts: FakeOpts = {}) {
  const store = new Map<string, string>(Object.entries(initial));
  const writes: Array<{ key: string; value: string | null }> = [];
  const wait = () => (opts.delayMs && opts.delayMs > 0 ? new Promise<void>((r) => setTimeout(r, opts.delayMs)) : null);
  return {
    name: 'fake',
    store,
    writes,
    getItem(key: string) {
      return store.has(key) ? (store.get(key) as string) : null;
    },
    setItem(key: string, value: string) {
      writes.push({ key, value });
      const run = () => {
        if (opts.shouldFailSet && opts.shouldFailSet(key, value)) throw new Error('set failed: ' + key);
        store.set(key, value);
      };
      const w = wait();
      if (!w) { run(); return; }
      return w.then(run);
    },
    removeItem(key: string) {
      writes.push({ key, value: null });
      const run = () => {
        if (opts.shouldFailSet && opts.shouldFailSet(key, null)) throw new Error('remove failed: ' + key);
        store.delete(key);
      };
      const w = wait();
      if (!w) { run(); return; }
      return w.then(run);
    },
  };
}

function freshStorage(opts: FakeOpts = {}): ReturnType<typeof makeFakeBackend> {
  resetForTests();
  const backend = makeFakeBackend({}, opts);
  setBackend(backend);
  return backend;
}

let seq = 0;
function newSave(): SaveManager {
  const n = ++seq;
  return new SaveManager({
    storageKey: `iap_save_${n}`, backupKey: `iap_save_${n}_backup`,
    currentVersion: 9, corruptTestStashKey: `iap_save_${n}_stash`,
  } as any, 5);
}

const DEFAULT_PRODUCTS: IapProductItem[] = [
  { sku: 'ad_free_pass', displayName: '광고 제거 패스', displayAmount: '4,400원', description: '전면·배너 광고 제거', iconUrl: 'https://example.invalid/ad.png' },
  { sku: 'starter_pack', displayName: '첫 배달 스타터 팩', displayAmount: '5,500원', description: '기념 우표 1,500장 + 광고 제거' },
  { sku: 'stamp_300', displayName: '기념 우표 300장', displayAmount: '1,100원', description: '기념 우표 300장' },
  { sku: 'stamp_1000', displayName: '기념 우표 1,000장', displayAmount: '3,300원', description: '기념 우표 1,000장' },
  { sku: 'stamp_3000', displayName: '기념 우표 3,000장', displayAmount: '8,800원', description: '기념 우표 3,000장' },
];

interface MockIap {
  sdk: TossIapSdk;
  bridge: { IAP: TossIapSdk };
  purchaseCalls: IapCreateOrderParams[];
  cleanupCount: number;
  completedGrants: string[];
  orderListCalls: Array<{ key?: string | null } | undefined>;
  pages: Array<{ hasNext?: boolean; nextKey?: string | null; orders?: unknown[] }>;
  products: IapProductItem[];
  pendingOrders: Array<{ orderId: string; sku: string; paymentCompletedDate?: string }>;
  throwOnProductList: boolean;
  completeReturns: boolean | undefined;
}

function makeMockIap(opts: Partial<MockIap> = {}): MockIap {
  const mock: MockIap = {
    sdk: {},
    bridge: { IAP: {} },
    purchaseCalls: [],
    cleanupCount: 0,
    completedGrants: [],
    orderListCalls: [],
    pages: [{ hasNext: false, nextKey: null, orders: [] }],
    products: DEFAULT_PRODUCTS,
    pendingOrders: [],
    throwOnProductList: false,
    completeReturns: true,
    ...opts,
  };
  const sdk: TossIapSdk = {
    getProductItemList: Object.assign(async () => {
      if (mock.throwOnProductList) throw { code: 'NETWORK_ERROR', message: 'network' };
      return { products: mock.products };
    }, { isSupported: () => true }),
    createOneTimePurchaseOrder: Object.assign((params: IapCreateOrderParams) => {
      mock.purchaseCalls.push(params);
      return () => { mock.cleanupCount++; };
    }, { isSupported: () => true }),
    getPendingOrders: Object.assign(async () => ({ orders: mock.pendingOrders }), { isSupported: () => true }),
    completeProductGrant: Object.assign(async ({ orderId }: { orderId: string }) => {
      mock.completedGrants.push(orderId);
      return mock.completeReturns;
    }, { isSupported: () => true }),
    getCompletedOrRefundedOrders: Object.assign(async (params?: { key?: string | null }) => {
      mock.orderListCalls.push(params);
      const idx = mock.orderListCalls.length - 1;
      return mock.pages[Math.min(idx, mock.pages.length - 1)];
    }, { isSupported: () => true }),
  };
  mock.sdk = sdk;
  mock.bridge = { IAP: sdk };
  return mock;
}

function enableIap(mock: MockIap): void {
  setIapLiveForTests(true);
  setTossIapBridge(mock.bridge);
}

/* ───────────────────────── ① 카탈로그 ───────────────────────── */

test('iapCatalog — 1차 5 SKU 확정표(광고 제거 영구 · 스타터 팩 · 우표 300/1,000/3,000) · 2차 후보 없음', () => {
  assert.deepEqual([...IAP_SKU_IDS], ['ad_free_pass', 'starter_pack', 'stamp_300', 'stamp_1000', 'stamp_3000']);
  assert.deepEqual([...IAP_SKU_ORDER], [...IAP_SKU_IDS]);
  const adFree = IAP_SKUS.ad_free_pass;
  assert.equal(adFree.type, 'NON_CONSUMABLE');
  assert.equal(adFree.category, 'pass');
  assert.equal(adFree.stamps, 0);
  assert.equal(adFree.grantsAdFree, true);
  assert.equal(adFree.grantsStarterPack, false);
  assert.equal(adFree.supplyPriceKrw, 4000);
  assert.equal(adFree.salePriceKrw, 4400);
  const starter = IAP_SKUS.starter_pack;
  assert.equal(starter.type, 'NON_CONSUMABLE');
  assert.equal(starter.stamps, 1500);
  assert.equal(starter.grantsAdFree, true);
  assert.equal(starter.grantsStarterPack, true);
  assert.equal(starter.salePriceKrw, 5500);
  const expectStamps: Array<[string, number, number, number]> = [
    ['stamp_300', 300, 1000, 1100], ['stamp_1000', 1000, 3000, 3300], ['stamp_3000', 3000, 8000, 8800],
  ];
  for (const [sku, stamps, supply, sale] of expectStamps) {
    const def = getIapSku(sku)!;
    assert.equal(def.type, 'CONSUMABLE', sku);
    assert.equal(def.category, 'stamps', sku);
    assert.equal(def.stamps, stamps, sku);
    assert.equal(def.supplyPriceKrw, supply, sku);
    assert.equal(def.salePriceKrw, sale, sku);
    assert.equal(def.grantsAdFree, false, sku);
    assert.equal(isConsumableSku(sku), true, sku);
    assert.equal(skuStampAmount(sku), stamps, sku);
  }
  // 판매가 = 공급가 + VAT 10% (10원 단위)
  for (const sku of IAP_SKU_IDS) {
    const def = IAP_SKUS[sku];
    assert.equal(def.salePriceKrw, Math.round(def.supplyPriceKrw * 1.1), sku);
    assert.equal(def.supplyPriceKrw % 10, 0, sku);
  }
  // 2차 후보·모르는 sku 는 null
  for (const sku of ['stamp_boost_pass', 'stamp_10000', '', null, undefined, 'unknown']) {
    assert.equal(getIapSku(sku as any), null, String(sku));
    assert.equal(isKnownIapSku(sku as any), false);
  }
});

/* ───────────────────────── ② 안전 기본값(disabled) ───────────────────────── */

test('iap 안전 기본값 — VITE_TOSS_IAP_LIVE=true 일 때만 라이브 · 기본(웹·PC)은 disabled 로 상점 미지원', async () => {
  assert.equal(IAP_ENV_KEYS.liveFlag, 'VITE_TOSS_IAP_LIVE');
  assert.equal(resolveIapLive({}), false);
  assert.equal(resolveIapLive({ VITE_TOSS_IAP_LIVE: 'false' }), false);
  assert.equal(resolveIapLive({ VITE_TOSS_IAP_LIVE: '1' }), false);
  assert.equal(resolveIapLive({ VITE_TOSS_IAP_LIVE: 'true' }), true);
  resetIapForTests();
  assert.equal(isIapLive(), false, '빌드 플래그가 없으면 라이브가 아니다');
  const mock = makeMockIap();
  setTossIapBridge(mock.bridge); // 브리지가 있어도 라이브 플래그가 없으면 지원하지 않는다
  assert.equal(isIapSupported(), false);
  assert.equal(createOrderPurchase({ sku: 'stamp_300', processProductGrant: () => true }), null);
  let called = 0;
  setIapLiveForTests(true);
  assert.equal(isIapSupported(), true);
  const h = createOrderPurchase({ sku: 'stamp_300', processProductGrant: () => true, onEvent: () => { called++; } });
  assert.ok(h);
  assert.equal(mock.purchaseCalls.length, 1);
  assert.equal(called, 0);
  h!.cleanup();
  assert.equal(mock.cleanupCount, 1);
  resetIapForTests();
  assert.equal(isIapSupported(), false);
  // 소스에도 플래그 게이트가 있다
  assert.ok(iapSrc.includes("liveFlag: 'VITE_TOSS_IAP_LIVE'"));
  assert.ok(iapSrc.includes('if (!isIapLive()) return false;'));
});

test('extractIapError — 코드·메시지를 형식과 무관하게 안전하게 뽑는다', () => {
  assert.deepEqual(extractIapError({ code: 'USER_CANCELED', message: 'canceled' }), { code: 'USER_CANCELED', message: 'canceled' });
  assert.equal(extractIapError({ error: { code: 'KOREAN_ACCOUNT_ONLY', message: 'only korean' } }).code, 'KOREAN_ACCOUNT_ONLY');
  assert.equal(extractIapError({ data: { errorCode: 'NETWORK_ERROR' } }).code, 'NETWORK_ERROR');
  assert.equal(extractIapError('ITEM_ALREADY_OWNED').code, 'ITEM_ALREADY_OWNED');
  assert.equal(extractIapError('something went wrong').code, '');
  assert.equal(extractIapError('something went wrong').message, 'something went wrong');
  assert.deepEqual(extractIapError(null), { code: '', message: '' });
  assert.equal(extractIapError({ code: 42 }).code, '42');
  assert.ok(extractIapError({ foo: 'bar' }).message.includes('foo'));
});

/* ───────────────────────── ③ SDK 래퍼 ───────────────────────── */

test('iap SDK 래퍼 — 상품 목록 정규화 · 중복 sku 제거 · 오류 시 빈 목록+error', async () => {
  resetIapForTests();
  const mock = makeMockIap({
    products: [...DEFAULT_PRODUCTS, { ...DEFAULT_PRODUCTS[0] }, { sku: '', displayName: 'no sku', displayAmount: '0' } as any],
  });
  enableIap(mock);
  const res = await fetchProductItems();
  assert.equal(res.supported, true);
  assert.equal(res.error, null);
  assert.equal(res.data.length, 5);
  assert.equal(res.data[0].displayAmount, '4,400원');
  mock.throwOnProductList = true;
  const failed = await fetchProductItems();
  assert.equal(failed.data.length, 0);
  assert.equal(failed.error?.code, 'NETWORK_ERROR');
  resetIapForTests();
  const off = await fetchProductItems();
  assert.equal(off.supported, false);
  assert.equal(off.data.length, 0);
});

test('iap 결제 래퍼 — processProductGrant·success 이벤트 전달 · 진행 중 재요청 차단 · 동기 예외는 onError', async () => {
  resetIapForTests();
  const mock = makeMockIap();
  enableIap(mock);
  const seen: string[] = [];
  const events: string[] = [];
  const h = createOrderPurchase({
    sku: 'stamp_1000',
    processProductGrant: async ({ orderId }) => { seen.push('grant:' + orderId); return true; },
    onEvent: (e) => { events.push(e.type + ':' + (e.data?.orderId ?? '')); },
    onError: (e) => { events.push('error:' + extractIapError(e).code); },
  });
  assert.ok(h);
  assert.equal(isIapPurchasing(), true);
  assert.equal(createOrderPurchase({ sku: 'stamp_300', processProductGrant: () => true }), null, '진행 중 두 번째 결제는 막는다');
  const call = mock.purchaseCalls[0];
  assert.equal(call.options.sku, 'stamp_1000');
  assert.equal(await call.options.processProductGrant({ orderId: 'O-1' }), true);
  call.onEvent({ type: 'success', data: { orderId: 'O-1' } });
  assert.deepEqual(seen, ['grant:O-1']);
  assert.deepEqual(events, ['success:O-1']);
  h!.cleanup();
  assert.equal(isIapPurchasing(), false);
  assert.equal(mock.cleanupCount, 1);

  // SDK 가 동기 예외를 던지면 onError 로 전달하고 정리한다
  const boom: string[] = [];
  const sdkThrows: TossIapSdk = {
    getProductItemList: Object.assign(async () => ({ products: [] }), { isSupported: () => true }),
    createOneTimePurchaseOrder: Object.assign(() => { throw { code: 'UNSUPPORTED_APP_VERSION', message: 'update' }; }, { isSupported: () => true }),
  };
  setTossIapBridge({ IAP: sdkThrows });
  createOrderPurchase({
    sku: 'stamp_300',
    processProductGrant: () => true,
    onError: (e) => { boom.push(extractIapError(e).code); },
  });
  assert.deepEqual(boom, ['UNSUPPORTED_APP_VERSION']);
  assert.equal(isIapPurchasing(), false, '동기 예외 뒤 결제 잠금이 풀린다');
  resetIapForTests();
});

test('iap 미결 주문·완료 통지·완료/환불 조회 — 페이지네이션 · 환불 우선 · 미지원 버전은 빈 목록', async () => {
  resetIapForTests();
  const mock = makeMockIap({
    pendingOrders: [{ orderId: 'P-1', sku: 'stamp_300' }, { orderId: 'P-1', sku: 'stamp_300' }, { orderId: '', sku: 'stamp_300' }, { orderId: 'P-2', sku: '' }],
  });
  enableIap(mock);
  const pending = await fetchPendingOrders();
  assert.equal(pending.data.length, 1);
  assert.equal(pending.data[0].orderId, 'P-1');
  assert.equal(await completeProductGrant('P-1'), true);
  assert.equal(await completeProductGrant(''), false);
  mock.completeReturns = undefined;
  assert.equal(await completeProductGrant('P-2'), false);

  mock.orderListCalls = [];
  mock.pages = [
    { hasNext: true, nextKey: 'k2', orders: [{ orderId: 'A', sku: 'stamp_300', status: 'COMPLETED', date: '2026-12-26T00:00:00' }] },
    {
      hasNext: true, nextKey: 'k3', orders: [
        { orderId: 'B', sku: 'ad_free_pass', status: 'COMPLETED' },
        { orderId: 'A', sku: 'stamp_300', status: 'REFUNDED' },
      ],
    },
    { hasNext: false, nextKey: null, orders: [{ orderId: 'C', sku: 'stamp_1000', status: 'completed' }] },
  ];
  const history = await fetchCompletedOrRefundedOrders();
  assert.equal(history.error, null);
  assert.deepEqual(history.data.map((o) => o.orderId), ['A', 'B', 'C']);
  assert.equal(history.data.find((o) => o.orderId === 'A')!.status, 'REFUNDED', '같은 주문이 완료·환불 두 번 오면 환불 우선');
  assert.equal(history.data.find((o) => o.orderId === 'C')!.status, 'COMPLETED');
  assert.equal(mock.orderListCalls.length, 3);
  assert.equal(mock.orderListCalls[0], undefined);
  assert.deepEqual(mock.orderListCalls[1], { key: 'k2' });
  assert.deepEqual(mock.orderListCalls[2], { key: 'k3' });
  assert.equal(history.truncated, false, '상한 전에 끝나면 절단 아님');
  resetIapForTests();
});

test('회귀(PR #177 Minor ①) — 완료·환불 조회 20페이지 상한 도달 시 truncated=true · 경고 · 상한 안에서 끝나면 false', async () => {
  resetIapForTests();
  const mock = makeMockIap();
  enableIap(mock);
  const origWarn = console.warn;
  const warns: string[] = [];
  console.warn = (...args: unknown[]) => { warns.push(args.map(String).join(' ')); };
  try {
    // 20페이지 모두 hasNext → 21번째 페이지가 남아 있으므로 잘림
    mock.orderListCalls = [];
    mock.pages = Array.from({ length: IAP_MAX_ORDER_PAGES }, (_, i) => ({
      hasNext: true, nextKey: 'k' + (i + 1),
      orders: [{ orderId: 'T-' + i, sku: 'stamp_300', status: 'COMPLETED' }],
    }));
    const cut = await fetchCompletedOrRefundedOrders();
    assert.equal(cut.truncated, true, '페이지 상한 도달은 truncated 로 보고돼야 한다');
    assert.equal(cut.error, null);
    assert.equal(cut.data.length, IAP_MAX_ORDER_PAGES);
    assert.equal(mock.orderListCalls.length, IAP_MAX_ORDER_PAGES);
    assert.ok(warns.some((w) => w.includes('truncated') && w.includes('상한')), '절단 경고가 없다');

    // 상한 안에서 hasNext=false 로 끝나면 truncated=false · 경고 없음
    warns.length = 0;
    mock.orderListCalls = [];
    mock.pages = [{ hasNext: false, nextKey: null, orders: [{ orderId: 'T-0', sku: 'stamp_300', status: 'COMPLETED' }] }];
    const full = await fetchCompletedOrRefundedOrders();
    assert.equal(full.truncated, false);
    assert.equal(full.data.length, 1);
    assert.equal(warns.length, 0, '절단이 아니면 경고하지 않는다');
  } finally {
    console.warn = origWarn;
    resetIapForTests();
  }
});

/* ───────────────────────── ④ 주문 원장 정제 ───────────────────────── */

test('OrderLedger 정제 — 아는 모양만 남기고 중복·비정상 값 제거 · 기본 원장 구조', () => {
  assert.deepEqual(createDefaultOrderLedger(), {
    processed: [], grantedOrders: [], permanentOrders: [],
    grantedByOrder: {}, skuByOrder: {}, refundedOrders: [], lastReconciledAtIso: '',
  });
  assert.equal(ORDERS_STORAGE_KEY, 'time_post_office_orders_v1');
  const clean = sanitizeOrderLedger({
    processed: ['O-1', 'O-1', '', 42, 'bad id!', 'O-2'],
    grantedByOrder: { 'O-1': 300, 'O-2': -5, 'O-3': 'x', 'bad id': 1 },
    skuByOrder: { 'O-1': 'stamp_300', 'O-2': '' },
    refundedOrders: ['O-2', 'O-2', null],
    lastReconciledAtIso: '2026-12-26T01:00:00.000Z',
  });
  assert.deepEqual(clean.processed, ['O-1', 'O-2']);
  assert.deepEqual(clean.grantedByOrder, { 'O-1': 300, 'O-2': 0 });
  assert.deepEqual(clean.skuByOrder, { 'O-1': 'stamp_300' });
  assert.deepEqual(clean.refundedOrders, ['O-2']);
  assert.equal(clean.lastReconciledAtIso, '2026-12-26T01:00:00.000Z');
  assert.deepEqual(sanitizeOrderLedger(null), createDefaultOrderLedger());
  assert.deepEqual(loadOrderLedger(), createDefaultOrderLedger());
});

test('OrderLedger 기록 — processed 200건 상한 · grantedOrders·grantedByOrder·skuByOrder 는 상한과 분리 보존 · 유효 권한 재계산', () => {
  const ledger = createDefaultOrderLedger();
  for (let i = 0; i < 205; i++) recordGrantedOrder(ledger, 'O-' + i, 'stamp_300', 300);
  assert.equal(ledger.processed.length, ORDERS_MAX_PROCESSED);
  assert.equal(ledger.processed[0], 'O-5');
  assert.equal(ledger.grantedOrders.length, 205, '재지급 판정 기록(grantedOrders)은 processed 200건 상한과 분리되어 보존된다');
  assert.ok(ledger.grantedOrders.includes('O-0') && ledger.grantedOrders.includes('O-4'));
  assert.equal(ledger.grantedByOrder['O-4'], 300, '상한 밖 주문도 환불 차감을 위해 지급 수량 기록이 남는다');
  assert.equal(ledger.grantedByOrder['O-204'], 300);
  assert.equal(ledger.skuByOrder['O-204'], 'stamp_300');
  assert.equal(isOrderGranted(ledger, 'O-4'), true, '상한 밖으로 밀린 주문도 기지급으로 판정된다');
  assert.equal(hasAnyOrderHistory(ledger), true);
  assert.equal(hasAnyOrderHistory(createDefaultOrderLedger()), false);

  const l2 = createDefaultOrderLedger();
  recordGrantedOrder(l2, 'P-1', 'ad_free_pass', 0);
  recordGrantedOrder(l2, 'P-2', 'starter_pack', 1500);
  assert.equal(activeEntitlements(l2).adFree, true);
  assert.equal(activeEntitlements(l2).starterPack, true);
  recordRefundedOrder(l2, 'P-2', 'starter_pack'); // 환불 → 남은 유효 주문 P-1(ad_free_pass) 만
  const ent = activeEntitlements(l2);
  assert.equal(ent.starterPack, false);
  assert.equal(ent.adFree, true, '광고 제거 패스 주문은 남아 있다');
  recordRefundedOrder(l2, 'P-1', 'ad_free_pass');
  assert.equal(activeEntitlements(l2).adFree, false);
  assert.equal(l2.refundedOrders.length, 2);
});

/* ───────────────────────── ④-1 회귀(PR #177 사후 판정 Major ①② Minor ①) ───────────────────────── */

test('회귀(PR #177 Major ②) — 원장 단위: 상한을 넘긴 영구 주문·기지급 기록 보존 · 구 원장(필드 없음) 복원', () => {
  // ad_free_pass·starter_pack 주문 뒤 우표 주문 205건 — 영구 권한·기지급 기록이 사라지지 않는다
  const ledger = createDefaultOrderLedger();
  recordGrantedOrder(ledger, 'AD-1', 'ad_free_pass', 0);
  recordGrantedOrder(ledger, 'SP-1', 'starter_pack', 1500);
  for (let i = 0; i < 205; i++) recordGrantedOrder(ledger, 'C-' + i, 'stamp_300', 300);
  assert.equal(ledger.processed.includes('AD-1'), false, 'processed(최근 200건)에서는 밀려난다');
  assert.ok(ledger.permanentOrders.includes('AD-1') && ledger.permanentOrders.includes('SP-1'), '비소모품 주문은 상한 정리에서 제외');
  assert.equal(activeEntitlements(ledger).adFree, true, '상한 뒤에도 광고 제거 권한 유지');
  assert.equal(activeEntitlements(ledger).starterPack, true);
  assert.equal(isOrderGranted(ledger, 'AD-1'), true);
  assert.equal(isOrderGranted(ledger, 'C-0'), true, '상한 밖 소모품 주문도 기지급으로 판정');
  assert.equal(ledger.grantedByOrder['C-0'], 300, '상한 밖 소모품 주문도 환불 차감 기록 유지');
  // 환불 1건을 기록해도 광고 제거 권한은 남는다
  recordRefundedOrder(ledger, 'C-0', 'stamp_300');
  assert.equal(activeEntitlements(ledger).adFree, true, '환불 1건 뒤에도 광고 제거 유지');
  assert.equal(activeEntitlements(ledger).starterPack, true);
  // 영구 주문만 환불하면 그때 권한이 회수된다
  recordRefundedOrder(ledger, 'SP-1', 'starter_pack');
  assert.equal(activeEntitlements(ledger).starterPack, false);
  assert.equal(activeEntitlements(ledger).adFree, true, '광고 제거 패스 주문(AD-1)은 남아 있다');

  // 구 원장(PR #177 스키마 — grantedOrders·permanentOrders 필드 없음)에서 복원
  const old = sanitizeOrderLedger({
    processed: ['AD-OLD', 'C-1'],
    grantedByOrder: { 'AD-OLD': 0, 'C-1': 300 },
    skuByOrder: { 'AD-OLD': 'ad_free_pass', 'C-1': 'stamp_300' },
    refundedOrders: ['R-1'],
    lastReconciledAtIso: '',
  });
  assert.deepEqual(old.grantedOrders, ['AD-OLD', 'C-1'], '구 원장은 processed ∪ grantedByOrder 키에서 grantedOrders 를 복원');
  assert.deepEqual(old.permanentOrders, ['AD-OLD'], '비소모품 주문은 permanentOrders 로 복원');
  assert.equal(activeEntitlements(old).adFree, true);
  assert.equal(isOrderGranted(old, 'C-1'), true);
});

test('회귀(PR #177 Major ①) — orderId 정규화: 넓힌 문자셋(/·+·=·@ 허용) · 길이 128 상한 · 공백·제어문자·예약 키 거부', () => {
  assert.equal(normalizeOrderId('ord/1+abc='), 'ord/1+abc=');
  assert.equal(normalizeOrderId('  user@example:order-1_2.3  '), 'user@example:order-1_2.3');
  assert.equal(normalizeOrderId('A'.repeat(128)).length, 128);
  assert.equal(normalizeOrderId('A'.repeat(129)), '', '길이 상한 128자 초과 거부');
  for (const bad of ['', '   ', 'has space', 'line\nbreak', 'tab\tchar', '한글주문', '__proto__', 'constructor', 'prototype', null, undefined, 42]) {
    assert.equal(normalizeOrderId(bad), '', `거부돼야 한다: ${String(bad)}`);
  }
});

/* ───────────────────────── ⑤ 지급 — flush 성공 후에만 확정 ───────────────────────── */

test('grantPurchase — 우표 인앱결제 지급: 우표·원장 기록, flush 성공 후 확정 · 두 번째 호출은 멱등', async () => {
  freshStorage();
  const save = newSave();
  assert.equal(await save.grantPurchase('stamp_300', 'ORD-1'), true);
  assert.equal(save.data.commemorativeStamps, 300);
  const ledger = save.getOrderLedger();
  assert.ok(ledger.processed.includes('ORD-1'));
  assert.equal(ledger.grantedByOrder['ORD-1'], 300);
  assert.equal(ledger.skuByOrder['ORD-1'], 'stamp_300');
  const stored = JSON.parse(AppStorage.getItem(ORDERS_STORAGE_KEY)!);
  assert.deepEqual(stored.processed, ['ORD-1']);
  assert.equal(stored.grantedByOrder['ORD-1'], 300);
  // 같은 주문을 다시 지급해도 우표가 늘지 않는다
  assert.equal(await save.grantPurchase('stamp_300', 'ORD-1'), true);
  assert.equal(save.data.commemorativeStamps, 300);
  // 모르는 sku·빈 주문번호는 거부
  assert.equal(await save.grantPurchase('stamp_10000', 'ORD-X'), false);
  assert.equal(await save.grantPurchase('stamp_300', ''), false);
  assert.equal(save.data.commemorativeStamps, 300);
});

test('grantPurchase — 비소모품 지급: 광고 제거 패스 · 스타터 팩(우표 1,500 + 광고 제거)', async () => {
  freshStorage();
  const save = newSave();
  assert.equal(await save.grantPurchase('ad_free_pass', 'ORD-AD'), true);
  assert.equal(save.hasAdFree(), true);
  assert.deepEqual(save.data.purchases, { adFree: true, starterPack: false, stampBoost: false });
  assert.equal(save.data.commemorativeStamps, 0);
  assert.equal(save.getOrderLedger().grantedByOrder['ORD-AD'], 0);

  freshStorage();
  const save2 = newSave();
  assert.equal(await save2.grantPurchase('starter_pack', 'ORD-SP'), true);
  assert.deepEqual(save2.data.purchases, { adFree: true, starterPack: true, stampBoost: false });
  assert.equal(save2.data.commemorativeStamps, 1500);
  assert.equal(save2.getOrderLedger().grantedByOrder['ORD-SP'], 1500);
});

test('grantPurchase(하크 Major 1) — flush 실패 시 메모리 지급을 되돌리고 false · 복구 후 재시도에서 한 번만 지급', async () => {
  let failing = true;
  freshStorage({ shouldFailSet: () => failing });
  const save = newSave();
  assert.equal(await save.grantPurchase('stamp_1000', 'ORD-F'), false);
  // 롤백 — 우표·권한·원장 모두 지급 전
  assert.equal(save.data.commemorativeStamps, 0);
  assert.deepEqual(save.data.purchases, { adFree: false, starterPack: false, stampBoost: false });
  const ledger = save.getOrderLedger();
  assert.equal(ledger.processed.includes('ORD-F'), false);
  assert.equal(ledger.grantedByOrder['ORD-F'], undefined);
  assert.equal(AppStorage.getItem(ORDERS_STORAGE_KEY)?.includes('ORD-F') ?? false, false, '실패한 지급이 원장에 남았다');

  failing = false;
  assert.equal(await save.grantPurchase('stamp_1000', 'ORD-F'), true);
  assert.equal(save.data.commemorativeStamps, 1000, '재시도에서 한 번만 지급된다');
  assert.equal(save.getOrderLedger().grantedByOrder['ORD-F'], 1000);
  // 재시도 뒤 같은 주문이 다시 와도 늘지 않는다
  assert.equal(await save.grantPurchase('stamp_1000', 'ORD-F'), true);
  assert.equal(save.data.commemorativeStamps, 1000);
});

test('grantPurchase(하크 Major 1) — 원장·세이브는 flush 가 끝나야 백엔드에 기록된다(비동기 백엔드)', async () => {
  const backend = freshStorage({ delayMs: 10 });
  const save = newSave();
  const pending = save.grantPurchase('stamp_3000', 'ORD-A');
  // 호출 직후 — 메모리는 반영됐지만 백엔드 기록은 아직(flush 대기 중)
  assert.equal(save.data.commemorativeStamps, 3000);
  assert.equal(backend.store.has(ORDERS_STORAGE_KEY), false);
  assert.equal(await pending, true);
  assert.ok(backend.store.get(ORDERS_STORAGE_KEY)!.includes('ORD-A'));
  assert.ok(backend.store.get('iap_save_' + seq)!.includes('3000'));
});

/* ───────────────────────── ⑥ 환불 회수 ───────────────────────── */

test('revokePurchase(하크 Major 3) — 환불 회수: 지급 우표 차감 · 같은 주문은 한 번만 · 보유분 부족 시 0 에서 멈춤', async () => {
  freshStorage();
  const save = newSave();
  await save.grantPurchase('stamp_300', 'ORD-R');
  save.data.commemorativeStamps = 350; // 지급 300 + 다른 우표 50
  save.save();
  assert.equal(await save.revokePurchase('ORD-R', 'stamp_300'), true);
  assert.equal(save.data.commemorativeStamps, 50);
  assert.ok(save.getOrderLedger().refundedOrders.includes('ORD-R'));
  // 같은 주문을 다시 회수해도 또 차감하지 않는다
  assert.equal(await save.revokePurchase('ORD-R', 'stamp_300'), true);
  assert.equal(save.data.commemorativeStamps, 50);
  // 환불된 주문은 다시 지급되지 않는다
  assert.equal(await save.grantPurchase('stamp_300', 'ORD-R'), false);
  assert.equal(save.data.commemorativeStamps, 50);

  // 보유분이 부족하면 0 에서 멈춘다(음수 금지)
  await save.grantPurchase('stamp_1000', 'ORD-R2');
  save.data.commemorativeStamps = 100; // 다 써 버린 상태
  save.save();
  assert.equal(await save.revokePurchase('ORD-R2', 'stamp_1000'), true);
  assert.equal(save.data.commemorativeStamps, 0);
  assert.equal(await save.revokePurchase('ORD-R2', 'stamp_1000'), true);
  assert.equal(save.data.commemorativeStamps, 0);
});

test('revokePurchase — 영구 상품 환불 회수: 남은 유효 주문으로 purchases 재계산', async () => {
  freshStorage();
  const save = newSave();
  await save.grantPurchase('ad_free_pass', 'ORD-AD');
  await save.grantPurchase('starter_pack', 'ORD-SP');
  save.data.commemorativeStamps = 1500;
  save.save();
  // 광고 제거 패스만 환불 → 스타터 팩이 광고 제거를 포함하므로 adFree 유지
  assert.equal(await save.revokePurchase('ORD-AD', 'ad_free_pass'), true);
  assert.deepEqual(save.data.purchases, { adFree: true, starterPack: true, stampBoost: false });
  assert.equal(save.data.commemorativeStamps, 1500, '광고 제거 패스는 우표를 지급하지 않는다');
  // 스타터 팩 환불 → 스타터 팩·광고 제거 권한 모두 회수, 우표 1,500 차감
  assert.equal(await save.revokePurchase('ORD-SP', 'starter_pack'), true);
  assert.deepEqual(save.data.purchases, { adFree: false, starterPack: false, stampBoost: false });
  assert.equal(save.data.commemorativeStamps, 0);
  assert.equal(save.hasAdFree(), false);
});

test('revokePurchase — flush 실패 시 환불 회수가 롤백된다(차감·권한·원장 모두 이전 상태)', async () => {
  let failing = false;
  freshStorage({ shouldFailSet: () => failing });
  const save = newSave();
  await save.grantPurchase('ad_free_pass', 'ORD-AD');
  save.data.commemorativeStamps = 300;
  save.data.purchases!.adFree = true;
  save.save();
  failing = true;
  assert.equal(await save.revokePurchase('ORD-AD', 'ad_free_pass'), false);
  assert.equal(save.data.purchases!.adFree, true, 'flush 실패 뒤 권한이 되돌아오지 않았다');
  assert.equal(save.getOrderLedger().refundedOrders.includes('ORD-AD'), false);
  assert.equal(save.data.commemorativeStamps, 300);
  failing = false;
  assert.equal(await save.revokePurchase('ORD-AD', 'ad_free_pass'), true);
  assert.equal(save.data.purchases!.adFree, false);
});

/* ───────────────────────── ⑥-1 회귀(PR #177 사후 판정 Major ①②) ───────────────────────── */

test('회귀(PR #177 Major ①) — 문자셋이 넓어진 orderId(/·+·=)는 원장에 기록 · 재지급 0 · 환불 회수도 기록 · 기록 불가 ID 는 부작용 없이 거부', async () => {
  freshStorage();
  const save = newSave();
  const weirdId = 'ord/1+abc=';
  assert.equal(await save.grantPurchase('stamp_300', weirdId), true);
  assert.equal(save.data.commemorativeStamps, 300);
  const ledger = save.getOrderLedger();
  assert.ok(ledger.processed.includes(weirdId));
  assert.ok(ledger.grantedOrders.includes(weirdId));
  assert.equal(ledger.grantedByOrder[weirdId], 300);
  assert.equal(ledger.skuByOrder[weirdId], 'stamp_300');
  assert.equal(isOrderGranted(ledger, weirdId), true);
  const stored = JSON.parse(AppStorage.getItem(ORDERS_STORAGE_KEY)!);
  assert.ok(stored.grantedOrders.includes(weirdId));
  // 같은 주문을 다시 지급해도 우표가 늘지 않는다(재현: 2회 지급 300→600장)
  assert.equal(await save.grantPurchase('stamp_300', weirdId), true);
  assert.equal(save.data.commemorativeStamps, 300);
  // 대조에서도 이미 지급으로 잡혀 재지급 0
  const rec = await save.reconcileOrders([{ orderId: weirdId, sku: 'stamp_300', status: 'COMPLETED' }]);
  assert.deepEqual(rec.granted, []);
  assert.equal(save.data.commemorativeStamps, 300);
  // 환불 회수도 같은 orderId 로 기록된다(무음 실패 0)
  assert.equal(await save.revokePurchase(weirdId, 'stamp_300'), true);
  assert.ok(save.getOrderLedger().refundedOrders.includes(weirdId));
  assert.equal(save.data.commemorativeStamps, 0);
  assert.equal(await save.revokePurchase(weirdId, 'stamp_300'), true);
  assert.equal(save.data.commemorativeStamps, 0, '같은 환불을 다시 처리해도 또 차감하지 않는다');
  assert.equal(await save.grantPurchase('stamp_300', weirdId), false, '환불된 주문은 다시 지급하지 않는다');
  assert.equal(save.data.commemorativeStamps, 0);

  // 기록할 수 없는 orderId — 지급·회수 모두 false, 부작용 0
  freshStorage();
  const s2 = newSave();
  s2.data.commemorativeStamps = 42;
  s2.save();
  const badIds = ['x'.repeat(129), 'has space', 'line\nbreak', '__proto__', 'constructor', 'prototype'];
  for (const bad of badIds) {
    assert.equal(await s2.grantPurchase('stamp_300', bad), false, `지급 거부돼야 한다: ${JSON.stringify(bad)}`);
  }
  assert.equal(s2.data.commemorativeStamps, 42, '기록 불가 orderId 로 우표가 지급됐다');
  assert.deepEqual(s2.data.purchases, { adFree: false, starterPack: false, stampBoost: false });
  assert.equal(hasAnyOrderHistory(s2.getOrderLedger()), false);
  assert.equal(s2.getOrderLedger().processed.length, 0);
  assert.equal(AppStorage.getItem(ORDERS_STORAGE_KEY), null, '기록 불가 주문이 원장에 쓰였다');
  for (const bad of badIds) {
    assert.equal(await s2.revokePurchase(bad, 'stamp_300'), false, `회수 거부돼야 한다: ${JSON.stringify(bad)}`);
  }
  assert.equal(s2.data.commemorativeStamps, 42);
  assert.equal(s2.getOrderLedger().refundedOrders.length, 0);
  // 대조에서도 기록 불가 주문은 건너뛴다(부작용 없음)
  const skipped = await s2.reconcileOrders([
    { orderId: 'has space', sku: 'stamp_300', status: 'COMPLETED' },
    { orderId: 'x'.repeat(129), sku: 'stamp_300', status: 'REFUNDED' },
  ]);
  assert.deepEqual(skipped.granted, []);
  assert.deepEqual(skipped.revoked, []);
  assert.deepEqual(skipped.failed, []);
  assert.equal(skipped.skipped, 2);
  assert.equal(s2.data.commemorativeStamps, 42);
  // 128자 경계는 허용
  assert.equal(await s2.grantPurchase('stamp_300', 'A'.repeat(128)), true);
  assert.equal(s2.data.commemorativeStamps, 342);
});

test('회귀(PR #177 Major ②) — 비소모품 주문 뒤 우표 주문 205건: 광고 제거·기지급 기록 유지 · 환불 1건 뒤에도 유지 · reconcile 재지급 0', async () => {
  freshStorage();
  const save = newSave();
  assert.equal(await save.grantPurchase('ad_free_pass', 'AD-1'), true);
  for (let i = 0; i < 205; i++) {
    assert.equal(await save.grantPurchase('stamp_300', 'S-' + i), true);
  }
  const ledger = save.getOrderLedger();
  // 200건 상한은 최근 목록(processed)에만 작용한다
  assert.equal(ledger.processed.length, ORDERS_MAX_PROCESSED);
  assert.equal(ledger.processed.includes('AD-1'), false);
  assert.equal(ledger.grantedOrders.length, 206);
  assert.ok(ledger.permanentOrders.includes('AD-1'));
  // 영구 권한·기지급 기록이 살아 있다
  assert.equal(activeEntitlements(ledger).adFree, true);
  assert.equal(isOrderGranted(ledger, 'AD-1'), true);
  assert.equal(isOrderGranted(ledger, 'S-0'), true);
  assert.equal(save.hasAdFree(), true);
  assert.equal(save.data.commemorativeStamps, 205 * 300);

  // 이 상태에서 환불 1건 — 권한 재계산이 광고 제거를 지우지 않는다 · 해당 주문 우표 300 차감
  assert.equal(await save.revokePurchase('S-0', 'stamp_300'), true);
  assert.equal(save.data.commemorativeStamps, 204 * 300);
  assert.deepEqual(save.data.purchases, { adFree: true, starterPack: false, stampBoost: false });
  assert.equal(activeEntitlements(save.getOrderLedger()).adFree, true, '환불 1건 뒤 광고 제거가 지워졌다');

  // reconcile — 상한 밖으로 밀린 COMPLETED 주문도 전부 기지급으로 건너뛴다(재지급 0 · 우표 복제 0)
  const completed = [
    { orderId: 'AD-1', sku: 'ad_free_pass', status: 'COMPLETED' },
    ...Array.from({ length: 205 }, (_, i) => ({ orderId: 'S-' + i, sku: 'stamp_300', status: 'COMPLETED' })),
  ];
  const rec = await save.reconcileOrders(completed);
  assert.deepEqual(rec.granted, [], '상한 밖 COMPLETED 주문이 재지급됐다(우표 복제)');
  assert.deepEqual(rec.revoked, []);
  assert.equal(rec.skipped, 206);
  assert.equal(save.data.commemorativeStamps, 204 * 300);
  assert.deepEqual(save.data.purchases, { adFree: true, starterPack: false, stampBoost: false });

  // 광고 제거 패스 자체를 환불하면 그때만 권한이 회수된다(영구 주문도 여전히 조회·회수 가능)
  assert.equal(await save.revokePurchase('AD-1', 'ad_free_pass'), true);
  assert.equal(save.data.purchases!.adFree, false);
  assert.equal(save.data.commemorativeStamps, 204 * 300, '광고 제거 패스는 우표를 지급하지 않는다');
  // 환불된 영구 주문은 다시 지급되지 않는다
  const after = await save.reconcileOrders([{ orderId: 'AD-1', sku: 'ad_free_pass', status: 'COMPLETED' }]);
  assert.deepEqual(after.granted, []);
  assert.equal(save.data.purchases!.adFree, false);
});

/* ───────────────────────── ⑦ 대조 — 기기 변경 복원 · 환불 ───────────────────────── */

test('reconcileOrders(하크 Major 2·3) — 완료 주문 재지급(원장 재구성) · 이미 지급한 주문은 재지급 0 · 환불 회수 · 대조 시각', async () => {
  freshStorage();
  const save = newSave();
  // 새 기기(원장 비어 있음) — 예전에 산 완료 주문들이 내려온다
  const summary = await save.reconcileOrders([
    { orderId: 'OLD-1', sku: 'stamp_300', status: 'COMPLETED' },
    { orderId: 'OLD-2', sku: 'ad_free_pass', status: 'COMPLETED' },
    { orderId: 'OLD-3', sku: 'starter_pack', status: 'COMPLETED' },
    { orderId: 'OLD-4', sku: 'stamp_boost_pass', status: 'COMPLETED' }, // 2차 후보·모르는 sku → 건너뜀
  ]);
  assert.deepEqual(summary.granted.sort(), ['OLD-1', 'OLD-2', 'OLD-3']);
  assert.equal(summary.skipped, 1);
  assert.equal(save.data.commemorativeStamps, 300 + 1500);
  assert.deepEqual(save.data.purchases, { adFree: true, starterPack: true, stampBoost: false });
  assert.equal(save.getOrderLedger().grantedByOrder['OLD-1'], 300);
  assert.ok(save.getOrderLedger().lastReconciledAtIso.length > 0);
  // 다시 대조해도 재지급하지 않는다(우표 무한 복제 방지)
  const again = await save.reconcileOrders([
    { orderId: 'OLD-1', sku: 'stamp_300', status: 'COMPLETED' },
    { orderId: 'OLD-2', sku: 'ad_free_pass', status: 'COMPLETED' },
  ]);
  assert.equal(again.granted.length, 0);
  assert.equal(again.skipped, 2);
  assert.equal(save.data.commemorativeStamps, 1800);
  // 환불된 주문 — 우표 300 차감·원장에 환불 기록, 두 번째 대조에서 중복 차감 0
  const refunded = await save.reconcileOrders([{ orderId: 'OLD-1', sku: 'stamp_300', status: 'REFUNDED' }]);
  assert.deepEqual(refunded.revoked, ['OLD-1']);
  assert.equal(save.data.commemorativeStamps, 1500);
  const refundAgain = await save.reconcileOrders([{ orderId: 'OLD-1', sku: 'stamp_300', status: 'REFUNDED' }]);
  assert.equal(refundAgain.revoked.length, 0);
  assert.equal(refundAgain.skipped, 1);
  assert.equal(save.data.commemorativeStamps, 1500);
  // 환불된 주문은 나중에 완료로 다시 와도 지급하지 않는다
  const completedAfterRefund = await save.reconcileOrders([{ orderId: 'OLD-1', sku: 'stamp_300', status: 'COMPLETED' }]);
  assert.equal(completedAfterRefund.granted.length, 0);
  assert.equal(save.data.commemorativeStamps, 1500);
});

test('reconcileOrders — 지급 적이 없는 환불 주문은 차감 0 으로 기록만 하고, 이후 완료로 와도 지급하지 않는다', async () => {
  freshStorage();
  const save = newSave();
  save.data.commemorativeStamps = 77;
  save.save();
  const res = await save.reconcileOrders([{ orderId: 'GHOST-1', sku: 'stamp_1000', status: 'REFUNDED' }]);
  assert.deepEqual(res.revoked, ['GHOST-1']);
  assert.equal(save.data.commemorativeStamps, 77, '지급한 적 없는 주문은 차감하지 않는다');
  assert.ok(save.getOrderLedger().refundedOrders.includes('GHOST-1'));
  const later = await save.reconcileOrders([{ orderId: 'GHOST-1', sku: 'stamp_1000', status: 'COMPLETED' }]);
  assert.equal(later.granted.length, 0);
  assert.equal(save.data.commemorativeStamps, 77);
});

/* ───────────────────────── ⑧ importCode — 주문 이력이 있는 기기 ───────────────────────── */

test('importCode — 우표 묶음만 산 기기(원장 이력 있음·purchases 전부 false)도 가져온 코드로 우표 잔액을 덮지 않는다', async () => {
  freshStorage();
  const payer = newSave();
  await payer.grantPurchase('stamp_300', 'ORD-P1'); // 300장 보유 · purchases 는 모두 false
  assert.deepEqual(payer.data.purchases, { adFree: false, starterPack: false, stampBoost: false });
  assert.equal(payer.data.commemorativeStamps, 300);

  // 다른 기기의 진행 코드(우표 999,999장 · v8 코드)를 만든다
  const other = newSave();
  other.data.commemorativeStamps = 999999;
  other.save();
  const code = other.exportCode();

  payer.importCode(code);
  assert.equal(payer.data.commemorativeStamps, 300, '가져온 코드의 우표 잔액으로 덮였다(복제 가능)');
  assert.equal(payer.data.purchases!.adFree, false);
});

/* ───────────────────────── ⑨ ShopController · 상품 카드 ───────────────────────── */

test('상품 카드 — 1차 5 SKU 순서(패스 → 우표) · 콘솔에 없는 SKU 제외 · 보유 상태와 「광고 제거 이미 보유」 배지', () => {
  const products = [
    ...DEFAULT_PRODUCTS,
    { sku: 'stamp_10000', displayName: '미래 상품', displayAmount: '27,500원' }, // 2차 후보 → 노출 안 함
  ];
  const views = buildShopProductViews(products, { adFree: false, starterPack: false, stampBoost: false });
  assert.deepEqual(views.map((v) => v.sku), ['ad_free_pass', 'starter_pack', 'stamp_300', 'stamp_1000', 'stamp_3000']);
  assert.deepEqual(views.map((v) => v.definition.category), ['pass', 'pass', 'stamps', 'stamps', 'stamps']);
  assert.equal(views[0].owned, false);
  assert.equal(views[0].adFreeAlreadyOwned, false);
  assert.equal(views[2].consumable, true);
  assert.equal(views[2].owned, false);

  // 광고 제거 패스 보유 → 스타터 팩 카드에 「광고 제거 이미 보유」 배지, 광고 제거 패스는 「구매 완료」
  const withAdFree = buildShopProductViews(products, { adFree: true, starterPack: false, stampBoost: false });
  assert.equal(withAdFree[0].owned, true);
  assert.equal(withAdFree[1].owned, false);
  assert.equal(withAdFree[1].adFreeAlreadyOwned, true);
  // 스타터 팩 보유 → 스타터 팩 카드도 「구매 완료」
  const withStarter = buildShopProductViews(products, { adFree: true, starterPack: true, stampBoost: false });
  assert.equal(withStarter[0].owned, true);
  assert.equal(withStarter[1].owned, true);
  // 서버가 아는 SKU 만 내려오면 그 SKU 만 그린다
  const partial = buildShopProductViews(DEFAULT_PRODUCTS.slice(2, 3), null);
  assert.deepEqual(partial.map((v) => v.sku), ['stamp_300']);
});

test('ShopController — 미지원 환경: isSupported=false · 결제/복구는 no-op · 상품 목록 없음', async () => {
  resetIapForTests();
  freshStorage();
  const save = newSave();
  const shop = new ShopController(save);
  assert.equal(shop.isSupported(), false);
  assert.equal(await shop.loadProducts(), false);
  assert.deepEqual(shop.getProductViews(), []);
  assert.equal((await shop.purchase('stamp_300')).status, 'unsupported');
  assert.equal(await shop.runRecovery(), null);
  resetIapForTests();
});

test('ShopController — 결제 흐름: grantPurchase 로 지급(flush 후) → success · 이미 보유한 비소모품은 결제 전 차단', async () => {
  resetIapForTests();
  freshStorage();
  const mock = makeMockIap();
  enableIap(mock);
  const save = newSave();
  let changed = 0;
  const shop = new ShopController(save, { onPurchasesChanged: () => { changed++; } });
  assert.equal(shop.isSupported(), true);
  assert.equal(await shop.loadProducts(), true);
  assert.equal(shop.getProductViews().length, 5);
  assert.equal(shop.getProductsError(), null);

  // 우표 300 결제 — SDK 가 지급 콜백을 부른 뒤 success 이벤트를 보낸다
  const pending = shop.purchase('stamp_300');
  assert.equal(shop.isPurchasing(), true);
  assert.equal(mock.purchaseCalls.length, 1);
  const call = mock.purchaseCalls[0];
  assert.equal(call.options.sku, 'stamp_300');
  const granted = await call.options.processProductGrant({ orderId: 'ORD-SHOP-1' });
  assert.equal(granted, true);
  call.onEvent({ type: 'success', data: { orderId: 'ORD-SHOP-1' } });
  const result = await pending;
  assert.equal(result.status, 'success');
  assert.equal(result.orderId, 'ORD-SHOP-1');
  assert.equal(shop.isPurchasing(), false);
  assert.equal(save.data.commemorativeStamps, 300);
  assert.ok(save.getOrderLedger().processed.includes('ORD-SHOP-1'));
  assert.ok(changed >= 1);
  assert.equal(mock.cleanupCount, 1);

  // 광고 제거 패스 결제 → 보유 뒤에는 결제 버튼이 아니라 already-owned 로 막힌다
  const p2 = shop.purchase('ad_free_pass');
  const call2 = mock.purchaseCalls[1];
  assert.equal(call2.options.sku, 'ad_free_pass');
  assert.equal(await call2.options.processProductGrant({ orderId: 'ORD-SHOP-AD' }), true);
  call2.onEvent({ type: 'success', data: { orderId: 'ORD-SHOP-AD' } });
  assert.equal((await p2).status, 'success');
  assert.equal(save.hasAdFree(), true);
  const before = mock.purchaseCalls.length;
  const again = await shop.purchase('ad_free_pass');
  assert.equal(again.status, 'already-owned');
  assert.equal(shop.getLastErrorCode(), IAP_ERROR_ITEM_ALREADY_OWNED);
  assert.equal(mock.purchaseCalls.length, before, '보유한 상품은 SDK 결제를 부르지 않는다');
  assert.equal(shop.getProductViews()[0].owned, true);
  resetIapForTests();
});

test('ShopController — 결제 오류: USER_CANCELED 는 조용히 · 오류 코드별 안내 문구 키 · 모르는 SKU 거부', async () => {
  resetIapForTests();
  freshStorage();
  const mock = makeMockIap();
  enableIap(mock);
  const save = newSave();
  const shop = new ShopController(save);
  assert.equal(shopErrorMessageKey(IAP_ERROR_USER_CANCELED), null);
  assert.equal(shopErrorMessageKey(IAP_ERROR_ITEM_ALREADY_OWNED), '이미 구매한 상품입니다.');
  assert.equal(shopErrorMessageKey(IAP_ERROR_KOREAN_ACCOUNT_ONLY), '한국 계정에서만 구매할 수 있습니다.');
  assert.equal(shopErrorMessageKey(IAP_ERROR_UNSUPPORTED_APP_VERSION), '토스 앱을 최신 버전으로 업데이트해 주세요.');
  assert.equal(shopErrorMessageKey(IAP_ERROR_PAYMENT_PENDING), '결제가 처리 중입니다. 잠시 후 다시 확인해 주세요.');
  assert.equal(shopErrorMessageKey('WHATEVER'), '결제를 완료하지 못했습니다. 잠시 후 다시 시도해 주세요.');
  assert.equal((await shop.purchase('stamp_999')).status, 'unknown-sku');

  const pending = shop.purchase('stamp_1000');
  mock.purchaseCalls[0].onError({ code: 'USER_CANCELED', message: 'canceled' });
  const canceled = await pending;
  assert.equal(canceled.status, 'canceled');
  assert.equal(shopErrorMessageKey(canceled.error?.code), null);
  assert.equal(save.data.commemorativeStamps, 0);
  assert.equal(shop.isPurchasing(), false);

  const pending2 = shop.purchase('stamp_1000');
  mock.purchaseCalls[1].onError({ error: { code: 'KOREAN_ACCOUNT_ONLY', message: 'only korean' } });
  const failed = await pending2;
  assert.equal(failed.status, 'failed');
  assert.equal(failed.error?.code, IAP_ERROR_KOREAN_ACCOUNT_ONLY);
  assert.equal(save.data.commemorativeStamps, 0);
  // 결제 오류 뒤에도 다시 결제할 수 있다(잠금 해제)
  const pending3 = shop.purchase('stamp_1000');
  mock.purchaseCalls[2].onEvent({ type: 'success', data: { orderId: 'ORD-OK' } });
  assert.equal((await pending3).status, 'success');
  resetIapForTests();
});

test('ShopController.runRecovery — 미결 주문 지급 → completeProductGrant · 완료/환불 주문 대조 · 한 번만 실행', async () => {
  resetIapForTests();
  freshStorage();
  const mock = makeMockIap({
    pendingOrders: [{ orderId: 'PEND-1', sku: 'stamp_1000' }],
    pages: [{
      hasNext: false, nextKey: null, orders: [
        { orderId: 'DONE-1', sku: 'ad_free_pass', status: 'COMPLETED' },
        { orderId: 'REF-1', sku: 'stamp_300', status: 'REFUNDED' },
      ],
    }],
  });
  enableIap(mock);
  const save = newSave();
  save.data.commemorativeStamps = 500;
  save.save();
  const shop = new ShopController(save);
  const report = await shop.runRecovery();
  assert.ok(report);
  assert.deepEqual(report!.pendingGranted, ['PEND-1']);
  assert.deepEqual(report!.pendingFailed, []);
  assert.deepEqual(mock.completedGrants, ['PEND-1']);
  assert.equal(save.data.commemorativeStamps, 1500); // 500 + 1,000 (미결 지급) — REF-1 은 지급한 적 없어 차감 0
  assert.equal(save.hasAdFree(), true);
  assert.ok(save.getOrderLedger().processed.includes('PEND-1'));
  assert.ok(save.getOrderLedger().processed.includes('DONE-1'));
  assert.ok(save.getOrderLedger().refundedOrders.includes('REF-1'));
  assert.equal(report!.reconciledOrders, 2);

  // 두 번째 호출은 이미 실행됨 → 아무 것도 하지 않는다
  const again = await shop.runRecovery();
  assert.equal(again, report);
  assert.equal(mock.completedGrants.length, 1);
  assert.equal(save.data.commemorativeStamps, 1500);
  resetIapForTests();
});

test('ShopController.runRecovery — 지급이 실패(flush 실패)하면 completeProductGrant 를 부르지 않고 pendingFailed 로 남긴다', async () => {
  resetIapForTests();
  freshStorage({ shouldFailSet: () => true });
  const mock = makeMockIap({ pendingOrders: [{ orderId: 'PEND-F', sku: 'stamp_300' }], pages: [{ hasNext: false, nextKey: null, orders: [] }] });
  enableIap(mock);
  const save = newSave();
  const shop = new ShopController(save);
  const report = await shop.runRecovery();
  assert.deepEqual(report!.pendingGranted, []);
  assert.deepEqual(report!.pendingFailed, ['PEND-F']);
  assert.deepEqual(mock.completedGrants, []);
  assert.equal(save.data.commemorativeStamps, 0);
  resetIapForTests();
});

test('회귀(PR #177 Minor ①) — ShopController.runRecovery 가 페이지 상한 절단 여부를 report.historyTruncated 에 남긴다', async () => {
  resetIapForTests();
  freshStorage();
  const mock = makeMockIap({
    pages: Array.from({ length: IAP_MAX_ORDER_PAGES }, (_, i) => ({
      hasNext: true, nextKey: 'k' + (i + 1),
      orders: [{ orderId: 'H-' + i, sku: 'stamp_300', status: 'COMPLETED' }],
    })),
  });
  enableIap(mock);
  const origWarn = console.warn;
  const warns: string[] = [];
  console.warn = (...args: unknown[]) => { warns.push(args.map(String).join(' ')); };
  try {
    const save = newSave();
    const shop = new ShopController(save);
    const report = await shop.runRecovery();
    assert.equal(report!.historyTruncated, true, '상한 절단이 보고에 남지 않았다');
    assert.equal(report!.reconciledOrders, IAP_MAX_ORDER_PAGES);
    assert.ok(warns.some((w) => w.includes('truncated')), '절단 경고가 없다');
    assert.equal(save.data.commemorativeStamps, IAP_MAX_ORDER_PAGES * 300);
  } finally {
    console.warn = origWarn;
    resetIapForTests();
  }
});

/* ───────────────────────── ⑩ 광고 제거 패스 ↔ AdController ───────────────────────── */

test('광고 제거 패스 보유 — AdController 전면·배너 비노출, 보상형은 선택 시청 유지', async () => {
  freshStorage();
  const mock = makeMockIap();
  enableIap(mock);
  const save = newSave();
  const ad = new AdController(save);
  // 결제 전 — 2판 조건이면 전면 가능
  assert.equal(isAdFreeFromPurchases(save.data.purchases), false);
  assert.equal(canShowInterstitial({
    adFree: false, runsFinished: 2, lastInterstitialRun: 0, rewardedWatchedRecently: false, lastRunWasDaily: false,
    supported: true, restricted: false, noFillCooldown: false,
  }), true);
  // 광고 제거 패스 지급 → AdController 가 즉시 광고 제거 상태로 본다
  assert.equal(await save.grantPurchase('ad_free_pass', 'ORD-ADFREE'), true);
  assert.equal(ad.isAdFree(), true);
  assert.equal(isAdFreeFromPurchases(save.data.purchases), true);
  assert.equal(ad.canShowInterstitial(), false, '광고 제거 패스 보유 시 전면 0회');
  assert.equal(ad.syncBanner(true), false, '광고 제거 패스 보유 시 배너 부착 안 함');
  assert.equal(ad.getBannerState(), 'idle');
  // 보상형(부활·결과 2배)은 선택 시청 유지 — 정책 함수는 adFree 를 보지 않는다
  assert.equal(canOfferRewardedRevive({
    over: false, isDaily: false, usedInRun: false, showing: false, supported: true, restricted: false, noFillCooldown: false,
  }), true);
  assert.equal(ad.getReviveAdUsed(), false);
  // 스타터 팩만 있어도 같은 광고 제거 권한(광고 제거 포함)
  const save2 = newSave();
  await save2.grantPurchase('starter_pack', 'ORD-SP');
  assert.equal(new AdController(save2).isAdFree(), true);
  resetIapForTests();
});

/* ───────────────────────── ⑪ 정적 연결 — index.html · MenuController · GameScene · CSS ───────────────────────── */

test('index.html — 상점 화면(data-screen="shop") · 상점 버튼(기본 hidden) · 보유 우표 pill · 환불 안내 · 다시 시도 버튼', () => {
  assert.ok(html.includes('<section data-screen="shop" class="menu-screen shop-screen">'), '상점 화면 섹션이 없다');
  const btnAt = html.indexOf('id="btn-menu-shop"');
  assert.ok(btnAt > 0);
  const btn = html.slice(btnAt, html.indexOf('</button>', btnAt));
  assert.ok(btn.includes('class="v-item hidden"'), '상점 버튼은 인앱결제 지원 환경에서만 보이도록 기본 hidden 이어야 한다');
  assert.ok(btn.includes('<linearGradient id="tpob-gold-shop"'));
  assert.ok(btn.includes('data-i18n="상점"'));
  for (const id of ['shop-body', 'shop-stamps-count', 'shop-status', 'btn-shop-done']) {
    assert.ok(html.includes(`id="${id}"`), `#${id} 없음`);
  }
  assert.ok(html.includes('data-i18n="보유 우표"'));
  assert.ok(html.includes('기념 우표는 디지털 재화로 결제 즉시 지급됩니다.'));
  assert.ok(html.includes('data-i18n="편의 기능(영구 패스)"') === false, '섹션 문구는 ShopScreen 이 그린다(정적 중복 금지)');
});

test('연결 — MenuController shop 화면 · backEvent 라우팅 · GameScene 상점 초기화·복구 예약 · CSS shop 규칙', () => {
  assert.ok(menu.includes("shop: '기념 우표 상점'"));
  assert.ok(menu.includes("btnShop?.addEventListener('click', () => setScreen('shop'))"));
  assert.ok(menu.includes("btnShopDone?.addEventListener('click', () => setScreen('title'))"));
  assert.ok(menu.includes("currentScreen === 'journal' || currentScreen === 'shop'"));
  assert.ok(read('src/platform/screen.ts').includes("'journal' | 'shop'"));
  assert.ok(game.includes("import { ShopController } from './ShopController';"));
  assert.ok(game.includes('this.shop = new ShopController(this.save,'));
  assert.ok(game.includes('this.shopScreen = initShopScreen({'));
  assert.ok(game.includes('this.scheduleIapRecovery();'));
  assert.ok(game.includes('this.shop.getOrderLedger') === false, 'GameScene 이 주문 원장을 직접 만지지 않는다(컨트롤러 경유)');
  assert.ok(css.includes('body[data-app-mode="game"] #start-overlay[data-menu-screen="shop"] [data-screen="shop"]'));
  assert.ok(css.includes('.shop-buy-btn'));
  // ShopScreen 은 가격을 하드코딩하지 않는다 — displayAmount 를 그대로 쓴다
  assert.ok(shopScreen.includes('view.item.displayAmount'));
  assert.ok(!shopScreen.includes('4,400') && !shopScreen.includes('1,100원'));
  // 결제 중 BGM 정지·재개 연결
  assert.ok(shopScreen.includes('onPurchaseStart') && shopScreen.includes('onPurchaseEnd'));
});

test('i18n — 상점 문구 23키가 6개 언어 사전에 모두 있다(빈 값·한글 0)', () => {
  const keys = [
    '기념 우표 상점', '상점', '보유 우표', '상품 목록', '편의 기능(영구 패스)', '소모품(기념 우표)',
    '한 번 구매하면 계속 유지됩니다', '게임에서 바로 쓰는 기념 우표', '광고 제거 이미 보유', '구매 완료',
    '결제 진행 중…', '구매하기', '상품을 불러오는 중…', '상품을 불러오지 못했습니다.', '다시 시도',
    '구매가 완료되었습니다.', '이미 구매한 상품입니다.', '결제를 완료하지 못했습니다. 잠시 후 다시 시도해 주세요.',
    '한국 계정에서만 구매할 수 있습니다.', '토스 앱을 최신 버전으로 업데이트해 주세요.',
    '결제가 처리 중입니다. 잠시 후 다시 확인해 주세요.',
    '기념 우표로 스킬 트리와 배달원을 열거나, 우표를 더 받아 보세요',
    '기념 우표는 디지털 재화로 결제 즉시 지급됩니다. 환불이 확정되면 해당 주문으로 지급된 우표는 보유분에서 차감되며, 보유분이 부족하면 0장에서 차감이 멈춥니다.',
  ];
  const HANGUL = /[\uAC00-\uD7A3]/;
  for (const l of ['en', 'zh-CN', 'ja', 'ru', 'es', 'pt-BR']) {
    const dict = JSON.parse(read(`src/i18n/locales/${l}.json`)) as Record<string, string>;
    for (const k of keys) {
      assert.ok(k in dict, `${l} 사전에 상점 키 누락: ${k}`);
      assert.ok(dict[k].trim().length > 0, `${l} 빈 번역: ${k}`);
      assert.ok(!HANGUL.test(dict[k]), `${l} 번역에 한글이 남았다: ${k} → ${dict[k]}`);
    }
  }
});
