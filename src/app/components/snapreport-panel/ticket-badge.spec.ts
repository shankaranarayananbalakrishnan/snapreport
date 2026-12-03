import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { beforeEach, describe, expect, it } from 'vitest';
import { ReportDraft } from '../../models/report.model';
import { DemoSettingsService } from '../../services/demo-settings.service';
import { MockReportService } from '../../services/mock-report.service';
import { SnapReportPanelService } from '../../services/snapreport-panel.service';
import { SnapReportPanelComponent } from './snapreport-panel.component';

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

describe('My reports tab badge', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    TestBed.inject(DemoSettingsService).setFastMode(true);
  });

  it('equals the number of cards in My reports, initially and after a new ticket', async () => {
    const fixture = TestBed.createComponent(SnapReportPanelComponent);
    const panel = TestBed.inject(SnapReportPanelService);
    const reports = TestBed.inject(MockReportService);
    panel.open();
    panel.switchTab('reports');
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;

    const check = () => {
      fixture.detectChanges();
      const badge = el.querySelector('.badge')!.textContent!.trim();
      expect(el.querySelectorAll('ul.cards > li').length).toBe(Number(badge));
    };

    check();
    expect(Number(el.querySelector('.badge')!.textContent)).toBeLessThan(reports.ticketCount());

    await firstValueFrom(
      reports.createTicket(
        { subject: 'Invoice sync error', description: 'Syncing invoices fails every time.', priority: 'High', category: 'Data' },
        DRAFT,
      ),
    );
    check();
  });
});
