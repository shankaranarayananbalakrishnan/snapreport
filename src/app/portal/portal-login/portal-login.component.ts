import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { verifyCredentials } from '../../data/portal-credentials';
import { IconComponent } from '../../shared/icon.component';
import { AuthSessionService } from '../../services/auth-session.service';

const DEFAULT_TARGET = '/portal/dashboard';
const MAX_ATTEMPTS = 5;
const LOCK_SECONDS = 30;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
@Component({
  selector: 'sr-portal-login',
  standalone: true,
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main class="login">
      <form class="form" novalidate (submit)="submit($event)" aria-labelledby="login-title">
        <h1 id="login-title">Exterro Support Portal</h1>
        <p class="sub">Sign in with your Exterro work email.</p>
        @if (staffOnlyNotice() || clientRejected()) {
          <p class="notice" role="alert">The Ticket Portal is for Exterro staff only.</p>
        }
        @if (error()) {
          <p class="notice" role="alert">{{ error() }}</p>
        }
        @if (lockLeft() > 0) {
          <p class="notice" role="alert">
            Too many failed attempts. Try again in {{ lockLeft() }} seconds.
          </p>
        }

        <label for="login-email">Email</label>
        <input id="login-email" name="email" type="email" autocomplete="username" [value]="email()"
          (input)="email.set($any($event.target).value)" [attr.aria-invalid]="emailError() ? 'true' : null" />
        @if (emailError()) {
          <span class="field-error">{{ emailError() }}</span>
        }

        <label for="login-password">Password</label>
        <div class="pw">
          <input id="login-password" name="password" [type]="showPassword() ? 'text' : 'password'"
            autocomplete="current-password" [value]="password()"
            (input)="password.set($any($event.target).value)" [attr.aria-invalid]="passwordError() ? 'true' : null" />
          <button type="button" class="toggle" (click)="showPassword.set(!showPassword())"
            [attr.aria-pressed]="showPassword()" [attr.aria-label]="showPassword() ? 'Hide password' : 'Show password'">
            <sr-icon [name]="showPassword() ? 'eyeOff' : 'eye'" [size]="18" />
          </button>
        </div>
        @if (passwordError()) {
          <span class="field-error">{{ passwordError() }}</span>
        }

        <label class="remember">
          <input type="checkbox" name="remember" [checked]="remember()"
            (change)="remember.set($any($event.target).checked)" />
          Remember me
        </label>

        <button type="submit" class="submit" [disabled]="loading() || lockLeft() > 0">
          {{ loading() ? 'Signing in...' : 'Sign in' }}
        </button>
      </form>
    </main>
  `,
  styles: [
    `
      .login {
        display: flex;
        justify-content: center;
        padding: 3rem 1rem;
      }
      .form {
        display: flex;
        flex-direction: column;
        gap: 0.5rem;
        width: 100%;
        max-width: 400px;
        padding: 2rem;
        border: 1px solid #cbd5e1;
        border-top: 4px solid #6b4fd8;
        border-radius: 6px;
        background: #fff;
      }
      h1 {
        margin: 0;
        color: #6b4fd8;
        font-size: 1.5rem;
      }
      .sub {
        margin: 0 0 0.5rem;
        color: #475569;
      }
      label {
        font-weight: 600;
        margin-top: 0.5rem;
      }
      input[type='email'],
      input[type='password'],
      input[type='text'] {
        width: 100%;
        box-sizing: border-box;
        padding: 0.5rem 0.75rem;
        border: 1px solid #94a3b8;
        border-radius: 4px;
        font: inherit;
      }
      input:focus-visible,
      button:focus-visible {
        outline: 3px solid #6b4fd8;
        outline-offset: 2px;
      }
      .pw {
        position: relative;
      }
      .pw input {
        padding-right: 2.5rem;
      }
      .toggle {
        position: absolute;
        top: 50%;
        right: 0.25rem;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 2rem;
        height: 2rem;
        transform: translateY(-50%);
        border: 0;
        border-radius: 4px;
        background: transparent;
        color: #475569;
        cursor: pointer;
      }
      .remember {
        display: flex;
        align-items: center;
        gap: 0.5rem;
        font-weight: 400;
      }
      .submit {
        margin-top: 1rem;
        padding: 0.6rem 1rem;
        border: 0;
        border-radius: 4px;
        background: #6b4fd8;
        color: #fff;
        font: inherit;
        font-weight: 600;
        cursor: pointer;
      }
      .submit:disabled {
        background: #a99be6;
        cursor: not-allowed;
      }
      .field-error {
        color: #991b1b;
        font-size: 0.875rem;
      }
      .notice {
        margin: 0.5rem 0;
        padding: 0.75rem 1rem;
        border: 1px solid #b91c1c;
        border-radius: 6px;
        background: #fef2f2;
        color: #991b1b;
        font-weight: 600;
      }
    `,
  ],
})
export class PortalLoginComponent {
  private readonly auth = inject(AuthSessionService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private timer: ReturnType<typeof setInterval> | null = null;
  private failures = 0;

  private readonly query = toSignal(this.route.queryParamMap, { initialValue: this.route.snapshot.queryParamMap });
  readonly staffOnlyNotice = computed(() => this.query().get('notice') === 'staff-only');

  readonly email = signal('');
  readonly password = signal('');
  readonly remember = signal(false);
  readonly showPassword = signal(false);
  readonly loading = signal(false);
  readonly submitted = signal(false);
  readonly error = signal('');
  readonly clientRejected = signal(false);
  readonly lockLeft = signal(0);

  readonly emailError = computed(() => {
    if (!this.submitted()) {
      return '';
    }
    const value = this.email().trim();
    if (!value) {
      return 'Email is required.';
    }
    return EMAIL_PATTERN.test(value) ? '' : 'Enter a valid email address.';
  });
  readonly passwordError = computed(() => (this.submitted() && !this.password() ? 'Password is required.' : ''));

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stopTimer());
  }

  async submit(event: Event): Promise<void> {
    event.preventDefault();
    if (this.loading() || this.lockLeft() > 0) {
      return;
    }
    this.submitted.set(true);
    this.error.set('');
    this.clientRejected.set(false);
    if (this.emailError() || this.passwordError()) {
      return;
    }
    const email = this.email().trim().toLowerCase();
    if (this.auth.users.some((u) => u.role === 'client' && u.email.toLowerCase() === email)) {
      this.clientRejected.set(true);
      return;
    }
    this.loading.set(true);
    const userId = await verifyCredentials(email, this.password());
    this.loading.set(false);
    if (userId && this.auth.signIn(userId, 'portal-login', this.remember())) {
      this.failures = 0;
      await this.router.navigateByUrl(DEFAULT_TARGET);
      return;
    }
    this.failures++;
    if (this.failures >= MAX_ATTEMPTS) {
      this.failures = 0;
      this.startLock();
    } else {
      this.error.set('Invalid email or password.');
    }
  }

  private startLock(): void {
    this.error.set('');
    this.lockLeft.set(LOCK_SECONDS);
    this.stopTimer();
    this.timer = setInterval(() => {
      const next = this.lockLeft() - 1;
      this.lockLeft.set(Math.max(next, 0));
      if (next <= 0) {
        this.stopTimer();
      }
    }, 1000);
  }

  private stopTimer(): void {
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}
