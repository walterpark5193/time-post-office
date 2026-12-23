import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ShuffleBag } from '../src/game/ShuffleBag';

// 결정적 난수 (mulberry32)
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('가뭄 방지: 한 주기 안에 모든 후보가 가중치만큼 등장한다', () => {
  const bag = new ShuffleBag();
  const pool = new Map([['a', 1], ['b', 2], ['c', 1]]);
  const rand = rng(42);
  const counts = new Map<string, number>();
  for (let i = 0; i < 4; i++) {
    const id = bag.draw(pool, new Set(), rand);
    assert.ok(id !== null);
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  assert.equal(counts.get('a'), 1);
  assert.equal(counts.get('b'), 2);
  assert.equal(counts.get('c'), 1);
});

test('같은 회차 중복 방지: exclude 카드는 뽑히지 않고 주머니에 남는다', () => {
  const bag = new ShuffleBag();
  const pool = new Map([['a', 1], ['b', 1]]);
  const rand = rng(7);
  const first = bag.draw(pool, new Set(), rand)!;
  const second = bag.draw(pool, new Set([first]), rand)!;
  assert.notEqual(first, second);
});

test('풀 변경: 사라진 카드는 제거되고 새 카드는 들어온다', () => {
  const bag = new ShuffleBag();
  const rand = rng(3);
  bag.draw(new Map([['a', 1], ['b', 1]]), new Set(), rand);
  const id = bag.draw(new Map([['c', 1]]), new Set(), rand);
  assert.equal(id, 'c');
});

test('consume: 보장 카드로 뽑힌 만큼 주머니에서 빠진다', () => {
  const bag = new ShuffleBag();
  const pool = new Map([['a', 1], ['b', 1]]);
  bag.sync(pool);
  bag.consume('a');
  const id = bag.draw(pool, new Set(), rng(1));
  assert.equal(id, 'b');
});

test('전부 exclude면 null, 빈 풀이면 null', () => {
  const bag = new ShuffleBag();
  assert.equal(bag.draw(new Map([['a', 1]]), new Set(['a']), rng(1)), null);
  assert.equal(bag.draw(new Map(), new Set(), rng(1)), null);
});
