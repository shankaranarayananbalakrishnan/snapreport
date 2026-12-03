import { Injectable, Injector, Signal, computed, inject, signal } from '@angular/core';
import { Observable, concat, defer, from, map, of, switchMap, throwError, timer } from 'rxjs';
import { LiveScreenshot, ScreenCaptureService } from './screen-capture.service';
import {
  buildActionsAttachment,
  buildRealHarAttachment,
  buildScreenshotAttachment,
  buildVideoAttachment,
} from '../data/mock-diagnostics';
import { NetworkRecorderService } from './network-recorder.service';
import { RecordingResult, ScreenRecorderService } from './screen-recorder.service';
import { AttachmentStoreService } from './attachment-store.service';
import { retainBlobUrl, revokeAllRetained } from './blob-urls';
import { buildSeedTickets } from '../data/mock-tickets';
import {
  CaptureProgress,
  ConsentChoice,
  DemoStats,
  DiagnosticAttachment,
  ReportDraft,
  SelfResolutionRecord,
} from '../models/report.model';
import { Ticket, TicketExtras, TicketForm, TicketStatus } from '../models/ticket.model';
import { AuthSessionService } from './auth-session.service';
import { ContextCaptureService } from './context-capture.service';
import { DemoSettingsService } from './demo-settings.service';
import { KbCurationService } from './kb-curation.service';
import { LegalHoldService } from './legal-hold.service';
import { KnowledgeRepositoryService } from './knowledge-repository.service';
import { MockKnowledgeService } from './mock-knowledge.service';
import { NotificationService } from './notification.service';
import { STATS_KEY, TICKETS_KEY, loadJson, onStorageChange, saveJson } from './persistence';
import { ReportDraftStore } from './report-draft.store';
import { TicketLifecycleService } from './ticket-lifecycle.service';

export const TICKET_YEAR = 2026;
export const CAPTURE_STEP_MS = 700;
export const CREATE_TICKET_DELAY_MS = 1000;
/** Flat fictional support wait time added to the article resolution minutes (demo metric). */
export const SUPPORT_WAIT_MINUTES = 40;

export const TICKET_STATUSES: readonly TicketStatus[] = [
  'Open',
  'In Progress',
  'Waiting for Customer',
  'Resolved',
];

const ID_PATTERN = new RegExp(`^SR-${TICKET_YEAR}-(\\d+)$`);

const EMPTY_STATS: DemoStats = { ticketsAvoided: 0, minutesSaved: 0 };

/** Returns the next ticket ID: one more than the highest existing sequence for the year. */
export function nextTicketId(tickets: readonly { id: string }[]): string {
  let max = 0;
  for (const t of tickets) {
    const m = ID_PATTERN.exec(t.id);
    if (m) {
      max = Math.max(max, Number(m[1]));
    }
  }
  return `SR-${TICKET_YEAR}-${String(max + 1).padStart(3, '0')}`;
}

function isTicketArray(value: unknown): value is Ticket[] {
  return (
    Array.isArray(value) &&
    value.every(
      (t) =>
        t !== null &&
        typeof t === 'object' &&
        typeof t.id === 'string' &&
        Array.isArray(t.attachments) &&
        Array.isArray(t.statusHistory),
    )
  );
}

function isStats(value: unknown): value is DemoStats {
  const v = value as DemoStats | null;
  return (
    v !== null &&
    typeof v === 'object' &&
    Number.isFinite(v.ticketsAvoided) &&
    Number.isFinite(v.minutesSaved)
  );
}

function removeAllSnapreportKeys(): void {
  try {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key?.startsWith('snapreport.')) {
        keys.push(key);
      }
    }
    keys.forEach((k) => localStorage.removeItem(k));
  } catch (err) {
    console.warn('[SnapReport] Could not clear snapreport.* keys from localStorage.', err);
  }
}

@Injectable({ providedIn: 'root' })
export class MockReportService {
  private readonly store = inject(ReportDraftStore);
  private readonly knowledge = inject(MockKnowledgeService);
  private readonly settings = inject(DemoSettingsService);
  private readonly auth = inject(AuthSessionService);
  private readonly notifications = inject(NotificationService);
  private readonly kb = inject(KnowledgeRepositoryService);
  private readonly contextCapture = inject(ContextCaptureService);
  private readonly screen = inject(ScreenCaptureService);
  private readonly recorder = inject(ScreenRecorderService);
  private readonly network = inject(NetworkRecorderService);
  private readonly attachmentStore = inject(AttachmentStoreService);
  /** Lazy lookup: KbCurationService depends on this service. */
  private readonly injector = inject(Injector);

  private readonly _tickets = signal<Ticket[]>(this.loadTickets());
  private readonly _stats = signal<DemoStats>(this.loadStats());
  private readonly _lastCreatedId = signal<string | null>(null);
  private resolutionCount = 0;

  /** Tickets, newest first. */
  readonly tickets = this._tickets.asReadonly();
  readonly stats = this._stats.asReadonly();
  readonly ticketCount = computed(() => this._tickets().length);
  /** ID of the ticket created in the current session, used for row highlighting. */
  readonly lastCreatedTicketId = this._lastCreatedId.asReadonly();

  constructor() {
    this.notifications.reconcile(this._tickets());
    onStorageChange(TICKETS_KEY, () => {
      const previous = new Map(
        this._tickets().flatMap((t) => t.attachments.map((a) => [a.id, a] as const)),
      );
      // Keep in-memory preview URLs that are stripped from the persisted copy.
      this._tickets.set(
        this.loadTickets().map((t) => ({
          ...t,
          attachments: t.attachments.map((a) => {
            const old = previous.get(a.id);
            return old && !a.previewUrl && old.previewUrl
              ? { ...a, previewUrl: old.previewUrl, ...(old.harJson ? { harJson: old.harJson } : {}) }
              : a;
          }),
        })),
      );
    });
  }

  getTickets(): Signal<Ticket[]> {
    return this.tickets;
  }

  getTicket(id: string): Ticket | undefined {
    return this._tickets().find((t) => t.id === id);
  }

  /**
   * Simulates diagnostic capture. Errors without storing anything when no kind is consented.
   * Percent is non-decreasing and ends at 100. Unsubscribing cancels pending timers.
   */
  captureDiagnostics(consent: ConsentChoice): Observable<CaptureProgress> {
    return defer(() => {
      if (!consent.screenshot && !consent.har && !consent.video && !consent.actions) {
        return throwError(() => new Error('Consent to at least one diagnostic is required.'));
      }
      const labels: string[] = [];
      if (consent.screenshot) {
        labels.push('Preparing screenshot...');
      }
      if (consent.har) {
        labels.push(
          this.network.entryCount > 0
            ? 'Packaging network log captured from this page...'
            : 'Packaging network activity summary...',
        );
      }
      if (consent.video) {
        labels.push('Screen recording finished...');
      }
      if (consent.actions) {
        labels.push('Packaging recent actions...');
      }
      labels.push('Finalising attachments...');

      const snapshot: ConsentChoice = {
        screenshot: consent.screenshot,
        har: consent.har,
        ...(consent.video ? { video: true } : {}),
        ...(consent.actions ? { actions: true } : {}),
      };
      const grab$ = consent.screenshot
        ? defer(() => from(this.screen.capture()))
        : of<LiveScreenshot | null>(null);
      return grab$.pipe(
        switchMap((live) =>
          (consent.video ? this.recorder.record() : of<RecordingResult | null>(null)).pipe(
            switchMap((rec) => this.runCapture(snapshot, labels, live, rec)),
          ),
        ),
      );
    });
  }

  private runCapture(
    snapshot: ConsentChoice,
    labels: string[],
    live: LiveScreenshot | null,
    rec: RecordingResult | null,
  ): Observable<CaptureProgress> {
    {
      if (live) {
        labels[0] = 'Live screenshot captured...';
      }
      const steps = labels.map((label, i) =>
        timer(this.settings.delay(CAPTURE_STEP_MS)).pipe(
          map(
            (): CaptureProgress => ({
              percent: Math.round((100 * (i + 1)) / labels.length),
              label,
            }),
          ),
        ),
      );
      const final$ = defer(() => {
        const now = new Date();
        const bundle: DiagnosticAttachment[] = [];
        // Reuse the redacted values from the share preview; raw text is never stored.
        const preview = this.contextCapture.buildSharePreview(snapshot);
        const withContext = (a: DiagnosticAttachment): DiagnosticAttachment => {
          const item = preview.items.find((i) => i.source === a.kind);
          return item
            ? {
                ...a,
                meta: { ...a.meta, redactedContext: item.redactedValue, redactionCount: item.redactionCount },
              }
            : a;
        };
        const notes: string[] = [];
        if (snapshot.screenshot) {
          if (live) {
            bundle.push(withContext(buildScreenshotAttachment(now, live)));
          } else {
            notes.push('Screenshot not captured. You can retry or upload an image.');
          }
        }
        if (snapshot.har) {
          const har = this.network.buildHar();
          if (har) {
            bundle.push(withContext(buildRealHarAttachment(har, now)));
          }
        }
        if (snapshot.video) {
          if (rec?.video) {
            bundle.push(buildVideoAttachment(rec.video, now));
          } else {
            notes.push(rec?.note ?? 'No video was recorded.');
          }
        }
        if (snapshot.actions) {
          const acts = this.contextCapture.buildActions();
          if (acts) {
            bundle.push(buildActionsAttachment(acts, now));
          } else {
            notes.push('No recent actions were recorded.');
          }
        }
        this.store.setConsentAndAttachments(snapshot, bundle);
        return of<CaptureProgress>({
          percent: 100,
          label: 'Done',
          bundle,
          ...(notes.length ? { notes } : {}),
        });
      });
      return concat(...steps, final$);
    }
  }

  removeAttachment(id: string): void {
    this.store.removeAttachment(id);
  }

  restoreLastRemoved(): void {
    this.store.restoreLastRemoved();
  }

  /** Records a self-resolution. Creates no ticket. */
  markSelfResolved(draft: ReportDraft): SelfResolutionRecord {
    const article = draft.selectedArticleId
      ? this.knowledge.getArticle(draft.selectedArticleId)
      : undefined;
    if (!article) {
      throw new Error('An article must be selected before marking the issue as resolved.');
    }
    const minutesSaved = article.estimatedResolutionMinutes + SUPPORT_WAIT_MINUTES;
    this.resolutionCount += 1;
    const record: SelfResolutionRecord = {
      id: `SRES-${String(this.resolutionCount).padStart(3, '0')}`,
      articleId: article.id,
      description: draft.description,
      resolvedAt: new Date().toISOString(),
      minutesSaved,
    };
    this._stats.update((s) => ({
      ticketsAvoided: s.ticketsAvoided + 1,
      minutesSaved: s.minutesSaved + minutesSaved,
    }));
    saveJson(STATS_KEY, this._stats());
    return record;
  }

  /** Creates a ticket after about 1 s (scaled by fast mode). Errors when the form is invalid. */
  createTicket(form: TicketForm, draft: ReportDraft, extras?: TicketExtras): Observable<Ticket> {
    const subject = form.subject?.trim() ?? '';
    const description = form.description?.trim() ?? '';
    if (
      subject.length < 5 ||
      subject.length > 120 ||
      description.length < 20 ||
      description.length > 2000 ||
      !form.priority ||
      !form.category
    ) {
      return throwError(() => new Error('Ticket form is invalid.'));
    }
    // priority is the requested priority; it seeds the Exterro-owned triage priority.
    // Capture attachments and suggestions at submission time.
    const attachments = draft.attachments.map((a) => structuredClone(a));
    // The submitted ticket keeps the video playable for the rest of the session.
    attachments.forEach((a) => retainBlobUrl(a.previewUrl));
    const suggestedArticleIds = draft.selectedArticleId
      ? [draft.selectedArticleId]
      : draft.searchResults.map((r) => r.article.id);

    return timer(this.settings.delay(CREATE_TICKET_DELAY_MS)).pipe(
      switchMap(() =>
        this.attachmentStore.available ? from(this.saveAttachments(attachments)) : of(undefined),
      ),
      map(() => {
        const now = new Date().toISOString();
        const client = this.auth.currentClient();
        const ticket: Ticket = {
          id: nextTicketId(this._tickets()),
          title: subject,
          description,
          category: form.category,
          priority: form.priority,
          status: 'Open',
          submittedAt: now,
          submittedBy: { name: client.name, email: client.email },
          attachments,
          suggestedArticleIds,
          statusHistory: [{ status: 'Open', at: now }],
          organisationId: client.organisationId,
          assigneeId: null,
          productVersion: '4.2.0',
          comments: [],
          internalNotes: [],
          reopenCount: 0,
          team: null,
          ...(extras ?? {}),
        };
        this._tickets.update((list) => [ticket, ...list]);
        this._lastCreatedId.set(ticket.id);
        this.persistTickets(this._tickets());
        this.notifications.notifySupport(ticket);
        return ticket;
      }),
    );
  }

  /** Ignores unknown IDs, invalid statuses and unchanged statuses. Other tickets are untouched. */
  updateStatus(id: string, status: TicketStatus): void {
    if (!TICKET_STATUSES.includes(status)) {
      return;
    }
    const current = this.getTicket(id);
    if (!current || current.status === status) {
      return;
    }
    const at = new Date().toISOString();
    this._tickets.update((list) =>
      list.map((t) =>
        t.id === id ? { ...t, status, statusHistory: [...t.statusHistory, { status, at }] } : t,
      ),
    );
    this.persistTickets(this._tickets());
  }

  /** Writes a patch onto one ticket (used by lifecycle and curation services). Returns the result, or undefined for an unknown ID. */
  updateTicket(id: string, patch: Partial<Omit<Ticket, 'id'>>): Ticket | undefined {
    let updated: Ticket | undefined;
    const next = this._tickets().map((t) => {
      if (t.id !== id) {
        return t;
      }
      updated = { ...t, ...patch, id };
      return updated;
    });
    if (updated) {
      this._tickets.set(next);
      this.persistTickets(next);
    }
    return updated;
  }

  /** Restores seed tickets and seed KB, clears stats, notifications, session and draft, and removes every snapreport.* key. Idempotent. */
  resetDemo(): void {
    this._tickets.set(buildSeedTickets());
    this._stats.set({ ...EMPTY_STATS });
    this._lastCreatedId.set(null);
    this.resolutionCount = 0;
    this.store.reset();
    revokeAllRetained();
    this.kb.reset();
    this.injector.get(KbCurationService).reset();
    this.injector.get(TicketLifecycleService).resetClock();
    this.injector.get(LegalHoldService).reset();
    this.notifications.clear();
    this.auth.signOut();
    removeAllSnapreportKeys();
    this.notifications.reconcile(this._tickets());
    void this.attachmentStore.clear();
  }

  /** Saves each attachment's binary to IndexedDB and flags it stored. Failures keep in-memory behaviour. */
  private async saveAttachments(list: DiagnosticAttachment[]): Promise<void> {
    for (const a of list) {
      try {
        let blob: Blob | undefined;
        if (a.harJson) {
          blob = new Blob([a.harJson], { type: 'application/json' });
        } else if (a.previewUrl && /^(data|blob):/.test(a.previewUrl)) {
          blob = await (await fetch(a.previewUrl)).blob();
        }
        if (blob && (await this.attachmentStore.put(a.id, blob, a.fileName, a.mimeType))) {
          a.stored = true;
        }
      } catch (err) {
        console.warn('[SnapReport] Could not store attachment', a.id, err);
      }
    }
  }

  /** Live screenshots are data URLs; strip them before saving so localStorage stays small. */
  private persistTickets(tickets: Ticket[]): void {
    saveJson(
      TICKETS_KEY,
      tickets.map((t) => ({
        ...t,
        attachments: t.attachments.map((a) => {
          if (!a.live && !a.stored) {
            return a;
          }
          // Drop data/object URLs and large HAR JSON; keep metadata only.
          const { previewUrl: _dropped, harJson: _har, ...rest } = a;
          return rest;
        }),
      })),
    );
  }

  private loadTickets(): Ticket[] {
    const stored = loadJson<unknown>(TICKETS_KEY, null);
    return isTicketArray(stored)
      ? stored.map((t) => ({ ...t, team: t.team ?? null }))
      : buildSeedTickets();
  }

  private loadStats(): DemoStats {
    const stored = loadJson<unknown>(STATS_KEY, null);
    return isStats(stored)
      ? { ticketsAvoided: stored.ticketsAvoided, minutesSaved: stored.minutesSaved }
      : { ...EMPTY_STATS };
  }
}

