export type ArticleCategory =
  | 'Authentication'
  | 'Performance'
  | 'Data'
  | 'Connectivity'
  | 'Access'
  | 'Uploads'
  | 'Compatibility'
  | 'Session';

export interface KnowledgeArticle {
  /** For example 'KB-001'. */
  id: string;
  title: string;
  problem: string;
  symptoms: string[];
  /** Ordered workaround steps. */
  workaround: string[];
  /** Lowercase keywords; may contain multi-word phrases. */
  keywords: string[];
  category: ArticleCategory;
  estimatedResolutionMinutes: number;
  /** Only 'approved' articles are searchable by the matcher. */
  status: ArticleStatus;
  /** Version tag, for example 'v1.0'. */
  version: string;
  /** Error signature, for example 'E-5521'. */
  signature?: string;
  /** Product version the fix applies to, for example '4.2.0'. */
  affectedVersion?: string;
  /** ISO date, set at publish. */
  publishedOn?: string;
  /** Ticket the entry was curated from. */
  sourceTicketId?: string;
  /** Curation revision that was published. */
  revision?: number;
  /** Empty until published. */
  approvers: ApproverStamp[];
}

export type ArticleStatus = 'draft' | 'pending-approval' | 'approved' | 'retired';

export interface ApproverStamp {
  userId: string;
  name: string;
  role: 'supportLead' | 'engineeringLead';
  at: string;
}

export type MatchLevel = 'high' | 'related';

export interface SearchResult {
  article: KnowledgeArticle;
  /** Raw score. */
  score: number;
  /** Normalized 0..1 value for the relevance bar. */
  relevance: number;
  level: MatchLevel;
  matchedTerms: string[];
}

export type SearchProgress =
  | { done: false; stage: 0 | 1 | 2; label: string }
  | { done: true; results: SearchResult[] };
