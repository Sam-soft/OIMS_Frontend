import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../services/auth.service';

/** Where a user belongs when they land somewhere their role cannot open. */
export function landingRouteForRole(role: string): string {
  const normalized = (role || '').toLowerCase();
  // Admin and HR run the organisation-wide screens; everyone else lives in their own
  // workspace, so sending an employee to /analytics would only bounce them again.
  return normalized === 'admin' || normalized === 'hr' ? '/analytics' : '/portal/dashboard';
}

export const authGuard: CanActivateFn = (route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);

  if (!auth.isAuthenticated) {
    router.navigate(['/login']);
    return false;
  }

  const allowedRoles = ((route?.data as any)?.roles as string[] | undefined) ?? [];
  if (allowedRoles.length > 0) {
    const userRole = (auth.role || '').toLowerCase();
    const allowed = allowedRoles.some((role) => role.toLowerCase() === userRole);
    if (!allowed) {
      router.navigate([landingRouteForRole(auth.role)]);
      return false;
    }
  }

  return true;
};
