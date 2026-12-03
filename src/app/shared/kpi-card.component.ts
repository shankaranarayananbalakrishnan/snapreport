import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { KpiMetric } from '../models/dashboard.model';
import { IconComponent, IconName } from './icon.component';

export function formatKpiValue(m: Pick<KpiMetric, 'value' | 'format'>): string {
  switch (m.format) {
    case 'hours':
      return `${m.value.toFixed(1)} h`;
    case 'percent':
      return `${m.value.toFixed(1)}%`;
    case 'score':
      return `${m.value.toFixed(2)} / 5`;
    default:
      return String(Math.round(m.value));
  }
}

const COUNT_NOUN: Record<string, string> = {
  total: 'tickets',
  open: 'open',
  inProgress: 'in progress',
  pending: 'pending',
  resolved: 'resolved',
  closed: 'closed',
  backlog: 'in backlog',
  overdue: 'overdue',
  unassigned: 'unassigned',
};

export interface KpiChangeView {
  state: 'improved' | 'declined' | 'flat' | 'none';
  /** Up arrow when the metric improved, down arrow when it got worse, empty otherwise. */
  arrow: string;
  text: string;
  aria: string;
}

/**
 * The arrow means improvement (up, green), not raw direction. The wording states the real direction,
 * for example "12.4% more resolved", "18.0% faster" or "9.1% fewer open".
 */
export function describeChange(m: Pick<KpiMetric, 'id' | 'format' | 'change' | 'higherIsBetter'>): KpiChangeView {
  if (m.change === null) {
    return { state: 'none', arrow: '', text: 'No previous data', aria: 'no previous data' };
  }
  const pct = Math.abs(m.change).toFixed(1);
  if (Math.abs(m.change) < 0.05 || m.higherIsBetter === null) {
    return { state: 'flat', arrow: '', text: '\u2014 No change vs previous period', aria: 'No change from previous period' };
  }
  const up = m.change > 0;
  let phrase: string;
  if (m.format === 'hours') {
    phrase = up ? 'slower' : 'faster';
  } else if (m.format === 'percent') {
    phrase = up ? 'higher' : 'lower';
  } else {
    phrase = `${up ? 'more' : 'fewer'} ${COUNT_NOUN[m.id] ?? 'tickets'}`;
  }
  const improved = up === m.higherIsBetter;
  const label = `${pct}% ${phrase}`;
  return improved
    ? { state: 'improved', arrow: '\u25B2', text: `${label} vs previous period`, aria: `Improved: ${label} than previous period` }
    : { state: 'declined', arrow: '\u25BC', text: `${label} vs previous period`, aria: `Declined: ${label} than previous period` };
}
/** Summary card: icon, value, label and the change versus the previous period. Clickable when `clickable` is true. */
@Component({
  selector: 'sr-kpi-card',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, NgTemplateOutlet],
  template: `
    @if (clickable()) {
      <button type="button" class="card click" (click)="activate.emit()" [attr.aria-label]="ariaLabel()">
        <ng-container *ngTemplateOutlet="body" />
      </button>
    } @else {
      <div class="card" role="group" [attr.aria-label]="ariaLabel()">
        <ng-container *ngTemplateOutlet="body" />
      </div>
    }
    <ng-template #body>
      <span class="icon" aria-hidden="true"><sr-icon [name]="iconName()" [size]="20" /></span>
      <span class="text">
        <span class="value">{{ valueText() }}</span>
        <span class="label">{{ metric().label }}</span>
        <span class="change" [class.good]="change().state === 'improved'" [class.bad]="change().state === 'declined'">
          @if (change().arrow) {
            <span aria-hidden="true">{{ change().arrow }}</span>
          }
          {{ change().text }}
        </span>
      </span>
    </ng-template>
  `,
  styles: `
    :host {
      display: block;
    }
    .card {
      display: flex;
      gap: var(--sr-space-3);
      align-items: flex-start;
      width: 100%;
      height: 100%;
      padding: var(--sr-space-4);
      border: 1px solid var(--sr-border);
      border-radius: var(--sr-radius-card);
      background: var(--sr-surface);
      box-shadow: var(--sr-shadow);
      color: inherit;
      font: inherit;
      text-align: left;
    }
    .click {
      cursor: pointer;
      transition: border-color var(--sr-transition), transform var(--sr-transition);
    }
    .click:hover {
      border-color: var(--sr-primary);
      transform: translateY(-1px);
    }
    .click:focus-visible {
      outline: 3px solid var(--sr-primary);
      outline-offset: 2px;
    }
    .icon {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 40px;
      height: 40px;
      border-radius: 10px;
      background: #efeafd;
      color: var(--sr-primary);
    }
    .text {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
    }
    .value {
      font-size: 24px;
      font-weight: 700;
      line-height: 1.2;
    }
    .label {
      font-size: 13px;
      color: var(--sr-text-secondary);
    }
    .change {
      font-size: 12px;
      color: var(--sr-text-secondary);
    }
    .change.good {
      color: var(--sr-success);
    }
    .change.bad {
      color: var(--sr-danger);
    }
  `,
})
export class KpiCardComponent {
  readonly metric = input.required<KpiMetric>();
  readonly clickable = input(false);
  readonly activate = output<void>();

  protected readonly valueText = computed(() => formatKpiValue(this.metric()));
  protected readonly iconName = computed(() => this.metric().icon as IconName);
  protected readonly change = computed(() => describeChange(this.metric()));
  protected readonly ariaLabel = computed(() => {
    const m = this.metric();
    return `${m.label}: ${this.valueText()}, ${this.change().aria}${this.clickable() ? '. Show tickets' : ''}`;
  });
}