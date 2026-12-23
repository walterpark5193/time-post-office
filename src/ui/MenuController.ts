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
import {
  MENU_SCREEN_EVENT,
  MENU_SELECTION_EVENT,
  type MenuScreenDetail,
  type MenuSelectionDetail,
} from './menuSelection';

export type MenuScreen = 'title' | 'character' | 'stage' | 'upgrades' | 'codex' | 'journal';

export interface MenuControllerHandle {
  setScreen: (screen: MenuScreen) => void;
  openSettings: () => void;
  closeSettings: () => void;
  syncSelectionSummary: () => void;
  /** GameScene 이 선택 변경을 직접 알릴 때 쓰는 통로 (이벤트와 같은 결과) */
  setSelection: (selection: Partial<MenuSelectionDetail>) => void;
}


const SCREEN_TITLES: Readonly<Record<MenuScreen, string>> = {
  title: '',
  character: '배달원 선택',
  stage: '난이도 · 배달 구역 선택',
  upgrades: '영구 강화',
  codex: '우체국 도감',
  journal: '기록 · 업적',
};

/** 화면 제목 옆 작은 영문 부제 — 우체국 인쇄물의 이중 괘선 헤더에 찍히는 라벨. */
const SCREEN_TITLES_EN: Readonly<Record<MenuScreen, string>> = {
  title: '',
  character: 'POSTMAN',
  stage: 'ROUTE',
  upgrades: 'UPGRADES',
  codex: 'ARCHIVE',
  journal: 'JOURNAL',
};

export function initMainMenu(
  isCoarsePointer: boolean,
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
  const btnJournalBack = document.getElementById('btn-journal-back');
  const btnJournalDone = document.getElementById('btn-journal-done');
  const btnSettings = document.getElementById('btn-menu-settings');
  const btnPauseSettings = document.getElementById('btn-pause-settings');
  const btnCloseSettings = document.getElementById('btn-close-settings');
  const btnToStage = document.getElementById('btn-menu-to-stage');
  const btnUpgradesDone = document.getElementById('btn-upgrades-done');

  const charSummary = document.getElementById('menu-char-summary');
  const runSummary = document.getElementById('menu-run-summary');
  const controlsGuide = document.getElementById('settings-controls-guide');

  let currentScreen: MenuScreen = 'title';
  let selection: MenuSelectionDetail = {
    characterName: defaultCharacterName,
    stageName: STAGES[0]?.name ?? '',
  };

  if (controlsGuide) {
    // 조작 안내는 화면에 2줄 이내로만 보인다 — 이동·긴급 회피·일시정지에 꼭 필요한 키만 남긴다(PR #96)
    controlsGuide.innerHTML = isCoarsePointer
      ? '<div>• <b>이동:</b> 화면 아무 곳이나 누른 채 드래그 · <b>긴급 회피:</b> 오른쪽 아래 [대시] (잠깐 안 다침)</div>' +
        '<div>• <b>일시정지:</b> 화면 상단 [일시정지] 버튼 · 소포 <b>열어보기:</b> 나르는 중 [열어보기] 버튼</div>'
      : '<div>• <b>이동:</b> WASD/방향키 · <b>긴급 회피:</b> Space/Shift (잠깐 안 다침) · <b>일시정지:</b> ESC/P</div>' +
        '<div>• 소포 <b>열어보기:</b> 나르는 중 F/E</div>';
  }

  function setSelection(next: Partial<MenuSelectionDetail>): void {
    if (typeof next.characterName === 'string' && next.characterName.length > 0) {
      selection.characterName = next.characterName;
    }
    if (typeof next.stageName === 'string' && next.stageName.length > 0) {
      selection.stageName = next.stageName;
    }
    syncSelectionSummary();
  }

  function syncSelectionSummary(): void {
    if (charSummary) charSummary.textContent = '선택한 배달원: ' + selection.characterName;
    if (runSummary) {
      runSummary.textContent = '출발 준비: ' + selection.characterName + ' · ' + selection.stageName;
    }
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
      stepTitle.textContent = SCREEN_TITLES[screen];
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

  function goBack(): void {
    if (currentScreen === 'stage') {
      setScreen('character');
    } else if (currentScreen === 'character' || currentScreen === 'upgrades'
      || currentScreen === 'codex' || currentScreen === 'journal') {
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
  btnJournalBack?.addEventListener('click', goBack);
  btnJournalDone?.addEventListener('click', () => setScreen('title'));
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

  setScreen('title');

  return {
    setScreen,
    openSettings,
    closeSettings,
    syncSelectionSummary,
    setSelection,
  };
}
