import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { MOCK_CUSTODIANS } from '../../data/legal-hold-mock';
import { MockCustodian } from '../../models/legal-hold.model';
import { IconComponent } from '../../shared/icon.component';
import { ModalComponent } from '../../shared/modal.component';

const PAGE_SIZE = 8;

/** "Add Custodians" dialog: searchable, paged table of mock custodians with multi-select. */
@Component({
  selector: 'sr-add-custodians-modal',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ModalComponent, IconComponent],
  styleUrl: './legal-hold-details.component.scss',
  template: `
    <sr-modal title="Add Custodians" [wide]="true" (dismissed)="cancelled.emit()">
      <div class="ac-bar">
        <div class="search">
          <sr-icon name="search" [size]="14" />
          <label class="sr-only" for="ac-search">Search custodians</label>
          <input id="ac-search" type="search" placeholder="Search" [value]="query()" (input)="onQuery($event)" />
        </div>
        <span class="ac-count" aria-live="polite">{{ selected().size }} Custodians are selected</span>
      </div>
      <div class="tbl-wrap" data-tour="custodian-selection">
        <table>
          <thead>
            <tr>
              <th class="chk"><input type="checkbox" aria-label="Select all on this page" [checked]="allOnPage()" (change)="togglePage($event)" /></th>
              <th>Silent/Unpublish</th>
              <th>Name</th>
              <th>Employment Status</th>
              <th>Job Title</th>
              <th>GUID</th>
              <th>Department</th>
              <th>History</th>
              <th>Associated active legal holds</th>
              <th>Created by</th>
              <th>Last updated on</th>
            </tr>
          </thead>
          <tbody>
            @for (c of page(); track c.id) {
              <tr [class.sel]="selected().has(c.id)">
                <td class="chk"><input type="checkbox" [attr.aria-label]="'Select ' + c.name" [checked]="selected().has(c.id)" (change)="toggle(c.id)" /></td>
                <td>
                  <label class="mini-switch">
                    <input type="checkbox" role="switch" [attr.aria-label]="'Silent ' + c.name" [checked]="silent().has(c.id)" (change)="toggleSilent(c.id)" />
                    <span class="mini-track" aria-hidden="true"></span>
                  </label>
                </td>
                <td class="nm">{{ c.name }}</td>
                <td>{{ c.employmentStatus }}</td>
                <td>{{ c.jobTitle }}</td>
                <td class="guid">{{ c.guid }}</td>
                <td>{{ c.department }}</td>
                <td><sr-icon name="clock" [size]="14" label="History" /></td>
                <td>{{ c.activeHolds }}</td>
                <td>{{ c.createdBy }}</td>
                <td>{{ c.lastUpdated }}</td>
              </tr>
            } @empty {
              <tr><td colspan="11" class="empty">No custodians match your search.</td></tr>
            }
          </tbody>
        </table>
      </div>
      <div class="ac-pager">
        <span>Showing {{ rangeLabel() }}</span>
        <span class="pages">
          <button type="button" aria-label="Previous page" [disabled]="pageNo() <= 1" (click)="go(-1)">‹</button>
          <span class="cur">{{ pageNo() }} / {{ pageCount() }}</span>
          <button type="button" aria-label="Next page" [disabled]="pageNo() >= pageCount()" (click)="go(1)">›</button>
        </span>
      </div>
      <ng-container modal-footer>
        <button type="button" class="btn" (click)="cancelled.emit()">Cancel</button>
        <button type="button" class="btn primary" data-tour="confirm-custodians" (click)="confirm()">✓ Add</button>
      </ng-container>
    </sr-modal>
  `,
})
export class AddCustodiansModalComponent {
  /** Custodian ids already on the hold; they are not offered again. */
  readonly existing = input<string[]>([]);
  readonly added = output<MockCustodian[]>();
  readonly cancelled = output<void>();

  protected readonly query = signal('');
  protected readonly pageNo = signal(1);
  protected readonly selected = signal<ReadonlySet<string>>(new Set());
  protected readonly silent = signal<ReadonlySet<string>>(new Set());

  private readonly filtered = computed(() => {
    const q = this.query().trim().toLowerCase();
    const taken = new Set(this.existing());
    return MOCK_CUSTODIANS.filter((c) => !taken.has(c.id)).filter(
      (c) => !q || `${c.name} ${c.jobTitle} ${c.department} ${c.guid}`.toLowerCase().includes(q),
    );
  });
  protected readonly pageCount = computed(() => Math.max(1, Math.ceil(this.filtered().length / PAGE_SIZE)));
  protected readonly page = computed(() => this.filtered().slice((this.pageNo() - 1) * PAGE_SIZE, this.pageNo() * PAGE_SIZE));
  protected readonly allOnPage = computed(() => this.page().length > 0 && this.page().every((c) => this.selected().has(c.id)));
  protected readonly rangeLabel = computed(() => {
    const total = this.filtered().length;
    const start = total ? (this.pageNo() - 1) * PAGE_SIZE + 1 : 0;
    return `${start}-${Math.min(total, this.pageNo() * PAGE_SIZE)} of ${total}`;
  });

  protected onQuery(e: Event): void {
    this.query.set((e.target as HTMLInputElement).value);
    this.pageNo.set(1);
  }

  protected go(delta: number): void {
    this.pageNo.update((p) => Math.min(this.pageCount(), Math.max(1, p + delta)));
  }

  protected toggle(id: string): void {
    this.selected.update((s) => {
      const n = new Set(s);
      if (!n.delete(id)) n.add(id);
      return n;
    });
  }

  protected toggleSilent(id: string): void {
    this.silent.update((s) => {
      const n = new Set(s);
      if (!n.delete(id)) n.add(id);
      return n;
    });
  }

  protected togglePage(e: Event): void {
    const on = (e.target as HTMLInputElement).checked;
    this.selected.update((s) => {
      const n = new Set(s);
      for (const c of this.page()) {
        if (on) n.add(c.id);
        else n.delete(c.id);
      }
      return n;
    });
  }

  protected confirm(): void {
    const ids = this.selected();
    this.added.emit(MOCK_CUSTODIANS.filter((c) => ids.has(c.id)));
  }
}
