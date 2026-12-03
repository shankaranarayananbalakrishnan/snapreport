import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it } from 'vitest';
import { AuthSessionService } from '../../services/auth-session.service';
import { DemoSettingsService } from '../../services/demo-settings.service';
import { KbCurationService } from '../../services/kb-curation.service';
import { KnowledgeRepositoryService } from '../../services/knowledge-repository.service';
import { MockReportService } from '../../services/mock-report.service';
import { KbArticlesComponent } from './kb-articles.component';

describe('KbArticlesComponent: pending first and inline approval', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ imports: [KbArticlesComponent], providers: [provideRouter([])] });
    TestBed.inject(DemoSettingsService).setFastMode(true);
  });

  async function pendingCase(): Promise<string> {
    const reports = TestBed.inject(MockReportService);
    const ticket = reports.tickets()[0];
    reports.updateTicket(ticket.id, { status: 'Resolved' });
    const curation = TestBed.inject(KbCurationService);
    curation.onTicketResolved(reports.getTicket(ticket.id)!);
    const id = curation.caseForTicket(ticket.id)!.id;
    const start = Date.now();
    while (curation.getCase(id)!.state !== 'pending-approval' && Date.now() - start < 3000) {
      await new Promise((r) => setTimeout(r, 25));
    }
    return id;
  }

  function setup() {
    const fixture = TestBed.createComponent(KbArticlesComponent);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const find = (t: string) =>
      Array.from(root.querySelectorAll<HTMLElement>('button, a')).find((b) => b.textContent?.trim() === t);
    const statuses = () =>
      Array.from(root.querySelectorAll<HTMLElement>('li.item')).map((li) => li.getAttribute('data-status'));
    return { fixture, root, find, statuses };
  }

  it('renders the pending article before approved ones and shows the count', async () => {
    await pendingCase();
    TestBed.inject(AuthSessionService).signIn('u-support-lead');
    const { root, statuses } = setup();
    const s = statuses();
    expect(s[0]).toBe('pending-approval');
    expect(s.indexOf('approved')).toBeGreaterThan(0);
    expect(root.textContent).toContain('1 pending approval');
    expect(root.textContent).toContain('Waiting: Support Lead, Engineering Lead');
  });

  it('lets both leads approve inline, publishing and moving it to the approved group', async () => {
    const id = await pendingCase();
    const auth = TestBed.inject(AuthSessionService);
    auth.signIn('u-support-lead');
    const { fixture, find, statuses } = setup();
    find('Approve')!.click();
    fixture.detectChanges();
    expect(find('Approve')).toBeUndefined();
    expect(fixture.nativeElement.textContent).toContain('Waiting: Engineering Lead');

    auth.signIn('u-eng-lead');
    fixture.detectChanges();
    find('Approve')!.click();
    fixture.detectChanges();
    expect(TestBed.inject(KbCurationService).getCase(id)!.state).toBe('published');
    const articleId = TestBed.inject(KbCurationService).getCase(id)!.articleId;
    const article = TestBed.inject(KnowledgeRepositoryService).get(articleId)!;
    expect(article.status).toBe('approved');
    expect(article.approvers.length).toBe(2);
    expect(statuses()).not.toContain('pending-approval');
    expect(fixture.nativeElement.textContent).toContain('0 pending approval');
  });

  describe('new article form', () => {
    function fill(root: HTMLElement, id: string, value: string, tag = 'input'): void {
      const el = root.querySelector<HTMLInputElement>(`#${id}`)!;
      el.value = value;
      el.dispatchEvent(new Event(tag === 'select' ? 'change' : 'input', { bubbles: true }));
    }
    function fillValid(fixture: { detectChanges(): void }, root: HTMLElement, title = 'Brand new widget crash'): void {
      fill(root, 'kba-n-title', title);
      fill(root, 'kba-n-cat', 'Data', 'select');
      fill(root, 'kba-n-prob', 'The widget crashes on open.', 'textarea');
      fill(root, 'kba-n-kw', 'Widget, CRASH, widget');
      fill(root, 'kba-n-min', '20');
      root.querySelector<HTMLInputElement>('input[aria-label="Symptom 1"]')!.value = 'Blank screen';
      root.querySelector<HTMLInputElement>('input[aria-label="Symptom 1"]')!.dispatchEvent(new Event('input'));
      root.querySelector<HTMLInputElement>('input[aria-label="Step 1"]')!.value = 'Restart the app';
      root.querySelector<HTMLInputElement>('input[aria-label="Step 1"]')!.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    }

    it('validates required fields inline', () => {
      TestBed.inject(AuthSessionService).signIn('u-support');
      const { fixture, root, find } = setup();
      find('+ New article')!.click();
      fixture.detectChanges();
      find('Submit for approval')!.click();
      fixture.detectChanges();
      const text = root.querySelector('[role="dialog"]')!.textContent!;
      expect(text).toContain('Title must be 5 to 120 characters.');
      expect(text).toContain('Add at least one symptom.');
      expect(text).toContain('Enter whole minutes from 1 to 480.');
    });

    it('creates a pending article with the next id and a case, then both leads publish it', () => {
      const auth = TestBed.inject(AuthSessionService);
      auth.signIn('u-support');
      const { fixture, root, find } = setup();
      find('+ New article')!.click();
      fixture.detectChanges();
      fillValid(fixture, root);
      find('Submit for approval')!.click();
      fixture.detectChanges();
      const curation = TestBed.inject(KbCurationService);
      const kbCase = curation.cases()[0];
      expect(kbCase.source).toBe('manual');
      expect(kbCase.ticketId).toBe('');
      expect(kbCase.articleId).toBe('KB-012');
      const repo = TestBed.inject(KnowledgeRepositoryService);
      expect(repo.get('KB-012')!.status).toBe('pending-approval');
      expect(repo.get('KB-012')!.keywords).toEqual(['widget', 'crash']);
      expect(root.querySelector('li.item')!.getAttribute('data-status')).toBe('pending-approval');

      auth.signIn('u-support-lead');
      fixture.detectChanges();
      find('Approve')!.click();
      auth.signIn('u-eng-lead');
      fixture.detectChanges();
      find('Approve')!.click();
      expect(repo.get('KB-012')!.status).toBe('approved');
      expect(repo.get('KB-012')!.version).toBe('v1.0');
    });

    it('flags a duplicate when the title closely matches an existing article', () => {
      TestBed.inject(AuthSessionService).signIn('u-support');
      const { fixture, root, find } = setup();
      const existing = TestBed.inject(KnowledgeRepositoryService).all()[0];
      find('+ New article')!.click();
      fixture.detectChanges();
      fillValid(fixture, root, existing.title);
      fill(root, 'kba-n-prob', existing.problem, 'textarea');
      fixture.detectChanges();
      expect(root.querySelector('.precheck')!.textContent).toMatch(/Possible duplicate|Similar article/);
    });
  });

  it('shows no Approve button to a non-lead', async () => {
    await pendingCase();
    TestBed.inject(AuthSessionService).signIn('u-support');
    const { find } = setup();
    expect(find('Approve')).toBeUndefined();
    expect(find('Reject')).toBeUndefined();
  });

  it('blocks reject without a reason and cancels on Escape', async () => {
    const id = await pendingCase();
    TestBed.inject(AuthSessionService).signIn('u-support-lead');
    const { fixture, root, find } = setup();
    find('Reject')!.click();
    fixture.detectChanges();
    const dialog = root.querySelector<HTMLElement>('[role="dialog"]')!;
    expect(dialog).toBeTruthy();
    dialog.querySelectorAll<HTMLElement>('button')[1].click();
    fixture.detectChanges();
    expect(root.querySelector('[role="alert"]')?.textContent).toContain('reason is required');
    expect(TestBed.inject(KbCurationService).getCase(id)!.state).toBe('pending-approval');
    dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    expect(root.querySelector('[role="dialog"]')).toBeNull();
  });
});
