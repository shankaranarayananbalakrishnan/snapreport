import { AfterViewInit, ChangeDetectionStrategy, Component, ElementRef, OnDestroy, input, output, viewChild } from '@angular/core';

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
let nextId = 1;

/** Modal dialog with a focus trap. Escape and the backdrop emit `dismissed`. Content and footer are projected. */
@Component({
  selector: 'sr-modal',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="backdrop" (mousedown)="onBackdrop($event)">
      <div
        #box
        class="box"
        [class.wide]="wide()"
        role="dialog"
        aria-modal="true"
        [attr.aria-labelledby]="titleId"
        (keydown)="onKey($event)"
      >
        <header>
          <h2 [id]="titleId">{{ title() }}</h2>
          <button type="button" class="x" aria-label="Close dialog" (click)="dismissed.emit()">×</button>
        </header>
        <div class="body"><ng-content /></div>
        <footer><ng-content select="[modal-footer]" /></footer>
      </div>
    </div>
  `,
  styles: `
    .backdrop { position: fixed; inset: 0; z-index: 10050; display: grid; place-items: center; background: rgb(15 23 42 / 50%); }
    :host-context(body.sr-touring) .backdrop { z-index: 9000; }
    .box { display: flex; flex-direction: column; width: min(520px, 94vw); max-height: 90vh; background: #fff; color: #2b3445; border-radius: 6px; box-shadow: 0 16px 48px rgb(15 23 42 / 40%); font-size: 12px; }
    .box.wide { width: min(1180px, 96vw); height: 86vh; }
    header { display: flex; align-items: center; justify-content: space-between; padding: 12px 16px; border-bottom: 1px solid #e3e6ec; }
    h2 { margin: 0; font-size: 15px; font-weight: 600; }
    .x { border: 0; background: transparent; font-size: 20px; line-height: 1; color: #5d6678; cursor: pointer; }
    .body { flex: 1; min-height: 0; overflow: auto; padding: 14px 16px; }
    footer { display: flex; justify-content: flex-end; gap: 8px; padding: 10px 16px; border-top: 1px solid #e3e6ec; }
    footer:empty { display: none; }
  `,
})
export class ModalComponent implements AfterViewInit, OnDestroy {
  readonly title = input.required<string>();
  readonly wide = input(false);
  readonly dismissed = output<void>();
  protected readonly titleId = `sr-modal-title-${nextId++}`;
  private readonly box = viewChild.required<ElementRef<HTMLElement>>('box');
  private previous: HTMLElement | null = null;

  ngAfterViewInit(): void {
    this.previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const el = this.box().nativeElement;
    (el.querySelector<HTMLElement>('.body input, .body select, .body textarea, .body button') ?? el.querySelector<HTMLElement>(FOCUSABLE) ?? el).focus();
  }

  ngOnDestroy(): void {
    if (this.previous?.isConnected) this.previous.focus();
  }

  protected onBackdrop(e: MouseEvent): void {
    if (e.target === e.currentTarget) this.dismissed.emit();
  }

  protected onKey(e: KeyboardEvent): void {
    if (e.key === 'Escape') {
      e.stopPropagation();
      e.preventDefault();
      this.dismissed.emit();
      return;
    }
    if (e.key !== 'Tab') return;
    const items = Array.from(this.box().nativeElement.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.offsetParent !== null || el === document.activeElement);
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;
    if (e.shiftKey && (active === first || !this.box().nativeElement.contains(active))) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && (active === last || !this.box().nativeElement.contains(active))) {
      e.preventDefault();
      first.focus();
    }
  }
}
