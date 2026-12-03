import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { beforeEach, describe, expect, it } from 'vitest';
import { PanelPillComponent } from './panel-pill.component';
import { SnapReportPanelService } from '../../services/snapreport-panel.service';
import { TicketPortalService } from '../../services/ticket-portal.service';

describe('PanelPillComponent (always-on bubble)', () => {
  const tickets = signal<{ status: string }[]>([]);

  beforeEach(async () => {
    localStorage.clear();
    tickets.set([]);
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [PanelPillComponent],
      providers: [{ provide: TicketPortalService, useValue: { clientTickets: tickets } }],
    }).compileComponents();
  });

  function setup() {
    const fixture = TestBed.createComponent(PanelPillComponent);
    fixture.detectChanges();
    const btn = () => fixture.nativeElement.querySelector('button') as HTMLButtonElement | null;
    return { fixture, btn, panel: TestBed.inject(SnapReportPanelService) };
  }

  it('is visible when closed and opens the panel on click', () => {
    const { fixture, btn, panel } = setup();
    expect(btn()!.getAttribute('aria-label')).toBe('Open SnapReport');
    expect(btn()!.textContent).toContain('Report a problem');
    btn()!.click();
    fixture.detectChanges();
    expect(panel.state()).toBe('open');
    expect(panel.trigger).not.toBeNull();
  });

  it('is hidden while open, and restores the panel when minimised', () => {
    const { fixture, btn, panel } = setup();
    panel.open();
    fixture.detectChanges();
    expect(btn()).toBeNull();
    panel.minimise();
    fixture.detectChanges();
    expect(btn()!.getAttribute('aria-label')).toContain('Restore SnapReport');
    btn()!.click();
    fixture.detectChanges();
    expect(panel.state()).toBe('open');
  });

  it('shows the Waiting for Customer count and opens My reports', () => {
    tickets.set([{ status: 'Waiting for Customer' }, { status: 'Open' }, { status: 'Waiting for Customer' }]);
    const { fixture, btn, panel } = setup();
    expect(fixture.nativeElement.querySelector('[data-testid="pill-badge"]').textContent.trim()).toBe('2');
    btn()!.click();
    expect(panel.tab()).toBe('reports');
  });

  it('shows no badge when nothing needs attention', () => {
    const { fixture } = setup();
    expect(fixture.nativeElement.querySelector('[data-testid="pill-badge"]')).toBeNull();
  });
});
