/**
 * tests/weapon-tags.test.ts — 무기 태그 8분류 · behavior 33종 전수 매핑 · 색 토큰/대비 ·
 * 시너지 설계 문서(docs/weapon-tag-synergy-plan.md) 정합성 회귀 검사 (2026-12-26).
 *
 * ① 8개 분류(폭발·투사·추적·근접·궤도·제어·소환·배달 노선)가 engine.json 무기 84종을 정확히 나눈다.
 *   - 내부 behavior 33종 전부가 한 태그로만 매핑되고, 분류별 behavior 집합은 설계 그대로다.
 *   - 기본(비융합) 무기는 분류마다 최소 3종(노선 예외 2종 + 융합 1 = 3), 전체 54 + 30 = 84.
 *   - 분포는 고르게: 노선을 뺀 7개 분류 전체 수 9~14, 최대/최소 ≤ 2배.
 * ② 색 토큰: weaponTags.ts colors == main.css --tag-<id>-ink/tint/line,
 *   글씨/종이(#f4ecdc+틴트) 및 카드(#faf5ea+틴트) 대비 ≥ 4.5:1, 8색 서로 다름.
 * ③ 순수 헬퍼: countOwnedWeaponTags · weaponTagSynergyTier · activeWeaponTagSynergies (전투 로직 미연결).
 * ④ 문서 정합성: 표의 라벨·기본/융합/전체 수·대비가 데이터와 일치, behavior 33종 전수 표기,
 *   미구현 명시, README 링크, 내부 behavior·전투 수치 유지 원칙.
 *
 * 실행 (저장소 루트에서):
 *   npx esbuild tests/weapon-tags.test.ts --bundle --platform=node --format=esm \
 *     --outfile=/tmp/weapon-tags.mjs && node --test /tmp/weapon-tags.mjs
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  WEAPON_TAG_IDS, WEAPON_TAGS, BEHAVIOR_TO_TAG, behaviorToTag, weaponPrimaryTag,
  emptyWeaponTagCounts, countOwnedWeaponTags, weaponTagSynergyTier, activeWeaponTagSynergies,
  type WeaponTagId,
} from '../src/game/weaponTags';

const root = process.cwd();
const read = (rel: string): string => fs.readFileSync(path.join(root, rel), 'utf8');
const css = read('src/styles/main.css');
const docs = read('docs/weapon-tag-synergy-plan.md');
const readme = read('README.md');
const game = read('src/game/GameScene.ts');
const engine = JSON.parse(read('src/config/engine.json')) as {
  game: { weapons: Array<{ id: string; name: string; role: string; behavior: string; fusionOnly?: boolean }> };
};
const WEAPONS = engine.game.weapons;

interface TagExpect { id: WeaponTagId; label: string; categoryName: string; behaviors: string[] }
const DESIGN: TagExpect[] = [
  { id: 'blast', label: '폭발', categoryName: '폭발', behaviors: ['bomb', 'artillery', 'mine', 'cluster', 'flame'] },
  { id: 'projectile', label: '투사', categoryName: '투사', behaviors: ['spread', 'bounce', 'ricochet', 'boomerang', 'cart', 'arc'] },
  { id: 'homing', label: '추적', categoryName: '추적', behaviors: ['homing', 'beam', 'mark', 'spiral'] },
  { id: 'melee', label: '근접', categoryName: '근접', behaviors: ['slash', 'radial', 'knockback', 'pendulum', 'sweep'] },
  { id: 'orbit', label: '궤도', categoryName: '궤도', behaviors: ['orbit', 'aura', 'vortex', 'wipe'] },
  { id: 'control', label: '제어', categoryName: '제어', behaviors: ['slowPulse', 'trail', 'chain', 'tether'] },
  { id: 'summon', label: '소환', categoryName: '소환', behaviors: ['summon', 'turret', 'intercept', 'decoy'] },
  { id: 'route', label: '배달 노선', categoryName: '노선', behaviors: ['route-link'] },
];

/* ① 분류와 분포 */
test('8개 분류 — behavior 33종 전수 매핑이 설계와 정확히 같다', () => {
  assert.deepEqual([...WEAPON_TAG_IDS], DESIGN.map((d) => d.id), '태그 표시 순서가 다르다');
  assert.equal(WEAPON_TAG_IDS.length, 8);
  for (const d of DESIGN) {
    const meta = WEAPON_TAGS[d.id];
    assert.equal(meta.label, d.label, `${d.id} 화면 라벨`);
    assert.equal(meta.categoryName, d.categoryName, `${d.id} 분류 이름`);
    for (const b of d.behaviors) {
      assert.equal(BEHAVIOR_TO_TAG[b as keyof typeof BEHAVIOR_TO_TAG], d.id, `behavior ${b} → ${d.id}`);
    }
  }
  const mapped = Object.values(BEHAVIOR_TO_TAG);
  assert.equal(Object.keys(BEHAVIOR_TO_TAG).length, 33, 'behavior 매핑은 33종이어야 한다');
  const allBehaviors = DESIGN.flatMap((d) => d.behaviors);
  assert.equal(new Set(allBehaviors).size, 33, '설계 behavior 목록에 중복/누락이 있다');
  assert.equal(mapped.length, 33);
  const engineBehaviors = [...new Set(WEAPONS.map((w) => w.behavior))].sort();
  assert.deepEqual(Object.keys(BEHAVIOR_TO_TAG).sort(), engineBehaviors, 'engine.json behavior 와 매핑 키가 다르다');
  assert.throws(() => behaviorToTag('unknown-behavior'), /알 수 없는 무기 behavior/);
  // route 외 다른 behavior 로 route 태그가 붙지 않는다
  for (const b of engineBehaviors) {
    if (b !== 'route-link') assert.notEqual(behaviorToTag(b), 'route', `${b} 가 route 태그다`);
  }
  assert.equal(behaviorToTag('route-link'), 'route');
});

test('84종 분포 — 기본 54 + 융합 30 = 84, 비융합 최소 3종(노선 예외), 고른 분포', () => {
  assert.equal(WEAPONS.length, 84);
  const base = WEAPONS.filter((w) => w.fusionOnly !== true);
  const fusion = WEAPONS.filter((w) => w.fusionOnly === true);
  assert.equal(base.length, 54);
  assert.equal(fusion.length, 30);
  const counts = countOwnedWeaponTags(WEAPONS);
  const expect: Record<string, [number, number, number]> = {
    blast: [9, 4, 13], projectile: [10, 4, 14], homing: [8, 4, 12], melee: [7, 4, 11],
    orbit: [5, 5, 10], control: [8, 4, 12], summon: [5, 4, 9], route: [2, 1, 3],
  };
  let sumBase = 0; let sumFusion = 0;
  for (const tag of WEAPON_TAG_IDS) {
    const all = WEAPONS.filter((w) => weaponPrimaryTag(w) === tag);
    const b = all.filter((w) => w.fusionOnly !== true);
    const f = all.filter((w) => w.fusionOnly === true);
    assert.deepEqual([b.length, f.length, all.length], expect[tag], `${tag} 분포`);
    assert.equal(counts[tag], all.length, `${tag} 보유 수 세기`);
    if (tag === 'route') {
      assert.equal(all.length, 3, '노선 태그는 기존 route-link 3종 그대로');
    } else {
      assert.ok(b.length >= 3, `${tag}: 비융합 무기 ${b.length}종 — 3종 이상이어야 한다`);
      assert.ok(all.length >= 9 && all.length <= 14, `${tag}: 전체 ${all.length}종 — 9~14종 균형 밖`);
    }
    sumBase += b.length; sumFusion += f.length;
  }
  assert.equal(sumBase, 54);
  assert.equal(sumFusion, 30);
  const totals = WEAPON_TAG_IDS.filter((t) => t !== 'route').map((t) => counts[t]);
  assert.ok(Math.max(...totals) <= Math.min(...totals) * 2, `분포 불균형: ${totals.join('/')}`);

  // 노선 무기는 route-link 3종뿐 — 이름만 노선인 무기는 각자의 태그
  assert.deepEqual(
    WEAPONS.filter((w) => weaponPrimaryTag(w) === 'route').map((w) => w.id).sort(),
    ['delivery_signpost', 'postcode_beacon', 'sticky_postcode_net'],
  );
  for (const [id, tag] of [
    ['ink_seal_route', 'control'], ['national_mail_net', 'summon'], ['sticky_stamp_trail', 'control'],
  ] as const) {
    const w = WEAPONS.find((x) => x.id === id);
    assert.ok(w, `무기 ${id} 를 찾지 못했다`);
    assert.equal(weaponPrimaryTag(w!), tag, `${id} 는 ${tag} 태그여야 한다`);
  }
});

/* ② 색 토큰·대비 */
function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
function parseRgba(s: string): [number, number, number, number] {
  const m = s.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)/);
  assert.ok(m, `rgba() 형식이 아니다: ${s}`);
  return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] !== undefined ? Number(m[4]) : 1];
}
function blendOver(fg: [number, number, number, number], bg: [number, number, number]): [number, number, number] {
  return [0, 1, 2].map((i) => Math.round(fg[i] * fg[3] + bg[i] * (1 - fg[3]))) as [number, number, number];
}
function relLum(rgb: [number, number, number]): number {
  const f = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2]);
}
function contrast(a: [number, number, number], b: [number, number, number]): number {
  const la = relLum(a); const lb = relLum(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}
const PAPER: [number, number, number] = [0xf4, 0xec, 0xdc]; // #f4ecdc (브리프 기준 종이)
const CARD: [number, number, number] = [0xfa, 0xf5, 0xea]; // #faf5ea (레벨업 카드 --paper-hi)

test('색 토큰 — weaponTags.ts == main.css :root --tag-<id>-ink/tint/line, 종이 위 대비 4.5:1 이상', () => {
  const inks = new Set<string>();
  for (const tag of WEAPON_TAG_IDS) {
    const c = WEAPON_TAGS[tag].colors;
    assert.ok(/^#[0-9a-f]{6}$/.test(c.ink), `${tag} ink 는 #rrggbb`);
    assert.ok(/^rgba\(/.test(c.tint) && /^rgba\(/.test(c.line), `${tag} tint/line 는 rgba()`);
    assert.equal(WEAPON_TAGS[tag].colorToken, '--tag-' + tag);
    for (const [suffix, val] of [['ink', c.ink], ['tint', c.tint], ['line', c.line]] as const) {
      const token = `--tag-${tag}-${suffix}: ${val};`;
      assert.ok(css.includes(token), `main.css :root 에 «${token}» 가 없다/값이 다르다`);
    }
    inks.add(c.ink);
    const ink = hexToRgb(c.ink);
    const tint = parseRgba(c.tint);
    const ratioPaper = contrast(ink, blendOver(tint, PAPER));
    const ratioCard = contrast(ink, blendOver(tint, CARD));
    assert.ok(ratioPaper >= 4.5, `${tag}: 종이(#f4ecdc+틴트) 위 글씨 대비 ${ratioPaper.toFixed(2)} < 4.5`);
    assert.ok(ratioCard >= 4.5, `${tag}: 카드(#faf5ea+틴트) 위 글씨 대비 ${ratioCard.toFixed(2)} < 4.5`);
    // 틴트는 옅게(≤ 0.16) — 조합식 색 테두리보다 앞서지 않는다
    assert.ok(tint[3] <= 0.16, `${tag}: 틴트 알파 ${tint[3]} 가 너무 진하다`);
  }
  assert.equal(inks.size, 8, '두 태그가 같은 글씨색을 쓴다');
});

/* ③ 순수 헬퍼 — 게임 전투 로직 미연결 */
test('순수 헬퍼 — countOwnedWeaponTags · weaponTagSynergyTier · activeWeaponTagSynergies', () => {
  const empty = emptyWeaponTagCounts();
  assert.deepEqual(Object.keys(empty).sort(), [...WEAPON_TAG_IDS].sort());
  assert.ok(Object.values(empty).every((n) => n === 0));
  const byId = new Map(WEAPONS.map((w) => [w.id, w]));
  const owned = ['parcel_box', 'stamp_bomb', 'registered_mine', 'red_pen', 'bike_bell'] // 폭발 3 + 추적 1 + 근접 1
    .map((id) => byId.get(id)!);
  const counts = countOwnedWeaponTags(owned);
  assert.equal(counts.blast, 3);
  assert.equal(counts.homing, 1);
  assert.equal(counts.melee, 1);
  assert.equal(counts.orbit, 0);
  assert.equal(weaponTagSynergyTier(0), 0);
  assert.equal(weaponTagSynergyTier(1), 1);
  assert.equal(weaponTagSynergyTier(2), 2);
  assert.equal(weaponTagSynergyTier(3), 3);
  assert.equal(weaponTagSynergyTier(6), 3);
  const active = activeWeaponTagSynergies(owned);
  assert.equal(active.length, 8);
  assert.deepEqual(active.map((a) => a.id), [...WEAPON_TAG_IDS], '표시 순서는 WEAPON_TAG_IDS');
  assert.equal(active.find((a) => a.id === 'blast')!.tier, 3);
  assert.equal(active.find((a) => a.id === 'homing')!.tier, 1);
  assert.equal(active.find((a) => a.id === 'route')!.count, 0);
  // 아직 전투 로직에 연결하지 않는다 — GameScene 은 시너지 헬퍼를 import 하지 않는다
  for (const sym of ['countOwnedWeaponTags', 'weaponTagSynergyTier', 'activeWeaponTagSynergies']) {
    assert.ok(!game.includes(sym), `GameScene 이 ${sym} 를 사용한다 — 시너지 효과는 아직 미구현 범위다`);
  }
  // 시너지 초안 문구가 8분류 모두 있다
  for (const tag of WEAPON_TAG_IDS) {
    assert.ok(WEAPON_TAGS[tag].synergy.twoSet.includes('2세트'), `${tag} 2세트 초안 없음`);
    assert.ok(WEAPON_TAGS[tag].synergy.threeSet.includes('3세트'), `${tag} 3세트 초안 없음`);
  }
});

/* ④ 설계 문서·README 정합성 */
test('docs/weapon-tag-synergy-plan.md — 8분류 표·behavior 33종·무기 수·대비가 데이터와 일치, 미구현 명시', () => {
  assert.ok(docs.includes('## 8개 분류 정의 표'), '8개 분류 정의 표가 없다');
  assert.ok(docs.includes('아직 구현하지 않은') && docs.includes('**아직 구현하지 않은**') || docs.includes('미구현'), '미구현 명시가 없다');
  assert.ok(docs.includes('내부 `behavior` 33종') && docs.includes('겉 태그'), 'behavior/겉 태그 분리 원칙이 없다');
  assert.ok(docs.includes('2세트') && docs.includes('3세트'), '2세트/3세트 시너지 초안이 없다');
  assert.ok(docs.includes('countOwnedWeaponTags(') && docs.includes('weaponTagSynergyTier(') && docs.includes('activeWeaponTagSynergies('), '헬퍼 언급이 없다');
  // 8분류 정의 표 행 — | `id` | 라벨 | ... | 기본 | 융합 | 전체 |
  const rowRe = /^\| `(\w+)` \| ([^|]+) \| [^|]+ \| ([^|]+) \| (\d+) \| (\d+) \| (\d+) \|$/gm;
  const rows = new Map<string, { label: string; behaviors: string; base: number; fusion: number; total: number }>();
  for (const m of docs.matchAll(rowRe)) {
    rows.set(m[1], { label: m[2].trim(), behaviors: m[3], base: Number(m[4]), fusion: Number(m[5]), total: Number(m[6]) });
  }
  assert.equal(rows.size, 8, '문서 8분류 표에서 8행을 찾지 못했다');
  for (const d of DESIGN) {
    const r = rows.get(d.id);
    assert.ok(r, `문서 표에 ${d.id} 행이 없다`);
    assert.equal(r!.label, d.label, `${d.id} 문서 라벨`);
    const all = WEAPONS.filter((w) => weaponPrimaryTag(w) === d.id);
    const base = all.filter((w) => w.fusionOnly !== true).length;
    const fusion = all.filter((w) => w.fusionOnly === true).length;
    assert.deepEqual([r!.base, r!.fusion, r!.total], [base, fusion, all.length], `${d.id} 문서 무기 수`);
    for (const b of d.behaviors) {
      assert.ok(r!.behaviors.includes('`' + b + '`'), `${d.id} 문서 행에 behavior ${b} 누락`);
    }
  }
  // behavior 33종 전수가 문서 어딘가에 백틱으로 적혀 있다
  for (const b of Object.keys(BEHAVIOR_TO_TAG)) {
    assert.ok(docs.includes('`' + b + '`'), `문서에 behavior ${b} 표기 없음`);
  }
  // 색·대비 표 — 값과 대비가 데이터·계산과 일치
  for (const tag of WEAPON_TAG_IDS) {
    const c = WEAPON_TAGS[tag].colors;
    const line = docs.split('\n').find((l) => l.includes('`' + tag + '`') && l.includes('`' + c.ink + '`'));
    assert.ok(line, `문서 색 표에 ${tag} 행이 없다`);
    assert.ok(line!.includes('`' + c.tint + '`') && line!.includes('`' + c.line + '`'), `${tag} 문서 색 값이 다르다`);
    const ink = hexToRgb(c.ink);
    const ratioPaper = contrast(ink, blendOver(parseRgba(c.tint), PAPER)).toFixed(2) + ':1';
    const ratioCard = contrast(ink, blendOver(parseRgba(c.tint), CARD)).toFixed(2) + ':1';
    assert.ok(line!.includes(ratioPaper), `${tag} 문서 종이 대비가 ${ratioPaper} 와 다르다`);
    assert.ok(line!.includes(ratioCard), `${tag} 문서 카드 대비가 ${ratioCard} 와 다르다`);
  }
  // 시너지 초안 표 — 8분류 문구가 WEAPON_TAGS.synergy 와 같다
  for (const tag of WEAPON_TAG_IDS) {
    const s = WEAPON_TAGS[tag].synergy;
    const row = docs.split('\n').find((l) => l.startsWith('| ') && l.includes('`' + tag + '`') && l.includes(s.twoSet));
    assert.ok(row, `${tag} 시너지 초안 행이 문서에 없다`);
    assert.ok(row!.includes(s.threeSet), `${tag} 3세트 초안 문구가 문서와 다르다`);
  }
  // README 링크
  assert.ok(readme.includes('docs/weapon-tag-synergy-plan.md'), 'README 에 설계 문서 링크가 없다');
  assert.ok(readme.includes('무기 태그 8분류'), 'README 에 8분류 절이 없다');
  assert.ok(readme.includes('test:weapon-tags'), 'README 에 테스트 안내가 없다');
});
