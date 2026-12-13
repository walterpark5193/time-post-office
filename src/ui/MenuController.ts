/**
 * [MODULE: src/ui/MenuController.ts]
 * 본게임 메인 화면 메뉴 상태 머신 및 설정 모달 제어.
 * - 흐름: title → character(배달원 선택) → stage(난이도·근무지 선택) → 배달 출발!
 * - 분리 메뉴: upgrades(스킬 레벨업), settings(게임 설정 — 타이틀·일시정지 공용)
 * - GameScene.ts의 기존 DOM ID(#character-select, #stage-select, #meta-upgrades,
 *   #btn-sound-toggle, #btn-start-bench)와 100% 호환되며 핫패스 할당이 없다.
 */

export type MenuScreen = 'title' | 'character' | 'stage' | 'upgrades';

export interface MenuControllerHandle {
  setScreen: (screen: MenuScreen) => void;
  openSettings: () => void;
  closeSettings: () => void;
  syncSelectionSummary: () => void;
}

const SCREEN_TITLES: Readonly<Record<MenuScreen, string>> = {
  title: '',
  character: '배달원 선택 (1/2)',
  stage: '난이도 · 근무지 선택 (2/2)',
  upgrades: '스킬 레벨업',
};

export function initMainMenu(isCoarsePointer: boolean): MenuControllerHandle {
  document.body.dataset.appMode = 'game';

  const startOverlay = document.getElementById('start-overlay');
  const settingsModal = document.getElementById('settings-modal');
  const backBtn = document.getElementById('btn-menu-back');
  const stepTitle = document.getElementById('menu-step-title');

  const btnPlay = document.getElementById('btn-menu-play');
  const btnUpgrades = document.getElementById('btn-menu-upgrades');
  const btnSettings = document.getElementById('btn-menu-settings');
  const btnPauseSettings = document.getElementById('btn-pause-settings');
  const btnCloseSettings = document.getElementById('btn-close-settings');
  const btnToStage = document.getElementById('btn-menu-to-stage');
  const btnUpgradesDone = document.getElementById('btn-upgrades-done');

  const charContainer = document.getElementById('character-select');
  const stageContainer = document.getElementById('stage-select');
  const charSummary = document.getElementById('menu-char-summary');
  const runSummary = document.getElementById('menu-run-summary');
  const controlsGuide = document.getElementById('settings-controls-guide');

  let currentScreen: MenuScreen = 'title';

  if (controlsGuide) {
    controlsGuide.innerHTML = isCoarsePointer
      ? '<div>• <b>이동:</b> 화면 아무 곳이나 누른 채 드래그하세요.</div>' +
        '<div>• <b>공격:</b> 별도 조작 없이 자동으로 펼쳐집니다.</div>' +
        '<div>• <b>일시정지:</b> 화면 상단 [일시정지] 버튼을 누르세요.</div>'
      : '<div>• <b>이동:</b> WASD 또는 방향키</div>' +
        '<div>• <b>공격:</b> 별도 조작 없이 자동으로 펼쳐집니다.</div>' +
        '<div>• <b>일시정지:</b> ESC 또는 P 키</div>';
  }

  function readSelectedName(container: HTMLElement | null, fallback: string): string {
    if (!container) return fallback;
    const selected = container.querySelector<HTMLElement>('.selected .char-name');
    const text = selected?.textContent?.trim();
    return text && text.length > 0 ? text : fallback;
  }

  function syncSelectionSummary(): void {
    const charName = readSelectedName(charContainer, '민준');
    const stageName = readSelectedName(stageContainer, '시간 우체국 본관');
    if (charSummary) charSummary.textContent = '선택한 배달원: ' + charName;
    if (runSummary) runSummary.textContent = '출격 준비: ' + charName + ' · ' + stageName;
  }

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
    }
    if (screen === 'character' || screen === 'stage') {
      syncSelectionSummary();
    }
  }

  function goBack(): void {
    if (currentScreen === 'stage') {
      setScreen('character');
    } else if (currentScreen === 'character' || currentScreen === 'upgrades') {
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
  backBtn?.addEventListener('click', goBack);

  btnSettings?.addEventListener('click', openSettings);
  btnPauseSettings?.addEventListener('click', openSettings);
  btnCloseSettings?.addEventListener('click', closeSettings);

  settingsModal?.addEventListener('click', (e: MouseEvent) => {
    if (e.target === settingsModal) closeSettings();
  });

  charContainer?.addEventListener('click', () => {
    queueMicrotask(syncSelectionSummary);
  });
  stageContainer?.addEventListener('click', () => {
    queueMicrotask(syncSelectionSummary);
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
  };
}
