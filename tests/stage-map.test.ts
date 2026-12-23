import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  WORLD_NODE_POS, difficultyStars, routePathD, routeSegmentState,
  stageDifficulty, stageShortName,
} from '../src/ui/stageMapArt';

test('전체 지도 노드 5개가 지도 그림 안에 있다', () => {
  assert.equal(WORLD_NODE_POS.length, 5);
  for (const p of WORLD_NODE_POS) {
    assert.ok(p.x > 8 && p.x < 92 && p.y > 8 && p.y < 92, `node ${p.x},${p.y} outside map`);
  }
});

test('최종 목적지(궤도)는 지도 중심 근처, 출발(본관)은 아래쪽', () => {
  const last = WORLD_NODE_POS[WORLD_NODE_POS.length - 1];
  assert.ok(Math.hypot(last.x - 50, last.y - 50) < 9);
  assert.ok(WORLD_NODE_POS[0].y > 70);
});

test('노선 구간 상태: 클리어=done, 해금=개방, 그 외 잠김', () => {
  assert.equal(routeSegmentState(true, true), 'done');
  assert.equal(routeSegmentState(true, false), 'done');
  assert.equal(routeSegmentState(false, true), 'open');
  assert.equal(routeSegmentState(false, false), 'locked');
});

test('노선 path는 시작·끝 노드를 잇는 곡선', () => {
  const d = routePathD({ x: 53, y: 77 }, { x: 21, y: 59 });
  assert.match(d, /^M 53 77 Q [\d.]+ [\d.]+ 21 59$/);
});

test('짧은 이름과 난이도 별이 스테이지 순서와 맞는다', () => {
  assert.deepEqual(
    (['post', 'hanok', 'desert', 'harbor', 'orbit'] as const).map(stageShortName),
    ['본관', '한양', '황야', '항구', '궤도'],
  );
  assert.deepEqual([0, 1, 2, 3, 4].map(stageDifficulty), [1, 2, 3, 4, 5]);
  assert.equal(difficultyStars(0), '★');
  assert.equal(difficultyStars(4), '★★★★★');
  assert.equal(stageDifficulty(99), 5);
});
