/**
 * [MODULE: src/game/Stages.ts]
 * 스테이지 5종 정의 (기획 v1.1 확정: 시간 우체국 본관 / 조선 한양 / 서부 황야 / 대항해 항구 / 미래 궤도 우체국).
 * - 배경 색감·바닥 패턴·BGM 음계와 적 구성(맵별 전용 일반 적)이 스테이지별로 다르다.
 * - PR #114: 일반 적 18종을 맵별로 완전 분리 — 본관 10종(hq 전용) · 조선 한양 4종 · 서부 황야 4종.
 * - PR #116: 대항해 항구 4종(18..21) · 미래 궤도 우체국 4종(22..25)을 더해 일반 적 26종으로 확장 —
 *   각 맵의 전용 적은 spawnWeightMul > 0, 다른 맵의 적은 0이라 스폰 추첨에서 절대 나오지 않는다.
 * - 해금 A안(Walter 확정 2026-12-13): 본관 10분 도달 → 한양, 한양 10분 도달 → 황야.
 *   PR #116에서 같은 규칙으로 황야 10분 도달 → 항구, 항구 10분 도달 → 궤도로 이어진다.
 * - 차등 방향: 한양=속도형(빠른 추격·돌진 위주, 이동속도 상향, 엘리트 앞당김),
 *   황야=물량·HP형(중장갑·고체력 위주, HP·스폰 간격 상향),
 *   항구=한 단계 위 종합형(속도·HP·물량 소폭 상향), 궤도=최상위 무대(전 항목 상향 + 엘리트 앞당김). 보스·엘리트는 모든 근무지 공통.
 */

import engineConfig from '../config/engine.json';
import type { SpawnEventDef } from '../config/types';

export type { SpawnEventDef, SpawnEventForm } from '../config/types';

export type StagePattern = 'post' | 'hanok' | 'desert' | 'harbor' | 'orbit';

export interface StageDef {
  id: string;
  name: string;
  era: string;
  desc: string;
  floor: string;
  tileLine: string;
  accent: string;
  pattern: StagePattern;
  /** BGM 루트 주파수(Hz)와 배율 음계 — WebAudio 절차 생성용 */
  bgmRootHz: number;
  bgmScale: readonly number[];
  /** 해금 조건: 이 스테이지에서 unlockReachSec 도달 시 해금 (null이면 기본 개방) */
  unlockAfterStageId: string | null;
  unlockReachSec: number;
  /**
   * 적 26종 스폰 가중 배율 — engine.json game.enemies 순서대로 곱한다 (spawnWeightMul[i] <= 0인 적은 스폰 제외).
   * 0..9 본관 10종(구겨진 편지·찢어진 사진·잉크 괴물·스팸 전단지·봉인 왁스 정령·만료 우표 유령·폭주 분류 카트·연체 독촉장·문서 세단기 괴물·깨진 모래시계 정령),
   * 10..13 조선 한양 4종(장계 두루마리·먹물 도깨비·폭주 파발마·봉수 불씨),
   * 14..17 서부 황야 4종(현상수배지·회전초 우편 뭉치·가시 선인장 소포·증기 기관차 몹),
   * 18..21 대항해 항구 4종(유리병 편지·따개비 소포·나침반 꽃게·항해 신호탄),
   * 22..25 미래 궤도 우체국 4종(데이터 패킷·광고 드론·검역 봇·시간 균열체).
   */
  spawnWeightMul: readonly number[];
  enemySpeedMul: number;
  enemyHpMul: number;
  /** 스폰 간격 배율 (낮을수록 물량 증가) */
  spawnIntervalMul: number;
  /** 첫 엘리트 등장 시점 배율 */
  eliteFirstMul: number;
  /** PR-B: 시간대 스폰 이벤트 (총량은 일반 스폰에서 차감) */
  events: readonly SpawnEventDef[];
}

export const STAGES: readonly StageDef[] = [
  {
    id: 'hq',
    name: '시간 우체국 본관',
    era: '입문 ★☆☆ · 본관',
    desc: '입문 추천 무대. 봉투와 도장이 가득한 시간 우체국 본관 홀입니다.',
    floor: '#EFE7D6',
    tileLine: '#DFD3BA',
    accent: 'rgba(180, 83, 9, 0.16)',
    pattern: 'post',
    bgmRootHz: 261.63, // C4
    bgmScale: [1, 1.125, 1.25, 1.5, 1.6667, 1.5, 1.25, 1.125],
    unlockAfterStageId: null,
    unlockReachSec: 0,
    // 본관 전용 10종 만 양수 — 다른 맵 전용 16종(10..25)은 0(스폰 제외)
    spawnWeightMul: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    enemySpeedMul: 1,
    enemyHpMul: 1,
    spawnIntervalMul: 1,
    eliteFirstMul: 1,
    events: (engineConfig.game.stageEvents.hq ?? []) as readonly SpawnEventDef[],
  },
  {
    id: 'hanyang',
    name: '조선 한양 거리',
    era: '보통 ★★☆ · 조선',
    desc: '빠른 적이 몰려오는 속도전 무대. 기와지붕과 돌담 사이 한양 골목입니다.',
    floor: '#E9E1CC',
    tileLine: '#CFC2A2',
    accent: 'rgba(49, 85, 110, 0.16)',
    pattern: 'hanok',
    bgmRootHz: 293.66, // D4
    bgmScale: [1, 1.125, 1.3333, 1.5, 1.7778, 1.5, 1.3333, 1.125],
    unlockAfterStageId: 'hq',
    unlockReachSec: 600,
    // 한양 전용 4종만 스폰(다른 맵 22종은 0) — 속도형: 장계 두루마리(빠른 추격)·폭주 파발마(돌진) ↑, 봉수 불씨(원거리) ↓
    spawnWeightMul: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1.5, 1.0, 1.3, 0.8, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    enemySpeedMul: 1.12,
    enemyHpMul: 1,
    spawnIntervalMul: 0.95,
    eliteFirstMul: 0.8,
    events: (engineConfig.game.stageEvents.hanyang ?? []) as readonly SpawnEventDef[],
  },
  {
    id: 'west',
    name: '서부 황야',
    era: '도전 ★★★ · 서부',
    desc: '적의 체력과 물량이 높은 도전 무대. 모래바람이 부는 서부 우편로입니다.',
    floor: '#F0D9AE',
    tileLine: '#DFC08C',
    accent: 'rgba(154, 91, 46, 0.18)',
    pattern: 'desert',
    bgmRootHz: 220.0, // A3
    bgmScale: [1, 1.1892, 1.3348, 1.4983, 1.7818, 1.4983, 1.3348, 1.1892],
    unlockAfterStageId: 'hanyang',
    unlockReachSec: 600,
    // 서부 황야 전용 4종만 스폰(다른 맵 22종은 0) — 물량·HP형: 가시 선인장 소포·현상수배지·회전초 우편 뭉치 ↑, 증기 기관차 몹 ↓
    spawnWeightMul: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1.3, 1.2, 1.5, 0.9, 0, 0, 0, 0, 0, 0, 0, 0],
    enemySpeedMul: 1,
    enemyHpMul: 1.15,
    spawnIntervalMul: 0.85,
    eliteFirstMul: 1,
    events: (engineConfig.game.stageEvents.west ?? []) as readonly SpawnEventDef[],
  },
  {
    id: 'harbor',
    name: '대항해 항구',
    era: '상급 ★★★★ · 항구',
    desc: '짭짤한 바닷바람과 나침반 소리가 울리는 대항해 시대 항구 부두입니다.',
    floor: '#DFEAEB',
    tileLine: '#C3D3D6',
    accent: 'rgba(34, 92, 110, 0.16)',
    pattern: 'harbor',
    bgmRootHz: 196.0, // G3
    bgmScale: [1, 1.1225, 1.3348, 1.4983, 1.6818, 1.4983, 1.3348, 1.1225],
    unlockAfterStageId: 'west',
    unlockReachSec: 600,
    // 대항해 항구 전용 4종만 스폰(다른 맵 22종은 0) — 한 단계 위 종합형: 유리병 편지(빠른 추격)·나침반 꽃게(돌진) ↑, 항해 신호탄(원거리)·따개비 소포 ↓
    spawnWeightMul: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1.4, 1.0, 1.3, 0.85, 0, 0, 0, 0],
    enemySpeedMul: 1.08,
    enemyHpMul: 1.25,
    spawnIntervalMul: 0.85,
    eliteFirstMul: 0.9,
    events: (engineConfig.game.stageEvents.harbor ?? []) as readonly SpawnEventDef[],
  },
  {
    id: 'orbit',
    name: '미래 궤도 우체국',
    era: '최상 ★★★★★ · 미래',
    desc: '무중력 레일과 데이터 패킷이 오가는 최상위 궤도 우편 정거장입니다.',
    floor: '#E3E7F0',
    tileLine: '#C7CFDF',
    accent: 'rgba(67, 76, 138, 0.15)',
    pattern: 'orbit',
    bgmRootHz: 329.63, // E4
    bgmScale: [1, 1.1892, 1.3348, 1.5874, 1.7818, 1.5874, 1.3348, 1.1892],
    unlockAfterStageId: 'harbor',
    unlockReachSec: 600,
    // 미래 궤도 우체국 전용 4종만 스폰(다른 맵 22종은 0) — 최상위 무대: 데이터 패킷·광고 드론·시간 균열체 ↑, 검역 봇(중장갑) ↓
    spawnWeightMul: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1.5, 1.1, 0.9, 1.2],
    enemySpeedMul: 1.15,
    enemyHpMul: 1.35,
    spawnIntervalMul: 0.80,
    eliteFirstMul: 0.8,
    events: (engineConfig.game.stageEvents.orbit ?? []) as readonly SpawnEventDef[],
  },
];

/** 스테이지 id 목록의 단일 출처 — STAGES 정의에서 파생한다 (loadConfig 의 stageEvents 검증 등) */
export const STAGE_IDS: readonly string[] = STAGES.map((s) => s.id);

/**
 * 적 종류 수 = engine.json game.enemies.length (스폰 가중 추첨 순서와 같다).
 * spawnWeightMul은 이 순서대로 곱해지므로 길이가 다른 채로 배포되면 모든 적이
 * 기본 가중으로 나오거나 추첨이 어긋난다 — 조용한 밸런스 붕괴보다 즉시 실패가 낫다.
 */
const ENGINE_ENEMY_KINDS: number = engineConfig.game.enemies.length;

STAGES.forEach((stage) => {
  if (stage.spawnWeightMul.length !== ENGINE_ENEMY_KINDS) {
    throw new Error('[Stages] ' + stage.id + '.spawnWeightMul 길이 불일치: '
      + stage.spawnWeightMul.length + ' != engine.json game.enemies.length(' + ENGINE_ENEMY_KINDS + ')');
  }
  // 0:00 시작부터 빈 스폰이 없도록 unlockSec 0인 적이 최소 1종은 양수 배율로 있어야 한다
  let opener = false;
  for (let i = 0; i < ENGINE_ENEMY_KINDS; i++) {
    if (engineConfig.game.enemies[i].unlockSec === 0 && (stage.spawnWeightMul[i] ?? 0) > 0) opener = true;
  }
  if (!opener) {
    throw new Error('[Stages] ' + stage.id + ': unlockSec 0인 양수 배율 적이 없어 시작부터 적이 안 나오게 된다');
  }
  // 스테이지 시간대 이벤트가 그 맵에 없는(배율 0) 적을 부르지 않도록 정합 검증
  stage.events.forEach((ev, i) => {
    if ((stage.spawnWeightMul[ev.kind] ?? 0) <= 0) {
      throw new Error('[Stages] ' + stage.id + '.events[' + i + '].kind ' + ev.kind
        + ' 는 이 스테이지에 배치되지 않은 적이다 (spawnWeightMul 0)');
    }
  });
});
// 일반 적 26종은 정확히 한 스테이지에만 배치된다 (맵별 완전 분리)
engineConfig.game.enemies.forEach((e, i) => {
  const owners = STAGES.filter((s) => (s.spawnWeightMul[i] ?? 0) > 0).length;
  if (owners !== 1) {
    throw new Error('[Stages] enemies[' + i + '] (' + e.id + ') 은 정확히 한 스테이지에만 배치돼야 한다 (현재 ' + owners + '개)');
  }
});

export const STAGE_STORAGE_KEY = 'time_post_office_stage_v1';
export const STAGE_UNLOCK_STORAGE_KEY = 'time_post_office_stage_unlock_v1';
/** 이전 통합 소리 키 — 새 BGM/SFX 키가 없을 때 마이그레이션에만 쓴다. */
export const SOUND_STORAGE_KEY = 'time_post_office_sound_v1';
export const BGM_STORAGE_KEY = 'time_post_office_bgm_v1';
export const SFX_STORAGE_KEY = 'time_post_office_sfx_v1';
export const EFFECT_DIM_STORAGE_KEY = 'time_post_office_effect_dim_v1';
export const DAMAGE_NUMBER_STORAGE_KEY = 'time_post_office_damage_number_v1';
export const SCREEN_SHAKE_STORAGE_KEY = 'time_post_office_screen_shake_v1';
/** PR #122: 타격 연출 6종(히트스톱·비네트·미세 줌·스쿼시&스트레치·소인 파동/잔해·HUD 펀치) 온/오프 저장 키 */
export const JUICE_FX_STORAGE_KEY = 'time_post_office_juice_fx_v1';
