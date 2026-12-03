import { ArticleCategory } from './knowledge-article.model';

export interface KbDraftContent {
  issue: string;
  signature: string;
  workaround: string[];
  affectedVersion: string;
  title: string;
  keywords: string[];
  category: ArticleCategory;
  estimatedResolutionMinutes: number;
}

export interface PreCheckReport {
  redactions: { kind: 'email' | 'token' | 'ip'; count: number }[];
  totalRedactions: number;
  duplicates: {
    articleId: string;
    title: string;
    similarity: number;
    level: 'duplicate' | 'similar';
  }[];
}

export type KbCaseState = 'drafting' | 'pending-approval' | 'rejected' | 'published';
export type ApproverRole = 'supportLead' | 'engineeringLead';

export interface KbDecision {
  role: ApproverRole;
  userId: string;
  userName: string;
  at: string;
  decision: 'approve' | 'reject';
  /** Required when decision is 'reject'. */
  reason?: string;
}

export interface KbRevision {
  /** 1-based. */
  revision: number;
  /** Already redacted. */
  content: KbDraftContent;
  precheck: PreCheckReport;
  /** Decisions made on this revision only. */
  decisions: KbDecision[];
  createdAt: string;
  /** Rejection reason(s) that triggered this revision. */
  redraftReason?: string;
}

export interface KbCase {
  /** For example 'KBC-001'. */
  id: string;
  /** Empty for a manually created case (no source ticket). */
  ticketId: string;
  /** Absent means the case came from a resolved ticket. */
  source?: 'ticket' | 'manual';
  /** Set for manual cases. */
  createdBy?: { userId: string; name: string };
  /** KnowledgeArticle id; status mirrors the case state. */
  articleId: string;
  state: KbCaseState;
  /** Last item is the current revision. */
  revisions: KbRevision[];
}
