import { Location } from '@angular/common';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { Router, provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './app';
import { routes } from './app.routes';
import { ProductDashboardComponent } from './components/product-dashboard/product-dashboard.component';
import { DemoSettingsService } from './services/demo-settings.service';
import { SnapReportPanelService } from './services/snapreport-panel.service';

const DESCRIPTION = 'Invoice sync fails with E-5521, nobody on the team can work';

async function waitFor(fixture: ComponentFixture<unknown>, cond: () => boolean, ms = 4000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < ms) {
    fixture.detectChanges();
    if (cond()) {
      return;
    }
    await new Promise((r) => setTimeout(r, 25));
    await fixture.whenStable();
  }
  fixture.detectChanges();
  throw new Error(`Timed out. URL=${TestBed.inject(Router).url}\n${fixture.nativeElement.textContent}`);
}

function findButton(root: ParentNode, text: string): HTMLElement | undefined {
  return Array.from(root.querySelectorAll<HTMLElement>('button, a')).find((b) =>
    b.textContent?.trim().includes(text),
  );
}

function buttonByLabel(root: ParentNode, label: string): HTMLElement {
  const el = root.querySelector<HTMLElement>(`button[aria-label^="${label}"]`);
  if (!el) {
    throw new Error(`No button with label "${label}"`);
  }
  return el;
}

function buttonByText(root: ParentNode, text: string): HTMLElement {
  const el = findButton(root, text);
  if (!el) {
    throw new Error(`No button with text "${text}"`);
  }
  return el;
}

describe('Panel preserves the dashboard page (no navigation)', () => {
  let fixture: ComponentFixture<App>;
  let root: HTMLElement;
  let router: Router;
  let location: Location;
  let panel: SnapReportPanelService;
  let navigate: ReturnType<typeof vi.spyOn>;
  let navigateByUrl: ReturnType<typeof vi.spyOn>;
  let dashboard: ProductDashboardComponent;

  const dashboardInstance = () =>
    fixture.debugElement.query(By.directive(ProductDashboardComponent)).componentInstance as ProductDashboardComponent;
  const content = () => root.querySelector<HTMLElement>('.table-wrap')!;

  beforeEach(async () => {
    localStorage.clear();
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [provideRouter(routes)],
    }).compileComponents();
    TestBed.inject(DemoSettingsService).setFastMode(true);
    router = TestBed.inject(Router);
    location = TestBed.inject(Location);
    panel = TestBed.inject(SnapReportPanelService);
    fixture = TestBed.createComponent(App);
    root = fixture.nativeElement;
    await router.navigateByUrl('/dashboard');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    navigate = vi.spyOn(router, 'navigate');
    navigateByUrl = vi.spyOn(router, 'navigateByUrl');
    dashboard = dashboardInstance();
  });

  function setDashboardState(): void {
    buttonByText(root.querySelector('thead')!, 'Legal Hold Name').click();
    buttonByText(root.querySelector('thead')!, 'Legal Hold Name').click(); // descending
    const select = root.querySelector<HTMLSelectElement>('#view-filter')!;
    select.value = 'Active';
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    content().scrollTop = 120;
  }

  function snapshot() {
    return {
      sortKey: dashboard.sortKey(),
      sortDir: dashboard.sortDir(),
      filter: dashboard.statusFilter(),
      rows: root.querySelectorAll('tbody tr').length,
      scroll: content().scrollTop,
    };
  }

  function expectPageUntouched(before: ReturnType<typeof snapshot>): void {
    expect(router.url).toBe('/dashboard');
    expect(location.path()).toBe('/dashboard');
    expect(navigate).not.toHaveBeenCalled();
    expect(navigateByUrl).not.toHaveBeenCalled();
    expect(dashboardInstance()).toBe(dashboard);
    expect(snapshot()).toEqual(before);
  }

  const chipBtn = (label: string): HTMLElement | undefined =>
    Array.from(root.querySelectorAll<HTMLElement>('.chips .chip')).find((c) => c.textContent!.trim() === label);

  /** Answers the "create a ticket?" question; clicks "Still not working" first when a KB card came up. */
  async function agreeToTicket(): Promise<void> {
    await waitFor(fixture, () => !!chipBtn('Yes, create a ticket') || !!chipBtn('Still not working'));
    if (chipBtn('Still not working')) {
      await chip('Still not working');
    }
    await chip('Yes, create a ticket');
  }
  async function chip(label: string): Promise<void> {
    await waitFor(fixture, () => !!chipBtn(label));
    chipBtn(label)!.click();
    fixture.detectChanges();
  }

  function say(text: string): void {
    const ta = root.querySelector<HTMLTextAreaElement>('textarea[aria-label="Message the assistant"]')!;
    ta.value = text;
    ta.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    root.querySelector('form.composer')!.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
  }

  /** Opens the panel, describes the issue, then shares Screenshot and HAR from the diagnostics card. */
  async function openPanelDescribeAndShare(): Promise<void> {
    root.querySelector<HTMLElement>('button[aria-label="Report a problem"]')!.click();
    await waitFor(fixture, () => !!root.querySelector('[role="dialog"]'));
    say(DESCRIPTION);
    await agreeToTicket();
    await waitFor(fixture, () => root.querySelectorAll('[role="dialog"] input[type="checkbox"]').length >= 2);
    const boxes = root.querySelectorAll<HTMLInputElement>('[role="dialog"] input[type="checkbox"]');
    boxes[0].click();
    boxes[1].click();
    fixture.detectChanges();
    buttonByText(root, 'Share and continue').click();
    await waitFor(fixture, () => root.querySelector('sr-assistant-chat')!.textContent!.includes('Attached diagnostics'));
  }

  async function reachDraft(): Promise<void> {
    await openPanelDescribeAndShare();
    await waitFor(fixture, () => !!root.querySelector('article[aria-label="Ticket draft"]'));
  }

  it('keeps the dashboard and URL untouched through open, chat, minimise, restore and close', async () => {
    setDashboardState();
    const before = snapshot();
    expect(before).toMatchObject({ sortKey: 'name', sortDir: 'desc', filter: 'Active', scroll: 120 });

    await openPanelDescribeAndShare();
    expect(panel.state()).toBe('open');
    expectPageUntouched(before);

    await waitFor(fixture, () => !!root.querySelector('article[aria-label="Ticket draft"]'));
    expectPageUntouched(before);

    panel.minimise();
    fixture.detectChanges();
    expect(panel.state()).toBe('minimised');
    expect(panel.flowStep()).toBe('chat');
    expectPageUntouched(before);

    buttonByLabel(root, 'Restore SnapReport').click();
    fixture.detectChanges();
    expect(panel.state()).toBe('open');
    expect(root.querySelector('article[aria-label="Ticket draft"]')).not.toBeNull();
    expect(panel.hasDraftInProgress()).toBe(true);
    expectPageUntouched(before);

    buttonByLabel(root, 'Close SnapReport').click();
    fixture.detectChanges();
    expect(panel.confirmingClose()).toBe(true);
    expect(root.querySelector('[role="alertdialog"]')).not.toBeNull();
    buttonByText(root, 'Keep editing').click();
    fixture.detectChanges();
    expect(panel.confirmingClose()).toBe(false);
    expect(panel.state()).toBe('open');

    buttonByLabel(root, 'Close SnapReport').click();
    fixture.detectChanges();
    buttonByText(root, 'Discard and close').click();
    fixture.detectChanges();
    expect(panel.state()).toBe('closed');
    expect(root.querySelector('sr-snapreport-panel aside')).toBeNull();
    expectPageUntouched(before);
  }, 30000);

  it('submits a ticket, closes without confirmation, and leaves the page unchanged', async () => {
    setDashboardState();
    const before = snapshot();
    await reachDraft();
    await chip('Submit');
    await waitFor(fixture, () => root.querySelector('sr-assistant-chat')!.textContent!.includes('SR-2026-004'));
    expectPageUntouched(before);

    expect(panel.hasDraftInProgress()).toBe(false);
    buttonByLabel(root, 'Close SnapReport').click();
    fixture.detectChanges();
    expect(panel.confirmingClose()).toBe(false);
    expect(panel.state()).toBe('closed');
    expectPageUntouched(before);
  }, 30000);
  it.each(['/snapreport/report', '/snapreport/ticket/new'])(
    'legacy URL %s ends on /dashboard with the panel closed',
    async (url) => {
      await router.navigateByUrl(url);
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      expect(router.url).toBe('/dashboard');
      expect(location.path()).toBe('/dashboard');
      expect(panel.state()).toBe('closed');
      expect(root.querySelector('sr-snapreport-panel aside')).toBeNull();
    },
    30000,
  );
});
