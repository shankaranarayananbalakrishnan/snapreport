import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { IconComponent, IconName } from './icon.component';

/** Centered empty state. Project action buttons or links into the default slot. */
@Component({
  selector: 'sr-empty-state',
  standalone: true,
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="empty">
      <span class="icon"><sr-icon [name]="icon()" [size]="28" /></span>
      <h3>{{ title() }}</h3>
      @if (message()) {
        <p class="sr-muted">{{ message() }}</p>
      }
      <div class="actions"><ng-content /></div>
    </div>
  `,
  styles: `
    .empty {
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      gap: var(--sr-space-2);
      padding: var(--sr-space-6) var(--sr-space-4);
    }
    .icon {
      display: grid;
      place-items: center;
      width: 56px;
      height: 56px;
      border-radius: 50%;
      background: var(--sr-bg);
      color: var(--sr-text-secondary);
    }
    h3 {
      font-size: 16px;
    }
    p {
      max-width: 420px;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: var(--sr-space-3);
      margin-top: var(--sr-space-2);
    }
  `,
})
export class EmptyStateComponent {
  readonly title = input.required<string>();
  readonly message = input('');
  readonly icon = input<IconName>('info');
}
