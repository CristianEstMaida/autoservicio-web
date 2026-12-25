import { Injectable } from '@angular/core';
import { SupabaseService } from './supabase.service';

export interface CreateOrderItem {
  product_id: string;
  quantity: number;
}

export interface CreateOrderResponse {
  order_id: string;
  ticket_code: string;
  total: number;
}

@Injectable({ providedIn: 'root' })
export class OrdersService {
  constructor(private supabase: SupabaseService) {}

  async createOrder(
    customerName: string,
    customerPhone: string,
    paymentMethod: 'en_local' | 'transferencia' | 'mercadopago',
    items: CreateOrderItem[]
  ): Promise<CreateOrderResponse> {
    const { data, error } = await this.supabase.client.rpc('create_order', {
      p_customer_name: customerName,
      p_customer_phone: customerPhone,
      p_payment_method: paymentMethod,
      p_items: items
    });

    if (error) {
      throw new Error(error.message);
    }

    return data as CreateOrderResponse;
  }
}