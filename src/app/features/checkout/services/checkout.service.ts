import { Injectable } from '@angular/core';
import { FunctionsHttpError } from '@supabase/supabase-js';
import { SupabaseService } from '../../../core/services/supabase.service';

export interface CheckoutItem {
  product_id: string;
  quantity: number;
}

export interface CreditAllocation {
  credit_purchase_id: string;
  amount: number; // valor em centavos (inteiro > 0)
}

export interface CheckoutResponse {
  success: boolean;
  order_id: string;
  order_nsu: string;
  checkout_url: string;
  total_amount: number;
}

export interface CreditPaymentCheckoutResponse {
  success: boolean;
  payment_id: string;
  order_nsu: string;
  checkout_url: string;
  total_amount: number;
}

export interface CreditPurchaseResponse {
  total_amount: number;
  purchase_date: string;
  due_date: string;
  order_id?: string;
  credit_purchase_id?: string;
}

@Injectable({
  providedIn: 'root',
})
export class CheckoutService {
  constructor(private readonly supabaseService: SupabaseService) {}

  async createCheckout(items: CheckoutItem[]): Promise<CheckoutResponse> {
    return this.invokeFunction<CheckoutResponse>(
        'infinitepay-checkout',
        { items },
        true
    );
  }

  async createGuestCheckout(items: CheckoutItem[]): Promise<CheckoutResponse> {
    return this.invokeFunction<CheckoutResponse>(
        'infinitepay-guest-checkout',
        { items },
        false
    );
  }

  async markCheckoutPaid(orderId: string): Promise<void> {
    const client = this.supabaseService.client;
    const { data, error } = await client.rpc('mark_manual_pix_order_paid', {
      p_order_id: orderId
    });

    if (error) throw new Error(`Não foi possível registrar a compra como paga: ${error.message}`);
    if (data !== true) throw new Error('O Supabase não confirmou a atualização do pedido.');
  }

  /**
   * Gera o checkout Pix na InfinitePay para quitação de compras fiado.
   * Valida e normaliza `allocations` (valores em centavos inteiros) e envia
   * o token JWT do usuário autenticado.
   */
  async createCreditPayment(
      allocations: CreditAllocation[],
      functionName = 'infinitepay-credit-payment' // ajuste caso o slug no Supabase seja outro
  ): Promise<CreditPaymentCheckoutResponse> {
    if (!Array.isArray(allocations) || allocations.length === 0 || allocations.length > 50) {
      throw new Error('Informe entre 1 e 50 compras para pagamento.');
    }

    const normalizedAllocations = allocations.map((item) => {
      const amountInCents = Math.round(Number(item.amount));

      if (
          typeof item.credit_purchase_id !== 'string' ||
          !item.credit_purchase_id.trim() ||
          !Number.isSafeInteger(amountInCents) ||
          amountInCents <= 0
      ) {
        throw new Error('Dados de alocação do pagamento inválidos.');
      }

      return {
        credit_purchase_id: item.credit_purchase_id.trim(),
        amount: amountInCents,
      };
    });

    const totalAmount = normalizedAllocations.reduce(
        (sum, item) => sum + item.amount,
        0
    );

    if (totalAmount < 100) {
      throw new Error('O pagamento mínimo é de R$ 1,00.');
    }

    return this.invokeFunction<CreditPaymentCheckoutResponse>(
        functionName,
        { allocations: normalizedAllocations },
        true
    );
  }

  async createCreditPurchase(
      items: CheckoutItem[]
  ): Promise<CreditPurchaseResponse> {
    await this.requireAuthenticatedUser();

    const { data, error } = await this.supabaseService.client.rpc(
        'create_credit_purchase',
        { p_items: items }
    );

    if (error) throw new Error(this.getCreditPurchaseError(error));

    const result = Array.isArray(data) ? data[0] : data;
    if (!result || typeof result !== 'object') {
      throw new Error('O Supabase não retornou os dados da compra fiado.');
    }

    const row = result as Record<string, unknown>;
    const purchase = (row['credit_purchase'] ??
        row['purchase'] ??
        row) as Record<string, unknown>;
    const totalAmount = Number(purchase['total_amount']);
    const purchaseDate = purchase['purchase_date'];
    const dueDate = purchase['due_date'];

    if (
        !Number.isFinite(totalAmount) ||
        typeof purchaseDate !== 'string' ||
        typeof dueDate !== 'string'
    ) {
      throw new Error(
          'A resposta do Supabase não contém total, data da compra e vencimento.'
      );
    }

    return {
      total_amount: totalAmount,
      purchase_date: purchaseDate,
      due_date: dueDate,
      order_id:
          typeof purchase['order_id'] === 'string'
              ? purchase['order_id']
              : undefined,
      credit_purchase_id:
          typeof purchase['credit_purchase_id'] === 'string'
              ? purchase['credit_purchase_id']
              : typeof purchase['id'] === 'string'
                  ? purchase['id']
                  : undefined,
    };
  }

  private async invokeFunction<
      T extends { success?: boolean; checkout_url?: string }
  >(
      functionName: string,
      body: Record<string, unknown>,
      requireAuth: boolean
  ): Promise<T> {
    const headers: Record<string, string> = {};

    if (requireAuth) {
      const accessToken = await this.getValidAccessToken();
      headers['Authorization'] = `Bearer ${accessToken}`;
    }

    const { data, error } = await this.supabaseService.client.functions.invoke(
        functionName,
        {
          body,
          headers,
        }
    );

    if (error) {
      console.error(`Erro ao executar ${functionName}:`, error);

      if (error instanceof FunctionsHttpError) {
        try {
          const errorBody = await error.context.json();
          console.error('Resposta detalhada da Edge Function:', errorBody);

          throw new Error(errorBody?.error || 'Erro ao gerar pagamento.');
        } catch (detailError) {
          if (
              detailError instanceof Error &&
              detailError.message !== 'Erro ao gerar pagamento.'
          ) {
            throw detailError;
          }

          throw new Error(
              'Não foi possível interpretar o erro do checkout.'
          );
        }
      }

      throw new Error(error.message || 'Erro ao gerar pagamento.');
    }

    if (!data?.success || !data?.checkout_url) {
      console.error('Resposta inválida do checkout:', data);
      throw new Error('A InfinitePay não retornou um checkout válido.');
    }

    return data as T;
  }

  private async getValidAccessToken(): Promise<string> {
    const {
      data: { session },
      error,
    } = await this.supabaseService.client.auth.getSession();

    if (error || !session?.access_token) {
      throw new Error('Sua sessão expirou. Faça login novamente.');
    }

    // Garante que o token atual ainda é válido no servidor Auth antes de chamar a Edge Function
    const { data: userData, error: userError } =
        await this.supabaseService.client.auth.getUser(session.access_token);

    if (userError || !userData.user) {
      const { data: refreshed, error: refreshError } =
          await this.supabaseService.client.auth.refreshSession();

      if (refreshError || !refreshed.session?.access_token) {
        throw new Error('Sua sessão expirou. Faça login novamente.');
      }

      return refreshed.session.access_token;
    }

    return session.access_token;
  }

  private getCreditPurchaseError(error: {
    code?: string;
    message: string;
    details?: string | null;
  }): string {
    const message = `${error.message} ${error.details ?? ''}`.toLocaleLowerCase(
        'pt-BR'
    );

    if (
        error.code === 'PGRST301' ||
        error.code === '401' ||
        error.code === '42501' ||
        message.includes('auth.uid') ||
        message.includes('não autenticado') ||
        message.includes('not authenticated') ||
        message.includes('sessão') ||
        message.includes('jwt expired') ||
        message.includes('funcionário ativo') ||
        message.includes('employee is not active') ||
        (message.includes('funcionário') &&
            (message.includes('ativo') || message.includes('active'))) ||
        (message.includes('employee') &&
            (message.includes('inactive') || message.includes('not active')))
    ) {
      return 'Sua sessão expirou ou não está autenticada. Entre novamente para comprar fiado.';
    }
    if (
        message.includes('estoque') ||
        message.includes('stock') ||
        message.includes('insufficient quantity')
    ) {
      return 'Estoque insuficiente para um ou mais produtos. Atualize o carrinho e tente novamente.';
    }
    if (
        message.includes('indisponível') ||
        message.includes('inativo') ||
        message.includes('unavailable') ||
        message.includes('inactive') ||
        message.includes('produto não encontrado') ||
        message.includes('produto não existe') ||
        message.includes('product not found') ||
        message.includes('product does not exist')
    ) {
      return 'Um ou mais produtos estão indisponíveis. Atualize o catálogo e tente novamente.';
    }

    return error.message || 'Não foi possível registrar a compra fiado.';
  }

  private async requireAuthenticatedUser(): Promise<void> {
    const { data, error } = await this.supabaseService.client.auth.getUser();
    if (error || !data.user) {
      throw new Error('Entre na sua conta para comprar fiado.');
    }
  }
}
