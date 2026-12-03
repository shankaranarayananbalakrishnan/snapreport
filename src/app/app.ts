import { Component, inject, signal } from '@angular/core';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { MockReportService } from './services/mock-report.service';
import { ActionRecorderService } from './services/action-recorder.service';
import { ToastService } from './services/toast.service';
import { RecordingBarComponent } from './components/recording-bar/recording-bar.component';
import { PanelPillComponent } from './components/panel-pill/panel-pill.component';
import { SnapReportPanelComponent } from './components/snapreport-panel/snapreport-panel.component';
import { DemoControlsComponent } from './components/demo-controls/demo-controls.component';
import { SnapReportPanelService } from './services/snapreport-panel.service';
import { ToastHostComponent } from './shared/toast-host.component';
import { GuidedTourComponent } from './shared/guided-tour/guided-tour.component';
@Component({
  selector: 'app-root',
  imports: [
    RouterOutlet,
    ToastHostComponent,
    SnapReportPanelComponent,
    PanelPillComponent,
    RecordingBarComponent,
    DemoControlsComponent,
    GuidedTourComponent,
  ],
  templateUrl: './app.html',
  styleUrl: './app.scss'
})
export class App {
  private readonly router = inject(Router);
  private readonly reports = inject(MockReportService);
  private readonly toasts = inject(ToastService);
  private readonly actionRecorder = inject(ActionRecorderService);
  protected readonly panelState = inject(SnapReportPanelService).state;

  /** True while the current URL is under the external Ticket Portal (`/portal/**`). */
  protected readonly onPortal = signal(this.isPortalUrl(this.router.url));

  constructor() {
    this.handleResetParam();
    this.router.events
      .pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd))
      .subscribe((e) => {
        this.onPortal.set(this.isPortalUrl(e.urlAfterRedirects));
        this.actionRecorder.recordRoute(e.urlAfterRedirects);
      });
  }

  /** Hidden presenter reset: any URL with ?reset=1 resets data and strips the parameter. */
  private handleResetParam(): void {
    const url = new URL(window.location.href);
    // Hash routing: the parameter may sit before the hash (`App.html?reset=1`) or inside it (`#/dashboard?reset=1`).
    const hash = url.hash;
    const q = hash.indexOf('?');
    const hashPath = q >= 0 ? hash.slice(0, q) : hash;
    const hashParams = new URLSearchParams(q >= 0 ? hash.slice(q + 1) : '');
    const inSearch = url.searchParams.get('reset') === '1';
    const inHash = hashParams.get('reset') === '1';
    if (!inSearch && !inHash) return;
    this.reports.resetDemo();
    url.searchParams.delete('reset');
    hashParams.delete('reset');
    const hashQuery = hashParams.toString();
    const newHash = hashPath + (hashQuery ? '?' + hashQuery : '');
    window.history.replaceState(null, '', url.pathname + url.search + newHash);
    this.toasts.show('Data reset', { kind: 'success' });
  }

  private isPortalUrl(url: string): boolean {
    return /^\/portal(?:[/?#]|$)/.test(url);
  }

  /** Moves focus to the main landmark without changing the route. */
  protected skipToMain(event: Event): void {
    event.preventDefault();
    const main = document.getElementById('main-content');
    if (main) {
      main.setAttribute('tabindex', '-1');
      main.focus();
    }
  }
}
