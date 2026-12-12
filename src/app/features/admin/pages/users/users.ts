import { CommonModule } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService, UserProfile } from '../../../auth/services/auth.service';
import {
  AdminCreditPayment,
  AdminCreditOrderItem,
  AdminCreditPurchase,
  AdminUserCreditLedger,
  AdminUsersService
} from '../../services/admin-users.service';

interface AdminCreditPurchaseView extends AdminCreditPurchase {
  paid_amount: number;
  pending_amount: number;
  balance: number;
  items: AdminCreditOrderItem[];
  payments: {
    id: string;
    payment_date: string;
    payment_method: string | null;
    notes: string | null;
    status: string | null;
    allocated_amount: number;
  }[];
}

@Component({
  selector: 'app-admin-users',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './users.html',
  styleUrl: './users.css'
})
export class AdminUsersPage {
  private readonly auth = inject(AuthService);
  private readonly usersService = inject(AdminUsersService);
  private readonly router = inject(Router);

  protected readonly users = signal<UserProfile[]>([]);
  protected readonly loading = signal(true);
  protected readonly busyUserId = signal<string | null>(null);
  protected readonly expandedUserId = signal<string | null>(null);
  protected readonly creditLedgers = signal<Record<string, AdminUserCreditLedger>>({});
  protected readonly creditLoadingUserId = signal<string | null>(null);
  protected readonly creditErrorUserId = signal<string | null>(null);
  protected readonly creditError = signal('');
  protected readonly currentUserId = signal<string | null>(null);
  protected readonly errorMessage = signal('');

  constructor() {
    void this.load();
  }

  private async load(): Promise<void> {
    this.loading.set(true);
    this.errorMessage.set('');
    try {
      const current = await this.auth.getCurrentUser();
      if (!current) {
        await this.router.navigate(['/login']);
        return;
      }
      this.currentUserId.set(current.id);
      const role = await this.auth.getCurrentUserRole();
      if (role !== 'admin') {
        await this.router.navigate(['/login']);
        return;
      }
      this.users.set(await this.usersService.listUsers());
    } catch (error) {
      this.errorMessage.set(error instanceof Error ? error.message : 'Não foi possível carregar os usuários.');
    } finally {
      this.loading.set(false);
    }
  }

  protected async changeRole(user: UserProfile, role: UserProfile['role']): Promise<void> {
    if (this.isSelf(user)) return;
    await this.perform(user, async () => {
      await this.usersService.updateRole(user.id, role);
      this.users.update((items) => items.map((item) => item.id === user.id ? { ...item, role } : item));
      if (role === 'admin' && this.expandedUserId() === user.id) this.expandedUserId.set(null);
    });
  }

  protected async toggleActive(user: UserProfile): Promise<void> {
    if (this.isSelf(user)) return;
    const isActive = !user.is_active;
    await this.perform(user, async () => {
      await this.usersService.setActive(user.id, isActive);
      this.users.update((items) => items.map((item) => item.id === user.id ? { ...item, is_active: isActive } : item));
    });
  }

  private async perform(user: UserProfile, action: () => Promise<void>): Promise<void> {
    this.busyUserId.set(user.id);
    this.errorMessage.set('');
    try { await action(); }
    catch (error) { this.errorMessage.set(error instanceof Error ? error.message : 'Não foi possível atualizar o usuário.'); }
    finally { this.busyUserId.set(null); }
  }

  protected toggleExpanded(userId: string): void {
    if (this.expandedUserId() === userId) {
      this.expandedUserId.set(null);
      return;
    }
    this.expandedUserId.set(userId);
    if (!Object.hasOwn(this.creditLedgers(), userId)) void this.loadCreditLedger(userId);
  }

  protected async loadCreditLedger(userId: string, retry = false): Promise<void> {
    if (this.creditLoadingUserId() === userId) return;
    if (!retry && Object.hasOwn(this.creditLedgers(), userId)) return;
    this.creditLoadingUserId.set(userId);
    if (this.expandedUserId() === userId) {
      this.creditErrorUserId.set(null);
      this.creditError.set('');
    }
    try {
      const ledger = await this.usersService.loadUserCreditLedger(userId);
      this.creditLedgers.update((current) => ({ ...current, [userId]: ledger }));
    } catch (error) {
      if (this.expandedUserId() === userId) {
        this.creditErrorUserId.set(userId);
        this.creditError.set(error instanceof Error ? error.message : 'Não foi possível carregar o fiado deste usuário.');
      }
    } finally {
      if (this.creditLoadingUserId() === userId) this.creditLoadingUserId.set(null);
    }
  }

  protected creditPurchases(userId: string): AdminCreditPurchaseView[] {
    const ledger = this.creditLedgers()[userId];
    if (!ledger) return [];

    const paymentsById = new Map(ledger.payments.map((payment) => [payment.id, payment]));
    return ledger.purchases.map((purchase) => {
      const linked = ledger.allocations
        .filter((allocation) => allocation.credit_purchase_id === purchase.id)
        .map((allocation) => ({ payment: paymentsById.get(allocation.payment_id), amount: allocation.amount }))
        .filter((entry): entry is { payment: AdminCreditPayment; amount: number } => !!entry.payment)
        .sort((first, second) => second.payment.payment_date.localeCompare(first.payment.payment_date));
      const paidAmount = linked
        .filter((entry) => (entry.payment.status ?? '').toLowerCase() === 'paid')
        .reduce((sum, entry) => sum + entry.amount, 0);
      const pendingAmount = linked
        .filter((entry) => (entry.payment.status ?? '').toLowerCase() === 'pending')
        .reduce((sum, entry) => sum + entry.amount, 0);

      return {
        ...purchase,
        paid_amount: Math.min(purchase.total_amount, paidAmount),
        pending_amount: pendingAmount,
        balance: Math.max(0, purchase.total_amount - paidAmount),
        items: ledger.items.filter((item) => item.order_id === purchase.order_id),
        payments: linked.map(({ payment, amount }) => ({
          id: payment.id,
          payment_date: payment.payment_date,
          payment_method: payment.payment_method,
          notes: payment.notes,
          status: payment.status,
          allocated_amount: amount
        }))
      };
    });
  }

  protected creditTotal(userId: string, key: 'total_amount' | 'paid_amount' | 'balance'): number {
    return this.creditPurchases(userId).reduce((sum, purchase) => sum + purchase[key], 0);
  }

  protected formatCreditMoney(cents: number): string {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100);
  }

  protected formatCreditDate(value: string): string {
    const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    const date = dateOnly
      ? new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]))
      : new Date(value);
    if (Number.isNaN(date.getTime())) return value;
    return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short' }).format(date);
  }

  protected creditStatus(purchase: AdminCreditPurchaseView): string {
    if (purchase.balance <= 0) return 'Quitado';
    if (purchase.paid_amount > 0) return 'Parcial';
    return 'Em aberto';
  }

  protected creditPaymentStatus(status: string | null): string {
    switch ((status ?? '').toLowerCase()) {
      case 'paid': return 'Confirmado';
      case 'pending': return 'Aguardando confirmação';
      case 'failed': return 'Falhou';
      case 'cancelled':
      case 'canceled': return 'Cancelado';
      default: return status || 'Status indisponível';
    }
  }

  protected isSelf(user: UserProfile): boolean { return user.id === this.currentUserId(); }
}
