import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  viewChild,
} from '@angular/core';
import { SnapReportPanelService } from '../../services/snapreport-panel.service';

const FOCUSABLE = 'button:not([disabled])';

/** In-panel confirmation shown when closing with a draft in progress. */
@Component({
  selector: 'sr-panel-close-confirm',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="scrim">
      <div
        #dialog
        class="dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="sr-close-title"
        aria-describedby="sr-close-desc"
        (keydown)="onKeydown($event)"
      >
        <h2 id="sr-close-title">Discard this report?</h2>
        <p id="sr-close-desc">
          Your draft has not been submitted. Closing now discards it. You can minimise the panel to
          keep working later.
        </p>
        <div class="actions">
          <button #keep type="button" class="btn primary" (click)="keepEditing()">
            Keep editing
          </button>
          <button type="button" class="btn" (click)="minimiseInstead()">Minimise instead</button>
          <button type="button" class="btn danger" (click)="discard()">Discard and close</button>
        </div>
      </div>
    </div>
  `,
  styles: `
    .scrim {
      position: absolute;
      inset: 0;
      z-index: 20;
      display: grid;
      place-items: center;
      padding: var(--sr-space-4);
      background: rgba(15, 23, 42, 0.55);
    }
    .dialog {
      width: 100%;
      max-width: 360px;
      padding: var(--sr-space-4);
      background: var(--sr-surface);
      color: var(--sr-text);
      border-radius: var(--sr-radius-card);
      box-shadow: 0 20px 50px rgba(15, 23, 42, 0.35);
    }
    h2 {
      margin: 0 0 var(--sr-space-2);
      font-size: 18px;
    }
    p {
      margin: 0 0 var(--sr-space-4);
      color: var(--sr-text-secondary);
      font-size: 14px;
    }
    .actions {
      display: flex;
      flex-direction: column;
      gap: var(--sr-space-2);
    }
    .btn {
      padding: 9px 16px;
      border: 1px solid var(--sr-border);
      border-radius: var(--sr-radius-control);
      background: var(--sr-surface);
      color: var(--sr-text);
      font-weight: 600;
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
    .btn.danger {
      border-color: var(--sr-danger);
      color: var(--sr-danger);
    }
    .btn:focus-visible {
      outline: 2px solid var(--sr-primary);
      outline-offset: 2px;
    }
    /* On a compact (full-screen) panel the confirmation becomes a bottom sheet. */
    @media (max-width: 719.98px) {
      .scrim {
        place-items: end stretch;
        padding: 0;
      }
      .dialog {
        max-width: none;
        border-radius: var(--sr-radius-card) var(--sr-radius-card) 0 0;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .btn {
        transition: none;
      }
    }
  `,
})
export class PanelCloseConfirmComponent implements AfterViewInit {
  private readonly panel = inject(SnapReportPanelService);

  private readonly dialog = viewChild<ElementRef<HTMLElement>>('dialog');
  private readonly keep = viewChild<ElementRef<HTMLButtonElement>>('keep');

  ngAfterViewInit(): void {
    this.keep()?.nativeElement.focus();
  }

  keepEditing(): void {
    this.panel.cancelClose();
  }

  minimiseInstead(): void {
    this.panel.cancelClose();
    this.panel.minimise();
  }

  discard(): void {
    this.panel.confirmClose();
  }

  /** Escape means "Keep editing" and is consumed here; Tab stays inside the dialog. */
  onKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.keepEditing();
      return;
    }
    if (event.key !== 'Tab') {
      return;
    }
    const root = this.dialog()?.nativeElement;
    if (!root) {
      return;
    }
    const items = Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE));
    if (items.length === 0) {
      return;
    }
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;
    if (event.shiftKey && active === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  }
}
