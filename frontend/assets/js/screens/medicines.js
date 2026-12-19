/**
 * Medicines & Reminders Screen
 * Grouped by morning, midday, evening, night; taken/skipped/undo/snooze;
 * date navigation (Asia/Dhaka); adherence history; pause/resume; stock & refill threshold;
 * manual schedule form; reminders and Google Calendar.
 */

import { el, formatDateLocalized, getDhakaToday, shiftIsoDate } from '../lib/utils.js';
import { getTimeOfDayLabel, t } from '../i18n/index.js';
import { routeHref } from '../router.js';
import {
  closeModal,
  createCompactViewToggle,
  createDosePebbleButton,
  createWeekStrip,
  icon,
  openConfirmDialog,
  openModal,
  renderLoadingState,
  showToast,
} from '../components/ui.js';
import { SOMOY_API } from '../api/index.js';
import { formatSnoozeTime } from '../api/medicines.js';
import { createMedicineDeck } from './medicine-deck.js';

const slots = ['morning', 'midday', 'evening', 'night'];
const flattenDoses = data => slots.flatMap(slot => (data.groups[slot] || []).map(item => ({ ...item, slot })));

export function openManualScheduleModal({ lang, activeMember }, onSaved) {
  if (activeMember?.role !== 'owner') return;
  const nameIn = el('input', { id: 'man-name', className: 'input', type: 'text', required: true });
  const strIn = el('input', { id: 'man-str', className: 'input mono', type: 'text', placeholder: 'e.g. 500 mg' });
  const doseIn = el('input', { id: 'man-dose', className: 'input', type: 'text', required: true });
  const timeIn = el('input', { id: 'man-time', className: 'input mono', type: 'time', required: true });
  const mealIn = el('input', { id: 'man-meal', className: 'input', type: 'text', placeholder: lang === 'bn' ? 'খাবারের পর' : 'After meal' });
  const startIn = el('input', { id: 'man-start', className: 'input', type: 'date', value: getDhakaToday() });
  const durIn = el('input', { id: 'man-dur', className: 'input mono', type: 'number', min: '1', placeholder: lang === 'bn' ? 'চলমান হলে খালি' : 'Blank if ongoing' });
  const stockIn = el('input', { id: 'man-stock', className: 'input mono', type: 'number', min: '0' });
  const threshIn = el('input', { id: 'man-thresh', className: 'input mono', type: 'number', min: '0', value: '7' });
  const errEl = el('span', { className: 'field-error', role: 'alert' });
  let busy = false;

  const saveBtn = el(
    'button',
    {
      type: 'button',
      className: 'btn btn-primary',
      onClick: async () => {
        if (busy) return;
        errEl.textContent = '';
        if (!nameIn.value.trim() || !doseIn.value.trim() || !timeIn.value) {
          errEl.textContent = t(lang, 'valRequired');
          return;
        }
        busy = true;
        saveBtn.disabled = true;
        try {
          await SOMOY_API.createManualSchedule(activeMember.id, {
            medicineName: nameIn.value,
            strength: strIn.value,
            dose: doseIn.value,
            time: timeIn.value,
            mealInstructions: mealIn.value,
            startDate: startIn.value,
            durationDays: durIn.value,
            stockQuantity: stockIn.value,
            refillThreshold: threshIn.value,
          });
          closeModal();
          showToast(t(lang, 'rxProposalActivatedToast', { count: 1 }));
          onSaved();
        } catch (err) {
          errEl.textContent = err.message;
        } finally {
          busy = false;
          saveBtn.disabled = false;
        }
      },
    },
    t(lang, 'actionConfirm')
  );

  openModal({
    title: t(lang, 'medsAddManual'),
    content: el(
      'div',
      { className: 'form-stack' },
      el(
        'div',
        { className: 'form-grid' },
        el('div', { className: 'field' }, el('label', { className: 'field-label', for: 'man-name' }, t(lang, 'rxFieldName')), nameIn),
        el('div', { className: 'field' }, el('label', { className: 'field-label', for: 'man-str' }, t(lang, 'rxFieldStrength')), strIn)
      ),
      el(
        'div',
        { className: 'form-grid' },
        el('div', { className: 'field' }, el('label', { className: 'field-label', for: 'man-dose' }, t(lang, 'rxFieldDose')), doseIn),
        el('div', { className: 'field' }, el('label', { className: 'field-label', for: 'man-time' }, t(lang, 'rxProposalTimeLabel')), timeIn)
      ),
      el('div', { className: 'field' }, el('label', { className: 'field-label', for: 'man-meal' }, t(lang, 'rxFieldMeal')), mealIn),
      el(
        'div',
        { className: 'form-grid' },
        el('div', { className: 'field' }, el('label', { className: 'field-label', for: 'man-start' }, t(lang, 'rxProposalStartDate')), startIn),
        el('div', { className: 'field' }, el('label', { className: 'field-label', for: 'man-dur' }, t(lang, 'rxProposalDurationDays')), durIn)
      ),
      el(
        'div',
        { className: 'form-grid' },
        el('div', { className: 'field' }, el('label', { className: 'field-label', for: 'man-stock' }, t(lang, 'medsStockQtyLabel')), stockIn),
        el('div', { className: 'field' }, el('label', { className: 'field-label', for: 'man-thresh' }, t(lang, 'medsStockThresholdLabel')), threshIn)
      ),
      errEl
    ),
    footer: [
      el('button', { type: 'button', className: 'btn btn-secondary', onClick: closeModal }, t(lang, 'actionCancel')),
      saveBtn,
    ],
  });
}

export function renderMedicinesScreen(ctx) {
  const { lang, activeMember } = ctx;
  const isReadOnly = activeMember?.role !== 'owner';
  let selectedDate = getDhakaToday();
  let latestLoad = 0;
  let compactView = false;
  let reminderTimer;

  const root = el('div', { className: 'stack' }, renderLoadingState(lang));

  function openStockModal(sch) {
    const qtyIn = el('input', {
      id: 'st-qty',
      type: 'number',
      min: '0',
      className: 'input mono',
      value: String(sch.stockQuantity ?? ''),
    });
    const threshIn = el('input', {
      id: 'st-thresh',
      type: 'number',
      min: '0',
      className: 'input mono',
      value: String(sch.refillThreshold),
    });
    const errEl = el('span', { className: 'field-error', role: 'alert' });

    const saveBtn = el(
      'button',
      {
        type: 'button',
        className: 'btn btn-primary',
        onClick: async () => {
          errEl.textContent = '';
          try {
            await SOMOY_API.updateScheduleStock(activeMember.id, sch.id, {
              stockQuantity: qtyIn.value,
              refillThreshold: threshIn.value,
            });
            closeModal();
            showToast(t(lang, 'actionConfirm'));
            load();
          } catch (err) {
            errEl.textContent = err.message;
          }
        },
      },
      t(lang, 'actionConfirm')
    );

    openModal({
      title: `${t(lang, 'medsStockDialogTitle')} — ${sch.medicineName}`,
      content: el(
        'div',
        { className: 'form-stack' },
        el('div', { className: 'field' }, el('label', { className: 'field-label', for: 'st-qty' }, t(lang, 'medsStockQtyLabel')), qtyIn),
        el('div', { className: 'field' }, el('label', { className: 'field-label', for: 'st-thresh' }, t(lang, 'medsStockThresholdLabel')), threshIn),
        errEl
      ),
      footer: [
        el('button', { type: 'button', className: 'btn btn-secondary', onClick: closeModal }, t(lang, 'actionCancel')),
        saveBtn,
      ],
    });
  }

  async function load() {
    clearTimeout(reminderTimer);
    const loadId = ++latestLoad;
    const date = selectedDate;
    const isToday = date === getDhakaToday();
    let data;
    try {
      data = await SOMOY_API.getMedicinesView(activeMember.id, date);
    } catch (error) {
      if (loadId !== latestLoad) return;
      root.replaceChildren(el('p', { className: 'notice notice-alert', role: 'alert' }, error.message));
      return;
    }
    if (loadId !== latestLoad) return;
    root.innerHTML = '';

    // Header
    root.appendChild(
      el(
        'div',
        { className: 'page-header' },
        el(
          'div',
          { className: 'page-header-copy' },
          el('h1', { className: 'page-title' }, t(lang, 'medsTitle')),
          el('p', { className: 'page-subtitle' }, t(lang, 'medsSubtitle', { member: data.member.name }))
        ),
        !isReadOnly && el(
          'div',
          { className: 'page-actions care-actions' },
          el('a', { className: 'btn btn-primary', href: routeHref('/prescriptions/upload') },
            icon('upload', 'icon-sm'), t(lang, 'actionAddPrescription')),
          el(
            'button',
            {
              type: 'button',
              className: 'btn btn-secondary',
              onClick: () => openManualScheduleModal(ctx, load),
            },
            icon('plus', 'icon-sm'),
            t(lang, 'medsAddManual')
          )
        )
      )
    );

    function selectDay(iso) {
      selectedDate = iso;
      load();
    }

    const dayArrow = (delta, key, symbol) => el('button', {
      type: 'button', className: 'btn btn-secondary btn-sm',
      title: t(lang, key), 'aria-label': t(lang, key),
      onClick: () => selectDay(shiftIsoDate(date, delta)),
    }, icon(symbol, 'icon-sm'));

    const dateControls = el('div', { className: 'medicine-date' },
      dayArrow(-1, 'medsPrevDay', 'chevronLeft'),
      el('time', { datetime: date }, formatDateLocalized(date, lang)),
      dayArrow(1, 'medsNextDay', 'chevronRight'),
      !isToday && el('button', {
        type: 'button', className: 'btn btn-secondary btn-sm', onClick: () => selectDay(getDhakaToday()),
      }, t(lang, 'medsToday')));
    root.appendChild(
      el(
        'div',
        { className: 'week-strip-wrap' },
        createWeekStrip({
          selectedDate,
          todayDate: getDhakaToday(),
          lang,
          onSelectDate: selectDay,
        }),
        createCompactViewToggle({
          compact: compactView,
          lang,
          leftMeta: dateControls,
          onToggle: (next) => {
            compactView = next;
            load();
          },
        })
      )
    );

    const groupsWrap = el('section', { className: 'stack-sm' });
    const items = flattenDoses(data);
    const details = el('div', { className: 'dashboard-columns' });
    let deck;
    let lastReminderCheck = Date.now();
    let detailsRequest = 0;

    function scheduleReminder() {
      if (loadId !== latestLoad || isReadOnly || !isToday) return;
      clearTimeout(reminderTimer);
      const next = Math.min(...items
        .filter(item => !item.log && Date.parse(item.snoozedUntil) > lastReminderCheck)
        .map(item => Date.parse(item.snoozedUntil)));
      if (!Number.isFinite(next)) return;
      reminderTimer = setTimeout(async () => {
        if (loadId !== latestLoad || !root.isConnected) return;
        let updated;
        try {
          updated = await SOMOY_API.getMedicinesView(activeMember.id, date, { includeHistory: false, fresh: true });
        } catch {
          if (loadId === latestLoad && root.isConnected) reminderTimer = setTimeout(scheduleReminder, 30000);
          return;
        }
        if (loadId !== latestLoad || !root.isConnected) return;
        const checkedAt = Date.now();
        const refreshed = new Map(flattenDoses(updated).map(item => [item.schedule.id, item]));
        let changed = false;
        for (const item of items) {
          const until = Date.parse(item.snoozedUntil);
          if (item.log || !(until > lastReminderCheck && until <= checkedAt)) continue;
          const fresh = refreshed.get(item.schedule.id);
          if (!fresh) continue;
          if (!fresh.log && !fresh.upcoming && Date.parse(fresh.snoozedUntil) <= checkedAt) {
            showToast(t(lang, 'medsDoseReminder', { medicine: fresh.schedule.medicineName }));
          }
          Object.assign(item, fresh);
          deck?.refreshDose(fresh);
          changed = true;
        }
        lastReminderCheck = checkedAt;
        if (!deck && changed) load();
        else scheduleReminder();
      }, Math.max(100, next - Date.now()));
    }

    async function saveDose(item, action) {
      if (loadId !== latestLoad) throw new Error(t(lang, 'loadingText'));
      const sch = item.schedule;
      if (action === 'snooze') {
        const result = await SOMOY_API.snoozeDose(activeMember.id, sch.id, date);
        if (loadId === latestLoad && root.isConnected) {
          item.snoozedUntil = result.snoozedUntil;
          showToast(t(lang, 'doseSnoozed', { time: formatSnoozeTime(result.snoozedUntil, lang) }));
          scheduleReminder();
        }
        return result;
      }
      await SOMOY_API.logDose(activeMember.id, sch.id, date, action);
      if (loadId !== latestLoad || !root.isConnected) return;
      item.log = { status: action };
      showToast(`${sch.medicineName}: ${t(lang, action === 'taken' ? 'doseTaken' : 'doseSkipped')}`);
      scheduleReminder();
      if (deck) {
        const requestId = ++detailsRequest;
        SOMOY_API.getMedicinesView(activeMember.id, date).then(updated => {
          if (loadId === latestLoad && requestId === detailsRequest) renderScheduleDetails(updated, details);
        }).catch(() => {});
      }
    }

    if (!compactView && items.length) {
      deck = createMedicineDeck({ items, lang, readOnly: isReadOnly, isToday, saveDose });
      groupsWrap.appendChild(deck.element);
    } else if (compactView) {
      for (const slot of slots) {
        const items = data.groups[slot] || [];
        if (items.length === 0) continue;

        const groupEl = el(
          'div',
          { className: 'time-group' },
          el(
            'div',
            { className: 'time-group-head' },
            el('h2', { className: 'time-group-title' }, getTimeOfDayLabel(lang, slot)),
            el('span', { className: 'meta-line mono' }, String(items.length))
          )
      );

      for (const item of items) {
        const sch = item.schedule;
        const status = item.log?.status || null;
        const statusTag =
          status === 'taken'
            ? el('span', { className: 'state-tag state-confirmed' }, t(lang, 'doseTaken'))
            : status === 'skipped' || status === 'missed'
              ? el('span', { className: 'state-tag state-alert' }, t(lang, status === 'missed' ? 'doseMissed' : 'doseSkipped'))
              : Date.parse(item.snoozedUntil) > Date.now()
                ? el('span', { className: 'state-tag state-warn' }, t(lang, 'doseSnoozed', { time: formatSnoozeTime(item.snoozedUntil, lang) }))
                : el('span', { className: 'state-tag state-neutral' }, t(lang, 'dosePending'));

        const save = async action => {
          try {
            await saveDose(item, action);
            if (loadId === latestLoad) load();
          } catch (error) {
            showToast(error.message, 'error');
          }
        };
        const doTake = () => save('taken');


        const actions = el('div', { className: 'dose-actions' }, statusTag);
        if (!isReadOnly && !item.upcoming) {
          if (!status) {
            actions.appendChild(
              el(
                'button',
                {
                  type: 'button',
                  className: 'btn btn-primary btn-sm',
                  'aria-label': `${t(lang, 'btnTakeDose')} ${sch.medicineName} ${sch.time}`,
                  onClick: doTake,
                },
                t(lang, 'btnTakeDose')
              )
            );
            actions.appendChild(
              el(
                'button',
                {
                  type: 'button',
                  className: 'btn btn-secondary btn-sm',
                  'aria-label': `${t(lang, 'btnSkipDose')} ${sch.medicineName} ${sch.time}`,
                  onClick: () => save('skipped'),
                },
                t(lang, 'btnSkipDose')
              )
            );
            if (isToday) actions.appendChild(el('button', {
              type: 'button',
              className: 'btn btn-secondary btn-sm',
              'aria-label': `${t(lang, 'btnSnoozeDose')} · ${sch.medicineName} ${sch.time}`,
              onClick: () => save('snooze'),
            }, t(lang, 'btnSnoozeDose')));
          }
        }

        groupEl.appendChild(
          el(
            'div',
            { className: `dose-row ${status === 'taken' ? 'is-taken' : ''}` },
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
                el('span', {}, sch.dose),
                sch.mealInstructions ? el('span', { className: 'meta-sep' }, '·') : null,
                sch.mealInstructions ? el('span', {}, sch.mealInstructions) : null
              )
            ),
            actions
          )
        );
      }

        groupsWrap.appendChild(groupEl);
      }
    }

    if (items.length === 0) {
      groupsWrap.appendChild(
        el(
          'div',
          { className: 'empty-state' },
          el('h2', {}, t(lang, 'medsNoDoses'))
        )
      );
    }
    root.appendChild(groupsWrap);

    renderScheduleDetails(data, details);
    root.appendChild(details);
    scheduleReminder();
    root.appendChild(renderReminderSettings(data.settings));
  }

  function renderScheduleDetails(data, details) {
    // All Schedules (Pause/Resume + Stock & Refill Threshold)
    const allSchedulesSheet = el(
      'section',
      { className: 'sheet sheet-flush' },
      el(
        'div',
        { className: 'time-group-head' },
        el('h2', { className: 'time-group-title' }, t(lang, 'medsActiveSchedules')),
        el('span', { className: 'meta-line mono' }, String(data.schedules.length))
      )
    );
    if (data.schedules.length === 0) {
      allSchedulesSheet.appendChild(
        el('div', { style: 'padding: 1rem 1.25rem;' }, el('p', {}, t(lang, 'medsNoSchedules')))
      );
    } else {
      for (const sch of data.schedules) {
        const lowStock = !sch.paused && sch.stockQuantity != null && Number(sch.stockQuantity) <= Number(sch.refillThreshold);
        allSchedulesSheet.appendChild(
          el(
            'div',
            { className: 'list-row' },
            el(
              'div',
              { className: 'list-row-main' },
              el(
                'div',
                { className: 'toolbar-group' },
                el('strong', {}, `${sch.medicineName}${sch.strength ? ' ' + sch.strength : ''}`),
                el('span', { className: 'mono', style: 'font-size: 0.85rem; color: var(--accent); font-weight: 600;' }, sch.time),
                sch.paused ? el('span', { className: 'state-tag state-neutral' }, t(lang, 'dosePaused')) : null,
                lowStock ? el('span', { className: 'state-tag state-warn' }, t(lang, 'medsRefillNeeded')) : null
              ),
              el(
                'div',
                { className: 'meta-line' },
                el('span', {}, t(lang, 'medsStockLabel', { qty: sch.stockQuantity ?? '—', threshold: sch.refillThreshold ?? '—' }))
              )
            ),
            el(
              'div',
              { className: 'list-row-actions' },
              el(
                'button',
                {
                  type: 'button',
                  className: 'btn btn-secondary btn-sm',
                  disabled: isReadOnly,
                  onClick: () => openStockModal(sch),
                },
                t(lang, 'btnStockEdit')
              ),
              el(
                'button',
                {
                  type: 'button',
                  className: 'btn btn-secondary btn-sm',
                  disabled: isReadOnly || sch.paused,
                  onClick: async () => {
                    openConfirmDialog({
                      title: t(lang, 'liveStop'), body: t(lang, 'liveStopBody'),
                      confirmLabel: t(lang, 'liveStop'), cancelLabel: t(lang, 'actionCancel'), danger: true,
                      onConfirm: async () => {
                        await SOMOY_API.stopSchedule(activeMember.id, sch.id);
                        load();
                      },
                    });
                  },
                },
                t(lang, 'liveStop')
              )
            )
          )
        );
      }
    }

    // 7-day Adherence History
    const histBody = el('tbody', {});
    for (const day of data.history) {
      histBody.appendChild(
        el(
          'tr',
          {},
          el('td', { className: 'mono' }, `${formatDateLocalized(day.date, lang)} (${day.date})`),
          el('td', { className: 'col-num' }, String(day.taken)),
          el('td', { className: 'col-num' }, String(day.skipped)),
          el('td', { className: 'col-num' }, String(day.missed ?? 0)),
          el('td', { className: 'col-num' }, String(day.totalActive))
        )
      );
    }

    const adherenceSheet = el(
      'section',
      { className: 'sheet sheet-flush' },
      el('div', { className: 'time-group-head' }, el('h2', { className: 'time-group-title' }, t(lang, 'medsAdherenceTitle'))),
      el(
        'div',
        { className: 'table-wrap' },
        el(
          'table',
          { className: 'data-table' },
          el(
            'thead',
            {},
            el(
              'tr',
              {},
              el('th', {}, t(lang, 'timelineTableDate')),
              el('th', { className: 'col-num' }, t(lang, 'doseTaken')),
              el('th', { className: 'col-num' }, t(lang, 'doseSkipped')),
              el('th', { className: 'col-num' }, t(lang, 'doseMissed')),
              el('th', { className: 'col-num' }, t(lang, 'dashKpiDoses'))
            )
          ),
          histBody
        )
      )
    );

    details.replaceChildren(allSchedulesSheet, adherenceSheet);
  }

  function renderReminderSettings(settings) {
    const reminderToggle = el('input', {
      id: 'reminders-toggle',
      type: 'checkbox',
      checked: Boolean(settings.remindersEnabled),
      disabled: isReadOnly,
      onChange: async (e) => {
        const toggle = e.currentTarget;
        toggle.disabled = true;
        try {
          await SOMOY_API.updateReminderSettings(activeMember.id, { remindersEnabled: toggle.checked });
          showToast(t(lang, 'liveReminderSaved'));
        } catch (error) {
          toggle.checked = !toggle.checked;
          showToast(error.message, 'error');
        } finally {
          toggle.disabled = false;
          load();
        }
      },
    });

    const mealFields = [['breakfast', 'mealBreakfast'], ['lunch', 'mealLunch'], ['snack', 'mealSnack'], ['dinner', 'mealDinner']];
    const mealInputs = Object.fromEntries(mealFields.map(([key]) => [key, el('input', {
      id: `meal-${key}`, className: 'input mono', type: 'time', required: true, value: settings.routine?.[key] || '',
    })]));
    const mealForm = isReadOnly || !settings.routine ? null : el(
      'form',
      {
        id: 'meal-times-form',
        className: 'stack-sm',
        onSubmit: async (e) => {
          e.preventDefault();
          try {
            await SOMOY_API.updateMealTimes(activeMember.id, Object.fromEntries(
              mealFields.map(([key]) => [key, mealInputs[key].value])
            ));
            showToast(t(lang, 'mealTimesSaved'));
            load();
          } catch (error) {
            showToast(error.message, 'error');
          }
        },
      },
      el('h3', { className: 'section-title' }, t(lang, 'mealTimesTitle')),
      el(
        'div',
        { className: 'form-grid' },
        ...mealFields.map(([key, label]) => el(
          'div',
          { className: 'field' },
          el('label', { className: 'field-label', for: `meal-${key}` }, t(lang, label)),
          mealInputs[key]
        ))
      ),
      el('p', { className: 'field-help' }, t(lang, 'mealTimesHelp')),
      el('button', { type: 'submit', className: 'btn btn-secondary btn-sm' }, t(lang, 'mealTimesSave'))
    );

    if (window.somoyAndroid) {
      return el('section', { className: 'sheet stack' },
        el('h2', { className: 'section-title' }, lang === 'bn' ? 'এই ফোনে রিমাইন্ডার' : 'Reminders on this phone'),
        el('label', { className: 'checkbox-row' }, reminderToggle, el('span', {}, t(lang, 'reminderToggle'))),
        settings.remindersEnabled && !window.somoyAndroid.exact() &&
          el('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: window.somoyAndroid.settings },
            lang === 'bn' ? 'সঠিক সময়ে রিমাইন্ডারের অনুমতি দিন' : 'Allow exact reminder times'),
        // Android 14+ asks before an app may show a full-screen alarm over the lock screen.
        settings.remindersEnabled && window.somoyAndroid.fullScreen && !window.somoyAndroid.fullScreen() &&
          el('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: window.somoyAndroid.fullScreenSettings },
            lang === 'bn' ? 'লক স্ক্রিনে পূর্ণ পর্দার অ্যালার্মের অনুমতি দিন' : 'Allow full-screen alarms on the lock screen'),
        mealForm);
    }

    const syncSheet = el(
      'section',
      { className: 'sheet stack' },
      el(
        'div',
        { className: 'section-header', style: 'margin-bottom: 0;' },
        el('h2', { className: 'section-title' }, t(lang, 'liveReminderTitle')),
        el(
          'span',
          { className: `state-tag ${settings.calendarConnected ? 'state-confirmed' : 'state-neutral'}` },
          t(lang, settings.calendarConnected ? 'calendarStatusConnected' : 'calendarStatusDisconnected')
        )
      ),
      el('label', { className: 'checkbox-row' }, reminderToggle, el('span', {}, t(lang, 'reminderToggle'))),
      el('p', { className: 'field-help' }, lang === 'bn'
        ? 'এই ব্রাউজারে সাইন ইন থাকা পর্যন্ত রিমাইন্ডার পাবেন। বন্ধ করলে এই সদস্যের সব ব্রাউজারে রিমাইন্ডার বন্ধ হবে।'
        : 'Reminders on this browser require an active session. Turning them off stops web reminders for this profile on all devices.'),
      ctx.session.account?.expiresAt && settings.remindersEnabled && el('p', { className: 'field-help' },
        (lang === 'bn' ? 'সেশন শেষ হবে ' : 'Session ends ') +
        new Date(ctx.session.account.expiresAt).toLocaleString(lang === 'bn' ? 'bn-BD' : 'en-GB') +
        (lang === 'bn' ? '। এরপর আবার সাইন ইন করে রিমাইন্ডার চালু করুন।' : '. Sign in and enable reminders again after that.')),
      mealForm,
      settings.calendarConnected && settings.calendarLastSyncedAt
        ? el('p', { className: 'meta-line mono' }, t(lang, 'calendarLastSynced', { time: settings.calendarLastSyncedAt }))
        : null,
      el(
        'div',
        { className: 'toolbar-group', hidden: !settings.calendarAvailable },
        !settings.calendarConnected
          ? el(
              'button',
              {
                type: 'button',
                className: 'btn btn-primary btn-sm',
                disabled: isReadOnly,
                onClick: async () => {
                  await SOMOY_API.updateReminderSettings(activeMember.id, { calendarAction: 'connect' });
                  load();
                },
              },
              t(lang, 'calendarConnect')
            )
          : [
              el(
                'button',
                {
                  type: 'button',
                  className: 'btn btn-secondary btn-sm',
                  disabled: isReadOnly,
                  onClick: async () => {
                    await SOMOY_API.updateReminderSettings(activeMember.id, { calendarAction: 'sync' });
                    showToast(t(lang, 'calendarSyncNow'));
                    load();
                  },
                },
                t(lang, 'calendarSyncNow')
              ),
              el(
                'button',
                {
                  type: 'button',
                  className: 'btn btn-danger btn-sm',
                  disabled: isReadOnly,
                  onClick: async () => {
                    await SOMOY_API.updateReminderSettings(activeMember.id, { calendarAction: 'disconnect' });
                    showToast(t(lang, 'calendarStatusDisconnected'));
                    load();
                  },
                },
                t(lang, 'calendarDisconnect')
              ),
            ]
      )
    );

    return syncSheet;
  }

  load();
  return root;
}
