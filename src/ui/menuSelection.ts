/**
 * [MODULE: src/ui/menuSelection.ts]
 * 메뉴 선택 요약(배달원 · 근무지) 전달 계약.
 *
 * 선택 상태의 주인은 GameScene 이다. GameScene 이 선택이 바뀔 때 이 이벤트로
 * 실제 이름을 알리고, MenuController 는 그 값을 받아 요약 문구만 그린다.
 * 화면 DOM(`.selected .char-name`)의 글자를 읽지 않으므로 문구·구조가 바뀌어도
 * 요약이 어긋나지 않고, 초기값도 하드코딩하지 않는다 (PR #16 이월 Minor 3).
 */

export const MENU_SELECTION_EVENT = 'tpo:menu-selection';

export interface MenuSelectionDetail {
  /** 현재 선택된 배달원 표시 이름 — engine.json game.characters */
  characterName: string;
  /** 현재 선택된 근무지 표시 이름 — STAGES */
  stageName: string;
  /** 배달 모드 표시 이름 — '정규 15분' · '특급 5분' (특급 배달 = 5분 퀵 모드) */
  modeName?: string;
  /** 요약 아이콘(초상·마을 우표·모드 아이콘)을 그릴 때 쓰는 인덱스 — 이름 대신 그림 */
  characterIdx?: number;
  stageIdx?: number;
  /** 특급(5분 퀵 모드) 선택 여부 — true=번개 5 · false=시계 15 */
  express?: boolean;
}

export function emitMenuSelection(detail: MenuSelectionDetail): void {
  window.dispatchEvent(
    new CustomEvent<MenuSelectionDetail>(MENU_SELECTION_EVENT, { detail }),
  );
}

/**
 * 메뉴 화면 전환 통지 — MenuController 가 화면을 바꿀 때 알리고,
 * GameScene 은 도감(codex) 화면 진입 시 해금 상태를 반영해 내용을 다시 그린다.
 */
export const MENU_SCREEN_EVENT = 'tpo:menu-screen';

export interface MenuScreenDetail {
  screen: string;
}

/**
 * 뒤로가기 계약 — 상단 왼쪽 `← 뒤로` 한 곳에서만 발생한다.
 * MenuController 가 한 화면을 물러나기 전에 이 이벤트를 취소 가능하게 던지고,
 * 그 화면 안에 하위 단계(예: 맵 선택 세부 지도)가 있으면 GameScene 이
 * preventDefault() 로 가로채 자기 단계만 한 스텝 되돌린다.
 */
export const MENU_BACK_EVENT = 'tpo:menu-back';

export interface MenuBackDetail {
  screen: string;
}
