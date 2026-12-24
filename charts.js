// The charts. Each returns a piece of SVG as text, with no browser code, so they can be tested.
import { COLOR } from './overlay.js';
import { offTarget } from './trends.js';
import { formatValue } from './checks.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/** Good, a little off or well off, for a typical value. */
export const statusOf = (c, v) => { const off = offTarget(c, v); return off === 0 ? 'good' : off <= c.margin ? 'work' : 'issue'; };
/** The target as a band to shade. Targets with no upper end run to the top of the chart. */
const bandOf = (c, vals) => (c.range[1] === 180 ? [c.range[0], Math.max(...vals, c.range[0]) + 1] : c.range);
// The scale always shows every reading and at least the side of the target they're nearest, so a chart never squashes readings
// that are all on one side just to fit a far-off edge in.
function scaleFor(c, vals, H, pad = 10) {
  const band = bandOf(c, vals), min = Math.min(...vals), max = Math.max(...vals), room = Math.max(c.margin, (max - min) * 0.15);
  let lo = Math.min(min, band[0]), hi = Math.max(max, band[1]);
  if (min > (band[0] + band[1]) / 2) lo = Math.max(lo, Math.min(min, band[1]) - room * 1.6); else if (max < (band[0] + band[1]) / 2) hi = Math.min(hi, Math.max(max, band[0]) + room * 1.6);
  lo -= room * 0.35; hi += room * 0.35;
  return { band, lo, hi, y: (v) => pad + (1 - (Math.min(hi, Math.max(lo, v)) - lo) / (hi - lo)) * (H - 2 * pad) };
}
const shade = ({ band, lo, hi, y }, W, x = 0) => { const a = y(Math.min(hi, band[1])), b = y(Math.max(lo, band[0])); return `<rect class="band" x="${x}" width="${W - x}" y="${a.toFixed(1)}" height="${Math.max(1, b - a).toFixed(1)}" rx="3"/>`; };
/** The edges of the target that are in view, each with its value. */
const edges = (s, c, W) => {
  const thin = s.y(s.band[0]) - s.y(s.band[1]) < 32; // too thin to write inside
  return [s.band[0], s.band[1]].filter((v, k) => v > s.lo && v < s.hi && !(k && c.range[1] === 180)).map((v) => `<path class="edge" d="M0 ${s.y(v).toFixed(1)}H${W}"/><text class="edgeval" x="2" y="${(s.y(v) + ((v === s.band[0]) !== thin ? -4 : 13)).toFixed(1)}">${esc(formatValue(c, v))}</text>`).join('');
};

/** A tiny trend line for a list row: daily typical values with the target behind. days: from trends.byDay. */
export function spark(days, c, status = 'chalk') {
  const W = 84, H = 30, s = scaleFor(c, days.map((d) => d.median), H, 5), x = (k) => (days.length === 1 ? W - 6 : 3 + (k / (days.length - 1)) * (W - 9)), last = days[days.length - 1];
  return `<svg class="spark" viewBox="0 0 ${W} ${H}" aria-hidden="true">${shade(s, W)}
    ${days.length > 1 ? `<path d="M${days.map((d, k) => `${x(k).toFixed(1)} ${s.y(d.median).toFixed(1)}`).join('L')}" fill="none" stroke="${COLOR.chalk}" stroke-width="1.6" stroke-linejoin="round" opacity="0.8"/>` : ''}
    <circle cx="${x(days.length - 1).toFixed(1)}" cy="${s.y(last.median).toFixed(1)}" r="3.6" fill="${COLOR[status] || COLOR.chalk}" stroke="#0d1b19" stroke-width="1.2"/></svg>`;
}

/**
 * One check, swing by swing: a dot for each, in the order you hit them, against the target. points: [{ id, n, value, status, unsure }].
 * Each dot is a button in the page (data-dot is the swing's id), with a touch area as wide as its share of the chart.
 */
export function swingDots(points, c, { W = 353, H = 104, label = '', numbers = true } = {}) {
  const sure = points.filter((p) => !p.unsure && Number.isFinite(p.value)); if (!sure.length) return '';
  const s = scaleFor(c, sure.map((p) => p.value), H - 16, 9), left = 44, step = (W - left - 6) / Math.max(1, points.length), x = (k) => left + step * (k + 0.5), r = Math.min(6.5, Math.max(3.5, step * 0.34));
  const every = Math.ceil(points.length / 14);
  return `<svg class="plot dots" viewBox="0 0 ${W} ${H}" role="group" aria-label="${esc(label)}">${shade(s, W, 0)}${edges(s, c, W)}
    ${points.map((p, k) => `<g data-dot="${esc(p.id)}" role="button" tabindex="0" aria-label="Swing ${p.n}: ${p.unsure ? 'not sure' : esc(formatValue(c, p.value))}"><rect x="${(x(k) - step / 2).toFixed(1)}" y="0" width="${step.toFixed(1)}" height="${H}" fill="transparent"/>
      ${p.unsure ? `<path d="M${(x(k) - 3).toFixed(1)} ${H - 24}h6" stroke="${COLOR.unsure}" stroke-width="2"/>` : `<path d="M${x(k).toFixed(1)} ${s.y(Math.min(Math.max(p.value, s.band[0]), s.band[1])).toFixed(1)}V${s.y(p.value).toFixed(1)}" stroke="${COLOR[p.status]}" stroke-width="2" opacity="0.55"/><circle cx="${x(k).toFixed(1)}" cy="${s.y(p.value).toFixed(1)}" r="${r.toFixed(1)}" fill="${COLOR[p.status]}" stroke="#0d1b19" stroke-width="1.5"/>`}
      ${!numbers || k % every ? '' : `<text x="${x(k).toFixed(1)}" y="${H - 3}" text-anchor="middle">${p.n}</text>`}</g>`).join('')}</svg>`;
}

/**
 * One measurement over time: a dot for each day's typical value, a bar for the middle half, and the target shaded.
 * days: from trends.byDay. c: the check, or anything with range and margin. The page moves the marker line (class "at") as a finger slides along.
 */
export function dayPlot(days, c, { W = 353, H = 190, fmt = (v) => formatValue(c, v), label = '', judged = true } = {}) {
  if (!days.length) return '';
  const vals = days.flatMap((d) => [d.lo, d.hi, d.median]), s = scaleFor(c, vals, H - 20, 12), left = 46, x = (k) => (days.length === 1 ? (W + left) / 2 : left + 8 + (k / (days.length - 1)) * (W - left - 24));
  const col = (d) => (judged ? COLOR[statusOf(c, d.median)] : COLOR.chalk), date = (d) => new Date(d.day).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }), last = days.length - 1;
  return `<svg class="plot days" viewBox="0 0 ${W} ${H}" data-x="${days.map((_, k) => x(k).toFixed(1)).join(' ')}" role="img" aria-label="${esc(label)}: ${days.length} ${days.length === 1 ? 'day' : 'days'}, latest ${esc(fmt(days[last].median))}">
    ${shade(s, W)}${judged ? edges(s, c, W) : ''}<path class="at" d="M${x(last).toFixed(1)} 6V${H - 20}"/>
    ${days.length > 1 ? `<path class="path" d="M${days.map((d, k) => `${x(k).toFixed(1)} ${s.y(d.median).toFixed(1)}`).join('L')}"/>` : ''}
    ${days.map((d, k) => `${d.n > 1 ? `<path d="M${x(k).toFixed(1)} ${s.y(d.lo).toFixed(1)}V${s.y(d.hi).toFixed(1)}" stroke="${col(d)}" stroke-width="3" stroke-linecap="round" opacity="0.5"/>` : ''}<circle cx="${x(k).toFixed(1)}" cy="${s.y(d.median).toFixed(1)}" r="${k === last ? 6.5 : 5}" fill="${col(d)}" stroke="#0d1b19" stroke-width="2"/>`).join('')}
    <text x="${left}" y="${H - 3}">${date(days[0])}</text>${days.length > 1 ? `<text x="${W - 4}" y="${H - 3}" text-anchor="end">${date(days[last])}</text>` : ''}</svg>`;
}
