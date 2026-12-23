/**
 * [MODULE: src/analytics/Analytics.ts]
 * 출시 후 지표(완주율 · D1 리텐션 · 진화 도달 · 공유) 측정용 로컬 로깅.
 *
 * 설계 원칙
 *  · 로컬 전용 — 네트워크 전송 없음. AppStorage 키 1개에 이벤트 링버퍼 + 집계 요약만 남긴다.
 *    서버 수집이 필요해지면 이 모듈의 이벤트 스키마를 그대로 전송 페이로드로 쓴다.
 *  · 개인정보 없음 — 기기 식별자·계정·위치 수집 안 함. 날짜는 로컬 달력일(YYYY-MM-DD)만.
 *  · 게임 플레이를 절대 막지 않음 — 모든 경로는 try/catch, 실패 시 조용히 버린다.
 *  · 용량 상한 — 이벤트 최근 MAX_EVENTS 개만 유지, 활성일 최근 MAX_ACTIVE_DAYS 일만 유지.
 *    집계(summary)는 버퍼가 잘려도 누적값이 보존되므로 지표 계산의 기준은 summary 다.
 *
 * 지표 정의 (docs/analytics-events.md 참고)
 *  · 완주율 = summary.clears / summary.runs (모드별: runsByMode/clearsByMode)
 *  · D1 = firstSeenDate 다음 날 activeDays 에 포함됐는지 (summary.returnedD1)
 *  · 진화 도달률 = summary.runsWithEvolution / summary.runs, 첫 진화 중앙값은
 *    이벤트 버퍼의 run_end.firstEvolutionSec 분포로 계산(버퍼 범위 내 표본)
 *  · 공유율 = summary.shares / summary.runs (share_click 기준, 결과는 share_result 로 분리)
 */
import { AppStorage } from '../save/AppStorage';

export const ANALYTICS_STORAGE_KEY = 'time_post_office_analytics_v1';
export const ANALYTICS_VERSION = 1;
export const MAX_EVENTS = 500;
export const MAX_ACTIVE_DAYS = 90;

export type AnalyticsEventName =
  | 'app_open'        // 부팅 1회 — D1/활성일 판정
  | 'run_start'       // 런 시작(정규/특급/일일)
  | 'run_end'         // 런 종료 — 완주율·생존·레벨·진화 도달의 기준 이벤트
  | 'evolution'       // 진화 발생(런 내 순번 포함)
  | 'share_click'     // 결과 화면 공유 버튼 클릭
  | 'share_result';   // 공유 완료/복사 폴백/취소

export interface AnalyticsEvent {
  /** 이벤트 이름 */
  n: AnalyticsEventName;
  /** 발생 시각(epoch ms) */
  t: number;
  /** 로컬 달력일 YYYY-MM-DD — D1 판정용 */
  d: string;
  /** 속성 — 문자열/숫자/불리언만 허용(중첩 금지, 용량·스키마 안정성) */
  p: Record<string, string | number | boolean>;
}

export interface AnalyticsSummary {
  firstSeenDate: string | null;
  lastSeenDate: string | null;
  activeDays: string[];
  returnedD1: boolean;
  appOpens: number;
  runs: number;
  clears: number;
  runsByMode: Record<string, number>;
  clearsByMode: Record<string, number>;
  runsWithEvolution: number;
  evolutions: number;
  shareClicks: number;
  shares: number;
}

export interface AnalyticsStore {
  version: number;
  summary: AnalyticsSummary;
  events: AnalyticsEvent[];
}

export function createEmptySummary(): AnalyticsSummary {
  return {
    firstSeenDate: null, lastSeenDate: null, activeDays: [], returnedD1: false,
    appOpens: 0, runs: 0, clears: 0, runsByMode: {}, clearsByMode: {},
    runsWithEvolution: 0, evolutions: 0, shareClicks: 0, shares: 0,
  };
}

export function createEmptyStore(): AnalyticsStore {
  return { version: ANALYTICS_VERSION, summary: createEmptySummary(), events: [] };
}

/** 로컬 달력일 YYYY-MM-DD (타임존은 기기 로컬 — D1 은 사용자 체감 날짜 기준) */
export function localDateKey(now: Date): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** 날짜 키에 일수를 더한 키 (UTC 기준 계산으로 DST 영향 제거) */
export function addDaysKey(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;
const EVENT_NAMES: ReadonlySet<string> = new Set([
  'app_open', 'run_start', 'run_end', 'evolution', 'share_click', 'share_result',
]);

function sanitizeProps(raw: unknown): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v === 'string') out[k] = v.slice(0, 64);
    else if (typeof v === 'number' && Number.isFinite(v)) out[k] = v;
    else if (typeof v === 'boolean') out[k] = v;
  }
  return out;
}

function sanitizeCountMap(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v === 'number' && Number.isFinite(v) && v >= 0) out[k.slice(0, 32)] = Math.floor(v);
  }
  return out;
}

function nonNegInt(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0;
}

/** 저장 원본(JSON 문자열)을 검증해 스토어로 복원 — 손상/미래 버전이면 빈 스토어 */
export function parseStore(raw: string | null): AnalyticsStore {
  if (!raw) return createEmptyStore();
  try {
    const parsed = JSON.parse(raw) as Partial<AnalyticsStore>;
    if (!parsed || typeof parsed !== 'object' || parsed.version !== ANALYTICS_VERSION) {
      return createEmptyStore();
    }
    const s = (parsed.summary ?? {}) as Partial<AnalyticsSummary>;
    const summary: AnalyticsSummary = {
      firstSeenDate: typeof s.firstSeenDate === 'string' && DATE_KEY_RE.test(s.firstSeenDate) ? s.firstSeenDate : null,
      lastSeenDate: typeof s.lastSeenDate === 'string' && DATE_KEY_RE.test(s.lastSeenDate) ? s.lastSeenDate : null,
      activeDays: Array.isArray(s.activeDays)
        ? s.activeDays.filter((d): d is string => typeof d === 'string' && DATE_KEY_RE.test(d)).slice(-MAX_ACTIVE_DAYS)
        : [],
      returnedD1: s.returnedD1 === true,
      appOpens: nonNegInt(s.appOpens),
      runs: nonNegInt(s.runs),
      clears: nonNegInt(s.clears),
      runsByMode: sanitizeCountMap(s.runsByMode),
      clearsByMode: sanitizeCountMap(s.clearsByMode),
      runsWithEvolution: nonNegInt(s.runsWithEvolution),
      evolutions: nonNegInt(s.evolutions),
      shareClicks: nonNegInt(s.shareClicks),
      shares: nonNegInt(s.shares),
    };
    const events: AnalyticsEvent[] = Array.isArray(parsed.events)
      ? parsed.events
        .filter((e): e is AnalyticsEvent => !!e && typeof e === 'object'
          && EVENT_NAMES.has((e as AnalyticsEvent).n)
          && typeof (e as AnalyticsEvent).t === 'number')
        .map((e) => ({
          n: e.n,
          t: e.t,
          d: typeof e.d === 'string' && DATE_KEY_RE.test(e.d) ? e.d : localDateKey(new Date(e.t)),
          p: sanitizeProps(e.p),
        }))
        .slice(-MAX_EVENTS)
      : [];
    return { version: ANALYTICS_VERSION, summary, events };
  } catch (_) {
    return createEmptyStore();
  }
}

/** 이벤트 1건을 스토어에 반영(순수 함수 — 테스트 가능). 집계와 링버퍼를 함께 갱신한다. */
export function applyEvent(store: AnalyticsStore, event: AnalyticsEvent): AnalyticsStore {
  const s = store.summary;
  const p = event.p;
  if (!s.firstSeenDate) s.firstSeenDate = event.d;
  s.lastSeenDate = event.d;
  if (!s.activeDays.includes(event.d)) {
    s.activeDays.push(event.d);
    s.activeDays.sort();
    if (s.activeDays.length > MAX_ACTIVE_DAYS) s.activeDays = s.activeDays.slice(-MAX_ACTIVE_DAYS);
  }
  if (s.firstSeenDate && s.activeDays.includes(addDaysKey(s.firstSeenDate, 1))) {
    s.returnedD1 = true;
  }
  switch (event.n) {
    case 'app_open':
      s.appOpens++;
      break;
    case 'run_start':
      break; // 완주율 분모는 run_end 기준(중도 이탈 런이 분모를 부풀리지 않게)
    case 'run_end': {
      s.runs++;
      const mode = typeof p.mode === 'string' ? p.mode : 'normal';
      s.runsByMode[mode] = (s.runsByMode[mode] ?? 0) + 1;
      if (p.cleared === true) {
        s.clears++;
        s.clearsByMode[mode] = (s.clearsByMode[mode] ?? 0) + 1;
      }
      if (typeof p.evolutions === 'number' && p.evolutions > 0) s.runsWithEvolution++;
      break;
    }
    case 'evolution':
      s.evolutions++;
      break;
    case 'share_click':
      s.shareClicks++;
      break;
    case 'share_result':
      if (p.result === 'shared' || p.result === 'copied' || p.result === 'card_image') s.shares++;
      break;
  }
  store.events.push(event);
  if (store.events.length > MAX_EVENTS) store.events = store.events.slice(-MAX_EVENTS);
  return store;
}

/** summary 에서 핵심 지표를 계산 — 분모 0이면 null */
export function computeMetrics(summary: AnalyticsSummary): {
  clearRate: number | null;
  clearRateByMode: Record<string, number | null>;
  evolutionReachRate: number | null;
  shareRate: number | null;
  returnedD1: boolean;
  activeDayCount: number;
} {
  const clearRateByMode: Record<string, number | null> = {};
  for (const mode of Object.keys(summary.runsByMode)) {
    const runs = summary.runsByMode[mode];
    clearRateByMode[mode] = runs > 0 ? (summary.clearsByMode[mode] ?? 0) / runs : null;
  }
  return {
    clearRate: summary.runs > 0 ? summary.clears / summary.runs : null,
    clearRateByMode,
    evolutionReachRate: summary.runs > 0 ? summary.runsWithEvolution / summary.runs : null,
    shareRate: summary.runs > 0 ? summary.shares / summary.runs : null,
    returnedD1: summary.returnedD1,
    activeDayCount: summary.activeDays.length,
  };
}

/* ---------------- 런타임 싱글턴 (AppStorage 연동) ---------------- */

let store: AnalyticsStore | null = null;

function loadStore(): AnalyticsStore {
  if (!store) {
    try {
      store = parseStore(AppStorage.getItem(ANALYTICS_STORAGE_KEY));
    } catch (_) {
      store = createEmptyStore();
    }
  }
  return store;
}

function persist(): void {
  try {
    if (store) AppStorage.setItem(ANALYTICS_STORAGE_KEY, JSON.stringify(store));
  } catch (_) {
    /* 로깅 실패는 게임에 영향 없음 */
  }
}

/** 이벤트 기록 — 어떤 경우에도 throw 하지 않는다. */
export function logEvent(
  name: AnalyticsEventName,
  props: Record<string, string | number | boolean> = {},
  now: Date = new Date(),
): void {
  try {
    const event: AnalyticsEvent = {
      n: name, t: now.getTime(), d: localDateKey(now), p: sanitizeProps(props),
    };
    applyEvent(loadStore(), event);
    persist();
  } catch (_) {
    /* 로깅 실패는 게임에 영향 없음 */
  }
}

/** 부팅 시 1회 — D1/활성일 판정 기준 이벤트 */
export function logAppOpen(now: Date = new Date()): void {
  const s = loadStore().summary;
  logEvent('app_open', {
    firstSeen: s.firstSeenDate === null,
    daysSinceFirst: s.firstSeenDate
      ? Math.max(0, Math.round(
        (Date.parse(localDateKey(now)) - Date.parse(s.firstSeenDate)) / 86400000))
      : 0,
  }, now);
}

export function getAnalyticsStore(): AnalyticsStore {
  return loadStore();
}

/** 내보내기용 JSON (수동 수집·디버그용 — 자동 전송 없음) */
export function exportAnalyticsJson(): string {
  const current = loadStore();
  return JSON.stringify({ ...current, metrics: computeMetrics(current.summary) }, null, 2);
}

/** 테스트 전용 초기화 */
export function resetAnalyticsForTests(): void {
  store = null;
}
