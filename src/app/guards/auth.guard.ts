import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { EXTERRO_ROLES } from '../models/auth.model';
import { AuthSessionService } from '../services/auth-session.service';

/** Requires a signed-in user; otherwise redirects to the portal login with a returnUrl. */
export const authGuard: CanActivateFn = (_route, state) => {
  const auth = inject(AuthSessionService);
  const router = inject(Router);

  const user = auth.currentUser();
  if (user && EXTERRO_ROLES.includes(user.role)) {
    return true;
  }
  if (user) {
    // Client sessions (for example from the product) cannot use the internal portal.
    return router.createUrlTree(['/portal/login'], { queryParams: { notice: 'staff-only' } });
  }
  return router.createUrlTree(['/portal/login'], { queryParams: { returnUrl: state.url } });
};
