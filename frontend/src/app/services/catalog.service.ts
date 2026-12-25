import { Injectable } from '@angular/core';
import { SupabaseService } from './supabase.service';

export interface StoreSettings {
  id: string;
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
  name: string;
  sort_order: number;
}

export interface Product {
  id: string;
  category_id: string | null;
  name: string;
  description: string | null;
  price: number;
  stock: number;
  image_url: string | null;
}

@Injectable({ providedIn: 'root' })
export class CatalogService {
  constructor(private supabase: SupabaseService) {}

  async getStoreSettings(): Promise<StoreSettings | null> {
    const { data, error } = await this.supabase.client
      .from('store_settings')
      .select('*')
      .limit(1)
      .maybeSingle();

    if (error) throw new Error(error.message);
    return data as StoreSettings | null;
  }

  async getCategories(): Promise<Category[]> {
    const { data, error } = await this.supabase.client
      .from('categories')
      .select('id, name, sort_order')
      .eq('is_active', true)
      .order('sort_order', { ascending: true });

    if (error) throw new Error(error.message);
    return (data ?? []) as Category[];
  }

  async getProducts(categoryId?: string): Promise<Product[]> {
    let query = this.supabase.client
      .from('products')
      .select('id, category_id, name, description, price, stock, image_url')
      .eq('is_active', true)
      .order('name', { ascending: true });

    if (categoryId) {
      query = query.eq('category_id', categoryId);
    }

    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return (data ?? []) as Product[];
  }
}