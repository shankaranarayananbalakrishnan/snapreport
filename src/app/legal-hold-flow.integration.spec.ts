import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from './app';
import { routes } from './app.routes';
import { LEGAL_HOLDS_KEY, LegalHoldService } from './services/legal-hold.service';
import { MockReportService } from './services/mock-report.service';

async function settle(fixture: ComponentFixture<unknown>): Promise<void> {
  for (let i = 0; i < 4; i++) {
    fixture.detectChanges();
    await fixture.whenStable();
    await new Promise((r) => setTimeout(r, 0));
  }
  fixture.detectChanges();
}

describe('Create Legal Hold flow', () => {
  let fixture: ComponentFixture<App>;
  let root: HTMLElement;
  let router: Router;

  const q = <T extends HTMLElement>(sel: string) => root.querySelector<T>(sel);
  const tour = (name: string) => q<HTMLElement>(`[data-tour="${name}"]`);
  const text = (btnText: string) =>
    Array.from(root.querySelectorAll<HTMLElement>('button')).find((b) => b.textContent?.trim() === btnText);
  async function type(el: HTMLInputElement | HTMLTextAreaElement, value: string): Promise<void> {
    el.value = value;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    await settle(fixture);
  }
  async function click(el: HTMLElement | null | undefined): Promise<void> {
    if (!el) throw new Error('missing element');
    el.click();
    await settle(fixture);
  }
  async function openDetails(): Promise<void> {
    await click(tour('new-legal-hold'));
    const matter = q<HTMLInputElement>('#cl-matter')!;
    matter.dispatchEvent(new Event('focus'));
    await settle(fixture);
    q<HTMLElement>('#cl-matter-list li[role="option"]')!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    await settle(fixture);
    await click(tour('create-next'));
  }
  async function addCustodians(): Promise<void> {
    await click(tour('add-custodians'));
    const boxes = root.querySelectorAll<HTMLInputElement>('[data-tour="custodian-selection"] tbody input[type="checkbox"]:not([role="switch"])');
    boxes[0].click();
    boxes[1].click();
    await settle(fixture);
    await click(tour('confirm-custodians'));
  }

  beforeEach(async () => {
    localStorage.clear();
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({ imports: [App], providers: [provideRouter(routes)] }).compileComponents();
    router = TestBed.inject(Router);
    fixture = TestBed.createComponent(App);
    root = fixture.nativeElement;
    await router.navigateByUrl('/dashboard');
    await settle(fixture);
  });

  it('create modal requires a matter before Next is enabled', async () => {
    await click(tour('new-legal-hold'));
    expect(tour('select-matter')).toBeTruthy();
    expect(tour('select-template')).toBeTruthy();
    expect(tour('create-next')!.hasAttribute('disabled')).toBe(true);
    const matter = q<HTMLInputElement>('#cl-matter')!;
    matter.dispatchEvent(new Event('blur'));
    await settle(fixture);
    expect(root.textContent).toContain('Associated Matter is required.');
  });

  it('adding custodians updates the section, and issue requires them', async () => {
    await openDetails();
    expect(router.url).toBe('/legal-holds/new');
    expect(root.textContent).toContain('No custodians added yet');

    await type(q<HTMLInputElement>('#hold-name')!, 'My Hold');
    await click(tour('send-hold'));
    await click(tour('issue-to-custodians'));
    expect(root.textContent).toContain('Add at least 1 custodian.');
    expect(root.textContent).toContain('Issuing Officer is required.');
    expect(q('[data-tour="confirm-issue"]')).toBeNull();

    await addCustodians();
    expect(root.querySelectorAll('#sec-custodians tbody tr:not(:has(.empty))').length).toBe(2);
    expect(root.textContent).toContain('Open');
  });

  it('OK issues the hold and it shows in the listing as Issued at the top', async () => {
    await openDetails();
    await type(q<HTMLInputElement>('#hold-name')!, 'Zeta Hold');
    await addCustodians();
    const officer = q<HTMLSelectElement>('#officer-name')!;
    officer.value = 'Dana Whitfield';
    officer.dispatchEvent(new Event('change', { bubbles: true }));
    await settle(fixture);
    expect(q<HTMLInputElement>('#officer-email')!.value).toContain('dana.whitfield');

    await click(tour('send-hold'));
    await click(tour('issue-to-custodians'));
    expect(root.textContent).toContain('Issue Hold Confirmation');
    await click(tour('confirm-issue'));
    await settle(fixture);

    expect(router.url).toBe('/dashboard');
    const first = q('tbody tr')!;
    expect(first.textContent).toContain('Zeta Hold');
    expect(first.textContent).toContain('Issued');
    expect(JSON.parse(localStorage.getItem(LEGAL_HOLDS_KEY)!)[0].status).toBe('Issued');

    TestBed.inject(MockReportService).resetDemo();
    expect(TestBed.inject(LegalHoldService).created().length).toBe(0);
    expect(localStorage.getItem(LEGAL_HOLDS_KEY)).toBeNull();
  });

  it('warns when the notice lacks the acknowledge link and Escape closes dialogs', async () => {
    await openDetails();
    await type(q<HTMLInputElement>('#hold-name')!, 'Warn Hold');
    await addCustodians();
    const officer = q<HTMLSelectElement>('#officer-name')!;
    officer.value = 'Marcus Chen';
    officer.dispatchEvent(new Event('change', { bubbles: true }));
    await type(q<HTMLTextAreaElement>('#notice-body')!, 'Please preserve everything.');
    await click(tour('send-hold'));
    await click(tour('issue-to-custodians'));
    expect(root.textContent).toContain('Email message confirmation');
    await click(text('Yes'));
    expect(root.textContent).toContain('Issue Hold Confirmation');
    const dlg = q<HTMLElement>('[role="dialog"]')!;
    dlg.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await settle(fixture);
    expect(q('[role="dialog"]')).toBeNull();
  });
});
