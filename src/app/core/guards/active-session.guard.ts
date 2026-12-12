import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../../features/auth/services/auth.service';
import { ToastService } from '../services/toast.service';

/** Allows guest checkout, but prevents a signed-in inactive account from using public app routes. */
export const activeSessionGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const toast = inject(ToastService);

  try {
    const session = await auth.getCurrentSession();
    if (!session) return true;

    const profile = await auth.getCurrentProfile();
    if (profile?.is_active) return true;

    await auth.logout();
    toast.error(profile ? 'Seu acesso está desativado. Procure o administrador.' :
      'Não foi possível validar seu perfil. Entre novamente.');
  } catch {
    toast.error('Não foi possível validar sua sessão. Entre novamente.');
  }

  return router.createUrlTree(['/login']);
};
