import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { Router } from '@angular/router';
import { KpiMetric } from '../../models/dashboard.model';
import * as A from '../../services/dashboard-analytics';
import { DATE_PRESETS, DashboardDataService } from '../../services/dashboard-data.service';
import { IconComponent } from '../../shared/icon.component';
import { EChartComponent } from '../../shared/chart/echart.component';
import { KpiCardComponent } from '../../shared/kpi-card.component';

/** Support analytics dashboard for Exterro staff: KPI cards and ticket analytics charts. All numbers come from the dummy dataset. */
@Component({
  selector: 'sr-portal-dashboard',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [KpiCardComponent, IconComponent, EChartComponent],
  template: `
    <section class="page" aria-labelledby="dash-title">
      <header class="head">
        <h1 id="dash-title">Support Dashboard</h1>
        <div class="filters">
          <div class="filter">
            <label for="d-range">Date range</label>
            <select id="d-range" [value]="data.filters().preset" (change)="onPreset($event)">
              @for (p of presets; track p.id) {
                <option [value]="p.id">{{ p.label }}</option>
              }
            </select>
          </div>
          @if (data.filters().preset === 'custom') {
            <div class="filter">
              <label for="d-from">From</label>
              <input id="d-from" type="date" [value]="data.filters().customFrom" (change)="onCustom($event, 'from')" />
            </div>
            <div class="filter">
              <label for="d-to">To</label>
              <input id="d-to" type="date" [value]="data.filters().customTo" (change)="onCustom($event, 'to')" />
            </div>
          }
          <div class="filter">
            <label for="d-client">Client</label>
            <select id="d-client" [value]="data.filters().clientId" (change)="onClient($event)">
              <option value="all">All clients</option>
              @for (c of data.clients; track c.id) {
                <option [value]="c.id">{{ c.name }}</option>
              }
            </select>
          </div>
          <button type="button" class="refresh" (click)="data.refresh()" [disabled]="data.loading()">
            <span class="spin" [class.on]="data.loading()"><sr-icon name="refresh" [size]="16" /></span>
            {{ data.loading() ? 'Refreshing...' : 'Refresh' }}
          </button>
        </div>
      </header>

      @if (data.filters().preset === 'custom' && !validCustom()) {
        <p class="hint" role="status">Choose a valid From and To date. Showing the last 30 days until then.</p>
      }

      <div class="kpis" [attr.aria-busy]="data.loading()" aria-label="Key metrics">
        @for (m of data.kpis(); track m.id) {
          <sr-kpi-card [metric]="m" [clickable]="m.link !== null" (activate)="openTickets(m)" />
        }
      </div>

      <section class="block" aria-labelledby="sec-ticket">
        <h2 id="sec-ticket">Ticket analytics</h2>
        <div class="charts">
          <article class="chart-card">
            <h3>Ticket Status Distribution</h3>
            <p class="sub">Share of tickets by current status</p>
            <sr-echart [option]="statusOption()" [empty]="noData()" ariaLabel="Ticket status distribution donut chart" />
          </article>
          <article class="chart-card">
            <h3>Ticket Trends</h3>
            <p class="sub">Created vs resolved over time</p>
            <sr-echart [option]="trendOption()" [empty]="noData()" ariaLabel="Created versus resolved tickets line chart" />
          </article>
          <article class="chart-card">
            <h3>Tickets by Priority</h3>
            <p class="sub">Volume per priority level</p>
            <sr-echart [option]="priorityOption()" [empty]="noData()" ariaLabel="Tickets by priority bar chart" />
          </article>
          <article class="chart-card">
            <h3>Tickets by Category</h3>
            <p class="sub">Most frequent categories first</p>
            <sr-echart [option]="categoryOption()" [empty]="noData()" ariaLabel="Tickets by category bar chart" />
          </article>
          <article class="chart-card">
            <h3>First Response Time by Priority</h3>
            <p class="sub">Average hours to first response</p>
            <sr-echart [option]="responseOption()" [empty]="noData()" ariaLabel="First response time by priority bar chart" />
          </article>
          <article class="chart-card">
            <h3>Avg Resolution Time by Priority</h3>
            <p class="sub">Hours from creation to resolution</p>
            <sr-echart [option]="resolutionOption()" [empty]="noData()" ariaLabel="Average resolution time by priority bar chart" />
          </article>
        </div>
      </section>
    </section>
  `,
  styles: `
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
    h2 {
      font-size: 16px;
      margin-bottom: var(--sr-space-2);
    }
    .filters {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-end;
      gap: var(--sr-space-3);
    }
    .filter {
      display: flex;
      flex-direction: column;
      gap: 4px;
      font-size: 13px;
      font-weight: 600;
    }
    select,
    input[type='date'] {
      padding: 8px 10px;
      border: 1px solid var(--sr-border);
      border-radius: var(--sr-radius-control);
      background: var(--sr-surface);
      color: var(--sr-text);
      font: inherit;
      font-weight: 400;
    }
    .refresh {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 8px 14px;
      border: 0;
      border-radius: var(--sr-radius-control);
      background: var(--sr-primary);
      color: #fff;
      font: inherit;
      font-weight: 600;
      cursor: pointer;
    }
    .refresh:hover:not(:disabled) {
      background: var(--sr-primary-dark);
    }
    .refresh:disabled {
      opacity: 0.7;
      cursor: progress;
    }
    :is(select, input, button):focus-visible {
      outline: 3px solid var(--sr-primary);
      outline-offset: 2px;
    }
    .spin.on {
      animation: spin 800ms linear infinite;
    }
    @keyframes spin {
      to {
        transform: rotate(360deg);
      }
    }
    .hint {
      margin: 0;
      color: var(--sr-warning);
      font-size: 13px;
    }
    .kpis {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 16px;
    }
    @media (max-width: 1023px) {
      .kpis {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
    }
    @media (max-width: 559px) {
      .kpis {
        grid-template-columns: minmax(0, 1fr);
      }
    }
    .placeholder {
      min-height: 96px;
    }
    .block h2 {
      margin-bottom: var(--sr-space-3);
    }
    .charts {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 16px;
    }
    .chart-card {
      min-width: 0;
      padding: 16px;
      background: var(--sr-surface);
      border: 1px solid var(--sr-border);
      border-radius: 12px;
      box-shadow: 0 1px 3px rgba(16, 24, 40, 0.08);
    }
    .chart-card h3 {
      font-size: 15px;
      margin: 0;
    }
    .chart-card .sub {
      margin: 2px 0 12px;
      font-size: 12px;
      color: var(--sr-text-secondary);
    }
    @media (max-width: 719px) {
      .charts {
        grid-template-columns: minmax(0, 1fr);
      }
    }
  `,
})
export class PortalDashboardComponent {
  protected readonly data = inject(DashboardDataService);
  private readonly router = inject(Router);
  protected readonly presets = DATE_PRESETS;

  protected readonly noData = computed(() => this.data.tickets().length === 0);

  protected readonly statusOption = computed(() => A.donutOption(A.statusCounts(this.data.tickets()), A.STATUS_COLORS));

  protected readonly trendOption = computed(() => {
    const s = A.trendSeries(this.data.tickets(), this.data.range());
    const opt = A.lineOption(
      s.labels,
      [
        { name: 'Created', data: s.created, color: A.PRIMARY },
        { name: 'Resolved', data: s.resolved, color: '#16a34a' },
      ],
    );
    return { ...opt, series: opt.series.map((x) => ({ ...x, areaStyle: { opacity: 0.12 } })) };
  });

  protected readonly priorityOption = computed(() => {
    const counts = A.countBy(this.data.tickets(), A.PRIORITIES, (t) => t.priority);
    const opt = A.barOption([...A.PRIORITIES], [{ name: 'Tickets', data: counts }]);
    return {
      ...opt,
      series: opt.series.map((x) => ({
        ...x,
        data: counts.map((value, i) => ({ value, itemStyle: { color: A.PRIORITY_COLORS[A.PRIORITIES[i]], borderRadius: 3 } })),
      })),
    };
  });

  protected readonly categoryOption = computed(() => {
    const rows = A.categoryCounts(this.data.tickets());
    return A.barOption(rows.map((r) => r.name), [{ name: 'Tickets', data: rows.map((r) => r.value), color: A.PRIMARY }], true);
  });

  protected readonly responseOption = computed(() => {
    const hours = A.responseByPriority(this.data.tickets()).map((h) => Math.round(h * 10) / 10);
    const opt = A.barOption([...A.PRIORITIES], [{ name: 'Avg hours', data: hours }]);
    return {
      ...opt,
      tooltip: { ...opt.tooltip, valueFormatter: (v: number) => `${v} h` },
      series: opt.series.map((x) => ({
        ...x,
        data: hours.map((value, i) => ({ value, itemStyle: { color: A.PRIORITY_COLORS[A.PRIORITIES[i]], borderRadius: 3 } })),
      })),
    };
  });

  protected readonly resolutionOption = computed(() => {
    const hours = A.resolutionByPriority(this.data.tickets()).map((h) => Math.round(h * 10) / 10);
    const opt = A.barOption([...A.PRIORITIES], [{ name: 'Avg hours', data: hours }]);
    return {
      ...opt,
      tooltip: { ...opt.tooltip, valueFormatter: (v: number) => `${v} h` },
      series: opt.series.map((x) => ({
        ...x,
        data: hours.map((value, i) => ({ value, itemStyle: { color: A.PRIORITY_COLORS[A.PRIORITIES[i]], borderRadius: 3 } })),
      })),
    };
  });

  protected validCustom(): boolean {
    const f = this.data.filters();
    return !!f.customFrom && !!f.customTo && f.customTo >= f.customFrom;
  }

  protected onPreset(e: Event): void {
    this.data.setPreset((e.target as HTMLSelectElement).value as never);
  }

  protected onCustom(e: Event, which: 'from' | 'to'): void {
    const value = (e.target as HTMLInputElement).value;
    const f = this.data.filters();
    this.data.setCustomRange(which === 'from' ? value : f.customFrom, which === 'to' ? value : f.customTo);
  }

  protected onClient(e: Event): void {
    this.data.setClient((e.target as HTMLSelectElement).value);
  }

  protected openTickets(m: KpiMetric): void {
    if (m.link) {
      void this.router.navigate(['/portal/tickets'], { queryParams: m.link });
    }
  }
}
