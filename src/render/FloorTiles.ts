import hqTileUrl from '../assets/bg-hq.png?url';
import hanyangTileUrl from '../assets/bg-hanyang.png?url';
import westTileUrl from '../assets/bg-west.png?url';
import harborTileUrl from '../assets/bg-harbor.png?url';
import orbitTileUrl from '../assets/bg-orbit.png?url';
import type { StagePattern } from '../game/Stages';

/**
 * [MODULE: src/render/FloorTiles.ts]
 * 스테이지 5맵 배경(바닥) 타일 — AI 일러스트 384×384 이음매 없는 반복 타일 (PR #115·#116).
 *  - hq(시간 우체국 본관) = post 「bg-hq.png」 · hanyang(조선 한양 거리) = hanok 「bg-hanyang.png」
 *    · west(서부 황야) = desert 「bg-west.png」 · harbor(대항해 항구) = harbor 「bg-harbor.png」
 *    · orbit(미래 궤도 우체국) = orbit 「bg-orbit.png」.
 *  - 384px = 격자 3셀(128px×3)이라 타일 경계가 격자선과 정렬된다.
 *  - 이미지 로드 전·실패 시 image()가 null을 반환한다 → GameScene이 기존 절차적
 *    bakeFloorPattern()(192px 획 패턴)을 폴백으로 쓴다.
 *  - 타일은 밝은 파스텔·저채도·저대비로 맞춰 적·탄·아이템이 묻히지 않게 했다
 *    (제작 원본·가공 스크립트: work/pr115-assets/·work/pr116-assets/, git 밖).
 */
const URLS: Record<StagePattern, string> = {
  post: hqTileUrl,
  hanok: hanyangTileUrl,
  desert: westTileUrl,
  harbor: harborTileUrl,
  orbit: orbitTileUrl,
};

/** 타일 한 변 기본 크기(px) — 실제 사용 시에는 img.naturalWidth 를 우선한다 */
export const FLOOR_TILE_SIZE = 384;

export class FloorTileSheet {
  private readonly imgs: Partial<Record<StagePattern, HTMLImageElement>> = {};
  private readonly retried: Partial<Record<StagePattern, boolean>> = {};

  constructor() {
    for (const pattern of Object.keys(URLS) as StagePattern[]) {
      const url = URLS[pattern];
      const img = new Image();
      img.onerror = () => {
        // 1회 재시도, 그래도 실패하면 조용히 절차적 폴백을 유지한다
        if (this.retried[pattern]) return;
        this.retried[pattern] = true;
        img.src = url + (url.includes('?') ? '&' : '?') + 'retry=1';
      };
      img.src = url;
      this.imgs[pattern] = img;
    }
  }

  /** 로드 완료된 타일 이미지 — 미로드·실패면 null(호출측이 절차 패턴 폴백) */
  image(pattern: StagePattern): HTMLImageElement | null {
    const img = this.imgs[pattern];
    if (!img || !img.complete || img.naturalWidth <= 0) return null;
    return img;
  }
}
