# 시간 우체국 — PC 래퍼 (Electron 프로토타입)

웹 빌드(`dist-desktop/`)를 Electron 으로 감싸 Windows `.exe` 로 내보내는 **프로토타입**입니다.
스팀 SDK 연동·실제 스팀 빌드 업로드·스토브 등록은 다음 단계이며, 이 폴더는 PC 판매용 실행 파일의 뼈대만 다룹니다.

| 항목 | 값 |
| --- | --- |
| 표시 이름 | `시간 우체국` (English `Time Post Office`) |
| 실행 파일명 | `time-post-office.exe` |
| appId | `com.summergleam.timepostoffice` |
| 게시자 · 저작권 | `Summer Gleam` · Copyright © 2026 Summer Gleam |
| 라이선스 | `UNLICENSED` (저장소 LICENSE 기준, 코드만 — 폰트 Pretendard 는 SIL OFL 1.1) |
| 버전 | `0.3.0` (루트 `package.json` 과 맞춤) |

## 구성

```
desktop/
  main.cjs            Electron main 프로세스 — 창·app:// 프로토콜·보안·언어 인자·F11
  preload.cjs         최소 preload — window.__TPO_LOCALE__ 훅 하나만 노출
  package.json        electron / electron-builder devDependencies · Windows 패키징 설정
  package-lock.json
  build/icon.png      512×512 앱 아이콘 (title-hero-wide.webp 의 시간 우체통 크롭, 임시)
  build/icon.ico      Windows 아이콘 (16·24·32·48·64·128·256px)
  README.md           이 문서
```

아이콘은 기존 타이틀 아트(`src/assets/title-hero-wide.webp`)의 우체통 부분을 정사각형으로 잘라 썼습니다.
아트 팀에서 공식 앱 아이콘을 주면 `desktop/build/icon.png`·`icon.ico` 만 교체하면 됩니다.

## 게임 로드 방식 — 왜 `app://game` 인가

빌드 산출물은 `npm run build:desktop` 이 만드는 **`dist-desktop/`**(`base: './'`, `outDir: 'dist-desktop'`, `sourcemap: false`)입니다.

- Vite 프로덕션 번들은 `<script type="module">` 로 로드되는데, Chromium 은 `file://` 에서 모듈 스크립트를 CORS 로 막습니다.
- `localStorage` 도 `file://` 처럼 opaque origin 이 아니라 **origin 별 저장소**가 있어야 재실행 후에도 유지됩니다.
- 그래서 `main.cjs` 는 `app` 스킴을 `protocol.registerSchemesAsPrivileged({ standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true })` 로 등록하고, `protocol.handle('app', …)` 로 `dist-desktop/` 안의 파일만 `app://game/…` 로 서빙합니다. `index.html` 의 자산은 모두 `./assets/…`·`./fonts/…` 상대경로로 참조됩니다.
  - 요청 경로는 `path.resolve` 뒤 `dist-desktop/` 밖으로 나가면 403, 없으면 404. 디렉터리는 `index.html` 로 연결.
  - `src/config/loadConfig.ts` 의 `engine.json` 은 빌드 타임에 번들로 들어가는 정적 import 라 런타임 `fetch` 가 없고, 아틀라스·폰트도 상대경로 자산이라 `app://` 로 그대로 읽힙니다.
- 패키지된 앱은 `extraResources` 로 복사된 `resources/app`(asar 밖)을 서빙하고, 개발 실행은 저장소의 `dist-desktop/` 을 서빙합니다(`app.isPackaged` 분기).

## 빌드와 실행

저장소 루트에서:

```bash
npm ci                         # 웹 의존성 (최초 1회)
npm run build:desktop          # tsc --noEmit && VITE_BUILD_TARGET=desktop vite build → dist-desktop/
npm run desktop:install        # desktop/node_modules (Electron·electron-builder, 최초 1회)
npm run desktop:dev            # dist-desktop/ 을 Electron 창으로 실행
```

언어 인자를 직접 넘기려면:

```bash
cd desktop
npm run dev -- --locale=en     # ko · en · zh-CN · ja · ru · es · pt-BR
```

Windows 패키징(Windows 에서 실행 권장):

```bash
npm run desktop:pack:win       # build:desktop → electron-builder --win (NSIS 설치본 x64 + portable x64)
```

- 산출물: `desktop/release/TimePostOffice-Setup-0.3.0.exe`, `desktop/release/TimePostOffice-0.3.0-portable.exe`, `desktop/release/win-unpacked/time-post-office.exe`
- 설치본만 빼고 풀린 폴더만 확인: `npm run build:desktop && npm --prefix desktop run pack:win:dir`
- Linux 에서 `--win` 전체(NSIS) 패키징은 **wine 이 필요**합니다(electron-builder 가 설치본 보조 exe 를 만들 때 `spawn wine`). `--win --dir`(win-unpacked)는 wine 없이 동작합니다.
- 서명 인증서가 없으면 electron-builder 는 서명을 건너뛰고, Windows SmartScreen 에서 "알 수 없는 게시자" 경고가 뜹니다. `win.signtoolOptions.publisherName` 은 인증서 CN 과 일치해야 합니다.

### `desktop` 관련 npm 스크립트 (루트)

| 스크립트 | 하는 일 |
| --- | --- |
| `build:desktop` | `tsc --noEmit && VITE_BUILD_TARGET=desktop vite build` |
| `desktop:install` | `npm --prefix desktop install` |
| `desktop:dev` | `npm --prefix desktop run dev` |
| `desktop:pack:win` | `npm run build:desktop && npm --prefix desktop run pack:win` |

### 빌드 타깃과 `__ENABLE_BENCH__`

| 타깃 | 실행 | base | outDir | `__ENABLE_BENCH__` |
| --- | --- | --- | --- | --- |
| 웹(기본, GitHub Pages) | `npm run build` | `/time-post-office/` | `dist/` | `true` |
| 토스(앱인토스) | `npm run build:toss` (`VITE_BUILD_TARGET=toss`) | `/` | `dist-toss/` | `false` |
| 데스크톱 | `npm run build:desktop` (`VITE_BUILD_TARGET=desktop`) | `./` | `dist-desktop/` | `false` |

데스크톱은 **배포용 실행 파일에 들어가는 번들**이라 토스와 같은 이유로 벤치 씬(`?bench=1`, `BenchScene` 동적 청크 약 228KB)을 뺐습니다(`__ENABLE_BENCH__=false`). 벤치가 필요하면 웹 빌드/개발 서버를 씁니다.

## 창과 동작

- **1280×720** 콘텐츠 영역(16:9 비율 유지, 최소 **960×540**), 화면 가운데 배치, 배경 `#100c0a`.
- **메뉴 막대 숨김** — `Menu.setApplicationMenu(null)` (Alt 로도 열리지 않음).
- **F11** — 전체 화면 토글 (`before-input-event` 에서 처리).
- **외부 링크** — `window.open`·문서 이동 모두 막고 `http:`·`https:`·`mailto:` 만 기본 브라우저로 엽니다.
- **단일 인스턴스** — 두 번째 실행은 기존 창을 복원·포커스.
- **보안 기본값** — `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`, `webSecurity: true`, `webview` 첨부 차단, 카메라·마이크·알림 등 권한 요청 전부 거부. 패키지 빌드는 DevTools 도 끕니다(`devTools: !app.isPackaged`).

## 언어 훅

게임 i18n(`src/i18n/index.ts`)의 결정 순서는 **저장값(`time_post_office_locale_v1`) → `window.__TPO_LOCALE__` → `navigator.language` → `ko`** 입니다.

- `--locale=ko` / `--locale ko` 인자를 `main.cjs` 가 게임 로케일 7개(`ko`·`en`·`zh-CN`·`ja`·`ru`·`es`·`pt-BR`)로 정규화(`en-US`→`en`, `zh`→`zh-CN`, `pt`→`pt-BR` 등)하고, `webPreferences.additionalArguments` 로 `--tpo-locale=<code>` 를 넘깁니다.
- `preload.cjs` 는 그 값을 `contextBridge.exposeInMainWorld('__TPO_LOCALE__', code)` 로 **훅 하나만** 노출합니다(Node API·IPC 없음).
- 인자가 없으면 훅을 심지 않고, 게임이 OS 언어(`navigator.language`)로 폴백합니다.
- 게임 설정에서 언어를 바꾸면 저장값이 우선하므로, 다음 실행부터는 저장된 언어가 스팀 언어보다 먼저 적용됩니다.

## 저장 위치

`localStorage` 는 `app://game` origin 으로 저장되며, 전부 `app.getPath('userData')` 아래에 있습니다.

| OS | userData 경로 |
| --- | --- |
| Windows | `%APPDATA%\time-post-office-desktop` |
| macOS | `~/Library/Application Support/time-post-office-desktop` |
| Linux | `~/.config/time-post-office-desktop` |

- 실제 데이터: `userData/Local Storage/leveldb/` (Chromium localStorage)
- 저장 키 전수는 `src/save/AppStorage.ts` 의 `APP_STORAGE_KEYS` — 세이브 `time_post_office_save_v1`(+백업·손상 보관), 체크포인트, 일일 도전, 설정·언어, 분석(`time_post_office_analytics_v1`) 등. 앱인토스 Storage 로 갈아탈 때 쓰는 어댑터(`setBackend`)가 이미 있어, 스팀/스토브 클라우드도 같은 자리로 붙일 수 있습니다.

## 다음 단계 (이번 PR 범위 밖)

### Steamworks SDK — `steamworks.js`

- `desktop/package.json` 에 `steamworks.js` 추가. 네이티브 모듈이라 Electron 45 ABI 에 맞춰 다시 빌드해야 합니다(electron-builder 의 `@electron/rebuild` 활용).
- `main.cjs` 앱 초기화 시 `init(appId)` — 개발 중에는 `steam_appid.txt`(저장소에 커밋하지 않음), 스팀 배포본은 스팀 런처가 실행하면 자동 인식.
- **언어**: 스팀 클라이언트 언어(Steam API) → `normalizeLocale()` → `additionalArguments` `--tpo-locale=<code>` (지금 `--locale` 과 같은 경로). 저장값이 우선하는 현재 규칙을 유지할지, 첫 실행에 한해 스팀 언어를 강제할지는 연동 때 정합니다.
- **Steam Cloud Auto-Cloud**: 스팀 파트너 사이트 Auto-Cloud 에 `userData` 의 `Local Storage` 폴더를 등록합니다. Windows root 는 `WinAppDataRoaming` + `time-post-office-desktop/Local Storage` 후보(정확한 root 이름·경로는 파트너 사이트에서 확인 필요). 게임이 지금도 저장 코드(`SaveManager`)로 백업·이식을 지원하므로 1차는 저장 코드, 2차가 Steam Cloud 입니다.
- 업적·오버레이·`SteamID` 기반 플랫폼 간 클라우드 저장은 그 다음 단계(계획은 `work/toss-miniapp-prep/steam-stove-launch-plan.md` §2-3).

### 스토브 스튜디오

- 스토브 빌드는 런처 확인용 **DRM Maker 또는 STOVE SDK** 중 하나가 필수입니다. 업적·DLC 가 필요 없으면 **DRM Maker** 로 충분하므로, 이 래퍼의 `time-post-office.exe` 를 DRM Maker 로 감싼 산출물을 업로드하는 것이 첫 목표입니다.
- 스토브 스튜디오 콘솔 등록에는 사업자등록증·게임제작업 등록증·통신판매업 신고증이 필요합니다(계획 문서 §3).
- 스토브 자체 클라우드 저장이 필요하면 STOVE SDK 연동 후 `AppStorage.setBackend` 어댑터로 붙입니다.

### 나머지

- **코드 서명** — 인증서 구입 후 electron-builder 서명 설정. 그 전까지 Windows SmartScreen 경고가 남습니다.
- **자동 업데이트** — `electron-updater` 는 스팀/스토브 배포 모델이 정해진 뒤 검토.

## 검증 기록 (2026-12-25)

- `npm run build:desktop` 성공 — `dist-desktop/index.html` 이 `./assets/index-*.js`·`./assets/index-*.css`·`./assets/title-hero-wide-*.webp` 상대경로, `.map` 0건, `BenchScene` 0건.
- Electron **45.8.2** 실제 실행(Playwright `_electron`, Linux headless ozone + `--ozone-override-screen-size=1440,900`):
  - `app://game/index.html` 로드 · 창 콘텐츠 1280×720 · 최소 크기 960×540 · 메뉴 막대 없음 · 콘솔 메시지 0 · 페이지 에러 0
  - 한국어 타이틀 화면 렌더 · 첫 실행 AI 고지 확인 → `게임 시작` → 배달원 선택 화면 렌더
  - `localStorage` 재실행 유지: 게임 세이브(`time_post_office_save_v1`)·분석(`time_post_office_analytics_v1`)·검증 키가 같은 userData 로 재실행 후에도 남고, AI 고지 "확인" 상태가 유지돼 두 번째 실행에서는 고지가 다시 뜨지 않음
  - `--locale=en` → `window.__TPO_LOCALE__ = 'en'` · `<html lang="en">` · 타이틀 `Time Post Office` · `Start Game`
  - F11: `before-input-event` 가 키를 받는 것까지 확인. 헤드리스 ozone 은 `setFullScreen` 자체가 상태를 바꾸지 않아(직접 호출도 `false`) 전체 화면 전환은 실창 환경에서 확인 필요
- `electron-builder --win --dir` 성공 — `win-unpacked/time-post-office.exe`(PE32+), `resources/app/index.html`·`assets`·`fonts`. 전체 `--win`(NSIS·portable)은 Linux 에 wine 이 없어 설치본 단계에서 `spawn wine ENOENT` 로 중단.
- `electron-builder --linux dir` 패키지 실행 성공 — 패키지된 바이너리가 `resources/app` 에서 `app://game/index.html` 로드, `isPackaged: true`, 콘솔 에러 0.
- `npm test` 26스위트 497개 PASS · `npm run typecheck` PASS · `npm run build`·`npm run build:toss` PASS.
