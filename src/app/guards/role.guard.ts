import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { Role } from '../models/auth.model';
import { AuthSessionService } from '../services/auth-session.service';
import { ToastService } from '../services/toast.service';

/** Guard factory: allows only the listed roles, otherwise redirects to the ticket list with a toast. */
export function roleGuard(allowed: readonly Role[]): CanActivateFn {
  return (_route, state) => {
    const auth = inject(AuthSessionService);
    const router = inject(Router);
    const toast = inject(ToastService);

    const user = auth.currentUser();
    if (!user) {
      return router.createUrlTree(['/portal/login'], { queryParams: { returnUrl: state.url } });
    }
    if (user.role === 'client') {
      return router.createUrlTree(['/portal/login'], { queryParams: { notice: 'staff-only' } });
    }
    if (allowed.includes(user.role)) {
      return true;
    }
    toast.show("That area isn't available for your role.", { kind: 'info' });
    return router.createUrlTree(['/portal/tickets']);
  };
}
