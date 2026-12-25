/**
 * [MODULE: desktop/main.cjs]
 * 시간 우체국 (Time Post Office) — Electron 데스크톱 래퍼 · main 프로세스
 *
 *  · 창: 1280×720(16:9 유지, 최소 960×540) · 메뉴 막대 숨김 · F11 전체 화면 ·
 *    창 밖 링크(http/https/mailto)는 기본 브라우저로 넘긴다.
 *  · 로드: 빌드 산출물 `dist-desktop/` 를 커스텀 프로토콜 `app://game/` 로 서빙한다.
 *    (Vite 프로덕션 번들은 `<script type="module">` 이라 file:// 에서 CORS 로 막히고,
 *     `app://` 는 standard·secure 스킴으로 등록해 localStorage 도 origin 별로 유지된다.)
 *  · 언어: `--locale=ko` / `--locale en` 인자를 정규화해 preload 에 `--tpo-locale=<code>` 로 넘긴다.
 *    스팀 언어 연동은 다음 단계에서 steamworks.js 로 대체할 자리(parseLocaleArg 주석 참고).
 *  · 보안: contextIsolation · sandbox · nodeIntegration=false 기본값 유지, 권한 요청 전부 거부,
 *    외부 창/이동은 차단하고 기본 브라우저로만 연다.
 *
 * [STEAM] 다음 단계(이번 PR 범위 밖)
 *   · main: steamworks.js init(appId) → Steam Cloud Auto-Cloud(userData 경로) 등록
 *   · 언어: SteamApps/SteamUser 의 스팀 언어 코드 → normalizeLocale() → 아래 인자와 같은 경로
 *   · preload: 필요한 Steam API 만 contextBridge 로 최소 노출
 */

'use strict';

const { app, BrowserWindow, Menu, dialog, protocol, net, shell, session } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const APP_SCHEME = 'app';
const APP_HOST = 'game';
const APP_ORIGIN = `${APP_SCHEME}://${APP_HOST}`;
const APP_ENTRY = `${APP_ORIGIN}/index.html`;

const WINDOW_TITLE_KO = '시간 우체국';
const WINDOW_TITLE_EN = 'Time Post Office';
const WINDOW_WIDTH = 1280;
const WINDOW_HEIGHT = 720;
const WINDOW_MIN_WIDTH = 960;
const WINDOW_MIN_HEIGHT = 540;
const WINDOW_ASPECT = 16 / 9;
const BACKGROUND_COLOR = '#100c0a';

/** 패키지된 앱은 extraResources 로 복사한 `resources/app` — 개발 실행은 저장소의 `dist-desktop/` */
const DIST_DIR = app.isPackaged
  ? path.join(process.resourcesPath, 'app')
  : path.resolve(__dirname, '..', 'dist-desktop');
const DIST_PREFIX = DIST_DIR.endsWith(path.sep) ? DIST_DIR : DIST_DIR + path.sep;

const EXTERNAL_PROTOCOLS = new Set(['http:', 'https:', 'mailto:']);

/** `app://` 를 표준·보안 스킴으로 등록 — localStorage 유지·fetch·모듈 로드에 필요(app ready 이전 호출 필수) */
protocol.registerSchemesAsPrivileged([
  {
    scheme: APP_SCHEME,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
]);

/* ───────────────────────── 언어 인자 ───────────────────────── */

/**
 * 게임 i18n 목록(7개)과 같은 규칙으로 정규화한다(src/i18n/index.ts normalizeLocale 과 동일).
 * @param {string | null | undefined} raw
 * @returns {string | null}
 */
function normalizeLocale(raw) {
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

/**
 * `--locale=ko` · `--locale ko` 실행 인자를 읽는다.
 * 인자가 없으면 null → preload 가 훅을 심지 않고 게임은 navigator.language(OS 언어)로 폴백한다.
 * [STEAM] steamworks.js 연동 시 이 함수 끝에서 스팀 언어 코드를 우선 읽도록 바꾼다.
 * @param {string[]} argv
 * @returns {string | null}
 */
function parseLocaleArg(argv) {
  for (let i = 1; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith('--locale=')) return normalizeLocale(arg.slice('--locale='.length));
    if (arg === '--locale' && i + 1 < argv.length) return normalizeLocale(argv[i + 1]);
  }
  return null;
}

const locale = parseLocaleArg(process.argv);

/* ───────────────────────── 프로토콜 서빙 ───────────────────────── */

function textResponse(status, body) {
  return new Response(body, {
    status,
    headers: { 'content-type': 'text/plain; charset=utf-8' },
  });
}

/**
 * `app://game/<상대경로>` → dist-desktop 안의 파일.
 * 경로 이탈(..·인코딩 우회)은 거부하고, 디렉터리면 index.html 을 붙인다.
 * @param {Request} request
 * @returns {Promise<Response>}
 */
async function handleAppRequest(request) {
  let url;
  try {
    url = new URL(request.url);
  } catch (_) {
    return textResponse(400, 'Bad Request');
  }
  if (url.protocol !== `${APP_SCHEME}:` || url.host !== APP_HOST) {
    return textResponse(404, 'Not Found');
  }
  let relPath;
  try {
    relPath = decodeURIComponent(url.pathname);
  } catch (_) {
    return textResponse(400, 'Bad Request');
  }
  if (relPath.includes('\0')) return textResponse(400, 'Bad Request');
  if (relPath === '/' || relPath === '') relPath = '/index.html';

  let target = path.resolve(DIST_DIR, `.${relPath}`);
  if (target !== DIST_DIR && !target.startsWith(DIST_PREFIX)) {
    return textResponse(403, 'Forbidden');
  }

  try {
    const stat = await fs.promises.stat(target);
    if (stat.isDirectory()) target = path.join(target, 'index.html');
    else if (!stat.isFile()) return textResponse(404, 'Not Found');
    const fileStat = stat.isDirectory() ? await fs.promises.stat(target) : stat;
    if (!fileStat.isFile()) return textResponse(404, 'Not Found');
  } catch (_) {
    return textResponse(404, 'Not Found');
  }

  // Chromium 의 file URL 로더가 확장자로 Content-Type 을 채운다(js·css·webp·woff2 등).
  return net.fetch(pathToFileURL(target).toString());
}

/* ───────────────────────── 창·보안 ───────────────────────── */

/** @type {BrowserWindow | null} */
let mainWindow = null;

function isAppUrl(rawUrl) {
  try {
    const url = new URL(rawUrl);
    return url.protocol === `${APP_SCHEME}:` && url.host === APP_HOST;
  } catch (_) {
    return false;
  }
}

/** 허용된 외부 스킴만 기본 브라우저로 연다 */
function openExternalIfAllowed(rawUrl) {
  try {
    const url = new URL(rawUrl);
    if (!EXTERNAL_PROTOCOLS.has(url.protocol)) return false;
    void shell.openExternal(url.toString());
    return true;
  } catch (_) {
    return false;
  }
}

function createMainWindow() {
  const iconPath = path.join(__dirname, 'build', process.platform === 'win32' ? 'icon.ico' : 'icon.png');
  const win = new BrowserWindow({
    width: WINDOW_WIDTH,
    height: WINDOW_HEIGHT,
    minWidth: WINDOW_MIN_WIDTH,
    minHeight: WINDOW_MIN_HEIGHT,
    useContentSize: true,
    center: true,
    show: false,
    backgroundColor: BACKGROUND_COLOR,
    title: locale && locale !== 'ko' ? WINDOW_TITLE_EN : WINDOW_TITLE_KO,
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: false,
      devTools: !app.isPackaged,
      additionalArguments: locale ? [`--tpo-locale=${locale}`] : [],
    },
  });

  mainWindow = win;
  // 메뉴 막대 숨김 — Alt 로도 열리지 않게 메뉴 자체를 없다.
  Menu.setApplicationMenu(null);
  // 16:9 비율 유지(콘텐츠 영역 기준).
  win.setAspectRatio(WINDOW_ASPECT);

  // F11 → 전체 화면 토글(자세한 단축키는 desktop/README.md).
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.key === 'F11') {
      event.preventDefault();
      win.setFullScreen(!win.isFullScreen());
    }
  });

  // 새 창: 전부 막고 외부 HTTP(S)·mailto 만 기본 브라우저로.
  win.webContents.setWindowOpenHandler(({ url }) => {
    openExternalIfAllowed(url);
    return { action: 'deny' };
  });

  // 문서 이동: app://game 밖으로 나가는 이동은 막고 기본 브라우저로.
  win.webContents.on('will-navigate', (event, url) => {
    if (isAppUrl(url)) return;
    event.preventDefault();
    openExternalIfAllowed(url);
  });

  win.once('ready-to-show', () => {
    win.show();
  });
  win.on('closed', () => {
    if (mainWindow === win) mainWindow = null;
  });

  void win.loadURL(APP_ENTRY).catch((err) => {
    console.error('[desktop] 게임 페이지 로드 실패', err);
  });
  return win;
}

/* ───────────────────────── 앱 수명주기 ───────────────────────── */

const gotSingleInstanceLock = app.requestSingleInstanceLock();

if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  });

  // webview 첨부 등 래퍼가 쓰지 않는 기능은 차단.
  app.on('web-contents-created', (_event, contents) => {
    contents.on('will-attach-webview', (event) => {
      event.preventDefault();
    });
  });

  void app.whenReady().then(() => {
    if (!fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
      dialog.showErrorBox(
        WINDOW_TITLE_KO,
        '게임 파일(dist-desktop)을 찾을 수 없습니다.\n저장소 루트에서 `npm run build:desktop` 을 먼저 실행해 주세요.',
      );
      app.quit();
      return;
    }

    protocol.handle(APP_SCHEME, (request) => handleAppRequest(request));

    // 게임이 쓰지 않는 기기 권한(카메라·마이크·알림 등)은 전부 거부.
    session.defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) => {
      callback(false);
    });
    session.defaultSession.setPermissionCheckHandler(() => false);

    createMainWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
