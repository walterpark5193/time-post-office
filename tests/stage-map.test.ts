import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  WORLD_NODE_POS, WORLD_STAMP_SIZE_PCT, ROUTE_EDGE_PAD, ROUTE_EDGE_ANGLE_OFFSET, ROUTE_SEGMENT_BEND,
  boxEdgePoint, difficultyStars, routePathD, routeSegmentState, stageDifficulty, stageShortName,
  type RouteNodeBox,
} from '../src/ui/stageMapArt';

const TILE = WORLD_STAMP_SIZE_PCT / 2;
const box = (x: number, y: number): RouteNodeBox => ({ x, y, halfW: TILE, halfH: TILE });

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

test('우표 타일 크기·노선 간격이 지도에 맞는 범위다', () => {
  assert.ok(WORLD_STAMP_SIZE_PCT >= 16 && WORLD_STAMP_SIZE_PCT <= 28, `tile ${WORLD_STAMP_SIZE_PCT}%`);
  assert.ok(ROUTE_EDGE_PAD > 0 && ROUTE_EDGE_PAD < 3);
});

test('노선 path는 두 노드를 잇는 2차 베지어 곡선', () => {
  const d = routePathD(box(53, 77), box(21, 59));
  assert.match(d, /^M [\d.]+ [\d.]+ Q [\d.]+ [\d.]+ [\d.]+ [\d.]+$/);
});

test('타일 가장자리 접점은 상자 경계 위, 다른 노드 방향에 있다', () => {
  const b: RouteNodeBox = { x: 50, y: 50, halfW: 10, halfH: 6 };
  const toward = { x: 80, y: 90 };
  const p = boxEdgePoint(b, toward);
  // 경계 판정: max(|dx|/halfW, |dy|/halfH) = 1
  const norm = Math.max(Math.abs(p.x - b.x) / b.halfW, Math.abs(p.y - b.y) / b.halfH);
  assert.ok(Math.abs(norm - 1) < 1e-9, `not on edge: ${norm}`);
  // 중심→다른 노드 방향 선 위 (외적 0) + 앞쪽
  const cross = (p.x - b.x) * (toward.y - b.y) - (p.y - b.y) * (toward.x - b.x);
  assert.ok(Math.abs(cross) < 1e-9);
  assert.ok(p.x > b.x && p.y > b.y);
  // pad 만큼 바깥으로 띄운다
  const padded = boxEdgePoint(b, toward, 2);
  const normP = Math.max(Math.abs(padded.x - b.x) / (b.halfW + 2), Math.abs(padded.y - b.y) / (b.halfH + 2));
  assert.ok(Math.abs(normP - 1) < 1e-9);
  // 두 노드가 가까우면 중간점에서 멈춘다
  const clamped = boxEdgePoint(b, { x: 54, y: 50 }, 0, 0);
  assert.deepEqual(clamped, { x: 52, y: 50 });
  // 방향이 같으면 중심 그대로
  assert.deepEqual(boxEdgePoint(b, { x: 50, y: 50 }), { x: 50, y: 50 });
});

test('타일 가장자리 각도 보정 — 타일 둘레를 돌아 닿는다', () => {
  const b: RouteNodeBox = { x: 50, y: 50, halfW: 10, halfH: 10 };
  // 아래(화면 +y)를 향하는 방향에서 +90° 보정 → 화면 기준 시계 방향인 왼쪽(-x)
  const turned = boxEdgePoint(b, { x: 50, y: 80 }, 0, 90);
  assert.ok(Math.abs(turned.x - 40) < 1e-9 && Math.abs(turned.y - 50) < 1e-9);
});

test('노선 구간 설정: 구간 4개에 휨·각도 보정표가 빠짐없이 있고, 이름표를 피하는 구간만 보정값이 있다', () => {
  assert.equal(ROUTE_SEGMENT_BEND.length, 4);
  assert.equal(ROUTE_EDGE_ANGLE_OFFSET.length, 4);
  assert.deepEqual(ROUTE_EDGE_ANGLE_OFFSET.map((a) => a[0] === 0 && a[1] === 0), [true, false, true, false]);
});

test('노선 path는 타일 가장자리(pad 포함)에서 시작해 가장자리에서 끝난다 (타일·마을을 뚫지 않는다)', () => {
  const a = box(53, 77);
  const b = box(21, 59);
  const d = routePathD(a, b, 6, ROUTE_EDGE_PAD);
  const m = d.match(/^M ([\d.]+) ([\d.]+) Q ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)$/);
  assert.ok(m, `unexpected path: ${d}`);
  const start = { x: Number(m[1]), y: Number(m[2]) };
  const end = { x: Number(m[5]), y: Number(m[6]) };
  const edgeA = Math.max(Math.abs(start.x - a.x) / (a.halfW + ROUTE_EDGE_PAD), Math.abs(start.y - a.y) / (a.halfH + ROUTE_EDGE_PAD));
  const edgeB = Math.max(Math.abs(end.x - b.x) / (b.halfW + ROUTE_EDGE_PAD), Math.abs(end.y - b.y) / (b.halfH + ROUTE_EDGE_PAD));
  assert.ok(Math.abs(edgeA - 1) < 0.02, `start not on tile edge: ${edgeA}`);
  assert.ok(Math.abs(edgeB - 1) < 0.02, `end not on tile edge: ${edgeB}`);
  // 타일 밖(진행 방향 바깥쪽)에 있다 — 안쪽으로 들어가지 않는다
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

/* ── v4: 원형 링·체크 제거 · 선택 음각 부조 · 아이콘화 규칙 ── */

function ruleBlocks(css: string, selectorPart: string): string[] {
  const out: string[] = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(css))) {
    if (m[1].includes(selectorPart)) out.push(m[2]);
  }
  return out;
}

test('전체 지도 소스에 원형 링·체크 표시가 남아 있지 않다', () => {
  const root = process.cwd();
  const read = (rel: string): string => fs.readFileSync(path.join(root, rel), 'utf8');
  const game = read('src/game/GameScene.ts');
  const from = game.indexOf('private renderStageSelect');
  const to = game.indexOf('private bindUi', from);
  assert.ok(from > 0 && to > from);
  const block = game.slice(from, to);
  for (const banned of ['world-node-ring', 'world-node-stamp', 'createCheckIcon']) {
    assert.ok(!block.includes(banned), `renderStageSelect 에 ${banned} 가 남아 있다`);
  }
  assert.ok(!game.includes('createCheckIcon'), 'GameScene 에 체크 아이콘 생성 코드가 남아 있다');
  const html = read('index.html');
  assert.ok(!html.includes('✓'), 'index.html 에 체크 표시(✓)가 남아 있다');
  const icons = read('src/ui/mapIcons.ts');
  assert.ok(!icons.includes('M5.4 12.6') && !icons.includes('✓'), 'mapIcons 에 체크 표시 도형이 남아 있다');
  const css = read('src/styles/main.css');
  assert.ok(!css.includes('.world-node-ring'), 'CSS 에 .world-node-ring 이 남아 있다');
  assert.ok(!css.includes('.world-node-stamp'), 'CSS 에 .world-node-stamp 가 남아 있다');
  assert.ok(!css.includes('.world-frontier-pulse'), 'CSS 에 원형 맥동 링이 남아 있다');
  for (const body of ruleBlocks(css, '.world-node')) {
    assert.ok(!/border-radius\s*:\s*50%/.test(body), '노드 규칙에 원형(border-radius 50%)이 남아 있다');
  }
});

test('전체 지도 노드는 사각 우표 타일이고 선택은 음각(inset)·기본은 양각으로 갈린다', () => {
  const root = process.cwd();
  const read = (rel: string): string => fs.readFileSync(path.join(root, rel), 'utf8');
  const game = read('src/game/GameScene.ts');
  const from = game.indexOf('private renderStageSelect');
  const to = game.indexOf('private bindUi', from);
  const block = game.slice(from, to);
  assert.ok(block.includes("'world-node-tile'"), '우표 타일 요소가 없다');
  assert.ok(block.includes('world-node-window'), '타일 그림 창이 없다');
  assert.ok(block.includes('stageCropImg(idx)'), '마을 그림 crop 이 없다');
  assert.ok(block.includes("createMapIcon('postmark')"), '클리어 소인 자국 아이콘이 없다');
  assert.ok(block.includes("'aria-current'"), '선택 상태 aria-current 가 없다');
  const css = read('src/styles/main.css');
  const base = ruleBlocks(css, '.world-node-tile').find((b) => /0 5px 10px/.test(b));
  assert.ok(base, '기본 타일 양각 그림자(0 5px 10px)가 없다');
  const current = ruleBlocks(css, '.world-node.is-current .world-node-tile')[0] || '';
  assert.ok(/inset 0 5px 9px/.test(current), '선택 타일 음각(inset) 그림자가 없다');
  const hover = ruleBlocks(css, '.world-node:hover .world-node-tile')[0] || '';
  assert.ok(/translateY\(-3px\)/.test(hover), '호버 양각 3D(떠오름) 스타일이 없다');
  assert.ok(css.includes('.world-node-postmark'), '소인 자국 오버레이 스타일이 없다');
});

test('세부 지도는 기록 칩을 아이콘+숫자로만 그리고 뜻은 aria-label 이 전한다', () => {
  const root = process.cwd();
  const read = (rel: string): string => fs.readFileSync(path.join(root, rel), 'utf8');
  const game = read('src/game/GameScene.ts');
  const from = game.indexOf('private renderStageSelect');
  const to = game.indexOf('private bindUi', from);
  const block = game.slice(from, to);
  assert.ok(block.includes("chip(['postmark']"), '클리어 칩이 소인 아이콘을 쓴다');
  assert.ok(block.includes("chip(['clock']"), '최고 기록 칩이 시계 아이콘을 쓴다');
  assert.ok(block.includes("chip(['skull']"), '처치 칩이 해골 아이콘을 쓴다');
  assert.ok(block.includes("chip(['lock']"), '다음 해금 칩이 자물쇠 아이콘을 쓴다');
  assert.ok(block.includes("'aria-label', label"), '칩 aria-label 이 없다');
  assert.ok(!block.includes('createTextNode'), '기록 칩에 글자 노드를 그대로 넣는다');
  const metaFrom = game.indexOf('private renderDailyChallengeCard');
  const metaTo = game.indexOf('private syncDailyHudChip', metaFrom);
  const daily = game.slice(metaFrom, metaTo);
  assert.ok(daily.includes('createCharPortrait('), '오늘의 특급 배달원 초상이 없다');
  assert.ok(daily.includes('createStageStamp('), '오늘의 특급 마을 아이콘이 없다');
  assert.ok(daily.includes('dailyModifierIcon('), '오늘의 특급 변형 규칙 아이콘이 없다');
  assert.ok(daily.includes("status.setAttribute('aria-label', label)"), '일일 카드 상태 aria-label 이 없다');
  assert.ok(daily.includes("createMapIcon(icon)"), '일일 카드 상태 아이콘이 없다');
  assert.ok(!daily.includes("status.textContent = rec.cleared"), '일일 카드 상태가 아직 글자로 그려진다');
});

test('세부 지도 HTML 에서 글자 라벨이 아이콘·aria-label 로 바뀌었다', () => {
  const root = process.cwd();
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const from = html.indexOf('id="stage-detail-view"');
  const to = html.indexOf('<!-- 화면 4: 영구 강화', from);
  assert.ok(from > 0 && to > from);
  const detail = html.slice(from, to);
  // 사라진 글자 라벨
  for (const gone of ['정규 · 무기 6칸', '특급 · 무기 4칸', '>배달 방식<', '>특급 빌드 방향<', '>야간 할증<',
    '>적 강화 · 보상 +60%<', '>오늘의 특급<', '배달원 · 근무지 · 변형 규칙', '오늘의 특급 출발 · 우표 +50\n']) {
    assert.ok(!detail.includes(gone), `세부 지도에 글자 라벨이 남아 있다: ${gone}`);
  }
  // 아이콘 + aria-label
  for (const keep of ['aria-label="정규 15분 · 무기 6칸"', 'aria-label="특급 5분 · 무기 4칸"',
    'aria-label="배달 방식"', 'aria-label="야간 할증 — 적 강화 · 보상 +60%"',
    'aria-label="오늘의 특급"', 'aria-label="오늘의 특급 출발 · 우표 +50"', 'aria-label="미완료"',
    'map-ico map-ico-clock', 'map-ico map-ico-bolt', 'map-ico map-ico-blade', 'map-ico map-ico-moon',
    'map-ico map-ico-enemyUp', 'map-ico map-ico-daily']) {
    assert.ok(detail.includes(keep), `세부 지도에 아이콘/접근성 라벨이 없다: ${keep}`);
  }
  // 하단 주 CTA 문구는 유지 (시작 버튼 글자는 GameScene 이 '배달 출발!' 로 되돌린다)
  const game = fs.readFileSync(path.join(root, 'src/game/GameScene.ts'), 'utf8');
  assert.ok(game.includes("startBtn.textContent = '배달 출발!'"), '주 CTA 문구가 사라졌다');
});
