import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterNextRender,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
  Injector,
  DestroyRef,
  input,
} from '@angular/core';
import { ClientTicketView } from '../../models/ticket-portal.model';
import { AiPriority } from '../../models/ticket.model';
import { AuthSessionService } from '../../services/auth-session.service';
import { TicketPortalService } from '../../services/ticket-portal.service';
import { CommentTimelineComponent } from '../../shared/comment-timeline.component';
import { AiAssistantService, ChatMessage } from '../../services/ai-assistant.service';
import { ReportDraftStore } from '../../services/report-draft.store';
import { AttachmentStoreService } from '../../services/attachment-store.service';
import { DiagnosticAttachment } from '../../models/report.model';
import { downloadAttachment } from '../../shared/attachment-card.component';
import { SnapReportPanelService } from '../../services/snapreport-panel.service';
import { IconComponent } from '../../shared/icon.component';
import { ConsentStepComponent } from '../consent-step/consent-step.component';

/** The Exterro-style AI assistant chat shown on the "New report" tab. */
@Component({
  selector: 'sr-assistant-chat',
  standalone: true,
  imports: [DatePipe, IconComponent, ConsentStepComponent, CommentTimelineComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="chat" [class.status]="isStatus()" aria-label="AI assistant chat">
      @if (!isStatus()) {
      <div class="ident">
        <span class="avatar" aria-hidden="true"><sr-icon name="sparkles" [size]="14" /></span>
        <span class="ident-text">
          <strong>SnapReport assistant</strong>
          <span class="label">{{ ai.label }}</span>
        </span>
        <button type="button" class="link" (click)="ai.reset()">Start over</button>
      </div>
      }

      <div #list class="list" role="log" aria-live="polite" aria-relevant="additions" aria-label="Conversation">
        @for (m of msgs(); track m.id; let last = $last) {
          <div class="row" [class.user]="m.from === 'user'">
            @if (m.from === 'bot') {
              <span class="avatar sm" aria-hidden="true"><sr-icon name="sparkles" [size]="12" /></span>
            }
            <div class="stack">
              <div class="bubble" [class.user]="m.from === 'user'">{{ m.text }}</div>

              @if (m.card; as c) {
                @switch (c.type) {
                  @case ('solution') {
                    <article class="card">
                      <header class="card-head">
                        <sr-icon name="book" [size]="14" />
                        <strong>{{ c.title }}</strong>
                        <span class="tag">{{ c.articleId }}</span>
                      </header>
                      <ol class="steps">
                        @for (s of c.steps; track $index) {
                          <li>{{ s }}</li>
                        }
                      </ol>
                    </article>
                  }
                  @case ('draft') {
                    @if (ai.draft(); as d) {
                      <article class="card draft" aria-label="Ticket draft">
                        <header class="card-head">
                          <sr-icon name="ticket" [size]="14" />
                          <strong>Ticket draft</strong>
                          <span class="pill" [class]="'p ' + d.risk.priority.toLowerCase()">
                            {{ d.risk.priority }} Â· {{ d.risk.severity }}
                          </span>
                        </header>
                        @if (ai.editing()) {
                          <label class="fld">
                            <span>Title</span>
                            <input
                              type="text"
                              [value]="d.title"
                              maxlength="120"
                              (input)="ai.updateDraft({ title: val($event) })"
                            />
                          </label>
                          <label class="fld">
                            <span>Description</span>
                            <textarea
                              rows="5"
                              maxlength="2000"
                              [value]="d.description"
                              (input)="ai.updateDraft({ description: val($event) })"
                            ></textarea>
                          </label>
                        } @else {
                          <h3 class="draft-title">{{ d.title }}</h3>
                          <p class="desc">{{ d.description }}</p>
                        }
                        <p class="rationale">{{ d.risk.rationale }}</p>
                        <dl class="facts">
                          <dt>Team</dt>
                          <dd>{{ d.teamName }}</dd>
                          <dt>Target ETA</dt>
                          <dd>{{ d.etaAt | date: 'medium' : 'UTC' }} UTC</dd>
                          <dt>Risk score</dt>
                          <dd>{{ d.risk.score }}/100</dd>
                          <dt>Attachments</dt>
                          <dd>
                            @if (attachments().length === 0) {
                              None
                            } @else {
                              <span class="atts">
                                @for (a of attachments(); track a.id) {
                                  <span class="att">
                                    <sr-icon [name]="a.kind === 'har' ? 'network' : a.kind === 'actions' ? 'file' : 'camera'" [size]="12" />
                                    {{ a.fileName }}
                                    <button type="button" class="att-dl" [attr.aria-label]="'Download ' + a.fileName" (click)="dl(a)">
                                      <sr-icon name="download" [size]="12" /> Download
                                    </button>
                                  </span>
                                }
                              </span>
                            }
                          </dd>
                        </dl>
                        <div class="card-actions">
                          <button type="button" class="btn primary" [disabled]="!last || ai.typing()" (click)="ai.submitDraft()">
                            Submit ticket
                          </button>
                          <button type="button" class="btn" [disabled]="!last" (click)="ai.toggleEdit()">
                            {{ ai.editing() ? 'Done editing' : 'Edit details' }}
                          </button>
                          <button type="button" class="btn quiet" [disabled]="!last" (click)="ai.cancelDraft()">
                            Cancel
                          </button>
                        </div>
                      </article>
                    }
                  }
                  @case ('diagnostics') {
                    @if (ai.diagnosticsOpen() && ai.diagnosticsMessageId() === m.id) {
                      <article class="card diag" aria-label="Share diagnostics">
                        <sr-consent-step />
                      </article>
                    }
                  }
                  @case ('captured') {
                    <article class="card ok" aria-label="Captured diagnostics">
                      <header class="card-head">
                        <sr-icon name="checkCircle" [size]="14" />
                        <strong>Attached diagnostics</strong>
                      </header>
                      <span class="atts">
                        @for (it of c.items; track $index) {
                          <span class="att">
                            @if (it.previewUrl) {
                              <img class="thumb" [src]="it.previewUrl" alt="Screenshot preview" />
                            } @else {
                              <sr-icon [name]="it.kind === 'har' ? 'network' : it.kind === 'actions' ? 'file' : 'camera'" [size]="12" />
                            }
                            {{ it.fileName }} ({{ kb(it.sizeBytes) }})
                            <button type="button" class="att-dl" [attr.aria-label]="'Download ' + it.fileName" (click)="dlByName(it.fileName)">
                              <sr-icon name="download" [size]="12" /> Download
                            </button>
                          </span>
                        }
                      </span>
                      @for (n of c.notes; track n) {
                        <p class="fix">{{ n }}</p>
                      }
                    </article>
                  }
                  @case ('created') {
                    <article class="card ok">
                      <header class="card-head">
                        <sr-icon name="checkCircle" [size]="14" />
                        <strong>Ticket {{ c.ticketId }} created</strong>
                        <span class="pill" [class]="'p ' + c.priority.toLowerCase()">{{ c.priority }}</span>
                      </header>
                      <dl class="facts">
                        <dt>Team</dt>
                        <dd>{{ c.team }}</dd>
                        <dt>Target ETA</dt>
                        <dd>{{ c.etaAt | date: 'medium' : 'UTC' }} UTC</dd>
                      </dl>
                    </article>
                  }
                  @case ('status') {
                    <article class="card">
                      <header class="card-head">
                        <sr-icon name="ticket" [size]="14" />
                        <strong>{{ c.ticketId }}</strong>
                        <span class="pill" [class]="'p ' + c.priority.toLowerCase()">{{ c.priority }}</span>
                      </header>
                      <p class="draft-title">{{ c.title }}</p>
                      <dl class="facts">
                        <dt>Status</dt>
                        <dd>{{ c.status }}</dd>
                        <dt>Assigned to</dt>
                        <dd>{{ c.team }}</dd>
                        <dt>ETA</dt>
                        <dd>
                          @if (c.etaAt) {
                            {{ c.etaAt | date: 'medium' : 'UTC' }} UTC
                            @if (c.etaManual) {
                              <span class="sr-muted">(updated by support)</span>
                            }
                            <span class="eta" [class.late]="c.etaState === 'overdue'">
                              {{ c.etaState === 'overdue' ? 'Overdue' : 'On track' }}
                            </span>
                          } @else {
                            Not set
                          }
                        </dd>
                      </dl>
                      @if (c.latestFix) {
                        <p class="fix"><strong>Latest fix:</strong> {{ c.latestFix }}@if (c.fixVersion) { (version {{ c.fixVersion }})}</p>
                      }
                      <div class="card-actions">
                        <button type="button" class="btn cbtn" [attr.aria-label]="'Comments (' + count(c.ticketId) + ')'" (click)="ai.showComments(c.ticketId, thread())"><sr-icon name="message" [size]="14" /><span class="badge">{{ count(c.ticketId) }}</span></button>
                        @if (c.status === 'Resolved') {
                          <span class="resolved-note">Resolved. Report a new issue if the problem returns.</span>
                        } @else {
                          
                        }
                      </div>
                    </article>
                  }
                  @case ('comments') {
                    <article class="card" [attr.aria-label]="'Comments on ' + c.ticketId">
                      <header class="card-head">
                        <sr-icon name="list" [size]="14" />
                        <strong>Comments on {{ c.ticketId }}</strong>
                        @if (view(c.ticketId); as hv) {
                          @if (hv.status !== 'Resolved') {
                            <button type="button" class="btn cbtn push" aria-label="Add comment" (click)="ai.openComposer(c.ticketId, thread())"><sr-icon name="plus" [size]="14" /></button>
                          }
                        }
                      </header>
                      @if (view(c.ticketId); as v) {
                        <sr-comment-timeline [comments]="v.comments" [history]="v.statusHistory" [teamLabel]="v.teamName" />
                        <div class="card-actions">
                          @if (v.status === 'Resolved') {
                            <span class="resolved-note">Resolved. Report a new issue if the problem returns.</span>
                          } @else {
                            
                          }
                        </div>
                      }
                    </article>
                  }
                  @case ('openReports') {
                    <button type="button" class="btn primary" (click)="panel.switchTab('reports')">Open My reports</button>
                  }
                  @case ('commentComposer') {
                    @if (ai.composer()?.messageId === m.id) {
                      <article class="card" [attr.aria-label]="'Add comment to ' + c.ticketId">
                        <label class="fld">
                          <span>Comment on {{ c.ticketId }}</span>
                          <textarea
                            rows="4"
                            maxlength="2000"
                            aria-label="Comment text"
                            [value]="cText()"
                            (input)="cText.set(val($event))"
                          ></textarea>
                        </label>
                        <p class="count">{{ cText().length }}/2000</p>
                        @if (cFile(); as f) {
                          <p class="count">Image: {{ f.name }}
                            <button type="button" class="att-dl" (click)="cFile.set(null)">Remove</button></p>
                        }
                        <label class="btn attach">
                          Attach image
                          <input type="file" accept="image/png,image/jpeg" hidden (change)="onFile($event)" />
                        </label>
                        @if (cError()) {
                          <p class="err" role="alert">{{ cError() }}</p>
                        }
                        <div class="card-actions">
                          <button type="button" class="btn primary" (click)="post(c.ticketId)">Post comment</button>
                          <button type="button" class="btn quiet" (click)="cancelComment()">Cancel</button>
                        </div>
                      </article>
                    }
                  }
                  @case ('tickets') {
                    <ul class="tickets">
                      @for (t of c.items; track t.id) {
                        <li>
                          <button type="button" class="ticket-row" (click)="pick(t.id)">
                            <span class="pill" [class]="'p ' + pc(t.priority)">{{ t.priority }}</span>
                            <span class="t-main">
                              <strong>{{ t.id }}</strong>
                              <span class="t-title">{{ t.title }}</span>
                            </span>
                            <span class="t-status">{{ t.status }}</span>
                          </button>
                          <div class="row-actions">
                            <button type="button" class="btn cbtn" [attr.aria-label]="'Comments (' + count(t.id) + ')'" (click)="ai.showComments(t.id, thread())"><sr-icon name="message" [size]="14" /><span class="badge">{{ count(t.id) }}</span></button>
                            @if (t.status === 'Resolved') {
                              <span class="resolved-note">Resolved</span>
                            } @else {
                              
                            }
                          </div>
                        </li>
                      }
                    </ul>
                  }
                }
              }

              @if (last && m.from === 'bot' && m.chips?.length && !ai.typing()) {
                <div class="chips" role="group" aria-label="Quick replies">
                  @for (chip of m.chips; track chip) {
                    <button type="button" class="chip" (click)="pick(chip)">{{ chip }}</button>
                  }
                </div>
              }
            </div>
          </div>
        }
        @if (ai.typing() && (!isStatus() || msgs().length > 0)) {
          <div class="row" role="status" aria-label="Assistant is typing">
            <span class="avatar sm" aria-hidden="true"><sr-icon name="sparkles" [size]="12" /></span>
            @if (ai.typingLabel(); as tl) {
              <div class="bubble">{{ tl }}</div>
            } @else {
              <div class="bubble typing" aria-hidden="true"><i></i><i></i><i></i></div>
            }
          </div>
        }
      </div>

      @if (!isStatus()) {
      <form class="composer" (submit)="$event.preventDefault(); submit()">
        <textarea
          #box
          rows="1"
          placeholder="Describe the issue or ask about a ticket..."
          aria-label="Message the assistant"
          [value]="text()"
          (input)="onInput($event)"
          (keydown)="onKey($event)"
        ></textarea>
        <button type="submit" class="send" aria-label="Send message" [disabled]="text().trim() === ''">
          <sr-icon name="arrowRight" [size]="16" />
        </button>
      </form>
      }
    </section>
  `,
  styles: `
    :host {
      display: block;
      height: 100%;
      min-height: 0;
    }
    .chat {
      display: flex;
      flex-direction: column;
      height: 100%;
      min-height: 0;
      font-size: 13px;
      line-height: 1.45;
      background: var(--sr-bg);
    }
    .chat.status {
      height: auto;
      background: transparent;
    }
    .chat.status .list {
      flex: none;
      overflow: visible;
      padding: 0 0 8px;
    }
    .ident {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 8px 12px;
      background: var(--sr-surface);
      border-bottom: 1px solid var(--sr-border);
    }
    .ident-text {
      display: flex;
      flex-direction: column;
      flex: 1;
      min-width: 0;
      font-size: 12px;
      line-height: 1.25;
    }
    .ident-text strong {
      font-size: 13px;
    }
    .label {
      color: var(--sr-text-secondary);
      font-size: 11px;
    }
    .avatar {
      display: inline-grid;
      place-items: center;
      width: 26px;
      height: 26px;
      flex: none;
      border-radius: 50%;
      background: var(--sr-primary);
      color: #fff;
    }
    .avatar.sm {
      width: 22px;
      height: 22px;
      margin-top: 2px;
    }
    .link {
      border: 0;
      background: transparent;
      color: var(--sr-primary);
      font: inherit;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
    }
    .link:hover {
      text-decoration: underline;
    }
    .list {
      flex: 1;
      min-height: 0;
      overflow-y: auto;
      padding: 12px;
      display: flex;
      flex-direction: column;
      gap: 10px;
      scroll-behavior: smooth;
    }
    .row {
      display: flex;
      gap: 8px;
      align-items: flex-start;
    }
    .row.user {
      justify-content: flex-end;
    }
    .stack {
      display: flex;
      flex-direction: column;
      gap: 6px;
      min-width: 0;
      max-width: calc(100% - 30px);
    }
    .row.user .stack {
      align-items: flex-end;
      max-width: 85%;
    }
    .bubble {
      padding: 7px 11px;
      border-radius: 12px 12px 12px 3px;
      background: var(--sr-surface);
      border: 1px solid var(--sr-border);
      color: var(--sr-text);
      overflow-wrap: anywhere;
      white-space: pre-wrap;
      width: fit-content;
    }
    .bubble.user {
      border-radius: 12px 12px 3px 12px;
      background: var(--sr-primary);
      border-color: var(--sr-primary);
      color: #fff;
    }
    .bubble.typing {
      display: inline-flex;
      gap: 4px;
      padding: 10px 12px;
    }
    .typing i {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: #94a3b8;
      animation: bounce 1s infinite ease-in-out;
    }
    .typing i:nth-child(2) {
      animation-delay: 0.15s;
    }
    .typing i:nth-child(3) {
      animation-delay: 0.3s;
    }
    @keyframes bounce {
      0%,
      60%,
      100% {
        transform: translateY(0);
        opacity: 0.5;
      }
      30% {
        transform: translateY(-3px);
        opacity: 1;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .typing i {
        animation: none;
      }
      .list {
        scroll-behavior: auto;
      }
    }
    .card {
      padding: 10px 12px;
      border: 1px solid var(--sr-border);
      border-left: 3px solid var(--sr-primary);
      border-radius: 8px;
      background: var(--sr-surface);
      box-shadow: var(--sr-shadow);
    }
    .thumb {
      width: 28px;
      height: 20px;
      object-fit: cover;
      border-radius: 2px;
    }
    .card.diag {
      width: 100%;
    }
    .card.ok {
      border-left-color: var(--sr-success);
    }
    .card-head {
      display: flex;
      align-items: center;
      gap: 6px;
      margin-bottom: 6px;
      color: var(--sr-primary);
    }
    .card.ok .card-head {
      color: var(--sr-success);
    }
    .card-head strong {
      flex: 1;
      min-width: 0;
      color: var(--sr-text);
      font-size: 13px;
      overflow-wrap: anywhere;
    }
    .tag {
      padding: 1px 6px;
      border-radius: 4px;
      background: var(--sr-bg);
      color: var(--sr-text-secondary);
      font-size: 11px;
    }
    .steps {
      margin: 0;
      padding-left: 18px;
      color: var(--sr-text);
    }
    .steps li + li {
      margin-top: 2px;
    }
    .draft-title {
      margin: 0 0 4px;
      font-size: 13px;
      font-weight: 600;
      overflow-wrap: anywhere;
    }
    .desc {
      white-space: pre-line;
      margin: 0 0 6px;
      color: var(--sr-text-secondary);
      font-size: 12px;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }
    .rationale {
      margin: 0 0 8px;
      padding: 6px 8px;
      border-radius: 6px;
      background: #f3f1fd;
      color: var(--sr-text);
      font-size: 12px;
    }
    .facts {
      display: grid;
      grid-template-columns: auto 1fr;
      gap: 3px 10px;
      margin: 0;
      font-size: 12px;
    }
    .facts dt {
      color: var(--sr-text-secondary);
    }
    .facts dd {
      margin: 0;
      min-width: 0;
      overflow-wrap: anywhere;
    }
    .atts {
      display: flex;
      flex-wrap: wrap;
      gap: 4px;
    }
    .att-dl {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      margin-left: 6px;
      padding: 1px 6px;
      border: 1px solid var(--sr-border);
      border-radius: var(--sr-radius-control);
      background: var(--sr-surface);
      color: var(--sr-text);
      font-size: 11px;
      cursor: pointer;
    }
    .att {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      padding: 1px 6px;
      border-radius: 4px;
      background: var(--sr-bg);
      border: 1px solid var(--sr-border);
      font-size: 11px;
    }
    .pill {
      padding: 1px 7px;
      border-radius: 999px;
      color: #fff;
      font-size: 11px;
      font-weight: 700;
      white-space: nowrap;
      background: #64748b;
    }
    .pill.p1 {
      background: #dc2626;
    }
    .pill.p2 {
      background: #ea580c;
    }
    .pill.p3 {
      background: #d97706;
    }
    .pill.p4 {
      background: #64748b;
    }
    .eta {
      margin-left: 4px;
      padding: 0 6px;
      border-radius: 999px;
      background: #dcfce7;
      color: var(--sr-success);
      font-size: 11px;
      font-weight: 600;
    }
    .eta.late {
      background: #fee2e2;
      color: var(--sr-danger);
    }
    .fix {
      margin: 8px 0 0;
      padding: 6px 8px;
      border-radius: 6px;
      background: var(--sr-bg);
      font-size: 12px;
    }
    .fld {
      display: flex;
      flex-direction: column;
      gap: 2px;
      margin-bottom: 6px;
      font-size: 11px;
      font-weight: 600;
      color: var(--sr-text-secondary);
    }
    .fld input,
    .fld textarea {
      padding: 6px 8px;
      border: 1px solid var(--sr-border);
      border-radius: 6px;
      font: inherit;
      font-size: 12px;
      font-weight: 400;
      color: var(--sr-text);
      resize: vertical;
    }
    .card-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin-top: 10px;
    }
    .btn {
      padding: 5px 12px;
      border: 1px solid var(--sr-border);
      border-radius: 6px;
      background: var(--sr-surface);
      color: var(--sr-text);
      font: inherit;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
    }
    .btn:hover:not(:disabled) {
      background: var(--sr-bg);
    }
    .btn.primary {
      background: var(--sr-primary);
      border-color: var(--sr-primary);
      color: #fff;
    }
    .btn.primary:hover:not(:disabled) {
      background: var(--sr-primary-dark);
    }
    .btn.quiet {
      border-color: transparent;
      color: var(--sr-text-secondary);
    }
    .cbtn {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 4px 8px;
    }
    .cbtn.push {
      margin-left: auto;
    }
    .badge {
      min-width: 16px;
      padding: 0 4px;
      border-radius: 999px;
      background: var(--sr-primary);
      color: #fff;
      font-size: 10px;
      line-height: 16px;
      text-align: center;
    }
    .btn:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }
    .tickets {
      display: flex;
      flex-direction: column;
      gap: 4px;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .ticket-row {
      display: flex;
      align-items: center;
      gap: 8px;
      width: 100%;
      padding: 6px 10px;
      border: 1px solid var(--sr-border);
      border-radius: 8px;
      background: var(--sr-surface);
      color: inherit;
      font: inherit;
      font-size: 12px;
      text-align: left;
      cursor: pointer;
    }
    .ticket-row:hover {
      border-color: var(--sr-primary);
    }
    .t-main {
      display: flex;
      flex-direction: column;
      flex: 1;
      min-width: 0;
    }
    .t-title {
      color: var(--sr-text-secondary);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .t-status {
      color: var(--sr-text-secondary);
      font-size: 11px;
      white-space: nowrap;
    }
    .row-actions {
      display: flex;
      align-items: center;
      gap: 6px;
      margin-top: 4px;
    }
    .resolved-note,
    .count {
      color: var(--sr-text-secondary);
      font-size: 12px;
    }
    .count {
      margin: 2px 0 6px;
      text-align: right;
    }
    .err {
      margin: 4px 0;
      color: var(--sr-danger);
      font-size: 12px;
    }
    .attach {
      display: inline-block;
    }
    .chips {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }
    .chip {
      padding: 4px 11px;
      border: 1px solid var(--sr-primary);
      border-radius: 999px;
      background: var(--sr-surface);
      color: var(--sr-primary);
      font: inherit;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      transition: background-color var(--sr-transition);
    }
    .chip:hover {
      background: #f3f1fd;
    }
    .composer {
      display: flex;
      align-items: flex-end;
      gap: 8px;
      padding: 8px 12px;
      background: var(--sr-surface);
      border-top: 1px solid var(--sr-border);
    }
    .composer textarea {
      flex: 1;
      min-height: 32px;
      max-height: 96px;
      padding: 7px 10px;
      border: 1px solid var(--sr-border);
      border-radius: 8px;
      font: inherit;
      font-size: 13px;
      color: var(--sr-text);
      resize: none;
    }
    .composer textarea:focus {
      outline: 2px solid var(--sr-primary);
      outline-offset: 0;
      border-color: var(--sr-primary);
    }
    .send {
      display: grid;
      place-items: center;
      width: 32px;
      height: 32px;
      flex: none;
      border: 0;
      border-radius: 8px;
      background: var(--sr-primary);
      color: #fff;
      cursor: pointer;
    }
    .send:disabled {
      opacity: 0.4;
      cursor: not-allowed;
    }
  `,
})
export class AssistantChatComponent {
  protected readonly ai = inject(AiAssistantService);
  protected readonly panel = inject(SnapReportPanelService);
  /** "report" is the New report chat; "status" is the inline thread in My reports. */
  readonly thread = input<'report' | 'status'>('report');
  protected readonly isStatus = () => this.thread() === 'status';
  protected readonly msgs = () => (this.isStatus() ? this.ai.statusMessages() : this.ai.messages());
  private readonly store = inject(ReportDraftStore);
  private readonly injector = inject(Injector);

  private readonly portal = inject(TicketPortalService);
  private readonly auth = inject(AuthSessionService);
  protected readonly cText = signal('');
  protected readonly cFile = signal<File | null>(null);
  protected readonly cError = signal<string | null>(null);
  protected readonly text = signal('');
  protected readonly attachments = () => this.store.draft().attachments;

  private readonly list = viewChild<ElementRef<HTMLElement>>('list');
  private readonly box = viewChild<ElementRef<HTMLTextAreaElement>>('box');

  constructor() {
    this.ai.start();
    // Focus the composer after the panel's own heading focus, unless the diagnostics card is waiting.
    const focusTimer = setTimeout(() => {
      if (this.panel.state() === 'open' && !this.ai.diagnosticsOpen()) {
        this.box()?.nativeElement.focus({ preventScroll: true });
      }
    }, 0);
    inject(DestroyRef).onDestroy(() => clearTimeout(focusTimer));
    // Auto-scroll when messages or typing change.
    effect(() => {
      this.msgs();
      this.ai.typing();
      this.ai.editing();
      untracked(() =>
        afterNextRender(
          () => {
            const el = this.list()?.nativeElement;
            if (el) {
              el.scrollTop = el.scrollHeight;
            }
          },
          { injector: this.injector },
        ),
      );
    });
  }

  private readonly attachmentStore = inject(AttachmentStoreService);

  protected dl(a: DiagnosticAttachment): void {
    void downloadAttachment(a, this.attachmentStore);
  }

  protected dlByName(fileName: string): void {
    const a = this.store.draft().attachments.find((x) => x.fileName === fileName);
    if (a) {
      this.dl(a);
    }
  }

  protected kb(bytes: number): string {
    return bytes >= 1024 * 1024
      ? `${(bytes / (1024 * 1024)).toFixed(1)} MB`
      : `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }

  protected count(id: string): number {
    return this.view(id)?.comments.length ?? 0;
  }

  protected view(id: string): ClientTicketView | undefined {
    return this.portal.getTicketFor(this.auth.currentClient(), id) as ClientTicketView | undefined;
  }

  protected pick(label: string): void {
    if (this.isStatus()) {
      this.ai.askStatus(label);
    } else {
      this.ai.choose(label);
    }
  }

  protected onFile(e: Event): void {
    const input = e.target as HTMLInputElement;
    const f = input.files?.[0] ?? null;
    input.value = '';
    if (!f) return;
    if (!['image/png', 'image/jpeg'].includes(f.type)) {
      this.cError.set('Attach a PNG or JPG image.');
      return;
    }
    if (f.size > 5 * 1024 * 1024) {
      this.cError.set('The image must be 5 MB or smaller.');
      return;
    }
    this.cError.set(null);
    this.cFile.set(f);
  }

  protected async post(id: string): Promise<void> {
    const err = await this.ai.submitComment(id, this.cText(), this.cFile());
    this.cError.set(err);
    if (!err) this.resetComposer();
  }

  protected cancelComment(): void {
    this.ai.cancelComposer();
    this.resetComposer();
  }

  private resetComposer(): void {
    this.cText.set('');
    this.cFile.set(null);
    this.cError.set(null);
  }

  protected pc(p: AiPriority): string {
    return p.toLowerCase();
  }

  protected val(e: Event): string {
    return (e.target as HTMLInputElement | HTMLTextAreaElement).value;
  }

  protected onInput(e: Event): void {
    const el = e.target as HTMLTextAreaElement;
    this.text.set(el.value);
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight, 96) + 'px';
  }

  protected onKey(e: KeyboardEvent): void {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      this.submit();
    }
  }

  protected submit(): void {
    const t = this.text().trim();
    if (!t) {
      return;
    }
    this.ai.send(t);
    this.text.set('');
    const el = this.box()?.nativeElement;
    if (el) {
      el.value = '';
      el.style.height = 'auto';
    }
  }
}

export type { ChatMessage };

