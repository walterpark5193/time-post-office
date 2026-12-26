/**
 * [MODULE: src/platform/iapCatalog.ts]
 * 앱인토스 인앱결제 1차 5 SKU 정의 — `iap-product-plan.md` §0 「1차 출시 5 SKU (확정)」.
 *
 *  · 편의 기능(영구 패스 · NON_CONSUMABLE) 2종 — `ad_free_pass`(광고 제거 패스, 4,400원) ·
 *    `starter_pack`(첫 배달 스타터 팩, 5,500원 · 기념 우표 1,500장 + 광고 제거)
 *  · 소모품(기념 우표 · CONSUMABLE) 3종 — `stamp_300`(1,100원) · `stamp_1000`(3,300원) · `stamp_3000`(8,800원)
 *  · 2차 후보(`stamp_boost_pass` · `stamp_10000`)는 여기 없다 — 콘솔 미등록이라 `getProductItemList`
 *    응답에도 없고, 상점은 이 표에 없는 SKU 를 그리지 않는다.
 *  · 가격(공급가·판매가)은 콘솔 등록 기준값을 **참고용**으로만 둔다. 화면에는 `getProductItemList`
 *    응답의 `displayAmount` 를 그대로 쓴다(가격을 코드에서 그리지 않음 — iap-product-plan §5.2).
 *  · 지급 내용(기념 우표 수 · 광고 제거 패스 · 스타터 팩)은 여기가 유일한 근거다. 지급·환불 회수·
 *    권한 재계산(OrderLedger · SaveManager)이 모두 이 표를 읽는다.
 */

/** 1차 출시 5 SKU id — 앱인토스 콘솔에 등록하는 상품 ID */
export const IAP_SKU_IDS = ['ad_free_pass', 'starter_pack', 'stamp_300', 'stamp_1000', 'stamp_3000'] as const;
export type IapSkuId = (typeof IAP_SKU_IDS)[number];

/** 상품 유형(앱인토스): 소모품 / 비소모품 */
export type IapProductType = 'CONSUMABLE' | 'NON_CONSUMABLE';
/** 상점 화면 섹션 구분(Gemini 의견 — iap-product-plan §5.2) */
export type IapProductCategory = 'pass' | 'stamps';

export interface IapSkuDefinition {
  readonly sku: IapSkuId;
  readonly type: IapProductType;
  readonly category: IapProductCategory;
  /** 이 상품으로 지급하는 기념 우표 수(비소모품 광고 제거 패스는 0) */
  readonly stamps: number;
  /** 광고 제거 패스 권한을 주는가(스타터 팩은 광고 제거를 포함한다) */
  readonly grantsAdFree: boolean;
  /** 첫 배달 스타터 팩 권한(1회 한정 비소모품)을 주는가 */
  readonly grantsStarterPack: boolean;
  /** 콘솔 등록 기준 공급가(원) — 참고용 */
  readonly supplyPriceKrw: number;
  /** 콘솔 자동 계산 판매가 = 공급가 + VAT 10%(원) — 참고용 */
  readonly salePriceKrw: number;
}

/** 1차 5 SKU — iap-product-plan.md §0 확정표 */
export const IAP_SKUS: Readonly<Record<IapSkuId, IapSkuDefinition>> = Object.freeze({
  ad_free_pass: Object.freeze({
    sku: 'ad_free_pass', type: 'NON_CONSUMABLE', category: 'pass',
    stamps: 0, grantsAdFree: true, grantsStarterPack: false,
    supplyPriceKrw: 4000, salePriceKrw: 4400,
  }),
  starter_pack: Object.freeze({
    sku: 'starter_pack', type: 'NON_CONSUMABLE', category: 'pass',
    stamps: 1500, grantsAdFree: true, grantsStarterPack: true,
    supplyPriceKrw: 5000, salePriceKrw: 5500,
  }),
  stamp_300: Object.freeze({
    sku: 'stamp_300', type: 'CONSUMABLE', category: 'stamps',
    stamps: 300, grantsAdFree: false, grantsStarterPack: false,
    supplyPriceKrw: 1000, salePriceKrw: 1100,
  }),
  stamp_1000: Object.freeze({
    sku: 'stamp_1000', type: 'CONSUMABLE', category: 'stamps',
    stamps: 1000, grantsAdFree: false, grantsStarterPack: false,
    supplyPriceKrw: 3000, salePriceKrw: 3300,
  }),
  stamp_3000: Object.freeze({
    sku: 'stamp_3000', type: 'CONSUMABLE', category: 'stamps',
    stamps: 3000, grantsAdFree: false, grantsStarterPack: false,
    supplyPriceKrw: 8000, salePriceKrw: 8800,
  }),
});

/** 상점 화면 노출 순서(섹션 pass → stamps, 각 섹션은 이 순서) */
export const IAP_SKU_ORDER: readonly IapSkuId[] = Object.freeze([
  'ad_free_pass', 'starter_pack', 'stamp_300', 'stamp_1000', 'stamp_3000',
]);

/** sku 문자열 → 정의. 모르는 sku(2차 후보·콘솔 전용 상품 등)는 null */
export function getIapSku(sku: string | null | undefined): IapSkuDefinition | null {
  if (typeof sku !== 'string') return null;
  const key = sku.trim();
  return (IAP_SKU_IDS as readonly string[]).includes(key)
    ? IAP_SKUS[key as IapSkuId]
    : null;
}

/** sku 가 1차 5 SKU 중 하나인지 */
export function isKnownIapSku(sku: string | null | undefined): boolean {
  return getIapSku(sku) !== null;
}

/** 환불 회수 시 그 주문이 지급했어야 하는 기념 우표 수 — 모르는 sku 는 0 */
export function skuStampAmount(sku: string | null | undefined): number {
  return getIapSku(sku)?.stamps ?? 0;
}

/** 소모품(기념 우표 묶음)인지 — 스타터 팩은 비소모품(1회 한정)이다 */
export function isConsumableSku(sku: string | null | undefined): boolean {
  return getIapSku(sku)?.type === 'CONSUMABLE';
}
