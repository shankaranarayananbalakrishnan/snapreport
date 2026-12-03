import { Injectable, inject, signal } from '@angular/core';
import { PortalUser } from '../models/auth.model';
import {
  ApproverRole,
  KbCase,
  KbDecision,
  KbDraftContent,
  KbRevision,
  PreCheckReport,
} from '../models/kb-curation.model';
import { ArticleCategory, KnowledgeArticle } from '../models/knowledge-article.model';
import { Ticket } from '../models/ticket.model';
import { DemoSettingsService } from './demo-settings.service';
import { KnowledgeRepositoryService } from './knowledge-repository.service';
import { MockKbAgent, NO_SIGNATURE_PLACEHOLDER, precheck } from './mock-kb-agent';
import { MockReportService } from './mock-report.service';
import { NotificationService } from './notification.service';
import { loadJson, onStorageChange, saveJson } from './persistence';
import { RedactionService } from './redaction.service';

/** Curation cases are stored next to the articles (`snapreport.kb`), under a sibling key so the article array keeps its shape. */
export const KB_CASES_KEY = 'snapreport.kb.cases';
/** Simulated agent drafting time, scaled by Fast mode. */
export const KB_DRAFT_DELAY_MS = 1200;

export type CurationResult = { ok: true; case: KbCase } | { ok: false; error: string };

const SUPPORT_ROLES: PortalUser['role'][] = ['support', 'supportLead'];
const APPROVER_ROLES: ApproverRole[] = ['supportLead', 'engineeringLead'];

function isApproverRole(role: string): role is ApproverRole {
  return (APPROVER_ROLES as string[]).includes(role);
}

function isCase(value: unknown): value is KbCase {
  const c = value as Partial<KbCase> | null;
  return (
    !!c &&
    typeof c === 'object' &&
    typeof c.id === 'string' &&
    typeof c.ticketId === 'string' &&
    typeof c.articleId === 'string' &&
    typeof c.state === 'string' &&
    Array.isArray(c.revisions)
  );
}

/** Increments the minor part of a tag like 'v1.0'. Falls back to 'v1.0' for unparsable input. */
export function bumpMinor(version: string): string {
  const m = /^v(\d+)\.(\d+)$/.exec(version);
  return m ? `v${m[1]}.${Number(m[2]) + 1}` : 'v1.0';
}

export interface ManualArticleInput {
  title: string;
  category: ArticleCategory;
  problem: string;
  symptoms: string[];
  workaround: string[];
  /** Comma-separated. */
  keywords: string;
  estimatedResolutionMinutes: number | string;
  affectedVersion: string;
}

/** Lower-cases, trims and de-duplicates comma-separated keywords. */
export function normalizeKeywords(raw: string): string[] {
  const out: string[] = [];
  for (const k of raw.split(',')) {
    const v = k.trim().toLowerCase();
    if (v && !out.includes(v)) out.push(v);
  }
  return out;
}

/** Returns a message per invalid field. An empty object means valid. */
export function validateManualArticle(i: ManualArticleInput): Partial<Record<'title' | 'category' | 'problem' | 'symptoms' | 'workaround' | 'keywords' | 'minutes', string>> {
  const e: Partial<Record<'title' | 'category' | 'problem' | 'symptoms' | 'workaround' | 'keywords' | 'minutes', string>> = {};
  const t = i.title.trim().length;
  if (t < 5 || t > 120) e.title = 'Title must be 5 to 120 characters.';
  if (!i.category) e.category = 'Choose a category.';
  if (i.problem.trim() === '') e.problem = 'Describe the problem.';
  if (!i.symptoms.some((s) => s.trim() !== '')) e.symptoms = 'Add at least one symptom.';
  if (!i.workaround.some((s) => s.trim() !== '')) e.workaround = 'Add at least one workaround step.';
  if (normalizeKeywords(i.keywords).length === 0) e.keywords = 'Add at least one keyword.';
  const m = Number(i.estimatedResolutionMinutes);
  if (String(i.estimatedResolutionMinutes).trim() === '' || !Number.isInteger(m) || m < 1 || m > 480) {
    e.minutes = 'Enter whole minutes from 1 to 480.';
  }
  return e;
}

function nextNumber(ids: string[], prefix: string): string {
  const re = new RegExp(`^${prefix}-(\\d+)$`);
  let max = 0;
  for (const id of ids) {
    const m = re.exec(id);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `${prefix}-${String(max + 1).padStart(3, '0')}`;
}

@Injectable({ providedIn: 'root' })
export class KbCurationService {
  private readonly repository = inject(KnowledgeRepositoryService);
  private readonly report = inject(MockReportService);
  private readonly agent = inject(MockKbAgent);
  private readonly redaction = inject(RedactionService);
  private readonly settings = inject(DemoSettingsService);
  private readonly notifications = inject(NotificationService);

  private readonly _cases = signal<KbCase[]>(this.load());
  private readonly timers = new Set<ReturnType<typeof setTimeout>>();
  private readonly scheduled = new Set<string>();

  readonly cases = this._cases.asReadonly();

  constructor() {
    onStorageChange(KB_CASES_KEY, () => {
      this._cases.set(this.load());
      this.resumeDrafting();
    });
    // Resume agent work that was interrupted by a reload or by the resolving tab closing.
    this.resumeDrafting();
  }

  getCase(id: string): KbCase | undefined {
    return this._cases().find((c) => c.id === id);
  }

  caseForTicket(ticketId: string): KbCase | undefined {
    return this._cases().find((c) => c.ticketId === ticketId);
  }

  /** Called when a ticket becomes Resolved. Creates at most one case per ticket. */
  onTicketResolved(ticket: Ticket): void {
    const current = this.report.getTicket(ticket.id) ?? ticket;
    if (current.kbCaseId || this.caseForTicket(ticket.id)) {
      return;
    }
    this.createCase(current);
  }

  /** Support and supportLead users start a draft for a Resolved ticket that has no case. */
  startManually(user: PortalUser, ticketId: string): CurationResult {
    if (!SUPPORT_ROLES.includes(user.role)) {
      return { ok: false, error: 'Only support roles can start a KB draft.' };
    }
    const ticket = this.report.getTicket(ticketId);
    if (!ticket) {
      return { ok: false, error: 'Ticket not found.' };
    }
    if (ticket.status !== 'Resolved') {
      return { ok: false, error: 'Only Resolved tickets can start a KB draft.' };
    }
    if (ticket.kbCaseId || this.caseForTicket(ticketId)) {
      return { ok: false, error: 'This ticket already has a KB case.' };
    }
    return { ok: true, case: this.createCase(ticket) };
  }

  /** Pre-check (redaction and duplicate flags) for a manual article, without creating anything. */
  previewManual(input: ManualArticleInput): PreCheckReport {
    return precheck(this.manualContent(input), this.repository.all(), this.redaction).report;
  }

  /** Creates a manual case and a pending-approval article (revision 1), then notifies both leads. */
  createManual(user: PortalUser, input: ManualArticleInput): CurationResult {
    if (user.role === 'client') {
      return { ok: false, error: 'Only Exterro staff can create articles.' };
    }
    const errors = validateManualArticle(input);
    if (Object.keys(errors).length > 0) {
      return { ok: false, error: 'Fix the highlighted fields.' };
    }
    const ids = [...this.repository.all().map((a) => a.id), ...this._cases().map((c) => c.articleId)];
    const articleId = nextNumber(ids, 'KB');
    const { content, report } = precheck(this.manualContent(input), this.repository.all(), this.redaction);
    const article: KnowledgeArticle = {
      id: articleId,
      title: content.title,
      problem: content.issue,
      symptoms: input.symptoms.map((s) => this.redaction.redact(s.trim()).text),
      workaround: content.workaround,
      keywords: content.keywords,
      category: content.category,
      estimatedResolutionMinutes: content.estimatedResolutionMinutes,
      status: 'pending-approval',
      version: '',
      affectedVersion: content.affectedVersion || undefined,
      approvers: [],
    };
    this.repository.create(article);
    const revision: KbRevision = {
      revision: 1,
      content,
      precheck: report,
      decisions: [],
      createdAt: new Date().toISOString(),
    };
    const kbCase: KbCase = {
      id: nextNumber(this._cases().map((c) => c.id), 'KBC'),
      ticketId: '',
      source: 'manual',
      createdBy: { userId: user.id, name: user.name },
      articleId,
      state: 'pending-approval',
      revisions: [revision],
    };
    this.commit([...this._cases(), kbCase]);
    this.notifications.notifyKbApproval(kbCase.id, 1, '', content.title);
    return { ok: true, case: kbCase };
  }

  private manualContent(input: ManualArticleInput): KbDraftContent {
    const keywords = normalizeKeywords(input.keywords);
    return {
      title: input.title.trim(),
      issue: input.problem.trim(),
      signature: NO_SIGNATURE_PLACEHOLDER,
      workaround: input.workaround.map((s) => s.trim()).filter((s) => s !== ''),
      affectedVersion: input.affectedVersion.trim(),
      keywords,
      category: input.category,
      estimatedResolutionMinutes: Number(input.estimatedResolutionMinutes),
    };
  }

  decide(
    user: PortalUser,
    caseId: string,
    decision: 'approve' | 'reject',
    reason?: string,
  ): CurationResult {
    const kbCase = this.getCase(caseId);
    if (!kbCase) {
      return { ok: false, error: 'KB case not found.' };
    }
    if (!isApproverRole(user.role)) {
      return { ok: false, error: 'Only the Support Lead and the Engineering Lead can decide.' };
    }
    if (kbCase.state !== 'pending-approval' || kbCase.revisions.length === 0) {
      return { ok: false, error: 'This KB case is not pending approval.' };
    }
    const rev = kbCase.revisions[kbCase.revisions.length - 1];
    if (rev.decisions.some((d) => d.role === user.role)) {
      return { ok: false, error: 'This role has already decided on the current revision.' };
    }
    const trimmed = reason?.trim() ?? '';
    if (decision === 'reject' && trimmed === '') {
      return { ok: false, error: 'A reason is required to reject.' };
    }

    const entry: KbDecision = {
      role: user.role,
      userId: user.id,
      userName: user.name,
      at: new Date().toISOString(),
      decision,
      ...(decision === 'reject' ? { reason: trimmed } : {}),
    };
    const decided: KbRevision = { ...rev, decisions: [...rev.decisions, entry] };
    let next: KbCase = { ...kbCase, revisions: [...kbCase.revisions.slice(0, -1), decided] };
    this.replace(next);

    if (decision === 'reject') {
      next = { ...next, state: 'rejected' };
      this.replace(next);
      this.repository.setStatus(next.articleId, 'draft');
      return { ok: true, case: this.draftRevision(next.id, trimmed) ?? next };
    }
    const approvedRoles = new Set(
      decided.decisions.filter((d) => d.decision === 'approve').map((d) => d.role),
    );
    const hasReject = decided.decisions.some((d) => d.decision === 'reject');
    if (!hasReject && approvedRoles.has('supportLead') && approvedRoles.has('engineeringLead')) {
      return { ok: true, case: this.publish(next.id) ?? next };
    }
    return { ok: true, case: next };
  }

  /** Clears every case and pending agent timer. Called by MockReportService.resetDemo. */
  reset(): void {
    this.timers.forEach((t) => clearTimeout(t));
    this.timers.clear();
    this.scheduled.clear();
    this._cases.set([]);
    try {
      localStorage.removeItem(KB_CASES_KEY);
    } catch (err) {
      console.warn(`[SnapReport] Could not clear "${KB_CASES_KEY}" from localStorage.`, err);
    }
  }

  private createCase(ticket: Ticket): KbCase {
    const articleId = nextNumber(this.repository.all().map((a) => a.id), 'KB');
    const article: KnowledgeArticle = {
      id: articleId,
      title: ticket.title,
      problem: ticket.description,
      symptoms: [],
      workaround: [],
      keywords: [],
      category: 'Data',
      estimatedResolutionMinutes: 15,
      status: 'draft',
      version: '',
      approvers: [],
    };
    this.repository.create(article);
    const kbCase: KbCase = {
      id: nextNumber(this._cases().map((c) => c.id), 'KBC'),
      ticketId: ticket.id,
      articleId,
      state: 'drafting',
      revisions: [],
    };
    this.commit([...this._cases(), kbCase]);
    this.report.updateTicket(ticket.id, { kbCaseId: kbCase.id });
    this.scheduleDraft(kbCase.id);
    return kbCase;
  }

  private resumeDrafting(): void {
    for (const c of this._cases()) {
      if (c.state === 'drafting' && c.revisions.length === 0) {
        this.scheduleDraft(c.id);
      }
    }
  }

  private scheduleDraft(caseId: string): void {
    if (this.scheduled.has(caseId)) {
      return;
    }
    this.scheduled.add(caseId);
    const handle = setTimeout(() => {
      this.timers.delete(handle);
      this.scheduled.delete(caseId);
      // Another tab may have drafted it meanwhile; reload before deciding.
      this._cases.set(this.load());
      const current = this.getCase(caseId);
      if (current && current.state === 'drafting' && current.revisions.length === 0) {
        this.draftRevision(caseId, null);
      }
    }, this.settings.delay(KB_DRAFT_DELAY_MS));
    this.timers.add(handle);
  }

  /** Builds revision n + 1 with an empty decision list and moves the case and article to pending-approval. */
  private draftRevision(caseId: string, redraftReason: string | null): KbCase | undefined {
    const kbCase = this.getCase(caseId);
    const ticket = kbCase ? this.report.getTicket(kbCase.ticketId) : undefined;
    if (!kbCase || !ticket) {
      return undefined;
    }
    const previous = kbCase.revisions[kbCase.revisions.length - 1] ?? null;
    const raw = this.agent.draft(ticket, previous, redraftReason);
    const existing = this.repository.all().filter((a) => a.id !== kbCase.articleId);
    const { content, report } = precheck(raw, existing, this.redaction);
    const revision: KbRevision = {
      revision: kbCase.revisions.length + 1,
      content,
      precheck: report,
      decisions: [],
      createdAt: new Date().toISOString(),
      ...(redraftReason ? { redraftReason } : {}),
    };
    this.repository.update(kbCase.articleId, {
      title: content.title,
      problem: content.issue,
      symptoms: [content.issue],
      workaround: content.workaround,
      keywords: content.keywords,
      category: content.category,
      estimatedResolutionMinutes: content.estimatedResolutionMinutes,
      signature: content.signature === NO_SIGNATURE_PLACEHOLDER ? undefined : content.signature,
      affectedVersion: content.affectedVersion,
      status: 'pending-approval',
    });
    const next: KbCase = {
      ...kbCase,
      state: 'pending-approval',
      revisions: [...kbCase.revisions, revision],
    };
    this.replace(next);
    this.notifications.notifyKbApproval(next.id, revision.revision, ticket.id, content.title);
    return next;
  }

  private publish(caseId: string): KbCase | undefined {
    const kbCase = this.getCase(caseId);
    const rev = kbCase?.revisions[kbCase.revisions.length - 1];
    if (!kbCase || !rev) {
      return undefined;
    }
    const approvals = rev.decisions.filter((d) => d.decision === 'approve');
    const stamps = APPROVER_ROLES.map((role) => approvals.find((d) => d.role === role));
    if (stamps.some((s) => !s) || rev.decisions.some((d) => d.decision === 'reject')) {
      return undefined;
    }
    const superseded = rev.precheck.duplicates
      .filter((d) => d.level === 'duplicate')
      .map((d) => this.repository.get(d.articleId))
      .find((a) => a?.status === 'approved');
    this.repository.update(kbCase.articleId, {
      status: 'approved',
      version: superseded ? bumpMinor(superseded.version) : 'v1.0',
      publishedOn: new Date().toISOString(),
      approvers: stamps.map((s) => ({
        userId: s!.userId,
        name: s!.userName,
        role: s!.role,
        at: s!.at,
      })),
      sourceTicketId: kbCase.ticketId || undefined,
      revision: rev.revision,
    });
    const next: KbCase = { ...kbCase, state: 'published' };
    this.replace(next);
    return next;
  }

  private replace(updated: KbCase): void {
    this.commit(this._cases().map((c) => (c.id === updated.id ? updated : c)));
  }

  private commit(cases: KbCase[]): void {
    this._cases.set(cases);
    saveJson(KB_CASES_KEY, cases);
  }

  private load(): KbCase[] {
    const stored = loadJson<unknown>(KB_CASES_KEY, null);
    if (stored === null) {
      return [];
    }
    if (Array.isArray(stored) && stored.every(isCase)) {
      return stored;
    }
    console.warn(`[SnapReport] Stored "${KB_CASES_KEY}" is invalid; starting with no cases.`);
    return [];
  }
}
