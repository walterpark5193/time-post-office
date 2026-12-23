import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyEvent, computeMetrics, createEmptyStore, parseStore,
  localDateKey, addDaysKey, MAX_EVENTS, type AnalyticsEvent,
} from '../src/analytics/Analytics.ts';

function ev(n: AnalyticsEvent['n'], d: string, p: AnalyticsEvent['p'] = {}): AnalyticsEvent {
  return { n, t: Date.parse(d + 'T12:00:00'), d, p };
}

test('localDateKey/addDaysKey: 월말 경계', () => {
  assert.equal(localDateKey(new Date(2026, 11, 24)), '2026-12-24');
  assert.equal(addDaysKey('2026-12-31', 1), '2027-01-01');
  assert.equal(addDaysKey('2026-02-28', 1), '2026-03-01');
});

test('D1: 첫 방문 다음 날 재방문하면 returnedD1', () => {
  const store = createEmptyStore();
  applyEvent(store, ev('app_open', '2026-12-24'));
  assert.equal(store.summary.returnedD1, false);
  applyEvent(store, ev('app_open', '2026-12-26')); // D2만으로는 아님
  assert.equal(store.summary.returnedD1, false);
  applyEvent(store, ev('app_open', '2026-12-25')); // D1 날짜가 뒤늦게 들어와도 판정
  assert.equal(store.summary.returnedD1, true);
  assert.equal(store.summary.firstSeenDate, '2026-12-24');
  assert.equal(store.summary.activeDays.length, 3);
});

test('완주율/진화 도달/공유율 집계 — 모드별 분리', () => {
  const store = createEmptyStore();
  applyEvent(store, ev('run_end', '2026-12-24', { mode: 'quick', cleared: true, evolutions: 1 }));
  applyEvent(store, ev('run_end', '2026-12-24', { mode: 'quick', cleared: false, evolutions: 0 }));
  applyEvent(store, ev('run_end', '2026-12-24', { mode: 'normal', cleared: true, evolutions: 2 }));
  applyEvent(store, ev('evolution', '2026-12-24', { weaponId: 'a' }));
  applyEvent(store, ev('share_click', '2026-12-24'));
  applyEvent(store, ev('share_result', '2026-12-24', { result: 'shared' }));
  applyEvent(store, ev('share_result', '2026-12-24', { result: 'cancelled' }));
  const m = computeMetrics(store.summary);
  assert.equal(m.clearRate, 2 / 3);
  assert.equal(m.clearRateByMode.quick, 0.5);
  assert.equal(m.clearRateByMode.normal, 1);
  assert.equal(m.evolutionReachRate, 2 / 3);
  assert.equal(m.shareRate, 1 / 3);
  assert.equal(store.summary.shareClicks, 1);
  assert.equal(store.summary.evolutions, 1);
});

test('링버퍼 상한 — 집계는 잘려도 누적 유지', () => {
  const store = createEmptyStore();
  for (let i = 0; i < MAX_EVENTS + 50; i++) {
    applyEvent(store, ev('run_end', '2026-12-24', { mode: 'quick', cleared: true, evolutions: 0 }));
  }
  assert.equal(store.events.length, MAX_EVENTS);
  assert.equal(store.summary.runs, MAX_EVENTS + 50);
});

test('parseStore: 손상/미래 버전/이상값 방어', () => {
  assert.equal(parseStore(null).summary.runs, 0);
  assert.equal(parseStore('{broken').summary.runs, 0);
  assert.equal(parseStore(JSON.stringify({ version: 99 })).summary.runs, 0);
  const store = parseStore(JSON.stringify({
    version: 1,
    summary: { runs: 3, clears: -1, firstSeenDate: 'bad', activeDays: ['2026-12-24', 'x'] },
    events: [{ n: 'run_end', t: 1, d: '2026-12-24', p: { mode: 'quick', nested: { a: 1 } } },
      { n: 'unknown_event', t: 2, d: '2026-12-24', p: {} }],
  }));
  assert.equal(store.summary.runs, 3);
  assert.equal(store.summary.clears, 0);
  assert.equal(store.summary.firstSeenDate, null);
  assert.deepEqual(store.summary.activeDays, ['2026-12-24']);
  assert.equal(store.events.length, 1);
  assert.deepEqual(store.events[0].p, { mode: 'quick' });
});
