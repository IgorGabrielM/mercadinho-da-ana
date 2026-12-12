import { Injectable } from '@angular/core';
import { SupabaseService } from '../../../core/services/supabase.service';

export interface DashboardOrder {
  id: string;
  order_nsu: string;
  employee_id: string | null;
  status: string;
  total_amount: number;
  created_at: string;
}

export interface DashboardPayment {
  id: string;
  order_id: string;
  status: string;
  amount: number;
  paid_amount: number | null;
  capture_method: string | null;
  created_at: string;
}

export interface DashboardProduct {
  id: string;
  name: string;
  stock_quantity: number;
}

export interface DashboardCreditPurchase { id: string; order_id: string; purchase_date: string; due_date: string; total_amount: number; }
export interface DashboardCreditAllocation { id: string; payment_id: string; credit_purchase_id: string; amount: number; }
export interface DashboardCreditPayment { id: string; status: string | null; }

@Injectable({ providedIn: 'root' })
export class AdminDashboardService {
  constructor(private readonly supabaseService: SupabaseService) {}

  async load(from: string, to: string): Promise<{
    orders: DashboardOrder[];
    payments: DashboardPayment[];
    paymentOrderEmployees: Record<string, string | null>;
    creditPurchases: DashboardCreditPurchase[];
    creditAllocations: DashboardCreditAllocation[];
    creditPayments: DashboardCreditPayment[];
    products: DashboardProduct[];
  }> {
    const start = new Date(`${from}T00:00:00`).toISOString();
    const end = new Date(`${to}T23:59:59.999`).toISOString();
    const client = this.supabaseService.client;

    const [orders, payments, creditPurchases, products] = await Promise.all([
      client.from('orders')
        .select('id, order_nsu, employee_id, status, total_amount, created_at')
        .gte('created_at', start).lte('created_at', end)
        .order('created_at', { ascending: false }),
      client.from('payments')
        .select('id, order_id, status, amount, paid_amount, capture_method, created_at')
        .gte('created_at', start).lte('created_at', end)
        .order('created_at', { ascending: false }),
      client.from('credit_purchases')
        .select('id, order_id, purchase_date, due_date, total_amount')
        .gte('purchase_date', from).lte('purchase_date', to),
      client.from('products')
        .select('id, name, stock_quantity')
        .eq('is_active', true).order('stock_quantity', { ascending: true })
    ]);

    if (orders.error) throw new Error(`Vendas: ${orders.error.message}`);
    if (payments.error) throw new Error(`Pagamentos: ${payments.error.message}`);
    if (creditPurchases.error) throw new Error(`Compras no fiado: ${creditPurchases.error.message}`);
    if (products.error) throw new Error(`Estoque: ${products.error.message}`);

    const paymentOrderIds = [...new Set((payments.data ?? []).map((payment) => payment.order_id).filter(Boolean))];
    let paymentOrderEmployees: Record<string, string | null> = {};
    if (paymentOrderIds.length) {
      const { data, error } = await client.from('orders').select('id, employee_id').in('id', paymentOrderIds);
      if (error) throw new Error(`Origem dos pagamentos: ${error.message}`);
      paymentOrderEmployees = Object.fromEntries((data ?? []).map((order) => [order.id, order.employee_id ?? null]));
    }

    const creditPurchaseIds = (creditPurchases.data ?? []).map((purchase) => purchase.id);
    let creditAllocations: DashboardCreditAllocation[] = [];
    let creditPayments: DashboardCreditPayment[] = [];
    if (creditPurchaseIds.length) {
      const { data, error } = await client.from('credit_payment_allocations')
        .select('id, payment_id, credit_purchase_id, amount')
        .in('credit_purchase_id', creditPurchaseIds);
      if (error) throw new Error(`Alocações do fiado: ${error.message}`);
      creditAllocations = (data ?? []) as DashboardCreditAllocation[];

      const paymentIds = [...new Set(creditAllocations.map((allocation) => allocation.payment_id))];
      if (paymentIds.length) {
        const { data: paymentsData, error: paymentsError } = await client.from('credit_payments')
          .select('id, status').in('id', paymentIds);
        if (paymentsError) throw new Error(`Pagamentos do fiado: ${paymentsError.message}`);
        creditPayments = (paymentsData ?? []) as DashboardCreditPayment[];
      }
    }

    return {
      orders: (orders.data ?? []) as DashboardOrder[],
      payments: (payments.data ?? []) as DashboardPayment[],
      paymentOrderEmployees,
      creditPurchases: (creditPurchases.data ?? []).map((purchase) => ({ ...purchase, total_amount: Number(purchase.total_amount) })) as DashboardCreditPurchase[],
      creditAllocations: creditAllocations.map((allocation) => ({ ...allocation, amount: Number(allocation.amount) })),
      creditPayments,
      products: (products.data ?? []) as DashboardProduct[]
    };
  }
}
