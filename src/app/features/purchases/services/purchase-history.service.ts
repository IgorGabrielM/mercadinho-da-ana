import { Injectable } from '@angular/core';
import { SupabaseService } from '../../../core/services/supabase.service';

export interface HistoryOrderItem {
  id: string;
  order_id: string;
  product_name: string;
  unit_price: number;
  quantity: number;
  subtotal: number;
}

export interface HistoryPayment {
  id: string;
  order_id: string;
  provider: string | null;
  amount: number;
  paid_amount: number | null;
  status: string | null;
  transaction_nsu: string | null;
  created_at: string;
}

export interface HistoryCreditPayment {
  id: string;
  employee_id: string;
  amount: number;
  payment_date: string;
  payment_method: string | null;
  status: string | null;
  order_nsu: string | null;
  transaction_nsu: string | null;
  created_at: string;
}

export interface HistoryAllocation {
  id: string;
  payment_id: string;
  credit_purchase_id: string;
  amount: number;
}

export interface PurchaseHistoryData {
  orders: { id: string; order_nsu: string | null; total_amount: number; status: string; created_at: string }[];
  creditPurchases: { id: string; order_id: string; purchase_date: string; due_date: string; total_amount: number }[];
  orderItems: HistoryOrderItem[];
  payments: HistoryPayment[];
  creditPayments: HistoryCreditPayment[];
  allocations: HistoryAllocation[];
}

@Injectable({ providedIn: 'root' })
export class PurchaseHistoryService {
  constructor(private readonly supabase: SupabaseService) {}

  async load(): Promise<PurchaseHistoryData> {
    const client = this.supabase.client;
    const { data: { user }, error: authError } = await client.auth.getUser();
    if (authError || !user) throw new Error('Sua sessão expirou. Entre novamente para consultar suas compras.');

    const [ordersResult, creditResult, creditPaymentsResult] = await Promise.all([
      client.from('orders').select('id, order_nsu, total_amount, status, created_at')
        .eq('employee_id', user.id).order('created_at', { ascending: false }),
      client.from('credit_purchases').select('id, order_id, purchase_date, due_date, total_amount')
        .eq('employee_id', user.id).order('purchase_date', { ascending: false }),
      client.from('credit_payments').select('id, employee_id, amount, payment_date, payment_method, status, order_nsu, transaction_nsu, created_at')
        .eq('employee_id', user.id).order('payment_date', { ascending: false })
    ]);
    if (ordersResult.error) throw new Error(`Pedidos: ${ordersResult.error.message}`);
    if (creditResult.error) throw new Error(`Compras no fiado: ${creditResult.error.message}`);
    if (creditPaymentsResult.error) throw new Error(`Pagamentos do fiado: ${creditPaymentsResult.error.message}`);

    const orders = (ordersResult.data ?? []).map((row) => ({ ...row, total_amount: Number(row.total_amount) }));
    const creditPurchases = (creditResult.data ?? []).map((row) => ({ ...row, total_amount: Number(row.total_amount) }));
    const orderIds = [...new Set([...orders.map((row) => row.id), ...creditPurchases.map((row) => row.order_id)])];
    const creditPurchaseIds = creditPurchases.map((row) => row.id);

    const [itemsResult, paymentsResult, allocationsResult] = await Promise.all([
      orderIds.length ? client.from('order_items').select('id, order_id, product_name, unit_price, quantity, subtotal')
        .in('order_id', orderIds) : Promise.resolve({ data: [], error: null }),
      orderIds.length ? client.from('payments').select('id, order_id, provider, amount, paid_amount, status, transaction_nsu, created_at')
        .in('order_id', orderIds) : Promise.resolve({ data: [], error: null }),
      creditPurchaseIds.length ? client.from('credit_payment_allocations').select('id, payment_id, credit_purchase_id, amount')
        .in('credit_purchase_id', creditPurchaseIds) : Promise.resolve({ data: [], error: null })
    ]);
    if (itemsResult.error) throw new Error(`Itens dos pedidos: ${itemsResult.error.message}`);
    if (paymentsResult.error) throw new Error(`Pagamentos dos pedidos: ${paymentsResult.error.message}`);
    if (allocationsResult.error) throw new Error(`Alocações do fiado: ${allocationsResult.error.message}`);

    return {
      orders,
      creditPurchases,
      orderItems: (itemsResult.data ?? []).map((row) => ({ ...row, unit_price: Number(row.unit_price), quantity: Number(row.quantity), subtotal: Number(row.subtotal) })) as HistoryOrderItem[],
      payments: (paymentsResult.data ?? []).map((row) => ({ ...row, amount: Number(row.amount), paid_amount: row.paid_amount === null ? null : Number(row.paid_amount) })) as HistoryPayment[],
      creditPayments: (creditPaymentsResult.data ?? []).map((row) => ({ ...row, amount: Number(row.amount) })) as HistoryCreditPayment[],
      allocations: (allocationsResult.data ?? []).map((row) => ({ ...row, amount: Number(row.amount) })) as HistoryAllocation[]
    };
  }
}
