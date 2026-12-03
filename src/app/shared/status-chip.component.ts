import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TicketPriority, TicketStatus } from '../models/ticket.model';

export type ChipValue = TicketStatus | TicketPriority;

const CHIP_COLOURS: Record<ChipValue, string> = {
  Open: 'var(--sr-status-open)',
  'In Progress': 'var(--sr-status-progress)',
  'Waiting for Customer': 'var(--sr-status-waiting)',
  Resolved: 'var(--sr-status-resolved)',
  Low: 'var(--sr-priority-low)',
  Medium: 'var(--sr-priority-medium)',
  High: 'var(--sr-priority-high)',
  Critical: 'var(--sr-priority-critical)',
};

/** Status or priority chip. Always shows a text label so colour is not the only indicator. */
@Component({
  selector: 'sr-status-chip',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span class="chip" [style.--chip]="colour()"><span class="dot" aria-hidden="true"></span>{{ value() }}</span>`,
  styles: `
    .chip {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 2px 10px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 600;
      white-space: nowrap;
      color: var(--chip);
      background: color-mix(in srgb, var(--chip) 12%, white);
      border: 1px solid color-mix(in srgb, var(--chip) 30%, white);
    }
    .dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: var(--chip);
    }
  `,
})
export class StatusChipComponent {
  readonly value = input.required<ChipValue>();
  protected readonly colour = computed(() => CHIP_COLOURS[this.value()] ?? 'var(--sr-text-secondary)');
}
