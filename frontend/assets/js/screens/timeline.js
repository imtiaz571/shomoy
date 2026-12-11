/**
 * Health Timeline Screen
 * Strictly shows CONFIRMED reports & prescriptions chronologically,
 * plus a native Canvas trend chart and accessible data table for confirmed numeric readings
 * in the same measurement and same unit.
 */

import { el, formatDateLocalized } from '../lib/utils.js';
import { getRangeFlagLabel, t } from '../i18n/index.js';
import { routeHref } from '../router.js';
import { createStatusTag, renderLoadingState } from '../components/ui.js';
import { mountTrendChart } from '../components/chart.js';
import { SOMOY_API } from '../api/index.js';

export function renderTimelineScreen(ctx) {
  const { lang, activeMember } = ctx;
  const filters = { type: 'all', dateFrom: '', dateTo: '' };
  let selectedMetricKey = null;
  let cleanupChart = null;

  const root = el('div', { className: 'stack' }, renderLoadingState(lang));

  async function load() {
    if (cleanupChart) {
      cleanupChart();
      cleanupChart = null;
    }

    let data;
    try {
      data = await SOMOY_API.getTimeline(activeMember.id, filters);
    } catch (error) {
      root.replaceChildren(el('p', { className: 'notice notice-alert', role: 'alert' }, error.message));
      return;
    }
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
        )
      )
    );

    // Trend Chart Panel
    const chartPanel = el('section', { className: 'chart-panel' });
    chartPanel.appendChild(el('h2', { className: 'section-title' }, t(lang, 'timelineChartTitle')));

    if (data.metricSeries.length === 0) {
      chartPanel.appendChild(
        el('div', { className: 'notice notice-info' }, el('p', {}, t(lang, 'timelineChartEmpty')))
      );
    } else {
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
          load();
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
        if (canvasWrap.isConnected) {
          cleanupChart = mountTrendChart({
            container: canvasWrap,
            series: activeSeries,
            lang,
          });
        }
      });
    }

    root.appendChild(chartPanel);

    // Chronological Confirmed Records + Filters
    const typeSelect = el(
      'select',
      {
        className: 'select',
        style: 'width: auto;',
        'aria-label': t(lang, 'docsFilterAll'),
        onChange: (e) => {
          filters.type = /** @type {HTMLSelectElement} */ (e.target).value;
          load();
        },
      },
      el('option', { value: 'all', selected: filters.type === 'all' }, t(lang, 'docsFilterAll')),
      el('option', { value: 'report', selected: filters.type === 'report' }, t(lang, 'docsFilterReport')),
      el('option', { value: 'prescription', selected: filters.type === 'prescription' }, t(lang, 'docsFilterPrescription'))
    );

    const fromIn = el('input', {
      type: 'date',
      className: 'input',
      style: 'width: auto;',
      value: filters.dateFrom,
      'aria-label': t(lang, 'timelineDateFrom'),
      onChange: (e) => {
        filters.dateFrom = /** @type {HTMLInputElement} */ (e.target).value;
        load();
      },
    });

    const toIn = el('input', {
      type: 'date',
      className: 'input',
      style: 'width: auto;',
      value: filters.dateTo,
      'aria-label': t(lang, 'timelineDateTo'),
      onChange: (e) => {
        filters.dateTo = /** @type {HTMLInputElement} */ (e.target).value;
        load();
      },
    });

    const chronoSection = el(
      'section',
      { className: 'stack-sm' },
      el(
        'div',
        { className: 'toolbar' },
        el('h2', { className: 'section-title' }, t(lang, 'timelineChronoTitle')),
        el(
          'div',
          { className: 'toolbar-group' },
          typeSelect,
          fromIn,
          toIn,
          filters.type !== 'all' || filters.dateFrom || filters.dateTo
            ? el(
                'button',
                {
                  type: 'button',
                  className: 'btn btn-ghost btn-sm',
                  onClick: () => {
                    filters.type = 'all';
                    filters.dateFrom = '';
                    filters.dateTo = '';
                    load();
                  },
                },
                t(lang, 'timelineClearFilters')
              )
            : null
        )
      )
    );

    if (data.documents.length === 0) {
      chronoSection.appendChild(
        el('div', { className: 'empty-state' }, el('p', {}, t(lang, 'timelineEmptyDocs')))
      );
    } else {
      const list = el('div', { className: 'timeline-list' });
      for (const doc of data.documents) {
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
      chronoSection.appendChild(list);
    }

    root.appendChild(chronoSection);
  }

  load();

  return {
    node: root,
    destroy() {
      if (cleanupChart) cleanupChart();
    },
  };
}
