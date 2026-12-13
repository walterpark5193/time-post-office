import { CONFIG } from '../config/loadConfig';

let toastTimer: ReturnType<typeof setTimeout> | null = null;
let toastShownAt = 0;
let toastPriority = 0;
let toastMsg = '';
let pendingToast: { msg: string; priority: number } | null = null;
/** 같은 우선순위 토스트가 이 시간 안에 겹치면 뒤엣것을 큐잉해 덮어쓰기를 막는다 */
const TOAST_MIN_DISPLAY_MS = 1200;
const toastBox = document.getElementById('toast-box') as HTMLElement;
const toastText = document.getElementById('toast-text') as HTMLElement;

/* =========================================================================
   [MODULE: src/utils/uiHelpers.ts]
   안전 클립보드 복사 및 토스트 (alert/confirm 전면 배제)
   ========================================================================= */




function displayToast(msg: string, priority: number): void {
  toastMsg = msg;
  toastPriority = priority;
  toastShownAt = Date.now();
  toastText.textContent = msg;
  toastBox.classList.add('show');
  if (toastTimer !== null) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastTimer = null;
    if (pendingToast !== null) {
      const next = pendingToast;
      pendingToast = null;
      displayToast(next.msg, next.priority);
    } else {
      toastMsg = '';
      toastPriority = 0;
      toastBox.classList.remove('show');
    }
  }, CONFIG.ui.toastDurationMs);
}

/**
 * 토스트 표시. priority 1(스폰 이벤트·엘리트·보스 예고)은 일반 토스트를
 * 즉시 대체하고, 같은 우선순위끼리 짧은 간격으로 겹치면 1건만 큐잉해
 * 순서대로 보여준다 (PR-B/PR-C Minor: 토스트 덮어쓰기·중복).
 * 같은 문구가 표시 중이면 재호출을 무시한다 (리롤 잠금 토스트 쓰로틀).
 * 큐는 의도적으로 1건만 유지한다: 우선순위 1이 3연속이면 가운데 건은
 * 유실될 수 있으나, 최신 예고가 가장 중요하므로 오래된 대기 건을 버린다.
 */
export function showToast(msg: string, priority = 0): void {
  const now = Date.now();
  const visible = toastTimer !== null;
  if (visible && msg === toastMsg) return;
  if (visible && priority < toastPriority && now - toastShownAt < TOAST_MIN_DISPLAY_MS) return;
  if (visible && priority === toastPriority && now - toastShownAt < TOAST_MIN_DISPLAY_MS) {
    pendingToast = { msg, priority };
    // 현재 토스트를 최소 표시 시간까지만 유지한 뒤 큐잉된 것을 보여준다
    if (toastTimer !== null) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastTimer = null;
      if (pendingToast !== null) {
        const next = pendingToast;
        pendingToast = null;
        displayToast(next.msg, next.priority);
      }
    }, TOAST_MIN_DISPLAY_MS - (now - toastShownAt));
    return;
  }
  pendingToast = null;
  displayToast(msg, priority);
}

export function copyTextSafe(text: string): boolean {
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    ta.style.pointerEvents = 'none';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch (_) {
    return false;
  }
}
