import { CommonModule } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../../auth/services/auth.service';
import { CheckoutItem, CheckoutService } from '../../../checkout/services/checkout.service';
import { CategoryRecord, ProductRecord, ProductsService } from '../../services/products.service';

interface ProductDraft {
  id?: string;
  category_id: string;
  name: string;
  description: string;
  price: number | null;
  image_url: string;
  stock_quantity: number | null;
  is_active: boolean;
}

@Component({
  selector: 'app-products-page',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './products.html'
})
export class ProductsPage {
  private readonly auth = inject(AuthService);
  private readonly productsService = inject(ProductsService);
  private readonly checkoutService = inject(CheckoutService);
  protected readonly loading = signal(true);
  protected readonly busy = signal(false);
  protected readonly errorMessage = signal('');
  protected readonly successMessage = signal('');
  protected readonly isAdmin = signal(false);
  protected readonly products = signal<ProductRecord[]>([]);
  protected readonly categories = signal<CategoryRecord[]>([]);
  protected readonly cart = signal<Record<string, number>>({});
  protected readonly search = signal('');
  protected readonly categoryFilter = signal('all');
  protected readonly editorOpen = signal(false);
  protected readonly categoryManagerOpen = signal(false);
  protected readonly newCategoryName = signal('');
  protected readonly editingCategoryId = signal<string | null>(null);
  protected readonly editingCategoryName = signal('');
  protected readonly draft = signal<ProductDraft>(this.emptyDraft());

  constructor() { void this.load(); }

  private async load(): Promise<void> {
    this.loading.set(true);
    this.errorMessage.set('');
    try {
      const profile = await this.auth.getCurrentProfile();
      if (!profile?.is_active) throw new Error('Sua sessão não está ativa. Entre novamente.');
      this.isAdmin.set(profile.role === 'admin');
      const [products, categories] = await Promise.all([
        this.productsService.listProducts(profile.role === 'admin'),
        this.productsService.listCategories(profile.role === 'admin')
      ]);
      this.products.set(products);
      this.categories.set(categories);
    } catch (error) {
      this.errorMessage.set(error instanceof Error ? error.message : 'Não foi possível carregar o catálogo.');
    } finally { this.loading.set(false); }
  }

  protected get visibleProducts(): ProductRecord[] {
    const search = this.search().trim().toLocaleLowerCase('pt-BR');
    return this.products().filter((product) => {
      const matchesSearch = !search || product.name.toLocaleLowerCase('pt-BR').includes(search) ||
        (product.description ?? '').toLocaleLowerCase('pt-BR').includes(search);
      const matchesCategory = this.categoryFilter() === 'all' || product.category_id === this.categoryFilter();
      return matchesSearch && matchesCategory;
    });
  }

  protected categoryName(categoryId: string | null): string {
    return this.categories().find((category) => category.id === categoryId)?.name ?? 'Sem categoria';
  }

  protected get cartCount(): number { return Object.values(this.cart()).reduce((sum, count) => sum + count, 0); }
  protected get cartTotal(): number {
    return this.products().reduce((sum, product) => sum + product.price * (this.cart()[product.id] ?? 0), 0);
  }

  protected addToCart(product: ProductRecord): void {
    if (this.isAdmin() || product.stock_quantity < 1) return;
    this.cart.update((cart) => ({ ...cart, [product.id]: Math.min(product.stock_quantity, (cart[product.id] ?? 0) + 1) }));
  }

  protected changeQuantity(product: ProductRecord, change: number): void {
    const current = this.cart()[product.id] ?? 0;
    const next = Math.min(product.stock_quantity, current + change);
    this.cart.update((cart) => {
      const updated = { ...cart };
      if (next <= 0) delete updated[product.id]; else updated[product.id] = next;
      return updated;
    });
  }

  protected async checkout(): Promise<void> {
    if (this.busy() || !this.cartCount) return;
    this.busy.set(true);
    this.errorMessage.set('');
    try {
      const items: CheckoutItem[] = Object.entries(this.cart()).map(([product_id, quantity]) => ({ product_id, quantity }));
      const result = await this.checkoutService.createCheckout(items);
      window.location.href = result.checkout_url;
    } catch (error) {
      this.errorMessage.set(error instanceof Error ? error.message : 'Não foi possível iniciar o pagamento.');
      this.busy.set(false);
    }
  }

  protected openCreate(): void { this.draft.set(this.emptyDraft()); this.editorOpen.set(true); }
  protected openEdit(product: ProductRecord): void {
    this.draft.set({ id: product.id, category_id: product.category_id ?? '', name: product.name,
      description: product.description ?? '', price: product.price, image_url: product.image_url ?? '',
      stock_quantity: product.stock_quantity, is_active: product.is_active });
    this.editorOpen.set(true);
  }

  protected async saveProduct(): Promise<void> {
    const draft = this.draft();
    if (!draft.name.trim() || draft.price === null || draft.price < 0 || draft.stock_quantity === null || draft.stock_quantity < 0) {
      this.errorMessage.set('Preencha nome, preço e estoque com valores válidos.');
      return;
    }
    this.busy.set(true);
    this.errorMessage.set('');
    try {
      await this.productsService.saveProduct({ ...draft, category_id: draft.category_id || null,
        description: draft.description, price: draft.price, stock_quantity: draft.stock_quantity,
        image_url: draft.image_url });
      this.editorOpen.set(false);
      this.successMessage.set('Produto salvo com sucesso.');
      await this.load();
    } catch (error) { this.errorMessage.set(error instanceof Error ? error.message : 'Não foi possível salvar o produto.'); }
    finally { this.busy.set(false); }
  }

  protected async onImageSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) { this.errorMessage.set('Selecione um arquivo de imagem.'); input.value = ''; return; }
    if (file.size > 2 * 1024 * 1024) { this.errorMessage.set('A imagem deve ter no máximo 2 MB.'); input.value = ''; return; }
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Não foi possível ler a imagem.'));
        reader.onerror = () => reject(new Error('Não foi possível ler a imagem.'));
        reader.readAsDataURL(file);
      });
      this.draft.update((draft) => ({ ...draft, image_url: base64 }));
      this.errorMessage.set('');
    } catch (error) { this.errorMessage.set(error instanceof Error ? error.message : 'Erro ao ler imagem.'); }
  }

  protected async toggleProductActive(product: ProductRecord): Promise<void> {
    this.busy.set(true);
    try {
      await this.productsService.setProductActive(product.id, !product.is_active);
      this.successMessage.set(product.is_active ? 'Produto desativado.' : 'Produto reativado.');
      await this.load();
    } catch (error) { this.errorMessage.set(error instanceof Error ? error.message : 'Não foi possível atualizar o produto.'); }
    finally { this.busy.set(false); }
  }

  protected async createCategory(): Promise<void> {
    const name = this.newCategoryName().trim();
    if (!name) return;
    this.busy.set(true);
    try {
      await this.productsService.createCategory(name);
      this.newCategoryName.set('');
      this.successMessage.set('Categoria criada.');
      await this.load();
    } catch (error) { this.errorMessage.set(error instanceof Error ? error.message : 'Não foi possível criar a categoria.'); }
    finally { this.busy.set(false); }
  }

  protected async toggleCategory(category: CategoryRecord): Promise<void> {
    this.busy.set(true);
    try {
      await this.productsService.setCategoryActive(category.id, !category.is_active);
      this.successMessage.set(category.is_active ? 'Categoria desativada.' : 'Categoria reativada.');
      await this.load();
    } catch (error) { this.errorMessage.set(error instanceof Error ? error.message : 'Não foi possível atualizar a categoria.'); }
    finally { this.busy.set(false); }
  }

  protected startCategoryEdit(category: CategoryRecord): void {
    this.editingCategoryId.set(category.id);
    this.editingCategoryName.set(category.name);
  }

  protected async saveCategoryName(category: CategoryRecord): Promise<void> {
    const name = this.editingCategoryName().trim();
    if (!name) return;
    this.busy.set(true);
    try {
      await this.productsService.renameCategory(category.id, name);
      this.editingCategoryId.set(null);
      this.successMessage.set('Categoria atualizada.');
      await this.load();
    } catch (error) { this.errorMessage.set(error instanceof Error ? error.message : 'Não foi possível renomear a categoria.'); }
    finally { this.busy.set(false); }
  }

  protected updateDraft<K extends keyof ProductDraft>(key: K, value: ProductDraft[K]): void {
    this.draft.update((draft) => ({ ...draft, [key]: value }));
  }

  protected formatMoney(value: number): string {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value);
  }

  private emptyDraft(): ProductDraft {
    return { category_id: '', name: '', description: '', price: null, image_url: '', stock_quantity: 0, is_active: true };
  }
}
