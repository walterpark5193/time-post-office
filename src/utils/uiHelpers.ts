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




/** 모달(오버레이)이 열려 있으면 토스트를 위쪽 안전 위치로 올린다 — 하단 액션 버튼을 가리지 않게 */
function syncToastModalClass(): void {
  const modalOpen = !!document.querySelector('.overlay:not(.hidden)');
  toastBox.classList.toggle('is-over-modal', modalOpen);
}

function displayToast(msg: string, priority: number): void {
  toastMsg = msg;
  toastPriority = priority;
  toastShownAt = Date.now();
  toastText.textContent = msg;
  syncToastModalClass();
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
 * 표시 중인 토스트를 즉시 지운다 — 결과 화면·부활 모달·종료 확인 모달이 열릴 때
 * 인게임 토스트가 모달 위에 남아 있지 않게 호출한다(대기 중인 큐 토스트까지 비운다).
 */
export function clearToast(): void {
  if (toastTimer !== null) { clearTimeout(toastTimer); toastTimer = null; }
  pendingToast = null;
  toastMsg = '';
  toastPriority = 0;
  toastText.textContent = '';
  toastBox.classList.remove('show', 'is-over-modal');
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
const STAT_UNIT = '%p|%|\\/s|초|개|종|장|배|체|회(?!복)|명|단계|분|번';
const STAT_KEYWORD =
  '피해|받는 피해|최대 체력|체력|재사용|공격력|이동 속도|무기 쿨타임|공격 쿨타임|쿨타임|' +
  '치명타 확률|치명타 피해|자석 범위|방어력|재생|범위|확률|지속|경험치 획득량|획득량|밀어내기 거리|거리';
/** 핵심 수치 패턴: '고유 특성:' 라벨 · Lv.N · 스탯+수치(+단위) · N분 M초 · 숫자+단위 · 전→후 화살표 뒤 수치 */
const STAT_HL_RE = new RegExp(
  [
    '고유\\s*(?:특성|규칙):',
    'Lv\\.\\s?\\d+',
    '(?:' + STAT_KEYWORD + ')\\s*[+-]?\\s?\\d+(?:\\.\\d+)?(?:\\s*(?:' + STAT_UNIT + '))?',
    '\\d+분(?:\\s*\\d+초)?',
    '[+-]?\\d+(?:[.,]\\d+)?\\s*(?:' + STAT_UNIT + ')',
    // 레벨업 카드 전→후 미리보기 — '피해 14 → 16.1 · 재사용 1.5초 → 1.38초' 의 화살표 뒤 수치도 강조한다
    '(?:→|->)\\s*[+-]?\\d+(?:\\.\\d+)?(?:\\s*(?:' + STAT_UNIT + '))?',
  ].join('|'),
  'g'
);
/** 화살표로 시작해 잡힌 매치에서 화살표 부분('→ ')은 본문으로 떼어 내고 수치만 강조한다 */
const STAT_HL_ARROW_RE = /^(?:→|->)\s*/;

/**
 * text를 parent 안에 안전하게 렌더링하되, 핵심 수치·스펙 패턴만 <strong class="stat-hl">로 강조한다.
 * innerHTML 을 쓰지 않고 TextNode/strong 만 만든다.
 */
export function appendHighlightedText(parent: HTMLElement, text: string): void {
  STAT_HL_RE.lastIndex = 0;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = STAT_HL_RE.exec(text)) !== null) {
    const whole = m[0];
    // '→ 16.1' 처럼 화살표가 앞에 붙어 잡히면 화살표는 일반 텍스트로 두고 수치만 강조한다
    const arrow = STAT_HL_ARROW_RE.exec(whole);
    const lead = arrow ? arrow[0].length : 0;
    const plainEnd = m.index + lead;
    if (plainEnd > last) parent.appendChild(document.createTextNode(text.slice(last, plainEnd)));
    const strong = document.createElement('strong');
    strong.className = 'stat-hl';
    strong.textContent = whole.slice(lead);
    parent.appendChild(strong);
    last = m.index + whole.length;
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
