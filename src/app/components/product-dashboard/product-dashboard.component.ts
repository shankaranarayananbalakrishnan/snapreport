import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { IconComponent, IconName } from '../../shared/icon.component';
import { SnapReportPanelService } from '../../services/snapreport-panel.service';
import { IssueSimulatorService } from '../../services/issue-simulator.service';
import { ToastService } from '../../services/toast.service';

export type HoldStatus = 'Active' | 'Draft' | 'Released' | 'Pending Approval';
export type HoldSortKey = 'name' | 'status' | 'matter' | 'team' | 'updated';
export type RowStyle = 'Compact' | 'Comfortable';

export interface RailItem {
  label: string;
  icon: IconName;
  active?: boolean;
}
export interface LegalHold {
  id: number;
  task: string;
  name: string;
  status: HoldStatus;
  matter: string;
  team: string;
  /** Five custodian counters: total, notified, acknowledged, pending, released. */
  custodian: number[];
  /** Five NCDS counters. */
  ncds: number[];
  updated: string;
  starred: boolean;
}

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

const RAIL_TOP: RailItem[] = [
  { label: 'Matters', icon: 'folder' },
  { label: 'Legal Holds', icon: 'shield', active: true },
  { label: 'Interviews', icon: 'mic' },
  { label: 'Project Management', icon: 'briefcase' },
  { label: 'More', icon: 'dots' },
];
const RAIL_BOTTOM: RailItem[] = [
  { label: 'Employees', icon: 'customers' },
  { label: 'NCDS', icon: 'network' },
  { label: 'More', icon: 'dots' },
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
  imports: [IconComponent],
  templateUrl: './product-dashboard.component.html',
  styleUrl: './product-dashboard.component.scss',
})
export class ProductDashboardComponent {
  private readonly toast = inject(ToastService);
  protected readonly panel = inject(SnapReportPanelService);
  protected readonly sim = inject(IssueSimulatorService);

  protected readonly railTop = RAIL_TOP;
  protected readonly railBottom = RAIL_BOTTOM;
  protected readonly custodianIcons = CUSTODIAN_STAT_ICONS;
  protected readonly ncdsIcons = NCDS_STAT_ICONS;
  protected readonly statusFilters: ('All' | HoldStatus)[] = ['All', 'Active', 'Draft', 'Pending Approval', 'Released'];
  protected readonly timezones = ['(UTC-05:00) Eastern Time', '(UTC-08:00) Pacific Time', '(UTC+00:00) London', '(UTC+05:30) India'];
  protected readonly pageSizes = [10, 16, 25, 50];
  protected readonly rowStyles: RowStyle[] = ['Compact', 'Comfortable'];
  protected readonly nowLabel = new Date().toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  readonly userMenuOpen = signal(false);
  readonly prefsOpen = signal(false);
  readonly viewMode = signal<'list' | 'chart'>('list');
  readonly statusFilter = signal<'All' | HoldStatus>('All');
  readonly search = signal('');
  readonly rowStyle = signal<RowStyle>('Compact');
  readonly sortKey = signal<HoldSortKey>('updated');
  readonly sortDir = signal<'asc' | 'desc'>('desc');
  readonly starred = signal<ReadonlySet<number>>(new Set(HOLDS.filter((h) => h.starred).map((h) => h.id)));

  readonly holds = computed(() => {
    const filter = this.statusFilter();
    const q = this.search().trim().toLowerCase();
    const key = this.sortKey();
    const dir = this.sortDir() === 'asc' ? 1 : -1;
    return HOLDS.filter((h) => filter === 'All' || h.status === filter)
      .filter((h) => !q || `${h.task} ${h.name} ${h.matter} ${h.team}`.toLowerCase().includes(q))
      .sort((a, b) => String(a[key]).localeCompare(String(b[key])) * dir);
  });

  readonly statusCounts = computed(() => {
    const counts = new Map<HoldStatus, number>();
    for (const h of this.holds()) {
      counts.set(h.status, (counts.get(h.status) ?? 0) + 1);
    }
    return [...counts.entries()].map(([status, count]) => ({ status, count, pct: Math.round((count / this.holds().length) * 100) }));
  });

  /** Opens the overlay panel. Falls back to the toolbar button when the trigger is gone (e.g. closed menu). */
  openPanel(trigger: EventTarget | null, fallback?: HTMLElement): void {
    this.userMenuOpen.set(false);
    this.panel.open({ trigger: trigger instanceof HTMLElement ? trigger : fallback });
  }

  toggleUserMenu(): void {
    this.userMenuOpen.update((v) => !v);
  }

  togglePrefs(): void {
    this.prefsOpen.update((v) => !v);
  }

  demoAction(name: string): void {
    this.userMenuOpen.set(false);
    this.toast.show(`${name} is not available yet`, { kind: 'info' });
  }

  /** Absolute URL of the portal login for this document; works under ng serve, file:// and static hosting. */
  protected readonly portalHref = `${window.location.href.split('#')[0].split('?')[0]}#/portal/login`;

  signOut(): void {
    this.userMenuOpen.set(false);
    this.toast.show('Sign out is not available here.', { kind: 'info' });
  }

  onFilterChange(event: Event): void {
    this.statusFilter.set((event.target as HTMLSelectElement).value as 'All' | HoldStatus);
  }

  onSearch(event: Event): void {
    this.search.set((event.target as HTMLInputElement).value);
  }

  onRowStyle(event: Event): void {
    this.rowStyle.set((event.target as HTMLSelectElement).value as RowStyle);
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
