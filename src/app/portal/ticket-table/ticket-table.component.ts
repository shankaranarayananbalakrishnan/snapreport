import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, ParamMap, Router } from '@angular/router';
import { SEED_ORGANISATIONS } from '../../data/mock-users';
import { EXTERRO_ROLES } from '../../models/auth.model';
import { StaffTicketView, TicketFilters, TicketView } from '../../models/ticket-portal.model';
import { TicketPriority } from '../../models/ticket.model';
import { AiPriority, TEAMS, TICKET_STAGES, TeamId, TicketStage, TicketStatus, stageLabel, teamName } from '../../models/ticket.model';
import { AuthSessionService } from '../../services/auth-session.service';
import { TICKET_STATUSES } from '../../services/mock-report.service';
import { EMPTY_TICKET_FILTERS, TicketPortalService } from '../../services/ticket-portal.service';
import { EmptyStateComponent } from '../../shared/empty-state.component';


const PRIORITIES: readonly AiPriority[] = ['P1', 'P2', 'P3', 'P4'];

const STATUS_ALIASES: Record<string, TicketStatus> = { Pending: 'Waiting for Customer', Closed: 'Resolved' };
const TICKET_PRIORITIES: readonly TicketPriority[] = ['Low', 'Medium', 'High', 'Critical'];

function isStaffView(t: TicketView): t is StaffTicketView {
  return 'organisationName' in t;
}

function isOverdue(t: StaffTicketView): boolean {
  return !!t.etaAt && t.status !== 'Resolved' && Date.parse(t.etaAt) < Date.now();
}

export type SortKey = 'ticket' | 'priority' | 'status' | 'submitted' | 'eta';
const DAY_MS = 24 * 60 * 60 * 1000;
const PRIORITY_RANK: Record<string, number> = { P1: 1, P2: 2, P3: 3, P4: 4 };

/** Exterro-internal ticket table, newest first by default, with filters and summary chips. */
@Component({
  selector: 'sr-ticket-table',
  standalone: true,
  imports: [DatePipe, EmptyStateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="page" aria-labelledby="tickets-title">
      <header class="head">
        <h1 id="tickets-title">Tickets</h1>
        <div class="filters">
          <div class="filter">
            <label for="f-client">Client</label>
            <select id="f-client" [value]="filters().clientId ?? ''" (change)="setClient($event)">
              <option value="">All clients</option>
              @for (o of clients; track o.id) {
                <option [value]="o.id" [selected]="filters().clientId === o.id">{{ o.name }}</option>
              }
            </select>
          </div>
          <div class="filter">
            <label for="f-team">Team</label>
            <select id="f-team" [value]="filters().team ?? ''" (change)="setTeam($event)">
              <option value="">All teams</option>
              @for (t of teams; track t.id) {
                <option [value]="t.id" [selected]="filters().team === t.id">{{ t.name }}</option>
              }
            </select>
          </div>
          <div class="filter">
            <label for="f-priority">Priority</label>
            <select id="f-priority" [value]="filters().aiPriority ?? ''" (change)="setPriority($event)">
              <option value="">All priorities</option>
              @for (p of priorities; track p) {
                <option [value]="p" [selected]="filters().aiPriority === p">{{ p }}</option>
              }
            </select>
          </div>
          <div class="filter">
            <label for="f-status">Status</label>
            <select id="f-status" [value]="filters().status ?? ''" (change)="setStatus($event)">
              <option value="">All statuses</option>
              @for (s of statuses; track s) {
                <option [value]="s" [selected]="filters().status === s">{{ s }}</option>
              }
            </select>
          </div>
          <div class="filter">
            <label for="f-stage">Stage</label>
            <select id="f-stage" [value]="filters().stage ?? ''" (change)="setStage($event)">
              <option value="">All stages</option>
              @for (s of stages; track s.id) {
                <option [value]="s.id" [selected]="filters().stage === s.id">{{ s.label }}</option>
              }
            </select>
          </div>
          <div class="filter">
            <label for="f-assignee">Assignee</label>
            <select id="f-assignee" [value]="filters().assigneeId ?? ''" (change)="setAssignee($event)">
              <option value="">All assignees</option>
              @for (a of assignees(); track a.id) {
                <option [value]="a.id" [selected]="filters().assigneeId === a.id">{{ a.name }}</option>
              }
            </select>
          </div>
        </div>
      </header>

      <ul class="summary" aria-label="Ticket summary">
        @for (p of priorities; track p) {
          <li [class]="'pchip ' + p">
            <strong>{{ summary().counts[p] }}</strong> {{ p }}
          </li>
        }
        <li class="pchip overdue-chip">
          <strong>{{ summary().overdue }}</strong> Overdue
        </li>
      </ul>

      @if (rows().length === 0) {
        <div class="sr-card">
          <sr-empty-state title="No tickets to show" message="Try changing the filters." icon="ticket" />
        </div>
      } @else {
        <div class="sr-card table-wrap">
          <table>
            <caption class="sr-visually-hidden">
              Tickets, {{ sortDescription() }}
            </caption>
            <thead>
              <tr>
                <th scope="col" [attr.aria-sort]="ariaSort('priority')">
                  <button type="button" class="sort" (click)="sortBy('priority')">Priority{{ arrow('priority') }}</button>
                </th>
                <th scope="col" [attr.aria-sort]="ariaSort('ticket')">
                  <button type="button" class="sort" (click)="sortBy('ticket')">Ticket{{ arrow('ticket') }}</button>
                </th>
                <th scope="col">Client</th>
                <th scope="col">Title</th>
                <th scope="col">Team</th>
                <th scope="col">Assignee</th>
                <th scope="col" [attr.aria-sort]="ariaSort('status')">
                  <button type="button" class="sort" (click)="sortBy('status')">Status{{ arrow('status') }}</button>
                </th>
                <th scope="col" [attr.aria-sort]="ariaSort('eta')">
                  <button type="button" class="sort" (click)="sortBy('eta')">SLA / ETA{{ arrow('eta') }}</button>
                </th>
                <th scope="col" [attr.aria-sort]="ariaSort('submitted')">
                  <button type="button" class="sort" (click)="sortBy('submitted')">Submitted{{ arrow('submitted') }}</button>
                </th>
              </tr>
            </thead>
            <tbody>
              @for (r of rows(); track r.t.id) {
                <tr (click)="open(r.t.id)">
                  <td>
                    @if (r.t.aiRisk; as risk) {
                      <span [class]="'badge ' + risk.priority" [attr.title]="'Severity: ' + risk.severity">
                        {{ risk.priority }}
                      </span>
                    } @else {
                      <span class="sr-muted">n/a</span>
                    }
                  </td>
                  <td class="id">
                    <button
                      type="button"
                      class="link"
                      [attr.aria-label]="'Open ticket ' + r.t.id"
                      (click)="open(r.t.id); $event.stopPropagation()"
                    >
                      {{ r.t.id }}
                    </button>
                    @if (r.isNew) {
                      <span class="new-badge">New</span>
                    }
                  </td>
                  <td>{{ r.t.organisationName }}</td>
                  <td class="title">{{ r.t.title }}</td>
                  <td>{{ teamLabel(r.t.team) }}</td>
                  <td>{{ assigneeLabel(r.t) }}</td>
                  <td>
                    <span [class]="'stage-badge stage-' + r.t.stage">{{ stageText(r.t.stage) }}</span>
                  </td>
                  <td>
                    @if (r.t.etaAt) {
                      <span>{{ r.t.etaAt | date: 'MMM d, HH:mm' }}</span>
                      @if (r.overdue) {
                        <span class="overdue">Overdue</span>
                      }
                    } @else {
                      <span class="sr-muted">n/a</span>
                    }
                  </td>
                  <td>{{ r.t.submittedAt | date: 'mediumDate' }}</td>
                </tr>
              }
            </tbody>
          </table>
        </div>

        <ul class="cards" aria-label="Tickets">
          @for (r of rows(); track r.t.id) {
            <li class="sr-card card">
              <div class="card-top">
                <button type="button" class="link id" (click)="open(r.t.id)">{{ r.t.id }}</button>
                @if (r.isNew) {
                  <span class="new-badge">New</span>
                }
                @if (r.t.aiRisk; as risk) {
                  <span [class]="'badge ' + risk.priority" [attr.title]="'Severity: ' + risk.severity">
                    {{ risk.priority }}
                  </span>
                }
              </div>
              <h2>{{ r.t.title }}</h2>
              <div class="meta">
                <span>{{ r.t.organisationName }}</span>
                <span>{{ teamLabel(r.t.team) }}</span>
                <span [class]="'stage-badge stage-' + r.t.stage">{{ stageText(r.t.stage) }}</span>
                @if (r.overdue) {
                  <span class="overdue">Overdue</span>
                }
                <span>{{ assigneeLabel(r.t) }}</span>
              </div>
            </li>
          }
        </ul>
      }
    </section>
  `,
  styles: `
    .stage-badge {
      display: inline-block;
      padding: 2px 10px;
      border-radius: 999px;
      background: #e2e8f0;
      color: #0f172a;
      font-size: 12px;
      font-weight: 600;
      white-space: nowrap;
    }
    .stage-new { background: var(--sr-primary); color: #fff; }
    .stage-assigned-dev { background: #dbeafe; color: #1e3a8a; }
    .stage-dev-in-progress { background: #2563eb; color: #fff; }
    .stage-assigned-qa { background: #ede9fe; color: #5b21b6; }
    .stage-qa-in-progress { background: #7c3aed; color: #fff; }
    .stage-waiting-customer { background: #fef3c7; color: #92400e; }
    .stage-resolved { background: #dcfce7; color: #166534; }
    .page {
      display: flex;
      flex-direction: column;
      gap: var(--sr-space-4);
    }
    .head {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-end;
      justify-content: space-between;
      gap: var(--sr-space-3);
    }
    h1 {
      font-size: 24px;
    }
    .filters {
      display: flex;
      flex-wrap: wrap;
      gap: var(--sr-space-3);
    }
    .filter {
      display: flex;
      flex-direction: column;
      gap: 4px;
      font-size: 13px;
      font-weight: 600;
    }
    select {
      padding: 8px 10px;
      border: 1px solid var(--sr-border);
      border-radius: var(--sr-radius-control);
      background: var(--sr-surface);
      color: var(--sr-text);
      font: inherit;
      font-weight: 400;
    }
    .summary {
      display: flex;
      flex-wrap: wrap;
      gap: var(--sr-space-2);
      list-style: none;
      margin: 0;
      padding: 0;
    }
    .pchip {
      padding: 4px 12px;
      border-radius: 999px;
      border: 1px solid var(--sr-border);
      border-left-width: 4px;
      background: var(--sr-surface);
      font-size: 13px;
    }
    .pchip.P1 {
      border-left-color: #dc2626;
    }
    .pchip.P2 {
      border-left-color: #ea580c;
    }
    .pchip.P3 {
      border-left-color: #d97706;
    }
    .pchip.P4 {
      border-left-color: #64748b;
    }
    .overdue-chip {
      border-left-color: #b91c1c;
      color: #b91c1c;
    }
    .badge {
      display: inline-block;
      min-width: 36px;
      padding: 2px 10px;
      border-radius: 6px;
      color: #fff;
      font-size: 12px;
      font-weight: 700;
      text-align: center;
    }
    .badge.P1 {
      background: #dc2626;
    }
    .badge.P2 {
      background: #ea580c;
    }
    .badge.P3 {
      background: #b45309;
    }
    .badge.P4 {
      background: #64748b;
    }
    .overdue {
      margin-left: 6px;
      padding: 1px 8px;
      border-radius: 999px;
      background: #fee2e2;
      color: #b91c1c;
      font-size: 11px;
      font-weight: 700;
    }
    .table-wrap {
      overflow-x: auto;
      padding: 0;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 14px;
    }
    th,
    td {
      text-align: left;
      padding: 12px 14px;
      border-bottom: 1px solid var(--sr-border);
      vertical-align: middle;
    }
    th {
      font-size: 12px;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--sr-text-secondary);
      background: var(--sr-bg);
    }
    tbody tr {
      cursor: pointer;
      transition: background-color 150ms ease;
    }
    tbody tr:hover {
      background: var(--sr-bg);
    }
    tbody tr:last-child td {
      border-bottom: 0;
    }
    .id {
      font-weight: 600;
      white-space: nowrap;
    }
    .title {
      font-weight: 500;
    }
    .link {
      border: 0;
      background: none;
      padding: 0;
      font: inherit;
      font-weight: 600;
      color: var(--sr-primary);
      cursor: pointer;
      text-decoration: underline;
    }
    .sort {
      border: 0;
      background: none;
      padding: 0;
      font: inherit;
      text-transform: inherit;
      letter-spacing: inherit;
      color: inherit;
      cursor: pointer;
    }
    .new-badge {
      margin-left: 6px;
      padding: 2px 10px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 700;
      color: #fff;
      background: #6b4fd8;
    }
    .cards {
      display: none;
      list-style: none;
      margin: 0;
      padding: 0;
      gap: var(--sr-space-3);
    }
    .card {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: var(--sr-space-2);
    }
    .card-top {
      display: flex;
      width: 100%;
      justify-content: space-between;
      align-items: center;
    }
    .card h2 {
      font-size: 16px;
    }
    .meta {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--sr-space-2);
      font-size: 13px;
      color: var(--sr-text-secondary);
    }
    @media (max-width: 719.98px) {
      .table-wrap {
        display: none;
      }
      .cards {
        display: flex;
        flex-direction: column;
      }
    }
  `,
})
export class TicketTableComponent {
  private readonly auth = inject(AuthSessionService);
  private readonly portal = inject(TicketPortalService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  protected readonly statuses = TICKET_STATUSES;
  protected readonly stages = TICKET_STAGES;
  protected readonly priorities = PRIORITIES;
  protected readonly teams = TEAMS;
  protected readonly clients = SEED_ORGANISATIONS.filter((o) => o.kind === 'client');
  protected readonly filters = signal<TicketFilters>({ ...EMPTY_TICKET_FILTERS });
  /** Set from the overdue=1 and ssignee=unassigned query params (used by dashboard links). */
  protected readonly overdueOnly = signal(false);
  protected readonly unassignedOnly = signal(false);

  /** Assignee options follow the team filter: only that team's members when a team is chosen. */
  protected readonly assignees = computed(() => {
    const team = this.filters().team;
    return this.auth.users.filter(
      (u) => EXTERRO_ROLES.includes(u.role) && (!team || !!u.teamIds?.includes(team)),
    );
  });

  /** Unfiltered tickets, for the summary chips. */
  private readonly all = computed(() => this.list(EMPTY_TICKET_FILTERS));

  protected readonly summary = computed(() => {
    const counts: Record<AiPriority, number> = { P1: 0, P2: 0, P3: 0, P4: 0 };
    let overdue = 0;
    for (const t of this.all()) {
      if (t.aiRisk) {
        counts[t.aiRisk.priority] += 1;
      }
      if (isOverdue(t)) {
        overdue += 1;
      }
    }
    return { counts, overdue };
  });

  /** Column sort. Null means the default order from the service: newest submitted first. */
  protected readonly sort = signal<{ key: SortKey; dir: 'asc' | 'desc' } | null>(null);

  protected readonly rows = computed(() => {
    const now = Date.now();
    const rows = this.list(this.filters())
      .filter((t) => !this.unassignedOnly() || !t.assigneeId)
      .map((t) => ({ t, overdue: isOverdue(t), isNew: now - Date.parse(t.submittedAt) < DAY_MS }))
      .filter((r) => !this.overdueOnly() || r.overdue);
    const s = this.sort();
    if (!s) {
      return rows;
    }
    const sign = s.dir === 'asc' ? 1 : -1;
    return [...rows].sort((a, b) => sign * this.cmp(s.key, a.t, b.t));
  });

  protected readonly sortDescription = computed(() => {
    const s = this.sort();
    return s ? `sorted by ${s.key}, ${s.dir === 'asc' ? 'ascending' : 'descending'}` : 'newest first';
  });

  protected sortBy(key: SortKey): void {
    const s = this.sort();
    const dir = s?.key === key ? (s.dir === 'asc' ? 'desc' : 'asc') : key === 'submitted' ? 'desc' : 'asc';
    this.sort.set({ key, dir });
  }

  protected ariaSort(key: SortKey): 'ascending' | 'descending' | 'none' {
    const s = this.sort() ?? { key: 'submitted' as SortKey, dir: 'desc' as const };
    return s.key === key ? (s.dir === 'asc' ? 'ascending' : 'descending') : 'none';
  }

  protected arrow(key: SortKey): string {
    const a = this.ariaSort(key);
    return a === 'ascending' ? ' \u25B2' : a === 'descending' ? ' \u25BC' : '';
  }

  private cmp(key: SortKey, a: StaffTicketView, b: StaffTicketView): number {
    switch (key) {
      case 'ticket':
        return a.id.localeCompare(b.id, undefined, { numeric: true });
      case 'priority':
        return (PRIORITY_RANK[a.aiRisk?.priority ?? ''] ?? 9) - (PRIORITY_RANK[b.aiRisk?.priority ?? ''] ?? 9);
      case 'status':
        return a.stage.localeCompare(b.stage);
      case 'eta':
        return (a.etaAt ? Date.parse(a.etaAt) : Infinity) - (b.etaAt ? Date.parse(b.etaAt) : Infinity) || 0;
      default:
        return Date.parse(a.submittedAt) - Date.parse(b.submittedAt);
    }
  }

  constructor() {
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((q) => this.applyQuery(q));
  }

  protected assigneeLabel(t: StaffTicketView): string {
    const person = t.assigneeName ?? 'Unassigned';
    return t.team ? ` \u00b7 ${person}` : person;
  }

  protected teamLabel(id: TeamId | null | undefined): string {
    return teamName(id);
  }

  protected setClient(e: Event): void {
    this.patch({ clientId: this.value(e) });
  }

  protected setTeam(e: Event): void {
    const v = this.value(e);
    const team = v && TEAMS.some((t) => t.id === v) ? (v as TeamId) : null;
    const cur = this.auth.users.find((u) => u.id === this.filters().assigneeId);
    const keep = !team || !cur || !!cur.teamIds?.includes(team);
    this.patch({ team, ...(keep ? {} : { assigneeId: null }) });
  }

  protected setStatus(e: Event): void {
    const v = this.value(e);
    this.patch({ status: v && TICKET_STATUSES.includes(v as TicketStatus) ? (v as TicketStatus) : null });
  }

  protected stageText(s: TicketStage): string {
    return stageLabel(s);
  }

  protected setStage(e: Event): void {
    const v = this.value(e);
    this.patch({ stage: v && TICKET_STAGES.some((s) => s.id === v) ? (v as TicketStage) : null });
  }

  protected setAssignee(e: Event): void {
    this.patch({ assigneeId: this.value(e) });
  }

  protected setPriority(e: Event): void {
    const v = this.value(e);
    this.patch({ aiPriority: v && PRIORITIES.includes(v as AiPriority) ? (v as AiPriority) : null });
  }

  protected open(id: string): void {
    void this.router.navigate(['/portal/tickets', id]);
  }

  private applyQuery(q: ParamMap): void {
    const rawStatus = q.get('status');
    const status = rawStatus ? (STATUS_ALIASES[rawStatus] ?? rawStatus) : null;
    const assignee = q.get('assignee');
    const prio = q.get('priority');
    const team = q.get('team');
    this.overdueOnly.set(q.get('overdue') === '1');
    this.unassignedOnly.set(assignee === 'unassigned');
    this.filters.set({
      ...EMPTY_TICKET_FILTERS,
      status: status && TICKET_STATUSES.includes(status as TicketStatus) ? (status as TicketStatus) : null,
      assigneeId: assignee && assignee !== 'unassigned' ? assignee : null,
      aiPriority: prio && PRIORITIES.includes(prio as AiPriority) ? (prio as AiPriority) : null,
      priority: prio && TICKET_PRIORITIES.includes(prio as TicketPriority) ? (prio as TicketPriority) : null,
      team: team && TEAMS.some((t) => t.id === team) ? (team as TeamId) : null,
    });
  }

  private list(filters: TicketFilters): StaffTicketView[] {
    const user = this.auth.currentUser();
    if (!user || !EXTERRO_ROLES.includes(user.role)) {
      return [];
    }
    return this.portal.listFor(user, filters).filter(isStaffView);
  }

  private value(e: Event): string | null {
    return (e.target as HTMLSelectElement).value || null;
  }

  private patch(change: Partial<TicketFilters>): void {
    this.filters.update((f) => ({ ...f, ...change }));
  }
}
