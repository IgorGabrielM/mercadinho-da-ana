import { CommonModule } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { HistoryCreditPayment, HistoryOrderItem, PurchaseHistoryData, PurchaseHistoryService } from '../../services/purchase-history.service';

type Filter = 'all' | 'pix' | 'credit' | 'pending' | 'paid' | 'cancelled';
interface PurchaseRow {
  id: string; orderId: string; reference: string; date: string; total: number; kind: 'pix' | 'credit';
  status: string; paymentStatus: string; paid: number; balance: number; dueDate: string | null;
  items: HistoryOrderItem[]; creditPayments: { payment: HistoryCreditPayment; amount: number }[];
}

@Component({
  selector: 'app-purchase-history-page', standalone: true, imports: [CommonModule],
  templateUrl: './purchase-history.html', styleUrl: './purchase-history.css'
})
export class PurchaseHistoryPage {
  private readonly service = inject(PurchaseHistoryService);
  protected readonly loading = signal(true);
  protected readonly error = signal('');
  protected readonly filter = signal<Filter>('all');
  protected readonly fromDate = signal('');
  protected readonly toDate = signal('');
  protected readonly expandedId = signal('');
  protected readonly purchases = signal<PurchaseRow[]>([]);

  protected readonly visiblePurchases = computed(() => this.purchases().filter((purchase) => {
    const filter = this.filter();
    const date = purchase.date.slice(0, 10);
    if (filter === 'pix' && purchase.kind !== 'pix') return false;
    if (filter === 'credit' && purchase.kind !== 'credit') return false;
    if (filter === 'pending' && purchase.balance <= 0) return false;
    if (filter === 'paid' && purchase.balance > 0) return false;
    if (filter === 'cancelled' && purchase.status !== 'cancelled') return false;
    return (!this.fromDate() || date >= this.fromDate()) && (!this.toDate() || date <= this.toDate());
  }));
  protected readonly totalCount = computed(() => this.purchases().length);
  protected readonly totalBought = computed(() => this.purchases().filter((p) => p.status !== 'cancelled').reduce((sum, p) => sum + p.total, 0));
  protected readonly totalPaid = computed(() => this.purchases().filter((p) => p.status !== 'cancelled').reduce((sum, p) => sum + p.paid, 0));
  protected readonly totalPending = computed(() => this.purchases().filter((p) => p.status !== 'cancelled').reduce((sum, p) => sum + p.balance, 0));

  constructor() { void this.refresh(); }

  protected async refresh(): Promise<void> {
    this.loading.set(true); this.error.set('');
    try { this.purchases.set(this.buildPurchases(await this.service.load())); }
    catch (error) { this.error.set(error instanceof Error ? error.message : 'Não foi possível carregar o histórico.'); }
    finally { this.loading.set(false); }
  }

  protected setFilter(value: Filter): void { this.filter.set(value); }
  protected toggle(id: string): void { this.expandedId.set(this.expandedId() === id ? '' : id); }
  protected money(cents: number): string { return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100); }
  protected date(value: string): string { return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(value)); }
  protected dateOnly(value: string): string { return new Intl.DateTimeFormat('pt-BR').format(new Date(`${value}T12:00:00`)); }
  protected filterOptions: { label: string; value: Filter }[] = [
    { label: 'Todas', value: 'all' }, { label: 'Pix', value: 'pix' }, { label: 'Fiado', value: 'credit' },
    { label: 'Pendentes', value: 'pending' }, { label: 'Pagas', value: 'paid' }, { label: 'Canceladas', value: 'cancelled' }
  ];

  private buildPurchases(data: PurchaseHistoryData): PurchaseRow[] {
    const creditOrderIds = new Set(data.creditPurchases.map((row) => row.order_id));
    const itemsByOrder = this.group(data.orderItems, (row) => row.order_id);
    const paymentsByOrder = this.group(data.payments, (row) => row.order_id);
    const creditPaid = new Map<string, number>();
    const creditPayments: Map<string, { payment: HistoryCreditPayment; amount: number }[]> = new Map();
    const paymentById = new Map(data.creditPayments.map((row) => [row.id, row]));
    for (const allocation of data.allocations) {
      const payment = paymentById.get(allocation.payment_id);
      if (!payment) continue;
      if ((payment.status ?? '').toLowerCase() === 'paid') creditPaid.set(allocation.credit_purchase_id, (creditPaid.get(allocation.credit_purchase_id) ?? 0) + allocation.amount);
      const current = creditPayments.get(allocation.credit_purchase_id) ?? [];
      current.push({ payment, amount: allocation.amount }); creditPayments.set(allocation.credit_purchase_id, current);
    }

    const creditRows: PurchaseRow[] = data.creditPurchases.map((purchase) => {
      const order = data.orders.find((row) => row.id === purchase.order_id);
      const paid = Math.min(purchase.total_amount, creditPaid.get(purchase.id) ?? 0);
      return { id: `credit-${purchase.id}`, orderId: purchase.order_id, reference: order?.order_nsu || purchase.order_id,
        date: purchase.purchase_date, total: purchase.total_amount, kind: 'credit',
        status: (order?.status ?? 'paid').toLowerCase(), paymentStatus: paid >= purchase.total_amount ? 'paid' : paid > 0 ? 'partial' : 'pending',
        paid, balance: Math.max(0, purchase.total_amount - paid), dueDate: purchase.due_date,
        items: itemsByOrder.get(purchase.order_id) ?? [], creditPayments: creditPayments.get(purchase.id) ?? [] };
    });
    const pixRows: PurchaseRow[] = data.orders.filter((order) => !creditOrderIds.has(order.id)).map((order) => {
      const orderPayments = paymentsByOrder.get(order.id) ?? [];
      const paid = Math.min(order.total_amount, orderPayments.filter((payment) => (payment.status ?? '').toLowerCase() === 'paid')
        .reduce((sum, payment) => sum + (payment.paid_amount ?? payment.amount ?? 0), 0));
      const status = order.status.toLowerCase();
      const cancelled = ['cancelled', 'canceled'].includes(status);
      return { id: `pix-${order.id}`, orderId: order.id, reference: order.order_nsu || order.id, date: order.created_at,
        total: order.total_amount, kind: 'pix', status: cancelled ? 'cancelled' : status,
        paymentStatus: paid >= order.total_amount ? 'paid' : paid > 0 ? 'partial' : cancelled ? 'cancelled' : 'pending',
        paid, balance: cancelled ? 0 : Math.max(0, order.total_amount - paid), dueDate: null,
        items: itemsByOrder.get(order.id) ?? [], creditPayments: [] };
    });
    return [...creditRows, ...pixRows].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }

  private group<T>(items: T[], key: (item: T) => string): Map<string, T[]> {
    const result = new Map<string, T[]>();
    for (const item of items) { const id = key(item); result.set(id, [...(result.get(id) ?? []), item]); }
    return result;
  }
}
