import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WORLD_NODE_POS, routePathD, routeSegmentState, stageIconSvg, stageSceneSvg, worldMapDecorSvg } from '../src/ui/stageMapArt';

test('전체 지도 노드 5개가 원형 지도 안에 있다', () => {
  assert.equal(WORLD_NODE_POS.length, 5);
  for (const p of WORLD_NODE_POS) {
    assert.ok(Math.hypot(p.x - 50, p.y - 50) < 42, `node ${p.x},${p.y} outside circle`);
  }
});

test('최종 목적지(궤도)는 지도 중심 근처, 출발(본관)은 아래쪽', () => {
  const last = WORLD_NODE_POS[WORLD_NODE_POS.length - 1];
  assert.ok(Math.hypot(last.x - 50, last.y - 50) < 8);
  assert.ok(WORLD_NODE_POS[0].y > 75);
});

test('노선 구간 상태: 클리어=done, 해금=개방, 그 외 잠김', () => {
  assert.equal(routeSegmentState(true, true), 'done');
  assert.equal(routeSegmentState(true, false), 'done');
  assert.equal(routeSegmentState(false, true), 'open');
  assert.equal(routeSegmentState(false, false), 'locked');
});

test('노선 path는 시작·끝 노드를 잇는 곡선', () => {
  const d = routePathD({ x: 50, y: 84 }, { x: 19, y: 64 });
  assert.match(d, /^M 50 84 Q [\d.]+ [\d.]+ 19 64$/);
});

test('패턴별 아이콘·장면 SVG가 모두 생성된다', () => {
  for (const pattern of ['post', 'hanok', 'desert', 'harbor', 'orbit'] as const) {
    assert.match(stageIconSvg(pattern), /^<svg /);
    assert.match(stageSceneSvg(pattern, '#efe7d6'), /viewBox="0 0 320 96"/);
  }
  assert.match(worldMapDecorSvg(), /북/);
});
