import {
  Agent,
  Client,
  DASH_CATEGORIES,
  DASH_PRIORITIES,
  DASH_STATUSES,
  DashStatus,
  DashboardTicket,
  DashPriority,
} from '../models/dashboard.model';

export const DASH_AGENTS: readonly Agent[] = [
  { id: 'a1', name: 'Sam Carter', team: 'Support' },
  { id: 'a2', name: 'Priya Nair', team: 'Support' },
  { id: 'a3', name: 'Sathiaseelan Kuppusamy', team: 'Support' },
  { id: 'a4', name: 'Dev Patel', team: 'Platform Engineering' },
  { id: 'a5', name: 'Elena Rossi', team: 'Platform Engineering' },
  { id: 'a6', name: 'Tomas Novak', team: 'Integrations' },
  { id: 'a7', name: 'Aisha Khan', team: 'Integrations' },
  { id: 'a8', name: 'Ben Okafor', team: 'Data Services' },
  { id: 'a9', name: 'Chloe Martin', team: 'Data Services' },
];

export const DASH_CLIENTS: readonly Client[] = [
  { id: 'c1', name: 'Acme Corp' },
  { id: 'c2', name: 'Brightline Ltd' },
  { id: 'c3', name: 'Cobalt Legal' },
  { id: 'c4', name: 'Delmar Foods' },
  { id: 'c5', name: 'Evergreen Health' },
  { id: 'c6', name: 'Falcon Antitrust' },
  { id: 'c7', name: 'Granite Insurance' },
];

const SUBJECTS: Record<string, string[]> = {
  'Legal Hold': ['Hold notice not delivered', 'Custodian missing from hold', 'Release hold fails'],
  'Data Collection': ['Collection job stalls at 80%', 'Mailbox collection times out', 'Missing files in collection'],
  Processing: ['Processing queue stuck', 'Corrupt file halts processing', 'OCR output is empty'],
  Review: ['Review batch not loading', 'Tags missing after sync', 'Search returns no hits'],
  Production: ['Production export fails', 'Bates numbering skipped', 'Load file has wrong delimiter'],
  Integrations: ['Invoice sync fails with E-5521', 'SSO token refresh error', 'Webhook not firing'],
  'Access and Login': ['Cannot sign in after reset', 'MFA code rejected', 'User locked out'],
  Performance: ['Dashboard slow to load', 'Export takes hours', 'Timeouts on large matters'],
};

/** Small seeded PRNG (mulberry32) so the data is identical on every load. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const SLA_HOURS: Record<DashPriority, number> = { Critical: 24, High: 48, Medium: 96, Low: 168 };

/** Days of history generated before `now`. Long enough to cover "This year" and the equal-length period before it. */
const HISTORY_DAYS = 740;

/** Relative ticket volume per day at `ageDays` old: a steady base plus growth towards today. */
function cumulativeVolume(ageDays: number): number {
  return 0.9 * ageDays + 0.25 * 90 * (1 - Math.exp(-ageDays / 90)) + 0.2 * 14 * (1 - Math.exp(-ageDays / 14));
}

/** Age in days at which the cumulative volume reaches `target` (bisection). */
function ageAtVolume(target: number): number {
  let lo = 0;
  let hi = HISTORY_DAYS;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (cumulativeVolume(mid) < target) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return (lo + hi) / 2;
}

/** 1 for the newest tickets, falling towards 0 for the oldest. Drives how much better recent data looks. */
function recencyOf(ageDays: number): number {
  return 1 - Math.log(1 + ageDays / 5) / Math.log(1 + HISTORY_DAYS / 5);
}

/** Low-discrepancy stream: evenly spread values in [0, 1) for consecutive indices, identical on every load. */
function low(i: number, alpha: number, offset: number): number {
  return (i * alpha + offset) % 1;
}

/** Picks an item by a uniform value `u` in [0, 1). */
function pickAt<T>(u: number, items: readonly T[], weights?: readonly number[]): T {
  if (!weights) {
    return items[Math.min(items.length - 1, Math.floor(u * items.length))];
  }
  let r = u * weights.reduce((s, w) => s + w, 0);
  for (let i = 0; i < items.length; i++) {
    r -= weights[i];
    if (r <= 0) {
      return items[i];
    }
  }
  return items[items.length - 1];
}

/** Returns true about `p` of the time, spread evenly over the calls (error diffusion, no randomness). */
function evenly(): (p: number) => boolean {
  let acc = 0.5;
  return (p) => {
    acc += p;
    if (acc >= 1) {
      acc -= 1;
      return true;
    }
    return false;
  };
}

/**
 * Generates `count` tickets over the last ~2 years before `now`, deterministically.
 * Recent tickets are more numerous, handled faster and finished more often, so every headline KPI
 * improves against the previous period for all date presets (client mix and sampling aside).
 */
export function generateDashboardTickets(now: number, count = 12000, seed = 20260101): DashboardTicket[] {
  const off = (k: number) => ((seed * (k + 3)) % 997) / 997;
  const clientIds = DASH_CLIENTS.map((c) => c.id);
  const statusOrder: DashStatus[] = ['Open', 'In Progress', 'Pending', 'Resolved', 'Closed'];
  const statusAcc: Record<string, number> = { Open: 0.5, 'In Progress': 0.5, Pending: 0.5, Resolved: 0.5, Closed: 0.5 };
  const unassignedNow = evenly();
  const slaOk = evenly();
  const isReopened = evenly();
  const isEscalated = evenly();
  const isFcr = evenly();
  const hasCsat = evenly();
  const total = cumulativeVolume(HISTORY_DAYS);
  const tickets: DashboardTicket[] = [];
  for (let i = 0; i < count; i++) {
    const ageDays = ageAtVolume(((i + 0.5) / count) * total);
    const age = ageDays * DAY;
    const createdAt = now - age;
    const rec = recencyOf(ageDays);
    const category = pickAt(low(i, 0.7071067811865476, off(1)), DASH_CATEGORIES);
    const priority = pickAt(low(i, 0.6180339887498949, off(2)), DASH_PRIORITIES, [8, 22, 45, 25]);
    const clientId = pickAt(low(i, 0.7320508075688772, off(3)), clientIds, [5, 4, 3, 3, 2, 2, 1]);

    // Share of each status falls for open work and rises for finished work as tickets get more recent.
    const share: Record<string, number> = {
      Open: 0.28 - 0.22 * rec,
      Pending: 0.12 - 0.08 * rec,
      'In Progress': 0.08 + 0.02 * rec,
    };
    const finishedShare = 1 - share['Open'] - share['Pending'] - share['In Progress'];
    share['Resolved'] = finishedShare * (0.4 + 0.04 * rec);
    share['Closed'] = finishedShare - share['Resolved'];
    let status: DashStatus = 'Open';
    let best = -Infinity;
    for (const s of statusOrder) {
      statusAcc[s] += share[s];
      if (statusAcc[s] > best) {
        best = statusAcc[s];
        status = s;
      }
    }
    statusAcc[status] -= 1;
    const finished = status === 'Resolved' || status === 'Closed';

    const unassigned = status === 'Open' && unassignedNow(0.6 - 0.5 * rec);
    const agentId = unassigned ? null : pickAt(low(i, 0.2360679774997897, off(4)), DASH_AGENTS).id;
    const speed = 1.6 - 0.9 * rec;
    const responseHours =
      speed * (0.3 + low(i, 0.41421356237309503, off(5)) * (priority === 'Critical' ? 3 : priority === 'High' ? 6 : 14));
    const firstResponseAt = unassigned ? null : createdAt + responseHours * HOUR;
    const resolveHours =
      speed * (6 + low(i, 0.6457513110645907, off(6)) * 90) * (priority === 'Critical' ? 0.6 : priority === 'Low' ? 1.8 : 1);
    const resolvedAt = finished ? createdAt + resolveHours * HOUR : null;
    const slaMet = finished ? slaOk(0.7 + 0.2 * rec) : age <= SLA_HOURS[priority] * HOUR;
    const rated = finished && hasCsat(0.7);
    const csat = rated
      ? pickAt(low(i, 0.3166247903554, off(7)), [1, 2, 3, 4, 5] as const, [8 - 5 * rec, 10 - 5 * rec, 14, 34 + 2 * rec, 34 + 14 * rec])
      : null;
    tickets.push({
      id: `SR-D${String(1000 + i)}`,
      subject: pickAt(low(i, 0.5099019513592785, off(8)), SUBJECTS[category]),
      clientId,
      category,
      priority,
      status,
      agentId,
      createdAt,
      firstResponseAt,
      resolvedAt,
      slaMet,
      csat,
      reopened: finished && isReopened(0.14 - 0.1 * rec),
      escalated: isEscalated(0.16 - 0.12 * rec),
      firstContactResolved: finished && isFcr(0.25 + 0.3 * rec),
      unassigned: agentId === null,
    });
  }
  return tickets.sort((a, b) => b.createdAt - a.createdAt);
}

export const DASH_STATUS_ORDER = DASH_STATUSES;
export const DASH_PRIORITY_ORDER = DASH_PRIORITIES;
