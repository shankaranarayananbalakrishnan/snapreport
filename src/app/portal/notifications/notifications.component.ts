import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NotificationItem } from '../../models/ticket-portal.model';
import { AuthSessionService } from '../../services/auth-session.service';
import { NotificationService } from '../../services/notification.service';
import { TicketPortalService } from '../../services/ticket-portal.service';
import { StaffTicketView } from '../../models/ticket-portal.model';

import { teamName } from '../../models/ticket.model';

function excerpt(text: string): string {
  const one = text.replace(/\s+/g, ' ').trim();
  return one.length > 140 ? one.slice(0, 139) + '...' : one;
}

/** Support notifications list (simulated). Nothing is ever sent. */
@Component({
  selector: 'sr-portal-notifications',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  template: `
    <section class="notifications" aria-labelledby="ntf-heading">
      <h1 id="ntf-heading">Notifications</h1>
      <p class="sim-label">Notifications</p>

      @if (items().length === 0) {
        <p class="empty">No notifications.</p>
      } @else {
        <ul class="list">
          @for (row of rows(); track row.item.id) {
            <li class="item" [class.unread]="!isRead(row.item)">
              <div class="body">
                <span class="state">{{ isRead(row.item) ? 'Read' : 'Unread' }}</span>
                <span class="prio">{{ row.priority }}</span>
                <span class="tid">{{ row.item.ticketId }}</span>
                <a class="title" [routerLink]="row.link">{{ row.heading }}</a>
                <span class="kind">{{ row.kindLabel }}</span>
                <p class="excerpt">{{ row.excerpt }}</p>
                <span class="meta">{{ row.meta }}</span>
                <time class="when" [attr.datetime]="row.item.createdAt" [title]="formatDate(row.item.createdAt)">{{ relative(row.item.createdAt) }}</time>
              </div>
              @if (!isRead(row.item)) {
                <button type="button" class="btn" (click)="markRead(row.item)">Mark as read</button>
              }
            </li>
          }
        </ul>
      }
    </section>
  `,
  styles: `
    .notifications { max-width: 760px; margin: 0 auto; padding: 24px 16px; }
    h1 { margin: 0 0 4px; font-size: 1.4rem; }
    .sim-label, .empty { color: #5b6b7a; margin: 0 0 16px; }
    .list { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
    .item { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 12px 14px; border: 1px solid #d5dde5; border-radius: 8px; background: #fff; }
    .item.unread { border-left: 4px solid #6b4fd8; background: #f3f1fd; }
    .body { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; }
    .state { font-size: 0.75rem; font-weight: 600; text-transform: uppercase; color: #6b4fd8; }
    .title { font-weight: 600; color: #0f172a; }
    .prio { font-size: 0.75rem; font-weight: 700; padding: 1px 6px; border-radius: 4px; background: #e7e3fa; color: #3b2a96; }
    .tid, .kind, .meta { font-size: 0.8rem; color: #5b6b7a; }
    .excerpt { flex-basis: 100%; margin: 0; color: #334155; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .sim-tag, .when { font-size: 0.8rem; color: #5b6b7a; }
    .btn { padding: 6px 12px; border: 1px solid #6b4fd8; background: #fff; color: #6b4fd8; border-radius: 6px; cursor: pointer; }
    .btn:focus-visible, .title:focus-visible { outline: 2px solid #6b4fd8; outline-offset: 2px; }
  `,
})
export class NotificationsComponent {
  private readonly auth = inject(AuthSessionService);
  private readonly notifications = inject(NotificationService);
  private readonly portal = inject(TicketPortalService);

  protected readonly items = computed(() => this.notifications.visibleFor(this.auth.currentUser()));

  /** Rows are built from the live ticket store; notifications whose ticket is gone or out of scope are skipped. */
  protected readonly rows = computed(() => {
    const user = this.auth.currentUser();
    if (!user) {
      return [];
    }
    return this.items().flatMap((item) => {
      const t = this.portal.getTicketFor(user, item.ticketId) as StaffTicketView | undefined;
      if (item.kind === 'kb-approval') {
        if (!item.kbCaseId) {
          return [];
        }
        return [
          {
            item,
            priority: '',
            link: ['/portal/kb/drafts', item.kbCaseId],
            heading: item.title,
            kindLabel: 'KB approval',
            excerpt: '',
            meta: 'Review the draft and approve or reject it.',
          },
        ];
      }
      if (!t) {
        return [];
      }
      const comment = item.kind === 'comment' ? t.comments.find((c) => c.id === item.commentId) : undefined;
      const text = comment ? comment.body : t.description;
      return [
        {
          item,
          priority: t.aiRisk?.priority ?? '-',
          link: ['/portal/tickets', t.id],
          heading: t.title,
          kindLabel: item.kind === 'comment' ? 'New comment' : 'New ticket',
          excerpt: excerpt(text),
          meta: t.organisationName + ' � ' + teamName(t.team) + ' � ' + t.status,
        },
      ];
    });
  });

  protected isRead(item: NotificationItem): boolean {
    const user = this.auth.currentUser();
    return user ? this.notifications.isRead(user, item) : true;
  }

  protected markRead(item: NotificationItem): void {
    const user = this.auth.currentUser();
    if (user) {
      this.notifications.markRead(user, item.id);
    }
  }

  protected relative(iso: string): string {
    const ms = Date.now() - new Date(iso).getTime();
    if (Number.isNaN(ms)) {
      return iso;
    }
    const m = Math.floor(Math.max(ms, 0) / 60000);
    if (m < 1) return 'just now';
    if (m < 60) return m + 'm ago';
    const h = Math.floor(m / 60);
    return h < 24 ? h + 'h ago' : Math.floor(h / 24) + 'd ago';
  }

  protected formatDate(iso: string): string {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? iso : d.toLocaleString();
  }
}
