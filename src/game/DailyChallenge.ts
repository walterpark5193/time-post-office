/**
 * [MODULE: src/game/DailyChallenge.ts]
 * 일일 특급 배달(Daily Seed Challenge) — 날짜(YYYYMMDD) 기반 결정론적 시드로
 * 매일 고정 배달원 · 고정 근무지 · 일일 변형 규칙 1종을 생성한다.
 * 저장은 SaveManager/체크포인트 v2와 분리된 localStorage 별도 키를 사용한다.
 */
import { AppStorage } from '../save/AppStorage';

export type DailyModifierId = 'express_rush' | 'heavy_mail' | 'rapid_dispatch' | 'glass_courier';

export interface DailyModifierDef {
  id: DailyModifierId;
  name: string;
  desc: string;
  playerSpeedBonus: number;
  enemySpeedMul: number;
  dashCdMul: number;
  enemyHpMul: number;
  playerDmgBonus: number;
  expBonus: number;
  playerCdMul: number;
  spawnIntervalMul: number;
  critBonus: number;
  maxHpMul: number;
}

export const DAILY_MODIFIERS: readonly DailyModifierDef[] = [
  {
    id: 'express_rush',
    name: '초고속 특급',
    // 체력·이동속도 배율은 잡몹·엘리트(spawnEnemy)에만 걸리고 보스(spawnBoss)에는 안 걸린다
    desc: '이동속도 +20% · 대시 쿨 -25% · 일반·엘리트 적 이동속도 +20%',
    playerSpeedBonus: 0.2, enemySpeedMul: 1.2, dashCdMul: 0.75,
    enemyHpMul: 1, playerDmgBonus: 0, expBonus: 0,
    playerCdMul: 1, spawnIntervalMul: 1, critBonus: 0, maxHpMul: 1,
  },
  {
    id: 'heavy_mail',
    name: '과적 특급',
    desc: '공격력 +20% · 경험치 +15% · 일반·엘리트 적 체력 +25%',
    playerSpeedBonus: 0, enemySpeedMul: 1, dashCdMul: 1,
    enemyHpMul: 1.25, playerDmgBonus: 0.2, expBonus: 0.15,
    playerCdMul: 1, spawnIntervalMul: 1, critBonus: 0, maxHpMul: 1,
  },
  {
    id: 'rapid_dispatch',
    name: '긴급 발송',
    desc: '공격 쿨타임 -18% · 일반 적 스폰 밀도 +20%',
    playerSpeedBonus: 0, enemySpeedMul: 1, dashCdMul: 1,
    enemyHpMul: 1, playerDmgBonus: 0, expBonus: 0,
    playerCdMul: 0.82, spawnIntervalMul: 0.83, critBonus: 0, maxHpMul: 1,
  },
  {
    id: 'glass_courier',
    name: '유리 소포',
    desc: '공격력 +35% · 치명타 +10% · 최대 체력 -20%',
    playerSpeedBonus: 0, enemySpeedMul: 1, dashCdMul: 1,
    enemyHpMul: 1, playerDmgBonus: 0.35, expBonus: 0,
    playerCdMul: 1, spawnIntervalMul: 1, critBonus: 0.1, maxHpMul: 0.8,
  },
];

export const DAILY_STORAGE_KEY = 'time_post_office_daily_v1';
export const DAILY_CLEAR_BONUS_STAMPS = 50;

export interface DailyChallengeInfo {
  dateKey: string;
  seed: number;
  charIdx: number;
  stageIdx: number;
  modifier: DailyModifierDef;
}

export interface DailyRecord {
  dateKey: string;
  cleared: boolean;
  bestSec: number;
}

/**
 * 로컬 날짜 YYYY-MM-DD 기준 오늘의 일일 특급 배달 구성을 결정론적으로 생성한다.
 * charCandidates·stageCandidates 는 현재 세이브에서 해금된 배달원·근무지 인덱스 목록만
 * 오름차순으로 넘긴다 — 잠긴 배달원·근무지는 일일 구성으로 나오지 않는다.
 * 같은 날짜·같은 해금 상태면 항상 같은 결과가 나온다(후보가 모두 차 있으면 기존 매핑과 동일).
 */
export function getTodayDailyChallenge(
  charCandidates: readonly number[],
  stageCandidates: readonly number[],
  now = new Date(),
): DailyChallengeInfo {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const dateKey = `${y}-${m}-${d}`;
  const num = y * 10000 + (now.getMonth() + 1) * 100 + now.getDate();
  // xorshift32 해시
  let s = (num ^ 0x9e3779b9) >>> 0;
  s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
  const seed = (s >>> 0) || 1;
  const charIdx = charCandidates.length > 0
    ? charCandidates[seed % charCandidates.length] : 0;
  const stageIdx = stageCandidates.length > 0
    ? stageCandidates[Math.floor(seed / 7) % stageCandidates.length] : 0;
  const modIdx = Math.floor(seed / 31) % DAILY_MODIFIERS.length;
  return {
    dateKey,
    seed,
    charIdx,
    stageIdx,
    modifier: DAILY_MODIFIERS[modIdx],
  };
}

export function loadDailyRecord(todayKey: string): DailyRecord {
  try {
    const raw = AppStorage.getItem(DAILY_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<DailyRecord>;
      if (parsed.dateKey === todayKey) {
        return {
          dateKey: todayKey,
          cleared: parsed.cleared === true,
          bestSec: typeof parsed.bestSec === 'number' && Number.isFinite(parsed.bestSec) ? parsed.bestSec : 0,
        };
      }
    }
  } catch { /* ignore */ }
  return { dateKey: todayKey, cleared: false, bestSec: 0 };
}

export function saveDailyRecord(rec: DailyRecord): void {
  try {
    AppStorage.setItem(DAILY_STORAGE_KEY, JSON.stringify(rec));
  } catch { /* ignore */ }
}
