import { Injectable, signal } from '@angular/core';
import { AuthSession, PortalUser } from '../models/auth.model';
import { SEED_USERS } from '../data/mock-users';
import { SESSION_KEY, loadJson, saveJson } from './persistence';

const DEFAULT_CLIENT_ID = 'u-client-a';

@Injectable({ providedIn: 'root' })
export class AuthSessionService {
  readonly users: PortalUser[] = [...SEED_USERS];

  private readonly _currentUser = signal<PortalUser | null>(null);
  readonly currentUser = this._currentUser.asReadonly();

  constructor() {
    this.restore();
  }

  /** When `remember` is false the session stays in memory only and is gone after a reload. */
  signIn(userId: string, via: AuthSession['via'] = 'portal-login', remember = true): boolean {
    const user = this.users.find((u) => u.id === userId);
    if (!user) {
      return false;
    }
    this._currentUser.set(user);
    if (remember) {
      const session: AuthSession = { userId, signedInAt: new Date().toISOString(), via };
      saveJson(SESSION_KEY, session);
    } else {
      this.clearStored();
    }
    return true;
  }

  /** Same as signIn, used by the role switcher. An unknown id leaves the session unchanged. */
  switchTo(userId: string): boolean {
    return this.signIn(userId, this.storedVia());
  }

  /** Mock single sign-on as the current client; does nothing when a session already exists. */
  signInFromProduct(): void {
    if (this._currentUser()) {
      return;
    }
    this.signIn(this.currentClient().id, 'product-sso');
  }

  signOut(): void {
    this._currentUser.set(null);
    this.clearStored();
  }

  private clearStored(): void {
    try {
      localStorage.removeItem(SESSION_KEY);
    } catch (err) {
      console.warn(`[SnapReport] Could not clear "${SESSION_KEY}" from localStorage.`, err);
    }
  }

  /** The signed-in user when their role is client, otherwise the seeded Alex Morgan. */
  currentClient(): PortalUser {
    const user = this._currentUser();
    if (user && user.role === 'client') {
      return user;
    }
    return this.users.find((u) => u.id === DEFAULT_CLIENT_ID) ?? this.users[0];
  }

  private storedVia(): AuthSession['via'] {
    const stored = loadJson<AuthSession | null>(SESSION_KEY, null);
    return stored?.via === 'product-sso' ? 'product-sso' : 'portal-login';
  }

  private restore(): void {
    const stored = loadJson<AuthSession | null>(SESSION_KEY, null);
    if (!stored) {
      return;
    }
    const user = this.users.find((u) => u.id === stored.userId);
    if (user) {
      this._currentUser.set(user);
    } else {
      console.warn(
        `[SnapReport] Stored session names unknown user "${String(stored.userId)}"; ignoring it.`,
      );
    }
  }
}
