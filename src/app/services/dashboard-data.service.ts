import { Injectable, computed, signal } from '@angular/core';
import { DASH_CLIENTS, generateDashboardTickets } from '../data/dashboard-mock';
import {
  DashboardFilters,
  DashboardTicket,
  DatePreset,
  DateRange,
  KpiMetric,
} from '../models/dashboard.model';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

export const DATE_PRESETS: readonly { id: DatePreset; label: string }[] = [
  { id: '7d', label: 'Last 7 days' },
  { id: '30d', label: 'Last 30 days' },
  { id: '90d', label: 'Last 90 days' },
  { id: 'year', label: 'This year' },
  { id: 'custom', label: 'Custom range' },
];

export const DEFAULT_DASHBOARD_FILTERS: DashboardFilters = {
  preset: '30d',
  customFrom: '',
  customTo: '',
  clientId: 'all',
};

function parseDay(value: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return null;
  }
  const t = new Date(`${value}T00:00:00`).getTime();
  return Number.isNaN(t) ? null : t;
}

/** Resolves the filter's date range. An invalid or reversed custom range falls back to the last 30 days. */
export function resolveRange(filters: DashboardFilters, now: number): DateRange {
  switch (filters.preset) {
    case '7d':
      return { from: now - 7 * DAY, to: now };
    case '90d':
      return { from: now - 90 * DAY, to: now };
    case 'year':
      return { from: new Date(new Date(now).getFullYear(), 0, 1).getTime(), to: now };
    case 'custom': {
      const from = parseDay(filters.customFrom);
      const toDay = parseDay(filters.customTo);
      if (from !== null && toDay !== null && toDay >= from) {
        return { from, to: toDay + DAY };
      }
      return { from: now - 30 * DAY, to: now };
    }
    default:
      return { from: now - 30 * DAY, to: now };
  }
}

/** The range of equal length that ends where `range` starts. */
export function previousRange(range: DateRange): DateRange {
  const len = range.to - range.from;
  return { from: range.from - len, to: range.from };
}

export function filterTickets(all: readonly DashboardTicket[], range: DateRange, clientId: string): DashboardTicket[] {
  return all.filter(
    (t) => t.createdAt >= range.from && t.createdAt < range.to && (clientId === 'all' || t.clientId === clientId),
  );
}

function mean(values: number[]): number {
  return values.length ? values.reduce((s, v) => s + v, 0) / values.length : 0;
}

export function avgResponseHours(tickets: readonly DashboardTicket[]): number {
  return mean(tickets.filter((t) => t.firstResponseAt !== null).map((t) => (t.firstResponseAt! - t.createdAt) / HOUR));
}

export function avgResolutionHours(tickets: readonly DashboardTicket[]): number {
  return mean(tickets.filter((t) => t.resolvedAt !== null).map((t) => (t.resolvedAt! - t.createdAt) / HOUR));
}

/** Share of tickets that met their SLA, 0 to 100. */
export function slaCompliance(tickets: readonly DashboardTicket[]): number {
  return tickets.length ? (tickets.filter((t) => t.slaMet).length / tickets.length) * 100 : 0;
}

/** Average of the 1 to 5 ratings that exist; 0 when nobody rated. */
export function avgCsat(tickets: readonly DashboardTicket[]): number {
  return mean(tickets.filter((t) => t.csat !== null).map((t) => t.csat!));
}

function countStatus(tickets: readonly DashboardTicket[], status: string): number {
  return tickets.filter((t) => t.status === status).length;
}

/** Percentage change from `previous` to `current`; null when there is no baseline. */
export function percentChange(current: number, previous: number): number | null {
  return previous === 0 ? null : ((current - previous) / previous) * 100;
}

type KpiDef = Pick<KpiMetric, 'id' | 'label' | 'format' | 'icon' | 'higherIsBetter'> & {
  fn: (t: readonly DashboardTicket[]) => number;
  link: Record<string, string> | null;
};

function build(defs: KpiDef[], current: readonly DashboardTicket[], previous: readonly DashboardTicket[]): KpiMetric[] {
  return defs.map(({ fn, ...d }) => ({
    ...d,
    value: fn(current),
    change: percentChange(fn(current), fn(previous)),
  }));
}

export function computeKpis(current: readonly DashboardTicket[], previous: readonly DashboardTicket[]): KpiMetric[] {
  return build(
    [
      { id: 'total', label: 'Total Tickets', format: 'count', icon: 'ticket', higherIsBetter: true, fn: (t) => t.length, link: {} },
      { id: 'open', label: 'Open Tickets', format: 'count', icon: 'folder', higherIsBetter: false, fn: (t) => countStatus(t, 'Open'), link: { status: 'Open' } },
      { id: 'inProgress', label: 'In Progress', format: 'count', icon: 'refresh', higherIsBetter: true, fn: (t) => countStatus(t, 'In Progress'), link: { status: 'In Progress' } },
      { id: 'pending', label: 'Pending', format: 'count', icon: 'clock', higherIsBetter: false, fn: (t) => countStatus(t, 'Pending'), link: { status: 'Waiting for Customer' } },
      { id: 'resolved', label: 'Resolved Tickets', format: 'count', icon: 'checkCircle', higherIsBetter: true, fn: (t) => countStatus(t, 'Resolved'), link: { status: 'Resolved' } },
      { id: 'closed', label: 'Closed Tickets', format: 'count', icon: 'check', higherIsBetter: true, fn: (t) => countStatus(t, 'Closed'), link: { status: 'Resolved' } },
      { id: 'avgResponse', label: 'Avg Response Time', format: 'hours', icon: 'message', higherIsBetter: false, fn: avgResponseHours, link: null },
      { id: 'avgResolution', label: 'Avg Resolution Time', format: 'hours', icon: 'clock', higherIsBetter: false, fn: avgResolutionHours, link: null },
    ],
    current,
    previous,
  );
}

/** Dashboard state and selectors over the dummy dataset. No backend, no HTTP. */
@Injectable({ providedIn: 'root' })
export class DashboardDataService {
  private readonly now = Date.now();
  readonly clients = DASH_CLIENTS;
  readonly allTickets: readonly DashboardTicket[] = generateDashboardTickets(this.now);

  readonly filters = signal<DashboardFilters>({ ...DEFAULT_DASHBOARD_FILTERS });
  readonly loading = signal(false);
  /** Bumped by `refresh()` so every selector re-emits. */
  private readonly version = signal(0);
  private refreshTimer: ReturnType<typeof setTimeout> | null = null;

  readonly range = computed(() => {
    this.version();
    return resolveRange(this.filters(), this.now);
  });
  readonly tickets = computed(() => filterTickets(this.allTickets, this.range(), this.filters().clientId));
  readonly previousTickets = computed(() =>
    filterTickets(this.allTickets, previousRange(this.range()), this.filters().clientId),
  );
  readonly kpis = computed(() => computeKpis(this.tickets(), this.previousTickets()));

  setPreset(preset: DatePreset): void {
    this.filters.update((f) => ({ ...f, preset }));
  }

  setCustomRange(from: string, to: string): void {
    this.filters.update((f) => ({ ...f, preset: 'custom', customFrom: from, customTo: to }));
  }

  setClient(clientId: string): void {
    this.filters.update((f) => ({ ...f, clientId }));
  }

  /** Shows the loading state briefly, then re-emits the selectors. */
  refresh(delayMs = 600): void {
    if (this.refreshTimer !== null) {
      clearTimeout(this.refreshTimer);
    }
    this.loading.set(true);
    this.refreshTimer = setTimeout(() => {
      this.refreshTimer = null;
      this.version.update((v) => v + 1);
      this.loading.set(false);
    }, delayMs);
  }
}
