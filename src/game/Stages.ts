/**
 * [MODULE: src/game/Stages.ts]
 * MVP 스테이지 3종 정의 (기획 v1.1 확정: 시간 우체국 본관 / 조선 한양 / 서부 황야).
 * - 배경 색감·바닥 패턴·BGM 음계와 적 구성 차등(스폰 가중·속도·HP 배율)이 스테이지별로 다르다.
 * - 해금 A안(Walter 확정 2026-12-13): 본관 10분 도달 → 한양, 한양 10분 도달 → 황야.
 * - 차등 방향: 한양=속도형(찢어진 사진 비중·이동속도 상향, 엘리트 앞당김),
 *   황야=물량·HP형(스팸 전단지·잉크 괴물 비중, HP·스폰 간격 상향). 보스 HP·타이밍은 공통.
 */

import engineConfig from '../config/engine.json';
import type { SpawnEventDef } from '../config/types';

export type { SpawnEventDef, SpawnEventForm } from '../config/types';

export type StagePattern = 'post' | 'hanok' | 'desert';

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
  /** 적 10종(편지·사진·잉크·스팸·봉인 왁스·만료 우표·폭주 분류 카트·연체 독촉장·문서 세단기·깨진 모래시계) 스폰 가중 배율 — engine.json spawnWeight에 곱한다 */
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
    desc: '입문 추천 무대. 봉투와 소인이 가득한 시간 우체국 본관 홀입니다.',
    floor: '#EFE7D6',
    tileLine: '#DFD3BA',
    accent: 'rgba(180, 83, 9, 0.16)',
    pattern: 'post',
    bgmRootHz: 261.63, // C4
    bgmScale: [1, 1.125, 1.25, 1.5, 1.6667, 1.5, 1.25, 1.125],
    unlockAfterStageId: null,
    unlockReachSec: 0,
    spawnWeightMul: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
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
    // 한양(속도형): 찢어진 사진·만료 우표 유령·폭주 분류 카트(고속) 비중 ↑, 문서 세단기 괴물(중장갑) 비중 ↓
    spawnWeightMul: [0.7, 1.8, 1, 0.8, 1.0, 1.5, 1.6, 1.0, 0.6, 1.0],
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
    // [의도 확인] 잉크 괴물·스팸 전단지 해금 전인 초반 3분은 편지·사진 가중(0.8·0.7)을
    // 기본 1.0보다 낮춰 둔다. 황야는 물량형 스테이지라 스폰 간격(0.85)·HP(1.15)가 이미
    // 빡빡해서, 해금 전 3분을 상대적으로 가볍게 두어 초반 진입 장벽을 낮추려는 의도다.
    // (해금 후에는 1.6·1.9로 물량이 본격화) 수치는 현행 유지 — 밸런스 무변경.
    // 서부 황야(물량·HP형): 잉크 괴물·스팸 전단지·문서 세단기 괴물·깨진 모래시계 정령 비중 ↑, 만료 우표 유령 비중 ↓
    spawnWeightMul: [0.8, 0.7, 1.6, 1.9, 1.2, 0.8, 1.0, 1.2, 1.7, 1.4],
    enemySpeedMul: 1,
    enemyHpMul: 1.15,
    spawnIntervalMul: 0.85,
    eliteFirstMul: 1,
    events: (engineConfig.game.stageEvents.west ?? []) as readonly SpawnEventDef[],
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
