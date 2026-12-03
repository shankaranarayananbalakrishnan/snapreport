import { toSignal } from '@angular/core/rxjs-interop';
import { filter, map } from 'rxjs';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { SEED_ORGANISATIONS } from '../../data/mock-users';
import { EXTERRO_ROLES, NOTIFICATION_VIEW_ROLES, Role } from '../../models/auth.model';
import { AuthSessionService } from '../../services/auth-session.service';
import { MockReportService } from '../../services/mock-report.service';
import { NotificationService } from '../../services/notification.service';
import { ToastService } from '../../services/toast.service';
import { IconComponent } from '../../shared/icon.component';

export const ROLE_LABELS: Record<Role, string> = {
  client: 'Client',
  support: 'Support',
  developer: 'Developer',
  supportLead: 'Support Lead',
  engineeringLead: 'Engineering Lead',
};

/** Browser event dispatched on `document` when the role switcher changes the user. Open dialogs should close. */
export const PORTAL_ROLE_CHANGED_EVENT = 'sr:portal-role-changed';

/** Shell for the external ticket portal: Exterro-styled (navy and purple) chrome, separate from the product and SnapReport shells. */
@Component({
  selector: 'sr-portal-shell',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, IconComponent],
  template: `

    <header class="shell-header">
      <a class="brand" routerLink="/portal/dashboard" aria-label="Exterro Support Portal home">
        <span class="wordmark">exterro<span class="dot">.</span> <span class="wm-light">Support Portal</span></span>
      </a>

      @if (user(); as u) {
        <nav class="nav" aria-label="Support portal navigation">
          @if (showKb()) {
            <a class="nav-link" routerLink="/portal/dashboard" routerLinkActive="active">
              <sr-icon name="reports" [size]="16" />
              <span>Dashboard</span>
            </a>
          }
          <a class="nav-link" routerLink="/portal/tickets" routerLinkActive="active">
            <sr-icon name="ticket" [size]="16" />
            <span>Tickets</span>
          </a>
          @if (showNotifications()) {
            <a class="nav-link" routerLink="/portal/notifications" routerLinkActive="active">
              <sr-icon name="bell" [size]="16" />
              <span>Notifications</span>
              @if (unread() > 0) {
                <span class="badge" aria-hidden="true">{{ unread() }}</span>
                <span class="sr-only">{{ unread() }} unread</span>
              }
            </a>
          }
          @if (showKb()) {
            <a class="nav-link" routerLink="/portal/kb/articles" [class.active]="kbActive()">
              <sr-icon name="book" [size]="16" />
              <span>Knowledge Base</span>
            </a>
          }
        </nav>

        <div class="tools">
          <div class="user-chip" aria-label="Signed in user">
            <span class="avatar" aria-hidden="true">{{ initials() }}</span>
            <span class="chip-text">
              <span class="chip-name">{{ u.name }}</span>
              <span class="chip-meta">{{ roleLabel() }} · {{ orgName() }}</span>
            </span>
          </div>



          <button type="button" class="btn" (click)="signOut()">
            <sr-icon name="logout" [size]="14" />
            Sign out
          </button>
        </div>
      }

    </header>

    <div class="sr-only" aria-live="polite" role="status">{{ announcement() }}</div>

    <main class="shell-main" id="main-content">
      <router-outlet />
    </main>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      min-height: 100vh;
      background: #f4f5f8;
    }
    .sr-only {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip: rect(0 0 0 0);
      white-space: nowrap;
    }
    .sim-banner {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      padding: 6px 16px;
      background: #fef3c7;
      color: #78350f;
      border-bottom: 1px solid #fcd34d;
      font-size: 0.8rem;
      font-weight: 600;
    }
    .sim-sub {
      font-weight: 400;
    }
    .shell-header {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 12px 20px;
      padding: 10px 24px;
      background: #1b2433;
      color: #e8ecf3;
      border-bottom: 3px solid #6b4fd8;
      position: sticky;
      top: 0;
      z-index: 20;
    }
    .brand {
      display: inline-flex;
      align-items: center;
      gap: 10px;
      color: #fff;
      text-decoration: none;
      font-weight: 700;
      font-size: 1.05rem;
      letter-spacing: 0.01em;
    }
    .wordmark {
      font-size: 15px;
      font-weight: 700;
      letter-spacing: -0.3px;
    }
    .wordmark .dot {
      color: #f28c28;
    }
    .wm-light {
      font-weight: 400;
      color: #aab4c5;
    }
    .nav {
      display: flex;
      gap: 4px;
    }
    .nav-link {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 7px 12px;
      border-radius: 6px;
      color: #cfd6e3;
      text-decoration: none;
      font-weight: 500;
      font-size: 0.9rem;
      transition: background 150ms ease;
    }
    .nav-link:hover {
      background: rgba(255, 255, 255, 0.1);
    }
    .nav-link.active {
      background: #232e41;
      color: #fff;
      box-shadow: inset 0 -2px 0 #6b4fd8;
    }
    .badge {
      min-width: 20px;
      padding: 0 6px;
      border-radius: 999px;
      background: #6b4fd8;
      color: #fff;
      font-size: 0.75rem;
      font-weight: 700;
      line-height: 20px;
      text-align: center;
    }
    .tools {
      display: flex;
      align-items: center;
      gap: 12px;
      margin-left: auto;
      flex-wrap: wrap;
    }
    .user-chip {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 4px 12px 4px 4px;
      border: 1px solid rgba(255, 255, 255, 0.25);
      border-radius: 999px;
    }
    .avatar {
      width: 30px;
      height: 30px;
      border-radius: 50%;
      background: #6b4fd8;
      color: #fff;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 0.75rem;
      font-weight: 700;
    }
    .chip-text {
      display: flex;
      flex-direction: column;
      line-height: 1.2;
    }
    .chip-name {
      font-weight: 600;
      font-size: 0.85rem;
    }
    .chip-meta {
      font-size: 0.72rem;
      color: #aab4c5;
    }
    .switcher {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 0.8rem;
      color: #aab4c5;
    }
    .switcher select {
      padding: 6px 8px;
      border-radius: 6px;
      border: 1px solid #3a475d;
      background: #fff;
      color: #0f172a;
      font: inherit;
      font-size: 0.85rem;
    }
    .btn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 7px 12px;
      border-radius: 6px;
      border: 1px solid #3a475d;
      background: transparent;
      color: #e8ecf3;
      font: inherit;
      font-size: 0.85rem;
      font-weight: 500;
      text-decoration: none;
      cursor: pointer;
    }
    .btn:hover {
      background: rgba(255, 255, 255, 0.12);
    }
    .btn-ghost {
      border-color: transparent;
      color: #cfd6e3;
    }
    .aux {
      display: flex;
      gap: 4px;
      margin-left: auto;
    }
    .tools + .aux {
      margin-left: 0;
    }
    :host :is(a, button, select):focus-visible {
      outline: 2px solid #fff;
      outline-offset: 2px;
    }
    .shell-main {
      flex: 1;
      width: 100%;
      max-width: 1200px;
      margin: 0 auto;
      padding: 24px 16px 64px;
    }
    @media (max-width: 720px) {
      .shell-header {
        padding: 10px 12px;
      }
      .wordmark .wm-light,
      .sim-sub,
      .switcher-label {
        display: none;
      }
    }
  `,
})
export class PortalShellComponent {
  private readonly auth = inject(AuthSessionService);
  private readonly notifications = inject(NotificationService);
  private readonly reports = inject(MockReportService);
  private readonly toasts = inject(ToastService);
  private readonly router = inject(Router);

  protected readonly user = this.auth.currentUser;
  private readonly url = toSignal(this.router.events.pipe(filter((e) => e instanceof NavigationEnd), map(() => this.router.url)), { initialValue: this.router.url });
  /** The Knowledge Base link stays active on every /portal/kb/* route. */
  protected readonly kbActive = computed(() => /^\/portal\/kb(\/|$|\?)/.test(this.url()));
  protected readonly announcement = signal('');

  protected readonly unread = this.notifications.unreadCount(() => this.auth.currentUser());
  protected readonly showNotifications = computed(() => {
    const u = this.user();
    return !!u && NOTIFICATION_VIEW_ROLES.includes(u.role);
  });
  protected readonly showKb = computed(() => {
    const u = this.user();
    return !!u && EXTERRO_ROLES.includes(u.role);
  });
  protected readonly roleLabel = computed(() => {
    const u = this.user();
    return u ? ROLE_LABELS[u.role] : '';
  });
  protected readonly orgName = computed(() => {
    const u = this.user();
    return u ? (SEED_ORGANISATIONS.find((o) => o.id === u.organisationId)?.name ?? u.organisationId) : '';
  });
  protected readonly initials = computed(() =>
    (this.user()?.name ?? '')
      .split(/\s+/)
      .filter(Boolean)
      .map((p) => p[0])
      .slice(0, 2)
      .join('')
      .toUpperCase(),
  );

  protected signOut(): void {
    this.auth.signOut();
    this.announcement.set('Signed out.');
    void this.router.navigateByUrl('/portal/login');
  }

  protected resetDemo(): void {
    this.reports.resetDemo();
    this.toasts.show('Data reset', { kind: 'success' });
    void this.router.navigateByUrl('/portal/login');
  }
}

