/**
 * Responsive Native Canvas Trend Chart for SHOMOY Health Timeline
 * Plots strictly confirmed numeric readings for the same measurement in the same unit.
 * Adapts to Light/Dark theme CSS variables and handles single-reading states cleanly.
 */

import { formatDateLocalized, parseReferenceRange } from '../lib/utils.js';

/**
 * Mounts and draws a responsive Canvas trend chart.
 * @param {{
 *   container: HTMLElement,
 *   series: { testName: string, unit: string, points: Array<{ date: string, value: number, rawResult: string, referenceRange: string, docId: string, docTitle: string }> },
 *   lang: 'bn'|'en'
 * }} opts
 * @returns {() => void} cleanup function
 */
export function mountTrendChart({ container, series, lang = 'bn' }) {
  container.innerHTML = '';
  const canvas = document.createElement('canvas');
  canvas.setAttribute('data-testid', 'timeline-trend-canvas');
  canvas.setAttribute(
    'aria-label',
    `${series.testName} (${series.unit || '-'}) trend chart with ${series.points.length} reading(s)`
  );
  canvas.setAttribute('role', 'img');

  const tooltip = document.createElement('div');
  tooltip.className = 'chart-tooltip';
  tooltip.hidden = true;

  container.appendChild(canvas);
  container.appendChild(tooltip);

  let plottedCoords = [];

  function draw() {
    const rect = container.getBoundingClientRect();
    const width = Math.max(280, Math.floor(rect.width || 600));
    const height = Math.max(240, Math.floor(rect.height || 290));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const styles = getComputedStyle(document.documentElement);
    const lineColor = styles.getPropertyValue('--chart-line').trim() || '#111111';
    const pointColor = styles.getPropertyValue('--chart-point').trim()
      || (document.documentElement.dataset.theme === 'dark' ? '#b7dcc8' : '#183e32');
    const bandColor = styles.getPropertyValue('--chart-band').trim() || 'rgba(17, 17, 17, 0.06)';
    const gridColor = styles.getPropertyValue('--chart-grid').trim() || '#e8e6e1';
    const axisColor = styles.getPropertyValue('--chart-axis').trim() || '#8e8e93';
    const surfaceColor = styles.getPropertyValue('--bg-surface').trim() || '#ffffff';
    const inkPrimary = styles.getPropertyValue('--ink-primary').trim() || '#111111';

    ctx.clearRect(0, 0, width, height);

    const pad = { top: 28, right: 32, bottom: 44, left: 54 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;

    const points = series.points || [];
    if (points.length === 0) return;

    const values = points.map((p) => p.value);
    const latestRange = parseReferenceRange(points[points.length - 1]?.referenceRange || '');

    let minVal = Math.min(...values);
    let maxVal = Math.max(...values);
    if (latestRange) {
      if (latestRange.min !== null) minVal = Math.min(minVal, latestRange.min);
      if (latestRange.max !== null) maxVal = Math.max(maxVal, latestRange.max);
    }

    if (minVal === maxVal) {
      const delta = Math.abs(minVal) * 0.2 || 1;
      minVal -= delta;
      maxVal += delta;
    } else {
      const span = maxVal - minVal;
      minVal -= span * 0.16;
      maxVal += span * 0.16;
    }

    const yFor = (val) => pad.top + ((maxVal - val) / (maxVal - minVal)) * plotH;
    const xFor = (idx) => {
      if (points.length === 1) return pad.left + plotW / 2;
      return pad.left + (idx / (points.length - 1)) * plotW;
    };

    // Draw reference range band if both numeric min & max exist
    if (latestRange && latestRange.min !== null && latestRange.max !== null) {
      const yTop = Math.max(pad.top, yFor(latestRange.max));
      const yBot = Math.min(pad.top + plotH, yFor(latestRange.min));
      if (yBot > yTop) {
        ctx.fillStyle = bandColor;
        ctx.fillRect(pad.left, yTop, plotW, yBot - yTop);
      }
    }

    // Horizontal grid lines & Y axis labels
    const ticks = 4;
    ctx.strokeStyle = gridColor;
    ctx.lineWidth = 1;
    ctx.fillStyle = axisColor;
    ctx.font = '11px "IBM Plex Mono", monospace';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';

    for (let i = 0; i <= ticks; i += 1) {
      const val = minVal + ((maxVal - minVal) * i) / ticks;
      const y = yFor(val);
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(pad.left + plotW, y);
      ctx.stroke();
      ctx.fillText(val.toFixed(1), pad.left - 8, y);
    }

    // Compute coordinates
    plottedCoords = points.map((p, idx) => ({
      x: xFor(idx),
      y: yFor(p.value),
      point: p,
    }));

    // Draw connecting line if 2+ points
    if (plottedCoords.length >= 2) {
      ctx.strokeStyle = lineColor;
      ctx.lineWidth = 2.5;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      plottedCoords.forEach((pt, idx) => {
        if (idx === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      });
      ctx.stroke();
    }

    // Draw points, value labels, and X-axis date labels
    plottedCoords.forEach((pt, idx) => {
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 5.5, 0, Math.PI * 2);
      ctx.fillStyle = surfaceColor;
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = pointColor;
      ctx.stroke();

      // Value label above point
      ctx.fillStyle = inkPrimary;
      ctx.font = '600 11.5px "IBM Plex Mono", monospace';
      ctx.textAlign =
        plottedCoords.length > 1 && idx === plottedCoords.length - 1
          ? 'right'
          : plottedCoords.length > 1 && idx === 0
            ? 'left'
            : 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(`${pt.point.rawResult}`, pt.x, pt.y - 10);

      // Date label on X-axis (edge-aligned so dates never clip)
      ctx.fillStyle = axisColor;
      ctx.font = '11px "IBM Plex Mono", monospace';
      ctx.textBaseline = 'top';
      ctx.fillText(pt.point.date, pt.x, pad.top + plotH + 12);
    });

    // Unit header top-left
    if (series.unit) {
      ctx.fillStyle = axisColor;
      ctx.font = '11px "IBM Plex Mono", monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(series.unit, pad.left, 6);
    }
  }

  function handleMove(e) {
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    let closest = null;
    let minDist = 26;
    for (const pt of plottedCoords) {
      const dist = Math.hypot(pt.x - mx, pt.y - my);
      if (dist < minDist) {
        minDist = dist;
        closest = pt;
      }
    }
    if (closest) {
      const dateTxt = formatDateLocalized(closest.point.date, lang);
      const unitTxt = series.unit ? ` ${series.unit}` : '';
      tooltip.textContent = `${dateTxt}: ${closest.point.rawResult}${unitTxt}`;
      tooltip.style.left = `${closest.x}px`;
      tooltip.style.top = `${closest.y}px`;
      tooltip.hidden = false;
    } else {
      tooltip.hidden = true;
    }
  }

  function handleLeave() {
    tooltip.hidden = true;
  }

  canvas.addEventListener('mousemove', handleMove);
  canvas.addEventListener('mouseleave', handleLeave);

  let resizeObserver = null;
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => draw());
    resizeObserver.observe(container);
  } else {
    window.addEventListener('resize', draw);
  }

  draw();

  return () => {
    canvas.removeEventListener('mousemove', handleMove);
    canvas.removeEventListener('mouseleave', handleLeave);
    if (resizeObserver) resizeObserver.disconnect();
    else window.removeEventListener('resize', draw);
  };
}
