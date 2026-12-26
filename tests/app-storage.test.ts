/**
 * AppStorage 단위 테스트 (src/save/AppStorage.ts)
 *   실행: npm run test:storage
 *   — Node 22 의 타입 스트리핑(--experimental-strip-types)으로 실행하므로 추가 의존성이 없다.
 *
 *  검증 항목:
 *   · preloadAll() → 메모리 캐시 + 기존 동기 getItem/setItem/removeItem API
 *   · 비동기 쓰기 큐(직렬 · 키별 최신 값 병합) · flush(): Promise<boolean> 계약
 *   · 백엔드 실패: flush false · 캐시/큐 유지 · 복구 후 true · 1회 재시도
 *   · flush(timeoutMs)/preloadAll(timeoutMs) 시간 초과
 *   · StorageBackend 교체(setBackend) — 추후 토스 Storage SDK 연결 지점
 *   · APP_STORAGE_KEYS 24개 ↔ 실제 소스의 저장 키 일치(누락 방지)
 *   · localStorage 흡수 후 원본 삭제(PR #135 사후 판정 Major 2) — 흡수분 백엔드 기록 성공 뒤 원본 제거 · 재부팅 부활 0 · 실패 시 원본 유지
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  AppStorage,
  APP_STORAGE_KEYS,
  localStorageBackend,
  resetForTests,
  setBackend,
  getBackend,
  preloadAll,
  flush,
  getItem,
  setItem,
  removeItem,
  hasItem,
} from '../src/save/AppStorage.ts';

type FakeOpts = {
  /** setItem/removeItem 지연(ms) — 비동기 백엔드(Toss Storage) 모사 */
  delayMs?: number;
  /** getItem 지연(ms) */
  getDelayMs?: number;
  /** true 를 돌려주면 이번 쓰기를 실패시킨다 */
  shouldFailSet?: (key: string, value: string | null, call: number) => boolean;
  /** getItem 이 throw 할 키 */
  throwOnGet?: Set<string>;
};

type FakeBackend = {
  name: string;
  store: Map<string, string>;
  writes: Array<{ key: string; value: string | null; call: number }>;
  getItem(key: string): string | null | Promise<string | null>;
  setItem(key: string, value: string): void | Promise<void>;
  removeItem(key: string): void | Promise<void>;
};

function makeFakeBackend(initial: Record<string, string> = {}, opts: FakeOpts = {}): FakeBackend {
  const store = new Map<string, string>(Object.entries(initial));
  const writes: FakeBackend['writes'] = [];
  let call = 0;
  const delay = (ms?: number) => (ms && ms > 0 ? new Promise<void>((r) => setTimeout(r, ms)) : null);
  return {
    name: 'fake',
    store,
    writes,
    getItem(key) {
      const wait = delay(opts.getDelayMs);
      const read = () => {
        if (opts.throwOnGet && opts.throwOnGet.has(key)) throw new Error('get failed: ' + key);
        return store.has(key) ? (store.get(key) as string) : null;
      };
      return wait ? wait.then(read) : read();
    },
    setItem(key, value) {
      const c = ++call;
      writes.push({ key, value, call: c });
      const write = () => {
        if (opts.shouldFailSet && opts.shouldFailSet(key, value, c)) throw new Error('set failed: ' + key);
        store.set(key, value);
      };
      const wait = delay(opts.delayMs);
      if (!wait) { write(); return; }
      return wait.then(write);
    },
    removeItem(key) {
      const c = ++call;
      writes.push({ key, value: null, call: c });
      const write = () => {
        if (opts.shouldFailSet && opts.shouldFailSet(key, null, c)) throw new Error('remove failed: ' + key);
        store.delete(key);
      };
      const wait = delay(opts.delayMs);
      if (!wait) { write(); return; }
      return wait.then(write);
    },
  };
}

const SAVE_KEY = 'time_post_office_save_v1';
const MODE_KEY = 'time_post_office_mode_v1';
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

test('preloadAll — 백엔드 값을 메모리 캐시로 올리고 동기 getItem/hasItem 으로 읽는다', async () => {
  resetForTests();
  const fake = makeFakeBackend({ [SAVE_KEY]: '{"version":8}', [MODE_KEY]: 'express' });
  setBackend(fake);
  const ok = await preloadAll(200);
  assert.equal(ok, true);
  assert.equal(getItem(SAVE_KEY), '{"version":8}');
  assert.equal(getItem(MODE_KEY), 'express');
  assert.equal(getItem('time_post_office_bgm_v1'), null);
  assert.equal(hasItem(SAVE_KEY), true);
  assert.equal(hasItem('time_post_office_bgm_v1'), false);
  assert.equal(getBackend().name, 'fake');
});

test('preloadAll — 읽기 실패 키는 null 로 두고 나머지 키는 채운다', async () => {
  resetForTests();
  const fake = makeFakeBackend({ [SAVE_KEY]: 's', [MODE_KEY]: 'express' }, { throwOnGet: new Set([SAVE_KEY]) });
  setBackend(fake);
  assert.equal(await preloadAll(200), true);
  assert.equal(getItem(SAVE_KEY), null);
  assert.equal(getItem(MODE_KEY), 'express');
});

test('preloadAll — 이미 메모리에 쓴 값은 백엔드 값으로 덮지 않는다', async () => {
  resetForTests();
  const fake = makeFakeBackend({ [SAVE_KEY]: 'old' }, { getDelayMs: 20 });
  setBackend(fake);
  const p = preloadAll(500);
  setItem(SAVE_KEY, 'new'); // preload 진행 중 쓰기
  assert.equal(await p, true);
  assert.equal(getItem(SAVE_KEY), 'new');
  assert.equal(await flush(), true);
  assert.equal(fake.store.get(SAVE_KEY), 'new');
});

test('setItem — 캐시는 즉시, 백엔드 기록은 비동기 · flush() 가 완료를 기다려 true', async () => {
  resetForTests();
  const fake = makeFakeBackend({}, { delayMs: 15 });
  setBackend(fake);
  await preloadAll(100);
  setItem(SAVE_KEY, 'v1');
  assert.equal(getItem(SAVE_KEY), 'v1'); // 캐시 즉시 반영
  assert.equal(fake.store.has(SAVE_KEY), false); // 아직 백엔드 기록 전(비동기)
  assert.equal(await flush(), true);
  assert.equal(fake.store.get(SAVE_KEY), 'v1'); // flush 완료 시점엔 기록 완료
});

test('동기 백엔드(localStorageBackend 형태) — setItem 이 그 자리에서 기록된다(웹 동작 동일)', async () => {
  resetForTests();
  const fake = makeFakeBackend({}); // delay 없음 = 동기 백엔드
  setBackend(fake);
  await preloadAll(100);
  setItem(SAVE_KEY, 'sync-value');
  assert.equal(fake.store.get(SAVE_KEY), 'sync-value'); // await 없이도 이미 기록됨
  assert.equal(await flush(), true);
});

test('키별 최신 값 병합 — 앞선 키가 기록되는 동안 쌓인 같은 키의 연속 쓰기는 마지막 값 하나만 기록된다', async () => {
  resetForTests();
  const fake = makeFakeBackend({}, { delayMs: 20 });
  setBackend(fake);
  await preloadAll(100);
  setItem(SAVE_KEY, 'a'); // 곧바로 드레인 시작(20ms)
  setItem(MODE_KEY, '1');
  setItem(MODE_KEY, '2');
  setItem(MODE_KEY, '3');
  assert.equal(await flush(), true);
  const modeWrites = fake.writes.filter((w) => w.key === MODE_KEY).map((w) => w.value);
  assert.deepEqual(modeWrites, ['3']);
  assert.equal(fake.store.get(MODE_KEY), '3');
  assert.equal(fake.store.get(SAVE_KEY), 'a');
});

test('removeItem — 캐시 삭제 + 백엔드 삭제 · flush true', async () => {
  resetForTests();
  const fake = makeFakeBackend({ [SAVE_KEY]: 'x' }, { delayMs: 5 });
  setBackend(fake);
  await preloadAll(100);
  removeItem(SAVE_KEY);
  assert.equal(getItem(SAVE_KEY), null);
  assert.equal(hasItem(SAVE_KEY), false);
  assert.equal(await flush(), true);
  assert.equal(fake.store.has(SAVE_KEY), false);
});

test('flush — 백엔드가 계속 실패하면 false · 캐시와 큐에 남고 · 복구 후 flush 로 기록된다', async () => {
  resetForTests();
  let failing = true;
  const fake = makeFakeBackend({}, { delayMs: 5, shouldFailSet: () => failing });
  setBackend(fake);
  await preloadAll(100);
  setItem(SAVE_KEY, 'keep');
  assert.equal(await flush(), false);
  assert.equal(getItem(SAVE_KEY), 'keep'); // 캐시 유지
  assert.equal(fake.store.has(SAVE_KEY), false); // 백엔드 미기록
  // 실패가 이어져도 flush 는 false, 큐에 남아 있다가
  assert.equal(await flush(), false);
  failing = false;
  assert.equal(await flush(), true); // 복구 후 재시도 성공
  assert.equal(fake.store.get(SAVE_KEY), 'keep');
  assert.equal(await flush(), true); // 큐가 비면 이후 flush 도 true
});

test('flush — 일시적 1회 실패는 재시도로 성공한다', async () => {
  resetForTests();
  let firstCall = true;
  const fake = makeFakeBackend({}, { shouldFailSet: () => { if (firstCall) { firstCall = false; return true; } return false; } });
  setBackend(fake);
  await preloadAll(100);
  setItem(SAVE_KEY, 'v');
  assert.equal(await flush(), true);
  assert.equal(fake.store.get(SAVE_KEY), 'v');
});

test('실패한 키에 새 값을 쓰면 그 최신 값으로 다시 기록된다', async () => {
  resetForTests();
  let failing = true;
  const fake = makeFakeBackend({}, { shouldFailSet: () => failing });
  setBackend(fake);
  await preloadAll(100);
  setItem(SAVE_KEY, 'old');
  assert.equal(await flush(), false);
  failing = false;
  setItem(SAVE_KEY, 'new'); // 새 쓰기가 실패분 큐를 대체해 재시도
  assert.equal(await flush(), true);
  assert.equal(fake.store.get(SAVE_KEY), 'new');
});

test('flush(timeoutMs) — 제한 시간 안에 끝나지 않으면 false · 완료 후 flush 는 true', async () => {
  resetForTests();
  const fake = makeFakeBackend({}, { delayMs: 120 });
  setBackend(fake);
  await preloadAll(100);
  setItem(SAVE_KEY, 'slow');
  assert.equal(await flush(20), false); // 타임아웃 → 지급 경로가 실패로 처리할 수 있다
  assert.equal(fake.store.has(SAVE_KEY), false);
  assert.equal(await flush(), true); // 진행 중인 기록이 끝나면 true
  assert.equal(fake.store.get(SAVE_KEY), 'slow');
});

test('preloadAll(timeoutMs) — 느린 백엔드면 false 로 반환하고 게임을 막지 않는다(뒤이어 캐시 채움)', async () => {
  resetForTests();
  const fake = makeFakeBackend({ [SAVE_KEY]: 'late' }, { getDelayMs: 60 });
  setBackend(fake);
  const ok = await preloadAll(10);
  assert.equal(ok, false);
  assert.equal(getItem(SAVE_KEY), null); // 아직 안 옴 → 호출부는 기본값으로 진행
  await sleep(90);
  assert.equal(getItem(SAVE_KEY), 'late'); // 늦게 도착한 값이 캐시를 채운다
});

test('setBackend — 백엔드를 교체하면 preloadAll/setItem/flush 가 새 백엔드를 쓴다 · 잘못된 인자 거부', async () => {
  resetForTests();
  const a = makeFakeBackend({ [SAVE_KEY]: 'from-a' });
  const b = makeFakeBackend({ [SAVE_KEY]: 'from-b' }, { delayMs: 5 });
  setBackend(a);
  await preloadAll(100);
  assert.equal(getItem(SAVE_KEY), 'from-a');
  setBackend(b);
  assert.equal(getBackend().name, 'fake');
  await preloadAll(100); // 캐시에 이미 있는 키는 유지 — setBackend 는 새로 시작(preload 전)에만 쓴다
  assert.equal(getItem(SAVE_KEY), 'from-a');
  setItem(MODE_KEY, 'express');
  assert.equal(await flush(), true);
  assert.equal(b.store.get(MODE_KEY), 'express');
  assert.equal(a.store.has(MODE_KEY), false);
  assert.throws(() => setBackend(null as unknown as typeof a), /StorageBackend/);
  assert.throws(() => setBackend({ name: 'x' } as unknown as typeof a), /StorageBackend/);
});

test('기본 백엔드는 localStorageBackend — resetForTests 뒤 getBackend() === localStorageBackend', () => {
  resetForTests();
  assert.equal(getBackend(), localStorageBackend);
  assert.equal(getItem(SAVE_KEY), null);
});

test('APP_STORAGE_KEYS — 24개(본게임 21 + 벤치 3) · 중복 0 · 실제 소스의 time_post_office_* 저장 키 누락 0', () => {
  assert.equal(APP_STORAGE_KEYS.length, 24);
  assert.equal(new Set(APP_STORAGE_KEYS).size, 24);
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const engine = JSON.parse(fs.readFileSync(path.join(root, 'src/config/engine.json'), 'utf8'));
  for (const k of ['storageKey', 'backupKey', 'corruptTestStashKey', 'benchStorageKey', 'benchBackupKey', 'benchCorruptTestStashKey']) {
    assert.ok(APP_STORAGE_KEYS.includes(engine.save[k]), 'engine.json save.' + k + ' 누락: ' + engine.save[k]);
  }
  // 소스 전체에서 발견되는 time_post_office_* 문자열 키가 모두 목록에 있는지(새 키 누락 방지)
  const found = new Set<string>();
  const walk = (dir: string): void => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) { walk(p); continue; }
      if (!p.endsWith('.ts') || p.endsWith('AppStorage.ts')) continue;
      const text = fs.readFileSync(p, 'utf8');
      for (const m of text.matchAll(/'(time_post_office_[a-z0-9_]+)'/g)) found.add(m[1]);
    }
  };
  walk(path.join(root, 'src'));
  const missing = [...found].filter((k) => !APP_STORAGE_KEYS.includes(k));
  assert.deepEqual(missing, [], 'APP_STORAGE_KEYS 에 없는 저장 키: ' + missing.join(', '));
  // AppStorage 모듈 객체가 함수 API 를 그대로 노출한다
  assert.equal(typeof AppStorage.preloadAll, 'function');
  assert.equal(typeof AppStorage.flush, 'function');
  assert.equal(typeof AppStorage.setItem, 'function');
});

/* ───────────── localStorage 흡수 후 원본 삭제 (PR #135 사후 판정 Major 2) ───────────── */

type FakeLocalStorage = {
  store: Map<string, string>;
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
};

function makeFakeLocalStorage(initial: Record<string, string> = {}): FakeLocalStorage {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    store,
    getItem: (key: string) => (store.has(key) ? (store.get(key) as string) : null),
    setItem: (key: string, value: string) => { store.set(key, value); },
    removeItem: (key: string) => { store.delete(key); },
  };
}

/** 가짜 window.localStorage 설치 — 끝나면 원래 window 로 되돌린다 */
async function withFakeLocalStorage(ls: FakeLocalStorage, fn: () => Promise<void>): Promise<void> {
  const g = globalThis as { window?: unknown };
  const prev = g.window;
  g.window = { localStorage: ls };
  resetForTests();
  try {
    await fn();
  } finally {
    resetForTests();
    if (prev === undefined) delete g.window;
    else g.window = prev;
  }
}

test('localStorage 흡수(Major 2) — 흡수분이 백엔드에 기록(flush 성공)되면 localStorage 원본 키를 지운다', async () => {
  const CP_KEY = 'time_post_office_run_checkpoint_v1';
  const ls = makeFakeLocalStorage({ [CP_KEY]: '{"v":2}', [SAVE_KEY]: '{"version":9,"commemorativeStamps":12}' });
  await withFakeLocalStorage(ls, async () => {
    const backend = makeFakeBackend({}, { delayMs: 5 }); // 비동기 백엔드(Toss Storage 모사)
    setBackend(backend);
    await preloadAll();
    assert.equal(await flush(), true);
    // 캐시·백엔드에는 흡수된 값이 있고, localStorage 원본은 지워졌다
    assert.equal(getItem(CP_KEY), '{"v":2}');
    assert.equal(backend.store.get(CP_KEY), '{"v":2}');
    assert.equal(backend.store.get(SAVE_KEY), '{"version":9,"commemorativeStamps":12}');
    assert.equal(ls.getItem(CP_KEY), null, '흡수한 체크포인트 원본이 localStorage 에 남아 있다');
    assert.equal(ls.getItem(SAVE_KEY), null, '흡수한 세이브 원본이 localStorage 에 남아 있다');
  });
});

test('localStorage 흡수(Major 2) — 흡수 → 삭제 → 재부팅: 삭제한 체크포인트가 되살아나지 않는다', async () => {
  const CP_KEY = 'time_post_office_run_checkpoint_v1';
  const ls = makeFakeLocalStorage({ [CP_KEY]: '{"v":2,"elapsed":321}', [SAVE_KEY]: '{"version":9,"commemorativeStamps":40}' });
  await withFakeLocalStorage(ls, async () => {
    // 1차 부팅 — 토스 Storage 모사(비어 있음)로 흡수
    const first = makeFakeBackend({}, { delayMs: 2 });
    setBackend(first);
    await preloadAll();
    assert.equal(await flush(), true);
    // 런 종료로 체크포인트 삭제(백엔드에서도 삭제)
    removeItem(CP_KEY);
    assert.equal(await flush(), true);
    assert.equal(first.store.has(CP_KEY), false);
    // 재부팅 — 캐시 초기화 + 같은 저장소 내용으로 새 백엔드
    const rebooted = makeFakeBackend(Object.fromEntries(first.store));
    resetForTests();
    setBackend(rebooted);
    await preloadAll();
    await flush();
    assert.equal(hasItem(CP_KEY), false, '삭제했던 체크포인트가 흡수로 되살아났다');
    assert.equal(getItem(SAVE_KEY), '{"version":9,"commemorativeStamps":40}');
  });
});

test('localStorage 흡수(Major 2) — 백엔드 기록이 실패하면 localStorage 원본을 남겨 두고, 복구된 flush 에서 지운다', async () => {
  const ls = makeFakeLocalStorage({ [MODE_KEY]: 'express' });
  await withFakeLocalStorage(ls, async () => {
    let failing = true;
    const backend = makeFakeBackend({}, { shouldFailSet: () => failing });
    setBackend(backend);
    await preloadAll();
    assert.equal(await flush(60), false);
    assert.equal(ls.getItem(MODE_KEY), 'express', '기록 실패 시 원본을 지우면 유실된다');
    failing = false;
    assert.equal(await flush(), true);
    assert.equal(backend.store.get(MODE_KEY), 'express');
    assert.equal(ls.getItem(MODE_KEY), null, '기록 성공 뒤에는 원본을 지운다');
  });
});
