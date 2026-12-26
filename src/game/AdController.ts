/**
 * [MODULE: src/game/AdController.ts]
 * 앱인토스 광고 정책·흐름 제어 (E10) — `iap-product-plan.md` §6 광고 배치안 구현.
 *
 *  · 보상형 ① 사망 부활 (판당 1회) — 체력 0 직후 `endRun(false)` **앞**에서 부활 모달 제시.
 *      리워드는 `userEarnedReward` 를 실제로 받은 경우에만 지급(중도 닫기·실패는 미지급 → endRun).
 *  · 보상형 ② 결과 2배 (판당 1회) — 결과 화면 기울기 `baseAward ≥ 1` 일 때만.
 *      보상 = baseAward 와 같은 양 한 번 더. 2배 대상 = 클리어/사망 기본 + 야간 할증 + 명예 우표
 *      + 특급 배달 보상 배율(engine.json `game.quickMode.rewardMultiplier` — 현재 0.6 = 60%)이며
 *      **일일 첫 클리어 +50 · 업적 보상은 제외**한다.
 *  · 전면 광고 — 결과 화면의 [다시 배달하기]/[배달원 선택으로] 로 다음 판/메뉴로 넘어갈 때만:
 *      광고 제거 패스 미보유 · runsFinished ≥ 2(첫 판 종료 시 금지) · runsFinished − lastInterstitialRun ≥ 2
 *      (2판에 1회 이하) · 같은 결과 화면에서 보상형 안 봄 · 일일 특급 종료 직후 제외.
 *  · 배너 광고 — 메뉴 화면 맨 아래 고정(인게임·결과 화면 미표시), 광고 제거 패스 보유 시 부착 안 함.
 *  · 오류 처리 — onError·failedToShow 항상 처리. 재고 부족(1003)은 한동안 재로드하지 않고(쿨다운),
 *      제한 지면(1005)은 광고 버튼을 숨긴다. 실패해도 게임 진행을 막지 않는다.
 *  · 광고 제거 패스 보유자 — 전면·배너 0회, 보상형은 선택 시청 유지(§6.7).
 *
 *  이 모듈은 DOM·게임 루프를 모른다 — GameScene 이 모달·버튼·연출을 맡고, 여기서는 정책과
 *  상태(runsFinished·lastInterstitialRun·판당 사용 플래그)만 관리한다. 순수 정책 함수를 export 해
 *  단위 테스트(tests/ads.test.ts)로 검증한다.
 */
import type { SaveAdState, SaveData, SavePurchases } from '../config/types';
import {
  AD_ERROR_NO_FILL,
  AD_ERROR_RESTRICTED_PLACEMENT,
  attachBanner,
  cleanupAds,
  destroyBanner,
  extractAdError,
  initializeBanner,
  isBannerAdSupported,
  isFullScreenAdSupported,
  isInterstitialLoaded,
  isRewardedLoaded,
  loadInterstitial as platformLoadInterstitial,
  loadRewarded as platformLoadRewarded,
  showInterstitial as platformShowInterstitial,
  showRewarded as platformShowRewarded,
  type AdErrorInfo,
} from '../platform/ads';

/* ───────────────────────── 정책 상수 ───────────────────────── */

/** 재고 부족(1003) 뒤 재로드하지 않는 시간(ms) — 실패 광고 반복 로드 금지 */
export const AD_NO_FILL_COOLDOWN_MS = 60_000;
/** 첫 판 종료 시 전면 금지 기준 — 이 횟수 이상 판을 마쳐야 전면이 가능하다 */
export const INTERSTITIAL_MIN_RUNS_FINISHED = 2;
/** 전면 최소 간격(판 수) — 2판에 1회 이하 */
export const INTERSTITIAL_MIN_RUN_GAP = 2;

/** 보상형 부활 즉시 효과 — 반경 320px 적 탄환 제거 · 반경 260px 적 넉백 220px (§6.2) */
export const AD_REVIVE_BULLET_CLEAR_RADIUS_PX = 320;
export const AD_REVIVE_ENEMY_KNOCK_RADIUS_PX = 260;
export const AD_REVIVE_ENEMY_KNOCK_DISTANCE_PX = 220;

export type AdSlot = 'rewarded' | 'interstitial' | 'banner';

/* ───────────────────────── 순수 정책 함수 ───────────────────────── */

/** 광고 제거 패스 보유 여부 — adFree 또는 스타터 팩(광고 제거 포함) */
export function isAdFreeFromPurchases(p: SavePurchases | undefined | null): boolean {
  return p?.adFree === true || p?.starterPack === true;
}

export interface InterstitialPolicyInput {
  adFree: boolean;
  runsFinished: number;
  lastInterstitialRun: number;
  /** 같은 결과 화면(또는 그 판)에서 보상형 광고를 봤는지 */
  rewardedWatchedRecently: boolean;
  /** 방금 끝난 판이 일일 특급 배달인지 — 일일 종료 직후 제외 */
  lastRunWasDaily: boolean;
  supported: boolean;
  restricted: boolean;
  noFillCooldown: boolean;
}

/**
 * 전면 광고 노출 가능 여부 (§6.4).
 *  ① 광고 제거 패스 미보유  ② runsFinished ≥ 2 (첫 판 종료 시 금지)
 *  ③ runsFinished − lastInterstitialRun ≥ 2 (2판에 1회 이하)
 *  ④ 같은 결과 화면에서 보상형 안 봄  ⑤ 일일 특급 종료 직후 제외  ⑥ 지원·제한/쿨다운 아님
 */
export function canShowInterstitial(input: InterstitialPolicyInput): boolean {
  if (!input.supported || input.adFree) return false;
  if (input.restricted || input.noFillCooldown) return false;
  if (input.runsFinished < INTERSTITIAL_MIN_RUNS_FINISHED) return false;
  if (input.runsFinished - input.lastInterstitialRun < INTERSTITIAL_MIN_RUN_GAP) return false;
  if (input.rewardedWatchedRecently) return false;
  if (input.lastRunWasDaily) return false;
  return true;
}

export interface RewardedOfferInput {
  over: boolean;
  isDaily: boolean;
  usedInRun: boolean;
  showing: boolean;
  supported: boolean;
  restricted: boolean;
  noFillCooldown: boolean;
}

/** 보상형 부활 제안 가능 여부 — 체력 0 직후 endRun 앞에서 호출 */
export function canOfferRewardedRevive(i: RewardedOfferInput): boolean {
  if (i.over || i.isDaily || i.usedInRun || i.showing) return false;
  if (!i.supported || i.restricted || i.noFillCooldown) return false;
  return true;
}

export interface DoubleOfferInput {
  over: boolean;
  isDaily: boolean;
  baseAward: number;
  usedInRun: boolean;
  showing: boolean;
  supported: boolean;
  restricted: boolean;
  noFillCooldown: boolean;
}

/** 보상형 결과 2배 버튼 표시 가능 여부 — baseAward ≥ 1 · 판당 1회 · 일일 특급 비활성 */
export function canOfferRewardedDouble(i: DoubleOfferInput): boolean {
  if (!i.over || i.isDaily || i.usedInRun || i.showing) return false;
  if (!(i.baseAward >= 1)) return false;
  if (!i.supported || i.restricted || i.noFillCooldown) return false;
  return true;
}

/** 2배 보상량 — baseAward 와 같은 양 한 번 더 (0이면 지급 없음) */
export function doubleAwardBonus(baseAward: number): number {
  return Number.isFinite(baseAward) && baseAward >= 1 ? Math.floor(baseAward) : 0;
}

export interface BaseAwardInput {
  cleared: boolean;
  librarianBonus: boolean;
  gameTime: number;
  clearStamps: number;
  librarianBonusStamps: number;
  deathStampsPerMinute: number;
  nightSurcharge: boolean;
  nightMul: number;
  /** 「명예 우표」 스킬 트리 보너스 합(단계 × 0.1) */
  honorBonus: number;
  /** 특급 배달 보상 배율 — engine.json `game.quickMode.rewardMultiplier`(현재 0.6). 정규 배달이면 null */
  quickRewardMultiplier: number | null;
}

/**
 * 결과 화면 2배 대상 `baseAward` 계산 — GameScene.endRun 의 정산 순서와 동일하게 반올림한다.
 *  = 클리어/사망 기본 + 사서 처치 보너스 + 야간 할증 + 명예 우표 + 특급 보상 배율.
 *  일일 첫 클리어 +50(`settleDailyClear`)과 업적 보상(`grantAchievements`)은 여기 포함되지 않는다.
 */
export function computeBaseAward(input: BaseAwardInput): number {
  let award = input.cleared
    ? input.clearStamps + (input.librarianBonus ? input.librarianBonusStamps : 0)
    : Math.floor(Math.max(0, input.gameTime) / 60) * input.deathStampsPerMinute;
  if (input.nightSurcharge && award > 0) award = Math.round(award * input.nightMul);
  if (award > 0) award = Math.round(award * (1 + input.honorBonus));
  if (input.quickRewardMultiplier !== null && award > 0) award = Math.round(award * input.quickRewardMultiplier);
  return Number.isFinite(award) && award > 0 ? award : 0;
}

/* ───────────────────────── 컨트롤러 ───────────────────────── */

/** AdController 가 쓰는 저장소 포트 — SaveManager 가 그대로 만족한다 */
export interface AdSavePort {
  data: SaveData;
  ensureAdState(): SaveAdState;
  ensurePurchases(): SavePurchases;
  hasAdFree(): boolean;
  save(): boolean | void;
}

/** 배너 슬롯 DOM 접근 (GameScene 이 #toss-banner-menu 로 연결) */
export interface BannerSlotDom {
  getSlot: () => HTMLElement | null;
  showSlot: () => void;
  hideSlot: () => void;
}

export interface AdControllerOptions {
  now?: () => number;
  bannerDom?: BannerSlotDom;
}

/** 보상형 흐름 결과 — rewarded(보상 지급 가능) · dismissed(중도 닫기) · failed · busy */
export type RewardedFlowResult = 'rewarded' | 'dismissed' | 'failed' | 'busy';

const NO_BANNER_DOM: BannerSlotDom = {
  getSlot: () => null,
  showSlot: () => { /* DOM 없음 */ },
  hideSlot: () => { /* DOM 없음 */ },
};

export class AdController {
  private readonly now: () => number;
  private readonly bannerDom: BannerSlotDom;

  /** 이번 판 광고 부활 사용 여부 — 체크포인트 v3 필수 필드(reviveAdUsed) */
  private reviveAdUsed = false;
  /** 이번 판 결과 2배 사용 여부 — 체크포인트 v3 필수 필드(doubleAdUsed) */
  private doubleAdUsed = false;
  /** 전체 화면 광고 로드·표시 진행 중 — 중복 탭·중복 표시 차단 */
  private showing = false;
  /** 방금 판(또는 결과 화면)에서 보상형 광고를 봤는지 — 같은 결과 화면 전면 금지 */
  private rewardedWatched = false;
  /** 방금 끝난 판이 일일 특급 배달이었는지 */
  private lastRunWasDaily = false;
  /** 1003 재고 부족 쿨다운 만료 시각(ms) */
  private readonly noFillUntil: Record<AdSlot, number> = { rewarded: 0, interstitial: 0, banner: 0 };
  /** 1005 제한 지면 — 광고 버튼 숨김 */
  private readonly restricted: Record<AdSlot, boolean> = { rewarded: false, interstitial: false, banner: false };
  /** 배너 부착 상태: idle=미부착 · attaching=초기화/부착 중 · attached=렌더 완료(슬롯 표시) */
  private bannerState: 'idle' | 'attaching' | 'attached' = 'idle';
  private bannerWanted = false;

  constructor(private readonly save: AdSavePort, opts: AdControllerOptions = {}) {
    this.now = opts.now ?? (() => Date.now());
    this.bannerDom = opts.bannerDom ?? NO_BANNER_DOM;
  }

  /* ── 상태 조회 ── */

  getReviveAdUsed(): boolean {
    return this.reviveAdUsed;
  }

  getDoubleAdUsed(): boolean {
    return this.doubleAdUsed;
  }

  isShowing(): boolean {
    return this.showing;
  }

  isAdFree(): boolean {
    return this.save.hasAdFree();
  }

  /** 테스트·디버그용 배너 상태 */
  getBannerState(): 'idle' | 'attaching' | 'attached' {
    return this.bannerState;
  }

  /* ── 판 생명주기 ── */

  /** 새 판 시작(resetRun) — 판당 플래그를 초기화하고 인게임에서는 배너를 내린다 */
  onRunStart(): void {
    this.reviveAdUsed = false;
    this.doubleAdUsed = false;
    this.rewardedWatched = false;
    this.syncBanner(false);
  }

  /** 체크포인트 복구 직후 — 저장된 판당 사용 플래그를 되살린다(판당 1회 리셋 방지, Major 4) */
  applyCheckpointFlags(reviveAdUsed: boolean, doubleAdUsed: boolean): void {
    this.reviveAdUsed = reviveAdUsed === true;
    this.doubleAdUsed = doubleAdUsed === true;
  }

  /** 판 종료 1회(endRun) — runsFinished++ · 저장 · 방금 판이 일일이었는지 기억 */
  onRunFinished(isDaily: boolean): void {
    const st = this.save.ensureAdState();
    st.runsFinished = Math.min(1_000_000, Math.max(0, Math.floor(st.runsFinished)) + 1);
    this.lastRunWasDaily = isDaily === true;
    this.save.save();
  }

  /* ── 오류 정책 ── */

  private noteError(slot: AdSlot, error: AdErrorInfo | null | undefined): void {
    if (!error) return;
    if (error.code === AD_ERROR_NO_FILL) {
      this.noFillUntil[slot] = Math.max(this.noFillUntil[slot], this.now() + AD_NO_FILL_COOLDOWN_MS);
    } else if (error.code === AD_ERROR_RESTRICTED_PLACEMENT) {
      this.restricted[slot] = true;
    }
  }

  private inNoFillCooldown(slot: AdSlot): boolean {
    return this.now() < this.noFillUntil[slot];
  }

  /* ── 제안 가능 여부 ── */

  canOfferRevive(opts: { over: boolean; isDaily: boolean }): boolean {
    return canOfferRewardedRevive({
      over: opts.over,
      isDaily: opts.isDaily,
      usedInRun: this.reviveAdUsed,
      showing: this.showing,
      supported: isFullScreenAdSupported(),
      restricted: this.restricted.rewarded,
      noFillCooldown: this.inNoFillCooldown('rewarded'),
    });
  }

  canOfferDouble(opts: { over: boolean; isDaily: boolean; baseAward: number }): boolean {
    return canOfferRewardedDouble({
      over: opts.over,
      isDaily: opts.isDaily,
      baseAward: opts.baseAward,
      usedInRun: this.doubleAdUsed,
      showing: this.showing,
      supported: isFullScreenAdSupported(),
      restricted: this.restricted.rewarded,
      noFillCooldown: this.inNoFillCooldown('rewarded'),
    });
  }

  canShowInterstitial(): boolean {
    const st = this.save.ensureAdState();
    return canShowInterstitial({
      adFree: this.isAdFree(),
      runsFinished: st.runsFinished,
      lastInterstitialRun: st.lastInterstitialRun,
      rewardedWatchedRecently: this.rewardedWatched,
      lastRunWasDaily: this.lastRunWasDaily,
      supported: isFullScreenAdSupported(),
      restricted: this.restricted.interstitial,
      noFillCooldown: this.inNoFillCooldown('interstitial'),
    });
  }

  /* ── 미리 로드 ── */

  preloadRewarded(): void {
    if (!isFullScreenAdSupported() || this.restricted.rewarded || this.inNoFillCooldown('rewarded')) return;
    if (isRewardedLoaded()) return;
    void platformLoadRewarded().then((res) => {
      if (!res.loaded && res.error) this.noteError('rewarded', res.error);
    });
  }

  preloadInterstitial(): void {
    if (!isFullScreenAdSupported() || this.restricted.interstitial || this.inNoFillCooldown('interstitial')) return;
    if (isInterstitialLoaded()) return;
    void platformLoadInterstitial().then((res) => {
      if (!res.loaded && res.error) this.noteError('interstitial', res.error);
    });
  }

  /* ── 보상형: 부활 · 결과 2배 ── */

  private async showRewardedFlow(onReward: () => void): Promise<RewardedFlowResult> {
    if (this.showing) return 'busy';
    if (!isFullScreenAdSupported() || this.restricted.rewarded) return 'failed';
    this.showing = true;
    try {
      if (!isRewardedLoaded()) {
        if (this.inNoFillCooldown('rewarded')) return 'failed';
        const lr = await platformLoadRewarded();
        if (!lr.loaded) {
          this.noteError('rewarded', lr.error);
          return 'failed';
        }
      }
      const res = await platformShowRewarded();
      if (res.error) this.noteError('rewarded', res.error);
      // 리워드는 userEarnedReward 이벤트를 실제로 받았을 때만 지급한다
      if (res.rewardEarned && res.status === 'rewarded') {
        this.rewardedWatched = true;
        onReward();
        return 'rewarded';
      }
      if (res.status === 'dismissed') {
        // 광고는 표시됐다가 닫힘 — 보상은 없다. 같은 결과 화면 전면 금지에는 포함.
        this.rewardedWatched = true;
        return 'dismissed';
      }
      return 'failed';
    } catch (_) {
      return 'failed';
    } finally {
      this.showing = false;
    }
  }

  /** 사망 부활 광고 요청 — 'rewarded' 일 때만 부활을 지급하고 reviveAdUsed = true */
  async requestRevive(): Promise<RewardedFlowResult> {
    if (this.reviveAdUsed) return 'busy';
    const result = await this.showRewardedFlow(() => { this.reviveAdUsed = true; });
    return result;
  }

  /** 결과 2배 광고 요청 — 'rewarded' 일 때만 2배 지급하고 doubleAdUsed = true */
  async requestDouble(): Promise<RewardedFlowResult> {
    if (this.doubleAdUsed) return 'busy';
    const result = await this.showRewardedFlow(() => { this.doubleAdUsed = true; });
    return result;
  }

  /* ── 전면 광고 ── */

  /**
   * 결과 화면 버튼([다시 배달하기]/[배달원 선택으로])을 감싼다 — 조건을 만족하면 전면 광고를
   * 표시하고 dismissed·failedToShow·로드 실패 어느 경우에도 proceed() 로 진행한다(진행 차단 금지).
   * 광고 표시·로드 중 중복 탭은 무시한다.
   */
  async maybeShowInterstitial(proceed: () => void): Promise<void> {
    if (this.showing) return;
    if (!this.canShowInterstitial()) {
      proceed();
      return;
    }
    this.showing = true;
    try {
      let ready = isInterstitialLoaded();
      if (!ready && !this.inNoFillCooldown('interstitial')) {
        // 결과 화면 진입 때 미리 로드하지 못했으면 여기서 한 번만 로드한다
        const lr = await platformLoadInterstitial();
        if (!lr.loaded) this.noteError('interstitial', lr.error);
        ready = lr.loaded;
      }
      if (ready) {
        const res = await platformShowInterstitial();
        if (res.error) this.noteError('interstitial', res.error);
        if (res.status === 'dismissed') {
          // 전면 노출 확정 — lastInterstitialRun = runsFinished (2판에 1회 이하)
          const st = this.save.ensureAdState();
          st.lastInterstitialRun = st.runsFinished;
          this.save.save();
        }
      }
    } catch (_) {
      // 실패해도 진행
    } finally {
      this.showing = false;
    }
    proceed();
  }

  /* ── 배너 광고 ── */

  private isBannerEligible(): boolean {
    return this.bannerWanted && !this.isAdFree() && !this.restricted.banner
      && !this.inNoFillCooldown('banner') && isBannerAdSupported();
  }

  private detachBanner(): void {
    this.bannerState = 'idle';
    destroyBanner();
    this.bannerDom.hideSlot();
  }

  /**
   * 메뉴 화면 표시 상태에 맞춰 배너를 붙이거나 내린다.
   *  · want=false(인게임·결과 화면) 또는 광고 제거 패스 보유 → destroyBanner + 슬롯 숨김(공간 0)
   *  · want=true → 초기화 1회 → 부착 → onAdRendered 에서만 슬롯 표시
   */
  syncBanner(want: boolean): boolean {
    this.bannerWanted = want;
    if (!this.isBannerEligible()) {
      this.detachBanner();
      return false;
    }
    if (this.bannerState === 'attached') return true;
    if (this.bannerState === 'attaching') return true;
    this.bannerState = 'attaching';
    void this.attachMenuBanner();
    return true;
  }

  private async attachMenuBanner(): Promise<void> {
    try {
      const ok = await initializeBanner();
      if (!this.isBannerEligible()) {
        this.detachBanner();
        return;
      }
      if (!ok) {
        this.bannerState = 'idle';
        this.bannerDom.hideSlot();
        return;
      }
      const slot = this.bannerDom.getSlot();
      if (!slot) {
        this.bannerState = 'idle';
        this.bannerDom.hideSlot();
        return;
      }
      const attached = attachBanner(slot, {
        variant: 'card',
        tone: 'grey',
        theme: 'auto',
        callbacks: {
          onAdRendered: () => {
            if (!this.isBannerEligible()) {
              this.detachBanner();
              return;
            }
            this.bannerState = 'attached';
            this.bannerDom.showSlot();
          },
          onNoFill: () => {
            // 표시할 광고 없음 — 슬롯 숨기고 한동안 재시도하지 않는다(재시도 폭주 방지)
            this.bannerState = 'idle';
            destroyBanner();
            this.bannerDom.hideSlot();
            this.noteError('banner', { code: AD_ERROR_NO_FILL, message: 'banner no fill' });
          },
          onAdFailedToRender: (payload) => {
            this.bannerState = 'idle';
            destroyBanner();
            this.bannerDom.hideSlot();
            const errObj = payload && typeof payload === 'object'
              ? (payload as { error?: unknown }).error : undefined;
            this.noteError('banner', extractAdError(errObj ?? payload));
          },
        },
      });
      if (!attached) {
        this.bannerState = 'idle';
        this.bannerDom.hideSlot();
      }
    } catch (_) {
      this.bannerState = 'idle';
      this.bannerDom.hideSlot();
    }
  }

  /** pagehide·앱 종료 — 표시 중 구독 정리·배너 제거·슬롯 숨김 */
  dispose(): void {
    this.bannerWanted = false;
    this.bannerState = 'idle';
    this.bannerDom.hideSlot();
    cleanupAds();
  }
}
