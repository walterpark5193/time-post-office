import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  WORLD_NODE_POS, ROUTE_EDGE_ANGLE_OFFSET, ROUTE_SEGMENT_BEND, circleEdgePoint, difficultyStars,
  routePathD, routeSegmentState, stageDifficulty, stageShortName,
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

test('원주 교차점은 중심에서 다른 노드 방향으로 정확히 반지름만큼 떨어진다', () => {
  const center = { x: 50, y: 50 };
  const toward = { x: 80, y: 90 };
  const p = circleEdgePoint(center, toward, 8);
  assert.ok(Math.abs(Math.hypot(p.x - center.x, p.y - center.y) - 8) < 1e-9);
  // 중심→다른 노드 방향 선 위에 있다 (외적 0)
  const cross = (p.x - center.x) * (toward.y - center.y) - (p.y - center.y) * (toward.x - center.x);
  assert.ok(Math.abs(cross) < 1e-9);
  // 반지름이 거리 절반보다 크면 두 중심의 중간에서 멈춘다
  const clamped = circleEdgePoint(center, { x: 54, y: 50 }, 10);
  assert.deepEqual(clamped, { x: 52, y: 50 });
  // 반지름 0 이면 중심 그대로
  assert.deepEqual(circleEdgePoint(center, toward, 0), center);
});

test('원주 각도 보정 — 반지름은 그대로 두고 원주를 돌아 닿는다', () => {
  const c = { x: 50, y: 50 };
  // 아래(화면 +y)를 향하는 방향에서 +90° 보정 → 화면 기준 시계 방향인 왼쪽(-x)
  const turned = circleEdgePoint(c, { x: 50, y: 80 }, 10, 90);
  assert.ok(Math.abs(Math.hypot(turned.x - c.x, turned.y - c.y) - 10) < 1e-9);
  assert.ok(Math.abs(turned.x - 40) < 1e-9 && Math.abs(turned.y - 50) < 1e-9);
});

test('노선 구간 설정: 구간 4개에 휨·각도 보정표가 빠짐없이 있고, 이름표를 피하는 구간만 보정값이 있다', () => {
  assert.equal(ROUTE_SEGMENT_BEND.length, 4);
  assert.equal(ROUTE_EDGE_ANGLE_OFFSET.length, 4);
  assert.deepEqual(ROUTE_EDGE_ANGLE_OFFSET.map((a) => a[0] === 0 && a[1] === 0), [true, false, true, false]);
});

test('노선 path는 원 둘레 edge에서 시작해 edge에서 끝난다 (원·중심을 뚫지 않는다)', () => {
  const a = { x: 53, y: 77 };
  const b = { x: 21, y: 59 };
  const rA = 7.1;
  const rB = 6.4;
  const d = routePathD(a, b, 6, rA, rB);
  const m = d.match(/^M ([\d.]+) ([\d.]+) Q ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)$/);
  assert.ok(m, `unexpected path: ${d}`);
  const start = { x: Number(m[1]), y: Number(m[2]) };
  const end = { x: Number(m[5]), y: Number(m[6]) };
  const distA = Math.hypot(start.x - a.x, start.y - a.y);
  const distB = Math.hypot(end.x - b.x, end.y - b.y);
  assert.ok(Math.abs(distA - rA) < 0.15, `start not on ring: ${distA}`);
  assert.ok(Math.abs(distB - rB) < 0.15, `end not on ring: ${distB}`);
  // 두 원의 중심에서 각각 반지름 이상 떨어진 바깥쪽에 있다
  assert.ok(distA >= rA - 0.02 && distB >= rB - 0.02);
  // 진행 방향(음의 x, 음의 y)으로 원주가 당겨진 위치
  assert.ok(start.x < a.x && start.y < a.y);
  assert.ok(end.x > b.x && end.y > b.y);
});

test('맵 선택 소스에 한자(完 등 CJK)가 남아 있지 않다', () => {
  const root = process.cwd();
  const read = (rel: string): string => fs.readFileSync(path.join(root, rel), 'utf8');
  const cjk = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/;
  for (const rel of ['src/ui/stageMapArt.ts', 'index.html']) {
    assert.ok(!cjk.test(read(rel)), `${rel} 에 한자가 남아 있다`);
  }
  // GameScene 의 맵 선택 렌더 구간만 검사한다(다른 화면의 편지 봉투 소인 完 은 대상 밖)
  const gameSource = read('src/game/GameScene.ts');
  const from = gameSource.indexOf('private renderStageSelect');
  const to = gameSource.indexOf('private bindUi', from);
  assert.ok(from > 0 && to > from, 'renderStageSelect 구간을 찾지 못했다');
  assert.ok(!cjk.test(gameSource.slice(from, to)), 'renderStageSelect 에 한자가 남아 있다');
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
