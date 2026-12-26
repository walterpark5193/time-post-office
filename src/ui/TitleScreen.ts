/**
 * [MODULE: src/ui/TitleScreen.ts]
 * PC 타이틀 화면 「컨셉 B · 오늘의 우체국」 — 실제 저장 데이터 바인딩 · 1280×720 스테이지 배율 · 원형 소인.
 *
 *  · 카드 「오늘의 우체국」 네 줄은 전부 기존 저장 데이터에서 읽는다(지어낸 값 없음).
 *      현재 근무지 : AppStorage `time_post_office_stage_v1`(마지막으로 고른 근무지) —
 *                    열린 근무지일 때만 쓰고, 아니면 첫 근무지(시간 우체국 본관). 해금 규칙은 GameScene 과 같다.
 *      수집 도감   : SaveData.discovered.weapons 중 engine.json 무기 목록(g.weapons 78종)에 실제로 있는 id 수 / 78.
 *      최고 기록   : SaveData.bestSurvivalSec (판 종료 때 갱신되는 전체 최고 생존 시간) → MM:SS, 없으면 '—'.
 *      다음 해금   : STAGES 순서에서 아직 열리지 않은 첫 근무지(AppStorage `time_post_office_stage_unlock_v1` 기준).
 *                    모두 열렸으면 '모든 근무지 열림'.
 *  · 근무지 이름은 i18n 키(STAGES 한국어 이름)로 7개 언어 번역을 쓴다.
 *  · 데스크톱 타이틀은 1280×720 스테이지를 CSS --title-scale 로 축소한다 — 이 모듈이 배율을 계산·반영한다.
 *  · DOM 없이 계산만 하는 함수(formatBestSurvival · buildTitleDispatchSummary · titleDispatchTexts)는
 *    Node 테스트에서 그대로 검증한다.
 */

import { AppStorage } from '../save/AppStorage';
import { STAGE_STORAGE_KEY, STAGE_UNLOCK_STORAGE_KEY, STAGES } from '../game/Stages';
import { t } from '../i18n';
import { computeTextFit, type FitTextResult } from '../utils/autofit';
import { fitPostmarkTitle } from './postmarkTitle';

/** 데스크톱 타이틀 스테이지 설계 좌표 — 목업(concept-b-dispatch.png)과 같은 1280×720 */
export const TITLE_STAGE_WIDTH = 1280;
export const TITLE_STAGE_HEIGHT = 720;

/** 타이틀 제목 기준 글자 크기(px) — 목업의 54px 800 */
export const TITLE_NAME_BASE_PX = 54;
/** 제목 자동 축소 하한 — 54×0.6 = 32.4px (제목은 하한을 더 낮게 잡는다: 긴 번역 제목도 읽히게) */
export const TITLE_NAME_MIN_SCALE = 0.6;
export const TITLE_NAME_MIN_FONT_PX = 26;
export const TITLE_NAME_MIN_SCALE_X = 0.72;

/** 값이 없을 때 보여 주는 자리표시자 (신규 유저의 최고 기록 등) */
export const TITLE_VALUE_EMPTY = '—';

/** 근무지 id → i18n 키(한국어 원문). STAGES 의 이름과 같은 문자열을 키로 쓴다 */
export const STAGE_NAME_KEYS: Readonly<Record<string, string>> = Object.freeze({
  hq: '시간 우체국 본관',
  hanyang: '조선 한양 거리',
  west: '서부 황야',
  harbor: '대항해 항구',
  orbit: '미래 궤도 우체국',
});

/** 모든 근무지가 열렸을 때 「다음 해금」 자리 문구의 i18n 키 */
export const TITLE_ALL_UNLOCKED_KEY = '모든 근무지 열림';

/** 첫 근무지 id — 해금 목록에는 항상 들어 있다(GameScene.unlockedStageIds 초기값과 같다) */
function firstStageId(): string {
  return STAGES[0]?.id ?? 'hq';
}

/**
 * 최고 생존 시간 표기: 0·비정상 값 → '—', 522 → '08:42', 3661 → '1:01:01'.
 * 분은 두 자리로 채운다(목업의 08:42 와 같은 형식). 한 시간을 넘기면 시를 앞에 붙인다.
 */
export function formatBestSurvival(sec: number): string {
  const s = Number.isFinite(sec) ? Math.floor(sec) : 0;
  if (s <= 0) return TITLE_VALUE_EMPTY;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  const pad = (n: number): string => String(n).padStart(2, '0');
  return h > 0 ? h + ':' + pad(m) + ':' + pad(ss) : pad(m) + ':' + pad(ss);
}

/**
 * 저장된 해금 목록(`time_post_office_stage_unlock_v1` JSON 배열) 정제.
 * STAGES 에 있는 id 만 남기고 중복을 지우며, 첫 근무지(본관)는 항상 포함한다.
 * 값이 없거나 손상된 JSON 이면 본관만 열린 상태([기본값])로 시작한다.
 */
export function parseUnlockedStageIds(raw: string | null): string[] {
  const out: string[] = [];
  const add = (id: string): void => {
    if (STAGES.some((s) => s.id === id) && !out.includes(id)) out.push(id);
  };
  add(firstStageId());
  if (!raw) return out;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      for (const v of parsed) if (typeof v === 'string') add(v);
    }
  } catch (_) {
    /* 손상된 값은 본관만 열린 상태로 둔다 */
  }
  return out;
}

/** AppStorage 에서 해금 목록을 읽는다 (읽기 실패는 기본값과 같다) */
export function readUnlockedStageIds(get: (key: string) => string | null = (k) => AppStorage.getItem(k)): string[] {
  let raw: string | null = null;
  try {
    raw = get(STAGE_UNLOCK_STORAGE_KEY);
  } catch (_) {
    raw = null;
  }
  return parseUnlockedStageIds(raw);
}

/**
 * 현재 근무지 — 마지막으로 고른 근무지(`time_post_office_stage_v1`)가 열린 근무지일 때만 쓰고,
 * 없거나 잠긴 근무지면 첫 근무지(본관)로 되돌린다. GameScene 생성자의 복원 규칙과 같다.
 */
export function resolveCurrentStageId(unlocked: readonly string[], savedStageId: string | null): string {
  const fallback = firstStageId();
  if (!savedStageId) return fallback;
  const stage = STAGES.find((s) => s.id === savedStageId);
  if (!stage || !unlocked.includes(stage.id)) return fallback;
  return stage.id;
}

/** 아직 열리지 않은 첫 근무지(STAGES 순서) — 모두 열렸으면 null */
export function findNextUnlockStageId(unlocked: readonly string[]): string | null {
  for (const stage of STAGES) {
    if (!unlocked.includes(stage.id)) return stage.id;
  }
  return null;
}

/**
 * 수집 도감 발견 수 — `discovered.weapons` 중 실제 무기 목록(g.weapons)에 있는 id 만 센다.
 * 무기 목록에 없는 id(옛 id·손상 값)와 중복은 세지 않는다 → 0..weaponIds.length.
 */
export function countDiscoveredWeapons(discovered: readonly string[], weaponIds: readonly string[]): number {
  const valid = new Set(weaponIds);
  const seen = new Set<string>();
  for (const id of discovered) {
    if (valid.has(id)) seen.add(id);
  }
  return seen.size;
}

export interface TitleDispatchSummary {
  /** 현재 근무지 근무지 id */
  stationStageId: string;
  /** 수집 도감: 발견한 무기 수 / 전체 무기 수 */
  codexFound: number;
  codexTotal: number;
  /** 최고 기록 텍스트 ('08:42' · '—') */
  bestRecordText: string;
  /** 다음 해금 근무지 id — 모두 열렸으면 null */
  nextUnlockStageId: string | null;
}

export interface TitleDispatchInput {
  /** 열린 근무지 id 목록(본관 포함 여부는 함수가 보정한다) */
  unlockedStageIds: readonly string[];
  /** 저장된 마지막 근무지 id (`time_post_office_stage_v1`) */
  savedStageId: string | null;
  /** SaveData.bestSurvivalSec */
  bestSurvivalSec: number;
  /** SaveData.discovered.weapons */
  discoveredWeapons: readonly string[];
  /** engine.json g.weapons 의 id 목록 — 전체 무기 수(codexTotal)이자 유효 id 집합 */
  weaponIds: readonly string[];
}

/** 「오늘의 우체국」 카드 값 네 줄을 실제 저장 값으로 계산한다(순수 함수). */
export function buildTitleDispatchSummary(input: TitleDispatchInput): TitleDispatchSummary {
  const unlocked = input.unlockedStageIds.includes(firstStageId())
    ? [...input.unlockedStageIds]
    : [firstStageId(), ...input.unlockedStageIds];
  return {
    stationStageId: resolveCurrentStageId(unlocked, input.savedStageId),
    codexFound: countDiscoveredWeapons(input.discoveredWeapons, input.weaponIds),
    codexTotal: input.weaponIds.length,
    bestRecordText: formatBestSurvival(input.bestSurvivalSec),
    nextUnlockStageId: findNextUnlockStageId(unlocked),
  };
}

/** 근무지 id → 현재 언어의 근무지 이름 (사전에 없으면 STAGES 원문) */
export function localizedStageName(stageId: string): string {
  const key = STAGE_NAME_KEYS[stageId];
  if (key) return t(key);
  return STAGES.find((s) => s.id === stageId)?.name ?? TITLE_VALUE_EMPTY;
}

export interface TitleDispatchTexts {
  stationName: string;
  codexFound: string;
  codexTotal: string;
  bestRecordText: string;
  nextUnlockName: string;
}

/** 화면에 칠할 문자열 — 현재 로케일의 t() 를 거친다(언어 전환 때마다 다시 계산). */
export function titleDispatchTexts(summary: TitleDispatchSummary): TitleDispatchTexts {
  return {
    stationName: localizedStageName(summary.stationStageId),
    codexFound: String(summary.codexFound),
    codexTotal: String(summary.codexTotal),
    bestRecordText: summary.bestRecordText,
    nextUnlockName: summary.nextUnlockStageId
      ? localizedStageName(summary.nextUnlockStageId)
      : t(TITLE_ALL_UNLOCKED_KEY),
  };
}

function setText(id: string, value: string): void {
  if (typeof document === 'undefined') return;
  const el = document.getElementById(id);
  if (el && el.textContent !== value) el.textContent = value;
}

/**
 * 타이틀 제목 자동 맞춤 계산(순수) — 기준 54px에서 실측한 글자 폭(natural)과 쓸 수 있는 폭(avail)을
 * 공용 computeTextFit 규칙(단계 축소 → 가로 장평 → 한계)으로 맞춘다.
 */
export function computeTitleNameFit(natural: number, avail: number): FitTextResult {
  return computeTextFit(natural, avail, TITLE_NAME_BASE_PX, {
    minFontScale: TITLE_NAME_MIN_SCALE,
    minFontPx: TITLE_NAME_MIN_FONT_PX,
    stepRatio: 0.94,
    minScaleX: TITLE_NAME_MIN_SCALE_X,
  });
}

/**
 * 타이틀 제목(#title-name) 자동 맞춤 — 제목은 인장이 바로 뒤에 붙어야 해서 폭이 내용에 따라 달라진다.
 * 공용 fitText(data-autofit)는 캔버스 측정이 DOM 실측보다 ~1% 커서 내용 폭 요소에서는 한 단계씩
 * 계속 줄어드는 되먹임이 생긴다(긴 번역 제목이 하한까지 내려감). 그래서 제목만 DOM 실측(nowrap
 * scrollWidth)으로 한 번에 맞춘다: 기준 54px로 되돌려 글자 폭을 재고,
 * 「행 내용 폭 − 인장(및 그 바깥 여백)」을 쓸 수 있는 폭으로 계산해 글자 크기·장평을 적용한다.
 *
 * 주의 ① 전환(transition): 모션 줄이기(prefers-reduced-motion)에서는 전역 규칙
 *   `* { transition-duration: 0.01ms !important }` 때문에 transition-property 기본값(all)을 따라
 *   font-size 변경이 전환으로 잡힌다. 그러면 54px 로 되돌린 직후 같은 프레임에 읽은 scrollWidth 가
 *   바뀌기 전 크기로 나와 계산이 어긋난다 → 실측하는 동안만 전환을 끈다.
 * 주의 ② 웹폰트: 첫 호출이 폰트 로딩 전이면 폴백 글꼴 폭으로 계산돼 버린다 → initTitleScreen 이
 *   document.fonts.ready / loadingdone 에서 다시 맞춘다.
 */
export function fitTitleName(nameEl?: HTMLElement | null): void {
  if (typeof document === 'undefined') return;
  const el = nameEl ?? document.getElementById('title-name');
  if (!el) return;
  const row = el.parentElement;
  if (!row) return;
  // 기준 크기로 되돌려 실측한다(이전 언어·이전 폭의 인라인 크기 무시). 실측 중에는 전환을 끈다.
  const prevTransition = el.style.transition;
  el.style.transition = 'none';
  el.style.fontSize = TITLE_NAME_BASE_PX + 'px';
  el.style.transform = '';
  const rowCs = window.getComputedStyle(row);
  const rowInner = row.clientWidth - (parseFloat(rowCs.paddingLeft) || 0) - (parseFloat(rowCs.paddingRight) || 0);
  const seal = row.querySelector<HTMLElement>('.title-seal');
  let sealOuter = 0;
  if (seal) {
    const sealCs = window.getComputedStyle(seal);
    sealOuter = seal.offsetWidth + (parseFloat(sealCs.marginLeft) || 0) + (parseFloat(sealCs.marginRight) || 0);
  }
  const avail = Math.max(0, rowInner - sealOuter);
  const natural = el.scrollWidth; // nowrap — 기준 크기에서의 실제 글자 폭
  if (!(avail > 0) || !(natural > 0)) {
    el.style.transition = prevTransition;
    return;
  }
  const fit = computeTitleNameFit(natural, avail);
  el.style.fontSize = fit.fontPx + 'px';
  el.style.transform = fit.scaleX < 0.999 ? `scaleX(${fit.scaleX})` : '';
  el.classList.toggle('is-fit-truncated', fit.overflow);
  // 바뀐 크기를 전환 없이 먼저 반영(리플로)한 뒤 전환 설정을 되돌린다 — 되돌리면서 전환이 시작되지 않게
  void el.offsetWidth;
  el.style.transition = prevTransition;
}

/** 「오늘의 우체국」 카드 값 + 제목 자동 맞춤을 DOM 에 칠한다 */
export function renderTitleDispatch(summary: TitleDispatchSummary): void {
  const texts = titleDispatchTexts(summary);
  setText('title-station', texts.stationName);
  setText('title-codex-found', texts.codexFound);
  setText('title-codex-total', texts.codexTotal);
  setText('title-best', texts.bestRecordText);
  setText('title-next-unlock', texts.nextUnlockName);
  fitTitleName();
  // 원형 소인 가운데 글자 — 현재 로케일 게임명으로 칠하고 안쪽 원 안에 맞춘다(긴 제목은 두 줄)
  fitPostmarkTitle();
}

/**
 * 1280×720 스테이지를 뷰포트에 맞추는 배율 — 가로·세로 중 더 빡빡한 쪽에 맞춘다.
 * 1280×720 → 1 · 1920×1080 → 1.5 · 844×390 → 0.5417.
 */
export function computeTitleScale(width: number, height: number): number {
  if (!(width > 0) || !(height > 0)) return 1;
  const s = Math.min(width / TITLE_STAGE_WIDTH, height / TITLE_STAGE_HEIGHT);
  return Math.round(s * 10000) / 10000;
}

/** CSS `--title-scale` 갱신 — 세로 배치에서는 쓰이지 않는다 */
export function syncTitleScale(): number {
  if (typeof document === 'undefined') return 1;
  const screen = document.querySelector<HTMLElement>('#start-overlay [data-screen="title"]');
  if (!screen) return 1;
  const w = screen.clientWidth;
  const h = screen.clientHeight;
  if (!(w > 0) || !(h > 0)) return 1; // 다른 화면이 보이는 중(display:none) — 건드리지 않는다
  const scale = computeTitleScale(w, h);
  screen.style.setProperty('--title-scale', String(scale));
  return scale;
}

let titleResizeBound = false;
let titleFontHookBound = false;

/** 타이틀 배율·제목 맞춤 리스너 등록 + 첫 반영 (GameScene 이 부팅 때 한 번 부른다) */
export function initTitleScreen(): void {
  syncTitleScale();
  fitTitleName();
  fitPostmarkTitle();
  // 웹폰트가 로딩 뒤에 끝나면 폴백 글꼴 폭으로 맞춘 제목을 실제 글꼴로 다시 맞춘다
  if (!titleFontHookBound && typeof document !== 'undefined') {
    const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
    if (fonts) {
      titleFontHookBound = true;
      if (fonts.ready) {
        void fonts.ready.then(() => fitTitleName());
        void fonts.ready.then(() => fitPostmarkTitle());
      }
      if (typeof fonts.addEventListener === 'function') {
        fonts.addEventListener('loadingdone', () => fitTitleName());
        fonts.addEventListener('loadingdone', () => fitPostmarkTitle());
      }
    }
  }
  if (titleResizeBound || typeof window === 'undefined') return;
  titleResizeBound = true;
  window.addEventListener('resize', () => {
    syncTitleScale();
    fitTitleName();
    fitPostmarkTitle();
  });
  const screen = document.querySelector<HTMLElement>('#start-overlay [data-screen="title"]');
  if (screen && typeof ResizeObserver !== 'undefined') {
    // 화면 폭이 바뀌면(스크롤바 등장·소멸 포함) 제목이 차지할 수 있는 폭도 바뀐다 → 다시 맞춘다
    new ResizeObserver(() => { syncTitleScale(); fitTitleName(); fitPostmarkTitle(); }).observe(screen);
  }
}
