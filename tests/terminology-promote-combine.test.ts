/**
 * tests/terminology-promote-combine.test.ts — 「진화/합체」 → 「승급/융합」 · 옛 표기 → 「융합」 용어 전수 교체 회귀 검사.
 *
 * ① 사용자에게 보이는 문구(index.html HTML 텍스트 · src/*.ts 문자열 리터럴 · engine.json 표시 값)에
 *    옛 용어 「진화」·「합체」 0건. (코드 주석은 검사 대상에서 뺀다)
 * ② 새 용어 반영 — 레벨업 조합표·도감·일시정지 빌드 요약·업적·배달 일지·무기 role.
 * ③ 받침 보정 — 「승급이/승급을/승급은/승급과/승급으로 …」, 「융합이/융합을/…」 (잘못된 조사 융합 0건).
 * ④ 내부 식별자·데이터 키·CSS 클래스·세이브/업적 id 는 그대로 유지.
 * ⑤ 옛 「짝」 표기(진화 짝·합체 짝·짝 필요)가 다시 들어오지 않는다.
 * ⑥ 2026-12-26: 사용자 노출 한국어 문구의 옛 「결합」 표기 0건(「융합」으로 교체) —
 *   index.html·src/*.ts 문자열·engine.json·docs·GLOSSARY. 6개 언어 번역값은 그대로, 키만 「승급·융합 조합표」.
 *
 * 실행 (저장소 루트에서):
 *   npx esbuild tests/terminology-promote-combine.test.ts --bundle --platform=node --format=esm \
 *     --outfile=/tmp/terminology-promote-combine.mjs && node --test /tmp/terminology-promote-combine.mjs
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const read = (rel: string): string => fs.readFileSync(path.join(root, rel), 'utf8');
const html = read('index.html');
const css = read('src/styles/main.css');
const game = read('src/game/GameScene.ts');
const journalDef = read('src/game/Journal.ts');
const deliveryJournal = read('src/ui/DeliveryJournal.ts');
const loadConfigSrc = read('src/config/loadConfig.ts');
const engineRaw = read('src/config/engine.json');
const engine = JSON.parse(engineRaw) as {
  game: {
    weapons: Array<{ id: string; name: string; role?: string; fusionOnly?: boolean }>;
    evolutions: Array<{ weaponId: string; name: string }>;
    fusions: Array<{ weaponId: string; name: string }>;
  };
};

const OLD_TERMS = ['진화', '합체'];

function walk(dir: string, out: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

/** TS 소스에서 주석만 지우고 문자열 리터럴은 그대로 남긴다. */
function stripTsComments(src: string): string {
  const out: string[] = [];
  let i = 0;
  const n = src.length;
  while (i < n) {
    const c = src[i];
    if (src.startsWith('//', i)) {
      const j = src.indexOf('\n', i);
      i = j < 0 ? n : j;
      continue;
    }
    if (src.startsWith('/*', i)) {
      const j = src.indexOf('*/', i + 2);
      const end = j < 0 ? n : j + 2;
      out.push(src.slice(i, end).replace(/[^\n]/g, ' '));
      i = end;
      continue;
    }
    if (c === '"' || c === "'" || c === '`') {
      let j = i + 1;
      while (j < n && src[j] !== c) {
        if (src[j] === '\\') j += 1;
        j += 1;
      }
      out.push(src.slice(i, j + 1));
      i = j + 1;
      continue;
    }
    out.push(c);
    i += 1;
  }
  return out.join('');
}

/** 객체/배열 안의 모든 문자열 값만 꺼낸다. */
function jsonStrings(v: unknown, out: string[] = []): string[] {
  if (typeof v === 'string') out.push(v);
  else if (Array.isArray(v)) for (const x of v) jsonStrings(x, out);
  else if (v && typeof v === 'object') for (const x of Object.values(v as Record<string, unknown>)) jsonStrings(x, out);
  return out;
}

function occurrences(haystack: string, needle: string): number {
  return haystack.split(needle).length - 1;
}

/* ① 사용자 노출 문구에 옛 용어 0건 */
test('사용자 노출 문구(index.html·src/*.ts 문자열·engine.json 표시 값)에 「진화」·「합체」 0건', () => {
  const htmlNoComments = html.replace(/<!--[\s\S]*?-->/g, '');
  for (const term of OLD_TERMS) {
    assert.equal(occurrences(htmlNoComments, term), 0, `index.html 에 「${term}」가 남아 있다`);
  }
  const tsFiles = walk(path.join(root, 'src')).filter((p) => p.endsWith('.ts'));
  const offenders: string[] = [];
  for (const file of tsFiles) {
    const code = stripTsComments(fs.readFileSync(file, 'utf8'));
    for (const term of OLD_TERMS) {
      if (code.includes(term)) offenders.push(`${path.relative(root, file)}:${term}`);
    }
  }
  assert.deepEqual(offenders, [], `src/*.ts 문자열 리터럴에 옛 용어가 남아 있다: ${offenders.join(', ')}`);
  for (const s of jsonStrings(engine)) {
    for (const term of OLD_TERMS) {
      assert.ok(!s.includes(term), `engine.json 표시 값에 「${term}」가 남아 있다: ${s}`);
    }
  }
});

/* ② 새 용어 반영 — 화면 문구 */
test('새 용어 — 레벨업 조합표 아이콘·팝업 제목·배지·조합표 문구', () => {
  assert.ok(html.includes('aria-label="승급·융합 조합표"'), '#btn-levelup-recipes aria-label 이 승급·융합 조합표가 아니다');
  assert.ok(html.includes('title="승급·융합 조합표"'), '#btn-levelup-recipes title 이 승급·융합 조합표가 아니다');
  assert.ok(html.includes('>승급·융합 조합표</h2>'), '조합표 팝업 제목이 승급·융합 조합표가 아니다');
  assert.equal(occurrences(html, '>융합 가능</span>'), 0, '레벨업 카드 「융합 가능」 배지는 없앤 상태여야 한다');
  assert.ok(html.includes('타격·보스·승급 시 화면 진동'), '설정 화면 흔들림 설명 문구가 바뀌었다');

  for (const s of [
    "tag = '융합 완료'",
    "tag = '융합 불가'",
    "tag = '융합 가능'",
    "title.textContent = '승급 조합'",
    "fusTitle.textContent = '융합 조합'",
    "badge.textContent = evolved ? '승급 완료'",
    "this.buildStatHead('승급 조합표'",
    "this.buildStatHead('융합 조합표'",
    "empty.textContent = '승급 가능한 무기가 없습니다.'",
    "'이 보조 장비로 승급하는 무기'",
    "descEl.textContent = '승급 조건을 채우지 못해 기념 우표로 대신 지급했습니다.'",
    "headline.textContent = '승급 성공!'",
    "showToast('디버그: 융합 조건 충족 — 레벨업 선택지에서 융합 카드 확인')",
  ]) {
    assert.ok(game.includes(s), `GameScene.ts 에 새 문구가 없다: ${s}`);
  }
});

test('새 용어 — 도감 무기 탭·분류 배지·업적·배달 일지·무기 role', () => {
  assert.ok(game.includes("evoHeading.textContent = '승급 무기';"), '도감 승급 섹션 제목이 바뀌었다');
  assert.ok(game.includes("heading.textContent = '융합 무기';"), '도감 융합 섹션 제목이 바뀌었다');
  assert.ok(game.includes("badge.textContent = '승급';"), '도감 승급 배지가 바뀌었다');
  assert.ok(game.includes("badge.textContent = '융합';"), '도감 융합 배지가 바뀌었다');
  assert.ok(game.includes("' — 승급 ' + g.evolutions.length + '종 · 융합 ' + g.fusions.length + '종'"), '도감 intro 종수 요약이 바뀌었다');
  assert.ok(game.includes("badge.textContent = kind === 'evo' ? '승급' : kind === 'fusion' ? '융합' : '배달 노선';"), '도감 미니 팝업 분류 배지가 바뀌었다');

  // 업적 — 표시 문구만 교체, id 는 그대로
  assert.ok(journalDef.includes("desc: '무기를 처음으로 승급시켰습니다.'"), '첫 승급 업적 설명이 바뀌었다');
  assert.ok(journalDef.includes("desc: '한 판에서 승급 무기를 3종 이상 보유했습니다.'"), '3종 승급 업적 설명이 바뀌었다');
  assert.ok(journalDef.includes("name: '승급 수집가'"), '10회 승급 업적 이름이 바뀌었다');
  assert.ok(journalDef.includes("desc: '무기를 모두 10회 승급시켰습니다.'"), '10회 승급 업적 설명이 바뀌었다');
  assert.ok(journalDef.includes("id: 'first_evolve'") && journalDef.includes("id: 'triple_evolve'") && journalDef.includes("id: 'evolutions_10'"),
    '업적 id 가 바뀌었다');

  // 배달 일지 누적 기록 지표
  assert.ok(deliveryJournal.includes("addStat(stats, '무기 승급',"), '배달 일지 「무기 승급」 지표가 바뀌었다');

  // engine.json — 융합 무기 role 30종 「융합 · …」
  assert.equal(engine.game.fusions.length, 30);
  const fusionWeaponIds = new Set(engine.game.fusions.map((f) => f.weaponId));
  const fusionWeapons = engine.game.weapons.filter((w) => fusionWeaponIds.has(w.id));
  assert.equal(fusionWeapons.length, 30);
  for (const w of fusionWeapons) {
    assert.ok((w.role ?? '').startsWith('융합 · '), `${w.id} role 이 「융합 · …」 이 아니다: ${w.role}`);
  }
  assert.equal(JSON.stringify(engine).includes('융합 · '), true);
});

/* ③ 받침 보정 */
test('조사 보정 — 받침 있는 「승급/융합」에 맞는 조사만 쓰고 잘못된 조사는 없다', () => {
  assert.ok(loadConfigSrc.includes("'다른 융합과 합쳐 한 무기당 융합 참여 최대 '"), 'loadConfig 진단 문구의 조사 보정(융합과)이 빠졌다');
  const tsFiles = walk(path.join(root, 'src')).filter((p) => p.endsWith('.ts'));
  const wrong = ['승급가', '융합가', '승급를', '융합를', '승급는', '융합는', '승급와', '융합와', '승급로', '융합로'];
  for (const file of tsFiles) {
    const code = stripTsComments(fs.readFileSync(file, 'utf8'));
    for (const w of wrong) assert.ok(!code.includes(w), `${path.relative(root, file)} 에 잘못된 조사 «${w}» 가 있다`);
  }
  for (const w of wrong) assert.ok(!html.includes(w), `index.html 에 잘못된 조사 «${w}» 가 있다`);
});

/* ④ 내부 식별자·데이터 키·CSS 클래스 유지 */
test('내부 식별자 보존 — evo:/fuse:·CSS 클래스·필드명·id 는 그대로', () => {
  for (const token of [
    "id: 'evo:' + i",
    "iconId: 'fuse:' + f.weaponA + '+' + f.weaponB",
    "makePart(evolved ? 'evo:' + g.weapons[i].id : null",
    'evolutionByWeapon', 'fusionByWeapon', 'evoPassiveIdx', 'fusionOnly',
    'isFusionWeaponIdx', 'fusionMatch', 'renderLevelUpRecipes',
  ]) {
    assert.ok(game.includes(token), `GameScene.ts 내부 식별자 «${token}» 가 사라졌다`);
  }
  // 도감 무기 카드의 배달원별 가능·불가 문구는 PR #166 우표첩 격자·상세 시트로 대체되며 사라졌다
  assert.ok(!game.includes("'현재 배달원(' + curChar.name + ') 융합 가능'"), '옛 배달원별 가능 문구가 남아 있다');
  assert.ok(!game.includes("')은 융합 불가'"), '옛 배달원별 불가 문구가 남아 있다');
  // 그 밖의 내부 식별자·클래스는 그대로 — 구 도감 카드 클래스(codex-evo-*)만 새 격자(codex-stamp)로 교체됐다
  for (const cls of ['is-fusion', 'is-evo', 'evo-row', 'codex-stamp', 'lr-tag']) {
    assert.ok(css.includes(cls) || game.includes(cls), `CSS 클래스 «${cls}» 가 사라졌다`);
  }
  // 도감/카드 클래스는 스타일시트에 남아 있어야 한다
  assert.ok(css.includes('.is-fusion') && css.includes('.is-evo'), '도감 분류 배지 CSS(.is-fusion/.is-evo)가 사라졌다');
  // 세이브·엔진 필드는 그대로
  assert.ok(engine.game.evolutions.length === 54 && engine.game.fusions.length === 30, 'engine.json evolutions/fusions 개수가 바뀌었다');
  assert.ok(engineRaw.includes('"fusionOnly": true'), 'engine.json fusionOnly 필드가 사라졌다');
  assert.ok(engineRaw.includes('"stampText"'), 'engine.json stampText 필드가 사라졌다');
});

/* ⑤ 옛 「짝」 표기 부재 */
test('옛 「짝」 표기 — 화면 문구·문자열 리터럴에 남아 있지 않다', () => {
  assert.ok(!html.includes('짝'), 'index.html 에 「짝」이 남아 있다');
  for (const phrase of ['승급 짝', '융합 짝', '진화 짝', '합체 짝', '짝 등장', '짝 필요']) {
    assert.ok(!game.includes(phrase), `GameScene.ts 에 옛 문구 «${phrase}» 가 남아 있다`);
  }
  assert.ok(game.includes("'재료 필요'"), '일시정지 조합표 「재료 필요」가 사라졌다');
});

/* ⑥ 「결합」 → 「융합」 전수 교체 (2026-12-26 동현 님 지시 — 한국어 노출 문구만) */
test('옛 표기 「결합」 — 사용자 노출 문구·문서에 0건, 6개 언어 번역값은 그대로', () => {
  const OLD = '결합';
  assert.equal(occurrences(html.replace(/<!--[\s\S]*?-->/g, ''), OLD), 0, 'index.html 에 옛 표기가 남아 있다');
  const tsFiles = walk(path.join(root, 'src')).filter((p) => p.endsWith('.ts'));
  const offenders: string[] = [];
  for (const file of tsFiles) {
    if (stripTsComments(fs.readFileSync(file, 'utf8')).includes(OLD)) offenders.push(path.relative(root, file));
  }
  assert.deepEqual(offenders, [], `src/*.ts 문자열 리터럴에 옛 표기가 남아 있다: ${offenders.join(', ')}`);
  for (const s of jsonStrings(engine)) {
    assert.ok(!s.includes(OLD), `engine.json 표시 값에 옛 표기가 남아 있다: ${s}`);
  }
  // 6개 언어 사전 — 키만 「승급·융합 조합표」, 번역값은 그대로
  const locales: Record<string, string> = {
    en: 'Promotion & Fusion Chart', 'zh-CN': '晋升·融合配方表', ja: '昇格・融合レシピ表',
    ru: 'Таблица повышений и слияний', es: 'Tabla de ascensos y fusiones', 'pt-BR': 'Tabela de promoções e fusões',
  };
  for (const [loc, val] of Object.entries(locales)) {
    const dict = JSON.parse(read(`src/i18n/locales/${loc}.json`));
    assert.equal(dict['승급·융합 조합표'], val, `${loc} 번역값이 바뀌었다`);
    assert.ok(!('승급·결합 조합표' in dict), `${loc} 옛 키가 남아 있다`);
  }
  // 문서·용어집
  for (const doc of ['README.md', 'docs/weapon-fusion-rule.md', 'docs/weapon-tag-synergy-plan.md', 'src/i18n/GLOSSARY.md']) {
    assert.ok(!read(doc).includes(OLD), `${doc} 에 옛 표기가 남아 있다`);
  }
  assert.ok(read('src/i18n/GLOSSARY.md').includes('| 융합 | Fusion | 融合 | 融合 | Слияние | Fusión | Fusão |'), 'GLOSSARY 융합 행');
  // 내부 식별자는 그대로 — CSS 클래스·fuse:·fusionOnly
  assert.ok(css.includes('.is-fusion') && game.includes("tag: '융합'"), '융합 표시와 내부 식별자가 아직 있다');
});
