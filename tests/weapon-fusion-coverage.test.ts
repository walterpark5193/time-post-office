/**
 * tests/weapon-fusion-coverage.test.ts — 무기 융합 커버리지 규칙 회귀 검사.
 *
 * 배경: 시작 무기 6종(parcel_box·brush·revolver·steam_umbrella·afterimage_blade·hologram_drone)이
 * 융합 없이 남아 있어 모든 기본 무기가 융합을 갖도록 융합 6종을 추가했다.
 * 규칙 전문은 docs/weapon-fusion-rule.md — 이 테스트가 규칙을 강제한다.
 *
 * ① fusionOnly 가 아닌 모든 무기는 game.fusions 의 weaponA 또는 weaponB 로 최소 1회 참여한다.
 * ② 모든 융합의 weaponA·weaponB·weaponId 가 존재하고, weaponId 는 fusionOnly 무기다.
 *    결과 behavior = weaponA.behavior · 이름·문구(desc/stampText/role) 비어 있지 않음.
 * ③ 같은 무기 쌍의 융합은 중복되지 않고, 융합 결과물(fusionOnly)은 다시 재료가 되지 않는다.
 *    시작 무기 두 종끼리 융합하지 않는다(같은 판에서 둘이 함께 나올 수 없다).
 * ④ 모든 startOnly 무기는 융합에 참여하고, 그 파트너는 그 무기를 시작 무기로 쓰는 캐릭터의
 *    preferredWeaponIds 에 있다(= 레벨업 카드로 실제로 손에 넣을 수 있는 무기).
 * ⑤ 한 무기의 융합 참여 수는 최대 2개다.
 * ⑥ 융합 아이콘 'fuse:A+B' 합성 — 두 재료 무기 모두 아이콘 아틀라스 프레임이 있다(새 아트 불필요).
 *
 * 실행 (저장소 루트에서):
 *   npx esbuild tests/weapon-fusion-coverage.test.ts --bundle --platform=node --format=esm \
 *     --outfile=/tmp/weapon-fusion-coverage.mjs && node --test /tmp/weapon-fusion-coverage.mjs
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

import engineJson from '../src/config/engine.json';
import skillIconsJson from '../src/assets/skill-icons.json';
import { validateEngineConfig } from '../src/config/loadConfig.ts';

interface W {
  id: string; name: string; role: string; behavior: string;
  startOnly?: boolean; fusionOnly?: boolean;
}
interface F {
  weaponId: string; weaponA: string; weaponB: string;
  name: string; stampText: string; desc: string;
}
interface C { id: string; startWeaponId: string; preferredWeaponIds: string[] }

const cfg = validateEngineConfig(structuredClone(engineJson) as unknown);
const g = cfg.game;
const WEAPONS = g.weapons as unknown as W[];
const FUSIONS = g.fusions as unknown as F[];
const CHARACTERS = g.characters as unknown as C[];
const EVO_WEAPON_IDS = new Set(g.evolutions.map((e) => e.weaponId as string));
const ICON_FRAMES = (skillIconsJson as { frames: Record<string, unknown> }).frames;
const BY_ID = new Map(WEAPONS.map((w) => [w.id, w]));

const BASE_WEAPONS = WEAPONS.filter((w) => w.fusionOnly !== true);
const FUSION_WEAPONS = WEAPONS.filter((w) => w.fusionOnly === true);
const START_WEAPONS = WEAPONS.filter((w) => w.startOnly === true);

/** 무기 id → 참여 중인 융합 목록(weaponA 또는 weaponB 로 참여) */
function participations(): Map<string, F[]> {
  const m = new Map<string, F[]>();
  for (const f of FUSIONS) {
    for (const id of [f.weaponA, f.weaponB]) {
      const list = m.get(id);
      if (list) list.push(f); else m.set(id, [f]);
    }
  }
  return m;
}

test('engine.json 이 융합 규칙을 만족하며 validateEngineConfig 를 통과한다', () => {
  assert.equal(WEAPONS.length, 84, '무기 84종 (비합체 54 + fusionOnly 30)');
  assert.equal(BASE_WEAPONS.length, 54, '비합체 무기 54종 (시작 6 + 일반 48)');
  assert.equal(FUSION_WEAPONS.length, 30, 'fusionOnly 무기 30종');
  assert.equal(FUSIONS.length, 30, '융합 30종');
  assert.equal(START_WEAPONS.length, 6, '시작 무기 6종');
  assert.equal(EVO_WEAPON_IDS.size, 54, '승급 54종');
});

/* ① ---------- 비합체 무기 전부 융합 참여 · 최대 2개 ---------- */
test('① fusionOnly 가 아닌 모든 무기는 융합에 최소 1회 참여하고, 참여 수는 최대 2개다', () => {
  const parts = participations();
  for (const w of BASE_WEAPONS) {
    const list = parts.get(w.id) ?? [];
    assert.ok(list.length >= 1, `무기 ${w.id}(${w.name})가 융합에 참여하지 않는다 — 기본 무기는 융합 1개를 함께 낸다`);
    assert.ok(list.length <= 2, `무기 ${w.id}(${w.name}) 융합 참여 ${list.length}개 (최대 2개)`);
  }
  // fusionOnly 결과물은 재료로 참여하지 않는다
  for (const w of FUSION_WEAPONS) {
    assert.equal(parts.get(w.id), undefined, `융합 결과물 ${w.id} 가 다시 재료로 참여한다`);
  }
  // 모든 참여 칸은 비합체 무기다 — 총 2 × 융합 수
  const total = [...parts.values()].reduce((n, list) => n + list.length, 0);
  assert.equal(total, FUSIONS.length * 2, '참여 칸 합계 = 융합 수 × 2');
  for (const id of parts.keys()) {
    const w = BY_ID.get(id);
    assert.ok(w, `융합 재료 ${id} 가 무기 목록에 없다`);
    assert.notEqual(w!.fusionOnly, true, `융합 재료 ${id} 가 fusionOnly 다`);
  }
});

/* ② ---------- 참조 무결성 · 결과 형식 ---------- */
test('② 모든 융합의 weaponA·weaponB·weaponId 가 존재하고 weaponId 는 fusionOnly · behavior=weaponA · 문구 비어 있지 않음', () => {
  const seenIds = new Set<string>();
  for (const f of FUSIONS) {
    const out = BY_ID.get(f.weaponId);
    const a = BY_ID.get(f.weaponA);
    const b = BY_ID.get(f.weaponB);
    assert.ok(out, `융합 ${f.name}: 결과 무기 ${f.weaponId} 가 없다`);
    assert.ok(a, `융합 ${f.name}: 재료 A ${f.weaponA} 가 없다`);
    assert.ok(b, `융합 ${f.name}: 재료 B ${f.weaponB} 가 없다`);
    assert.equal(out!.fusionOnly, true, `융합 ${f.name}: 결과 ${f.weaponId} 는 fusionOnly 여야 한다`);
    assert.ok(!seenIds.has(f.weaponId), `융합 결과 ${f.weaponId} 중복 정의`);
    seenIds.add(f.weaponId);
    assert.ok(a!.fusionOnly !== true && b!.fusionOnly !== true, `융합 ${f.name}: 재료는 fusionOnly 가 아니다`);
    assert.notEqual(f.weaponA, f.weaponB, `융합 ${f.name}: 재료 A 와 B 가 같다`);
    assert.equal(out!.behavior, a!.behavior, `융합 ${f.name}: 결과 behavior 는 weaponA(behavior) 재사용`);
    for (const [k, v] of [['name', f.name], ['stampText', f.stampText], ['desc', f.desc],
      ['role', out!.role], ['name(무기)', out!.name]] as [string, string][]) {
      assert.ok(typeof v === 'string' && v.trim().length > 0, `융합 ${f.name}: ${k} 가 비었다`);
    }
    assert.equal(out!.name, f.name, `융합 ${f.weaponId}: 무기 이름과 융합 이름이 다르다`);
    assert.ok(out!.role.startsWith('융합 · '), `융합 ${f.weaponId}: role 이 「융합 · …」 이 아니다: ${out!.role}`);
    assert.ok(out!.role.includes(a!.name + ' + ' + b!.name),
      `융합 ${f.weaponId}: role 에 「${a!.name} + ${b!.name}」 조합식이 없다: ${out!.role}`);
    assert.equal(EVO_WEAPON_IDS.has(f.weaponId), false, `융합 결과 ${f.weaponId} 는 추가 승급 불가여야 한다`);
  }
  // fusionOnly 무기 = 융합 결과 weaponId 집합
  assert.deepEqual([...FUSION_WEAPONS.map((w) => w.id)].sort(), [...seenIds].sort(),
    'fusionOnly 무기 목록 = 융합 결과 weaponId 목록');
});

/* ③ ---------- 쌍 중복 없음 · 결과물 재참여 없음 · 시작 무기끼리 융합 금지 ---------- */
test('③ 같은 무기 쌍의 융합은 중복되지 않고, 시작 무기끼리는 융합하지 않는다', () => {
  const pairs = new Set<string>();
  for (const f of FUSIONS) {
    const key = [f.weaponA, f.weaponB].sort().join('+');
    assert.ok(!pairs.has(key), `같은 무기 쌍의 융합 중복: ${key}`);
    pairs.add(key);
    const a = BY_ID.get(f.weaponA)!;
    const b = BY_ID.get(f.weaponB)!;
    assert.ok(!(a.startOnly === true && b.startOnly === true),
      `융합 ${f.name}: 시작 무기끼리 융합 — 같은 판에서 둘이 함께 나올 수 없다`);
  }
  // 융합 이름은 무기·승급 이름과 겹치지 않는다
  const fusionNames = FUSIONS.map((f) => f.name);
  assert.equal(new Set(fusionNames).size, fusionNames.length, '융합 이름 중복');
  for (const f of FUSIONS) {
    // 무기 이름(allNames)에는 fusionOnly 무기 이름도 포함되므로 그 자신과의 1건만 허용
    const dupInOther = [...WEAPONS.filter((w) => w.id !== f.weaponId).map((w) => w.name),
      ...g.evolutions.map((e) => e.name as string)].filter((n) => n === f.name).length;
    assert.equal(dupInOther, 0, `융합 이름 ${f.name} 이 다른 무기·승급 이름과 겹친다`);
  }
});

/* ④ ---------- 시작 무기 융합 · 파트너는 그 캐릭터가 뽑을 수 있는 일반 무기 ---------- */
test('④ 모든 시작 무기는 융합에 참여하고, 파트너는 그 캐릭터의 preferredWeaponIds 에 있다', () => {
  const parts = participations();
  for (const sw of START_WEAPONS) {
    const owners = CHARACTERS.filter((c) => c.startWeaponId === sw.id);
    assert.equal(owners.length, 1, `시작 무기 ${sw.id} 의 주인 캐릭터가 1명이 아니다`);
    const owner = owners[0];
    const list = parts.get(sw.id) ?? [];
    assert.ok(list.length >= 1, `시작 무기 ${sw.id}(${sw.name})가 융합에 참여하지 않는다`);
    for (const f of list) {
      const partnerId = f.weaponA === sw.id ? f.weaponB : f.weaponA;
      const partner = BY_ID.get(partnerId)!;
      assert.ok(partner, `시작 무기 ${sw.id} 융합의 파트너 ${partnerId} 가 없다`);
      assert.ok(partner.startOnly !== true, `시작 무기 ${sw.id} 의 파트너 ${partnerId} 가 시작 무기다`);
      assert.ok(partner.fusionOnly !== true, `시작 무기 ${sw.id} 의 파트너 ${partnerId} 가 fusionOnly 다`);
      assert.ok(owner.preferredWeaponIds.includes(partnerId),
        `시작 무기 ${sw.id}(${owner.id})의 파트너 ${partnerId}(${partner.name})가 preferredWeaponIds 에 없다 — 그 캐릭터가 뽑을 수 없다`);
    }
  }
  // 파트너와 한 번 짝지어진 시작 무기는 반대편(weaponB)에 있어도 그 캐릭터가 도달할 수 있어야 한다
  for (const f of FUSIONS) {
    const a = BY_ID.get(f.weaponA)!;
    const b = BY_ID.get(f.weaponB)!;
    if (a.startOnly === true || b.startOnly === true) {
      const start = a.startOnly === true ? a : b;
      const partner = start === a ? b : a;
      const owner = CHARACTERS.find((c) => c.startWeaponId === start.id)!;
      assert.ok(owner.preferredWeaponIds.includes(partner.id),
        `융합 ${f.name}: 파트너 ${partner.id} 가 ${owner.id} 의 선호 풀에 없다`);
    }
  }
});

/* ⑤ ---------- 참여 수 ≤ 2 (구체 확인) ---------- */
test('⑤ 한 무기의 융합 참여 수는 최대 2개다 — 2개 참여 무기는 각각 다른 파트너와 짝지어진다', () => {
  const parts = participations();
  const two = [...parts.entries()].filter(([, list]) => list.length === 2);
  assert.ok(two.length >= 6, '융합이 2개인 무기가 6종 이상(파트너 6종은 시작 무기와 짝지어 2개가 된다)');
  for (const [id, list] of two) {
    const partners = list.map((f) => (f.weaponA === id ? f.weaponB : f.weaponA));
    assert.equal(new Set(partners).size, 2, `무기 ${id} 의 두 융합 파트너가 같다`);
  }
  for (const [id, list] of parts) {
    assert.ok(list.length <= 2, `무기 ${id} 융합 참여 ${list.length}개 (최대 2개)`);
  }
});

/* ⑥ ---------- 융합 아이콘 합성 fuse:A+B ---------- */
test('⑥ 융합 아이콘 fuse:A+B — 두 재료 무기 모두 아이콘 아틀라스 프레임이 있다(새 아트 불필요)', () => {
  for (const f of FUSIONS) {
    assert.ok(Object.prototype.hasOwnProperty.call(ICON_FRAMES, f.weaponA),
      `융합 ${f.name}: 무기A ${f.weaponA} 아이콘 프레임이 없다 — fuse:${f.weaponA}+${f.weaponB} 합성이 실패한다`);
    assert.ok(Object.prototype.hasOwnProperty.call(ICON_FRAMES, f.weaponB),
      `융합 ${f.name}: 무기B ${f.weaponB} 아이콘 프레임이 없다 — fuse:${f.weaponA}+${f.weaponB} 합성이 실패한다`);
    // 합성 id 는 '+' 구분자 하나만 쓴다(parseFusionIconId 규칙)
    const iconId = 'fuse:' + f.weaponA + '+' + f.weaponB;
    const body = iconId.slice(5);
    const sep = body.indexOf('+');
    assert.ok(sep > 0 && sep === body.length - 1 - f.weaponB.length, `합성 아이콘 id 형식 오류: ${iconId}`);
    assert.equal(body.slice(0, sep), f.weaponA);
    assert.equal(body.slice(sep + 1), f.weaponB);
  }
  // fusionOnly 결과 무기는 자기 프레임 없이 fuse:A+B 합성으로 그려진다
  for (const w of FUSION_WEAPONS) {
    assert.equal(Object.prototype.hasOwnProperty.call(ICON_FRAMES, w.id), false,
      `fusionOnly 무기 ${w.id} 는 자체 프레임 없이 fuse:A+B 합성으로 그려야 한다`);
  }
});
