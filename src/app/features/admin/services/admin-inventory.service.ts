import { Injectable } from '@angular/core';
import { SupabaseService } from '../../../core/services/supabase.service';

export interface InventoryProduct {
  id: string;
  name: string;
  stock_quantity: number;
  is_active: boolean;
}

@Injectable({ providedIn: 'root' })
export class AdminInventoryService {
  constructor(private readonly supabaseService: SupabaseService) {}

  async loadProducts(): Promise<InventoryProduct[]> {
    const { data, error } = await this.supabaseService.client.from('products')
      .select('id, name, stock_quantity, is_active').order('stock_quantity').order('name');
    if (error) throw new Error(error.message || 'Não foi possível carregar o estoque.');
    return (data ?? []) as InventoryProduct[];
  }

  async adjustStock(productId: string, newQuantity: number): Promise<void> {
    const { error } = await this.supabaseService.client.from('products')
      .update({ stock_quantity: newQuantity, updated_at: new Date().toISOString() })
      .eq('id', productId);
    if (error) throw new Error(error.message || 'Não foi possível ajustar o estoque.');
  }
}
