import { CommonModule } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../../auth/services/auth.service';
import { AdminDashboardService, DashboardCreditAllocation, DashboardCreditPayment, DashboardCreditPurchase, DashboardOrder, DashboardPayment, DashboardProduct } from '../../services/admin-dashboard.service';

type PeriodPreset = 'today' | 'month' | 'custom';

@Component({
  selector: 'app-admin-dashboard',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './dashboard.html'
})
export class AdminDashboardPage {
  private readonly dashboardService = inject(AdminDashboardService);
  private readonly authService = inject(AuthService);
  protected readonly loading = signal(true);
  protected readonly errorMessage = signal('');
  protected readonly period = signal<PeriodPreset>('today');
  protected readonly fromDate = signal(this.dateInput(new Date()));
  protected readonly toDate = signal(this.dateInput(new Date()));
  protected readonly adminName = signal('Administrador');
  protected readonly orders = signal<DashboardOrder[]>([]);
  protected readonly payments = signal<DashboardPayment[]>([]);
  protected readonly paymentOrderEmployees = signal<Record<string, string | null>>({});
  protected readonly creditPurchases = signal<DashboardCreditPurchase[]>([]);
  protected readonly creditAllocations = signal<DashboardCreditAllocation[]>([]);
  protected readonly creditPayments = signal<DashboardCreditPayment[]>([]);
  protected readonly products = signal<DashboardProduct[]>([]);
  private reportFrame: HTMLIFrameElement | null = null;
  private readonly reportMessageListener = (event: MessageEvent): void => {
    if (event.origin !== window.location.origin || event.data !== 'mercadinho-close-report') return;
    this.closeReportFrame();
  };

  constructor() {
    window.addEventListener('message', this.reportMessageListener);
    void this.init();
  }

  private async init(): Promise<void> {
    const profile = await this.authService.getCurrentProfile();
    if (profile?.full_name) this.adminName.set(profile.full_name.split(' ')[0]);
    await this.refresh();
  }

  protected selectPeriod(period: PeriodPreset): void {
    this.period.set(period);
    const today = new Date();
    this.toDate.set(this.dateInput(today));
    if (period === 'today') this.fromDate.set(this.dateInput(today));
    if (period === 'month') this.fromDate.set(this.dateInput(new Date(today.getFullYear(), today.getMonth(), 1)));
    if (period !== 'custom') void this.refresh();
  }

  protected async refresh(): Promise<void> {
    if (!this.fromDate() || !this.toDate() || this.fromDate() > this.toDate()) {
      this.errorMessage.set('Informe um período válido.');
      return;
    }
    this.loading.set(true);
    this.errorMessage.set('');
    try {
      const data = await this.dashboardService.load(this.fromDate(), this.toDate());
      this.orders.set(data.orders);
      this.payments.set(data.payments);
      this.paymentOrderEmployees.set(data.paymentOrderEmployees);
      this.creditPurchases.set(data.creditPurchases);
      this.creditAllocations.set(data.creditAllocations);
      this.creditPayments.set(data.creditPayments);
      this.products.set(data.products);
    } catch (error) {
      this.errorMessage.set(error instanceof Error ? error.message : 'Não foi possível carregar o painel.');
    } finally {
      this.loading.set(false);
    }
  }

  protected get salesTotal(): number {
    const creditOrderIds = new Set(this.creditPurchases().map((purchase) => purchase.order_id));
    const paidOrdersTotal = this.orders().filter((order) => this.isOrderPaid(order) && !creditOrderIds.has(order.id))
      .reduce((sum, order) => sum + this.amount(order.total_amount), 0);
    return paidOrdersTotal + this.creditPurchases().reduce((sum, purchase) => sum + this.amount(purchase.total_amount), 0);
  }

  protected get completedOrderCount(): number {
    const creditOrderIds = new Set(this.creditPurchases().map((purchase) => purchase.order_id));
    const paidOrderCount = this.orders().filter((order) => this.isOrderPaid(order) && !creditOrderIds.has(order.id)).length;
    return paidOrderCount + this.creditPurchases().length;
  }

  protected get receivedTotal(): number {
    return this.payments().filter((payment) => this.isPaid(payment))
      .reduce((sum, payment) => sum + this.amount(payment.paid_amount ?? payment.amount), 0);
  }

  protected get openBalance(): number {
    return this.openCreditPurchases.reduce((sum, purchase) => sum + this.amount(purchase.balance), 0);
  }

  protected get openBalanceDueDate(): string | null {
    return this.openCreditPurchases.map((purchase) => purchase.due_date.slice(0, 10))
      .sort((first, second) => first.localeCompare(second))[0] ?? null;
  }

  private get openCreditPurchases(): (DashboardCreditPurchase & { balance: number })[] {
    const paidPaymentIds = new Set(this.creditPayments()
      .filter((payment) => (payment.status ?? '').toLocaleLowerCase('pt-BR') === 'paid')
      .map((payment) => payment.id));
    const paidAmounts = new Map<string, number>();
    for (const allocation of this.creditAllocations()) {
      if (!paidPaymentIds.has(allocation.payment_id)) continue;
      paidAmounts.set(allocation.credit_purchase_id, (paidAmounts.get(allocation.credit_purchase_id) ?? 0) + allocation.amount);
    }
    return this.creditPurchases().map((purchase) => ({
      ...purchase,
      balance: Math.max(0, purchase.total_amount - (paidAmounts.get(purchase.id) ?? 0))
    })).filter((purchase) => purchase.balance > 0);
  }

  protected get lowStockProducts(): DashboardProduct[] {
    return this.products().filter((product) => product.stock_quantity <= 5);
  }

  protected get salesByDay(): { label: string; total: number; width: number }[] {
    const totals = new Map<string, number>();
    const creditOrderIds = new Set(this.creditPurchases().map((purchase) => purchase.order_id));
    for (const order of this.orders().filter((item) => this.isOrderPaid(item) && !creditOrderIds.has(item.id))) {
      const day = order.created_at.slice(0, 10);
      totals.set(day, (totals.get(day) ?? 0) + this.amount(order.total_amount));
    }
    for (const purchase of this.creditPurchases()) {
      const day = purchase.purchase_date.slice(0, 10);
      totals.set(day, (totals.get(day) ?? 0) + this.amount(purchase.total_amount));
    }
    const values = Array.from(totals, ([day, total]) => ({
      day,
      label: new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short' }).format(new Date(`${day}T12:00:00`)),
      total
    })).sort((a, b) => a.day.localeCompare(b.day)).slice(-14);
    const max = Math.max(...values.map((item) => item.total), 1);
    return values.map(({ label, total }) => ({ label, total, width: Math.max(4, total / max * 100) }));
  }

  protected get paymentMethods(): { key: string; origin: string; name: string; total: number; count: number }[] {
    const groups = new Map<string, { key: string; origin: string; name: string; total: number; count: number }>();
    for (const payment of this.payments().filter((item) => this.isPaid(item))) {
      const name = this.methodName(payment.capture_method);
      const loggedIn = Boolean(this.paymentOrderEmployees()[payment.order_id]);
      const origin = loggedIn ? 'Usuários logados' : 'Visitantes';
      const key = `${loggedIn ? 'logged-in' : 'visitor'}:${name}`;
      const group = groups.get(key) ?? { key, origin, name, total: 0, count: 0 };
      group.total += this.amount(payment.paid_amount ?? payment.amount);
      group.count += 1;
      groups.set(key, group);
    }
    return Array.from(groups.values()).sort((a, b) => a.origin.localeCompare(b.origin, 'pt-BR') || b.total - a.total);
  }

  protected get paymentCount(): number {
    return this.paymentMethods.reduce((count, method) => count + method.count, 0);
  }

  protected paymentMethodsForOrder(orderId: string): string {
    const methods = this.payments().filter((payment) => payment.order_id === orderId)
      .map((payment) => this.methodName(payment.capture_method));
    return methods.length ? [...new Set(methods)].join(', ') : '—';
  }

  protected exportPdf(): void {
    this.closeReportFrame();
    const parentOrigin = JSON.stringify(window.location.origin);

    const paymentRows = this.paymentMethods.map((method) => `
      <tr><td><span class="method-dot"></span>${this.escapeHtml(method.origin)} · ${this.escapeHtml(method.name)}</td><td>${method.count}</td><td class="money">${this.formatMoney(method.total)}</td></tr>
    `).join('');
    const dailyRows = this.salesByDay.map((day) => `
      <div class="bar-row"><span>${this.escapeHtml(day.label)}</span><div class="bar-track"><i style="width:${day.width}%"></i></div><b>${this.formatMoney(day.total)}</b></div>
    `).join('');
    const productRows = this.lowStockProducts.map((product) => `
      <tr><td>${this.escapeHtml(product.name)}</td><td>${product.stock_quantity === 0 ? 'Sem estoque' : `${product.stock_quantity} un.`}</td></tr>
    `).join('');
    const orderRows = this.orders().map((order) => {
      const related = this.payments().filter((payment) => payment.order_id === order.id);
      const methods = [...new Set(related.map((payment) => this.methodName(payment.capture_method)))].join(', ') || '—';
      return `<tr><td>${this.escapeHtml(order.order_nsu)}</td><td>${this.formatDate(order.created_at)}</td><td>${this.escapeHtml(methods)}</td><td>${this.escapeHtml(this.statusLabel(order.status))}</td><td class="money">${this.formatMoney(this.amount(order.total_amount))}</td></tr>`;
    }).join('');
    const periodLabel = this.fromDate() === this.toDate()
      ? this.formatInputDate(this.fromDate())
      : `${this.formatInputDate(this.fromDate())} a ${this.formatInputDate(this.toDate())}`;

    const reportHtml = `<!doctype html>
      <html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
      <title>Relatório de vendas - ${periodLabel}</title>
      <style>
        *{box-sizing:border-box}body{margin:0;background:#f4f7f4;color:#272637;font:13px Inter,Arial,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}
        .report{max-width:1000px;margin:28px auto;padding:34px;background:#fff;border:1px solid #e5e6eb;border-radius:14px}.screen-actions{display:flex;justify-content:flex-end;margin-bottom:12px}.return-button{border:1px solid #e4e5ea;border-radius:8px;background:#fff;color:#353473;padding:9px 12px;font:600 13px Arial,sans-serif;cursor:pointer}
        .header{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:1px solid #e8e9ed;padding-bottom:20px;margin-bottom:20px}
        .brand{font-size:11px;font-weight:800;letter-spacing:2px;color:#2563eb}.title{margin:8px 0 4px;font-size:26px;color:#1d4ed8}.subtitle{margin:0;color:#7d7d89;font-size:12px}.period{padding:8px 12px;border:1px solid #e4e5eb;border-radius:8px;color:#545264;font-size:11px}
        .metrics{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin:20px 0}.metric{border:1px solid #e8e9ed;border-radius:10px;padding:14px}.metric span{display:block;color:#7d7d89;font-size:10px}.metric strong{display:block;margin-top:8px;color:#2a293d;font-size:20px}.metric small{display:block;margin-top:5px;color:#92939d;font-size:9px}
        .columns{display:grid;grid-template-columns:1.15fr .85fr;gap:14px;margin:14px 0}.panel{border:1px solid #e8e9ed;border-radius:10px;padding:15px;break-inside:avoid}.panel h2{margin:0;color:#353548;font-size:14px}.panel .hint{margin:5px 0 14px;color:#92939d;font-size:10px}
        .bars{display:grid;gap:9px}.bar-row{display:grid;grid-template-columns:52px 1fr 82px;gap:9px;align-items:center;font-size:10px;color:#797885}.bar-row b{text-align:right;color:#545364;font-size:10px}.bar-track{height:8px;background:#f0f1f4;border-radius:8px;overflow:hidden}.bar-track i{display:block;height:100%;background:#39347b;border-radius:8px}
        table{width:100%;border-collapse:collapse}th{padding:8px 6px;border-bottom:1px solid #e9eaee;color:#8b8b97;font-size:9px;text-align:left}td{padding:9px 6px;border-bottom:1px solid #f0f3f0;color:#656574;font-size:10px}tr:last-child td{border-bottom:0}.money{text-align:right;font-weight:700;color:#424055}.method-dot{display:inline-block;width:7px;height:7px;margin-right:7px;border-radius:50%;background:#444381}
        .stock-empty{padding:15px;color:#92939d;text-align:center;font-size:11px}.footer{margin-top:16px;padding-top:12px;border-top:1px solid #e8e9ed;color:#9a9aa4;font-size:9px;text-align:right}
        @page{size:A4;margin:12mm}@media print{body{background:#fff}.report{max-width:none;margin:0;padding:0;border:0;border-radius:0}.screen-actions{display:none}.header{margin-bottom:14px}.metric{padding:11px}.panel{padding:12px}.columns{gap:10px;margin:10px 0}thead{display:table-header-group}tr{break-inside:avoid}}
        @media screen and (max-width:700px){.report{margin:0;padding:18px;border-radius:0}.metrics{grid-template-columns:repeat(2,1fr)}.columns{grid-template-columns:1fr}}
      </style></head><body><main class="report">
        <nav class="screen-actions"><button class="return-button" type="button" onclick="returnToDashboard()">← Voltar ao painel</button></nav>
        <header class="header"><div><div class="brand">MERCADINHO DA ANA · ADMINISTRAÇÃO</div><h1 class="title">Relatório de vendas</h1><p class="subtitle">Resumo de vendas, recebimentos e estoque</p></div><div class="period">Período: <strong>${this.escapeHtml(periodLabel)}</strong></div></header>
        <section class="metrics">
          <article class="metric"><span>Vendas concluídas</span><strong>${this.formatMoney(this.salesTotal)}</strong><small>${this.completedOrderCount} pedidos</small></article>
          <article class="metric"><span>Pagamentos recebidos</span><strong>${this.formatMoney(this.receivedTotal)}</strong><small>${this.paymentCount} pagamentos confirmados</small></article>
          <article class="metric"><span>Saldo em aberto</span><strong>${this.formatMoney(this.openBalance)}</strong><small>Pedidos não pagos integralmente</small></article>
          <article class="metric"><span>Estoque baixo</span><strong>${this.lowStockProducts.length}</strong><small>Produtos ativos com até 5 unidades</small></article>
        </section>
        <section class="columns">
          <article class="panel"><h2>Vendas por dia</h2><p class="hint">Pedidos concluídos no período selecionado</p>${dailyRows || '<div class="stock-empty">Nenhuma venda concluída no período.</div>'}</article>
          <article class="panel"><h2>Pagamentos recebidos</h2><p class="hint">Conciliação por forma de pagamento</p>${paymentRows ? `<table><thead><tr><th>Forma</th><th>Qtd.</th><th class="money">Recebido</th></tr></thead><tbody>${paymentRows}</tbody></table>` : '<div class="stock-empty">Nenhum pagamento confirmado.</div>'}</article>
        </section>
        <section class="columns">
          <article class="panel"><h2>Vendas do período</h2><p class="hint">Pedidos registrados no intervalo selecionado</p>${orderRows ? `<table><thead><tr><th>Pedido</th><th>Data</th><th>Pagamento</th><th>Status</th><th class="money">Total</th></tr></thead><tbody>${orderRows}</tbody></table>` : '<div class="stock-empty">Nenhum pedido no período.</div>'}</article>
          <article class="panel"><h2>Estoque que precisa de atenção</h2><p class="hint">Produtos ativos com 5 unidades ou menos</p>${productRows ? `<table><thead><tr><th>Produto</th><th>Quantidade</th></tr></thead><tbody>${productRows}</tbody></table>` : '<div class="stock-empty">Nenhum alerta de estoque.</div>'}</article>
        </section>
        <footer class="footer">Relatório gerado em ${this.formatDate(new Date().toISOString())} · Mercadinho da Ana</footer>
      </main><script>
        function returnToDashboard(){parent.postMessage('mercadinho-close-report',${parentOrigin});}
        window.addEventListener('afterprint',()=>setTimeout(returnToDashboard,150));
      </script></body></html>`;

    const frame = document.createElement('iframe');
    frame.title = 'Relatório de vendas para impressão';
    frame.setAttribute('data-report-frame', 'true');
    frame.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;border:0;z-index:20000;background:#fff';
    frame.onload = () => {
      window.setTimeout(() => {
        frame.contentWindow?.focus();
        frame.contentWindow?.print();
      }, 250);
    };
    frame.srcdoc = reportHtml;
    this.reportFrame = frame;
    document.body.appendChild(frame);
  }

  private closeReportFrame(): void {
    this.reportFrame?.remove();
    this.reportFrame = null;
  }

  protected formatMoney(value: number): string {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value);
  }

  protected formatDate(value: string): string {
    return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(value));
  }

  protected formatDueDate(value: string | null): string {
    if (!value) return 'Sem saldo pendente';
    const [year, month, day] = value.split('-').map(Number);
    return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long' }).format(new Date(year, month - 1, day));
  }

  private formatInputDate(value: string): string {
    const [year, month, day] = value.split('-');
    return `${day}/${month}/${year}`;
  }

  private escapeHtml(value: string): string {
    return value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char] ?? char);
  }

  protected statusLabel(status: string): string {
    const labels: Record<string, string> = { paid: 'Pago', approved: 'Pago', succeeded: 'Pago', completed: 'Concluído', captured: 'Pago', pending: 'Pendente', cancelled: 'Cancelado', failed: 'Falhou', refunded: 'Estornado' };
    return labels[status.toLowerCase()] ?? status;
  }

  protected isPaid(payment: DashboardPayment): boolean {
    return ['paid', 'approved', 'succeeded', 'completed', 'captured'].includes(payment.status.toLowerCase());
  }

  protected isOrderPaid(order: DashboardOrder): boolean {
    return ['paid', 'approved', 'succeeded', 'completed'].includes(order.status.toLowerCase());
  }

  private amount(value: number): number { return value / 100; }
  private methodName(value: string | null): string {
    if (!value) return 'Não informado';
    const method = value.toLowerCase();
    if (method.includes('pix')) return 'Pix';
    if (method.includes('cash') || method.includes('dinheiro')) return 'Dinheiro';
    if (method.includes('card') || method.includes('credit') || method.includes('debit')) return 'Cartão';
    return value;
  }
  private dateInput(date: Date): string {
    const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
    return local.toISOString().slice(0, 10);
  }
}
