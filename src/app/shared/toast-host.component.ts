import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ToastService } from '../services/toast.service';
import { IconComponent } from './icon.component';

@Component({
  selector: 'sr-toast-host',
  standalone: true,
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="host" aria-live="polite" aria-atomic="false">
      @for (toast of toasts.toasts(); track toast.id) {
        <div class="toast" [class]="'toast ' + toast.kind" role="status">
          <sr-icon [name]="toast.kind === 'success' ? 'checkCircle' : toast.kind === 'error' ? 'alert' : 'info'" />
          <span class="msg">{{ toast.message }}</span>
          @if (toast.action; as action) {
            <button type="button" class="action" (click)="toasts.runAction(toast.id)">{{ action.label }}</button>
          }
          <button type="button" class="close" aria-label="Dismiss notification" (click)="toasts.dismiss(toast.id)">
            <sr-icon name="close" [size]="16" />
          </button>
        </div>
      }
    </div>
  `,
  styles: `
    .host {
      position: fixed;
      right: var(--sr-space-4);
      /* Above the bottom-right SnapReport bubble (16px + 44px + gap). */
      bottom: 76px;
      z-index: 1100;
      display: flex;
      flex-direction: column;
      gap: var(--sr-space-2);
      max-width: min(420px, calc(100vw - 32px));
    }
    .toast {
      display: flex;
      align-items: center;
      gap: var(--sr-space-3);
      padding: var(--sr-space-3) var(--sr-space-4);
      background: var(--sr-text);
      color: #fff;
      border-radius: var(--sr-radius-control);
      box-shadow: var(--sr-shadow);
      border-left: 4px solid var(--sr-primary);
      animation: toast-in 200ms ease;
    }
    .toast.success {
      border-left-color: var(--sr-success);
    }
    .toast.error {
      border-left-color: var(--sr-danger);
    }
    .msg {
      flex: 1;
    }
    .action {
      border: 0;
      background: transparent;
      color: #93c5fd;
      font-weight: 700;
      text-decoration: underline;
      padding: 2px 4px;
    }
    .close {
      display: inline-flex;
      border: 0;
      background: transparent;
      color: #cbd5e1;
      padding: 2px;
    }
    @keyframes toast-in {
      from {
        opacity: 0;
        transform: translateY(8px);
      }
      to {
        opacity: 1;
        transform: none;
      }
    }
  `,
})
export class ToastHostComponent {
  protected readonly toasts = inject(ToastService);
}
