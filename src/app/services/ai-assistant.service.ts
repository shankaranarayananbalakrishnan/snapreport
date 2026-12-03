import { Injectable, inject, signal } from '@angular/core';
import { actionLinesOf } from './action-recorder.service';
import { firstValueFrom } from 'rxjs';
import { DiagnosticAttachment, ReportDraft } from '../models/report.model';
import {
  AiPriority,
  AiRisk,
  Ticket,
  TicketCategory,
  TicketConversation,
  TicketPriority,
  clientTeamLabel,
  teamName,
} from '../models/ticket.model';
import { AttachmentStoreService } from './attachment-store.service';
import { AuthSessionService } from './auth-session.service';
import { ContextCaptureService } from './context-capture.service';
import { DemoSettingsService } from './demo-settings.service';
import { MockKnowledgeService } from './mock-knowledge.service';
import { MockReportService } from './mock-report.service';
import { ReportDraftStore } from './report-draft.store';
import { inferAffected, inferBlocking, RiskAnalysisService } from './risk-analysis.service';
import { TicketLifecycleService } from './ticket-lifecycle.service';

export type Thread = 'report' | 'status';
/** The single greeting shown when the panel opens straight into report mode. */
export const GREETING = 'Hi, what problem are you running into? Describe it in your own words.';
/** Posted after the description, right before the diagnostics card. */
export const DIAG_PROMPT = 'Thanks. Attaching diagnostics helps the support team fix this faster.';
/** Typing label while the knowledge base is searched. */
export const SEARCH_LABEL = 'Searching the knowledge base...';
/** Asked when the knowledge base has no answer or the article did not fix it. */
export const TICKET_QUESTION =
  "I couldn't find a solution in the knowledge base. Do you want me to create a support ticket?";

/** Label of the simulated agent, shown in the UI. */
export const ASSISTANT_LABEL = 'AI assistant';
/** Bot reply delay in ms before fast-mode scaling. */
export const BOT_DELAY_MS = 600;

export type EtaState = 'on-track' | 'overdue' | 'none';

export type ChatCard =
  | { type: 'solution'; articleId: string; title: string; steps: string[] }
  | { type: 'draft' }
  | { type: 'diagnostics' }
  | {
      type: 'captured';
      items: { fileName: string; kind: string; sizeBytes: number; previewUrl?: string }[];
      notes: string[];
    }
  | { type: 'created'; ticketId: string; priority: AiPriority; team: string; etaAt: string }
  | {
      type: 'status';
      ticketId: string;
      title: string;
      status: string;
      team: string;
      etaManual: boolean;
      priority: AiPriority;
      etaAt: string | null;
      etaState: EtaState;
      latestFix: string | null;
      fixVersion?: string | null;
    }
  | { type: 'tickets'; items: { id: string; title: string; status: string; priority: AiPriority }[] }
  | { type: 'comments'; ticketId: string }
  | { type: 'commentComposer'; ticketId: string }
  | { type: 'openReports' };

export interface ChatMessage {
  id: number;
  from: 'bot' | 'user';
  text: string;
  card?: ChatCard;
  chips?: string[];
}

/** The ticket the assistant has drafted from the chat. Editable before submit. */
export interface TicketDraft {
  title: string;
  description: string;
  category: TicketCategory;
  priority: TicketPriority;
  team: AiRisk['suggestedTeam'];
  teamName: string;
  risk: AiRisk;
  etaHours: number;
  etaAt: string;
  attachmentCount: number;
}

type Step =
  | 'idle'
  | 'diagnostics'
  | 'issue'
  | 'clarify'
  | 'solution'
  | 'confirm'
  | 'draft'
  | 'done';
const COMMENT_RE = /^\s*add (?:a )?comment(?:\s+(?:to|on)\s+(SR-\d{4}-\d{3}))?\s*[:\-]?\s*([\s\S]*)$/i;
const SHOW_COMMENTS_RE = /^\s*(?:show |view )?comments?(?:\s+(?:for|on|of)\s+(SR-\d{4}-\d{3}))?\s*$/i;
type Question = 'detail';

const CHIPS = {
  noError: ['No error message'],
  solution: ['This fixed it', 'Still not working'],
  ticket: ['Yes, create a ticket', 'No, thanks'],
  draft: ['Submit', 'Edit details', 'Cancel'],
  home: ['Report another issue'],
  waiting: ['Confirm fix', 'Still broken'],
} as const;

const AREAS = ['legal hold', 'matters', 'interviews', 'login', 'reports', 'export', 'upload'];
const STATUS_RE =
  /\b(status of|status|my tickets|my reports|eta|when will|who is working|working on it)\b|\bSR-\d{4}-\d{3}\b/i;
const CODE_RE = /\bE-\d{3,5}\b/i;
const FREQ_RE = /\b(always|every time|constantly|intermittent\w*|sometimes|randomly|once|again|daily|often)\b/i;
const WHEN_RE = /\b(today|yesterday|since|this morning|last week|after|started|ago)\b/i;

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

function priorityFromTicket(t: Ticket): AiPriority {
  if (t.aiRisk) return t.aiRisk.priority;
  return ({ Critical: 'P1', High: 'P2', Medium: 'P3', Low: 'P4' } as const)[t.priority];
}

/**
 * Simulated conversational agent. Rule and keyword based; there is no real AI.
 * Bot replies are queued with a short typing delay; await `idle()` to wait for them.
 */
@Injectable({ providedIn: 'root' })
export class AiAssistantService {
  private readonly knowledge = inject(MockKnowledgeService);
  private readonly reports = inject(MockReportService);
  private readonly store = inject(ReportDraftStore);
  private readonly auth = inject(AuthSessionService);
  private readonly lifecycle = inject(TicketLifecycleService);
  private readonly risk = inject(RiskAnalysisService);
  private readonly settings = inject(DemoSettingsService);
  private readonly contextCapture = inject(ContextCaptureService);
  /** True when the user left 'Recent actions' on (shared or skipped). */
  private actionsOn = false;

  private readonly _messages = signal<ChatMessage[]>([]);
  private readonly _typing = signal(false);
  private readonly _typingLabel = signal<string | null>(null);
  /** Text for the typing indicator while a specific step runs (e.g. the KB search), or null. */
  readonly typingLabel = this._typingLabel.asReadonly();
  private readonly _draft = signal<TicketDraft | null>(null);
  private readonly _editing = signal(false);
  private readonly _diagnosticsOpen = signal(false);
  private readonly _statusMessages = signal<ChatMessage[]>([]);
  private readonly _diagMessageId = signal<number | null>(null);
  private readonly _composer = signal<{ ticketId: string; messageId: number } | null>(null);
  private readonly attachmentStore = inject(AttachmentStoreService);

  /** The open inline comment composer (which message holds it), or null. */
  readonly composer = this._composer.asReadonly();
  readonly label = ASSISTANT_LABEL;
  readonly messages = this._messages.asReadonly();
  /** Messages of the My reports status thread. */
  readonly statusMessages = this._statusMessages.asReadonly();
  /** The message that holds the live diagnostics card. */
  readonly diagnosticsMessageId = this._diagMessageId.asReadonly();
  readonly typing = this._typing.asReadonly();
  /** The current ticket draft, or null. The `draft` card renders this. */
  readonly draft = this._draft.asReadonly();
  /** True while the optional quick edit of the draft is open. */
  readonly editing = this._editing.asReadonly();
  /** True while the in-chat diagnostics consent card is waiting for the user. */
  readonly diagnosticsOpen = this._diagnosticsOpen.asReadonly();

  private step: Step = 'idle';
  private nextId = 1;
  private chain: Promise<void> = Promise.resolve();
  private issue = '';
  private extra: string[] = [];
  private questions: Question[] = [];
  private current: Question | null = null;
  private articleId: string | null = null;
  private tried = false;
  private pendingTicketId: string | null = null;
  private selectedTicketId: string | null = null;
  private thread: Thread = 'report';
  private composerThread: Thread = 'report';
  private statusRejecting = false;

  /** Resolves when all queued bot replies have been posted. */
  idle(): Promise<void> {
    return this.chain;
  }

  /** Starts report mode (no-op when a conversation exists unless `force`): one greeting and the composer. */
  start(force = false): void {
    if (this._messages().length > 0 && !force) {
      return;
    }
    this.clear();
    this.beginFlow(true);
  }
  /** "Start over": clears the chat and greets again. */
  reset(): void {
    this.start(true);
  }

  /** Sends a user message (typed text or a chip label) in the report chat. */
  send(text: string): void {
    const t = text?.trim() ?? '';
    if (t === '') {
      return;
    }
    if (this._messages().length === 0) {
      this.start();
    }
    this.push({ from: 'user', text: t });
    this.handle(t);
  }

  /** Sends a user message in the My reports status thread. */
  askStatus(text: string): void {
    const t = text?.trim() ?? '';
    if (t === '') {
      return;
    }
    this.withThread('status', () => {
      this.push({ from: 'user', text: t });
      this.handleStatusThread(t);
    });
  }

  private withThread<T>(t: Thread, fn: () => T): T {
    const prev = this.thread;
    this.thread = t;
    try {
      return fn();
    } finally {
      this.thread = prev;
    }
  }
  /** Same as `send`; call with a chip label. */
  choose(label: string): void {
    this.send(label);
  }

  toggleEdit(): void {
    this._editing.update((v) => !v);
  }

  /** Quick edit of the draft's title and description. */
  updateDraft(patch: Partial<Pick<TicketDraft, 'title' | 'description'>>): void {
    this._draft.update((d) => (d ? { ...d, ...patch } : d));
  }

  submitDraft(): void {
    this.send('Submit');
  }

  cancelDraft(): void {
    this.send('Cancel');
  }

  // ---- routing ----

  private handle(text: string): void {
    if (/^(start over|restart|reset)$/i.test(text)) {
      this.chain = this.chain.then(() => this.start(true));
      return;
    }
    switch (this.step) {
      case 'diagnostics':
        this.say('Please use Share and continue or Skip in the diagnostics card above.');
        return;
      case 'draft':
        return this.handleDraft(text);
      case 'solution':
        return this.handleSolution(text);
      case 'confirm':
        return this.handleConfirm(text);
      case 'clarify':
        if (!STATUS_RE.test(text) || this.current) {
          return this.handleAnswer(text);
        }
        break;
      default:
        break;
    }
    if (this.isStatusIntent(text)) {
      return this.hintReports();
    }
    if (/^report (?:another|an) issue$/i.test(text)) {
      return this.beginFlow(false);
    }
    if (this.step === 'issue' || this.step === 'done' || this.step === 'idle') {
      if (text.length < 8 && !CODE_RE.test(text)) {
        this.say('Could you describe the issue in a bit more detail?');
        return;
      }
      return this.searchKnowledge(text);
    }
    this.fallback();
  }

  private handleStatusThread(text: string): void {
    if (this.statusRejecting) {
      return this.doReject(text);
    }
    const cm = COMMENT_RE.exec(text);
    if (cm) {
      return this.beginComment(cm[1]?.toUpperCase() ?? null, cm[2]?.trim() ?? '');
    }
    const sm = SHOW_COMMENTS_RE.exec(text);
    if (sm) {
      return this.beginShowComments(sm[1]?.toUpperCase() ?? null);
    }
    if (/^(confirm fix|still broken)$/i.test(text) && this.pendingTicketId) {
      return /^confirm/i.test(text) ? this.doConfirm() : this.askReject();
    }
    if (/^(my tickets|check status of an existing issue)$/i.test(text) || STATUS_RE.test(text)) {
      return this.handleStatus(text);
    }
    this.fallback();
  }

  private isStatusIntent(text: string): boolean {
    return (
      COMMENT_RE.test(text) ||
      SHOW_COMMENTS_RE.test(text) ||
      STATUS_RE.test(text) ||
      /^check status of an existing issue$/i.test(text)
    );
  }

  /** The New report tab does not answer status questions; it points to My reports. */
  private hintReports(): void {
    this.say('Ticket status, ETA and comments are in My reports.', undefined, { type: 'openReports' });
  }

  // ---- report flow ----

  /** Opens report mode: one greeting, then the focused composer. */
  private beginFlow(immediate: boolean): void {
    this.store.reset();
    this.step = 'issue';
    this._diagnosticsOpen.set(false);
    const post = (): void => {
      this.post(GREETING);
    };
    if (immediate) {
      post();
    } else {
      this.enqueue(post);
    }
  }

  /** After the description: search the approved knowledge base, then offer the article or ask about a ticket. */
  private searchKnowledge(text: string): void {
    this.issue = text;
    this.extra = [];
    this.questions = [];
    this.current = null;
    this.articleId = null;
    this.tried = false;
    this.step = 'issue';
    this.enqueue(() => {
      const hit = this.knowledge.search(this.issue).find((r) => r.level === 'high');
      if (hit) {
        this.articleId = hit.article.id;
        this.step = 'solution';
        this.post(`I found a knowledge article that may help: ${hit.article.title}.`, [...CHIPS.solution], {
          type: 'solution',
          articleId: hit.article.id,
          title: hit.article.title,
          steps: [...hit.article.workaround],
        });
      } else {
        this.askTicket();
      }
    }, SEARCH_LABEL);
  }

  /** Asks whether to create a ticket. Diagnostics are never requested before a yes. */
  private askTicket(): void {
    this.step = 'confirm';
    this.post(TICKET_QUESTION, [...CHIPS.ticket]);
  }

  private handleConfirm(text: string): void {
    if (/^(yes\b|y$|yeah|yep|sure|ok\b|okay|please do)/i.test(text)) {
      this.askDiagnostics();
    } else if (/^(no\b|n$|nope|nah|cancel)/i.test(text)) {
      this.enqueue(() => {
        this.step = 'done';
        this.post('No problem. You can describe another issue any time.', [...CHIPS.home]);
      });
    } else {
      this.say(TICKET_QUESTION, [...CHIPS.ticket]);
    }
  }

  /** After the user agrees to a ticket: thanks, then the in-chat diagnostics card. */
  private askDiagnostics(): void {
    this.step = 'diagnostics';
    this._diagnosticsOpen.set(true);
    this.enqueue(() => {
      this._diagMessageId.set(this.post(DIAG_PROMPT, undefined, { type: 'diagnostics' }));
    });
  }

  private postCaptured(attachments: DiagnosticAttachment[], notes: string[]): void {
    this.post(attachments.length ? 'Diagnostics attached.' : 'No diagnostics attached.', undefined, {
      type: 'captured',
      items: attachments.map((a) => ({
        fileName: a.fileName,
        kind: a.kind,
        sizeBytes: a.sizeBytes,
        ...(a.kind === 'screenshot' && a.previewUrl ? { previewUrl: a.previewUrl } : {}),
      })),
      notes,
    });
  }

  /** Called by the diagnostics card after Share and continue or Skip. Posts the summary and continues the flow. */
  completeDiagnostics(attachments: DiagnosticAttachment[], notes: string[] = [], actionsOn = false): void {
    if (this.step !== 'diagnostics') return;
    this.actionsOn = actionsOn;
    this._diagnosticsOpen.set(false);
    this.enqueue(() => this.postCaptured(attachments, notes));
    this.beginReport(this.issue);
  }

  private beginReport(text: string): void {
    this.issue = text;
    this.extra = [];
    this.questions = [];
    if (!CODE_RE.test(text) && !WHEN_RE.test(text)) this.questions.push('detail');
    this.step = 'clarify';
    this.ask();
  }

  private ask(): void {
    const q = this.questions.shift() ?? null;
    this.current = q;
    if (!q) {
      return this.afterClarify();
    }
    this.say('Any error message, or when did it start?', [...CHIPS.noError]);
  }

  private handleAnswer(text: string): void {
    const q = this.current;
    if (q === 'detail' && !/^no error message$/i.test(text)) {
      this.extra.push(text);
    }
    this.ask();
  }

  private afterClarify(): void {
    this.current = null;
    this.createDraft();
  }

  private handleSolution(text: string): void {
    if (/fixed/i.test(text)) {
      const draft: ReportDraft = {
        ...this.store.draft(),
        description: this.issue,
        selectedArticleId: this.articleId,
      };
      this.enqueue(() => {
        const rec = this.reports.markSelfResolved(draft);
        this.store.reset();
        this.step = 'done';
        this.post(`Glad that helped. No ticket was created (about ${rec.minutesSaved} minutes saved).`, [
          ...CHIPS.home,
        ]);
      });
    } else if (/still|not working|no\b/i.test(text)) {
      this.tried = true;
      this.enqueue(() => this.askTicket());
    } else {
      this.say('Did the article fix it?', [...CHIPS.solution]);
    }
  }

  private createDraft(): void {
    this.enqueue(() => {
      const text = [this.issue, ...this.extra].join(' ');
      const category = this.categoryFor(text);
      const attachments = this.store.draft().attachments;
      const blocking = inferBlocking(text);
      const affected = inferAffected(text);
      const analysis = this.risk.analyse({
        description: text,
        blocking,
        affected,
        category,
        attachments,
      });
      const code = CODE_RE.exec(text)?.[0].toUpperCase() ?? 'None reported';
      const area = AREAS.find((a) => text.toLowerCase().includes(a)) ?? 'General';
      const freq = FREQ_RE.exec(text)?.[0] ?? 'Not stated';
      const impact = `${blocking ? 'Blocking' : 'Not stated'}; affects ${
        { me: 'one user', team: 'a team', everyone: 'everyone in the organisation' }[affected ?? 'me']
      }`;
      let description = [
        `Summary: ${this.issue}`,
        ...(this.tried && this.articleId ? [`Tried ${this.articleId}: did not fix`] : []),
        `Context from chat: ${this.extra.length ? this.extra.join('; ') : 'None provided'} (area: ${area})`,
        `Error: ${code}`,
        `Impact: ${impact}`,
        `Frequency: ${freq}`,
      ]
        .join('\n')
        .slice(0, 2000);
      // Shared actions come from the attachment; on Skip with the option left on, read the live buffer.
      let steps = actionLinesOf(attachments).slice(-5);
      if (!steps.length && this.actionsOn) {
        steps = this.contextCapture.actionSteps(5);
      }
      if (steps.length) {
        description += '\n\nRecent actions (steps to reproduce):\n' + steps.map((s, i) => `${i + 1}. ${s}`).join('\n');
      }
      let title = this.issue.split(/[.!?\n]/)[0].trim().slice(0, 120);
      if (title.length < 5) title = `Issue report: ${category}`;
      const team = analysis.risk.suggestedTeam;
      this._draft.set({
        title,
        description,
        category,
        priority: analysis.risk.severity as TicketPriority,
        team,
        teamName: teamName(team),
        risk: analysis.risk,
        etaHours: analysis.etaHours,
        etaAt: analysis.etaAt,
        attachmentCount: attachments.length,
      });
      this._editing.set(false);
      this.store.selectArticle(this.tried ? this.articleId : null);
      this.step = 'draft';
      this.post(
        `I could not resolve this from the knowledge base, so I drafted a ticket: ${analysis.risk.priority}, ${teamName(team)}.`,
        [...CHIPS.draft],
        { type: 'draft' },
      );
    });
  }

  private handleDraft(text: string): void {
    if (/^submit$/i.test(text)) {
      const d = this._draft();
      if (!d) return;
      this.enqueue(async () => {
        const conv = this.transcript();
        const ticket = await firstValueFrom(
          this.reports.createTicket(
            { subject: d.title, description: d.description, priority: d.priority, category: d.category },
            this.store.draft(),
            {
              team: d.team,
              aiRisk: d.risk,
              etaHours: d.etaHours,
              etaAt: d.etaAt,
              conversation: conv,
            },
          ),
        );
        this._draft.set(null);
        this._editing.set(false);
        this.store.reset();
        this.step = 'done';
        this.post(
          `Ticket ${ticket.id} created. Priority ${d.risk.priority}, team ${d.teamName}, ETA ${new Date(d.etaAt).toUTCString()}. Support has been notified.`,
          [...CHIPS.home],
          { type: 'created', ticketId: ticket.id, priority: d.risk.priority, team: d.teamName, etaAt: d.etaAt },
        );
      });
    } else if (/^edit details$/i.test(text)) {
      this._editing.update((v) => !v);
      this.say('You can edit the title and description in the draft card.', [...CHIPS.draft]);
    } else if (/^cancel$/i.test(text)) {
      this._draft.set(null);
      this._editing.set(false);
      this.step = 'done';
      this.say('Draft cancelled. No ticket was created.', [...CHIPS.home]);
    } else {
      this.say('Submit, edit or cancel the draft?', [...CHIPS.draft]);
    }
  }

  // ---- status flow ----

  private handleStatus(text: string): void {
    const tickets = this.clientTickets();
    if (/^(my tickets|check status of an existing issue)$/i.test(text) || (/\bmy (tickets|reports)\b/i.test(text) && !/SR-/i.test(text))) {
      this.say(
        tickets.length ? 'Here are your tickets.' : 'You have no tickets yet.',
        tickets.slice(0, 4).map((t) => t.id),
        tickets.length
          ? {
              type: 'tickets',
              items: tickets.map((t) => ({
                id: t.id,
                title: t.title,
                status: t.status,
                priority: priorityFromTicket(t),
              })),
            }
          : undefined,
      );
      return;
    }
    const id = /\bSR-\d{4}-\d{3}\b/i.exec(text)?.[0].toUpperCase();
    let ticket = id ? this.reports.getTicket(id) : undefined;
    if (id && (!ticket || ticket.organisationId !== this.auth.currentClient().organisationId)) {
      this.say(`I could not find ticket ${id} in your organisation.`, [...CHIPS.home]);
      return;
    }
    if (!ticket) {
      const active = tickets.filter((t) => t.status !== 'Resolved');
      if (active.length === 1) {
        ticket = active[0];
      } else {
        this.say(
          active.length ? 'Which ticket do you mean?' : 'You have no open tickets.',
          active.slice(0, 4).map((t) => t.id),
        );
        return;
      }
    }
    this.statusReply(ticket);
  }

  private statusReply(ticket: Ticket): void {
    const now = this.lifecycle.now().getTime();
    const etaState: EtaState = !ticket.etaAt
      ? 'none'
      : ticket.status !== 'Resolved' && Date.parse(ticket.etaAt) < now
        ? 'overdue'
        : 'on-track';
    const fixes = ticket.comments.filter((c) => c.kind === 'fix');
    const latestFix =
      ticket.status === 'Resolved' && ticket.resolution
        ? ticket.resolution.fix
        : fixes.length
          ? fixes[fixes.length - 1].body
          : null;
    const fixVersion = ticket.status === 'Resolved' ? (ticket.resolution?.fixVersion ?? null) : null;
    const waiting = ticket.status === 'Waiting for Customer';
    this.pendingTicketId = waiting ? ticket.id : null;
    this.selectedTicketId = ticket.id;
    const eta = ticket.etaAt
      ? `ETA ${new Date(ticket.etaAt).toUTCString()}${ticket.etaSource === 'manual' ? ' (updated by support)' : ''} (${etaState === 'overdue' ? 'overdue' : 'on track'})`
      : 'No ETA set';
    this.say(
      `${ticket.id} is ${ticket.status}. Assigned to: ${clientTeamLabel(ticket.team)}. ${eta}.`,
      waiting ? [...CHIPS.waiting] : [...CHIPS.home],
      {
        type: 'status',
        ticketId: ticket.id,
        title: ticket.title,
        status: ticket.status,
        team: clientTeamLabel(ticket.team),
        etaManual: ticket.etaSource === 'manual',
        priority: priorityFromTicket(ticket),
        etaAt: ticket.etaAt ?? null,
        etaState,
        latestFix,
        fixVersion,
      },
    );
  }

  private beginComment(id: string | null, body: string): void {
    const ticketId = id ?? this.selectedTicketId;
    if (!ticketId) {
      this.say('Which ticket? Try "add a comment to SR-2026-001: your text".', [...CHIPS.home]);
      return;
    }
    if (body) {
      return this.doComment(ticketId, body);
    }
    this.openComposer(ticketId);
  }

  private beginShowComments(id: string | null): void {
    const ticketId = id ?? this.selectedTicketId;
    if (!ticketId) {
      this.say('Which ticket? Try "show comments for SR-2026-001".', [...CHIPS.home]);
      return;
    }
    this.showComments(ticketId);
  }

  private ownTicket(id: string): Ticket | undefined {
    const t = this.reports.getTicket(id);
    return t && t.organisationId === this.auth.currentClient().organisationId ? t : undefined;
  }

  /** Posts the inline comment timeline card for a ticket. */
  showComments(id: string, thread: Thread = this.thread): void {
    this.selectedTicketId = id;
    this.withThread(thread, () => this.enqueue(() => {
      if (!this.ownTicket(id)) {
        this.post(`I could not find ticket ${id} in your organisation.`, [...CHIPS.home]);
        return;
      }
      this.post(`Here are the comments on ${id}.`, [...CHIPS.home], { type: 'comments', ticketId: id });
    }));
  }

  /** Posts the inline add-comment composer card for a ticket. */
  openComposer(id: string, thread: Thread = this.thread): void {
    this.selectedTicketId = id;
    this.composerThread = thread;
    this.withThread(thread, () => this.enqueue(() => {
      const t = this.ownTicket(id);
      if (!t) {
        this.post(`I could not find ticket ${id} in your organisation.`, [...CHIPS.home]);
        return;
      }
      if (t.status === 'Resolved') {
        this.post(`${id} is resolved. Report a new issue if the problem returns.`, [...CHIPS.home]);
        return;
      }
      const mid = this.post(`What would you like to say on ${id}?`, undefined, {
        type: 'commentComposer',
        ticketId: id,
      });
      this._composer.set({ ticketId: id, messageId: mid });
    }));
  }

  /** Closes the composer without posting. */
  cancelComposer(): void {
    this._composer.set(null);
  }

  /** Posts a client comment from the composer card. Returns an error message, or null on success. */
  async submitComment(id: string, body: string, file: File | null = null): Promise<string | null> {
    const attachments: DiagnosticAttachment[] = [];
    if (file && body.trim() !== '') {
      const attId = `att-cmt-${Date.now().toString(36)}`;
      if (await this.attachmentStore.put(attId, file, file.name, file.type)) {
        attachments.push({
          id: attId,
          kind: 'screenshot',
          fileName: file.name,
          sizeBytes: file.size,
          capturedAt: new Date().toISOString(),
          mimeType: file.type,
          meta: {},
          simulated: false,
          stored: true,
        });
      }
    }
    const res = this.lifecycle.addClientComment(this.auth.currentClient(), id, body, attachments);
    if (!res.ok) {
      return res.error;
    }
    this._composer.set(null);
    this.withThread(this.composerThread, () =>
      this.enqueue(() => {
        this.post(`Comment added to ${id}. The support team has been notified.`, [...CHIPS.home]);
      }),
    );
    return null;
  }

  private doComment(id: string | null, body: string): void {
    if (!id) {
      return this.fallback();
    }
    this.enqueue(() => {
      const res = this.lifecycle.addClientComment(this.auth.currentClient(), id, body);
      this.post(res.ok ? `Comment added to ${id}. The support team has been notified.` : res.error, [
        ...CHIPS.home,
      ]);
    });
  }

  private doConfirm(): void {
    const id = this.pendingTicketId;
    if (!id) return;
    this.enqueue(() => {
      const res = this.lifecycle.applyAction(this.auth.currentClient(), id, { type: 'confirmFix' });
      if (res.ok) this.pendingTicketId = null;
      this.post(res.ok ? `Thanks. ${id} is now Resolved.` : (res.error ?? 'That did not work.'), [
        ...CHIPS.home,
      ]);
    });
  }

  private askReject(): void {
    this.statusRejecting = true;
    this.say('Sorry about that. What is still wrong?');
  }

  private doReject(reason: string): void {
    const id = this.pendingTicketId;
    this.statusRejecting = false;
    if (!id) {
      return this.fallback();
    }
    this.enqueue(() => {
      const res = this.lifecycle.applyAction(this.auth.currentClient(), id, { type: 'rejectFix', reason });
      if (res.ok) this.pendingTicketId = null;
      this.post(res.ok ? `Thanks. I reopened ${id} for the team.` : (res.error ?? 'That did not work.'), [
        ...CHIPS.home,
      ]);
    });
  }

  private fallback(): void {
    this.say('I am not sure I understood. You can report an issue or ask about a ticket.', [...CHIPS.home]);
  }

  // ---- helpers ----

  private clientTickets(): Ticket[] {
    const org = this.auth.currentClient().organisationId;
    return this.reports.tickets().filter((t) => t.organisationId === org);
  }

  private categoryFor(text: string): TicketCategory {
    const t = text.toLowerCase();
    if (/log ?in|sign in|password|sso|unauthori/.test(t)) return 'Authentication';
    if (/permission|access denied|forbidden/.test(t)) return 'Access';
    if (/upload/.test(t)) return 'Uploads';
    if (/slow|dashboard|spinner|performance/.test(t)) return 'Performance';
    if (/missing|record|duplicate|data/.test(t)) return 'Data';
    if (/api|timeout|sync|connect|E-\d+/i.test(t)) return 'Connectivity';
    return 'General';
  }

  private transcript(): TicketConversation {
    const messages = this._messages().map((m) => ({ from: m.from, text: m.text }));
    const first = messages.find((m) => m.from === 'user')?.text ?? this.issue;
    return { summary: first.slice(0, 200), messages };
  }

  private clear(): void {
    this._messages.set([]);
    this._statusMessages.set([]);
    this._diagMessageId.set(null);
    this.statusRejecting = false;
    this.thread = 'report';
    this._draft.set(null);
    this._editing.set(false);
    this._diagnosticsOpen.set(false);
    this.step = 'idle';
    this.issue = '';
    this.extra = [];
    this.questions = [];
    this.current = null;
    this.articleId = null;
    this.tried = false;
    this.pendingTicketId = null;
    this.selectedTicketId = null;
    this._composer.set(null);
  }

  private push(m: Omit<ChatMessage, 'id'>): number {
    const id = this.nextId++;
    (this.thread === 'status' ? this._statusMessages : this._messages).update((l) => [...l, { ...m, id }]);
    return id;
  }

  private post(text: string, chips?: string[], card?: ChatCard): number {
    if (this.thread === 'status') {
      chips = chips?.filter((c) => c !== 'Report another issue');
    }
    return this.push({
      from: 'bot',
      text,
      ...(card ? { card } : {}),
      ...(chips?.length ? { chips } : {}),
    });
  }

  private say(text: string, chips?: string[], card?: ChatCard): void {
    this.enqueue(() => {
      this.post(text, chips, card);
    });
  }

  /** Runs `fn` after a typing delay, strictly after earlier queued work. */
  private enqueue(fn: () => void | Promise<void>, label: string | null = null): void {
    const th = this.thread;
    this.chain = this.chain.then(async () => {
      this._typingLabel.set(label);
      this._typing.set(true);
      try {
        await sleep(this.settings.delay(BOT_DELAY_MS));
        this.thread = th;
        await fn();
      } catch (err) {
        this.post(err instanceof Error ? err.message : 'Something went wrong.', [...CHIPS.home]);
      } finally {
        this.thread = 'report';
        this._typingLabel.set(null);
        this._typing.set(false);
      }
    });
  }
}
