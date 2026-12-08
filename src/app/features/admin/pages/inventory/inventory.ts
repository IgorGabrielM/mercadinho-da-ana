import { CommonModule } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AdminInventoryService, InventoryProduct } from '../../services/admin-inventory.service';

type InventoryFilter = 'all' | 'active' | 'low' | 'empty';

@Component({
  selector: 'app-admin-inventory',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './inventory.html'
})
export class AdminInventoryPage {
  private readonly inventoryService = inject(AdminInventoryService);
  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly errorMessage = signal('');
  protected readonly search = signal('');
  protected readonly filter = signal<InventoryFilter>('all');
  protected readonly products = signal<InventoryProduct[]>([]);
  protected readonly selectedProduct = signal<InventoryProduct | null>(null);
  protected readonly newQuantity = signal<number | null>(null);

  constructor() { void this.load(); }

  protected refresh(): void { void this.load(); }

  private async load(): Promise<void> {
    this.loading.set(true);
    this.errorMessage.set('');
    try {
      this.products.set(await this.inventoryService.loadProducts());
    } catch (error) {
      this.errorMessage.set(error instanceof Error ? error.message : 'Não foi possível carregar o estoque.');
    } finally { this.loading.set(false); }
  }

  protected get visibleProducts(): InventoryProduct[] {
    const term = this.search().trim().toLocaleLowerCase('pt-BR');
    return this.products().filter((product) => {
      const matchesSearch = product.name.toLocaleLowerCase('pt-BR').includes(term);
      const matchesFilter = this.filter() === 'all' ||
        (this.filter() === 'active' && product.is_active) ||
        (this.filter() === 'low' && product.is_active && product.stock_quantity > 0 && product.stock_quantity <= 5) ||
        (this.filter() === 'empty' && product.is_active && product.stock_quantity === 0);
      return matchesSearch && matchesFilter;
    });
  }

  protected setFilter(filter: InventoryFilter): void { this.filter.set(filter); }

  protected get lowStockCount(): number { return this.products().filter((product) => product.is_active && product.stock_quantity > 0 && product.stock_quantity <= 5).length; }
  protected get outOfStockCount(): number { return this.products().filter((product) => product.is_active && product.stock_quantity === 0).length; }
  protected get productCount(): number { return this.products().filter((product) => product.is_active).length; }

  protected startAdjustment(product: InventoryProduct): void {
    this.errorMessage.set('');
    this.selectedProduct.set(product);
    this.newQuantity.set(product.stock_quantity);
  }

  protected async saveAdjustment(): Promise<void> {
    const product = this.selectedProduct();
    const quantity = this.newQuantity();
    if (!product || quantity === null || !Number.isInteger(quantity) || quantity < 0) {
      this.errorMessage.set('Informe uma quantidade inteira igual ou maior que zero.');
      return;
    }
    this.saving.set(true);
    this.errorMessage.set('');
    try {
      await this.inventoryService.adjustStock(product.id, quantity);
      this.selectedProduct.set(null);
      await this.load();
    } catch (error) {
      this.errorMessage.set(error instanceof Error ? error.message : 'Não foi possível ajustar o estoque.');
    } finally { this.saving.set(false); }
  }

}
