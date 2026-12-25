import { Injectable, computed, signal } from '@angular/core';
import { Product } from './catalog.service';

export interface CartItem {
  product: Product;
  quantity: number;
}

const STORAGE_KEY = 'autoservicio_cart';

@Injectable({ providedIn: 'root' })
export class CartService {
  private readonly itemsSignal = signal<CartItem[]>(this.loadFromStorage());

  readonly items = this.itemsSignal.asReadonly();

  readonly totalItems = computed(() =>
    this.itemsSignal().reduce((acc, item) => acc + item.quantity, 0)
  );

  readonly totalPrice = computed(() =>
    this.itemsSignal().reduce((acc, item) => acc + item.product.price * item.quantity, 0)
  );

  addItem(product: Product): void {
    const current = [...this.itemsSignal()];
    const index = current.findIndex((item) => item.product.id === product.id);

    if (index >= 0) {
      if (current[index].quantity < product.stock) {
        current[index] = {
          ...current[index],
          quantity: current[index].quantity + 1
        };
      }
    } else if (product.stock > 0) {
      current.push({ product, quantity: 1 });
    }

    this.updateState(current);
  }

  updateQuantity(productId: string, quantity: number): void {
    if (quantity <= 0) {
      this.removeItem(productId);
      return;
    }

    const updated = this.itemsSignal().map((item) => {
      if (item.product.id !== productId) return item;
      const safeQty = Math.min(quantity, item.product.stock);
      return { ...item, quantity: safeQty };
    });

    this.updateState(updated);
  }

  removeItem(productId: string): void {
    const updated = this.itemsSignal().filter((item) => item.product.id !== productId);
    this.updateState(updated);
  }

  clear(): void {
    this.updateState([]);
  }

  toOrderItems(): { product_id: string; quantity: number }[] {
    return this.itemsSignal().map((item) => ({
      product_id: item.product.id,
      quantity: item.quantity
    }));
  }

  private updateState(items: CartItem[]): void {
    this.itemsSignal.set(items);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  }

  private loadFromStorage(): CartItem[] {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? (JSON.parse(raw) as CartItem[]) : [];
    } catch {
      return [];
    }
  }
}