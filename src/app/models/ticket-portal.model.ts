import { Role } from './auth.model';
import { DiagnosticAttachment } from './report.model';
import { AiPriority, RootCauseCategory, TeamId, Ticket, TicketCategory, TicketPriority, TicketStage, TicketStatus } from './ticket.model';

/** Always visible to the owning client. */
export interface TicketComment {
  id: string;
  authorId: string;
  authorName: string;
  authorRole: Role;
  at: string;
  kind: 'comment' | 'fix' | 'fix-rejection' | 'client-comment' | 'staff-reply' | 'system';
  body: string;
  /** Optional images; binaries live in the IndexedDB attachment store. */
  attachments?: DiagnosticAttachment[];
}

/** Exterro-only. */
export interface InternalNote {
  id: string;
  authorId: string;
  authorName: string;
  at: string;
  body: string;
}

/** Whitelist projection for clients. Has no priority, internalNotes, kbCaseId or reopenCount. */
export interface ClientTicketView {
  id: string;
  title: string;
  description: string;
  category: TicketCategory;
  status: TicketStatus;
  /** 'New' when Open and unassigned. */
  displayStatus: string;
  submittedAt: string;
  submittedBy: { name: string; email: string };
  /** Assigned team label (never the developer). */
  teamName: string;
  /** Current ETA, SLA-computed or set by staff. */
  etaAt: string | null;
  etaSource: 'sla' | 'manual';
  attachments: DiagnosticAttachment[];
  comments: TicketComment[];
  statusHistory: { status: TicketStatus; at: string }[];
  suggestedArticleIds: string[];
  /** Fix summary only. Never the RCA, files changed, PR link or preventive actions. */
  resolution?: { fix: string; fixVersion: string; resolvedAt: string };
}

/** Exterro projection: the full Ticket plus joined display names. */
export interface StaffTicketView extends Ticket {
  organisationName: string;
  assigneeName: string | null;
  displayStatus: string;
  stage: TicketStage;
}

export type TicketView = ClientTicketView | StaffTicketView;

export interface TicketFilters {
  clientId: string | null;
  status: TicketStatus | null;
  assigneeId: string | null;
  priority: TicketPriority | null;
  /** Exterro portal filters (AI priority and assigned team). */
  aiPriority?: AiPriority | null;
  team?: TeamId | null;
  stage?: TicketStage | null;
}

export interface ResolutionInput {
  rca: string;
  rootCauseCategory: RootCauseCategory;
  fix: string;
  filesChanged: string[];
  fixVersion: string;
  prLink?: string;
  preventive?: string;
  notifyClient: boolean;
}

/** Extra inputs for a stage change. */
export interface StageExtras {
  team?: TeamId | null;
  assigneeId?: string | null;
  resolution?: ResolutionInput;
}

export type LifecycleAction =
  | { type: 'resolve'; input: ResolutionInput }
  | { type: 'assign'; developerId: string }
  | { type: 'postFix'; body: string }
  | { type: 'confirmFix' }
  | { type: 'rejectFix'; reason: string }
  | { type: 'autoClose' };

export interface NotificationItem {
  id: string;
  ticketId: string;
  /** What triggered the notification. Absent on items stored by older builds (treated as 'new-ticket'). */
  kind?: 'new-ticket' | 'comment' | 'kb-approval';
  /** For 'comment' items: the ticket comment the notification refers to. */
  commentId?: string;
  /** For 'kb-approval' items: the KB case awaiting approval. */
  kbCaseId?: string;
  organisationName: string;
  title: string;
  createdAt: string;
  recipientRoles: Role[];
  /** User IDs that have read the item. */
  readBy: string[];
}
