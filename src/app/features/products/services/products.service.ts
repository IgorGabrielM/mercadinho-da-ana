import { Injectable } from '@angular/core';
import { SupabaseService } from '../../../core/services/supabase.service';

export interface ProductRecord {
  id: string;
  category_id: string | null;
  name: string;
  description: string | null;
  price: number;
  image_url: string | null;
  stock_quantity: number;
  is_active: boolean;
}

export interface CategoryRecord {
  id: string;
  name: string;
  is_active: boolean;
}

@Injectable({ providedIn: 'root' })
export class ProductsService {
  constructor(private readonly supabaseService: SupabaseService) {}

  async listProducts(admin: boolean): Promise<ProductRecord[]> {
    let query = this.supabaseService.client.from('products')
      .select('id, category_id, name, description, price, image_url, stock_quantity, is_active')
      .order('name');
    if (!admin) query = query.eq('is_active', true).gt('stock_quantity', 0);
    const { data, error } = await query;
    if (error) throw new Error(error.message || 'Não foi possível carregar os produtos.');
    return (data ?? []) as ProductRecord[];
  }

  async listCategories(admin: boolean): Promise<CategoryRecord[]> {
    let query = this.supabaseService.client.from('categories')
      .select('id, name, is_active').order('name');
    if (!admin) query = query.eq('is_active', true);
    const { data, error } = await query;
    if (error) throw new Error(error.message || 'Não foi possível carregar as categorias.');
    return (data ?? []) as CategoryRecord[];
  }

  async saveProduct(product: Partial<ProductRecord> & Pick<ProductRecord, 'name' | 'price'>): Promise<void> {
    const payload = {
      category_id: product.category_id || null,
      name: product.name.trim(),
      description: product.description?.trim() || null,
      price: product.price,
      image_url: product.image_url || null,
      stock_quantity: product.stock_quantity ?? 0,
      is_active: product.is_active ?? true
    };
    const query = this.supabaseService.client.from('products');
    const { error } = product.id
      ? await query.update(payload).eq('id', product.id)
      : await query.insert(payload);
    if (error) throw new Error(error.message || 'Não foi possível salvar o produto.');
  }

  async setProductActive(id: string, isActive: boolean): Promise<void> {
    const { error } = await this.supabaseService.client.from('products')
      .update({ is_active: isActive }).eq('id', id);
    if (error) throw new Error(error.message || 'Não foi possível atualizar o produto.');
  }

  async createCategory(name: string): Promise<void> {
    const { error } = await this.supabaseService.client.from('categories')
      .insert({ name: name.trim(), is_active: true });
    if (error) throw new Error(error.message || 'Não foi possível criar a categoria.');
  }

  async renameCategory(id: string, name: string): Promise<void> {
    const { error } = await this.supabaseService.client.from('categories')
      .update({ name: name.trim() }).eq('id', id);
    if (error) throw new Error(error.message || 'Não foi possível renomear a categoria.');
  }

  async setCategoryActive(id: string, isActive: boolean): Promise<void> {
    const { error } = await this.supabaseService.client.from('categories')
      .update({ is_active: isActive }).eq('id', id);
    if (error) throw new Error(error.message || 'Não foi possível atualizar a categoria.');
  }
}
