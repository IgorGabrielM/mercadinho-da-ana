import {Component, OnInit, inject, ChangeDetectorRef} from '@angular/core';
import { CommonModule } from '@angular/common';
import { SupabaseService } from '../../../../core/services/supabase.service';
import { CheckoutService } from '../../services/checkout.service';

interface Product {
    id: string;
    name: string;
    price: number;
    stock_quantity: number;
    is_active: boolean;
}

@Component({
    selector: 'app-checkout-test',
    standalone: true,
    imports: [CommonModule],
    templateUrl: './checkout-test.html'
})
export class CheckoutTest implements OnInit {
    private readonly supabaseService = inject(SupabaseService);
    private readonly checkoutService = inject(CheckoutService);
    private readonly cdr = inject(ChangeDetectorRef);

    product: Product | null = null;
    loading = true;
    processing = false;
    errorMessage = '';

    async ngOnInit(): Promise<void> {
        await this.loadProduct();
    }

    async loadProduct(): Promise<void> {
        console.log('[Checkout] Iniciando carregamento');

        this.loading = true;
        this.errorMessage = '';

        try {
            const { data, error } = await this.supabaseService.client
                .from('products')
                .select('id, name, price, stock_quantity, is_active')
                .eq('name', 'Bombom')
                .single();

            console.log('[Checkout] Consulta finalizada');
            console.log('[Checkout] Data:', data);
            console.log('[Checkout] Error:', error);

            if (error || !data) {
                this.errorMessage = 'Não foi possível encontrar o produto.';
                return;
            }

            this.product = data as Product;

        } catch (error) {
            console.error('[Checkout] Erro inesperado:', error);
            this.errorMessage = 'Erro ao carregar produto.';
        } finally {
            this.loading = false;
            this.cdr.detectChanges();

            console.log('[Checkout] Loading finalizado:', this.loading);
        }
    }

    async buy(): Promise<void> {
        if (!this.product || this.processing) {
            return;
        }

        if (!this.product.is_active || this.product.stock_quantity < 1) {
            this.errorMessage = 'Produto indisponível ou sem estoque.';
            return;
        }

        this.processing = true;
        this.errorMessage = '';

        try {
            const result = await this.checkoutService.createGuestCheckout([
                {
                    product_id: this.product.id,
                    quantity: 1
                }
            ]);

            window.location.href = result.checkout_url;

        } catch (error) {
            this.errorMessage =
                error instanceof Error
                    ? error.message
                    : 'Não foi possível iniciar o pagamento.';

            this.processing = false;
        }
    }
}
