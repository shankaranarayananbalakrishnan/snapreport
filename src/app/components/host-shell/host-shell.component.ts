import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import { Router } from '@angular/router';
import { IconComponent, IconName } from '../../shared/icon.component';
import { SnapReportPanelService } from '../../services/snapreport-panel.service';
import { GuidedTourService } from '../../shared/guided-tour/guided-tour.service';
import { ToastService } from '../../services/toast.service';

export interface RailItem {
  label: string;
  icon: IconName;
  active?: boolean;
}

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

export type RowStyle = 'Compact' | 'Comfortable';

/** Host product chrome (left rail and top bar) shared by the Legal Holds listing and details pages. Projects the page content. */
@Component({
  selector: 'sr-host-shell',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent],
  templateUrl: './host-shell.component.html',
  styleUrl: './host-shell.component.scss',
})
export class HostShellComponent {
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  protected readonly panel = inject(SnapReportPanelService);

  protected readonly railTop = RAIL_TOP;
  protected readonly railBottom = RAIL_BOTTOM;
  protected readonly timezones = ['(UTC-05:00) Eastern Time', '(UTC-08:00) Pacific Time', '(UTC+00:00) London', '(UTC+05:30) India'];
  protected readonly pageSizes = [10, 16, 25, 50];
  protected readonly nowLabel = new Date().toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  /** Absolute URL of the portal login for this document; works under ng serve, file:// and static hosting. */
  protected readonly portalHref = `${window.location.href.split('#')[0].split('?')[0]}#/portal/login`;

  readonly userMenuOpen = signal(false);
  readonly prefsOpen = signal(false);
  readonly helpOpen = signal(false);
  private readonly tour = inject(GuidedTourService);

  startTour(): void {
    this.helpOpen.set(false);
    this.tour.start();
  }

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

  onRail(item: RailItem): void {
    if (item.label === 'Legal Holds') {
      if (!/^\/dashboard(?:[/?#]|$)/.test(this.router.url)) {
        void this.router.navigateByUrl('/dashboard');
      }
      return;
    }
    this.demoAction(item.label);
  }

  signOut(): void {
    this.userMenuOpen.set(false);
    this.toast.show('Sign out is not available here.', { kind: 'info' });
  }

  readonly rowStyle = input<RowStyle>('Compact');
  readonly rowStyleChange = output<RowStyle>();
  protected readonly rowStyles: RowStyle[] = ['Compact', 'Comfortable'];

  onRowStyle(event: Event): void {
    this.rowStyleChange.emit((event.target as HTMLSelectElement).value as RowStyle);
  }
}
