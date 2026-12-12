import { Component, OnInit, inject } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../../services/auth.service';

@Component({
  selector: 'app-auth-callback',
  standalone: true,
  template: `
    <main class="min-h-screen grid place-items-center bg-[#f3f6f9] px-4 text-center">
      <section class="max-w-md rounded-2xl bg-white p-8 shadow-sm">
        <h1 class="text-xl font-bold text-[#353448]">Confirmando seu e-mail</h1>
        <p class="mt-3 text-sm text-[#727280]" role="status">{{ message }}</p>
      </section>
    </main>
  `
})
export class AuthCallback implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  message = 'Aguarde enquanto validamos sua conta…';

  async ngOnInit(): Promise<void> {
    const params = new URLSearchParams(window.location.search);
    const authError = params.get('error_description') || params.get('error');
    if (authError) {
      this.message = 'Não foi possível confirmar seu e-mail. Solicite um novo link de confirmação.';
      return;
    }

    try {
      // Supabase processa o código PKCE da URL durante a inicialização do cliente.
      const session = await this.auth.getCurrentSession();
      if (!session) {
        this.message = 'O link de confirmação expirou ou já foi utilizado. Solicite um novo link.';
        return;
      }

      const profile = await this.auth.getCurrentProfile();
      if (!profile?.is_active) {
        this.message = 'Sua conta foi confirmada, mas não foi possível carregar seu perfil.';
        return;
      }

      await this.router.navigateByUrl(profile.role === 'admin' ? '/dashboard' : '/produtos');
    } catch {
      this.message = 'Não foi possível confirmar seu e-mail. Tente abrir o link novamente.';
    }
  }
}
