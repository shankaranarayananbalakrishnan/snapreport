import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { SnapReportPanelService } from '../../services/snapreport-panel.service';

/** Floating bottom-right pill that stands in for the panel while it is minimised. */
@Component({
  selector: 'app-panel-pill',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (panel.state() === 'minimised') {
      <button
        type="button"
        class="pill"
        [class.busy]="status().busy"
        [attr.aria-label]="'Restore SnapReport: ' + status().label"
        (click)="restore()"
      >
        <svg class="icon" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">
          <path
            d="M4 5h16v11H9l-5 4z"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linejoin="round"
          />
        </svg>
        <span class="name">SnapReport</span>
        <span class="label">{{ status().label }}</span>
        @if (status().attention) {
          <span class="dot" aria-hidden="true"></span>
        }
      </button>
      <span class="sr-only" role="status" aria-live="polite">{{ announcement() }}</span>
    }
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
      .pill {
        transition: none;
      }
    }
  `,
})
export class PanelPillComponent {
  protected readonly panel = inject(SnapReportPanelService);
  readonly status = this.panel.pill;

  protected announcement(): string {
    const s = this.status();
    return s.attention ? `${s.label}. Ready for you.` : s.label;
  }

  restore(): void {
    this.panel.restore();
  }
}
