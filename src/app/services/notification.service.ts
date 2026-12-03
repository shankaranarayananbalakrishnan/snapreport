import { Injectable, Signal, computed, signal } from '@angular/core';

import { SEED_ORGANISATIONS } from '../data/mock-users';
import { NOTIFY_ROLES, PortalUser } from '../models/auth.model';
import { NotificationItem } from '../models/ticket-portal.model';
import { Ticket } from '../models/ticket.model';
import { NOTIFICATIONS_KEY, loadJson, onStorageChange, saveJson } from './persistence';

/** Simulated support notifications. Nothing is sent anywhere. */
@Injectable({ providedIn: 'root' })
export class NotificationService {
  private readonly _items = signal<NotificationItem[]>(loadJson<NotificationItem[]>(NOTIFICATIONS_KEY, []));

  readonly items = this._items.asReadonly();

  constructor() {
    onStorageChange(NOTIFICATIONS_KEY, () =>
      this._items.set(loadJson<NotificationItem[]>(NOTIFICATIONS_KEY, [])),
    );
  }

  /** Creates exactly one notification item for the ticket, addressed to `NOTIFY_ROLES`. */
  notifySupport(ticket: Ticket): NotificationItem {
    const org = SEED_ORGANISATIONS.find((o) => o.id === ticket.organisationId);
    const item: NotificationItem = {
      id: `ntf-${ticket.id}`,
      ticketId: ticket.id,
      kind: 'new-ticket',
      organisationName: org?.name ?? ticket.organisationId,
      title: `${ticket.aiRisk ? ticket.aiRisk.priority + ' · ' : ''}New ticket ${ticket.id} from ${org?.name ?? ticket.organisationId}`,
      createdAt: new Date().toISOString(),
      recipientRoles: [...NOTIFY_ROLES],
      readBy: [],
    };
    this._items.update((list) => [item, ...list.filter((n) => n.id !== item.id)]);
    this.persist();
    return item;
  }

  /** One notification for a new client comment, addressed to `NOTIFY_ROLES` only. */
  notifyComment(ticket: Ticket, commentId: string): NotificationItem {
    const org = SEED_ORGANISATIONS.find((o) => o.id === ticket.organisationId)?.name ?? ticket.organisationId;
    const item: NotificationItem = {
      id: `ntf-${commentId}`,
      ticketId: ticket.id,
      kind: 'comment',
      commentId,
      organisationName: org,
      title: `New comment on ${ticket.id} from ${org}`,
      createdAt: new Date().toISOString(),
      recipientRoles: [...NOTIFY_ROLES],
      readBy: [],
    };
    this._items.update((list) => [item, ...list]);
    this.persist();
    return item;
  }

  /** One notification per case revision reaching pending approval, for the two lead roles only. */
  notifyKbApproval(kbCaseId: string, revision: number, ticketId: string, articleTitle: string): NotificationItem {
    const item: NotificationItem = {
      id: `ntf-kb-${kbCaseId}-r${revision}`,
      ticketId,
      kind: 'kb-approval',
      kbCaseId,
      organisationName: 'Exterro',
      title: ticketId
        ? `KB draft ready for approval · ${articleTitle} (from ${ticketId})`
        : `KB draft ready for approval · ${articleTitle} (new article)`,
      createdAt: new Date().toISOString(),
      recipientRoles: ['supportLead', 'engineeringLead'],
      readBy: [],
    };
    this._items.update((list) => [item, ...list.filter((n) => n.id !== item.id)]);
    this.persist();
    return item;
  }

  /**
   * Drops notifications whose ticket no longer exists. When none remain, derives one per open,
   * unassigned ticket from that ticket's real data. Takes tickets as an argument so this
   * service never depends on MockReportService.
   */
  reconcile(tickets: readonly Ticket[]): void {
    const ids = new Set(tickets.map((t) => t.id));
    const kept = this._items().filter((n) => n.kind === 'kb-approval' || ids.has(n.ticketId));
    let next = kept;
    if (kept.length === 0) {
      next = tickets
        .filter((t) => t.status === 'Open' && !t.assigneeId)
        .map((t): NotificationItem => {
          const org = SEED_ORGANISATIONS.find((o) => o.id === t.organisationId)?.name ?? t.organisationId;
          return {
            id: `ntf-${t.id}`,
            ticketId: t.id,
            kind: 'new-ticket',
            organisationName: org,
            title: `New ticket ${t.id} from ${org}`,
            createdAt: t.submittedAt,
            recipientRoles: [...NOTIFY_ROLES],
            readBy: [],
          };
        })
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }
    const changed = next.length !== this._items().length || next.some((n, i) => n !== this._items()[i]);
    if (changed) {
      this._items.set(next);
      if (kept.length > 0) {
        this.persist();
      }
    }
  }

  /** Items addressed to the user's role, newest first. Empty for other roles. */
  visibleFor(user: PortalUser | null): NotificationItem[] {
    if (!user) {
      return [];
    }
    return this._items().filter((n) => n.recipientRoles.includes(user.role));
  }

  isRead(user: PortalUser, item: NotificationItem): boolean {
    return item.readBy.includes(user.id);
  }

  /** Marks one visible item as read for the user. Unknown IDs and invisible items are ignored. */
  markRead(user: PortalUser, id: string): void {
    const target = this._items().find((n) => n.id === id);
    if (!target || !target.recipientRoles.includes(user.role) || target.readBy.includes(user.id)) {
      return;
    }
    this._items.update((list) =>
      list.map((n) => (n.id === id ? { ...n, readBy: [...n.readBy, user.id] } : n)),
    );
    this.persist();
  }

  /** Reactive unread count for the user returned by `getUser` (0 when signed out or not a recipient). */
  unreadCount(getUser: () => PortalUser | null): Signal<number> {
    return computed(() => {
      const user = getUser();
      return user ? this.visibleFor(user).filter((n) => !n.readBy.includes(user.id)).length : 0;
    });
  }

  /** Clears all notifications and the stored key (used by demo reset). */
  clear(): void {
    this._items.set([]);
    try {
      localStorage.removeItem(NOTIFICATIONS_KEY);
    } catch {
      /* storage unavailable: in-memory state is already cleared */
    }
  }

  private persist(): void {
    saveJson(NOTIFICATIONS_KEY, this._items());
  }
}
