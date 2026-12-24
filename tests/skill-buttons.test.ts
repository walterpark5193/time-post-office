/**
 * tests/skill-buttons.test.ts — 인게임 스킬 버튼 2개(#btn-skill-normal 일반 · #btn-skill-ult 궁극기) 배치 회귀 검사.
 *
 * 2026-12-24 수정: `.skill-btn` 은 width/height 44px 로 적혀 있었지만 뒤쪽 접근성 규칙
 *   `.skill-btn, .dash-btn { min-width: 56px; min-height: 56px; }` 때문에 실제로는 56×56px 로 커졌고,
 *   일반 스킬의 right 오프셋은 44px 기준(44+8=66px)이라 궁극기(56px)와 4px 겹쳤다.
 * 이제 두 버튼 모두 `--skill-btn-size: 56px` 한 기준을 쓰고, 일반 스킬은
 *   right = max(14px, env(safe-area-inset-right, 0px)) + 56px + 8px
 * 로 배치되어 두 원 사이 간격이 8px다.
 *
 * 검사 항목:
 *  ① 두 버튼 실제 크기 56×56 (접근성 min-width/min-height 56 과 일치해 실제 박스가 커지지 않는다)
 *  ② 일반 스킬 right 오프셋(14 + 56 + 8 = 78) − 궁극기 왼쪽 경계(14 + 56 = 70) = 간격 8px → 겹침 0
 *  ③ 궁극기와 대시 버튼 우측 정렬(right 기준선 동일)
 *  ④ 대시 버튼과 세로 간격 8px (대시 top = bottom 18 + 64 = 82, 스킬 bottom = 18 + 64 + 8 = 90)
 *  ⑤ max-width: 360px · max-height: 420px 미디어쿼리에서도 가로 겹침 0 · 세로 겹침 0
 *
 * 실행 (저장소 루트에서):
 *   npx esbuild tests/skill-buttons.test.ts --bundle --platform=node --format=esm \
 *     --outfile=/tmp/skill-buttons.mjs && node --test /tmp/skill-buttons.mjs
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const rawCss = fs.readFileSync(path.join(root, 'src/styles/main.css'), 'utf8');
const css = rawCss.replace(/\/\*[\s\S]*?\*\//g, '');

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** 최상위(미디어쿼리 밖) 규칙 `selector { ... }` 본문을 꺼낸다. */
function ruleBody(text: string, selector: string): string {
  const m = text.match(new RegExp(`(?:^|\\})\\s*${esc(selector)}\\s*\\{([^{}]*)\\}`));
  assert.ok(m, `CSS 규칙을 찾지 못했다: ${selector}`);
  return m[1];
}

/** `@media <query> { ... }` 블록의 안쪽 전체를 꺼낸다(중괄호 깊이 대응, 여러 개면 이어 붙임). */
function mediaBody(text: string, query: string): string {
  const key = `@media ${query}`;
  const out: string[] = [];
  let idx = -1;
  while ((idx = text.indexOf(key, idx + 1)) >= 0) {
    const open = text.indexOf('{', idx);
    assert.ok(open >= 0, `${key} 블록에 여는 중괄호가 없다`);
    let depth = 0;
    let end = -1;
    for (let i = open; i < text.length; i++) {
      if (text[i] === '{') depth++;
      else if (text[i] === '}') { depth--; if (depth === 0) { end = i; break; } }
    }
    assert.ok(end > open, `${key} 블록의 끝을 찾지 못했다`);
    out.push(text.slice(open + 1, end));
  }
  assert.ok(out.length > 0, `${key} 미디어쿼리 블록이 없다`);
  return out.join('\n');
}

function pxOf(block: string, prop: string): number {
  const m = block.match(new RegExp(`(?:^|[;\\s])${esc(prop)}\\s*:\\s*([0-9.]+)px`));
  assert.ok(m, `속성 ${prop} 의 px 값을 찾지 못했다: ${block.slice(0, 120)}`);
  return Number(m[1]);
}

/** `calc(... + A + B)` 꼴의 bottom/right 에서 env(safe-area-inset-*) 를 0 으로 보고 상수 합을 구한다. */
function calcConstPx(formula: string, symbol: string, sizeVar?: number): number {
  let s = formula;
  if (sizeVar !== undefined) s = s.replace(/var\(--skill-btn-size\)/g, `${sizeVar}px`);
  // max(14px, env(...)) → 14 (safe-area 0 기준)
  s = s.replace(/max\(\s*([0-9.]+)px\s*,[^)]*\)/g, '$1px');
  // env(...) → 0
  s = s.replace(/env\([^)]*\)/g, '0px');
  const body = s.replace(/^calc\(/, '').replace(/\)$/, '');
  const nums = [...body.matchAll(/([0-9.]+)px/g)].map((m) => Number(m[1]));
  assert.ok(nums.length > 0, `calc 상수를 찾지 못했다 (${symbol}): ${formula}`);
  return nums.reduce((a, b) => a + b, 0);
}

test('스킬 버튼 2종 마크업 — #btn-skill-normal(일반) · #btn-skill-ult(궁극기) 클래스와 id 연결', () => {
  const normal = html.match(/<button[^>]*id="btn-skill-normal"[^>]*>/);
  const ult = html.match(/<button[^>]*id="btn-skill-ult"[^>]*>/);
  assert.ok(normal, '#btn-skill-normal 버튼이 없다');
  assert.ok(ult, '#btn-skill-ult 버튼이 없다');
  assert.ok(/class="[^"]*\bskill-btn\b[^"]*\bskill-btn-basic\b[^"]*"/.test(normal![0]), '#btn-skill-normal 에 skill-btn-basic 이 없다');
  assert.ok(/class="[^"]*\bskill-btn\b[^"]*\bskill-btn-ult\b[^"]*"/.test(ult![0]), '#btn-skill-ult 에 skill-btn-ult 가 없다');
  assert.ok(!/style="[^"]*width/.test(normal![0]) && !/style="[^"]*width/.test(ult![0]), '버튼 인라인 width 가 CSS 를 덮는다');
});

test('스킬 버튼 크기 — --skill-btn-size 56px 로 폭·높이 통일, 접근성 56px 최소치와 일치', () => {
  const skill = ruleBody(css, '.skill-btn');
  const sizeM = skill.match(/--skill-btn-size\s*:\s*([0-9.]+)px/);
  assert.ok(sizeM, '.skill-btn 에 --skill-btn-size 가 없다');
  const size = Number(sizeM![1]);
  assert.equal(size, 56, '스킬 버튼 기준 지름이 56px 가 아니다');
  assert.match(skill, /width\s*:\s*var\(--skill-btn-size\)\s*;/, 'width 가 --skill-btn-size 를 쓰지 않는다');
  assert.match(skill, /height\s*:\s*var\(--skill-btn-size\)\s*;/, 'height 가 --skill-btn-size 를 쓰지 않는다');
  // 접근성 규칙: min-width/min-height 56px 이상이면 실제 박스가 그보다 커지므로, 기준 지름이 그 이상이어야 한다
  const a11y = ruleBody(css, '.skill-btn, .dash-btn');
  const minW = pxOf(a11y, 'min-width');
  const minH = pxOf(a11y, 'min-height');
  assert.equal(minW, 56, '접근성 최소 너비 56px 가 바뀌었다');
  assert.equal(minH, 56, '접근성 최소 높이 56px 가 바뀌었다');
  assert.ok(size >= minW && size >= minH, `기준 지름 ${size}px 가 접근성 최소치 ${minW}/${minH} 보다 작아 실제 크기가 커진다`);
  // 주석의 옛 44px 설명이 남아 있지 않다
  const comment = rawCss.slice(rawCss.indexOf('캐릭터 스킬 버튼 2개'), rawCss.indexOf('.skill-btn {'));
  assert.ok(comment.includes('56×56px'), '스킬 버튼 주석에 56×56px 설명이 없다');
  assert.ok(!comment.includes('44×44px'), '스킬 버튼 주석에 옛 44×44px 설명이 남아 있다');
});

test('스킬 버튼 가로 배치 — 일반 스킬 right = 기준선 + 궁극기 지름 + 8px → 두 원 간격 8px, 겹침 0', () => {
  const skill = ruleBody(css, '.skill-btn');
  const basic = ruleBody(css, '.skill-btn.skill-btn-basic');
  const size = Number(skill.match(/--skill-btn-size\s*:\s*([0-9.]+)px/)![1]);

  const ultRightF = skill.match(/(?:^|[;\s])right\s*:\s*([^;]+);/)![1].trim();
  const basicRightF = basic.match(/(?:^|[;\s])right\s*:\s*([^;]+);/)![1].trim();
  assert.match(ultRightF, /^max\(\s*14px\s*,\s*env\(safe-area-inset-right,\s*0px\)\s*\)$/, '궁극기 right 기준식이 바뀌었다');
  assert.match(basicRightF, /\+ var\(--skill-btn-size\) \+ 8px\s*\)$/, '일반 스킬 right 가 --skill-btn-size + 8px 기준이 아니다');
  assert.ok(!/\b44px\b/.test(basicRightF), '일반 스킬 right 에 옛 44px 오프셋이 남아 있다');

  const ultRight = calcConstPx(ultRightF, 'ult.right');
  const basicRight = calcConstPx(basicRightF, 'basic.right', size);
  assert.equal(ultRight, 14);
  assert.equal(basicRight, 14 + size + 8);

  // 화면 오른쪽 끝을 0 으로 둔 경계(오른쪽으로부터의 거리)
  const ultLeft = ultRight + size;          // 70
  const basicRightEdge = basicRight;        // 78
  const gap = basicRightEdge - ultLeft;     // 8
  assert.equal(size, 56);
  assert.equal(gap, 8, `스킬 버튼 간격이 8px 가 아니다 (${gap}px)`);
  assert.ok(gap >= 0, '일반 스킬과 궁극기가 가로로 겹친다');

  // 390px 폭에서 위치가 겹치지 않음 (오른쪽 기준 → 왼쪽 좌표)
  const vw = 390;
  const ultX = [vw - ultRight - size, vw - ultRight];
  const basicX = [vw - basicRight - size, vw - basicRight];
  assert.equal(ultX[0] - basicX[1], 8, `390px 폭 실좌표 간격이 8px 가 아니다: ${JSON.stringify({ basicX, ultX })}`);
  assert.ok(basicX[1] <= ultX[0], `390px 폭에서 겹침: ${JSON.stringify({ basicX, ultX })}`);
});

test('스킬 버튼 세로 배치 — 궁극기·대시 우측 정렬, 기본 대시와 간격 8px', () => {
  const skill = ruleBody(css, '.skill-btn');
  const dash = ruleBody(css, '#btn-dash');
  const size = Number(skill.match(/--skill-btn-size\s*:\s*([0-9.]+)px/)![1]);

  const dashRightF = dash.match(/(?:^|[;\s])right\s*:\s*([^;]+);/)![1].trim();
  const ultRightF = skill.match(/(?:^|[;\s])right\s*:\s*([^;]+);/)![1].trim();
  assert.equal(calcConstPx(ultRightF, 'ult.right'), calcConstPx(dashRightF, 'dash.right'), '궁극기와 대시 버튼 우측 기준선이 다르다');

  const dashW = pxOf(dash, 'width');
  const dashH = pxOf(dash, 'height');
  assert.equal(dashW, 64);
  assert.equal(dashH, 64);
  const dashBottomF = dash.match(/(?:^|[;\s])bottom\s*:\s*([^;]+);/)![1].trim();
  const skillBottomF = skill.match(/(?:^|[;\s])bottom\s*:\s*([^;]+);/)![1].trim();
  const dashBottom = calcConstPx(dashBottomF, 'dash.bottom');
  const skillBottom = calcConstPx(skillBottomF, 'skill.bottom', size);
  assert.equal(dashBottom, 18);
  // 대시 top(아래로부터의 거리) = bottom + height, 스킬 bottom(아래로부터의 거리) = bottom + gap
  const verticalGap = skillBottom - (dashBottom + dashH);
  assert.equal(verticalGap, 8, `대시 버튼과 스킬 버튼 세로 간격이 8px 가 아니다 (${verticalGap}px)`);
  // 스킬 버튼은 같은 높이(궁극기·일반 공통 bottom, 일반은 right 만 다름)
  const basic = ruleBody(css, '.skill-btn.skill-btn-basic');
  assert.ok(!/(?:^|[;\s])bottom\s*:/.test(basic), '일반 스킬에 별도 bottom 이 있어 높이가 어긋난다');
});

/** 같은 선택자의 미디어쿼리 규칙이 여러 블록에 나뉘어 있으면 본문을 모두 이어 붙인다. */
function ruleBodiesAll(text: string, selector: string): string {
  const re = new RegExp(`(?:^|[};])\\s*${esc(selector)}\\s*\\{([^{}]*)\\}`, 'g');
  const out: string[] = [];
  for (const m of text.matchAll(re)) out.push(m[1]);
  assert.ok(out.length > 0, `미디어쿼리 안에서 CSS 규칙을 찾지 못했다: ${selector}`);
  return out.join(';');
}

function laneGap(mediaText: string, query: string): { horizontalGap: number; verticalGap: number } {
  const skill = ruleBodiesAll(mediaText, '.skill-btn');
  const dash = ruleBodiesAll(mediaText, '#btn-dash');
  const dashW = pxOf(dash, 'width');
  const dashH = pxOf(dash, 'height');
  // 대시 bottom 은 미디어쿼리에서 바꿀 때만 미디어 규칙을 쓰고, 아니면 기본 #btn-dash bottom 을 쓴다
  const dashBase = ruleBody(css, '#btn-dash');
  const dashBottomF = (/(?:^|[;\s])bottom\s*:/.test(dash) ? dash : dashBase).match(/(?:^|[;\s])bottom\s*:\s*([^;]+);/)![1].trim();
  const skillBottomF = skill.match(/(?:^|[;\s])bottom\s*:\s*([^;]+);/)![1].trim();
  const verticalGap = calcConstPx(skillBottomF, query + ' skill.bottom') - (calcConstPx(dashBottomF, query + ' dash.bottom') + dashH);
  // 미디어쿼리는 가로(right) 규칙을 바꾸지 않는다 — 최상위 기본식 그대로 8px
  const baseSkill = ruleBody(css, '.skill-btn');
  const baseBasic = ruleBody(css, '.skill-btn.skill-btn-basic');
  const size = Number(baseSkill.match(/--skill-btn-size\s*:\s*([0-9.]+)px/)![1]);
  const ultRightF = baseSkill.match(/(?:^|[;\s])right\s*:\s*([^;]+);/)![1].trim();
  const basicRightF = baseBasic.match(/(?:^|[;\s])right\s*:\s*([^;]+);/)![1].trim();
  const horizontalGap = calcConstPx(basicRightF, query + ' basic.right', size) - (calcConstPx(ultRightF, query + ' ult.right') + size);
  assert.equal(dashW, 56, `${query} 대시 버튼이 56px 가 아니다`);
  return { horizontalGap, verticalGap };
}

test('좁은 폭(max-width: 360px) — 스킬 56px 유지, 가로 겹침 0 · 대시와 세로 간격 8px', () => {
  const media = mediaBody(css, '(max-width: 360px)');
  const { horizontalGap, verticalGap } = laneGap(media, 'max-width:360px');
  assert.equal(horizontalGap, 8, `360px 이하 가로 간격 ${horizontalGap}px`);
  assert.equal(verticalGap, 8, `360px 이하 대시와 세로 간격 ${verticalGap}px`);
  assert.ok(horizontalGap >= 0 && verticalGap >= 0, '360px 이하에서 버튼이 겹친다');
});

test('가로 소형(max-height: 420px) — 대시 56px·bottom 10px, 가로 겹침 0 · 세로 겹침 0(간격 6px 유지)', () => {
  const media = mediaBody(css, '(max-height: 420px)');
  const { horizontalGap, verticalGap } = laneGap(media, 'max-height:420px');
  assert.equal(horizontalGap, 8, `가로 소형 가로 간격 ${horizontalGap}px`);
  assert.equal(verticalGap, 6, `가로 소형 대시와 세로 간격 ${verticalGap}px (기존 6px 규칙)`);
  assert.ok(horizontalGap >= 0 && verticalGap >= 0, '가로 소형 화면에서 버튼이 겹친다');
});
