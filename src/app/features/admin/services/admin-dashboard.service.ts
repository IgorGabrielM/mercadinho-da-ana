import { Injectable } from '@angular/core';
import { SupabaseService } from '../../../core/services/supabase.service';

export interface DashboardOrder {
  id: string;
  order_nsu: string;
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

@Injectable({ providedIn: 'root' })
export class AdminDashboardService {
  constructor(private readonly supabaseService: SupabaseService) {}

  async load(from: string, to: string): Promise<{
    orders: DashboardOrder[];
    payments: DashboardPayment[];
    orderPayments: DashboardPayment[];
    products: DashboardProduct[];
  }> {
    const start = new Date(`${from}T00:00:00`).toISOString();
    const end = new Date(`${to}T23:59:59.999`).toISOString();
    const client = this.supabaseService.client;

    const [orders, payments, products] = await Promise.all([
      client.from('orders')
        .select('id, order_nsu, status, total_amount, created_at')
        .gte('created_at', start).lte('created_at', end)
        .order('created_at', { ascending: false }),
      client.from('payments')
        .select('id, order_id, status, amount, paid_amount, capture_method, created_at')
        .gte('created_at', start).lte('created_at', end)
        .order('created_at', { ascending: false }),
      client.from('products')
        .select('id, name, stock_quantity')
        .eq('is_active', true).order('stock_quantity', { ascending: true })
    ]);

    if (orders.error) throw new Error(`Vendas: ${orders.error.message}`);
    if (payments.error) throw new Error(`Pagamentos: ${payments.error.message}`);
    if (products.error) throw new Error(`Estoque: ${products.error.message}`);

    const orderIds = (orders.data ?? []).map((order) => order.id);
    let orderPayments: DashboardPayment[] = [];
    if (orderIds.length) {
      const { data, error } = await client.from('payments')
        .select('id, order_id, status, amount, paid_amount, capture_method, created_at')
        .in('order_id', orderIds);
      if (error) throw new Error(`Saldos: ${error.message}`);
      orderPayments = (data ?? []) as DashboardPayment[];
    }

    return {
      orders: (orders.data ?? []) as DashboardOrder[],
      payments: (payments.data ?? []) as DashboardPayment[],
      orderPayments,
      products: (products.data ?? []) as DashboardProduct[]
    };
  }
}
