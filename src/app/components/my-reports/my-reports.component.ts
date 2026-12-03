import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ClientTicketView } from '../../models/ticket-portal.model';
import { AiPriority, TicketStatus } from '../../models/ticket.model';
import { AuthSessionService } from '../../services/auth-session.service';
import { SnapReportPanelService } from '../../services/snapreport-panel.service';
import { MockReportService, TICKET_STATUSES } from '../../services/mock-report.service';
import { TicketPortalService } from '../../services/ticket-portal.service';
import { EMPTY_TICKET_FILTERS } from '../../services/ticket-portal.service';
import { EmptyStateComponent } from '../../shared/empty-state.component';
import { IconComponent } from '../../shared/icon.component';
import { AssistantChatComponent } from '../assistant-chat/assistant-chat.component';
import { StatusChipComponent } from '../../shared/status-chip.component';

type StatusFilter = TicketStatus | 'All';

interface ReportRow {
  view: ClientTicketView;
  priority: AiPriority | null;
  team: string;
  etaAt: string | null;
  etaManual: boolean;
}

@Component({
  selector: 'sr-my-reports',
  standalone: true,
  imports: [AssistantChatComponent, DatePipe, EmptyStateComponent, IconComponent, StatusChipComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="page" aria-labelledby="reports-title">
      <header class="head">
        <div>
          <h1 id="reports-title">My reports</h1>
          <p class="sr-muted sub">Track the issues you have reported.</p>
        </div>
        <div class="filter">
          <label for="status-filter">Status</label>
          <select id="status-filter" [value]="filter()" (change)="onFilter($event)">
            <option value="All">All statuses</option>
            @for (s of statuses; track s) {
              <option [value]="s">{{ s }}</option>
            }
          </select>
        </div>
      </header>

      @if (tickets().length === 0) {
        <div class="sr-card">
          <sr-empty-state
            title="No reports yet"
            message="Reports you submit will appear here."
            icon="ticket"
          >
            <button type="button" class="sr-btn sr-btn-primary" (click)="panel.switchTab('report')">New report</button>
          </sr-empty-state>
        </div>
      } @else if (filtered().length === 0) {
        <div class="sr-card">
          <sr-empty-state
            title="No reports match this filter"
            message="Try a different status."
            icon="search"
          >
            <button type="button" class="sr-btn" (click)="filter.set('All')">Show all reports</button>
          </sr-empty-state>
        </div>
      } @else {
        <ul class="cards" aria-label="Your reports, newest first">
          @for (r of filtered(); track r.view.id) {
            <li class="sr-card card" [class.highlight]="r.view.id === highlightId()">
              <div class="card-top">
                <span class="id">
                  {{ r.view.id }}
                  @if (r.view.id === highlightId()) {
                    <span class="new-badge">New</span>
                  }
                </span>
                <span class="right">
                  @if (r.priority; as p) {
                    <span class="prio" [class]="'prio ' + p.toLowerCase()">{{ p }}</span>
                  }
                  <sr-status-chip [value]="r.view.status" />
                </span>
              </div>
              <h2>{{ r.view.title }}</h2>
              <div class="meta">
                <span>Assigned to: {{ r.team }}</span>
                @if (r.etaAt) {
                  <span>ETA {{ r.etaAt | date: 'mediumDate' }}{{ r.etaManual ? ' (updated by support)' : '' }}</span>
                }
                <span>{{ r.view.submittedAt | date: 'mediumDate' }}</span>
              </div>
              @if (r.view.status === 'Resolved' && r.view.resolution; as res) {
                <p class="meta res-line"><strong>Fix:</strong> {{ res.fix }}@if (res.fixVersion) { (version {{ res.fixVersion }})} · Resolved {{ res.resolvedAt | date: 'mediumDate' }}</p>
              }
              <div class="actions">
                <button
                  type="button"
                  class="sr-btn"
                  [attr.aria-label]="'View report ' + r.view.id"
                  (click)="open(r.view.id)"
                >
                  View <sr-icon name="chevronRight" [size]="14" />
                </button>
                <button type="button" class="sr-btn" (click)="ask('What is the status of ' + r.view.id + '?')">
                  <sr-icon name="sparkles" [size]="14" /> Ask the assistant
                </button>
              </div>
            </li>
          }
        </ul>
      }

      <sr-assistant-chat thread="status" />
      <form class="ask" (submit)="$event.preventDefault(); send()">
        <label class="sr-only" for="ask-input">Ask the assistant about your tickets</label>
        <input
          id="ask-input"
          type="text"
          placeholder="Ask the assistant, e.g. status of my ticket"
          [value]="question()"
          (input)="question.set(val($event))"
        />
        <button type="submit" class="send" aria-label="Send question" [disabled]="question().trim() === ''">
          <sr-icon name="arrowRight" [size]="16" />
        </button>
      </form>
    </section>
  `,
  styles: `
    .page {
      display: flex;
      flex-direction: column;
      gap: var(--sr-space-3);
    }
    .head {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-end;
      justify-content: space-between;
      gap: var(--sr-space-3);
    }
    h1 {
      margin: 0;
      font-size: 16px;
    }
    .sub {
      margin: 0;
      font-size: 12px;
    }
    .filter {
      display: flex;
      flex-direction: column;
      gap: 2px;
      font-size: 12px;
      font-weight: 600;
    }
    select {
      padding: 4px 8px;
      border: 1px solid var(--sr-border);
      border-radius: var(--sr-radius-control);
      background: var(--sr-surface);
      color: var(--sr-text);
      font: inherit;
      font-size: 13px;
      font-weight: 400;
    }
    .id {
      font-weight: 600;
      white-space: nowrap;
    }
    .new-badge {
      margin-left: 6px;
      padding: 1px 6px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 700;
      color: #fff;
      background: var(--sr-primary);
    }
    .cards {
      display: flex;
      flex-direction: column;
      list-style: none;
      margin: 0;
      padding: 0;
      gap: var(--sr-space-2);
    }
    .card {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 6px;
    }
    .card.highlight {
      border-color: var(--sr-primary);
      background: color-mix(in srgb, var(--sr-primary) 6%, white);
    }
    .card-top {
      display: flex;
      width: 100%;
      justify-content: space-between;
      align-items: center;
    }
    .right {
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }
    .prio {
      padding: 1px 7px;
      border-radius: 999px;
      background: #64748b;
      color: #fff;
      font-size: 11px;
      font-weight: 700;
    }
    .prio.p1 {
      background: #dc2626;
    }
    .prio.p2 {
      background: #ea580c;
    }
    .prio.p3 {
      background: #d97706;
    }
    .card h2 {
      margin: 0;
      font-size: 13px;
      font-weight: 600;
    }
    .meta {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--sr-space-1) var(--sr-space-3);
      font-size: 12px;
      color: var(--sr-text-secondary);
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }
    .ask {
      position: sticky;
      bottom: calc(var(--sr-space-3) * -1);
      display: flex;
      gap: 8px;
      margin: 0 calc(var(--sr-space-3) * -1) calc(var(--sr-space-3) * -1);
      padding: 8px 12px;
      background: var(--sr-surface);
      border-top: 1px solid var(--sr-border);
    }
    .ask input {
      flex: 1;
      min-width: 0;
      padding: 6px 10px;
      border: 1px solid var(--sr-border);
      border-radius: 8px;
      font: inherit;
      font-size: 13px;
      color: var(--sr-text);
    }
    .ask input:focus {
      outline: 2px solid var(--sr-primary);
      border-color: var(--sr-primary);
    }
    .send {
      display: grid;
      place-items: center;
      width: 32px;
      height: 32px;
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
    .sr-only {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip: rect(0, 0, 0, 0);
      white-space: nowrap;
    }
  `,
})
export class MyReportsComponent {
  private readonly reports = inject(MockReportService);
  private readonly auth = inject(AuthSessionService);
  private readonly portal = inject(TicketPortalService);
  protected readonly panel = inject(SnapReportPanelService);

  protected readonly statuses = TICKET_STATUSES;
  protected readonly filter = signal<StatusFilter>('All');
  protected readonly question = signal('');
  protected readonly highlightId = this.reports.lastCreatedTicketId;

  protected readonly tickets = this.portal.clientTickets;

  protected readonly filtered = computed<ReportRow[]>(() => {
    const f = this.filter();
    const all = this.reports.tickets();
    return this.tickets()
      .filter((t) => f === 'All' || t.status === f)
      .map((view) => {
        const full = all.find((t) => t.id === view.id);
        return {
          view,
          priority: full?.aiRisk?.priority ?? null,
          team: view.teamName,
          etaAt: view.etaAt,
          etaManual: view.etaSource === 'manual',
        };
      });
  });

  protected onFilter(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    this.filter.set(value === 'All' || TICKET_STATUSES.includes(value as TicketStatus) ? (value as StatusFilter) : 'All');
  }

  protected val(e: Event): string {
    return (e.target as HTMLInputElement).value;
  }

  protected open(id: string): void {
    this.panel.showReport(id);
  }

  protected ask(text: string): void {
    this.panel.askAssistant(text);
  }

  protected send(): void {
    const t = this.question().trim();
    if (t) {
      this.panel.askAssistant(t);
      this.question.set('');
    }
  }
}
