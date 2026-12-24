/**
 * SaveData v9 마이그레이션 뼈대 · 게임 정보·AI 고지 표기 (PR D — E12·E13)
 *   실행: npm run test:save-v9  (esbuild 번들 → node --test)
 *
 *  검증 항목:
 *   · engine.json save.currentVersion = 9
 *   · createDefault(v9): purchases{adFree,starterPack,stampBoost} · adState{runsFinished,lastInterstitialRun} · settings.aiNoticeSeen=false
 *   · v0~v8 세이브가 손실 없이 v9 로 승격 (우표·해금·강화·도감·편지·숙련·설정 보존 + 새 필드 기본값)
 *   · v9 필드 정제 (불리언 아님→false, 음수/NaN→0, 소수 내림, true 보존)
 *   · load(): 저장된 v8 원본 → migrated + v9 재저장
 *   · importCode(): v9 기본(모두 false)↔기본은 우표까지 복원 / 유료 권한(true)이 어느 쪽에든 있으면 잔액 동결·가져온 권한 불신
 *   · AI 고지 1회 플래그: aiNoticeSeen true 저장 → 재로드 유지
 *   · index.html: 설정 「게임 정보」 섹션 문구 · 문의 이메일 summergleam.cs@gmail.com(일반 텍스트, mailto/외부 링크 없음) · 첫 실행 #ai-notice-modal · 공개 저장소 금지 정보(사업자번호·전화·주민번호) 없음 · 버전 = package.json
 *   · public/fonts/OFL.txt: SIL Open Font License 1.1 전문(Pretendard 저작권 고지 포함)
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { SaveManager, createDefaultPurchases, createDefaultAdState } from '../src/save/SaveManager.ts';
import { AppStorage } from '../src/save/AppStorage.ts';
import { createDefaultDiscovered } from '../src/save/SaveManager.ts';
import { LETTERS } from '../src/game/Letters.ts';
const g = globalThis as any;
g.window ??= { btoa: g.btoa, atob: g.atob, addEventListener: () => {} };
g.document ??= { addEventListener: () => {}, hidden: false };

const root = process.cwd();
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const engine = JSON.parse(fs.readFileSync(path.join(root, 'src/config/engine.json'), 'utf8'));
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

let seq = 0;
function newV9() {
  const n = ++seq;
  return new SaveManager({
    storageKey: `v9_save_${n}`, backupKey: `v9_save_${n}_backup`,
    currentVersion: 9, corruptTestStashKey: `v9_save_${n}_stash`,
  } as any, 5);
}
const keyOf = (n: number) => `v9_save_${n}`;

test('engine.json — save.currentVersion = 9 (v9 마이그레이션 뼈대 활성)', () => {
  assert.equal(engine.save.currentVersion, 9);
});

test('createDefault(v9) — purchases · adState · settings.aiNoticeSeen 뼈대 기본값', () => {
  const d = newV9().createDefault();
  assert.equal(d.version, 9);
  assert.deepEqual(d.purchases, { adFree: false, starterPack: false, stampBoost: false });
  assert.deepEqual(d.adState, { runsFinished: 0, lastInterstitialRun: 0 });
  assert.equal(d.settings.aiNoticeSeen, false);
  assert.equal(d.settings.showSpatialGrid, false);
  assert.equal(d.settings.spamPopupEnabled, false);
  assert.deepEqual(createDefaultPurchases(), d.purchases);
  assert.deepEqual(createDefaultAdState(), d.adState);
});

test('migrate v8 → v9: 기존 진행 데이터 손실 없음 + 새 필드 기본값 병합', () => {
  const sm = newV9();
  const v8 = {
    version: 8, commemorativeStamps: 4321,
    unlockedCharacters: ['minjun', 'nova'], selectedCharacter: 'nova',
    totalRuns: 55, totalClears: 7, bestSurvivalSec: 834.5,
    permanentUpgrades: { attack: 2, crit_damage: 1 },
    records: { stages: { hq: { clears: 7, bestSurvivalSec: 834, bestKills: 900, bestLevel: 22, bestClearSec: 480 } }, total: { runs: 55, kills: 9000, deliveries: 20, fieldItems: 3, fevers: 4, evolutions: 5, bestKills: 900, bestEvolvedWeapons: 2 } },
    achievements: { unlocked: { first_shift: '2026-12-01T00:00:00.000Z' } },
    letters: { completed: [LETTERS[0].id], fragments: 3 },
    mastery: { completed: {} },
    discovered: { weapons: ['parcel_box'], evolutions: [], passives: [], enemies: [], elites: [], bosses: [] },
    benchRunsCompleted: 2, bestDesktopAvgFps: 61.2, bestMobileAvgFps: 58.1,
    lastCardChoice: 'speed_boost',
    settings: { showSpatialGrid: true, spamPopupEnabled: false },
    updatedAtIso: '2026-12-20T00:00:00.000Z',
  };
  const d = sm.migrate(v8);
  assert.equal(d.version, 9);
  assert.equal(d.commemorativeStamps, 4321);
  assert.deepEqual(d.unlockedCharacters, ['minjun', 'nova']);
  assert.equal(d.selectedCharacter, 'nova');
  assert.equal(d.totalRuns, 55);
  assert.equal(d.totalClears, 7);
  assert.equal(d.bestSurvivalSec, 834.5);
  assert.deepEqual(d.permanentUpgrades, { attack: 2, crit_damage: 1 });
  assert.equal(d.records.stages.hq.clears, 7);
  assert.equal(d.achievements.unlocked.first_shift, '2026-12-01T00:00:00.000Z');
  assert.deepEqual(d.letters, { completed: [LETTERS[0].id], fragments: 3 });
  assert.deepEqual(d.discovered.weapons, ['parcel_box']);
  assert.equal(d.benchRunsCompleted, 2);
  assert.equal(d.lastCardChoice, 'speed_boost');
  assert.equal(d.settings.showSpatialGrid, true);
  assert.equal(d.settings.spamPopupEnabled, false);
  // v9 뼈대는 기본값으로 채워진다
  assert.equal(d.settings.aiNoticeSeen, false);
  assert.deepEqual(d.purchases, { adFree: false, starterPack: false, stampBoost: false });
  assert.deepEqual(d.adState, { runsFinished: 0, lastInterstitialRun: 0 });
});

test('migrate v0~v8: 모두 v9 로 승격되고 우표가 사라지지 않는다', () => {
  const sm = newV9();
  for (let v = 0; v <= 8; v++) {
    const raw: any = v <= 1 ? { version: v, stamps: 100 + v } : { version: v, commemorativeStamps: 100 + v };
    const d = sm.migrate(raw);
    assert.equal(d.version, 9, `v${v}`);
    assert.equal(d.commemorativeStamps, 100 + v, `v${v}`);
    assert.deepEqual(d.purchases, { adFree: false, starterPack: false, stampBoost: false }, `v${v}`);
    assert.deepEqual(d.adState, { runsFinished: 0, lastInterstitialRun: 0 }, `v${v}`);
    assert.equal(d.settings.aiNoticeSeen, false, `v${v}`);
  }
});

test('migrate v9: purchases·adState·aiNoticeSeen 정제 — true 보존 · 문자열/음수/소수/NaN 차단', () => {
  const sm = newV9();
  const d = sm.migrate({
    version: 9, commemorativeStamps: 10,
    purchases: { adFree: true, starterPack: 'yes', stampBoost: 1, isAdmin: true },
    adState: { runsFinished: 12.9, lastInterstitialRun: -3 },
    settings: { showSpatialGrid: false, spamPopupEnabled: false, aiNoticeSeen: true },
  });
  assert.deepEqual(d.purchases, { adFree: true, starterPack: false, stampBoost: false });
  assert.deepEqual(d.adState, { runsFinished: 12, lastInterstitialRun: 0 });
  assert.equal(d.settings.aiNoticeSeen, true);
  const bad = sm.migrate({ version: 9, purchases: [], adState: { runsFinished: NaN, lastInterstitialRun: Infinity } });
  assert.deepEqual(bad.purchases, { adFree: false, starterPack: false, stampBoost: false });
  assert.deepEqual(bad.adState, { runsFinished: 0, lastInterstitialRun: 0 });
});

test('load(): 저장된 v8 원본 → migrated + v9 재저장 · AI 고지 확인 플래그 왕복', () => {
  seq++;
  const key = `v9_save_${seq}`;
  AppStorage.setItem(key, JSON.stringify({ version: 8, commemorativeStamps: 77, discovered: createDefaultDiscovered() }));
  const sm = new SaveManager({ storageKey: key, backupKey: key + '_backup', currentVersion: 9, corruptTestStashKey: key + '_stash' } as any, 5);
  const r = sm.load();
  assert.equal(r.status, 'migrated');
  assert.ok(r.message.includes('v8'));
  assert.ok(r.message.includes('v9'));
  assert.equal(sm.data.commemorativeStamps, 77);
  const stored = JSON.parse(AppStorage.getItem(key)!);
  assert.equal(stored.version, 9);
  assert.deepEqual(stored.purchases, { adFree: false, starterPack: false, stampBoost: false });
  assert.deepEqual(stored.adState, { runsFinished: 0, lastInterstitialRun: 0 });
  // AI 고지 [확인] 후 저장 → 새 인스턴스 로드에서도 유지
  sm.data.settings.aiNoticeSeen = true;
  sm.save();
  const sm2 = new SaveManager({ storageKey: key, backupKey: key + '_backup', currentVersion: 9, corruptTestStashKey: key + '_stash' } as any, 5);
  assert.equal(sm2.load().status, 'ok');
  assert.equal(sm2.data.settings.aiNoticeSeen, true);
});

test('importCode v9: 구매 기록(모두 false) 없는 코드는 우표까지 전체 복원', () => {
  const a = newV9(); a.data.commemorativeStamps = 900; a.data.totalRuns = 33; a.save();
  const code = a.exportCode();
  const b = newV9(); b.data.commemorativeStamps = 5; b.save();
  b.importCode(code);
  assert.equal(b.data.commemorativeStamps, 900);
  assert.equal(b.data.totalRuns, 33);
  assert.equal(b.data.version, 9);
  assert.deepEqual(b.data.purchases, { adFree: false, starterPack: false, stampBoost: false });
});

test('importCode v9: 유료 권한(true)이 어느 쪽에든 있으면 잔액 동결 · 가져온 권한 불신', () => {
  // 현재 기기에 유료 권한이 있는 경우 — 위조 코드의 purchases 로 덮이지 않고 잔액 유지
  const a = newV9(); a.data.commemorativeStamps = 500; a.data.purchases = { adFree: true, starterPack: false, stampBoost: false }; a.save();
  const aCode = a.exportCode();
  const b = newV9(); b.data.commemorativeStamps = 40; b.data.purchases = { adFree: false, starterPack: true, stampBoost: false }; b.save();
  b.importCode(aCode);
  assert.equal(b.data.commemorativeStamps, 40); // 잔액 동결(유료 우표 복제 차단)
  assert.deepEqual(b.data.purchases, { adFree: false, starterPack: true, stampBoost: false }); // 가져온 권한 무시, 현재 기기분 유지

  // 현재 기기는 무료 — 유료 권한이 담긴 코드를 가져와도 권한은 인정되지 않고 잔액도 동결
  const c = newV9(); c.data.commemorativeStamps = 70; c.save();
  c.importCode(aCode);
  assert.equal(c.data.commemorativeStamps, 70);
  assert.deepEqual(c.data.purchases, { adFree: false, starterPack: false, stampBoost: false });
});

test('index.html — 설정 「게임 정보」 섹션: 제작·문의·버전·폰트·음원·AI 고지 · 공개 저장소 금지 정보 없음', () => {
  const from = html.indexOf('id="game-info-section"');
  assert.ok(from > 0, '게임 정보 섹션을 찾지 못했다');
  const to = html.indexOf('</dl>', from);
  const section = html.slice(from, to);
  assert.ok(section.includes('게임 정보'));
  assert.ok(section.includes('썸머글림(Summer Gleam)'));
  assert.ok(section.includes('<dd id="game-info-contact">summergleam.cs@gmail.com</dd>'), '문의 이메일 표기가 다르다');
  // 문의 이메일은 일반 텍스트 그대로 — mailto: 링크·외부 링크(a/url)를 만들지 않는다(앱인토스 E7 외부 링크 0)
  assert.ok(!/mailto:|<a\b|\.game-info-row[^\n]*id="game-info-contact"[^\n]*<a\b/i.test(section), '게임 정보 섹션에 링크가 들어갔다');
  assert.ok(!section.includes('출시 시 안내 예정'), '이전 문의 문구가 남아 있다');
  assert.ok(section.includes(`>v${pkg.version}<`), '버전 표기가 package.json 버전과 다르다');
  assert.ok(section.includes('Pretendard — Copyright 2021 The Pretendard Project Authors, SIL Open Font License 1.1'));
  assert.ok(section.includes('Web Audio API 절차 합성(외부 음원 없음)'));
  assert.ok(section.includes('이 게임의 일러스트 일부는 생성형 AI 도구로 제작되었습니다.'));
  // 공개 저장소 — 개인정보·사업자번호·전화번호·집주소 금지
  assert.ok(!/사업자(등록)?번호|주민(등록)?번호|집주소|010-\d{4}-\d{4}|\d{3}-\d{2}-\d{5}/.test(section));
  // 설정 모달 맨 아래(마지막 .settings-section)에 위치
  const settingsEnd = html.indexOf('id="settings-modal"');
  assert.ok(from > settingsEnd && from < html.indexOf('</dl>', settingsEnd));
});

test('index.html — 첫 실행 1회 #ai-notice-modal: role dialog·aria-modal·문구·[확인] 버튼', () => {
  const from = html.indexOf('id="ai-notice-modal"');
  assert.ok(from > 0);
  const tm = html.slice(from - 80, html.indexOf('btn-ai-notice-ok', from) + 200);
  assert.ok(tm.includes('role="dialog"') && tm.includes('aria-modal="true"'));
  assert.ok(tm.includes('시간 우체국의 일러스트 일부는 생성형 AI로 제작되었습니다.'));
  assert.ok(tm.includes('id="btn-ai-notice-ok"') && tm.includes('>확인<'));
});

test('public/fonts/OFL.txt — SIL Open Font License 1.1 전문 · Pretendard 저작권 고지 포함', () => {
  const ofl = fs.readFileSync(path.join(root, 'public/fonts/OFL.txt'), 'utf8');
  assert.ok(ofl.includes('SIL OPEN FONT LICENSE Version 1.1 - 26 February 2007'));
  assert.ok(ofl.includes('kil hyung-jin'.toLowerCase()) || ofl.includes('Kil Hyung-jin'));
  assert.ok(ofl.includes('Reserved Font Name'));
  assert.ok(ofl.includes('PERMISSION & CONDITIONS') && ofl.includes('DISCLAIMER'));
  assert.ok(ofl.includes('PREAMBLE') && ofl.includes('TERMINATION'));
  assert.ok(ofl.length > 4000);
});
