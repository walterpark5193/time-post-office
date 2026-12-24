/**
 * 앱인토스 화면 제어 래퍼 단위 테스트 (src/platform/screen.ts — E6 종료 확인 모달)
 *   실행: npm run test:screen  (Node 22 --experimental-strip-types, 추가 의존성 없음)
 *
 *  검증 항목:
 *   · 웹(GitHub Pages) 폴백 — 브리지 없음: 구독 false·Screen.close false·버튼 노출 false·에러 0
 *   · backEvent 핸들러 등록/해제 — 중복 등록 시 이전 구독 해제, onEvent 예외 격리, 등록 실패 시 false
 *   · Screen.close({ confirm: true }) 기본 옵션 · 실패(reject) 시 false
 *   · isTossWebView 호스트 판별 (*.tossmini.com 만 true)
 *   · window.__TPO_TOSS_SDK__ 전역 주입구
 *   · resolveBackAction 상태 머신 — 모달/설정/결과/전투/하위 메뉴/타이틀 우선순위
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  setTossSdkBridge,
  getTossSdkBridge,
  isTossWebView,
  canUseTossBackEvent,
  isTossScreenAvailable,
  subscribeBackEvent,
  unsubscribeBackEvent,
  hasBackSubscription,
  closeScreen,
  resolveBackAction,
  resetForTests,
  type BackRoutingState,
  type TossSdkBridge,
} from '../src/platform/screen.ts';

type FakeBridge = TossSdkBridge & {
  listeners: Array<{ event: string; onEvent: () => void; onError?: (e: unknown) => void }>;
  unsubCalls: number;
  closeCalls: Array<{ confirm?: boolean }>;
};

function makeFakeBridge(opts: {
  throwOnSubscribe?: boolean;
  closeRejects?: boolean;
  noUnsubReturn?: boolean;
} = {}): FakeBridge {
  const listeners: FakeBridge['listeners'] = [];
  const fake: FakeBridge = {
    listeners,
    unsubCalls: 0,
    closeCalls: [],
    graniteEvent: {
      addEventListener(event, args) {
        if (opts.throwOnSubscribe) throw new Error('subscribe failed');
        listeners.push({ event, onEvent: args.onEvent, onError: args.onError });
        if (opts.noUnsubReturn) return;
        return () => { fake.unsubCalls++; };
      },
    },
    Screen: {
      async close(options) {
        fake.closeCalls.push(options ?? {});
        if (opts.closeRejects) throw new Error('close failed');
      },
    },
  };
  return fake;
}

test('웹 폴백 — 브리지가 없으면 모두 에러 없이 no-op', async () => {
  resetForTests();
  assert.equal(getTossSdkBridge(), null);
  assert.equal(canUseTossBackEvent(), false);
  assert.equal(isTossScreenAvailable(), false);
  let called = 0;
  assert.equal(subscribeBackEvent(() => { called++; }), false);
  assert.equal(hasBackSubscription(), false);
  unsubscribeBackEvent(); // no-op, throw 없음
  assert.equal(await closeScreen(), false);
  assert.equal(await closeScreen({ confirm: true }), false);
  assert.equal(await closeScreen({ confirm: false }), false);
  assert.equal(called, 0);
});

test('isTossWebView — *.tossmini.com 만 true, GitHub Pages·로컬·유사 도메인은 false', () => {
  assert.equal(isTossWebView('time-post-office.apps.tossmini.com'), true);
  assert.equal(isTossWebView('time-post-office.private-apps.tossmini.com'), true);
  assert.equal(isTossWebView('tossmini.com'), true);
  assert.equal(isTossWebView('TOSS-APP.APPS.TOSSMINI.COM'), true);
  assert.equal(isTossWebView('walterpark5193.github.io'), false);
  assert.equal(isTossWebView('localhost'), false);
  assert.equal(isTossWebView('127.0.0.1'), false);
  assert.equal(isTossWebView(''), false);
  assert.equal(isTossWebView('eviltossmini.com'), false);
  assert.equal(isTossWebView('tossmini.com.evil.example'), false);
});

test('backEvent 등록/해제 — 구독 true · onEvent 호출 · unsubscribe 로 해제', () => {
  resetForTests();
  const fake = makeFakeBridge();
  setTossSdkBridge(fake);
  assert.equal(canUseTossBackEvent(), true);
  assert.equal(isTossScreenAvailable(), true);
  let called = 0;
  assert.equal(subscribeBackEvent(() => { called++; }), true);
  assert.equal(hasBackSubscription(), true);
  assert.equal(fake.listeners.length, 1);
  assert.equal(fake.listeners[0].event, 'backEvent');
  assert.equal(typeof fake.listeners[0].onError, 'function');
  fake.listeners[0].onEvent();
  fake.listeners[0].onEvent();
  assert.equal(called, 2);
  unsubscribeBackEvent();
  assert.equal(fake.unsubCalls, 1);
  assert.equal(hasBackSubscription(), false);
  unsubscribeBackEvent(); // 두 번째 해제는 no-op
  assert.equal(fake.unsubCalls, 1);
  resetForTests();
});

test('backEvent 중복 등록 — 새 구독이 이전 구독을 먼저 해제하고 교체한다', () => {
  resetForTests();
  const fake = makeFakeBridge();
  setTossSdkBridge(fake);
  let a = 0; let b = 0;
  assert.equal(subscribeBackEvent(() => { a++; }), true);
  assert.equal(subscribeBackEvent(() => { b++; }), true);
  assert.equal(fake.unsubCalls, 1);
  assert.equal(fake.listeners.length, 2);
  fake.listeners[1].onEvent(); // 새 핸들러만 살아 있다
  assert.equal(a, 0);
  assert.equal(b, 1);
  resetForTests();
});

test('backEvent onEvent 예외는 격리되어 다음 이벤트를 막지 않는다', () => {
  resetForTests();
  const fake = makeFakeBridge();
  setTossSdkBridge(fake);
  const origError = console.error;
  let logged = 0;
  console.error = () => { logged++; };
  try {
    let calls = 0;
    subscribeBackEvent(() => { calls++; throw new Error('boom'); });
    assert.doesNotThrow(() => fake.listeners[0].onEvent());
    assert.doesNotThrow(() => fake.listeners[0].onEvent());
    assert.equal(calls, 2);
    assert.equal(logged, 2);
  } finally {
    console.error = origError;
    resetForTests();
  }
});

test('backEvent 등록 실패(브리지 throw) — false 반환 · 구독 없음 · 예외 없음', () => {
  resetForTests();
  const fake = makeFakeBridge({ throwOnSubscribe: true });
  setTossSdkBridge(fake);
  const origError = console.error;
  console.error = () => {};
  try {
    assert.equal(subscribeBackEvent(() => {}), false);
    assert.equal(hasBackSubscription(), false);
  } finally {
    console.error = origError;
    resetForTests();
  }
});

test('backEvent 해제 함수를 SDK 가 안 줘도 구독 상태는 false 로 정리된다', () => {
  resetForTests();
  setTossSdkBridge(makeFakeBridge({ noUnsubReturn: true }));
  assert.equal(subscribeBackEvent(() => {}), true);
  assert.equal(hasBackSubscription(), true);
  assert.doesNotThrow(() => unsubscribeBackEvent());
  assert.equal(hasBackSubscription(), false);
  resetForTests();
});

test('closeScreen — 기본 { confirm: true } · confirm: false 전달 · reject 시 false', async () => {
  resetForTests();
  const fake = makeFakeBridge();
  setTossSdkBridge(fake);
  assert.equal(await closeScreen(), true);
  assert.deepEqual(fake.closeCalls[0], { confirm: true });
  assert.equal(await closeScreen({ confirm: false }), true);
  assert.deepEqual(fake.closeCalls[1], { confirm: false });
  resetForTests();

  const bad = makeFakeBridge({ closeRejects: true });
  setTossSdkBridge(bad);
  const origError = console.error;
  console.error = () => {};
  try {
    assert.equal(await closeScreen({ confirm: true }), false);
  } finally {
    console.error = origError;
    resetForTests();
  }
});

test('브리지의 Screen 이 없으면 isTossScreenAvailable false · closeScreen false (backEvent 만 있는 부분 브리지)', async () => {
  resetForTests();
  setTossSdkBridge({ graniteEvent: { addEventListener: () => () => {} }, Screen: null });
  assert.equal(canUseTossBackEvent(), true);
  assert.equal(isTossScreenAvailable(), false);
  assert.equal(await closeScreen(), false);
  resetForTests();
});

test('window.__TPO_TOSS_SDK__ 전역 주입구 — 주입된 브리지보다 모듈 브리지가 우선', () => {
  resetForTests();
  const globalBridge = makeFakeBridge();
  const moduleBridge = makeFakeBridge();
  (globalThis as { window?: unknown }).window = { __TPO_TOSS_SDK__: globalBridge };
  try {
    assert.equal(getTossSdkBridge(), globalBridge);
    assert.equal(isTossScreenAvailable(), true);
    setTossSdkBridge(moduleBridge);
    assert.equal(getTossSdkBridge(), moduleBridge);
    setTossSdkBridge(null);
    assert.equal(getTossSdkBridge(), globalBridge);
  } finally {
    delete (globalThis as { window?: unknown }).window;
    resetForTests();
  }
  assert.equal(getTossSdkBridge(), null);
});

const baseState: BackRoutingState = {
  phase: 'menu',
  menuScreen: 'title',
  settingsOpen: false,
  exitConfirmOpen: false,
  blockingModalOpen: false,
};

test('resolveBackAction — 종료 확인 모달이 열려 있으면 뒤로가기는 닫기(계속 달리기)', () => {
  assert.equal(resolveBackAction({ ...baseState, exitConfirmOpen: true }), 'close-exit-confirm');
  assert.equal(resolveBackAction({ ...baseState, phase: 'run', exitConfirmOpen: true }), 'close-exit-confirm');
  assert.equal(resolveBackAction({ ...baseState, phase: 'run', exitConfirmOpen: true, blockingModalOpen: true }), 'close-exit-confirm');
});

test('resolveBackAction — 닫을 수 없는 팝업이 열려 있으면 무시(다른 조건보다 우선)', () => {
  assert.equal(resolveBackAction({ ...baseState, phase: 'run', blockingModalOpen: true }), 'noop');
  assert.equal(resolveBackAction({ ...baseState, phase: 'run', blockingModalOpen: true, settingsOpen: true }), 'noop');
  assert.equal(resolveBackAction({ ...baseState, phase: 'result', blockingModalOpen: true }), 'noop');
  assert.equal(resolveBackAction({ ...baseState, menuScreen: 'stage', blockingModalOpen: true }), 'noop');
});

test('resolveBackAction — 설정 모달이 열려 있으면 닫기', () => {
  assert.equal(resolveBackAction({ ...baseState, settingsOpen: true }), 'close-settings');
  assert.equal(resolveBackAction({ ...baseState, phase: 'run', settingsOpen: true }), 'close-settings');
  assert.equal(resolveBackAction({ ...baseState, menuScreen: 'character', settingsOpen: true }), 'close-settings');
});

test('resolveBackAction — 결과 화면은 메뉴로', () => {
  assert.equal(resolveBackAction({ ...baseState, phase: 'result' }), 'result-to-menu');
  assert.equal(resolveBackAction({ ...baseState, phase: 'result', menuScreen: 'stage' }), 'result-to-menu');
});

test('resolveBackAction — 전투 진행 중이면 일시정지 + 종료 확인', () => {
  assert.equal(resolveBackAction({ ...baseState, phase: 'run' }), 'pause-and-confirm-exit');
  // 메뉴 화면 값이 뭐든 전투 중이면 전투 규칙
  assert.equal(resolveBackAction({ ...baseState, phase: 'run', menuScreen: 'character' }), 'pause-and-confirm-exit');
});

test('resolveBackAction — 메뉴: 하위 화면은 1스텝 뒤로, 최상위 타이틀만 종료 확인', () => {
  for (const menuScreen of ['character', 'stage', 'upgrades', 'codex', 'journal'] as const) {
    assert.equal(resolveBackAction({ ...baseState, menuScreen }), 'menu-step-back', menuScreen);
  }
  assert.equal(resolveBackAction({ ...baseState, menuScreen: 'title' }), 'confirm-exit-from-title');
});
