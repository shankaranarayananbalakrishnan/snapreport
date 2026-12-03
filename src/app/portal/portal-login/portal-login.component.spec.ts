import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it } from 'vitest';
import { routes } from '../../app.routes';
import { AuthSessionService } from '../../services/auth-session.service';
import { PortalLoginComponent } from './portal-login.component';
import { fillLoginForm, submitLoginForm } from './portal-login.testing';

async function waitFor(fixture: ComponentFixture<unknown>, cond: () => boolean, ms = 4000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < ms) {
    fixture.detectChanges();
    if (cond()) {
      return;
    }
    await new Promise((r) => setTimeout(r, 20));
    await fixture.whenStable();
  }
  throw new Error(`Timed out.\n${fixture.nativeElement.textContent}`);
}

describe('PortalLoginComponent', () => {
  let fixture: ComponentFixture<PortalLoginComponent>;
  let root: HTMLElement;
  let auth: AuthSessionService;
  let router: Router;

  beforeEach(async () => {
    localStorage.clear();
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [PortalLoginComponent],
      providers: [provideRouter(routes)],
    }).compileComponents();
    auth = TestBed.inject(AuthSessionService);
    router = TestBed.inject(Router);
    fixture = TestBed.createComponent(PortalLoginComponent);
    root = fixture.nativeElement;
    fixture.detectChanges();
  });

  async function attempt(email: string, password: string, remember = false): Promise<void> {
    fillLoginForm(root, email, password, remember);
    submitLoginForm(root);
    fixture.detectChanges();
  }

  it('signs in with valid credentials and lands on the dashboard', async () => {
    await attempt('sam.carter@exterro.com', 'Support@2026');
    await waitFor(fixture, () => auth.currentUser()?.id === 'u-support');
    await waitFor(fixture, () => router.url.startsWith('/portal/dashboard'));
    expect(localStorage.getItem('snapreport.session')).toBeNull();
  });

  it('remember me keeps the session in localStorage', async () => {
    await attempt('dev.patel@exterro.com', 'Dev@2026', true);
    await waitFor(fixture, () => auth.currentUser()?.id === 'u-dev');
    expect(localStorage.getItem('snapreport.session')).toContain('u-dev');
  });

  it('signs in Sathiaseelan Kuppusamy as Engineering Lead and rejects the old email', async () => {
    await attempt('marcus.lee@exterro.com', 'EngLead@2026');
    await waitFor(fixture, () => root.textContent!.includes('Invalid email or password.'));
    expect(auth.currentUser()).toBeNull();
    await attempt('sathiaseelan.kuppusamy@exterro.com', 'EngLead@2026');
    await waitFor(fixture, () => auth.currentUser()?.id === 'u-eng-lead');
    expect(auth.currentUser()?.role).toBe('engineeringLead');
  });

  it('shows one generic error for a wrong password or unknown email', async () => {
    await attempt('sam.carter@exterro.com', 'wrong');
    await waitFor(fixture, () => root.textContent!.includes('Invalid email or password.'));
    await attempt('nobody@exterro.com', 'Support@2026');
    await waitFor(fixture, () => root.textContent!.includes('Invalid email or password.'));
    expect(auth.currentUser()).toBeNull();
  });

  it('validates required fields and email format', async () => {
    await attempt('not-an-email', '');
    expect(root.textContent).toContain('Enter a valid email address.');
    expect(root.textContent).toContain('Password is required.');
    await attempt('', 'x');
    expect(root.textContent).toContain('Email is required.');
  });

  it('rejects a client email with the staff-only notice', async () => {
    await attempt('alex.morgan@acme.example', 'whatever');
    await waitFor(fixture, () => root.textContent!.includes('for Exterro staff only'));
    expect(auth.currentUser()).toBeNull();
  });

  it('locks sign-in for 30 seconds after 5 failed attempts', async () => {
    for (let i = 0; i < 5; i++) {
      await attempt('sam.carter@exterro.com', `bad${i}`);
      await waitFor(fixture, () => root.querySelector('.submit')!.textContent!.trim() === 'Sign in');
    }
    await waitFor(fixture, () => root.textContent!.includes('Try again in 30 seconds'));
    expect(root.querySelector<HTMLButtonElement>('.submit')!.disabled).toBe(true);
    await attempt('sam.carter@exterro.com', 'Support@2026');
    expect(auth.currentUser()).toBeNull();
  });
});
