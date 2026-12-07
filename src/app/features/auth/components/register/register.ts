import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import {
    FormBuilder,
    ReactiveFormsModule,
    Validators
} from '@angular/forms';
import { Router, RouterLink } from '@angular/router';

import { AuthService } from '../../services/auth.service';
import { CepService } from '../../../../core/services/cep.service';

@Component({
    selector: 'app-register',
    standalone: true,
    imports: [CommonModule, ReactiveFormsModule, RouterLink],
    templateUrl: './register.html'
})
export class Register {
    private readonly fb = inject(FormBuilder);
    private readonly authService = inject(AuthService);
    private readonly cepService = inject(CepService);
    private readonly router = inject(Router);

    currentStep = 1;

    loading = false;
    cepLoading = false;

    errorMessage = '';
    successMessage = '';
    cepError = '';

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
            [
                Validators.required,
                Validators.pattern(/^\d{5}-?\d{3}$/)
            ]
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
        const { password, confirmPassword } = this.registerForm.getRawValue();
        return !!confirmPassword && password !== confirmPassword;
    }

    nextStep(): void {
        const personalFields = [
            'fullName',
            'email',
            'phone',
            'password',
            'confirmPassword'
        ];

        personalFields.forEach(field => {
            this.registerForm.get(field)?.markAsTouched();
        });

        const personalInvalid = personalFields.some(
            field => this.registerForm.get(field)?.invalid
        );

        if (personalInvalid) {
            return;
        }

        const { password, confirmPassword } =
            this.registerForm.getRawValue();

        if (password !== confirmPassword) {
            this.registerForm.controls.confirmPassword.markAsTouched();
            return;
        }

        this.errorMessage = '';
        this.successMessage = '';
        this.currentStep = 2;
    }

    previousStep(): void {
        this.errorMessage = '';
        this.currentStep = 1;
    }

    async onCepBlur(): Promise<void> {
        const cep = this.registerForm.controls.cep.value
            .replace(/\D/g, '');

        this.cepError = '';

        if (cep.length !== 8) {
            return;
        }

        this.cepLoading = true;

        try {
            const result = await this.cepService.search(cep);

            if (!result) {
                this.cepError = 'CEP não encontrado.';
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
            this.cepError =
                error instanceof Error
                    ? error.message
                    : 'Não foi possível consultar o CEP.';

        } finally {
            this.cepLoading = false;
        }
    }

    async onSubmit(): Promise<void> {
        if (this.currentStep !== 2 || this.loading) {
            return;
        }

        const addressFields = [
            'cep',
            'endereco',
            'numero',
            'bairro',
            'cidade',
            'estado'
        ];

        addressFields.forEach(field => {
            this.registerForm.get(field)?.markAsTouched();
        });

        if (this.registerForm.invalid) {
            this.registerForm.markAllAsTouched();
            return;
        }

        if (this.passwordMismatch) {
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

        this.errorMessage = '';
        this.successMessage = '';

        this.loading = true;

        try {
            await this.authService.register(
                fullName,
                email,
                password,
                {
                    phone: phone.replace(/\D/g, ''),
                    cep: cep.replace(/\D/g, ''),
                    endereco,
                    numero,
                    complemento,
                    bairro,
                    cidade,
                    estado: estado.toUpperCase()
                }
            );

            await this.router.navigate(['/checkout-teste']);

        } catch (error) {
            this.errorMessage =
                error instanceof Error
                    ? error.message
                    : 'Não foi possível realizar o cadastro.';

        } finally {
            this.loading = false;
        }
    }
}
;
