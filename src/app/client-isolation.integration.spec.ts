import { TestBed, ComponentFixture } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from './app';
import { STAFF_LOGINS, fillLoginForm, submitLoginForm } from './portal/portal-login/portal-login.testing';
import { routes } from './app.routes';
import { AuthSessionService } from './services/auth-session.service';
import { DemoSettingsService } from './services/demo-settings.service';
import { SnapReportPanelService } from './services/snapreport-panel.service';

const ACME_IDS = ['SR-2026-001', 'SR-2026-003'];
const BRIGHTLINE_IDS = ['SR-2026-002'];
const NOTE_FRAGMENTS = ['Token refresh returns 401', 'HAR shows slow dashboard API calls'];
const STAFF = ['Sam Carter', 'Dev Patel', 'Priya Nair', 'Sathiaseelan Kuppusamy'];

async function waitFor(fixture: ComponentFixture<unknown>, cond: () => boolean, ms = 6000): Promise<void> {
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

describe('Client isolation and staff-only portal (router-level walk)', () => {
  let fixture: ComponentFixture<App>;
  let root: HTMLElement;
  let router: Router;

  beforeEach(async () => {
    localStorage.clear();
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [provideRouter(routes)],
    }).compileComponents();
    TestBed.inject(DemoSettingsService).setFastMode(true);
    router = TestBed.inject(Router);
    fixture = TestBed.createComponent(App);
    root = fixture.nativeElement;
    await router.navigateByUrl('/portal/login');
    fixture.detectChanges();
  });

  async function signIn(name: string): Promise<void> {
    await router.navigateByUrl('/portal/login');
    await waitFor(fixture, () => !!root.querySelector('#login-email'));
    fillLoginForm(root, STAFF_LOGINS[name].email, STAFF_LOGINS[name].password);
    submitLoginForm(root);
    await waitFor(fixture, () => router.url.startsWith('/portal/dashboard'));
    await router.navigateByUrl('/portal/tickets');
    await waitFor(fixture, () => !!root.querySelector('table'));
  }

  async function go(url: string, until: () => boolean): Promise<void> {
    await router.navigateByUrl(url);
    await waitFor(fixture, until);
  }

  const headers = () => Array.from(root.querySelectorAll('th')).map((h) => h.textContent!.trim().toLowerCase());
  const rowIds = () =>
    Array.from(root.querySelectorAll('tbody tr')).map((r) => r.querySelector('.id')!.textContent!.trim());

  it('client users cannot sign in: the login shows no account list and rejects client emails', async () => {
    for (const name of [...STAFF, 'Alex Morgan', 'Bianca Rossi']) {
      expect(findButton(root, name)).toBeUndefined();
    }
    fillLoginForm(root, 'alex.morgan@acme.example', 'anything');
    submitLoginForm(root);
    await waitFor(fixture, () => root.textContent!.includes('for Exterro staff only'));
    expect(router.url).toContain('/portal/login');
  });

  it('a client session is redirected from every portal route to the login with a staff-only notice', async () => {
    TestBed.inject(AuthSessionService).signIn('u-client-a', 'product-sso');
    for (const url of ['/portal/tickets', '/portal/tickets/SR-2026-001', '/portal/notifications', '/portal/kb/articles']) {
      await router.navigateByUrl(url);
      await waitFor(fixture, () => router.url.startsWith('/portal/login'));
      expect(router.url).toContain('notice=staff-only');
      expect(root.textContent).toContain('for Exterro staff only');
      expect(root.querySelector('table')).toBeNull();
    }
  });

  it('login stays reachable when signed in, and /portal lands on the dashboard', async () => {
    await signIn('Sam Carter');
    await go('/portal/login', () => !!root.querySelector('#login-email'));
    await go('/portal', () => router.url === '/portal/dashboard');
    await go('/portal/nope', () => router.url === '/portal/login');
  });

  it('Exterro roles see all clients with priority, team, Client, Status, Assignee columns', async () => {
    for (const name of STAFF) {
      await signIn(name);
      expect(rowIds().sort()).toEqual([...ACME_IDS, ...BRIGHTLINE_IDS].sort());
      expect(headers()).toEqual(expect.arrayContaining(['priority', 'client', 'team', 'status', 'assignee']));
      findButton(root, 'Sign out')!.click();
      await waitFor(fixture, () => router.url.startsWith('/portal/login'));
    }
  });

  it('unknown ticket shows the not-found state for staff', async () => {
    await signIn('Sam Carter');
    await go('/portal/tickets/SR-2026-999', () => root.textContent!.includes("We couldn't find that ticket."));
  });

  it('panel and pill are not rendered on /portal routes, and /snapreport redirects to the dashboard', async () => {
    await signIn('Sam Carter');
    expect(root.querySelector('sr-snapreport-panel [role="dialog"]')).toBeNull();
    expect(root.querySelector('app-panel-pill button')).toBeNull();
    await go('/snapreport/reports', () => router.url === '/dashboard');
    expect(TestBed.inject(SnapReportPanelService).state()).toBe('closed');
  });

  it('in-product My reports is organisation scoped and shows no internal notes or priority override', async () => {
    const auth = TestBed.inject(AuthSessionService);
    const panel = TestBed.inject(SnapReportPanelService);
    for (const [userId, ids, others] of [
      ['u-client-a', ACME_IDS, BRIGHTLINE_IDS],
      ['u-client-b', BRIGHTLINE_IDS, ACME_IDS],
    ] as const) {
      auth.switchTo(userId);
      await go('/dashboard', () => !!root.querySelector('sr-snapreport-panel'));
      panel.open();
      panel.switchTab('reports');
      await waitFor(fixture, () => !!root.querySelector('sr-my-reports'));
      const reports = root.querySelector('sr-my-reports')!;
      await waitFor(fixture, () => ids.every((id) => reports.textContent!.includes(id)));
      for (const id of others) {
        expect(reports.textContent).not.toContain(id);
      }
      expect(reports.querySelector('a[href^="/portal"]')).toBeNull();
      expect(reports.textContent).not.toMatch(/internal note/i);
      expect(reports.textContent).not.toMatch(/override/i);
      for (const frag of NOTE_FRAGMENTS) {
        expect(reports.textContent).not.toContain(frag);
      }
      panel.forceClose();
    }
  });
});
