import test from 'node:test';
import assert from 'node:assert/strict';
import { SaveManager } from '../src/save/SaveManager.ts';
const cfg = { storageKey:'k', backupKey:'b', currentVersion:8, corruptTestStashKey:'s' } as any;
test('migrate v0 preserves stamps', () => {
  const sm = new SaveManager(cfg);
  const d = sm.migrate({ stamps: 42, runs: 3 });
  assert.equal(d.commemorativeStamps, 42); assert.equal(d.version, 8);
  assert.ok(d.unlockedCharacters.includes('minjun'));
});
test('migrate sanitizes negative/NaN', () => {
  const sm = new SaveManager(cfg);
  const d = sm.migrate({ version:8, commemorativeStamps:-5, totalRuns:NaN, permanentUpgrades:{a:-1,b:2.7} });
  assert.equal(d.commemorativeStamps,0); assert.equal(d.totalRuns,0);
  assert.deepEqual(d.permanentUpgrades,{b:2});
});
test('migrate null returns default', () => {
  const sm = new SaveManager(cfg);
  assert.equal(sm.migrate(null).selectedCharacter,'minjun');
});
test('buyUpgrade insufficient no deduction', () => {
  const sm = new SaveManager(cfg); sm.data.commemorativeStamps=10;
  assert.equal(sm.buyUpgrade('x',[100]),false); assert.equal(sm.data.commemorativeStamps,10);
});
