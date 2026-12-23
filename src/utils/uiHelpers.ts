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

/* =========================================================================
   핵심 수치 강조 — innerHTML 없이 텍스트 노드 + <strong class="stat-hl">로 안전하게 분해한다.
   - 부모 요소의 textContent 는 원문과 완전히 같다(텍스트 변질 없음).
   - 줄바꿈은 텍스트 노드 안에 그대로 남아 부모의 white-space: pre-line 으로 유지된다.
   ========================================================================= */
// '회'는 '회복'의 첫 글자와 겹치지 않게 뒤에 '복'이 오면 단위로 보지 않는다 ('체력 +30 회복').
const STAT_UNIT = '%|\\/s|초|개|종|장|배|체|마리|자루|통|회(?!복)|명|단계|분|번';
const STAT_KEYWORD =
  '피해|받는 피해|최대 체력|체력|다시 쓰기|공격력|이동 속도|기다리는 시간|' +
  '급소 확률|급소 피해|자석 범위|방어력|범위|확률|계속 피해|경험치 얻는 양|얻는 양|밀쳐내기 거리|거리|유지 시간';
/** 핵심 수치 패턴: '고유 특성:' 라벨 · Lv.N · 스탯+수치(+단위) · N분 M초 · 숫자+단위 */
const STAT_HL_RE = new RegExp(
  [
    '고유\\s*(?:특성|규칙):',
    'Lv\\.\\s?\\d+',
    '레벨\\s?\\d+',
    '(?:' + STAT_KEYWORD + ')\\s*[+-]?\\s?\\d+(?:\\.\\d+)?(?:\\s*(?:' + STAT_UNIT + '))?',
    '\\d+분(?:\\s*\\d+초)?',
    '[+-]?\\d+(?:[.,]\\d+)?\\s*(?:' + STAT_UNIT + ')',
  ].join('|'),
  'g'
);

/**
 * text를 parent 안에 안전하게 렌더링하되, 핵심 수치·스펙 패턴만 <strong class="stat-hl">로 강조한다.
 * innerHTML 을 쓰지 않고 TextNode/strong 만 만든다.
 */
export function appendHighlightedText(parent: HTMLElement, text: string): void {
  STAT_HL_RE.lastIndex = 0;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = STAT_HL_RE.exec(text)) !== null) {
    if (m.index > last) parent.appendChild(document.createTextNode(text.slice(last, m.index)));
    const strong = document.createElement('strong');
    strong.className = 'stat-hl';
    strong.textContent = m[0];
    parent.appendChild(strong);
    last = m.index + m[0].length;
  }
  if (last < text.length) parent.appendChild(document.createTextNode(text.slice(last)));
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
