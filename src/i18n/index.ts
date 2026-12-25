/**
 * [MODULE: src/i18n/index.ts]
 * 시간 우체국 i18n 기반 — 한국어 원문을 키로 쓰는 사전 방식.
 *
 *  · 1차 출시 언어 세트 7개: ko(원문·기본) · en · zh-CN · ja · ru · es · pt-BR
 *  · 한국어(ko)에서는 `t('설정')` 이 원문을 그대로 돌려준다 — Node 테스트 기본값도 ko.
 *    (기존 테스트가 한국어 문구를 단언해도 깨지지 않는다)
 *  · 다른 언어에서 사전에 없는 키는 한국어 원문으로 자연 폴백한다(부분 번역이 곧바로 동작).
 *  · 현재 로케일 결정 순서: 저장값(AppStorage `time_post_office_locale_v1`)
 *      → window.__TPO_LOCALE__(데스크톱/스팀 빌드가 주입하는 훅)
 *      → navigator.language 매핑(zh→zh-CN, pt→pt-BR …) → ko.
 *  · `document.documentElement.lang`·`data-locale` 을 현재 로케일에 맞춰 갱신하고,
 *    CSS `html[data-locale=…]` 규칙이 로케일별 폰트 스택(--font-sans)으로 넘긴다.
 *  · 정적 문구: `data-i18n="한국어 원문"` · `data-i18n-aria-label` · `data-i18n-title` ·
 *    `data-i18n-placeholder` 속성. `applyStaticI18n()` 이 한 번에 다시 칠한다.
 *  · 언어 전환: `setLocale()` → 저장 + 문서 언어 갱신 + 정적 문구 재적용 +
 *    `tpo:localechange` 이벤트(동적 화면은 이 이벤트를 듣고 다시 그린다).
 */

import { AppStorage } from '../save/AppStorage';
import { refreshAutoFit } from '../utils/autofit';
import en from './locales/en.json';
import zhCN from './locales/zh-CN.json';
import ja from './locales/ja.json';
import ru from './locales/ru.json';
import es from './locales/es.json';
import ptBR from './locales/pt-BR.json';

export type Locale = 'ko' | 'en' | 'zh-CN' | 'ja' | 'ru' | 'es' | 'pt-BR';
export type DictLocale = Exclude<Locale, 'ko'>;

export interface LocaleMeta {
  code: Locale;
  /** 원어 표기 — 설정 화면 언어 선택 목록에 그대로 쓴다 */
  nativeName: string;
  /** 영문 표기(문서·로그용) */
  englishName: string;
  /** <html lang> 값 */
  htmlLang: string;
  /** HTML CSS(--font-sans)용 폰트 스택 — 한국어 서브셋 폰트에 없는 글자는 다음 글꼴로 넘어간다 */
  fontStack: string;
}

const KO_FALLBACK = "'Apple SD Gothic Neo', 'Malgun Gothic', 'Noto Sans KR', sans-serif";
const LATIN_FALLBACK = "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";

/** 로케일 메타 — 순서가 언어 선택 목록 순서다(ko → en → zh-CN → ja → ru → es → pt-BR). */
export const LOCALES: readonly LocaleMeta[] = Object.freeze([
  {
    code: 'ko',
    nativeName: '한국어',
    englishName: 'Korean',
    htmlLang: 'ko',
    fontStack: `'TpoPretendard', ${KO_FALLBACK}`,
  },
  {
    code: 'en',
    nativeName: 'English',
    englishName: 'English',
    htmlLang: 'en',
    fontStack: `'TpoPretendard', ${LATIN_FALLBACK}`,
  },
  {
    code: 'zh-CN',
    nativeName: '简体中文',
    englishName: 'Simplified Chinese',
    htmlLang: 'zh-CN',
    fontStack: "'TpoPretendard', 'PingFang SC', 'Microsoft YaHei', 'Noto Sans SC', 'Source Han Sans SC', system-ui, sans-serif",
  },
  {
    code: 'ja',
    nativeName: '日本語',
    englishName: 'Japanese',
    htmlLang: 'ja',
    fontStack: "'TpoPretendard', 'Hiragino Sans', 'Hiragino Kaku Gothic ProN', 'Yu Gothic', 'Noto Sans JP', Meiryo, system-ui, sans-serif",
  },
  {
    code: 'ru',
    nativeName: 'Русский',
    englishName: 'Russian',
    htmlLang: 'ru',
    fontStack: `'TpoPretendard', 'Noto Sans', ${LATIN_FALLBACK}`,
  },
  {
    code: 'es',
    nativeName: 'Español',
    englishName: 'Spanish',
    htmlLang: 'es',
    fontStack: `'TpoPretendard', ${LATIN_FALLBACK}`,
  },
  {
    code: 'pt-BR',
    nativeName: 'Português (Brasil)',
    englishName: 'Portuguese (Brazil)',
    htmlLang: 'pt-BR',
    fontStack: `'TpoPretendard', ${LATIN_FALLBACK}`,
  },
]);

export const DEFAULT_LOCALE: Locale = 'ko';
/** 저장 키 — 기존 저장 키(time_post_office_*)와 같은 관례, SaveManager 스키마와 무관 */
export const LOCALE_STORAGE_KEY = 'time_post_office_locale_v1';
/** 언어 전환 이벤트 — detail: { locale } */
export const LOCALE_CHANGE_EVENT = 'tpo:localechange';

/** 6개 언어 사전 — 한국어 원문 키 → 번역문 */
export const DICTIONARIES: Readonly<Record<DictLocale, Readonly<Record<string, string>>>> = Object.freeze({
  en,
  'zh-CN': zhCN,
  ja,
  ru,
  es,
  'pt-BR': ptBR,
});

export function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && LOCALES.some((m) => m.code === value);
}

/**
 * 언어 코드 문자열을 지원 로케일로 정규화한다.
 *  · 정확한 코드(en, zh-CN, pt-BR …) → 그대로
 *  · 로케일 변형(en-US, zh-TW, pt-PT, ko-KR …) → 기본 언어로 매핑 (zh→zh-CN, pt→pt-BR)
 *  · 지원하지 않는 언어(fr, de …) → null
 */
export function normalizeLocale(raw: string | null | undefined): Locale | null {
  if (typeof raw !== 'string') return null;
  const s = raw.trim().replace(/_/g, '-').toLowerCase();
  if (!s) return null;
  if (s === 'ko' || s.startsWith('ko-')) return 'ko';
  if (s === 'en' || s.startsWith('en-')) return 'en';
  if (s === 'zh' || s.startsWith('zh-')) return 'zh-CN';
  if (s === 'ja' || s.startsWith('ja-')) return 'ja';
  if (s === 'ru' || s.startsWith('ru-')) return 'ru';
  if (s === 'es' || s.startsWith('es-')) return 'es';
  if (s === 'pt' || s.startsWith('pt-')) return 'pt-BR';
  return null;
}

export interface LocaleSources {
  stored?: string | null;
  injected?: string | null;
  navigatorLanguage?: string | null;
}

/** 현재 로케일 결정 순서: 저장값 → 주입값(window.__TPO_LOCALE__) → navigator.language → ko */
export function resolveLocale(sources: LocaleSources): Locale {
  return (
    normalizeLocale(sources.stored) ??
    normalizeLocale(sources.injected) ??
    normalizeLocale(sources.navigatorLanguage) ??
    DEFAULT_LOCALE
  );
}

export function getLocaleMeta(code: Locale = currentLocale): LocaleMeta {
  return LOCALES.find((m) => m.code === code) ?? LOCALES[0];
}

let currentLocale: Locale = DEFAULT_LOCALE;

export function getLocale(): Locale {
  return currentLocale;
}

/** 사전에 번역이 있는지 (한국어는 원문이 키 자체라 항상 true) */
export function hasTranslation(key: string, locale: Locale = currentLocale): boolean {
  if (locale === 'ko') return true;
  return Object.prototype.hasOwnProperty.call(DICTIONARIES[locale], key);
}

/** `{name}` 자리표시자 치환 */
export function formatMessage(template: string, vars?: Record<string, string | number>): string {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (whole, name: string) => {
    const v = vars[name];
    return v === undefined || v === null ? whole : String(v);
  });
}

/**
 * 번역 조회 — 한국어 원문을 키로 쓴다.
 *   t('설정') · t('레벨 {level}', { level: 3 })
 * 한국어에서는 키를 그대로(자리표시자만 치환) 돌려주고,
 * 번역이 없는 키도 한국어 원문으로 폴백한다.
 */
export function t(key: string, vars?: Record<string, string | number>): string {
  const raw = currentLocale === 'ko'
    ? key
    : (DICTIONARIES[currentLocale][key] ?? key);
  return vars ? formatMessage(raw, vars) : raw;
}

function applyDocumentLocale(locale: Locale): void {
  if (typeof document === 'undefined') return;
  const meta = getLocaleMeta(locale);
  document.documentElement.lang = meta.htmlLang;
  document.documentElement.dataset.locale = locale;
}

declare global {
  interface Window {
    /** 데스크톱(스팀) 래퍼가 주입하는 초기 로케일 훅 */
    __TPO_LOCALE__?: string;
  }
}

/** 부팅 1회 — 저장값 → 주입값 → 브라우저 언어 → ko 순으로 정하고 문서 언어를 맞춘다. */
export function initI18n(): Locale {
  let stored: string | null = null;
  try {
    stored = AppStorage.getItem(LOCALE_STORAGE_KEY);
  } catch (_) {
    stored = null;
  }
  const injected = typeof window !== 'undefined' ? window.__TPO_LOCALE__ ?? null : null;
  const nav = typeof navigator !== 'undefined' ? navigator.language : null;
  currentLocale = resolveLocale({ stored, injected, navigatorLanguage: nav });
  applyDocumentLocale(currentLocale);
  return currentLocale;
}

/** 테스트용 — 상태만 되돌린다(저장소·문서 건드리지 않음). */
export function resetLocaleForTests(locale: Locale = DEFAULT_LOCALE): void {
  currentLocale = locale;
}

/**
 * 언어 전환 — 즉시 적용.
 *  1) 저장(AppStorage → localStorage/토스 Storage 공용)
 *  2) <html lang>·data-locale(→ CSS 폰트 스택)
 *  3) data-i18n 정적 문구 재적용 + 자동 축소 재계산
 *  4) tpo:localechange 이벤트 → 동적 화면(메뉴 제목·HUD·설정 토글 등)이 다시 그림
 */
export function setLocale(next: Locale, opts: { persist?: boolean } = {}): void {
  const locale: Locale = isLocale(next) ? next : DEFAULT_LOCALE;
  currentLocale = locale;
  if (opts.persist !== false) {
    try {
      AppStorage.setItem(LOCALE_STORAGE_KEY, locale);
    } catch (_) {
      /* 저장 불가 환경 무시 — 이번 세션에는 적용된다 */
    }
  }
  applyDocumentLocale(locale);
  applyStaticI18n();
  if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
    window.dispatchEvent(new CustomEvent(LOCALE_CHANGE_EVENT, { detail: { locale } }));
  }
}

/** 현재 로케일의 HTML/캔버스 폰트 스택 문자열 */
export function localeFontStack(locale: Locale = currentLocale): string {
  return getLocaleMeta(locale).fontStack;
}

/** 캔버스 ctx.font 용 — `${weight} ${px}px ${localeFontStack}` */
export function canvasFont(weight: number | string, px: number, locale: Locale = currentLocale): string {
  return `${weight} ${px}px ${localeFontStack(locale)}`;
}

/**
 * data-i18n 정적 문구를 현재 로케일로 다시 칠한다.
 *  · `[data-i18n]` → textContent
 *  · `[data-i18n-aria-label]`, `[data-i18n-title]`, `[data-i18n-placeholder]` → 해당 속성
 * 끝나면 `[data-autofit]` 요소를 다시 맞춘다.
 */
export function applyStaticI18n(root?: ParentNode): void {
  if (typeof document === 'undefined') return;
  const base: ParentNode = root ?? document;
  base.querySelectorAll<HTMLElement>('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    if (!key) return;
    const value = t(key);
    if (el.textContent !== value) el.textContent = value;
  });
  const attrPairs: ReadonlyArray<[string, string]> = [
    ['data-i18n-aria-label', 'aria-label'],
    ['data-i18n-title', 'title'],
    ['data-i18n-placeholder', 'placeholder'],
  ];
  for (const [dataAttr, target] of attrPairs) {
    base.querySelectorAll<HTMLElement>(`[${dataAttr}]`).forEach((el) => {
      const key = el.getAttribute(dataAttr);
      if (!key) return;
      const value = t(key);
      if (el.getAttribute(target) !== value) el.setAttribute(target, value);
    });
  }
  refreshAutoFit(base as ParentNode);
}

/**
 * 설정 모달의 언어 선택(#language-select)을 현재 로케일에 맞추고 변경을 연결한다.
 * 옵션(value)은 LOCALES 코드와 1:1 — 고르면 setLocale 로 즉시 적용·저장된다.
 */
export function bindLanguageSelect(select?: HTMLSelectElement | null): void {
  if (typeof document === 'undefined') return;
  const el = select ?? document.getElementById('language-select') as HTMLSelectElement | null;
  if (!el) return;
  el.value = currentLocale;
  el.addEventListener('change', () => {
    const next = normalizeLocale(el.value);
    if (next) setLocale(next);
  });
  if (typeof window !== 'undefined') {
    window.addEventListener(LOCALE_CHANGE_EVENT, () => {
      if (el.value !== currentLocale) el.value = currentLocale;
    });
  }
}

/** 언어 전환 리스너 등록 — 해제 함수를 돌려준다. */
export function onLocaleChange(handler: (locale: Locale) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const listener = (): void => handler(currentLocale);
  window.addEventListener(LOCALE_CHANGE_EVENT, listener);
  return () => window.removeEventListener(LOCALE_CHANGE_EVENT, listener);
}
