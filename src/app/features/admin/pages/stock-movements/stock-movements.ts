import { CommonModule } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { StockMovement, StockMovementFilters, StockMovementType, StockMovementsService } from '../../services/stock-movements.service';

@Component({
  selector: 'app-admin-stock-movements',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './stock-movements.html'
})
export class AdminStockMovementsPage {
  private readonly service = inject(StockMovementsService);
  protected readonly loading = signal(true);
  protected readonly loadingMore = signal(false);
  protected readonly errorMessage = signal('');
  protected readonly movements = signal<StockMovement[]>([]);
  protected readonly total = signal(0);
  protected readonly summary = signal({ total: 0, entries: 0, sales: 0, adjustments: 0 });
  protected readonly searchDraft = signal('');
  protected readonly typeDraft = signal<StockMovementType | ''>('');
  protected readonly fromDraft = signal('');
  protected readonly toDraft = signal('');
  protected readonly filters = signal<StockMovementFilters>({ productName: '', movementType: '', dateFrom: '', dateTo: '' });
  protected readonly types: { value: StockMovementType | ''; label: string }[] = [
    { value: '', label: 'Todos os tipos' },
    { value: 'entry', label: 'Entrada' },
    { value: 'sale', label: 'Venda' },
    { value: 'adjustment', label: 'Ajuste' },
    { value: 'loss', label: 'Perda' },
    { value: 'cancellation', label: 'Cancelamento' }
  ];
  private nextPage = 0;

  constructor() { void this.loadFirstPage(); }

  protected applyFilters(): void {
    this.filters.set({ productName: this.searchDraft(), movementType: this.typeDraft(), dateFrom: this.fromDraft(), dateTo: this.toDraft() });
    void this.loadFirstPage();
  }

  protected clearFilters(): void {
    this.searchDraft.set(''); this.typeDraft.set(''); this.fromDraft.set(''); this.toDraft.set('');
    this.filters.set({ productName: '', movementType: '', dateFrom: '', dateTo: '' });
    void this.loadFirstPage();
  }

  protected onSearchKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter') this.applyFilters();
  }

  protected async loadMore(): Promise<void> {
    if (this.loadingMore() || this.movements().length >= this.total()) return;
    this.loadingMore.set(true); this.errorMessage.set('');
    try {
      const result = await this.service.load(this.filters(), this.nextPage, false);
      this.movements.update((current) => [...current, ...result.movements]);
      this.total.set(result.total);
      this.nextPage++;
    } catch (error) {
      this.errorMessage.set(error instanceof Error ? error.message : 'Não foi possível carregar mais movimentações.');
    } finally { this.loadingMore.set(false); }
  }

  protected typeLabel(type: string): string {
    return ({ entry: 'Entrada', sale: 'Venda', adjustment: 'Ajuste', loss: 'Perda', cancellation: 'Cancelamento' } as Record<string, string>)[type] ?? type;
  }

  protected formatDate(value: string): string {
    return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(value));
  }

  protected quantityLabel(quantity: number): string {
    return `${quantity} ${Math.abs(quantity) === 1 ? 'unidade' : 'unidades'}`;
  }

  private async loadFirstPage(): Promise<void> {
    this.loading.set(true); this.errorMessage.set(''); this.movements.set([]); this.total.set(0); this.nextPage = 0;
    try {
      const result = await this.service.load(this.filters(), 0, true);
      this.movements.set(result.movements); this.total.set(result.total); this.summary.set(result.summary); this.nextPage = 1;
    } catch (error) {
      this.errorMessage.set(error instanceof Error ? error.message : 'Não foi possível carregar o histórico de estoque.');
    } finally { this.loading.set(false); }
  }
}
