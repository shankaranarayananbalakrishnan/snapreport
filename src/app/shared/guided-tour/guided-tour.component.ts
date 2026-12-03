import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { DemoSettingsService } from '../../services/demo-settings.service';
import { GuidedTourService } from './guided-tour.service';
import { TourPlacement } from './tour-step';

export interface TourRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

export const TOUR_TOOLTIP_WIDTH = 320;
const PAD = 6;
const GAP = 12;
const MARGIN = 8;
const DEFAULT_TOOLTIP_HEIGHT = 190;
const POPUP_SELECTOR = '[role="listbox"], [role="menu"]';

/** Fixed overlay: four dim layers around a cutout, a highlight ring and a tooltip. Mounted once at the app root. */
@Component({
  selector: 'sr-guided-tour',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (tour.active()) {
      <div class="tour" data-testid="tour-overlay">
        @for (d of dims(); track $index) {
          <div class="dim" data-testid="tour-dim" [style.top.px]="d.top" [style.left.px]="d.left" [style.width.px]="d.width" [style.height.px]="d.height" (click)="$event.stopPropagation()"></div>
        }
        @if (rect(); as r) {
          <div class="highlight" data-testid="tour-highlight" [style.top.px]="r.top" [style.left.px]="r.left" [style.width.px]="r.width" [style.height.px]="r.height"></div>
        }
        <div
          #tip
          class="tip"
          [class]="'tip ' + side()"
          role="dialog"
          aria-label="Guided tour"
          data-testid="tour-tooltip"
          [style.top.px]="tipPos().top"
          [style.left.px]="tipPos().left"
          [style.--arrow-x.px]="tipPos().arrow"
        >
          @if (rect()) {
            <h2>{{ tour.step().title }}</h2>
            <p>{{ tour.step().content }}</p>
          } @else {
            <h2><span class="spinner" aria-hidden="true"></span> Waiting…</h2>
            <p data-testid="tour-waiting">Waiting for the next screen to appear.
              <button type="button" class="link" (click)="tour.next()">Skip step</button>
            </p>
          }
          <div class="meta">Step {{ tour.index() + 1 }} of {{ tour.steps.length }}</div>
          <div class="actions">
            <button type="button" class="link" (click)="tour.skip()">Skip tour</button>
            <button type="button" class="link" (click)="tour.restart()">Restart</button>
            <span class="grow"></span>
            <button type="button" class="btn" [disabled]="tour.index() === 0" (click)="tour.back()">Back</button>
            @if (!tour.step().isClickStep) {
              <button type="button" class="btn primary" (click)="tour.next()">Next</button>
            }
          </div>
        </div>
      </div>
    }
  `,
  styles: `
    .tour { position: fixed; inset: 0; z-index: 9999; pointer-events: none; font-size: 13px; }
    .dim { position: fixed; z-index: 9999; background: rgba(0, 0, 0, 0.6); pointer-events: auto; }
    .highlight { position: fixed; z-index: 10000; border: 2px solid #7c3aed; border-radius: 6px; pointer-events: none; animation: pulse 1.8s ease-in-out infinite; }
    @keyframes pulse { 0%, 100% { box-shadow: 0 0 0 0 rgba(124, 58, 237, 0.55); } 50% { box-shadow: 0 0 0 7px rgba(124, 58, 237, 0.15); } }
    @media (prefers-reduced-motion: reduce) { .highlight { animation: none; box-shadow: 0 0 0 3px rgba(124, 58, 237, 0.3); } }
    .tip { position: fixed; z-index: 10001; width: 320px; box-sizing: border-box; padding: 14px 16px; background: #fff; color: #2b3445; border-radius: 8px; box-shadow: 0 10px 32px rgba(15, 23, 42, 0.4); pointer-events: auto; }
    .tip::before { content: ''; position: absolute; width: 12px; height: 12px; background: #fff; transform: rotate(45deg); }
    .tip.bottom::before { top: -6px; left: calc(var(--arrow-x, 24px) - 6px); }
    .tip.top::before { bottom: -6px; left: calc(var(--arrow-x, 24px) - 6px); }
    .tip.right::before { left: -6px; top: calc(var(--arrow-x, 24px) - 6px); }
    .tip.left::before { right: -6px; top: calc(var(--arrow-x, 24px) - 6px); }
    .tip.center::before { display: none; }
    h2 { margin: 0 0 6px; font-size: 15px; }
    p { margin: 0 0 10px; line-height: 1.45; }
    .meta { margin-bottom: 10px; font-size: 12px; color: #5d6678; }
    .actions { display: flex; align-items: center; gap: 8px; }
    .grow { flex: 1; }
    .link { border: 0; background: none; padding: 0; color: #7c3aed; font: inherit; cursor: pointer; text-decoration: underline; }
    .btn { padding: 5px 12px; border: 1px solid #c9ced8; border-radius: 4px; background: #fff; font: inherit; cursor: pointer; }
    .btn.primary { background: #7c3aed; border-color: #7c3aed; color: #fff; }
    .btn:disabled { opacity: 0.5; cursor: default; }
    .btn:focus-visible, .link:focus-visible { outline: 2px solid #7c3aed; outline-offset: 2px; }
    .spinner { display: inline-block; width: 12px; height: 12px; border: 2px solid #d9ccf7; border-top-color: #7c3aed; border-radius: 50%; animation: spin 0.8s linear infinite; }
    @keyframes spin { to { transform: rotate(360deg); } }
    @media (prefers-reduced-motion: reduce) { .spinner { animation: none; } }
  `,
})
export class GuidedTourComponent {
  protected readonly tour = inject(GuidedTourService);
  private readonly settings = inject(DemoSettingsService);
  private readonly tipRef = viewChild<ElementRef<HTMLElement>>('tip');

  /** Padded highlight rect, or null while the target is not on screen. */
  readonly rect = signal<TourRect | null>(null);
  private readonly tipHeight = signal(DEFAULT_TOOLTIP_HEIGHT);
  private readonly viewport = signal({ w: window.innerWidth, h: window.innerHeight });
  private scrolledKey = '';

  protected readonly dims = computed<TourRect[]>(() => {
    const { w, h } = this.viewport();
    const r = this.rect();
    if (!r) return [{ top: 0, left: 0, width: w, height: h }];
    const bottom = r.top + r.height;
    return [
      { top: 0, left: 0, width: w, height: Math.max(0, r.top) },
      { top: bottom, left: 0, width: w, height: Math.max(0, h - bottom) },
      { top: r.top, left: 0, width: Math.max(0, r.left), height: r.height },
      { top: r.top, left: r.left + r.width, width: Math.max(0, w - r.left - r.width), height: r.height },
    ];
  });

  protected readonly side = computed<TourPlacement | 'center'>(() => this.layout().side);
  protected readonly tipPos = computed(() => this.layout());

  private readonly layout = computed(() => {
    const { w, h } = this.viewport();
    const th = this.tipHeight();
    const tw = TOUR_TOOLTIP_WIDTH;
    const r = this.rect();
    const clamp = (v: number, max: number) => Math.max(MARGIN, Math.min(v, max - MARGIN));
    if (!r) return { top: Math.max(MARGIN, (h - th) / 2), left: Math.max(MARGIN, (w - tw) / 2), arrow: 0, side: 'center' as const };
    const want = this.tour.step().placement;
    const space = { top: r.top, bottom: h - r.top - r.height, left: r.left, right: w - r.left - r.width };
    const need = { top: th + GAP, bottom: th + GAP, left: tw + GAP, right: tw + GAP };
    const opposite = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' } as const;
    let side: TourPlacement = want;
    if (space[want] < need[want]) {
      if (space[opposite[want]] >= need[opposite[want]]) side = opposite[want];
      else side = (['bottom', 'top', 'right', 'left'] as const).reduce((a, b) => (space[a] - need[a] >= space[b] - need[b] ? a : b));
    }
    let top: number;
    let left: number;
    let arrow: number;
    if (side === 'top' || side === 'bottom') {
      top = side === 'bottom' ? r.top + r.height + GAP : r.top - th - GAP;
      left = clamp(r.left + r.width / 2 - tw / 2, w - tw + MARGIN);
      arrow = Math.max(16, Math.min(tw - 16, r.left + r.width / 2 - left));
    } else {
      left = side === 'right' ? r.left + r.width + GAP : r.left - tw - GAP;
      top = clamp(r.top + r.height / 2 - th / 2, h - th + MARGIN);
      arrow = Math.max(16, Math.min(th - 16, r.top + r.height / 2 - top));
    }
    return { top: clamp(top, h - th + MARGIN), left: clamp(left, w - tw + MARGIN), arrow, side };
  });

  constructor() {
    const destroyRef = inject(DestroyRef);
    const onClick = (e: MouseEvent) => this.onDocClick(e);
    const onKey = (e: KeyboardEvent) => this.onKey(e);
    document.addEventListener('click', onClick, true);
    document.addEventListener('keydown', onKey, true);
    destroyRef.onDestroy(() => {
      document.removeEventListener('click', onClick, true);
      document.removeEventListener('keydown', onKey, true);
    });

    effect((onCleanup) => {
      if (!this.tour.active()) {
        untracked(() => this.rect.set(null));
        return;
      }
      const tick = () => this.update();
      const timer = setInterval(tick, this.settings.fastMode() ? 30 : 100);
      const mo = new MutationObserver(tick);
      mo.observe(document.body, { childList: true, subtree: true, attributes: true });
      window.addEventListener('resize', tick);
      window.addEventListener('scroll', tick, true);
      untracked(tick);
      onCleanup(() => {
        clearInterval(timer);
        mo.disconnect();
        window.removeEventListener('resize', tick);
        window.removeEventListener('scroll', tick, true);
      });
    });
  }

  private targetEl(): HTMLElement | null {
    if (!this.tour.active()) return null;
    return document.querySelector<HTMLElement>(`[data-tour="${this.tour.step().target}"]`);
  }

  /** Recomputes the highlight rect from the target, expanded to include open dropdowns inside it. */
  private update(): void {
    const el = this.targetEl();
    this.viewport.set(this.sameViewport());
    const tip = this.tipRef()?.nativeElement.offsetHeight;
    if (tip && tip !== this.tipHeight()) this.tipHeight.set(tip);
    if (!el) {
      if (this.rect()) this.rect.set(null);
      return;
    }
    const key = `${this.tour.index()}`;
    if (this.scrolledKey !== key) {
      this.scrolledKey = key;
      el.scrollIntoView?.({ block: 'center', behavior: 'auto' });
    }
    let { top, left } = el.getBoundingClientRect();
    const first = el.getBoundingClientRect();
    let right = first.right;
    let bottom = first.bottom;
    el.querySelectorAll<HTMLElement>(POPUP_SELECTOR).forEach((p) => {
      const b = p.getBoundingClientRect();
      if (!b.width && !b.height) return;
      top = Math.min(top, b.top);
      left = Math.min(left, b.left);
      right = Math.max(right, b.right);
      bottom = Math.max(bottom, b.bottom);
    });
    const next: TourRect = { top: top - PAD, left: left - PAD, width: right - left + PAD * 2, height: bottom - top + PAD * 2 };
    const cur = this.rect();
    if (!cur || cur.top !== next.top || cur.left !== next.left || cur.width !== next.width || cur.height !== next.height) this.rect.set(next);
  }

  private sameViewport(): { w: number; h: number } {
    const cur = this.viewport();
    return cur.w === window.innerWidth && cur.h === window.innerHeight ? cur : { w: window.innerWidth, h: window.innerHeight };
  }

  private onDocClick(e: MouseEvent): void {
    if (!this.tour.active()) return;
    const step = this.tour.step();
    if (!step.isClickStep) return;
    const el = this.targetEl();
    if (!el || !(e.target instanceof Node) || !el.contains(e.target)) return;
    const at = this.tour.index();
    // Let the target's own click handler run first, then move on.
    setTimeout(() => {
      if (this.tour.active() && this.tour.index() === at) this.tour.next();
    }, 0);
  }

  private onKey(e: KeyboardEvent): void {
    if (!this.tour.active()) return;
    const t = e.target instanceof HTMLElement ? e.target : null;
    const typing = !!t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName);
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      this.tour.skip();
    } else if (e.key === 'ArrowRight' || (e.key === 'Enter' && !(t && (typing || t.tagName === 'BUTTON' || t.tagName === 'A')))) {
      if (!typing && !this.tour.step().isClickStep) {
        e.preventDefault();
        this.tour.next();
      }
    } else if (e.key === 'ArrowLeft' && !typing) {
      e.preventDefault();
      this.tour.back();
    }
  }
}
