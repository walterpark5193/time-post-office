#!/usr/bin/env node
/**
 * scripts/i18n-extract.mjs — i18n 키 점검 · 남은 미번역 한국어 문자열 목록 생성
 *
 * 사용:
 *   node scripts/i18n-extract.mjs           # 점검 + src/i18n/locales/_todo.{md,json} 갱신
 *   node scripts/i18n-extract.mjs --check   # 사전 정합성만 검사(실패 시 exit 1) — npm test 에서 호출
 *
 * 하는 일
 *   1) 사용 중인 키 수집 — index.html 의 data-i18n* 속성값 + src/**\/*.ts 의 t('…') 호출 인자
 *   2) 6개 언어 사전(src/i18n/locales/{en,zh-CN,ja,ru,es,pt-BR}.json) 정합성
 *      · 키 집합이 모든 언어에서 같아야 한다
 *      · 사용 중인 키가 모든 사전에 있어야 한다(빠지면 --check 실패)
 *      · {name} 자리표시자가 언어 간에 같아야 한다
 *      · 번역문에 한글이 남으면 실패(한국어 원문 폴백 뜻이 아니면 번역 누락)
 *   3) 아직 번역 안 된 한국어 문자열 추출 — src 문자열 리터럴 + index.html 텍스트/속성 중
 *      사전 키에 없는 것. 다음 번역 배치가 이어서 일할 수 있게 _todo.md / _todo.json 으로 남긴다.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LOCALES = ['en', 'zh-CN', 'ja', 'ru', 'es', 'pt-BR'];
const HANGUL = /[\uAC00-\uD7A3]/;
const CHECK_ONLY = process.argv.includes('--check');

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function walk(dir, out = []) {
  for (const e of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
    const rel = path.join(dir, e.name).replace(/\\/g, '/');
    if (e.isDirectory()) walk(rel, out);
    else out.push(rel);
  }
  return out;
}

/* ── 1) 사전 ─────────────────────────────────────────────── */
const dicts = {};
for (const l of LOCALES) {
  dicts[l] = JSON.parse(read(`src/i18n/locales/${l}.json`));
}
const baseKeyList = Object.keys(dicts.en);
const baseKeys = new Set(baseKeyList);
const errors = [];

for (const l of LOCALES) {
  const keys = Object.keys(dicts[l]);
  const missing = baseKeyList.filter((k) => !(k in dicts[l]));
  const extra = keys.filter((k) => !baseKeys.has(k));
  if (missing.length) errors.push(`${l}: 누락 키 ${missing.length}개 — ${missing.slice(0, 5).join(' / ')}`);
  if (extra.length) errors.push(`${l}: en 에 없는 키 ${extra.length}개 — ${extra.slice(0, 5).join(' / ')}`);
  for (const k of keys) {
    const v = dicts[l][k];
    if (typeof v !== 'string' || v.trim() === '') errors.push(`${l}: 빈 번역 «${k}»`);
    if (HANGUL.test(v)) errors.push(`${l}: 번역문에 한글 «${k}» → «${v}»`);
    const pk = [...k.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
    const pv = [...String(v).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
    if (pk !== pv) errors.push(`${l}: 자리표시자 불일치 «${k}» (${pk} vs ${pv})`);
  }
}

/* ── 2) 사용 중인 키 ─────────────────────────────────────── */
const html = read('index.html');
const htmlKeys = new Set();
for (const m of html.matchAll(/data-i18n(?:-(?:aria-label|title|placeholder))?="([^"]+)"/g)) htmlKeys.add(m[1]);

const tsFiles = walk('src').filter((f) => f.endsWith('.ts'));
const tKeys = new Set();
const tKeyUse = new Set();
for (const f of tsFiles) {
  const src = read(f);
  // t('…') · t("…") · t(`…`) — 한국어 원문 키(문자열 보간 없는 리터럴만)
  for (const m of src.matchAll(/(?<![\w$.])t\(\s*(['"`])((?:(?!\1)[^\\]|\\.)*?)\1\s*(?:,|\))/g)) {
    const key = m[2].replace(/\\'/g, "'").replace(/\\"/g, '"');
    if (!/[\uAC00-\uD7A3]/.test(key)) continue;
    tKeys.add(key);
    tKeyUse.add(f);
  }
}
const usedKeys = new Set([...htmlKeys, ...tKeys]);
const missingInDicts = [...usedKeys].filter((k) => !baseKeys.has(k));
if (missingInDicts.length) errors.push(`사용 중이지만 사전에 없는 키 ${missingInDicts.length}개 — ${missingInDicts.slice(0, 8).join(' / ')}`);
const unusedKeys = baseKeyList.filter((k) => !usedKeys.has(k));

/* ── 3) 남은 미번역 한국어 문자열 ─────────────────────────── */
/** 주석을 지우되 문자열 리터럴 안은 건드리지 않는다 */
function stripComments(src) {
  let out = '';
  let i = 0;
  let state = 'code';
  while (i < src.length) {
    const c = src[i];
    const n = src[i + 1];
    if (state === 'code') {
      if (c === '/' && n === '/') { state = 'line'; i += 2; continue; }
      if (c === '/' && n === '*') { state = 'block'; i += 2; continue; }
      if (c === "'" || c === '"' || c === '`') { state = c; out += c; i++; continue; }
      out += c; i++; continue;
    }
    if (state === 'line') {
      if (c === '\n') { state = 'code'; out += c; }
      i++; continue;
    }
    if (state === 'block') {
      if (c === '*' && n === '/') { state = 'code'; i += 2; continue; }
      if (c === '\n') out += c;
      i++; continue;
    }
    // string states
    out += c;
    if (c === '\\') { out += src[i + 1] ?? ''; i += 2; continue; }
    if (c === state) state = 'code';
    i++;
  }
  return out;
}

const remainingByFile = {};
const addRemaining = (file, text) => {
  const s = text.replace(/\s+/g, ' ').trim();
  if (!s || !HANGUL.test(s)) return;
  if (baseKeys.has(s)) return;
  (remainingByFile[file] ??= new Set()).add(s);
};

for (const f of tsFiles) {
  if (f.startsWith('src/i18n/')) continue;
  const code = stripComments(read(f));
  const litRe = /'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|`(?:[^`\\]|\\.)*`/g;
  for (const m of code.matchAll(litRe)) {
    const inner = m[0].slice(1, -1)
      .replace(/\$\{[^}]*\}/g, '{x}')
      .replace(/\\n/g, ' ')
      .replace(/\\'/g, "'")
      .replace(/\\"/g, '"');
    if (inner.length > 0 && inner.length <= 300) addRemaining(f, inner);
  }
}

// src/**/*.json — engine.json 등 표시 문자열(무기·적·캐릭터 이름, 설명)
for (const f of walk('src').filter((p) => p.endsWith('.json') && !p.startsWith('src/i18n/'))) {
  try {
    const data = JSON.parse(read(f));
    const visit = (v) => {
      if (typeof v === 'string') { if (v.length <= 300) addRemaining(f, v); }
      else if (Array.isArray(v)) v.forEach(visit);
      else if (v && typeof v === 'object') Object.values(v).forEach(visit);
    };
    visit(data);
  } catch (_) { /* 깨진 JSON 은 건너뛴다 */ }
}

// index.html — 주석·script·style·svg·noscript 를 빼고 텍스트 노드와 속성
{
  const cleaned = html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<script[\s\S]*?<\/script>/g, '')
    .replace(/<style[\s\S]*?<\/style>/g, '')
    .replace(/<svg[\s\S]*?<\/svg>/g, '');
  const annotatedText = new Set();
  for (const m of html.matchAll(/<([a-zA-Z][\w-]*)\b[^>]*\sdata-i18n="[^"]*"[^>]*>([^<]*)</g)) annotatedText.add(m[2].replace(/\s+/g, ' ').trim());
  for (const m of cleaned.matchAll(/>([^<>]+)</g)) {
    const s = m[1].replace(/\s+/g, ' ').trim();
    if (s && HANGUL.test(s) && !annotatedText.has(s)) addRemaining('index.html', s);
  }
  for (const m of cleaned.matchAll(/(aria-label|title|placeholder)="([^"]+)"/g)) {
    const s = m[2].trim();
    if (HANGUL.test(s) && !baseKeys.has(s)) addRemaining('index.html', s);
  }
}

const remainingFiles = Object.keys(remainingByFile).sort((a, b) => {
  const ca = remainingByFile[a].size, cb = remainingByFile[b].size;
  return cb - ca || a.localeCompare(b);
});
const remainingUnique = remainingFiles.reduce((n, f) => n + remainingByFile[f].size, 0);

/* ── 보고 ───────────────────────────────────────────────── */
console.log(`i18n: 사전 ${LOCALES.length}개 언어 · 키 ${baseKeyList.length}개`);
console.log(`  사용 중인 키 — index.html ${htmlKeys.size} + t() ${tKeys.size} = ${usedKeys.size} (중복 제외)`);
console.log(`  사전에 있으나 미사용: ${unusedKeys.length}${unusedKeys.length ? ' — ' + unusedKeys.slice(0, 8).join(' / ') : ''}`);
console.log(`  남은 미번역 한국어 문자열: ${remainingUnique}개(고유) / 파일 ${remainingFiles.length}개`);
for (const f of remainingFiles.slice(0, 12)) console.log(`    ${String(remainingByFile[f].size).padStart(4)}  ${f}`);

if (errors.length) {
  console.error(`\n사전 점검 실패 ${errors.length}건:`);
  for (const e of errors.slice(0, 40)) console.error('  ✗ ' + e);
  process.exit(1);
}
if (CHECK_ONLY) {
  console.log('사전 점검 PASS');
  process.exit(0);
}

/* ── _todo.md / _todo.json ───────────────────────────────── */
const todoJson = {
  note: 'generated by scripts/i18n-extract.mjs — 다음 번역 배치용',
  languages: LOCALES,
  dictionaryKeys: baseKeyList.length,
  keysUsed: usedKeys.size,
  keysUsedInHtml: htmlKeys.size,
  keysUsedInT: tKeys.size,
  unusedDictionaryKeys: unusedKeys,
  remaining: {
    unique: remainingUnique,
    byFile: Object.fromEntries(remainingFiles.map((f) => [f, remainingByFile[f].size])),
    items: Object.fromEntries(remainingFiles.map((f) => [f, [...remainingByFile[f]].sort()])),
  },
};
fs.writeFileSync(path.join(ROOT, 'src/i18n/locales/_todo.json'), JSON.stringify(todoJson, null, 2) + '\n');

const md = [];
md.push('# i18n 번역 대기 목록 (_todo)');
md.push('');
md.push('`node scripts/i18n-extract.mjs` 가 생성한다. 손으로 고치지 말고 스크립트를 다시 돌린다.');
md.push('');
md.push(`- 사전 언어 ${LOCALES.length}개 (${LOCALES.join(', ')}) · 번역된 키 **${baseKeyList.length}개**`);
md.push(`- 사용 중인 키 ${usedKeys.size}개 (index.html 정적 ${htmlKeys.size} + t() 동적 ${tKeys.size})`);
md.push(`- 남은 미번역 한국어 문자열 **${remainingUnique}개**(고유) / 파일 ${remainingFiles.length}개`);
md.push('');
md.push('## 다음 번역 배치 방법');
md.push('');
md.push('1. 아래 파일별 목록에서 옮길 문자열을 고른다. 자주 보이는 순서: `src/game/GameScene.ts`(레벨업 카드·캐릭터/지도 선택·도감) → `src/config/engine.json`(무기·적·캐릭터 이름) → `src/game/Journal.ts`·`Mastery.ts`·`Letters.ts`·`ui/DeliveryJournal.ts` → `src/config/loadConfig.ts`(규칙 설명).');
md.push('2. 한국어 원문을 **키 그대로** 두고 `src/i18n/locales/{en,zh-CN,ja,ru,es,pt-BR}.json` 에 번역을 넣는다. 용어는 `src/i18n/GLOSSARY.md` 를 따른다.');
md.push('3. 코드에서는 `t(\'한국어 원문\')` 로 감싼다(자리표시자는 `{name}`). 정적 HTML 은 `data-i18n="한국어 원문"`.');
md.push('4. `node scripts/i18n-extract.mjs --check` → `npm test` → 목록에서 빠진 것을 확인한다.');
md.push('');
md.push('## 파일별 남은 문자열');
md.push('');
md.push('| 파일 | 개수 |');
md.push('| --- | ---: |');
for (const f of remainingFiles) md.push(`| ${f} | ${remainingByFile[f].size} |`);
md.push('');
for (const f of remainingFiles) {
  const items = [...remainingByFile[f]].sort();
  md.push(`### ${f} (${items.length})`);
  md.push('');
  md.push('```text');
  for (const s of items.slice(0, 150)) md.push(s);
  if (items.length > 150) md.push(`… 외 ${items.length - 150}개 (_todo.json 참고)`);
  md.push('```');
  md.push('');
}
fs.writeFileSync(path.join(ROOT, 'src/i18n/locales/_todo.md'), md.join('\n') + '\n');
console.log('wrote src/i18n/locales/_todo.md · _todo.json');
