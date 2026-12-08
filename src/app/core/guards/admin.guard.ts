import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../../features/auth/services/auth.service';

export const adminGuard: CanActivateFn = async (_route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);

  try {
    const profile = await auth.getCurrentProfile();
    if (profile?.is_active && profile.role === 'admin') return true;
    if (profile?.is_active) return router.createUrlTree(['/checkout-teste']);
  } catch {
    // Falha ao validar a sessão deve enviar o usuário para autenticação.
  }

  return router.createUrlTree(['/login'], {
    queryParams: { returnUrl: state.url }
  });
};
