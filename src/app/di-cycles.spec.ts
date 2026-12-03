import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';
import { App } from './app';
import { routes } from './app.routes';
import { ActionRecorderService } from './services/action-recorder.service';
import { AiAssistantService } from './services/ai-assistant.service';
import { KbCurationService } from './services/kb-curation.service';
import { MockReportService } from './services/mock-report.service';
import { NetworkRecorderService } from './services/network-recorder.service';
import { NotificationService } from './services/notification.service';
import { ReportDraftStore } from './services/report-draft.store';
import { ScreenCaptureService } from './services/screen-capture.service';
import { ScreenRecorderService } from './services/screen-recorder.service';
import { SnapReportPanelService } from './services/snapreport-panel.service';
import { TicketLifecycleService } from './services/ticket-lifecycle.service';
import { TicketPortalService } from './services/ticket-portal.service';

const ROOT_SERVICES = [
  MockReportService,
  AiAssistantService,
  SnapReportPanelService,
  ScreenCaptureService,
  ScreenRecorderService,
  NetworkRecorderService,
  ActionRecorderService,
  KbCurationService,
  TicketLifecycleService,
  TicketPortalService,
  NotificationService,
  ReportDraftStore,
];

describe('root service dependency graph', () => {
  it.each(ROOT_SERVICES.map((s) => [s.name, s] as const))(
    'injects %s first without a circular dependency',
    (_name, token) => {
      TestBed.configureTestingModule({ providers: [provideRouter(routes)] });
      expect(() => TestBed.inject(token as never)).not.toThrow();
    },
  );

  it('injects every root service in one injector', () => {
    TestBed.configureTestingModule({ providers: [provideRouter(routes)] });
    for (const s of ROOT_SERVICES) {
      expect(() => TestBed.inject(s as never)).not.toThrow();
    }
  });

  it('bootstraps App without NG0200', async () => {
    TestBed.configureTestingModule({ imports: [App], providers: [provideRouter(routes)] });
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.nativeElement).toBeTruthy();
  });
});
