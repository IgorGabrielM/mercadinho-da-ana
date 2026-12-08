import { Injectable } from '@angular/core';
import { FunctionsHttpError } from '@supabase/supabase-js';
import { SupabaseService } from '../../../core/services/supabase.service';

export interface CheckoutItem {
  product_id: string;
  quantity: number;
}

export interface CheckoutResponse {
  success: boolean;
  order_id: string;
  order_nsu: string;
  checkout_url: string;
  total_amount: number;
}

@Injectable({
  providedIn: 'root'
})
export class CheckoutService {

  constructor(
      private readonly supabaseService: SupabaseService
  ) {}

  async createCheckout(
      items: CheckoutItem[]
  ): Promise<CheckoutResponse> {

    return this.invokeCheckout(
        'infinitepay-checkout',
        items
    );
  }

  async createGuestCheckout(
      items: CheckoutItem[]
  ): Promise<CheckoutResponse> {

    return this.invokeCheckout(
        'infinitepay-guest-checkout',
        items
    );
  }

  private async invokeCheckout(
      functionName: string,
      items: CheckoutItem[]
  ): Promise<CheckoutResponse> {

    const { data, error } =
        await this.supabaseService.client.functions.invoke(
            functionName,
            {
              body: { items }
            }
        );

    if (error) {
      console.error(
          `Erro ao executar ${functionName}:`,
          error
      );

      if (error instanceof FunctionsHttpError) {
        try {
          const errorBody = await error.context.json();

          console.error(
              'Resposta detalhada da Edge Function:',
              errorBody
          );

          throw new Error(
              errorBody?.error || 'Erro ao gerar pagamento.'
          );

        } catch (detailError) {
          if (
              detailError instanceof Error &&
              detailError.message !==
              'Erro ao gerar pagamento.'
          ) {
            throw detailError;
          }

          throw new Error(
              'Não foi possível interpretar o erro do checkout.'
          );
        }
      }

      throw new Error(
          error.message || 'Erro ao gerar pagamento.'
      );
    }

    if (!data?.success || !data?.checkout_url) {
      console.error(
          'Resposta inválida do checkout:',
          data
      );

      throw new Error(
          'A InfinitePay não retornou um checkout válido.'
      );
    }

    return data as CheckoutResponse;
  }
}