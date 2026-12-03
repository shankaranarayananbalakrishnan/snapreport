import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { App } from '../../app';
import { routes } from '../../app.routes';
import { DemoSettingsService } from '../../services/demo-settings.service';
import { LEGAL_HOLDS_KEY } from '../../services/legal-hold.service';
import { GuidedTourService } from './guided-tour.service';

describe('Guided tour', () => {
  let fixture: ComponentFixture<App>;
  let root: HTMLElement;
  let router: Router;
  let tour: GuidedTourService;

  const q = <T extends HTMLElement>(sel: string) => document.querySelector<T>(sel);
  const target = (name: string) => q<HTMLElement>(`[data-tour="${name}"]`);

  async function settle(): Promise<void> {
    for (let i = 0; i < 3; i++) {
      fixture.detectChanges();
      await fixture.whenStable();
      await new Promise((r) => setTimeout(r, 5));
    }
  }
  async function until(cond: () => boolean, what: string): Promise<void> {
    for (let i = 0; i < 80; i++) {
      await settle();
      if (cond()) return;
    }
    throw new Error(`Timed out waiting for: ${what}`);
  }
  async function clickTarget(name: string): Promise<void> {
    await until(() => !!target(name), `target ${name}`);
    target(name)!.click();
  }
  async function nextButton(): Promise<void> {
    const at = tour.index();
    const btn = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-testid="tour-tooltip"] button')).find((b) => b.textContent?.trim() === 'Next');
    btn!.click();
    await until(() => tour.index() === at + 1, `step after ${at}`);
  }

  beforeEach(async () => {
    localStorage.clear();
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({ imports: [App], providers: [provideRouter(routes)] }).compileComponents();
    TestBed.inject(DemoSettingsService).setFastMode(true);
    router = TestBed.inject(Router);
    tour = TestBed.inject(GuidedTourService);
    fixture = TestBed.createComponent(App);
    root = fixture.nativeElement;
    await router.navigateByUrl('/dashboard');
    await settle();
  });

  afterEach(() => {
    tour.skip();
    document.body.classList.remove('sr-touring');
  });

  it('highlights the + New button and hides the SnapReport pill', async () => {
    const btn = target('new-legal-hold')!;
    btn.getBoundingClientRect = () => ({ top: 100, left: 200, width: 60, height: 30, right: 260, bottom: 130, x: 200, y: 100, toJSON: () => ({}) }) as DOMRect;
    tour.start();
    await until(() => !!root.querySelector('[data-testid="tour-highlight"]'), 'highlight');
    const hl = root.querySelector<HTMLElement>('[data-testid="tour-highlight"]')!;
    expect(hl.style.left).toBe('194px');
    expect(hl.style.width).toBe('72px');
    expect(root.querySelector('[data-testid="tour-tooltip"]')!.textContent).toContain('Step 1 of 15');
    expect(document.body.classList.contains('sr-touring')).toBe(true);
    expect(root.querySelectorAll('[data-testid="tour-dim"]').length).toBe(4);
  });

  it('advances a click step when the target is clicked, but not on a dim layer', async () => {
    tour.start();
    await settle();
    root.querySelector<HTMLElement>('[data-testid="tour-dim"]')!.click();
    await settle();
    expect(tour.index()).toBe(0);
    target('new-legal-hold')!.click();
    await until(() => tour.index() === 1, 'step 2');
  });

  it('waits for the modal on a waitForElement step', async () => {
    tour.index.set(1);
    tour.start();
    tour.index.set(1);
    await settle();
    expect(root.querySelector('[data-testid="tour-waiting"]')).toBeTruthy();
    target('new-legal-hold')!.click();
    await until(() => !!target('select-matter') && !root.querySelector('[data-testid="tour-waiting"]'), 'modal target');
    expect(root.querySelector('[data-testid="tour-highlight"]')).toBeTruthy();
  });

  it('Escape skips the tour and closes the open modal', async () => {
    tour.start();
    await clickTarget('new-legal-hold');
    await until(() => !!target('select-matter'), 'modal');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await until(() => !tour.active() && !q('[role="dialog"]'), 'skipped');
    expect(document.body.classList.contains('sr-touring')).toBe(false);
  });

  it('runs all 15 steps in fast mode and issues a hold', async () => {
    tour.start();
    await clickTarget('new-legal-hold');
    await until(() => tour.index() === 1, 'step 2');
    const matter = target('select-matter')!.querySelector<HTMLInputElement>('input')!;
    matter.dispatchEvent(new Event('focus'));
    await settle();
    q<HTMLElement>('#cl-matter-list li[role="option"]')!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    await settle();
    await nextButton(); // 2 -> 3
    await nextButton(); // 3 -> 4
    await clickTarget('create-next');
    await until(() => tour.index() === 4, 'step 5');
    expect(router.url).toBe('/legal-holds/new');
    const name = q<HTMLInputElement>('#hold-name')!;
    name.value = 'Tour Hold';
    name.dispatchEvent(new Event('input', { bubbles: true }));
    await settle();
    await nextButton(); // 5 officer
    const officer = q<HTMLSelectElement>('#officer-name')!;
    officer.value = 'Dana Whitfield';
    officer.dispatchEvent(new Event('change', { bubbles: true }));
    await settle();
    for (let i = 0; i < 4; i++) await nextButton(); // notice, follow-up, interviews, add-custodians
    expect(tour.index()).toBe(9);
    await clickTarget('add-custodians');
    await until(() => tour.index() === 10, 'step 11');
    await until(() => !!target('custodian-selection'), 'custodian list');
    target('custodian-selection')!.querySelector<HTMLInputElement>('tbody input[type="checkbox"]:not([role="switch"])')!.click();
    await settle();
    await nextButton();
    await clickTarget('confirm-custodians');
    await until(() => tour.index() === 12, 'step 13');
    await clickTarget('send-hold');
    await until(() => tour.index() === 13, 'step 14');
    await clickTarget('issue-to-custodians');
    await until(() => tour.index() === 14, 'step 15');
    await clickTarget('confirm-issue');
    await until(() => !tour.active() && router.url === '/dashboard', 'tour finished');
    expect(JSON.parse(localStorage.getItem(LEGAL_HOLDS_KEY)!)[0].status).toBe('Issued');
    expect(document.body.textContent).toContain("You've issued your first legal hold");
  });
});
