import { Injectable } from '@angular/core';
import { SupabaseService } from './supabase.service';

export const DEFAULT_TENANT_SLUG = 'punto-cafe';

export type OrderStatus = 'pendiente' | 'listo' | 'retirado' | 'cancelado';

export interface CreateOrderItem {
  product_id: string;
  quantity: number;
}

export interface CreateOrderResponse {
  order_id: string;
  ticket_code: string;
  total: number;
}

export interface OrderItemDetail {
  id: string;
  product_id: string;
  product_name?: string;
  quantity: number;
  unit_price: number;
  subtotal?: number;
  products: { name: string } | null;
}

export interface AdminOrder {
  id: string;
  tenant_id?: string;
  ticket_code: string;
  customer_name: string;
  customer_phone: string;
  payment_method: 'en_local' | 'transferencia' | 'mercadopago';
  status: OrderStatus;
  total: number;
  created_at: string;
  order_items: OrderItemDetail[];
}

@Injectable({ providedIn: 'root' })
export class OrdersService {
  constructor(private supabase: SupabaseService) {}

  async createOrder(
    customerName: string,
    customerPhone: string,
    paymentMethod: 'en_local' | 'transferencia' | 'mercadopago',
    items: CreateOrderItem[],
    tenantSlug: string = DEFAULT_TENANT_SLUG
  ): Promise<CreateOrderResponse> {
    const { data, error } = await this.supabase.client.rpc('create_order', {
      p_customer_name: customerName.trim(),
      p_customer_phone: customerPhone.trim(),
      p_payment_method: paymentMethod,
      p_items: items,
      p_tenant_slug: tenantSlug
    });

    if (error) {
      throw new Error(error.message);
    }

    const row = Array.isArray(data) ? data[0] : data;
    return row as CreateOrderResponse;
  }

  async getOrders(options?: {
    status?: OrderStatus;
    tenantId?: string;
  }): Promise<AdminOrder[]> {
    let query = this.supabase.client
      .from('orders')
      .select(`
        id,
        tenant_id,
        ticket_code,
        customer_name,
        customer_phone,
        payment_method,
        status,
        total,
        created_at,
        order_items (
          id,
          product_id,
          product_name,
          quantity,
          unit_price,
          subtotal,
          products ( name )
        )
      `)
      .order('created_at', { ascending: false });

    if (options?.tenantId) {
      query = query.eq('tenant_id', options.tenantId);
    }

    if (options?.status) {
      query = query.eq('status', options.status);
    }

    const { data, error } = await query;
    if (error) {
      throw new Error(error.message);
    }

    return (data ?? []) as unknown as AdminOrder[];
  }

  async updateOrderStatus(orderId: string, status: OrderStatus): Promise<void> {
    if (status === 'cancelado') {
      const { error } = await this.supabase.client.rpc(
        'cancel_order_and_restore_stock',
        { p_order_id: orderId }
      );

      if (error) {
        throw new Error(error.message);
      }
      return;
    }

    const { error } = await this.supabase.client
      .from('orders')
      .update({ status })
      .eq('id', orderId);

    if (error) {
      throw new Error(error.message);
    }
  }
}