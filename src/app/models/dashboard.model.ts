export const DASH_CATEGORIES = [
  'Legal Hold',
  'Data Collection',
  'Processing',
  'Review',
  'Production',
  'Integrations',
  'Access and Login',
  'Performance',
] as const;
export const DASH_PRIORITIES = ['Critical', 'High', 'Medium', 'Low'] as const;
export const DASH_STATUSES = ['Open', 'In Progress', 'Pending', 'Resolved', 'Closed'] as const;

export type DashCategory = (typeof DASH_CATEGORIES)[number];
export type DashPriority = (typeof DASH_PRIORITIES)[number];
export type DashStatus = (typeof DASH_STATUSES)[number];

export interface Agent {
  id: string;
  name: string;
  team: string;
}

export interface Client {
  id: string;
  name: string;
}

export interface DashboardTicket {
  id: string;
  subject: string;
  clientId: string;
  category: DashCategory;
  priority: DashPriority;
  status: DashStatus;
  /** Null when unassigned. */
  agentId: string | null;
  /** Epoch milliseconds. */
  createdAt: number;
  firstResponseAt: number | null;
  resolvedAt: number | null;
  slaMet: boolean;
  /** 1 to 5, or null when the customer did not rate. */
  csat: number | null;
  reopened: boolean;
  escalated: boolean;
  firstContactResolved: boolean;
  unassigned: boolean;
}

export type DatePreset = '7d' | '30d' | '90d' | 'year' | 'custom';

export interface DateRange {
  /** Inclusive start, epoch milliseconds. */
  from: number;
  /** Exclusive end, epoch milliseconds. */
  to: number;
}

export interface DashboardFilters {
  preset: DatePreset;
  /** Custom range as yyyy-mm-dd strings; used when preset is `custom`. */
  customFrom: string;
  customTo: string;
  /** Client id or `all`. */
  clientId: string;
}

export type KpiId =
  | 'total'
  | 'open'
  | 'inProgress'
  | 'pending'
  | 'resolved'
  | 'closed'
  | 'avgResponse'
  | 'avgResolution'
  | 'fcr'
  | 'reopened'
  | 'escalation'
  | 'backlog'
  | 'overdue'
  | 'unassigned';

export type KpiFormat = 'count' | 'hours' | 'percent' | 'score';

export interface KpiMetric {
  id: KpiId;
  label: string;
  value: number;
  format: KpiFormat;
  /** Percentage change versus the previous equivalent period; null when there is no previous value. */
  change: number | null;
  /** True when a higher value is better, false when lower is better, null when neither (neutral). */
  higherIsBetter: boolean | null;
  icon: string;
  /** Query params for the ticket list, or null when the metric has no list. */
  link: Record<string, string> | null;
}
