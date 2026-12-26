/**
 * [MODULE: src/save/AppStorage.ts]
 * 저장소 어댑터 — 기존 동기 `localStorage` 호출부(SaveManager · RunCheckpoint · DailyChallenge ·
 * GameScene)를 그대로 둔 채 부팅 시 한 번 비동기로 전부 읽어 메모리 캐시에 올리고(동기 getItem),
 * 쓰기는 「캐시 즉시 반영 + 비동기 쓰기 큐」로 처리한다.
 *
 *  · 기본 백엔드 `localStorageBackend`(웹 · GitHub Pages): 기존과 100% 동일하게 동작한다.
 *    — 큐가 비어 있으면 setItem 이 그 자리에서 동기로 `window.localStorage.setItem` 을 실행한다.
 *  · 앱인토스(토스) `Storage` SDK 는 전부 Promise 기반(동기 getItem 없음)이라,
 *    SDK 가 붙는 시점에 `setBackend(tossBackend)` 로 교체만 하면 된다(호출부 변경 0).
 *    백엔드 메서드는 동기 값(void/string|null)과 Promise 둘 다 허용한다.
 *  · `flush(): Promise<boolean>` — 큐에 쌓인 쓰기가 실제 백엔드에 모두 기록된 뒤 `true`,
 *    실패(또는 선택한 제한 시간 초과) 시 `false`. 실패한 쓰기는 캐시·큐에 남아 다음 flush 때 재시도한다.
 *
 *  ── 인앱결제 지급 경로 계약(하크 Major 1 — 지급 flush 보장, iap-product-plan §5.3) ──
 *  `processProductGrant` / `orders.processed` 확정은 반드시 아래 순서를 지킨다:
 *    1) SKU 지급(메모리 반영) → `save.save()` (AppStorage 큐에 들어감)
 *    2) `const persisted = await AppStorage.flush()`  ← 실제 백엔드(토스 Storage) 기록 완료 확인
 *    3) persisted === true 일 때만 `orders.processed.push(orderId)`·`grantedByOrder[orderId]` 확정 후
 *       다시 `save.save()` → `await AppStorage.flush()` → true 반환
 *       persisted === false 면 메모리 지급을 되돌리고 false 반환(미결 유지 — 다음 부팅 복구 흐름에서 재지급).
 *  「큐에 넣고 true」인 `save.save()` 반환값만 보고 지급 완료를 확정하면, 앱이 바로 종료될 때
 *  주문은 완료인데 우표가 사라질 수 있다(환불 분쟁).
 *
 *  키 목록(`APP_STORAGE_KEYS`)은 본게임 21 + 벤치 전용 3 = 24키다 — e-tech-prep-plan §2 전수(본게임 17 + 벤치 3)에
 *  이후 PR 들이 더한 analytics · quick_build · locale · 주문 원장(order ledger) 4키를 포함한다.
 *  새 저장 키를 추가하면 여기에도 넣어야 preloadAll 이 읽는다.
 *
 *  ── localStorage 흡수 후 원본 삭제(PR #135 사후 판정 Major 2) ──
 *  토스 Storage 등 다른 백엔드로 교체된 첫 부팅에서 빈 키만 같은 origin localStorage 에서 흡수한다.
 *  흡수한 키는 백엔드 기록(드레인 쓰기)이 성공하면 그때 localStorage 원본 키를 지운다
 *  (`forgetAbsorbedKey`). 남겨 두면 백엔드에서 지운 체크포인트·세이브가 다음 부팅에 다시 흡수되어
 *  되살아나기 때문이다. 백엔드 기록이 실패하면 원본을 그대로 남겨 유실을 막는다.
 */

/** 저장 키 전수 — engine.json save.* · Stages.ts · RunCheckpoint.ts · DailyChallenge.ts · GameScene.ts 의 키와 1:1 */
export const APP_STORAGE_KEYS: readonly string[] = Object.freeze([
  // 본게임 21개
  'time_post_office_save_v1',
  'time_post_office_save_v1_backup',
  'time_post_office_save_v1_corrupt_stash',
  'time_post_office_run_checkpoint_v1',
  'time_post_office_daily_v1',
  'time_post_office_night_surcharge_v1',
  'time_post_office_checkpoint_night_v1',
  'time_post_office_mode_v1',
  'time_post_office_stage_v1',
  'time_post_office_stage_unlock_v1',
  'time_post_office_sound_v1',
  'time_post_office_bgm_v1',
  'time_post_office_sfx_v1',
  'time_post_office_effect_dim_v1',
  'time_post_office_damage_number_v1',
  'time_post_office_screen_shake_v1',
  'time_post_office_juice_fx_v1',
  'time_post_office_analytics_v1', // 로컬 지표 로깅(src/analytics/Analytics.ts)
  'time_post_office_quick_build_v1', // 특급 시작 빌드 방향 선택
  'time_post_office_locale_v1', // i18n 표시 언어(src/i18n/index.ts — ko·en·zh-CN·ja·ru·es·pt-BR)
  'time_post_office_orders_v1', // IAP 주문 원장(src/save/OrderLedger.ts — PR F)
  // 벤치 전용 3개(?bench=1 — 토스 번들에서는 BenchScene 자체가 빠진다)
  'time_post_office_bench_save_v1',
  'time_post_office_bench_save_v1_backup',
  'time_post_office_bench_save_v1_corrupt_stash',
]);

/** 부팅 preload 기본 제한 시간(ms) — 넘으면 캐시된 값/기본값으로 진행하고 나머지는 뒤이어 채워진다. */
export const PRELOAD_TIMEOUT_MS = 1500;

/**
 * 저장소 백엔드 계약.
 *  · getItem: 값이 없으면 null. 동기 값과 Promise 둘 다 허용.
 *  · setItem/removeItem: 실패하면 throw(또는 reject) — AppStorage 가 큐에 남기고 flush() 가 false 를 반환한다.
 */
export interface StorageBackend {
  readonly name: string;
  getItem(key: string): string | null | Promise<string | null>;
  setItem(key: string, value: string): void | Promise<void>;
  removeItem(key: string): void | Promise<void>;
}

/** 기본 백엔드 — 웹(GitHub Pages·로컬)의 window.localStorage 래퍼. 동기 그대로 동작한다. */
export const localStorageBackend: StorageBackend = {
  name: 'localStorage',
  getItem(key: string): string | null {
    try {
      return typeof window !== 'undefined' && window.localStorage ? window.localStorage.getItem(key) : null;
    } catch (_) {
      return null; // 사생활 보호 모드 등 접근 불가 → 저장 없음으로 동작
    }
  },
  setItem(key: string, value: string): void {
    if (typeof window === 'undefined' || !window.localStorage) throw new Error('localStorage unavailable');
    window.localStorage.setItem(key, value);
  },
  removeItem(key: string): void {
    if (typeof window === 'undefined' || !window.localStorage) throw new Error('localStorage unavailable');
    window.localStorage.removeItem(key);
  },
};

/** 메모리 캐시 — 키 → 마지막 값(문자열). 없는 키는 Map 에 없다. */
const cache = new Map<string, string>();
/** 쓰기 큐 — 키 → 기록할 값(null 이면 삭제). 같은 키의 연속 쓰기는 최신 값 하나로 합쳐진다. */
const pending = new Map<string, string | null>();

let backend: StorageBackend = localStorageBackend;
/** preload 완료 전에 쓴/지운 키 — 늦게 도착한 preload 값이 덮거나 되살리지 못하게 막는다(tombstone 포함). */
const dirtyKeys = new Set<string>();
/** 같은 origin localStorage 에서 흡수해 아직 백엔드 기록이 끝나지 않은 키 — 기록 성공 뒤 원본을 지운다(Major 2). */
const absorbedKeys = new Set<string>();
/** 진행 중인 preload(중복 호출 합류용) · 완료 여부 — 타임아웃 반환 뒤에도 같은 읽기를 이어 본다. */
let preloadRun: Promise<void> | null = null;
let preloadComplete = false;
let preloadStarted = false;
/** 진행 중인 드레인(큐 소진) Promise — 하나만 돌린다(직렬 실행). */
let drainRun: Promise<boolean> | null = null;
let flushHooksInstalled = false;

/* ---------------- 동기 API (기존 호출부 그대로) ---------------- */

/** 메모리 캐시에서 동기로 읽는다 — preloadAll() 이 부팅에서 먼저 채운다. 없는 키는 null. */
export function getItem(key: string): string | null {
  const value = cache.get(key);
  return value === undefined ? null : value;
}

export function hasItem(key: string): boolean {
  return cache.has(key);
}

/** 캐시를 즉시 갱신하고 비동기 쓰기 큐에 넣는다(큐가 비어 있고 백엔드가 동기면 그 자리에서 기록된다). */
export function setItem(key: string, value: string): void {
  dirtyKeys.add(key);
  cache.set(key, value);
  pending.set(key, value);
  ensureDrain();
}

/** 캐시에서 지우고 삭제를 큐에 넣는다. */
export function removeItem(key: string): void {
  dirtyKeys.add(key); // 삭제도 dirty — preload 가 옛 값을 되살리면 안 된다
  cache.delete(key);
  pending.set(key, null);
  ensureDrain();
}

/* ---------------- 부팅 preload · 백엔드 교체 ---------------- */

/**
 * 부팅 1회 — APP_STORAGE_KEYS 의 모든 키를 백엔드에서 비동기로 읽어 캐시에 올린다.
 * 키별 실패는 무시(그 키만 없는 것으로 처리)하고, 제한 시간(`timeoutMs`) 안에 끝나면 true.
 * 시간 초과 시 false 를 반환하지만 읽기는 계속 진행되어 도착하는 대로 캐시를 채운다 —
 * 게임은 캐시된 값/기본값으로 먼저 시작할 수 있다.
 */
export async function preloadAll(timeoutMs: number = PRELOAD_TIMEOUT_MS): Promise<boolean> {
  if (preloadComplete) return true;
  preloadStarted = true;
  if (!preloadRun) {
    const loadBackend = backend;
    preloadRun = (async (): Promise<void> => {
      // 키별로 도착하는 즉시 캐시에 반영한다 — 느린 키 하나가 전체(특히 세이브)를 붙잡지 않게.
      await Promise.all(APP_STORAGE_KEYS.map(async (key): Promise<void> => {
        try {
          const value = await loadBackend.getItem(key);
          if (typeof value === 'string' && !dirtyKeys.has(key) && !cache.has(key)) {
            cache.set(key, value);
          }
        } catch (_) {
          /* 키별 실패 무시 — 그 키만 없는 것으로 처리 */
        }
      }));
      // 토스 Storage 등 다른 백엔드로 교체된 경우: 백엔드에 없는 키만 같은 origin
      // localStorage 에서 흡수한다. 실제 읽기가 끝난 뒤에만 — 타임아웃 시점에 흡수하면
      // 늦게 도착할 백엔드 값을 옛 localStorage 값이 가로막는다.
      if (loadBackend !== localStorageBackend) absorbLocalStorage();
      preloadComplete = true;
    })();
    // 실패해도(내부에서 전부 잡으므로 사실상 없음) 다음 호출이 재시도할 수 있게 비운다.
    void preloadRun.then(
      () => { preloadRun = null; },
      () => { preloadRun = null; },
    );
  }
  const load = preloadRun;
  if (timeoutMs > 0 && Number.isFinite(timeoutMs)) {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const timeout = new Promise<boolean>((resolve) => {
      timer = setTimeout(() => resolve(false), timeoutMs);
    });
    const ok = await Promise.race([load.then(() => true, () => false), timeout]);
    if (timer !== null) clearTimeout(timer);
    return ok;
  }
  try {
    await load;
    return true;
  } catch (_) {
    return false;
  }
}

/** preload 가 실제로 끝났는지 — 타임아웃으로 먼저 시작한 호출부가 덮어쓰기 전에 확인한다. */
export function isPreloadComplete(): boolean {
  // preload 를 아예 시작하지 않은 환경(단위 테스트 등)은 동기 백엔드로 보고 완료로 취급한다.
  return preloadComplete || !preloadStarted;
}

/** preload 실제 완료를 기다린다(타임아웃 반환 뒤 늦게 도착한 세이브를 다시 읽는 용도). */
export function whenPreloaded(): Promise<void> {
  if (isPreloadComplete()) return Promise.resolve();
  return preloadRun ?? Promise.resolve();
}

/** 백엔드 교체 — 추후 `@apps-in-toss/web-framework` Storage SDK 래퍼를 넘긴다. */
export function setBackend(next: StorageBackend): void {
  if (!next || typeof next.getItem !== 'function' || typeof next.setItem !== 'function'
    || typeof next.removeItem !== 'function') {
    throw new Error('AppStorage.setBackend: 올바른 StorageBackend 가 아닙니다.');
  }
  backend = next;
}

export function getBackend(): StorageBackend {
  return backend;
}

/* ---------------- flush — 지급 경로가 기다리는 실제 기록 완료 신호 ---------------- */

/**
 * 큐에 쌓인 쓰기가 실제 백엔드에 모두 기록된 뒤 `true`, 실패(또는 timeoutMs 초과) 시 `false`.
 * 실패한 쓰기는 캐시와 큐에 남아 다음 flush 때 다시 시도한다(최초 실패 뒤 1회 재시도).
 * timeoutMs 를 주면 그 시간 안에 끝나지 않았을 때 false 를 반환한다(뒤의 기록은 계속 진행).
 */
export async function flush(timeoutMs?: number): Promise<boolean> {
  const run = (async (): Promise<boolean> => {
    let ok = await flushPass();
    if (!ok && pending.size > 0) {
      // 일시적 실패 대비 1회 재시도 — 그래도 실패면 캐시·큐에 남기고 false.
      ok = await flushPass();
    }
    return ok && pending.size === 0;
  })();

  if (timeoutMs === undefined || !Number.isFinite(timeoutMs) || timeoutMs <= 0) return run;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const timeout = new Promise<boolean>((resolve) => {
    timer = setTimeout(() => resolve(false), timeoutMs);
  });
  const result = await Promise.race([run, timeout]);
  if (timer !== null) clearTimeout(timer);
  return result;
}

/** pagehide · visibilitychange(hidden) 에서 큐를 흘려보내는 훅 — 부팅에서 1회 설치한다. */
export function installFlushHooks(): void {
  if (flushHooksInstalled || typeof window === 'undefined') return;
  flushHooksInstalled = true;
  window.addEventListener('pagehide', () => { void flush(); });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) void flush();
  });
}

/**
 * 테스트 전용 초기화 — 캐시·큐·백엔드·진행 중 드레인 상태를 초기값으로 되돌린다.
 * 앱 코드에서는 호출하지 않는다(tests/app-storage.test.ts 에서만 사용).
 */
export function resetForTests(): void {
  cache.clear();
  pending.clear();
  dirtyKeys.clear();
  absorbedKeys.clear();
  preloadRun = null;
  preloadComplete = false;
  preloadStarted = false;
  backend = localStorageBackend;
  drainRun = null;
  flushHooksInstalled = false;
}

/* ---------------- 내부: 쓰기 큐 드레인 ---------------- */

function applyWrite(key: string, value: string | null): void | Promise<void> {
  return value === null ? backend.removeItem(key) : backend.setItem(key, value);
}

/**
 * 큐가 빌 때까지(또는 첫 실패에서 멈출 때까지) 키 하나씩 직렬로 기록한다.
 *  · 같은 키의 연속 쓰기는 pending Map 이 최신 값 하나로 합친다.
 *  · 실패한 키는 큐에 되돌리고 이번 드레인을 멈춘다(다음 쓰기·flush 때 재시도).
 *  · Promise 는 reject 되지 않는다(모든 실패를 내부에서 잡아 boolean 으로 보고).
 */
async function drainLoop(): Promise<boolean> {
  let allOk = true;
  while (pending.size > 0) {
    const first = pending.entries().next().value as [string, string | null];
    const key = first[0];
    const value = first[1];
    pending.delete(key);
    try {
      await applyWrite(key, value);
      forgetAbsorbedKey(key);
    } catch (_) {
      allOk = false;
      if (!pending.has(key)) pending.set(key, value); // 그 사이 더 새 값이 들어왔으면 그대로 둔다
      break;
    }
  }
  return allOk;
}

function ensureDrain(): Promise<boolean> {
  if (drainRun) return drainRun;
  if (pending.size === 0) return Promise.resolve(true);
  const run = drainLoop();
  drainRun = run;
  // 드레인 종료(성공·실패) 후 정리 — 동기 백엔드 실패처럼 run 이 이미 완료됐어도
  // then 콘솔백은 비동기로 돌므로 drainRun 이 먼저 할당된 뒤 정리된다.
  void run.then(() => { if (drainRun === run) drainRun = null; });
  return run;
}

/**
 * 큐와 진행 중인 드레인이 모두 끝날 때까지 기다린다. 실패한 드레인·타임아웃 뒤 새 쓰기가
 * 겹친 경우도 포함한다. 모두 기록되면 true, 실패면 false.
 */
async function flushPass(): Promise<boolean> {
  for (let i = 0; i < 8; i++) {
    const run = drainRun;
    if (run) {
      // pending 이 비어 보여도 in-flight 쓰기가 있을 수 있다 — 드레인을 끝까지 기다린다.
      const ok = await run;
      if (!ok) return false;
    } else if (pending.size > 0) {
      const ok = await ensureDrain();
      if (!ok) return false;
    } else {
      return true; // 진행 중 드레인도 없고 큐도 비었다
    }
  }
  return drainRun === null && pending.size === 0;
}

/** 기본 백엔드가 아닐 때: 비어 있는 키만 같은 origin localStorage 에서 흡수한다(백엔드 값 우선). */
function absorbLocalStorage(): void {
  if (typeof window === 'undefined') return;
  try {
    const ls = window.localStorage;
    if (!ls) return;
    let absorbed = 0;
    for (const key of APP_STORAGE_KEYS) {
      if (cache.has(key) || dirtyKeys.has(key)) continue;
      const value = ls.getItem(key);
      if (value === null) continue;
      cache.set(key, value);
      pending.set(key, value);
      absorbedKeys.add(key);
      absorbed++;
    }
    if (absorbed > 0) ensureDrain();
  } catch (_) {
    /* localStorage 접근 불가 → 흡수 생략 */
  }
}

/**
 * 흡수한 키가 백엔드에 실제로 기록된 뒤(또는 백엔드에서 삭제된 뒤)에만 localStorage 원본을 지운다.
 *  · 남겨 두면 백엔드에서 지운 체크포인트·세이브를 다음 부팅의 흡수가 다시 되살린다(PR #135 Major 2).
 *  · 백엔드 기록이 실패하면 이 함수까지 오지 않아 원본이 남는다(유실 방지 — 다음 부팅에 재흡수).
 *  · 삭제 실패는 무시한다 — 다음 부팅에는 백엔드 값이 이미 있어 흡수(cache.has)가 건너뛰어진다.
 */
function forgetAbsorbedKey(key: string): void {
  if (!absorbedKeys.has(key)) return;
  absorbedKeys.delete(key);
  try {
    if (typeof window !== 'undefined' && window.localStorage) window.localStorage.removeItem(key);
  } catch (_) {
    /* localStorage 삭제 불가 → 무시 */
  }
}

/** 편의 묶음 — `AppStorage.flush()` 처럼 모듈 네임스페이스로도 쓸 수 있다. */
export const AppStorage = {
  APP_STORAGE_KEYS,
  PRELOAD_TIMEOUT_MS,
  localStorageBackend,
  getItem,
  setItem,
  removeItem,
  hasItem,
  preloadAll,
  isPreloadComplete,
  whenPreloaded,
  flush,
  setBackend,
  getBackend,
  installFlushHooks,
  resetForTests,
};
