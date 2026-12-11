/**
 * Household Dashboard Screen — Atoms iOS Home Screen Layout
 * Week strip -> Utility row (? + Compact View) -> Featured dose cards
 * with a SHOMOY green overlapping chip -> Collapsible 24px white section cards
 * (Today's doses, Records awaiting review, Refill alerts, Recent uploads).
 */

import { el, formatDateLocalized, getDhakaToday } from '../lib/utils.js';
import { getTimeOfDayLabel, t } from '../i18n/index.js';
import { navigate, routeHref } from '../router.js';
import {
  closeModal,
  createCompactViewToggle,
  createDosePebbleButton,
  createStatusTag,
  createWeekStrip,
  icon,
  openCompletionCelebrationSheet,
  openModal,
  renderLoadingState,
  showToast,
} from '../components/ui.js';
import { SOMOY_API } from '../api/index.js';

function formatHeroDoseHeadline(lang, sch) {
  const shortName = `${sch.medicineName}${sch.strength ? ' ' + sch.strength : ''}`;
  if (lang === 'bn') {
    const slotBn = {
      morning: 'সকালে',
      midday: 'দুপুরে',
      evening: 'সন্ধ্যায়',
      night: 'রাতে',
    }[sch.timeOfDay] || 'আজ';
    return `${slotBn} ${shortName} নিন`;
  }
  const slotEn = {
    morning: 'this morning',
    midday: 'at midday',
    evening: 'this evening',
    night: 'tonight',
  }[sch.timeOfDay] || 'today';
  return `Take ${shortName} ${slotEn}`;
}

export function renderDashboardScreen(ctx) {
  const { lang, activeMember } = ctx;
  const isReadOnly = activeMember?.role !== 'owner';
  const container = el('div', { className: 'atoms-home-stack' }, renderLoadingState(lang));
  let selectedDate = getDhakaToday();
  let latestLoad = 0;
  let compactView = false;
  let controlsMounted = false;
  let isFirstRender = true;
  let lastRemainingCount = null;

  const controlsSlot = el('div', { className: 'week-strip-wrap' });
  const heroSlot = el('div', { className: 'atoms-hero-slot' });
  const sectionsSlot = el('div', { className: 'atoms-sections-slot' });

  const openSections = {
    doses: true,
    review: true,
    refill: true,
    recent: true,
  };

  function openHelpGuide() {
    const go = (path) => {
      closeModal(true);
      navigate(path);
    };
    openModal({
      title: lang === 'bn' ? 'সময় (SOMOY) পরিচর্যাকারী নির্দেশিকা' : 'SOMOY Caregiver Guide',
      content: [
        el(
          'p',
          { style: 'font-size: 0.9rem; line-height: 1.6;' },
          lang === 'bn'
            ? 'সদস্য বাছাই করুন, রিপোর্ট বা প্রেসক্রিপশন যোগ করে মূল কাগজের সাথে মিলিয়ে নিশ্চিত করুন, আর প্রতিদিনের ওষুধ ও স্বাস্থ্য টাইমলাইন সহজে অনুসরণ করুন।'
            : 'Pick a family member, add a report or prescription, verify extracted details against the paper copy, and track daily doses and health trends.'
        ),
        el(
          'div',
          { className: 'more-sheet-list' },
          el(
            'button',
            { type: 'button', className: 'more-sheet-item', onClick: () => go('/documents') },
            el('span', { className: 'more-sheet-item-left' }, icon('documents'), el('span', {}, t(lang, 'navDocuments'))),
            icon('chevronRight', 'icon-sm')
          ),
          el(
            'button',
            { type: 'button', className: 'more-sheet-item', onClick: () => go('/assistant') },
            el('span', { className: 'more-sheet-item-left' }, icon('assistant'), el('span', {}, t(lang, 'navAssistant'))),
            icon('chevronRight', 'icon-sm')
          ),
          el(
            'button',
            {
              type: 'button',
              className: 'more-sheet-item',
              disabled: isReadOnly,
              onClick: () => go('/prescriptions/upload'),
            },
            el('span', { className: 'more-sheet-item-left' }, icon('plusCircle'), el('span', {}, t(lang, 'actionAddPrescription'))),
            icon('chevronRight', 'icon-sm')
          ),
          el(
            'button',
            { type: 'button', className: 'more-sheet-item', onClick: () => go('/account') },
            el('span', { className: 'more-sheet-item-left' }, icon('account'), el('span', {}, t(lang, 'navAccount'))),
            icon('chevronRight', 'icon-sm')
          )
        ),
      ],
    });
  }

  function createCollapsibleCard({ key, iconName, title, count, body, footerLink = null, cardIndex = 0, animateEnter = false }) {
    const isOpen = openSections[key] !== false;
    const bodyInner = el('div', { className: 'atoms-section-body-inner' }, body, footerLink);
    const bodyOuter = el(
      'div',
      {
        className: `atoms-section-body-outer ${isOpen ? '' : 'is-collapsed'}`,
        'aria-hidden': isOpen ? 'false' : 'true',
      },
      bodyInner
    );
    const chevronEl = icon('chevronDown', 'icon-sm atoms-section-chevron');

    const headerBtn = el(
      'button',
      {
        type: 'button',
        className: 'atoms-section-trigger',
        'aria-expanded': isOpen ? 'true' : 'false',
        onClick: () => {
          const next = !openSections[key];
          openSections[key] = next;
          headerBtn.setAttribute('aria-expanded', next ? 'true' : 'false');
          bodyOuter.classList.toggle('is-collapsed', !next);
          bodyOuter.setAttribute('aria-hidden', next ? 'false' : 'true');
        },
      },
      el(
        'span',
        { className: 'atoms-section-head-left' },
        icon(iconName, 'icon-sm'),
        el('span', { className: 'atoms-section-title' }, title)
      ),
      el(
        'span',
        { className: 'atoms-section-head-right' },
        el('span', { className: 'atoms-section-count mono' }, String(count)),
        chevronEl
      )
    );

    const section = el(
      'section',
      {
        className: `atoms-section-card ${animateEnter ? 'is-entering' : ''}`,
      },
      headerBtn,
      bodyOuter
    );
    section.style.setProperty('--card-index', String(cardIndex));
    return section;
  }

  function mountPersistentControls(todayIso) {
    if (controlsMounted) return;
    controlsMounted = true;
    container.innerHTML = '';
    container.appendChild(el('h1', { className: 'sr-only' }, t(lang, 'dashTitle')));

    const weekStrip = createWeekStrip({
      selectedDate,
      todayDate: todayIso,
      lang,
      onSelectDate: (nextIso) => {
        selectedDate = nextIso;
        load({ animateChipPop: false });
      },
    });

    const toggleRow = createCompactViewToggle({
      compact: compactView,
      lang,
      onHelpClick: openHelpGuide,
      onToggle: (next) => {
        compactView = next;
        const sw = toggleRow.querySelector('.atoms-switch');
        if (sw) sw.setAttribute('aria-checked', next ? 'true' : 'false');
        load({ animateChipPop: false });
      },
    });

    controlsSlot.innerHTML = '';
    controlsSlot.appendChild(weekStrip);
    controlsSlot.appendChild(toggleRow);

    container.appendChild(controlsSlot);
    container.appendChild(heroSlot);
    container.appendChild(sectionsSlot);
  }

  async function load({ animateChipPop = false } = {}) {
    const loadId = ++latestLoad;
    try {
      const data = await SOMOY_API.getDashboard(activeMember.id, selectedDate);
      if (loadId !== latestLoad) return;
      mountPersistentControls(data.today);
      container.classList.toggle('is-compact', compactView);

      const dayDoses = data.doses;
      const takenCount = dayDoses.filter((d) => d.log?.status === 'taken').length;
      const pendingDoses = dayDoses.filter((d) => !d.log?.status);
      const remainingCount = pendingDoses.length;
      const firstDose = pendingDoses.find(dose => !dose.upcoming) || pendingDoses[0] || null;
      const shouldEnter = isFirstRender;
      const countChanged = lastRemainingCount !== null && lastRemainingCount !== remainingCount;
      lastRemainingCount = remainingCount;
      isFirstRender = false;

      // 2. Featured dose cards
      const heroHeadlineText = (nextDose) => nextDose
        ? formatHeroDoseHeadline(lang, nextDose.schedule)
        : dayDoses.length > 0
          ? lang === 'bn'
            ? 'আজকের সব ডোজ নেওয়া হয়েছে'
            : 'All doses taken today'
          : lang === 'bn'
            ? 'আজকের কোনো ডোজ নেই'
            : 'No doses scheduled';

      const heroCaptionText = (nextDose) => nextDose
        ? lang === 'bn'
          ? `${nextDose.schedule.time} · ${nextDose.schedule.mealInstructions || 'নিয়মিত রুটিন ধরে রাখতে'}`
          : `${nextDose.schedule.time} · ${nextDose.schedule.mealInstructions ? nextDose.schedule.mealInstructions.toLowerCase() : 'to stay on track'}`
        : dayDoses.length > 0
          ? lang === 'bn'
            ? `${takenCount}/${dayDoses.length} সম্পন্ন · রুটিন ঠিক আছে`
            : `${takenCount} of ${dayDoses.length} completed · on track`
          : lang === 'bn'
            ? 'নতুন প্রেসক্রিপশন বা সময়সূচি যোগ করুন'
            : 'add a prescription or schedule to track';

      const heroMemberLine = data.member.name;

      const openPebbleMenu = (nextDose) => {
        const actionsList = [];
        if (nextDose && !isReadOnly && !nextDose.upcoming) {
          actionsList.push(
            el(
              'button',
              {
                type: 'button',
                className: 'more-sheet-item',
                onClick: () => {
                  closeModal(true);
                  handleMarkTaken(nextDose.schedule);
                },
              },
              el('span', { className: 'more-sheet-item-left' }, icon('check'), el('span', {}, t(lang, 'btnTakeDose'))),
              el('span', { className: 'mono', style: 'font-size: 0.8rem; color: var(--ink-muted);' }, nextDose.schedule.time)
            )
          );
          actionsList.push(
            el(
              'button',
              {
                type: 'button',
                className: 'more-sheet-item',
                onClick: async () => {
                  closeModal();
                  await SOMOY_API.logDose(activeMember.id, nextDose.schedule.id, selectedDate, 'skipped');
                  showToast(`${nextDose.schedule.medicineName}: ${t(lang, 'doseSkipped')}`);
                  load();
                },
              },
              el('span', { className: 'more-sheet-item-left' }, icon('close'), el('span', {}, t(lang, 'btnSkipDose'))),
              icon('chevronRight', 'icon-sm')
            )
          );
        }
        actionsList.push(
          el(
            'button',
            {
              type: 'button',
              className: 'more-sheet-item',
              onClick: () => {
                closeModal();
                navigate('/medicines');
              },
            },
            el('span', { className: 'more-sheet-item-left' }, icon('medicines'), el('span', {}, t(lang, 'dashViewAllMeds'))),
            icon('chevronRight', 'icon-sm')
          ),
          el(
            'button',
            {
              type: 'button',
              className: 'more-sheet-item',
              disabled: isReadOnly,
              onClick: () => {
                closeModal();
                navigate('/prescriptions/upload');
              },
            },
            el('span', { className: 'more-sheet-item-left' }, icon('plusCircle'), el('span', {}, t(lang, 'actionAddPrescription'))),
            icon('chevronRight', 'icon-sm')
          )
        );
        openModal({
          title: nextDose
            ? `${nextDose.schedule.medicineName}${nextDose.schedule.strength ? ' ' + nextDose.schedule.strength : ''}`
            : data.member.name,
          content: el('div', { className: 'more-sheet-list' }, ...actionsList),
        });
      };

      async function handleMarkTaken(sch) {
        // Show the result right away and save in the background. If saving fails,
        // the error toast appears and the dashboard reloads the true state.
        const saving = SOMOY_API.logDose(activeMember.id, sch.id, selectedDate, 'taken');
        const prevCompleted = takenCount;
        const nextCompleted = prevCompleted + 1;
        const nextRemaining = Math.max(0, remainingCount - 1);

        // Immediately pop the hero chip and tick down the remaining count.
        for (const chip of heroSlot.querySelectorAll('.atoms-hero-brand-chip')) {
          const count = chip.querySelector('.atoms-chip-count');
          count.textContent = String(nextRemaining);
          chip.classList.remove('is-popping');
          count.classList.remove('is-ticking');
          void chip.offsetWidth;
          chip.classList.add('is-popping');
          count.classList.add('is-ticking');
        }

        // Let the circular check fill and chip pop breathe (~280ms), then show the celebration sheet.
        const pause = new Promise(resolve => window.setTimeout(resolve, 280));
        try {
          await Promise.all([saving, pause]);
        } catch (error) {
          showToast(error.message, 'error');
          load();
          return;
        }
        load({ animateChipPop: true });
        openCompletionCelebrationSheet({
          lang,
          medicineName: sch.medicineName,
          strength: sch.strength,
          time: sch.time,
          memberName: data.member.name,
          prevCompleted,
          nextCompleted,
          totalCount: dayDoses.length,
          onViewDetails: () => navigate('/medicines'),
        });
      }

      const createChip = (dose, inline = false) => {
        const label = lang === 'bn'
          ? `বাকি ডোজ: ${remainingCount}`
          : `${remainingCount} remaining dose${remainingCount === 1 ? '' : 's'}`;
        return el(
          'button',
          {
            type: 'button',
            className: `atoms-hero-brand-chip ${inline ? 'is-inline' : ''} ${shouldEnter && !inline ? 'is-entering' : ''} ${animateChipPop ? 'is-popping' : ''}`,
            'aria-label': label,
            title: label,
            onClick: () => openPebbleMenu(dose),
          },
          icon('bolt', 'icon-sm'),
          el('span', {
            className: `mono atoms-chip-count ${!inline && (animateChipPop || countChanged) ? 'is-ticking' : ''}`,
          }, String(remainingCount))
        );
      };

      const renderHeroCard = (nextDose) => {
        const heroTakeBtn =
          nextDose && !isReadOnly && !nextDose.upcoming
            ? el(
                'button',
                {
                  type: 'button',
                  className: 'btn btn-primary btn-sm atoms-hero-action',
                  onClick: () => handleMarkTaken(nextDose.schedule),
                },
                icon('check', 'icon-sm'),
                t(lang, 'btnTakeDose')
              )
            : null;

        return el(
          'div',
          { className: 'atoms-hero-pebble-wrap' },
          el(
            'article',
            { className: `atoms-hero-pebble ${shouldEnter ? 'is-entering' : ''}` },
            el(
              'button',
              {
                type: 'button',
                className: 'atoms-pebble-dots',
                'aria-label': lang === 'bn' ? 'ডোজ অপশন' : 'Dose options',
                onClick: () => openPebbleMenu(nextDose),
              },
              icon('moreHorizontal', 'icon-sm')
            ),
            createChip(nextDose),
            el('h2', { className: 'atoms-hero-serif' }, heroHeadlineText(nextDose)),
            el('p', { className: 'atoms-hero-caption' }, heroCaptionText(nextDose)),
            el('p', { className: 'atoms-hero-serif atoms-hero-serif-sub' }, heroMemberLine),
            heroTakeBtn
          )
        );
      };

      heroSlot.replaceChildren();
      if (!compactView) {
        const featuredDoses = [firstDose, ...pendingDoses.filter(dose => dose !== firstDose)];
        const track = el('div', {
          className: featuredDoses.length > 1 ? 'atoms-hero-carousel' : '',
          role: 'region',
          'aria-label': t(lang, 'dashTodayDoses'),
        }, featuredDoses.map(renderHeroCard));
        heroSlot.appendChild(track);

        if (featuredDoses.length > 1) {
          const position = el('span', { className: 'mono', 'aria-live': 'polite' });
          let index = 0;
          const pageButton = (step, label, iconName) => el('button', {
            className: 'btn btn-secondary',
            type: 'button',
            'aria-label': label,
            onClick: () => track.scrollBy({ left: step * track.clientWidth }),
          }, icon(iconName));
          const previous = pageButton(-1, lang === 'bn' ? 'আগের ডোজ' : 'Previous dose', 'chevronLeft');
          const next = pageButton(1, lang === 'bn' ? 'পরের ডোজ' : 'Next dose', 'chevronRight');
          const updatePosition = () => {
            position.textContent = `${index + 1} / ${featuredDoses.length}`;
            previous.disabled = index === 0;
            next.disabled = index === featuredDoses.length - 1;
          };
          track.addEventListener('scroll', () => {
            const nextIndex = Math.round(track.scrollLeft / track.clientWidth);
            if (nextIndex === index) return;
            index = nextIndex;
            updatePosition();
          });
          updatePosition();
          heroSlot.appendChild(el('div', { className: 'atoms-hero-pagination' }, previous, position, next));
        }
      } else {
        const nextDose = firstDose;

        heroSlot.appendChild(
          el(
            'section',
            { className: 'atoms-compact-hero' },
            el(
              'div',
              { className: 'atoms-compact-hero-copy' },
              el('strong', { className: 'atoms-compact-hero-title' }, heroHeadlineText(nextDose)),
              el('span', { className: 'atoms-hero-caption' }, `${heroMemberLine} · ${heroCaptionText(nextDose)}`)
            ),
            el(
              'div',
              { className: 'toolbar-group' },
              createChip(nextDose, true),
              nextDose && !isReadOnly && !nextDose.upcoming
                ? el(
                    'button',
                    {
                      type: 'button',
                      className: 'btn btn-primary btn-sm',
                      onClick: () => handleMarkTaken(nextDose.schedule),
                    },
                    t(lang, 'btnTakeDose')
                  )
                : null
            )
          )
        );
      }

      // 3. Collapsible White Rounded Cards (24px radius) below the Hero Pebble
      // Card A: Today's doses
      const dosesBody = el('div', { className: 'row-list' });
      if (dayDoses.length === 0) {
        dosesBody.appendChild(
          el('div', { className: 'atoms-section-empty' }, el('p', {}, t(lang, 'dashNoDosesToday')))
        );
      } else {
        const slotOrder = ['morning', 'midday', 'evening', 'night'];
        for (const slot of slotOrder) {
          const items = dayDoses.filter((d) => d.schedule.timeOfDay === slot);
          for (const item of items) {
            const sch = item.schedule;
            const status = item.log?.status || null;
            const doTake = () => handleMarkTaken(sch);
            const doSkip = async () => {
              await SOMOY_API.logDose(activeMember.id, sch.id, selectedDate, 'skipped');
              showToast(`${sch.medicineName}: ${t(lang, 'doseSkipped')}`);
              load({ animateChipPop: true });
            };

            const statusTag =
              status === 'taken'
                ? el('span', { className: 'state-tag state-confirmed' }, t(lang, 'doseTaken'))
                : status === 'skipped'
                  ? el('span', { className: 'state-tag state-alert' }, t(lang, 'doseSkipped'))
                  : null;

            dosesBody.appendChild(
              el(
                'div',
                {
                  className: `dose-row ${status === 'taken' ? 'is-taken' : ''} ${isReadOnly ? 'is-readonly' : ''}`,
                },
                createDosePebbleButton({
                  status,
                  medicineName: sch.medicineName,
                  time: sch.time,
                  disabled: isReadOnly || item.upcoming || Boolean(status),
                  lang,
                  onTake: doTake,
                }),
                el('span', { className: 'dose-time' }, sch.time),
                el(
                  'div',
                  { className: 'dose-main' },
                  el('div', { className: 'dose-name' }, `${sch.medicineName}${sch.strength ? ' ' + sch.strength : ''}`),
                  el(
                    'div',
                    { className: 'meta-line' },
                    [getTimeOfDayLabel(lang, slot), sch.dose, sch.mealInstructions].filter(Boolean).join(' · ')
                  )
                ),
                el(
                  'div',
                  { className: 'dose-actions' },
                  statusTag,
                  !isReadOnly && !item.upcoming && !status
                    ? el(
                        'button',
                        {
                          type: 'button',
                          className: 'btn btn-ghost btn-sm',
                          'aria-label': `${t(lang, 'btnSkipDose')} ${sch.medicineName} ${sch.time}`,
                          onClick: doSkip,
                        },
                        t(lang, 'btnSkipDose')
                      )
                    : null
                )
              )
            );
          }
        }
      }

      const dosesCard = createCollapsibleCard({
        key: 'doses',
        iconName: 'medicines',
        title:
          selectedDate === data.today
            ? t(lang, 'dashTodayDoses')
            : `${t(lang, 'navMedicines')} · ${formatDateLocalized(selectedDate, lang)}`,
        count: `${takenCount}/${dayDoses.length}`,
        body: dosesBody,
        cardIndex: 0,
        animateEnter: shouldEnter,
        footerLink: el(
          'div',
          { className: 'atoms-section-footer' },
          el('a', { className: 'atoms-inline-link', href: routeHref('/medicines') }, t(lang, 'dashViewAllMeds')),
          !isReadOnly
            ? el(
                'button',
                {
                  type: 'button',
                  className: 'atoms-inline-link',
                  onClick: () => navigate('/prescriptions/upload'),
                },
                `+ ${t(lang, 'actionAddPrescription')}`
              )
            : null
        ),
      });

      // Card B: Records awaiting review
      const reviewBody = el('div', { className: 'row-list' });
      if (data.awaitingReview.length === 0) {
        reviewBody.appendChild(
          el('div', { className: 'atoms-section-empty' }, el('p', {}, t(lang, 'dashNoPendingReview')))
        );
      } else {
        for (const doc of data.awaitingReview) {
          const target =
            doc.type === 'report' ? `/reports/${doc.id}/review` : `/prescriptions/${doc.id}/review`;
          reviewBody.appendChild(
            el(
              'div',
              { className: 'list-row' },
              el(
                'div',
                { className: 'list-row-main' },
                el(
                  'span',
                  { className: 'list-row-title' },
                  doc.title || t(lang, doc.type === 'report' ? 'typeReport' : 'typePrescription')
                ),
                el(
                  'div',
                  { className: 'meta-line' },
                  el('span', {}, t(lang, doc.type === 'report' ? 'typeReport' : 'typePrescription')),
                  el('span', { className: 'meta-sep' }, '·'),
                  el('span', { className: 'mono' }, formatDateLocalized(doc.documentDate, lang))
                )
              ),
              el(
                'div',
                { className: 'list-row-actions' },
                createStatusTag(lang, doc.status),
                el('a', { className: 'btn btn-secondary btn-sm', href: routeHref(target) }, t(lang, 'actionReview'))
              )
            )
          );
        }
      }

      const reviewCard = createCollapsibleCard({
        key: 'review',
        iconName: 'documents',
        title: t(lang, 'dashAwaitingReview'),
        count: data.awaitingReview.length,
        body: reviewBody,
        cardIndex: 1,
        animateEnter: shouldEnter,
      });

      // Card C: Refill alerts
      const refillBody = el('div', { className: 'row-list' });
      if (data.refillAlerts.length === 0) {
        refillBody.appendChild(
          el('div', { className: 'atoms-section-empty' }, el('p', {}, t(lang, 'dashNoRefillAlerts')))
        );
      } else {
        for (const sch of data.refillAlerts) {
          refillBody.appendChild(
            el(
              'div',
              { className: 'list-row' },
              el(
                'div',
                { className: 'list-row-main' },
                el('span', { className: 'list-row-title' }, `${sch.medicineName}${sch.strength ? ' ' + sch.strength : ''}`),
                el(
                  'span',
                  { className: 'meta-line' },
                  t(lang, 'medsStockLabel', { qty: sch.stockQuantity, threshold: sch.refillThreshold })
                )
              ),
              el('span', { className: 'state-tag state-warn' }, t(lang, 'medsRefillNeeded'))
            )
          );
        }
      }

      const refillCard = createCollapsibleCard({
        key: 'refill',
        iconName: 'alertCircle',
        title: t(lang, 'dashRefillAlerts'),
        count: data.refillAlerts.length,
        body: refillBody,
        cardIndex: 2,
        animateEnter: shouldEnter,
      });

      // Card D: Recent uploads
      const recentBody = el('div', { className: 'row-list' });
      if (data.recentUploads.length === 0) {
        recentBody.appendChild(
          el('div', { className: 'atoms-section-empty' }, el('p', {}, t(lang, 'docsEmptyTitle')))
        );
      } else {
        for (const doc of data.recentUploads) {
          const target =
            doc.status === 'draft'
              ? doc.type === 'report'
                ? `/reports/${doc.id}/review`
                : `/prescriptions/${doc.id}/review`
              : doc.type === 'report'
                ? `/reports/${doc.id}`
                : `/prescriptions/${doc.id}`;
          recentBody.appendChild(
            el(
              'div',
              { className: 'list-row' },
              el(
                'div',
                { className: 'list-row-main' },
                el('a', { className: 'list-row-title', href: routeHref(target) }, doc.title || doc.id),
                el(
                  'div',
                  { className: 'meta-line' },
                  el('span', {}, t(lang, doc.type === 'report' ? 'typeReport' : 'typePrescription')),
                  el('span', { className: 'meta-sep' }, '·'),
                  el('span', { className: 'mono' }, formatDateLocalized(doc.documentDate, lang))
                )
              ),
              createStatusTag(lang, doc.status)
            )
          );
        }
      }

      const recentCard = createCollapsibleCard({
        key: 'recent',
        iconName: 'upload',
        title: t(lang, 'dashRecentUploads'),
        count: data.recentUploads.length,
        body: recentBody,
        cardIndex: 3,
        animateEnter: shouldEnter,
        footerLink: el(
          'div',
          { className: 'atoms-section-footer' },
          el('a', { className: 'atoms-inline-link', href: routeHref('/documents') }, t(lang, 'navDocuments')),
          el('a', { className: 'atoms-inline-link', href: routeHref('/assistant') }, t(lang, 'navAssistant'))
        ),
      });

      sectionsSlot.innerHTML = '';
      sectionsSlot.appendChild(
        el(
          'div',
          { className: 'atoms-sections-grid' },
          el('div', { className: 'stack-sm' }, dosesCard, refillCard),
          el('div', { className: 'stack-sm' }, reviewCard, recentCard)
        )
      );
    } catch (err) {
      if (loadId !== latestLoad) return;
      if (controlsMounted) {
        showToast(err.message, 'error');
        return;
      }
      container.innerHTML = '';
      container.appendChild(el('div', { className: 'notice notice-alert' }, el('p', {}, err.message)));
    }
  }

  load();
  return container;
}
