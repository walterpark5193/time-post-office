import { CONFIG } from '../config/loadConfig';

let toastTimer: ReturnType<typeof setTimeout> | null = null;
const toastBox = document.getElementById('toast-box') as HTMLElement;
const toastText = document.getElementById('toast-text') as HTMLElement;

/* =========================================================================
   [MODULE: src/utils/uiHelpers.ts]
   안전 클립보드 복사 및 토스트 (alert/confirm 전면 배제)
   ========================================================================= */




export function showToast(msg: string): void {
  toastText.textContent = msg;
  toastBox.classList.add('show');
  if (toastTimer !== null) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastBox.classList.remove('show');
  }, CONFIG.ui.toastDurationMs);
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
