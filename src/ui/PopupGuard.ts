import { appendHighlightedText, showToast } from '../utils/uiHelpers';
import { applySkillIcon, fusionIconParts } from './SkillIcons';
import { createAxisIcon, createAxisIconByName } from './axisIcons';

/** pointerup 좌표가 해당 엘리먼트의 화면 사각형 안인지 확인한다 (Minor 1). */
function isPointInsideRect(el: HTMLElement, clientX: number, clientY: number): boolean {
  const r = el.getBoundingClientRect();
  return clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom;
}

/* =========================================================================
   [MODULE: src/ui/PopupGuard.ts]
   Major 1 수정:
   - armedPointerId === -1 분기 완전 제거
   - 350ms 잠금이 풀린 뒤 같은 카드에서 pointerdown -> 같은 pointerId pointerup만 선택
   - 잠금 중 누른 손가락을 해제 후 떼어도 선택 불가
   ========================================================================= */
export class PopupCardModal {
  private readonly lockMs: number;
  private readonly onSelect: (cardId: string) => void;
  private readonly modalEl: HTMLElement;
  private readonly badgeEl: HTMLElement;
  private readonly barEl: HTMLElement;
  private readonly cards: HTMLButtonElement[];
  isOpen: boolean;
  private openedAt: number;
  private armedPointerId: number;
  private armedCardId: string | null;
  /** Minor 1: 무장된 카드 엘리먼트 — pointerup 좌표가 이 카드 안인지 확인한다 */
  private armedCardEl: HTMLButtonElement | null;
  private rafHandle: number;
  private readonly boundTickLockBar: () => void;
  constructor(lockMs: number, onSelect: (cardId: string) => void) {
    this.lockMs = lockMs;
    this.onSelect = onSelect;
    this.modalEl = document.getElementById('card-popup-modal') as HTMLElement;
    this.badgeEl = document.getElementById('card-lock-badge') as HTMLElement;
    this.barEl = document.getElementById('card-lock-bar') as HTMLElement;
    this.cards = Array.from(document.querySelectorAll<HTMLButtonElement>('#card-list .card-btn'));
    this.isOpen = false;
    this.openedAt = 0;
    this.armedPointerId = -1;
    this.armedCardId = null;
    this.armedCardEl = null;
    this.rafHandle = 0;
    this.boundTickLockBar = this.tickLockBar.bind(this);

    this.bindCards();
  }

  clearArm(): void {
    this.armedPointerId = -1;
    this.armedCardId = null;
    this.armedCardEl = null;
  }

  private bindCards(): void {
    this.cards.forEach((btn) => {
      btn.addEventListener('pointerdown', (e: PointerEvent) => {
        // 350ms 잠금 중 pointerdown은 무장(arm) 자체를 거부
        if (!this.isOpen || this.isLocked()) return;
        this.armedPointerId = e.pointerId;
        this.armedCardId = btn.dataset.cardId || null;
        this.armedCardEl = btn;
      });

      // Minor 1: 카드를 누른 채 밖으로 밀어냈다가 다시 들어와 떼는 경우를 막는다.
      //          터치는 pointerup 이 '누른 요소'가 아니라 '손을 뗀 지점'으로 가므로,
      //          이탈(pointerleave/pointermove) 시 무장을 해제하고 pointerup 좌표도 확인한다.
      btn.addEventListener('pointerleave', (e: PointerEvent) => {
        if (e.pointerId === this.armedPointerId) this.clearArm();
      });
      btn.addEventListener('pointermove', (e: PointerEvent) => {
        if (e.pointerId !== this.armedPointerId) return;
        if (!isPointInsideRect(btn, e.clientX, e.clientY)) this.clearArm();
      });

      btn.addEventListener('pointerup', (e: PointerEvent) => {
        if (!this.isOpen || this.isLocked()) {
          this.clearArm();
          showToast('잠시만요, 곧 선택할 수 있어요.');
          return;
        }
        const cardId = btn.dataset.cardId || null;
        // 오직 잠금 해제 이후 같은 카드에서 pointerdown된 동일 pointerId이고,
        // pointerup 좌표가 그 카드 영역 안일 때만 선택 확정 (Minor 1)
        if (
          this.armedPointerId !== -1 &&
          this.armedPointerId === e.pointerId &&
          this.armedCardId === cardId &&
          this.armedCardEl === btn &&
          cardId !== null &&
          isPointInsideRect(btn, e.clientX, e.clientY)
        ) {
          this.clearArm();
          this.close();
          this.onSelect(cardId);
        } else {
          this.clearArm();
          // 다른 카드에서 손을 뗀 경우 — 무엇을 하면 되는지 바로 알 수 있게 동작을 안내한다.
          showToast('선택할 카드를 누른 채로 떼어 주세요.');
        }
      });

      btn.addEventListener('click', (e: MouseEvent) => { // 키보드 Enter/Space (detail=0)
        if (e.detail !== 0) return;
        if (!this.isOpen || this.isLocked()) { showToast('잠시만요, 곧 선택할 수 있어요.'); return; }
        const cardId = btn.dataset.cardId || null;
        if (cardId === null) return;
        this.clearArm(); this.close(); this.onSelect(cardId);
      });
      btn.addEventListener('pointercancel', (e: PointerEvent) => {
        if (e.pointerId === this.armedPointerId) this.clearArm();
      });
    });

    // 카드 바깥에서 손을 떼거나 취소 시 잔여 무장 해제
    window.addEventListener('pointerup', (e: PointerEvent) => {
      if (this.isOpen && e.pointerId === this.armedPointerId) this.clearArm();
    });
    window.addEventListener('pointercancel', (e: PointerEvent) => {
      if (this.isOpen && e.pointerId === this.armedPointerId) this.clearArm();
    });
  }

  private isLocked(): boolean {
    return (performance.now() - this.openedAt) < this.lockMs;
  }

  /** 입력 잠금 구간인지 (리롤 버튼 등 팝업 내 보조 입력의 보호 구간 판정용) */
  inputLocked(): boolean {
    return this.isOpen && this.isLocked();
  }

  /** 열린 팝업의 카드 내용 교체(리롤) 직후 입력 잠금을 처음부터 다시 적용한다. */
  relock(): void {
    if (!this.isOpen) return;
    this.openedAt = performance.now();
    this.clearArm();
    this.setLockedVisual(true);
    if (this.rafHandle) {
      cancelAnimationFrame(this.rafHandle);
      this.rafHandle = 0;
    }
    this.tickLockBar();
  }

  /** 레벨업 3지선다 등 동적 카드 내용으로 교체한다 (카드 개수는 3개 고정). */
  setCards(cards: ReadonlyArray<{ id: string; tag: string; axis?: string; axisIcon?: string; name: string; sub: string; iconId?: string; fuseReady?: boolean; evoMats?: ReadonlyArray<{ baseIconId: string; evoIconId: string; name: string; evoName: string }> }>): void {
    for (let i = 0; i < this.cards.length; i++) {
      const btn = this.cards[i];
      const card = cards[i];
      // 카드 한 장은 .card-cell 래퍼 안에 있다 (제외 버튼과 나란히). 빈 자리는 래퍼째 숨긴다.
      const cell = btn.parentElement;
      if (!card) {
        btn.classList.add('hidden');
        btn.dataset.cardId = '';
        if (cell && cell.classList.contains('card-cell')) cell.classList.add('hidden');
        continue;
      }
      btn.classList.remove('hidden');
      if (cell && cell.classList.contains('card-cell')) cell.classList.remove('hidden');
      btn.dataset.cardId = card.id;
      const tag = btn.querySelector('.card-tag');
      const axis = btn.querySelector<HTMLElement>('.card-axis');
      const fuseReady = btn.querySelector<HTMLElement>('.card-fuse-ready');
      const name = btn.querySelector('.card-name');
      const sub = btn.querySelector<HTMLElement>('.card-sub');
      if (tag) tag.textContent = card.tag;
      if (axis) {
        const hasAxis = typeof card.axis === 'string' && card.axis.length > 0;
        // 무기 행동 축 태그(.card-axis) — 글자 앞에 인라인 SVG 아이콘을 붙인다.
        // 아이콘: 카드가 들고 온 axisIcon(behavior+조건에서 파생) 우선, 없으면 라벨→아이콘 표로 찾는다.
        // 텍스트 노드로 라벨을 남기므로 .card-axis.textContent 는 그대로 라벨이다(아이콘은 aria-hidden).
        axis.textContent = '';
        if (hasAxis) {
          const ico = createAxisIconByName(card.axisIcon) ?? createAxisIcon(card.axis!);
          if (ico) axis.appendChild(ico);
          axis.appendChild(document.createTextNode(card.axis!));
        }
        axis.classList.toggle('hidden', !hasAxis);
      }
      // 합체 가능 배지 — 합체 재료 무기이고 상대 무기를 이미 보유 중일 때(행동 축 태그는 그대로 유지)
      // 문구 「합체 가능」은 현행 유지 확정(PR #82 결정 기록) — 실플레이에서 오해가 보이면 후속에서 「합체 재료」 검토.
      if (fuseReady) fuseReady.classList.toggle('hidden', card.fuseReady !== true);
      btn.classList.toggle('has-fuse-ready', card.fuseReady === true);
      if (name) name.textContent = card.name;
      if (sub) {
        sub.textContent = '';
        // 핵심 수치(피해·재사용·Lv.8·체력 +30 등)만 <strong class="stat-hl">로 강조 — innerHTML 미사용
        appendHighlightedText(sub, card.sub);
        // 보조 장비 카드: 진화 재료를 텍스트 대신 무기 아이콘(기본 → 진화)으로 표시한다.
        // sub.textContent = '' 가 이전 카드의 블록까지 지우므로 리롤·제외 교체에도 안전.
        if (card.evoMats && card.evoMats.length > 0) {
          const mats = document.createElement('div');
          mats.className = 'card-evo-mats';
          const label = document.createElement('span');
          label.className = 'card-evo-mats-label';
          label.textContent = '진화 재료';
          mats.appendChild(label);
          for (const m of card.evoMats) {
            const mat = document.createElement('span');
            mat.className = 'evo-mat';
            mat.setAttribute('role', 'img');
            const a11yLabel = m.name + ' → ' + m.evoName;
            mat.setAttribute('aria-label', a11yLabel);
            mat.title = a11yLabel;
            const base = document.createElement('span');
            base.className = 'evo-mat-icon';
            applySkillIcon(base, m.baseIconId);
            const arrow = document.createElement('span');
            arrow.className = 'evo-mat-arrow';
            arrow.setAttribute('aria-hidden', 'true');
            arrow.textContent = '→';
            const evo = document.createElement('span');
            evo.className = 'evo-mat-icon';
            applySkillIcon(evo, m.evoIconId);
            mat.append(base, arrow, evo);
            mats.appendChild(mat);
          }
          sub.appendChild(mats);
        }
      }
      // 합체 카드: 두 무기 아이콘을 나란히 놓고 '합체' 배지(card-fusion)를 붙인다.
      // 스킬 이미지: 아틀라스에 없는 id면 숨김 (빈 네모 방지). 진화·합체 카드는 금색 강조.
      const iconWrap = btn.querySelector<HTMLElement>('.card-icon');
      const iconEl = iconWrap?.querySelector<HTMLElement>('.skill-icon');
      const isFuse = card.id.startsWith('fuse:');
      btn.classList.toggle('card-fusion', isFuse);
      if (iconWrap && iconEl) {
        const pair = isFuse ? fusionIconParts(card.iconId) : null;
        let extra = iconWrap.querySelector<HTMLElement>('.card-icon-extra');
        if (pair) {
          // 첫 무기 아이콘 + 둘째 무기 아이콘을 나란히
          applySkillIcon(iconEl, pair[0]);
          if (!extra) {
            extra = document.createElement('span');
            extra.className = 'skill-icon card-icon-extra';
            iconWrap.appendChild(extra);
          }
          applySkillIcon(extra, pair[1]);
          iconWrap.classList.add('is-pair');
          btn.classList.toggle('card-evolved', true);
        } else {
          if (extra) extra.remove();
          iconWrap.classList.remove('is-pair');
          const shown = applySkillIcon(iconEl, card.iconId);
          btn.classList.toggle('card-evolved', shown && (card.id.startsWith('evo:') || isFuse));
        }
      }
    }
  }

  open(): void {
    this.isOpen = true;
    this.openedAt = performance.now();
    this.clearArm();
    this.modalEl.classList.remove('hidden');
    // 다중 레벨업: 카드를 고르며 아래로 스크롤한 상태로 닫히고 같은 호출 스택에서 다음 팝업이 열리면
    // 이전 scrollTop 이 남아 제목·첫 카드가 잘려 보인다 — 열 때마다 모달과 내부 스크롤 컨테이너를 최상단으로 되돌린다.
    this.modalEl.scrollTop = 0;
    const box = this.modalEl.querySelector<HTMLElement>('.modal-box');
    if (box) box.scrollTop = 0;
    const list = this.modalEl.querySelector<HTMLElement>('#card-list');
    if (list) list.scrollTop = 0;
    this.setLockedVisual(true);
    this.tickLockBar();
  }

  close(): void {
    this.isOpen = false;
    this.clearArm();
    this.modalEl.classList.add('hidden');
    if (this.rafHandle) {
      cancelAnimationFrame(this.rafHandle);
      this.rafHandle = 0;
    }
  }

  private setLockedVisual(locked: boolean): void {
    for (let i = 0; i < this.cards.length; i++) {
      this.cards[i].setAttribute('data-locked', locked ? 'true' : 'false');
    }
    if (locked) {
      this.badgeEl.textContent = '잠시 후 선택';
      this.badgeEl.className = 'verdict-badge fail mono';
    } else {
      this.badgeEl.textContent = '선택 가능';
      this.badgeEl.className = 'verdict-badge pass mono';
    }
  }

  private tickLockBar(): void {
    if (!this.isOpen) return;
    const elapsed = performance.now() - this.openedAt;
    const remainRatio = Math.max(0, 1 - elapsed / this.lockMs);
    this.barEl.style.width = (remainRatio * 100).toFixed(1) + '%';
    if (remainRatio > 0) {
      this.rafHandle = requestAnimationFrame(this.boundTickLockBar);
    } else {
      this.setLockedVisual(false);
    }
  }
}
