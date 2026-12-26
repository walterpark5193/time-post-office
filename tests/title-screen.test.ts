/**
 * tests/title-screen.test.ts — PC 타이틀 화면 「컨셉 B · 오늘의 우체국」 회귀 검사 (PR #170).
 *
 *  ① 최고 기록 표기 — 0/비정상 → '—', 522 → '08:42', 1시간 이상 → 'H:MM:SS' · 소인 도장에는 날짜가 없다
 *  ② 해금 목록 정제 — `time_post_office_stage_unlock_v1` JSON 배열(STAGES id 만 · 중복 제거 · 본관 항상 포함)
 *  ③ 현재 근무지 — 저장된 근무지(`time_post_office_stage_v1`)가 열린 근무지일 때만, 아니면 본관
 *  ④ 다음 해금 — STAGES 순서의 첫 잠긴 근무지, 모두 열렸으면 null
 *  ⑤ 수집 도감 — SaveData.discovered.weapons ∩ engine.json 무기 78종(중복·무효 id 제외)
 *  ⑥ 카드 요약 — 신규 유저(0/78 · — · 조선 한양 거리) / 진행 / 전체 해금(모든 근무지 열림)
 *  ⑦ i18n — 근무지 이름 5종 × 7개 언어 번역 · 언어 전환 시 카드 문구가 그 언어로 바뀐다
 *  ⑧ 제목 자동 맞춤(computeTitleNameFit) · 스테이지 배율(computeTitleScale)
 *  ⑨ index.html 마크업 — 실데이터 바인딩 id · 라벨 data-i18n · 「예시 데이터」 없음 · 기존 버튼 id 유지
 *  ⑩ CSS — 풀블리드 키비주얼 · 타원형 스크림 · 유리 카드 · 소인 · 1280×720 스테이지 · 언어별 카드 폭
 *  ⑪ 연결 — GameScene.refreshTitleDispatch(부팅·타이틀 복귀·언어 전환) · MenuController Enter 시작
 *
 * 실행 (저장소 루트에서):
 *   npx esbuild tests/title-screen.test.ts --bundle --platform=node --format=esm \
 *     --outfile=/tmp/title-screen.mjs && node --test /tmp/title-screen.mjs
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  TITLE_ALL_UNLOCKED_KEY,
  TITLE_NAME_BASE_PX,
  TITLE_STAGE_HEIGHT,
  TITLE_STAGE_WIDTH,
  TITLE_VALUE_EMPTY,
  STAGE_NAME_KEYS,
  buildTitleDispatchSummary,
  computeTitleNameFit,
  computeTitleScale,
  countDiscoveredWeapons,
  findNextUnlockStageId,
  formatBestSurvival,
  localizedStageName,
  parseUnlockedStageIds,
  readUnlockedStageIds,
  resolveCurrentStageId,
  titleDispatchTexts,
} from '../src/ui/TitleScreen';
import { STAGES, STAGE_UNLOCK_STORAGE_KEY } from '../src/game/Stages';
import { DICTIONARIES, LOCALES, setLocale, resetLocaleForTests, applyStaticI18n, t } from '../src/i18n/index';
import {
  POSTMARK_TITLE_KEY,
  POSTMARK_TITLE_MAX_W,
  POSTMARK_TITLE_SINGLE_UNDERLINE_Y,
  POSTMARK_TITLE_SINGLE_Y,
  POSTMARK_TITLE_LAYOUTS,
  computePostmarkLineFit,
  fitPostmarkTitle,
  postmarkTitleLayout,
  postmarkTitleLines,
} from '../src/ui/postmarkTitle';

const root = process.cwd();
const read = (rel: string): string => fs.readFileSync(path.join(root, rel), 'utf8');
const html = read('index.html');
const css = read('src/styles/main.css');
const game = read('src/game/GameScene.ts');
const menuCtrl = read('src/ui/MenuController.ts');
const pkg = JSON.parse(read('package.json'));
const engine = JSON.parse(read('src/config/engine.json'));
const WEAPONS = engine.game.weapons as Array<{ id: string; name: string }>;
const WEAPON_IDS = WEAPONS.map((w) => w.id);
const DICT_CODES = ['en', 'zh-CN', 'ja', 'ru', 'es', 'pt-BR'] as const;
const HANGUL = /[\uAC00-\uD7A3]/;

/** index.html 의 </section> 까지 title 화면 조각을 꺼낸다 */
function titleSection(): string {
  const start = html.indexOf('data-screen="title"');
  assert.ok(start > 0, 'index.html 에 data-screen="title" 이 없다');
  const end = html.indexOf('</section>', start);
  return html.slice(start, end);
}
const titleHtml = titleSection();

/** index.html 의 「배달 시작」 버튼 조각 */
function playButtonHtml(): string {
  const at = titleHtml.indexOf('id="btn-menu-play"');
  assert.ok(at > 0, 'btn-menu-play 가 없다');
  return titleHtml.slice(at, titleHtml.indexOf('</button>', at));
}

/* ───────────────────────── ① 표기 ───────────────────────── */
test('formatBestSurvival — 0·비정상 → — · 522 → 08:42 · 1시간 이상 → H:MM:SS', () => {
  assert.equal(TITLE_VALUE_EMPTY, '—');
  assert.equal(formatBestSurvival(0), '—');
  assert.equal(formatBestSurvival(-3), '—');
  assert.equal(formatBestSurvival(Number.NaN), '—');
  assert.equal(formatBestSurvival(42), '00:42');
  assert.equal(formatBestSurvival(522), '08:42');
  assert.equal(formatBestSurvival(900), '15:00');
  assert.equal(formatBestSurvival(3599), '59:59');
  assert.equal(formatBestSurvival(3600), '1:00:00');
  assert.equal(formatBestSurvival(3723), '1:02:03');
  assert.equal(formatBestSurvival(522.9), '08:42'); // 소수점 버림
});

test('소인 도장 — 날짜(월 · 일) 표기가 없고 가운데 「시간 우체국」과 밑줄만 있다', () => {
  const src = read('src/ui/TitleScreen.ts');
  assert.ok(!/formatPostmarkDate/
    .test(src) && !src.includes('title-postmark-date'), 'TitleScreen 에 소인 날짜 코드가 남아 있다');
  const at = titleHtml.indexOf('class="postmark"');
  assert.ok(at > 0, '소인 도장이 없다');
  const svg = titleHtml.slice(at, titleHtml.indexOf('</svg>', at));
  assert.ok(svg.includes('시간 우체국'), '소인 가운데「시간 우체국」 글자가 없다');
  assert.ok(svg.includes('<line '), '소인 가운데 밑줄이 없다');
  assert.ok(!svg.includes('title-postmark-date'), '소인 날짜 id 가 남아 있다');
  // 예전 날짜 표기('12 · 26', '12. 16.' 등)가 소인 글자 어디에도 없다 — 글자 노드에 숫자가 없다
  const texts = [...svg.matchAll(/<text[^>]*>([\s\S]*?)<\/text>/g)].map((m) => m[1].replace(/<[^>]+>/g, ''));
  assert.ok(texts.some((t) => t.includes('시간 우체국')), '시간 우체국 글자 노드');
  assert.ok(texts.some((t) => t.includes('TIME POST OFFICE')), '바깥 띠 글자');
  for (const t of texts) assert.ok(!/\d/.test(t), `소인 글자에 숫자(날짜)가 남아 있다: ${t}`);
  // 가운데 글자·밑줄이 안쪽 원(중심 50,50 · 반지름 26) 안에서 위아래로 고르게 놓인다
  const textY = parseFloat((svg.match(/<text x="50" y="([\d.]+)"/) ?? [])[1] ?? 'NaN');
  const lineY = parseFloat((svg.match(/<line [^>]*y1="([\d.]+)"/) ?? [])[1] ?? 'NaN');
  assert.ok(textY > 49 && textY < 53, `가운데 글자 y=${textY}`);
  assert.ok(lineY > textY && lineY < 58, `밑줄 y=${lineY}`);
  assert.ok(Math.abs((textY - 6.5 + lineY) / 2 - 50) <= 1.2, '글자+밑줄 묶음이 안쪽 원 세로 가운데에 온다');
});

/* ───────────────────────── ② 해금 목록 정제 ───────────────────────── */
test('parseUnlockedStageIds — STAGES id 만 · 중복 제거 · 본관은 항상 포함 · 손상 값은 본관만', () => {
  assert.deepEqual(parseUnlockedStageIds(null), ['hq']);
  assert.deepEqual(parseUnlockedStageIds(''), ['hq']);
  assert.deepEqual(parseUnlockedStageIds('{broken'), ['hq']);
  assert.deepEqual(parseUnlockedStageIds('{"hq":true}'), ['hq']);
  assert.deepEqual(parseUnlockedStageIds('42'), ['hq']);
  // 알 수 없는 id·숫자·null 은 버리고, 순서는 저장 배열 순서(본관이 앞에 없으면 맨 앞에 붙는다)
  assert.deepEqual(parseUnlockedStageIds('["hanyang","bogus",3,null,"hq","hanyang"]'), ['hq', 'hanyang']);
  assert.deepEqual(parseUnlockedStageIds('["hq","hanyang","west","harbor","orbit"]'),
    ['hq', 'hanyang', 'west', 'harbor', 'orbit']);
});

test('readUnlockedStageIds — AppStorage getter 로 읽고, 읽기 실패해도 본관은 열려 있다', () => {
  const store: Record<string, string> = { [STAGE_UNLOCK_STORAGE_KEY]: '["hq","hanyang"]' };
  assert.deepEqual(readUnlockedStageIds((k) => store[k] ?? null), ['hq', 'hanyang']);
  assert.deepEqual(readUnlockedStageIds(() => null), ['hq']);
  assert.deepEqual(readUnlockedStageIds(() => { throw new Error('storage blocked'); }), ['hq']);
  assert.deepEqual(readUnlockedStageIds(() => '{oops'), ['hq']);
});

/* ───────────────────────── ③④ 현재 근무지 · 다음 해금 ───────────────────────── */
test('resolveCurrentStageId — 저장된 근무지가 열린 근무지일 때만, 아니면 본관', () => {
  const unlocked = ['hq', 'hanyang'];
  assert.equal(resolveCurrentStageId(unlocked, 'hanyang'), 'hanyang');
  assert.equal(resolveCurrentStageId(unlocked, 'hq'), 'hq');
  assert.equal(resolveCurrentStageId(unlocked, 'west'), 'hq'); // 잠긴 근무지
  assert.equal(resolveCurrentStageId(unlocked, 'nope'), 'hq'); // 모르는 id
  assert.equal(resolveCurrentStageId(unlocked, null), 'hq');
  assert.equal(resolveCurrentStageId(['hq'], 'hanyang'), 'hq');
});

test('findNextUnlockStageId — STAGES 순서의 첫 잠긴 근무지 · 모두 열렸으면 null', () => {
  assert.equal(findNextUnlockStageId(['hq']), 'hanyang');
  assert.equal(findNextUnlockStageId(['hq', 'hanyang']), 'west');
  assert.equal(findNextUnlockStageId(['hq', 'hanyang', 'west', 'harbor']), 'orbit');
  assert.equal(findNextUnlockStageId(STAGES.map((s) => s.id)), null);
  // 순서가 뒤바뀐 목록이어도 STAGES 순서를 따른다
  assert.equal(findNextUnlockStageId(['hq', 'west']), 'hanyang');
});

/* ───────────────────────── ⑤⑥ 카드 요약 ───────────────────────── */
test('countDiscoveredWeapons — 실제 무기 78종 id 만 · 중복·무효 id 제외', () => {
  assert.equal(WEAPON_IDS.length, 78, 'engine.json 무기 78종 전제');
  assert.equal(countDiscoveredWeapons([], WEAPON_IDS), 0);
  assert.equal(countDiscoveredWeapons([WEAPON_IDS[0], WEAPON_IDS[0], WEAPON_IDS[1]], WEAPON_IDS), 2);
  // evo:<id> · fuse:<...> · 모르는 id 는 무기 도감 수에 들어가지 않는다
  assert.equal(countDiscoveredWeapons(['evo:' + WEAPON_IDS[0], 'fuse:a+b', 'bogus', WEAPON_IDS[2]], WEAPON_IDS), 1);
  assert.equal(countDiscoveredWeapons(WEAPON_IDS, WEAPON_IDS), 78);
});

test('buildTitleDispatchSummary — 신규 유저(0/78 · — · 조선 한양 거리) · 진행 · 전체 해금', () => {
  // 신규 — 저장·해금·기록 모두 없음
  const fresh = buildTitleDispatchSummary({
    unlockedStageIds: [], savedStageId: null, bestSurvivalSec: 0, discoveredWeapons: [], weaponIds: WEAPON_IDS,
  });
  assert.deepEqual(fresh, {
    stationStageId: 'hq', codexFound: 0, codexTotal: 78, bestRecordText: '—', nextUnlockStageId: 'hanyang',
  });
  // 진행 중 — 한양 해금·선택, 무기 12종 발견, 최고 08:42
  const progress = buildTitleDispatchSummary({
    unlockedStageIds: ['hq', 'hanyang'], savedStageId: 'hanyang', bestSurvivalSec: 522,
    discoveredWeapons: WEAPON_IDS.slice(0, 12), weaponIds: WEAPON_IDS,
  });
  assert.deepEqual(progress, {
    stationStageId: 'hanyang', codexFound: 12, codexTotal: 78, bestRecordText: '08:42', nextUnlockStageId: 'west',
  });
  // 전체 해금 — 궤도 선택, 78/78, 1:02:03, 다음 해금 없음
  const all = buildTitleDispatchSummary({
    unlockedStageIds: STAGES.map((s) => s.id), savedStageId: 'orbit', bestSurvivalSec: 3723,
    discoveredWeapons: WEAPON_IDS, weaponIds: WEAPON_IDS,
  });
  assert.equal(all.stationStageId, 'orbit');
  assert.equal(all.codexFound, 78);
  assert.equal(all.bestRecordText, '1:02:03');
  assert.equal(all.nextUnlockStageId, null);
  // 본관이 빠진 해금 목록(손상)이어도 본관은 열려 있다
  const odd = buildTitleDispatchSummary({
    unlockedStageIds: ['hanyang'], savedStageId: 'hq', bestSurvivalSec: 0, discoveredWeapons: [], weaponIds: WEAPON_IDS,
  });
  assert.equal(odd.stationStageId, 'hq');
  assert.equal(odd.nextUnlockStageId, 'west');
});

/* ───────────────────────── ⑦ i18n ───────────────────────── */
test('근무지 이름 5종 — STAGES 와 1:1, 6개 사전 모두에 번역이 있다(한글 없음)', () => {
  assert.deepEqual(Object.keys(STAGE_NAME_KEYS), STAGES.map((s) => s.id));
  for (const s of STAGES) {
    assert.equal(STAGE_NAME_KEYS[s.id], s.name, `${s.id} 이름이 STAGES 와 다르다`);
    for (const l of DICT_CODES) {
      const v = DICTIONARIES[l][s.name];
      assert.ok(typeof v === 'string' && v.trim().length > 0, `${l} 사전에 «${s.name}» 번역 없음`);
      assert.ok(!HANGUL.test(v), `${l} «${s.name}» 번역에 한글: ${v}`);
    }
  }
});

test('titleDispatchTexts — 언어 전환: 한국어 → English → Русский → 전체 해금 문구', () => {
  try {
    resetLocaleForTests();
    const summary = buildTitleDispatchSummary({
      unlockedStageIds: ['hq', 'hanyang'], savedStageId: 'hanyang', bestSurvivalSec: 522,
      discoveredWeapons: WEAPON_IDS.slice(0, 12), weaponIds: WEAPON_IDS,
    });
    resetLocaleForTests();
    assert.deepEqual(titleDispatchTexts(summary), {
      stationName: '조선 한양 거리', codexFound: '12', codexTotal: '78', bestRecordText: '08:42', nextUnlockName: '서부 황야',
    });
    setLocale('en', { persist: false });
    assert.deepEqual(titleDispatchTexts(summary), {
      stationName: 'Hanyang, Joseon', codexFound: '12', codexTotal: '78', bestRecordText: '08:42', nextUnlockName: 'Western Wilds',
    });
    setLocale('ru', { persist: false });
    assert.equal(titleDispatchTexts(summary).stationName, 'Ханьян, Чосон');
    assert.equal(titleDispatchTexts(summary).nextUnlockName, 'Западные пустоши');
    assert.equal(localizedStageName('hq'), 'Главное отделение');
    // 모두 열렸을 때
    const all = buildTitleDispatchSummary({
      unlockedStageIds: STAGES.map((s) => s.id), savedStageId: 'orbit', bestSurvivalSec: 0,
      discoveredWeapons: [], weaponIds: WEAPON_IDS,
    });
    assert.equal(titleDispatchTexts(all).nextUnlockName, 'Все отделения открыты');
    setLocale('en', { persist: false });
    assert.equal(titleDispatchTexts(all).nextUnlockName, 'All stations open');
    assert.equal(titleDispatchTexts(all).bestRecordText, '—');
    // '모든 근무지 열림' 키도 6개 사전에 있다
    assert.equal(TITLE_ALL_UNLOCKED_KEY, '모든 근무지 열림');
    for (const l of DICT_CODES) assert.ok(DICTIONARIES[l][TITLE_ALL_UNLOCKED_KEY]);
    // 7개 로케일 모두 빈 번역 없음
    for (const loc of LOCALES) {
      setLocale(loc.code, { persist: false });
      const tx = titleDispatchTexts(all);
      assert.ok(tx.stationName.length > 0 && tx.nextUnlockName.length > 0, `${loc.code} 빈 문구`);
    }
  } finally {
    resetLocaleForTests();
  }
});

/* ───────────────────────── ⑧ 자동 맞춤 · 스테이지 배율 ───────────────────────── */
test('computeTitleNameFit — 한국어는 54px 그대로 · 긴 번역은 단일 계산으로 한 번에 줄어든다', () => {
  // 한국어 "시간 우체국": 실측 245 · 쓸 수 있는 폭 369 → 그대로 54px
  const ko = computeTitleNameFit(245, 369);
  assert.equal(ko.fontPx, TITLE_NAME_BASE_PX);
  assert.equal(ko.scaleX, 1);
  assert.equal(ko.overflow, false);
  // 스페인어 "Oficina Postal del Tiempo": 실측 652 · 369 → 글자 축소 + 장평(한 번 계산)
  const es = computeTitleNameFit(652, 369);
  assert.ok(es.fontPx < TITLE_NAME_BASE_PX && es.fontPx >= TITLE_NAME_BASE_PX * 0.6 - 0.01, `fontPx=${es.fontPx}`);
  assert.ok(es.scaleX < 1 && es.scaleX >= 0.72, `scaleX=${es.scaleX}`);
  assert.equal(es.overflow, false);
  assert.ok(652 * (es.fontPx / TITLE_NAME_BASE_PX) * es.scaleX <= 369.5, '맞춘 폭이 쓸 수 있는 폭을 넘는다');
  // 극단적으로 긴 제목은 하한 + 최소 장평에서도 넘쳐 말줄임(overflow)
  const huge = computeTitleNameFit(3000, 369);
  assert.equal(huge.overflow, true);
  assert.ok(huge.scaleX >= 0.72 - 0.001);
});

test('computeTitleNameFit — 7개 언어 제목이 메달리온과 겹치지 않는다(1280×720 357px · 390×844 291px 실측 폭)', () => {
  // 실제 글꼴(TpoPretendard) 기준 54px 실측 폭 — Playwright 실측(work/pt-br-title-fix-verify/shots/)
  const NATURAL54: Record<string, number> = {
    ko: 244.19, en: 425.52, 'zh-CN': 215.14, ja: 268.92, ru: 367.23, es: 652.02, 'pt-BR': 455.69,
  };
  // 금박 메달리온(안 C) 상자 36px + margin-left 13px = 바깥 49px → 행 내용 폭 406(데스크톱) / 340(모바일) − 49
  //  · 데스크톱: .titleblock 420 − .title-row padding-right 14 = 406 → 357
  //  · 모바일 390: .title-row 354 − padding-right 14 = 340 → 291
  // 메달리온 시각 왼쪽 여유: margin-left 13px − 회전(-2.5°) 바운딩 확장 36×.0427/2 ≈ 0.77px
  const SEAL_VISUAL_MARGIN = 13 - 0.77;
  for (const avail of [357, 291]) {
    for (const [loc, natural] of Object.entries(NATURAL54)) {
      const fit = computeTitleNameFit(natural, avail);
      const rendered = natural * (fit.fontPx / TITLE_NAME_BASE_PX) * fit.scaleX;
      const gap = SEAL_VISUAL_MARGIN + (avail - rendered);
      assert.ok(rendered <= avail + 0.5, `${loc} avail ${avail}: 맞춘 폭 ${rendered} > ${avail}`);
      assert.ok(gap >= 4, `${loc} avail ${avail}: 제목-메달리온 간격 ${gap}px < 4px`);
      assert.equal(fit.overflow, false, `${loc} avail ${avail}: 말줄임 없이 들어간다`);
    }
  }
  // 한국어·중국어·일본어는 54px 그대로(정상 언어 모양 유지)
  for (const loc of ['ko', 'zh-CN', 'ja']) {
    for (const avail of [357, 291]) {
      const fit = computeTitleNameFit(NATURAL54[loc], avail);
      assert.equal(fit.fontPx, TITLE_NAME_BASE_PX, `${loc} avail ${avail}: 54px 유지`);
      assert.equal(fit.scaleX, 1);
    }
  }
  // 데스크톱 7개 언어 결과 — Playwright 실측(work/title-postbox-c-verify/shots/local-ui.json)과 같다
  const DESKTOP: Record<string, [number, number]> = {
    ko: [54, 1], ja: [54, 1], 'zh-CN': [54, 1], en: [44.9, 1], ru: [50.8, 1], es: [32.4, 0.913], 'pt-BR': [42.2, 1],
  };
  for (const [loc, [fontPx, scaleX]] of Object.entries(DESKTOP)) {
    const fit = computeTitleNameFit(NATURAL54[loc], 357);
    assert.equal(fit.fontPx, fontPx, `${loc} 데스크톱 글자 크기`);
    assert.equal(fit.scaleX, scaleX, `${loc} 데스크톱 장평`);
    assert.equal(fit.overflow, false);
  }
  // 모바일 390×844 — 긴 제목도 한두 단계 안에서 들어간다 · 장평은 하한(0.72) 위
  const MOBILE: Record<string, [number, number]> = {
    ko: [54, 1], ja: [54, 1], 'zh-CN': [54, 1], en: [35, 1], ru: [42.2, 1], es: [32.4, 0.744], 'pt-BR': [32.9, 1],
  };
  for (const [loc, [fontPx, scaleX]] of Object.entries(MOBILE)) {
    const fit = computeTitleNameFit(NATURAL54[loc], 291);
    assert.equal(fit.fontPx, fontPx, `${loc} 모바일 글자 크기`);
    assert.equal(fit.scaleX, scaleX, `${loc} 모바일 장평`);
    assert.equal(fit.overflow, false);
  }
  // 포르투갈어 「Correio do Tempo」 — 54px 실측 456 → 데스크톱 42.2px (겹침 없이 한 단계 축소)
  const pt = computeTitleNameFit(456, 357);
  assert.equal(pt.fontPx, 42.2);
  assert.equal(pt.scaleX, 1);
  assert.equal(pt.overflow, false);
  assert.ok(456 * (pt.fontPx / 54) <= 357.5);
  // 메달리온 여백·회전이 줄어들면 안전 여유가 바뀐다 — CSS 값 고정 확인
  assert.ok(/\.title-seal \{[\s\S]*?margin-left: 13px;[\s\S]*?transform: rotate\(-2\.5deg\);/.test(css), '메달리온 왼쪽 13px·-2.5° 회전');
});

test('fitTitleName — 전환·웹폰트·화면 폭 변화에 흔들리지 않게 실측 중 전환을 끄고, 폰트 로딩 뒤 다시 맞춘다', () => {
  const src = read('src/ui/TitleScreen.ts');
  const fn = src.slice(src.indexOf('export function fitTitleName('));
  const body = fn.slice(0, fn.indexOf('\n}\n'));
  assert.ok(body.includes("el.style.transition = 'none'"), '실측 중 전환을 끈다(font-size 전환의 stale scrollWidth 방지)');
  assert.ok(body.includes('el.style.transition = prevTransition'), '전환 설정을 되돌린다');
  assert.ok(body.indexOf("el.style.transition = 'none'") < body.indexOf('el.scrollWidth'), '실측 전에 전환을 끈다');
  assert.ok(body.indexOf('void el.offsetWidth') < body.lastIndexOf('el.style.transition = prevTransition'), '되돌리기 전에 바뀐 크기를 반영한다');
  assert.ok(body.includes('el.style.transition = prevTransition;\n    return;'), '실측 불가로 빠져나갈 때도 전환을 되돌린다');
  const init = src.slice(src.indexOf('export function initTitleScreen('));
  assert.ok(/fonts\.ready\.then\(\(\) => fitTitleName\(\)\)/.test(init), '웹폰트 로딩 뒤 다시 맞춘다(폴백 글꼴 폭 보정)');
  assert.ok(init.includes("addEventListener('loadingdone'"), '웹폰트 loadingdone 에 다시 맞춘다');
  assert.ok(/new ResizeObserver\(\(\) => \{ syncTitleScale\(\); fitTitleName\(\); fitPostmarkTitle\(\); \}\)\.observe\(screen\)/.test(init), '화면 폭·스크롤바 변화 뒤 다시 맞춘다');
});

test('computeTitleScale — 1280×720 → 1 · 1920×1080 → 1.5 · 844×390 → 0.5417 · 0 크기 → 1', () => {
  assert.equal(TITLE_STAGE_WIDTH, 1280);
  assert.equal(TITLE_STAGE_HEIGHT, 720);
  assert.equal(computeTitleScale(1280, 720), 1);
  assert.equal(computeTitleScale(1920, 1080), 1.5);
  assert.equal(computeTitleScale(844, 390), 0.5417);
  assert.equal(computeTitleScale(1280, 800), 1); // 가로 제한
  assert.equal(computeTitleScale(1600, 720), 1); // 가로 여유
  assert.equal(computeTitleScale(390, 844), 0.3047);
  assert.equal(computeTitleScale(0, 0), 1);
  assert.equal(computeTitleScale(Number.NaN, 720), 1);
});

/* ───────────────────────── ⑨ index.html ───────────────────────── */
test('index.html — 타이틀 마크업: 실데이터 카드 id · 라벨 data-i18n · 「예시 데이터」 없음', () => {
  assert.ok(titleHtml.includes('class="menu-screen title-screen"'), 'title-screen 섹션이 없다');
  for (const id of ['title-station', 'title-codex-found', 'title-codex-total', 'title-best', 'title-next-unlock',
    'title-version', 'title-name']) {
    assert.ok(titleHtml.includes(`id="${id}"`), `#${id} 가 타이틀 화면에 없다`);
  }
  assert.ok(!titleHtml.includes('title-postmark-date'), '소인 날짜 칸이 남아 있다');
  for (const key of ['오늘의 우체국', '현재 근무지', '수집 도감', '최고 기록', '다음 해금', '배달 시작', 'Enter 시작']) {
    assert.ok(titleHtml.includes(`data-i18n="${key}"`), `data-i18n="${key}" 누락`);
  }
  assert.ok(!titleHtml.includes('예시 데이터') && !html.includes('예시 데이터'), '목업의 「예시 데이터」 표기가 남아 있다');
  assert.ok(titleHtml.includes('title-hero-wide.webp') && titleHtml.includes('title-hero-mobile.webp'), '키비주얼 자산 연결');
  assert.ok(titleHtml.includes('class="dispatch"'), '「오늘의 우체국」 카드가 없다');
  assert.ok(titleHtml.includes('class="postmark"'), '소인 도장이 없다');
  assert.ok(titleHtml.includes('class="title-seal"'), '빨간 인장이 없다');
  assert.ok(!titleHtml.includes('menu-hero') && !titleHtml.includes('hero-art'), '옛 우표 카드 히어로 마크업이 남아 있다');
  // 값 칸(현재 근무지·최고 기록·다음 해금)은 실제 값이 길어질 때 자동 축소된다
  assert.ok(/id="title-station"[^>]*data-autofit/.test(titleHtml), '#title-station data-autofit');
  assert.ok(/id="title-next-unlock"[^>]*data-autofit/.test(titleHtml), '#title-next-unlock data-autofit');
});

test('index.html — 기존 타이틀 기능(배달 시작·이어서 배달·강화·도감·기록·설정·재화·Enter 힌트) 전부 연결', () => {
  for (const id of ['btn-menu-play', 'btn-menu-resume', 'btn-menu-upgrades', 'btn-menu-codex', 'btn-menu-journal', 'btn-menu-settings', 'btn-menu-shop']) {
    assert.ok(titleHtml.includes(`id="${id}"`), `#${id} 가 타이틀 화면에 없다`);
  }
  assert.ok(html.includes('id="meta-stamps"'), '우상단 재화 표 #meta-stamps 가 없다');
  assert.ok(titleHtml.includes('id="mode-pill"'), '벤치 표시 #mode-pill 이 없다(BenchScene 이 쓴다)');
  assert.ok(/id="btn-menu-play"[^>]*class="v-play"/.test(titleHtml) || titleHtml.includes('class="v-play"'), '배달 시작 버튼 스타일');
  assert.ok(titleHtml.includes('class="menu-play-label" data-i18n="배달 시작"'), '배달 시작 라벨 i18n');
  assert.ok(titleHtml.includes('class="hint-enter" data-i18n="Enter 시작"'), 'Enter 시작 힌트');
  // 버전은 설정의 버전 표기·package.json 과 같다
  const ver = 'v' + pkg.version;
  assert.ok(titleHtml.includes(`<span id="title-version">${ver}</span>`), `타이틀 버전 표기 ${ver} 불일치`);
  assert.ok(html.includes(`<dd id="game-info-version">${ver}</dd>`), `게임 정보 버전 표기 ${ver} 불일치`);
  // 강화·도감·기록·설정은 상자 없는 텍스트 메뉴(버튼)지만 aria-label/title 로 전체 이름을 유지
  for (const key of ['영구 강화', '우체국 도감', '기록 · 업적']) {
    assert.ok(titleHtml.includes(`data-i18n-aria-label="${key}"`), `메뉴 aria-label 누락: ${key}`);
  }
});

/* ───────────────────────── ⑩ CSS ───────────────────────── */
test('index.html — 보조 메뉴 5개(강화·도감·기록·상점·설정)는 안 B 듀오톤 금박 채움 아이콘 + 텍스트', () => {
  const expected: Record<string, string> = {
    'btn-menu-upgrades': 'tpob-gold-up',
    'btn-menu-codex': 'tpob-gold-codex',
    'btn-menu-journal': 'tpob-gold-journal',
    'btn-menu-shop': 'tpob-gold-shop',
    'btn-menu-settings': 'tpob-gold-settings',
  };
  for (const [id, uid] of Object.entries(expected)) {
    const at = titleHtml.indexOf(`id="${id}"`);
    assert.ok(at > 0, `#${id} 가 없다`);
    const btn = titleHtml.slice(at, titleHtml.indexOf('</button>', at));
    assert.ok(btn.includes('class="v-ico"'), `#${id} 아이콘 없음`);
    const svg = btn.slice(btn.indexOf('<svg'), btn.indexOf('</svg>') + 6);
    assert.ok(/^<svg class="v-ico" viewBox="0 0 24 24"/.test(svg), `#${id} 아이콘 형식(viewBox 24)`);
    assert.ok(!svg.includes('stroke="currentColor"'), `#${id} 옛 라인 아이콘(currentColor)이 남아 있다`);
    assert.ok(svg.includes(`<linearGradient id="${uid}"`), `#${id} 그라데이션 id ${uid}`);
    assert.ok(svg.includes('stop-color="#f6dca4"') && svg.includes('stop-color="#e6bd72"') && svg.includes('stop-color="#c38f40"'), `#${id} 금박 3단 그라데이션`);
    assert.ok(svg.includes(`fill="url(#${uid})"`), `#${id} 그라데이션 채우기 참조`);
    assert.ok(svg.includes('stroke="#fff3d2"') || svg.includes('fill="#fff3d2"'), `#${id} 크림 하이라이트`);
    assert.ok(btn.indexOf('class="v-ico"') < btn.indexOf('class="v-label"'), `#${id} 아이콘은 텍스트 왼쪽`);
    // data-i18n 은 텍스트 칸에만 — 버튼에 두면 언어를 바꿀 때 textContent 덮어쓰기로 아이콘이 지워진다
    assert.ok(!/<button[^>]*data-i18n=/.test(btn), `#${id} 버튼에 data-i18n 이 있으면 아이콘이 지워진다`);
    assert.ok(/<span class="v-label" data-i18n="[^"]+" data-autofit>/.test(btn), `#${id} 라벨(data-i18n·data-autofit)`);
  }
  // 보조 메뉴 5개 + 「배달 시작」까지 gradient id 가 모두 달라야 그라데이션이 섞이지 않는다
  // (제목 옆 금박 메달리온 7개 언어는 tpobx-gold-<언어>-{g,r} 로 접두어를 따로 써서 섞이지 않는다)
  const gradIds = [...titleHtml.matchAll(/<linearGradient id="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(gradIds.filter((id) => id.startsWith('tpob-gold-')).sort(), ['tpob-gold-codex', 'tpob-gold-journal', 'tpob-gold-play', 'tpob-gold-settings', 'tpob-gold-shop', 'tpob-gold-up']);
  assert.equal(gradIds.filter((id) => id.startsWith('tpobx-gold-')).length, 14, '메달리온 7개 언어 × 그라데이션 2개');
  assert.equal(new Set(gradIds).size, gradIds.length, 'gradient id 중복');
  assert.ok(/\.v-item \{[^}]*display: inline-flex;[^}]*align-items: center;/.test(css), '.v-item 아이콘·텍스트 수직 중앙 정렬');
  assert.ok(/\.v-item \.v-ico \{[^}]*width: 18px;[^}]*height: 18px;[^}]*opacity: \.96;/.test(css), '보조 메뉴 아이콘 모바일 18px · opacity .96');
  assert.ok(css.includes('.v-item .v-ico { width: 20px; height: 20px; }'), '보조 메뉴 아이콘 데스크톱 20px');
  assert.ok(css.includes('.v-item:hover .v-ico { opacity: 1; }'), '호버 시 opacity 1');
  assert.ok(/\.v-item \.v-label \{[^}]*min-width: 0;[^}]*text-overflow: ellipsis;/.test(css), '긴 번역 라벨 말줄임');
});

test('index.html — 「배달 시작」 버튼은 안 B 와 한 세트인 듀오톤 금박 편지·출발 화살표 아이콘(20~22px)', () => {
  const play = playButtonHtml();
  const svg = play.slice(play.indexOf('<svg'), play.indexOf('</svg>') + 6);
  assert.ok(/^<svg class="stampico" viewBox="0 0 24 24"/.test(svg), '배달 시작 아이콘 형식(viewBox 24 · class stampico)');
  assert.ok(!play.includes('viewBox="0 0 16 16"'), '옛 점선 우표 아이콘이 남아 있다');
  assert.ok(!svg.includes('stroke="currentColor"'), '옛 currentColor 라인 아이콘이 남아 있다');
  assert.ok(svg.includes('<linearGradient id="tpob-gold-play"'), '고유 그라데이션 id tpob-gold-play');
  assert.ok(svg.includes('stop-color="#f6dca4"') && svg.includes('stop-color="#e6bd72"') && svg.includes('stop-color="#c38f40"'), '금박 3단 그라데이션');
  assert.ok(svg.includes('fill="url(#tpob-gold-play)"') && svg.includes('stroke="url(#tpob-gold-play)"'), '봉투·화살표 모두 금박 그라데이션');
  assert.ok(svg.includes('stroke="#fff3d2"'), '크림 하이라이트');
  assert.ok(/<rect [^>]*x="2\.5"[^>]*y="8\.4"[^>]*rx="1\.8"/.test(svg), '봉투 몸통');
  assert.ok(svg.includes('M15.4 9.4 21.2 2.9') && svg.includes('M21.2 2.9h-3.5') && svg.includes('v3.5'), '출발 화살표(↗)');
  assert.ok(play.indexOf('class="stampico"') < play.indexOf('class="menu-play-label"'), '아이콘은 라벨 왼쪽');
  assert.ok(/\.v-play \.stampico \{[^}]*width: 20px;[^}]*height: 20px;/.test(css), '배달 시작 아이콘 모바일 20px');
  assert.ok(css.includes('.v-play .stampico { width: 22px; height: 22px; }'), '배달 시작 아이콘 데스크톱 22px');
});

test('index.html — 제목 옆 인장은 나라별 우체통 금박 메달리온(안 C) 7개 언어 SVG — 로케일별로 하나만 보인다', () => {
  const at = titleHtml.indexOf('<span class="title-seal" aria-hidden="true">');
  assert.ok(at > 0, '.title-seal(aria-hidden) span 이 없다');
  const seal = titleHtml.slice(at, titleHtml.indexOf('</div>', at));
  assert.ok(!seal.includes('<span>우</span>'), '옛 빨간 인장 글자(우/체/국)가 남아 있다');
  const SEAL_LOCALES = ['ko', 'ja', 'en', 'zh-CN', 'ru', 'es', 'pt-BR'];
  const svgs = [...seal.matchAll(/<svg [^>]*class="tp-seal-svg seal-([^"]+)"[^>]*>/g)].map((m) => m[1]);
  assert.deepEqual(svgs, SEAL_LOCALES, '로케일별 메달리온 SVG 7종(순서 고정)');
  assert.equal(seal.match(/<svg /g)?.length, 7, '메달리온 SVG 는 정확히 7개');
  assert.ok(!seal.includes('concept-c-en-us'), '미국 대안(en-us)은 넣지 않는다');
  const svgBlocks = [...seal.matchAll(/<svg [^>]*class="tp-seal-svg seal-([^"]+)"[^>]*>[\s\S]*?<\/svg>/g)];
  assert.equal(svgBlocks.length, 7, '메달리온 SVG 는 정확히 7개');
  for (let i = 0; i < SEAL_LOCALES.length; i++) {
    const loc = SEAL_LOCALES[i];
    const svg = svgBlocks[i][0];
    assert.equal(svgBlocks[i][1], loc, `${i}번째 메달리온은 ${loc}`);
    const key = loc === 'zh-CN' ? 'zhCN' : loc === 'pt-BR' ? 'ptBR' : loc;
    assert.ok(svg.includes(`data-seal-locale="${loc}"`), `${loc} data-seal-locale`);
    assert.ok(svg.includes('viewBox="0.4 0.4 23.2 23.2"'), `${loc} viewBox 트리밍(링 바깥선 0.475..23.525 에 0.075 여유)`);
    assert.ok(svg.includes('<mask id="tpobx-gold-' + key + '-m"'), `${loc} 컷아웃 마스크 id`);
    assert.ok(svg.includes('id="tpobx-gold-' + key + '-g"') && svg.includes('id="tpobx-gold-' + key + '-r"'), `${loc} 금박 그라데이션 id 2개`);
    assert.ok(svg.includes('fill="url(#tpobx-gold-' + key + '-g)"') && svg.includes('mask="url(#tpobx-gold-' + key + '-m)"'), `${loc} 그라데이션·마스크 참조`);
    assert.ok(svg.includes('stroke="url(#tpobx-gold-' + key + '-r)"'), `${loc} 링 그라데이션 참조`);
    assert.ok(svg.includes('stop-color="#f6dca4"') && svg.includes('stop-color="#e6bd72"') && svg.includes('stop-color="#c38f40"'), `${loc} 금박 3단 그라데이션`);
    assert.ok(svg.includes('fill="#0a1019"') && svg.includes('fill-opacity=".52"'), `${loc} 어두운 판(#0a1019 52%)`);
    assert.ok(svg.includes('stroke="#fff3d2"'), `${loc} 크림 하이라이트(#fff3d2)`);
    assert.ok(!svg.includes('tpob-gold-'), `${loc} 보조 메뉴 그라데이션(tpob-gold-*)과 id 충돌 없음`);
  }
  // 그라데이션·마스크 id 는 문서 전체에서 유일해야 한다(숨은 6개가 남아도 섞이지 않게)
  const allGrad = [...html.matchAll(/<linearGradient id="([^"]+)"/g)].map((m) => m[1]);
  const allMask = [...html.matchAll(/<mask id="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(new Set(allGrad).size, allGrad.length, 'linearGradient id 중복');
  assert.equal(new Set(allMask).size, allMask.length, 'mask id 중복');
  assert.equal(allGrad.filter((id) => id.startsWith('tpobx-gold-')).length, 14);
  assert.equal(allMask.filter((id) => id.startsWith('tpobx-gold-')).length, 7);
});

test('CSS — .title-seal 은 금박 메달리온 36×36(붉은 인장 배경 제거) · 로케일별 SVG 전환 · 7개 언어 규칙', () => {
  const block = css.slice(css.indexOf('.title-seal {'), css.indexOf('}', css.indexOf('.title-seal {')) + 1);
  assert.ok(block.includes('width: 36px;') && block.includes('height: 36px;'), '메달리온 상자 36×36(= 링 지름)');
  assert.ok(block.includes('margin-left: 13px;') && block.includes('margin-top: 6.5px;'), 'margin-left 13 · margin-top 6.5(중심을 예전 인장 높이 24.5px 에 맞춤)');
  assert.ok(block.includes('transform: rotate(-2.5deg);'), '-2.5° 회전');
  assert.ok(!block.includes('background:') && !block.includes('box-shadow:'), '붉은 인장 배경·그림자 제거');
  assert.ok(css.includes('.title-seal .tp-seal-svg { display: none; width: 100%; height: 100%; }'), '기본은 숨김 · 상자에 꽉 채움');
  assert.ok(css.includes('.title-seal .seal-ko { display: block; }'), 'data-locale 이 없을 때(부팅 초기)는 한국어');
  assert.ok(css.includes('html[data-locale] .title-seal .tp-seal-svg { display: none; }'), 'data-locale 이 있으면 전부 숨기고');
  for (const loc of ['ko', 'ja', 'en', 'zh-CN', 'ru', 'es', 'pt-BR']) {
    assert.ok(css.includes(`html[data-locale="${loc}"] .title-seal .seal-${loc}`), `html[data-locale="${loc}"] → .seal-${loc} 표시 규칙`);
  }
  // hidden(display:none) SVG 도 flex 자식으로 레이아웃에 끼지 않는다 — .title-seal 은 block
  assert.ok(block.includes('display: block;'), '.title-seal 은 block');
});

test('CSS — 풀블리드 키비주얼 · 타원형 스크림 · 유리 카드 · 소인 · 1280×720 스테이지 · 252/666 배치', () => {
  // 풀블리드 16:9 + cover
  assert.ok(/\.title-hero-img \{[^}]*object-fit: cover/.test(css), '키비주얼 cover 크롭');
  assert.ok(/\.title-screen \{[\s\S]*?position: absolute;[\s\S]*?inset: 0;/.test(css), '타이틀이 오버레이를 꽉 채운다');
  // 데스크톱: 타원형 암부 스크림 + 우상단 코너 암부 비네트
  assert.ok(css.includes('radial-gradient(ellipse 390px 300px at 448px 224px'), '로고·메뉴 뒤 타원형 스크림');
  assert.ok(css.includes('radial-gradient(340px 130px at 100% 0%'), '우상단 코너 암부');
  assert.ok(css.includes('linear-gradient(90deg, rgba(3,6,12,.30) 0%'), '좌측 옅은 스크림');
  // 1280×720 스테이지 + 배율
  assert.ok(css.includes('transform: translate(-50%, -50%) scale(var(--title-scale, 1));'), '스테이지 배율');
  assert.ok(css.includes('width: 1280px;') && css.includes('height: 720px;'), '1280×720 스테이지');
  assert.ok(/@media \(min-width: 760px\) and \(orientation: landscape\) and \(min-height: 480px\)/.test(css), '데스크톱 배치 미디어 쿼리');
  // 목업 좌표
  assert.ok(/\.titleblock \{[\s\S]*?left: 252px;[\s\S]*?top: 56px;[\s\S]*?width: 420px;/.test(css), 'titleblock 252/56/420');
  assert.ok(/\.dispatch \{[\s\S]*?left: 666px;[\s\S]*?top: 46px;[\s\S]*?width: 282px;/.test(css), 'dispatch 666/46/282');
  assert.ok(css.includes('font-size: 54px;'), '제목 54px');
  assert.ok(css.includes('backdrop-filter: blur(9px) saturate(118%);'), '유리 카드 backdrop-filter');
  assert.ok(css.includes('rgba(216,185,121,.24)'), '금박 카드 테두리');
  assert.ok(!css.includes('background: #b02f1e;'), '옛 인주 빨강 인장 배경은 메달리온으로 교체됐다');
  assert.ok(/\.dispatch \.postmark \{[^}]*rotate\(-12deg\)/.test(css), '소인 도장 회전');
  // 세로 배치(모바일) · 언어별 카드 폭 · 고정 라벨 칸
  assert.ok(/\.title-scrim \{[\s\S]*?linear-gradient\(180deg,/.test(css), '세로 배치 상단 밴드 그라디언트');
  assert.ok(css.includes('html[data-locale="ru"] .dispatch { width: 340px; }'), '러시아어 카드 폭');
  assert.ok(css.includes('html[data-locale="pt-BR"] .dispatch { width: 356px; }'), '포르투갈어 카드 폭');
  assert.ok(css.includes('--d-dt-w'), '라벨 칸 고정 폭 변수');
  // 옛 모바일 팝업풍 타이틀 스타일은 들어냈다
  assert.ok(!css.includes('.menu-hero'), '옛 .menu-hero 스타일이 남아 있다');
  assert.ok(!css.includes('.hero-art'), '옛 .hero-art 스타일이 남아 있다');
  assert.ok(!css.includes('.menu-play-btn'), '옛 .menu-play-btn 스타일이 남아 있다');
});

/* ───────────────────────── ⑪ 연결 ───────────────────────── */
test('GameScene — refreshTitleDispatch 가 부팅·타이틀 복귀·언어 전환 때 실제 저장 값으로 카드를 칠한다', () => {
  assert.ok(game.includes("import { buildTitleDispatchSummary, initTitleScreen, renderTitleDispatch, syncTitleScale } from '../ui/TitleScreen';"),
    'TitleScreen import');
  const fn = game.slice(game.indexOf('private refreshTitleDispatch(): void {'));
  const body = fn.slice(0, fn.indexOf('\n  }\n'));
  for (const piece of [
    'unlockedStageIds: [...this.unlockedStageIds]',
    'savedStageId: AppStorage.getItem(STAGE_STORAGE_KEY)',
    'bestSurvivalSec: this.save.data.bestSurvivalSec',
    'discoveredWeapons: this.save.data.discovered.weapons',
    'weaponIds: this.cfg.game.weapons.map((w) => w.id)',
    'renderTitleDispatch(summary);',
    'syncTitleScale();',
    'this.syncStampsPill();',
  ]) {
    assert.ok(body.includes(piece), `refreshTitleDispatch 누락: ${piece}`);
  }
  // 타이틀 화면으로 돌아올 때
  assert.ok(game.includes("if (detail?.screen === 'title') {\n        this.refreshResumeButton();\n        this.refreshTitleDispatch();\n      }"),
    'MENU_SCREEN_EVENT title 복귀 때 refreshTitleDispatch 호출');
  // 부팅 때 + 배율 리스너
  assert.ok(game.includes('this.refreshResumeButton();\n    this.refreshTitleDispatch();\n    initTitleScreen();'),
    'bindUi 부팅 때 refreshTitleDispatch + initTitleScreen');
  // 언어 전환 때
  const loc = game.slice(game.indexOf('onLocaleChange(() => {'));
  assert.ok(loc.slice(0, loc.indexOf('});')).includes('this.refreshTitleDispatch();'), 'onLocaleChange 에서 타이틀 카드 갱신');
  // 우상단 재화 표(#meta-stamps)의 aria-label 도 언어를 따라간다 — t('기념 우표 {n}개 · 클리어 {m}회')
  assert.ok(game.includes("t('기념 우표 {n}개 · 클리어 {m}회', { n: this.save.data.commemorativeStamps, m: this.save.data.totalClears })"),
    '재화 표 aria-label i18n');
  for (const l of DICT_CODES) {
    const v = DICTIONARIES[l]['기념 우표 {n}개 · 클리어 {m}회'];
    assert.ok(typeof v === 'string' && v.includes('{n}') && v.includes('{m}') && !HANGUL.test(v), `${l} 재화 표 라벨 번역`);
  }
});

test('MenuController — 타이틀에서 Enter 는 「배달 시작」과 같다(모달·입력 포커스에서는 듣지 않는다)', () => {
  const at = menuCtrl.indexOf("e.key !== 'Enter'");
  assert.ok(at > 0, 'Enter keydown 핸들러가 없다');
  const block = menuCtrl.slice(at - 200, at + 900);
  assert.ok(block.includes("currentScreen !== 'title'"), '타이틀에서만 동작해야 한다');
  assert.ok(block.includes("overlay:not(.hidden):not(#start-overlay)"), '다른 모달이 열려 있으면 듣지 않는다');
  assert.ok(block.includes('btnPlay?.click()'), 'Enter → 배달 시작 버튼 클릭');
  assert.ok(block.includes("target.closest('button, a, input, select, textarea"), '포커스된 버튼·입력란은 기본 동작에 맡긴다');
  assert.ok(block.includes('e.preventDefault()'), '기본 동작 차단');
});

/* ───────────────────────── ⑫ 원형 소인 가운데 글자 7개 언어 i18n ───────────────────────── */

/** index.html 원형 소인 svg.postmark 조각 */
function postmarkSvgHtml(): string {
  const at = titleHtml.indexOf('<svg class="postmark"');
  assert.ok(at > 0, 'svg.postmark 가 없다');
  return titleHtml.slice(at, titleHtml.indexOf('</svg>', at) + 6);
}

test('index.html — 원형 소인 가운데 <text class="postmark-title"> 가 data-i18n="시간 우체국" 에 연결되고 안쪽 원(r=26)을 그대로 쓴다', () => {
  const svg = postmarkSvgHtml();
  // 가운데 글자 하나에 data-i18n 키 연결(로케일별 복제 SVG 대신 글자 하나를 갈아 끼운다)
  const m = svg.match(/<text x="50" y="51\.2" class="postmark-title" data-i18n="시간 우체국"[^>]*>시간 우체국<\/text>/);
  assert.ok(m, '가운데 <text> 에 class="postmark-title" · data-i18n="시간 우체국" 이 없다');
  assert.equal(svg.match(/data-i18n="시간 우체국"/g)?.length, 1, '가운데 글자는 하나');
  assert.ok(svg.includes('r="26"'), '안쪽 원 r=26');
  assert.ok(svg.includes('<line class="postmark-underline" x1="32" y1="55.4" x2="68" y2="55.4"'), '밑줄에 class postmark-underline · 원래 좌표');
  // 바깥 원호 영문 텍스트는 그대로 — 모든 언어에서 같은 아크 문구
  const arcs = [...svg.matchAll(/<textPath[^>]*>([^<]+)<\/textPath>/g)].map((x) => x[1]);
  assert.deepEqual(arcs, ['TIME POST OFFICE · SEOUL'], '바깥 아크 문구는 영문 유지');
  // 키는 6개 사전 모두에 있다(공식 게임명)
  for (const l of DICT_CODES) assert.ok(typeof DICTIONARIES[l][POSTMARK_TITLE_KEY] === 'string', `${l} 사전에 게임명 키`);
});

test('POSTMARK_TITLE_LAYOUTS — 7개 언어 전부 배치가 있고, ko·ja·zh-CN 은 한 줄 · en·es·ru·pt-BR 은 두 줄로 나뉜다', () => {
  assert.deepEqual([...Object.keys(POSTMARK_TITLE_LAYOUTS)].sort(), ['en', 'es', 'ja', 'ko', 'pt-BR', 'ru', 'zh-CN']);
  const OFFICIAL: Record<string, string> = {
    ko: '시간 우체국', ja: '時間郵便局', 'zh-CN': '时间邮局', en: 'Time Post Office',
    ru: 'Почта времени', es: 'Oficina Postal del Tiempo', 'pt-BR': 'Correio do Tempo',
  };
  const EXPECTED_LINES: Record<string, string[]> = {
    ko: ['시간 우체국'], ja: ['時間郵便局'], 'zh-CN': ['时间邮局'],
    en: ['Time Post', 'Office'], ru: ['Почта', 'времени'], es: ['Oficina Postal', 'del Tiempo'], 'pt-BR': ['Correio do', 'Tempo'],
  };
  for (const meta of LOCALES) {
    const loc = meta.code;
    // 공식 게임명 — ko 는 원문, 나머지는 i18n 사전의 「시간 우체국」 번역
    const title = loc === 'ko' ? OFFICIAL.ko : DICTIONARIES[loc as Exclude<typeof loc, 'ko'>][POSTMARK_TITLE_KEY];
    assert.equal(title, OFFICIAL[loc], `${loc} 공식 게임명`);
    const layout = postmarkTitleLayout(loc);
    assert.ok(layout.fontPx >= 6.5 && layout.fontPx <= 8.4, `${loc} 글자 크기 ${layout.fontPx}`);
    assert.ok(layout.letterSpacing >= 0 && layout.letterSpacing <= 0.7, `${loc} 자간`);
    // 줄 나눔
    assert.deepEqual(postmarkTitleLines(loc, title), EXPECTED_LINES[loc], `${loc} 줄 나눔`);
    const two = EXPECTED_LINES[loc].length === 2;
    assert.equal(!!layout.lineWords, two, `${loc} 두 줄 여부`);
    // 세로 배치 — 첫 줄 기준선·밑줄이 안쪽 원(중심 50,50 · r=26) 안에 고르게
    if (two) {
      assert.ok(layout.y > 44 && layout.y < 48, `${loc} 첫 줄 y ${layout.y}`);
      assert.ok(layout.underlineY > 55 && layout.underlineY < 58, `${loc} 밑줄 y ${layout.underlineY}`);
      const gap = layout.lineGap ?? layout.fontPx;
      const secondY = layout.y + gap;
      assert.ok(secondY > layout.y + 6 && secondY < layout.underlineY - 1, `${loc} 둘쩰 줄 기준선이 밑줄 위`);
    } else {
      assert.equal(layout.y, POSTMARK_TITLE_SINGLE_Y, `${loc} 한 줄 y = 원문 유지`);
      assert.equal(layout.underlineY, POSTMARK_TITLE_SINGLE_UNDERLINE_Y, `${loc} 한 줄 밑줄 = 원문 유지`);
    }
  }
  // 한 줄 로케일(ko·ja·zh-CN)은 원래 한 줄 위치 그대로 — ko 는 지금 크기 그대로
  assert.equal(postmarkTitleLayout('ko').fontPx, 8.4);
  assert.equal(postmarkTitleLayout('ko').letterSpacing, 0.6);
  assert.ok(postmarkTitleLayout('ja').fontPx < 8.4, 'ja 는 5자가 원을 닿지 않게 조금 줄인다');
  // 번역이 바뀌어 낱말 수가 안 맞으면 한 줄로 폴백(자동 축소가 받쳐 준다)
  assert.deepEqual(postmarkTitleLines('en', 'Time Post Office Deluxe'), ['Time Post Office Deluxe']);
  assert.deepEqual(postmarkTitleLines('es', 'Oficina Postal'), ['Oficina Postal']);
  // 모르는 코드는 한국어 배치
  assert.equal(postmarkTitleLayout('fr' as never), POSTMARK_TITLE_LAYOUTS.ko);
});

test('computePostmarkLineFit — 최대 폭을 넘는 줄만 textLength=42 + spacingAndGlyphs 로 맞춘다', () => {
  assert.ok(POSTMARK_TITLE_MAX_W < 25.5 * 2 - 8, '최대 폭은 안쪽 원 지름보다 충분히 좁다');
  assert.deepEqual(computePostmarkLineFit(10), { textLength: null, lengthAdjust: null });
  assert.deepEqual(computePostmarkLineFit(POSTMARK_TITLE_MAX_W), { textLength: null, lengthAdjust: null });
  assert.deepEqual(computePostmarkLineFit(POSTMARK_TITLE_MAX_W - 0.5), { textLength: null, lengthAdjust: null });
  assert.deepEqual(computePostmarkLineFit(POSTMARK_TITLE_MAX_W + 0.5), { textLength: POSTMARK_TITLE_MAX_W, lengthAdjust: 'spacingAndGlyphs' });
  assert.deepEqual(computePostmarkLineFit(200), { textLength: POSTMARK_TITLE_MAX_W, lengthAdjust: 'spacingAndGlyphs' });
  // 못 잰 값(숨은 화면 · 0 · NaN)은 건드리지 않는다
  assert.deepEqual(computePostmarkLineFit(0), { textLength: null, lengthAdjust: null });
  assert.deepEqual(computePostmarkLineFit(Number.NaN), { textLength: null, lengthAdjust: null });
});

/** SVG <text> 흉내 — textContent·tspan 자식·getComputedTextLength 를 DOM 처럼 다룬다 */
type FakeEl = {
  tag: string; attrs: Record<string, string>; children: FakeEl[]; textContent: string;
  getAttribute(k: string): string | null; setAttribute(k: string, v: string): void; removeAttribute(k: string): void;
  appendChild(c: FakeEl): FakeEl; querySelectorAll(sel: string): FakeEl[]; querySelector(sel: string): FakeEl | null;
  getComputedTextLength(): number; getBBox(): { x: number; y: number; width: number; height: number };
};
function fakeSvg() {
  // 글자 폭 모형 — 라틴/키릴 1자당 3.3(짧은 줄은 그대로, 긴 줄은 42 를 넘는다)
  const width = (text: string): number => text.length * 3.3;
  const mk = (tag: string, attrs: Record<string, string> = {}): FakeEl => {
    const el: FakeEl = {
      tag, attrs: { ...attrs }, children: [],
      get textContent(): string {
        return this.children.length ? this.children.map((c) => c.textContent).join('') : (this.attrs._text ?? '');
      },
      set textContent(v: string) { this.children = []; this.attrs._text = String(v); },
      getAttribute(k: string) { return Object.prototype.hasOwnProperty.call(this.attrs, k) && k !== '_text' ? this.attrs[k] : null; },
      setAttribute(k: string, v: string) { this.attrs[k] = String(v); },
      removeAttribute(k: string) { delete this.attrs[k]; },
      appendChild(c: FakeEl) { this.children.push(c); return c; },
      querySelectorAll(sel: string) { return this.children.filter((c) => c.tag === sel); },
      querySelector(sel: string) { return this.children.find((c) => c.tag === sel) ?? null; },
      getComputedTextLength() { return width(this.textContent); },
      getBBox() { return { x: 0, y: 0, width: 0, height: 0 }; },
    };
    return el;
  };
  const svg = mk('svg');
  const text = mk('text', { 'data-i18n': POSTMARK_TITLE_KEY, x: '50', y: '51.2', 'font-size': '8.4', 'letter-spacing': '.6', _text: '시간 우체국' });
  const line = mk('line', { y1: '55.4', y2: '55.4' });
  svg.children.push(text, line);
  svg.querySelector = (sel: string) => {
    if (sel === 'text.postmark-title') return text;
    if (sel === 'line.postmark-underline') return line;
    if (sel === 'line') return line;
    return svg.children.find((c) => c.tag === sel) ?? null;
  };
  const scope = { querySelector: (sel: string) => (sel === 'svg.postmark' ? svg : null) } as unknown as ParentNode;
  return { scope, text, line };
}

test('fitPostmarkTitle — 7개 언어로 칠하면 줄 나눔·크기·밑줄이 바뀌고 어떤 줄도 최대 폭 42 를 넘지 않는다 · ko 로 돌아오면 원상 복구', () => {
  const g = globalThis as unknown as { document?: unknown; window?: unknown };
  const prevDoc = g.document;
  try {
    // createElementNS / createTextNode 를 흉내 낸 가짜 문서로 fitPostmarkTitle 의 DOM 조작을 실제로 돌린다
    const width = (text: string): number => text.length * 3.3;
    const makeNode = (tag: string, text = ''): FakeEl => ({
      tag, attrs: { _text: text }, children: [],
      get textContent(): string { return this.children.length ? this.children.map((c) => c.textContent).join('') : (this.attrs._text ?? ''); },
      set textContent(v: string) { this.children = []; this.attrs._text = String(v); },
      getAttribute(k: string) { return k !== '_text' && k in this.attrs ? this.attrs[k] : null; },
      setAttribute(k: string, v: string) { this.attrs[k] = String(v); },
      removeAttribute(k: string) { delete this.attrs[k]; },
      appendChild(c: FakeEl) { this.children.push(c); return c; },
      querySelectorAll(sel: string) { return this.children.filter((c) => c.tag === sel); },
      querySelector(sel: string) { return this.children.find((c) => c.tag === sel) ?? null; },
      getComputedTextLength() { return width(this.textContent); },
      getBBox() { return { x: 0, y: 0, width: 0, height: 0 }; },
    });
    g.document = {
      createElementNS: (_ns: string, tag: string) => makeNode(tag),
      createTextNode: (s: string) => makeNode('#text', s),
    };

    const { scope, text, line } = fakeSvg();
    for (const meta of LOCALES) {
      const loc = meta.code;
      resetLocaleForTests(loc);
      fitPostmarkTitle(scope);
      const layout = postmarkTitleLayout(loc);
      const expected = postmarkTitleLines(loc, t(POSTMARK_TITLE_KEY));
      assert.equal(text.getAttribute('font-size'), String(layout.fontPx), `${loc} font-size`);
      assert.equal(text.getAttribute('letter-spacing'), String(layout.letterSpacing), `${loc} letter-spacing`);
      assert.equal(text.textContent, t(POSTMARK_TITLE_KEY), `${loc} textContent = 번역문`);
      const tspans = text.querySelectorAll('tspan');
      assert.equal(tspans.length, expected.length === 1 ? 0 : expected.length, `${loc} tspan 수`);
      if (expected.length === 1) {
        assert.equal(text.getAttribute('y'), String(POSTMARK_TITLE_SINGLE_Y), `${loc} 한 줄 y`);
        assert.equal(line.getAttribute('y1'), String(POSTMARK_TITLE_SINGLE_UNDERLINE_Y), `${loc} 한 줄 밑줄`);
        // 최종 폭 = min(잰 폭, 42) → 어떤 경우에도 42 를 넘지 않는다
        const w = Math.min(width(t(POSTMARK_TITLE_KEY)), POSTMARK_TITLE_MAX_W);
        assert.ok(w <= POSTMARK_TITLE_MAX_W, `${loc} 최대 폭`);
        if (width(t(POSTMARK_TITLE_KEY)) > POSTMARK_TITLE_MAX_W) {
          assert.equal(text.getAttribute('textLength'), String(POSTMARK_TITLE_MAX_W), `${loc} 한 줄 textLength`);
        } else {
          assert.equal(text.getAttribute('textLength'), null, `${loc} 여유 있으면 textLength 없음`);
        }
      } else {
        assert.equal(text.getAttribute('y'), String(layout.y), `${loc} 첫 줄 y`);
        assert.equal(line.getAttribute('y1'), String(layout.underlineY), `${loc} 밑줄`);
        assert.equal(line.getAttribute('y2'), String(layout.underlineY), `${loc} 밑줄 y2`);
        tspans.forEach((sp, i) => {
          assert.equal(sp.textContent, expected[i], `${loc} ${i}째 줄`);
          assert.equal(sp.getAttribute('y'), String(layout.y + i * (layout.lineGap ?? layout.fontPx)), `${loc} ${i}째 줄 y`);
          const natural = width(expected[i]);
          if (natural > POSTMARK_TITLE_MAX_W) {
            assert.equal(sp.getAttribute('textLength'), String(POSTMARK_TITLE_MAX_W), `${loc} ${i}째 줄 textLength`);
            assert.equal(sp.getAttribute('lengthAdjust'), 'spacingAndGlyphs', `${loc} ${i}째 줄 lengthAdjust`);
          } else {
            assert.equal(sp.getAttribute('textLength'), null, `${loc} ${i}째 줄 여유 있음`);
          }
          const finalW = natural > POSTMARK_TITLE_MAX_W ? POSTMARK_TITLE_MAX_W : natural;
          assert.ok(finalW <= POSTMARK_TITLE_MAX_W, `${loc} ${i}째 줄 최종 폭 ≤ 42`);
        });
      }
    }
    // 언어 전환: es(두 줄) → ko(한 줄) — tspan 이 걷히고 원래 크기·위치로 돌아온다
    resetLocaleForTests('es');
    fitPostmarkTitle(scope);
    assert.equal(text.querySelectorAll('tspan').length, 2, 'es 두 줄');
    assert.equal(text.querySelectorAll('tspan')[0].getAttribute('textLength'), String(POSTMARK_TITLE_MAX_W), 'es 긴 첫 줄 자동 축소');
    resetLocaleForTests('ko');
    fitPostmarkTitle(scope);
    assert.equal(text.querySelectorAll('tspan').length, 0, 'ko 로 돌아오면 한 줄');
    assert.equal(text.textContent, '시간 우체국', 'ko 원문');
    assert.equal(text.getAttribute('y'), '51.2', 'ko y 복원');
    assert.equal(text.getAttribute('font-size'), '8.4', 'ko 크기 복원');
    assert.equal(text.getAttribute('letter-spacing'), '0.6', 'ko 자간 복원');
    assert.equal(text.getAttribute('textLength'), null, 'ko textLength 없음');
    assert.equal(line.getAttribute('y1'), '55.4', 'ko 밑줄 복원');
    // en → ja → en 도 즉시 반영
    resetLocaleForTests('en'); fitPostmarkTitle(scope);
    assert.equal(text.textContent, 'Time Post Office');
    resetLocaleForTests('ja'); fitPostmarkTitle(scope);
    assert.equal(text.textContent, '時間郵便局');
    assert.equal(text.querySelectorAll('tspan').length, 0);
  } finally {
    resetLocaleForTests('ko');
    if (prevDoc === undefined) delete (g as { document?: unknown }).document; else g.document = prevDoc;
  }
});

test('applyStaticI18n — SVG <text data-i18n> 도 textContent 로 6개 언어 공식 게임명이 칠해진다', () => {
  const g = globalThis as unknown as { document?: unknown; window?: unknown };
  const prevDoc = g.document;
  g.document = {}; // applyStaticI18n 의 typeof document 가드 통과용 — 실제 뿌리는 root 로 넘긴다
  const svgText = {
    attrs: { 'data-i18n': POSTMARK_TITLE_KEY } as Record<string, string>,
    textContent: '시간 우체국',
    getAttribute(k: string) { return k in this.attrs ? this.attrs[k] : null; },
  };
  const fakeRoot = {
    querySelectorAll: (sel: string) => (sel === '[data-i18n]' ? [svgText] : []),
  } as unknown as ParentNode;
  try {
    for (const l of DICT_CODES) {
      resetLocaleForTests(l);
      applyStaticI18n(fakeRoot);
      assert.equal(svgText.textContent, DICTIONARIES[l][POSTMARK_TITLE_KEY], `${l} SVG text textContent`);
    }
    resetLocaleForTests('ko');
    applyStaticI18n(fakeRoot);
    assert.equal(svgText.textContent, '시간 우체국', 'ko 원문 복원');
  } finally {
    resetLocaleForTests('ko');
    if (prevDoc === undefined) delete (g as { document?: unknown }).document; else g.document = prevDoc;
  }
});

test('연결 — renderTitleDispatch·initTitleScreen 이 fitPostmarkTitle 을 부르고, 언어 전환·웹폰트 로딩 뒤에도 다시 맞춘다', () => {
  const src = read('src/ui/TitleScreen.ts');
  assert.ok(src.includes("import { fitPostmarkTitle } from './postmarkTitle';"), 'fitPostmarkTitle import');
  const rtd = src.slice(src.indexOf('export function renderTitleDispatch'), src.indexOf('export function computeTitleScale'));
  assert.ok(rtd.includes('fitTitleName();') && rtd.includes('fitPostmarkTitle();'), 'renderTitleDispatch 에서 제목·소인 둘 다 맞춤');
  const init = src.slice(src.indexOf('export function initTitleScreen'));
  assert.ok(init.includes('void fonts.ready.then(() => fitPostmarkTitle());'), '웹폰트 로딩 뒤 소인 글자 다시 맞춤');
  assert.ok(init.includes("fonts.addEventListener('loadingdone', () => fitPostmarkTitle());"), 'loadingdone 소인 글자 다시 맞춤');
  assert.ok(init.includes('syncTitleScale();\n    fitTitleName();\n    fitPostmarkTitle();\n  });'), 'resize 때 소인 글자 다시 맞춤');
  assert.ok(init.includes('syncTitleScale();\n  fitTitleName();\n  fitPostmarkTitle();'), 'initTitleScreen 첫 반영');
  assert.ok(init.includes('new ResizeObserver(() => { syncTitleScale(); fitTitleName(); fitPostmarkTitle(); }).observe(screen)'), 'ResizeObserver 경로에서도 소인 글자 다시 맞춤');
  // 언어 전환 → setLocale 이 applyStaticI18n(textContent) 다음 tpo:localechange 를 쏘고,
  // GameScene.onLocaleChange → refreshTitleDispatch → renderTitleDispatch → fitPostmarkTitle 순서다
  const i18nSrc = read('src/i18n/index.ts');
  const setLoc = i18nSrc.slice(i18nSrc.indexOf('export function setLocale'));
  assert.ok(setLoc.indexOf('applyStaticI18n();') < setLoc.indexOf('LOCALE_CHANGE_EVENT'), 'applyStaticI18n 이 이벤트보다 먼저');
  const loop = game.slice(game.indexOf('onLocaleChange(() => {'));
  assert.ok(loop.slice(0, loop.indexOf('});')).includes('this.refreshTitleDispatch();'), 'onLocaleChange → refreshTitleDispatch');
  const refresh = game.slice(game.indexOf('private refreshTitleDispatch'), game.indexOf('private refreshTitleDispatch') + 900);
  assert.ok(refresh.includes('renderTitleDispatch(summary);'), 'refreshTitleDispatch → renderTitleDispatch');
});
