/**
 * [MODULE: src/game/Stages.ts]
 * MVP 스테이지 3종 정의 (기획 v1.1 확정: 시간 우체국 본관 / 조선 한양 / 서부 황야).
 * - 배경 색감·바닥 패턴과 BGM 음계만 스테이지별로 다르다.
 * - 적 구성·밸런스 수치는 건드리지 않는다 (밸런스 확정값 유지).
 */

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
}

export const STAGES: readonly StageDef[] = [
  {
    id: 'hq',
    name: '시간 우체국 본관',
    era: '본관',
    desc: '튜토리얼 겸 기본 무대. 봉투와 소인이 가득한 본관 홀.',
    floor: '#EFE7D6',
    tileLine: '#DFD3BA',
    accent: 'rgba(180, 83, 9, 0.16)',
    pattern: 'post',
    bgmRootHz: 261.63, // C4
    bgmScale: [1, 1.125, 1.25, 1.5, 1.6667, 1.5, 1.25, 1.125],
  },
  {
    id: 'hanyang',
    name: '조선 한양 거리',
    era: '조선',
    desc: '기와지붕과 돌담 사이를 달리는 한양의 골목.',
    floor: '#E9E1CC',
    tileLine: '#CFC2A2',
    accent: 'rgba(49, 85, 110, 0.16)',
    pattern: 'hanok',
    bgmRootHz: 293.66, // D4
    bgmScale: [1, 1.125, 1.3333, 1.5, 1.7778, 1.5, 1.3333, 1.125],
  },
  {
    id: 'west',
    name: '서부 황야',
    era: '서부',
    desc: '모래바람과 선인장이 반기는 황야의 우편로.',
    floor: '#F0D9AE',
    tileLine: '#DFC08C',
    accent: 'rgba(154, 91, 46, 0.18)',
    pattern: 'desert',
    bgmRootHz: 220.0, // A3
    bgmScale: [1, 1.1892, 1.3348, 1.4983, 1.7818, 1.4983, 1.3348, 1.1892],
  },
];

export const STAGE_STORAGE_KEY = 'time_post_office_stage_v1';
export const SOUND_STORAGE_KEY = 'time_post_office_sound_v1';
