import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';



import { DiagnosticAttachment } from '../../models/report.model';
import { AttachmentStoreService } from '../../services/attachment-store.service';
import { KnowledgeArticle } from '../../models/knowledge-article.model';
import { ClientTicketView } from '../../models/ticket-portal.model';
import { TicketStatus } from '../../models/ticket.model';
import { AuthSessionService } from '../../services/auth-session.service';
import { SnapReportPanelService } from '../../services/snapreport-panel.service';
import { TicketLifecycleService } from '../../services/ticket-lifecycle.service';
import { TicketPortalService } from '../../services/ticket-portal.service';
import { MockKnowledgeService } from '../../services/mock-knowledge.service';
import { MockReportService, TICKET_STATUSES } from '../../services/mock-report.service';
import { AssistantChatComponent } from '../assistant-chat/assistant-chat.component';
import { AttachmentCardComponent } from '../../shared/attachment-card.component';
import { CommentTimelineComponent } from '../../shared/comment-timeline.component';
import { EmptyStateComponent } from '../../shared/empty-state.component';
import { IconComponent } from '../../shared/icon.component';
import { StatusChipComponent } from '../../shared/status-chip.component';

@Component({
  selector: 'sr-ticket-details',
  standalone: true,
  imports: [
    AssistantChatComponent,
    DatePipe,
    AttachmentCardComponent,
    CommentTimelineComponent,
    EmptyStateComponent,
    IconComponent,
    StatusChipComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (ticket(); as t) {
      <section class="page" aria-labelledby="ticket-title">
        <button type="button" class="back" (click)="panel.back()">
          <sr-icon name="arrowLeft" [size]="16" /> My Reports
        </button>

        <header class="head">
          <div>
            <p class="id">{{ t.id }}</p>
            <h1 id="ticket-title">{{ t.title }}</h1>
            <p class="sr-muted">
              Assigned to: {{ t.teamName }}
              @if (t.etaAt) {
                · ETA {{ t.etaAt | date: 'medium' }}{{ t.etaSource === 'manual' ? ' (updated by support)' : '' }}
              }
            </p>
          </div>
          <div class="head-actions">
            <sr-status-chip [value]="t.status" />
            <button type="button" class="sr-btn" (click)="askAbout(t.id)"><sr-icon name="sparkles" [size]="14" /> Ask about this ticket</button>
          </div>
        </header>
        <sr-assistant-chat thread="status" />

        <div class="grid">
          <div class="main">
            <section class="sr-card block" aria-labelledby="desc-h">
              <h2 id="desc-h">Description</h2>
              <p class="desc">{{ t.description }}</p>
            </section>

            @if (t.status === 'Resolved' && t.resolution; as r) {
              <section class="sr-card block" aria-labelledby="res-h">
                <h2 id="res-h">Resolution</h2>
                <p class="desc">{{ r.fix }}</p>
                <p class="sr-muted">
                  @if (r.fixVersion) {
                    Fixed in version {{ r.fixVersion }} ·
                  }
                  Resolved {{ r.resolvedAt | date: 'medium' }}
                </p>
              </section>
            }

            @if (fixes(t).length > 0) {
              <section class="sr-card block" aria-labelledby="fix-h">
                <h2 id="fix-h">Fix posts</h2>
                @for (f of fixes(t); track f.id) {
                  <article class="fix">
                    <p class="sr-muted fix-meta">{{ t.teamName }} Â· {{ f.at | date: 'medium' }}</p>
                    <p class="desc">{{ f.body }}</p>
                  </article>
                }
                @if (t.status === 'Waiting for Customer') {
                  <div class="confirm">
                    @if (rejecting()) {
                      <label for="rej">What is still wrong?</label>
                      <textarea id="rej" rows="3" [value]="reason()" (input)="reason.set(val($event))"></textarea>
                      <div class="row">
                        <button type="button" class="sr-btn sr-btn-primary" (click)="rejectFix(t.id)">Send</button>
                        <button type="button" class="sr-btn" (click)="rejecting.set(false)">Cancel</button>
                      </div>
                    } @else {
                      <div class="row">
                        <button type="button" class="sr-btn sr-btn-primary" (click)="confirmFix(t.id)">Confirm fix</button>
                        <button type="button" class="sr-btn" (click)="rejecting.set(true)">Still broken</button>
                      </div>
                    }
                    @if (error()) {
                      <p class="err" role="alert">{{ error() }}</p>
                    }
                  </div>
                }
              </section>
            }

            <section class="sr-card block" aria-labelledby="cmt-h">
              <h2 id="cmt-h">Comments</h2>
              <div class="cmts">
                <sr-comment-timeline [comments]="t.comments" [history]="t.statusHistory" [teamLabel]="t.teamName" />
              </div>
              @if (t.status === 'Resolved') {
                <p class="sr-muted resolved">This ticket is resolved. Report a new issue if the problem returns.</p>
              } @else {
                <label for="cmt-text">Add a comment</label>
                <textarea
                  id="cmt-text"
                  rows="3"
                  maxlength="2000"
                  [value]="commentText()"
                  (input)="commentText.set(val($event))"
                  (keydown)="onCommentKey($event, t.id)"
                ></textarea>
                <p class="sr-muted count">{{ commentText().length }}/2000</p>
                @if (commentFile(); as f) {
                  <p class="sr-muted">Image: {{ f.name }}
                    <button type="button" class="sr-btn" (click)="commentFile.set(null)">Remove</button></p>
                }
                <input
                  id="cmt-file"
                  type="file"
                  accept="image/png,image/jpeg"
                  aria-label="Attach image"
                  (change)="onCommentFile($event)"
                />
                @if (commentError()) {
                  <p class="err" role="alert">{{ commentError() }}</p>
                }
                <div class="row">
                  <button type="button" class="sr-btn sr-btn-primary" (click)="addComment(t.id)">Add comment</button>
                </div>
              }
            </section>

            <section class="sr-card block" aria-labelledby="att-h">
              <h2 id="att-h">Attachments</h2>
              @if (t.attachments.length === 0) {
                <p class="sr-muted">No diagnostics were attached to this report.</p>
              } @else {
                <div class="list">
                  @for (a of t.attachments; track a.id) {
                    <sr-attachment-card [attachment]="a" />
                  }
                </div>
              }
            </section>

            <section class="sr-card block" aria-labelledby="sol-h">
              <h2 id="sol-h">Suggested solutions</h2>
              @if (articles().length === 0) {
                <p class="sr-muted">No knowledge articles were suggested for this report.</p>
              } @else {
                @for (a of articles(); track a.id) {
                  <article class="article">
                    <h3>
                      {{ a.title }} <span class="sr-muted kb">{{ a.id }}</span>
                    </h3>
                    <ol>
                      @for (step of a.workaround; track $index) {
                        <li>{{ step }}</li>
                      }
                    </ol>
                  </article>
                }
              }
            </section>
          </div>

          <aside class="side">
            <section class="sr-card block" aria-labelledby="det-h">
              <h2 id="det-h">Details</h2>
              <dl>
                <dt>Category</dt>
                <dd>{{ t.category }}</dd>
                <dt>Submitted by</dt>
                <dd>{{ t.submittedBy.name }}</dd>
                <dt>Submitted</dt>
                <dd>{{ t.submittedAt | date: 'medium' }}</dd>
              </dl>
            </section>

            <section class="sr-card block" aria-labelledby="tl-h">
              <h2 id="tl-h">Status timeline</h2>
              <ol class="timeline">
                @for (h of t.statusHistory; track $index) {
                  <li>
                    <sr-status-chip [value]="h.status" />
                    <span class="sr-muted">{{ h.at | date: 'medium' }}</span>
                  </li>
                }
              </ol>
            </section>

            <section class="sr-card block" aria-labelledby="sim-h">
              <h2 id="sim-h">Ticket actions</h2>
              <label for="status-sim">Change status</label>
              <select id="status-sim" [value]="t.status" (change)="onStatus(t.id, $event)">
                @for (s of statuses; track s) {
                  <option [value]="s" [selected]="s === t.status">{{ s }}</option>
                }
              </select>
            </section>
          </aside>
        </div>
      </section>
    } @else {
      <div class="sr-card">
        <sr-empty-state
          title="We couldn't find that report"
          message="It may have been removed, or the link is incorrect."
          icon="search"
        >
          <button type="button" class="sr-btn sr-btn-primary" (click)="panel.back()">Go to My Reports</button>
        </sr-empty-state>
      </div>
    }
  `,
  styles: `
    .page {
      display: flex;
      flex-direction: column;
      gap: var(--sr-space-4);
    }
    .back {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      width: fit-content;
      font-weight: 600;
      color: var(--sr-primary);
    }
    .head {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-start;
      justify-content: space-between;
      gap: var(--sr-space-3);
    }
    .head-actions {
      display: flex;
      align-items: center;
      gap: var(--sr-space-3);
    }
    .id {
      font-weight: 600;
      color: var(--sr-text-secondary);
    }
    h1 {
      font-size: 16px;
      overflow-wrap: anywhere;
    }
    h2 {
      font-size: 16px;
      margin-bottom: var(--sr-space-3);
    }
    h3 {
      font-size: 15px;
      margin-bottom: var(--sr-space-2);
    }
    .grid {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--sr-space-4);
      align-items: start;
    }
    .main,
    .side {
      display: flex;
      flex-direction: column;
      gap: var(--sr-space-4);
    }
    .desc {
      white-space: pre-wrap;
    }
    .list {
      display: flex;
      flex-direction: column;
      gap: var(--sr-space-3);
    }
    .cmts {
      margin-bottom: var(--sr-space-3);
    }
    textarea {
      width: 100%;
      padding: 8px 10px;
      border: 1px solid var(--sr-border);
      border-radius: 8px;
      background: var(--sr-surface);
      color: var(--sr-text);
      font: inherit;
    }
    .count {
      font-size: 12px;
      text-align: right;
    }
    .article + .article {
      margin-top: var(--sr-space-4);
      padding-top: var(--sr-space-4);
      border-top: 1px solid var(--sr-border);
    }
    .kb {
      font-size: 12px;
      font-weight: 400;
    }
    ol {
      padding-left: 20px;
      margin: 0;
    }
    dl {
      display: grid;
      grid-template-columns: auto 1fr;
      gap: var(--sr-space-2) var(--sr-space-3);
      margin: 0;
      font-size: 14px;
    }
    dt {
      color: var(--sr-text-secondary);
    }
    dd {
      margin: 0;
    }
    .timeline {
      list-style: none;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: var(--sr-space-3);
      font-size: 13px;
    }
    .timeline li {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--sr-space-2);
    }
    label {
      display: block;
      font-size: 13px;
      font-weight: 600;
      margin-bottom: 4px;
    }
    select {
      width: 100%;
      padding: 8px 10px;
      border: 1px solid var(--sr-border);
      border-radius: 8px;
      background: var(--sr-surface);
      color: var(--sr-text);
      font: inherit;
    }
  `,
})
export class TicketDetailsComponent {
  protected readonly panel = inject(SnapReportPanelService);
  private readonly reports = inject(MockReportService);
  private readonly auth = inject(AuthSessionService);
  private readonly portal = inject(TicketPortalService);
  private readonly knowledge = inject(MockKnowledgeService);
  private readonly lifecycle = inject(TicketLifecycleService);
  protected readonly error = signal<string | null>(null);
  protected readonly rejecting = signal(false);
  protected readonly reason = signal('');
  protected readonly commentText = signal('');
  protected readonly commentError = signal<string | null>(null);
  protected readonly commentFile = signal<File | null>(null);
  private readonly attachmentStore = inject(AttachmentStoreService);

  protected readonly statuses = TICKET_STATUSES;

  protected fixes(t: ClientTicketView) {
    return t.comments.filter((c) => c.kind === 'fix');
  }

  private readonly id = computed(() => {
    const view = this.panel.reportsView();
    return view.step === 'details' ? view.ticketId : '';
  });

  protected readonly ticket = computed<ClientTicketView | undefined>(() => {
    const id = this.id();
    return this.portal.getTicketFor(this.auth.currentClient(), id) as ClientTicketView | undefined;
  });

  protected readonly articles = computed<KnowledgeArticle[]>(() => {
    const ids = this.ticket()?.suggestedArticleIds ?? [];
    return ids
      .map((i) => this.knowledge.getArticle(i))
      .filter((a): a is KnowledgeArticle => a !== undefined);
  });

  protected askAbout(id: string): void {
    this.panel.askAssistant('What is the status of ' + id + '?');
  }

  protected confirmFix(id: string): void {
    const res = this.lifecycle.applyAction(this.auth.currentClient(), id, { type: 'confirmFix' });
    this.error.set(res.ok ? null : (res.error ?? 'That did not work.'));
  }

  protected rejectFix(id: string): void {
    const reason = this.reason().trim();
    if (!reason) {
      this.error.set('Please tell us what is still wrong.');
      return;
    }
    const res = this.lifecycle.applyAction(this.auth.currentClient(), id, { type: 'rejectFix', reason });
    this.error.set(res.ok ? null : (res.error ?? 'That did not work.'));
    if (res.ok) {
      this.reason.set('');
      this.rejecting.set(false);
    }
  }

  protected onCommentFile(e: Event): void {
    const input = e.target as HTMLInputElement;
    const f = input.files?.[0] ?? null;
    input.value = '';
    if (!f) {
      return;
    }
    if (!['image/png', 'image/jpeg'].includes(f.type)) {
      this.commentError.set('Attach a PNG or JPG image.');
      return;
    }
    if (f.size > 5 * 1024 * 1024) {
      this.commentError.set('The image must be 5 MB or smaller.');
      return;
    }
    this.commentError.set(null);
    this.commentFile.set(f);
  }

  protected onCommentKey(e: KeyboardEvent, id: string): void {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      void this.addComment(id);
    }
  }

  protected async addComment(id: string): Promise<void> {
    const file = this.commentFile();
    const attachments: DiagnosticAttachment[] = [];
    const text = this.commentText().trim();
    if (text !== '' && file) {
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
    const res = this.lifecycle.addClientComment(this.auth.currentClient(), id, this.commentText(), attachments);
    this.commentError.set(res.ok ? null : res.error);
    if (res.ok) {
      this.commentText.set('');
      this.commentFile.set(null);
    }
  }

  protected val(e: Event): string {
    return (e.target as HTMLTextAreaElement).value;
  }

  protected onStatus(id: string, event: Event): void {
    const value = (event.target as HTMLSelectElement).value as TicketStatus;
    this.reports.updateStatus(id, value);
  }
}
