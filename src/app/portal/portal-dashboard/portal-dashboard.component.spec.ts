import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it } from 'vitest';
import { routes } from '../../app.routes';
import { AuthSessionService } from '../../services/auth-session.service';
import { DashboardDataService } from '../../services/dashboard-data.service';

describe('PortalDashboardComponent', () => {
  let harness: RouterTestingHarness;

  beforeEach(async () => {
    localStorage.clear();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideRouter(routes)] });
    TestBed.inject(AuthSessionService).signIn('u-support', 'portal-login');
    harness = await RouterTestingHarness.create();
  });

  it('renders the title and KPI cards for staff, and the filter changes the numbers', async () => {
    await harness.navigateByUrl('/portal/dashboard');
    const el = harness.routeNativeElement!;
    expect(el.textContent).toContain('Support Dashboard');
    expect(el.querySelectorAll('.kpis sr-kpi-card').length).toBe(8);
    const before = el.querySelector('sr-kpi-card')!.textContent;
    TestBed.inject(DashboardDataService).setPreset('7d');
    harness.detectChanges();
    expect(el.querySelector('sr-kpi-card')!.textContent).not.toBe(before);
  });

  it('the Open card goes to tickets filtered by status', async () => {
    await harness.navigateByUrl('/portal/dashboard');
    const open = Array.from(harness.routeNativeElement!.querySelectorAll<HTMLButtonElement>('sr-kpi-card button')).find((b) =>
      b.textContent!.includes('Open Tickets'),
    )!;
    open.click();
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/portal/tickets?status=Open');
    harness.detectChanges();
    await new Promise((r) => setTimeout(r, 0));
    harness.detectChanges();
    const select = harness.fixture.nativeElement.querySelector('#f-status') as HTMLSelectElement;
    expect(select.value).toBe('Open');
    const rows = Array.from(harness.fixture.nativeElement.querySelectorAll('tbody tr')) as HTMLElement[];
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.some((r) => r.textContent!.includes('Resolved'))).toBe(false);
  });

  it('shows only the six ticket analytics charts', async () => {
    await harness.navigateByUrl('/portal/dashboard');
    const el = harness.routeNativeElement!;
    expect(el.querySelectorAll('.charts .chart-card').length).toBe(6);
    expect(el.querySelectorAll('sr-echart').length).toBe(6);
    for (const gone of ['Support agent performance', 'Client-wise analytics', 'Additional metrics', 'Recent tickets']) {
      expect(el.textContent).not.toContain(gone);
    }
    expect(el.querySelector('table')).toBeNull();
  });

  it('avg time and CSAT cards are not clickable', async () => {
    await harness.navigateByUrl('/portal/dashboard');
    const text = Array.from(harness.routeNativeElement!.querySelectorAll('sr-kpi-card button')).map((b) => b.textContent);
    expect(text.some((x) => x!.includes('CSAT'))).toBe(false);
    expect(text.some((x) => x!.includes('Avg Response'))).toBe(false);
  });

});
