import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../../features/auth/services/auth.service';
import { ToastService } from '../services/toast.service';

export const authGuard: CanActivateFn = async (_route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const toast = inject(ToastService);

  try {
    const profile = await auth.getCurrentProfile();
    if (profile?.is_active) return true;

    if (await auth.getCurrentSession()) {
      const inactive = profile !== null;
      try {
        await auth.logout();
      } finally {
        toast.error(inactive
          ? 'Seu acesso está desativado. Procure o administrador.'
          : 'Você precisa criar um usuário no Mercadinho da Ana antes de entrar.');
      }
    }
  } catch {
    // Falha ao validar a sessão deve enviar o usuário para autenticação.
  }

  return router.createUrlTree(['/login'], {
    queryParams: { returnUrl: state.url }
  });
};
