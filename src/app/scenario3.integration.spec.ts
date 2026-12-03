import { TestBed, ComponentFixture } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from './app';
import { STAFF_LOGINS, fillLoginForm, submitLoginForm } from './portal/portal-login/portal-login.testing';
import { AuthSessionService } from './services/auth-session.service';
import { routes } from './app.routes';
import { DemoSettingsService } from './services/demo-settings.service';
import { KbCurationService } from './services/kb-curation.service';
import { KnowledgeRepositoryService } from './services/knowledge-repository.service';
import { MockKnowledgeService } from './services/mock-knowledge.service';
import { MockReportService } from './services/mock-report.service';
import { ReportDraftStore } from './services/report-draft.store';
import { SnapReportPanelService } from './services/snapreport-panel.service';

const SCENARIO_2_TEXT = 'Invoice sync fails with E-5521, nobody on the team can work';
const TICKET_ID = 'SR-2026-004';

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

function buttonByText(root: ParentNode, text: string): HTMLElement {
  const el = findButton(root, text);
  if (!el) {
    throw new Error(`No button/link with text "${text}" at ${TestBed.inject(Router).url}`);
  }
  return el;
}

describe('Scenario 3: full support loop (router-level walk)', () => {
  let fixture: ComponentFixture<App>;
  let root: HTMLElement;
  let router: Router;
  let reports: MockReportService;

  beforeEach(async () => {
    localStorage.clear();
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [provideRouter(routes)],
    }).compileComponents();
    TestBed.inject(DemoSettingsService).setFastMode(true);
    reports = TestBed.inject(MockReportService);
    router = TestBed.inject(Router);
    fixture = TestBed.createComponent(App);
    root = fixture.nativeElement;
    await router.navigateByUrl('/dashboard');
    fixture.detectChanges();
  });

  /** Drives the overlay panel from /dashboard; the URL must never change while reporting. */
  async function reportIssueInProduct(stopAtSolution = false): Promise<void> {
    await router.navigateByUrl('/dashboard');
    fixture.detectChanges();
    // The panel keeps its state across portal visits; close a leftover one (no draft, so no confirmation).
    if (root.querySelector('[role="dialog"]')) {
      (root.querySelector('button[aria-label="Close SnapReport"]') as HTMLElement).click();
      await waitFor(fixture, () => !root.querySelector('[role="dialog"]'));
    }
    root.querySelector<HTMLElement>('button[aria-label="Report a problem"]')!.click();
    await waitFor(fixture, () => !!root.querySelector('[role="dialog"]'));
    say(SCENARIO_2_TEXT);
    if (stopAtSolution) {
      return;
    }
    await agreeToTicket();
    await waitFor(fixture, () => root.querySelectorAll('[role="dialog"] input[type="checkbox"]').length >= 2);
    const boxes = root.querySelectorAll<HTMLInputElement>('[role="dialog"] input[type="checkbox"]');
    boxes[0].click();
    boxes[1].click();
    fixture.detectChanges();
    buttonByText(root, 'Share and continue').click();
    await waitFor(fixture, () => root.querySelector('sr-assistant-chat')!.textContent!.includes('Attached diagnostics'));
    expect(router.url).toBe('/dashboard');
    await waitFor(fixture, () => !!root.querySelector('article[aria-label="Ticket draft"]') || !!root.querySelector('.card'));
    expect(router.url).toBe('/dashboard');
  }

  function say(text: string): void {
    const ta = root.querySelector<HTMLTextAreaElement>('textarea[aria-label="Message the assistant"]')!;
    ta.value = text;
    ta.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    root.querySelector('form.composer')!.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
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

  function exactButton(scope: ParentNode, text: string): HTMLElement {
    const el = Array.from(scope.querySelectorAll<HTMLElement>('button')).find((b) => b.textContent?.trim() === text);
    if (!el) {
      throw new Error(`No button "${text}" at ${router.url}`);
    }
    return el;
  }

  async function go(url: string, until: () => boolean): Promise<void> {
    await router.navigateByUrl(url);
    await waitFor(fixture, until);
  }

  async function signInFromLogin(name: string): Promise<void> {
    await router.navigateByUrl('/portal/login');
    await waitFor(fixture, () => !!root.querySelector('#login-email'));
    fillLoginForm(root, STAFF_LOGINS[name].email, STAFF_LOGINS[name].password);
    submitLoginForm(root);
    await waitFor(fixture, () => router.url.startsWith('/portal/dashboard'));
    await router.navigateByUrl('/portal/tickets');
  }

  /** Changing user means signing out and signing in again. */
  async function switchRole(name: string): Promise<void> {
    TestBed.inject(AuthSessionService).signOut();
    await signInFromLogin(name);
    await waitFor(fixture, () => root.querySelector('.chip-name') !== null);
  }

  function setValue(el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, value: string, ev = 'input'): void {
    el.value = value;
    el.dispatchEvent(new Event(ev));
    fixture.detectChanges();
  }

  it('walks report -> ticket -> assign -> fix -> confirm -> KB dual approval -> publish -> match', async () => {
    const knowledge = TestBed.inject(MockKnowledgeService);
    const curation = TestBed.inject(KbCurationService);
    const repo = TestBed.inject(KnowledgeRepositoryService);

    // 1. Client reports E-5521 in the product: no match, ticket created.
    expect(knowledge.search(SCENARIO_2_TEXT)).toEqual([]);
    await reportIssueInProduct();
    await chip('Submit');
    await waitFor(fixture, () => root.textContent!.includes(`Ticket ${TICKET_ID} created`));
    expect(router.url).toBe('/dashboard');
    expect(reports.getTicket(TICKET_ID)?.status).toBe('Open');

    // 2. The portal is staff-only: a client session is redirected to the login with a notice.
    TestBed.inject(AuthSessionService).signIn('u-client-a', 'product-sso');
    await router.navigateByUrl('/portal/tickets');
    await waitFor(fixture, () => router.url.startsWith('/portal/login'));
    expect(router.url).toContain('notice=staff-only');
    expect(root.querySelector('#login-email')).not.toBeNull();

    // 3. Sam (support) signs in, sees the ticket at the top sorted by priority, and is notified once.
    await signInFromLogin('Sam Carter');
    await waitFor(fixture, () => root.textContent!.includes(TICKET_ID));
    const firstRow = root.querySelector('tbody tr')!;
    expect(firstRow.textContent).toContain(TICKET_ID);
    expect(firstRow.textContent).toMatch(/P[12]/);
    expect(root.querySelector('a[href="/portal/notifications"] .badge')?.textContent?.trim()).toBe('2'); // derived seed ticket + the new one
    await go('/portal/notifications', () => root.textContent!.includes('Notifications'));
    expect(root.querySelectorAll('.item').length).toBe(2);
    expect(root.querySelector(`.item a[href="/portal/tickets/${TICKET_ID}"]`)).not.toBeNull();

    // 4. Sam assigns a team and Dev Patel.
    await go(`/portal/tickets/${TICKET_ID}`, () => !!root.querySelector('#dev'));
    const teamSelect = root.querySelector<HTMLSelectElement>('#team');
    if (teamSelect) {
      setValue(teamSelect, 'platform-eng', 'change');
      exactButton(root, 'Assign team').click();
      fixture.detectChanges();
    }
    setValue(root.querySelector<HTMLSelectElement>('#dev')!, 'u-dev', 'change');
    exactButton(root, 'Assign').click();
    await waitFor(fixture, () => reports.getTicket(TICKET_ID)?.status === 'In Progress');
    expect(reports.getTicket(TICKET_ID)?.assigneeId).toBe('u-dev');

    // 5. Dev Patel posts the fix.
    await switchRole('Dev Patel');
    await go(`/portal/tickets/${TICKET_ID}`, () => !!root.querySelector('#stage'));
    setValue(root.querySelector<HTMLSelectElement>('#stage')!, 'resolved', 'change');
    exactButton(root, 'Update').click();
    fixture.detectChanges();
    await waitFor(fixture, () => !!root.querySelector('[role="dialog"]'));
    const dialog = root.querySelector<HTMLElement>('[role="dialog"]')!;
    setValue(dialog.querySelector('#res-rca')!, 'The API token had expired, so the invoice sync was rejected.');
    setValue(dialog.querySelector('#res-cat')!, 'Data issue', 'change');
    setValue(dialog.querySelector('#res-fix')!, 'Rotate the API token\nRe-run the invoice sync');
    dialog.querySelector<HTMLInputElement>('input[type=checkbox]')!.click();
    fixture.detectChanges();
    buttonByText(dialog, 'Resolve ticket').click();
    await waitFor(fixture, () => reports.getTicket(TICKET_ID)?.status === 'Waiting for Customer');

    // 6. Alex confirms the fix in the product chat (via My reports > Ask the assistant).
    await router.navigateByUrl('/dashboard');
    fixture.detectChanges();
    if (root.querySelector('[role="dialog"]')) {
      (root.querySelector('button[aria-label="Close SnapReport"]') as HTMLElement).click();
      await waitFor(fixture, () => !root.querySelector('[role="dialog"]'));
    }
    root.querySelector<HTMLElement>('button[aria-label="Report a problem"]')!.click();
    await waitFor(fixture, () => !!root.querySelector('[role="dialog"]'));
    Array.from(root.querySelectorAll<HTMLElement>('[role="dialog"] .tab'))
      .find((t) => t.textContent!.includes('My reports'))!
      .click();
    await waitFor(fixture, () => !!root.querySelector('sr-my-reports li.card'));
    expect(root.querySelector('sr-my-reports li.card')!.textContent).toContain(TICKET_ID);
    buttonByText(root.querySelector('sr-my-reports li.card')!, 'Ask the assistant').click();
    await chip('Confirm fix');
    await waitFor(fixture, () => reports.getTicket(TICKET_ID)?.status === 'Resolved');
    await waitFor(fixture, () => curation.caseForTicket(TICKET_ID)?.state === 'pending-approval');
    const caseId = curation.caseForTicket(TICKET_ID)!.id;

    // 7. Priya approves: still pending.
    await switchRole('Priya Nair');
    await go(`/portal/kb/drafts/${caseId}`, () => !!findButton(root, 'Approve'));
    buttonByText(root, 'Approve').click();
    await waitFor(fixture, () => root.textContent!.includes('Approved'));
    expect(curation.getCase(caseId)?.state).toBe('pending-approval');
    expect(findButton(root, 'Approve')).toBeUndefined();
    expect(knowledge.search(SCENARIO_2_TEXT)).toEqual([]);

    // 8. Sathiaseelan: reject without a reason is refused; with a reason it redrafts.
    await switchRole('Sathiaseelan Kuppusamy');
    await go(`/portal/kb/drafts/${caseId}`, () => !!findButton(root, 'Reject'));
    buttonByText(root, 'Reject').click();
    await waitFor(fixture, () => !!root.querySelector('[role="dialog"]'));
    let dlg = root.querySelector<HTMLElement>('[role="dialog"]')!;
    buttonByText(dlg, 'Reject').click();
    await waitFor(fixture, () => root.textContent!.includes('A reason is required to reject.'));
    expect(curation.getCase(caseId)?.revisions.length).toBe(1);
    setValue(dlg.querySelector('textarea')!, 'Add the affected version to the workaround');
    buttonByText(dlg, 'Reject').click();
    await waitFor(fixture, () => curation.getCase(caseId)?.revisions.length === 2);
    await waitFor(fixture, () => !root.querySelector('[role="dialog"]'));
    expect(curation.getCase(caseId)?.state).toBe('pending-approval');
    expect(curation.getCase(caseId)?.revisions[1].redraftReason).toBe('Add the affected version to the workaround');
    expect(curation.getCase(caseId)?.revisions[1].decisions).toEqual([]);

    // 9. Both approve revision 2: published.
    await waitFor(fixture, () => !!findButton(root, 'Approve'));
    buttonByText(root, 'Approve').click();
    await waitFor(fixture, () => curation.getCase(caseId)?.revisions[1].decisions.length === 1);
    expect(curation.getCase(caseId)?.state).toBe('pending-approval');
    await switchRole('Priya Nair');
    await go(`/portal/kb/drafts/${caseId}`, () => !!findButton(root, 'Approve'));
    buttonByText(root, 'Approve').click();
    await waitFor(fixture, () => curation.getCase(caseId)?.state === 'published');

    // 10. Published article shows version and both approvers.
    const article = repo.get(curation.getCase(caseId)!.articleId)!;
    expect(article.status).toBe('approved');
    expect(article.version).toBe('v1.0');
    expect(article.approvers.map((a) => a.name).sort()).toEqual(['Priya Nair', 'Sathiaseelan Kuppusamy']);
    await go('/portal/kb/articles', () => root.textContent!.includes('Knowledge articles'));
    const text = root.textContent!;
    expect(text).toContain('v1.0');
    expect(text).toContain('Priya Nair');
    expect(text).toContain('Sathiaseelan Kuppusamy');
    expect(text).toContain('Searchable by Support Agent');

    // 11. Back in the product, the same report now matches the new article.
    await reportIssueInProduct(true);
    await waitFor(fixture, () => !!chipBtn('This fixed it'));
    expect(root.querySelector('sr-assistant-chat')!.textContent).toContain(article.title);

    // 12. After reset the text matches nothing again.
    reports.resetDemo();
    expect(knowledge.search(SCENARIO_2_TEXT)).toEqual([]);
  }, 60000);
});
