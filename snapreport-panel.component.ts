import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { timer } from 'rxjs';
import { PortalUser } from '../../models/auth.model';
import { StaffTicketView, TicketView } from '../../models/ticket-portal.model';
import { AiPriority, TEAMS, TeamId, teamName } from '../../models/ticket.model';
import { AuthSessionService } from '../../services/auth-session.service';
import { KbCurationService } from '../../services/kb-curation.service';
import { TicketLifecycleService } from '../../services/ticket-lifecycle.service';
import { PortalActionResult, TicketPortalService } from '../../services/ticket-portal.service';
import { ToastService } from '../../services/toast.service';
import { AttachmentCardComponent } from '../../shared/attachment-card.component';
import { EmptyStateComponent } from '../../shared/empty-state.component';
import { IconComponent } from '../../shared/icon.component';
import { StatusChipComponent } from '../../shared/status-chip.component';
import { PORTAL_ROLE_CHANGED_EVENT } from '../portal-shell/portal-shell.component';

const FOCUSABLE =
  'button:not([disabled]), input:not([disabled]), a[href], select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const PRIORITIES: AiPriority[] = ['P1', 'P2', 'P3', 'P4'];

type DialogKind = 'postFix';

function isStaffView(view: TicketView): view is StaffTicketView {
  return 'internalNotes' in view;
}

@Component({
  selector: 'sr-portal-ticket-detail',
  standalone: true,
  imports: [DatePipe, RouterLink, AttachmentCardComponent, EmptyStateComponent, IconComponent, StatusChipComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (!user()) {
      <sr-empty-state icon="user" title="Sign in required" message="Sign in to view this ticket.">
        <a class="btn primary" routerLink="/portal/login">Go to sign in</a>
      </sr-empty-state>
    } @else if (!ticket()) {
      <sr-empty-state icon="alert" title="We couldn't find that ticket.">
        <a class="btn primary" routerLink="/portal/tickets">Back to tickets</a>
      </sr-empty-state>
    } @else {
      @let t = ticket()!;
      <a class="back" routerLink="/portal/tickets"><sr-icon name="arrowLeft" /> All tickets</a>

      <header class="head">
        <div>
          <p class="id sr-muted">{{ t.id }}</p>
          <h1>{{ t.title }}</h1>
        </div>
        <div class="chips">
          <sr-status-chip [value]="t.status" />
          @if (t.displayStatus === 'New') {
            <span class="new">New</span>
          }
          @if (t.aiRisk; as r) {
            <span [class]="'badge ' + r.priority" [attr.title]="'Severity: ' + r.severity">{{ r.priority }}</span>
          }
        </div>
      </header>

      <div class="layout">
        <div class="main">
          @if (t.aiRisk; as r) {
            <section class="card" aria-labelledby="ai-h">
              <h2 id="ai-h">AI risk analysis</h2>
              <div class="score" role="img" [attr.aria-label]="'Risk score ' + r.score + ' out of 100'">
                <div class="bar"><div class="fill" [class]="'fill ' + r.priority" [style.width.%]="r.score"></div></div>
                <strong>{{ r.score }}/100</strong>
              </div>
              <dl class="meta">
                <div><dt>Severity</dt><dd>{{ r.severity }}</dd></div>
                <div><dt>Priority</dt><dd>{{ r.priority }}</dd></div>
                <div><dt>Suggested team</dt><dd>{{ teamLabel(r.suggestedTeam) }}</dd></div>
                @if (t.etaAt) {
                  <div><dt>ETA</dt><dd>{{ t.etaAt | date: 'medium' }}</dd></div>
                }
              </dl>
              @if (r.factors.length > 0) {
                <ul class="factors" aria-label="Risk factors">
                  @for (f of r.factors; track f.label) {
                    <li><strong>{{ f.weight > 0 ? '+' : '' }}{{ f.weight }}</strong> {{ f.label }} <span class="sr-muted">{{ f.detail }}</span></li>
                  }
                </ul>
              }
              <p class="pre">{{ r.rationale }}</p>
              @if (r.overriddenBy; as o) {
                <p class="override-note">Priority overridden by {{ o.name }} on {{ o.at | date: 'medium' }}: {{ o.reason }}</p>
              }
            </section>
          }

          <section class="card" aria-labelledby="desc-h">
            <h2 id="desc-h">Description</h2>
            <p class="pre">{{ t.description }}</p>
            <dl class="meta">
              <div>
                <dt>Submitted</dt>
                <dd>{{ t.submittedAt | date: 'medium' }} by {{ t.submittedBy.name }}</dd>
              </div>
              <div>
                <dt>Assignee</dt>
                <dd>{{ t.assigneeName ?? 'Unassigned' }}</dd>
              </div>
              <div>
                <dt>Team</dt>
                <dd>{{ teamLabel(t.team) }}</dd>
              </div>
              @if (staff(); as s) {
                <div>
                  <dt>Organisation</dt>
                  <dd>{{ s.organisationName }}</dd>
                </div>
              }
            </dl>
          </section>

          <section class="card" aria-labelledby="tl-h">
            <h2 id="tl-h">Status timeline</h2>
            <ol class="timeline">
              @for (h of t.statusHistory; track $index) {
                <li>
                  <strong>{{ h.status }}</strong>
                  <span class="sr-muted">{{ h.at | date: 'medium' }}</span>
                </li>
              }
            </ol>
          </section>

          @if (t.conversation; as conv) {
            <section class="card" aria-labelledby="conv-h">
              <h2 id="conv-h">Chat transcript summary</h2>
              <p class="pre">{{ conv.summary }}</p>
              <details>
                <summary>Full transcript ({{ conv.messages.length }} messages)</summary>
                <ul class="comments">
                  @for (m of conv.messages; track $index) {
                    <li class="comment"><strong>{{ m.from === 'bot' ? 'Assistant' : 'Client' }}:</strong> {{ m.text }}</li>
                  }
                </ul>
              </details>
            </section>
          }

          <section class="card" aria-labelledby="att-h">
            <h2 id="att-h">Attachments</h2>
            @if (t.attachments.length === 0) {
              <p class="sr-muted">No attachments.</p>
            } @else {
              <div class="stack">
                @for (a of t.attachments; track a.id) {
                  <sr-attachment-card [attachment]="a" />
                }
              </div>
            }
          </section>

          <section class="card" aria-labelledby="cmt-h">
            <h2 id="cmt-h">Conversation</h2>
            @if (t.comments.length === 0) {
              <p class="sr-muted">No comments or fix posts yet.</p>
            } @else {
              <ul class="comments">
                @for (c of t.comments; track c.id) {
                  <li [class]="'comment ' + c.kind">
                    <div class="c-head">
                      <strong>{{ c.authorName }}</strong>
                      @if (c.kind === 'fix') {
                        <span class="tag fix">Fix posted</span>
                      } @else if (c.kind === 'fix-rejection') {
                        <span class="tag rej">Client: fix did not work</span>
                      }
                      <span class="sr-muted">{{ c.at | date: 'medium' }}</span>
                    </div>
                    <p class="pre">{{ c.body }}</p>
                  </li>
                }
              </ul>
            }
          </section>

          @if (staff(); as s) {
            <section class="card internal" aria-labelledby="notes-h">
              <h2 id="notes-h">Internal notes <span class="tag">Exterro only</span></h2>
              @if (s.internalNotes.length === 0) {
                <p class="sr-muted">No internal notes.</p>
              } @else {
                <ul class="comments">
                  @for (n of s.internalNotes; track n.id) {
                    <li class="comment">
                      <div class="c-head">
                        <strong>{{ n.authorName }}</strong>
                        <span class="sr-muted">{{ n.at | date: 'medium' }}</span>
                      </div>
                      <p class="pre">{{ n.body }}</p>
                    </li>
                  }
                </ul>
              }
              <label class="field" for="note-input">Add internal note</label>
              <textarea
                id="note-input"
                rows="3"
                [value]="noteText()"
                (input)="noteText.set($any($event.target).value)"
              ></textarea>
              @if (noteError()) {
                <p class="error" role="alert">{{ noteError() }}</p>
              }
              <button type="button" class="btn" (click)="addNote()">Add note</button>
            </section>
          }
        </div>

        <aside class="side" aria-label="Actions">
          <section class="card" aria-labelledby="act-h">
            <h2 id="act-h">Actions</h2>

            @if (canSetPriority()) {
              <label class="field" for="prio">Override priority</label>
              <select id="prio" [value]="overridePriority()" (change)="overridePriority.set($any($event.target).value)">
                @for (p of priorities; track p) {
                  <option [value]="p" [selected]="p === overridePriority()">{{ p }}</option>
                }
              </select>
              <label class="field" for="prio-reason">Reason (required)</label>
              <textarea id="prio-reason" rows="2" [value]="overrideReason()" (input)="overrideReason.set($any($event.target).value)"></textarea>
              <button type="button" class="btn" (click)="applyOverride()">Override priority</button>

              <label class="field" for="team">Assign team</label>
              <select id="team" [value]="teamChoice()" (change)="teamChoice.set($any($event.target).value)">
                <option value="">Choose a team</option>
                @for (tm of teams; track tm.id) {
                  <option [value]="tm.id" [selected]="tm.id === teamChoice()">{{ tm.name }}</option>
                }
              </select>
              <button type="button" class="btn" (click)="applyTeam()">Assign team</button>
            }

            @if (canAssign()) {
              <label class="field" for="dev">{{ t.assigneeName ? 'Reassign developer' : 'Assign developer' }}</label>
              <select id="dev" [value]="developerId()" (change)="developerId.set($any($event.target).value)">
                <option value="">Choose a developer</option>
                @for (d of developers; track d.id) {
                  <option [value]="d.id" [selected]="d.id === developerId()">{{ d.name }}</option>
                }
              </select>
              <button type="button" class="btn" (click)="assign()">
                {{ t.assigneeName ? 'Reassign' : 'Assign' }}
              </button>
            }

            @if (canPostFix()) {
              <button type="button" class="btn primary" (click)="openDialog('postFix', $event)">Post fix</button>
            }

            @if (!hasActions()) {
              <p class="sr-muted">No actions available for you on this ticket right now.</p>
            }

            @if (actionError()) {
              <p class="error" role="alert">{{ actionError() }}</p>
            }
          </section>

          @if (staff(); as s) {
            @if (s.status === 'Resolved') {
              <section class="card" aria-labelledby="kb-h">
                <h2 id="kb-h"><sr-icon name="book" /> Knowledge base</h2>
                @if (kbCase(); as c) {
                  <p>A KB case exists for this ticket ({{ c.state }}).</p>
                  <a class="btn" [routerLink]="['/portal/kb/drafts', c.id]">Open KB case {{ c.id }}</a>
                } @else if (canDraftKb()) {
                  <p class="sr-muted">No KB entry has been drafted from this ticket.</p>
                  <button type="button" class="btn primary" (click)="draftKb()">Draft KB entry</button>
                } @else {
                  <p class="sr-muted">No KB entry yet. Support roles can draft one.</p>
                }
                @if (kbError()) {
                  <p class="error" role="alert">{{ kbError() }}</p>
                }
              </section>
            }
          }
        </aside>
      </div>

      @if (dialog(); as kind) {
        <div class="backdrop" (click)="onBackdropClick($event)">
          <div
            #dialogEl
            class="dialog"
            role="dialog"
            aria-modal="true"
            tabindex="-1"
            aria-labelledby="dlg-title"
            (keydown)="onDialogKeydown($event)"
          >
            <h2 id="dlg-title">Post a fix</h2>
            <label class="field" for="dlg-text">
              Describe the fix (required)
            </label>
            <textarea
              id="dlg-text"
              rows="5"
              [value]="dialogText()"
              (input)="dialogText.set($any($event.target).value)"
            ></textarea>
            @if (dialogError()) {
              <p class="error" role="alert">{{ dialogError() }}</p>
            }
            <div class="row end">
              <button type="button" class="btn" (click)="closeDialog()">Cancel</button>
              <button type="button" class="btn primary" (click)="submitDialog()">
                Post fix
              </button>
            </div>
          </div>
        </div>
      }
    }
  `,
  styles: `
    :host {
      display: block;
    }
    .back {
      display: inline-flex;
      align-items: center;
      gap: var(--sr-space-2);
      margin-bottom: var(--sr-space-3);
      color: var(--sr-text-secondary);
      text-decoration: none;
      font-size: 14px;
    }
    .head {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-start;
      justify-content: space-between;
      gap: var(--sr-space-3);
      margin-bottom: var(--sr-space-4);
    }
    .head h1 {
      margin: 0;
      font-size: 22px;
    }
    .id {
      margin: 0 0 2px;
      font-size: 13px;
    }
    .chips {
      display: flex;
      align-items: center;
      gap: var(--sr-space-2);
    }
    .new {
      padding: 2px 10px;
      border-radius: 999px;
      background: var(--sr-primary);
      color: #fff;
      font-size: 12px;
      font-weight: 600;
    }
    .layout {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 320px;
      gap: var(--sr-space-4);
      align-items: start;
    }
    .main,
    .side,
    .stack {
      display: flex;
      flex-direction: column;
      gap: var(--sr-space-4);
    }
    .stack {
      gap: var(--sr-space-2);
    }
    .card {
      display: flex;
      flex-direction: column;
      gap: var(--sr-space-2);
      padding: var(--sr-space-4);
      background: var(--sr-surface);
      border: 1px solid var(--sr-border);
      border-radius: var(--sr-radius-card);
    }
    .badge {
      padding: 2px 10px;
      border-radius: 6px;
      color: #fff;
      font-size: 12px;
      font-weight: 700;
      background: #64748b;
    }
    .badge.P1 { background: #dc2626; }
    .badge.P2 { background: #ea580c; }
    .badge.P3 { background: #b45309; }
    .score {
      display: flex;
      align-items: center;
      gap: var(--sr-space-3);
    }
    .bar {
      flex: 1;
      height: 10px;
      border-radius: 999px;
      background: var(--sr-border);
      overflow: hidden;
    }
    .fill {
      height: 100%;
      background: #64748b;
    }
    .fill.P1 { background: #dc2626; }
    .fill.P2 { background: #ea580c; }
    .fill.P3 { background: #b45309; }
    .factors {
      margin: 0;
      padding-left: 18px;
      font-size: 14px;
    }
    .override-note {
      margin: 0;
      font-size: 13px;
      color: var(--sr-text-secondary);
    }
    .card.internal {
      border-style: dashed;
    }
    h2 {
      display: flex;
      align-items: center;
      gap: var(--sr-space-2);
      margin: 0;
      font-size: 16px;
    }
    .pre {
      margin: 0;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }
    .meta {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
      gap: var(--sr-space-3);
      margin: var(--sr-space-2) 0 0;
      font-size: 13px;
    }
    .meta dt {
      color: var(--sr-text-secondary);
    }
    .meta dd {
      margin: 0;
    }
    .timeline,
    .comments {
      display: flex;
      flex-direction: column;
      gap: var(--sr-space-2);
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .timeline li {
      display: flex;
      flex-wrap: wrap;
      gap: var(--sr-space-3);
      font-size: 14px;
    }
    .comment {
      padding: var(--sr-space-3);
      border: 1px solid var(--sr-border);
      border-radius: var(--sr-radius-control);
      background: var(--sr-bg);
    }
    .comment.fix {
      border-color: var(--sr-success);
    }
    .comment.fix-rejection {
      border-color: var(--sr-danger);
    }
    .c-head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--sr-space-2);
      margin-bottom: var(--sr-space-1);
      font-size: 13px;
    }
    .tag {
      padding: 1px 8px;
      border: 1px solid var(--sr-border);
      border-radius: 999px;
      font-size: 11px;
      font-weight: 600;
      color: var(--sr-text-secondary);
    }
    .tag.fix {
      color: var(--sr-success);
    }
    .tag.rej {
      color: var(--sr-danger);
    }
    .field {
      margin-top: var(--sr-space-2);
      font-size: 13px;
      font-weight: 600;
    }
    textarea,
    select {
      width: 100%;
      padding: 8px 10px;
      border: 1px solid var(--sr-border);
      border-radius: var(--sr-radius-control);
      background: var(--sr-surface);
      color: var(--sr-text);
      font: inherit;
    }
    .row {
      display: flex;
      flex-wrap: wrap;
      gap: var(--sr-space-2);
    }
    .row.end {
      justify-content: flex-end;
      margin-top: var(--sr-space-3);
    }
    .error {
      margin: 0;
      color: var(--sr-danger);
      font-size: 13px;
    }
    .btn {
      display: inline-block;
      padding: 8px 16px;
      border: 1px solid var(--sr-border);
      border-radius: var(--sr-radius-control);
      background: var(--sr-surface);
      color: var(--sr-text);
      font-weight: 600;
      text-decoration: none;
      text-align: center;
      cursor: pointer;
    }
    .btn:hover {
      background: var(--sr-bg);
    }
    .btn.primary {
      border-color: var(--sr-primary);
      background: var(--sr-primary);
      color: #fff;
    }
    .btn.primary:hover {
      background: var(--sr-primary-dark);
    }
    .backdrop {
      position: fixed;
      inset: 0;
      z-index: 1000;
      display: grid;
      place-items: center;
      padding: var(--sr-space-4);
      background: rgba(15, 23, 42, 0.55);
    }
    .dialog {
      width: 100%;
      max-width: 480px;
      padding: var(--sr-space-5);
      display: flex;
      flex-direction: column;
      gap: var(--sr-space-2);
      background: var(--sr-surface);
      color: var(--sr-text);
      border-radius: var(--sr-radius-card);
      box-shadow: 0 20px 50px rgba(15, 23, 42, 0.35);
    }
    @media (max-width: 899px) {
      .layout {
        grid-template-columns: 1fr;
      }
    }
    @media (max-width: 719px) {
      .backdrop {
        align-items: end;
        padding: 0;
      }
      .dialog {
        max-width: none;
        border-radius: var(--sr-radius-card) var(--sr-radius-card) 0 0;
      }
    }
  `,
})
export class PortalTicketDetailComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly auth = inject(AuthSessionService);
  private readonly portal = inject(TicketPortalService);
  private readonly lifecycle = inject(TicketLifecycleService);
  private readonly curation = inject(KbCurationService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly dialogEl = viewChild<ElementRef<HTMLElement>>('dialogEl');
  private readonly params = toSignal(this.route.paramMap);
  private previouslyFocused: HTMLElement | null = null;

  protected readonly priorities = PRIORITIES;
  protected readonly teams = TEAMS;
  protected readonly overridePriority = signal<AiPriority>('P3');
  protected readonly overrideReason = signal('');
  protected readonly teamChoice = signal('');
  protected readonly developers: PortalUser[] = this.auth.users.filter((u) => u.role === 'developer');

  protected readonly user = this.auth.currentUser;
  protected readonly ticketId = computed(() => this.params()?.get('id') ?? '');

  /** Null for unknown and out-of-scope ids alike. Clients only ever receive a ClientTicketView. */
  protected readonly ticket = computed<TicketView | null>(() => {
    const u = this.user();
    return u ? (this.portal.getTicketFor(u, this.ticketId()) ?? null) : null;
  });
  protected readonly staff = computed(() => {
    const t = this.ticket();
    return t && isStaffView(t) ? t : null;
  });
  protected readonly kbCase = computed(() => {
    const t = this.ticket();
    return t && isStaffView(t) ? this.curation.caseForTicket(t.id) : undefined;
  });

  protected readonly canSetPriority = computed(() => {
    const role = this.user()?.role;
    return role === 'support' || role === 'supportLead' || role === 'engineeringLead';
  });
  protected readonly canAssign = computed(() => {
    const role = this.user()?.role;
    const status = this.ticket()?.status;
    return (role === 'support' || role === 'supportLead') && (status === 'Open' || status === 'In Progress');
  });
  protected readonly canPostFix = computed(() => {
    const u = this.user();
    const t = this.ticket();
    if (!u || !t || t.status !== 'In Progress') {
      return false;
    }
    return u.role === 'engineeringLead' || (u.role === 'developer' && this.staff()?.assigneeId === u.id);
  });
  protected readonly canDraftKb = computed(() => {
    const role = this.user()?.role;
    return role === 'support' || role === 'supportLead';
  });
  protected readonly hasActions = computed(
    () =>
      this.canSetPriority() ||
      this.canAssign() ||
      this.canPostFix(),
  );

  protected readonly developerId = signal('');
  protected readonly noteText = signal('');
  protected readonly noteError = signal<string | null>(null);
  protected readonly actionError = signal<string | null>(null);
  protected readonly kbError = signal<string | null>(null);
  protected readonly dialog = signal<DialogKind | null>(null);
  protected readonly dialogText = signal('');
  protected readonly dialogError = signal<string | null>(null);

  constructor() {
    // Reset transient form state when navigating to another ticket.
    effect(() => {
      this.ticketId();
      untracked(() => {
        this.developerId.set('');
        this.overrideReason.set('');
        this.teamChoice.set('');
        this.noteText.set('');
        this.noteError.set(null);
        this.actionError.set(null);
        this.kbError.set(null);
        this.closeDialog(false);
      });
    });

    const onRoleChanged = (): void => this.closeDialog(false);
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && this.dialog()) {
        event.preventDefault();
        this.closeDialog();
      }
    };
    document.addEventListener(PORTAL_ROLE_CHANGED_EVENT, onRoleChanged);
    document.addEventListener('keydown', onKey);
    this.destroyRef.onDestroy(() => {
      document.removeEventListener(PORTAL_ROLE_CHANGED_EVENT, onRoleChanged);
      document.removeEventListener('keydown', onKey);
    });
  }

  protected teamLabel(id: TeamId | null | undefined): string {
    return teamName(id);
  }

  protected applyOverride(): void {
    const u = this.user();
    if (!u) {
      return;
    }
    const ok = this.report(
      this.portal.overrideAiPriority(u, this.ticketId(), this.overridePriority(), this.overrideReason()),
      `Priority overridden to ${this.overridePriority()}.`,
    );
    if (ok) {
      this.overrideReason.set('');
    }
  }

  protected applyTeam(): void {
    const u = this.user();
    const team = this.teamChoice();
    if (!u) {
      return;
    }
    if (!team) {
      this.actionError.set('Choose a team.');
      return;
    }
    this.report(this.portal.assignTeam(u, this.ticketId(), team as TeamId), 'Team assigned.');
  }

  protected assign(): void {
    const u = this.user();
    if (!u) {
      return;
    }
    const ok = this.report(
      this.lifecycle.applyAction(u, this.ticketId(), { type: 'assign', developerId: this.developerId() }),
      'Developer assigned.',
    );
    if (ok) {
      this.developerId.set('');
    }
  }

  protected addNote(): void {
    const u = this.user();
    if (!u) {
      return;
    }
    const result = this.portal.addInternalNote(u, this.ticketId(), this.noteText());
    if (result.ok) {
      this.noteText.set('');
      this.noteError.set(null);
      this.toast.show('Internal note added.', { kind: 'success' });
    } else {
      this.noteError.set(result.error);
    }
  }

  protected draftKb(): void {
    const u = this.user();
    if (!u) {
      return;
    }
    const result = this.curation.startManually(u, this.ticketId());
    if (result.ok) {
      this.kbError.set(null);
      this.toast.show('KB draft started.', { kind: 'success' });
    } else {
      this.kbError.set(result.error);
    }
  }

  protected openDialog(kind: DialogKind, event?: Event): void {
    this.previouslyFocused = (event?.currentTarget as HTMLElement | null) ?? (document.activeElement as HTMLElement | null);
    this.actionError.set(null);
    this.dialogText.set('');
    this.dialogError.set(null);
    this.dialog.set(kind);
    const sub = timer(0).subscribe(() => {
      const root = this.dialogEl()?.nativeElement;
      (root?.querySelector<HTMLElement>(FOCUSABLE) ?? root)?.focus();
    });
    this.destroyRef.onDestroy(() => sub.unsubscribe());
  }

  protected closeDialog(restoreFocus = true): void {
    if (this.dialog() === null) {
      return;
    }
    this.dialog.set(null);
    this.dialogText.set('');
    this.dialogError.set(null);
    if (restoreFocus && this.previouslyFocused?.isConnected) {
      this.previouslyFocused.focus();
    }
    this.previouslyFocused = null;
  }

  protected submitDialog(): void {
    const u = this.user();
    const kind = this.dialog();
    if (!u || !kind) {
      return;
    }
    const text = this.dialogText();
    const result = this.lifecycle.applyAction(u, this.ticketId(), { type: 'postFix', body: text });
    if (result.ok) {
      this.closeDialog();
      this.toast.show('Fix posted. Waiting for the customer.', { kind: 'success' });
    } else {
      this.dialogError.set(result.error);
    }
  }

  protected onBackdropClick(event: MouseEvent): void {
    if (event.target === event.currentTarget) {
      this.closeDialog();
    }
  }

  /** Keeps Tab focus inside the dialog. */
  protected onDialogKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Tab') {
      return;
    }
    const root = this.dialogEl()?.nativeElement;
    if (!root) {
      return;
    }
    const items = Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE));
    if (items.length === 0) {
      event.preventDefault();
      root.focus();
      return;
    }
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;
    if (event.shiftKey && (active === first || !root.contains(active))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (active === last || !root.contains(active))) {
      event.preventDefault();
      first.focus();
    }
  }

  /** Shows a toast on success or the inline error on failure. Returns whether the action succeeded. */
  private report(result: PortalActionResult, successMessage: string): boolean {
    if (result.ok) {
      this.actionError.set(null);
      this.toast.show(successMessage, { kind: 'success' });
      return true;
    }
    this.actionError.set(result.error);
    return false;
  }
}
