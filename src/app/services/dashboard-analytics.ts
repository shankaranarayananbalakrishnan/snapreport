import { DASH_CATEGORIES, DASH_PRIORITIES, DASH_STATUSES, DashboardTicket, DateRange } from '../models/dashboard.model';
import { avgResolutionHours, avgResponseHours } from './dashboard-data.service';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** Palette: Exterro purple first, then harmonised accents. */
export const PRIMARY = '#6b4fd8';
export const PALETTE = ['#6b4fd8', '#0ea5e9', '#16a34a', '#f59e0b', '#ef4444', '#14b8a6', '#ec4899', '#64748b'];
export const STATUS_COLORS: Record<string, string> = {
  Open: '#0ea5e9',
  'In Progress': '#f59e0b',
  Pending: '#6b4fd8',
  Resolved: '#16a34a',
  Closed: '#64748b',
};
export const PRIORITY_COLORS: Record<string, string> = {
  Critical: '#dc2626',
  High: '#f97316',
  Medium: '#0ea5e9',
  Low: '#94a3b8',
};

export function countBy<K extends string>(tickets: readonly DashboardTicket[], keys: readonly K[], get: (t: DashboardTicket) => K): number[] {
  return keys.map((k) => tickets.filter((t) => get(t) === k).length);
}

export const STATUSES = DASH_STATUSES;
export const PRIORITIES = DASH_PRIORITIES;
export const CATEGORIES = DASH_CATEGORIES;

export interface Bucket {
  label: string;
  from: number;
  to: number;
}

/** Day buckets for ranges up to 31 days, week buckets otherwise. */
export function buckets(range: DateRange): Bucket[] {
  const span = range.to - range.from;
  const step = span <= 31 * DAY ? DAY : 7 * DAY;
  const out: Bucket[] = [];
  for (let from = range.from; from < range.to; from += step) {
    const to = Math.min(from + step, range.to);
    const d = new Date(from);
    out.push({ label: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }), from, to });
  }
  return out;
}

export function trendSeries(tickets: readonly DashboardTicket[], range: DateRange) {
  const b = buckets(range);
  return {
    labels: b.map((x) => x.label),
    created: b.map((x) => tickets.filter((t) => t.createdAt >= x.from && t.createdAt < x.to).length),
    resolved: b.map((x) => tickets.filter((t) => t.resolvedAt !== null && t.resolvedAt >= x.from && t.resolvedAt < x.to).length),
  };
}

export function resolutionByPriority(tickets: readonly DashboardTicket[]): number[] {
  return PRIORITIES.map((p) => avgResolutionHours(tickets.filter((t) => t.priority === p)));
}

export function responseByPriority(tickets: readonly DashboardTicket[]): number[] {
  return PRIORITIES.map((p) => avgResponseHours(tickets.filter((t) => t.priority === p)));
}

/** Chart option helpers. */
const base = { color: PALETTE, textStyle: { fontFamily: 'inherit' } };
const grid = { left: 8, right: 16, top: 24, bottom: 36, containLabel: true };

export function barOption(categories: string[], series: { name: string; data: number[]; color?: string; stack?: string }[], horizontal = false, extra: object = {}) {
  const cat = { type: 'category', data: categories, axisLabel: { interval: 0, hideOverlap: true } };
  const val = { type: 'value' };
  return {
    ...base,
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    legend: series.length > 1 ? { bottom: 0 } : undefined,
    grid: { ...grid, bottom: series.length > 1 ? 36 : 8 },
    xAxis: horizontal ? val : cat,
    yAxis: horizontal ? { ...cat, inverse: true } : val,
    series: series.map((s) => ({
      name: s.name,
      type: 'bar',
      stack: s.stack,
      data: s.data,
      itemStyle: s.color ? { color: s.color, borderRadius: s.stack ? 0 : 3 } : { borderRadius: 3 },
      ...extra,
    })),
  };
}

export function lineOption(labels: string[], series: { name: string; data: number[]; color?: string }[], yMin?: number, yMax?: number) {
  return {
    ...base,
    tooltip: { trigger: 'axis' },
    legend: series.length > 1 ? { bottom: 0 } : undefined,
    grid: { ...grid, bottom: series.length > 1 ? 36 : 8 },
    xAxis: { type: 'category', data: labels, boundaryGap: false, axisLabel: { hideOverlap: true } },
    yAxis: { type: 'value', min: yMin, max: yMax },
    series: series.map((s) => ({
      name: s.name,
      type: 'line',
      smooth: true,
      showSymbol: labels.length < 20,
      data: s.data,
      itemStyle: s.color ? { color: s.color } : undefined,
      lineStyle: s.color ? { color: s.color } : undefined,
    })),
  };
}

/** Ticket counts per category, sorted descending (ties by name). */
export function categoryCounts(tickets: readonly DashboardTicket[]): { name: string; value: number }[] {
  return CATEGORIES.map((name) => ({ name: name as string, value: tickets.filter((t) => t.category === name).length })).sort(
    (a, b) => b.value - a.value || a.name.localeCompare(b.name),
  );
}

export function statusCounts(tickets: readonly DashboardTicket[]): { name: string; value: number }[] {
  return STATUSES.map((name, i) => ({ name: name as string, value: countBy(tickets, STATUSES, (t) => t.status as never)[i] }));
}

export function donutOption(data: { name: string; value: number }[], colors: Record<string, string>) {
  const total = data.reduce((s, d) => s + d.value, 0);
  return {
    ...base,
    tooltip: { trigger: 'item', formatter: '{b}: {c} ({d}%)' },
    legend: { bottom: 0 },
    title: { text: String(total), subtext: 'Total', left: 'center', top: '34%', textStyle: { fontSize: 26, fontWeight: 700 }, subtextStyle: { fontSize: 12 } },
    series: [
      {
        type: 'pie',
        radius: ['45%', '70%'],
        center: ['50%', '45%'],
        label: { show: false },
        data: data.map((d) => ({ ...d, itemStyle: { color: colors[d.name] } })),
      },
    ],
  };
}
