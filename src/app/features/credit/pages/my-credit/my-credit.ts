import { CommonModule } from '@angular/common';
import { Component, computed, HostListener, inject, signal } from '@angular/core';
import { CreditOrderItem, CreditPayment, CreditPaymentAllocation, CreditPaymentAllocationInput, CreditPurchase, CreditService } from '../../services/credit.service';

interface DueGroup {
  dueDate: string;
  purchases: CreditPurchase[];
  originalAmount: number;
  paidAmount: number;
  balance: number;
}

type PurchaseStatus = 'paid' | 'partial' | 'pending';

@Component({
  selector: 'app-my-credit-page',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './my-credit.html'
})
export class MyCreditPage {
  private readonly creditService = inject(CreditService);
  private readonly checkoutReturnKey = 'mercadinho-credit-checkout-return';
  private readonly checkoutPaymentIdKey = 'mercadinho-credit-payment-id';
  private readonly checkoutUrlKey = 'mercadinho-credit-checkout-url';
  private returnStatusCheckStarted = false;

  protected readonly loading = signal(true);
  protected readonly errorMessage = signal('');
  protected readonly paymentError = signal('');
  protected readonly paymentNotice = signal('');
  protected readonly paymentBusy = signal(false);
  protected readonly pendingCheckoutUrl = signal<string | null>(null);
  protected readonly selectedPurchases = signal<Record<string, true>>({});
  protected readonly detailError = signal('');
  protected readonly purchases = signal<CreditPurchase[]>([]);
  protected readonly payments = signal<CreditPayment[]>([]);
  protected readonly allocations = signal<CreditPaymentAllocation[]>([]);
  protected readonly paidAmounts = computed(() => {
    const amounts = new Map<string, number>();
    const paidPaymentIds = new Set(this.payments()
      .filter((payment) => (payment.status ?? '').toLocaleLowerCase('pt-BR') === 'paid')
      .map((payment) => payment.id));
    for (const allocation of this.allocations()) {
      if (!paidPaymentIds.has(allocation.payment_id)) continue;
      amounts.set(allocation.credit_purchase_id, (amounts.get(allocation.credit_purchase_id) ?? 0) + allocation.amount);
    }
    return amounts;
  });
  protected readonly reservedAmounts = computed(() => {
    const pendingPaymentIds = new Set(this.payments()
      .filter((payment) => (payment.status ?? '').toLocaleLowerCase('pt-BR') === 'pending')
      .map((payment) => payment.id));
    const amounts = new Map<string, number>();
    for (const allocation of this.allocations()) {
      if (!pendingPaymentIds.has(allocation.payment_id)) continue;
      amounts.set(allocation.credit_purchase_id, (amounts.get(allocation.credit_purchase_id) ?? 0) + allocation.amount);
    }
    return amounts;
  });
  protected readonly selectedPurchase = signal<CreditPurchase | null>(null);
  protected readonly selectedItems = signal<CreditOrderItem[]>([]);
  protected readonly detailLoading = signal(false);

  constructor() {
    const paymentId = this.consumeCheckoutReturnId();
    if (paymentId) {
      this.returnStatusCheckStarted = true;
      this.paymentNotice.set('Voltando do checkout. Conferindo o status atualizado do pagamento…');
      void this.load().then(() => this.showReturnedPaymentStatus(paymentId));
    } else {
      void this.load();
    }
  }

  @HostListener('window:pageshow')
  protected onPageShow(): void {
    if (this.returnStatusCheckStarted) return;
    const paymentId = this.consumeCheckoutReturnId();
    if (!paymentId) return;
    this.returnStatusCheckStarted = true;
    this.paymentNotice.set('Voltando do checkout. Conferindo o status atualizado do pagamento…');
    void this.load().then(() => this.showReturnedPaymentStatus(paymentId));
  }

  private async load(): Promise<void> {
    this.loading.set(true);
    this.errorMessage.set('');
    try {
      const ledger = await this.creditService.loadMyCreditLedger();
      this.purchases.set(ledger.purchases);
      this.payments.set(ledger.payments);
      this.allocations.set(ledger.allocations);
      this.selectedPurchases.set({});
    } catch (error) {
      this.errorMessage.set(error instanceof Error ? error.message : 'Não foi possível carregar seu fiado.');
    } finally {
      this.loading.set(false);
    }
  }

  protected async refresh(): Promise<void> {
    await this.load();
  }

  protected paidAmount(purchase: CreditPurchase): number {
    return this.paidAmounts().get(purchase.id) ?? 0;
  }

  protected balance(purchase: CreditPurchase): number {
    return Math.max(0, purchase.total_amount - this.paidAmount(purchase));
  }

  protected pendingPaymentAmount(purchase: CreditPurchase): number {
    return this.reservedAmounts().get(purchase.id) ?? 0;
  }

  protected pendingCheckout(purchase: CreditPurchase): CreditPayment | null {
    const paymentById = new Map(this.payments()
      .filter((payment) => (payment.status ?? '').toLocaleLowerCase('pt-BR') === 'pending')
      .map((payment) => [payment.id, payment]));
    const allocations = this.allocations()
      .filter((allocation) => allocation.credit_purchase_id === purchase.id)
      .sort((first, second) => second.payment_id.localeCompare(first.payment_id));

    const pendingPayments = allocations
      .map((allocation) => paymentById.get(allocation.payment_id))
      .filter((payment): payment is CreditPayment => !!payment)
      .sort((first, second) => second.payment_date.localeCompare(first.payment_date));

    return pendingPayments[0] ?? null;
  }

  protected async resumePendingPayment(payment: CreditPayment): Promise<void> {
    if (this.paymentBusy() || (payment.status ?? '').toLocaleLowerCase('pt-BR') !== 'pending') return;
    this.paymentBusy.set(true);
    this.paymentError.set('');
    this.paymentNotice.set('Verificando o checkout pendente…');
    try {
      const result = await this.creditService.resumePendingPayment(payment.id);
      if (!this.isSecureCheckoutUrl(result.checkout_url)) {
        throw new Error('O checkout retornou um link inválido. Atualize seu fiado e tente novamente.');
      }
      this.paymentNotice.set(result.reused
        ? 'O link atual ainda está válido e será reutilizado. Um novo link com os dados atuais do cadastro poderá ser criado após a expiração.'
        : 'Novo link criado com os dados do seu cadastro. O pagamento só será confirmado após o webhook.');
      this.returnStatusCheckStarted = false;
      this.markCheckoutReturn(result.payment_id, result.checkout_url);
      window.location.assign(result.checkout_url);
    } catch (error) {
      this.paymentNotice.set('');
      this.paymentError.set(error instanceof Error ? error.message : 'Não foi possível retomar o pagamento. Tente novamente.');
    } finally {
      this.paymentBusy.set(false);
    }
  }

  protected async resumeSavedCheckout(): Promise<void> {
    const paymentId = this.readSavedCheckoutId();
    const payment = this.payments().find((item) => item.id === paymentId);
    if (payment) await this.resumePendingPayment(payment);
  }

  protected get totalOpen(): number {
    return this.purchases().reduce((sum, purchase) => sum + this.balance(purchase), 0);
  }

  protected get totalPaid(): number {
    return this.purchases().reduce((sum, purchase) => sum + this.paidAmount(purchase), 0);
  }

  protected get totalOverdue(): number {
    const today = this.todayKey();
    return this.purchases().reduce((sum, purchase) =>
      purchase.due_date.slice(0, 10) < today && this.balance(purchase) > 0
        ? sum + this.balance(purchase)
        : sum, 0);
  }

  protected get nextDueDate(): string | null {
    const today = this.todayKey();
    return this.purchases()
      .filter((purchase) => purchase.due_date.slice(0, 10) > today && this.balance(purchase) > 0)
      .map((purchase) => purchase.due_date.slice(0, 10))
      .sort((first, second) => first.localeCompare(second))[0] ?? null;
  }

  protected get nextDueBalance(): number {
    const nextDate = this.nextDueDate;
    if (!nextDate) return 0;
    return this.purchases()
      .filter((purchase) => purchase.due_date.slice(0, 10) === nextDate && this.balance(purchase) > 0)
      .reduce((sum, purchase) => sum + this.balance(purchase), 0);
  }

  protected get dueGroups(): DueGroup[] {
    const groups = new Map<string, CreditPurchase[]>();
    for (const purchase of this.purchases()) {
      const dueDate = purchase.due_date.slice(0, 10);
      groups.set(dueDate, [...(groups.get(dueDate) ?? []), purchase]);
    }

    return Array.from(groups, ([dueDate, purchases]) => ({
      dueDate,
      purchases,
      originalAmount: purchases.reduce((sum, purchase) => sum + purchase.total_amount, 0),
      paidAmount: purchases.reduce((sum, purchase) => sum + this.paidAmount(purchase), 0),
      balance: purchases.reduce((sum, purchase) => sum + this.balance(purchase), 0)
    })).sort((first, second) => first.dueDate.localeCompare(second.dueDate));
  }

  protected status(purchase: CreditPurchase): PurchaseStatus {
    const paid = this.paidAmount(purchase);
    if (this.balance(purchase) === 0) return 'paid';
    return paid > 0 ? 'partial' : 'pending';
  }

  protected isOverdue(purchase: CreditPurchase): boolean {
    return this.balance(purchase) > 0 && purchase.due_date.slice(0, 10) < this.todayKey();
  }

  protected isPaymentSelected(purchaseId: string): boolean {
    return Object.hasOwn(this.selectedPurchases(), purchaseId);
  }

  protected canSelectPurchase(purchase: CreditPurchase): boolean {
    return this.balance(purchase) > 0 && this.pendingPaymentAmount(purchase) === 0;
  }

  protected togglePurchasePayment(purchase: CreditPurchase, selected: boolean): void {
    this.paymentError.set('');
    this.selectedPurchases.update((selectedPurchases) => {
      const updated = { ...selectedPurchases };
      if (selected && this.canSelectPurchase(purchase)) {
        updated[purchase.id] = true;
      } else {
        delete updated[purchase.id];
      }
      return updated;
    });
  }

  protected isDueGroupSelected(group: DueGroup): boolean {
    const eligible = group.purchases.filter((purchase) => this.canSelectPurchase(purchase));
    return eligible.length > 0 && eligible.every((purchase) => this.isPaymentSelected(purchase.id));
  }

  protected hasAvailablePayments(group: DueGroup): boolean {
    return group.purchases.some((purchase) => this.canSelectPurchase(purchase));
  }

  protected toggleDueGroupPayments(group: DueGroup): void {
    const eligible = group.purchases.filter((purchase) => this.canSelectPurchase(purchase));
    if (!eligible.length) return;
    const shouldRemove = eligible.every((purchase) => this.isPaymentSelected(purchase.id));
    this.paymentError.set('');
    this.selectedPurchases.update((selectedPurchases) => {
      const updated = { ...selectedPurchases };
      for (const purchase of eligible) {
        if (shouldRemove) delete updated[purchase.id];
        else updated[purchase.id] = true;
      }
      return updated;
    });
  }

  protected get selectedPaymentTotal(): number {
    const purchasesById = new Map(this.purchases().map((purchase) => [purchase.id, purchase]));
    return Object.keys(this.selectedPurchases()).reduce((sum, purchaseId) => {
      const purchase = purchasesById.get(purchaseId);
      return sum + (purchase ? this.balance(purchase) : 0);
    }, 0);
  }

  protected get selectedPurchaseCount(): number {
    return Object.keys(this.selectedPurchases()).length;
  }

  protected get canStartPayment(): boolean {
    const purchaseIds = Object.keys(this.selectedPurchases());
    if (!purchaseIds.length) return false;
    const purchasesById = new Map(this.purchases().map((purchase) => [purchase.id, purchase]));
    return purchaseIds.every((purchaseId) => {
      const purchase = purchasesById.get(purchaseId);
      return !!purchase && this.canSelectPurchase(purchase);
    });
  }

  protected async startPayment(): Promise<void> {
    if (this.paymentBusy()) return;
    if (!this.canStartPayment) {
      if (!this.paymentError()) this.paymentError.set('Atualize os saldos e selecione ao menos uma compra disponível.');
      return;
    }

    const purchasesById = new Map(this.purchases().map((purchase) => [purchase.id, purchase]));
    const allocations: CreditPaymentAllocationInput[] = Object.keys(this.selectedPurchases())
      .map((credit_purchase_id) => ({
        credit_purchase_id,
        amount: this.balance(purchasesById.get(credit_purchase_id)!)
      }));
    this.paymentBusy.set(true);
    this.paymentError.set('');
    this.paymentNotice.set('');
    try {
      const result = await this.creditService.startPayment(allocations);
      this.paymentNotice.set(`Link criado para ${this.formatMoney(result.total_amount)}. O pagamento só será confirmado após a atualização pelo webhook.`);
      this.markCheckoutReturn(result.payment_id, result.checkout_url);
      window.location.assign(result.checkout_url);
    } catch (error) {
      this.paymentError.set(error instanceof Error ? error.message : 'Não foi possível iniciar o pagamento. Tente novamente.');
    } finally {
      this.paymentBusy.set(false);
    }
  }

  private consumeCheckoutReturnId(): string | null {
    try {
      const paymentId = sessionStorage.getItem(this.checkoutReturnKey);
      if (!paymentId) return null;
      if (!sessionStorage.getItem(this.checkoutPaymentIdKey)) {
        sessionStorage.setItem(this.checkoutPaymentIdKey, paymentId);
      }
      sessionStorage.removeItem(this.checkoutReturnKey);
      return paymentId;
    } catch {
      return null;
    }
  }

  private markCheckoutReturn(paymentId: string, checkoutUrl: string): void {
    this.savePendingCheckout(paymentId, checkoutUrl);
    try {
      sessionStorage.setItem(this.checkoutReturnKey, paymentId);
    } catch {
      // O redirecionamento ainda funciona; a página carrega os dados ao retornar.
    }
  }

  private savePendingCheckout(paymentId: string, checkoutUrl: string): void {
    try {
      sessionStorage.setItem(this.checkoutPaymentIdKey, paymentId);
      sessionStorage.setItem(this.checkoutUrlKey, checkoutUrl);
    } catch {
      // A URL persistida no banco ainda pode permitir retomar o checkout.
    }
    this.pendingCheckoutUrl.set(checkoutUrl);
  }

  private readSavedCheckoutId(): string | null {
    try {
      return sessionStorage.getItem(this.checkoutPaymentIdKey);
    } catch {
      return null;
    }
  }

  private readSavedCheckoutUrl(paymentId?: string): string | null {
    try {
      if (paymentId && sessionStorage.getItem(this.checkoutPaymentIdKey) !== paymentId) return null;
      const url = sessionStorage.getItem(this.checkoutUrlKey);
      return url && this.isSecureCheckoutUrl(url) ? url : null;
    } catch {
      return null;
    }
  }

  private clearSavedCheckout(): void {
    try {
      sessionStorage.removeItem(this.checkoutReturnKey);
      sessionStorage.removeItem(this.checkoutPaymentIdKey);
      sessionStorage.removeItem(this.checkoutUrlKey);
    } catch {
      // A limpeza da sessão não altera o status salvo no banco.
    }
    this.pendingCheckoutUrl.set(null);
  }

  private isSecureCheckoutUrl(value: string): boolean {
    try {
      return new URL(value).protocol === 'https:';
    } catch {
      return false;
    }
  }

  private checkoutUrlFor(payment: CreditPayment): string | null {
    const url = payment.checkout_url || this.readSavedCheckoutUrl(payment.id);
    return url && this.isSecureCheckoutUrl(url) ? url : null;
  }

  private showReturnedPaymentStatus(paymentId: string): void {
    this.selectedPurchases.set({});
    if (this.errorMessage()) {
      this.paymentNotice.set('Não foi possível atualizar o status agora. Atualize a página para consultar a confirmação do webhook.');
      return;
    }
    const payment = this.payments().find((item) => item.id === paymentId);
    if (!payment) {
      this.paymentNotice.set('Ainda não recebemos a atualização do pagamento. O status será atualizado após a confirmação do webhook.');
      return;
    }

    const status = (payment.status ?? '').toLocaleLowerCase('pt-BR');
    if (status === 'paid') {
      this.clearSavedCheckout();
      this.paymentNotice.set('Pagamento confirmado. Seu saldo foi atualizado.');
    } else if (status === 'failed' || status === 'cancelled') {
      this.clearSavedCheckout();
      this.paymentNotice.set(`O pagamento está ${this.paymentStatusLabel(status).toLocaleLowerCase('pt-BR')}. Seu saldo permanece em aberto e pode ser pago novamente.`);
    } else {
      const checkoutUrl = this.checkoutUrlFor(payment);
      this.pendingCheckoutUrl.set(checkoutUrl);
      if (checkoutUrl) this.savePendingCheckout(paymentId, checkoutUrl);
      this.paymentNotice.set('Pagamento ainda pendente. Você pode retomar o mesmo checkout; o saldo só muda após a confirmação do webhook.');
    }
  }

  protected async openDetails(purchase: CreditPurchase): Promise<void> {
    this.selectedPurchase.set(purchase);
    this.selectedItems.set([]);
    this.detailError.set('');
    this.detailLoading.set(true);
    try {
      this.selectedItems.set(await this.creditService.getPurchaseItems(purchase.order_id));
    } catch (error) {
      this.detailError.set(error instanceof Error ? error.message : 'Não foi possível carregar os itens da compra.');
    } finally {
      this.detailLoading.set(false);
    }
  }

  protected closeDetails(): void {
    this.selectedPurchase.set(null);
    this.selectedItems.set([]);
    this.detailError.set('');
  }

  protected get linkedPayments(): { payment: CreditPayment; allocatedAmount: number }[] {
    const purchase = this.selectedPurchase();
    if (!purchase) return [];

    const paymentsById = new Map(this.payments().map((payment) => [payment.id, payment]));
    return this.allocations()
      .filter((allocation) => allocation.credit_purchase_id === purchase.id)
      .map((allocation) => ({
        payment: paymentsById.get(allocation.payment_id),
        allocatedAmount: allocation.amount
      }))
      .filter((item): item is { payment: CreditPayment; allocatedAmount: number } => !!item.payment)
      .sort((first, second) => second.payment.payment_date.localeCompare(first.payment.payment_date));
  }

  protected formatMoney(cents: number): string {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100);
  }

  protected formatDate(value: string): string {
    const dateOnly = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
    const date = dateOnly
      ? new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]))
      : new Date(value);
    if (Number.isNaN(date.getTime())) return value;
    return new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(date);
  }

  protected paymentMethodLabel(method: string): string {
    const labels: Record<string, string> = { pix: 'Pix', cash: 'Dinheiro', card: 'Cartão', transfer: 'Transferência' };
    return labels[method.toLocaleLowerCase('pt-BR')] ?? method;
  }

  protected paymentStatusLabel(status: string | null): string {
    if (!status) return 'Status indisponível';
    const labels: Record<string, string> = {
      pending: 'Pendente',
      paid: 'Pago',
      failed: 'Falhou',
      cancelled: 'Cancelado'
    };
    return labels[status.toLocaleLowerCase('pt-BR')] ?? status;
  }

  private todayKey(): string {
    const today = new Date();
    return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  }
}
