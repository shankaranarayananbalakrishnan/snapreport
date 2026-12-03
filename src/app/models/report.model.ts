import { SearchResult } from './knowledge-article.model';

export type AttachmentKind = 'screenshot' | 'har' | 'video' | 'actions';

export interface DiagnosticAttachment {
  id: string;
  kind: AttachmentKind;
  /** For example 'screenshot_2026-03-12_10-42-18.png'. */
  fileName: string;
  sizeBytes: number;
  /** ISO string. */
  capturedAt: string;
  mimeType: string;
  /** Assets path, screenshots only. */
  previewUrl?: string;
  /** HAR: entries, domains, failedRequests, durationMs, redacted, topFailure. */
  /** Actions: entries, durationMs, actionList (redacted lines, JSON text). */
  meta: Record<string, string | number | boolean>;
  /** False only for a real screenshot grabbed with the user's permission; otherwise the UI shows a "Simulated" label. */
  simulated: boolean;
  /** True when the screenshot is a real capture (previewUrl is a data URL, never persisted). */
  live?: boolean;
  /** HAR (and recent actions) only: the real JSON, in memory for the session. Never persisted with tickets. */
  harJson?: string;
  /** True when the binary is saved in the IndexedDB attachment store (previewUrl/harJson are not persisted then). */
  stored?: boolean;
}

export interface ConsentChoice {
  screenshot: boolean;
  har: boolean;
  /** Screen recording (video). Optional so older callers keep working. */
  video?: boolean;
  /** Recent actions (clicks, page changes, error messages; never typed text). */
  actions?: boolean;
}

export interface ReportDraft {
  description: string;
  consent: ConsentChoice | null;
  attachments: DiagnosticAttachment[];
  /** Supports undo. */
  removedAttachments: DiagnosticAttachment[];
  searchResults: SearchResult[];
  /** The description that produced `searchResults`. */
  searchedDescription: string | null;
  selectedArticleId: string | null;
  triedArticleIds: string[];
}

export interface CaptureProgress {
  percent: number;
  label: string;
  bundle?: DiagnosticAttachment[];
  /** Inline notes about fallbacks (for example, no video). Set with `bundle`. */
  notes?: string[];
}

export interface SelfResolutionRecord {
  /** For example 'SRES-001'. */
  id: string;
  articleId: string;
  description: string;
  resolvedAt: string;
  /** Demo metric. */
  minutesSaved: number;
}

export interface DemoStats {
  ticketsAvoided: number;
  minutesSaved: number;
}

