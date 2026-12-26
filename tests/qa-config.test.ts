/**
 * tests/qa-config.test.ts — 시간 우체국 QA: 설정·에셋 데이터 무결성.
 *
 * 범위
 *  - src/config/engine.json + loadConfig.ts validateEngineConfig (정상 통과 + 변조 거부)
 *  - 무기/진화/합체/캐릭터/적/보스/스테이지/메타 참조 무결성, 중복 id, 수치 범위
 *  - 캐릭터 선호 무기 풀, 특급 배달(quickMode) 수치
 *  - src/assets/*.json 아틀라스 참조 무결성 (프레임 존재·셀 중복/경계·PNG 크기)
 *
 * 실행 (저장소 루트에서):
 *   npx esbuild tests/qa-config.test.ts --bundle --platform=node --format=esm \
 *     --outfile=/tmp/qa-config.mjs && node --test /tmp/qa-config.mjs
 * (PNG 크기 검사는 process.cwd() 기준 src/assets 를 읽으므로 루트에서 실행한다.)
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import engineJson from '../src/config/engine.json';
import { CONFIG, validateEngineConfig } from '../src/config/loadConfig.ts';
import { STAGES, STAGE_IDS } from '../src/game/Stages.ts';
import { SKILL_TREE } from '../src/game/SkillTree.ts';
import atlasV2Json from '../src/assets/atlas-v2.json';
import skillIconsJson from '../src/assets/skill-icons.json';
import metaIconsJson from '../src/assets/meta-icons.json';
import fieldSpritesJson from '../src/assets/field-sprites.json';
import expStampsJson from '../src/assets/exp-stamps.json';

type AnyObj = Record<string, any>;

const raw = engineJson as unknown as AnyObj;
const cfg = validateEngineConfig(structuredClone(raw));
const g = cfg.game;

const weapons = g.weapons;
const weaponById = new Map(weapons.map((w) => [w.id, w]));
const passives = g.passives;
const passiveIds = new Set(passives.map((p) => p.id));
const evolutions = g.evolutions;
const evoByWeapon = new Map(evolutions.map((e) => [e.weaponId, e]));
const fusions = g.fusions;
const characters = g.characters;
const enemies = g.enemies;
const bosses = g.bosses;

const startWeapons = weapons.filter((w) => w.startOnly);
const fusionWeapons = weapons.filter((w) => w.fusionOnly === true);
const normalWeapons = weapons.filter((w) => !w.startOnly && w.fusionOnly !== true);

/* ---------------- helpers ---------------- */

function assertUnique(values: readonly unknown[], label: string): void {
  assert.equal(new Set(values).size, values.length, `${label}: 중복 있음 ${JSON.stringify(values)}`);
}

function assertSetEqual(actual: Iterable<string>, expected: Iterable<string>, label: string): void {
  assert.deepEqual([...actual].sort(), [...expected].sort(), label);
}

function countBy<T>(items: readonly T[], key: (item: T) => string): Map<string, number> {
  const counts = new Map<string, number>();
  for (const item of items) counts.set(key(item), (counts.get(key(item)) ?? 0) + 1);
  return counts;
}

function assertFinitePositive(value: number, label: string): void {
  assert.ok(Number.isFinite(value) && value > 0, `${label}: 양의 유한수 필요 (현재 ${value})`);
}

function assertInRange(value: number, lo: number, hi: number, label: string): void {
  assert.ok(
    Number.isFinite(value) && value >= lo && value <= hi,
    `${label}: ${lo}..${hi} 필요 (현재 ${value})`,
  );
}

function assertNonEmptyString(value: unknown, label: string): void {
  assert.ok(typeof value === 'string' && value.trim().length > 0, `${label}: 비어 있지 않은 문자열 필요`);
}

/** PNG IHDR에서 가로·세로를 읽는다 (외부 디코더 없이 크기만 검증). */
function pngSize(imageFile: string): [number, number] {
  const buf = readFileSync(join(process.cwd(), 'src', 'assets', imageFile));
  assert.deepEqual(
    [...buf.subarray(0, 8)],
    [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
    `${imageFile}: PNG 시그니처`,
  );
  return [buf.readUInt32BE(16), buf.readUInt32BE(20)];
}

/* ---------------- validateEngineConfig: 정상 데이터 ---------------- */

test('validateEngineConfig — 현재 engine.json 통과, CONFIG와 동일 데이터', () => {
  assert.deepEqual(cfg, raw);
  assert.deepEqual(CONFIG, raw);
});

test('인벤토리 개수 — 무기84(시작6·일반48·합체30) 진화54 합체30 패시브12 캐릭터6 적26 보스8 메타42', () => {
  assert.equal(weapons.length, 84);
  assert.equal(startWeapons.length, 6);
  assert.equal(normalWeapons.length, 48);
  assert.equal(fusionWeapons.length, 30);
  assert.equal(evolutions.length, 54);
  assert.equal(fusions.length, 30);
  assert.equal(passives.length, 12);
  assert.equal(characters.length, 6);
  assert.equal(enemies.length, 26);
  assert.equal(bosses.length, 8);
  assert.equal(g.meta.upgrades.length, 42);
  assert.equal(g.eliteArtFrames.length, 2);
  assert.equal(STAGES.length, 5);
});

test('engine.json 모든 수치 유한 — 음수는 방향 오프셋 2곳만 허용', () => {
  const negatives: string[] = [];
  let numericLeaves = 0;
  const walk = (value: unknown, path: string): void => {
    if (typeof value === 'number') {
      numericLeaves++;
      assert.ok(Number.isFinite(value), `${path}: 유한한 숫자 필요`);
      if (value < 0) negatives.push(path);
    } else if (Array.isArray(value)) {
      value.forEach((v, i) => walk(v, `${path}[${i}]`));
    } else if (value !== null && typeof value === 'object') {
      for (const [k, v] of Object.entries(value)) walk(v, path ? `${path}.${k}` : k);
    }
  };
  walk(raw, '');
  assert.ok(numericLeaves > 2000, `수치 잎 개수 ${numericLeaves}`);
  assert.deepEqual(negatives.sort(), ['damageNumber.riseSpeedY', 'projectile.damageNumberOffsetY']);
});

test('엔진 기본 수치 — 루프/뷰포트/풀/그리드/저장 키/색상 범위·형식', () => {
  assertInRange(cfg.loop.fixedHz, 30, 240, 'loop.fixedHz');
  assert.ok(Number.isInteger(cfg.loop.maxSubSteps) && cfg.loop.maxSubSteps >= 1);
  assertInRange(cfg.loop.maxFrameDeltaSec, 0.01, 1, 'loop.maxFrameDeltaSec');
  assertFinitePositive(cfg.viewport.logicalShortSide, 'viewport.logicalShortSide');
  assert.ok(cfg.viewport.maxDprMobile <= cfg.viewport.maxDprDesktop, '모바일 DPR 상한 <= 데스크톱');
  assertFinitePositive(cfg.player.speed, 'player.speed');
  assertFinitePositive(cfg.player.maxHp, 'player.maxHp');
  assert.ok(cfg.enemy.spawnMinDist < cfg.enemy.spawnMaxDist, '적 스폰 거리 min<max');
  assertInRange(cfg.projectile.critChance, 0, 1, 'projectile.critChance');
  assert.ok(cfg.projectile.critMultiplier >= 1, 'critMultiplier >= 1');
  assert.ok(cfg.projectile.damageMin <= cfg.projectile.damageMax, '투사체 피해 min<=max');
  assertInRange(cfg.input.deadzoneRatio, 0, 1, 'input.deadzoneRatio');

  const poolKeys = ['enemies', 'projectiles', 'stamps', 'particles',
    'damageNumbers', 'hazardZones', 'fieldItems', 'destructibles'] as const;
  assertSetEqual(Object.keys(cfg.pools.exhaustionPolicy), poolKeys, '풀 소진 정책 키 = 풀 키');
  for (const k of poolKeys) {
    assert.ok(Number.isInteger(cfg.pools[k]) && cfg.pools[k] > 0, `pools.${k}: 양의 정수`);
    assert.ok(['skip', 'recycleOldest'].includes(cfg.pools.exhaustionPolicy[k]), `pools.exhaustionPolicy.${k}`);
  }
  assert.equal(cfg.grid.cellSize, 1 << cfg.grid.cellShift, 'grid.cellSize = 2^cellShift');
  assert.ok((cfg.grid.tableSize & (cfg.grid.tableSize - 1)) === 0, 'grid.tableSize는 2의 거듭제곱');

  const saveKeys = [cfg.save.storageKey, cfg.save.backupKey, cfg.save.corruptTestStashKey,
    cfg.save.benchStorageKey, cfg.save.benchBackupKey, cfg.save.benchCorruptTestStashKey];
  assertUnique(saveKeys, 'save 저장 키 6종');
  assert.ok(Number.isInteger(cfg.save.currentVersion) && cfg.save.currentVersion >= 1);

  const colorPattern = /^#[0-9A-Fa-f]{6}$|^rgba?\([\d\s.,]+\)$/;
  const checkColors = (value: unknown, path: string): void => {
    if (typeof value === 'string') assert.match(value, colorPattern, `${path}: 색상 형식`);
    else if (Array.isArray(value)) value.forEach((v, i) => checkColors(v, `${path}[${i}]`));
    else if (value !== null && typeof value === 'object') {
      for (const [k, v] of Object.entries(value)) checkColors(v, `${path}.${k}`);
    }
  };
  checkColors(cfg.colors, 'colors');
  assert.equal(cfg.colors.enemies.length, enemies.length, 'colors.enemies = 적 수');
  assert.equal(cfg.colors.enemyAccents.length, enemies.length, 'colors.enemyAccents = 적 수');
  assert.equal(cfg.colors.stamps.length, cfg.colors.stampInners.length, '우표 색상 쌍');
});

test('성장 곡선·스폰·연장 근무 — 길이/단조성/상한 관계', () => {
  assert.equal(g.runDurationSec, 900, '정규 배달 15분');
  assert.equal(g.weaponSlots, 6);
  assert.equal(g.passiveSlots, 6);
  assert.equal(g.growthDamage.length, g.weaponMaxLevel);
  assert.equal(g.growthCooldown.length, g.weaponMaxLevel);
  assert.equal(g.growthDamage[0], 1);
  assert.equal(g.growthCooldown[0], 1);
  for (let i = 1; i < g.weaponMaxLevel; i++) {
    assert.ok(g.growthDamage[i] >= g.growthDamage[i - 1], `growthDamage[${i}] 비감소`);
    assert.ok(g.growthCooldown[i] <= g.growthCooldown[i - 1], `growthCooldown[${i}] 비증가`);
    assertInRange(g.growthCooldown[i], 0.1, 1, `growthCooldown[${i}]`);
  }
  assert.ok(g.spawn.intervalEndSec < g.spawn.intervalStartSec, '스폰 간격 후반 단축');
  assert.ok(g.spawn.batchEnd > g.spawn.batchStart, '스폰 배치 후반 증가');
  assert.ok(g.spawn.eliteFirstSec < g.runDurationSec, '첫 엘리트는 런 안에 등장');
  assert.ok(g.spawn.eliteHpMultiplier > 1 && g.spawn.eliteDamageMultiplier > 1);
  assert.ok(g.spawn.eliteExpA < g.spawn.eliteExpB, '엘리트 경험치 A<B');
  assert.ok(g.overtime.hpMulPerStep > 1 && g.overtime.speedMulPerStep > 1);
  assertInRange(g.overtime.spawnIntervalMulPerStep, 0.01, 0.99, 'overtime.spawnIntervalMulPerStep');
  assert.ok(g.overtime.minSpawnIntervalSec <= g.spawn.intervalEndSec);
});

/* ---------------- 특급 배달 (quickMode) ---------------- */

test('특급 배달 수치 — 확정값(300초·슬롯4·시작Lv3·경험치1.4·최종보스270초/HP0.32·보상0.6)', () => {
  const q = g.quickMode;
  assert.equal(q.id, 'express');
  assert.equal(q.name, '특급 배달');
  assert.equal(q.runDurationSec, 300);
  assert.equal(q.weaponSlots, 4);
  assert.equal(q.startingWeaponLevel, 3);
  assert.equal(q.expMultiplier, 1.4);
  assert.equal(q.finalBossSpawnSec, 270);
  assert.equal(q.finalBossHpMultiplier, 0.32);
  assert.equal(q.rewardMultiplier, 0.6);
  assert.deepEqual(q.spawn, {
    intervalStartSec: 0.45, intervalEndSec: 0.3, batchStart: 3, batchEnd: 5, hpScalePerMinute: 1.1,
  });
});

test('특급 배달 관계 — 정규보다 짧고, 최종 보스는 종료 전, 스폰 곡선 방향 정상', () => {
  const q = g.quickMode;
  assert.ok(q.runDurationSec < g.runDurationSec);
  assert.ok(q.weaponSlots >= 1 && q.weaponSlots <= g.weaponSlots);
  assert.ok(q.startingWeaponLevel >= 1 && q.startingWeaponLevel <= g.weaponMaxLevel);
  assert.ok(q.expMultiplier >= 1);
  assert.ok(q.finalBossSpawnSec > 0 && q.finalBossSpawnSec < q.runDurationSec);
  assertInRange(q.finalBossHpMultiplier, 0.01, 1, 'quickMode.finalBossHpMultiplier');
  assertInRange(q.rewardMultiplier, 0.01, 1, 'quickMode.rewardMultiplier');
  assert.ok(q.spawn.intervalEndSec <= q.spawn.intervalStartSec, '특급 스폰 간격 후반 단축/유지');
  assert.ok(q.spawn.batchEnd >= q.spawn.batchStart, '특급 스폰 배치 후반 증가/유지');
  assert.ok(Number.isInteger(q.spawn.batchStart) && Number.isInteger(q.spawn.batchEnd));
  // 공통 보스(210초)는 특급 최종 보스(270초)보다 먼저, 정규 최종 보스(780초)는 특급 런 밖
  const commonBossSecs = bosses.filter((b) => b.stageId === undefined).map((b) => b.spawnSec);
  assert.ok(Math.min(...commonBossSecs) < q.finalBossSpawnSec, '공통 보스가 특급 최종 보스보다 먼저');
  assert.ok(q.runDurationSec < 780, '정규 13:00 최종 보스 시각은 특급 런 밖');
});

/* ---------------- 무기 / 진화 / 합체 ---------------- */

test('무기 분류·중복 — id/이름 유일, 시작6=캐릭터 시작 무기, 합체24=합체 정의 출력', () => {
  assertUnique(weapons.map((w) => w.id), '무기 id');
  assertUnique(weapons.map((w) => w.name), '무기 이름');
  assertSetEqual(startWeapons.map((w) => w.id), characters.map((c) => c.startWeaponId),
    'startOnly 무기 = 캐릭터 시작 무기');
  assertSetEqual(fusionWeapons.map((w) => w.id), fusions.map((f) => f.weaponId),
    'fusionOnly 무기 = 합체 정의 weaponId');
  for (const w of weapons) {
    assertNonEmptyString(w.name, `무기 ${w.id}.name`);
    assertNonEmptyString(w.role, `무기 ${w.id}.role`);
    assert.ok(w.fusionOnly === undefined || w.fusionOnly === true,
      `무기 ${w.id}.fusionOnly는 생략 또는 true`);
    assert.ok(!(w.startOnly && w.fusionOnly), `무기 ${w.id}: 시작·합체 동시 불가`);
  }
  // 행동 축 33종이 전부 최소 1종씩 사용된다
  const behaviors = countBy(weapons, (w) => w.behavior);
  assert.equal(behaviors.size, 33, `behavior 종류 수 ${behaviors.size}`);
});

test('무기 수치 범위 — 피해/쿨타임 양수, 개수 정수, 둔화 쌍 정합, 선택 필드 양수', () => {
  for (const w of weapons) {
    assertFinitePositive(w.damage, `무기 ${w.id}.damage`);
    assertInRange(w.cooldownSec, 0.1, 30, `무기 ${w.id}.cooldownSec`);
    for (const k of ['projectileSpeed', 'radius', 'blastRadius', 'ttlSec', 'slowSec', 'knockback', 'range'] as const) {
      assert.ok(Number.isFinite(w[k]) && w[k] >= 0, `무기 ${w.id}.${k}: 0 이상 (현재 ${w[k]})`);
    }
    assert.ok(Number.isInteger(w.count) && w.count >= 1, `무기 ${w.id}.count: 1 이상 정수`);
    assert.ok(Number.isInteger(w.pierce) && w.pierce >= 0, `무기 ${w.id}.pierce: 0 이상 정수`);
    assert.ok(Number.isInteger(w.chain) && w.chain >= 0, `무기 ${w.id}.chain: 0 이상 정수`);
    assert.ok(w.chain + 2 <= g.tuning.maxChainTargets, `무기 ${w.id}.chain 연쇄 상한`);
    // 둔화는 배율·지속이 함께 있거나 함께 없어야 한다
    assert.equal(w.slowFactor === 0, w.slowSec === 0, `무기 ${w.id}: slowFactor/slowSec 쌍`);
    assertInRange(w.slowFactor, 0, 1, `무기 ${w.id}.slowFactor`);
    for (const k of ['hits', 'hitIntervalSec', 'zoneSec', 'pinSec', 'fanHalfAngleRad', 'passes'] as const) {
      if (w[k] !== undefined) assertFinitePositive(w[k], `무기 ${w.id}.${k}`);
    }
    if (w.fanHalfAngleRad !== undefined) assert.ok(w.fanHalfAngleRad <= Math.PI, `무기 ${w.id} 부채꼴 반각 <= π`);
    if (w.chainFalloff !== undefined) assertInRange(w.chainFalloff, 0.01, 1, `무기 ${w.id}.chainFalloff`);
  }
});

test('패시브·진화 — 비합체 무기 54종 전부 진화 1종, 패시브 12종 고르게 사용, 배율 범위', () => {
  assertUnique(passives.map((p) => p.id), '패시브 id');
  assertUnique(passives.map((p) => p.name), '패시브 이름');
  for (const p of passives) {
    assertNonEmptyString(p.desc, `패시브 ${p.id}.desc`);
    assertInRange(p.perLevel, 0.01, 1, `패시브 ${p.id}.perLevel`);
  }
  assertUnique(evolutions.map((e) => e.weaponId), '진화 weaponId');
  assertUnique(evolutions.map((e) => e.name), '진화 이름');
  assertSetEqual(evolutions.map((e) => e.weaponId),
    weapons.filter((w) => w.fusionOnly !== true).map((w) => w.id),
    '진화 대상 = 비합체 무기 전부');
  const passiveUse = countBy(evolutions, (e) => e.passiveId);
  assertSetEqual(passiveUse.keys(), passiveIds, '진화에 쓰이는 패시브 = 전체 패시브');
  for (const [pid, n] of passiveUse) assertInRange(n, 4, 5, `패시브 ${pid} 진화 사용 횟수`);
  for (const e of evolutions) {
    assert.ok(weaponById.has(e.weaponId), `진화 ${e.name}: 무기 참조`);
    assert.ok(passiveIds.has(e.passiveId), `진화 ${e.name}: 패시브 참조`);
    assertNonEmptyString(e.stampText, `진화 ${e.name}.stampText`);
    assert.ok(e.damageMul > 1, `진화 ${e.name}.damageMul > 1`);
    assertInRange(e.cooldownMul, 0.01, 0.99, `진화 ${e.name}.cooldownMul`);
    assert.ok(e.areaMul >= 1, `진화 ${e.name}.areaMul >= 1`);
    for (const k of ['countBonus', 'pierceBonus', 'chainBonus'] as const) {
      assert.ok(Number.isInteger(e[k]) && e[k] >= 0, `진화 ${e.name}.${k}: 0 이상 정수`);
    }
    const base = weaponById.get(e.weaponId)!;
    assert.ok(base.chain + 2 + e.chainBonus <= g.tuning.maxChainTargets,
      `진화 ${e.name}: 연쇄 상한`);
  }
});

test('합체 30종 — 일반 무기 54종 전부가 재료로 참여, 한 무기 최대 2개, 출력 behavior=재료A, 배율 범위', () => {
  assertUnique(fusions.map((f) => f.weaponId), '합체 weaponId');
  assertUnique(fusions.map((f) => f.name), '합체 이름');
  const materials = fusions.flatMap((f) => [f.weaponA, f.weaponB]);
  const participants = countBy(materials, (id) => id);
  assertSetEqual(participants.keys(), weapons.filter((w) => w.fusionOnly !== true).map((w) => w.id),
    '합체 재료 = 비합체 무기(시작6+일반48) 전부');
  for (const [id, n] of participants) {
    assert.ok(n >= 1 && n <= 2, `합체 재료 ${id}: 참여 ${n}개 (1~2개)`);
  }
  const pairs = fusions.map((f) => [f.weaponA, f.weaponB].sort().join('+'));
  assertUnique(pairs, '합체 무기 쌍');
  for (const f of fusions) {
    const out = weaponById.get(f.weaponId)!;
    const a = weaponById.get(f.weaponA)!;
    const b = weaponById.get(f.weaponB)!;
    assert.ok(out && a && b, `합체 ${f.name}: 무기 참조`);
    assert.equal(out.fusionOnly, true, `합체 ${f.name}: 출력은 fusionOnly`);
    assert.ok(a.fusionOnly !== true && b.fusionOnly !== true, `합체 ${f.name}: 재료는 일반 무기`);
    assert.notEqual(f.weaponA, f.weaponB, `합체 ${f.name}: 재료 서로 다름`);
    assert.equal(out.behavior, a.behavior, `합체 ${f.name}: 출력 behavior = 재료A`);
    assertNonEmptyString(f.stampText, `합체 ${f.name}.stampText`);
    assertNonEmptyString(f.desc, `합체 ${f.name}.desc`);
    assert.ok(f.damageMul > 1, `합체 ${f.name}.damageMul > 1`);
    assertInRange(f.cooldownMul, 0.01, 1, `합체 ${f.name}.cooldownMul`);
    assert.ok(f.areaMul >= 1, `합체 ${f.name}.areaMul >= 1`);
    for (const k of ['countBonus', 'pierceBonus', 'chainBonus'] as const) {
      assert.ok(Number.isInteger(f[k]) && f[k] >= 0, `합체 ${f.name}.${k}: 0 이상 정수`);
    }
    assert.ok(out.chain + 2 + f.chainBonus <= g.tuning.maxChainTargets, `합체 ${f.name}: 연쇄 상한`);
    if (f.orbitInterceptCooldownSec !== undefined) {
      assertFinitePositive(f.orbitInterceptCooldownSec, `합체 ${f.name}.orbitInterceptCooldownSec`);
    }
    if (f.summonRouteBonus !== undefined) assertInRange(f.summonRouteBonus, 0, 5, `합체 ${f.name}.summonRouteBonus`);
  }
});

/* ---------------- 캐릭터 / 스킬 / 선호 풀 ---------------- */

test('캐릭터 — id/이름/아트 유일, 시작 무기 참조, 해금 비용, 특성·고유 규칙 종류', () => {
  assertUnique(characters.map((c) => c.id), '캐릭터 id');
  assertUnique(characters.map((c) => c.name), '캐릭터 이름');
  assertUnique(characters.map((c) => c.artFrame), '캐릭터 artFrame');
  assertUnique(characters.map((c) => c.startWeaponId), '캐릭터 시작 무기');
  assertUnique(characters.map((c) => c.rule.kind), '캐릭터 고유 규칙 종류');
  assert.equal(characters.filter((c) => c.unlockCost === 0).length, 1, '기본 해금 캐릭터 1명');
  for (let i = 0; i < characters.length; i++) {
    const c = characters[i];
    assertNonEmptyString(c.era, `캐릭터 ${c.id}.era`);
    assertNonEmptyString(c.desc, `캐릭터 ${c.id}.desc`);
    assertNonEmptyString(c.passiveLabel, `캐릭터 ${c.id}.passiveLabel`);
    assertNonEmptyString(c.rule.name, `캐릭터 ${c.id}.rule.name`);
    assert.ok(weaponById.get(c.startWeaponId)?.startOnly, `캐릭터 ${c.id}: 시작 무기는 startOnly`);
    assert.ok(evoByWeapon.has(c.startWeaponId), `캐릭터 ${c.id}: 시작 무기 진화 존재`);
    assert.ok(Number.isInteger(c.unlockCost) && c.unlockCost >= 0, `캐릭터 ${c.id}.unlockCost`);
    if (i > 0) assert.ok(c.unlockCost >= characters[i - 1].unlockCost, '해금 비용 비감소 순서');
    const traitEntries = Object.entries(c.trait);
    assert.ok(traitEntries.length >= 1, `캐릭터 ${c.id}: 특성 1개 이상`);
    for (const [k, v] of traitEntries) {
      assert.ok(['attack', 'speed', 'haste', 'crit', 'armor', 'magnet', 'vitality'].includes(k),
        `캐릭터 ${c.id}.trait.${k}: 허용 키`);
      assert.ok(Number.isFinite(v) && v >= 0, `캐릭터 ${c.id}.trait.${k}: 0 이상`);
      if (k === 'haste') assert.ok(v < 1, `캐릭터 ${c.id}.trait.haste < 1`);
    }
  }
});

test('캐릭터 스킬 — 캐릭터당 normal+ultimate, id/kind 12종 유일, 궁극기 쿨타임 더 김, 아이콘 패턴', () => {
  assertSetEqual(Object.keys(g.characterSkills), characters.map((c) => c.id), '스킬 세트 키 = 캐릭터 id');
  const allSkills = characters.flatMap((c) => {
    const set = g.characterSkills[c.id];
    return [
      { char: c, slot: 'normal' as const, skill: set.normal },
      { char: c, slot: 'ultimate' as const, skill: set.ultimate },
    ];
  });
  assert.equal(allSkills.length, 12);
  assertUnique(allSkills.map((s) => s.skill.id), '캐릭터 스킬 id');
  assertUnique(allSkills.map((s) => s.skill.kind), '캐릭터 스킬 kind');
  assertUnique(allSkills.map((s) => s.skill.name), '캐릭터 스킬 이름');
  for (const c of characters) {
    const { normal, ultimate } = g.characterSkills[c.id];
    assert.ok(ultimate.cooldownSec > normal.cooldownSec, `${c.id}: 궁극기 쿨타임 > 일반 스킬`);
    assert.equal(normal.icon, c.startWeaponId, `${c.id} 일반 스킬 아이콘 = 시작 무기`);
    assert.equal(ultimate.icon, `evo:${c.startWeaponId}`, `${c.id} 궁극기 아이콘 = evo:시작 무기`);
  }
  for (const { skill } of allSkills) {
    assertNonEmptyString(skill.desc, `스킬 ${skill.id}.desc`);
    assertInRange(skill.cooldownSec, 0.1, 300, `스킬 ${skill.id}.cooldownSec`);
    if (skill.damage !== undefined) assertFinitePositive(skill.damage, `스킬 ${skill.id}.damage`);
    if (skill.slowFactor !== undefined) assertInRange(skill.slowFactor, 0.01, 0.99, `스킬 ${skill.id}.slowFactor`);
    if (skill.tickSec !== undefined && skill.durationSec !== undefined) {
      assert.ok(skill.tickSec <= skill.durationSec, `스킬 ${skill.id}: tickSec <= durationSec`);
    }
  }
});

test('선호 무기 풀(캐릭터별) — 26종·중복 없음·일반 무기만·같은 behavior 최대2·진화 패시브 10~12종', () => {
  const normalIds = new Set(normalWeapons.map((w) => w.id));
  for (const c of characters) {
    const pool = c.preferredWeaponIds;
    assert.equal(pool.length, 26, `${c.id} 선호 풀 크기`);
    assertUnique(pool, `${c.id} 선호 풀`);
    for (const id of pool) assert.ok(normalIds.has(id), `${c.id} 선호 풀 ${id}: 일반 무기`);
    const behaviorCounts = countBy(pool, (id) => weaponById.get(id)!.behavior);
    for (const [behavior, n] of behaviorCounts) {
      assert.ok(n <= 2, `${c.id} 선호 풀 behavior ${behavior} ${n}종 (최대 2)`);
    }
    const evoPassives = [c.startWeaponId, ...pool].map((id) => evoByWeapon.get(id)!.passiveId);
    const passiveCounts = countBy(evoPassives, (pid) => pid);
    assertInRange(passiveCounts.size, 10, 12, `${c.id} 진화 패시브 종류 수`);
    for (const [pid, n] of passiveCounts) assert.ok(n <= 6, `${c.id} 패시브 ${pid} ${n}종 (최대 6)`);
    const coveredFusions = fusions.filter(
      (f) => pool.includes(f.weaponA) && pool.includes(f.weaponB),
    ).length;
    assert.ok(coveredFusions >= 8, `${c.id}: 합체 쌍 동시 선호 ${coveredFusions}종 (최소 8)`);
  }
});

test('선호 무기 풀(교차) — 일반 무기별 등장 3~4명(36종×3+12종×4), 공통 합체는 동시 선호 2명 이상 · 시작 무기 합체는 그 캐릭터 1명', () => {
  const coverage = countBy(characters.flatMap((c) => c.preferredWeaponIds), (id) => id);
  assertSetEqual(coverage.keys(), normalWeapons.map((w) => w.id), '선호 풀 등장 무기 = 일반 무기 전부');
  const distribution = countBy([...coverage.values()], (n) => String(n));
  assert.equal(distribution.get('3'), 36, '3명 풀에 등장하는 무기 수');
  assert.equal(distribution.get('4'), 12, '4명 풀에 등장하는 무기 수');
  assert.equal(distribution.size, 2, '등장 횟수는 3 또는 4뿐');
  const startIds = new Set(startWeapons.map((w) => w.id));
  for (const f of fusions) {
    const involvesStart = startIds.has(f.weaponA) || startIds.has(f.weaponB);
    const n = characters.filter((c) => {
      const hasA = c.preferredWeaponIds.includes(f.weaponA) || c.startWeaponId === f.weaponA;
      const hasB = c.preferredWeaponIds.includes(f.weaponB) || c.startWeaponId === f.weaponB;
      return hasA && hasB;
    }).length;
    const min = involvesStart ? 1 : 2;
    assert.ok(n >= min, `합체 ${f.name}: 재료를 실제로 손에 넣을 수 있는 캐릭터 ${n}명 (최소 ${min})`);
  }
});

/* ---------------- 적 / 스테이지 / 보스 ---------------- */

test('일반 적 — id/이름/아트 유일, 수치 범위, 해금 시각 런 안, 원거리 쌍 정합', () => {
  assertUnique(enemies.map((e) => e.id), '적 id');
  assertUnique(enemies.map((e) => e.name), '적 이름');
  assertUnique(enemies.map((e) => e.artFrame), '적 artFrame');
  for (const e of enemies) {
    assertFinitePositive(e.hp, `적 ${e.id}.hp`);
    assertFinitePositive(e.speed, `적 ${e.id}.speed`);
    assertFinitePositive(e.damage, `적 ${e.id}.damage`);
    assert.ok(Number.isInteger(e.exp) && e.exp >= 1, `적 ${e.id}.exp: 1 이상 정수`);
    assertFinitePositive(e.radius, `적 ${e.id}.radius`);
    assertInRange(e.unlockSec, 0, g.runDurationSec - 1, `적 ${e.id}.unlockSec`);
    assertFinitePositive(e.spawnWeight, `적 ${e.id}.spawnWeight`);
    assert.equal(e.rangedRange === 0, e.rangedCooldownSec === 0, `적 ${e.id}: 원거리 사거리/쿨타임 쌍`);
    assert.ok(e.rangedRange >= 0 && e.rangedCooldownSec >= 0, `적 ${e.id}: 원거리 수치 0 이상`);
  }
  assertUnique(g.eliteArtFrames, '엘리트 artFrame');
});

test('스테이지 — 5종 해금 체인, 적 배치 10/4/4/4/4 완전 분리, 이벤트·환경 기믹 참조', () => {
  assert.deepEqual([...STAGE_IDS], ['hq', 'hanyang', 'west', 'harbor', 'orbit']);
  assertUnique(STAGES.map((s) => s.id), '스테이지 id');
  STAGES.forEach((stage, i) => {
    assertNonEmptyString(stage.name, `스테이지 ${stage.id}.name`);
    assert.equal(stage.spawnWeightMul.length, enemies.length, `${stage.id} spawnWeightMul 길이`);
    assert.ok(stage.bgmRootHz > 0 && stage.bgmScale.every((v) => v > 0), `${stage.id} BGM 수치`);
    assert.ok(stage.enemySpeedMul > 0 && stage.enemyHpMul > 0
      && stage.spawnIntervalMul > 0 && stage.eliteFirstMul > 0, `${stage.id} 배율 양수`);
    if (i === 0) {
      assert.equal(stage.unlockAfterStageId, null, '첫 스테이지는 기본 개방');
    } else {
      assert.equal(stage.unlockAfterStageId, STAGES[i - 1].id, `${stage.id} 해금 선행 스테이지`);
      assertInRange(stage.unlockReachSec, 1, g.runDurationSec, `${stage.id}.unlockReachSec`);
    }
  });
  const ownersPerStage = STAGES.map(
    (s) => s.spawnWeightMul.filter((v) => v > 0).length,
  );
  assert.deepEqual(ownersPerStage, [10, 4, 4, 4, 4], '스테이지별 전용 적 수');
  enemies.forEach((e, i) => {
    const owners = STAGES.filter((s) => s.spawnWeightMul[i] > 0);
    assert.equal(owners.length, 1, `적 ${e.id}: 정확히 한 스테이지에 배치`);
  });
  for (const stage of STAGES) {
    const opener = enemies.some((e, i) => e.unlockSec === 0 && stage.spawnWeightMul[i] > 0);
    assert.ok(opener, `${stage.id}: 시작부터 등장하는 적 존재`);
    const events = g.stageEvents[stage.id];
    assert.ok(events.length >= 1, `${stage.id}: 스폰 이벤트 존재`);
    let prevAt = -1;
    for (const ev of events) {
      assertInRange(ev.atSec, 1, g.runDurationSec - 1, `${stage.id} 이벤트 atSec`);
      assert.ok(ev.atSec > prevAt, `${stage.id} 이벤트 시간 오름차순`);
      prevAt = ev.atSec;
      assert.ok(Number.isInteger(ev.kind) && ev.kind >= 0 && ev.kind < enemies.length,
        `${stage.id} 이벤트 kind 인덱스`);
      assert.ok(stage.spawnWeightMul[ev.kind] > 0,
        `${stage.id} 이벤트 적 ${enemies[ev.kind].id}는 이 스테이지 소속`);
      assert.ok(Number.isInteger(ev.count) && ev.count >= 1, `${stage.id} 이벤트 count`);
      assertNonEmptyString(ev.label, `${stage.id} 이벤트 label`);
      if (ev.speedMul !== undefined) assertFinitePositive(ev.speedMul, `${stage.id} 이벤트 speedMul`);
    }
    const env = g.stageEnv[stage.id];
    assertNonEmptyString(env.name, `${stage.id} 환경 기믹 이름`);
    assertNonEmptyString(env.banner, `${stage.id} 환경 기믹 배너`);
    assert.ok(env.firstAtSec > 0 && env.firstAtSec < g.runDurationSec, `${stage.id} 환경 기믹 첫 발동`);
    assert.ok(env.durationSec > 0 && env.durationSec < env.periodSec, `${stage.id} 환경 기믹 지속<주기`);
  }
  assertSetEqual(Object.keys(g.stageEvents), STAGE_IDS, 'stageEvents 키 = 스테이지 id');
  assertSetEqual(Object.keys(g.stageEnv), STAGE_IDS, 'stageEnv 키 = 스테이지 id');
});

test('보스 구성 — 공통3 + 스테이지별 13:00 최종 보스 각 1종, 등장 순서·수치 범위', () => {
  assertUnique(bosses.map((b) => b.id), '보스 id');
  assertUnique(bosses.map((b) => b.name), '보스 이름');
  assertUnique(bosses.map((b) => b.artFrame), '보스 artFrame');
  const common = bosses.filter((b) => b.stageId === undefined);
  const finals = bosses.filter((b) => b.stageId !== undefined);
  assert.equal(common.length, 3, '공통 보스 수');
  assert.equal(finals.length, 5, '스테이지 최종 보스 수');
  assertSetEqual(finals.map((b) => b.stageId as string), STAGE_IDS, '최종 보스 스테이지 커버리지');
  for (const b of common) assert.ok(b.spawnSec < 780, `공통 보스 ${b.id}는 13:00 전 등장`);
  for (const b of finals) assert.equal(b.spawnSec, 780, `최종 보스 ${b.id}는 13:00 등장`);
  for (let i = 1; i < bosses.length; i++) {
    assert.ok(bosses[i].spawnSec >= bosses[i - 1].spawnSec, '보스 배열 등장 순서 비감소');
  }
  for (const b of bosses) {
    assertFinitePositive(b.hp, `보스 ${b.id}.hp`);
    assertFinitePositive(b.speed, `보스 ${b.id}.speed`);
    assertFinitePositive(b.damage, `보스 ${b.id}.damage`);
    assertFinitePositive(b.radius, `보스 ${b.id}.radius`);
    assert.ok(Number.isInteger(b.exp) && b.exp >= 1, `보스 ${b.id}.exp`);
    assertFinitePositive(b.patternIntervalSec, `보스 ${b.id}.patternIntervalSec`);
    assert.ok(b.pattern.length >= 1, `보스 ${b.id}: 패턴 1개 이상`);
    assertUnique(b.pattern, `보스 ${b.id} 패턴`);
  }
});

test('보스 패턴 수치 — 패턴이 요구하는 수치는 양수, 없는 패턴 전용 수치는 0', () => {
  for (const b of bosses) {
    const has = (p: string): boolean => (b.pattern as string[]).includes(p);
    if (has('dash')) {
      assertFinitePositive(b.dashSpeed, `보스 ${b.id}.dashSpeed`);
      assertFinitePositive(b.dashSec, `보스 ${b.id}.dashSec`);
      assertFinitePositive(b.telegraphSec, `보스 ${b.id}.telegraphSec`);
    } else {
      assert.equal(b.dashSpeed, 0, `보스 ${b.id}: dash 없으면 dashSpeed 0`);
      assert.equal(b.dashSec, 0, `보스 ${b.id}: dash 없으면 dashSec 0`);
    }
    if (has('postmark')) {
      assertFinitePositive(b.aoeRadius, `보스 ${b.id}.aoeRadius`);
      assertFinitePositive(b.aoeDamage, `보스 ${b.id}.aoeDamage`);
      assertFinitePositive(b.postmarkTelegraphSec, `보스 ${b.id}.postmarkTelegraphSec`);
    } else {
      assert.equal(b.aoeRadius, 0, `보스 ${b.id}: postmark 없으면 aoeRadius 0`);
      assert.equal(b.aoeDamage, 0, `보스 ${b.id}: postmark 없으면 aoeDamage 0`);
      assert.equal(b.postmarkTelegraphSec, 0, `보스 ${b.id}: postmark 없으면 예고 0`);
    }
    if (has('parcelRain') || has('radial') || has('aimedFan')) {
      assert.ok(Number.isInteger(b.projectileCount) && b.projectileCount >= 1,
        `보스 ${b.id}.projectileCount`);
      assertFinitePositive(b.projectileSpeed, `보스 ${b.id}.projectileSpeed`);
      assertFinitePositive(b.projectileDamage, `보스 ${b.id}.projectileDamage`);
    }
    if (has('summon')) {
      assert.ok(Number.isInteger(b.summonCount) && b.summonCount >= 1, `보스 ${b.id}.summonCount`);
    } else {
      assert.equal(b.summonCount, 0, `보스 ${b.id}: summon 없으면 summonCount 0`);
    }
  }
});

/* ---------------- 메타 / 스킬 트리 ---------------- */

test('메타 강화·스킬 트리 — 42노드 분할, 전설6 분리, 비용 양의 정수 비감소', () => {
  const upgrades = g.meta.upgrades;
  assertUnique(upgrades.map((u) => u.id), '메타 강화 id');
  assertUnique(upgrades.map((u) => u.name), '메타 강화 이름');
  for (const u of upgrades) {
    assertNonEmptyString(u.desc, `메타 ${u.id}.desc`);
    assertInRange(u.perLevel, 0.001, 1, `메타 ${u.id}.perLevel`);
    assertInRange(u.costs.length, 3, 5, `메타 ${u.id} 최대 단계`);
    u.costs.forEach((cost, i) => {
      assert.ok(Number.isInteger(cost) && cost > 0, `메타 ${u.id}.costs[${i}]: 양의 정수`);
      if (i > 0) assert.ok(cost >= u.costs[i - 1], `메타 ${u.id} 비용 비감소`);
    });
  }
  assert.equal(SKILL_TREE.length, 6, '스킬 트리 계열 수');
  const treeNodes = SKILL_TREE.flatMap((branch) => [
    ...branch.trunk, ...branch.armA, ...branch.armB,
  ]);
  assert.equal(treeNodes.length, 42, '스킬 트리 일반 노드 수');
  assertUnique(treeNodes, '스킬 트리 노드');
  assertSetEqual(treeNodes, upgrades.map((u) => u.id), '스킬 트리 노드 = 메타 강화 id');
  const legendIds = SKILL_TREE.map((branch) => branch.legend.id);
  assertUnique(legendIds, '전설 노드 id');
  for (const id of legendIds) {
    assert.ok(!upgrades.some((u) => u.id === id), `전설 ${id}는 일반 강화와 분리`);
  }
  assertFinitePositive(g.meta.clearStamps, 'meta.clearStamps');
  assert.ok(Number.isInteger(g.meta.bossChestCount) && g.meta.bossChestCount >= 1);
});

/* ---------------- validateEngineConfig: 변조 거부 ---------------- */

const invalidCases: Array<[string, (draft: AnyObj) => void]> = [
  ['루트가 객체가 아님', (d) => { d.game = null; }],
  ['quickMode 누락', (d) => { delete d.game.quickMode; }],
  ['무기 id 중복', (d) => { d.game.weapons[1].id = d.game.weapons[0].id; }],
  ['무기 damage 0', (d) => { d.game.weapons[0].damage = 0; }],
  ['무기 behavior 오타', (d) => { d.game.weapons[0].behavior = 'laser'; }],
  ['진화 무기 참조 깨짐', (d) => { d.game.evolutions[0].weaponId = 'no_such_weapon'; }],
  ['진화 패시브 참조 깨짐', (d) => { d.game.evolutions[0].passiveId = 'no_such_passive'; }],
  ['합체 재료 재사용', (d) => { d.game.fusions[1].weaponA = d.game.fusions[0].weaponA; }],
  ['캐릭터 시작 무기 참조 깨짐', (d) => { d.game.characters[0].startWeaponId = 'no_such_weapon'; }],
  ['캐릭터 스킬 세트 누락', (d) => { delete d.game.characterSkills[d.game.characters[0].id]; }],
  ['선호 풀 중복', (d) => {
    const pool = d.game.characters[0].preferredWeaponIds;
    pool[1] = pool[0];
  }],
  ['선호 풀에 시작 무기 포함', (d) => {
    d.game.characters[0].preferredWeaponIds[0] = d.game.characters[0].startWeaponId;
  }],
  ['선호 풀 크기 부족', (d) => { d.game.characters[0].preferredWeaponIds.pop(); }],
  ['최종 보스 스테이지 중복(다른 스테이지 누락)', (d) => {
    const finals = d.game.bosses.filter((b: AnyObj) => b.stageId !== undefined);
    finals[1].stageId = finals[0].stageId;
  }],
  ['스테이지 이벤트 kind 범위 밖', (d) => { d.game.stageEvents.hq[0].kind = 999; }],
  ['특급 시간이 정규 이상', (d) => { d.game.quickMode.runDurationSec = d.game.runDurationSec; }],
  ['특급 최종 보스가 종료 이후', (d) => {
    d.game.quickMode.finalBossSpawnSec = d.game.quickMode.runDurationSec;
  }],
  ['메타 강화 id 중복', (d) => { d.game.meta.upgrades[1].id = d.game.meta.upgrades[0].id; }],
  ['풀 크기 비정수', (d) => { d.pools.enemies = 400.5; }],
  ['튜닝 수치 NaN', (d) => { d.game.tuning.healAmount = Number.NaN; }],
];

for (const [label, mutate] of invalidCases) {
  test(`validateEngineConfig 거부 — ${label}`, () => {
    const draft = structuredClone(raw);
    mutate(draft);
    assert.throws(() => validateEngineConfig(draft), /\[engine\.json\]/, label);
  });
}

/* ---------------- 에셋 아틀라스 (격자형) ---------------- */

interface GridAtlas {
  image: string;
  cell: number;
  cols: number;
  rows: number;
  frames: Record<string, { col: number; row: number }>;
}

const gridAtlases: Array<[string, GridAtlas, number]> = [
  ['skill-icons', skillIconsJson as unknown as GridAtlas, 88],
  ['meta-icons', metaIconsJson as unknown as GridAtlas, 48],
  ['field-sprites', fieldSpritesJson as unknown as GridAtlas, 3],
  ['exp-stamps', expStampsJson as unknown as GridAtlas, 8],
];

for (const [name, atlas, expectedFrames] of gridAtlases) {
  test(`에셋 ${name}.json — 격자/셀 중복·경계/PNG 크기 정합`, () => {
    assert.equal(atlas.image, `${name}.png`);
    assert.ok(Number.isInteger(atlas.cell) && atlas.cell > 0, `${name}.cell`);
    assert.ok(Number.isInteger(atlas.cols) && atlas.cols > 0, `${name}.cols`);
    assert.ok(Number.isInteger(atlas.rows) && atlas.rows > 0, `${name}.rows`);
    const frameEntries = Object.entries(atlas.frames);
    assert.equal(frameEntries.length, expectedFrames, `${name} 프레임 수`);
    assert.ok(frameEntries.length <= atlas.cols * atlas.rows, `${name}: 프레임 수 <= 셀 수`);
    assertUnique(frameEntries.map(([, f]) => `${f.col},${f.row}`), `${name} 셀 좌표`);
    for (const [frameName, f] of frameEntries) {
      assertNonEmptyString(frameName, `${name} 프레임 이름`);
      assert.ok(Number.isInteger(f.col) && f.col >= 0 && f.col < atlas.cols,
        `${name}.${frameName}.col 경계`);
      assert.ok(Number.isInteger(f.row) && f.row >= 0 && f.row < atlas.rows,
        `${name}.${frameName}.row 경계`);
    }
    assert.deepEqual(pngSize(atlas.image), [atlas.cell * atlas.cols, atlas.cell * atlas.rows],
      `${name}.png 크기 = cell×cols/rows`);
  });
}

/* ---------------- 에셋 atlas-v2 (캐릭터/적/보스 아트) ---------------- */

interface AtlasV2Frame { x: number; y: number; w: number; h: number; cell: number[] }
const atlasV2 = atlasV2Json as unknown as {
  image: string; size: number[]; frames: Record<string, AtlasV2Frame>;
};

test('에셋 atlas-v2.json — 2048×3072·96프레임·256셀 정렬/경계/trim 내부/PNG 크기', () => {
  assert.equal(atlasV2.image, 'atlas-v2.png');
  assert.deepEqual(atlasV2.size, [2048, 3072]);
  assert.deepEqual(pngSize(atlasV2.image), atlasV2.size, 'atlas-v2.png 크기 = json size');
  const entries = Object.entries(atlasV2.frames);
  assert.equal(entries.length, 96, 'atlas-v2 프레임 수');
  assertUnique(entries.map(([, f]) => f.cell.join(',')), 'atlas-v2 셀 좌표');
  for (const [name, f] of entries) {
    assert.equal(f.cell.length, 4, `${name}.cell 길이`);
    assert.deepEqual([f.cell[2], f.cell[3]], [256, 256], `${name} 셀 크기`);
    assert.equal(f.cell[0] % 256, 0, `${name} 셀 x 정렬`);
    assert.equal(f.cell[1] % 256, 0, `${name} 셀 y 정렬`);
    assert.ok(f.cell[0] >= 0 && f.cell[0] + 256 <= atlasV2.size[0], `${name} 셀 x 경계`);
    assert.ok(f.cell[1] >= 0 && f.cell[1] + 256 <= atlasV2.size[1], `${name} 셀 y 경계`);
    assert.ok(f.w > 0 && f.h > 0, `${name} trim 크기 양수`);
    assert.ok(f.x >= f.cell[0] && f.x + f.w <= f.cell[0] + 256, `${name} trim x 셀 내부`);
    assert.ok(f.y >= f.cell[1] && f.y + f.h <= f.cell[1] + 256, `${name} trim y 셀 내부`);
  }
});

test('atlas-v2 참조 — 캐릭터6+적26+엘리트2+보스8 기본 포즈 존재, 이동 포즈·캐릭터 4포즈까지 고아 프레임 없음', () => {
  const frameNames = new Set(Object.keys(atlasV2.frames));
  const idleRefs = [
    ...characters.map((c) => c.artFrame),
    ...enemies.map((e) => e.artFrame),
    ...g.eliteArtFrames,
    ...bosses.map((b) => b.artFrame),
  ];
  assert.equal(idleRefs.length, 42, '기본 포즈 참조 수');
  assertUnique(idleRefs, '기본 포즈 artFrame');
  for (const ref of idleRefs) assert.ok(frameNames.has(ref), `atlas-v2 프레임 존재: ${ref}`);

  // 적·엘리트·보스는 기본 + '-move' 2포즈 (ArtAtlas OBJECT_FRAMES 규칙)
  const accounted = new Set(idleRefs);
  for (const ref of [...enemies.map((e) => e.artFrame), ...g.eliteArtFrames, ...bosses.map((b) => b.artFrame)]) {
    assert.ok(frameNames.has(`${ref}-move`), `이동 포즈 존재: ${ref}-move`);
    accounted.add(`${ref}-move`);
  }
  // 캐릭터는 4포즈 — 아트 접두사는 캐릭터 id와 다를 수 있다(jesse→jessie, reco→reko, minjun pose1은 -unified)
  const charArtPrefix: Record<string, string> = {
    minjun: 'minjun', hangyeol: 'hangyeol', jesse: 'jessie',
    elizabeth: 'elizabeth', reco: 'reko', nova: 'nova',
  };
  for (const c of characters) {
    const prefix = charArtPrefix[c.id];
    assert.ok(prefix, `캐릭터 ${c.id} 아트 접두사 매핑`);
    for (const pose of [2, 3, 4]) {
      const name = `${prefix}-pose${pose}`;
      assert.ok(frameNames.has(name), `캐릭터 포즈 존재: ${name}`);
      accounted.add(name);
    }
  }
  assertSetEqual(accounted, frameNames, 'atlas-v2 프레임 전부 참조됨(고아 없음)');
});

/* ---------------- 에셋 아이콘 참조 ---------------- */

test('skill-icons 참조 — 비합체 무기/패시브 직접 프레임, 진화·합체·규칙·스킬 아이콘 해석 가능, 고아 없음', () => {
  const frames = (skillIconsJson as unknown as GridAtlas).frames;
  const has = (id: string): boolean => Object.prototype.hasOwnProperty.call(frames, id);
  // SkillIcons.ts 해석 규칙: 직접 프레임, evo:<id>는 전용 프레임 없으면 기본 프레임 폴백,
  // fuse:<a>+<b>는 두 재료 프레임 합성.
  const resolvable = (iconId: string): boolean => {
    if (has(iconId)) return true;
    if (iconId.startsWith('evo:')) return has(iconId.slice(4));
    if (iconId.startsWith('fuse:')) {
      const [a, b] = iconId.slice(5).split('+');
      return Boolean(a && b && has(a) && has(b));
    }
    return false;
  };

  for (const w of weapons.filter((x) => x.fusionOnly !== true)) {
    assert.ok(has(w.id), `무기 아이콘 직접 프레임: ${w.id}`);
  }
  for (const p of passives) assert.ok(has(p.id), `패시브 아이콘 직접 프레임: ${p.id}`);
  for (const e of evolutions) assert.ok(resolvable(`evo:${e.weaponId}`), `진화 아이콘 해석: ${e.weaponId}`);
  const dedicatedEvoIcons = evolutions.filter((e) => has(`evo:${e.weaponId}`)).length;
  assert.equal(dedicatedEvoIcons, 15, '전용 진화 아이콘 수(나머지는 기본 프레임+오버레이 폴백)');
  for (const f of fusions) {
    assert.ok(resolvable(`fuse:${f.weaponA}+${f.weaponB}`), `합체 아이콘 해석: ${f.name}`);
    assert.ok(!has(f.weaponId), `합체 무기 ${f.weaponId}는 전용 프레임 없이 합성 표시`);
  }
  assert.ok(has('heal'), '회복 카드 아이콘');
  for (const c of characters) {
    assert.ok(has(`rule_${c.id}`), `캐릭터 규칙 아이콘: rule_${c.id}`);
    const set = g.characterSkills[c.id];
    assert.ok(resolvable(set.normal.icon), `${c.id} 일반 스킬 아이콘 해석`);
    assert.ok(resolvable(set.ultimate.icon), `${c.id} 궁극기 아이콘 해석`);
  }
  const expectedFrames = new Set<string>([
    ...weapons.filter((w) => w.fusionOnly !== true).map((w) => w.id),
    ...passives.map((p) => p.id),
    ...evolutions.filter((e) => has(`evo:${e.weaponId}`)).map((e) => `evo:${e.weaponId}`),
    'heal',
    ...characters.map((c) => `rule_${c.id}`),
  ]);
  assertSetEqual(Object.keys(frames), expectedFrames, 'skill-icons 프레임 전부 참조됨(고아 없음)');
});

test('meta-icons/field-sprites/exp-stamps 참조 — 메타42+전설6, 필드 3종, 경험치 우표 8종 정확히 일치', () => {
  const metaFrames = (metaIconsJson as unknown as GridAtlas).frames;
  assertSetEqual(Object.keys(metaFrames), [
    ...g.meta.upgrades.map((u) => u.id),
    ...SKILL_TREE.map((branch) => branch.legend.id),
  ], 'meta-icons 프레임 = 메타 강화 + 전설 노드');

  const fieldFrames = (fieldSpritesJson as unknown as GridAtlas).frames;
  // FieldSprites.ts FieldSpriteId 3종 — 모두 실제 무기 id와 같다
  assertSetEqual(Object.keys(fieldFrames),
    ['mailbox_key', 'registered_mine', 'apprentice_postman'], 'field-sprites 프레임');
  for (const id of Object.keys(fieldFrames)) {
    assert.ok(weaponById.has(id), `필드 스프라이트 ${id}는 무기 id`);
  }

  const expFrames = (expStampsJson as unknown as GridAtlas).frames;
  // ExpStampIcons.ts EXP_STAMP_IDS 8종
  assertSetEqual(Object.keys(expFrames),
    ['letter', 'photo', 'ink', 'registered', 'express', 'returnking', 'librarian', 'flyer'],
    'exp-stamps 프레임');
});
