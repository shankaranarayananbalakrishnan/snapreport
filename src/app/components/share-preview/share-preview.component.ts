import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { SharePreview } from '../../models/share-preview.model';

/** Shows the redacted context that would be shared (used inside the consent modal). */
@Component({
  selector: 'app-share-preview',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="preview" aria-label="Share preview">
      
      @if (preview().items.length === 0) {
        <p class="empty">Nothing selected to share.</p>
      } @else {
        <ul class="items">
          @for (item of preview().items; track item.id) {
            <li class="item">
              <div class="head">
                <strong class="label">{{ item.label }}</strong>
                <span class="chip">Redacted {{ item.redactionCount }}</span>
              </div>
              <pre class="value" tabindex="0" [attr.aria-label]="item.label + ' redacted value'">{{ item.redactedValue }}</pre>
            </li>
          }
        </ul>
      }
      <p class="total">Total redactions: {{ preview().totalRedactions }}</p>
    </section>
  `,
  styles: `
    .preview { display: flex; flex-direction: column; gap: 0.5rem; }
    .simulated { margin: 0; font-size: 0.8rem; font-style: italic; color: var(--sr-text-secondary); }
    .items { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.5rem; }
    .item { border: 1px solid var(--sr-border); border-radius: var(--sr-radius-control); padding: var(--sr-space-2) var(--sr-space-3); background: var(--sr-surface); }
    .head { display: flex; justify-content: space-between; align-items: center; gap: 0.5rem; }
    .chip { background: #fef3c7; color: #78350f; border-radius: 999px; padding: 0.1rem 0.6rem; font-size: 0.75rem; }
    .value { margin: 0.4rem 0 0; white-space: pre-wrap; word-break: break-word; font-size: 0.8rem; max-height: 8rem; overflow: auto; }
    .total { margin: 0; font-weight: 600; }
    .empty { margin: 0; color: var(--sr-text-secondary); }
  `,
})
export class SharePreviewComponent {
  preview = input.required<SharePreview>();
}
