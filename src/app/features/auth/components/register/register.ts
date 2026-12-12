import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import {
    FormBuilder,
    ReactiveFormsModule,
    Validators
} from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

import { AuthService } from '../../services/auth.service';
import { CepService } from '../../../../core/services/cep.service';

@Component({
    selector: 'app-register',
    standalone: true,
    imports: [CommonModule, ReactiveFormsModule, RouterLink],
    templateUrl: './register.html'
})
export class Register implements OnInit {
    private readonly fb = inject(FormBuilder);
    private readonly authService = inject(AuthService);
    private readonly cepService = inject(CepService);
    private readonly router = inject(Router);
    private readonly route = inject(ActivatedRoute);

    currentStep = 1;
    isGoogleSignup = false;

    loading = false;
    cepLoading = false;

    protected readonly errorMessage = signal('');
    protected readonly successMessage = signal('');
    protected readonly cepError = signal('');
    protected readonly passwordVisible = signal(false);
    protected readonly confirmPasswordVisible = signal(false);

    registerForm = this.fb.nonNullable.group({
        fullName: [
            '',
            [
                Validators.required,
                Validators.minLength(3)
            ]
        ],
        email: [
            '',
            [
                Validators.required,
                Validators.email
            ]
        ],
        phone: [
            '',
            [
                Validators.required,
                Validators.pattern(/^\(?\d{2}\)?\s?9?\d{4}-?\d{4}$/)
            ]
        ],
        password: [
            '',
            [
                Validators.required,
                Validators.minLength(6)
            ]
        ],
        confirmPassword: [
            '',
            Validators.required
        ],
        cep: [
            '',
            Validators.pattern(/^\d{5}-?\d{3}$/)
        ],
        endereco: [
            '',
            Validators.required
        ],
        numero: [
            '',
            Validators.required
        ],
        complemento: [''],
        bairro: [
            '',
            Validators.required
        ],
        cidade: [
            '',
            Validators.required
        ],
        estado: [
            '',
            [
                Validators.required,
                Validators.minLength(2),
                Validators.maxLength(2)
            ]
        ]
    });

    get passwordMismatch(): boolean {
        if (this.isGoogleSignup) {
            return false;
        }

        const { password, confirmPassword } = this.registerForm.getRawValue();
        return !!confirmPassword && password !== confirmPassword;
    }

    async ngOnInit(): Promise<void> {
        const fromGoogleQuery =
            this.route.snapshot.queryParamMap.get('google') === '1';

        if (!fromGoogleQuery) {
            return;
        }

        try {
            const user = await this.authService.getCurrentUser();

            if (user) {
                this.enableGoogleSignupMode(user);
            }
        } catch (error) {
            this.errorMessage.set(
                error instanceof Error
                    ? error.message
                    : 'Não foi possível recuperar os dados da conta Google.');
        }
    }

    private enableGoogleSignupMode(user: {
        email?: string;
        phone?: string;
        user_metadata?: Record<string, unknown>;
    }): void {
        this.isGoogleSignup = true;

        const metaName =
            (user.user_metadata?.['full_name'] as string) ||
            (user.user_metadata?.['name'] as string) ||
            '';

        const metaPhone =
            user.phone ||
            (user.user_metadata?.['phone'] as string) ||
            '';

        this.registerForm.patchValue({
            fullName: metaName,
            email: user.email ?? '',
            phone: metaPhone
        });

        this.registerForm.controls.email.disable();
        this.registerForm.controls.password.clearValidators();
        this.registerForm.controls.confirmPassword.clearValidators();
        this.registerForm.controls.password.updateValueAndValidity();
        this.registerForm.controls.confirmPassword.updateValueAndValidity();

        this.currentStep = 2;
    }

    async signUpWithGoogle(): Promise<void> {
        if (this.loading) {
            return;
        }

        this.errorMessage.set('');
        this.successMessage.set('');
        this.loading = true;

        try {
            await this.authService.signInWithGoogle(
                `${window.location.origin}/register?google=1`
            );
        } catch (error) {
            this.errorMessage.set(
                error instanceof Error
                    ? error.message
                    : 'Não foi possível iniciar o cadastro com Google.');
            this.loading = false;
        }
    }

    nextStep(): void {
        const personalFields = this.isGoogleSignup
            ? ['fullName', 'phone']
            : ['fullName', 'email', 'phone', 'password', 'confirmPassword'];

        personalFields.forEach(field => {
            this.registerForm.get(field)?.markAsTouched();
        });

        const personalInvalid = personalFields.some(
            field => this.registerForm.get(field)?.invalid
        );

        if (personalInvalid) {
            return;
        }

        if (!this.isGoogleSignup && this.passwordMismatch) {
            this.registerForm.controls.confirmPassword.markAsTouched();
            return;
        }

        this.errorMessage.set('');
        this.successMessage.set('');
        this.currentStep = 2;
    }

    previousStep(): void {
        this.errorMessage.set('');
        this.currentStep = 1;
    }

    async onCepBlur(): Promise<void> {
        const cep = this.registerForm.controls.cep.value
            .replace(/\D/g, '');

        this.cepError.set('');

        if (cep.length !== 8) {
            return;
        }

        this.cepLoading = true;

        try {
            const result = await this.cepService.search(cep);

            if (!result) {
                this.cepError.set('CEP não encontrado.');
                return;
            }

            this.registerForm.patchValue({
                endereco: result.logradouro,
                bairro: result.bairro,
                cidade: result.localidade,
                estado: result.uf,
                complemento: result.complemento
            });
        } catch (error) {
            this.cepError.set(
                error instanceof Error
                    ? error.message
                    : 'Não foi possível consultar o CEP.');
        } finally {
            this.cepLoading = false;
        }
    }

    async onSubmit(): Promise<void> {
        if (this.currentStep !== 2 || this.loading) {
            return;
        }

        const step2Fields = this.isGoogleSignup
            ? ['phone', 'cep', 'endereco', 'numero', 'bairro', 'cidade', 'estado']
            : ['cep', 'endereco', 'numero', 'bairro', 'cidade', 'estado'];

        step2Fields.forEach(field => {
            this.registerForm.get(field)?.markAsTouched();
        });

        if (this.registerForm.invalid) {
            this.registerForm.markAllAsTouched();

            const step1Invalid =
                this.registerForm.controls.fullName.invalid ||
                (!this.isGoogleSignup &&
                    (this.registerForm.controls.email.invalid ||
                        this.registerForm.controls.phone.invalid ||
                        this.registerForm.controls.password.invalid ||
                        this.registerForm.controls.confirmPassword.invalid));

            if (step1Invalid) {
                this.currentStep = 1;
            }
            return;
        }

        if (!this.isGoogleSignup && this.passwordMismatch) {
            this.currentStep = 1;
            this.registerForm.controls.confirmPassword.markAsTouched();
            return;
        }

        const {
            fullName,
            email,
            phone,
            password,
            cep,
            endereco,
            numero,
            complemento,
            bairro,
            cidade,
            estado
        } = this.registerForm.getRawValue();

        const registerData = {
            phone: phone.replace(/\D/g, ''),
            cep: cep.replace(/\D/g, ''),
            endereco,
            numero,
            complemento,
            bairro,
            cidade,
            estado: estado.toUpperCase()
        };

        this.errorMessage.set('');
        this.successMessage.set('');
        this.loading = true;

        try {
            if (this.isGoogleSignup) {
                await this.authService.completeGoogleProfile(
                    fullName.trim(),
                    registerData
                );
            } else {
                const profile = await this.authService.register(
                    fullName.trim(),
                    email,
                    password,
                    registerData
                );

                if (!profile) {
                    this.successMessage.set(`Enviamos um e-mail de confirmação para ${email.trim()}. Confirme seu endereço de e-mail para conseguir acessar sua conta.`);
                    return;
                }
            }

            await this.router.navigate(['/produtos']);
        } catch (error) {
            this.errorMessage.set(
                error instanceof Error
                    ? error.message
                    : 'Não foi possível realizar o cadastro.');
        } finally {
            this.loading = false;
        }
    }
}
