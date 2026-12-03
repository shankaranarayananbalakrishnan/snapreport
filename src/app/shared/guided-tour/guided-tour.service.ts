import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { LegalHoldService } from '../../services/legal-hold.service';
import { ToastService } from '../../services/toast.service';
import { LEGAL_HOLD_TOUR } from './legal-hold-tour';
import { TourStep } from './tour-step';

/** State of the guided tour. The overlay component renders it; triggers call `start()`. */
@Injectable({ providedIn: 'root' })
export class GuidedTourService {
  private readonly router = inject(Router);
  private readonly holds = inject(LegalHoldService);
  private readonly toast = inject(ToastService);

  readonly steps: readonly TourStep[] = LEGAL_HOLD_TOUR;
  readonly active = signal(false);
  readonly index = signal(0);
  readonly step = computed(() => this.steps[this.index()]);

  start(): void {
    this.setActive(false);
    this.cleanup();
    this.index.set(0);
    this.setActive(true);
  }

  next(): void {
    if (!this.active()) return;
    if (this.index() >= this.steps.length - 1) {
      this.finish();
    } else {
      this.index.update((i) => i + 1);
    }
  }

  back(): void {
    if (this.active() && this.index() > 0) this.index.update((i) => i - 1);
  }

  /** Closes the tour and any tour-related modals, and resets the flow. */
  skip(): void {
    this.setActive(false);
    this.cleanup();
    this.index.set(0);
  }

  /** Resets the flow to the listing and starts over. */
  restart(): void {
    this.setActive(false);
    this.cleanup();
    this.index.set(0);
    this.setActive(true);
  }

  private finish(): void {
    this.setActive(false);
    this.index.set(0);
    this.toast.show("You've issued your first legal hold", { kind: 'success' });
    void this.router.navigateByUrl('/dashboard');
  }

  private setActive(on: boolean): void {
    this.active.set(on);
    document.body.classList.toggle('sr-touring', on);
  }

  /** Closes open dialogs, drops the draft context and returns to the listing. */
  private cleanup(): void {
    document.querySelectorAll<HTMLElement>('sr-modal [role="dialog"]').forEach((d) =>
      d.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })),
    );
    this.holds.context.set(null);
    if (!/^\/dashboard(?:[/?#]|$)/.test(this.router.url)) void this.router.navigateByUrl('/dashboard');
  }
}
