import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { CartService } from '../../services/cart.service';
import { CatalogService, StoreSettings } from '../../services/catalog.service';
import { CreateOrderResponse, OrdersService } from '../../services/orders.service';

type PaymentMethod = 'en_local' | 'transferencia' | 'mercadopago';

@Component({
  selector: 'app-checkout',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './checkout.component.html',
  styleUrl: './checkout.component.css'
})
export class CheckoutComponent implements OnInit {
  settings: StoreSettings | null = null;

  customerName = '';
  customerPhone = '';
  paymentMethod: PaymentMethod = 'en_local';

  submitting = false;
  errorMsg: string | null = null;
  ticket: CreateOrderResponse | null = null;

  constructor(
    public cartService: CartService,
    private catalogService: CatalogService,
    private ordersService: OrdersService
  ) {}

  async ngOnInit(): Promise<void> {
    this.settings = await this.catalogService.getStoreSettings();
  }

  increment(productId: string, currentQty: number): void {
    this.cartService.updateQuantity(productId, currentQty + 1);
  }

  decrement(productId: string, currentQty: number): void {
    this.cartService.updateQuantity(productId, currentQty - 1);
  }

  remove(productId: string): void {
    this.cartService.removeItem(productId);
  }

  getWhatsAppUrl(phone: string | null | undefined, ticketCode: string): string | null {
    if (!phone) return null;
    const cleanPhone = phone.replace(/\D/g, '');
    if (!cleanPhone) return null;

    const message = encodeURIComponent(
      `Hola, acabo de hacer el pedido ${ticketCode} para retiro en local.`
    );
    return `https://wa.me/${cleanPhone}?text=${message}`;
  }

  async submitOrder(): Promise<void> {
    this.errorMsg = null;

    const name = this.customerName.trim();
    if (!name) {
      this.errorMsg = 'Ingresá tu nombre para la reserva.';
      return;
    }

    const orderItems = this.cartService.toOrderItems();
    if (orderItems.length === 0) {
      this.errorMsg = 'El carrito está vacío.';
      return;
    }

    this.submitting = true;
    try {
      const response = await this.ordersService.createOrder(
        name,
        this.customerPhone.trim(),
        this.paymentMethod,
        orderItems
      );

      this.ticket = response;
      this.cartService.clear();
      this.customerName = '';
      this.customerPhone = '';
    } catch (err: any) {
      this.errorMsg = err?.message ?? 'No se pudo registrar la reserva.';
    } finally {
      this.submitting = false;
    }
  }
}