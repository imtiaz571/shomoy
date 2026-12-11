/**
 * Shared Accessible UI Primitives, Icons, Shells & Modal Manager for SOMOY
 */

import { DHAKA_TZ, el, shiftIsoDate } from '../lib/utils.js';
import { getRelationshipDisplay, t } from '../i18n/index.js';
import { navigate, routeHref } from '../router.js';

const ICON_PATHS = {
  dashboard: '<circle cx="12" cy="12" r="8.5"/>',
  dashboardFilled: '<circle cx="12" cy="12" r="9" fill="currentColor" stroke="none"/>',
  documents: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="13" y2="17"/>',
  medicines: '<path d="M10.5 20.5 3.5 13.5a4.95 4.95 0 1 1 7-7l7 7a4.95 4.95 0 0 1-7 7Z"/><line x1="8.5" y1="8.5" x2="15.5" y2="15.5"/>',
  medicinesFilled: '<path d="M10.5 20.5 3.5 13.5a4.95 4.95 0 1 1 7-7l7 7a4.95 4.95 0 0 1-7 7Z" fill="currentColor" stroke="currentColor" stroke-width="1.2"/><line x1="8.5" y1="8.5" x2="15.5" y2="15.5" stroke="var(--bg-surface)" stroke-width="2.1"/>',
  timeline: '<polyline points="3 17 9 11 13 15 21 7"/><polyline points="15 7 21 7 21 13"/>',
  timelineFilled: '<polyline points="3 17 9 11 13 15 21 7" stroke-width="2.6"/><polyline points="15 7 21 7 21 13" stroke-width="2.6"/><circle cx="9" cy="11" r="1.8" fill="currentColor" stroke="none"/><circle cx="13" cy="15" r="1.8" fill="currentColor" stroke="none"/>',
  assistant: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  family: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  familyFilled: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" fill="currentColor" stroke="none"/><circle cx="9" cy="7" r="4.2" fill="currentColor" stroke="none"/><path d="M23 21v-2a4 4 0 0 0-3-3.87" stroke-width="2.2"/><path d="M16 3.13a4 4 0 0 1 0 7.75" stroke-width="2.2"/>',
  account: '<circle cx="12" cy="8" r="4"/><path d="M6 20v-1a6 6 0 0 1 12 0v1"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>',
  search: '<circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
  menu: '<line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/>',
  close: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
  sun: '<circle cx="12" cy="12" r="4"/><line x1="12" y1="2" x2="12" y2="4"/><line x1="12" y1="20" x2="12" y2="22"/><line x1="4.93" y1="4.93" x2="6.34" y2="6.34"/><line x1="17.66" y1="17.66" x2="19.07" y2="19.07"/><line x1="2" y1="12" x2="4" y2="12"/><line x1="20" y1="12" x2="22" y2="12"/>',
  moon: '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>',
  globe: '<circle cx="12" cy="12" r="9"/><line x1="3" y1="12" x2="21" y2="12"/><path d="M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
  plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
  plusCircle: '<circle cx="12" cy="12" r="9.5"/><line x1="12" y1="8" x2="12" y2="16"/><line x1="8" y1="12" x2="16" y2="12"/>',
  check: '<polyline points="20 6 9 17 4 12"/>',
  arrowLeft: '<line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/>',
  chevronLeft: '<polyline points="15 18 9 12 15 6"/>',
  chevronRight: '<polyline points="9 18 15 12 9 6"/>',
  chevronDown: '<polyline points="6 9 12 15 18 9"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/>',
  pencil: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  trash: '<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/>',
  lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  sparkle: '<path d="M12 2.5 14.4 9.6 21.5 12 14.4 14.4 12 21.5 9.6 14.4 2.5 12 9.6 9.6Z"/>',
  bolt: '<polygon points="13 2 4 14 12 14 11 22 20 10 12 10 13 2" fill="currentColor" stroke="none"/>',
  moreHorizontal: '<circle cx="6" cy="12" r="1.5" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none"/><circle cx="18" cy="12" r="1.5" fill="currentColor" stroke="none"/>',
  alertCircle: '<circle cx="12" cy="12" r="9"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>',
};

/**
 * Renders a static internal stroke SVG icon (never interpolates user text).
 * @param {string} name
 * @param {string} [extraClass]
 */
export function icon(name, extraClass = '') {
  const span = document.createElement('span');
  span.setAttribute('aria-hidden', 'true');
  span.style.display = 'inline-flex';
  span.innerHTML = `<svg class="icon ${extraClass}" viewBox="0 0 24 24">${ICON_PATHS[name] || ''}</svg>`;
  return span.firstElementChild;
}

/**
 * Announces status updates to screen readers.
 * @param {string} message
 */
export function announce(message) {
  const region = document.getElementById('sr-announcer');
  if (!region) return;
  region.textContent = '';
  window.setTimeout(() => {
    region.textContent = String(message || '');
  }, 20);
}

/**
 * Shows an unobtrusive toast notification and announces it.
 * @param {string} message
 * @param {'info'|'error'} [variant]
 */
export function showToast(message, variant = 'info') {
  announce(message);
  const root = document.getElementById('toast-root');
  if (!root) return;
  while (root.children.length >= 2) {
    root.firstElementChild?.remove();
  }
  const toast = el(
    'div',
    {
      className: `toast ${variant === 'error' ? 'toast-error' : ''}`,
      role: variant === 'error' ? 'alert' : 'status',
    },
    el('span', {}, message)
  );
  root.appendChild(toast);
  window.setTimeout(() => {
    toast.remove();
  }, 3200);
}

// ==========================================================================
// Accessible Modal Dialog with Focus Trap & Escape Handling
// ==========================================================================

let activeModalClose = null;

export function closeModal(immediate = false) {
  if (activeModalClose) {
    activeModalClose(immediate);
  }
}

/**
 * Opens an accessible spring-animated bottom sheet / modal dialog.
 * @param {{ title?: string, content: Node|Node[], footer?: Node[], variant?: 'sheet'|'celebration', onClose?: () => void }} options
 */
export function openModal({ title = '', content, footer = [], variant = 'sheet', onClose }) {
  closeModal(true);
  const root = document.getElementById('modal-root');
  if (!root) return;

  const previouslyFocused = /** @type {HTMLElement|null} */ (document.activeElement);
  const titleId = `modal-title-${Date.now()}`;
  const isCelebration = variant === 'celebration';
  let closing = false;

  const closeBtn = el(
    'button',
    {
      type: 'button',
      className: 'btn btn-ghost btn-icon modal-close',
      'aria-label': 'Close dialog',
      onClick: () => teardown(false),
    },
    icon('close')
  );

  const dialog = isCelebration
    ? el(
        'div',
        {
          className: 'modal-dialog is-celebration',
          role: 'dialog',
          'aria-modal': 'true',
          'aria-labelledby': titleId,
          tabindex: '-1',
          onClick: (e) => e.stopPropagation(),
        },
        ...(Array.isArray(content) ? content : [content])
      )
    : el(
        'div',
        {
          className: 'modal-dialog is-sheet',
          role: 'dialog',
          'aria-modal': 'true',
          'aria-labelledby': titleId,
          tabindex: '-1',
          onClick: (e) => e.stopPropagation(),
        },
        el('div', { className: 'modal-header' }, el('h2', { id: titleId, className: 'modal-title' }, title), closeBtn),
        el('div', { className: 'modal-body' }, ...(Array.isArray(content) ? content : [content])),
        footer.length > 0 ? el('div', { className: 'modal-footer' }, ...footer) : null
      );

  const backdrop = el(
    'div',
    {
      className: 'modal-backdrop',
      onClick: () => teardown(false),
    },
    dialog
  );

  function handleKeyDown(e) {
    if (e.key === 'Escape') {
      e.preventDefault();
      teardown(false);
      return;
    }
    if (e.key === 'Tab') {
      const focusable = dialog.querySelectorAll(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      );
      if (focusable.length === 0) return;
      const first = /** @type {HTMLElement} */ (focusable[0]);
      const last = /** @type {HTMLElement} */ (focusable[focusable.length - 1]);
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  }

  function finishRemove() {
    document.removeEventListener('keydown', handleKeyDown);
    backdrop.remove();
    if (activeModalClose === teardown) {
      activeModalClose = null;
    }
    if (onClose) onClose();
    if (previouslyFocused && typeof previouslyFocused.focus === 'function' && document.body.contains(previouslyFocused)) {
      previouslyFocused.focus();
    }
  }

  function teardown(immediate = false) {
    if (closing) return;
    closing = true;
    const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (immediate || reduced) {
      finishRemove();
      return;
    }
    backdrop.classList.add('is-closing');
    window.setTimeout(finishRemove, 260);
  }

  activeModalClose = teardown;
  document.addEventListener('keydown', handleKeyDown);
  root.appendChild(backdrop);

  const firstInput = /** @type {HTMLElement|null} */ (
    dialog.querySelector('input:not([disabled]), select:not([disabled]), button:not([disabled])')
  );
  (firstInput || dialog).focus();

  return { close: teardown, titleId };
}

/**
 * Atoms-style Dark Completion Celebration Sheet:
 * Slides up with spring over dark backdrop, pops a green bolt circle, fades up white serif headline,
 * ticks up streak/dose count, and presents a white primary pill + outlined Save/Copy pills.
 * @param {{
 *   lang: 'bn'|'en',
 *   medicineName: string,
 *   strength?: string,
 *   time: string,
 *   memberName: string,
 *   prevCompleted: number,
 *   nextCompleted: number,
 *   totalCount: number,
 *   onViewDetails?: () => void
 * }} opts
 */
export function openCompletionCelebrationSheet({
  lang,
  medicineName,
  strength = '',
  time,
  memberName,
  prevCompleted,
  nextCompleted,
  totalCount,
  onViewDetails,
}) {
  const titleId = `celebration-title-${Date.now()}`;
  const fullMed = `${medicineName}${strength ? ' ' + strength : ''}`;
  const summaryText =
    lang === 'bn'
      ? `${memberName} — ${fullMed} (${time}) নেওয়া হয়েছে (${nextCompleted}/${totalCount})`
      : `${memberName} — ${fullMed} (${time}) marked taken (${nextCompleted}/${totalCount})`;

  const numSpan = el('span', { className: 'celebration-streak-num' }, String(prevCompleted));

  const sheetInner = el(
    'div',
    { className: 'celebration-sheet-inner' },
    el(
      'button',
      {
        type: 'button',
        className: 'celebration-close-btn modal-close',
        'aria-label': lang === 'bn' ? 'বন্ধ করুন' : 'Close celebration',
        onClick: () => closeModal(false),
      },
      icon('close', 'icon-sm')
    ),
    el('div', { className: 'celebration-bolt-circle', 'aria-hidden': 'true' }, icon('bolt')),
    el(
      'h2',
      { id: titleId, className: 'celebration-title' },
      lang === 'bn' ? 'ডোজ সম্পন্ন হয়েছে' : 'Dose completed'
    ),
    el(
      'p',
      { className: 'celebration-sub' },
      lang === 'bn'
        ? `${fullMed} · ${time} — ${memberName}`
        : `${fullMed} · ${time} — ${memberName}`
    ),
    el(
      'div',
      { className: 'celebration-streak-pill' },
      el('span', {}, lang === 'bn' ? 'আজকের অগ্রগতি' : "Today's streak"),
      numSpan,
      el('span', { className: 'mono', style: 'opacity: 0.7;' }, `/ ${totalCount}`)
    ),
    el(
      'div',
      { className: 'celebration-actions' },
      el(
        'button',
        {
          type: 'button',
          className: 'btn-celebration-primary',
          onClick: () => {
            closeModal(false);
            if (onViewDetails) onViewDetails();
            else navigate('/medicines');
          },
        },
        lang === 'bn' ? 'ওষুধের বিবরণ দেখুন' : 'View medicine details'
      ),
      el(
        'div',
        { className: 'celebration-secondary-row' },
        el(
          'button',
          {
            type: 'button',
            className: 'btn-celebration-outline',
            onClick: () => {
              showToast(lang === 'bn' ? 'ডোজ রেকর্ড সংরক্ষিত হয়েছে' : 'Dose log saved');
              closeModal(false);
            },
          },
          icon('check', 'icon-sm'),
          lang === 'bn' ? 'সংরক্ষণ' : 'Save'
        ),
        el(
          'button',
          {
            type: 'button',
            className: 'btn-celebration-outline',
            onClick: async () => {
              try {
                if (navigator.clipboard && navigator.clipboard.writeText) {
                  await navigator.clipboard.writeText(summaryText);
                }
              } catch {
                // ignore clipboard permission errors in sandboxed iframes
              }
              showToast(lang === 'bn' ? 'ডোজের সারাংশ কপি হয়েছে' : 'Dose summary copied');
            },
          },
          icon('copy', 'icon-sm'),
          lang === 'bn' ? 'কপি' : 'Copy'
        )
      )
    )
  );

  openModal({
    variant: 'celebration',
    content: sheetInner,
  });

  // Tick count up smoothly after sheet enters
  window.setTimeout(() => {
    if (!document.body.contains(numSpan)) return;
    numSpan.textContent = String(nextCompleted);
    numSpan.classList.remove('is-ticking');
    void numSpan.offsetWidth;
    numSpan.classList.add('is-ticking');
  }, 260);
}

/**
 * Opens a standard confirmation dialog.
 * @param {{ title: string, body: string, confirmLabel: string, cancelLabel: string, danger?: boolean, onConfirm: () => Promise<void>|void }} opts
 */
export function openConfirmDialog({ title, body, confirmLabel, cancelLabel, danger = false, onConfirm }) {
  let busy = false;
  const confirmBtn = el(
    'button',
    {
      type: 'button',
      className: `btn ${danger ? 'btn-danger' : 'btn-primary'}`,
      onClick: async () => {
        if (busy) return;
        busy = true;
        confirmBtn.disabled = true;
        try {
          await onConfirm();
          closeModal();
        } finally {
          busy = false;
          confirmBtn.disabled = false;
        }
      },
    },
    confirmLabel
  );
  const cancelBtn = el(
    'button',
    {
      type: 'button',
      className: 'btn btn-secondary',
      onClick: () => closeModal(),
    },
    cancelLabel
  );

  openModal({
    title,
    content: el('p', {}, body),
    footer: [cancelBtn, confirmBtn],
  });
}

// ==========================================================================
// Reusable Status Tags & Read-Only Banner
// ==========================================================================

export function createStatusTag(lang, status) {
  const isConfirmed = status === 'confirmed';
  return el(
    'span',
    { className: `state-tag ${isConfirmed ? 'state-confirmed' : 'state-draft'}` },
    t(lang, isConfirmed ? 'statusConfirmed' : 'statusDraft')
  );
}

export function createReadOnlyBanner(lang) {
  return el(
    'div',
    { className: 'notice notice-info', role: 'note' },
    el(
      'div',
      { className: 'stack-sm', style: 'gap: 0.25rem;' },
      el('strong', {}, t(lang, 'readOnlyBannerTitle')),
      el('p', {}, t(lang, 'readOnlyBannerBody'))
    )
  );
}

/**
 * Atoms-inspired brand wordmark with organic pebble accent.
 * @param {'bn'|'en'} lang
 * @param {string} href
 */
export function createBrandMark(lang, href) {
  return el(
    'a',
    { className: 'brand-wordmark', href },
    el('span', { className: 'brand-pebble', 'aria-hidden': 'true' }),
    el('span', {}, t(lang, 'brandFull'))
  );
}

/**
 * Atoms-style horizontal 7-day calendar date strip (Asia/Dhaka) with sliding black active-day pill.
 * @param {{ selectedDate: string, todayDate: string, lang: 'bn'|'en', onSelectDate: (iso: string) => void }} opts
 */
export function createWeekStrip({ selectedDate, todayDate, lang, onSelectDate }) {
  const locale = lang === 'bn' ? 'bn-BD' : 'en-GB';
  const weekdayFmt = new Intl.DateTimeFormat(locale, { timeZone: DHAKA_TZ, weekday: 'short' });
  const dayNumFmt = new Intl.DateTimeFormat(locale, { timeZone: DHAKA_TZ, day: '2-digit' });

  // Fixed 7-day window ending on todayDate so the sliding black pill glides cleanly across days
  const dates = [];
  for (let i = -6; i <= 0; i += 1) {
    dates.push(shiftIsoDate(todayDate, i));
  }

  const slidingPill = el('span', { className: 'week-active-pill', 'aria-hidden': 'true' });

  const strip = el(
    'div',
    {
      className: 'week-strip has-sliding-pill',
      role: 'group',
      'aria-label': lang === 'bn' ? 'সাপ্তাহিক তারিখ নির্বাচন' : 'Select day of week',
    },
    slidingPill
  );

  /** @type {Map<string, HTMLButtonElement>} */
  const btnMap = new Map();

  function positionPill(iso, instant = false) {
    const activeBtn = btnMap.get(iso);
    if (!activeBtn) return;
    const numEl = /** @type {HTMLElement|null} */ (activeBtn.querySelector('.week-day-num'));
    if (!numEl) return;
    const stripRect = strip.getBoundingClientRect();
    const numRect = numEl.getBoundingClientRect();
    if (stripRect.width <= 0 || numRect.width <= 0) return;

    const x = numRect.left - stripRect.left;
    const y = numRect.top - stripRect.top;
    if (instant) {
      const prevTrans = slidingPill.style.transition;
      slidingPill.style.transition = 'none';
      slidingPill.style.width = `${numRect.width}px`;
      slidingPill.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      slidingPill.classList.add('is-ready');
      void slidingPill.offsetWidth;
      slidingPill.style.transition = prevTrans;
    } else {
      slidingPill.style.width = `${numRect.width}px`;
      slidingPill.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      slidingPill.classList.add('is-ready');
    }
  }

  let currentIso = selectedDate;

  for (const iso of dates) {
    const [y, m, d] = iso.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
    const isToday = iso === todayDate;
    const isActive = iso === selectedDate;
    const dayName = isToday ? t(lang, 'medsToday') : weekdayFmt.format(dt);
    const dayNum = dayNumFmt.format(dt);

    const btn = /** @type {HTMLButtonElement} */ (
      el(
        'button',
        {
          type: 'button',
          className: `week-day-btn ${isToday ? 'is-today' : ''} ${isActive ? 'is-active' : ''}`,
          'aria-pressed': isActive ? 'true' : 'false',
          'aria-label': `${dayName} ${iso}`,
          onClick: () => {
            if (iso === currentIso) return;
            setActiveDate(iso);
            onSelectDate(iso);
          },
        },
        el('span', { className: 'week-day-name' }, dayName),
        el('span', { className: 'week-day-num' }, dayNum)
      )
    );
    btnMap.set(iso, btn);
    strip.appendChild(btn);
  }

  function setActiveDate(nextIso) {
    currentIso = nextIso;
    for (const [iso, btn] of btnMap.entries()) {
      const active = iso === nextIso;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
    positionPill(nextIso, false);
  }

  // Position pill on next frame after mount & keep aligned on resize
  window.requestAnimationFrame(() => positionPill(currentIso, true));
  const onResize = () => {
    if (!document.body.contains(strip)) {
      window.removeEventListener('resize', onResize);
      return;
    }
    positionPill(currentIso, true);
  };
  window.addEventListener('resize', onResize);

  // Attach controller method for in-place updates
  /** @type {any} */ (strip).setActiveDate = setActiveDate;

  return strip;
}

/**
 * Mark a scheduled dose as taken.
 * @param {{ status: string|null, medicineName: string, time: string, disabled: boolean, lang: 'bn'|'en', onTake: () => void }} opts
 */
export function createDosePebbleButton({ status, medicineName, time, disabled, lang, onTake }) {
  const isTaken = status === 'taken';
  const isSkipped = status === 'skipped';
  const label = status
    ? `${t(lang, isTaken ? 'doseTaken' : 'doseSkipped')} ${medicineName} ${time}`
    : `${t(lang, 'btnTakeDose')} ${medicineName} ${time}`;

  const btn = el(
    'button',
    {
      type: 'button',
      className: `pebble-check ${isTaken ? 'is-taken' : ''} ${isSkipped ? 'is-skipped' : ''}`,
      disabled: disabled || Boolean(status),
      'aria-label': label,
      'aria-pressed': isTaken ? 'true' : 'false',
      onClick: onTake,
    },
    isTaken
      ? icon('check')
      : isSkipped
        ? icon('close', 'icon-sm')
        : el('span', { className: 'pebble-check-ring', 'aria-hidden': 'true' })
  );

  return btn;
}

/**
 * Atoms-style utility row: circular '?' help button at left, 'Compact View' + iOS switch at right.
 * @param {{ compact: boolean, lang: 'bn'|'en', leftMeta?: Node|string|null, onHelpClick?: () => void, onToggle: (next: boolean) => void }} opts
 */
export function createCompactViewToggle({ compact, lang, leftMeta = null, onHelpClick = null, onToggle }) {
  const labelText = lang === 'bn' ? 'সংক্ষিপ্ত ভিউ' : 'Compact View';
  let current = Boolean(compact);

  function flip() {
    current = !current;
    switchBtn.setAttribute('aria-checked', current ? 'true' : 'false');
    onToggle(current);
  }

  const switchBtn = el(
    'button',
    {
      type: 'button',
      role: 'switch',
      className: 'atoms-switch',
      'aria-checked': current ? 'true' : 'false',
      'aria-label': labelText,
      onClick: flip,
    },
    el('span', { className: 'atoms-switch-thumb', 'aria-hidden': 'true' })
  );

  const leftEl = onHelpClick
    ? el(
        'button',
        {
          type: 'button',
          className: 'atoms-help-btn',
          'aria-label': lang === 'bn' ? 'পরিচর্যাকারী নির্দেশিকা ও শর্টকাট' : 'Caregiver guide & shortcuts',
          onClick: onHelpClick,
        },
        '?'
      )
    : leftMeta
      ? typeof leftMeta === 'string'
        ? el('span', { className: 'meta-line' }, leftMeta)
        : leftMeta
      : null;

  return el(
    'div',
    { className: 'atoms-toggle-row' },
    leftEl,
    el(
      'div',
      {
        className: 'atoms-switch-label',
        onClick: (e) => {
          if (e.target !== switchBtn && !switchBtn.contains(/** @type {Node} */ (e.target))) {
            flip();
          }
        },
      },
      el('span', {}, labelText),
      switchBtn
    )
  );
}

/**
 * Sculptural Atoms floating pebble card for a scheduled medicine dose.
 * Mirrors the large white pebble cards with yellow/lilac/sage corner badges from Atoms iOS.
 * @param {{
 *   item: any,
 *   slotLabel: string,
 *   isReadOnly: boolean,
 *   lang: 'bn'|'en',
 *   showSnooze?: boolean,
 *   onTake: () => void,
 *   onSkip?: () => void,
 *   onSnooze?: () => void
 * }} opts
 */
export function createAtomsPebbleDoseCard({
  item,
  slotLabel,
  isReadOnly,
  lang,
  showSnooze = false,
  onTake,
  onSkip,
  onSnooze,
}) {
  const sch = item.schedule;
  const status = item.log?.status || null;
  const isTaken = status === 'taken';
  const isSkipped = status === 'skipped';

  const cornerClass = isTaken
    ? 'pebble-badge-taken'
    : isSkipped
      ? 'pebble-badge-skipped'
      : `pebble-badge-${sch.timeOfDay || 'morning'}`;

  const cornerContent = isTaken
    ? [icon('check', 'icon-sm'), el('span', {}, sch.time)]
    : [el('span', {}, sch.time)];

  const statusTag = isTaken
    ? el('span', { className: 'state-tag state-confirmed' }, t(lang, 'doseTaken'))
    : isSkipped
      ? el('span', { className: 'state-tag state-alert' }, t(lang, 'doseSkipped'))
      : item.snoozedUntil
        ? el('span', { className: 'state-tag state-warn' }, t(lang, 'doseSnoozed', { time: item.snoozedUntil }))
        : null;

  const actions = el('div', { className: 'pebble-card-actions' });
  if (!isReadOnly) {
    if (!status) {
      actions.appendChild(
        el(
          'button',
          {
            type: 'button',
            className: 'btn btn-primary btn-sm',
            'aria-label': `${t(lang, 'btnTakeDose')} ${sch.medicineName} ${sch.time}`,
            onClick: onTake,
          },
          icon('check', 'icon-sm'),
          t(lang, 'btnTakeDose')
        )
      );
      if (onSkip) actions.appendChild(
        el(
          'button',
          {
            type: 'button',
            className: 'btn btn-secondary btn-sm',
            'aria-label': `${t(lang, 'btnSkipDose')} ${sch.medicineName} ${sch.time}`,
            onClick: onSkip,
          },
          t(lang, 'btnSkipDose')
        )
      );
      if (showSnooze && onSnooze) {
        actions.appendChild(
          el(
            'button',
            {
              type: 'button',
              className: 'btn btn-secondary btn-sm',
              'aria-label': `${t(lang, 'btnNotTaken')} ${sch.medicineName} ${sch.time}. ${t(lang, 'btnSnoozeDose')}`,
              onClick: onSnooze,
            },
            t(lang, 'btnNotTaken')
          )
        );
      }
    }
  }

  return el(
    'article',
    { className: `atoms-pebble-card ${isTaken ? 'is-taken' : ''} ${isSkipped ? 'is-skipped' : ''}` },
    el('span', { className: `pebble-corner-badge ${cornerClass}` }, ...cornerContent),
    createDosePebbleButton({
      status,
      medicineName: sch.medicineName,
      time: sch.time,
      disabled: isReadOnly,
      lang,
      onTake,
        }),
    el('span', { className: 'pebble-card-slot' }, slotLabel),
    el('h3', { className: 'pebble-card-title' }, `${sch.medicineName}${sch.strength ? ' ' + sch.strength : ''}`),
    el(
      'p',
      { className: 'pebble-card-sub' },
      `${sch.dose}${sch.mealInstructions ? ' · ' + sch.mealInstructions : ''}`
    ),
    statusTag,
    actions
  );
}

export function renderLoadingState(lang) {
  return el(
    'div',
    { className: 'sheet skeleton-stack', role: 'status', 'aria-live': 'polite' },
    el('span', { className: 'sr-only' }, t(lang, 'loadingText')),
    el('div', { className: 'skeleton-bar is-mid' }),
    el('div', { className: 'skeleton-bar is-wide' }),
    el('div', { className: 'skeleton-bar is-tall' })
  );
}

export function renderNotFoundView(lang, inWorkspace = true) {
  return el(
    'div',
    { className: 'empty-state' },
    el('h1', { className: 'page-title' }, t(lang, 'notFoundTitle')),
    el('p', {}, t(lang, 'notFoundBody')),
    el(
      'div',
      { className: 'empty-actions' },
      el(
        'a',
        { className: 'btn btn-primary', href: routeHref(inWorkspace ? '/dashboard' : '/') },
        inWorkspace ? t(lang, 'notFoundGoDash') : t(lang, 'navHome')
      ),
      inWorkspace
        ? el('a', { className: 'btn btn-secondary', href: routeHref('/documents') }, t(lang, 'notFoundGoDocs'))
        : null
    )
  );
}

// ==========================================================================
// Public Website Shell (Clean 3-Zone Header + Quiet Utility Strip + Shared Footer)
// ==========================================================================

export function renderPublicShell({ ctx, route, content }) {
  const { lang, theme, session } = ctx;
  const header = el(
    'header',
    { className: 'public-header' },
    el('div', { className: 'public-header-inner' },
      createBrandMark(lang, routeHref('/')),
      el('div', { className: 'utility-controls' },
        el('button', {
          type: 'button', className: 'utility-btn',
          'aria-label': t(lang, 'langSwitchAria'),
          onClick: () => ctx.toggleLang(),
        }, icon('globe', 'icon-sm'), t(lang, 'langSwitchTo')),
        el('button', {
          type: 'button', className: 'utility-btn utility-theme',
          'aria-label': t(lang, 'themeToggleAria'),
          onClick: () => ctx.toggleTheme(),
        }, icon(theme === 'dark' ? 'sun' : 'moon', 'icon-sm')),
        !['home', 'auth-signin'].includes(route.name) ? el('a', {
          className: 'btn btn-primary btn-sm',
          href: routeHref(session.signedIn ? '/dashboard' : '/sign-in'),
        }, t(lang, session.signedIn ? 'navOpenWorkspace' : 'navSignIn')) : null
      )
    )
  );

  const footer = el('footer', { className: 'public-footer' },
    el('div', { className: 'public-footer-inner' },
      el('span', {}, t(lang, 'footerNote')),
      el('nav', { className: 'footer-links', 'aria-label': t(lang, 'publicInformation') },
        el('a', { href: routeHref('/about') }, t(lang, 'navAbout')),
        el('a', { href: routeHref('/privacy') }, t(lang, 'navPrivacy')),
        el('a', { href: routeHref('/terms') }, t(lang, 'navTerms'))
      )
    )
  );

  return el('div', { className: 'public-shell' },
    header, el('main', { id: 'main-content', className: 'public-main', tabindex: '-1' }, content), footer);
}

// ==========================================================================
// Workspace Shell (Atoms iOS Minimal Header + Floating Workspace Dock)
// ==========================================================================

export function renderWorkspaceShell({ ctx, route, content }) {
  const { lang, theme, members, activeMember } = ctx;
  // With no profile yet (new account), nothing is read-only: there is simply nothing to show.
  const isReadOnly = Boolean(activeMember) && activeMember.role !== 'owner';
  const pendingReviewCount = ctx.pendingReviewCount || 0;

  function openMoreSheet() {
    const go = (path) => {
      closeModal();
      navigate(path);
    };

    const sheetLinks = [
      {
        iconName: 'documents',
        label: t(lang, 'navDocuments'),
        badge: pendingReviewCount > 0 ? String(pendingReviewCount) : null,
        onClick: () => go('/documents'),
      },
      {
        iconName: 'plusCircle',
        label: t(lang, 'actionAddPrescription'),
        disabled: isReadOnly,
        badge: null,
        onClick: () => go('/prescriptions/upload'),
      },
      {
        iconName: 'account',
        label: t(lang, 'navAccount'),
        badge: null,
        onClick: () => go('/account'),
      },
    ];

    const list = el(
      'div',
      { className: 'more-sheet-list' },
      ...sheetLinks.map((item) =>
        el(
          'button',
          {
            type: 'button',
            className: 'more-sheet-item',
            disabled: Boolean(item.disabled),
            onClick: item.onClick,
          },
          el('span', { className: 'more-sheet-item-left' }, icon(item.iconName), el('span', {}, item.label)),
          item.badge
            ? el('span', { className: 'atoms-count-badge' }, item.badge)
            : icon('chevronRight', 'icon-sm')
        )
      )
    );

    const prefsRow = el(
      'div',
      { className: 'more-sheet-prefs' },
      el(
        'button',
        {
          type: 'button',
          className: 'btn btn-secondary btn-sm',
          'aria-label': t(lang, 'langSwitchAria'),
          onClick: async () => {
            closeModal();
            await ctx.toggleLang();
          },
        },
        icon('globe', 'icon-sm'),
        t(lang, 'langSwitchTo')
      ),
      el(
        'button',
        {
          type: 'button',
          className: 'btn btn-secondary btn-sm',
          'aria-label': t(lang, 'themeToggleAria'),
          onClick: async () => {
            closeModal();
            await ctx.toggleTheme();
          },
        },
        icon(theme === 'dark' ? 'sun' : 'moon', 'icon-sm'),
        t(lang, theme === 'dark' ? 'themeToLight' : 'themeToDark')
      ),
      el(
        'a',
        {
          className: 'btn btn-ghost btn-sm',
          href: routeHref('/'),
          onClick: () => closeModal(),
        },
        t(lang, 'navPublicSite')
      )
    );

    openModal({
      title: t(lang, 'brandFull'),
      content: [list, prefsRow],
    });
  }

  // Active member switcher beside the dashboard wordmark.
  const memberSelect = el('select', {
    id: 'workspace-member-select',
    className: 'member-select',
    'aria-label': t(lang, 'activeMemberLabel'),
    onChange: async (e) => {
      const nextId = /** @type {HTMLSelectElement} */ (e.target).value;
      await ctx.setActiveMember(nextId);
    },
  });

  for (const m of members) {
    const rel = getRelationshipDisplay(lang, m.relationship);
    const roSuffix = m.role === 'viewer' ? ` — ${t(lang, 'roleViewer')}` : '';
    const meSuffix = m.is_self ? ` · ${t(lang, 'memberMeBadge')}` : '';
    const opt = el('option', { value: m.id }, `${m.name}${meSuffix} (${rel})${roSuffix}`);
    if (m.id === activeMember?.id) opt.selected = true;
    memberSelect.appendChild(opt);
  }

  const initials = String(activeMember?.name || 'SM')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('');

  const topbar = el(
    'header',
    { className: 'workspace-topbar' },
    el(
      'div',
      { className: 'workspace-topbar-inner' },
      el(
        'div',
        { className: 'topbar-left' },
        el(
          'a',
          {
            className: 'workspace-wordmark',
            href: routeHref('/dashboard'),
            'aria-label': lang === 'bn' ? 'SHOMOY — ড্যাশবোর্ড' : 'SHOMOY — Dashboard',
          },
          el('img', {
            src: '/assets/shomoy-dial-wordmark.svg',
            width: '155',
            height: '36',
            alt: 'SHOMOY',
          })
        ),
        el(
          'div',
          { className: 'member-context' },
          el(
            'button',
            {
              type: 'button',
              className: `member-avatar-pebble ${isReadOnly ? 'is-viewer' : ''}`,
              'aria-label': lang === 'bn' ? 'অ্যাকাউন্ট ও আরও অপশন খুলুন' : 'Open menu, documents and account',
              onClick: openMoreSheet,
            },
            initials || 'SM'
          ),
          members.length ? el('div', { className: 'member-select-wrap' }, memberSelect) : null,
          isReadOnly ? el('span', { className: 'state-tag state-info' }, t(lang, 'roleViewer')) : null
        )
      ),
      el(
        'div',
        { className: 'topbar-actions' },
        el(
          'button',
          {
            type: 'button',
            className: 'atoms-icon-circle',
            'aria-label': lang === 'bn' ? 'নথিপত্র ও সেটিংস' : 'Documents and settings',
            onClick: openMoreSheet,
          },
          icon('moreHorizontal', 'icon-sm')
        ),
        activeMember && el(
          'button',
          {
            type: 'button',
            className: 'btn-atoms-cta',
            'aria-label': t(lang, 'actionAddReport'),
            disabled: isReadOnly,
            onClick: () => navigate('/reports/upload'),
          },
          icon('plusCircle', 'icon-sm'),
          el('span', {}, t(lang, 'actionAddReport'))
        )
      )
    )
  );

  const mainChildren = [];
  if (isReadOnly) {
    mainChildren.push(createReadOnlyBanner(lang));
  }
  mainChildren.push(content);

  const mainClassForRoute = (nextRoute) => {
    const isWide =
      nextRoute.name.startsWith('report-') ||
      nextRoute.name.startsWith('rx-') ||
      nextRoute.name === 'documents' ||
      nextRoute.name === 'timeline' ||
      nextRoute.name === 'assistant';
    return `workspace-main${nextRoute.name === 'dashboard' ? ' workspace-main-dashboard' : isWide ? ' workspace-main-wide' : ''}`;
  };

  const main = el(
    'main',
    {
      id: 'main-content',
      className: mainClassForRoute(route),
      tabindex: '-1',
    },
    ...mainChildren
  );

  // Primary destinations share the floating dock.
  const dockTabs = [
    {
      key: 'dashboard',
      path: '/dashboard',
      iconIdle: 'dashboard',
      iconActive: 'dashboardFilled',
      label: t(lang, 'navDashboard'),
    },
    {
      key: 'medicines',
      path: '/medicines',
      iconIdle: 'medicines',
      iconActive: 'medicinesFilled',
      label: lang === 'bn' ? 'ওষুধ' : 'Medicines',
    },
    {
      key: 'assistant',
      path: '/assistant',
      iconIdle: 'assistant',
      iconActive: 'assistant',
      label: t(lang, 'navAssistant'),
    },
    {
      key: 'timeline',
      path: '/timeline',
      iconIdle: 'timeline',
      iconActive: 'timelineFilled',
      label: lang === 'bn' ? 'টাইমলাইন' : 'Timeline',
    },
    {
      key: 'family',
      path: '/family',
      iconIdle: 'family',
      iconActive: 'familyFilled',
      label: lang === 'bn' ? 'পরিবার' : 'Family',
      showPendingBadge: true,
    },
  ];

  const activeTabIndex = dockTabs.findIndex(item => item.key === route.name);
  const dockIndicator = el('span', {
    className: `atoms-dock-indicator ${activeTabIndex >= 0 ? 'is-visible' : ''}`,
    'aria-hidden': 'true',
  });
  if (activeTabIndex >= 0) {
    dockIndicator.style.transform = `translateX(calc(${activeTabIndex} * (100% + 4px)))`;
  }

  const floatingDock = el(
    'nav',
    {
      className: 'atoms-floating-dock',
      'aria-label': lang === 'bn' ? 'প্রধান ওয়ার্কস্পেস নেভিগেশন' : 'Workspace navigation',
    },
    dockIndicator,
    ...dockTabs.map((item, idx) => {
      const active = idx === activeTabIndex;
      return el(
        'a',
        {
          className: `atoms-dock-tab ${item.key === 'assistant' ? 'atoms-dock-assistant' : ''} ${active ? 'is-active' : ''}`,
          href: routeHref(item.path),
          'data-tab-key': item.key,
          'data-tab-index': String(idx),
          'aria-current': active ? 'page' : null,
        },
        el(
          'span',
          { className: 'atoms-dock-icon-wrap' },
          icon(active ? item.iconActive : item.iconIdle),
          item.showPendingBadge
            ? el(
                'span',
                {
                  id: 'tab-pending-badge',
                  className: 'atoms-dock-badge',
                  hidden: pendingReviewCount <= 0,
                  'aria-label':
                    lang === 'bn'
                      ? `${pendingReviewCount}টি খসড়া পর্যালোচনার অপেক্ষায়`
                      : `${pendingReviewCount} pending reviews`,
                },
                String(pendingReviewCount)
              )
            : null
        ),
        el('span', { className: 'atoms-dock-label' }, item.label)
      );
    })
  );

  const shell = el(
    'div',
    {
      className: `workspace-shell${route.name === 'dashboard' ? ' workspace-shell-dashboard' : ''}`,
      'data-shell-lang': lang,
      'data-shell-theme': theme,
      'data-shell-member': activeMember?.id || '',
    },
    el('div', { className: 'workspace-body' }, topbar, main),
    floatingDock
  );

  /**
   * Updates only the active tab indicator (gliding with spring) and main screen content
   * so the floating dock stays mounted across tab switches & screen pushes.
   */
  /** @type {any} */ (shell).updateRoute = (nextRoute, nextContent, transitionClass = 'screen-enter-tab') => {
    shell.classList.toggle('workspace-shell-dashboard', nextRoute.name === 'dashboard');
    main.className = mainClassForRoute(nextRoute);
    main.innerHTML = '';
    if (isReadOnly) {
      main.appendChild(createReadOnlyBanner(lang));
    }
    const stage = el('div', { className: `workspace-screen-stage ${transitionClass}` }, nextContent);
    main.appendChild(stage);

    const nextIdx = dockTabs.findIndex((item) => item.key === nextRoute.name);
    if (nextIdx >= 0) {
      dockIndicator.classList.add('is-visible');
      dockIndicator.style.transform = `translateX(calc(${nextIdx} * (100% + 4px)))`;
    } else {
      dockIndicator.classList.remove('is-visible');
    }

    const tabLinks = floatingDock.querySelectorAll('.atoms-dock-tab');
    tabLinks.forEach((linkEl, idx) => {
      const def = dockTabs[idx];
      const active = idx === nextIdx;
      linkEl.classList.toggle('is-active', active);
      if (active) linkEl.setAttribute('aria-current', 'page');
      else linkEl.removeAttribute('aria-current');
      const iconWrap = linkEl.querySelector('.atoms-dock-icon-wrap');
      const oldSvg = iconWrap?.querySelector('svg.icon');
      if (iconWrap && oldSvg) {
        iconWrap.replaceChild(icon(active ? def.iconActive : def.iconIdle), oldSvg);
      }
    });
  };

  return shell;
}
