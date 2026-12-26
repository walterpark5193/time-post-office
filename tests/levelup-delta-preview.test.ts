/**
 * tests/levelup-delta-preview.test.ts — 레벨업 카드 전→후 수치 미리보기 회귀 검사 (2026-12-27).
 *
 * ① 무기 실수치 — engine.json growthDamage·growthCooldown 으로 레벨별 값 계산 (fireWeapon 의 `w.damage * growthDamage[lv-1]` 과 같은 식).
 * ② 무기 카드 sub — 새 무기(lv 0)는 1레벨 기본값, 보유 무기 강화(lv → lv+1)는 `피해 A → B · 재사용 C초 → D초`.
 *    · 반올림 규칙: 소수 둘째 자리 반올림 후 뒤 0 생략 (피해는 곱이 소수 둘째 자리 안에 떨어져 오차 0).
 *    · 성장 배율이 1인 구간만 전 = 후 (예: 2→3레벨 재사용) — 반올림 때문에 다른 값이 같아 보이는 경우 0.
 * ③ 보조 장비 카드 sub — desc 의 레벨당 수치(+10% · -6% · +1 · +0.3/s)를 `레벨 × 값` 총합으로: `+20% → +30%`.
 *    · 새 보조 장비(lv 0)는 desc 그대로, desc 첫 수치가 perLevel 과 맞지 않으면 일반화하지 않는다.
 * ④ 연결 — GameScene.levelUpPool 이 헬퍼를 쓰고, uiHelpers 가 화살표 뒤 수치도 .stat-hl 로 강조한다.
 *
 * 실행 (저장소 루트): npm run test:levelup-delta
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  roundStat, weaponStatsAtLevel, weaponChoiceSub, passiveChoiceSub,
  type WeaponStatSource,
} from '../src/game/levelUpPreview';

const root = process.cwd();
const read = (rel: string): string => fs.readFileSync(path.join(root, rel), 'utf8');
const engine = JSON.parse(read('src/config/engine.json')) as {
  game: {
    weaponMaxLevel: number; passiveMaxLevel: number;
    growthDamage: number[]; growthCooldown: number[];
    weapons: Array<WeaponStatSource & { id: string; name: string; role: string; fusionOnly?: boolean }>;
    passives: Array<{ id: string; name: string; desc: string; perLevel: number }>;
  };
};
const G = engine.game;
type Passive = (typeof G.passives)[number];
const game = read('src/game/GameScene.ts');
const ui = read('src/utils/uiHelpers.ts');
const NUM = '(\\d+(?:\\.\\d+)?)';
const WEAPON_UPGRADE_RE = new RegExp('^.+ · 피해 ' + NUM + ' → ' + NUM + ' · 재사용 ' + NUM + '초 → ' + NUM + '초$');

function stripComments(s: string): string {
  return s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
}
function methodBody(src: string, signature: string): string {
  const from = src.indexOf(signature);
  assert.ok(from >= 0, `메서드를 찾지 못했다: ${signature}`);
  const to = src.indexOf('\n  }\n', from);
  assert.ok(to > from, `메서드 끝을 찾지 못했다: ${signature}`);
  return src.slice(from, to);
}

/* ① 무기 실수치 */
test('weaponStatsAtLevel — 모든 무기 × 1~8레벨이 growthDamage·growthCooldown 식과 소수 둘째 자리 반올림으로 일치', () => {
  assert.equal(G.growthDamage.length, G.weaponMaxLevel);
  assert.equal(G.growthCooldown.length, G.weaponMaxLevel);
  assert.equal(G.weapons.length, 84);
  for (const w of G.weapons) {
    for (let lv = 1; lv <= G.weaponMaxLevel; lv++) {
      const got = weaponStatsAtLevel(w, G.growthDamage, G.growthCooldown, lv);
      const rawDmg = w.damage * G.growthDamage[lv - 1];
      const rawCd = w.cooldownSec * G.growthCooldown[lv - 1];
      assert.equal(got.damage, Math.round(rawDmg * 100) / 100, `${w.id} lv${lv} 피해`);
      assert.equal(got.cooldownSec, Math.round(rawCd * 100) / 100, `${w.id} lv${lv} 재사용`);
      assert.ok(Math.abs(got.damage - rawDmg) <= 1e-9, `${w.id} lv${lv} 피해 오차(피해는 반올림 0)`);
      assert.ok(Math.abs(got.cooldownSec - rawCd) <= 0.005 + 1e-9, `${w.id} lv${lv} 재사용 오차 ±0.005초`);
      assert.ok(got.damage > 0 && got.cooldownSec > 0);
    }
  }
  // 레벨 1은 기본값 그대로
  for (const w of G.weapons) {
    const lv1 = weaponStatsAtLevel(w, G.growthDamage, G.growthCooldown, 1);
    assert.equal(lv1.damage, w.damage);
    assert.equal(lv1.cooldownSec, w.cooldownSec);
  }
});

test('roundStat — 소수 둘째 자리 반올림, 부동소수점 잔차 제거 (16.099999999999998 → 16.1 · 1.472 → 1.47 · 0.828 → 0.83)', () => {
  assert.equal(roundStat(24 * 1.75), 42);
  assert.equal(roundStat(14 * 1.15), 16.1);
  assert.equal(roundStat(7 * 1.15), 8.05);
  assert.equal(roundStat(1.6 * 0.92), 1.47);
  assert.equal(roundStat(0.9 * 0.92), 0.83);
  assert.equal(roundStat(1.5 * 0.92), 1.38);
  assert.equal(roundStat(1.6 * 0.82), 1.31);
  assert.equal(roundStat(1.6 * 0.72), 1.15);
  assert.equal(String(roundStat(0.65 * 0.92)), '0.6'); // 0.598 → 0.6 (뒤 0 생략)
  assert.equal(String(roundStat(2 * 1)), '2');
  // 초과 인덱스는 마지막 배율로 고정 (레벨 9 이상을 넣어도 NaN·undefined 없음)
  assert.deepEqual(weaponStatsAtLevel({ damage: 10, cooldownSec: 1 }, G.growthDamage, G.growthCooldown, 99),
    { damage: 20, cooldownSec: 0.72 });
});

/* ② 무기 카드 sub */
test('weaponChoiceSub — 새 무기(lv 0)는 1레벨 기본값 그대로 · (1레벨 기준)·화살표 없음', () => {
  for (const w of G.weapons) {
    const sub = weaponChoiceSub(w.role, w, G.growthDamage, G.growthCooldown, 0);
    assert.equal(sub, `${w.role} · 피해 ${w.damage} · 재사용 ${w.cooldownSec}초`);
    assert.ok(!sub.includes('→') && !sub.includes('(1레벨 기준)'));
  }
});

test('weaponChoiceSub — 보유 무기 강화(lv → lv+1)는 현재 → 다음 레벨 실수치 · 모든 비합체 무기 × 1~7레벨', () => {
  const normal = G.weapons.filter((w) => w.fusionOnly !== true);
  assert.ok(normal.length > 0);
  for (const w of normal) {
    for (let lv = 1; lv < G.weaponMaxLevel; lv++) {
      const sub = weaponChoiceSub(w.role, w, G.growthDamage, G.growthCooldown, lv);
      const m = WEAPON_UPGRADE_RE.exec(sub);
      assert.ok(m, `${w.id} lv${lv} 문구 형식: ${sub}`);
      const cur = weaponStatsAtLevel(w, G.growthDamage, G.growthCooldown, lv);
      const next = weaponStatsAtLevel(w, G.growthDamage, G.growthCooldown, lv + 1);
      assert.equal(Number(m![1]), cur.damage, `${w.id} lv${lv} 현재 피해`);
      assert.equal(Number(m![2]), next.damage, `${w.id} lv${lv} 다음 피해`);
      assert.equal(Number(m![3]), cur.cooldownSec, `${w.id} lv${lv} 현재 재사용`);
      assert.equal(Number(m![4]), next.cooldownSec, `${w.id} lv${lv} 다음 재사용`);
      // 전 = 후 로 보이는 경우는 실제 배율이 1인 구간뿐 (반올림 때문에 변화가 가려지는 경우 0)
      assert.equal(cur.damage === next.damage, G.growthDamage[lv - 1] === G.growthDamage[lv], `${w.id} lv${lv} 피해 동일 여부`);
      assert.equal(cur.cooldownSec === next.cooldownSec, G.growthCooldown[lv - 1] === G.growthCooldown[lv],
        `${w.id} lv${lv} 재사용 동일 여부`);
      // 피해는 반올림 오차 없이 실제 전투 피해 식과 같다
      assert.equal(Number(m![2]), Math.round(w.damage * G.growthDamage[lv] * 100) / 100);
    }
  }
});

test('weaponChoiceSub — 예시: 우표 폭탄 7→8레벨 · 가상 무기(피해 14 · 재사용 1.5초) 1→2레벨', () => {
  const bomb = G.weapons.find((w) => w.id === 'stamp_bomb')!;
  assert.equal(weaponChoiceSub(bomb.role, bomb, G.growthDamage, G.growthCooldown, 7),
    '광역 폭발 · 피해 42 → 48 · 재사용 1.31초 → 1.15초');
  const sample: WeaponStatSource = { damage: 14, cooldownSec: 1.5 };
  assert.equal(weaponChoiceSub('유도 다수', sample, G.growthDamage, G.growthCooldown, 1),
    '유도 다수 · 피해 14 → 16.1 · 재사용 1.5초 → 1.5초'); // 1→2레벨은 재사용 배율 1 (그대로)
  assert.equal(weaponChoiceSub('유도 다수', sample, G.growthDamage, G.growthCooldown, 2),
    '유도 다수 · 피해 16.1 → 16.1 · 재사용 1.5초 → 1.38초'); // 2→3레벨은 피해 배율 1 · 재사용만 오름
  assert.equal(weaponChoiceSub('유도 다수', sample, G.growthDamage, G.growthCooldown, 7),
    '유도 다수 · 피해 24.5 → 28 · 재사용 1.23초 → 1.08초');
});

/* ③ 보조 장비 카드 sub */
test('passiveChoiceSub — 새 보조 장비(lv 0)는 desc 그대로', () => {
  for (const p of G.passives) {
    assert.equal(passiveChoiceSub(p.desc, p.perLevel, 0), p.desc, p.id);
  }
});

test('passiveChoiceSub — 모든 보조 장비 × 1~4레벨: desc 의 레벨당 수치가 현재 → 다음 레벨 총합(+20% → +30%)으로 바뀐다', () => {
  assert.equal(G.passives.length, 12);
  assert.equal(G.passiveMaxLevel, 5);
  for (const p of G.passives) {
    for (let lv = 1; lv < G.passiveMaxLevel; lv++) {
      const sub = passiveChoiceSub(p.desc, p.perLevel, lv);
      assert.notEqual(sub, p.desc, `${p.id} lv${lv} — 변환되지 않았다`);
      assert.ok(sub.includes(' → '), `${p.id} lv${lv} 화살표 없음: ${sub}`);
      // '수치 → 수치' 쌍이 하나 이상, 첫 쌍의 앞 수치는 레벨당 수치 × lv (부호 포함)
      assert.match(sub, /[+-]\d+(?:\.\d+)?(?:%p|\/s|%|) → [+-]\d+(?:\.\d+)?(?:%p|\/s|%|)/, `${p.id} lv${lv}: ${sub}`);
      // 부호는 유지된다 (-6% → -12% → -18%)
      if (p.desc.includes('-')) assert.ok(sub.includes('-'), `${p.id} lv${lv} 부호 소실: ${sub}`);
    }
  }
});

test('passiveChoiceSub — 보조 장비 12종 2→3레벨 문구', () => {
  const expected: Record<string, string> = {
    fountain_pen: '모든 무기 공격력 +20% → +30%',
    map: '이동 속도 +16% → +24%',
    pocket_watch: '무기 쿨타임 -12% → -18%',
    magnifier: '치명타 확률 +16% → +24% (1.5배)',
    sealing_wax: '방어력 +2 → +3',
    magnet_album: '우표 자석 범위 +50% → +75%',
    leather_bag: '최대 체력 +30% → +45%, 재생 +0.6/s → +0.9/s',
    umbrella: '적 투사체 차단 확률 +20% → +30%',
    sorting_box: '모든 무기 범위 +16% → +24%',
    postal_scale: '적 넉백 거리 +24% → +36%',
    stamp_bundle: '경험치 우표 획득량 +16% → +24%',
    ink_pad: '치명타 피해 +20%p → +30%p (기본 1.5배 → 최대 2.0배)',
  };
  assert.deepEqual(G.passives.map((p) => p.id).sort(), Object.keys(expected).sort());
  for (const p of G.passives) {
    assert.equal(passiveChoiceSub(p.desc, p.perLevel, 2), expected[p.id], p.id);
  }
});

test('passiveChoiceSub — 방어력 +1(평면) 4→5레벨 · 번역문(영어)에서도 같은 변환 · 일반화 불가 시 desc 그대로', () => {
  const wax = G.passives.find((p) => p.id === 'sealing_wax')!;
  assert.equal(passiveChoiceSub(wax.desc, wax.perLevel, 4), '방어력 +4 → +5');
  // 번역문도 부호 있는 수치 패턴이면 그대로 변환된다
  assert.equal(passiveChoiceSub('All weapon damage +10%', 0.1, 2), 'All weapon damage +20% → +30%');
  assert.equal(passiveChoiceSub('Weapon cooldown -6%', 0.06, 3), 'Weapon cooldown -18% → -24%');
  assert.equal(passiveChoiceSub('Max HP +15%, regen +0.3/s', 0.15, 2), 'Max HP +30% → +45%, regen +0.6/s → +0.9/s');
  // 첫 수치가 perLevel 과 다르면(데이터가 바뀌어 일반화가 어긋나면) desc 그대로 — 잘못된 수치를 만들지 않는다
  assert.equal(passiveChoiceSub('모든 무기 공격력 +10%', 0.2, 2), '모든 무기 공격력 +10%');
  assert.equal(passiveChoiceSub('효과 없음', 0.1, 2), '효과 없음');
});

test('passiveChoiceSub — 6개 언어 번역 desc 에서도 레벨 총합으로 변환(쉼표 소수 · п.п. · p.p. · /秒 · /с 단위 포함)', () => {
  const locales = ['en', 'zh-CN', 'ja', 'ru', 'es', 'pt-BR'] as const;
  const dicts = Object.fromEntries(locales.map((l) => [l, JSON.parse(read(`src/i18n/locales/${l}.json`)) as Record<string, string>]));
  const tr = (loc: string, p: Passive): string => dicts[loc][p.desc] ?? p.desc;
  const ink = G.passives.find((p) => p.id === 'ink_pad')!;
  const bag = G.passives.find((p) => p.id === 'leather_bag')!;
  // 번역 표기가 달라도(러시아어 п.п. · 소수 쉼표) 같은 총합을 보여 준다
  assert.equal(passiveChoiceSub(tr('en', ink), ink.perLevel, 2), 'Crit damage +20%p → +30%p (base 1.5× → max 2.0×)');
  assert.equal(passiveChoiceSub(tr('ru', ink), ink.perLevel, 2), 'Крит. урон +20 п.п. → +30 п.п. (база ×1,5 → макс. ×2,0)');
  assert.equal(passiveChoiceSub(tr('es', ink), ink.perLevel, 2), 'Daño crítico +20 p.p. → +30 p.p. (base 1,5× → máx. 2,0×)');
  assert.equal(passiveChoiceSub(tr('en', bag), bag.perLevel, 2), 'Max HP +30% → +45%, regen +0.6/s → +0.9/s');
  assert.equal(passiveChoiceSub(tr('ru', bag), bag.perLevel, 2), 'Макс. HP +30% → +45%, регенерация +0,6/с → +0,9/с');
  assert.equal(passiveChoiceSub(tr('ja', bag), bag.perLevel, 2), '最大体力 +30% → +45%、再生 +0.6/秒 → +0.9/秒');
  // 번역 사전 전수: 모든 보조 장비가 모든 언어에서 변환되고, 소수 반올림으로 0 이 되는 오변환(+0 → +0)이 없다
  for (const loc of locales) {
    for (const p of G.passives) {
      const desc = tr(loc, p);
      for (let lv = 1; lv < G.passiveMaxLevel; lv++) {
        const sub = passiveChoiceSub(desc, p.perLevel, lv);
        assert.notEqual(sub, desc, `${loc} ${p.id} lv${lv} 변환 안 됨: ${desc}`);
        assert.ok(!/(?:\+0|\-0) → /.test(sub), `${loc} ${p.id} lv${lv} 0 오변환: ${sub}`);
        assert.match(sub, /[+-]\d+(?:[.,]\d+)?(?:(?:%p| п\.п\.?| p\.p\.?|\/s|\/с|\/秒|%))? → [+-]\d+/, `${loc} ${p.id} lv${lv}: ${sub}`);
      }
    }
  }
});

/* ④ GameScene·uiHelpers 연결 */
test('GameScene — levelUpPool 이 weaponChoiceSub·passiveChoiceSub 를 쓰고, 전투 식(growthDamage·growthCooldown)은 그대로', () => {
  const pool = stripComments(methodBody(game, 'private levelUpPool(): Choice[] {'));
  assert.ok(pool.includes('sub: weaponChoiceSub(t(w.role), w, g.growthDamage, g.growthCooldown, lv),'),
    '무기 카드 sub 이 weaponChoiceSub 가 아니다');
  assert.ok(pool.includes('name: t(p.name), sub: passiveChoiceSub(t(p.desc), p.perLevel, lv),'),
    '보조 장비 카드 sub 이 passiveChoiceSub 가 아니다');
  assert.ok(pool.includes('sub: t(f.desc),') || pool.includes('sub: f.desc,'), '합체 카드 sub 은 f.desc 1줄 그대로');
  // 미리보기와 전투 수치가 같은 배율표를 읽는다
  const code = stripComments(game);
  assert.ok(code.includes("import { passiveChoiceSub, weaponChoiceSub } from './levelUpPreview';"));
  assert.ok(code.includes('w.damage * g.growthDamage[lv - 1]'), 'fireWeapon 피해 식이 바뀌었다');
  assert.ok(code.includes('g.weapons[i].cooldownSec * g.growthCooldown[lv - 1]'), '발사 타이머 재사용 식이 바뀌었다');
});

test('uiHelpers — 화살표 뒤 수치(→ 16.1 · → +30%)도 .stat-hl 로 강조하되 화살표는 본문으로 남긴다', () => {
  const code = stripComments(ui);
  assert.ok(code.includes("'(?:→|->)\\\\s*[+-]?\\\\d+(?:\\\\.\\\\d+)?(?:\\\\s*(?:' + STAT_UNIT + '))?'"),
    'STAT_HL_RE 에 화살표 뒤 수치 패턴이 없다');
  assert.ok(code.includes('const STAT_HL_ARROW_RE = /^(?:→|->)\\s*/;'), '화살표 분리 패턴이 없다');
  assert.ok(code.includes('strong.textContent = whole.slice(lead);'), '화살표를 본문으로 떼어 내지 않는다');
  assert.ok(code.includes('const plainEnd = m.index + lead;'), '화살표 앞까지 일반 텍스트로 붙이지 않는다');
});
