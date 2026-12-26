/**
 * [MODULE: src/ui/ShopScreen.ts]
 * 인앱결제 상점 화면 — `<section data-screen="shop">` (PR F · iap-product-plan §5.2).
 *
 *  · 진입: 타이틀 메뉴의 「상점」 버튼(#btn-menu-shop) → MenuController.setScreen('shop').
 *    인앱결제를 쓸 수 없는 환경(웹·PC · VITE_TOSS_IAP_LIVE 아님 · 브리지 없음)에서는 버튼 자체를 숨긴다.
 *  · 목록: `ShopController.loadProducts()` → 1차 5 SKU 만 `편의 기능(영구 패스)` /
 *    `소모품(기념 우표)` 두 섹션으로 나눠 그린다. 이름·설명·가격(displayAmount)·아이콘은
 *    `getProductItemList` 응답 값을 그대로 쓴다(가격을 코드에서 그리지 않는다).
 *  · 보유 중인 비소모품은 「구매 완료」 로 잠그고, 광고 제거 패스를 이미 보유하면 스타터 팩 카드에
 *    「광고 제거 이미 보유」 배지를 단다(iap-product-plan §4.1).
 *  · 결제: 버튼 → BGM 정지(onPurchaseStart) → `ShopController.purchase(sku)` →
 *    결과 문구를 화면 안(#shop-status)에 보여 주고 BGM 재개(onPurchaseEnd). 결제 중에는 버튼을 잠근다.
 *  · 금액·상태 문구는 이 화면 안에서만 알린다(토스트 없음 — PR #148 토스트 대정리 유지).
 */
import { onLocaleChange, t } from '../i18n';
import { MENU_SCREEN_EVENT } from './menuSelection';
import { shopErrorMessageKey, type ShopController, type ShopProductView } from '../game/ShopController';
import type { IapProductCategory } from '../platform/iapCatalog';

export interface ShopScreenDeps {
  controller: ShopController;
  /** 현재 보유 기념 우표 수(상점 상단 pill) */
  getStamps: () => number;
  /** 결제 흐름 시작 — BGM 정지(iap-product-plan §5.3 「결제 중 동작」) */
  onPurchaseStart?: () => void;
  /** 결제 흐름 종료 — BGM 재개 */
  onPurchaseEnd?: () => void;
}

export interface ShopScreenHandle {
  /** 상점 화면 진입 — 상품 목록을 다시 불러오고 그린다 */
  refresh: () => Promise<void>;
  /** 지금 화면을 다시 그린다(언어 전환·보유 권한 변경 뒤) */
  render: () => void;
  dispose: () => void;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  return node;
}

export function initShopScreen(deps: ShopScreenDeps): ShopScreenHandle {
  const { controller } = deps;
  let statusKey: string | null = null;
  let disposed = false;

  const shopButton = document.getElementById('btn-menu-shop');
  // 인앱결제 환경이 아니면 상점 입구를 아예 숨긴다(iap-product-plan §5.2)
  shopButton?.classList.toggle('hidden', !controller.isSupported());

  function setStatus(key: string | null): void {
    statusKey = key;
    const statusEl = document.getElementById('shop-status');
    if (!statusEl) return;
    statusEl.textContent = key ? t(key) : '';
    statusEl.classList.toggle('hidden', !key);
  }

  function updateStamps(): void {
    const stampsEl = document.getElementById('shop-stamps-count');
    if (stampsEl) stampsEl.textContent = String(Math.max(0, Math.floor(deps.getStamps())));
  }

  function buildSection(category: IapProductCategory, views: readonly ShopProductView[]): HTMLElement | null {
    const items = views.filter((v) => v.definition.category === category);
    if (items.length === 0) return null;
    const section = el('section', 'shop-section');
    section.dataset.shopCategory = category;
    const head = el('div', 'shop-section-head');
    const title = el('h3', 'shop-section-title');
    title.textContent = category === 'pass' ? t('편의 기능(영구 패스)') : t('소모품(기념 우표)');
    const desc = el('p', 'shop-section-desc');
    desc.textContent = category === 'pass' ? t('한 번 구매하면 계속 유지됩니다') : t('게임에서 바로 쓰는 기념 우표');
    head.append(title, desc);
    const grid = el('div', 'shop-grid');
    for (const view of items) grid.append(buildCard(view));
    section.append(head, grid);
    return section;
  }

  function buildCard(view: ShopProductView): HTMLElement {
    const card = el('article', 'shop-card');
    card.dataset.sku = view.sku;

    if (view.item.iconUrl) {
      const icon = el('img', 'shop-card-icon');
      icon.src = view.item.iconUrl;
      icon.alt = '';
      icon.loading = 'lazy';
      icon.decoding = 'async';
      card.append(icon);
    }
    const main = el('div', 'shop-card-main');
    const name = el('div', 'shop-card-name');
    name.textContent = view.item.displayName || view.sku;
    main.append(name);
    if (view.item.description) {
      const desc = el('p', 'shop-card-desc');
      desc.textContent = view.item.description;
      main.append(desc);
    }
    const badges = el('div', 'shop-card-badges');
    if (view.adFreeAlreadyOwned) {
      const badge = el('span', 'shop-card-badge');
      badge.textContent = t('광고 제거 이미 보유');
      badges.append(badge);
    }
    if (badges.childElementCount > 0) main.append(badges);

    const foot = el('div', 'shop-card-foot');
    const price = el('span', 'shop-card-price');
    price.textContent = view.item.displayAmount || '';
    const btn = el('button', 'btn btn-primary shop-buy-btn');
    btn.type = 'button';
    btn.id = 'shop-buy-' + view.sku;
    if (view.owned) {
      btn.textContent = t('구매 완료');
      btn.disabled = true;
      btn.classList.add('is-owned');
    } else if (controller.isPurchasing()) {
      btn.textContent = t('결제 진행 중…');
      btn.disabled = true;
    } else {
      btn.textContent = t('구매하기');
      btn.addEventListener('click', () => { void handleBuy(view.sku); });
    }
    foot.append(price, btn);
    card.append(main, foot);
    return card;
  }

  function render(): void {
    if (disposed) return;
    if (shopButton) shopButton.classList.toggle('hidden', !controller.isSupported());
    updateStamps();
    const body = document.getElementById('shop-body');
    if (!body) return;
    body.textContent = '';
    if (!controller.isSupported()) return;

    const views = controller.getProductViews();
    if (views.length === 0) {
      const empty = el('div', 'shop-empty');
      const msg = el('p', 'shop-empty-msg');
      msg.textContent = controller.isLoadingProducts() ? t('상품을 불러오는 중…') : t('상품을 불러오지 못했습니다.');
      const retry = el('button', 'btn btn-primary shop-retry-btn');
      retry.type = 'button';
      retry.id = 'shop-retry';
      retry.textContent = t('다시 시도');
      retry.disabled = controller.isLoadingProducts();
      retry.addEventListener('click', () => { void refresh(); });
      empty.append(msg, retry);
      body.append(empty);
      return;
    }
    const passSection = buildSection('pass', views);
    const stampSection = buildSection('stamps', views);
    if (passSection) body.append(passSection);
    if (stampSection) body.append(stampSection);
  }

  async function refresh(): Promise<void> {
    if (!controller.isSupported()) {
      render();
      return;
    }
    render(); // 「상품을 불러오는 중…」 먼저
    await controller.loadProducts();
    if (statusKey !== null) setStatus(statusKey);
    render();
  }

  async function handleBuy(sku: string): Promise<void> {
    if (controller.isPurchasing()) return;
    setStatus(null);
    deps.onPurchaseStart?.();
    render(); // 결제 중에는 버튼이 「결제 진행 중…」 으로 잠긴다
    let result;
    try {
      result = await controller.purchase(sku);
    } finally {
      deps.onPurchaseEnd?.();
    }
    switch (result.status) {
      case 'success':
        setStatus('구매가 완료되었습니다.');
        break;
      case 'canceled':
        setStatus(null); // 사용자 취소 — 조용히
        break;
      case 'already-owned':
        setStatus('이미 구매한 상품입니다.');
        break;
      case 'failed': {
        const key = shopErrorMessageKey(result.error?.code);
        setStatus(key);
        break;
      }
      default:
        setStatus('결제를 완료하지 못했습니다. 잠시 후 다시 시도해 주세요.');
        break;
    }
    render();
  }

  const onScreenChange = (e: Event): void => {
    const detail = (e as CustomEvent<{ screen?: string }>).detail;
    if (detail?.screen !== 'shop') return;
    setStatus(null);
    void refresh();
  };
  window.addEventListener(MENU_SCREEN_EVENT, onScreenChange);
  const offLocale = onLocaleChange(() => {
    if (statusKey !== null) setStatus(statusKey);
    render();
  });

  render();

  return {
    refresh,
    render,
    dispose: () => {
      disposed = true;
      window.removeEventListener(MENU_SCREEN_EVENT, onScreenChange);
      offLocale();
    },
  };
}
