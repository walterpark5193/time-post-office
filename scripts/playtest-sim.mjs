// 시간 우체국 플레이테스트 이론 시뮬레이션 (몬테카를로)
// 사용법: node scripts/playtest-sim.mjs [runsPerChar=2000] [seed=20261224]
// engine.json 실수치 기반. 실플레이 대체가 아닌 상대 비교(캐릭터/모드 간 격차, 사망 구간)용.
// 모델: 1초 틱. 스폰 유입 HP/경험치(해금 적 가중평균, 본관 적 풀) vs 빌드 DPS(레벨업 픽 시뮬레이션).
// 처치율이 유입에 못 미치면 백로그가 쌓이고 접촉 피해가 들어온다. 플레이어 실력은 런마다 로그정규 분포.
import { readFileSync } from 'node:fs';

const cfg = JSON.parse(readFileSync(new URL('../src/config/engine.json', import.meta.url), 'utf8'));
const g = cfg.game;
const RUNS = Number(process.argv[2] ?? 2000);
let seed = Number(process.argv[3] ?? 20261224);
const rnd = () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(2 * Math.PI * rnd());

const W = new Map(g.weapons.map((w) => [w.id, w]));
const EVO = new Map(g.evolutions.map((e) => [e.weaponId, e]));
// 행동별 실효 타격 계수: 광역/다단일수록 밀집 구간에서 원시 DPS 이상, 단일 빔은 이하
const HIT = { bomb: 2.2, spread: 1.6, beam: 0.95, slowPulse: 6.0, radial: 4.5, homing: 1.1, orbit: 1.8, chain: 1.7, summon: 1.3, trail: 1.5, mine: 1.4, boomerang: 1.5, intercept: 0.7, aura: 2.0, melee: 1.6 };
const rawDps = (w) => (w.damage * Math.max(1, w.count)) / w.cooldownSec;
const effDps = (w, lv, evolved) => {
  let d = rawDps(w) * (HIT[w.behavior] ?? 1.3) * g.growthDamage[lv - 1] / g.growthCooldown[lv - 1];
  if (evolved) { const e = EVO.get(w.id); if (e) d *= e.damageMul / e.cooldownMul * (1 + (e.countBonus ?? 0) / Math.max(1, w.count)); }
  return d;
};
// 본관(hq) 적 풀: 앞 10종 (스테이지 전용 풀은 별도)
const HQ = g.enemies.slice(0, 10);
function enemyAvg(tSec) {
  const pool = HQ.filter((e) => e.unlockSec <= tSec);
  const tw = pool.reduce((s, e) => s + e.spawnWeight, 0);
  const avg = (k) => pool.reduce((s, e) => s + e[k] * e.spawnWeight, 0) / tw;
  return { hp: avg('hp'), exp: avg('exp'), dmg: avg('damage') };
}
const CHAR_MOD = { // 특성·규칙·스킬을 DPS/생존 배율로 환산한 추정값
  minjun: { dps: 1.08, surv: 1.05 }, hangyeol: { dps: 1.05, surv: 1.12 }, jesse: { dps: 1.18, surv: 0.92 },
  elizabeth: { dps: 0.95, surv: 1.30 }, reco: { dps: 1.12, surv: 1.0 }, nova: { dps: 1.10, surv: 0.95 },
};

function simulate(char, quick) {
  const dur = quick ? g.quickMode.runDurationSec : g.runDurationSec;
  const slots = quick ? g.quickMode.weaponSlots : g.weaponSlots;
  const spawn = quick ? g.quickMode.spawn : g.spawn;
  const skill = Math.exp(gauss() * 0.16); // 플레이어 실력 분산
  const mod = CHAR_MOD[char.id];
  let hp = cfg.player.maxHp * (1 + (char.trait.vitality ?? 0));
  const maxHp = hp;
  let level = 1, exp = 0, backlogHp = 0, evoAt = null, deathAt = null, kills = 0;
  // 빌드: 시작 무기 + 선호 풀에서 픽. 픽 정책: 시작 무기 우선 강화, 슬롯 채우기, 진화 재료 패시브 1개 확보
  const build = [{ id: char.startWeaponId, lv: quick ? g.quickMode.startingWeaponLevel : 1, evolved: false }];
  const pref = [...char.preferredWeaponIds].sort(() => rnd() - 0.5);
  let passives = 0, picks = 0;
  const CAL = Number(process.env.SIM_CAL ?? 3.4); // 스킬/궁극기/피버/노선폭발 등 모델 외 화력 보정
  const buildDps = () => CAL * build.reduce((s, b) => s + effDps(W.get(b.id), b.lv, b.evolved), 0)
    * (1 + passives * 0.045) * mod.dps * skill * (char.id === 'jesse' ? 1 + 0.16 * Math.max(0, 3 - build.length) : 1);
  const pick = () => {
    picks++;
    const start = build[0];
    const wantEvoPassive = EVO.has(start.id) && passives === 0;
    if (wantEvoPassive && start.lv >= 5 && rnd() < 0.8) { passives++; return; }
    if (start.lv < 8 && rnd() < 0.20) { start.lv++; }
    else if (build.length < slots && rnd() < 0.75) { const id = pref.find((p) => !build.some((b) => b.id === p)); if (id) build.push({ id, lv: 1, evolved: false }); else passives++; }
    else {
      const up = build.filter((b) => b.lv < 8).sort((a, b) => a.lv - b.lv)[0];
      if (up && rnd() < 0.8) up.lv++; else passives = Math.min(30, passives + 1);
    }
    for (const b of build) if (!b.evolved && b.lv >= 8 && passives >= 2 && EVO.has(b.id) && rnd() < 0.28) { b.evolved = true; if (evoAt === null) evoAt = t; }
  };
  let t = 0;
  for (t = 0; t < dur; t++) {
    const ratio = t / dur;
    const interval = spawn.intervalStartSec + (spawn.intervalEndSec - spawn.intervalStartSec) * ratio;
    const batch = Math.round(spawn.batchStart + (spawn.batchEnd - spawn.batchStart) * ratio);
    const rate = batch / interval;
    const ea = enemyAvg(quick ? t * 3 : t); // 특급은 적 해금도 압축 가정
    const hpMul = 1 + (t / 60) * spawn.hpScalePerMinute;
    backlogHp += rate * ea.hp * hpMul;
    const dps = buildDps();
    const dealt = Math.min(backlogHp, dps);
    backlogHp -= dealt;
    const killRate = dealt / (ea.hp * hpMul);
    kills += killRate;
    exp += killRate * ea.exp * (quick ? g.quickMode.expMultiplier : 1) * 0.58; // 우표 회수율 (이동 중 미회수·만료 반영)
    while (exp >= g.expBase + level * g.expPerLevel) { exp -= g.expBase + level * g.expPerLevel; level++; pick(); }
    // 접촉 피해: 백로그가 화면을 채울수록 증가. 대시/속도/방어는 surv 배율로 반영
    const backlogCount = backlogHp / Math.max(1, ea.hp * hpMul);
    const pressure = Math.min(1, backlogCount / 260); // 풀 상한 400, 카이팅으로 전량 접촉은 아님
    const incoming = pressure * ea.dmg * 0.07 / mod.surv * (1 + ratio * 0.5);
    hp -= incoming;
    hp = Math.min(maxHp, hp + 0.30); // 필드 회복 아이템 평균
    // 보스 구간 압박 (정규 210/420/600/780, 특급 270 최종)
    const bossTimes = quick ? [g.quickMode.finalBossSpawnSec] : g.bosses.filter((b) => !b.stageId || b.stageId === 'hq').map((b) => b.spawnSec);
    if (bossTimes.includes(t)) hp -= (quick ? 6 : 9) / mod.surv * (0.6 + rnd() * 0.9);
    if (hp <= 0) { deathAt = t; break; }
  }
  // 최종 보스 처치 가능 여부 (클리어 판정 보조): 남은 시간 DPS vs 보스 HP
  const finalBoss = g.bosses.find((b) => b.id === 'forgetting_librarian');
  const bossHp = quick ? finalBoss.hp * g.quickMode.finalBossHpMultiplier : finalBoss.hp;
  const bossWindow = quick ? dur - g.quickMode.finalBossSpawnSec : 120;
  const bossKill = deathAt === null && buildDps() * 0.55 * bossWindow >= bossHp; // 집중 화력 비율 55%
  return { clear: deathAt === null, bossKill, level, evoAt, deathAt, kills: Math.round(kills) };
}

const median = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
for (const quick of [false, true]) {
  console.log(`\n=== ${quick ? '특급 배달 (300초)' : '정규 (900초)'} · 캐릭터당 ${RUNS}런 ===`);
  console.log('캐릭터 | 클리어율 | 최종보스 처치율 | 중앙 레벨 | 첫 진화 중앙값 | 사망 중앙값 | 사망 구간 분포');
  for (const char of g.characters) {
    const rs = Array.from({ length: RUNS }, () => simulate(char, quick));
    const clears = rs.filter((r) => r.clear).length / RUNS;
    const boss = rs.filter((r) => r.bossKill).length / RUNS;
    const deaths = rs.filter((r) => r.deathAt !== null).map((r) => r.deathAt);
    const buckets = quick ? [0, 60, 120, 180, 240, 300] : [0, 180, 360, 540, 720, 900];
    const dist = buckets.slice(0, -1).map((lo, i) => `${lo}-${buckets[i + 1]}s:${Math.round(deaths.filter((d) => d >= lo && d < buckets[i + 1]).length / RUNS * 100)}%`).join(' ');
    console.log(`${char.name} | ${Math.round(clears * 100)}% | ${Math.round(boss * 100)}% | Lv.${median(rs.map((r) => r.level))} | ${median(rs.map((r) => r.evoAt).filter((v) => v !== null)) ?? '-'}s | ${median(deaths) ?? '-'}s | ${dist}`);
  }
}
