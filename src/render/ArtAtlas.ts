import atlasUrl from '../assets/atlas-v2.png?url';
import atlasData from '../assets/atlas-v2.json';
import { ART_POSE } from './PoseAnim';

/* =========================================================================
   [MODULE: src/render/ArtAtlas.ts]
   실제 아트 아틀라스 v2 — 캐릭터 6종×4포즈 + 적(일반 26종·엘리트 2종·보스 8종)×2포즈 = 96프레임
   (2048×3072, 셀 256×256, 8열×12행, 256색 팔레트 + 알파).
   - 일반 적 26종 = 본관(시간 우체국 본관) 10종 + 조선 한양 4종 + 서부 황야 4종 + 대항해 항구 4종 + 미래 궤도 우체국 4종, 맵별 전용 스폰.
     8행(y=1792)=조선 한양 4종, 9행(y=2048)=서부 황야 4종, 10행(y=2304)=대항해 항구 4종(PR #116), 11행(y=2560)=미래 궤도 우체국 4종(PR #116),
     12행(y=2816)=맵별 13:00 최종 보스 4종(통금 파발대감·황야 특급 기관장·폭풍의 우편선장·영원의 우체국장, PR #127).
   - 프레임 좌표·셀 원점은 atlas-v2.json 단일 출처 (아트 합성 산출물 그대로).
   - 렌더는 trim이 아니라 **셀(256×256) 기준**이다:
       배율 = 표시 높이 ÷ 해당 개체 Pose1 trim 높이
       Pose1 trim 하단(셀 y240)·중심 x128이 기존 표시 중심/발밑에 오도록 셀 전체를 그린다.
     셀을 통째로 그리므로 포즈 간 상대 크기·오프셋이 그대로 유지된다.
   - 이미지 로드 전(ready=false)에는 호출측이 플레이스홀더로 폴백한다.
   - 로드 실패·무응답은 재시도 후 failed로 표면화하고, retry()로 다시 시도할 수 있다.
   - 렌더 핫패스: 테이블 조회 + drawImage만, 할당 없음.
     좌우 반전은 save/scale(-1,1)/restore (반전 개체에만 적용).
   - 피격 플래시: 흰색 실루엣을 미리 베이킹해 두고 교체 출력.
   ========================================================================= */

// id 순서 = engine.json characters/enemies/bosses 순서와 일치해야 한다.
// 엘리트는 전용 아트 2종을 eliteCount 패리티로 번갈아 쓴다 (GameScene).
// 일반 적 26종은 모두 고유 아트를 쓰고, 엘리트 2종(반송된 소포·녹슨 우체통)도 자기 전용 프레임만 쓴다.
export const ART_ID = {
  CHARACTER_BASE: 0, // 0..5 민준/한결/제시/엘리자베스/레코/노바
  ENEMY_BASE: 6,     // 6..31 본관 10종 + 조선 한양 4종 + 서부 황야 4종 + 대항해 항구 4종(bottle_mail..cannon_beacon) + 미래 궤도 우체국 4종(data_packet..chrono_glitch)
  ELITE_BASE: 32,    // 32..33 반송된 소포/녹슨 우체통
  BOSS_BASE: 34,     // 34..41 분류기 골렘/반송왕/보관소 감시자/망각의 사서 + 맵별 최종 보스 4종(PR #127)
  COUNT: 42
};

const CELL = 256;
const POSE_COUNT = ART_POSE.COUNT;
/**
 * 로드 무응답 판정 시간 — 이 시간 동안 onload·onerror가 모두 없으면 타임아웃으로 본다.
 * 아틀라스는 2048×1792 PNG 한 장이라 느린 모바일 회선에서 15초를 넘기는 경우가 있다.
 * 30~45초 범위에서 40초로 둔다 (타임아웃 재시도 1회 포함 최악 80초).
 */
const LOAD_TIMEOUT_MS = 40000;
/** onerror(404·디코드 실패) 캐시 우회 재시도 최대 횟수 */
const ERROR_RETRY_MAX = 2;
/** 무응답 타임아웃 재시도 최대 횟수 — 재시도 1회 후 실패를 표면화한다 */
const TIMEOUT_RETRY_MAX = 1;

/**
 * 개체별 포즈 프레임 이름 (ART_ID 순서). 열 순서 = ART_POSE.
 * 적(일반·엘리트·보스)은 기본·이동 2포즈만 있으므로 공격·피격 열은 기본 포즈를 재사용한다.
 */
const OBJECT_FRAMES: readonly (readonly [string, string, string, string])[] = [
  ['minjun-pose1-unified', 'minjun-pose2', 'minjun-pose3', 'minjun-pose4'],
  ['hangyeol-pose1', 'hangyeol-pose2', 'hangyeol-pose3', 'hangyeol-pose4'],
  ['jessie-pose1', 'jessie-pose2', 'jessie-pose3', 'jessie-pose4'],
  ['elizabeth-pose1', 'elizabeth-pose2', 'elizabeth-pose3', 'elizabeth-pose4'],
  ['reko-pose1', 'reko-pose2', 'reko-pose3', 'reko-pose4'],
  ['nova-pose1', 'nova-pose2', 'nova-pose3', 'nova-pose4'],
  ['enemy1-crumpled-letter', 'enemy1-crumpled-letter-move',
    'enemy1-crumpled-letter', 'enemy1-crumpled-letter'],
  ['enemy2-torn-photo', 'enemy2-torn-photo-move',
    'enemy2-torn-photo', 'enemy2-torn-photo'],
  ['enemy3-ink-monster', 'enemy3-ink-monster-move',
    'enemy3-ink-monster', 'enemy3-ink-monster'],
  ['enemy4-spam-flyer', 'enemy4-spam-flyer-move',
    'enemy4-spam-flyer', 'enemy4-spam-flyer'],
  ['enemy11-sealed-wax', 'enemy11-sealed-wax-move',
    'enemy11-sealed-wax', 'enemy11-sealed-wax'],
  ['enemy12-expired-stamp', 'enemy12-expired-stamp-move',
    'enemy12-expired-stamp', 'enemy12-expired-stamp'],
  ['enemy13-runaway-cart', 'enemy13-runaway-cart-move',
    'enemy13-runaway-cart', 'enemy13-runaway-cart'],
  ['enemy14-overdue-notice', 'enemy14-overdue-notice-move',
    'enemy14-overdue-notice', 'enemy14-overdue-notice'],
  ['enemy15-shredder-mite', 'enemy15-shredder-mite-move',
    'enemy15-shredder-mite', 'enemy15-shredder-mite'],
  ['enemy16-broken-hourglass', 'enemy16-broken-hourglass-move',
    'enemy16-broken-hourglass', 'enemy16-broken-hourglass'],
  // PR #114 — 조선 한양 전용 4종(8행 y=1792)
  ['enemy17-janggye-scroll', 'enemy17-janggye-scroll-move',
    'enemy17-janggye-scroll', 'enemy17-janggye-scroll'],
  ['enemy18-meokmul-dokkaebi', 'enemy18-meokmul-dokkaebi-move',
    'enemy18-meokmul-dokkaebi', 'enemy18-meokmul-dokkaebi'],
  ['enemy19-runaway-pabalma', 'enemy19-runaway-pabalma-move',
    'enemy19-runaway-pabalma', 'enemy19-runaway-pabalma'],
  ['enemy20-beacon-ember', 'enemy20-beacon-ember-move',
    'enemy20-beacon-ember', 'enemy20-beacon-ember'],
  // PR #114 — 서부 황야 전용 4종(9행 y=2048)
  ['enemy21-wanted-poster', 'enemy21-wanted-poster-move',
    'enemy21-wanted-poster', 'enemy21-wanted-poster'],
  ['enemy22-tumble-mail', 'enemy22-tumble-mail-move',
    'enemy22-tumble-mail', 'enemy22-tumble-mail'],
  ['enemy23-cactus-parcel', 'enemy23-cactus-parcel-move',
    'enemy23-cactus-parcel', 'enemy23-cactus-parcel'],
  ['enemy24-steam-loco-mob', 'enemy24-steam-loco-mob-move',
    'enemy24-steam-loco-mob', 'enemy24-steam-loco-mob'],
  // PR #116 — 대항해 항구 전용 4종(10행 y=2304)
  ['enemy25-bottle-mail', 'enemy25-bottle-mail-move',
    'enemy25-bottle-mail', 'enemy25-bottle-mail'],
  ['enemy26-barnacle-parcel', 'enemy26-barnacle-parcel-move',
    'enemy26-barnacle-parcel', 'enemy26-barnacle-parcel'],
  ['enemy27-compass-crab', 'enemy27-compass-crab-move',
    'enemy27-compass-crab', 'enemy27-compass-crab'],
  ['enemy28-cannon-beacon', 'enemy28-cannon-beacon-move',
    'enemy28-cannon-beacon', 'enemy28-cannon-beacon'],
  // PR #116 — 미래 궤도 우체국 전용 4종(11행 y=2560)
  ['enemy29-data-packet', 'enemy29-data-packet-move',
    'enemy29-data-packet', 'enemy29-data-packet'],
  ['enemy30-spam-drone', 'enemy30-spam-drone-move',
    'enemy30-spam-drone', 'enemy30-spam-drone'],
  ['enemy31-quarantine-bot', 'enemy31-quarantine-bot-move',
    'enemy31-quarantine-bot', 'enemy31-quarantine-bot'],
  ['enemy32-chrono-glitch', 'enemy32-chrono-glitch-move',
    'enemy32-chrono-glitch', 'enemy32-chrono-glitch'],
  ['enemy5-returned-parcel', 'enemy5-returned-parcel-move',
    'enemy5-returned-parcel', 'enemy5-returned-parcel'],
  ['enemy6-rusty-mailbox', 'enemy6-rusty-mailbox-move',
    'enemy6-rusty-mailbox', 'enemy6-rusty-mailbox'],
  ['enemy9-sorting-golem', 'enemy9-sorting-golem-move',
    'enemy9-sorting-golem', 'enemy9-sorting-golem'],
  ['enemy7-king-of-return', 'enemy7-king-of-return-move',
    'enemy7-king-of-return', 'enemy7-king-of-return'],
  ['enemy10-archive-warden', 'enemy10-archive-warden-move',
    'enemy10-archive-warden', 'enemy10-archive-warden'],
  ['enemy8-librarian-of-oblivion', 'enemy8-librarian-of-oblivion-move',
    'enemy8-librarian-of-oblivion', 'enemy8-librarian-of-oblivion'],
  // PR #127 — 맵별 13:00 최종 보스 4종(12행 y=2816)
  ['enemy33-curfew-pabaldaegam', 'enemy33-curfew-pabaldaegam-move',
    'enemy33-curfew-pabaldaegam', 'enemy33-curfew-pabaldaegam'],
  ['enemy34-prairie-express-conductor', 'enemy34-prairie-express-conductor-move',
    'enemy34-prairie-express-conductor', 'enemy34-prairie-express-conductor'],
  ['enemy35-storm-post-captain', 'enemy35-storm-post-captain-move',
    'enemy35-storm-post-captain', 'enemy35-storm-post-captain'],
  ['enemy36-eternal-postmaster', 'enemy36-eternal-postmaster-move',
    'enemy36-eternal-postmaster', 'enemy36-eternal-postmaster']
];

/** 아틀라스가 정확히 덮어야 하는 고유 프레임 수 — 캐릭터 24 + 일반 적 52 + 엘리트 4 + 보스 16 = 96 */
const UNIQUE_FRAME_COUNT = 96;

interface AtlasFrame {
  x: number; y: number; w: number; h: number;
  /** 셀 원점 [x, y, 256, 256] */
  cell: number[];
}

/** 아틀라스 원본 이미지 URL·크기 (도감의 <img> 크롭용 — 이미지 로드와 무관하게 참조 가능) */
export const ATLAS_V2_URL = atlasUrl;
export const ATLAS_V2_WIDTH = atlasData.size[0];
export const ATLAS_V2_HEIGHT = atlasData.size[1];

export interface AtlasFrameRect {
  x: number; y: number; w: number; h: number;
}

/** 프레임 이름(예: enemy1-crumpled-letter, char-pose1)의 trim 영역 — 없으면 null */
export function getAtlasFrameRect(frameName: string): AtlasFrameRect | null {
  const f = (atlasData.frames as Record<string, AtlasFrame>)[frameName];
  return f ? { x: f.x, y: f.y, w: f.w, h: f.h } : null;
}

/** 배달원 idx(engine.json characters 순서)의 기본 포즈(IDLE) trim 영역 — 초상 잘라내기용 */
export function characterIdleFrameRect(idx: number): AtlasFrameRect | null {
  const names = OBJECT_FRAMES[idx];
  if (!names) return null;
  return getAtlasFrameRect(names[ART_POSE.IDLE]);
}

export class ArtAtlas {
  ready = false;
  /** 로드 최종 실패 (재시도 소진) — 호출측이 사용자에게 표시해야 한다 */
  failed = false;
  /** ready/failed 상태 변경 알림 (시작 버튼 게이팅용) */
  onStateChange: (() => void) | null = null;
  /** onerror 재시도 횟수 (onload에서 0으로 리셋) */
  private retries = 0;
  /** 무응답 타임아웃 횟수 (onload·retry()에서 0으로 리셋) */
  private timeouts = 0;
  /** 캐시 우회 쿼리용 로드 시퀀스 — 같은 URL 재요청이 캐시에 먹히지 않게 한다 */
  private loadSeq = 0;
  /** 로드 타임아웃 타이머 (한 번에 최대 1개만 살아 있다) */
  private timer: number | null = null;
  private readonly img: HTMLImageElement;
  private flashSource: CanvasImageSource | null = null;
  /** 플래시 베이킹 캔버스 내 셀 원점 (적 32프레임만, -1 = 베이킹 없음) */
  private readonly flashSx = new Int16Array(ART_ID.COUNT * POSE_COUNT).fill(-1);
  private readonly flashSy = new Int16Array(ART_ID.COUNT * POSE_COUNT).fill(-1);
  /** (id * POSE_COUNT + pose) → 셀 원점 */
  private readonly sx = new Int16Array(ART_ID.COUNT * POSE_COUNT);
  private readonly sy = new Int16Array(ART_ID.COUNT * POSE_COUNT);
  /** 표시 높이 ÷ Pose1 trim 높이 (셀 배율) */
  private readonly invIdleH = new Float32Array(ART_ID.COUNT);
  /** Pose1 trim 중심 x / 하단 y 의 셀 내 좌표 */
  private readonly anchorX = new Float32Array(ART_ID.COUNT);
  private readonly anchorY = new Float32Array(ART_ID.COUNT);

  /**
   * expectedIdle: ART_ID 순서의 기본 포즈 프레임 이름
   * (engine.json artFrame + eliteArtFrames). 순서 불일치는 즉시 에러.
   */
  constructor(expectedIdle: readonly string[]) {
    if (expectedIdle.length !== ART_ID.COUNT) {
      throw new Error('[atlas-v2.json] artFrame 목록 길이가 ' + ART_ID.COUNT + '이 아닙니다: ' + expectedIdle.length);
    }
    const frames = atlasData.frames as Record<string, AtlasFrame>;
    const imgW = atlasData.size[0]; const imgH = atlasData.size[1];
    const seen = new Set<string>();
    for (let id = 0; id < ART_ID.COUNT; id++) {
      const names = OBJECT_FRAMES[id];
      const expected = expectedIdle[id];
      if (expected !== names[ART_POSE.IDLE]) {
        throw new Error('[engine.json] artFrame 순서 불일치 id=' + id +
          ': ' + expected + ' != ' + names[ART_POSE.IDLE]);
      }
      for (let pose = 0; pose < POSE_COUNT; pose++) {
        const name = names[pose];
        const f = frames[name];
        if (!f) throw new Error('[atlas-v2.json] 프레임 누락: ' + name);
        // 셀은 이미지 경계 안, trim은 자기 셀 안에 있어야 한다
        if (f.cell[2] !== CELL || f.cell[3] !== CELL ||
          f.cell[0] < 0 || f.cell[1] < 0 ||
          f.cell[0] + CELL > imgW || f.cell[1] + CELL > imgH ||
          f.w <= 0 || f.h <= 0 ||
          f.x < f.cell[0] || f.y < f.cell[1] ||
          f.x + f.w > f.cell[0] + CELL || f.y + f.h > f.cell[1] + CELL) {
          throw new Error('[atlas-v2.json] 프레임 경계 오류: ' + name);
        }
        seen.add(name);
        const slot = id * POSE_COUNT + pose;
        this.sx[slot] = f.cell[0];
        this.sy[slot] = f.cell[1];
      }
      const idle = frames[names[ART_POSE.IDLE]];
      this.invIdleH[id] = 1 / idle.h;
      this.anchorX[id] = idle.x - idle.cell[0] + idle.w * 0.5;
      this.anchorY[id] = idle.y - idle.cell[1] + idle.h;
    }
    // 프레임 테이블(캐릭터 24 + 일반 적 52 + 엘리트 4 + 보스 16)을 정확히 덮는지 한 번만 확인
    if (seen.size !== UNIQUE_FRAME_COUNT) {
      throw new Error('[atlas-v2.json] 프레임 테이블이 ' + UNIQUE_FRAME_COUNT + '종이 아닙니다: ' + seen.size);
    }

    this.img = new Image();
    this.img.onload = () => {
      this.clearTimer();
      this.retries = 0;
      this.timeouts = 0;
      this.failed = false;
      this.ready = true;
      this.bakeFlash();
      if (this.onStateChange) this.onStateChange();
    };
    // 무음 폴백 금지: 실패·무응답을 재시도한 뒤 표면화한다.
    // (구버전 캐시·일시적 404·응답 없이 멈춘 요청에서 플레이스홀더로 조용히
    //  시작되거나 버튼이 영구 고정되는 문제 방지)
    this.img.onerror = () => this.handleLoadFailure('error');
    this.startLoad();
  }

  /**
   * 사용자 재시도 (시작 버튼 탭) — 재시도 예산·상태를 초기화하고 로드를 다시 건다.
   * onStateChange를 즉시 호출해 버튼을 '로딩 중' 상태로 되돌린다.
   * 실패(failed)일 때만 동작한다: 로딩 중이거나 이미 성공한 상태에서 탭이 들어와도
   * 진행 중인 로드를 끊고 처음부터 다시 걸지 않는다.
   */
  retry(): void {
    if (!this.failed) return;
    this.retries = 0;
    this.timeouts = 0;
    this.failed = false;
    this.ready = false;
    if (this.onStateChange) this.onStateChange();
    this.startLoad();
  }

  /** 살아 있는 타임아웃 타이머를 정리한다 (onload·onerror·타임아웃·재시도 공통). */
  private clearTimer(): void {
    if (this.timer !== null) {
      window.clearTimeout(this.timer);
      this.timer = null;
    }
  }

  /**
   * 로드 1회 시작 — 이전 타이머를 먼저 끄고 새 타이머 1개만 건다 (누수·중복 방지).
   * bustCache는 onerror(404·디코드 실패) 재시도에서만 true다: 캐시에 남은 실패 응답을
   * 피하려고 ?retry= 쿼리를 붙인다.
   * 무응답 타임아웃 재시도는 **같은 URL**을 유지한다. 느린 회선에서 이미 받고 있던
   * 응답이 캐시에 올라오는 경우 쿼리를 붙이면 매번 캐시가 빗나가 오히려 더 느려진다.
   * (같은 src 재할당은 브라우저가 리소스 로드를 다시 시작한다)
   */
  private startLoad(bustCache = false): void {
    this.clearTimer();
    let url = atlasUrl;
    if (bustCache) {
      const seq = ++this.loadSeq;
      url += (atlasUrl.indexOf('?') >= 0 ? '&' : '?') + 'retry=' + seq;
    }
    this.img.src = url;
    this.timer = window.setTimeout(() => {
      this.timer = null;
      this.handleLoadFailure('timeout');
    }, LOAD_TIMEOUT_MS);
  }

  /**
   * 로드 실패 처리 — 오류는 캐시 우회 재시도 2회, 무응답 타임아웃은 1회 재시도 후
   * failed를 표면화한다. 재시도를 소진하기 전에는 failed를 올리지 않는다.
   * 캐시 우회(?retry=)는 onerror 경로에만 적용하고, 타임아웃 재시도는 같은 URL을 쓴다.
   */
  private handleLoadFailure(kind: 'error' | 'timeout'): void {
    this.clearTimer();
    const canRetry = kind === 'timeout'
      ? this.timeouts < TIMEOUT_RETRY_MAX
      : this.retries < ERROR_RETRY_MAX;
    if (canRetry) {
      if (kind === 'timeout') this.timeouts++;
      else this.retries++;
      this.startLoad(kind === 'error');
      return;
    }
    this.failed = true;
    this.ready = false;
    if (this.onStateChange) this.onStateChange();
  }

  /**
   * 흰색 실루엣 베이킹 (피격 플래시용, 로드 후 1회).
   * 플래시 대상은 적·엘리트·보스 프레임(기본·이동)뿐이라 아틀라스 전체가 아닌
   * 대상 프레임 수만큼의 셀만 베이킹한다 (현재 72프레임 = 36개체×2포즈, 9×8 격자).
   * 격자는 프레임 수에서 계산하므로 ART_ID가 늘어도 셀이 잘리지 않는다.
   */
  private bakeFlash(): void {
    const count = (ART_ID.COUNT - ART_ID.ENEMY_BASE) * 2;
    const cols = Math.ceil(Math.sqrt(count));
    const rows = Math.ceil(count / cols);
    const canvas = document.createElement('canvas');
    canvas.width = cols * CELL;
    canvas.height = rows * CELL;
    const g = canvas.getContext('2d');
    if (!g) return;
    let n = 0;
    for (let id = ART_ID.ENEMY_BASE; id < ART_ID.COUNT; id++) {
      for (const pose of [ART_POSE.IDLE, ART_POSE.MOVE]) {
        const slot = id * POSE_COUNT + pose;
        const dx = (n % cols) * CELL; const dy = ((n / cols) | 0) * CELL;
        g.drawImage(this.img, this.sx[slot], this.sy[slot], CELL, CELL, dx, dy, CELL, CELL);
        this.flashSx[slot] = dx; this.flashSy[slot] = dy;
        n++;
      }
    }
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, canvas.width, canvas.height);
    this.flashSource = canvas;
    if (typeof createImageBitmap === 'function') {
      createImageBitmap(canvas).then((bmp) => {
        this.flashSource = bmp;
        canvas.width = 0; canvas.height = 0; // 비트맵 복사 후 캔버스 메모리 해제
      }).catch(() => {});
    }
  }

  /**
   * 중심 (cx, cy) 기준 표시 높이 height로 해당 포즈를 그린다.
   * 셀 전체를 같은 배율로 그리되, Pose1 trim 하단(셀 y240)이 cy + height/2(발밑),
   * Pose1 trim 중심 x가 cx에 오도록 배치한다. 화면 밖이면 그리지 않는다.
   */
  draw(ctx: CanvasRenderingContext2D, id: number, pose: number,
    cx: number, cy: number, height: number,
    flip: boolean, flash: boolean, lw: number, lh: number): void {
    const slot = id * POSE_COUNT + pose;
    const s = height * this.invIdleH[id];
    const size = CELL * s;
    const left = cx - this.anchorX[id] * s;
    const top = cy + height * 0.5 - this.anchorY[id] * s;
    if (left > lw || left + size < 0 || top > lh || top + size < 0) return;
    const useFlash = flash && this.flashSource !== null && this.flashSx[slot] >= 0;
    const src: CanvasImageSource = useFlash ? this.flashSource as CanvasImageSource : this.img;
    const sx = useFlash ? this.flashSx[slot] : this.sx[slot];
    const sy = useFlash ? this.flashSy[slot] : this.sy[slot];
    if (flip) {
      ctx.save();
      ctx.translate(cx, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(src, sx, sy, CELL, CELL, -this.anchorX[id] * s, top, size, size);
      ctx.restore();
    } else {
      ctx.drawImage(src, sx, sy, CELL, CELL, left, top, size, size);
    }
  }
}
