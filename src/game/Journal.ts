/**
 * [MODULE: src/game/Journal.ts]
 * 배달 일지 — 최고 기록(누적·근무지별)과 업적 14종의 정의·진행도·저장 병합.
 *
 * - 저장 스키마(v5): SaveData.records(누적·근무지별 기록) + SaveData.achievements(해금 시각).
 *   기존 세이브(v1~v4)는 SaveManager.migrate 가 기본값으로 병합한다.
 * - 업적은 달성 즉시 해금 + 기념 우표 1회 지급이 원칙이라, 런 중에는 아직 저장에
 *   반영되지 않은 이번 판 기여분(RunDeltas)을 더한 '실시간 뷰'로 판정한다.
 *   누적 수치는 런 종료(commitRun) 때 한 번만 더하므로 이중 집계가 없다.
 * - 이 파일은 DOM·엔진 수치에 의존하지 않는다(순수 계산 + 기본값).
 */

import type {
  SaveAchievements, SaveData, SaveRecords, StageRecord,
} from '../config/types';
import { STAGES } from './Stages';

/* ---------------- 저장 스키마 (v5) — 타입은 src/config/types.ts ---------------- */

export type { SaveAchievements, SaveRecords, StageRecord } from '../config/types';

export function createStageRecord(): StageRecord {
  return { clears: 0, bestSurvivalSec: 0, bestKills: 0, bestClearSec: 0, bestLevel: 0 };
}

export function createDefaultRecords(): SaveRecords {
  return {
    totalKills: 0,
    totalDeliveries: 0,
    totalFieldItems: 0,
    totalFevers: 0,
    totalEvolutions: 0,
    bestKills: 0,
    bestEvolvedWeapons: 0,
    stages: {},
  };
}

export function createDefaultAchievements(): SaveAchievements {
  return { unlocked: {} };
}

function count(raw: unknown): number {
  return typeof raw === 'number' && Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 0;
}

/** 저장된 기록 정제: 알 수 없는 키·음수·NaN 은 버리고 근무지는 STAGES id 만 남긴다. */
export function sanitizeRecords(raw: unknown): SaveRecords {
  const out = createDefaultRecords();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  const src = raw as Record<string, unknown>;
  out.totalKills = count(src.totalKills);
  out.totalDeliveries = count(src.totalDeliveries);
  out.totalFieldItems = count(src.totalFieldItems);
  out.totalFevers = count(src.totalFevers);
  out.totalEvolutions = count(src.totalEvolutions);
  out.bestKills = count(src.bestKills);
  out.bestEvolvedWeapons = count(src.bestEvolvedWeapons);
  const stages = src.stages;
  if (stages && typeof stages === 'object' && !Array.isArray(stages)) {
    for (const stage of STAGES) {
      const s = (stages as Record<string, unknown>)[stage.id];
      if (!s || typeof s !== 'object' || Array.isArray(s)) continue;
      const st = s as Record<string, unknown>;
      out.stages[stage.id] = {
        clears: count(st.clears),
        bestSurvivalSec: count(st.bestSurvivalSec),
        bestKills: count(st.bestKills),
        bestClearSec: count(st.bestClearSec),
        bestLevel: count(st.bestLevel),
      };
    }
  }
  return out;
}

/** 저장된 업적 정제: 정의된 id 만, 값은 문자열(해금 시각)만 유지한다. */
export function sanitizeAchievements(raw: unknown): SaveAchievements {
  const out = createDefaultAchievements();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  const src = (raw as Record<string, unknown>).unlocked;
  if (!src || typeof src !== 'object' || Array.isArray(src)) return out;
  for (const def of ACHIEVEMENTS) {
    const at = (src as Record<string, unknown>)[def.id];
    if (typeof at === 'string' && at.length > 0) out.unlocked[def.id] = at;
  }
  return out;
}

/* ---------------- 진행도 뷰 ---------------- */

/** 이번 판이 아직 저장에 반영되지 않은 기여분 */
export interface RunDeltas {
  survivalSec: number;
  kills: number;
  deliveries: number;
  fieldItems: number;
  fevers: number;
  evolutions: number;
  evolvedWeapons: number;
}

interface RunSummary extends RunDeltas {
  stageId: string;
  cleared: boolean;
  level: number;
}

/** 누적 기록 + (런 중이면) 이번 판 기여분을 합친 판정용 뷰 */
export interface RecordView {
  totalRuns: number;
  totalKills: number;
  totalDeliveries: number;
  totalFieldItems: number;
  totalFevers: number;
  totalEvolutions: number;
  bestSurvivalSec: number;
  bestKills: number;
  bestEvolvedWeapons: number;
  stages: Record<string, StageRecord>;
}

export function buildRecordView(data: SaveData, run?: RunDeltas): RecordView {
  const r = data.records;
  return {
    totalRuns: data.totalRuns,
    totalKills: r.totalKills + (run ? run.kills : 0),
    totalDeliveries: r.totalDeliveries + (run ? run.deliveries : 0),
    totalFieldItems: r.totalFieldItems + (run ? run.fieldItems : 0),
    totalFevers: r.totalFevers + (run ? run.fevers : 0),
    totalEvolutions: r.totalEvolutions + (run ? run.evolutions : 0),
    bestSurvivalSec: Math.max(data.bestSurvivalSec, run ? run.survivalSec : 0),
    bestKills: Math.max(r.bestKills, run ? run.kills : 0),
    bestEvolvedWeapons: Math.max(r.bestEvolvedWeapons, run ? run.evolvedWeapons : 0),
    stages: r.stages,
  };
}

/* ---------------- 업적 정의 ---------------- */

export interface AchievementDef {
  id: string;
  name: string;
  desc: string;
  /** 달성 시 지급하는 기념 우표 (1회) */
  reward: number;
  /** 달성 기준값 — 진행도가 이 값 이상이면 해금 */
  target: number;
  /** 진행도 표기 접미사 (예: '초') */
  unit: string;
  /** 진행도 계산 — 누적 기록(+이번 판) 기준 */
  progress: (view: RecordView) => number;
}

const stageClears = (view: RecordView, stageId: string): number =>
  view.stages[stageId]?.clears ?? 0;

export const ACHIEVEMENTS: readonly AchievementDef[] = [
  {
    id: 'first_shift',
    name: '첫 출근',
    desc: '한 판에서 1분 이상 생존했습니다.',
    reward: 10, target: 60, unit: '초',
    progress: (v) => v.bestSurvivalSec,
  },
  {
    id: 'veteran_500',
    name: '백전노장 집배원',
    desc: '한 판에서 적 500체를 처치했습니다.',
    reward: 15, target: 500, unit: '체',
    progress: (v) => v.bestKills,
  },
  {
    id: 'first_evolve',
    name: '시간의 추적자',
    desc: '무기를 처음으로 진화시켰습니다.',
    reward: 15, target: 1, unit: '회',
    progress: (v) => v.totalEvolutions,
  },
  {
    id: 'triple_evolve',
    name: '완전체 풀세트',
    desc: '한 판에서 진화 무기를 3종 이상 보유했습니다.',
    reward: 30, target: 3, unit: '종',
    progress: (v) => v.bestEvolvedWeapons,
  },
  {
    id: 'express_king',
    name: '특급 배송왕',
    desc: '긴급 배달을 모두 3회 완료했습니다.',
    reward: 20, target: 3, unit: '회',
    progress: (v) => v.totalDeliveries,
  },
  {
    id: 'fever_rush',
    name: '피버 타임',
    desc: '특급 피버를 처음 발동했습니다.',
    reward: 10, target: 1, unit: '회',
    progress: (v) => v.totalFevers,
  },
  {
    id: 'item_collector',
    name: '시공간 수집가',
    desc: '필드 아이템을 모두 10개 획득했습니다.',
    reward: 15, target: 10, unit: '개',
    progress: (v) => v.totalFieldItems,
  },
  {
    id: 'clear_hq',
    name: '본관 정복자',
    desc: '시간 우체국 본관을 클리어했습니다.',
    reward: 30, target: 1, unit: '회',
    progress: (v) => stageClears(v, 'hq'),
  },
  {
    id: 'clear_hanyang',
    name: '한양 질주',
    desc: '조선 한양 거리를 클리어했습니다.',
    reward: 40, target: 1, unit: '회',
    progress: (v) => stageClears(v, 'hanyang'),
  },
  {
    id: 'clear_west',
    name: '황야의 전설',
    desc: '서부 황야를 클리어했습니다.',
    reward: 50, target: 1, unit: '회',
    progress: (v) => stageClears(v, 'west'),
  },
  {
    id: 'clear_harbor',
    name: '폭풍을 건넌 우편선',
    desc: '대항해 항구를 클리어했습니다.',
    reward: 60, target: 1, unit: '회',
    progress: (v) => stageClears(v, 'harbor'),
  },
  {
    id: 'clear_orbit',
    name: '영원의 우체국장 대행',
    desc: '미래 궤도 우체국을 클리어했습니다.',
    reward: 80, target: 1, unit: '회',
    progress: (v) => stageClears(v, 'orbit'),
  },
  {
    id: 'total_kills_10000',
    name: '분류대 만렙',
    desc: '누적 적 10,000체를 처치했습니다.',
    reward: 50, target: 10000, unit: '체',
    progress: (v) => v.totalKills,
  },
  {
    id: 'evolutions_10',
    name: '진화 수집가',
    desc: '무기를 모두 10회 진화시켰습니다.',
    reward: 50, target: 10, unit: '회',
    progress: (v) => v.totalEvolutions,
  },
];

/** 업적 전체 보상 합계 (일지 화면 안내용) */
export const ACHIEVEMENT_REWARD_TOTAL: number = ACHIEVEMENTS.reduce((n, a) => n + a.reward, 0);

export function achievementById(id: string): AchievementDef | undefined {
  return ACHIEVEMENTS.find((a) => a.id === id);
}

/** 아직 해금되지 않았고 진행도가 기준에 닿은 업적 목록 */
export function findNewlyUnlocked(
  view: RecordView,
  unlocked: Record<string, string>,
): AchievementDef[] {
  const out: AchievementDef[] = [];
  for (const def of ACHIEVEMENTS) {
    if (unlocked[def.id]) continue;
    if (def.progress(view) >= def.target) out.push(def);
  }
  return out;
}

/** 업적 진행도 표기: `37/60초`, `2/3` (달성했으면 기준값으로 고정) */
export function formatProgress(def: AchievementDef, view: RecordView): string {
  const cur = Math.min(def.target, Math.max(0, Math.floor(def.progress(view))));
  return cur + '/' + def.target + def.unit;
}

/* ---------------- 런 종료 반영 ---------------- */

export interface RunCommitOptions {
  /** true면 클리어 인정(clears·최단 클리어)을 건너뛴다 — 연장 근무 종료는 진입 시 이미 반영됐다 */
  skipClear?: boolean;
}

/** 런 종료 시 누적 기록·근무지별 기록에 반영하고, 갱신된 신기록 문구를 돌려준다. */
export function commitRun(data: SaveData, run: RunSummary, opts?: RunCommitOptions): string[] {
  const r = data.records;
  const labels: string[] = [];
  const kills = Math.max(0, Math.floor(run.kills));
  const survivalSec = Math.max(0, Math.floor(run.survivalSec));

  r.totalKills += kills;
  r.totalDeliveries += Math.max(0, Math.floor(run.deliveries));
  r.totalFieldItems += Math.max(0, Math.floor(run.fieldItems));
  r.totalFevers += Math.max(0, Math.floor(run.fevers));
  r.totalEvolutions += Math.max(0, Math.floor(run.evolutions));

  if (kills > r.bestKills) {
    if (r.bestKills > 0) labels.push('한 판 최다 처치 ' + kills + '체');
    r.bestKills = kills;
  }
  const evolvedWeapons = Math.max(0, Math.floor(run.evolvedWeapons));
  if (evolvedWeapons > r.bestEvolvedWeapons) {
    r.bestEvolvedWeapons = evolvedWeapons;
  }

  const prev = r.stages[run.stageId];
  const hadRecord = !!prev &&
    (prev.bestSurvivalSec > 0 || prev.bestKills > 0 || prev.bestLevel > 0 || prev.clears > 0);
  const st: StageRecord = prev ?? createStageRecord();
  if (survivalSec > st.bestSurvivalSec) {
    if (hadRecord && st.bestSurvivalSec > 0) labels.push('최고 생존 ' + formatDuration(survivalSec));
    st.bestSurvivalSec = survivalSec;
  }
  if (kills > st.bestKills) {
    if (hadRecord && st.bestKills > 0) labels.push('최다 처치 ' + kills + '체');
    st.bestKills = kills;
  }
  const level = Math.max(0, Math.floor(run.level));
  if (level > st.bestLevel) {
    if (hadRecord && st.bestLevel > 0) labels.push('최고 레벨 Lv.' + level);
    st.bestLevel = level;
  }
  if (run.cleared && !opts?.skipClear) {
    st.clears += 1;
    if (st.bestClearSec === 0 || (survivalSec > 0 && survivalSec < st.bestClearSec)) {
      if (st.bestClearSec > 0) labels.push('최단 클리어 ' + formatDuration(survivalSec));
      st.bestClearSec = survivalSec;
    }
  }
  // 미등록 stageId 는 유령 기록을 만들지 않는다 (sanitizeRecords 가 다음 load 에서 버림)
  if (STAGES.some((s) => s.id === run.stageId)) r.stages[run.stageId] = st;
  return labels;
}

/**
 * 연장 근무 진입 시 클리어 인정(근무지 클리어 횟수·최단 클리어)만 먼저 반영한다.
 * 누적 처치·생존 기록 같은 나머지는 런이 완전히 끝날 때 commitRun(skipClear)으로 반영한다.
 */
export function commitClear(data: SaveData, run: { stageId: string; clearSec: number }): string[] {
  const r = data.records;
  const labels: string[] = [];
  const clearSec = Math.max(0, Math.floor(run.clearSec));
  const prev = r.stages[run.stageId];
  const st: StageRecord = prev ?? createStageRecord();
  st.clears += 1;
  if (st.bestClearSec === 0 || (clearSec > 0 && clearSec < st.bestClearSec)) {
    if (st.bestClearSec > 0) labels.push('최단 클리어 ' + formatDuration(clearSec));
    st.bestClearSec = clearSec;
  }
  if (STAGES.some((s) => s.id === run.stageId)) r.stages[run.stageId] = st;
  return labels;
}

/* ---------------- 표기 도우미 ---------------- */

/** 초 → `12분 34초` (1분 미만은 `37초`) */
export function formatDuration(sec: number): string {
  const total = Math.max(0, Math.floor(sec));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return m > 0 ? m + '분 ' + s + '초' : s + '초';
}

/** 초 → `12:34` (최고 기록 카드용 짧은 표기) */
export function formatClock(sec: number): string {
  const total = Math.max(0, Math.floor(sec));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
}
