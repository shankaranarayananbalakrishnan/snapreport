import { describe, expect, it } from 'vitest';
import { DashboardTicket } from '../models/dashboard.model';
import { computeKpis, filterTickets, percentChange, previousRange, resolveRange } from './dashboard-data.service';
import { DEFAULT_DASHBOARD_FILTERS } from './dashboard-data.service';
import { generateDashboardTickets } from '../data/dashboard-mock';

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 5, 15, 12);

function t(over: Partial<DashboardTicket>): DashboardTicket {
  return {
    id: 'x',
    subject: 's',
    clientId: 'c1',
    category: 'Review',
    priority: 'High',
    status: 'Open',
    agentId: 'a1',
    createdAt: NOW - DAY,
    firstResponseAt: null,
    resolvedAt: null,
    slaMet: true,
    csat: null,
    reopened: false,
    escalated: false,
    firstContactResolved: false,
    unassigned: false,
    ...over,
  };
}

describe('dashboard KPI maths', () => {
  const current = [
    t({ status: 'Open' }),
    t({ status: 'Open', slaMet: false }),
    t({ status: 'Resolved', firstResponseAt: NOW - DAY + 2 * 3_600_000, resolvedAt: NOW - DAY + 10 * 3_600_000, csat: 5 }),
    t({ status: 'Closed', firstResponseAt: NOW - DAY + 4 * 3_600_000, resolvedAt: NOW - DAY + 20 * 3_600_000, csat: 3 }),
  ];
  const kpi = (id: string, previous: DashboardTicket[] = []) => computeKpis(current, previous).find((k) => k.id === id)!;

  it('counts tickets per status', () => {
    expect(kpi('total').value).toBe(4);
    expect(kpi('open').value).toBe(2);
    expect(kpi('resolved').value).toBe(1);
    expect(kpi('closed').value).toBe(1);
    expect(kpi('pending').value).toBe(0);
  });

  it('computes average times', () => {
    expect(kpi('avgResponse').value).toBe(3);
    expect(kpi('avgResolution').value).toBe(15);
  });

  it('computes change against the previous period', () => {
    expect(kpi('total', [t({}), t({})]).change).toBe(100);
    expect(kpi('total').change).toBeNull();
    expect(percentChange(3, 4)).toBe(-25);
  });

  it('maps Pending and Closed to real ticket statuses and leaves time metrics without a link', () => {
    expect(kpi('pending').link).toEqual({ status: 'Waiting for Customer' });
    expect(kpi('closed').link).toEqual({ status: 'Resolved' });
    expect(kpi('avgResponse').link).toBeNull();
  });
});

describe('dashboard filters', () => {
  const all = generateDashboardTickets(NOW);

  it('generates deterministic data', () => {
    expect(all.length).toBeGreaterThan(300);
    expect(generateDashboardTickets(NOW).map((x) => x.id + x.createdAt)).toEqual(all.map((x) => x.id + x.createdAt));
  });

  it('a shorter date range or a single client changes the KPI counts', () => {
    const range90 = resolveRange({ ...DEFAULT_DASHBOARD_FILTERS, preset: '90d' }, NOW);
    const range7 = resolveRange({ ...DEFAULT_DASHBOARD_FILTERS, preset: '7d' }, NOW);
    const n90 = filterTickets(all, range90, 'all').length;
    expect(filterTickets(all, range7, 'all').length).toBeLessThan(n90);
    expect(filterTickets(all, range90, 'c1').length).toBeLessThan(n90);
    const prev = previousRange(range7);
    expect(prev.to).toBe(range7.from);
  });

  it('an invalid custom range falls back to 30 days', () => {
    const r = resolveRange({ ...DEFAULT_DASHBOARD_FILTERS, preset: 'custom', customFrom: '2026-02-02', customTo: '2026-01-01' }, NOW);
    expect(r.to - r.from).toBe(30 * DAY);
  });
});
