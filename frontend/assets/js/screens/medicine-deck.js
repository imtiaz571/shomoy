import { el } from '../lib/utils.js';
import { getTimeOfDayLabel, t } from '../i18n/index.js';
import { createAtomsPebbleDoseCard, icon, showToast } from '../components/ui.js';
import { formatSnoozeTime } from '../api/medicines.js';

export function createMedicineDeck({ items, lang, readOnly, isToday, saveDose }) {
  function priority(item) {
    if (item.log) return 3;
    if (item.upcoming) return 2;
    return Date.parse(item.snoozedUntil) > Date.now() ? 1 : 0;
  }
  const doses = [...items].sort((a, b) => priority(a) - priority(b));
  const viewport = el('div', { className: 'medicine-deck-viewport', tabindex: '0' });
  const position = el('span', { className: 'meta-line mono', 'aria-hidden': 'true' });
  const announcement = el('span', { className: 'sr-only', 'aria-live': 'polite' });
  let current = 0;
  let savingIndex = -1;

  const previous = el('button', {
    type: 'button', className: 'btn btn-secondary', 'aria-label': t(lang, 'medsPreviousDose'),
    onClick: () => move(current - 1),
  }, icon('chevronLeft'));
  const next = el('button', {
    type: 'button', className: 'btn btn-secondary', 'aria-label': t(lang, 'medsNextDose'),
    onClick: () => move(current + 1),
  }, icon('chevronRight'));

  const slides = doses.map((_, index) => el('div', { className: 'medicine-deck-slide' }, card(index)));
  viewport.append(...slides);

  function card(index) {
    const item = doses[index];
    const snoozedUntil = Date.parse(item.snoozedUntil) > Date.now() ? formatSnoozeTime(item.snoozedUntil, lang) : null;
    return createAtomsPebbleDoseCard({
      item: { ...item, snoozedUntil },
      slotLabel: getTimeOfDayLabel(lang, item.slot),
      isReadOnly: readOnly || item.upcoming || Boolean(item.log),
      lang,
      showSnooze: isToday,
      onTake: () => act(index, 'taken'),
      onSkip: isToday ? undefined : () => act(index, 'skipped'),
      onSnooze: () => act(index, 'snooze'),
    });
  }

  function select(index) {
    current = index;
    const label = t(lang, 'medsDosePosition', { current: index + 1, total: doses.length });
    position.textContent = label;
    announcement.textContent = `${doses[index].schedule.medicineName}, ${doses[index].schedule.time}. ${label}`;
    previous.disabled = index === 0;
    next.disabled = index === slides.length - 1;
    slides.forEach((slide, i) => { slide.inert = i !== index; });
  }

  function move(index) {
    if (!slides[index]) return;
    select(index);
    viewport.scrollTo({
      left: index * viewport.clientWidth,
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    });
  }

  viewport.addEventListener('scroll', () => {
    if (!viewport.clientWidth) return;
    const index = Math.max(0, Math.min(slides.length - 1, Math.round(viewport.scrollLeft / viewport.clientWidth)));
    if (index !== current) select(index);
  }, { passive: true });
  viewport.addEventListener('keydown', event => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    move(current + (event.key === 'ArrowLeft' ? -1 : 1));
  });

  async function act(index, action) {
    if (savingIndex !== -1) return;
    savingIndex = index;
    const slide = slides[index];
    const buttons = [...slide.querySelectorAll('button:not(:disabled)')];
    const focusedButton = buttons.find(button => button === document.activeElement);
    if (focusedButton) viewport.focus({ preventScroll: true });
    buttons.forEach(button => { button.disabled = true; });
    try {
      const item = doses[index];
      const result = await saveDose(item, action);
      if (action === 'snooze') item.snoozedUntil = result.snoozedUntil;
      else item.log = { status: action };
      slide.replaceChildren(card(index));
      if (current !== index) return;
      const rest = doses.slice(index + 1).concat(doses.slice(0, index));
      const ready = rest.find(dose => priority(dose) === 0);
      const target = ready ? doses.indexOf(ready) : Math.min(index + 1, doses.length - 1);
      move(target);
    } catch (error) {
      buttons.forEach(button => { button.disabled = false; });
      if (focusedButton && current === index) focusedButton.focus({ preventScroll: true });
      showToast(error.message, 'error');
    } finally {
      savingIndex = -1;
    }
  }

  select(0);
  const element = el('section', { className: 'medicine-deck', 'aria-label': t(lang, 'medsDoseCarousel') },
    viewport,
    el('div', { className: 'medicine-deck-controls', hidden: doses.length < 2 }, previous, position, next),
    announcement,
  );
  return {
    element,
    refreshDose(updated) {
      const index = doses.findIndex(dose => dose.schedule.id === updated.schedule.id);
      if (index < 0 || index === savingIndex) return;
      Object.assign(doses[index], updated);
      slides[index].replaceChildren(card(index));
      if (priority(doses[current]) !== 0 && priority(doses[index]) === 0) move(index);
    },
  };
}
