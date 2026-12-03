import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { DatePipe } from '@angular/common';
import { DiagnosticAttachment } from '../models/report.model';
import { AttachmentStoreService } from '../services/attachment-store.service';
import { IconComponent } from './icon.component';

const MIME_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/svg+xml': 'svg',
  'video/webm': 'webm',
};

/** File name for a download, with the correct extension (.png, .jpg, .webm, .har). */
export function attachmentDownloadName(a: DiagnosticAttachment): string {
  const base = a.fileName.replace(/\.[A-Za-z0-9]+$/, '');
  if (a.kind === 'har') {
    return base + '.har';
  }
  if (a.kind === 'actions') {
    return base + '.json';
  }
  if (a.kind === 'video') {
    return base + '.webm';
  }
  const ext = MIME_EXT[a.mimeType.split(';')[0]] ?? (/\.([A-Za-z0-9]+)$/.exec(a.fileName)?.[1] ?? 'png');
  return `${base}.${ext}`;
}

function buildSeedHar(a: DiagnosticAttachment): string {
  const n = Math.min(Number(a.meta['entries']) || 0, 50);
  const entries = Array.from({ length: n }, (_, i) => ({
    startedDateTime: a.capturedAt,
    time: 0,
    request: { method: 'GET', url: `https://app.northwind.example/request/${i + 1}`, headers: [] },
    response: { status: 200, statusText: 'OK', headers: [], content: { size: 0 } },
  }));
  return JSON.stringify({
    log: { version: '1.2', creator: { name: 'SnapReport (simulated)', version: '1.0' }, entries },
  });
}

async function resolveBlob(
  a: DiagnosticAttachment,
  store: AttachmentStoreService,
): Promise<Blob | undefined> {
  if (a.stored) {
    const rec = await store.get(a.id);
    if (rec) {
      return rec.blob;
    }
  }
  if (a.harJson) {
    return new Blob([a.harJson], { type: 'application/json' });
  }
  if (a.previewUrl) {
    try {
      const res = await fetch(a.previewUrl);
      if (res.ok) {
        return await res.blob();
      }
    } catch {
      /* fall through */
    }
  }
  if (a.kind === 'har' && !a.stored) {
    return new Blob([buildSeedHar(a)], { type: 'application/json' });
  }
  return undefined;
}

/** Downloads one attachment (stored blob, in-memory data, or a generated sample). False when unavailable. */
export async function downloadAttachment(
  a: DiagnosticAttachment,
  store: AttachmentStoreService,
): Promise<boolean> {
  const blob = await resolveBlob(a, store);
  if (!blob) {
    return false;
  }
  const name = attachmentDownloadName(a);
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download =
    blob.type === 'image/svg+xml' && a.kind === 'screenshot'
      ? name.replace(/\.[A-Za-z0-9]+$/, '.svg')
      : name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}
/** Screenshot or HAR card. Always shows a "Simulated" label. */
@Component({
  selector: 'sr-attachment-card',
  standalone: true,
  imports: [IconComponent, DatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <article class="card" [attr.aria-label]="attachment().fileName">
      @if (attachment().kind === 'screenshot') {
        <div class="thumb">
          @if (previewSrc(); as src) {
            <img [src]="src" [alt]="simulatedLabel()" (error)="missing.set(true)" />
          } @else {
            <sr-icon name="camera" [size]="28" />
          }
        </div>
      } @else if (attachment().kind === 'video') {
        <div class="thumb"><sr-icon name="camera" [size]="28" /></div>
      } @else if (attachment().kind === 'actions') {
        <div class="thumb har"><sr-icon name="file" [size]="28" /></div>
      } @else {
        <div class="thumb har"><sr-icon name="network" [size]="28" /></div>
      }
      <div class="body">
        <div class="head">
          <strong class="name">{{ attachment().fileName }}</strong>
          <span class="badge">{{ simulatedLabel() }}</span>
        </div>
        <div class="meta sr-muted">
          <span>{{ sizeLabel() }}</span>
          @if (attachment().kind === 'har') {
            <span>{{ attachment().meta['entries'] }} entries</span>
            <span>{{ attachment().meta['failedRequests'] }} failed</span>
          }
          @if (attachment().kind === 'actions') {
            <span>{{ attachment().meta['entries'] }} actions</span>
          }
          @if (attachment().kind === 'video' && durationLabel(); as d) {
            <span>{{ d }}</span>
          }
          <span>Captured {{ attachment().capturedAt | date: 'medium' }}</span>
        </div>
        @if (attachment().kind === 'video') {
          @if (videoSrc(); as src) {
            <video class="video" controls preload="metadata" [src]="src"></video>
          } @else {
            <p class="note sr-muted">Recording available in original session only</p>
          }
        }
        @if (attachment().kind === 'actions' && actionLines().length) {
          <ul class="actions" aria-label="Recent actions">
            @for (l of actionLines(); track $index) {
              <li>{{ l }}</li>
            }
          </ul>
        }
        @if (missing()) {
          <p class="note sr-muted" role="status">File no longer available</p>
        }
        <button
          type="button"
          class="dl"
          [disabled]="busy()"
          [attr.aria-label]="'Download ' + downloadName()"
          (click)="download()"
        >
          <sr-icon name="download" [size]="14" />
          <span>{{ busy() ? 'Preparing...' : 'Download' }}</span>
        </button>
      </div>
      @if (removable()) {
        <button
          type="button"
          class="remove"
          (click)="remove.emit(attachment().id)"
          [attr.aria-label]="'Remove ' + attachment().fileName"
        >
          <sr-icon name="trash" />
          <span>Remove</span>
        </button>
      }
    </article>
  `,
  styles: `
    .card {
      display: flex;
      align-items: center;
      gap: var(--sr-space-4);
      padding: var(--sr-space-3) var(--sr-space-4);
      background: var(--sr-surface);
      border: 1px solid var(--sr-border);
      border-radius: var(--sr-radius-card);
    }
    .thumb {
      display: grid;
      place-items: center;
      width: 96px;
      height: 64px;
      flex: none;
      overflow: hidden;
      border-radius: var(--sr-radius-control);
      border: 1px solid var(--sr-border);
      background: var(--sr-bg);
      color: var(--sr-text-secondary);
    }
    .thumb img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
    .body {
      flex: 1;
      min-width: 0;
    }
    .head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--sr-space-2);
    }
    .name {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      max-width: 100%;
    }
    .badge {
      padding: 1px 8px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 600;
      color: var(--sr-warning);
      background: #fffbeb;
      border: 1px solid #fde68a;
    }
    .meta {
      display: flex;
      flex-wrap: wrap;
      gap: var(--sr-space-1) var(--sr-space-3);
      margin-top: 2px;
      font-size: 12px;
    }
    .remove {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 6px 10px;
      border: 1px solid var(--sr-border);
      border-radius: var(--sr-radius-control);
      background: var(--sr-surface);
      color: var(--sr-danger);
      font-weight: 600;
      transition: background-color var(--sr-transition);
    }
    .remove:hover {
      background: #fef2f2;
    }
    .video {
      display: block;
      width: 100%;
      max-width: 360px;
      margin-top: var(--sr-space-2);
      border-radius: var(--sr-radius-control);
      background: #000;
    }
    .note {
      margin: var(--sr-space-2) 0 0;
      font-size: 12px;
    }
    .actions {
      margin: var(--sr-space-2) 0 0;
      padding-left: 16px;
      font-size: 12px;
      color: var(--sr-text-secondary);
      max-height: 96px;
      overflow: auto;
    }
    .dl {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      margin-top: var(--sr-space-2);
      padding: 4px 10px;
      border: 1px solid var(--sr-border);
      border-radius: var(--sr-radius-control);
      background: var(--sr-surface);
      color: var(--sr-text);
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
    }
    @media (max-width: 719px) {
      .card {
        flex-wrap: wrap;
      }
    }
  `,
})
export class AttachmentCardComponent {
  readonly attachment = input.required<DiagnosticAttachment>();
  readonly removable = input(false);
  readonly remove = output<string>();

  private readonly attachmentStore = inject(AttachmentStoreService);
  protected readonly storedUrl = signal<string | undefined>(undefined);
  protected readonly missing = signal(false);
  protected readonly busy = signal(false);

  constructor() {
    effect(() => {
      const a = this.attachment();
      this.storedUrl.set(undefined);
      this.missing.set(false);
      if (a.stored) {
        void this.attachmentStore.getUrl(a.id).then((url) => {
          if (this.attachment().id !== a.id) {
            return;
          }
          this.storedUrl.set(url);
          this.missing.set(!url);
        });
      }
    });
  }

  protected readonly downloadName = computed(() => attachmentDownloadName(this.attachment()));

  protected readonly videoSrc = computed(() => this.storedUrl() ?? this.attachment().previewUrl);

  /** Live captures lose their data URL when saved with a ticket; show the sample then. */
  protected readonly previewSrc = computed(() => {
    const a = this.attachment();
    return this.storedUrl() ?? a.previewUrl ?? (a.live && !a.stored ? 'assets/sample-screenshot.svg' : undefined);
  });

  protected readonly simulatedLabel = computed(() => {
    const a = this.attachment();
    if (a.kind === 'video') {
      return 'Screen recording (captured with your permission)';
    }
    if (a.kind === 'actions') {
      return 'Recent actions (no typed text)';
    }
    if (a.kind === 'har') {
      return a.simulated ? 'Network log (HAR)' : 'Network log (HAR) captured from this page';
    }
    return a.live && (a.previewUrl || a.stored)
      ? 'Live screenshot (captured with your permission)'
      : 'Screenshot';
  });

  /** Compact preview lines for a recent-actions attachment (safe for older tickets). */
  protected readonly actionLines = computed((): string[] => {
    try {
      const raw = this.attachment().meta['actionList'];
      const list: unknown = typeof raw === 'string' ? JSON.parse(raw) : [];
      return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string').slice(-8) : [];
    } catch {
      return [];
    }
  });

  protected readonly durationLabel = computed(() => {
    const ms = Number(this.attachment().meta['durationMs']);
    return Number.isFinite(ms) && ms > 0 ? `${Math.round(ms / 1000)} s` : '';
  });

  /** Downloads the attachment. Resolves false (and shows the missing note) when no file is available. */
  async download(): Promise<boolean> {
    this.busy.set(true);
    try {
      const ok = await downloadAttachment(this.attachment(), this.attachmentStore);
      if (!ok) {
        this.missing.set(true);
      }
      return ok;
    } finally {
      this.busy.set(false);
    }
  }
  protected readonly sizeLabel = computed(() => {
    const bytes = this.attachment().sizeBytes;
    return bytes >= 1024 * 1024
      ? `${(bytes / (1024 * 1024)).toFixed(1)} MB`
      : `${Math.round(bytes / 1024)} KB`;
  });
}



