import stampsUrl from '../assets/exp-stamps.png?url';
import atlasData from '../assets/exp-stamps.json';

/* =========================================================================
   [MODULE: src/render/ExpStampIcons.ts]
   적이 떨어뜨리는 경험치 우표 아이콘 아틀라스(exp-stamps.png 512×256, 128px 셀 4열×2행).

   - 표시 전용 모듈: 경험치 값·픽업/자석 반경·스폰 규칙 등 시뮬레이션을 건드리지 않는다.
   - kind 인덱스(0..7) ↔ 프레임 이름은 아래 EXP_STAMP_IDS 순서와 1:1.
       일반 1점 letter · 2점 photo(찢어진 사진) · 3점 ink(기본)
       적 enemyId 전용 매핑 — 스팸 전단지 flyer · 봉인 왁스/문서 세단기 registered ·
       만료 우표/연체 독촉장 letter · 폭주 분류 카트 express · 깨진 모래시계 librarian
       엘리트 15점 registered · 20점 express
       보스 40점 ~ 80점 (returnking · librarian 도안을 enemyId 별로 매핑; 분류기 골렘 registered · 보관소 감시자 librarian)
   - 이미지가 아직 로드되지 않았거나 kind 가 EXP_STAMP_NONE 이면 false 를 돌려
     호출측이 기존 절차 사각형 스프라이트(SPRITE_ID.STAMP_BASE + tier)로 그린다.
   - 핫패스에서 객체 생성·문자열 조합 없음: 표 조회 + drawImage 1회.
   ========================================================================= */

const CELL = 128;

/** kind 인덱스 → 아틀라스 프레임 이름 (순서 고정) */
export const EXP_STAMP_IDS = [
  'letter', 'photo', 'ink', 'registered', 'express', 'returnking', 'librarian', 'flyer'
] as const;

/** 아이콘 없음(폴백) 표식 — StampPool.kind 초기값 */
export const EXP_STAMP_NONE = 255;

/** kind 인덱스별 표시 크기(논리 px · 시야 2배 월드 기준). 일반 36 / 엘리트 42 / 보스 48 (판정·픽업 반경은 불변) */
const SIZES = [36, 36, 36, 42, 42, 48, 48, 36];

interface StampFrame { col: number; row: number }
interface StampAtlas {
  image: string;
  cell: number;
  cols: number;
  rows: number;
  frames: Record<string, StampFrame>;
}

const ATLAS = atlasData as StampAtlas;

/**
 * 적 경험치 값 → 아이콘 kind 인덱스.
 * engine.json 의 적 exp 값만 1:1 로 매핑하고, 그 밖의 값은 EXP_STAMP_NONE(기존 tier 폴백).
 */
export function expStampKindForExp(expValue: number): number {
  switch (expValue) {
    case 1: return 0;   // letter
    case 2: return 1;   // photo
    case 3: return 2;   // ink
    case 15: return 3;  // registered
    case 20: return 4;  // express
    case 60: return 5;  // returnking
    case 80: return 6;  // librarian
    default: return EXP_STAMP_NONE;
  }
}

/**
 * 적 종류 기반 아이콘 kind 인덱스 (표시 전용).
 * 일반 적 스팸 전단지(exp 2)는 찢어진 사진(exp 2)과 값이 같지만 전용 도안 flyer(7)로 구분한다.
 * 새 적·보스 중 경험치 값만으로는 구분되지 않는 종류는 enemyId 로 도안을 고정한다.
 * 그 밖의 적·엘리트는 기존 경험치 값 매핑 그대로.
 */
export function expStampKindForEnemy(enemyId: string, expValue: number): number {
  switch (enemyId) {
    case 'spam_flyer': return 7;      // flyer — 메가폰
    case 'sealed_wax': return 3;      // registered — 붉은 봉인 씰
    case 'expired_stamp': return 0;   // letter — 우표가 붙은 편지
    case 'runaway_cart': return 4;    // express — 빠른 분류 카트
    case 'overdue_notice': return 0;  // letter — 붉은 독촉장
    case 'shredder_mite': return 3;   // registered — 묵직한 철제 세단기
    case 'broken_hourglass': return 6; // librarian — 모래시계
    case 'janggye_scroll': return 0;    // letter — 장계 두루마리
    case 'meokmul_dokkaebi': return 2;  // ink — 먹물 도깨비
    case 'runaway_pabalma': return 4;   // express — 빠른 파발마
    case 'beacon_ember': return 3;      // registered — 붉은 불씨 봉화
    case 'wanted_poster': return 1;     // photo — 현상수배지
    case 'tumble_mail': return 0;       // letter — 우편 뭉치
    case 'cactus_parcel': return 3;     // registered — 선인장 소포
    case 'steam_loco_mob': return 4;    // express — 증기 기관차
    case 'bottle_mail': return 0;        // letter — 유리병 편지
    case 'barnacle_parcel': return 3;   // registered — 따개비 소포
    case 'compass_crab': return 4;      // express — 나침반 꽃게
    case 'cannon_beacon': return 1;     // photo — 항해 신호탄
    case 'data_packet': return 7;       // flyer — 데이터 패킷(신호)
    case 'spam_drone': return 7;        // flyer — 광고 드론(메가폰)
    case 'quarantine_bot': return 3;    // registered — 검역 봇
    case 'chrono_glitch': return 6;     // librarian — 시간 균열체(모래시계)
    case 'sorting_golem': return 3;   // registered — 분류 도장
    case 'archive_warden': return 6;  // librarian — 보관서·모래시계
    default: return expStampKindForExp(expValue);
  }
}

/** 아틀라스 프레임 이름 목록 (검증·디버그용) */
export function expStampIds(): string[] {
  return Object.keys(ATLAS.frames);
}

/** 아틀라스 이미지 URL (검증·디버그용) */
export function expStampUrl(): string {
  return stampsUrl;
}

export class ExpStampSheet {
  /** 아이콘 이미지 로드 완료 — false 면 호출측이 기존 스프라이트로 그린다 */
  ready = false;
  private readonly img: HTMLImageElement;
  private retried = false;
  /** kind 인덱스별 프레임 원점 (프레임이 없으면 has = 0) */
  private readonly sx: Int16Array;
  private readonly sy: Int16Array;
  private readonly has: Uint8Array;

  constructor() {
    const cell = ATLAS.cell;
    if (cell !== CELL) {
      throw new Error('[exp-stamps.json] 셀 크기 불일치: ' + cell + ' != ' + CELL);
    }
    const n = EXP_STAMP_IDS.length;
    const imgW = ATLAS.cols * cell;
    const imgH = ATLAS.rows * cell;
    this.sx = new Int16Array(n);
    this.sy = new Int16Array(n);
    this.has = new Uint8Array(n);
    for (let k = 0; k < n; k++) {
      const frame = ATLAS.frames[EXP_STAMP_IDS[k]];
      if (!frame) continue;
      const x = frame.col * CELL;
      const y = frame.row * CELL;
      if (x < 0 || y < 0 || x + CELL > imgW || y + CELL > imgH) continue;
      this.sx[k] = x;
      this.sy[k] = y;
      this.has[k] = 1;
    }

    this.img = new Image();
    this.img.onload = () => { this.ready = true; };
    this.img.onerror = () => {
      // 1회만 캐시 우회 재시도 — 그래도 실패하면 절차 사각형으로 계속 플레이한다.
      if (this.retried) {
        console.warn('[exp-stamps.png] 경험치 우표 아이콘 로드 실패 — 기본 사각형 우표로 표시합니다.');
        return;
      }
      this.retried = true;
      this.img.src = stampsUrl + (stampsUrl.includes('?') ? '&' : '?') + 'retry=1';
    };
    this.img.src = stampsUrl;
  }

  /**
   * 화면 좌표(sx, sy = 우표 중심)에 경험치 우표 아이콘 하나를 그린다.
   * @returns true = 이 우표를 처리했다(그렸거나 화면 밖). false = 폴백 스프라이트로 그려야 한다.
   */
  draw(ctx: CanvasRenderingContext2D, kind: number, sx: number, sy: number,
    lw: number, lh: number): boolean {
    if (!this.ready) return false;
    if (kind < 0 || kind >= this.has.length || this.has[kind] === 0) return false;
    const size = SIZES[kind];
    const half = size * 0.5;
    // 화면 밖 컬링 (기존 drawSprite 와 같은 방식)
    if (sx < -half || sx > lw + half || sy < -half || sy > lh + half) return true;
    ctx.drawImage(this.img, this.sx[kind], this.sy[kind], CELL, CELL,
      sx - half, sy - half, size, size);
    return true;
  }
}
