/**
 * [MODULE: src/ui/postmarkTitle.ts]
 * 타이틀 화면 「오늘의 우체국」 카드의 원형 소인(svg.postmark) 가운데 글자 — 7개 언어 맞춤.
 *
 *  · 가운데 `<text class="postmark-title" data-i18n="시간 우체국">` 은 applyStaticI18n 이
 *    현재 로케일의 공식 게임명으로 다시 칠한다(textContent 갱신 — SVG <text> 도 같은 DOM 문자 데이터를 쓴다).
 *  · 안쪽 원(중심 50,50 · 반지름 26 · 선 두께 1 → 안쪽 여유 반지름 25.5) 안에 글자가 원 테두리를 뚫지 않게
 *    로케일마다 글자 크기·줄 나눔을 정하고(POSTMARK_TITLE_LAYOUTS), 실제 글자 폭을 재어
 *    최대 폭(POSTMARK_TITLE_MAX_W)을 넘으면 textLength + lengthAdjust="spacingAndGlyphs" 로 그 줄만
 *    폭을 맞춘다. 글꼴은 기기마다 다르지만(라틴·키릴은 시스템 폴백 글꼴) textLength 가 최종 폭을 보장한다.
 *  · 긴 제목(en·es·pt-BR·ru)은 두 줄로 나눈다 — 낱말 수 기준(lineWords)이라 번역문이 바뀌어도
 *    낱말 수가 맞으면 그대로 두 줄, 맞지 않으면 한 줄로 폴백한다(자동 축소가 받쳐 준다).
 *  · 언어 전환: setLocale → applyStaticI18n(textContent) → tpo:localechange → GameScene.refreshTitleDispatch
 *    → renderTitleDispatch → fitPostmarkTitle 이 순서로 다시 맞춘다(부팅·타이틀 복귀·웹폰트 로딩 뒤에도).
 */

import { getLocale, t, type Locale } from '../i18n';

/** 가운데 글자의 i18n 키(한국어 원문) */
export const POSTMARK_TITLE_KEY = '시간 우체국';
/** 가운데 글자 최대 폭(SVG 단위) — 안쪽 원 r=25.5 안에서 양옆 2 이상 여유를 남긴 값 */
export const POSTMARK_TITLE_MAX_W = 42;
/** 한 줄일 때 기준선 y(한국어 원문 그대로) */
export const POSTMARK_TITLE_SINGLE_Y = 51.2;
/** 한 줄일 때 밑줄 y(한국어 원문 그대로) */
export const POSTMARK_TITLE_SINGLE_UNDERLINE_Y = 55.4;
/** 글자 가운데 x — viewBox 0..100 의 한가운데 */
export const POSTMARK_TITLE_X = 50;

export interface PostmarkTitleLayout {
  /** 두 줄로 나눌 때 줄마다 낱말 수(예: en [2, 1] → 'Time Post' / 'Office'). 없으면 한 줄 */
  readonly lineWords?: readonly number[];
  /** 글자 크기(SVG 단위, viewBox 100 기준) */
  readonly fontPx: number;
  /** 자간(SVG 단위) */
  readonly letterSpacing: number;
  /** 첫 줄 기준선 y */
  readonly y: number;
  /** 두 줄일 때 줄 간격 */
  readonly lineGap?: number;
  /** 밑줄 y */
  readonly underlineY: number;
}

/**
 * 로케일별 가운데 글자 배치 — 7개 언어 공식 게임명.
 *  · ko·zh-CN 은 지금 크기 그대로(자연 폭 ≤ 42), ja 는 5자가 안쪽 원에 닿지 않게 조금 줄였다.
 *  · en·es·pt-BR·ru 는 두 줄 — 한 줄로 줄이면 글자가 지나치게 눌리거나 원을 뚫는다.
 */
export const POSTMARK_TITLE_LAYOUTS: Readonly<Record<Locale, PostmarkTitleLayout>> = Object.freeze({
  ko: Object.freeze({ fontPx: 8.4, letterSpacing: 0.6, y: POSTMARK_TITLE_SINGLE_Y, underlineY: POSTMARK_TITLE_SINGLE_UNDERLINE_Y }),
  ja: Object.freeze({ fontPx: 7.8, letterSpacing: 0.3, y: POSTMARK_TITLE_SINGLE_Y, underlineY: POSTMARK_TITLE_SINGLE_UNDERLINE_Y }),
  'zh-CN': Object.freeze({ fontPx: 8.4, letterSpacing: 0.6, y: POSTMARK_TITLE_SINGLE_Y, underlineY: POSTMARK_TITLE_SINGLE_UNDERLINE_Y }),
  en: Object.freeze({ lineWords: [2, 1], fontPx: 7.6, letterSpacing: 0.2, y: 45.9, lineGap: 7.6, underlineY: 57.1 }),
  es: Object.freeze({ lineWords: [2, 2], fontPx: 6.8, letterSpacing: 0.1, y: 46.2, lineGap: 6.8, underlineY: 56.4 }),
  ru: Object.freeze({ lineWords: [1, 1], fontPx: 7.8, letterSpacing: 0.2, y: 45.9, lineGap: 7.8, underlineY: 57.2 }),
  'pt-BR': Object.freeze({ lineWords: [2, 1], fontPx: 7.4, letterSpacing: 0.2, y: 46.0, lineGap: 7.4, underlineY: 57.0 }),
});

/** 로케일 배치 — 모르는 코드는 한국어 */
export function postmarkTitleLayout(locale: Locale): PostmarkTitleLayout {
  return POSTMARK_TITLE_LAYOUTS[locale] ?? POSTMARK_TITLE_LAYOUTS.ko;
}

/**
 * 번역문을 배치의 lineWords 대로 줄로 나눈다.
 *  · lineWords 가 없으면 [번역문] 한 줄
 *  · 낱말 수가 lineWords 합과 다르면(번역이 바뀐 경우) [번역문] 한 줄로 폴백
 */
export function postmarkTitleLines(locale: Locale, title: string): string[] {
  const text = title.trim().replace(/\s+/g, ' ');
  const layout = postmarkTitleLayout(locale);
  if (!layout.lineWords || layout.lineWords.length < 2) return [text];
  const words = text ? text.split(' ') : [];
  const total = layout.lineWords.reduce((a, b) => a + b, 0);
  if (words.length !== total) return [text];
  const lines: string[] = [];
  let at = 0;
  for (const n of layout.lineWords) {
    lines.push(words.slice(at, at + n).join(' '));
    at += n;
  }
  return lines;
}

export interface PostmarkLineFit {
  /** 줄 폭이 최대 폭을 넘을 때만 값(textLength), 아니면 null */
  readonly textLength: number | null;
  /** textLength 와 함께 쓸 lengthAdjust — 넘칠 때만 'spacingAndGlyphs' */
  readonly lengthAdjust: 'spacingAndGlyphs' | null;
}

/**
 * 잰 글자 폭 → 줄 맞춤. 잰 폭이 최대 폭을 넘으면 그 줄만 textLength 로 최대 폭에 맞춘다
 * (글자와 자간을 비율대로 줄여 길이를 정확히 맞춤). 0(숨은 화면이라 못 잼)은 건드리지 않는다.
 */
export function computePostmarkLineFit(measured: number, maxWidth: number = POSTMARK_TITLE_MAX_W): PostmarkLineFit {
  if (!Number.isFinite(measured) || measured <= 0 || !(maxWidth > 0)) return { textLength: null, lengthAdjust: null };
  if (measured <= maxWidth + 0.05) return { textLength: null, lengthAdjust: null };
  return { textLength: maxWidth, lengthAdjust: 'spacingAndGlyphs' };
}

const SVG_NS = 'http://www.w3.org/2000/svg';

/** 진행 중인 재측정 예약 토큰 — 새 예약이 오면 이전 예약은 스스로 멈춘다 */
let postmarkSettleToken = 0;
/** 잰 글자 폭이 이만큼 연속으로 같아야 자리 잡은 것으로 본다 — 언어 전환 직후 1~2프레임은 폴백 글꼴 폭이 나온다 */
const POSTMARK_SETTLE_STABLE_FRAMES = 20;
/** 재측정 상한 — ~3초(60fps 기준). 그 뒤에는 더 기다리지 않는다 */
const POSTMARK_SETTLE_MAX_FRAMES = 180;

/**
 * 글자 폭이 자리 잡을 때까지 몇 프레임 다시 잰다.
 *  · 언어를 바꾸면 글꼴 스택과 글자가 한꺼번에 바뀐다 — 라이브 실측: 바꾼 직후 1~2프레임은
 *    폴백 글꼴 폭이 나온다(es 'Oficina Postal' 62.94 → 80~120ms 뒤 45.66, 'del Tiempo' 49.77 → 36.52).
 *    그 값을 그대로 믿으면 필요 없는 textLength 가 붙어 글자가 늘어난다 → 잰 값이 20프레임(~0.33초)
 *    연속으로 같을 때까지 다시 맞춘다(최대 180프레임).
 *  · rAF 가 없는 환경(Node 테스트)에서는 즉시 끝난다.
 */
function queuePostmarkSettle(root?: ParentNode): void {
  if (typeof requestAnimationFrame !== 'function') return;
  const token = ++postmarkSettleToken;
  let prev = '';
  let stable = 0;
  let frames = 0;
  const step = (): void => {
    if (token !== postmarkSettleToken) return; // 더 새로운 예약이 왔다
    frames++;
    const sig = applyPostmarkTitle(root);
    if (sig === prev) stable++;
    else { stable = 0; prev = sig; }
    if (stable < POSTMARK_SETTLE_STABLE_FRAMES && frames < POSTMARK_SETTLE_MAX_FRAMES) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/**
 * svg.postmark 가운데 글자를 현재 로케일에 맞춰 칠하고 폭을 맞춘다.
 *  · `<text class="postmark-title">` 의 textContent 를 현재 로케일 번역문으로 다시 구성(두 줄이면 <tspan> 2개 + 사이 공백)
 *  · 글자 크기·자간·기준선·밑줄 위치를 배치 표대로 적용(한 줄 로케일로 돌아오면 원래 y·밑줄로 복원)
 *  · 줄마다 실제 폭을 재어 최대 폭을 넘으면 textLength + lengthAdjust="spacingAndGlyphs"
 *  · 글꼴이 자리 잡기 전 실측에 속지 않게 몇 프레임 더 재어 맞춘다(queuePostmarkSettle)
 */
export function fitPostmarkTitle(root?: ParentNode): void {
  applyPostmarkTitle(root);
  queuePostmarkSettle(root);
}

/**
 * 실제 적용 — 줄마다 잰 자연 폭을 "|" 로 이은 서명을 돌려준다(재측정 안정 판정용).
 *  · 줄 구성(로케일·번역문·배치)이 바뀐 프레임에만 자식을 다시 만들고, 그 밖에는 글자 요소를 그대로 두고
 *    textLength 만 임시로 지워 자연 폭을 잰 뒤 다시 맞춘다.
 */
function applyPostmarkTitle(root?: ParentNode): string {
  if (typeof document === 'undefined') return '';
  const scope: ParentNode = root ?? document;
  const svg = scope.querySelector<SVGSVGElement>('svg.postmark');
  if (!svg) return '';
  const text = svg.querySelector<SVGTextElement>('text.postmark-title');
  if (!text) return '';
  const locale = getLocale();
  const layout = postmarkTitleLayout(locale);
  const key = text.getAttribute('data-i18n') || POSTMARK_TITLE_KEY;
  const title = t(key);
  const lines = postmarkTitleLines(locale, title);
  const twoLine = lines.length > 1;
  // 두 줄일 때만 배치의 두 줄용 y·밑줄을 쓰고, 한 줄(또는 줄 나눔 폴백)이면 원래 한 줄 위치로 되돌린다
  const firstY = twoLine ? layout.y : POSTMARK_TITLE_SINGLE_Y;
  const underlineY = twoLine ? layout.underlineY : POSTMARK_TITLE_SINGLE_UNDERLINE_Y;

  text.setAttribute('font-size', String(layout.fontPx));
  text.setAttribute('letter-spacing', String(layout.letterSpacing));
  text.setAttribute('y', String(firstY));
  const underline = svg.querySelector<SVGLineElement>('line.postmark-underline') ?? svg.querySelector<SVGLineElement>('line');
  if (underline) {
    underline.setAttribute('y1', String(underlineY));
    underline.setAttribute('y2', String(underlineY));
  }

  const structure = [locale, title, layout.fontPx, layout.letterSpacing, firstY, lines.join('\n')].join('|');
  // 줄 구성이 바뀌었거나, applyStaticI18n 이 textContent 를 다시 칠해 tspan 이 걷혔으면 자식을 다시 만든다
  const tspanCount = text.querySelectorAll('tspan').length;
  const structureOk = text.getAttribute('data-pm-structure') === structure
    && (twoLine ? tspanCount === lines.length : tspanCount === 0);
  if (!structureOk) {
    text.setAttribute('data-pm-structure', structure);
    text.removeAttribute('textLength');
    text.removeAttribute('lengthAdjust');
    if (!twoLine) {
      // 한 줄 — textContent 자체를 번역문으로(applyStaticI18n 이 칠한 값과 같다)
      text.textContent = lines[0] ?? title;
    } else {
      text.textContent = '';
      lines.forEach((line, i) => {
        if (i > 0) text.appendChild(document.createTextNode(' '));
        const span = document.createElementNS(SVG_NS, 'tspan');
        span.setAttribute('x', String(POSTMARK_TITLE_X));
        span.setAttribute('y', String(firstY + i * (layout.lineGap ?? layout.fontPx)));
        span.textContent = line;
        text.appendChild(span);
      });
    }
  } else if (!twoLine && text.textContent !== title) {
    // applyStaticI18n 이 같은 문구를 다시 칠했을 수 있다 — 한 줄은 textContent 로 유지
    text.textContent = title;
  }

  const targets: SVGTextContentElement[] = twoLine
    ? Array.from(text.querySelectorAll<SVGTextContentElement>('tspan'))
    : [text];
  const signature: string[] = [];
  for (const el of targets) {
    // textLength 가 붙어 있으면 getComputedTextLength 가 그 길이를 돌려주므로 먼저 지우고 자연 폭을 잰다
    el.removeAttribute('textLength');
    el.removeAttribute('lengthAdjust');
    const measured = typeof el.getComputedTextLength === 'function' ? el.getComputedTextLength() : 0;
    signature.push(measured.toFixed(2));
    const fit = computePostmarkLineFit(measured);
    if (fit.textLength !== null && fit.lengthAdjust) {
      el.setAttribute('textLength', String(fit.textLength));
      el.setAttribute('lengthAdjust', fit.lengthAdjust);
    }
  }
  return signature.join('|');
}
