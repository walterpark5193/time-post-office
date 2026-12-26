/**
 * [MODULE: src/platform/screen.ts]
 * 앱인토스(토스 미니앱) 화면 제어 안전 래퍼 — E6 게임 종료 확인 모달.
 *
 *  · 앱인토스 Android 뒤로가기(내비게이션 바 뒤로 버튼)는 `graniteEvent.addEventListener('backEvent', …)`
 *    로 들어오며, onEvent 가 기본 뒤로가기를 막는다 → 우리가 직접 동작(모달 닫기·메뉴 1스텝·종료 확인)을 정한다.
 *  · 앱 종료는 `Screen.close({ confirm: true })` — 토스가 종료 확인 바텀시트를 띄우고 「종료하기」를 누를 때만 닫는다.
 *  · 상단 X 버튼은 앱인토스 내비게이션 바가 처리한다(게임 앱은 SDK 2.9.2+ 에서 종료 확인 모달). 커스터마이징 불가이고
 *    화면 안에 별도 X/닫기 버튼을 두면 검수 반려 사유라 이 모듈은 X 를 만들지 않는다.
 *
 *  SDK 연결 지점 (E1 — `@apps-in-toss/web-framework` 설치는 콘솔 appName 확정 후):
 *    main.ts 에서 `setTossSdkBridge({ graniteEvent, Screen })` 한 줄로 연결하면 이 래퍼 전체가 살아난다.
 *    웹(GitHub Pages · 로컬)에는 브리지가 없어 모든 함수가 에러 없이 no-op 폴백한다
 *    (subscribeBackEvent → false, closeScreen → false, isTossScreenAvailable → false).
 *
 *  테스트·로컬 스모크용 주입구: 브라우저 전역 `window.__TPO_TOSS_SDK__` 에 같은 모양의 브리지를 넣으면
 *  웹에서도 토스 환경을 흉내 낼 수 있다(Playwright 검증 하네스가 사용). 값이 없으면 웹 = no-op.
 *
 *  뒤로가기 라우팅(`resolveBackAction`)은 DOM 과 무관한 순수 함수라 단위 테스트(tests/screen.test.ts)로 검증한다.
 */

/** graniteEvent.addEventListener('backEvent', …) 인자 (앱인토스 SDK 3.x) */
export interface GraniteBackEventArgs {
  onEvent: () => void;
  onError?: (error: unknown) => void;
}

/** main.ts · 테스트가 넘기는 앱인토스 SDK 브리지 (쓰는 부분만 좁혀 정의) */
export interface TossSdkBridge {
  graniteEvent?: {
    addEventListener(event: 'backEvent', args: GraniteBackEventArgs): (() => void) | void;
  } | null;
  Screen?: {
    close(options?: { confirm?: boolean }): Promise<void> | void;
  } | null;
}

declare global {
  interface Window {
    /** 앱인토스 SDK 브리지 주입구 — main.ts(setTossSdkBridge) 또는 로컬 스모크(모의 브리지)가 채운다 */
    __TPO_TOSS_SDK__?: TossSdkBridge;
  }
}

/** 모듈이 들고 있는 브리지 (setTossSdkBridge 로 설정) */
let injectedBridge: TossSdkBridge | null = null;
/** 현재 등록된 backEvent 해제 함수 — 중복 등록 방지·해제용 */
let activeBackUnsub: (() => void) | null = null;

/** 앱인토스 SDK 브리지 설정. null 이면 해제(웹 no-op). */
export function setTossSdkBridge(bridge: TossSdkBridge | null): void {
  injectedBridge = bridge;
}

/** 주입된 브리지 → 없으면 브라우저 전역 주입구(스모크·테스트용) → 없으면 null */
export function getTossSdkBridge(): TossSdkBridge | null {
  if (injectedBridge) return injectedBridge;
  if (typeof window !== 'undefined' && window && window.__TPO_TOSS_SDK__) {
    return window.__TPO_TOSS_SDK__;
  }
  return null;
}

/**
 * 토스 미니앱 WebView 안인지 — 호스트가 `*.tossmini.com` 인지로 판별한다.
 * (출시 `https://<appName>.apps.tossmini.com`, QR 테스트 `https://<appName>.private-apps.tossmini.com`)
 * GitHub Pages(`*.github.io`)·로컬(localhost)은 false.
 */
export function isTossWebView(hostname?: string): boolean {
  const host = hostname ?? (typeof window !== 'undefined' && window.location ? window.location.hostname : '');
  if (!host) return false;
  const lower = host.toLowerCase();
  return lower === 'tossmini.com' || lower.endsWith('.tossmini.com');
}

/** backEvent 구독이 가능한 브리지인지 (웹 false) */
export function canUseTossBackEvent(): boolean {
  const g = getTossSdkBridge()?.graniteEvent;
  return !!g && typeof g.addEventListener === 'function';
}

/** Screen.close 가 가능한 브리지인지 (웹 false) — 일시정지 모달의 「배달 그만두고 나가기」 버튼 노출 판단에 쓴다 */
export function isTossScreenAvailable(): boolean {
  const s = getTossSdkBridge()?.Screen;
  return !!s && typeof s.close === 'function';
}

/**
 * 앱인토스 뒤로가기 이벤트를 구독한다. 이미 구독이 있으면 먼저 해제하고 교체한다.
 * 반환값: 실제로 등록됐으면 true, 웹(브리지 없음)·등록 실패면 false(에러 없는 no-op).
 */
export function subscribeBackEvent(onBack: () => void): boolean {
  unsubscribeBackEvent();
  const g = getTossSdkBridge()?.graniteEvent;
  if (!g || typeof g.addEventListener !== 'function') return false;
  try {
    const unsub = g.addEventListener('backEvent', {
      onEvent: () => {
        try {
          onBack();
        } catch (err) {
          console.error('[screen] backEvent 처리 오류', err);
        }
      },
      onError: (err) => {
        console.error('[screen] backEvent 오류', err);
      },
    });
    activeBackUnsub = typeof unsub === 'function' ? unsub : () => { /* SDK 가 해제 함수를 안 주면 빈 함수 */ };
    return true;
  } catch (err) {
    console.error('[screen] backEvent 등록 실패', err);
    activeBackUnsub = null;
    return false;
  }
}

/** 등록된 backEvent 구독을 해제한다(pagehide·중복 등록 교체·테스트 초기화). 없으면 no-op. */
export function unsubscribeBackEvent(): void {
  const fn = activeBackUnsub;
  activeBackUnsub = null;
  if (!fn) return;
  try {
    fn();
  } catch (err) {
    console.error('[screen] backEvent 해제 오류', err);
  }
}

/** 현재 backEvent 구독이 살아 있는지 */
export function hasBackSubscription(): boolean {
  return activeBackUnsub !== null;
}

/**
 * 앱인토스 화면 닫기 — 기본은 `confirm: true`(토스 종료 확인 바텀시트 → 「종료하기」 눌러야 닫힘).
 * 웹(브리지 없음)에서는 무동작(false) 폴백. 닫기 호출이 실패해도 예외를 던지지 않는다.
 */
export async function closeScreen(options: { confirm?: boolean } = { confirm: true }): Promise<boolean> {
  const s = getTossSdkBridge()?.Screen;
  if (!s || typeof s.close !== 'function') return false;
  try {
    await s.close({ confirm: options.confirm !== false });
    return true;
  } catch (err) {
    console.error('[screen] Screen.close 실패', err);
    return false;
  }
}

/* ───────────────────────── 뒤로가기 라우팅 상태 머신 (순수 함수) ───────────────────────── */

export type MenuScreenId = 'title' | 'character' | 'stage' | 'upgrades' | 'codex' | 'journal' | 'shop';

/** backEvent 시점 화면 상태 스냅샷 — GameScene 이 채운다 */
export interface BackRoutingState {
  /** menu=타이틀 메뉴 / run=전투 진행 중(시작했고 결과 아님) / result=결과 화면 */
  phase: 'menu' | 'run' | 'result';
  /** 현재 메뉴 화면 (타이틀 · 배달원 · 지도 · 강화 · 도감 · 기록) */
  menuScreen: MenuScreenId;
  /** 설정 모달 열림 */
  settingsOpen: boolean;
  /** 우리 종료 확인 모달(#exit-confirm-modal) 열림 */
  exitConfirmOpen: boolean;
  /** 닫을 수 없는 팝업(레벨업 카드 선택 · 소포 개봉 · 연장 근무 · 소포 열기 · 해금 확인) 열림 → 뒤로가기 무시 */
  blockingModalOpen: boolean;
}

export type BackAction =
  | 'noop'
  | 'close-exit-confirm'
  | 'close-settings'
  | 'menu-step-back'
  | 'pause-and-confirm-exit'
  | 'confirm-exit-from-title'
  | 'result-to-menu';

/**
 * 앱인토스 뒤로가기 한 번의 동작을 정한다 (우선순위 순).
 *  1) 종료 확인 모달이 열려 있으면 닫기(= [계속 달리기])
 *  2) 닫을 수 없는 팝업이 열려 있으면 무시
 *  3) 설정 모달이 열려 있으면 닫기
 *  4) 결과 화면이면 메뉴로
 *  5) 전투 중이면 일시정지 + 체크포인트 저장 + 종료 확인 모달
 *  6) 타이틀 아래 메뉴 화면이면 MENU_BACK_EVENT 1스텝 뒤로가기
 *  7) 최상위 타이틀이면 종료 확인 모달
 */
export function resolveBackAction(state: BackRoutingState): BackAction {
  if (state.exitConfirmOpen) return 'close-exit-confirm';
  if (state.blockingModalOpen) return 'noop';
  if (state.settingsOpen) return 'close-settings';
  if (state.phase === 'result') return 'result-to-menu';
  if (state.phase === 'run') return 'pause-and-confirm-exit';
  if (state.menuScreen !== 'title') return 'menu-step-back';
  return 'confirm-exit-from-title';
}

/** 테스트 전용 초기화 — 구독 해제 + 브리지 제거 */
export function resetForTests(): void {
  unsubscribeBackEvent();
  injectedBridge = null;
}
