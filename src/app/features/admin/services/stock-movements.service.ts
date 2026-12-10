import { Injectable } from '@angular/core';
import { SupabaseService } from '../../../core/services/supabase.service';

export type StockMovementType = 'entry' | 'sale' | 'adjustment' | 'loss' | 'cancellation';

export interface StockMovementFilters {
  productName: string;
  movementType: StockMovementType | '';
  dateFrom: string;
  dateTo: string;
}

export interface StockMovement {
  id: string;
  product_id: string;
  movement_type: StockMovementType;
  quantity: number;
  previous_stock: number;
  current_stock: number;
  order_id: string | null;
  description: string | null;
  created_by: string | null;
  created_at: string;
  product: { name: string } | null;
  creator: { full_name: string } | null;
}

export interface StockMovementPage {
  movements: StockMovement[];
  total: number;
  summary: { total: number; entries: number; sales: number; adjustments: number };
}

@Injectable({ providedIn: 'root' })
export class StockMovementsService {
  static readonly PAGE_SIZE = 30;

  constructor(private readonly supabase: SupabaseService) {}

  async load(filters: StockMovementFilters, page: number, includeSummary = page === 0): Promise<StockMovementPage> {
    const client = this.supabase.client;
    const from = page * StockMovementsService.PAGE_SIZE;
    const to = from + StockMovementsService.PAGE_SIZE - 1;
    let matchingProductIds: string[] | null = null;

    if (filters.productName.trim()) {
      const { data, error } = await client.from('products').select('id')
        .ilike('name', `%${filters.productName.trim()}%`);
      if (error) throw new Error(`Busca de produtos: ${error.message}`);
      matchingProductIds = (data ?? []).map((product) => product.id);
      if (!matchingProductIds.length) {
        return { movements: [], total: 0, summary: { total: 0, entries: 0, sales: 0, adjustments: 0 } };
      }
    }

    let rowsQuery = client.from('stock_movements')
      .select('id, product_id, movement_type, quantity, previous_stock, current_stock, order_id, description, created_by, created_at', { count: 'exact' })
      .order('created_at', { ascending: false })
      .range(from, to);
    rowsQuery = this.applyFilters(rowsQuery, filters, matchingProductIds);

    const summaryPromise = includeSummary
      ? Promise.all([
          this.count(filters, undefined, matchingProductIds),
          this.count(filters, 'entry', matchingProductIds),
          this.count(filters, 'sale', matchingProductIds),
          this.count(filters, 'adjustment', matchingProductIds)
        ])
      : Promise.resolve(null);
    const [rowsResult, summary] = await Promise.all([
      rowsQuery,
      summaryPromise
    ]);

    if (rowsResult.error) throw new Error(rowsResult.error.message || 'Não foi possível consultar as movimentações.');
    const [total, entries, sales, adjustments] = summary ?? [rowsResult.count ?? 0, 0, 0, 0];
    const rows = rowsResult.data ?? [];
    const productIds = [...new Set(rows.map((row) => row.product_id))];
    const creatorIds = [...new Set(rows.map((row) => row.created_by).filter((id): id is string => Boolean(id)))];
    const [productsResult, profilesResult] = await Promise.all([
      productIds.length ? client.from('products').select('id, name').in('id', productIds) : Promise.resolve({ data: [], error: null }),
      creatorIds.length ? client.from('profiles').select('id, full_name').in('id', creatorIds) : Promise.resolve({ data: [], error: null })
    ]);
    if (productsResult.error) throw new Error(`Nomes dos produtos: ${productsResult.error.message}`);
    if (profilesResult.error) throw new Error(`Responsáveis: ${profilesResult.error.message}`);
    const productNames = new Map((productsResult.data ?? []).map((product) => [product.id, product.name]));
    const profileNames = new Map((profilesResult.data ?? []).map((profile) => [profile.id, profile.full_name]));
    return {
      movements: rows.map((row) => ({
        ...row,
        quantity: Number(row.quantity),
        previous_stock: Number(row.previous_stock),
        current_stock: Number(row.current_stock),
        product: productNames.has(row.product_id) ? { name: productNames.get(row.product_id)! } : null,
        creator: row.created_by && profileNames.has(row.created_by) ? { full_name: profileNames.get(row.created_by)! } : null
      })) as StockMovement[],
      total: rowsResult.count ?? total,
      summary: { total, entries, sales, adjustments }
    };
  }

  private async count(filters: StockMovementFilters, type?: StockMovementType, productIds: string[] | null = null): Promise<number> {
    let query = this.supabase.client.from('stock_movements')
      .select('id', { count: 'exact', head: true });
    query = this.applyFilters(query, filters, productIds);
    if (type) query = query.eq('movement_type', type);
    const { count, error } = await query;
    if (error) throw new Error(error.message || 'Não foi possível calcular o resumo das movimentações.');
    return count ?? 0;
  }

  private applyFilters<T extends { eq: (column: string, value: string) => T; gte: (column: string, value: string) => T; lte: (column: string, value: string) => T; in: (column: string, values: string[]) => T }>(query: T, filters: StockMovementFilters, productIds: string[] | null = null): T {
    let result = query;
    if (filters.movementType) result = result.eq('movement_type', filters.movementType);
    if (filters.dateFrom) result = result.gte('created_at', new Date(`${filters.dateFrom}T00:00:00`).toISOString());
    if (filters.dateTo) result = result.lte('created_at', new Date(`${filters.dateTo}T23:59:59.999`).toISOString());
    if (productIds) result = result.in('product_id', productIds);
    return result;
  }
}
