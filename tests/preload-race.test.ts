/**
 * preload 레이스 회귀 테스트
 *   실행: esbuild tests/preload-race.test.ts --bundle --platform=node --format=esm \
 *           --outfile=/tmp/preload-race.mjs && node --test /tmp/preload-race.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AppStorage, resetForTests, setBackend, preloadAll,
  getItem, setItem, removeItem,
} from '../src/save/AppStorage.ts';
import { SaveManager } from '../src/save/SaveManager.ts';

const SAVE_KEY = 'time_post_office_save_v1';
const MODE_KEY = 'time_post_office_mode_v1';
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function slowBackend(initial: Record<string, string>, getDelayMs: number) {
  const store = new Map(Object.entries(initial));
  return {
    name: 'slow-fake',
    store,
    getItem(key: string) {
      return sleep(getDelayMs).then(() => (store.has(key) ? store.get(key)! : null));
    },
    setItem(key: string, value: string) { store.set(key, value); },
    removeItem(key: string) { store.delete(key); },
  };
}

test('preload 중 removeItem 한 키는 늦게 도착한 preload 값으로 되살아나지 않는다', async () => {
  resetForTests();
  setBackend(slowBackend({ [SAVE_KEY]: 'old-save', [MODE_KEY]: 'express' }, 30));
  const p = preloadAll(500);
  removeItem(SAVE_KEY);
  assert.equal(await p, true);
  assert.equal(getItem(SAVE_KEY), null);
  assert.equal(getItem(MODE_KEY), 'express');
});

test('preload 타임아웃 뒤에도 중복 호출은 같은 읽기에 합류하고 완료를 알 수 있다', async () => {
  resetForTests();
  setBackend(slowBackend({ [SAVE_KEY]: 'late-save' }, 40));
  assert.equal(await preloadAll(5), false);
  assert.equal(AppStorage.isPreloadComplete(), false);
  assert.equal(await preloadAll(500), true); // 새 읽기가 아니라 진행 중 읽기에 합류
  assert.equal(AppStorage.isPreloadComplete(), true);
  assert.equal(getItem(SAVE_KEY), 'late-save');
});

test('preload 미완료 시 SaveManager 기본값이 실제 세이브를 덮어쓰지 않는다', async () => {
  resetForTests();
  const realSave = JSON.stringify({ version: 8, commemorativeStamps: 777 });
  const backend = slowBackend({ [SAVE_KEY]: realSave }, 40);
  setBackend(backend);
  assert.equal(await preloadAll(5), false); // 타임아웃 — 게임이 먼저 시작된 상황
  const sm = new SaveManager({
    storageKey: SAVE_KEY,
    backupKey: SAVE_KEY + '_backup',
    currentVersion: 8,
    corruptTestStashKey: SAVE_KEY + '_stash',
  } as any);
  const res = sm.load();
  assert.equal(res.status, 'default');
  assert.ok(res.message.length > 0); // 무음이 아니라 안내가 있다
  assert.equal(sm.save(), false); // 도착 전 덮어쓰기 잠금
  assert.equal(backend.store.get(SAVE_KEY), realSave); // 원본 그대로
  await AppStorage.whenPreloaded();
  assert.equal(sm.load().status, 'ok');
  assert.equal(sm.data.commemorativeStamps, 777); // 실제 세이브 반영
});
