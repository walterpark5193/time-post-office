/**
 * 앱인토스 인앱 광고 단위 테스트 (PR E — E10)
 *   src/platform/adIds.ts · src/platform/ads.ts · src/game/AdController.ts
 *   실행: npm run test:ads  (esbuild 번들 → node --test)
 *
 *  검증 항목:
 *   · adIds: 테스트 ID 기본값 · VITE_TOSS_ADS_LIVE 빌드 플래그로만 운영 ID 전환 · 빈 값 폴백
 *   · ads 래퍼(웹 no-op): 브리지 없음 → 지원 false · 로드/표시/배너 모두 에러 없는 폴백
 *   · ads 래퍼(모의 브리지): 로드 dedupe·타임아웃 · show 이벤트 정리(userEarnedReward 만 rewardEarned) ·
 *       dismissed/failedToShow/onError/예외/중복 표시 busy/미로드 not-loaded · extractAdError 코드 추출
 *   · 배너: initializeBanner 1회 · attachBanner 옵션(adGroupId=test-banner) · destroy/destroyAll · cleanup
 *   · AdController: 보상형 보상 조건(userEarnedReward 만 지급) · 부활/2배 판당 1회 · 1003 쿨다운 ·
 *       1005 제한 지면 숨김 · 전면 조건(첫 판 0 · 2판 간격 · adFree 0 · 보상형 직후 0 · 일일 0) ·
 *       진행 차단 0(실패해도 proceed) · onRunFinished 가 v9 adState.runsFinished 를 실제로 저장
 *   · 2배 계산 범위: computeBaseAward(클리어/사망 + 사서 + 야간 + 명예 + 특급 배율, 일일 +50·업적 제외)
 */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import engineConfig from '../src/config/engine.json';
import {
  TEST_AD_IDS, AD_ENV_KEYS, resolveAdIds, getAdIds, isUsingTestAdIds, resetAdIdsCacheForTests,
} from '../src/platform/adIds.ts';
import {
  AD_ERROR_NO_FILL, AD_ERROR_RESTRICTED_PLACEMENT,
  setTossAdsBridge, getTossAdsBridge, isFullScreenAdSupported, isBannerAdSupported,
  extractAdError, isRewardedLoaded, isInterstitialLoaded, isAdShowing,
  loadRewarded, loadInterstitial, showRewarded, showInterstitial,
  initializeBanner, attachBanner, destroyBanner, destroyAllBanners, isBannerAttached,
  cleanupAds, resetAdsForTests, setAdLoadTimeoutMsForTests,
  type TossAdsBridge, type AdShowEvent, type AdLoadParams, type AdShowParams, type AdAttachBannerOptions,
} from '../src/platform/ads.ts';
import {
  AdController, AD_NO_FILL_COOLDOWN_MS, AD_REVIVE_BULLET_CLEAR_RADIUS_PX, AD_REVIVE_ENEMY_KNOCK_RADIUS_PX,
  AD_REVIVE_ENEMY_KNOCK_DISTANCE_PX,
  isAdFreeFromPurchases, canShowInterstitial, canOfferRewardedRevive, canOfferRewardedDouble,
  doubleAwardBonus, computeBaseAward, type AdSavePort, type BannerSlotDom,
} from '../src/game/AdController.ts';
import { SaveManager } from '../src/save/SaveManager.ts';

const g = globalThis as any;
g.window ??= { btoa: g.btoa, atob: g.atob, addEventListener: () => {} };
g.document ??= { addEventListener: () => {}, hidden: false };

const game = (engineConfig as any).game;
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
async function settle(): Promise<void> {
  for (let i = 0; i < 6; i++) await tick(0);
}

/* ───────────────────────── 모의 광고 SDK 브리지 ───────────────────────── */

type ScriptEvent = { type: string; data?: { unitType?: string; unitAmount?: number } } | { error: unknown };

function makeFakeAds() {
  const calls = {
    load: [] as Array<{ adGroupId: string }>,
    show: [] as Array<{ adGroupId: string }>,
    initBanner: 0,
    attach: [] as Array<{ adGroupId: string; target: unknown; options: AdAttachBannerOptions | undefined }>,
    destroyAll: 0,
    showUnsub: 0,
  };
  const controls = {
    loadBehavior: 'ok' as 'ok' | 'error' | 'silent' | 'throw',
    loadError: { code: 1003, message: 'no fill' } as unknown,
    showScript: [] as ScriptEvent[],
    showBehavior: 'script' as 'script' | 'throw' | 'silent',
    initBehavior: 'ok' as 'ok' | 'fail' | 'silent',
    bannerBehavior: 'render' as 'render' | 'nofill' | 'fail',
    bannerError: { code: 1005, message: 'restricted' } as unknown,
    fullScreenSupported: true,
    bannerSupported: true,
  };
  let lastLoadParams: AdLoadParams | null = null;
  let lastShowParams: AdShowParams | null = null;

  const schedule = (fn: () => void): void => { setTimeout(fn, 0); };

  const sdk = {
    loadFullScreenAd: Object.assign((params: AdLoadParams) => {
      calls.load.push({ adGroupId: params.options.adGroupId });
      lastLoadParams = params;
      if (controls.loadBehavior === 'throw') throw new Error('load boom');
      if (controls.loadBehavior === 'silent') return () => { /* 구독 해제 */ };
      schedule(() => {
        if (controls.loadBehavior === 'ok') params.onEvent({ type: 'loaded' });
        else params.onError(controls.loadError);
      });
      return () => { /* 구독 해제 */ };
    }, { isSupported: () => controls.fullScreenSupported }),
    showFullScreenAd: Object.assign((params: AdShowParams) => {
      calls.show.push({ adGroupId: params.options.adGroupId });
      lastShowParams = params;
      if (controls.showBehavior === 'throw') throw new Error('show boom');
      if (controls.showBehavior === 'silent') return () => { calls.showUnsub++; };
      const script = controls.showScript.slice();
      schedule(() => {
        for (const ev of script) {
          if ('error' in ev) params.onError(ev.error);
          else params.onEvent(ev as AdShowEvent);
        }
      });
      return () => { calls.showUnsub++; };
    }, { isSupported: () => controls.fullScreenSupported }),
    initializeBanner: Object.assign((params: { callbacks?: { onInitialized?: () => void; onInitializationFailed?: (e: unknown) => void } }) => {
      calls.initBanner++;
      if (controls.initBehavior === 'silent') return;
      schedule(() => {
        if (controls.initBehavior === 'ok') params.callbacks?.onInitialized?.();
        else params.callbacks?.onInitializationFailed?.(new Error('init failed'));
      });
    }, { isSupported: () => controls.bannerSupported }),
    attachBanner: Object.assign((adGroupId: string, target: string | HTMLElement, options?: AdAttachBannerOptions) => {
      calls.attach.push({ adGroupId, target, options });
      let destroyed = 0;
      schedule(() => {
        const cb = options?.callbacks;
        if (controls.bannerBehavior === 'render') cb?.onAdRendered?.({ slotId: 'slot-1', adGroupId });
        else if (controls.bannerBehavior === 'nofill') cb?.onNoFill?.({ slotId: 'slot-1', adGroupId });
        else cb?.onAdFailedToRender?.({ slotId: 'slot-1', adGroupId, error: controls.bannerError });
      });
      return { destroy: () => { destroyed++; } };
    }, { isSupported: () => controls.bannerSupported }),
    destroyBanner: Object.assign((_slotId: string) => { /* 슬롯 제거 */ }, { isSupported: () => controls.bannerSupported }),
    destroyAllBanners: Object.assign(() => { calls.destroyAll++; }, { isSupported: () => controls.bannerSupported }),
  };
  const bridge: TossAdsBridge = { Ads: sdk };
  return {
    bridge, calls, controls,
    emitLoadLoaded: () => lastLoadParams?.onEvent({ type: 'loaded' }),
    emitLoadError: (e: unknown) => lastLoadParams?.onError(e),
    emitShow: (ev: AdShowEvent) => lastShowParams?.onEvent(ev),
    emitShowError: (e: unknown) => lastShowParams?.onError(e),
  };
}

let saveSeq = 0;
function newSaveManager(): SaveManager {
  const n = ++saveSeq;
  const sm = new SaveManager({
    storageKey: `ad_save_${n}`, backupKey: `ad_save_${n}_backup`,
    currentVersion: 9, corruptTestStashKey: `ad_save_${n}_stash`,
  } as any, 5);
  sm.load();
  return sm;
}

function makeBannerDom() {
  const slot = {} as HTMLElement;
  const state = { shown: false, showCount: 0, hideCount: 0 };
  const dom: BannerSlotDom = {
    getSlot: () => slot,
    showSlot: () => { state.shown = true; state.showCount++; },
    hideSlot: () => { state.shown = false; state.hideCount++; },
  };
  return { dom, state, slot };
}

beforeEach(() => {
  resetAdsForTests();
  resetAdIdsCacheForTests();
});

/* ═══════════════════════ adIds ═══════════════════════ */

test('adIds: 기본 테스트 ID 3종 — 공식 앱인토스 테스트 광고 ID', () => {
  assert.equal(TEST_AD_IDS.interstitial, 'ait-ad-test-interstitial-id');
  assert.equal(TEST_AD_IDS.rewarded, 'ait-ad-test-rewarded-id');
  assert.equal(TEST_AD_IDS.banner, 'ait-ad-test-banner-id');
  const ids = resolveAdIds({});
  assert.deepEqual(ids, { ...TEST_AD_IDS });
  assert.equal(isUsingTestAdIds(ids), true);
  // 빌드 플래그 없이 env 만 있어도 운영 ID 로 바뀌지 않는다
  const noFlag = resolveAdIds({
    [AD_ENV_KEYS.interstitial]: 'prod-int', [AD_ENV_KEYS.rewarded]: 'prod-rew', [AD_ENV_KEYS.banner]: 'prod-ban',
  });
  assert.deepEqual(noFlag, { ...TEST_AD_IDS });
  assert.deepEqual(getAdIds(), { ...TEST_AD_IDS });
});

test('adIds: VITE_TOSS_ADS_LIVE=true 일 때만 운영 ID · 빈 값은 테스트 ID 로 폴백', () => {
  const live = resolveAdIds({
    [AD_ENV_KEYS.liveFlag]: 'true',
    [AD_ENV_KEYS.interstitial]: ' prod-int ',
    [AD_ENV_KEYS.rewarded]: 'prod-rew',
    [AD_ENV_KEYS.banner]: 'prod-ban',
  });
  assert.deepEqual(live, { interstitial: 'prod-int', rewarded: 'prod-rew', banner: 'prod-ban' });
  assert.equal(isUsingTestAdIds(live), false);
  const partial = resolveAdIds({
    [AD_ENV_KEYS.liveFlag]: 'true',
    [AD_ENV_KEYS.rewarded]: 'prod-rew',
    [AD_ENV_KEYS.banner]: '   ',
  });
  assert.deepEqual(partial, {
    interstitial: TEST_AD_IDS.interstitial, rewarded: 'prod-rew', banner: TEST_AD_IDS.banner,
  });
  assert.equal(isUsingTestAdIds(partial), true);
});

/* ═══════════════════════ ads 래퍼 — 웹 no-op ═══════════════════════ */

test('ads 웹 폴백: 브리지 없음 — 지원 false · 모든 호출이 에러 없는 폴백', async () => {
  assert.equal(getTossAdsBridge(), null);
  assert.equal(isFullScreenAdSupported(), false);
  assert.equal(isBannerAdSupported(), false);
  assert.deepEqual(await loadRewarded(), { loaded: false, error: null, supported: false });
  assert.deepEqual(await loadInterstitial(), { loaded: false, error: null, supported: false });
  const rw = await showRewarded();
  assert.equal(rw.status, 'unsupported'); assert.equal(rw.rewardEarned, false);
  const it = await showInterstitial();
  assert.equal(it.status, 'unsupported'); assert.equal(it.rewardEarned, false);
  assert.equal(await initializeBanner(), false);
  assert.equal(attachBanner('slot'), false);
  assert.equal(destroyBanner(), false);
  assert.equal(destroyAllBanners(), false);
  assert.equal(isAdShowing(), false);
  assert.equal(isRewardedLoaded(), false);
  assert.equal(isInterstitialLoaded(), false);
  cleanupAds(); // no-op, 예외 없음
  const w = globalThis as any;
  const prev = w.window.__TPO_TOSS_ADS__;
  w.window.__TPO_TOSS_ADS__ = makeFakeAds().bridge;
  assert.ok(getTossAdsBridge());
  assert.equal(isFullScreenAdSupported(), true);
  delete w.window.__TPO_TOSS_ADS__;
  assert.equal(prev, undefined);
  resetAdsForTests();
  assert.equal(isFullScreenAdSupported(), false);
});

/* ═══════════════════════ ads 래퍼 — 모의 브리지 ═══════════════════════ */

test('ads 로드: loaded 이벤트로 성공 · 진행 중 중복 호출은 같은 요청 재사용 · adGroupId 는 테스트 rewarded', async () => {
  const fake = makeFakeAds();
  setTossAdsBridge(fake.bridge);
  const p1 = loadRewarded();
  const p2 = loadRewarded();
  assert.equal(p1, p2); // 진행 중 요청 dedupe
  const r = await p1;
  assert.deepEqual(r, { loaded: true, error: null, supported: true });
  assert.equal(isRewardedLoaded(), true);
  assert.equal(fake.calls.load.length, 1);
  assert.equal(fake.calls.load[0].adGroupId, TEST_AD_IDS.rewarded);
  // 이미 로드됨 → 새 로드 없이 즉시 true
  assert.equal((await loadRewarded()).loaded, true);
  assert.equal(fake.calls.load.length, 1);
});

test('ads 로드 실패: onError 코드(1003/1005) 추출 · 동기 throw 도 실패로 정리', async () => {
  const fake = makeFakeAds();
  setTossAdsBridge(fake.bridge);
  fake.controls.loadBehavior = 'error';
  fake.controls.loadError = { code: 1005, message: 'restricted placement' };
  const r = await loadInterstitial();
  assert.equal(r.loaded, false); assert.equal(r.supported, true);
  assert.equal(r.error?.code, AD_ERROR_RESTRICTED_PLACEMENT);
  assert.equal(r.error?.message, 'restricted placement');
  assert.equal(isInterstitialLoaded(), false);
  assert.equal(fake.calls.load[0].adGroupId, TEST_AD_IDS.interstitial);
  // 실패 뒤 다시 시도하면 새 로드(진행 중 요청 정리 확인)
  fake.controls.loadBehavior = 'throw';
  const r2 = await loadRewarded();
  assert.equal(r2.loaded, false); assert.equal(r2.error?.code, 0);
  assert.equal(fake.calls.load.length, 2);
});

test('ads 로드 타임아웃: 응답이 없으면 시간 초과로 실패 처리(버튼 영구 잠금 방지)', async () => {
  const fake = makeFakeAds();
  setTossAdsBridge(fake.bridge);
  setAdLoadTimeoutMsForTests(25);
  fake.controls.loadBehavior = 'silent';
  const r = await loadRewarded();
  assert.equal(r.loaded, false);
  assert.equal(r.error?.code, 0);
  assert.match(r.error?.message ?? '', /시간 초과/);
  assert.equal(isRewardedLoaded(), false);
});

test('ads 보상형: userEarnedReward 를 받은 뒤 dismissed → rewarded · 중도 닫기(dismissed 만) → dismissed(미보상)', async () => {
  const fake = makeFakeAds();
  setTossAdsBridge(fake.bridge);
  // ① 끝까지 시청
  await loadRewarded();
  fake.controls.showScript = [
    { type: 'requested' }, { type: 'show' }, { type: 'impression' },
    { type: 'userEarnedReward', data: { unitType: 'coin', unitAmount: 1 } }, { type: 'dismissed' },
  ];
  const ok = await showRewarded();
  assert.equal(ok.status, 'rewarded');
  assert.equal(ok.rewardEarned, true);
  assert.deepEqual(ok.reward, { unitType: 'coin', unitAmount: 1 });
  assert.equal(ok.error, null);
  assert.equal(fake.calls.show[0].adGroupId, TEST_AD_IDS.rewarded);
  assert.equal(isRewardedLoaded(), false); // 표시한 광고는 소비된다
  assert.equal(isAdShowing(), false);
  assert.ok(fake.calls.showUnsub >= 1); // 표시 종료 시 구독 해제
  // ② 중도 닫기 — load → show → dismissed 만
  await loadRewarded();
  fake.controls.showScript = [{ type: 'show' }, { type: 'dismissed' }];
  const early = await showRewarded();
  assert.equal(early.status, 'dismissed');
  assert.equal(early.rewardEarned, false);
  assert.equal(early.reward, null);
});

test('ads 표시 오류: failedToShow · onError · 동기 throw · 보상 뒤 onError 는 rewarded 유지', async () => {
  const fake = makeFakeAds();
  setTossAdsBridge(fake.bridge);
  await loadRewarded();
  fake.controls.showScript = [{ type: 'show' }, { type: 'failedToShow' }];
  const failed = await showRewarded();
  assert.equal(failed.status, 'failed'); assert.equal(failed.rewardEarned, false);

  await loadRewarded();
  fake.controls.showScript = [{ error: { code: 1003, message: 'no fill' } }];
  const err = await showRewarded();
  assert.equal(err.status, 'failed'); assert.equal(err.error?.code, AD_ERROR_NO_FILL);

  await loadRewarded();
  fake.controls.showBehavior = 'throw';
  const thrown = await showRewarded();
  assert.equal(thrown.status, 'failed'); assert.equal(thrown.rewardEarned, false);

  fake.controls.showBehavior = 'script';
  await loadRewarded();
  fake.controls.showScript = [{ type: 'userEarnedReward', data: { unitType: 'coin', unitAmount: 3 } }, { error: { code: 9, message: 'late' } }];
  const late = await showRewarded();
  assert.equal(late.status, 'rewarded'); assert.equal(late.rewardEarned, true);
});

test('ads 표시 가드: 로드 안 됨 → not-loaded · 표시 중 두 번째 요청 → busy · 전면은 reward 데이터 무시', async () => {
  const fake = makeFakeAds();
  setTossAdsBridge(fake.bridge);
  const notLoaded = await showRewarded();
  assert.equal(notLoaded.status, 'not-loaded');
  assert.equal(fake.calls.show.length, 0);

  await loadInterstitial();
  fake.controls.showBehavior = 'silent';
  const first = showInterstitial(); // 종료 이벤트를 보내지 않아 표시 중 상태 유지
  assert.equal(isAdShowing(), true);
  const second = await showRewarded();
  assert.equal(second.status, 'busy');
  fake.emitShow({ type: 'dismissed' });
  const done = await first;
  assert.equal(done.status, 'dismissed');
  assert.equal(isAdShowing(), false);
  assert.equal(fake.calls.show[0].adGroupId, TEST_AD_IDS.interstitial);

  // 전면에 userEarnedReward 가 와도 전면 결과는 dismissed
  fake.controls.showBehavior = 'script';
  await loadInterstitial();
  fake.controls.showScript = [{ type: 'userEarnedReward', data: { unitType: 'x', unitAmount: 1 } }, { type: 'dismissed' }];
  const inter = await showInterstitial();
  assert.equal(inter.status, 'dismissed'); // 전면은 보상형이 아니다 — rewardEarned 를 지급 조건으로 쓰지 않는다
});

test('ads extractAdError: 숫자·문자열·중첩 code·문자열 숫자 코드를 안전하게 추출', () => {
  assert.equal(extractAdError(1003).code, 1003);
  assert.equal(extractAdError('boom').message, 'boom');
  assert.equal(extractAdError({ code: 1005, message: 'm', domain: 'ads' }).domain, 'ads');
  assert.equal(extractAdError({ code: '1003' }).code, 1003);
  assert.equal(extractAdError({ errorCode: 1003, error: { message: 'inner' } }).message, 'inner');
  assert.equal(extractAdError({ error: { code: 1005, message: 'nested' } }).code, 1005);
  assert.equal(extractAdError({ data: { code: 1003 } }).code, 1003);
  assert.equal(extractAdError(null).code, 0);
  assert.equal(extractAdError(undefined).message, '');
  assert.equal(extractAdError(NaN).code, 0);
});

test('ads 배너: initializeBanner 1회 · attachBanner(test-banner · variant/tone) · onAdRendered · destroy · destroyAll · cleanup', async () => {
  const fake = makeFakeAds();
  setTossAdsBridge(fake.bridge);
  assert.equal(isBannerAdSupported(), true);
  // 초기화 전 attach 는 거부
  assert.equal(attachBanner('slot'), false);
  const initA = initializeBanner();
  const initB = initializeBanner();
  assert.equal(initA, initB);
  assert.equal(await initA, true);
  assert.equal(fake.calls.initBanner, 1);
  assert.equal(await initializeBanner(), true);
  assert.equal(fake.calls.initBanner, 1); // 이미 초기화됨 — 재호출 없음

  let rendered = 0;
  const target = {} as HTMLElement;
  assert.equal(attachBanner(target, { variant: 'card', tone: 'grey', theme: 'auto', callbacks: { onAdRendered: () => { rendered++; } } }), true);
  assert.equal(fake.calls.attach.length, 1);
  assert.equal(fake.calls.attach[0].adGroupId, TEST_AD_IDS.banner);
  assert.equal(fake.calls.attach[0].target, target);
  assert.equal(fake.calls.attach[0].options?.variant, 'card');
  assert.equal(fake.calls.attach[0].options?.tone, 'grey');
  await settle();
  assert.equal(rendered, 1);
  assert.equal(isBannerAttached(), true);
  // 중복 부착 방지
  assert.equal(attachBanner(target), true);
  assert.equal(fake.calls.attach.length, 1);
  assert.equal(destroyBanner(), true);
  assert.equal(isBannerAttached(), false);
  assert.equal(destroyBanner(), false);
  assert.equal(destroyAllBanners(), true);
  assert.equal(fake.calls.destroyAll, 1);

  // cleanupAds — 배너 정리 + 로드 상태 초기화
  await loadRewarded();
  assert.equal(isRewardedLoaded(), true);
  cleanupAds();
  assert.equal(isRewardedLoaded(), false);
  assert.equal(await initializeBanner(), true);
  assert.equal(fake.calls.initBanner, 2); // cleanup 뒤 다시 초기화 가능

  // isSupported false 인 브리지 → 전부 미지원
  fake.controls.bannerSupported = false;
  fake.controls.fullScreenSupported = false;
  cleanupAds();
  assert.equal(isBannerAdSupported(), false);
  assert.equal(isFullScreenAdSupported(), false);
  assert.equal(await initializeBanner(), false);
  assert.equal(attachBanner(target), false);
});

/* ═══════════════════════ 순수 정책 함수 ═══════════════════════ */

test('광고 제거 판정: purchases.adFree 또는 starterPack 이면 true (스타터 팩은 광고 제거 포함)', () => {
  assert.equal(isAdFreeFromPurchases(undefined), false);
  assert.equal(isAdFreeFromPurchases({ adFree: false, starterPack: false, stampBoost: false }), false);
  assert.equal(isAdFreeFromPurchases({ adFree: true, starterPack: false, stampBoost: false }), true);
  assert.equal(isAdFreeFromPurchases({ adFree: false, starterPack: true, stampBoost: false }), true);
  assert.equal(isAdFreeFromPurchases({ adFree: false, starterPack: false, stampBoost: true }), false);
});

test('전면 조건 계산: 첫 판 금지 · 2판 간격 · adFree 0 · 보상형 직후 0 · 일일 0 · 미지원/제한/쿨다운 0', () => {
  const base = {
    adFree: false, runsFinished: 0, lastInterstitialRun: 0, rewardedWatchedRecently: false,
    lastRunWasDaily: false, supported: true, restricted: false, noFillCooldown: false,
  };
  // 첫 판 종료(runsFinished=1)는 금지
  assert.equal(canShowInterstitial({ ...base, runsFinished: 1 }), false);
  // 두 번째 판 종료(runsFinished=2, last=0) → 허용
  assert.equal(canShowInterstitial({ ...base, runsFinished: 2 }), true);
  // 노출 직후(3-2=1) 금지 · 다음 판(4-2=2) 허용
  assert.equal(canShowInterstitial({ ...base, runsFinished: 3, lastInterstitialRun: 2 }), false);
  assert.equal(canShowInterstitial({ ...base, runsFinished: 4, lastInterstitialRun: 2 }), true);
  // 광고 제거 패스 → 전면 0회
  assert.equal(canShowInterstitial({ ...base, runsFinished: 4, adFree: true }), false);
  // 같은 결과 화면에서 보상형을 봤으면 금지
  assert.equal(canShowInterstitial({ ...base, runsFinished: 4, rewardedWatchedRecently: true }), false);
  // 일일 특급 종료 직후 제외
  assert.equal(canShowInterstitial({ ...base, runsFinished: 4, lastRunWasDaily: true }), false);
  // 미지원(웹)·제한 지면·재고 부족 쿨다운 → 금지
  assert.equal(canShowInterstitial({ ...base, runsFinished: 4, supported: false }), false);
  assert.equal(canShowInterstitial({ ...base, runsFinished: 4, restricted: true }), false);
  assert.equal(canShowInterstitial({ ...base, runsFinished: 4, noFillCooldown: true }), false);
});

test('보상형 제안 조건: 부활(체력 0 직후 · 판당 1회 · 일일 비활성) · 2배(over · baseAward≥1 · 판당 1회)', () => {
  const rv = { over: false, isDaily: false, usedInRun: false, showing: false, supported: true, restricted: false, noFillCooldown: false };
  assert.equal(canOfferRewardedRevive(rv), true);
  assert.equal(canOfferRewardedRevive({ ...rv, over: true }), false);
  assert.equal(canOfferRewardedRevive({ ...rv, isDaily: true }), false);
  assert.equal(canOfferRewardedRevive({ ...rv, usedInRun: true }), false);
  assert.equal(canOfferRewardedRevive({ ...rv, showing: true }), false);
  assert.equal(canOfferRewardedRevive({ ...rv, supported: false }), false);
  assert.equal(canOfferRewardedRevive({ ...rv, restricted: true }), false);
  assert.equal(canOfferRewardedRevive({ ...rv, noFillCooldown: true }), false);

  const db = { over: true, isDaily: false, baseAward: 10, usedInRun: false, showing: false, supported: true, restricted: false, noFillCooldown: false };
  assert.equal(canOfferRewardedDouble(db), true);
  assert.equal(canOfferRewardedDouble({ ...db, baseAward: 0 }), false);
  assert.equal(canOfferRewardedDouble({ ...db, baseAward: -5 }), false);
  assert.equal(canOfferRewardedDouble({ ...db, baseAward: 1 }), true);
  assert.equal(canOfferRewardedDouble({ ...db, over: false }), false);
  assert.equal(canOfferRewardedDouble({ ...db, isDaily: true }), false);
  assert.equal(canOfferRewardedDouble({ ...db, usedInRun: true }), false);
  assert.equal(canOfferRewardedDouble({ ...db, showing: true }), false);
  assert.equal(canOfferRewardedDouble({ ...db, supported: false }), false);
  assert.equal(canOfferRewardedDouble({ ...db, restricted: true }), false);
  assert.equal(canOfferRewardedDouble({ ...db, noFillCooldown: true }), false);
});

test('부활 즉시 효과 상수 — 반경 320px 탄 제거 · 반경 260px 넉백 220px (§6.2)', () => {
  assert.equal(AD_REVIVE_BULLET_CLEAR_RADIUS_PX, 320);
  assert.equal(AD_REVIVE_ENEMY_KNOCK_RADIUS_PX, 260);
  assert.equal(AD_REVIVE_ENEMY_KNOCK_DISTANCE_PX, 220);
  assert.equal(AD_NO_FILL_COOLDOWN_MS, 60_000);
});

/* ═══════════════════════ 2배 계산 범위 ═══════════════════════ */

test('2배 계산: 클리어/사망 기본 + 사서 + 야간 + 명예 우표 + 특급 배율 (engine.json 실제 값)', () => {
  const meta = game.meta;
  const nightMul = 1.6;
  const quickMul = game.quickMode.rewardMultiplier;
  const base = {
    cleared: true, librarianBonus: false, gameTime: 600,
    clearStamps: meta.clearStamps, librarianBonusStamps: meta.librarianBonusStamps,
    deathStampsPerMinute: meta.deathStampsPerMinute,
    nightSurcharge: false, nightMul, honorBonus: 0, quickRewardMultiplier: null,
  };
  assert.equal(computeBaseAward(base), meta.clearStamps);
  assert.equal(computeBaseAward({ ...base, librarianBonus: true }), meta.clearStamps + meta.librarianBonusStamps);
  assert.equal(computeBaseAward({ ...base, nightSurcharge: true }), Math.round(meta.clearStamps * nightMul));
  assert.equal(computeBaseAward({ ...base, honorBonus: 0.3 }), Math.round(meta.clearStamps * 1.3));
  assert.equal(computeBaseAward({ ...base, quickRewardMultiplier: quickMul }), Math.round(meta.clearStamps * quickMul));
  // 순서: 기본 → (사서 포함) → 야간 → 명예 → 특급 (각 단계 반올림)
  const expected = Math.round(
    Math.round(Math.round((meta.clearStamps + meta.librarianBonusStamps) * nightMul) * 1.3) * quickMul);
  assert.equal(computeBaseAward({ ...base, librarianBonus: true, nightSurcharge: true, honorBonus: 0.3, quickRewardMultiplier: quickMul }), expected);

  // 사망 = 생존 분 × 분당 우표 (내림) — 1분 미만 0 → 2배 버튼 없음
  const death = { ...base, cleared: false, gameTime: 239.9 };
  assert.equal(computeBaseAward(death), Math.floor(239.9 / 60) * meta.deathStampsPerMinute);
  assert.equal(computeBaseAward({ ...death, gameTime: 59.9 }), 0);
  assert.equal(doubleAwardBonus(0), 0);
  assert.equal(doubleAwardBonus(computeBaseAward(death)), computeBaseAward(death));
  assert.equal(doubleAwardBonus(-3), 0);
  assert.equal(doubleAwardBonus(120.9), 120);
});

test('2배 계산: 일일 첫 클리어 +50 · 업적 보상은 2배 대상에서 제외된다', () => {
  const meta = game.meta;
  const base = {
    cleared: true, librarianBonus: false, gameTime: 900,
    clearStamps: meta.clearStamps, librarianBonusStamps: meta.librarianBonusStamps,
    deathStampsPerMinute: meta.deathStampsPerMinute,
    nightSurcharge: false, nightMul: 1.6, honorBonus: 0, quickRewardMultiplier: null,
  };
  const baseAward = computeBaseAward(base);
  // endRun 정산: 기본 + 일일 첫 클리어 +50 (업적 보상은 별도 addStamps)
  const dailyBonus = 50;
  const totalAward = baseAward + dailyBonus;
  // 2배 보상 = baseAward 와 같은 양 한 번 더 (일일 +50 은 2배하지 않는다)
  const bonus = doubleAwardBonus(baseAward);
  assert.equal(bonus, meta.clearStamps);
  assert.equal(bonus, totalAward - dailyBonus);
  assert.notEqual(bonus, totalAward);
  // 2배 뒤 총 지급 = 기본 + 일일 + 2배 보너스 = 2*기본 + 50
  assert.equal(totalAward + bonus, 2 * baseAward + dailyBonus);
});

/* ═══════════════════════ AdController — 흐름 ═══════════════════════ */

test('AdController 웹(브리지 없음): 부활·2배·전면·배너 모두 비활성 — 에러 0', async () => {
  const sm = newSaveManager();
  const { dom, state } = makeBannerDom();
  const ad = new AdController(sm, { bannerDom: dom });
  assert.equal(ad.canOfferRevive({ over: false, isDaily: false }), false);
  assert.equal(ad.canOfferDouble({ over: true, isDaily: false, baseAward: 100 }), false);
  assert.equal(ad.canShowInterstitial(), false);
  assert.equal(ad.syncBanner(true), false);
  assert.equal(state.shown, false);
  assert.equal(await ad.requestRevive(), 'failed');
  assert.equal(await ad.requestDouble(), 'failed');
  let proceeded = 0;
  await ad.maybeShowInterstitial(() => { proceeded++; });
  assert.equal(proceeded, 1); // 광고 없이 바로 진행
  assert.equal(ad.getReviveAdUsed(), false);
  assert.equal(ad.getDoubleAdUsed(), false);
});

test('부활: userEarnedReward 를 받은 경우에만 rewarded → reviveAdUsed=true · 판당 1회(두 번째는 busy)', async () => {
  const fake = makeFakeAds();
  setTossAdsBridge(fake.bridge);
  const sm = newSaveManager();
  const ad = new AdController(sm);
  ad.onRunStart();
  assert.equal(ad.canOfferRevive({ over: false, isDaily: false }), true);
  fake.controls.showScript = [{ type: 'show' }, { type: 'userEarnedReward', data: { unitType: 'coin', unitAmount: 1 } }, { type: 'dismissed' }];
  assert.equal(await ad.requestRevive(), 'rewarded');
  assert.equal(ad.getReviveAdUsed(), true);
  assert.equal(ad.canOfferRevive({ over: false, isDaily: false }), false);
  assert.equal(await ad.requestRevive(), 'busy');
  assert.equal(fake.calls.load.length, 1);
  assert.equal(fake.calls.show.length, 1);
  // 새 판 시작 → 다시 가능
  ad.onRunStart();
  assert.equal(ad.getReviveAdUsed(), false);
  assert.equal(ad.canOfferRevive({ over: false, isDaily: false }), true);
});

test('부활: 중도 닫기(dismissed 만) → dismissed · 보상 미지급(reviveAdUsed=false) · 결과 화면 전면도 막힌다', async () => {
  const fake = makeFakeAds();
  setTossAdsBridge(fake.bridge);
  const sm = newSaveManager();
  const ad = new AdController(sm);
  ad.onRunStart();
  fake.controls.showScript = [{ type: 'show' }, { type: 'dismissed' }];
  assert.equal(await ad.requestRevive(), 'dismissed');
  assert.equal(ad.getReviveAdUsed(), false); // 보상을 못 받았으니 부활 미지급
  // 보상형 광고를 본(닫은) 판이라 결과 화면 전면은 금지된다
  ad.onRunFinished(false);
  sm.data.adState!.runsFinished = 2; // 두 판째로 가정
  assert.equal(ad.canShowInterstitial(), false);
});

test('부활 실패: 로드 오류 1003 → failed · 부활 미지급 · 쿨다운 동안 재로드 금지(로드 1회 유지)', async () => {
  const fake = makeFakeAds();
  setTossAdsBridge(fake.bridge);
  let nowMs = 1_000_000;
  const sm = newSaveManager();
  const ad = new AdController(sm, { now: () => nowMs });
  ad.onRunStart();
  fake.controls.loadBehavior = 'error';
  fake.controls.loadError = { code: AD_ERROR_NO_FILL, message: 'no fill' };
  assert.equal(await ad.requestRevive(), 'failed');
  assert.equal(ad.getReviveAdUsed(), false);
  assert.equal(fake.calls.load.length, 1);
  assert.equal(fake.calls.show.length, 0);
  // 재고 부족 쿨다운 — 한동안 제안·재로드 모두 멈춘다
  assert.equal(ad.canOfferRevive({ over: false, isDaily: false }), false);
  assert.equal(await ad.requestRevive(), 'failed');
  assert.equal(fake.calls.load.length, 1); // 재로드 없음
  ad.preloadRewarded();
  await settle();
  assert.equal(fake.calls.load.length, 1);
  // 쿨다운이 지나면 다시 시도 가능
  nowMs += AD_NO_FILL_COOLDOWN_MS + 1;
  assert.equal(ad.canOfferRevive({ over: false, isDaily: false }), true);
  fake.controls.loadBehavior = 'ok';
  fake.controls.showScript = [{ type: 'userEarnedReward', data: { unitType: 'coin', unitAmount: 1 } }, { type: 'dismissed' }];
  assert.equal(await ad.requestRevive(), 'rewarded');
});

test('보상형 실패 표시(failedToShow·예외) → failed · 부활 미지급', async () => {
  const fake = makeFakeAds();
  setTossAdsBridge(fake.bridge);
  const sm = newSaveManager();
  const ad = new AdController(sm);
  ad.onRunStart();
  fake.controls.showScript = [{ type: 'failedToShow' }];
  assert.equal(await ad.requestRevive(), 'failed');
  assert.equal(ad.getReviveAdUsed(), false);
  fake.controls.showBehavior = 'throw';
  assert.equal(await ad.requestRevive(), 'failed');
  assert.equal(ad.getReviveAdUsed(), false);
});

test('제한 지면 1005: 보상형 버튼 숨김 — 부활·2배 제안 false (다음 판도 유지)', async () => {
  const fake = makeFakeAds();
  setTossAdsBridge(fake.bridge);
  const sm = newSaveManager();
  const ad = new AdController(sm);
  ad.onRunStart();
  fake.controls.loadBehavior = 'error';
  fake.controls.loadError = { code: AD_ERROR_RESTRICTED_PLACEMENT, message: 'restricted placement' };
  assert.equal(await ad.requestRevive(), 'failed');
  assert.equal(ad.canOfferRevive({ over: false, isDaily: false }), false);
  assert.equal(ad.canOfferDouble({ over: true, isDaily: false, baseAward: 100 }), false);
  // 판이 바뀌어도 제한 지면은 유지된다
  ad.onRunStart();
  assert.equal(ad.canOfferRevive({ over: false, isDaily: false }), false);
});

test('결과 2배: rewarded → doubleAdUsed=true(판당 1회) · dismissed → 미사용 유지(재시도 가능)', async () => {
  const fake = makeFakeAds();
  setTossAdsBridge(fake.bridge);
  const sm = newSaveManager();
  const ad = new AdController(sm);
  ad.onRunStart();
  ad.onRunFinished(false);
  assert.equal(ad.canOfferDouble({ over: true, isDaily: false, baseAward: 100 }), true);
  assert.equal(ad.canOfferDouble({ over: true, isDaily: false, baseAward: 0 }), false);
  assert.equal(ad.canOfferDouble({ over: true, isDaily: true, baseAward: 100 }), false);
  // ① 중도 닫기 → 보상 없음 · 아직 쓴 것 아님
  fake.controls.showScript = [{ type: 'dismissed' }];
  assert.equal(await ad.requestDouble(), 'dismissed');
  assert.equal(ad.getDoubleAdUsed(), false);
  // ② 끝까지 시청 → 사용 확정
  fake.controls.showScript = [{ type: 'userEarnedReward', data: { unitType: 'coin', unitAmount: 1 } }, { type: 'dismissed' }];
  assert.equal(await ad.requestDouble(), 'rewarded');
  assert.equal(ad.getDoubleAdUsed(), true);
  assert.equal(ad.canOfferDouble({ over: true, isDaily: false, baseAward: 100 }), false);
  assert.equal(await ad.requestDouble(), 'busy');
  // 같은 결과 화면에서 보상형을 봤으니 전면 금지
  assert.equal(ad.canShowInterstitial(), false);
  // 새 판 → 초기화
  ad.onRunStart();
  assert.equal(ad.getDoubleAdUsed(), false);
});

test('판 종료 카운터: onRunFinished → runsFinished+1 · v9 adState 가 실제 세이브에 저장 · 일일 여부 기억', () => {
  const sm = newSaveManager();
  assert.deepEqual(sm.data.adState, { runsFinished: 0, lastInterstitialRun: 0 });
  const ad = new AdController(sm);
  ad.onRunFinished(false);
  assert.equal(sm.data.adState!.runsFinished, 1);
  const raw1 = JSON.parse(JSON.stringify(sm.data));
  assert.equal(raw1.adState.runsFinished, 1);
  assert.equal(raw1.version, 9);
  ad.onRunFinished(true);
  assert.equal(sm.data.adState!.runsFinished, 2);
  assert.equal(ad.canShowInterstitial(), false); // 일일 특급 종료 직후 제외
  ad.onRunFinished(false);
  assert.equal(sm.data.adState!.runsFinished, 3);
  // ensureAdState 방어 — 뼈대가 없어도 기본값으로 채운다(새 필드 추가 아님)
  delete (sm.data as any).adState;
  assert.deepEqual(sm.ensureAdState(), { runsFinished: 0, lastInterstitialRun: 0 });
});

test('전면 흐름: 조건 충족 시 dismissed → lastInterstitialRun=runsFinished 저장 · 실패해도 proceed(진행 차단 0)', async () => {
  const fake = makeFakeAds();
  setTossAdsBridge(fake.bridge);
  const sm = newSaveManager();
  const ad = new AdController(sm);
  // 첫 판: 전면 없음
  ad.onRunStart(); ad.onRunFinished(false);
  let calls = 0;
  await ad.maybeShowInterstitial(() => { calls++; });
  assert.equal(calls, 1);
  assert.equal(fake.calls.show.length, 0);
  // 둘째 판: 미리 로드 → 탭 → 표시 → dismissed → 진행 + lastInterstitialRun=2
  ad.onRunStart(); ad.onRunFinished(false);
  assert.equal(ad.canShowInterstitial(), true);
  ad.preloadInterstitial();
  await settle();
  assert.equal(isInterstitialLoaded(), true);
  fake.controls.showScript = [{ type: 'show' }, { type: 'dismissed' }];
  await ad.maybeShowInterstitial(() => { calls++; });
  assert.equal(calls, 2);
  assert.equal(fake.calls.show.length, 1);
  assert.equal(fake.calls.show[0].adGroupId, TEST_AD_IDS.interstitial);
  assert.equal(sm.data.adState!.runsFinished, 2);
  assert.equal(sm.data.adState!.lastInterstitialRun, 2);
  // 셋째 판: 2판 간격 미달 → 표시 없음
  ad.onRunStart(); ad.onRunFinished(false);
  assert.equal(ad.canShowInterstitial(), false);
  await ad.maybeShowInterstitial(() => { calls++; });
  assert.equal(calls, 3);
  assert.equal(fake.calls.show.length, 1);
  // 넷째 판: 4-2=2 → 다시 가능. 이번엔 failedToShow → proceed · lastInterstitialRun 유지(노출 확정 아님)
  ad.onRunStart(); ad.onRunFinished(false);
  assert.equal(ad.canShowInterstitial(), true);
  fake.controls.showScript = [{ type: 'failedToShow' }];
  await ad.maybeShowInterstitial(() => { calls++; });
  assert.equal(calls, 4);
  assert.equal(sm.data.adState!.lastInterstitialRun, 2);
});

test('전면 흐름: 로드 실패·1003 쿨다운에도 진행 · 광고 제거 패스 보유 시 전면 0회', async () => {
  const fake = makeFakeAds();
  setTossAdsBridge(fake.bridge);
  let nowMs = 5_000_000;
  const sm = newSaveManager();
  const ad = new AdController(sm, { now: () => nowMs });
  ad.onRunFinished(false);
  ad.onRunFinished(false); // runsFinished=2
  fake.controls.loadBehavior = 'error';
  fake.controls.loadError = { code: AD_ERROR_NO_FILL, message: 'no fill' };
  let calls = 0;
  await ad.maybeShowInterstitial(() => { calls++; });
  assert.equal(calls, 1); // 실패해도 진행
  assert.equal(fake.calls.show.length, 0);
  assert.equal(ad.canShowInterstitial(), false); // 1003 쿨다운
  nowMs += AD_NO_FILL_COOLDOWN_MS + 1;
  assert.equal(ad.canShowInterstitial(), true);

  // 광고 제거 패스 보유 — 전면·배너 0회, 보상형은 선택 시청 유지
  sm.data.purchases = { adFree: true, starterPack: false, stampBoost: false };
  assert.equal(sm.hasAdFree(), true);
  assert.equal(ad.isAdFree(), true);
  assert.equal(ad.canShowInterstitial(), false);
  await ad.maybeShowInterstitial(() => { calls++; });
  assert.equal(calls, 2);
  assert.equal(fake.calls.show.length, 0);
  assert.equal(ad.canOfferRevive({ over: false, isDaily: false }), true); // 보상형은 유지
  assert.equal(ad.canOfferDouble({ over: true, isDaily: false, baseAward: 50 }), true);
  // 스타터 팩도 같은 권한
  sm.data.purchases = { adFree: false, starterPack: true, stampBoost: false };
  assert.equal(ad.isAdFree(), true);
});

test('배너: 메뉴 표시(syncBanner true) → 초기화 1회·부착·렌더 후 슬롯 표시 · false → destroy+숨김 · adFree 0회', async () => {
  const fake = makeFakeAds();
  setTossAdsBridge(fake.bridge);
  const sm = newSaveManager();
  const { dom, state, slot } = makeBannerDom();
  const ad = new AdController(sm, { bannerDom: dom });
  assert.equal(ad.syncBanner(true), true);
  assert.equal(state.shown, false); // 렌더 전에는 슬롯 숨김(빈 공간 0)
  await settle();
  assert.equal(fake.calls.initBanner, 1);
  assert.equal(fake.calls.attach.length, 1);
  assert.equal(fake.calls.attach[0].adGroupId, TEST_AD_IDS.banner);
  assert.equal(fake.calls.attach[0].target, slot);
  assert.equal(fake.calls.attach[0].options?.variant, 'card');
  assert.equal(state.shown, true);
  assert.equal(state.showCount, 1);
  assert.equal(ad.getBannerState(), 'attached');
  // 메뉴 화면 내 화면 전환(타이틀→배달원→지도)으로 다시 불러도 재부착 없음
  assert.equal(ad.syncBanner(true), true);
  await settle();
  assert.equal(fake.calls.attach.length, 1);
  // 인게임 진입 → 배너 제거 + 슬롯 숨김
  assert.equal(ad.syncBanner(false), false);
  assert.equal(state.shown, false);
  assert.equal(ad.getBannerState(), 'idle');
  // 메뉴 복귀 → 다시 초기화 없이 부착(initializeBanner 는 이미 초기화돼 콜백 즉시)
  assert.equal(ad.syncBanner(true), true);
  await settle();
  assert.equal(fake.calls.attach.length, 2);
  assert.equal(state.shown, true);
  // 광고 제거 패스 보유 → 부착 안 함 · 슬롯 숨김
  sm.data.purchases = { adFree: true, starterPack: false, stampBoost: false };
  assert.equal(ad.syncBanner(true), false);
  assert.equal(state.shown, false);
  await settle();
  assert.equal(fake.calls.attach.length, 2);

  // pagehide 정리
  ad.dispose();
  assert.equal(state.shown, false);
  assert.equal(fake.calls.destroyAll >= 1, true);
});

test('배너 오류: no fill → 슬롯 숨김 + 한동안 재부착 안 함 · 렌더 실패 1005 → 제한 지면(숨김 유지)', async () => {
  const fake = makeFakeAds();
  setTossAdsBridge(fake.bridge);
  const sm = newSaveManager();
  const { dom, state } = makeBannerDom();
  let nowMs = 9_000_000;
  const ad = new AdController(sm, { bannerDom: dom, now: () => nowMs });
  fake.controls.bannerBehavior = 'nofill';
  ad.syncBanner(true);
  await settle();
  assert.equal(state.shown, false);
  assert.equal(ad.getBannerState(), 'idle');
  // 쿨다운 동안 재부착 없음
  ad.syncBanner(true);
  await settle();
  assert.equal(fake.calls.attach.length, 1);
  nowMs += AD_NO_FILL_COOLDOWN_MS + 1;
  // 렌더 실패 1005 → 제한 지면으로 기억 → 이후 부착 시도 없음
  fake.controls.bannerBehavior = 'fail';
  fake.controls.bannerError = { code: AD_ERROR_RESTRICTED_PLACEMENT, message: 'restricted placement' };
  ad.syncBanner(true);
  await settle();
  assert.equal(fake.calls.attach.length, 2);
  assert.equal(state.shown, false);
  nowMs += AD_NO_FILL_COOLDOWN_MS + 1;
  ad.syncBanner(true);
  await settle();
  assert.equal(fake.calls.attach.length, 2);
});

test('체크포인트 플래그: applyCheckpointFlags(reviveAdUsed=true) → 복구 뒤에도 부활 제안 막힘', () => {
  const fake = makeFakeAds();
  setTossAdsBridge(fake.bridge);
  const sm = newSaveManager();
  const ad = new AdController(sm);
  ad.onRunStart();
  assert.equal(ad.canOfferRevive({ over: false, isDaily: false }), true);
  ad.applyCheckpointFlags(true, true);
  assert.equal(ad.getReviveAdUsed(), true);
  assert.equal(ad.getDoubleAdUsed(), true);
  assert.equal(ad.canOfferRevive({ over: false, isDaily: false }), false);
  ad.onRunStart(); // resetRun 이 먼저 불러도
  ad.applyCheckpointFlags(false, false); // 체크포인트 값(false)으로 덮으면 다시 가능
  assert.equal(ad.canOfferRevive({ over: false, isDaily: false }), true);
});

test('AdSavePort 구조: SaveManager 가 ensureAdState·ensurePurchases·hasAdFree·save 를 제공', () => {
  const sm = newSaveManager();
  const port: AdSavePort = sm;
  assert.equal(port.ensureAdState().runsFinished, 0);
  assert.deepEqual(port.ensurePurchases(), { adFree: false, starterPack: false, stampBoost: false });
  assert.equal(port.hasAdFree(), false);
  assert.equal(sm.recordRunFinished(), 1);
  sm.recordInterstitialShown();
  assert.equal(sm.data.adState!.lastInterstitialRun, 1);
  assert.equal(typeof port.save(), 'boolean');
});
