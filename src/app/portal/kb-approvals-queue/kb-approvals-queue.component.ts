import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ApproverRole, KbCase, KbRevision } from '../../models/kb-curation.model';
import { ToastService } from '../../services/toast.service';
import { AuthSessionService } from '../../services/auth-session.service';
import { KbCurationService } from '../../services/kb-curation.service';
import { KnowledgeRepositoryService } from '../../services/knowledge-repository.service';

type QueueTab = 'pending' | 'progress' | 'rejected' | 'published';

interface TabDef {
  id: QueueTab;
  label: string;
}

const TABS: TabDef[] = [
  { id: 'pending', label: 'Pending my approval' },
  { id: 'progress', label: 'In progress' },
  { id: 'rejected', label: 'Rejected and redrafting' },
  { id: 'published', label: 'Published' },
];

const ROLE_LABEL: Record<ApproverRole, string> = {
  supportLead: 'Support Lead',
  engineeringLead: 'Engineering Lead',
};

const APPROVER_ROLES: ApproverRole[] = ['supportLead', 'engineeringLead'];

/** KB approvals queue. Readable by every Exterro role; deciding happens on the draft review page. */
@Component({
  selector: 'sr-kb-approvals-queue',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  template: `
    <section class="queue" aria-labelledby="kbq-heading">
      <h1 id="kbq-heading">KB approvals</h1>
      <nav class="subnav" aria-label="Knowledge base">
        <a routerLink="/portal/kb/approvals" aria-current="page">Approvals</a>
        <a routerLink="/portal/kb/articles">Articles</a>
      </nav>

      <div class="tabs" role="tablist" aria-label="KB approval queues">
        @for (t of tabs; track t.id) {
          <button
            type="button"
            role="tab"
            class="tab"
            [id]="'kbq-tab-' + t.id"
            [attr.aria-selected]="tab() === t.id"
            [attr.aria-controls]="'kbq-panel'"
            [class.active]="tab() === t.id"
            (click)="tab.set(t.id)"
          >
            {{ t.label }} <span class="count">{{ counts()[t.id] }}</span>
          </button>
        }
      </div>

      <div id="kbq-panel" role="tabpanel" [attr.aria-labelledby]="'kbq-tab-' + tab()">
        @if (visible().length === 0) {
          <p class="empty">No cases in this tab.</p>
        } @else {
          <table class="table">
            <thead>
              <tr>
                <th scope="col">Article</th>
                <th scope="col">Source ticket</th>
                <th scope="col">Revision</th>
                <th scope="col">Pre-check flags</th>
                <th scope="col">Support Lead</th>
                <th scope="col">Engineering Lead</th>
                <th scope="col">Actions</th>
              </tr>
            </thead>
            <tbody>
              @for (c of visible(); track c.id) {
                <tr>
                  <td>
                    <a [routerLink]="['/portal/kb/drafts', c.id]">{{ title(c) }}</a>
                    <div class="sub">{{ c.id }}</div>
                  </td>
                  <td>
                    @if (c.ticketId) {
                      <a [routerLink]="['/portal/tickets', c.ticketId]">{{ c.ticketId }}</a>
                    } @else {
                      Manual
                    }
                  </td>
                  <td>{{ revisionLabel(c) }}</td>
                  <td>{{ flags(c) }}</td>
                  @for (role of approverRoles; track role) {
                    <td>
                      <span class="state" [class]="'state ' + approvalClass(c, role)">{{
                        approvalState(c, role)
                      }}</span>
                    </td>
                  }
                  <td class="actions">
                    @if (canDecide(c)) {
                      <button type="button" class="btn primary" (click)="approve(c)">Approve</button>
                      <button type="button" class="btn" (click)="openReject(c)">Reject</button>
                    }
                    <a class="btn" [routerLink]="['/portal/kb/drafts', c.id]">Review</a>
                  </td>
                </tr>
              }
            </tbody>
          </table>
        }
      </div>
      @if (error()) {
        <p class="error" role="alert">{{ error() }}</p>
      }
      @if (rejectingId()) {
        <div class="backdrop">
          <div class="dialog" role="dialog" aria-modal="true" aria-labelledby="kbq-rej-title" (keydown.escape)="closeReject()">
            <h2 id="kbq-rej-title">Reject this revision</h2>
            <label for="kbq-rej-reason">Reason (required)</label>
            <textarea id="kbq-rej-reason" rows="4" [value]="reason()" (input)="reason.set($any($event.target).value)"></textarea>
            @if (reasonError()) {
              <p class="error" role="alert">{{ reasonError() }}</p>
            }
            <div class="row">
              <button type="button" class="btn" (click)="closeReject()">Cancel</button>
              <button type="button" class="btn primary" (click)="submitReject()">Reject</button>
            </div>
          </div>
        </div>
      }
    </section>
  `,
  styles: `
    .queue { max-width: 1000px; margin: 0 auto; padding: 24px 16px; }
    h1 { margin: 0 0 8px; font-size: 1.4rem; }
    .subnav { display: flex; gap: 16px; margin-bottom: 16px; }
    .subnav a { color: #6b4fd8; }
    .tabs { display: flex; flex-wrap: wrap; gap: 4px; border-bottom: 1px solid #d5dde5; margin-bottom: 12px; }
    .tab { padding: 8px 14px; border: 1px solid transparent; border-bottom: none; background: none; cursor: pointer; border-radius: 6px 6px 0 0; color: #334155; }
    .tab.active { background: #fff; border-color: #d5dde5; font-weight: 600; color: #0f172a; }
    .tab:focus-visible, a:focus-visible { outline: 2px solid #6b4fd8; outline-offset: 2px; }
    .count { display: inline-block; min-width: 1.4em; margin-left: 4px; padding: 0 6px; border-radius: 999px; background: #e2e8f0; font-size: 0.75rem; text-align: center; }
    .empty { color: #5b6b7a; }
    .table { width: 100%; border-collapse: collapse; background: #fff; }
    th, td { text-align: left; padding: 8px 10px; border-bottom: 1px solid #e2e8f0; vertical-align: top; }
    .sub { font-size: 0.75rem; color: #5b6b7a; }
    .state { font-size: 0.8rem; font-weight: 600; }
    .state.approved { color: #166534; }
    .state.rejected { color: #b91c1c; }
    .state.pending { color: #5b6b7a; }
    .actions { display: flex; flex-wrap: wrap; gap: 6px; }
    .btn { display: inline-block; padding: 4px 10px; border: 1px solid #d5dde5; border-radius: 6px; background: #fff; color: #0f172a; font: inherit; font-size: 0.85rem; text-decoration: none; cursor: pointer; }
    .btn.primary { background: #6b4fd8; border-color: #6b4fd8; color: #fff; }
    .btn:focus-visible, textarea:focus-visible { outline: 2px solid #6b4fd8; outline-offset: 2px; }
    .error { color: #b91c1c; }
    .backdrop { position: fixed; inset: 0; z-index: 1000; display: grid; place-items: center; background: rgba(15, 23, 42, 0.55); }
    .dialog { width: 100%; max-width: 440px; padding: 20px; display: flex; flex-direction: column; gap: 8px; background: #fff; border-radius: 8px; }
    .dialog h2 { margin: 0; font-size: 1.1rem; }
    .row { display: flex; justify-content: flex-end; gap: 8px; }
  `,
})
export class KbApprovalsQueueComponent {
  private readonly curation = inject(KbCurationService);
  private readonly repository = inject(KnowledgeRepositoryService);
  private readonly auth = inject(AuthSessionService);
  private readonly toast = inject(ToastService);

  protected readonly tabs = TABS;
  protected readonly approverRoles = APPROVER_ROLES;
  protected readonly tab = signal<QueueTab>('pending');
  protected readonly error = signal<string | null>(null);
  protected readonly rejectingId = signal<string | null>(null);
  protected readonly reason = signal('');
  protected readonly reasonError = signal<string | null>(null);

  private readonly grouped = computed(() => {
    const user = this.auth.currentUser();
    const role = user && (APPROVER_ROLES as string[]).includes(user.role) ? user.role : null;
    const groups: Record<QueueTab, KbCase[]> = {
      pending: [],
      progress: [],
      rejected: [],
      published: [],
    };
    for (const c of this.curation.cases()) {
      const rev = this.current(c);
      if (c.state === 'published') {
        groups.published.push(c);
      } else if (
        c.state === 'pending-approval' &&
        role &&
        rev &&
        !rev.decisions.some((d) => d.role === role)
      ) {
        groups.pending.push(c);
      } else if (c.state === 'rejected' || (c.state === 'pending-approval' && rev?.redraftReason)) {
        groups.rejected.push(c);
      } else {
        groups.progress.push(c);
      }
    }
    return groups;
  });

  protected readonly visible = computed(() => this.grouped()[this.tab()]);

  protected readonly counts = computed(() => {
    const g = this.grouped();
    return {
      pending: g.pending.length,
      progress: g.progress.length,
      rejected: g.rejected.length,
      published: g.published.length,
    };
  });

  /** True for a lead who has not yet decided on the current revision of a pending case. */
  protected canDecide(c: KbCase): boolean {
    const role = this.auth.currentUser()?.role;
    const rev = this.current(c);
    return (
      c.state === 'pending-approval' &&
      !!rev &&
      (role === 'supportLead' || role === 'engineeringLead') &&
      !rev.decisions.some((d) => d.role === role)
    );
  }

  protected approve(c: KbCase): void {
    const u = this.auth.currentUser();
    if (!u) {
      return;
    }
    const result = this.curation.decide(u, c.id, 'approve');
    if (result.ok) {
      this.error.set(null);
      this.toast.show(result.case.state === 'published' ? 'Approved. The article is published.' : 'Approved.', {
        kind: 'success',
      });
    } else {
      this.error.set(result.error);
    }
  }

  protected openReject(c: KbCase): void {
    this.error.set(null);
    this.reason.set('');
    this.reasonError.set(null);
    this.rejectingId.set(c.id);
  }

  protected closeReject(): void {
    this.rejectingId.set(null);
  }

  protected submitReject(): void {
    const u = this.auth.currentUser();
    const id = this.rejectingId();
    if (!u || !id) {
      return;
    }
    if (this.reason().trim() === '') {
      this.reasonError.set('A reason is required to reject.');
      return;
    }
    const result = this.curation.decide(u, id, 'reject', this.reason());
    if (result.ok) {
      this.closeReject();
      this.toast.show('Rejected. The agent is redrafting with your reason.', { kind: 'success' });
    } else {
      this.reasonError.set(result.error);
    }
  }

  protected title(c: KbCase): string {
    return this.current(c)?.content.title ?? this.repository.get(c.articleId)?.title ?? c.articleId;
  }

  protected revisionLabel(c: KbCase): string {
    return c.revisions.length === 0 ? 'Drafting' : `Revision ${c.revisions.length}`;
  }

  protected flags(c: KbCase): string {
    const rev = this.current(c);
    if (!rev) {
      return 'None';
    }
    const parts: string[] = [];
    if (rev.precheck.totalRedactions > 0) {
      parts.push(`${rev.precheck.totalRedactions} redacted`);
    }
    const dups = rev.precheck.duplicates.filter((d) => d.level === 'duplicate').length;
    const similar = rev.precheck.duplicates.length - dups;
    if (dups > 0) {
      parts.push(`${dups} duplicate`);
    }
    if (similar > 0) {
      parts.push(`${similar} similar`);
    }
    return parts.length ? parts.join(', ') : 'None';
  }

  protected approvalState(c: KbCase, role: ApproverRole): string {
    const label = ROLE_LABEL[role];
    const d = this.current(c)?.decisions.find((x) => x.role === role);
    if (!d) {
      return `${label}: Pending`;
    }
    return `${label}: ${d.decision === 'approve' ? 'Approved' : 'Rejected'}`;
  }

  protected approvalClass(c: KbCase, role: ApproverRole): string {
    const d = this.current(c)?.decisions.find((x) => x.role === role);
    return d ? (d.decision === 'approve' ? 'approved' : 'rejected') : 'pending';
  }

  private current(c: KbCase): KbRevision | undefined {
    return c.revisions[c.revisions.length - 1];
  }
}
