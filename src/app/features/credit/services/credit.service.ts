import { Injectable } from '@angular/core';
import { FunctionsHttpError } from '@supabase/supabase-js';
import { SupabaseService } from '../../../core/services/supabase.service';

export interface CreditPurchase {
  id: string;
  order_id: string;
  purchase_date: string;
  due_date: string;
  total_amount: number;
}

export interface CreditPayment {
  id: string;
  amount: number;
  status: 'pending' | 'paid' | 'failed' | 'cancelled' | string | null;
  payment_date: string;
  payment_method: string;
  notes: string | null;
  checkout_url: string | null;
}

export interface CreditPaymentAllocation {
  id: string;
  payment_id: string;
  credit_purchase_id: string;
  amount: number;
}

export interface CreditOrderItem {
  id: string;
  product_name: string;
  unit_price: number;
  quantity: number;
  subtotal: number;
}

export interface CreditLedger {
  purchases: CreditPurchase[];
  payments: CreditPayment[];
  allocations: CreditPaymentAllocation[];
}

export interface CreditPaymentAllocationInput {
  credit_purchase_id: string;
  amount: number;
}

export interface CreditPaymentCheckoutResponse {
  success: true;
  payment_id: string;
  order_nsu: string;
  checkout_url: string;
  total_amount: number;
  reused?: boolean;
}

type CreditPaymentRow = Omit<CreditPayment, 'checkout_url'> & { checkout_url?: string | null };

@Injectable({ providedIn: 'root' })
export class CreditService {
  constructor(private readonly supabaseService: SupabaseService) {}

  async loadMyCreditLedger(): Promise<CreditLedger> {
    const client = this.supabaseService.client;
    await this.requireAuthenticatedUser();

    const [purchasesResult, paymentsWithCheckoutResult] = await Promise.all([
      client.from('credit_purchases')
        .select('id, order_id, purchase_date, due_date, total_amount')
        .order('due_date', { ascending: true })
        .order('purchase_date', { ascending: false }),
      client.from('credit_payments')
        .select('id, amount, status, payment_date, payment_method, notes, checkout_url')
        .order('payment_date', { ascending: false })
    ]);

    if (purchasesResult.error) throw new Error(`Compras no fiado: ${purchasesResult.error.message}`);

    let paymentsData: CreditPaymentRow[] | null = paymentsWithCheckoutResult.data;
    let paymentsError = paymentsWithCheckoutResult.error;
    if (paymentsError && this.isMissingCheckoutUrlColumn(paymentsError)) {
      const fallbackPaymentsResult = await client.from('credit_payments')
        .select('id, amount, status, payment_date, payment_method, notes')
        .order('payment_date', { ascending: false });
      paymentsData = fallbackPaymentsResult.data;
      paymentsError = fallbackPaymentsResult.error;
    }
    if (paymentsError) throw new Error(`Pagamentos: ${paymentsError.message}`);

    const purchases = (purchasesResult.data ?? []).map((purchase) => ({
      ...purchase,
      total_amount: Number(purchase.total_amount)
    })) as CreditPurchase[];
    const purchaseIds = purchases.map((purchase) => purchase.id);
    let allocations: CreditPaymentAllocation[] = [];

    if (purchaseIds.length) {
      const { data, error } = await client.from('credit_payment_allocations')
        .select('id, payment_id, credit_purchase_id, amount')
        .in('credit_purchase_id', purchaseIds);
      if (error) throw new Error(`Alocações de pagamento: ${error.message}`);
      allocations = (data ?? []).map((allocation) => ({
        ...allocation,
        amount: Number(allocation.amount)
      })) as CreditPaymentAllocation[];
    }

    return {
      purchases,
      payments: (paymentsData ?? []).map((payment) => ({
        ...payment,
        amount: Number(payment.amount),
        checkout_url: typeof payment.checkout_url === 'string' ? payment.checkout_url : null
      })) as CreditPayment[],
      allocations
    };
  }

  async getPurchaseItems(orderId: string): Promise<CreditOrderItem[]> {
    if (!orderId) throw new Error('Pedido inválido.');
    await this.requireAuthenticatedUser();

    const { data, error } = await this.supabaseService.client.from('order_items')
      .select('id, product_name, unit_price, quantity, subtotal')
      .eq('order_id', orderId)
      .order('product_name', { ascending: true });

    if (error) throw new Error(`Itens da compra: ${error.message}`);
    return (data ?? []).map((item) => ({
      ...item,
      unit_price: Number(item.unit_price),
      quantity: Number(item.quantity),
      subtotal: Number(item.subtotal)
    })) as CreditOrderItem[];
  }

  async startPayment(allocations: CreditPaymentAllocationInput[]): Promise<CreditPaymentCheckoutResponse> {
    await this.requireAuthenticatedUser();

    if (!allocations.length || allocations.some((allocation) =>
      !allocation.credit_purchase_id || !Number.isSafeInteger(allocation.amount) || allocation.amount <= 0
    )) {
      throw new Error('Selecione compras e informe valores válidos para pagar.');
    }

    return this.invokeCreditCheckout({ allocations });
  }

  async resumePendingPayment(paymentId: string): Promise<CreditPaymentCheckoutResponse> {
    await this.requireAuthenticatedUser();
    if (!paymentId) throw new Error('Pagamento pendente inválido.');

    return this.invokeCreditCheckout({ payment_id: paymentId });
  }

  private async invokeCreditCheckout(body: Record<string, unknown>): Promise<CreditPaymentCheckoutResponse> {
    const { data, error } = await this.supabaseService.client.functions.invoke(
      'infinitepay-credit-checkout',
      { body }
    );

    if (error) {
      let message = error.message || 'Não foi possível iniciar o pagamento.';
      if (error instanceof FunctionsHttpError) {
        try {
          const body = await error.context.json();
          message = body?.error || body?.message || message;
          if (body?.step) message = `${body.step}: ${message}`;
        } catch {
          // Usa a mensagem retornada pelo cliente se o corpo não for JSON.
        }
      }
      throw new Error(this.paymentErrorMessage(message));
    }

    const totalAmount = Number(data?.total_amount);
    if (!data?.success || !data?.payment_id || !data?.order_nsu ||
        !data?.checkout_url || !Number.isSafeInteger(totalAmount) || totalAmount <= 0) {
      throw new Error(data?.error || 'A InfinitePay não retornou um link de pagamento válido.');
    }

    return {
      success: true,
      payment_id: data.payment_id,
      order_nsu: data.order_nsu,
      checkout_url: data.checkout_url,
      total_amount: totalAmount,
      reused: data.reused === true
    };
  }

  private async requireAuthenticatedUser(): Promise<void> {
    const { data, error } = await this.supabaseService.client.auth.getUser();
    if (error || !data.user) {
      throw new Error('Sua sessão não está autenticada. Entre novamente para consultar seu fiado.');
    }
  }

  private isMissingCheckoutUrlColumn(error: { code?: string; message: string }): boolean {
    const message = error.message.toLocaleLowerCase('pt-BR');
    return message.includes('checkout_url') && (
      error.code === '42703' || error.code === 'PGRST204' ||
      message.includes('does not exist') || message.includes('could not find')
    );
  }

  private paymentErrorMessage(message: string): string {
    const normalized = message.toLocaleLowerCase('pt-BR');
    if (normalized.includes('column reference') && normalized.includes('ambiguous') && normalized.includes('total_amount')) {
      return 'O checkout encontrou uma referência SQL ambígua a total_amount na função do Supabase. É necessário corrigir essa consulta no backend antes de tentar novamente.';
    }
    if (normalized.includes('jwt') || normalized.includes('não autenticado') ||
        normalized.includes('unauthorized') || normalized.includes('sessão')) {
      return 'Sua sessão expirou. Entre novamente para continuar o pagamento.';
    }
    if (normalized.includes('saldo') || normalized.includes('insufficient') ||
        normalized.includes('excede') || normalized.includes('exceeds')) {
      return 'O valor solicitado excede o saldo disponível. Atualize seu fiado e tente novamente.';
    }
    if (normalized.includes('pendente') || normalized.includes('pending')) {
      return 'O pagamento está sendo atualizado. Aguarde alguns segundos e tente retomar novamente.';
    }
    return message || 'Não foi possível iniciar o pagamento.';
  }
}
