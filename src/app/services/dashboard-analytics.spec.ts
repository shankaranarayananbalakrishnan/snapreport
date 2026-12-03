import { describe, expect, it } from 'vitest';
import { DashboardTicket } from '../models/dashboard.model';
import { responseByPriority, buckets, categoryCounts, resolutionByPriority, statusCounts, trendSeries } from './dashboard-analytics';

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

describe('dashboard analytics datasets', () => {
  it('counts statuses and sums to the total', () => {
    const rows = statusCounts([t({}), t({ status: 'Resolved' }), t({ status: 'Resolved' })]);
    expect(rows.find((r) => r.name === 'Resolved')?.value).toBe(2);
    expect(rows.reduce((s, r) => s + r.value, 0)).toBe(3);
  });

  it('sorts categories descending', () => {
    const rows = categoryCounts([t({ category: 'Review' }), t({ category: 'Processing' }), t({ category: 'Processing' })]);
    expect(rows[0]).toEqual({ name: 'Processing', value: 2 });
    for (let i = 1; i < rows.length; i++) {
      expect(rows[i - 1].value).toBeGreaterThanOrEqual(rows[i].value);
    }
  });

  it('averages resolution hours per priority', () => {
    const hours = resolutionByPriority([t({ priority: 'Critical', createdAt: NOW - 10 * 3_600_000, resolvedAt: NOW - 6 * 3_600_000 })]);
    expect(hours[0]).toBe(4);
  });

  it('uses daily buckets up to 31 days and weekly beyond', () => {
    expect(buckets({ from: NOW - 7 * DAY, to: NOW })).toHaveLength(7);
    expect(buckets({ from: NOW - 90 * DAY, to: NOW }).length).toBeLessThan(15);
  });

  it('builds created and resolved trend series', () => {
    const s = trendSeries([t({ createdAt: NOW - DAY / 2, resolvedAt: NOW - DAY / 4 })], { from: NOW - 3 * DAY, to: NOW });
    expect(s.created.reduce((a, b) => a + b, 0)).toBe(1);
    expect(s.resolved.reduce((a, b) => a + b, 0)).toBe(1);
  });

  it('averages first response hours per priority', () => {
    const h = responseByPriority([t({ priority: 'High', firstResponseAt: NOW - DAY + 4 * 3_600_000 })]);
    expect(h[1]).toBeCloseTo(4);
    expect(h[0]).toBe(0);
  });
});
