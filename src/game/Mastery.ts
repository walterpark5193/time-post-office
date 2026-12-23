/**
 * [MODULE: src/game/Mastery.ts]
 * 숙련 의뢰 — 배달원 6명에게 하나씩 붙는 **1회 런 안에서 달성 가능한 행동 제약형** 의뢰.
 *
 * 설계 원칙 (Hark·Muse 합의 + Walter 승인 스펙)
 *   · 누적형(그라인드) 금지 — "총 N마리 처치" 같은 누적 카운터가 아니라, 한 판의
 *     플레이 방식(무기 편성·회피·배달 동선·성장 경로)에 제약을 거는 조건만 쓴다.
 *   · 보상은 칭호 · 기념 우표 50(1회) · 그 배달원으로 출전할 때만 붙는 전용 영구 퍼크.
 *     퍼크는 완료 기록(mastery.completed[id])에서 파생되는 계산값이라 따로 저장하지 않는다.
 *     그래서 이 모듈이 저장하는 값은 "완료한 의뢰 id · 시각"뿐이다(기존 세이브와 그대로 호환).
 *   · 목표 수치는 engine.json 의 밸런스 수치가 아니라 **의뢰 콘텐츠**다. 밸런스를 건드리지
 *     않기 위해 engine.json 을 열지 않고 이 파일의 상수로 둔다(수치를 바꾸면 의뢰만 바뀐다).
 *   · 이 파일은 DOM·엔진 상태에 의존하지 않는다(순수 계산 + 정의 + 저장 정제).
 */

import type { SaveMastery } from '../config/types';

/* ---------------- 저장 스키마 ---------------- */

export function createDefaultMastery(): SaveMastery {
  return { completed: {} };
}

/** 저장된 숙련 의뢰 정제: 정의된 id 만, 값은 문자열(완료 시각)만 유지한다. */
export function sanitizeMastery(raw: unknown): SaveMastery {
  const out = createDefaultMastery();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  const src = (raw as Record<string, unknown>).completed;
  if (!src || typeof src !== 'object' || Array.isArray(src)) return out;
  for (const def of MASTERY_CONTRACTS) {
    const at = (src as Record<string, unknown>)[def.id];
    if (typeof at === 'string' && at.length > 0) out.completed[def.id] = at;
  }
  return out;
}

/* ---------------- 이번 판 추적 상태 ---------------- */

/**
 * 한 판 동안 GameScene 이 세는 값 — 의뢰 판정의 유일한 입력이다.
 * 체크포인트(RunCheckpoint)에 그대로 실려 복구 뒤에도 같은 판정이 이어진다.
 */
export interface MasteryRunState {
  /** 경과 시간(초) — 시간 조건 판정용 */
  elapsedSec: number;
  /** 현재 보유 무기 수 */
  weapons: number;
  /** 이번 판에 한 번이라도 보유한 최대 무기 수 (무기 편성 제약 판정용) */
  maxWeapons: number;
  /** 수취인 지정 소포 배달 횟수 */
  parcelsDelivered: number;
  /** 수취인 지정 소포를 뜯어본 횟수 */
  parcelsOpened: number;
  /** 피격 횟수 (무적·무적 프레임·대시 무적으로 걸러진 피해는 세지 않는다) */
  hitsTaken: number;
  /** 긴급 배달 완료 횟수 */
  missionsCleared: number;
  /** 카드 제외 사용 횟수 */
  banishesUsed: number;
  /** 카드 건너뛰기 사용 횟수 */
  skipsUsed: number;
  /** 이번 판 무기 진화 횟수 */
  evolutions: number;
}

export function createMasteryRunState(): MasteryRunState {
  return {
    elapsedSec: 0, weapons: 0, maxWeapons: 0,
    parcelsDelivered: 0, parcelsOpened: 0, hitsTaken: 0,
    missionsCleared: 0, banishesUsed: 0, skipsUsed: 0, evolutions: 0,
  };
}

/**
 * 숙련 의뢰 완료로 해금되는 배달원 전용 영구 퍼크.
 * stat 이름은 engine.json characters[].trait 와 같은 축을 쓴다 — recomputeStats() 에서
 * 고유 특성(tr.*)과 같은 식에 그대로 합산한다(attack=dmgMul · speed=speedMul ·
 * haste=cdMul 에서 빼는 값 · crit=critChance · armor=armor · magnet=magnetRadius ·
 * vitality=maxHp).
 */
export interface MasteryPerk {
  stat: 'attack' | 'speed' | 'haste' | 'crit' | 'armor' | 'magnet' | 'vitality';
  /** 비율(또는 방어력이면 그대로의 값) — 예: 0.20 = +20% */
  amount: number;
  /** 화면에 그대로 보여 주는 한 줄 라벨 (예: '자석 범위 +20%') */
  label: string;
}

/** 의뢰 하나의 정의 — 판정·진행 표기·보상(칭호·기념 우표·퍼크)을 함께 갖는다. */
export interface MasteryDef {
  /** 저장 키 (SaveMastery.completed 의 키) */
  id: string;
  /** 이 의뢰를 받는 배달원 id (engine.json game.characters[].id) */
  characterId: string;
  /** 의뢰 이름 */
  name: string;
  /** 조건 한 줄 (목록·토스트에 쓴다) */
  cond: string;
  /** 목표 요약 (진행 바 옆) */
  target: string;
  /** 보상 칭호 — 배달원 카드·도감·의뢰 목록에 상시 표시 */
  title: string;
  /** 완료 1회 보상 기념 우표 (6종 모두 50 — 완료 기록이 있으면 재지급 없음) */
  rewardStamps: number;
  /** 완료 보상으로 해금되는 그 배달원 전용 영구 퍼크 (그 배달원으로 출전할 때만 적용) */
  perk: MasteryPerk;
  /** 이번 판 상태로 목표 달성인가 */
  done: (s: MasteryRunState) => boolean;
  /** 이번 판 진행 표기 (예: '소포 2/3통 · 뜯어보기 0회') */
  progress: (s: MasteryRunState) => string;
  /** 진행 바 비율 0~1 */
  ratio: (s: MasteryRunState) => number;
  /** 이번 판에서는 이미 깨진 조건인가 (있으면 목록에 사유를 적는다) */
  broken?: (s: MasteryRunState) => string;
}

/** 4분 = 240초, 2분 30초 = 150초 — 의뢰 콘텐츠 상수 */
const SURVIVE_240 = 240;
const SURVIVE_150 = 150;

const ratio = (v: number, max: number): number => (max > 0 ? Math.min(1, Math.max(0, v / max)) : 0);

/** mm:ss (의뢰 문구·진행 표기 전용 — 게임 HUD 포맷과 별개) */
function clock(sec: number): string {
  const t = Math.max(0, Math.floor(sec));
  const m = Math.floor(t / 60);
  const s = t % 60;
  return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
}

/* ---------------- 의뢰 6종 ---------------- */

/**
 * 배달원별 1개 — 각 캐릭터의 콘셉트(시작 무기·고유 특성)에 맞춘 행동 제약.
 *   1) 민준   : 택배 상자·자석 — 『뜯지 마시오, 배달 중』 소포를 뜯지 않고 끝까지 배달하는 기본기
 *   2) 한결   : 붓·이동 속도   — 『두 자루는 사치다』 붓 한 자루로 버티는 최소 편성(무기 2정 이하)
 *   3) 제시   : 리볼버·치명타  — 『한 대만 맞으면 끝』 한 대만 맞아도 끝나는 정밀 회피
 *   4) 엘리자베스 : 증기 우산·방어 — 『나 잡아 봐라, 급행 배달』 우산을 들고 지점을 뚫는 긴급 배달
 *   5) 레코   : 잔상 검·근접    — 『이건 내 취향이 아니다』 고를 건 고르는 선별(카드 제외·건너뛰기)로 버티기
 *   6) 노바   : 홀로그램 드론   — 『드론과 단 둘이』 드론 하나만 쓰는 단독 근무
 * 순서·문구는 목록 표시 순서와 같다(배달원 선택 순서).
 */
export const MASTERY_CONTRACTS: readonly MasteryDef[] = [
  {
    id: 'minjun_parcel3',
    characterId: 'minjun',
    name: '뜯지 마시오, 배달 중',
    cond: '받는 사람 지정 소포 3통을 뜯지 않고 배달 — 한 통이라도 뜯으면 그 판은 실패',
    target: '소포 3통 · 뜯어보기 0회',
    title: '봉인 지킴이',
    rewardStamps: 50,
    perk: { stat: 'magnet', amount: 0.20, label: '자석 범위 +20%' },
    done: (s) => s.parcelsDelivered >= 3 && s.parcelsOpened === 0,
    progress: (s) => '소포 ' + Math.min(3, s.parcelsDelivered) + '/3통 · 뜯어보기 '
      + s.parcelsOpened + '회',
    ratio: (s) => ratio(s.parcelsDelivered, 3),
    broken: (s) => (s.parcelsOpened > 0 ? '이번 판에는 소포를 뜯어 조건이 깨졌습니다' : ''),
  },
  {
    id: 'hangyeol_two_weapons',
    characterId: 'hangyeol',
    name: '두 자루는 사치다',
    cond: '무기를 2자루 이하로 유지하며 4분 버티기 — 붓 한 자루로 끝까지',
    target: '무기 2자루 이하 · ' + clock(SURVIVE_240),
    title: '일필휘지',
    rewardStamps: 50,
    perk: { stat: 'speed', amount: 0.05, label: '이동 속도 +5%' },
    done: (s) => s.elapsedSec >= SURVIVE_240 && s.maxWeapons >= 1 && s.maxWeapons <= 2,
    progress: (s) => clock(s.elapsedSec) + ' / ' + clock(SURVIVE_240) +
      ' · 무기 ' + s.weapons + '자루(최대 ' + s.maxWeapons + '자루)',
    ratio: (s) => ratio(s.elapsedSec, SURVIVE_240),
    broken: (s) => (s.maxWeapons > 2 ? '이번 판에는 무기를 ' + s.maxWeapons + '자루 가져서 조건이 깨졌습니다' : ''),
  },
  {
    id: 'jesse_no_hit',
    characterId: 'jesse',
    name: '한 대만 맞으면 끝',
    cond: '한 대도 안 맞고 2분 30초 버티기 — 한 대만 맞아도 실패',
    target: '맞은 횟수 0번 · ' + clock(SURVIVE_150),
    title: '무결점 배달부',
    rewardStamps: 50,
    perk: { stat: 'crit', amount: 0.04, label: '급소 확률 +4%' },
    done: (s) => s.elapsedSec >= SURVIVE_150 && s.hitsTaken === 0,
    progress: (s) => clock(s.elapsedSec) + ' / ' + clock(SURVIVE_150) +
      ' · 맞은 횟수 ' + s.hitsTaken + '회',
    ratio: (s) => ratio(s.elapsedSec, SURVIVE_150),
    broken: (s) => (s.hitsTaken > 0 ? '이번 판에는 ' + s.hitsTaken + '번 맞아서 조건이 깨졌습니다' : ''),
  },
  {
    id: 'elizabeth_mission3',
    characterId: 'elizabeth',
    name: '나 잡아 봐라, 급행 배달',
    cond: '긴급 배달 3회 완료 — 우체통이 울리면 우산 들고 달려간다',
    target: '긴급 배달 3회',
    title: '증기 급행 대장',
    rewardStamps: 50,
    perk: { stat: 'vitality', amount: 0.15, label: '최대 체력 +15%' },
    done: (s) => s.missionsCleared >= 3,
    progress: (s) => '긴급 배달 ' + Math.min(3, s.missionsCleared) + '/3회',
    ratio: (s) => ratio(s.missionsCleared, 3),
  },
  {
    id: 'reco_selective',
    characterId: 'reco',
    name: '이건 내 취향이 아니다',
    cond: '카드 제외 3회·건너뛰기 3회를 모두 쓰고 4분 버티기 — 고를 건 고른다',
    target: '제외 3회 · 건너뛰기 3회 · ' + clock(SURVIVE_240),
    title: '깐깐한 선별관',
    rewardStamps: 50,
    perk: { stat: 'attack', amount: 0.05, label: '공격력 +5%' },
    done: (s) => s.elapsedSec >= SURVIVE_240 && s.banishesUsed >= 3 && s.skipsUsed >= 3,
    progress: (s) => clock(s.elapsedSec) + ' / ' + clock(SURVIVE_240) +
      ' · 제외 ' + Math.min(3, s.banishesUsed) + '/3 · 건너뛰기 ' + Math.min(3, s.skipsUsed) + '/3',
    ratio: (s) => Math.min(ratio(s.elapsedSec, SURVIVE_240),
      ratio(s.banishesUsed, 3), ratio(s.skipsUsed, 3)),
  },
  {
    id: 'nova_drone_only',
    characterId: 'nova',
    name: '드론과 단 둘이',
    cond: '홀로그램 드론 하나만 쓰고 4분 버티기 — 다른 무기는 정중히 사양',
    target: '무기 1자루 · ' + clock(SURVIVE_240),
    title: '외톨이 근무왕',
    rewardStamps: 50,
    perk: { stat: 'haste', amount: 0.04, label: '공격 기다리는 시간 -4%' },
    done: (s) => s.elapsedSec >= SURVIVE_240 && s.maxWeapons === 1,
    progress: (s) => clock(s.elapsedSec) + ' / ' + clock(SURVIVE_240) +
      ' · 무기 ' + s.weapons + '자루(최대 ' + s.maxWeapons + '자루)',
    ratio: (s) => ratio(s.elapsedSec, SURVIVE_240),
    broken: (s) => (s.maxWeapons > 1 ? '이번 판에는 무기를 ' + s.maxWeapons + '자루 가져서 조건이 깨졌습니다' : ''),
  },
];

/** 배달원 id → 그 배달원의 숙련 의뢰 (없으면 null) */
export function masteryForCharacter(characterId: string): MasteryDef | null {
  return MASTERY_CONTRACTS.find((d) => d.characterId === characterId) ?? null;
}

/**
 * 그 배달원의 숙련 의뢰를 완료했으면 전용 퍼크를, 아직이면 null 을 돌려준다.
 * completed 는 저장된 mastery.completed (의뢰 id → 완료 시각) 그대로.
 */
export function masteryPerkForCharacter(
  characterId: string,
  completed: Record<string, string>,
): MasteryPerk | null {
  const def = masteryForCharacter(characterId);
  if (!def || !completed[def.id]) return null;
  return def.perk;
}

/** 배달원 순서(engine.json characters)대로 의뢰 목록을 돌려준다 — 목록 표시 순서용 */
export function orderedContracts(characterIds: readonly string[]): readonly MasteryDef[] {
  const out: MasteryDef[] = [];
  for (const id of characterIds) {
    const def = masteryForCharacter(id);
    if (def) out.push(def);
  }
  // 정의에만 있고 캐릭터 목록에 없는 의뢰(설정 변경 대비)도 뒤에 붙여 숨기지 않는다
  for (const def of MASTERY_CONTRACTS) if (!out.includes(def)) out.push(def);
  return out;
}
