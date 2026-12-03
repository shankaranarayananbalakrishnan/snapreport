import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { TicketPortalService } from '../../services/ticket-portal.service';
import { SnapReportPanelService } from '../../services/snapreport-panel.service';

/** Floating bottom-right pill that stands in for the panel while it is minimised. */
@Component({
  selector: 'app-panel-pill',
  imports: [NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (panel.state() !== 'open') {
      @if (panel.state() === 'minimised') {
        <button
          type="button"
          class="pill"
          [class.busy]="status().busy"
          [attr.aria-label]="'Restore SnapReport: ' + status().label"
          (click)="restore()"
        >
          <ng-container *ngTemplateOutlet="icon" />
          <span class="name">SnapReport</span>
          <span class="label">{{ status().label }}</span>
          @if (status().attention) {
            <span class="dot" aria-hidden="true"></span>
          }
          @if (badge() > 0) {
            <span class="badge" data-testid="pill-badge">{{ badge() }}</span>
          }
        </button>
        <span class="sr-only" role="status" aria-live="polite">{{ announcement() }}</span>
      } @else {
        <button
          type="button"
          class="pill closed"
          aria-label="Open SnapReport"
          title="Report a problem"
          (click)="openPanel($event)"
        >
          <ng-container *ngTemplateOutlet="icon" />
          <span class="label expand">Report a problem</span>
          @if (badge() > 0) {
            <span class="badge" data-testid="pill-badge">{{ badge() }}</span>
          }
        </button>
      }
    }
    <ng-template #icon>
      <svg class="icon" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">
        <path d="M4 5h16v11H9l-5 4z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" />
      </svg>
    </ng-template>
  `,
  styles: `
    .pill {
      position: fixed;
      right: var(--sr-space-4);
      /* Clears the dashboard help button (bottom 24px, 52px tall) so the two never overlap. */
      bottom: 88px;
      z-index: 950;
      max-width: calc(100vw - 32px);
      display: inline-flex;
      align-items: center;
      gap: var(--sr-space-2);
      min-height: 44px;
      padding: 8px 16px;
      border: 0;
      border-radius: 999px;
      background: var(--sr-primary);
      color: #ffffff;
      font: inherit;
      font-weight: 600;
      cursor: pointer;
      box-shadow: var(--sr-shadow);
      transition: background-color var(--sr-transition);
    }
    .pill:hover {
      background: var(--sr-primary-dark);
    }
    .pill:focus-visible {
      outline: 3px solid #ffffff;
      outline-offset: 2px;
      box-shadow: 0 0 0 5px var(--sr-primary-dark);
    }
    .expand {
      max-width: 0;
      overflow: hidden;
      white-space: nowrap;
      opacity: 0;
      transition: max-width var(--sr-transition), opacity var(--sr-transition);
    }
    .closed:hover .expand,
    .closed:focus-visible .expand {
      max-width: 160px;
      opacity: 0.95;
    }
    .badge {
      min-width: 20px;
      padding: 0 6px;
      border-radius: 999px;
      background: var(--sr-danger);
      color: #ffffff;
      font-size: 12px;
      font-weight: 700;
      line-height: 20px;
      text-align: center;
    }
    .name {
      font-weight: 700;
    }
    .label {
      font-weight: 500;
      opacity: 0.95;
    }
    .busy .icon {
      animation: pill-pulse 1.2s ease-in-out infinite;
    }
    .dot {
      position: absolute;
      top: 2px;
      right: 2px;
      width: 12px;
      height: 12px;
      border-radius: 50%;
      background: var(--sr-danger);
      border: 2px solid #ffffff;
    }
    .sr-only {
      position: absolute;
      width: 1px;
      height: 1px;
      margin: -1px;
      padding: 0;
      overflow: hidden;
      clip: rect(0, 0, 0, 0);
      white-space: nowrap;
      border: 0;
    }
    @keyframes pill-pulse {
      50% {
        opacity: 0.4;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .busy .icon {
        animation: none;
      }
      .pill,
      .expand {
        transition: none;
      }
    }
  `,
})
export class PanelPillComponent {
  protected readonly panel = inject(SnapReportPanelService);
  private readonly portal = inject(TicketPortalService);
  readonly status = this.panel.pill;
  /** Client tickets waiting for the customer. */
  protected readonly badge = computed(
    () => this.portal.clientTickets().filter((t) => t.status === 'Waiting for Customer').length,
  );

  protected announcement(): string {
    const s = this.status();
    return s.attention ? `${s.label}. Ready for you.` : s.label;
  }

  restore(): void {
    this.panel.restore();
    if (this.badge() > 0) this.panel.switchTab('reports');
  }

  openPanel(event: Event): void {
    const trigger = event.currentTarget instanceof HTMLElement ? event.currentTarget : undefined;
    this.panel.open({ trigger });
    if (this.badge() > 0) this.panel.switchTab('reports');
  }
}
