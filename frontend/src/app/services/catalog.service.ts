import { Injectable } from '@angular/core';
import { SupabaseService } from './supabase.service';

export const DEFAULT_TENANT_SLUG = 'punto-cafe';

export interface TenantInfo {
  id: string;
  slug: string;
  nombre: string;
  direccion: string | null;
  horario_retiro: string | null;
  activo: boolean;
}

export interface StoreSettings {
  id: string;
  tenant_id: string;
  store_name: string;
  whatsapp: string | null;
  address: string | null;
  currency: string;
  module_online_payment: boolean;
  module_notifications: boolean;
  module_multi_branch: boolean;
}

export interface Category {
  id: string;
  tenant_id: string;
  name: string;
  sort_order: number;
  is_active: boolean;
}

export interface Product {
  id: string;
  tenant_id: string;
  sku: string;
  category_id: string | null;
  name: string;
  description: string | null;
  price: number;
  stock: number;
  min_stock: number;
  image_url: string | null;
  is_active: boolean;
}

export interface ProductAlternative {
  product_id: string;
  alternative_id: string;
  priority: number;
  alternative: Product;
}

export interface OrderItemInput {
  product_id: string;
  quantity: number;
}

export interface CreateOrderResult {
  order_id: string;
  ticket_code: string;
  total: number;
}

@Injectable({ providedIn: 'root' })
export class CatalogService {
  constructor(private supabase: SupabaseService) {}

  async getTenantBySlug(slug: string = DEFAULT_TENANT_SLUG): Promise<TenantInfo | null> {
    const { data, error } = await this.supabase.client
      .from('tenants')
      .select('id, slug, nombre, direccion, horario_retiro, activo')
      .eq('slug', slug)
      .eq('activo', true)
      .maybeSingle();

    if (error) throw new Error(error.message);
    return data as TenantInfo | null;
  }

  async getStoreSettings(tenantId?: string): Promise<StoreSettings | null> {
    let query = this.supabase.client
      .from('store_settings')
      .select(
        'id, tenant_id, store_name, whatsapp, address, currency, module_online_payment, module_notifications, module_multi_branch'
      );

    if (tenantId) {
      query = query.eq('tenant_id', tenantId);
    }

    const { data, error } = await query.limit(1).maybeSingle();

    if (error) throw new Error(error.message);
    return data as StoreSettings | null;
  }

  async getCategories(tenantId?: string): Promise<Category[]> {
    let query = this.supabase.client
      .from('categories')
      .select('id, tenant_id, name, sort_order, is_active')
      .eq('is_active', true)
      .order('sort_order', { ascending: true });

    if (tenantId) {
      query = query.eq('tenant_id', tenantId);
    }

    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return (data ?? []) as Category[];
  }

  async getProducts(options?: {
    tenantId?: string;
    categoryId?: string;
    includeOutOfStock?: boolean;
    includeInactive?: boolean;
  }): Promise<Product[]> {
    let query = this.supabase.client
      .from('products')
      .select(
        'id, tenant_id, sku, category_id, name, description, price, stock, min_stock, image_url, is_active'
      )
      .order('name', { ascending: true });

    if (!options?.includeInactive) {
      query = query.eq('is_active', true);
    }

    if (options?.tenantId) {
      query = query.eq('tenant_id', options.tenantId);
    }

    if (options?.categoryId) {
      query = query.eq('category_id', options.categoryId);
    }

    if (options?.includeOutOfStock === false) {
      query = query.gt('stock', 0);
    }

    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return (data ?? []) as Product[];
  }

  /**
   * Devuelve alternativas activas y con stock (> 0) para uno o varios productos sin stock.
   */
  async getAvailableAlternatives(
    productIds: string[],
    tenantId?: string
  ): Promise<Record<string, Product[]>> {
    if (!productIds.length) return {};

    let query = this.supabase.client
      .from('product_alternatives')
      .select(
        `
        product_id,
        alternative_id,
        priority,
        alternative:products!product_alternatives_alternative_id_fkey (
          id,
          tenant_id,
          sku,
          category_id,
          name,
          description,
          price,
          stock,
          min_stock,
          image_url,
          is_active
        )
      `
      )
      .in('product_id', productIds)
      .order('priority', { ascending: true });

    if (tenantId) {
      query = query.eq('tenant_id', tenantId);
    }

    const { data, error } = await query;
    if (error) throw new Error(error.message);

    const grouped: Record<string, Product[]> = {};
    for (const row of (data ?? []) as unknown as Array<{
      product_id: string;
      alternative: Product | Product[] | null;
    }>) {
      const alt = Array.isArray(row.alternative) ? row.alternative[0] : row.alternative;
      if (!alt || !alt.is_active || alt.stock <= 0) continue;

      if (!grouped[row.product_id]) {
        grouped[row.product_id] = [];
      }
      grouped[row.product_id].push(alt);
    }

    return grouped;
  }

  async createOrder(params: {
    customerName: string;
    customerPhone: string;
    paymentMethod: 'en_local' | 'transferencia' | 'mercadopago';
    items: OrderItemInput[];
    tenantSlug?: string;
  }): Promise<CreateOrderResult> {
    const { data, error } = await this.supabase.client.rpc('create_order', {
      p_customer_name: params.customerName.trim(),
      p_customer_phone: params.customerPhone.trim(),
      p_payment_method: params.paymentMethod,
      p_items: params.items,
      p_tenant_slug: params.tenantSlug ?? DEFAULT_TENANT_SLUG,
    });

    if (error) throw new Error(error.message);
    return data as CreateOrderResult;
  }

  async adjustProductStock(
    productId: string,
    delta: number,
    reason: string = 'manual_adjustment'
  ): Promise<number> {
    const { data, error } = await this.supabase.client.rpc(
      'adjust_product_stock',
      {
        p_product_id: productId,
        p_delta: delta,
        p_reason: reason
      }
    );

    if (error) {
      throw new Error(error.message);
    }

    return Number(data);
  }

  async setProductActive(productId: string, isActive: boolean): Promise<void> {
    const { error } = await this.supabase.client
      .from('products')
      .update({ is_active: isActive })
      .eq('id', productId);

    if (error) {
      throw new Error(error.message);
    }
  }
}