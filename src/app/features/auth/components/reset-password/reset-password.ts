import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../services/auth.service';

@Component({
  selector: 'app-reset-password',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink],
  template: `
    <main class="grid min-h-dvh place-items-center bg-primary-soft px-4 py-6 text-[#262034]">
      <section class="w-full max-w-[440px] rounded-3xl border border-primary/10 bg-white px-6 py-8 shadow-[0_22px_70px_rgba(35, 30, 63,.12)] sm:px-10">
        <div class="mb-7 text-center">
          <div class="mx-auto mb-3 grid size-14 place-items-center rounded-[17px] bg-primary text-2xl font-bold text-white">M</div>
          <h1 class="text-xl font-bold text-primary-dark">Criar nova senha</h1>
          <p class="mt-2 text-sm text-[#7b7b89]">Escolha uma senha nova para sua conta.</p>
        </div>

        @if (checking()) {
          <p class="text-center text-sm text-[#7b7b89]" role="status">Validando o link…</p>
        } @else if (!validLink()) {
          <div class="mb-5 rounded-xl border border-[#f1d5d0] bg-[#fff5f3] px-4 py-3 text-sm text-[#a63d32]" role="alert">
            Este link é inválido ou expirou. Solicite um novo link de redefinição.
          </div>
          <a routerLink="/esqueci-senha" class="block text-center text-sm font-semibold text-primary hover:underline">Solicitar novo link</a>
        } @else if (updated()) {
          <div class="mb-5 rounded-xl border border-[#cdcfe7] bg-[#f1f2fa] px-4 py-3 text-sm text-[#2a2862]" role="status">
            Sua senha foi atualizada. Entre novamente com a nova senha.
          </div>
          <a routerLink="/login" class="block text-center text-sm font-semibold text-primary hover:underline">Ir para entrar</a>
        } @else {
          <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
            <div class="mb-4 flex flex-col gap-2">
              <label for="new-password" class="text-xs font-semibold text-[#353448]">Nova senha</label>
              <input id="new-password" type="password" formControlName="password" autocomplete="new-password" placeholder="Pelo menos 6 caracteres" class="min-h-12 w-full rounded-xl border border-[#dcdde5] bg-[#fbfcfb] px-3.5 text-sm outline-none focus:border-[#4e4383] focus:ring-4 focus:ring-primary/10" />
              @if (form.controls.password.touched && form.controls.password.invalid) { <span class="text-xs text-[#b7483c]">A senha deve ter pelo menos 6 caracteres.</span> }
            </div>
            <div class="mb-4 flex flex-col gap-2">
              <label for="confirm-password" class="text-xs font-semibold text-[#353448]">Confirme a nova senha</label>
              <input id="confirm-password" type="password" formControlName="confirmPassword" autocomplete="new-password" placeholder="Digite a senha novamente" class="min-h-12 w-full rounded-xl border border-[#dcdde5] bg-[#fbfcfb] px-3.5 text-sm outline-none focus:border-[#4e4383] focus:ring-4 focus:ring-primary/10" />
            </div>
            @if (error()) { <div class="mb-4 rounded-xl border border-[#f1d5d0] bg-[#fff5f3] px-3.5 py-3 text-xs text-[#a63d32]" role="alert">{{ error() }}</div> }
            <button type="submit" [disabled]="loading()" class="min-h-12 w-full rounded-xl bg-primary px-4 py-3 text-sm font-semibold text-white hover:bg-primary-hover disabled:opacity-60">
              {{ loading() ? 'Salvando…' : 'Salvar nova senha' }}
            </button>
          </form>
        }
      </section>
    </main>
  `
})
export class ResetPassword {
  private readonly fb = inject(FormBuilder);
  private readonly auth = inject(AuthService);
  protected readonly checking = signal(true);
  protected readonly validLink = signal(false);
  protected readonly updated = signal(false);
  protected readonly loading = signal(false);
  protected readonly error = signal('');
  protected readonly form = this.fb.nonNullable.group({
    password: ['', [Validators.required, Validators.minLength(6)]],
    confirmPassword: ['', Validators.required]
  });

  constructor() {
    void this.checkRecoverySession();
  }

  private async checkRecoverySession(): Promise<void> {
    try {
      this.validLink.set(!!(await this.auth.getCurrentSession()));
    } catch {
      this.validLink.set(false);
    } finally {
      this.checking.set(false);
    }
  }

  protected async submit(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const { password, confirmPassword } = this.form.getRawValue();
    if (password !== confirmPassword) {
      this.error.set('As senhas não coincidem.');
      return;
    }

    this.loading.set(true);
    this.error.set('');
    try {
      await this.auth.updatePassword(password);
      this.updated.set(true);
      await this.auth.logout();
    } catch (error) {
      this.error.set(error instanceof Error ? error.message : 'Não foi possível atualizar sua senha.');
    } finally {
      this.loading.set(false);
    }
  }
}
