import { escapeHtml, formatCompactINR, formatINR, formatShortMonth } from './utils.js';

/**
 * Renders an interactive SVG donut chart using stroke-dasharray segments.
 */
export function renderDonutChart(container, breakdown, { activeCategoryId = null, onSelectCategory } = {}) {
  const size = 204;
  const cx = size / 2;
  const cy = size / 2;
  const radius = 76;
  const strokeWidth = 28;
  const circumference = 2 * Math.PI * radius;
  const items = breakdown?.items || [];
  const total = breakdown?.total || 0;

  if (!items.length || total <= 0) {
    container.innerHTML = `
      <div class="donut-wrapper" aria-label="No spending data for this period">
        <svg class="donut-svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" role="img" aria-hidden="true">
          <circle class="donut-track" cx="${cx}" cy="${cy}" r="${radius}" fill="none" stroke-width="${strokeWidth}" />
        </svg>
        <div class="donut-center">
          <span class="donut-center-label">No spend yet</span>
          <span class="donut-center-value">₹0</span>
        </div>
      </div>
    `;
    return;
  }

  const gap = items.length > 1 ? 4 : 0;
  let offset = 0;

  const segments = items.map((item) => {
    const rawLen = (item.amount / total) * circumference;
    const drawLen = Math.max(items.length === 1 ? rawLen : Math.max(rawLen - gap, 2), 0);
    const isActive = activeCategoryId === item.categoryId;
    const isDimmed = Boolean(activeCategoryId && !isActive);
    const pctLabel = Math.round(item.percentage);
    const activeFilter = isActive ? `filter:drop-shadow(0 0 8px ${item.color}66);` : '';

    const segmentSvg = `
      <circle
        class="donut-segment${isActive ? ' is-active' : ''}${isDimmed ? ' is-dimmed' : ''}"
        cx="${cx}" cy="${cy}" r="${radius}"
        fill="none"
        stroke="${escapeHtml(item.color)}"
        style="${activeFilter}"
        stroke-width="${isActive ? strokeWidth + 6 : strokeWidth}"
        stroke-dasharray="${drawLen.toFixed(2)} ${(circumference - drawLen).toFixed(2)}"
        stroke-dashoffset="${(-offset).toFixed(2)}"
        transform="rotate(-90 ${cx} ${cy})"
        data-category-id="${escapeHtml(item.categoryId)}"
        role="button"
        tabindex="0"
        aria-label="${escapeHtml(item.name)}: ${escapeHtml(formatINR(item.amount))} (${pctLabel}%)"
      />
    `;
    offset += rawLen;
    return segmentSvg;
  }).join('');

  const activeItem = activeCategoryId ? items.find((i) => i.categoryId === activeCategoryId) : null;
  const centerDot = activeItem
    ? `<span class="donut-center-dot" style="background:${escapeHtml(activeItem.color)}"></span>`
    : '';
  const centerLabel = activeItem ? activeItem.name : 'Total spent';
  const centerValue = activeItem
    ? (activeItem.amount >= 100000 ? formatCompactINR(activeItem.amount) : formatINR(activeItem.amount))
    : (total >= 100000 ? formatCompactINR(total) : formatINR(total));
  const centerSub = activeItem
    ? `${activeItem.percentage < 1 && activeItem.percentage > 0 ? '<1' : Math.round(activeItem.percentage)}% · Tap to reset`
    : `${items.length} ${items.length === 1 ? 'group' : 'groups'}`;

  container.innerHTML = `
    <div class="donut-wrapper">
      <svg class="donut-svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" role="group" aria-label="Spending breakdown chart">
        <circle class="donut-track" cx="${cx}" cy="${cy}" r="${radius}" fill="none" stroke-width="${strokeWidth}" />
        ${segments}
      </svg>
      <div class="donut-center" data-reset-chart="${activeItem ? 'true' : 'false'}" title="${activeItem ? 'Tap to clear filter' : ''}">
        <span class="donut-center-label">${centerDot}${escapeHtml(centerLabel)}</span>
        <span class="donut-center-value tabular-nums">${escapeHtml(centerValue)}</span>
        <span class="donut-center-sub">${escapeHtml(centerSub)}</span>
      </div>
    </div>
  `;

  if (typeof onSelectCategory === 'function') {
    container.querySelectorAll('.donut-segment').forEach((seg) => {
      const catId = seg.getAttribute('data-category-id');
      seg.addEventListener('click', () => onSelectCategory(catId));
      seg.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelectCategory(catId);
        }
      });
    });

    const centerEl = container.querySelector('.donut-center[data-reset-chart="true"]');
    if (centerEl) {
      centerEl.addEventListener('click', () => onSelectCategory(null));
    }
  }
}

/**
 * Renders a responsive SVG grouped bar chart comparing Income vs Expenses across 6 or 12 months.
 */
export function renderTrendChart(container, trendData, { activeMonthKey = null, onSelectMonth } = {}) {
  const months = trendData?.months || [];
  const maxVal = trendData?.maxVal || 0;

  if (!months.length || maxVal <= 0) {
    container.innerHTML = `<p class="trend-empty">Add expenses or income to see your monthly trend.</p>`;
    return;
  }

  const isWide = months.length > 6;
  const vbWidth = isWide ? 460 : 320;
  const vbHeight = 148;
  const padLeft = 6;
  const padRight = 6;
  const padTop = 14;
  const padBottom = 26;
  const plotW = vbWidth - padLeft - padRight;
  const plotH = vbHeight - padTop - padBottom;
  const slotW = plotW / months.length;
  const barW = Math.max(4, Math.min(isWide ? 10 : 14, (slotW - (isWide ? 8 : 14)) / 2));
  const innerGap = isWide ? 2 : 3;

  const gridLines = [0.25, 0.5, 0.75, 1].map((frac) => {
    const y = padTop + plotH * (1 - frac);
    return `<line x1="${padLeft}" y1="${y.toFixed(1)}" x2="${vbWidth - padRight}" y2="${y.toFixed(1)}" class="trend-grid" />`;
  }).join('');

  const bars = months.map((m, idx) => {
    const cx = padLeft + slotW * idx + slotW / 2;
    const incH = m.income > 0 ? Math.max(3, (m.income / maxVal) * plotH) : 0;
    const expH = m.expense > 0 ? Math.max(3, (m.expense / maxVal) * plotH) : 0;
    const incY = padTop + plotH - incH;
    const expY = padTop + plotH - expH;
    const isActive = activeMonthKey === m.monthKey;
    const label = formatShortMonth(m.monthKey);

    return `
      <g class="trend-col${isActive ? ' is-active' : ''}" data-trend-month="${escapeHtml(m.monthKey)}" role="button" tabindex="0" aria-label="${escapeHtml(label)}: Income ${escapeHtml(formatINR(m.income))}, Expense ${escapeHtml(formatINR(m.expense))}">
        <rect x="${(padLeft + slotW * idx + 1).toFixed(1)}" y="${padTop - 4}" width="${(slotW - 2).toFixed(1)}" height="${plotH + 6}" rx="6" class="trend-hit" />
        ${incH > 0 ? `<rect x="${(cx - barW - innerGap / 2).toFixed(1)}" y="${incY.toFixed(1)}" width="${barW.toFixed(1)}" height="${incH.toFixed(1)}" rx="3" class="trend-bar-income" />` : ''}
        ${expH > 0 ? `<rect x="${(cx + innerGap / 2).toFixed(1)}" y="${expY.toFixed(1)}" width="${barW.toFixed(1)}" height="${expH.toFixed(1)}" rx="3" class="trend-bar-expense" />` : ''}
        <text x="${cx.toFixed(1)}" y="${vbHeight - 8}" text-anchor="middle" class="trend-label${isActive ? ' is-active' : ''}">${escapeHtml(isWide ? label.slice(0, 1) : label)}</text>
      </g>
    `;
  }).join('');

  const selected = months.find((m) => m.monthKey === activeMonthKey) || months[months.length - 1];
  const netCls = selected.net >= 0 ? 'is-positive' : 'is-negative';

  container.innerHTML = `
    <div class="trend-readout">
      <span class="trend-readout-month">${escapeHtml(formatShortMonth(selected.monthKey))} ${escapeHtml(selected.monthKey.slice(0, 4))}</span>
      <span class="trend-readout-stats tabular-nums">
        <span class="legend-dot is-inc"></span>${escapeHtml(formatCompactINR(selected.income))}
        <span class="legend-dot is-exp"></span>${escapeHtml(formatCompactINR(selected.expense))}
        <span class="trend-net ${netCls}">${selected.net >= 0 ? '+' : ''}${escapeHtml(formatCompactINR(selected.net))}</span>
      </span>
    </div>
    <svg class="trend-svg" viewBox="0 0 ${vbWidth} ${vbHeight}" width="100%" preserveAspectRatio="xMidYMid meet" role="group" aria-label="Monthly income and expense trend chart">
      ${gridLines}
      ${bars}
    </svg>
    <div class="trend-legend">
      <span><span class="legend-dot is-inc"></span>Income</span>
      <span><span class="legend-dot is-exp"></span>Expense</span>
      <span class="trend-peak tabular-nums">Peak: ${escapeHtml(formatCompactINR(maxVal))}</span>
    </div>
  `;

  if (typeof onSelectMonth === 'function') {
    container.querySelectorAll('[data-trend-month]').forEach((col) => {
      const mKey = col.getAttribute('data-trend-month');
      col.addEventListener('click', () => onSelectMonth(mKey));
      col.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelectMonth(mKey);
        }
      });
    });
  }
}
