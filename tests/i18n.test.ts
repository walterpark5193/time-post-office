/**
 * tests/i18n.test.ts — i18n 기반(7개 언어 · 자동 축소) 회귀 검사
 *
 *  ① 로케일 세트 — 정확히 7개(ko·en·zh-CN·ja·ru·es·pt-BR) · 원어 표기 · 폰트 스택
 *  ② 로케일 결정 순서 — 저장값 → window.__TPO_LOCALE__(주입) → navigator.language 매핑 → ko
 *  ③ t() — ko 는 원문 그대로 · 자리표시자 치환 · 번역 · 없는 키/없는 언어는 한국어 폴백
 *  ④ 사전 정합성 — 6개 언어 키 집합 동일 · index.html data-i18n·src t() 키 전부 존재 ·
 *     자리표시자 일치 · 번역문에 한글 0 · 빈 번역 0
 *  ⑤ index.html — 설정 모달에 #language-select(7개 옵션) · data-i18n/data-autofit ·
 *     <title data-i18n> · 설정 토글 data-autofit
 *  ⑥ CSS — html[data-locale] 7종 폰트 스택 · [data-autofit]·.is-fit-truncated · .settings-select
 *  ⑦ 연결 — main.ts 부팅(initI18n/applyStaticI18n/bindLanguageSelect/initAutoFit) ·
 *     MenuController 제목 t() · GameScene t()·onLocaleChange · AppStorage 키
 *  ⑧ 자동 축소 계산 — computeTextFit(맞음/단계 축소/하한+장평/한계 초과) ·
 *     fitCanvasText(가짜 measure) · truncateTextToWidth(말줄임)
 *
 * 실행 (저장소 루트): npm run test:i18n
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import {
  LOCALES, DEFAULT_LOCALE, LOCALE_STORAGE_KEY, DICTIONARIES, isLocale, normalizeLocale, resolveLocale,
  t, getLocale, setLocale, hasTranslation, resetLocaleForTests, formatMessage, localeFontStack,
  canvasFont, getLocaleMeta,
} from '../src/i18n/index';
import { computeTextFit, fitCanvasText, truncateTextToWidth, type FitTextOptions } from '../src/utils/autofit';
import { APP_STORAGE_KEYS } from '../src/save/AppStorage';

const root = process.cwd();
const read = (rel: string): string => fs.readFileSync(path.join(root, rel), 'utf8');
const html = read('index.html');
const css = read('src/styles/main.css');
const main = read('src/main.ts');
const menu = read('src/ui/MenuController.ts');
const game = read('src/game/GameScene.ts');
const LOCALE_CODES = ['ko', 'en', 'zh-CN', 'ja', 'ru', 'es', 'pt-BR'] as const;
const DICT_CODES = ['en', 'zh-CN', 'ja', 'ru', 'es', 'pt-BR'] as const;
const HANGUL = /[\uAC00-\uD7A3]/;

/* ───────────────────────── ① 로케일 세트 ───────────────────────── */
test('LOCALES — 정확히 7개(ko·en·zh-CN·ja·ru·es·pt-BR) · 원어 표기 · ko 가 기본', () => {
  assert.deepEqual(LOCALES.map((m) => m.code), [...LOCALE_CODES]);
  assert.equal(DEFAULT_LOCALE, 'ko');
  assert.deepEqual(LOCALES.map((m) => m.nativeName),
    ['한국어', 'English', '简体中文', '日本語', 'Русский', 'Español', 'Português (Brasil)']);
  assert.equal(LOCALES.length, 7);
  for (const m of LOCALES) {
    assert.equal(m.htmlLang, m.code, `${m.code} htmlLang`);
    assert.ok(m.fontStack.includes('TpoPretendard'), `${m.code} 폰트 스택에 서브셋 폰트가 없다`);
    assert.ok(m.fontStack.length > 20, `${m.code} 폰트 스택이 너무 짧다`);
  }
  // 로케일별 폴백 글꼴 — 한국어/중국어/일본어는 각 언어 글꼴이 스택에 있다
  assert.ok(getLocaleMeta('ja').fontStack.includes('Hiragino Sans') && getLocaleMeta('ja').fontStack.includes('Yu Gothic'));
  assert.ok(getLocaleMeta('zh-CN').fontStack.includes('PingFang SC') && getLocaleMeta('zh-CN').fontStack.includes('Microsoft YaHei'));
  assert.ok(getLocaleMeta('ko').fontStack.includes('Apple SD Gothic Neo') && getLocaleMeta('ko').fontStack.includes('Malgun Gothic'));
  assert.equal(isLocale('zh-CN'), true);
  assert.equal(isLocale('zh-TW'), false);
  assert.equal(isLocale('pt-BR'), true);
  assert.equal(isLocale('pt'), false);
  assert.equal(isLocale(null), false);
  assert.equal(localeFontStack('ja'), getLocaleMeta('ja').fontStack);
  assert.ok(canvasFont(800, 24, 'ja').endsWith(getLocaleMeta('ja').fontStack));
  assert.ok(canvasFont(800, 24, 'ja').startsWith('800 24px '));
});

/* ───────────────────────── ② 로케일 결정 순서 ───────────────────────── */
test('resolveLocale — 저장값 → 주입(window.__TPO_LOCALE__) → navigator.language → ko 순서', () => {
  // 저장값이 최우선
  assert.equal(resolveLocale({ stored: 'ja', injected: 'en', navigatorLanguage: 'ru-RU' }), 'ja');
  // 저장값이 없거나 잘못됐으면 주입값
  assert.equal(resolveLocale({ stored: null, injected: 'es', navigatorLanguage: 'ja-JP' }), 'es');
  assert.equal(resolveLocale({ stored: 'fr-FR', injected: 'pt-BR', navigatorLanguage: 'en-US' }), 'pt-BR');
  // 둘 다 없으면 브라우저 언어 매핑
  assert.equal(resolveLocale({ navigatorLanguage: 'en-US' }), 'en');
  assert.equal(resolveLocale({ navigatorLanguage: 'ko-KR' }), 'ko');
  assert.equal(resolveLocale({ navigatorLanguage: 'ja' }), 'ja');
  assert.equal(resolveLocale({ navigatorLanguage: 'ru-RU' }), 'ru');
  assert.equal(resolveLocale({ navigatorLanguage: 'es-419' }), 'es');
  // zh → zh-CN, pt → pt-BR (변형 포함)
  assert.equal(normalizeLocale('zh'), 'zh-CN');
  assert.equal(normalizeLocale('zh-CN'), 'zh-CN');
  assert.equal(normalizeLocale('zh-TW'), 'zh-CN');
  assert.equal(normalizeLocale('zh_Hant'), 'zh-CN');
  assert.equal(normalizeLocale('pt'), 'pt-BR');
  assert.equal(normalizeLocale('pt-PT'), 'pt-BR');
  assert.equal(normalizeLocale('PT_br'), 'pt-BR');
  // 지원하지 않으면 null → ko
  assert.equal(normalizeLocale('fr-FR'), null);
  assert.equal(normalizeLocale(''), null);
  assert.equal(normalizeLocale(undefined), null);
  assert.equal(resolveLocale({ navigatorLanguage: 'de-DE' }), 'ko');
  assert.equal(resolveLocale({}), 'ko');
});

/* ───────────────────────── ③ t() 폴백·치환 ───────────────────────── */
test('t() — ko 는 원문 그대로(기본 로케일) · Node 테스트 기본값 ko', () => {
  resetLocaleForTests();
  assert.equal(getLocale(), 'ko');
  assert.equal(t('설정'), '설정');
  assert.equal(t('레벨 {level}', { level: 3 }), '레벨 3');
  assert.equal(t('{m}분 {s}초', { m: 5, s: 4 }), '5분 4초');
  assert.equal(t('없는 키도 그대로'), '없는 키도 그대로');
  assert.equal(hasTranslation('설정'), true);
  assert.equal(formatMessage('{a} + {b}', { a: 'x', b: 2 }), 'x + 2');
  // 자리표시자가 없으면 그대로 둔다
  assert.equal(formatMessage('{a} / {b}', { a: 1 }), '1 / {b}');
});

test('t() — 다른 로케일에서 번역 · 사전에 없으면 한국어 폴백 · 원래대로 복원', () => {
  try {
    setLocale('en', { persist: false });
    assert.equal(getLocale(), 'en');
    assert.equal(t('설정'), 'Settings');
    assert.equal(t('게임 시작'), 'Start Game');
    assert.equal(t('레벨 {level}', { level: 7 }), 'Level 7');
    assert.equal(t('기념 우표 {n}', { n: 12 }), 'Stamps 12');
    // 번역이 없는 키는 한국어 원문 그대로
    assert.equal(t('사전에 없는 문구'), '사전에 없는 문구');
    assert.equal(hasTranslation('설정'), true);
    assert.equal(hasTranslation('사전에 없는 문구'), false);
    // 다른 언어
    setLocale('ja', { persist: false });
    assert.equal(t('설정'), '設定');
    assert.equal(t('레벨 {level}', { level: 2 }), 'レベル 2');
    setLocale('zh-CN', { persist: false });
    assert.equal(t('설정'), '设置');
    setLocale('ru', { persist: false });
    assert.equal(t('설정'), 'Настройки');
    setLocale('es', { persist: false });
    assert.equal(t('설정'), 'Ajustes');
    setLocale('pt-BR', { persist: false });
    assert.equal(t('설정'), 'Configurações');
    // 잘못된 로케일은 ko 로
    setLocale('fr-FR' as never, { persist: false });
    assert.equal(getLocale(), 'ko');
    assert.equal(t('설정'), '설정');
  } finally {
    resetLocaleForTests();
  }
});

/* ───────────────────────── ④ 사전 정합성 ───────────────────────── */
const dictKeys = Object.keys(DICTIONARIES.en);

test('사전 — 6개 언어 키 집합 동일 · 키 200개 이상 · 빈 번역 0 · 한글 0 · 자리표시자 일치', () => {
  assert.ok(dictKeys.length >= 200, `사전 키가 너무 적다: ${dictKeys.length}`);
  for (const l of DICT_CODES) {
    const keys = Object.keys(DICTIONARIES[l]);
    assert.deepEqual([...keys].sort(), [...dictKeys].sort(), `${l} 키 집합이 en 과 다르다`);
    for (const k of keys) {
      const v = DICTIONARIES[l][k];
      assert.equal(typeof v, 'string');
      assert.ok(v.trim().length > 0, `${l} 빈 번역 «${k}»`);
      assert.ok(!HANGUL.test(v), `${l} 번역문에 한글 «${k}» → «${v}»`);
      const pk = [...k.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
      const pv = [...v.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
      assert.equal(pv, pk, `${l} 자리표시자 불일치 «${k}»`);
    }
  }
});

test('사전 — index.html data-i18n 키 전부 존재 · src 의 t(\'…\') 리터럴 키 전부 존재', () => {
  const htmlKeys = new Set<string>();
  for (const m of html.matchAll(/data-i18n(?:-(?:aria-label|title|placeholder))?="([^"]+)"/g)) htmlKeys.add(m[1]);
  assert.ok(htmlKeys.size >= 150, `index.html 정적 키가 너무 적다: ${htmlKeys.size}`);
  for (const k of htmlKeys) {
    for (const l of DICT_CODES) assert.ok(k in DICTIONARIES[l], `${l} 사전에 index.html 키 누락: «${k}»`);
  }
  // src 의 t('한국어 키') 리터럴 호출
  const tsFiles: string[] = [];
  const walk = (dir: string): void => {
    for (const e of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
      const rel = path.join(dir, e.name).replace(/\\/g, '/');
      if (e.isDirectory()) walk(rel);
      else if (rel.endsWith('.ts')) tsFiles.push(rel);
    }
  };
  walk('src');
  const tKeys = new Set<string>();
  for (const f of tsFiles) {
    if (f.startsWith('src/i18n/')) continue;
    const src = read(f);
    for (const m of src.matchAll(/(?<![\w$.])t\(\s*(['"`])((?:(?!\1)[^\\]|\\.)*?)\1\s*(?:,|\))/g)) {
      const key = m[2];
      if (HANGUL.test(key)) tKeys.add(key);
    }
  }
  assert.ok(tKeys.size >= 25, `t() 로 감싼 키가 너무 적다: ${tKeys.size}`);
  for (const k of tKeys) {
    for (const l of DICT_CODES) assert.ok(k in DICTIONARIES[l], `${l} 사전에 t() 키 누락: «${k}»`);
  }
  // 핵심 화면 키가 실제로 사전에 있다(회귀)
  for (const k of ['설정', '레벨 업! {level}레벨 — 능력을 고르세요', '소포 상자 개봉! 승급할 무기를 고르세요', '시간 우체국']) {
    assert.ok(k in DICTIONARIES.en, `핵심 키 누락: ${k}`);
  }
});

/* ───────────────────────── ⑤ index.html ───────────────────────── */
test('설정 모달 언어 선택 — #language-select · 7개 옵션(LOCALES 순서·원어 표기) · 언어 섹션', () => {
  assert.ok(html.includes('id="settings-modal"'), '설정 모달이 없다');
  const sectionStart = html.indexOf('id="language-section"');
  assert.ok(sectionStart > 0 && sectionStart > html.indexOf('id="settings-modal"'), '설정 모달 안에 언어 섹션이 없다');
  const selMatch = html.match(/<select[^>]*id="language-select"[^>]*>([\s\S]*?)<\/select>/);
  assert.ok(selMatch, '#language-select 가 없다');
  assert.ok(selMatch![0].includes('aria-label="표시 언어"'), '언어 선택 aria-label');
  const opts = [...selMatch![1].matchAll(/<option value="([^"]+)"[^>]*>([^<]+)<\/option>/g)];
  assert.deepEqual(opts.map((o) => o[1]), [...LOCALE_CODES], '옵션 value 가 7개 로케일 코드와 다르다');
  assert.deepEqual(opts.map((o) => o[2]), LOCALES.map((m) => m.nativeName), '옵션 표시가 원어 표기와 다르다');
  // 새 정적 키도 data-i18n 으로 표시되고 사전에 있다
  for (const k of ['언어', '표시 언어', '고르면 바로 적용되고 저장됩니다.']) {
    assert.ok(html.includes(`data-i18n="${k}"`), `data-i18n 누락: ${k}`);
    assert.ok(k in DICTIONARIES.en, `사전 누락: ${k}`);
  }
});

test('index.html — data-i18n 정적 문구 · data-autofit 대상 · <title data-i18n> · 언어별 aria/title', () => {
  assert.ok(html.includes('<title data-i18n="시간 우체국">'), '문서 제목에 data-i18n 이 없다');
  // PR #170 타이틀 리디자인(컨셉 B) — 메인 시작 버튼 라벨이 「게임 시작」에서 「배달 시작」으로 바뀌었다
  assert.ok(html.includes('data-i18n="배달 시작"'), '메인 시작 버튼 data-i18n');
  assert.ok(html.includes('data-i18n="설정"'), '설정 라벨 data-i18n');
  assert.ok(html.includes('data-i18n="배달 실패"'), '결과 화면 제목 data-i18n');
  assert.ok(html.includes('data-i18n="레벨"') && html.includes('data-i18n="처치"') && html.includes('data-i18n="우표"'));
  assert.ok(html.includes('data-i18n-aria-label="일시정지"') && html.includes('data-i18n-title="일시정지"'), 'aria/title i18n 누락');
  assert.ok(html.includes('data-i18n-aria-label="뒤로"'), '뒤로 버튼 aria i18n');
  assert.ok(html.includes('data-i18n-aria-label="닫기"'), '닫기 aria i18n');
  assert.ok(html.includes('data-i18n="승급·결합 조합표"'), '조합표 제목 data-i18n');
  // 자동 축소 대상 — 버튼·탭·토글·제목 등
  const autofitCount = (html.match(/data-autofit/g) ?? []).length;
  assert.ok(autofitCount >= 60, `data-autofit 대상이 너무 적다: ${autofitCount}`);
  assert.ok(/id="btn-bgm-toggle"[^>]*data-autofit/.test(html), '설정 토글에 data-autofit 없다');
  assert.ok(/id="btn-start-bench"[^>]*data-autofit/.test(html), '시작 버튼에 data-autofit 없다');
  assert.ok(/id="btn-restart"[^>]*data-autofit/.test(html), '다시 배달하기 버튼에 data-autofit 없다');
  assert.ok(/class="codex-tab[^"]*"[^>]*data-autofit/.test(html), '도감 탭에 data-autofit 없다');
  // 기존 마크업 계약 유지(테스트가 단언하던 조각)
  assert.ok(html.includes('aria-label="닫기" title="닫기"'), '닫기 버튼 aria/title 순서가 깨졌다');
  assert.ok(html.includes('>승급·결합 조합표</h2>'), '조합표 제목 텍스트가 바뀌었다');
  assert.ok(html.includes('id="card-mode-row" class="card-mode-row hidden"'), '#card-mode-row 마크업');
});

/* ───────────────────────── ⑥ CSS ───────────────────────── */
test('CSS — html[data-locale] 7종 폰트 스택 · [data-autofit] · .is-fit-truncated · .settings-select', () => {
  for (const code of LOCALE_CODES) {
    assert.ok(css.includes(`html[data-locale="${code}"]`), `CSS 에 html[data-locale="${code}"] 규칙이 없다`);
  }
  for (const stack of ['Apple SD Gothic Neo', 'Malgun Gothic', 'Hiragino Sans', 'Yu Gothic', 'PingFang SC', 'Microsoft YaHei', 'Noto Sans']) {
    assert.ok(css.includes(stack), `CSS 폰트 스택에 ${stack} 이 없다`);
  }
  assert.ok(css.includes('[data-autofit] {') && css.includes('white-space: nowrap;'), '[data-autofit] 규칙이 없다');
  assert.ok(css.includes('[data-autofit].is-fit-truncated'), '말줄임(.is-fit-truncated) 규칙이 없다');
  assert.ok(css.includes('.settings-select {'), '.settings-select 스타일이 없다');
  // prefers-reduced-motion 기존 관례 유지(제거하지 않음)
  assert.ok(css.includes('prefers-reduced-motion'), 'prefers-reduced-motion 규칙이 사라졌다');
});

/* ───────────────────────── ⑦ 연결 ───────────────────────── */
test('부팅 연결 — main.ts 가 initI18n → applyStaticI18n → bindLanguageSelect → initAutoFit', () => {
  const order = ['initI18n()', 'applyStaticI18n(document)', 'bindLanguageSelect()', 'initAutoFit()']
    .map((s) => main.indexOf(s));
  assert.ok(order.every((i) => i > 0), 'main.ts 부팅에 i18n 초기화 호출이 빠졌다: ' + order.join(','));
  assert.ok(order[0] < order[1] && order[1] < order[2] && order[2] < order[3], '부팅 순서가 initI18n → applyStaticI18n → bindLanguageSelect → initAutoFit 가 아니다');
  assert.ok(main.indexOf('initI18n()') > main.indexOf('AppStorage.preloadAll()'), '저장된 언어를 읽기 전에 초기화하면 안 된다');
  // startMainGame(Engine.ts)이 부팅 뒤 시작 화면 문구를 다시 칠해도 t() 경유라 번역이 유지된다
  const engine = read('src/core/Engine.ts');
  for (const piece of ["pill.textContent = t('시간 우체국')", "desc.textContent = t('전하지 못한 마음을 배달합니다.')", "startBtn.textContent = t('배달 출발!')"]) {
    assert.ok(engine.includes(piece), `Engine.ts t() 적용 누락: ${piece}`);
  }
});

test('MenuController — 화면 제목 t() · 언어 전환 시 다시 칠함', () => {
  assert.ok(menu.includes("import { onLocaleChange, t } from '../i18n'"), 'MenuController i18n import');
  assert.ok(menu.includes('stepTitle.textContent = t(SCREEN_TITLES[screen]);'), '화면 제목이 t() 를 거치지 않는다');
  assert.ok(menu.includes('onLocaleChange('), '언어 전환 리스너가 없다');
  assert.ok(menu.includes("stepTitle.textContent = t(SCREEN_TITLES[currentScreen]);"), '언어 전환 시 화면 제목 갱신이 없다');
  // 제목 키가 사전에 있다
  for (const k of ['배달원 선택', '배달 지도', '영구 강화', '우체국 도감', '기록 · 업적']) {
    assert.ok(k in DICTIONARIES.en, `화면 제목 키가 사전에 없다: ${k}`);
  }
});

test('GameScene — HUD·설정 토글·결과·레벨업이 t() 를 거치고 언어 전환에 다시 그린다', () => {
  assert.ok(game.includes("import { onLocaleChange, t } from '../i18n'"), 'GameScene i18n import');
  for (const piece of [
    "this.hudEl('game-level')!.textContent = t('레벨 {level}', { level: this.level });",
    "this.hudEl('game-kills')!.textContent = t('처치 {n}', { n: this.kills });",
    "t('기념 우표 {n}', { n: this.save.data.commemorativeStamps });",
    "t('체력 {hp}/{max}', { hp: Math.ceil(this.hp), max: this.maxHp })",
    "bgmBtn.textContent = t(this.audio.bgmMuted ? '음악 꺼짐' : '음악 켜짐')",
    "sfxBtn.textContent = t(this.audio.sfxMuted ? '효과음 꺼짐' : '효과음 켜짐')",
    "damageBtn.textContent = t(this.damageNumbers ? '숫자 켜짐' : '숫자 꺼짐')",
    "document.getElementById('pause-reason')!.textContent = t(reason);",
    "document.getElementById('death-pill')!.textContent = t(clearedFinal ? '배달 완료 영수증' : '반송장');",
    "document.getElementById('death-title')!.textContent = t(clearedFinal ? '새벽 배달 완료!' : '배달 실패… 반송 처리');",
    "t('레벨 업! {level}레벨 — 능력을 고르세요', { level: currentStepLevel })",
    "t('남은 {n}회 자동 선택', { n: this.pendingLevels })",
    "t('광고 보고 우표 2배 받기 (+{n}장)', { n: this.runBaseAward })",
  ]) {
    assert.ok(game.includes(piece), `GameScene t() 적용 누락: ${piece}`);
  }
  assert.ok(game.includes('onLocaleChange(() => {'), '언어 전환 리스너가 없다');
  assert.ok(game.includes('this.artAtlas.onStateChange?.();'), '언어 전환 시 시작 버튼 문구를 다시 칠하지 않는다');
  assert.ok(!game.includes("'보유 ' + this.save.data.commemorativeStamps"), '옛 결과 보유 문구가 남아 있다');
});

test('ShareCard — 캔버스 문구 t() · 로케일 폰트 스택 · drawFittedText 자동 축소', () => {
  const share = read('src/ui/ShareCard.ts');
  assert.ok(share.includes("import { localeFontStack, t } from '../i18n'"), 'ShareCard i18n import');
  assert.ok(share.includes("import { drawFittedText } from '../utils/autofit'"), 'ShareCard 자동 축소 import');
  assert.ok(share.includes('drawFittedText(t('), '공유 카드가 t() + drawFittedText 를 쓰지 않는다');
  assert.ok(share.includes('localeFontStack()'), '공유 카드가 로케일 폰트 스택을 쓰지 않는다');
  for (const k of ['시간 우체국', '배달완료', '반송', '오늘의 배달 기록', '새벽 배달 완료!', '이번 판 빌드', '답장 도착: {title}', '이동만 하면 자동 공격! 5분 특급 배달']) {
    assert.ok(k in DICTIONARIES.en, `공유 카드 키가 사전에 없다: ${k}`);
  }
});

test('AppStorage — 로케일 저장 키 time_post_office_locale_v1 이 키 목록에 있다(토스 Storage 포함)', () => {
  assert.equal(LOCALE_STORAGE_KEY, 'time_post_office_locale_v1');
  assert.ok(APP_STORAGE_KEYS.includes('time_post_office_locale_v1'), 'APP_STORAGE_KEYS 에 로케일 키가 없다');
  assert.ok(APP_STORAGE_KEYS.includes('time_post_office_save_v1'), '기존 세이브 키 유지');
  // 로케일 모듈이 AppStorage 를 통해 읽고 쓴다
  const i18nSrc = read('src/i18n/index.ts');
  assert.ok(i18nSrc.includes("import { AppStorage } from '../save/AppStorage'"));
  assert.ok(i18nSrc.includes('AppStorage.getItem(LOCALE_STORAGE_KEY)'));
  assert.ok(i18nSrc.includes('AppStorage.setItem(LOCALE_STORAGE_KEY, locale)'));
  assert.ok(i18nSrc.includes('window.__TPO_LOCALE__'), 'window.__TPO_LOCALE__ 주입 훅이 없다');
  assert.ok(i18nSrc.includes('document.documentElement.lang = meta.htmlLang'), 'document.lang 갱신이 없다');
  assert.ok(i18nSrc.includes("document.documentElement.dataset.locale = locale"), 'data-locale 갱신이 없다');
});

test('i18n 추출 스크립트 — --check PASS · _todo.md/_todo.json 존재', () => {
  const res = spawnSync(process.execPath, [path.join(root, 'scripts/i18n-extract.mjs'), '--check'], { cwd: root, encoding: 'utf8' });
  assert.equal(res.status, 0, `i18n-extract --check 실패:\n${res.stdout}\n${res.stderr}`);
  const todo = JSON.parse(read('src/i18n/locales/_todo.json'));
  assert.ok(todo.remaining.unique > 500, '_todo.json 남은 문자열 수가 비정상');
  assert.ok(todo.dictionaryKeys >= 200);
  assert.ok(fs.existsSync(path.join(root, 'src/i18n/locales/_todo.md')));
  assert.ok(fs.existsSync(path.join(root, 'src/i18n/GLOSSARY.md')), 'GLOSSARY.md 가 없다');
  const glossary = read('src/i18n/GLOSSARY.md');
  for (const term of ['Time Post Office', 'Courier', 'Commemorative Stamps', 'Promotion', 'Fusion', 'Ultimate', 'Codex', 'Express Delivery']) {
    assert.ok(glossary.includes(term), `용어집에 ${term} 이 없다`);
  }
});

/* ───────────────────────── ⑧ 자동 축소 계산 ───────────────────────── */
test('computeTextFit — 들어가면 그대로 · 넘치면 글자 크기부터 단계 축소', () => {
  const exact = computeTextFit(100, 100, 16);
  assert.deepEqual(exact, { fontPx: 16, scaleX: 1, overflow: false });
  const idle = computeTextFit(80, 100, 16);
  assert.equal(idle.fontPx, 16);
  assert.equal(idle.scaleX, 1);
  // 폭 0 / 측정 0 방어
  assert.equal(computeTextFit(0, 0, 16).overflow, false);
  assert.equal(computeTextFit(200, 0, 16).fontPx, 16);

  // 20% 넘침 → 글자 크기만 줄여 해결, 장평은 1 유지
  const slightly = computeTextFit(120, 100, 16);
  assert.ok(slightly.fontPx < 16 && slightly.fontPx >= 16 * 0.68, `fontPx=${slightly.fontPx}`);
  assert.equal(slightly.scaleX, 1);
  assert.equal(slightly.overflow, false);
  // 줄인 크기로 재면 실제로 폭 안에 들어온다
  assert.ok(120 * (slightly.fontPx / 16) <= 100.5);
});

test('computeTextFit — 하한에 닿으면 가로 장평(scaleX) · 한계 이하면 overflow(말줄임)', () => {
  const opts: FitTextOptions = { minFontScale: 0.7, minFontPx: 10, stepRatio: 0.9, minScaleX: 0.8 };
  // 150px 텍스트가 100px 안 — 글자 하한(16*0.7=11.2px)에서 105px → scaleX≈0.952 로 보정
  const wide = computeTextFit(150, 100, 16, opts);
  assert.ok(Math.abs(wide.fontPx - 11.2) < 0.11, `fontPx=${wide.fontPx}`);
  const widthAt = 150 * (wide.fontPx / 16);
  assert.ok(wide.scaleX < 1 && wide.scaleX >= 0.8, `scaleX=${wide.scaleX}`);
  assert.ok(widthAt * wide.scaleX <= 100.5, '장평 적용 뒤에도 폭을 넘는다');
  assert.equal(wide.overflow, false);

  // 5배 넘침 → 하한 + 최소 장평으로도 부족 → overflow=true · scaleX 는 minScaleX 에서 멈춘다
  const huge = computeTextFit(500, 100, 16, opts);
  assert.equal(huge.overflow, true);
  assert.equal(huge.scaleX, 0.8);
  assert.ok(huge.fontPx >= 11.2 - 0.11, '가독성 하한 아래로 줄이면 안 된다');
  assert.ok(huge.fontPx <= 16);
});

test('fitCanvasText — 가짜 measure(px 비례)로 단계 축소·장평·한계 초과를 검증', () => {
  // 글자 10개 · px 당 1.0 폭 (10px 기준 100px, 16px 기준 160px)
  const measureAt = (px: number) => px * 10;
  // 160px 텍스트가 200px 안에 → 그대로
  assert.deepEqual(fitCanvasText('텍스트입니다만', 200, 16, measureAt), { fontPx: 16, scaleX: 1, overflow: false });
  // 130px 안 → 13px 이하로 줄여 맞춤
  const fitted = fitCanvasText('텍스트입니다만', 130, 16, measureAt);
  assert.equal(fitted.scaleX, 1);
  assert.ok(fitted.fontPx <= 13.01 && fitted.fontPx >= 16 * 0.68);
  assert.ok(fitted.fontPx * 10 <= 130.5);
  // 80px 안 → 하한(10.88px)에서 108.8px → 장평 80/108.8≈0.735 … minScaleX 0.7 이면 보정 가능
  const tight = fitCanvasText('텍스트입니다만', 80, 16, measureAt, { minScaleX: 0.7 });
  assert.ok(tight.scaleX < 1 && tight.scaleX >= 0.7);
  assert.equal(tight.overflow, false);
  // 50px 안 → 하한 × 0.7 에도 부족 → overflow
  const tooLong = fitCanvasText('텍스트입니다만', 50, 16, measureAt, { minScaleX: 0.7 });
  assert.equal(tooLong.overflow, true);
  assert.equal(tooLong.scaleX, 0.7);
});

test('truncateTextToWidth — 폭에 맞을 만큼만 남기고 … 를 붙인다(한글·라틴 모두)', () => {
  const measure = (s: string) => [...s].length * 10;
  assert.equal(truncateTextToWidth('짧은문장', 100, measure), '짧은문장');
  const cut = truncateTextToWidth('아주아주아주아주 긴 문장입니다', 70, measure);
  assert.ok(cut.endsWith('…'), `말줄임이 없다: ${cut}`);
  assert.ok(measure(cut) <= 70, `말줄임 폭이 넘는다: ${cut}`);
  assert.ok([...cut].length >= 2, '너무 짧게 잘렸다');
  assert.equal(truncateTextToWidth('긴문장', 5, measure), '');
});
