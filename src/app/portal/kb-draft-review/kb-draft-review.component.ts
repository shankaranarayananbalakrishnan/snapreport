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
import { ApproverRole, KbCaseState, KbDecision } from '../../models/kb-curation.model';
import { AuthSessionService } from '../../services/auth-session.service';
import { KbCurationService } from '../../services/kb-curation.service';
import { KnowledgeRepositoryService } from '../../services/knowledge-repository.service';
import { ToastService } from '../../services/toast.service';
import { EmptyStateComponent } from '../../shared/empty-state.component';
import { IconComponent } from '../../shared/icon.component';
import { PORTAL_ROLE_CHANGED_EVENT } from '../portal-shell/portal-shell.component';

const FOCUSABLE =
  'button:not([disabled]), input:not([disabled]), a[href], select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const APPROVERS: { role: ApproverRole; label: string }[] = [
  { role: 'supportLead', label: 'Support Lead' },
  { role: 'engineeringLead', label: 'Engineering Lead' },
];

const STATE_LABELS: Record<KbCaseState, string> = {
  drafting: 'Drafting',
  'pending-approval': 'Pending approval',
  rejected: 'Rejected, redrafting',
  published: 'Published',
};

const REASON_REQUIRED = 'A reason is required to reject.';
const ALREADY_DECIDED = "You've already decided on this revision.";

@Component({
  selector: 'sr-kb-draft-review',
  standalone: true,
  imports: [DatePipe, RouterLink, EmptyStateComponent, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (!user()) {
      <sr-empty-state icon="user" title="Sign in required" message="Sign in to review KB drafts.">
        <a class="btn primary" routerLink="/portal/login">Go to sign in</a>
      </sr-empty-state>
    } @else if (!kbCase()) {
      <sr-empty-state icon="alert" title="We couldn't find that KB case.">
        <a class="btn primary" routerLink="/portal/kb/approvals">Back to approvals</a>
      </sr-empty-state>
    } @else {
      @let c = kbCase()!;
      <a class="back" routerLink="/portal/kb/approvals"><sr-icon name="arrowLeft" /> KB approvals</a>

      <header class="head">
        <div>
          <p class="id sr-muted">{{ c.id }} · {{ c.ticketId ? 'Source ticket ' + c.ticketId : 'Manual article' }}</p>
          <h1>{{ current()?.content?.title ?? 'KB draft' }}</h1>
        </div>
        <div class="chips">
          <span class="tag">{{ stateLabel() }}</span>
          @if (current(); as rev) {
            <span class="tag">Revision {{ rev.revision }}</span>
          }
        </div>
      </header>

      @if (!current()) {
        <section class="card" aria-live="polite">
          <p class="sr-muted">The agent is still drafting this entry. It will appear here shortly.</p>
        </section>
      } @else {
        @let rev = current()!;
        <div class="layout">
          <div class="main">
            <section class="card" aria-labelledby="content-h">
              <h2 id="content-h">Draft content</h2>
              <dl class="fields">
                <div>
                  <dt>Issue</dt>
                  <dd class="pre">{{ rev.content.issue }}</dd>
                </div>
                <div>
                  <dt>Signature</dt>
                  <dd><code class="pre">{{ rev.content.signature }}</code></dd>
                </div>
                <div>
                  <dt>Workaround steps</dt>
                  <dd>
                    @if (rev.content.workaround.length === 0) {
                      <span class="sr-muted">No steps.</span>
                    } @else {
                      <ol class="steps">
                        @for (s of rev.content.workaround; track $index) {
                          <li class="pre">{{ s }}</li>
                        }
                      </ol>
                    }
                  </dd>
                </div>
                <div>
                  <dt>Affected version</dt>
                  <dd>{{ rev.content.affectedVersion }}</dd>
                </div>
              </dl>
            </section>

            <section class="card" aria-labelledby="pre-h">
              <h2 id="pre-h">Pre-check</h2>
              <p>
                <strong>{{ rev.precheck.totalRedactions }}</strong>
                {{ rev.precheck.totalRedactions === 1 ? 'value was' : 'values were' }} redacted.
              </p>
              @if (rev.precheck.redactions.length > 0) {
                <ul class="plain">
                  @for (r of rev.precheck.redactions; track r.kind) {
                    <li>{{ r.count }} × {{ r.kind }}</li>
                  }
                </ul>
              }
              @if (rev.precheck.duplicates.length === 0) {
                <p class="sr-muted">No duplicate or similar articles found.</p>
              } @else {
                <ul class="plain">
                  @for (d of rev.precheck.duplicates; track d.articleId) {
                    <li>
                      <span class="tag" [class.warn]="d.level === 'duplicate'">
                        {{ d.level === 'duplicate' ? 'Duplicate' : 'Similar' }}
                      </span>
                      {{ d.articleId }} · {{ d.title }} ({{ similarityPercent(d.similarity) }}% similar)
                    </li>
                  }
                </ul>
              }
            </section>

            <section class="card" aria-labelledby="hist-h">
              <h2 id="hist-h">Revision history</h2>
              <ol class="history">
                @for (r of reversedRevisions(); track r.revision) {
                  <li>
                    <div class="c-head">
                      <strong>Revision {{ r.revision }}</strong>
                      <span class="sr-muted">{{ r.createdAt | date: 'medium' }}</span>
                    </div>
                    @if (r.redraftReason) {
                      <p class="pre">Redrafted after rejection: {{ r.redraftReason }}</p>
                    }
                    @if (r.decisions.length === 0) {
                      <p class="sr-muted">No decisions yet.</p>
                    } @else {
                      <ul class="plain">
                        @for (d of r.decisions; track d.role) {
                          <li>
                            {{ roleLabel(d.role) }}: {{ d.userName }}
                            {{ d.decision === 'approve' ? 'approved' : 'rejected' }}
                            ({{ d.at | date: 'medium' }})
                            @if (d.reason) {
                              <span class="pre reason">Reason: {{ d.reason }}</span>
                            }
                          </li>
                        }
                      </ul>
                    }
                  </li>
                }
              </ol>
            </section>
          </div>

          <aside class="side" aria-label="Approval">
            <section class="card" aria-labelledby="appr-h">
              <h2 id="appr-h">Approval status</h2>
              <ul class="plain">
                @for (a of approvalRows(); track a.role) {
                  <li class="appr">
                    <span>{{ a.label }}</span>
                    <span class="tag" [class.ok]="a.status === 'Approved'" [class.warn]="a.status === 'Rejected'">
                      {{ a.status }}
                    </span>
                  </li>
                }
              </ul>

              @if (canDecide()) {
                <div class="row">
                  <button type="button" class="btn primary" (click)="approve()">Approve</button>
                  <button type="button" class="btn" (click)="openReject($event)">Reject</button>
                </div>
              } @else if (alreadyDecided()) {
                <p class="sr-muted" role="status">{{ alreadyDecidedMessage }}</p>
              } @else if (isApprover() && c.state !== 'pending-approval') {
                <p class="sr-muted">This case is not waiting for a decision.</p>
              } @else if (!isApprover()) {
                <p class="sr-muted">Only the Support Lead and the Engineering Lead can decide.</p>
              }
              @if (actionError()) {
                <p class="error" role="alert">{{ actionError() }}</p>
              }
            </section>
          </aside>
        </div>
      }

      @if (rejecting()) {
        <div class="backdrop" (click)="onBackdropClick($event)">
          <div
            #dialogEl
            class="dialog"
            role="dialog"
            aria-modal="true"
            tabindex="-1"
            aria-labelledby="rej-title"
            (keydown)="onDialogKeydown($event)"
          >
            <h2 id="rej-title">Reject this revision</h2>
            <label class="field" for="rej-reason">Reason (required)</label>
            <textarea
              id="rej-reason"
              rows="5"
              [value]="reason()"
              [attr.aria-invalid]="reasonError() ? 'true' : null"
              [attr.aria-describedby]="reasonError() ? 'rej-error' : null"
              (input)="reason.set($any($event.target).value)"
            ></textarea>
            @if (reasonError()) {
              <p id="rej-error" class="error" role="alert">{{ reasonError() }}</p>
            }
            <div class="row end">
              <button type="button" class="btn" (click)="closeReject()">Cancel</button>
              <button type="button" class="btn primary" (click)="submitReject()">Reject</button>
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
    .layout {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 320px;
      gap: var(--sr-space-4);
      align-items: start;
    }
    .main,
    .side {
      display: flex;
      flex-direction: column;
      gap: var(--sr-space-4);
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
    h2 {
      margin: 0;
      font-size: 16px;
    }
    p {
      margin: 0;
    }
    .pre {
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }
    .fields {
      display: flex;
      flex-direction: column;
      gap: var(--sr-space-3);
      margin: 0;
    }
    .fields dt {
      font-size: 13px;
      font-weight: 600;
      color: var(--sr-text-secondary);
    }
    .fields dd {
      margin: 2px 0 0;
    }
    .steps {
      margin: 0;
      padding-left: 20px;
    }
    .plain,
    .history {
      display: flex;
      flex-direction: column;
      gap: var(--sr-space-2);
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .history > li {
      padding: var(--sr-space-3);
      border: 1px solid var(--sr-border);
      border-radius: var(--sr-radius-control);
      background: var(--sr-bg);
    }
    .reason {
      display: block;
      color: var(--sr-danger);
    }
    .c-head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--sr-space-2);
      margin-bottom: var(--sr-space-1);
      font-size: 13px;
    }
    .appr {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--sr-space-2);
    }
    .tag {
      padding: 1px 8px;
      border: 1px solid var(--sr-border);
      border-radius: 999px;
      font-size: 11px;
      font-weight: 600;
      color: var(--sr-text-secondary);
    }
    .tag.ok {
      color: var(--sr-success);
    }
    .tag.warn {
      color: var(--sr-danger);
    }
    .field {
      margin-top: var(--sr-space-2);
      font-size: 13px;
      font-weight: 600;
    }
    textarea {
      width: 100%;
      padding: 8px 10px;
      border: 1px solid var(--sr-border);
      border-radius: var(--sr-radius-control);
      background: var(--sr-surface);
      color: var(--sr-text);
      font: inherit;
    }
    textarea[aria-invalid='true'] {
      border-color: var(--sr-danger);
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
export class KbDraftReviewComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly auth = inject(AuthSessionService);
  private readonly curation = inject(KbCurationService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);
  /** Injected so the article stays in sync with the case; not read directly. */
  protected readonly repository = inject(KnowledgeRepositoryService);

  private readonly dialogEl = viewChild<ElementRef<HTMLElement>>('dialogEl');
  private readonly params = toSignal(this.route.paramMap);
  private previouslyFocused: HTMLElement | null = null;

  protected readonly alreadyDecidedMessage = ALREADY_DECIDED;
  protected readonly user = this.auth.currentUser;
  protected readonly caseId = computed(() => this.params()?.get('id') ?? '');

  protected readonly kbCase = computed(() => {
    const id = this.caseId();
    // Reading the signal makes this recompute after each decision.
    return this.curation.cases().find((c) => c.id === id) ?? null;
  });
  protected readonly current = computed(() => {
    const revs = this.kbCase()?.revisions ?? [];
    return revs.length > 0 ? revs[revs.length - 1] : null;
  });
  protected readonly reversedRevisions = computed(() => [...(this.kbCase()?.revisions ?? [])].reverse());
  protected readonly stateLabel = computed(() => {
    const c = this.kbCase();
    return c ? STATE_LABELS[c.state] : '';
  });

  protected readonly isApprover = computed(() => {
    const role = this.user()?.role;
    return role === 'supportLead' || role === 'engineeringLead';
  });
  private readonly myDecision = computed<KbDecision | undefined>(() => {
    const role = this.user()?.role;
    return this.current()?.decisions.find((d) => d.role === role);
  });
  protected readonly alreadyDecided = computed(
    () => this.kbCase()?.state === 'pending-approval' && this.isApprover() && !!this.myDecision(),
  );
  protected readonly canDecide = computed(
    () => this.kbCase()?.state === 'pending-approval' && this.isApprover() && !this.myDecision(),
  );
  protected readonly approvalRows = computed(() => {
    const decisions = this.current()?.decisions ?? [];
    return APPROVERS.map((a) => {
      const d = decisions.find((x) => x.role === a.role);
      const status = !d ? 'Pending' : d.decision === 'approve' ? 'Approved' : 'Rejected';
      return { ...a, status };
    });
  });

  protected readonly rejecting = signal(false);
  protected readonly reason = signal('');
  protected readonly reasonError = signal<string | null>(null);
  protected readonly actionError = signal<string | null>(null);

  constructor() {
    effect(() => {
      this.caseId();
      untracked(() => {
        this.actionError.set(null);
        this.closeReject(false);
      });
    });

    const onRoleChanged = (): void => this.closeReject(false);
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && this.rejecting()) {
        event.preventDefault();
        this.closeReject();
      }
    };
    document.addEventListener(PORTAL_ROLE_CHANGED_EVENT, onRoleChanged);
    document.addEventListener('keydown', onKey);
    this.destroyRef.onDestroy(() => {
      document.removeEventListener(PORTAL_ROLE_CHANGED_EVENT, onRoleChanged);
      document.removeEventListener('keydown', onKey);
    });
  }

  protected roleLabel(role: ApproverRole): string {
    return APPROVERS.find((a) => a.role === role)?.label ?? role;
  }

  protected similarityPercent(value: number): number {
    return Math.round(value * 100);
  }

  protected approve(): void {
    const u = this.user();
    if (!u) {
      return;
    }
    const result = this.curation.decide(u, this.caseId(), 'approve');
    if (result.ok) {
      this.actionError.set(null);
      this.toast.show(
        result.case.state === 'published' ? 'Approved. The article is published.' : 'Approved.',
        { kind: 'success' },
      );
    } else {
      this.actionError.set(result.error);
    }
  }

  protected openReject(event?: Event): void {
    this.previouslyFocused =
      (event?.currentTarget as HTMLElement | null) ?? (document.activeElement as HTMLElement | null);
    this.actionError.set(null);
    this.reason.set('');
    this.reasonError.set(null);
    this.rejecting.set(true);
    const sub = timer(0).subscribe(() => {
      const root = this.dialogEl()?.nativeElement;
      (root?.querySelector<HTMLElement>(FOCUSABLE) ?? root)?.focus();
    });
    this.destroyRef.onDestroy(() => sub.unsubscribe());
  }

  protected closeReject(restoreFocus = true): void {
    if (!this.rejecting()) {
      return;
    }
    this.rejecting.set(false);
    this.reason.set('');
    this.reasonError.set(null);
    if (restoreFocus && this.previouslyFocused?.isConnected) {
      this.previouslyFocused.focus();
    }
    this.previouslyFocused = null;
  }

  protected submitReject(): void {
    const u = this.user();
    if (!u) {
      return;
    }
    if (this.reason().trim() === '') {
      this.reasonError.set(REASON_REQUIRED);
      return;
    }
    const result = this.curation.decide(u, this.caseId(), 'reject', this.reason());
    if (result.ok) {
      this.closeReject(false);
      this.toast.show('Rejected. The agent is redrafting with your reason.', { kind: 'success' });
    } else {
      this.reasonError.set(result.error);
    }
  }

  protected onBackdropClick(event: MouseEvent): void {
    if (event.target === event.currentTarget) {
      this.closeReject();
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
}
