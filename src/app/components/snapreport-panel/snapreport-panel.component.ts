import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  OnDestroy,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { MockReportService } from '../../services/mock-report.service';
import { SnapReportPanelService } from '../../services/snapreport-panel.service';
import { TicketPortalService } from '../../services/ticket-portal.service';
import { ToastService } from '../../services/toast.service';
import { IconComponent } from '../../shared/icon.component';
import { AssistantChatComponent } from '../assistant-chat/assistant-chat.component';
import { MyReportsComponent } from '../my-reports/my-reports.component';
import { PanelCloseConfirmComponent } from '../panel-close-confirm/panel-close-confirm.component';
import { TicketDetailsComponent } from '../ticket-details/ticket-details.component';

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Tags of app-root children that stay interactive while the compact panel is modal. */
const INERT_EXEMPT = new Set(['APP-PANEL-PILL', 'SR-TOAST-HOST', 'SCRIPT', 'STYLE']);

/**
 * Overlay host for the in-product SnapReport flow. Mounted once at the app root as a sibling
 * of the router outlet. Stays mounted (hidden and inert) while minimised and is destroyed on close.
 */
@Component({
  selector: 'sr-snapreport-panel',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    IconComponent,
    AssistantChatComponent,
    MyReportsComponent,
    TicketDetailsComponent,
    PanelCloseConfirmComponent,
  ],
  template: `
    @if (state() !== 'closed') {
      <aside
        #aside
        class="panel"
        [class.compact]="compact()"
        role="dialog"
        [attr.aria-modal]="compact() ? 'true' : 'false'"
        aria-labelledby="sr-panel-title"
        [hidden]="hidden()"
        [attr.inert]="hidden() ? '' : null"
        (keydown)="onKeydown($event)"
      >
        <header class="head">
          <div class="head-row">
            @if (panel.canGoBack()) {
              <button type="button" class="icon-btn" aria-label="Back" (click)="panel.back()">
                <sr-icon name="arrowLeft" [size]="18" />
              </button>
            }
            <svg class="logo" viewBox="0 0 32 32" width="28" height="28" aria-hidden="true" focusable="false">
              <rect width="32" height="32" rx="8" fill="var(--sr-primary)" />
              <path
                d="M10 12h2.5l1-2h5l1 2H22a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H10a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2z"
                fill="none"
                stroke="#fff"
                stroke-width="1.8"
                stroke-linejoin="round"
              />
              <circle cx="16" cy="17.5" r="3" fill="none" stroke="#fff" stroke-width="1.8" />
            </svg>
            <h2 #heading id="sr-panel-title" class="title" tabindex="-1">{{ title() }}</h2>
            <button type="button" class="icon-btn" aria-label="Minimise SnapReport" (click)="panel.minimise()">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true" focusable="false">
                <path d="M5 12h14" />
              </svg>
            </button>
            <button #closeBtn type="button" class="icon-btn" aria-label="Close SnapReport" (click)="panel.requestClose()">
              <sr-icon name="close" [size]="18" />
            </button>
          </div>

          <div class="tabs" role="group" aria-label="SnapReport sections">
            <button
              type="button"
              class="tab"
              [class.active]="panel.tab() === 'report'"
              [attr.aria-current]="panel.tab() === 'report' ? 'true' : null"
              (click)="panel.switchTab('report')"
            >
              <sr-icon name="plus" [size]="16" />
              <span>New report</span>
            </button>
            <button
              type="button"
              class="tab"
              [class.active]="panel.tab() === 'reports'"
              [attr.aria-current]="panel.tab() === 'reports' ? 'true' : null"
              (click)="panel.switchTab('reports')"
            >
              <sr-icon name="ticket" [size]="16" />
              <span>My reports</span>
              <span class="badge" [attr.aria-label]="ticketCount() + ' reports'">{{ ticketCount() }}</span>
            </button>
          </div>
        </header>

        <div class="body">
          <div class="scroller" [class.flush]="chatVisible()">
            <div class="pane" [class.fill]="chatVisible()" [hidden]="panel.tab() !== 'report'">
              @switch (panel.flowStep()) {
                @case ('chat') {
                  <sr-assistant-chat />
                }
              }
            </div>
            @if (panel.tab() === 'reports') {
              <div class="pane">
                @if (panel.reportsView().step === 'details') {
                  <sr-ticket-details />
                } @else {
                  <sr-my-reports />
                }
              </div>
            }
          </div>
        </div>

        @if (panel.confirmingClose()) {
          <sr-panel-close-confirm />
        }

        <div class="sr-only" aria-live="polite" aria-atomic="true">{{ announcement() }}</div>
      </aside>
    }
  `,
  styles: `
    :host {
      display: contents;
    }
    .panel {
      position: fixed;
      top: 0;
      right: 0;
      bottom: 0;
      z-index: 1000;
      display: flex;
      flex-direction: column;
      width: clamp(440px, 34vw, 480px);
      background: var(--sr-bg);
      color: var(--sr-text);
      font-size: 13px;
      line-height: 1.45;
      border-left: 1px solid var(--sr-border);
      box-shadow: -12px 0 32px rgba(15, 23, 42, 0.18);
      overscroll-behavior: contain;
      animation: panel-in 250ms ease-out;
    }
    .panel[hidden] {
      display: none;
    }
    .panel.compact {
      left: 0;
      width: 100%;
      border-left: 0;
    }
    @keyframes panel-in {
      from {
        transform: translateX(100%);
      }
      to {
        transform: translateX(0);
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .panel {
        animation: none;
      }
    }
    .head {
      background: var(--sr-surface);
      border-bottom: 1px solid var(--sr-border);
    }
    .head-row {
      display: flex;
      align-items: center;
      gap: var(--sr-space-2);
      padding: var(--sr-space-2) var(--sr-space-3);
    }
    .logo {
      flex: none;
    }
    .title {
      flex: 1;
      min-width: 0;
      margin: 0;
      font-size: 15px;
      font-weight: 700;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .title:focus {
      outline: none;
    }
    .title:focus-visible {
      outline: 2px solid var(--sr-primary);
      outline-offset: 2px;
      border-radius: 4px;
    }
    .icon-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 30px;
      height: 30px;
      border: 0;
      border-radius: var(--sr-radius-control);
      background: transparent;
      color: var(--sr-text-secondary);
      cursor: pointer;
    }
    .icon-btn:hover {
      background: var(--sr-bg);
      color: var(--sr-text);
    }
    .icon-btn:focus-visible,
    .tab:focus-visible,
    .menu-item:focus-visible {
      outline: 2px solid var(--sr-primary);
      outline-offset: 2px;
    }
    .menu-wrap {
      position: relative;
    }
    .menu {
      position: absolute;
      right: 0;
      top: calc(100% + 4px);
      z-index: 5;
      min-width: 180px;
      padding: 6px;
      background: var(--sr-surface);
      border: 1px solid var(--sr-border);
      border-radius: var(--sr-radius-card);
      box-shadow: var(--sr-shadow);
    }
    .menu-item {
      display: flex;
      align-items: center;
      gap: 8px;
      width: 100%;
      padding: 8px 10px;
      border: 0;
      border-radius: var(--sr-radius-control);
      background: transparent;
      color: inherit;
      font: inherit;
      text-align: left;
      cursor: pointer;
    }
    .menu-item:hover {
      background: var(--sr-bg);
    }
    .tabs {
      display: flex;
      gap: 4px;
      padding: 0 var(--sr-space-3) var(--sr-space-2);
    }
    .tab {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 5px 10px;
      border: 0;
      border-radius: var(--sr-radius-control);
      background: transparent;
      color: var(--sr-text-secondary);
      font: inherit;
      font-size: 13px;
      font-weight: 500;
      cursor: pointer;
    }
    .tab:hover {
      background: var(--sr-bg);
    }
    .tab.active {
      background: #f3f1fd;
      color: var(--sr-primary);
    }
    .badge {
      min-width: 20px;
      padding: 0 6px;
      border-radius: 999px;
      background: var(--sr-primary);
      color: #fff;
      font-size: 11px;
      line-height: 18px;
      text-align: center;
    }
    /* Positioned ancestor for in-panel sheets (full-solution sheet). */
    .body {
      position: relative;
      flex: 1;
      min-height: 0;
      overflow: hidden;
    }
    .scroller {
      height: 100%;
      overflow-x: hidden;
      overflow-y: auto;
      overscroll-behavior: contain;
      padding: var(--sr-space-3);
    }
    .scroller.flush {
      padding: 0;
      overflow: hidden;
    }
    .pane.fill {
      height: 100%;
    }
    .pane[hidden] {
      display: none;
    }
    /* Match the host page's compact type scale inside the panel. */
    .panel ::ng-deep h1 {
      font-size: 16px;
    }
    .panel ::ng-deep h2 {
      font-size: 14px;
    }
    .panel ::ng-deep h3 {
      font-size: 13px;
    }
    .panel ::ng-deep .sr-btn {
      padding: 5px 12px;
      font-size: 13px;
    }
    .panel ::ng-deep .sr-card {
      padding: var(--sr-space-3);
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
  `,
})
export class SnapReportPanelComponent implements OnDestroy {
  protected readonly panel = inject(SnapReportPanelService);
  private readonly reports = inject(MockReportService);
  private readonly portal = inject(TicketPortalService);
  private readonly toast = inject(ToastService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly doc = inject(DOCUMENT);

  protected readonly state = this.panel.state;
  protected readonly compact = this.panel.isCompact;
  /** Hidden and inert while minimised; the tree stays mounted. */
  protected readonly hidden = computed(() => this.state() === 'minimised');
  protected readonly ticketCount = computed(() => this.portal.clientTickets().length);
  protected readonly menuOpen = signal(false);

  protected readonly title = computed(() => {
    if (this.panel.tab() === 'reports') {
      return this.panel.reportsView().step === 'details' ? 'Report details' : 'My reports';
    }
    return 'SnapReport assistant';
  });

  protected readonly announcement = computed(() => (this.state() === 'open' ? this.title() : ''));

  /** The chat fills the body and manages its own scrolling. */
  protected readonly chatVisible = computed(
    () => this.panel.tab() === 'report' && this.panel.flowStep() === 'chat',
  );

  private readonly stepKey = computed(() => {
    const view = this.panel.reportsView();
    const reports = view.step === 'details' ? 'details:' + view.ticketId : 'list';
    return `${this.panel.tab()}|${this.panel.flowStep()}|${reports}`;
  });

  private readonly aside = viewChild<ElementRef<HTMLElement>>('aside');
  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');
  private readonly closeBtn = viewChild<ElementRef<HTMLElement>>('closeBtn');
  private readonly menuBtn = viewChild<ElementRef<HTMLElement>>('menuBtn');

  private prevState: string | null = null;
  private prevKey = '';
  private prevConfirming = false;
  private readonly inertApplied = new Set<Element>();

  constructor() {
    // Focus management: heading on open, restore and step change; pill on minimise; trigger on close.
    effect(() => {
      const state = this.panel.state();
      const key = this.stepKey();
      untracked(() => {
        const prev = this.prevState;
        const prevKey = this.prevKey;
        this.prevState = state;
        this.prevKey = key;
        if (state === 'closed') {
          this.menuOpen.set(false);
          if (prev !== null && prev !== 'closed') {
            this.afterRender(() => this.focusTrigger());
          }
        } else if (state === 'minimised') {
          if (prev === 'open') {
            this.afterRender(() => this.focusPill());
          }
        } else if (prev !== 'open' || key !== prevKey) {
          this.afterRender(() => this.focusHeading());
        }
      });
    });

    // After "Keep editing", return focus to the Close button.
    effect(() => {
      const confirming = this.panel.confirmingClose();
      untracked(() => {
        const was = this.prevConfirming;
        this.prevConfirming = confirming;
        if (was && !confirming) {
          this.afterRender(() => {
            if (this.panel.state() === 'open') {
              this.closeBtn()?.nativeElement.focus();
            }
          });
        }
      });
    });

    // Compact mode is modal: the app content behind the panel becomes inert.
    effect(() => {
      const modal = this.panel.isCompact() && this.panel.state() === 'open';
      untracked(() => (modal ? this.applyInert() : this.clearInert()));
    });
  }

  ngOnDestroy(): void {
    this.clearInert();
  }

  protected onKeydown(event: KeyboardEvent): void {
    if (event.defaultPrevented) {
      return;
    }
    const aside = this.aside()?.nativeElement;
    const target = event.target as Element | null;
    // A nested dialog (close confirmation, full-solution sheet) owns its own keys.
    const nested = target?.closest('[role="dialog"], [role="alertdialog"]');
    if (aside && nested && nested !== aside) {
      return;
    }
    if (event.key === 'Escape') {
      if (this.panel.confirmingClose()) {
        return;
      }
      event.preventDefault();
      if (this.menuOpen()) {
        event.stopPropagation();
        this.menuOpen.set(false);
        this.menuBtn()?.nativeElement.focus();
        return;
      }
      this.panel.minimise();
      return;
    }
    if (event.key === 'Tab' && this.compact() && aside) {
      this.trapTab(event, aside);
    }
  }

  protected onMenuFocusOut(event: FocusEvent): void {
    const wrap = event.currentTarget as HTMLElement;
    const next = event.relatedTarget as Node | null;
    if (this.menuOpen() && next && !wrap.contains(next)) {
      this.menuOpen.set(false);
    }
  }

  protected resetDemo(): void {
    this.menuOpen.set(false);
    this.panel.forceClose();
    this.reports.resetDemo();
    this.toast.show('Data reset', { kind: 'success' });
  }

  private trapTab(event: KeyboardEvent, root: HTMLElement): void {
    const items = Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
      (el) => el.getClientRects().length > 0,
    );
    if (items.length === 0) {
      event.preventDefault();
      this.heading()?.nativeElement.focus();
      return;
    }
    const first = items[0];
    const last = items[items.length - 1];
    const active = this.doc.activeElement;
    const outside = !active || !root.contains(active) || active === this.heading()?.nativeElement;
    if (event.shiftKey && (active === first || outside)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (active === last || outside)) {
      event.preventDefault();
      first.focus();
    }
  }

  private afterRender(fn: () => void): void {
    afterNextRender(fn, { injector: this.injector });
  }

  private focusHeading(): void {
    if (this.panel.state() === 'open') {
      this.heading()?.nativeElement.focus({ preventScroll: true });
    }
  }

  private focusPill(): void {
    const pill = this.doc.querySelector<HTMLElement>('app-panel-pill button');
    if (pill) {
      pill.focus();
    }
  }

  private focusTrigger(): void {
    const visible = (el: HTMLElement | null): el is HTMLElement =>
      !!el && el.isConnected && el.getClientRects().length > 0;
    const trigger = this.panel.trigger;
    if (visible(trigger)) {
      trigger.focus();
      return;
    }
    const fallback = this.doc.querySelector<HTMLElement>('app-panel-pill button, .report-btn, .avatar');
    if (visible(fallback)) {
      fallback.focus();
      return;
    }
    (this.doc.activeElement as HTMLElement | null)?.blur?.();
    this.doc.body.focus();
  }

  private applyInert(): void {
    const own = this.host.nativeElement;
    const parent = own.parentElement;
    if (!parent) {
      return;
    }
    for (const child of Array.from(parent.children)) {
      if (child === own || INERT_EXEMPT.has(child.tagName) || child.hasAttribute('inert')) {
        continue;
      }
      child.setAttribute('inert', '');
      this.inertApplied.add(child);
    }
  }

  private clearInert(): void {
    this.inertApplied.forEach((el) => el.removeAttribute('inert'));
    this.inertApplied.clear();
  }
}
