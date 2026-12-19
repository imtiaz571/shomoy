/**
 * Health Timeline Screen
 * Strictly shows CONFIRMED reports & prescriptions chronologically,
 * plus a native Canvas trend chart and accessible data table for confirmed numeric readings
 * in the same measurement and same unit.
 */

import { el, formatDateLocalized } from '../lib/utils.js';
import { getRangeFlagLabel, t } from '../i18n/index.js';
import { routeHref } from '../router.js';
import { createStatusTag, icon, renderLoadingState } from '../components/ui.js';
import { mountTrendChart } from '../components/chart.js';
import { SOMOY_API } from '../api/index.js';

const IS_FIREFOX = typeof CSS !== 'undefined' && typeof CSS.supports === 'function' && CSS.supports('-moz-appearance', 'none');

function isReducedMotion() {
  return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
}

export function renderTimelineScreen(ctx) {
  const { lang, activeMember } = ctx;
  const filters = { type: 'all', dateFrom: '', dateTo: '' };
  let selectedMetricKey = null;
  let cleanupChart = null;
  let cleanupSegmented = null;
  let activeListAnim = null;
  let activeClearAnim = null;
  let destroyed = false;

  const root = el('div', { className: 'stack' }, renderLoadingState(lang));

  async function load() {
    let data;
    try {
      data = await SOMOY_API.getTimeline(activeMember.id);
    } catch (error) {
      if (!destroyed) {
        root.replaceChildren(el('p', { className: 'notice notice-alert', role: 'alert' }, error.message));
      }
      return;
    }
    if (destroyed) return;
    root.innerHTML = '';

    // Page header
    root.appendChild(
      el(
        'div',
        { className: 'page-header' },
        el(
          'div',
          { className: 'page-header-copy' },
          el('h1', { className: 'page-title' }, t(lang, 'timelineTitle')),
          el('p', { className: 'page-subtitle' }, t(lang, 'timelineSubtitle', { member: data.member.name }))
        ),
        activeMember.role === 'owner' && el('a', {
          className: 'btn btn-primary', href: routeHref('/reports/upload'),
        }, icon('upload', 'icon-sm'), t(lang, 'actionAddReport'))
      )
    );

    // Trend Chart Panel
    const chartPanel = el('section', { className: 'chart-panel' });

    function renderChartPanel() {
      if (cleanupChart) {
        cleanupChart();
        cleanupChart = null;
      }
      chartPanel.innerHTML = '';
      chartPanel.appendChild(el('h2', { className: 'section-title' }, t(lang, 'timelineChartTitle')));

      if (data.metricSeries.length === 0) {
        chartPanel.appendChild(
          el('div', { className: 'notice notice-info' }, el('p', {}, t(lang, 'timelineChartEmpty')))
        );
        return;
      }

      if (!selectedMetricKey || !data.metricSeries.some((s) => s.key === selectedMetricKey)) {
        selectedMetricKey = data.metricSeries[0].key;
      }
      const activeSeries = data.metricSeries.find((s) => s.key === selectedMetricKey) || data.metricSeries[0];

      const metricSelect = el('select', {
        id: 'timeline-metric-select',
        className: 'select',
        style: 'max-width: 360px;',
        onChange: (e) => {
          selectedMetricKey = /** @type {HTMLSelectElement} */ (e.target).value;
          renderChartPanel();
        },
      });
      for (const s of data.metricSeries) {
        const label = `${s.testName}${s.unit ? ` (${s.unit})` : ''} — ${s.points.length}`;
        const opt = el('option', { value: s.key }, label);
        if (s.key === activeSeries.key) opt.selected = true;
        metricSelect.appendChild(opt);
      }

      chartPanel.appendChild(
        el(
          'div',
          { className: 'field' },
          el('label', { className: 'field-label', for: 'timeline-metric-select' }, t(lang, 'timelineMetricLabel')),
          metricSelect
        )
      );

      if (activeSeries.points.length === 1) {
        chartPanel.appendChild(
          el('div', { className: 'notice notice-info' }, el('p', {}, t(lang, 'timelineSingleReading')))
        );
      }

      const canvasWrap = el('div', { className: 'chart-canvas-wrap' });
      chartPanel.appendChild(canvasWrap);

      // Accessible data table mirroring every plotted point with links to source records
      const tbody = el('tbody', {});
      for (const pt of activeSeries.points) {
        const flagCls =
          pt.rangeFlag === 'high' || pt.rangeFlag === 'low'
            ? 'state-alert'
            : pt.rangeFlag === 'within'
              ? 'state-confirmed'
              : 'state-neutral';
        tbody.appendChild(
          el(
            'tr',
            {},
            el('td', { className: 'mono' }, `${formatDateLocalized(pt.date, lang)} (${pt.date})`),
            el('td', { className: 'col-num' }, pt.rawResult),
            el('td', { className: 'mono' }, pt.unit || '—'),
            el('td', { className: 'mono' }, pt.referenceRange || '—'),
            el('td', {}, el('span', { className: `state-tag ${flagCls}` }, getRangeFlagLabel(lang, pt.rangeFlag))),
            el(
              'td',
              {},
              el('a', { href: routeHref(`/reports/${pt.docId}`) }, pt.docTitle)
            )
          )
        );
      }

      chartPanel.appendChild(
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
                el('th', { className: 'col-num' }, t(lang, 'timelineTableValue')),
                el('th', {}, t(lang, 'timelineTableUnit')),
                el('th', {}, t(lang, 'timelineTableRange')),
                el('th', {}, t(lang, 'reportColStatus')),
                el('th', {}, t(lang, 'timelineTableSource'))
              )
            ),
            tbody
          )
        )
      );

      // Mount canvas after attaching to DOM frame
      window.requestAnimationFrame(() => {
        if (!destroyed && canvasWrap.isConnected) {
          cleanupChart = mountTrendChart({
            container: canvasWrap,
            series: activeSeries,
            lang,
          });
        }
      });
    }

    renderChartPanel();
    root.appendChild(chartPanel);

    // Chronological Confirmed Records + Tactile Filter Controls
    const typeOptions = [
      { value: 'all', label: t(lang, 'docsFilterAll') },
      { value: 'report', label: t(lang, 'docsFilterReport') },
      { value: 'prescription', label: t(lang, 'docsFilterPrescription') },
    ];

    const slidingPill = el('span', { className: 'chrono-segmented-pill', 'aria-hidden': 'true' });
    /** @type {Map<string, HTMLButtonElement>} */
    const typeBtnMap = new Map();

    function positionTypePill(typeVal, instant = false) {
      const activeBtn = typeBtnMap.get(typeVal);
      if (!activeBtn) return;
      const w = activeBtn.offsetWidth;
      const x = activeBtn.offsetLeft;
      if (w <= 0) return;

      if (instant || isReducedMotion()) {
        const prevTransition = slidingPill.style.transition;
        slidingPill.style.transition = 'none';
        slidingPill.style.width = `${w}px`;
        slidingPill.style.transform = `translate3d(${x}px, 0, 0)`;
        slidingPill.classList.add('is-ready');
        void slidingPill.offsetWidth;
        slidingPill.style.transition = prevTransition;
      } else {
        slidingPill.style.width = `${w}px`;
        slidingPill.style.transform = `translate3d(${x}px, 0, 0)`;
        slidingPill.classList.add('is-ready');
      }
    }

    const typeSegmented = el(
      'div',
      {
        className: 'chrono-segmented',
        role: 'group',
        'aria-label': t(lang, 'docsFilterAll'),
      },
      slidingPill
    );

    typeOptions.forEach((opt, idx) => {
      const btn = /** @type {HTMLButtonElement} */ (
        el(
          'button',
          {
            type: 'button',
            className: `chrono-segmented-btn ${filters.type === opt.value ? 'is-active' : ''}`,
            'aria-pressed': filters.type === opt.value ? 'true' : 'false',
            onClick: () => {
              if (filters.type === opt.value) return;
              filters.type = opt.value;
              applyFilters({ animate: true });
            },
            onKeyDown: (e) => {
              if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
              e.preventDefault();
              const dir = e.key === 'ArrowRight' ? 1 : -1;
              const nextOpt = typeOptions[(idx + dir + typeOptions.length) % typeOptions.length];
              const nextBtn = typeBtnMap.get(nextOpt.value);
              nextBtn?.focus();
              if (filters.type !== nextOpt.value) {
                filters.type = nextOpt.value;
                applyFilters({ animate: true });
              }
            },
          },
          opt.label
        )
      );
      typeBtnMap.set(opt.value, btn);
      typeSegmented.appendChild(btn);
    });

    function createDateFilterPill({ labelKey, getValue, setValue, getMin, getMax }) {
      const baseLabel = t(lang, labelKey);
      const valueEl = el('span', { className: 'chrono-date-value tabular' });
      const chevronEl = el('span', { className: 'chrono-date-chevron', 'aria-hidden': 'true' }, icon('chevronDown', 'icon-sm'));
      const clearDateBtn = el(
        'button',
        {
          type: 'button',
          className: 'chrono-date-clear',
          'aria-label': t(lang, 'timelineClearDate', { label: baseLabel }),
          hidden: true,
          onClick: (e) => {
            e.preventDefault();
            e.stopPropagation();
            if (!getValue()) return;
            setValue('');
            applyFilters({ animate: true });
          },
        },
        icon('close', 'icon-sm')
      );

      const nativeInput = /** @type {HTMLInputElement} */ (
        el('input', {
          type: 'date',
          className: 'chrono-date-native',
          value: getValue(),
          'aria-label': baseLabel,
          onClick: (e) => {
            if (IS_FIREFOX) {
              try {
                /** @type {HTMLInputElement} */ (e.currentTarget).showPicker?.();
              } catch {
                // ignore if unsupported or already open
              }
            }
          },
          onKeyDown: (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              try {
                /** @type {HTMLInputElement} */ (e.currentTarget).showPicker?.();
              } catch {
                // fall back to default keyboard editing
              }
            }
          },
          onChange: (e) => {
            const nextVal = /** @type {HTMLInputElement} */ (e.target).value;
            if (nextVal === getValue()) return;
            if ((getMin() && nextVal && nextVal < getMin()) || (getMax() && nextVal > getMax())) {
              e.target.reportValidity();
              e.target.value = getValue();
              return;
            }
            setValue(nextVal);
            applyFilters({ animate: true });
          },
        })
      );

      const pill = el(
        'div',
        { className: 'chrono-date-pill' },
        nativeInput,
        el('span', { className: 'chrono-date-icon', 'aria-hidden': 'true' }, icon('calendar', 'icon-sm')),
        el(
          'span',
          { className: 'chrono-date-copy', 'aria-hidden': 'true' },
          el('span', { className: 'chrono-date-label' }, baseLabel),
          valueEl
        ),
        chevronEl,
        clearDateBtn
      );

      let prevVal = '';

      function sync(animate = false) {
        const val = getValue();
        const filled = Boolean(val);
        const wasFilled = Boolean(prevVal);
        const formatted = filled ? formatDateLocalized(val, lang) : '';

        nativeInput.value = val;
        nativeInput.min = getMin() || '';
        nativeInput.max = getMax() || '';
        nativeInput.setAttribute('aria-label', filled ? `${baseLabel}: ${formatted}` : baseLabel);

        pill.classList.toggle('is-filled', filled);
        valueEl.textContent = formatted;
        valueEl.hidden = !filled;
        chevronEl.hidden = filled;
        clearDateBtn.hidden = !filled;

        if (animate && filled && val !== prevVal && !isReducedMotion()) {
          if (typeof valueEl.animate === 'function') {
            valueEl.animate(
              [
                { opacity: 0, transform: 'translateY(3px)' },
                { opacity: 1, transform: 'translateY(0)' },
              ],
              { duration: 180, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' }
            );
          }
          if (!wasFilled && typeof clearDateBtn.animate === 'function') {
            clearDateBtn.animate(
              [
                { opacity: 0, transform: 'scale(0.88)' },
                { opacity: 1, transform: 'scale(1)' },
              ],
              { duration: 160, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' }
            );
          }
        }
        prevVal = val;
      }

      sync(false);
      return { node: pill, sync };
    }

    const fromDatePill = createDateFilterPill({
      labelKey: 'timelineDateFrom',
      getValue: () => filters.dateFrom,
      setValue: (v) => {
        filters.dateFrom = v;
      },
      getMin: () => '',
      getMax: () => filters.dateTo,
    });

    const toDatePill = createDateFilterPill({
      labelKey: 'timelineDateTo',
      getValue: () => filters.dateTo,
      setValue: (v) => {
        filters.dateTo = v;
      },
      getMin: () => filters.dateFrom,
      getMax: () => '',
    });

    let clearVisible = false;
    const clearBtn = el(
      'button',
      {
        type: 'button',
        className: 'chrono-clear-btn',
        hidden: true,
        onClick: () => {
          if (filters.type === 'all' && !filters.dateFrom && !filters.dateTo) return;
          filters.type = 'all';
          filters.dateFrom = '';
          filters.dateTo = '';
          applyFilters({ animate: true });
        },
      },
      icon('close', 'icon-sm'),
      el('span', {}, t(lang, 'timelineClearFilters'))
    );

    function syncClearButton(animate = false) {
      const hasActive = filters.type !== 'all' || Boolean(filters.dateFrom) || Boolean(filters.dateTo);
      if (hasActive && !clearVisible) {
        activeClearAnim?.cancel();
        clearVisible = true;
        clearBtn.hidden = false;
        if (animate && !isReducedMotion() && typeof clearBtn.animate === 'function') {
          activeClearAnim = clearBtn.animate(
            [
              { opacity: 0, transform: 'scale(0.95)' },
              { opacity: 1, transform: 'scale(1)' },
            ],
            { duration: 180, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' }
          );
        }
      } else if (!hasActive && clearVisible) {
        activeClearAnim?.cancel();
        clearVisible = false;
        if (!animate || isReducedMotion() || typeof clearBtn.animate !== 'function') {
          clearBtn.hidden = true;
        } else {
          const anim = clearBtn.animate(
            [
              { opacity: 1, transform: 'scale(1)' },
              { opacity: 0, transform: 'scale(0.95)' },
            ],
            { duration: 140, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' }
          );
          activeClearAnim = anim;
          anim.onfinish = () => {
            if (!clearVisible) clearBtn.hidden = true;
          };
        }
      }
    }

    const chronoResultsWrap = el('div', { className: 'chrono-results' });

    function renderChronoResults(animate = false) {
      const docs = data.documents.filter(
        (doc) =>
          (filters.type === 'all' || doc.type === filters.type) &&
          (!filters.dateFrom || doc.documentDate >= filters.dateFrom) &&
          (!filters.dateTo || doc.documentDate <= filters.dateTo)
      );

      chronoResultsWrap.innerHTML = '';

      if (docs.length === 0) {
        chronoResultsWrap.appendChild(
          el('div', { className: 'empty-state' },
            el('p', {}, data.documents.length ? t(lang, 'timelineEmptyDocs')
              : lang === 'bn' ? 'এখনও কোনো নথি নিশ্চিত করা হয়নি।' : 'No confirmed records yet.'),
            data.documents.length
              ? el('button', { type: 'button', className: 'btn btn-secondary', onClick: () => clearBtn.click() }, t(lang, 'timelineClearFilters'))
              : el('a', { className: 'btn btn-secondary', href: routeHref('/documents') }, t(lang, 'navDocuments')))
        );
      } else {
        const list = el('div', { className: 'timeline-list' });
        for (const doc of docs) {
          const href = doc.type === 'report' ? `/reports/${doc.id}` : `/prescriptions/${doc.id}`;
          const summary =
            doc.type === 'report'
              ? (doc.results || [])
                  .slice(0, 3)
                  .map((r) => `${r.testName}: ${r.result}${r.unit ? ' ' + r.unit : ''}`)
                  .join(' · ')
              : (doc.medicines || [])
                  .slice(0, 3)
                  .map((m) => `${m.name}${m.strength ? ' ' + m.strength : ''}`)
                  .join(' · ');

          list.appendChild(
            el(
              'article',
              { className: 'timeline-entry' },
              el('div', { className: 'timeline-date' }, formatDateLocalized(doc.documentDate, lang)),
              el(
                'div',
                { className: 'stack-sm', style: 'gap: 0.2rem;' },
                el(
                  'div',
                  { className: 'toolbar-group' },
                  el('a', { className: 'list-row-title', href: routeHref(href) }, doc.title),
                  createStatusTag(lang, doc.status)
                ),
                el(
                  'div',
                  { className: 'meta-line' },
                  el('span', {}, t(lang, doc.type === 'report' ? 'typeReport' : 'typePrescription')),
                  summary ? el('span', { className: 'meta-sep' }, '·') : null,
                  summary ? el('span', { className: 'mono' }, summary) : null
                )
              ),
              el('a', { className: 'btn btn-secondary btn-sm', href: routeHref(href) }, t(lang, 'actionViewDetail'))
            )
          );
        }
        chronoResultsWrap.appendChild(list);
      }

      if (animate && !isReducedMotion() && typeof chronoResultsWrap.animate === 'function') {
        activeListAnim?.cancel();
        activeListAnim = chronoResultsWrap.animate(
          [
            { opacity: 0.55, transform: 'translateY(4px)' },
            { opacity: 1, transform: 'translateY(0)' },
          ],
          { duration: 180, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' }
        );
      }
    }

    function applyFilters({ animate = false } = {}) {
      for (const [val, btn] of typeBtnMap.entries()) {
        const active = val === filters.type;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      }
      positionTypePill(filters.type, !animate);
      fromDatePill.sync(animate);
      toDatePill.sync(animate);
      syncClearButton(animate);
      renderChronoResults(animate);
    }

    const chronoSection = el(
      'section',
      { className: 'stack-sm' },
      el(
        'div',
        { className: 'chrono-toolbar' },
        el('h2', { className: 'section-title' }, t(lang, 'timelineChronoTitle')),
        el(
          'div',
          { className: 'chrono-controls' },
          typeSegmented,
          el(
            'div',
            { className: 'chrono-date-group' },
            fromDatePill.node,
            el('span', { className: 'chrono-date-range-sep', 'aria-hidden': 'true' }, '–'),
            toDatePill.node
          ),
          clearBtn
        )
      ),
      chronoResultsWrap
    );

    root.appendChild(chronoSection);
    applyFilters({ animate: false });

    // Keep sliding pill aligned on mount, webfont settle, and viewport resize
    window.requestAnimationFrame(() => {
      if (!destroyed && typeSegmented.isConnected) {
        positionTypePill(filters.type, true);
      }
    });

    if (typeof ResizeObserver === 'function') {
      const ro = new ResizeObserver(() => {
        if (!destroyed && typeSegmented.isConnected) {
          positionTypePill(filters.type, true);
        }
      });
      ro.observe(typeSegmented);
      cleanupSegmented = () => ro.disconnect();
    } else {
      const onResize = () => positionTypePill(filters.type, true);
      window.addEventListener('resize', onResize);
      cleanupSegmented = () => window.removeEventListener('resize', onResize);
    }
  }

  load();

  return {
    node: root,
    destroy() {
      destroyed = true;
      activeClearAnim?.cancel();
      activeListAnim?.cancel();
      if (cleanupChart) cleanupChart();
      if (cleanupSegmented) cleanupSegmented();
    },
  };
}
