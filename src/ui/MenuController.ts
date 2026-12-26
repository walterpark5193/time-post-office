/**
 * [MODULE: src/ui/MenuController.ts]
 * 본게임 메인 화면 메뉴 상태 머신 및 설정 모달 제어.
 * - 흐름: title → character(배달원 선택) → stage(난이도·근무지 선택) → 배달 출발!
 * - 분리 메뉴: upgrades(영구 강화), settings(설정 — 타이틀·일시정지 공용)
 * - GameScene.ts의 기존 DOM ID(#character-select, #stage-select, #meta-upgrades,
 *   #btn-bgm-toggle, #btn-sfx-toggle, #btn-start-bench)와 100% 호환되며 핫패스 할당이 없다.
 * - 선택 요약은 DOM 글자를 읽지 않는다: GameScene 이 보내는
 *   MENU_SELECTION_EVENT 의 실제 선택 이름을 그리고, 초기값은 STAGES[0]과
 *   Engine 이 cfg 에서 넘긴 기본 캐릭터 이름을 쓴다 (PR #17 이월 Minor).
 */

import { STAGES } from '../game/Stages';
import { renderRunSummary } from './mapIcons';
import { onLocaleChange, t } from '../i18n';
import {
  MENU_BACK_EVENT,
  MENU_SCREEN_EVENT,
  MENU_SELECTION_EVENT,
  type MenuBackDetail,
  type MenuScreenDetail,
  type MenuSelectionDetail,
} from './menuSelection';

export type MenuScreen = 'title' | 'character' | 'stage' | 'upgrades' | 'codex' | 'journal' | 'shop';

export interface MenuControllerHandle {
  setScreen: (screen: MenuScreen) => void;
  openSettings: () => void;
  closeSettings: () => void;
  syncSelectionSummary: () => void;
  /** GameScene 이 선택 변경을 직접 알릴 때 쓰는 통로 (이벤트와 같은 결과) */
  setSelection: (selection: Partial<MenuSelectionDetail>) => void;
  /** 현재 메뉴 화면 — 앱인토스 backEvent 라우팅(GameScene.handleBackEvent)이 읽는다 */
  getScreen: () => MenuScreen;
  /** 메뉴 뒤로가기 1스텝 — 상단 ← 뒤로·ESC 와 같은 MENU_BACK_EVENT 계약을 탄다 (backEvent 용) */
  goBack: () => void;
  /** 설정 모달(#settings-modal)이 열려 있는지 — backEvent 가 먼저 닫도록 */
  isSettingsOpen: () => boolean;
}


const SCREEN_TITLES: Readonly<Record<MenuScreen, string>> = {
  title: '',
  character: '배달원 선택',
  stage: '배달 지도',
  upgrades: '영구 강화',
  codex: '우체국 도감',
  journal: '기록 · 업적',
  shop: '기념 우표 상점',
};

/** 화면 제목 옆 작은 영문 부제 — 우체국 인쇄물의 이중 괘선 헤더에 찍히는 라벨. */
const SCREEN_TITLES_EN: Readonly<Record<MenuScreen, string>> = {
  title: '',
  character: 'POSTMAN',
  stage: 'ROUTE',
  upgrades: 'UPGRADES',
  codex: 'ARCHIVE',
  journal: 'JOURNAL',
  shop: 'SHOP',
};

export function initMainMenu(
  defaultCharacterName: string,
): MenuControllerHandle {
  document.body.dataset.appMode = 'game';

  const startOverlay = document.getElementById('start-overlay');
  const settingsModal = document.getElementById('settings-modal');
  const backBtn = document.getElementById('btn-menu-back');
  const stepTitle = document.getElementById('menu-step-title');

  const btnPlay = document.getElementById('btn-menu-play');
  const btnUpgrades = document.getElementById('btn-menu-upgrades');
  const btnCodex = document.getElementById('btn-menu-codex');
  const btnCodexDone = document.getElementById('btn-codex-done');
  const btnJournal = document.getElementById('btn-menu-journal');
  const btnJournalDone = document.getElementById('btn-journal-done');
  const btnShop = document.getElementById('btn-menu-shop');
  const btnShopDone = document.getElementById('btn-shop-done');
  const btnSettings = document.getElementById('btn-menu-settings');
  const btnPauseSettings = document.getElementById('btn-pause-settings');
  const btnCloseSettings = document.getElementById('btn-close-settings');
  const btnToStage = document.getElementById('btn-menu-to-stage');
  const btnUpgradesDone = document.getElementById('btn-upgrades-done');

  const runSummary = document.getElementById('menu-run-summary');

  let currentScreen: MenuScreen = 'title';
  let selection: MenuSelectionDetail = {
    characterName: defaultCharacterName,
    stageName: STAGES[0]?.name ?? '',
    modeName: '',
    characterIdx: 0,
    stageIdx: 0,
    express: false,
  };

  function setSelection(next: Partial<MenuSelectionDetail>): void {
    if (typeof next.characterName === 'string' && next.characterName.length > 0) {
      selection.characterName = next.characterName;
    }
    if (typeof next.stageName === 'string' && next.stageName.length > 0) {
      selection.stageName = next.stageName;
    }
    if (typeof next.modeName === 'string' && next.modeName.length > 0) {
      selection.modeName = next.modeName;
    }
    if (typeof next.characterIdx === 'number') selection.characterIdx = next.characterIdx;
    if (typeof next.stageIdx === 'number') selection.stageIdx = next.stageIdx;
    if (typeof next.express === 'boolean') selection.express = next.express;
    syncSelectionSummary();
  }

  function syncSelectionSummary(): void {
    // 하단 요약은 아이콘(배달원 초상 · 근무지 마을 우표)으로 그린다 — 문구는 aria-label/title 에만 남는다
    if (runSummary) renderRunSummary(runSummary, selection);
  }

  // GameScene 이 선택을 바꿀 때마다 실제 이름을 받는다 (DOM 글자 읽기 제거).
  window.addEventListener(MENU_SELECTION_EVENT, (e: Event) => {
    const detail = (e as CustomEvent<Partial<MenuSelectionDetail>>).detail;
    if (detail) setSelection(detail);
  });

  function setScreen(screen: MenuScreen): void {
    currentScreen = screen;
    if (startOverlay) {
      startOverlay.dataset.menuScreen = screen;
      const box = startOverlay.querySelector<HTMLElement>('.menu-box');
      if (box) box.scrollTop = 0;
    }
    if (backBtn) {
      backBtn.classList.toggle('hidden', screen === 'title');
    }
    if (stepTitle) {
      stepTitle.textContent = t(SCREEN_TITLES[screen]);
      // CSS ::after 가 읽는 영문 부제 (좁은 화면에서는 숨긴다)
      stepTitle.dataset.en = SCREEN_TITLES_EN[screen];
    }
    if (screen === 'character' || screen === 'stage') {
      syncSelectionSummary();
    }
    window.dispatchEvent(
      new CustomEvent<MenuScreenDetail>(MENU_SCREEN_EVENT, { detail: { screen } }),
    );
  }

  /**
   * 뒤로가기 한 번 = 정확히 한 스텝.
   * 화면 안에 하위 단계가 있으면(맵 선택 세부 지도 등) 그 화면이 MENU_BACK_EVENT 를
   * 가로채 그 단계만 되돌리고, 아니면 이전 화면으로 한 단계 물러난다.
   */
  function goBack(): void {
    if (currentScreen === 'title') return;
    const backEvent = new CustomEvent<MenuBackDetail>(MENU_BACK_EVENT, {
      detail: { screen: currentScreen },
      cancelable: true,
    });
    window.dispatchEvent(backEvent);
    if (backEvent.defaultPrevented) return;
    if (currentScreen === 'stage') {
      setScreen('character');
    } else if (currentScreen === 'character' || currentScreen === 'upgrades'
      || currentScreen === 'codex' || currentScreen === 'journal' || currentScreen === 'shop') {
      setScreen('title');
    }
  }

  function openSettings(): void {
    settingsModal?.classList.remove('hidden');
  }

  function closeSettings(): void {
    settingsModal?.classList.add('hidden');
  }

  btnPlay?.addEventListener('click', () => setScreen('character'));
  btnToStage?.addEventListener('click', () => setScreen('stage'));
  btnUpgrades?.addEventListener('click', () => setScreen('upgrades'));
  btnUpgradesDone?.addEventListener('click', () => setScreen('title'));
  btnCodex?.addEventListener('click', () => setScreen('codex'));
  btnCodexDone?.addEventListener('click', () => setScreen('title'));
  btnJournal?.addEventListener('click', () => setScreen('journal'));
  btnJournalDone?.addEventListener('click', () => setScreen('title'));
  btnShop?.addEventListener('click', () => setScreen('shop'));
  btnShopDone?.addEventListener('click', () => setScreen('title'));
  backBtn?.addEventListener('click', goBack);

  btnSettings?.addEventListener('click', openSettings);
  btnPauseSettings?.addEventListener('click', openSettings);
  btnCloseSettings?.addEventListener('click', closeSettings);

  settingsModal?.addEventListener('click', (e: MouseEvent) => {
    if (e.target === settingsModal) closeSettings();
  });

  // 사망/클리어 후 '배달원 선택으로' 클릭으로 #start-overlay가 다시 열릴 때 캐릭터 화면으로 정렬
  if (startOverlay && typeof MutationObserver !== 'undefined') {
    let wasHidden = startOverlay.classList.contains('hidden');
    const observer = new MutationObserver(() => {
      const isHidden = startOverlay.classList.contains('hidden');
      if (wasHidden && !isHidden) {
        setScreen('character');
      }
      wasHidden = isHidden;
    });
    observer.observe(startOverlay, { attributes: true, attributeFilter: ['class'] });
  }

  // ESC 키 가드 (capture 단계): 설정 모달 닫기 시 인게임 일시정지 상태가 풀리지 않도록 차단
  window.addEventListener(
    'keydown',
    (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (settingsModal && !settingsModal.classList.contains('hidden')) {
        e.preventDefault();
        e.stopImmediatePropagation();
        closeSettings();
        return;
      }
      // 잠긴 배달원 해금 확인 모달이 열려 있으면 화면 뒤로 가기를 양보한다(모달 닫기는 GameScene이 처리)
      const unlockConfirm = document.getElementById('unlock-confirm-modal');
      if (unlockConfirm && !unlockConfirm.classList.contains('hidden')) return;
      if (startOverlay && !startOverlay.classList.contains('hidden') && currentScreen !== 'title') {
        e.preventDefault();
        e.stopImmediatePropagation();
        goBack();
      }
    },
    true,
  );

  // Enter 시작 단축키 — 타이틀 하단의 「Enter 시작」 힌트대로, 타이틀 화면에서 Enter 는 「배달 시작」과 같다.
  // 버튼·입력란에 포커스가 있으면 브라우저 기본 동작(그 버튼 누르기)에 맡기고, 다른 모달이 떠 있으면 듣지 않는다.
  window.addEventListener('keydown', (e: KeyboardEvent) => {
    if (e.key !== 'Enter' || e.defaultPrevented || e.isComposing) return;
    if (currentScreen !== 'title') return;
    if (!startOverlay || startOverlay.classList.contains('hidden')) return;
    if (isSettingsOpen()) return;
    if (document.querySelector('.overlay:not(.hidden):not(#start-overlay)')) return;
    const target = e.target as HTMLElement | null;
    if (target && typeof target.closest === 'function'
      && target.closest('button, a, input, select, textarea, [contenteditable="true"]')) return;
    e.preventDefault();
    btnPlay?.click();
  });

  setScreen('title');

  // 언어가 바뀌면 현재 화면 제목을 새 언어로 다시 칠한다(정적 문구는 applyStaticI18n 이 맡는다)
  onLocaleChange(() => {
    if (stepTitle) stepTitle.textContent = t(SCREEN_TITLES[currentScreen]);
  });

  function isSettingsOpen(): boolean {
    return !!settingsModal && !settingsModal.classList.contains('hidden');
  }

  return {
    setScreen,
    openSettings,
    closeSettings,
    syncSelectionSummary,
    setSelection,
    getScreen: () => currentScreen,
    goBack,
    isSettingsOpen,
  };
}
