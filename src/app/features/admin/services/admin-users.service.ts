import { Injectable } from '@angular/core';
import { SupabaseService } from '../../../core/services/supabase.service';
import { UserProfile } from '../../auth/services/auth.service';

export interface AdminCreditPayment {
  id: string;
  amount: number;
  status: string | null;
  payment_date: string;
  payment_method: string | null;
  notes: string | null;
}

export interface AdminCreditAllocation {
  id: string;
  payment_id: string;
  credit_purchase_id: string;
  amount: number;
}

export interface AdminCreditOrderItem {
  id: string;
  order_id: string;
  product_name: string;
  unit_price: number;
  quantity: number;
  subtotal: number;
}

export interface AdminCreditPurchase {
  id: string;
  order_id: string;
  purchase_date: string;
  due_date: string;
  total_amount: number;
}

export interface AdminUserCreditLedger {
  purchases: AdminCreditPurchase[];
  payments: AdminCreditPayment[];
  allocations: AdminCreditAllocation[];
  items: AdminCreditOrderItem[];
}

@Injectable({ providedIn: 'root' })
export class AdminUsersService {
  constructor(private readonly supabaseService: SupabaseService) {}

  async listUsers(): Promise<UserProfile[]> {
    const { data, error } = await this.supabaseService.client
      .from('profiles')
      .select('id, full_name, phone, role, is_active')
      .order('full_name');

    if (error) throw new Error(error.message || 'Não foi possível carregar os usuários.');
    return (data ?? []) as UserProfile[];
  }

  async loadUserCreditLedger(userId: string): Promise<AdminUserCreditLedger> {
    const client = this.supabaseService.client;
    const [purchasesResult, paymentsResult] = await Promise.all([
      client.from('credit_purchases')
        .select('id, order_id, purchase_date, due_date, total_amount')
        .eq('employee_id', userId)
        .order('purchase_date', { ascending: false }),
      client.from('credit_payments')
        .select('id, amount, status, payment_date, payment_method, notes')
        .eq('employee_id', userId)
        .order('payment_date', { ascending: false })
    ]);

    if (purchasesResult.error) throw new Error(`Compras no fiado: ${purchasesResult.error.message}`);
    if (paymentsResult.error) throw new Error(`Pagamentos do fiado: ${paymentsResult.error.message}`);

    const purchases = (purchasesResult.data ?? []).map((purchase) => ({
      ...purchase,
      total_amount: Number(purchase.total_amount)
    })) as AdminCreditPurchase[];
    const purchaseIds = purchases.map((purchase) => purchase.id);
    const orderIds = [...new Set(purchases.map((purchase) => purchase.order_id))];

    const [allocationsResult, itemsResult] = await Promise.all([
      purchaseIds.length
        ? client.from('credit_payment_allocations')
          .select('id, payment_id, credit_purchase_id, amount')
          .in('credit_purchase_id', purchaseIds)
        : Promise.resolve({ data: [], error: null }),
      orderIds.length
        ? client.from('order_items')
          .select('id, order_id, product_name, unit_price, quantity, subtotal')
          .in('order_id', orderIds)
        : Promise.resolve({ data: [], error: null })
    ]);

    if (allocationsResult.error) throw new Error(`Alocações do fiado: ${allocationsResult.error.message}`);
    if (itemsResult.error) throw new Error(`Itens das compras: ${itemsResult.error.message}`);

    return {
      purchases,
      payments: (paymentsResult.data ?? []).map((payment) => ({
        ...payment,
        amount: Number(payment.amount)
      })) as AdminCreditPayment[],
      allocations: (allocationsResult.data ?? []).map((allocation) => ({
        ...allocation,
        amount: Number(allocation.amount)
      })) as AdminCreditAllocation[],
      items: (itemsResult.data ?? []).map((item) => ({
        ...item,
        unit_price: Number(item.unit_price),
        quantity: Number(item.quantity),
        subtotal: Number(item.subtotal)
      })) as AdminCreditOrderItem[]
    };
  }

  async updateRole(userId: string, role: UserProfile['role']): Promise<void> {
    const { data, error } = await this.supabaseService.client
      .from('profiles')
      .update({ role })
      .eq('id', userId)
      .select('id, role')
      .maybeSingle();

    if (error) throw new Error(error.message || 'Não foi possível alterar o perfil.');
    if (!data) throw new Error('O perfil não foi alterado. Verifique se a migração de permissões foi aplicada e se sua conta é administradora.');
  }

  async setActive(userId: string, isActive: boolean): Promise<void> {
    const { data, error } = await this.supabaseService.client
      .from('profiles')
      .update({ is_active: isActive })
      .eq('id', userId)
      .select('id')
      .maybeSingle();

    if (error) throw new Error(error.message || 'Não foi possível atualizar o acesso.');
    if (!data) throw new Error('O acesso não foi alterado. Verifique se a migração de permissões foi aplicada e se sua conta é administradora.');
  }
}
