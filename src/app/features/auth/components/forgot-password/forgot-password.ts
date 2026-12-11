import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../services/auth.service';

@Component({
  selector: 'app-forgot-password',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink],
  template: `
    <main class="grid min-h-dvh place-items-center bg-primary-soft px-4 py-6 text-[#262034]">
      <section class="w-full max-w-[440px] rounded-3xl border border-primary/10 bg-white px-6 py-8 shadow-[0_22px_70px_rgba(35, 30, 63,.12)] sm:px-10">
        <div class="mb-7 text-center">
          <div class="mx-auto mb-3 grid size-14 place-items-center rounded-[17px] bg-primary text-2xl font-bold text-white">M</div>
          <h1 class="text-xl font-bold text-primary-dark">Esqueci minha senha</h1>
          <p class="mt-2 text-sm text-[#7b7b89]">Informe seu e-mail e enviaremos um link para criar uma nova senha.</p>
        </div>

        @if (sent()) {
          <div class="mb-5 rounded-xl border border-[#cdcfe7] bg-[#f1f2fa] px-4 py-3 text-sm text-[#2a2862]" role="status">
            Se este e-mail estiver cadastrado, você receberá instruções para redefinir sua senha.
          </div>
        } @else {
          <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
            <div class="mb-4 flex flex-col gap-2">
              <label for="reset-email" class="text-xs font-semibold text-[#353448]">E-mail</label>
              <input id="reset-email" type="email" formControlName="email" autocomplete="email" placeholder="seuemail@exemplo.com" class="min-h-12 w-full rounded-xl border border-[#dcdde5] bg-[#fbfcfb] px-3.5 text-sm outline-none focus:border-[#4e4383] focus:ring-4 focus:ring-primary/10" />
              @if (form.controls.email.touched && form.controls.email.invalid) {
                <span class="text-xs text-[#b7483c]">Informe um e-mail válido.</span>
              }
            </div>
            @if (error()) { <div class="mb-4 rounded-xl border border-[#f1d5d0] bg-[#fff5f3] px-3.5 py-3 text-xs text-[#a63d32]" role="alert">{{ error() }}</div> }
            <button type="submit" [disabled]="loading()" class="min-h-12 w-full rounded-xl bg-primary px-4 py-3 text-sm font-semibold text-white hover:bg-primary-hover disabled:opacity-60">
              {{ loading() ? 'Enviando…' : 'Enviar link de redefinição' }}
            </button>
          </form>
        }

        <a routerLink="/login" class="mt-5 block text-center text-sm font-semibold text-primary hover:underline">Voltar para entrar</a>
      </section>
    </main>
  `
})
export class ForgotPassword {
  private readonly fb = inject(FormBuilder);
  private readonly auth = inject(AuthService);
  protected readonly loading = signal(false);
  protected readonly sent = signal(false);
  protected readonly error = signal('');
  protected readonly form = this.fb.nonNullable.group({ email: ['', [Validators.required, Validators.email]] });

  protected async submit(): Promise<void> {
    if (this.form.invalid || this.loading()) {
      this.form.markAllAsTouched();
      return;
    }
    this.loading.set(true);
    this.error.set('');
    try {
      await this.auth.requestPasswordReset(this.form.controls.email.value);
      this.sent.set(true);
    } catch (error) {
      this.error.set(error instanceof Error ? error.message : 'Não foi possível enviar o e-mail. Tente novamente.');
    } finally {
      this.loading.set(false);
    }
  }
}
