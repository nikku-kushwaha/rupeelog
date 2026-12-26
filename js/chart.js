import { escapeHtml, formatCompactINR, formatINR } from './utils.js';

/**
 * Renders an interactive SVG donut chart using stroke-dasharray segments.
 * Tapping or pressing Enter/Space on a segment invokes onSelectCategory(categoryId).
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
      <div class="donut-wrapper" aria-label="No spending data for this month">
        <svg class="donut-svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" role="img" aria-hidden="true">
          <circle
            class="donut-track"
            cx="${cx}" cy="${cy}" r="${radius}"
            fill="none"
            stroke-width="${strokeWidth}"
          />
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

  const activeItem = activeCategoryId
    ? items.find((i) => i.categoryId === activeCategoryId)
    : null;

  const centerDot = activeItem
    ? `<span class="donut-center-dot" style="background:${escapeHtml(activeItem.color)}"></span>`
    : '';
  const centerLabel = activeItem ? activeItem.name : 'Total spent';
  const centerValue = activeItem
    ? (activeItem.amount >= 100000 ? formatCompactINR(activeItem.amount) : formatINR(activeItem.amount))
    : (total >= 100000 ? formatCompactINR(total) : formatINR(total));
  const centerSub = activeItem
    ? `${activeItem.percentage < 1 && activeItem.percentage > 0 ? '<1' : Math.round(activeItem.percentage)}% · Tap to reset`
    : `${items.length} ${items.length === 1 ? 'category' : 'categories'}`;

  container.innerHTML = `
    <div class="donut-wrapper">
      <svg class="donut-svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" role="group" aria-label="Expenses by category chart">
        <circle
          class="donut-track"
          cx="${cx}" cy="${cy}" r="${radius}"
          fill="none"
          stroke-width="${strokeWidth}"
        />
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
      centerEl.style.cursor = 'pointer';
      centerEl.addEventListener('click', () => onSelectCategory(null));
    }
  }
}
