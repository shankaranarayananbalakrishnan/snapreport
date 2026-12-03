import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { IconComponent, IconName } from '../../shared/icon.component';
import { ModalComponent } from '../../shared/modal.component';
import { HostShellComponent, RowStyle } from '../host-shell/host-shell.component';
import { IssueSimulatorService } from '../../services/issue-simulator.service';
import { ToastService } from '../../services/toast.service';
import { GuidedTourService } from '../../shared/guided-tour/guided-tour.service';
import { TOUR_PROMPT_ENABLED } from '../../shared/guided-tour/tour-prompt';
import { LegalHoldService, TOUR_PROMPT_KEY } from '../../services/legal-hold.service';
import { HoldStatus, LegalHold } from '../../models/legal-hold.model';
import { MOCK_MATTERS, TEMPLATES } from '../../data/legal-hold-mock';

export type { HoldStatus, LegalHold };
export type HoldSortKey = 'name' | 'status' | 'matter' | 'team' | 'updated';
export type { RowStyle };

export const CUSTODIAN_STAT_ICONS: { icon: IconName; title: string }[] = [
  { icon: 'customers', title: 'Total custodians' },
  { icon: 'bell', title: 'Notified' },
  { icon: 'checkCircle', title: 'Acknowledged' },
  { icon: 'clock', title: 'Pending' },
  { icon: 'logout', title: 'Released' },
];
export const NCDS_STAT_ICONS: { icon: IconName; title: string }[] = [
  { icon: 'network', title: 'Total sources' },
  { icon: 'file', title: 'Collected' },
  { icon: 'shield', title: 'Preserved' },
  { icon: 'alert', title: 'Issues' },
  { icon: 'refresh', title: 'In progress' },
];

type Seed = [string, string, HoldStatus, string, string, string, number[], number[]];
const SEEDS: Seed[] = [
  ['LH-1042', 'KTC Legal Hold', 'Active', 'KTC v. Harlow Industries', 'Litigation', '2026-03-12 09:41', [42, 40, 36, 4, 0], [12, 10, 9, 1, 2]],
  ['LH-1041', 'LH custodian escalate', 'Active', 'Brandt Employment Claim', 'Employment', '2026-03-12 08:15', [18, 18, 11, 7, 0], [6, 4, 4, 0, 2]],
  ['LH-1040', 'Optimization_-1', 'Draft', 'Optimization Review 2026', 'Compliance', '2026-03-11 17:22', [0, 0, 0, 0, 0], [0, 0, 0, 0, 0]],
  ['LH-1039', 'Project Falcon Preservation', 'Active', 'Falcon Antitrust Inquiry', 'Regulatory', '2026-03-11 14:03', [64, 61, 55, 6, 3], [21, 18, 18, 2, 3]],
  ['LH-1038', 'Q4 Vendor Dispute Hold', 'Pending Approval', 'Vendor Dispute Q4', 'Litigation', '2026-03-11 11:48', [9, 0, 0, 9, 0], [3, 0, 0, 0, 3]],
  ['LH-1037', 'HR Investigation 0219', 'Active', 'HR Investigation 0219', 'Employment', '2026-03-10 16:30', [7, 7, 7, 0, 0], [2, 2, 2, 0, 0]],
  ['LH-1036', 'Patent 8,412 Hold', 'Released', 'Patent 8,412 Infringement', 'IP', '2026-03-10 10:12', [25, 25, 25, 0, 25], [8, 8, 8, 0, 0]],
  ['LH-1035', 'Contract Renewal Hold', 'Draft', 'Meridian Contract Review', 'Corporate', '2026-03-09 15:55', [0, 0, 0, 0, 0], [1, 0, 0, 0, 1]],
  ['LH-1034', 'Data Breach Response', 'Active', 'Incident 2026-014', 'Privacy', '2026-03-09 09:20', [88, 84, 70, 14, 0], [30, 27, 25, 3, 5]],
  ['LH-1033', 'Whistleblower Matter', 'Active', 'Confidential Matter 77', 'Regulatory', '2026-03-08 13:37', [12, 12, 10, 2, 0], [4, 4, 4, 0, 0]],
  ['LH-1032', 'Product Safety Recall', 'Active', 'Recall 2025-C', 'Product Liability', '2026-03-07 12:00', [51, 49, 44, 5, 0], [16, 14, 14, 1, 2]],
  ['LH-1031', 'Merger Diligence Hold', 'Released', 'Atlas-Orion Merger', 'Corporate', '2026-03-06 18:44', [33, 33, 33, 0, 33], [10, 10, 10, 0, 0]],
  ['LH-1030', 'Tax Audit FY24', 'Pending Approval', 'Tax Audit FY24', 'Tax', '2026-03-06 09:05', [14, 0, 0, 14, 0], [5, 0, 0, 0, 5]],
  ['LH-1029', 'Wage and Hour Class', 'Active', 'Ortega v. Delmar Foods', 'Employment', '2026-03-05 14:26', [120, 118, 97, 21, 0], [38, 36, 34, 2, 4]],
  ['LH-1028', 'Insurance Coverage Claim', 'Draft', 'Coastal Mutual Claim', 'Insurance', '2026-03-04 10:10', [0, 0, 0, 0, 0], [0, 0, 0, 0, 0]],
  ['LH-1027', 'Export Controls Review', 'Released', 'Export Controls 2025', 'Compliance', '2026-03-03 16:48', [19, 19, 19, 0, 19], [6, 6, 6, 0, 0]],
];

const HOLDS: LegalHold[] = SEEDS.map((s, i) => ({
  id: i + 1,
  task: s[0],
  name: s[1],
  status: s[2],
  matter: s[3],
  team: s[4],
  updated: s[5],
  custodian: s[6],
  ncds: s[7],
  starred: i === 0 || i === 3,
}));

@Component({
  selector: 'sr-product-dashboard',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, HostShellComponent, ModalComponent],
  templateUrl: './product-dashboard.component.html',
  styleUrl: './product-dashboard.component.scss',
})
export class ProductDashboardComponent {
  protected readonly sim = inject(IssueSimulatorService);
  private readonly legalHolds = inject(LegalHoldService);
  private readonly router = inject(Router);
  private readonly tour = inject(GuidedTourService);

  /** First-time prompt: shown once, then remembered in localStorage. */
  readonly promptOpen = signal(this.shouldPrompt());

  protected readonly custodianIcons = CUSTODIAN_STAT_ICONS;
  protected readonly ncdsIcons = NCDS_STAT_ICONS;
  protected readonly statusFilters: ('All' | HoldStatus)[] = ['All', 'Planned', 'Issued', 'Active', 'Draft', 'Pending Approval', 'Released'];
  protected readonly matters = MOCK_MATTERS;
  protected readonly templates = TEMPLATES;

  readonly viewMode = signal<'list' | 'chart'>('list');
  readonly statusFilter = signal<'All' | HoldStatus>('All');
  readonly search = signal('');
  readonly rowStyle = signal<RowStyle>('Compact');
  readonly sortKey = signal<HoldSortKey>('updated');
  readonly sortDir = signal<'asc' | 'desc'>('desc');
  readonly starred = signal<ReadonlySet<number>>(new Set(HOLDS.filter((h) => h.starred).map((h) => h.id)));

  /** Create legal hold modal state. */
  readonly createOpen = signal(false);
  readonly matterQuery = signal('');
  readonly matterChoice = signal('');
  readonly matterListOpen = signal(false);
  readonly template = signal(TEMPLATES[0]);
  readonly createTouched = signal(false);
  readonly filteredMatters = computed(() => {
    const q = this.matterQuery().trim().toLowerCase();
    return MOCK_MATTERS.filter((m) => !q || m.name.toLowerCase().includes(q));
  });

  readonly holds = computed(() => {
    const filter = this.statusFilter();
    const q = this.search().trim().toLowerCase();
    const key = this.sortKey();
    const dir = this.sortDir() === 'asc' ? 1 : -1;
    const match = (h: LegalHold) =>
      (filter === 'All' || h.status === filter) && (!q || `${h.task} ${h.name} ${h.matter} ${h.team}`.toLowerCase().includes(q));
    const seeds = HOLDS.filter(match).sort((a, b) => String(a[key]).localeCompare(String(b[key])) * dir);
    return [...this.legalHolds.created().filter(match), ...seeds];
  });

  readonly statusCounts = computed(() => {
    const counts = new Map<HoldStatus, number>();
    for (const h of this.holds()) {
      counts.set(h.status, (counts.get(h.status) ?? 0) + 1);
    }
    return [...counts.entries()].map(([status, count]) => ({ status, count, pct: Math.round((count / this.holds().length) * 100) }));
  });

  private readonly toast = inject(ToastService);

  demoAction(name: string): void {
    this.toast.show(`${name} is not available yet`, { kind: 'info' });
  }

  protected issuedOn(h: LegalHold): string {
    return h.issuedOn || '�';
  }

  private shouldPrompt(): boolean {
    if (!inject(TOUR_PROMPT_ENABLED)) return false;
    try {
      if (localStorage.getItem(TOUR_PROMPT_KEY)) return false;
      localStorage.setItem(TOUR_PROMPT_KEY, '1');
    } catch {
      return false;
    }
    return true;
  }

  startTour(): void {
    this.promptOpen.set(false);
    this.tour.start();
  }

  openCreate(): void {
    this.matterQuery.set('');
    this.matterChoice.set('');
    this.matterListOpen.set(false);
    this.template.set(TEMPLATES[0]);
    this.createTouched.set(false);
    this.createOpen.set(true);
  }

  closeCreate(): void {
    this.createOpen.set(false);
  }

  onMatterInput(event: Event): void {
    this.matterQuery.set((event.target as HTMLInputElement).value);
    this.matterChoice.set('');
    this.matterListOpen.set(true);
  }

  pickMatter(name: string): void {
    this.matterChoice.set(name);
    this.matterQuery.set(name);
    this.matterListOpen.set(false);
  }

  onTemplate(event: Event): void {
    this.template.set((event.target as HTMLSelectElement).value);
  }

  /** Next stays disabled until a matter is chosen; clicking it early only shows the validation message. */
  createNext(): void {
    this.createTouched.set(true);
    const matter = this.matterChoice();
    if (!matter) return;
    this.legalHolds.context.set({ matter, template: this.template() });
    this.createOpen.set(false);
    void this.router.navigateByUrl('/legal-holds/new');
  }

  onFilterChange(event: Event): void {
    this.statusFilter.set((event.target as HTMLSelectElement).value as 'All' | HoldStatus);
  }

  onSearch(event: Event): void {
    this.search.set((event.target as HTMLInputElement).value);
  }

  toggleStar(id: number): void {
    this.starred.update((s) => {
      const next = new Set(s);
      if (!next.delete(id)) {
        next.add(id);
      }
      return next;
    });
  }

  sortBy(key: HoldSortKey): void {
    if (this.sortKey() === key) {
      this.sortDir.update((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      this.sortKey.set(key);
      this.sortDir.set('asc');
    }
  }

  ariaSort(key: HoldSortKey): 'ascending' | 'descending' | 'none' {
    if (this.sortKey() !== key) return 'none';
    return this.sortDir() === 'asc' ? 'ascending' : 'descending';
  }
}
