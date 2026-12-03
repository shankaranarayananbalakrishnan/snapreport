import { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from './app';
import { appConfig } from './app.config';
import { routes } from './app.routes';
import { AiAssistantService } from './services/ai-assistant.service';
import { KbCurationService } from './services/kb-curation.service';
import { MockReportService } from './services/mock-report.service';
import { NetworkRecorderService } from './services/network-recorder.service';
import { NotificationService } from './services/notification.service';
import { ScreenCaptureService } from './services/screen-capture.service';
import { ScreenRecorderService } from './services/screen-recorder.service';
import { SnapReportPanelService } from './services/snapreport-panel.service';
import { TicketLifecycleService } from './services/ticket-lifecycle.service';
import { TicketPortalService } from './services/ticket-portal.service';

describe('App bootstrap (no circular dependencies)', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
  });

  it('can inject every root service in any order', () => {
    TestBed.configureTestingModule({ providers: [provideRouter(routes)] });
    const tokens: Type<unknown>[] = [
      ScreenRecorderService,
      SnapReportPanelService,
      AiAssistantService,
      MockReportService,
      ScreenCaptureService,
      NetworkRecorderService,
      KbCurationService,
      TicketLifecycleService,
      TicketPortalService,
      NotificationService,
    ];
    for (const token of tokens) {
      expect(TestBed.inject(token)).toBeTruthy();
    }
  });

  it('can inject the services in reverse order (different entry points)', () => {
    TestBed.configureTestingModule({ providers: [provideRouter(routes)] });
    const tokens: Type<unknown>[] = [
      TicketPortalService,
      TicketLifecycleService,
      KbCurationService,
      MockReportService,
      AiAssistantService,
      SnapReportPanelService,
      ScreenRecorderService,
    ];
    for (const token of tokens) {
      expect(TestBed.inject(token)).toBeTruthy();
    }
  });

  it('bootstraps App with the real app config and opens the panel from the avatar menu', async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [...appConfig.providers],
    }).compileComponents();
    const fixture = TestBed.createComponent(App);
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/dashboard');
    fixture.detectChanges();
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    root.querySelector<HTMLElement>('button[aria-label="Report a problem"]')!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(TestBed.inject(SnapReportPanelService).state()).toBe('open');
    expect(root.querySelector('aside[role="dialog"]')).not.toBeNull();
    expect(root.querySelector('sr-assistant-chat')).not.toBeNull();
  }, 30000);
});
