import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { beforeEach, describe, expect, it } from 'vitest';
import { ReportDraft } from '../../models/report.model';
import { AuthSessionService } from '../../services/auth-session.service';
import { DemoSettingsService } from '../../services/demo-settings.service';
import { MockReportService } from '../../services/mock-report.service';
import { TicketTableComponent } from './ticket-table.component';

const DRAFT: ReportDraft = {
  description: 'x',
  consent: null,
  attachments: [],
  removedAttachments: [],
  searchResults: [],
  searchedDescription: null,
  selectedArticleId: null,
  triedArticleIds: [],
};

function ids(el: HTMLElement): string[] {
  return Array.from(el.querySelectorAll('tbody tr td.id button')).map((b) => b.textContent!.trim());
}

describe('TicketTableComponent', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ imports: [TicketTableComponent], providers: [provideRouter([])] });
    TestBed.inject(AuthSessionService).signIn('u-support');
  });

  it('renders the newest ticket first by default, with a New badge', async () => {
    TestBed.inject(DemoSettingsService).setFastMode(true);
    const reports = TestBed.inject(MockReportService);
    const t = await firstValueFrom(
      reports.createTicket({ subject: 'Brand new problem', description: 'Fresh issue just reported.', priority: 'Low', category: 'Data' }, DRAFT),
    );
    const fixture = TestBed.createComponent(TicketTableComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(ids(el)[0]).toBe(t.id);
    expect(el.querySelector('tbody tr .new-badge')?.textContent).toContain('New');
    expect(el.querySelector('th[aria-sort="descending"]')?.textContent).toContain('Submitted');
  });

  it('sorts by priority when the Priority header is clicked', () => {
    const fixture = TestBed.createComponent(TicketTableComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelectorAll('th button.sort')[0] as HTMLButtonElement).click();
    fixture.detectChanges();
    const th = el.querySelector('th[aria-sort="ascending"]');
    expect(th?.textContent).toContain('Priority');
    const badges = Array.from(el.querySelectorAll('tbody tr td:first-child .badge')).map((b) => b.textContent!.trim());
    expect(badges).toEqual([...badges].sort());
  });
});
