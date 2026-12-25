import hqTileUrl from '../assets/bg-hq.png?url';
import hanyangTileUrl from '../assets/bg-hanyang.png?url';
import westTileUrl from '../assets/bg-west.png?url';
import harborTileUrl from '../assets/bg-harbor.png?url';
import orbitTileUrl from '../assets/bg-orbit.png?url';
import hqIllustUrl from '../assets/bg-illust-hq.webp?url';
import hanyangIllustUrl from '../assets/bg-illust-hanyang.webp?url';
import westIllustUrl from '../assets/bg-illust-west.webp?url';
import harborIllustUrl from '../assets/bg-illust-harbor.webp?url';
import orbitIllustUrl from '../assets/bg-illust-orbit.webp?url';
import hqEdgeUrl from '../assets/bg-edge-hq.webp?url';
import hanyangEdgeUrl from '../assets/bg-edge-hanyang.webp?url';
import westEdgeUrl from '../assets/bg-edge-west.webp?url';
import harborEdgeUrl from '../assets/bg-edge-harbor.webp?url';
import orbitEdgeUrl from '../assets/bg-edge-orbit.webp?url';
import type { StagePattern } from '../game/Stages';

/**
 * [MODULE: src/render/FloorTiles.ts]
 * 스테이지 5맵 배경(바닥) 레이어 — PR #115·#116 타일 + PR #169 안 3(일러스트 언더레이 · 엣지 프레임).
 *  - hq(시간 우체국 본관) = post 「bg-hq.png」 · hanyang(조선 한양 거리) = hanok 「bg-hanyang.png」
 *    · west(서부 황야) = desert 「bg-west.png」 · harbor(대항해 항구) = harbor 「bg-harbor.png」
 *    · orbit(미래 궤도 우체국) = orbit 「bg-orbit.png」.
 *  - 타일 384px = 격자 3셀(128px×3)이라 타일 경계가 격자선과 정렬된다. PR #169에서 안 2 medium 디테일을
 *    256색 팔레트로 양자화해 같은 파일명으로 교체했다(크기·정렬 그대로).
 *  - 일러스트 언더레이 「bg-illust-{map}.webp」(1280×720): 맵 선택 배너 아트를 그 맵 바닥색 평균 밝기에 맞춰
 *    보정(평균 보존 · 대비 k=1.9, west는 k=1.6 · 약한 블러)한 수채화 벽화. 타일 아래에 화면 기준 cover로 깐다.
 *  - 엣지 프레임 「bg-edge-{map}.webp」(1280×720 RGBA): 소인 링·물결·우표 테두리 등 가장자리 디테일만 담은
 *    16:9 프레임(가운데 50% 반경은 비어 있음). 타일·격자·비네트 위에 덮는다.
 *  - 이미지 로드 전·실패 시 getter가 null을 반환한다 → GameScene이 기존 절차적 bakeFloorPattern()(192px 획 패턴)을
 *    폴백으로 쓰고, 일러스트·엣지 프레임은 조용히 건너뛴다.
 *  - 타일은 밝은 파스텔·저채도·저대비로 맞춰 적·탄·아이템이 묻히지 않게 했다
 *    (제작 원본·가공 스크립트: work/pr115-assets/·work/pr116-assets/·work/ingame-bg-drafts/·work/ingame-bg-an3-assets/, git 밖).
 */
const URLS: Record<StagePattern, string> = {
  post: hqTileUrl,
  hanok: hanyangTileUrl,
  desert: westTileUrl,
  harbor: harborTileUrl,
  orbit: orbitTileUrl,
};

const ILLUST_URLS: Record<StagePattern, string> = {
  post: hqIllustUrl,
  hanok: hanyangIllustUrl,
  desert: westIllustUrl,
  harbor: harborIllustUrl,
  orbit: orbitIllustUrl,
};

const EDGE_URLS: Record<StagePattern, string> = {
  post: hqEdgeUrl,
  hanok: hanyangEdgeUrl,
  desert: westEdgeUrl,
  harbor: harborEdgeUrl,
  orbit: orbitEdgeUrl,
};

/** 타일 한 변 기본 크기(px) — 실제 사용 시에는 img.naturalWidth 를 우선한다 */
export const FLOOR_TILE_SIZE = 384;

/** PR #169 안 3 — 보강 타일 불투명도(일러스트 언더레이 위에 옅게 덮어 격자·디테일을 남긴다) */
export const FLOOR_TILE_ALPHA = 0.6;
/** PR #169 안 3 — 격자선 불투명도 */
export const FLOOR_GRID_ALPHA = 0.95;
/** PR #169 안 3 — 가장자리 비네트 색(#241a10)과 모서리 최대 불투명도(중앙 45% 반경은 투명) */
export const FLOOR_VIGNETTE_COLOR = '36, 26, 16';
export const FLOOR_VIGNETTE_MAX_ALPHA = 0.1;

/**
 * PR #169 안 3 — 맵별 가독성 튜닝(시안 검수 결과).
 *  - illustAlpha: 일러스트 언더레이 불투명도. hq·hanyang은 시안과 같은 0.42.
 *    west(노란 픽업 대비 하락 보완)·harbor(복잡한 그림 완화)·orbit(원래 경계 대비가 낮음)는 더 옅게.
 *  - edgeAlpha: 가로 화면 엣지 프레임 불투명도(시안과 동일 1.0).
 *  - edgeAlphaPortrait: 세로(모바일) 화면에서의 엣지 프레임 배율 — 좁은 화면 중앙이 복잡해지지 않게 약화.
 */
export interface FloorLayerTuning {
  illustAlpha: number;
  edgeAlpha: number;
  edgeAlphaPortrait: number;
}

export const FLOOR_LAYER_TUNING: Record<StagePattern, FloorLayerTuning> = {
  post: { illustAlpha: 0.42, edgeAlpha: 1, edgeAlphaPortrait: 0.55 },
  hanok: { illustAlpha: 0.42, edgeAlpha: 1, edgeAlphaPortrait: 0.55 },
  desert: { illustAlpha: 0.32, edgeAlpha: 1, edgeAlphaPortrait: 0.55 },
  harbor: { illustAlpha: 0.32, edgeAlpha: 1, edgeAlphaPortrait: 0.55 },
  orbit: { illustAlpha: 0.28, edgeAlpha: 1, edgeAlphaPortrait: 0.55 },
};

/** 맵별 이미지 세트 — 생성 시 1회 로드하고 실패하면 1회만 재시도, 미로드·실패면 null */
class LazyImageSet {
  private readonly imgs: Partial<Record<StagePattern, HTMLImageElement>> = {};
  private readonly retried: Partial<Record<StagePattern, boolean>> = {};

  constructor(urls: Record<StagePattern, string>) {
    for (const pattern of Object.keys(urls) as StagePattern[]) {
      const url = urls[pattern];
      const img = new Image();
      img.onerror = () => {
        if (this.retried[pattern]) return;
        this.retried[pattern] = true;
        img.src = url + (url.includes('?') ? '&' : '?') + 'retry=1';
      };
      img.src = url;
      this.imgs[pattern] = img;
    }
  }

  ready(pattern: StagePattern): HTMLImageElement | null {
    const img = this.imgs[pattern];
    if (!img || !img.complete || img.naturalWidth <= 0) return null;
    return img;
  }
}

export class FloorTileSheet {
  private readonly tiles = new LazyImageSet(URLS);
  private readonly illusts = new LazyImageSet(ILLUST_URLS);
  private readonly edges = new LazyImageSet(EDGE_URLS);

  /** 로드 완료된 타일 이미지 — 미로드·실패면 null(호출측이 절차 패턴 폴백) */
  image(pattern: StagePattern): HTMLImageElement | null {
    return this.tiles.ready(pattern);
  }

  /** 로드 완료된 일러스트 언더레이(bg-illust-*.webp) — 미로드·실패면 null(건너뜀) */
  illustration(pattern: StagePattern): HTMLImageElement | null {
    return this.illusts.ready(pattern);
  }

  /** 로드 완료된 가장자리 디테일 프레임(bg-edge-*.webp) — 미로드·실패면 null(건너뜀) */
  edgeFrame(pattern: StagePattern): HTMLImageElement | null {
    return this.edges.ready(pattern);
  }
}
