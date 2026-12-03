import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  OnDestroy,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { Subscription, timer } from 'rxjs';
import { DiagnosticAttachment } from '../../models/report.model';
import { SharePreview } from '../../models/share-preview.model';
import { ContextCaptureService } from '../../services/context-capture.service';
import { DemoSettingsService } from '../../services/demo-settings.service';
import { SharePreviewComponent } from '../share-preview/share-preview.component';
import { AiAssistantService } from '../../services/ai-assistant.service';
import { ReportDraftStore } from '../../services/report-draft.store';
import { MockReportService } from '../../services/mock-report.service';
import { SnapReportPanelService } from '../../services/snapreport-panel.service';
import { AttachmentStoreService } from '../../services/attachment-store.service';
import { downloadAttachment } from '../../shared/attachment-card.component';
import { IconComponent } from '../../shared/icon.component';

export const CONSENT_AUTO_NAVIGATE_MS = 1200;
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const FOCUSABLE =
  'button:not([disabled]), input:not([disabled]), a[href], select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

@Component({
  selector: 'sr-consent-step',
  standalone: true,
  imports: [IconComponent, SharePreviewComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div #dialog class="step" aria-labelledby="consent-title" aria-describedby="consent-desc" role="group">
      <div class="dialog">
        @switch (panel.consentPhase()) {
          @case ('consent') {
            <header class="head">
              <h2 id="consent-title">Share diagnostics</h2>
            </header>
            <p id="consent-desc" class="intro">
              Share diagnostics with your report so support doesn't start from zero. Nothing is collected unless you select it and click Share and continue.
            </p>

            <div class="cards">
              <label class="toggle" [class.on]="screenshotConsent()">
                <span class="row">
                  <sr-icon name="camera" [size]="16" />
                  <strong>Screenshot</strong>
                  <input
                    #firstFocus
                    type="checkbox"
                    [checked]="screenshotConsent()"
                    (change)="screenshotConsent.set(!screenshotConsent())"
                  />
                </span>
                <span class="desc sr-muted" title="Picture of the current page">Picture of the current page</span>
              </label>
              <label class="toggle" [class.on]="harConsent()">
                <span class="row">
                  <sr-icon name="network" [size]="16" />
                  <strong>HAR Logs</strong>
                  <input
                    type="checkbox"
                    [checked]="harConsent()"
                    (change)="harConsent.set(!harConsent())"
                  />
                </span>
                <span class="desc sr-muted" title="Recent network activity and failed requests">Recent network activity and failed requests</span>
              </label>
              <label class="toggle" [class.on]="videoConsent()">
                <span class="row">
                  <sr-icon name="camera" [size]="16" />
                  <strong>Screen recording (video)</strong>
                  <input
                    type="checkbox"
                    [checked]="videoConsent()"
                    (change)="videoConsent.set(!videoConsent())"
                  />
                </span>
                <span class="desc sr-muted" title="Record up to 60 s while you reproduce it">Record up to 60 s while you reproduce it</span>
              </label>
              <label class="toggle" [class.on]="actionsConsent()">
                <span class="row">
                  <sr-icon name="file" [size]="16" />
                  <strong>Recent actions</strong>
                  <input
                    type="checkbox"
                    [checked]="actionsConsent()"
                    (change)="actionsConsent.set(!actionsConsent())"
                  />
                </span>
                <span class="desc sr-muted" title="Your last clicks and page changes (no typed text)">Your last clicks and page changes (no typed text)</span>
              </label>
            </div>

            <div class="upload">
              <div class="up-row">
                <label class="btn up-btn">
                  Upload image
                  <input
                    #fileInput
                    class="file-input"
                    type="file"
                    accept="image/*"
                    aria-label="Upload image"
                    (change)="onFile($event)"
                  />
                </label>
                <span class="sr-muted">PNG/JPG, max 5 MB</span>
                @if (uploaded(); as u) {
                  <span class="up-name" [title]="u.fileName">{{ u.fileName }} ({{ sizeLabel(u.sizeBytes) }})</span>
                  <button type="button" class="btn" (click)="removeUpload(fileInput)">Remove</button>
                }
              </div>
              @if (uploadError()) {
                <p class="error" role="alert">{{ uploadError() }}</p>
              }
            </div>
            <section class="privacy" aria-labelledby="privacy-title">
              <h3 id="privacy-title"><sr-icon name="shield" /> Privacy</h3>
              <ul>
                <li>
                  <strong>What is collected:</strong> only the items you select above. Recent actions
                  (clicks, page changes and error messages, never what you type) may be collected with them.
                </li>
                <li>
                  <strong>Who sees it:</strong> you can review and remove attachments before
                  anything is submitted. Only the support team sees what you submit.
                </li>
                <li>
                  <strong>How it is captured:</strong> a screenshot or video is captured
                  only if you allow it in your browser prompt (Chrome or Edge). The network log
                  (HAR) is built from requests made by this page, with tokens and emails masked.
                </li>
              </ul>
            </section>

            @if (errorText()) {
              <p class="error" role="alert">{{ errorText() }}</p>
            }

            @if (anyToggle()) {
              <div class="what">
                <button
                  type="button"
                  class="link"
                  aria-controls="what-shared"
                  [attr.aria-expanded]="showPreview()"
                  (click)="showPreview.set(!showPreview())"
                >
                  What will be shared
                </button>
                @if (showPreview()) {
                  <div id="what-shared">
                    @if (sharePreview(); as p) {
                      <app-share-preview [preview]="p" />
                    }
                  </div>
                }
              </div>
            }

            <footer class="actions">
              <button type="button" class="btn" (click)="onSkip()">Skip</button>
              <button
                type="button"
                class="btn primary"
                [disabled]="!canContinue()"
                (click)="onShareAndCapture()"
              >
                Share and continue
              </button>
            </footer>
          }          @case ('capturing') {
            <header class="head">
              <h2 id="consent-title">Capturing diagnostics</h2>
            </header>
            <p id="consent-desc" class="intro">
              If you chose Screenshot or Screen recording, your browser may ask which tab to share.
              For a recording, use Stop in the floating bar when you are done.
            </p>
            <div
              class="bar"
              role="progressbar"
              aria-label="Capture progress"
              aria-valuemin="0"
              aria-valuemax="100"
              [attr.aria-valuenow]="progress()"
            >
              <div class="fill" [style.width.%]="progress()"></div>
            </div>
            <p class="stage" aria-live="polite">{{ statusText() }}</p>
            <footer class="actions">
              <button #firstFocus type="button" class="btn" (click)="onCancel()">Cancel</button>
            </footer>
          }
          @case ('done') {
            <header class="head">
              <h2 id="consent-title">
                <sr-icon name="checkCircle" [size]="22" class="ok" /> Diagnostics attached
              </h2>
            </header>
            <p id="consent-desc" class="intro">
              These attachments will be added to your report.
            </p>
            <ul class="chips" aria-label="Attached diagnostics">
              @for (a of attachments(); track a.id) {
                <li class="chip">
                  <sr-icon [name]="a.kind === 'har' ? 'network' : a.kind === 'actions' ? 'file' : 'camera'" />
                  <span>{{ a.fileName }}</span>
                  <span class="sim">{{ chipLabel(a) }}</span>
                  <button type="button" class="btn" [attr.aria-label]="'Download ' + a.fileName" (click)="download(a)">
                    <sr-icon name="download" [size]="12" /> Download
                  </button>
                </li>
              }
            </ul>
            @for (n of notes(); track n) {
              <p class="note" role="status">{{ n }}</p>
            }
            @if (screenshotFallback()) {
              <p class="note" role="status">
                Screenshot not captured (unsupported browser, cancelled or failed). You can retry or upload an image.
              </p>
            }
            <footer class="actions">
              <button #firstFocus type="button" class="btn primary" (click)="onContinueToDescribe()">
                Continue
              </button>
            </footer>
          }
        }
      </div>
    </div>
  `,
  styles: `
    .step {
      display: block;
    }
    .dialog {
      width: 100%;
      color: var(--sr-text);
    }
    .head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--sr-space-3);
    }
    h2 {
      display: flex;
      align-items: center;
      gap: var(--sr-space-2);
      margin: 0;
      font-size: 15px;
    }
    h3 {
      display: flex;
      align-items: center;
      gap: var(--sr-space-2);
      margin: 0 0 var(--sr-space-2);
      font-size: 13px;
    }
    .ok {
      color: var(--sr-success);
    }
    .intro {
      margin: var(--sr-space-1) 0 var(--sr-space-2);
      color: var(--sr-text-secondary);
    }
    .icon-btn {
      display: grid;
      place-items: center;
      padding: 6px;
      border: 0;
      border-radius: var(--sr-radius-control);
      background: transparent;
      color: var(--sr-text-secondary);
      cursor: pointer;
    }
    .icon-btn:hover {
      background: var(--sr-bg);
    }
    .cards {
      display: grid;
      grid-template-columns: 1fr;
      gap: 6px;
    }
    .toggle {
      display: flex;
      flex-direction: column;
      gap: 2px;
      padding: 8px 10px;
      border: 1px solid var(--sr-border);
      border-radius: var(--sr-radius-card);
      cursor: pointer;
      transition:
        border-color var(--sr-transition),
        background-color var(--sr-transition);
    }
    .toggle:hover {
      border-color: var(--sr-primary);
    }
    .toggle.on {
      border-color: var(--sr-primary);
      background: #f3f1fd;
    }
    .toggle:focus-within {
      outline: 2px solid var(--sr-primary);
      outline-offset: 2px;
    }
    .row {
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .row strong {
      flex: 1;
      font-size: 13px;
    }
    .row input {
      width: 16px;
      height: 16px;
      margin: 0;
      accent-color: var(--sr-primary);
    }
    .desc {
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
      font-size: 12px;
    }
    .upload {
      margin-top: 6px;
      padding: 6px 10px;
      border: 1px dashed var(--sr-border);
      border-radius: var(--sr-radius-card);
      font-size: 12px;
    }
    .up-row {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 8px;
    }
    .up-btn {
      position: relative;
      padding: 4px 10px;
      font-size: 12px;
    }
    .up-btn:focus-within {
      outline: 2px solid var(--sr-primary);
      outline-offset: 2px;
    }
    .file-input {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      opacity: 0;
      cursor: pointer;
    }
    .up-name {
      min-width: 0;
      max-width: 160px;
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
    }    .what {
      margin-top: var(--sr-space-2);
    }
    .link {
      border: 0;
      background: transparent;
      padding: 0;
      color: var(--sr-primary);
      font: inherit;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
    }
    .link:hover {
      text-decoration: underline;
    }
    .privacy {
      margin-top: var(--sr-space-2);
      padding: var(--sr-space-2) var(--sr-space-3);
      border: 1px solid var(--sr-border);
      border-radius: var(--sr-radius-control);
      background: var(--sr-bg);
      font-size: 13px;
    }
    .privacy ul {
      margin: 0;
      padding-left: 18px;
      color: var(--sr-text-secondary);
    }
    .privacy li + li {
      margin-top: var(--sr-space-1);
    }
    .error {
      margin: var(--sr-space-3) 0 0;
      color: var(--sr-danger);
      font-size: 13px;
    }
    .actions {
      display: flex;
      justify-content: flex-end;
      gap: var(--sr-space-3);
      margin-top: var(--sr-space-4);
    }
    .btn {
      padding: 6px 14px;
      font-size: 13px;
      border: 1px solid var(--sr-border);
      border-radius: var(--sr-radius-control);
      background: var(--sr-surface);
      color: var(--sr-text);
      font-weight: 600;
      cursor: pointer;
      transition:
        background-color var(--sr-transition),
        opacity var(--sr-transition);
    }
    .btn:hover:not(:disabled) {
      background: var(--sr-bg);
    }
    .btn.primary {
      border-color: var(--sr-primary);
      background: var(--sr-primary);
      color: #fff;
    }
    .btn.primary:hover:not(:disabled) {
      background: var(--sr-primary-dark);
    }
    .btn:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }
    .bar {
      height: 10px;
      overflow: hidden;
      border-radius: 999px;
      background: var(--sr-border);
    }
    .fill {
      height: 100%;
      background: var(--sr-primary);
      transition: width var(--sr-transition);
    }
    .stage {
      margin: var(--sr-space-3) 0 0;
      color: var(--sr-text-secondary);
      font-size: 13px;
    }
    .chips {
      display: flex;
      flex-direction: column;
      gap: var(--sr-space-2);
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .chip {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--sr-space-2);
      padding: var(--sr-space-2) var(--sr-space-3);
      border: 1px solid var(--sr-border);
      border-radius: var(--sr-radius-control);
      background: var(--sr-bg);
      font-size: 13px;
    }
    .note {
      margin: var(--sr-space-3) 0 0;
      color: var(--sr-text-secondary);
      font-size: 12px;
    }
    .sim {
      margin-left: auto;
      color: var(--sr-warning);
      font-size: 11px;
      font-weight: 600;
    }
  `,
})
export class ConsentStepComponent implements OnDestroy {
  private readonly report = inject(MockReportService);
  private readonly settings = inject(DemoSettingsService);
  private readonly contextCapture = inject(ContextCaptureService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly panel = inject(SnapReportPanelService);
  private readonly ai = inject(AiAssistantService);
  private readonly store = inject(ReportDraftStore);
  private readonly attachmentStore = inject(AttachmentStoreService);

  protected download(a: DiagnosticAttachment): void {
    void downloadAttachment(a, this.attachmentStore);
  }

  private readonly dialog = viewChild<ElementRef<HTMLElement>>('dialog');

  readonly screenshotConsent = signal(false);
  readonly harConsent = signal(false);
  readonly videoConsent = signal(false);
  readonly actionsConsent = signal(true);
  readonly notes = signal<string[]>([]);
  readonly progress = signal(0);
  readonly statusText = signal('');
  readonly errorText = signal<string | null>(null);
  readonly attachments = signal<DiagnosticAttachment[]>([]);
  readonly screenshotFallback = computed(() => {
    const shots = this.attachments().filter((a) => a.kind === 'screenshot');
    return shots.length > 0 && shots.every((a) => !a.live);
  });
  readonly uploaded = signal<DiagnosticAttachment | null>(null);
  readonly uploadError = signal<string | null>(null);
  protected readonly anyToggle = computed(
    () => this.screenshotConsent() || this.harConsent() || this.videoConsent() || this.actionsConsent(),
  );
  readonly showPreview = signal(false);
  readonly sharePreview = computed<SharePreview | null>(() =>
    this.anyToggle()
      ? this.contextCapture.buildSharePreview({
          screenshot: this.screenshotConsent(),
          har: this.harConsent(),
          video: this.videoConsent(),
          actions: this.actionsConsent(),
        })
      : null,
  );
  readonly canContinue = computed(() => this.anyToggle() || this.uploaded() !== null);

  protected sizeLabel(bytes: number): string {
    return bytes >= 1024 * 1024
      ? `${(bytes / (1024 * 1024)).toFixed(1)} MB`
      : `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }

  onFile(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    this.uploadError.set(null);
    if (!file) return;
    if (!/^image\/(png|jpe?g)$/i.test(file.type)) {
      this.uploadError.set('Only PNG or JPG images can be uploaded.');
      input.value = '';
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      this.uploadError.set('The image is larger than 5 MB.');
      input.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      this.uploaded.set({
        id: `att-upload-${Date.now()}`,
        kind: 'screenshot',
        fileName: file.name,
        sizeBytes: file.size,
        capturedAt: new Date().toISOString(),
        mimeType: file.type,
        previewUrl: String(reader.result),
        meta: { uploaded: true },
        simulated: false,
        live: true,
      });
    };
    reader.onerror = () => this.uploadError.set('The image could not be read.');
    reader.readAsDataURL(file);
  }

  removeUpload(input: HTMLInputElement): void {
    this.uploaded.set(null);
    input.value = '';
  }

  protected chipLabel(a: DiagnosticAttachment): string {
    if (a.kind === 'video') {
      return 'Screen recording (captured with your permission)';
    }
    if (a.kind === 'actions') {
      return 'Recent actions (no typed text)';
    }
    if (a.kind === 'har') {
      return a.simulated ? 'Network log (HAR)' : 'Network log (HAR) captured from this page';
    }
    return a.live ? 'Live screenshot (captured with your permission)' : 'Screenshot';
  }

  private captureSub: Subscription | null = null;
  private navSub: Subscription | null = null;
  private readonly unregister: () => void;

  constructor() {
    this.unregister = this.panel.registerCancel(() => this.cancelTimers());
    this.focusFirstSoon();
  }

  ngOnDestroy(): void {
    this.unregister();
    this.cancelTimers();
    this.panel.setCapturePercent(null);
  }

  /** Continues without diagnostics. */
  onSkip(): void {
    if (this.panel.consentPhase() !== 'consent') {
      return;
    }
    this.cancelTimers();
    this.ai.completeDiagnostics([], [], this.actionsConsent());
  }

  /** Starts capture synchronously in the click handler so getDisplayMedia keeps the user gesture. */
  onShareAndCapture(): void {
    if (!this.canContinue() || this.panel.consentPhase() !== 'consent') {
      return;
    }
    const upOnly = this.uploaded();
    if (!this.anyToggle() && upOnly) {
      // Upload only: nothing to redact or capture.
      this.store.setConsentAndAttachments({ screenshot: true, har: false }, [upOnly]);
      this.attachments.set([upOnly]);
      this.panel.setConsentPhase('done');
      this.onContinueToDescribe();
      return;
    }    this.errorText.set(null);
    this.progress.set(0);
    this.statusText.set('Starting capture...');
    this.panel.setConsentPhase('capturing');
    this.panel.setCapturePercent(0);
    this.focusFirstSoon();

    this.captureSub = this.report
      .captureDiagnostics({
        screenshot: this.screenshotConsent(),
        har: this.harConsent(),
        video: this.videoConsent(),
        actions: this.actionsConsent(),
      })
      .subscribe({
        next: (p) => {
          this.progress.set(p.percent);
          this.statusText.set(p.label);
          if (p.bundle) {
            const up = this.uploaded();
            const all = up ? [...p.bundle, up] : p.bundle;
            if (up) {
              this.store.setConsentAndAttachments(
                {
                  screenshot: true,
                  har: this.harConsent(),
                  ...(this.videoConsent() ? { video: true } : {}),
                  ...(this.actionsConsent() ? { actions: true } : {}),
                },
                all,
              );
            }
            this.attachments.set(all);
            this.notes.set(p.notes ?? []);
            this.panel.setCapturePercent(null);
            this.panel.setConsentPhase('done');
            this.focusFirstSoon();
            this.navSub = timer(this.settings.delay(CONSENT_AUTO_NAVIGATE_MS)).subscribe(() =>
              this.onContinueToDescribe(),
            );
          } else {
            this.panel.setCapturePercent(p.percent);
          }
        },
        error: () => {
          this.panel.setCapturePercent(null);
          this.errorText.set('Capture could not start. Please select at least one option.');
          this.panel.setConsentPhase('consent');
          this.focusFirstSoon();
        },
      });
  }

  onCancel(): void {
    this.cancelTimers();
    this.panel.setCapturePercent(null);
    this.panel.setConsentPhase('consent');
  }

  onContinueToDescribe(): void {
    this.navSub?.unsubscribe();
    this.navSub = null;
    if (this.panel.consentPhase() !== 'done') {
      return;
    }
    const notes = [...this.notes()];
    if (this.screenshotFallback()) {
      notes.push('Screenshot not captured. You can retry or upload an image.');
    }
    this.panel.setConsentPhase('consent');
    this.ai.completeDiagnostics(this.attachments(), notes, this.actionsConsent());
  }

  private cancelTimers(): void {
    this.captureSub?.unsubscribe();
    this.captureSub = null;
    this.navSub?.unsubscribe();
    this.navSub = null;
  }

  private focusFirstSoon(): void {
    const sub = timer(0).subscribe(() => {
      const root = this.dialog()?.nativeElement ?? this.host.nativeElement;
      if (this.panel.state() === 'open') {
        root.querySelector<HTMLElement>(FOCUSABLE)?.focus();
      }
    });
    this.destroyRef.onDestroy(() => sub.unsubscribe());
  }
}

