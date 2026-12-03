import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { Role } from '../models/auth.model';
import { DiagnosticAttachment } from '../models/report.model';
import { TicketComment } from '../models/ticket-portal.model';
import { TicketStatus } from '../models/ticket.model';
import { AttachmentStoreService } from '../services/attachment-store.service';
import { downloadAttachment } from './attachment-card.component';
import { IconComponent, IconName } from './icon.component';

export interface TimelineEntry {
  key: string;
  at: string;
  type: 'staff' | 'fix' | 'client' | 'rejection' | 'status';
  icon: IconName;
  author: string;
  badge: string;
  body: string;
  attachments: DiagnosticAttachment[];
}

export function roleBadge(role: Role, staffView = false): string {
  return role === 'client' ? (staffView ? 'Client' : 'You') : role === 'developer' || role === 'engineeringLead' ? 'Developer' : 'Exterro Support';
}

/** Builds a timeline (oldest first) from public comments and status history. Never includes internal notes. */
export function buildTimeline(
  comments: readonly TicketComment[],
  history: readonly { status: TicketStatus; at: string }[],
  staffView = false,
  teamLabel = '',
): TimelineEntry[] {
  const entries: TimelineEntry[] = comments.map((c) => ({
    key: 'c-' + c.id,
    at: c.at,
    type:
      c.kind === 'system'
        ? 'status'
        : c.kind === 'fix'
        ? 'fix'
        : c.kind === 'fix-rejection'
          ? 'rejection'
          : c.authorRole === 'client'
            ? 'client'
            : 'staff',
    icon: c.kind === 'system' ? 'refresh' : c.kind === 'fix' ? 'checkCircle' : c.kind === 'fix-rejection' ? 'alert' : c.authorRole === 'client' ? 'user' : 'sparkles',
    author: !staffView && teamLabel && (c.authorRole === 'developer' || c.authorRole === 'engineeringLead') ? teamLabel : c.authorName,
    badge: roleBadge(c.authorRole, staffView),
    body: c.kind === 'fix-rejection' ? `Fix rejected: ${c.body}` : c.body,
    attachments: c.attachments ?? [],
  }));
  history.forEach((h, i) => {
    if (i === 0) return;
    entries.push({
      key: `s-${i}`,
      at: h.at,
      type: 'status',
      icon: 'refresh',
      author: '',
      badge: '',
      body: `Status changed to ${h.status}`,
      attachments: [],
    });
  });
  return entries
    .map((e, i) => ({ e, i }))
    .sort((a, b) => Date.parse(a.e.at) - Date.parse(b.e.at) || a.i - b.i)
    .map((x) => x.e);
}

/** Vertical timeline of a ticket's public comments, fix posts and status changes. */
@Component({
  selector: 'sr-comment-timeline',
  standalone: true,
  imports: [DatePipe, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (entries().length === 0) {
      <p class="empty">No comments yet.</p>
    } @else {
      <ol class="tl" aria-label="Comments timeline">
        @for (e of entries(); track e.key) {
          <li class="item" [class]="'item ' + e.type">
            <span class="dot" aria-hidden="true"><sr-icon [name]="e.icon" [size]="11" /></span>
            <div class="content">
              @if (e.type === 'status') {
                <p class="meta">
                  <span class="status-text">{{ e.body }}</span>
                  <time class="time" [attr.datetime]="e.at" [title]="e.at | date: 'medium'">{{ relative(e.at) }}</time>
                </p>
              } @else {
                <p class="meta">
                  <strong>{{ e.author }}</strong>
                  <span class="badge" [class.fix-badge]="e.type === 'fix'">{{ e.type === 'fix' ? 'Fix posted' : e.badge }}</span>
                  @if (e.type === 'fix') {
                    <span class="badge">{{ e.badge }}</span>
                  }
                  <time class="time" [attr.datetime]="e.at" [title]="e.at | date: 'medium'">{{ relative(e.at) }}</time>
                </p>
                <p class="body">{{ e.body }}</p>
                @if (e.attachments.length) {
                  <span class="atts">
                    @for (a of e.attachments; track a.id) {
                      <button type="button" class="att" [attr.aria-label]="'Download ' + a.fileName" (click)="dl(a)">
                        @if (urls()[a.id] ?? a.previewUrl; as src) {
                          <img class="thumb" [src]="src" [alt]="a.fileName" />
                        }
                        <sr-icon name="download" [size]="11" /> {{ a.fileName }}
                      </button>
                    }
                  </span>
                }
              }
            </div>
          </li>
        }
      </ol>
    }
  `,
  styles: `
    :host {
      display: block;
      font-size: 13px;
    }
    .empty {
      margin: 0;
      color: var(--sr-text-secondary);
    }
    .tl {
      list-style: none;
      margin: 0;
      padding: 0;
    }
    .item {
      position: relative;
      display: flex;
      gap: 10px;
      padding-bottom: 12px;
    }
    .item:not(:last-child)::before {
      content: '';
      position: absolute;
      left: 9px;
      top: 20px;
      bottom: 0;
      width: 2px;
      background: var(--sr-border);
    }
    .dot {
      display: grid;
      place-items: center;
      flex: none;
      width: 20px;
      height: 20px;
      border-radius: 50%;
      background: var(--sr-primary);
      color: #fff;
    }
    .item.client .dot {
      background: #64748b;
    }
    .item.fix .dot {
      background: var(--sr-success);
    }
    .item.rejection .dot {
      background: var(--sr-danger);
    }
    .item.status .dot {
      background: var(--sr-surface);
      border: 2px solid var(--sr-border);
      color: var(--sr-text-secondary);
    }
    .content {
      flex: 1;
      min-width: 0;
    }
    .item.fix .content {
      padding: 4px 8px;
      border-radius: 6px;
      background: #f0fdf4;
      border: 1px solid #bbf7d0;
    }
    .meta {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
      margin: 0;
    }
    .badge {
      padding: 0 6px;
      border-radius: 999px;
      background: var(--sr-bg);
      border: 1px solid var(--sr-border);
      color: var(--sr-text-secondary);
      font-size: 11px;
      font-weight: 600;
    }
    .badge.fix-badge {
      background: var(--sr-success);
      border-color: var(--sr-success);
      color: #fff;
    }
    .time,
    .status-text {
      color: var(--sr-text-secondary);
      font-size: 12px;
    }
    .body {
      margin: 2px 0 0;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }
    .atts {
      display: flex;
      flex-wrap: wrap;
      gap: 4px;
      margin-top: 4px;
    }
    .thumb {
      width: 28px;
      height: 20px;
      object-fit: cover;
      border-radius: 2px;
    }
    .att {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 1px 6px;
      border: 1px solid var(--sr-border);
      border-radius: 4px;
      background: var(--sr-surface);
      color: var(--sr-text);
      font: inherit;
      font-size: 11px;
      cursor: pointer;
    }
  `,
})
export class CommentTimelineComponent {
  readonly comments = input.required<readonly TicketComment[]>();
  readonly history = input<readonly { status: TicketStatus; at: string }[]>([]);
  /** Fixed "now" for tests; defaults to the real clock. */
  readonly now = input<Date | null>(null);
  /** Staff mode labels client comments with a Client badge instead of You. */
  readonly staffMode = input(false);
  /** Client views show this team label instead of a developer's name on fix posts. */
  readonly teamLabel = input('');

  private readonly store = inject(AttachmentStoreService);
  protected readonly entries = computed(() => buildTimeline(this.comments(), this.history(), this.staffMode(), this.teamLabel()));
  protected readonly urls = signal<Partial<Record<string, string>>>({});

  constructor() {
    effect(() => {
      for (const e of this.entries()) {
        for (const a of e.attachments) {
          if (a.stored && !(a.id in untracked(this.urls))) {
            void this.store.getUrl(a.id).then((u) => {
              if (u) this.urls.update((m) => ({ ...m, [a.id]: u }));
            });
          }
        }
      }
    });
  }

  protected relative(iso: string): string {
    const diff = (this.now() ?? new Date()).getTime() - Date.parse(iso);
    const min = Math.round(diff / 60000);
    if (!Number.isFinite(min) || min < 1) return 'just now';
    if (min < 60) return `${min} min ago`;
    const h = Math.round(min / 60);
    if (h < 24) return `${h} h ago`;
    const d = Math.round(h / 24);
    return d < 30 ? `${d} d ago` : new Date(iso).toLocaleDateString();
  }

  protected dl(a: DiagnosticAttachment): void {
    void downloadAttachment(a, this.store);
  }
}
