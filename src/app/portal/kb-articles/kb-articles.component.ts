import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ApproverRole, KbCase, KbRevision } from '../../models/kb-curation.model';
import { ArticleCategory, ArticleStatus, KnowledgeArticle } from '../../models/knowledge-article.model';
import { AuthSessionService } from '../../services/auth-session.service';
import { KbCurationService, ManualArticleInput, validateManualArticle } from '../../services/kb-curation.service';
import { KnowledgeRepositoryService } from '../../services/knowledge-repository.service';
import { ToastService } from '../../services/toast.service';

const STATUS_LABELS: Record<ArticleStatus, string> = {
  draft: 'Draft',
  'pending-approval': 'Pending approval',
  approved: 'Approved',
  retired: 'Retired',
};

const CATEGORIES: ArticleCategory[] = ['Authentication', 'Performance', 'Data', 'Connectivity', 'Access', 'Uploads', 'Compatibility', 'Session'];

const APPROVER_ROLES: ApproverRole[] = ['supportLead', 'engineeringLead'];

interface Row {
  article: KnowledgeArticle;
  kbCase?: KbCase;
}

function current(c: KbCase): KbRevision | undefined {
  return c.revisions[c.revisions.length - 1];
}

/** 1 pending, 2 draft, 3 rejected, 4 approved, 5 retired. */
function rankOf(a: KnowledgeArticle, c?: KbCase): number {
  switch (a.status) {
    case 'pending-approval':
      return 1;
    case 'draft':
      return c?.state === 'rejected' ? 3 : 2;
    case 'approved':
      return 4;
    default:
      return 5;
  }
}

function timeOf(a: KnowledgeArticle, c?: KbCase): number {
  const iso = a.status === 'approved' ? a.publishedOn : c ? current(c)?.createdAt : undefined;
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isNaN(t) ? 0 : t;
}

/** Lists every knowledge article, with items awaiting action first. Leads can decide pending ones inline. */
@Component({
  selector: 'sr-portal-kb-articles',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  template: `
    <section class="articles" aria-labelledby="kba-heading">
      <div class="page-head">
        <h1 id="kba-heading">Knowledge articles</h1>
        <button type="button" class="btn primary" (click)="openNew()">+ New article</button>
      </div>
      <p class="summary" aria-live="polite">
        <span class="chip status-pending-approval">{{ pendingCount() }} pending approval</span>
      </p>

      @if (rows().length === 0) {
        <p class="empty">No knowledge articles.</p>
      } @else {
        <ul class="list">
          @for (r of rows(); track r.article.id) {
            @let a = r.article;
            <li class="item" [attr.data-status]="a.status">
              <div class="head">
                <span class="id">{{ a.id }}</span>
                <h2 class="title">{{ a.title }}</h2>
                <span class="chip" [class]="'chip status-' + a.status">{{ statusLabel(a.status) }}</span>
                <span class="version">{{ a.version }}</span>
              </div>
              <dl class="meta">
                <div>
                  <dt>Approvers</dt>
                  <dd>
                    @if (a.approvers.length === 0) {
                      None yet
                    } @else {
                      @for (p of a.approvers; track p.userId + p.role) {
                        <span class="approver">{{ p.name }} ({{ roleLabel(p.role) }})</span>
                      }
                    }
                  </dd>
                </div>
                <div>
                  <dt>Published</dt>
                  <dd>{{ a.publishedOn ? formatDate(a.publishedOn) : 'Not published' }}</dd>
                </div>
                @if (a.status === 'pending-approval' && r.kbCase) {
                  <div>
                    <dt>Status</dt>
                    <dd class="waiting">{{ waiting(r.kbCase) }}</dd>
                  </div>
                }
              </dl>
              @if (a.status === 'approved') {
                <span class="searchable">Searchable by Support Agent</span>
              }
              @if (a.status === 'pending-approval' && r.kbCase) {
                <div class="actions">
                  @if (canDecide(r.kbCase)) {
                    <button type="button" class="btn primary" (click)="approve(r.kbCase)">Approve</button>
                    <button type="button" class="btn" (click)="openReject(r.kbCase)">Reject</button>
                  }
                  @if (canReview()) {
                    <a class="btn" [routerLink]="['/portal/kb/drafts', r.kbCase.id]">Review</a>
                  }
                </div>
                @if (errorFor() === r.kbCase.id && error()) {
                  <p class="error" role="alert">{{ error() }}</p>
                }
              }
            </li>
          }
        </ul>
      }

      @if (newOpen()) {
        <div class="backdrop">
          <div
            #nd
            class="dialog wide"
            role="dialog"
            aria-modal="true"
            aria-labelledby="kba-new-title"
            (keydown.escape)="closeNew()"
            (keydown)="trapFocus($event, nd)"
          >
            <h2 id="kba-new-title">New article</h2>
            <label for="kba-n-title">Title (required, 5 to 120 characters)</label>
            <input id="kba-n-title" type="text" [value]="title()" (input)="title.set($any($event.target).value)" />
            @if (errs().title) { <p class="error" role="alert">{{ errs().title }}</p> }

            <label for="kba-n-cat">Category (required)</label>
            <select id="kba-n-cat" [value]="category()" (change)="category.set($any($event.target).value)">
              <option value="">Choose a category</option>
              @for (c of categories; track c) {
                <option [value]="c" [selected]="c === category()">{{ c }}</option>
              }
            </select>
            @if (errs().category) { <p class="error" role="alert">{{ errs().category }}</p> }

            <label for="kba-n-prob">Problem description (required)</label>
            <textarea id="kba-n-prob" rows="3" [value]="problem()" (input)="problem.set($any($event.target).value)"></textarea>
            @if (errs().problem) { <p class="error" role="alert">{{ errs().problem }}</p> }

            <fieldset>
              <legend>Symptoms (at least 1)</legend>
              @for (s of symptoms(); track $index) {
                <div class="row-line">
                  <input type="text" [attr.aria-label]="'Symptom ' + ($index + 1)" [value]="s" (input)="setSymptom($index, $any($event.target).value)" />
                  <button type="button" class="btn" [attr.aria-label]="'Remove symptom ' + ($index + 1)" (click)="removeSymptom($index)">Remove</button>
                </div>
              }
              <button type="button" class="btn" (click)="addSymptom()">Add symptom</button>
              @if (errs().symptoms) { <p class="error" role="alert">{{ errs().symptoms }}</p> }
            </fieldset>

            <fieldset>
              <legend>Workaround steps (at least 1)</legend>
              <ol class="steps-edit">
                @for (s of steps(); track $index) {
                  <li class="row-line">
                    <input type="text" [attr.aria-label]="'Step ' + ($index + 1)" [value]="s" (input)="setStep($index, $any($event.target).value)" />
                    <button type="button" class="btn" [attr.aria-label]="'Move step ' + ($index + 1) + ' up'" [disabled]="$index === 0" (click)="moveStep($index, -1)">Up</button>
                    <button type="button" class="btn" [attr.aria-label]="'Move step ' + ($index + 1) + ' down'" [disabled]="$index === steps().length - 1" (click)="moveStep($index, 1)">Down</button>
                    <button type="button" class="btn" [attr.aria-label]="'Remove step ' + ($index + 1)" (click)="removeStep($index)">Remove</button>
                  </li>
                }
              </ol>
              <button type="button" class="btn" (click)="addStep()">Add step</button>
              @if (errs().workaround) { <p class="error" role="alert">{{ errs().workaround }}</p> }
            </fieldset>

            <label for="kba-n-kw">Keywords (comma-separated, at least 1)</label>
            <input id="kba-n-kw" type="text" [value]="keywords()" (input)="keywords.set($any($event.target).value)" />
            @if (errs().keywords) { <p class="error" role="alert">{{ errs().keywords }}</p> }

            <label for="kba-n-min">Estimated resolution time in minutes (1 to 480)</label>
            <input id="kba-n-min" type="number" [value]="minutes()" (input)="minutes.set($any($event.target).value)" />
            @if (errs().minutes) { <p class="error" role="alert">{{ errs().minutes }}</p> }

            <label for="kba-n-ver">Affected version (optional)</label>
            <input id="kba-n-ver" type="text" [value]="version()" (input)="version.set($any($event.target).value)" />

            @if (preview(); as p) {
              <section class="precheck" aria-live="polite">
                <h3>Pre-check</h3>
                <p>{{ p.totalRedactions }} {{ p.totalRedactions === 1 ? 'value' : 'values' }} will be redacted.</p>
                @for (d of p.duplicates; track d.articleId) {
                  <p class="flag" [class.dup]="d.level === 'duplicate'">
                    {{ d.level === 'duplicate' ? 'Possible duplicate' : 'Similar article' }}: {{ d.articleId }} {{ d.title }} ({{ (d.similarity * 100).toFixed(0) }}%)
                  </p>
                }
              </section>
            }

            <div class="row">
              <button type="button" class="btn" (click)="closeNew()">Cancel</button>
              <button type="button" class="btn primary" (click)="submitNew()">Submit for approval</button>
            </div>
          </div>
        </div>
      }

      @if (rejectingId()) {
        <div class="backdrop">
          <div
            #dialog
            class="dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="kba-rej-title"
            (keydown.escape)="closeReject()"
            (keydown)="trapFocus($event, dialog)"
          >
            <h2 id="kba-rej-title">Reject this revision</h2>
            <label for="kba-rej-reason">Reason (required)</label>
            <textarea
              id="kba-rej-reason"
              rows="4"
              autofocus
              [value]="reason()"
              (input)="reason.set($any($event.target).value)"
            ></textarea>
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
    .articles { max-width: 900px; margin: 0 auto; padding: 24px 16px; }
    h1 { margin: 0 0 16px; font-size: 1.4rem; }
    .empty { color: #5b6b7a; }
    .list { list-style: none; margin: 0; padding: 0; display: grid; gap: 10px; }
    .item { padding: 12px 14px; border: 1px solid #d5dde5; border-radius: 8px; background: #fff; }
    .head { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; }
    .id { font-family: monospace; color: #5b6b7a; }
    .title { margin: 0; font-size: 1rem; flex: 1 1 200px; }
    .chip { padding: 2px 10px; border-radius: 999px; font-size: 0.75rem; font-weight: 600; border: 1px solid #94a3b8; color: #334155; background: #f1f5f9; }
    .status-approved { border-color: #6b4fd8; color: #6b4fd8; background: #f3f1fd; }
    .status-pending-approval { border-color: #b45309; color: #92400e; background: #fffbeb; }
    .status-retired { border-color: #64748b; color: #475569; background: #e2e8f0; }
    .version { font-size: 0.8rem; padding: 2px 8px; border-radius: 4px; background: #e0f2fe; color: #075985; }
    .meta { display: flex; flex-wrap: wrap; gap: 4px 24px; margin: 8px 0 0; font-size: 0.85rem; }
    .meta dt { display: inline; font-weight: 600; margin-right: 6px; }
    .meta dd { display: inline; margin: 0; }
    .approver { display: inline-block; margin-right: 10px; }
    .searchable { display: inline-block; margin-top: 8px; font-size: 0.8rem; font-weight: 600; color: #6b4fd8; }
    .summary { margin: 0 0 12px; }
    .waiting { font-weight: 600; color: #92400e; }
    .actions { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
    .btn { display: inline-block; padding: 4px 10px; border: 1px solid #d5dde5; border-radius: 6px; background: #fff; color: #0f172a; font: inherit; font-size: 0.85rem; text-decoration: none; cursor: pointer; }
    .btn.primary { background: #6b4fd8; border-color: #6b4fd8; color: #fff; }
    .btn:focus-visible, textarea:focus-visible { outline: 2px solid #6b4fd8; outline-offset: 2px; }
    .error { color: #b91c1c; margin: 6px 0 0; }
    .backdrop { position: fixed; inset: 0; z-index: 1000; display: grid; place-items: center; background: rgba(15, 23, 42, 0.55); }
    .dialog { width: 100%; max-width: 440px; padding: 20px; display: flex; flex-direction: column; gap: 8px; background: #fff; border-radius: 8px; }
    .dialog h2 { margin: 0; font-size: 1.1rem; }
    .page-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 16px; }
    .page-head h1 { margin: 0; }
    .dialog.wide { max-width: 640px; max-height: 90vh; overflow-y: auto; }
    .dialog input, .dialog select, .dialog textarea { font: inherit; padding: 4px 8px; border: 1px solid #d5dde5; border-radius: 6px; }
    .dialog input:focus-visible, .dialog select:focus-visible { outline: 2px solid #6b4fd8; outline-offset: 2px; }
    .dialog fieldset { border: 1px solid #d5dde5; border-radius: 6px; display: flex; flex-direction: column; gap: 6px; }
    .row-line { display: flex; gap: 6px; }
    .row-line input { flex: 1 1 auto; min-width: 0; }
    .steps-edit { margin: 0; padding-left: 20px; display: grid; gap: 6px; }
    .precheck { border: 1px solid #d5dde5; border-radius: 6px; padding: 8px 12px; background: #f8fafc; }
    .precheck h3 { margin: 0 0 4px; font-size: 0.95rem; }
    .precheck p { margin: 2px 0; }
    .flag { color: #92400e; }
    .flag.dup { color: #b91c1c; font-weight: 600; }
    .row { display: flex; justify-content: flex-end; gap: 8px; }
  `,
})
export class KbArticlesComponent {
  private readonly repository = inject(KnowledgeRepositoryService);
  private readonly curation = inject(KbCurationService);
  private readonly auth = inject(AuthSessionService);
  private readonly toast = inject(ToastService);

  protected readonly error = signal<string | null>(null);
  protected readonly errorFor = signal<string | null>(null);
  protected readonly rejectingId = signal<string | null>(null);
  protected readonly reason = signal('');
  protected readonly reasonError = signal<string | null>(null);

  protected readonly categories = CATEGORIES;
  protected readonly newOpen = signal(false);
  protected readonly showErrors = signal(false);
  protected readonly title = signal('');
  protected readonly category = signal<ArticleCategory | ''>('');
  protected readonly problem = signal('');
  protected readonly symptoms = signal<string[]>(['']);
  protected readonly steps = signal<string[]>(['']);
  protected readonly keywords = signal('');
  protected readonly minutes = signal('');
  protected readonly version = signal('');

  private input(): ManualArticleInput {
    return {
      title: this.title(),
      category: this.category() as ArticleCategory,
      problem: this.problem(),
      symptoms: this.symptoms(),
      workaround: this.steps(),
      keywords: this.keywords(),
      estimatedResolutionMinutes: this.minutes(),
      affectedVersion: this.version(),
    };
  }

  protected readonly errs = computed(() => (this.showErrors() ? validateManualArticle(this.input()) : {}) as ReturnType<typeof validateManualArticle>);

  /** Pre-check of the form content, shown before the final submit. */
  protected readonly preview = computed(() =>
    this.newOpen() && this.title().trim() !== '' ? this.curation.previewManual(this.input()) : null,
  );

  protected openNew(): void {
    this.title.set('');
    this.category.set('');
    this.problem.set('');
    this.symptoms.set(['']);
    this.steps.set(['']);
    this.keywords.set('');
    this.minutes.set('');
    this.version.set('');
    this.showErrors.set(false);
    this.newOpen.set(true);
    setTimeout(() => document.getElementById('kba-n-title')?.focus());
  }

  protected closeNew(): void {
    this.newOpen.set(false);
  }

  protected setSymptom(i: number, v: string): void {
    this.symptoms.update((l) => l.map((x, n) => (n === i ? v : x)));
  }
  protected addSymptom(): void {
    this.symptoms.update((l) => [...l, '']);
  }
  protected removeSymptom(i: number): void {
    this.symptoms.update((l) => (l.length > 1 ? l.filter((_, n) => n !== i) : ['']));
  }
  protected setStep(i: number, v: string): void {
    this.steps.update((l) => l.map((x, n) => (n === i ? v : x)));
  }
  protected addStep(): void {
    this.steps.update((l) => [...l, '']);
  }
  protected removeStep(i: number): void {
    this.steps.update((l) => (l.length > 1 ? l.filter((_, n) => n !== i) : ['']));
  }
  protected moveStep(i: number, dir: -1 | 1): void {
    const j = i + dir;
    this.steps.update((l) => {
      if (j < 0 || j >= l.length) return l;
      const c = [...l];
      [c[i], c[j]] = [c[j], c[i]];
      return c;
    });
  }

  protected submitNew(): void {
    const u = this.auth.currentUser();
    this.showErrors.set(true);
    if (!u || Object.keys(validateManualArticle(this.input())).length > 0) {
      return;
    }
    const result = this.curation.createManual(u, this.input());
    if (result.ok) {
      this.closeNew();
      this.toast.show('Article submitted for approval.', { kind: 'success' });
    } else {
      this.toast.show(result.error, { kind: 'error' });
    }
  }

  protected readonly rows = computed<Row[]>(() => {
    const cases = this.curation.cases();
    const rows = this.repository.all().map((article, index) => {
      const kbCase = cases.find((c) => c.articleId === article.id);
      return { article, kbCase, index, rank: rankOf(article, kbCase), time: timeOf(article, kbCase) };
    });
    rows.sort((x, y) => x.rank - y.rank || y.time - x.time || x.index - y.index);
    return rows;
  });

  protected readonly pendingCount = computed(
    () => this.repository.all().filter((a) => a.status === 'pending-approval').length,
  );

  protected statusLabel(status: ArticleStatus): string {
    return STATUS_LABELS[status] ?? status;
  }

  protected roleLabel(role: ApproverRole): string {
    return role === 'supportLead' ? 'Support Lead' : 'Engineering Lead';
  }

  protected formatDate(iso: string): string {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString();
  }

  /** Names the approvers who have not yet approved the current revision. */
  protected waiting(c: KbCase): string {
    const rev = current(c);
    const missing = APPROVER_ROLES.filter(
      (r) => !rev?.decisions.some((d) => d.role === r && d.decision === 'approve'),
    );
    return missing.length === 0 ? 'Waiting: none' : `Waiting: ${missing.map((r) => this.roleLabel(r)).join(', ')}`;
  }

  protected canReview(): boolean {
    const role = this.auth.currentUser()?.role;
    return role === 'supportLead' || role === 'engineeringLead';
  }

  /** True for a lead who has not yet decided on the current revision. */
  protected canDecide(c: KbCase): boolean {
    const role = this.auth.currentUser()?.role;
    const rev = current(c);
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
      this.errorFor.set(c.id);
      this.error.set(result.error);
    }
  }

  protected openReject(c: KbCase): void {
    this.error.set(null);
    this.reason.set('');
    this.reasonError.set(null);
    this.rejectingId.set(c.id);
    setTimeout(() => document.getElementById('kba-rej-reason')?.focus());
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

  /** Keeps Tab focus inside the dialog. */
  protected trapFocus(event: Event, dialog: HTMLElement): void {
    const e = event as KeyboardEvent;
    if (e.key !== 'Tab') {
      return;
    }
    const items = Array.from(dialog.querySelectorAll<HTMLElement>('textarea, button:not([disabled]), input, select'));
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;
    if (e.shiftKey && active === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && active === last) {
      e.preventDefault();
      first.focus();
    }
  }
}