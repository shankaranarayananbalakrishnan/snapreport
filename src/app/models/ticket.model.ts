import { ArticleCategory } from './knowledge-article.model';
import { DiagnosticAttachment } from './report.model';
import { InternalNote, TicketComment } from './ticket-portal.model';

export type TicketStatus = 'Open' | 'In Progress' | 'Waiting for Customer' | 'Resolved';
export type TicketStage =
  | 'new'
  | 'assigned-dev'
  | 'dev-in-progress'
  | 'assigned-qa'
  | 'qa-in-progress'
  | 'waiting-customer'
  | 'resolved';

export const TICKET_STAGES: readonly { id: TicketStage; label: string }[] = [
  { id: 'new', label: 'New' },
  { id: 'assigned-dev', label: 'Assigned to Dev' },
  { id: 'dev-in-progress', label: 'Dev In Progress' },
  { id: 'assigned-qa', label: 'Assigned to QA' },
  { id: 'qa-in-progress', label: 'QA In Progress' },
  { id: 'waiting-customer', label: 'Waiting for Customer' },
  { id: 'resolved', label: 'Resolved' },
];

export const DEV_TEAM_IDS: readonly TeamId[] = [
  'platform-eng',
  'integrations',
  'data-infra',
  'security-access',
  'legal-hold',
];

export function stageLabel(stage: TicketStage): string {
  return TICKET_STAGES.find((s) => s.id === stage)?.label ?? stage;
}

export function stageToStatus(stage: TicketStage): TicketStatus {
  switch (stage) {
    case 'new':
      return 'Open';
    case 'waiting-customer':
      return 'Waiting for Customer';
    case 'resolved':
      return 'Resolved';
    default:
      return 'In Progress';
  }
}

/** The stored stage when it still matches the status; otherwise derived from status, team and assignee. */
export function stageOf(t: Pick<Ticket, 'status' | 'assigneeId' | 'team'> & { stage?: TicketStage }): TicketStage {
  if (t.stage && TICKET_STAGES.some((s) => s.id === t.stage) && stageToStatus(t.stage) === t.status) {
    return t.stage;
  }
  switch (t.status) {
    case 'Open':
      return 'new';
    case 'Waiting for Customer':
      return 'waiting-customer';
    case 'Resolved':
      return 'resolved';
    default:
      if (t.team === 'qa') {
        return t.assigneeId ? 'qa-in-progress' : 'assigned-qa';
      }
      return t.assigneeId ? 'dev-in-progress' : 'assigned-dev';
  }
}

export type TicketPriority = 'Low' | 'Medium' | 'High' | 'Critical';
export type TicketCategory = ArticleCategory | 'General';

export type TeamId =
  | 'support-l1'
  | 'legal-hold'
  | 'platform-eng'
  | 'data-infra'
  | 'security-access'
  | 'integrations'
  | 'qa'
  | 'deployment';

export const TEAMS: readonly { id: TeamId; name: string }[] = [
  { id: 'support-l1', name: 'Support L1' },
  { id: 'legal-hold', name: 'Legal Hold Team' },
  { id: 'platform-eng', name: 'Platform Engineering' },
  { id: 'data-infra', name: 'Data & Infrastructure' },
  { id: 'security-access', name: 'Security & Access' },
  { id: 'integrations', name: 'Integrations' },
  { id: 'qa', name: 'QA' },
  { id: 'deployment', name: 'Deployment' },
];

export function teamName(id: TeamId | null | undefined): string {
  return TEAMS.find((t) => t.id === id)?.name ?? 'Unassigned';
}

/** Client-facing label: the team name, or the triage team when none is set. */
export function clientTeamLabel(id: TeamId | null | undefined): string {
  return TEAMS.some((t) => t.id === id) ? teamName(id) : 'Support team (triage)';
}

export type AiSeverity = 'Critical' | 'High' | 'Medium' | 'Low';
export type AiPriority = 'P1' | 'P2' | 'P3' | 'P4';

export interface AiRiskFactor {
  label: string;
  weight: number;
  detail: string;
}

export interface AiRisk {
  severity: AiSeverity;
  priority: AiPriority;
  /** 0 to 100. */
  score: number;
  factors: AiRiskFactor[];
  rationale: string;
  suggestedTeam: TeamId;
  /** ISO string. */
  analysedAt: string;
  /** Set when Exterro staff overrode the AI priority. */
  overriddenBy?: { userId: string; name: string; reason: string; at: string };
}

export type RootCauseCategory =
  | 'Code defect'
  | 'Configuration'
  | 'Data issue'
  | 'Infrastructure'
  | 'Third-party'
  | 'User error'
  | 'Other';

export const ROOT_CAUSE_CATEGORIES: readonly RootCauseCategory[] = [
  'Code defect',
  'Configuration',
  'Data issue',
  'Infrastructure',
  'Third-party',
  'User error',
  'Other',
];

/** Staff resolution report. Exterro-only except fix, fixVersion and resolvedAt. */
export interface TicketResolution {
  rca: string;
  rootCauseCategory: RootCauseCategory;
  fix: string;
  filesChanged: string[];
  fixVersion: string;
  prLink?: string;
  preventive?: string;
  resolvedBy: { userId: string; name: string };
  /** ISO string. */
  resolvedAt: string;
}

export interface TicketConversation {
  summary: string;
  messages: { from: 'bot' | 'user'; text: string }[];
}

export interface Ticket {
  /** For example 'SR-2026-001'. */
  id: string;
  title: string;
  description: string;
  category: TicketCategory;
  priority: TicketPriority;
  status: TicketStatus;
  /** ISO string. */
  submittedAt: string;
  submittedBy: { name: string; email: string };
  attachments: DiagnosticAttachment[];
  suggestedArticleIds: string[];
  statusHistory: { status: TicketStatus; at: string }[];
  /** Owning client organisation. */
  organisationId: string;
  /** Developer user ID, null while the ticket is new. */
  assigneeId: string | null;
  /** For example '4.2.0'; used by the KB agent. */
  productVersion: string;
  /** Client-visible thread, including fix posts. */
  comments: TicketComment[];
  /** Exterro-only. */
  internalNotes: InternalNote[];
  reopenCount: number;
  closure?: { kind: 'confirmed' | 'auto-closed' | 'resolved-by-staff'; at: string; by?: 'staff'; reason?: 'resolved-by-staff' };
  /** Absent on tickets stored by older builds. */
  resolution?: TicketResolution;
  /** KB curation case started from this ticket. */
  kbCaseId?: string;
  /** Assigned team; null (or absent in old data) until triaged. */
  team?: TeamId | null;
  /** Workflow stage; absent on older data (see stageOf). */
  stage?: TicketStage;
  aiRisk?: AiRisk;
  etaHours?: number;
  /** ISO string. */
  etaAt?: string;
  /** 'sla' (default, computed from priority) or 'manual' (set by staff). */
  etaSource?: 'sla' | 'manual';
  etaSetBy?: { userId: string; name: string; role: string };
  /** ISO string. */
  etaSetAt?: string;
  etaReason?: string;
  conversation?: TicketConversation;
}

/** Optional AI-assistant fields stored on a new ticket. */
export type TicketExtras = Partial<Pick<Ticket, 'team' | 'aiRisk' | 'etaHours' | 'etaAt' | 'conversation'>>;

export interface TicketForm {
  subject: string;
  description: string;
  priority: TicketPriority;
  category: TicketCategory;
}
