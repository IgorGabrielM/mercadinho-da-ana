import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import {
    FormBuilder,
    ReactiveFormsModule,
    Validators
} from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import { ToastService } from '../../../../core/services/toast.service';

@Component({
    selector: 'app-login',
    standalone: true,
    imports: [CommonModule, ReactiveFormsModule, RouterLink],
    templateUrl: './login.html'
})
export class Login {
    private readonly fb = inject(FormBuilder);
    protected readonly authService = inject(AuthService);
    private readonly router = inject(Router);
    private readonly toastService = inject(ToastService);
    private logoClickCount = 0;
    private lastLogoClickAt = 0;

    loading = false;
    errorMessage = '';

    protected onLogoClick(): void {
        const now = Date.now();
        this.logoClickCount = now - this.lastLogoClickAt > 1500 ? 1 : this.logoClickCount + 1;
        this.lastLogoClickAt = now;
        if (this.logoClickCount < 7) return;

        this.logoClickCount = 0;
        const enabled = localStorage.getItem('logoutAutomatic') !== 'true';
        localStorage.setItem('logoutAutomatic', String(enabled));
        this.toastService.success(`Logout automático ${enabled ? 'ativado' : 'desativado'}.`);
    }

    loginForm = this.fb.nonNullable.group({
        email: ['', [
            Validators.required,
            Validators.email
        ]],
        password: ['', [
            Validators.required,
            Validators.minLength(6)
        ]]
    });

    async onSubmit(): Promise<void> {
        if (this.loginForm.invalid || this.loading) {
            this.loginForm.markAllAsTouched();
            return;
        }

        this.loading = true;
        this.errorMessage = '';

        const { email, password } = this.loginForm.getRawValue();

        try {
            const profile = await this.authService.login(email, password);

            await this.router.navigate([profile.role === 'admin' ? '/dashboard' : '/produtos']);
        } catch (error) {
            this.errorMessage =
                error instanceof Error
                    ? error.message
                    : 'Não foi possível realizar o login.';
        } finally {
            this.loading = false;
        }
    }
}
