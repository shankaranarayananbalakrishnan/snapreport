import { DestroyRef, Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import {
  ConsentPhase,
  FlowStep,
  PanelState,
  PanelTab,
  PillStatus,
  ReportsView,
  StepGate,
} from '../models/panel.model';
import { AiAssistantService } from './ai-assistant.service';
import { ScreenRecorderService } from './screen-recorder.service';
import { ReportDraftStore } from './report-draft.store';
import { ToastService } from './toast.service';

const COMPACT_QUERY = '(max-width: 719.98px)';
const LIST_VIEW: ReportsView = { step: 'list' };

/**
 * State of the in-product overlay panel. Holds steps, history, minimise and close state.
 * Injects neither Router nor Location: the panel never touches the URL.
 */
@Injectable({ providedIn: 'root' })
export class SnapReportPanelService {
  private readonly draftStore = inject(ReportDraftStore);
  private readonly toast = inject(ToastService);
  private readonly assistant = inject(AiAssistantService);

  private readonly _state = signal<PanelState>('closed');
  private readonly _tab = signal<PanelTab>('report');
  private readonly _flowStep = signal<FlowStep>('chat');
  private readonly _consentPhase = signal<ConsentPhase>('consent');
  private readonly _reportsView = signal<ReportsView>(LIST_VIEW);
  private readonly _reportsHistory = signal<ReportsView[]>([]);
  private readonly _confirmingClose = signal(false);
  private readonly _isCompact = signal(false);
  private readonly _dirty = signal<ReadonlySet<string>>(new Set());
  private readonly _capturePercent = signal<number | null>(null);
  private readonly _attention = signal(false);
  private readonly cancelers = new Set<() => void>();
  private _trigger: HTMLElement | null = null;

  readonly state = this._state.asReadonly();
  readonly tab = this._tab.asReadonly();
  readonly flowStep = this._flowStep.asReadonly();
  readonly consentPhase = this._consentPhase.asReadonly();
  readonly reportsView = this._reportsView.asReadonly();
  readonly reportsHistory = this._reportsHistory.asReadonly();
  readonly confirmingClose = this._confirmingClose.asReadonly();
  readonly isCompact = this._isCompact.asReadonly();

  /** Back is possible for the active tab. */
  readonly canGoBack = computed(() =>
    this._tab() === 'report' ? false : this._reportsHistory().length > 0,
  );

  readonly hasDraftInProgress = computed(() => {
    const d = this.draftStore.draft();
    return (
      this.assistant.draft() !== null ||
      d.attachments.length > 0 ||
      (this.assistant.diagnosticsOpen() && this._consentPhase() !== 'consent') ||
      this._capturePercent() !== null ||
      this._dirty().size > 0
    );
  });
  readonly pill = computed<PillStatus>(() => {
    const busy =
      this._capturePercent() !== null || this.assistant.typing();
    return { label: this.pillLabel(), busy, attention: this._attention() };
  });

  /** Element that opened the panel, for focus return. */
  get trigger(): HTMLElement | null {
    return this._trigger;
  }

  constructor() {
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      const mql = window.matchMedia(COMPACT_QUERY);
      this._isCompact.set(mql.matches);
      const onChange = (e: MediaQueryListEvent) => this._isCompact.set(e.matches);
      mql.addEventListener('change', onChange);
      inject(DestroyRef).onDestroy(() => mql.removeEventListener('change', onChange));
    }
    const recorder = inject(ScreenRecorderService);
    recorder.onRecordingStarted = () => this.minimise();
    recorder.onRecordingEnded = () => {
      if (this._state() === 'minimised') this.restore();
    };
    // Flag attention when the assistant finishes replying while the panel is minimised.
    let wasTyping = false;
    effect(() => {
      const typing = this.assistant.typing();
      untracked(() => {
        if (wasTyping && !typing && this._state() === 'minimised') {
          this._attention.set(true);
        }
        wasTyping = typing;
      });
    });
  }

  // ---- lifecycle ----

  open(opts: { step?: FlowStep; trigger?: HTMLElement } = {}): void {
    if (opts.trigger) {
      this._trigger = opts.trigger;
    }
    if (this._state() === 'minimised') {
      this.restore();
      return;
    }
    if (this._state() === 'open') {
      return;
    }
    this.resetFlow();
    this._state.set('open');
    this.assistant.start(true);
  }

  openAt(step: FlowStep): void {
    if (this._state() === 'minimised') {
      this.restore();
    } else if (this._state() === 'closed') {
      this.resetFlow();
      this._state.set('open');
      this.assistant.start();
    }
    this.goTo(step);
  }

  minimise(): void {
    if (this._state() !== 'open') {
      return;
    }
    this._confirmingClose.set(false);
    this._state.set('minimised');
  }

  restore(): void {
    if (this._state() !== 'minimised') {
      return;
    }
    this._attention.set(false);
    this._state.set('open');
  }

  /** Closes at once when no draft is in progress, otherwise asks for confirmation. */
  requestClose(): void {
    if (this._state() !== 'open') {
      return;
    }
    if (this.hasDraftInProgress()) {
      this._confirmingClose.set(true);
      return;
    }
    this.close();
  }

  confirmClose(): void {
    this.close();
  }

  cancelClose(): void {
    this._confirmingClose.set(false);
  }

  forceClose(): void {
    this.close();
  }

  // ---- navigation ----

  goTo(step: FlowStep): StepGate {
    const gate = this.canEnter(step);
    const target = gate.ok ? step : (gate.redirectTo ?? step);
    if (!gate.ok && gate.notice) {
      this.toast.show(gate.notice);
    }
    this._tab.set('report');
    this._flowStep.set(target);
    return gate;
  }

  back(): void {
    if (this._tab() === 'report') {
      return;
    }
    const history = this._reportsHistory();
    if (history.length === 0) {
      return;
    }
    this._reportsView.set(history[history.length - 1]);
    this._reportsHistory.set(history.slice(0, -1));
  }

  switchTab(tab: PanelTab): void {
    this._tab.set(tab);
  }

  showReport(ticketId: string): void {
    this._tab.set('reports');
    const current = this._reportsView();
    if (current.step === 'details' && current.ticketId === ticketId) {
      return;
    }
    this._reportsHistory.update((h) => [...h, current]);
    this._reportsView.set({ step: 'details', ticketId });
  }

  /** Sends a status question to the assistant inline in My reports. */
  askAssistant(text: string): void {
    this.assistant.askStatus(text);
  }

  canEnter(_step: FlowStep): StepGate {
    return { ok: true };
  }

  registerDirty(source: string, dirty: boolean): void {
    const next = new Set(this._dirty());
    if (dirty) {
      next.add(source);
    } else {
      next.delete(source);
    }
    if (next.size !== this._dirty().size) {
      this._dirty.set(next);
    }
  }

  // ---- hooks for step components ----

  setConsentPhase(phase: ConsentPhase): void {
    this._consentPhase.set(phase);
  }

  /** Capture progress for the pill. `null` means no capture is running. */
  setCapturePercent(percent: number | null): void {
    const wasActive = this._capturePercent() !== null;
    this._capturePercent.set(percent);
    if (wasActive && percent === null && this._state() === 'minimised') {
      this._attention.set(true);
    }
  }

  /**
   * Registers a cancel function for a pending timer or subscription. Work keeps
   * running while minimised and is cancelled on close. Returns an unregister function.
   */
  registerCancel(cancel: () => void): () => void {
    this.cancelers.add(cancel);
    return () => this.cancelers.delete(cancel);
  }

  // ---- internals ----

  private close(): void {
    this.cancelers.forEach((cancel) => cancel());
    this.cancelers.clear();
    this.draftStore.reset();
    this.assistant.reset();
    this.resetFlow();
    this._state.set('closed');
  }

  private resetFlow(): void {
    this._confirmingClose.set(false);
    this._tab.set('report');
    this._flowStep.set('chat');
    this._consentPhase.set('consent');
    this._reportsView.set(LIST_VIEW);
    this._reportsHistory.set([]);
    this._dirty.set(new Set());
    this._capturePercent.set(null);
    this._attention.set(false);
  }

  private pillLabel(): string {
    if (this._tab() === 'reports') {
      return 'My reports';
    }
    const pct = this._capturePercent();
    if (pct !== null) {
      return `Capturing... ${Math.round(pct)}%`;
    }
    if (this.assistant.typing()) {
      return 'Assistant is typing...';
    }
    return this.assistant.draft() ? 'Ticket draft' : 'Assistant';
  }
}
