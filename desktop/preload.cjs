/**
 * [MODULE: desktop/preload.cjs]
 * 시간 우체국 — Electron 데스크톱 래퍼 preload (최소 권한)
 *
 *  · main.cjs 가 `--locale` 인자(또는 다음 단계의 스팀 언어 코드)를 정규화해
 *    `--tpo-locale=<code>` 로 additionalArguments 에 실어 보낸다.
 *  · 게임 i18n 은 `window.__TPO_LOCALE__` 를 읽는다(src/i18n/index.ts — 저장값 다음 우선순위).
 *    여기서는 그 훅 하나만 노출한다. Node API·IPC 는 노출하지 않는다(contextIsolation 유지).
 *  · [STEAM] steamworks.js 연동 시 preload 에서 Steam API 를 필요한 만큼만
 *    contextBridge.exposeInMainWorld 로 추가한다.
 */

'use strict';

const { contextBridge } = require('electron');

const LOCALE_ARG_PREFIX = '--tpo-locale=';
const localeArg = process.argv.find((arg) => arg.startsWith(LOCALE_ARG_PREFIX));
const injectedLocale = localeArg ? localeArg.slice(LOCALE_ARG_PREFIX.length) : '';

if (injectedLocale) {
  try {
    contextBridge.exposeInMainWorld('__TPO_LOCALE__', injectedLocale);
  } catch (err) {
    console.warn('[desktop/preload] __TPO_LOCALE__ 노출 실패', err);
  }
}
