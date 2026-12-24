/**
 * [MODULE: src/platform/adIds.ts]
 * 앱인토스 인앱 광고 그룹 ID (E10) — 테스트 ID 와 운영 ID 분리.
 *
 *  · 콘솔에서 발급받은 운영 광고 그룹 ID 는 코드에 하드코딩하지 않고 `import.meta.env`
 *    (`VITE_TOSS_AD_*`)로 넣는다. 빌드 플래그 `VITE_TOSS_ADS_LIVE=true` 일 때만 운영 ID 를 쓴다.
 *  · 기본값은 앱인토스 **테스트 광고 ID** 3종 — 실제 광고 ID 로 테스트하면 정책 위반이므로
 *    콘솔 발급 전·로컬 스모크·QR 테스트에서는 항상 이 테스트 ID 로 동작한다.
 *  · 운영 ID 가 비어 있으면 그 자리만 테스트 ID 로 폴백한다(빌드 실수로 광고가 죽지 않게).
 *    운영 ID 3종이 모두 채워졌는지는 `isUsingTestAdIds()` 로 확인한다.
 */

export interface TossAdIds {
  /** 전면(Interstitial) 광고 그룹 ID */
  interstitial: string;
  /** 보상형(Rewarded) 광고 그룹 ID — 사망 부활·결과 2배 공용 */
  rewarded: string;
  /** 하단 배너 광고 그룹 ID */
  banner: string;
}

/** 앱인토스 개발자센터가 제공하는 테스트 광고 ID (2026-12-24 공식 문서 기준) */
export const TEST_AD_IDS: Readonly<TossAdIds> = Object.freeze({
  interstitial: 'ait-ad-test-interstitial-id',
  rewarded: 'ait-ad-test-rewarded-id',
  banner: 'ait-ad-test-banner-id',
});

export type TossAdEnv = Readonly<Record<string, string | undefined>>;

/** 운영 ID 로 전환하는 빌드 플래그·환경 변수 이름 */
export const AD_ENV_KEYS = Object.freeze({
  /** 'true' 일 때 운영 ID 사용 — 기본(없음)은 테스트 ID */
  liveFlag: 'VITE_TOSS_ADS_LIVE',
  interstitial: 'VITE_TOSS_AD_INTERSTITIAL_ID',
  rewarded: 'VITE_TOSS_AD_REWARDED_ID',
  banner: 'VITE_TOSS_AD_BANNER_ID',
});

/** Vite `import.meta.env` — Node 단위 테스트 번들에는 없어서 빈 객체로 폴백한다 */
function readBuildEnv(): TossAdEnv {
  try {
    const env = import.meta.env as unknown as TossAdEnv | undefined;
    return env ?? {};
  } catch (_) {
    return {};
  }
}

/**
 * 빌드 환경 값으로 광고 그룹 ID 를 정한다 (순수 함수).
 *  · liveFlag 가 'true' 가 아니면 항상 테스트 ID — 실수로 운영 ID 가 테스트에 쓰이지 않게.
 *  · liveFlag 가 'true' 면 채워진 운영 ID 만 쓰고, 빈 값은 테스트 ID 로 폴백한다.
 */
export function resolveAdIds(env: TossAdEnv): TossAdIds {
  const live = env[AD_ENV_KEYS.liveFlag] === 'true';
  const pick = (key: string, fallback: string): string => {
    if (!live) return fallback;
    const raw = env[key];
    const v = typeof raw === 'string' ? raw.trim() : '';
    return v.length > 0 ? v : fallback;
  };
  return {
    interstitial: pick(AD_ENV_KEYS.interstitial, TEST_AD_IDS.interstitial),
    rewarded: pick(AD_ENV_KEYS.rewarded, TEST_AD_IDS.rewarded),
    banner: pick(AD_ENV_KEYS.banner, TEST_AD_IDS.banner),
  };
}

let cachedEnvIds: TossAdIds | null = null;

/** 현재 빌드의 광고 그룹 ID (기본 테스트 ID) */
export function getAdIds(): TossAdIds {
  if (cachedEnvIds === null) cachedEnvIds = resolveAdIds(readBuildEnv());
  return cachedEnvIds;
}

/** 셋 중 하나라도 테스트 ID 면 true — 콘솔 발급 후 운영 전환 여부 점검용 */
export function isUsingTestAdIds(ids: TossAdIds = getAdIds()): boolean {
  return ids.interstitial === TEST_AD_IDS.interstitial
    || ids.rewarded === TEST_AD_IDS.rewarded
    || ids.banner === TEST_AD_IDS.banner;
}

/** 테스트 전용 — 캐시된 빌드 환경 ID 초기화 */
export function resetAdIdsCacheForTests(): void {
  cachedEnvIds = null;
}
