import { Component, OnInit, computed, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AdminOrder, OrdersService, OrderStatus } from '../../../services/orders.service';
import {
  CatalogService,
  DEFAULT_TENANT_SLUG,
  Product
} from '../../../services/catalog.service';
import { SupabaseService } from '../../../services/supabase.service';

type StatusFilter = 'todos' | OrderStatus;
type AdminTab = 'orders' | 'stock';

@Component({
  selector: 'app-admin',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './admin.component.html',
  styleUrl: './admin.component.css'
})
export class AdminComponent implements OnInit {
  readonly filters: { value: StatusFilter; label: string }[] = [
    { value: 'todos', label: 'Todos' },
    { value: 'pendiente', label: 'Pendiente' },
    { value: 'listo', label: 'Listo' },
    { value: 'retirado', label: 'Retirado' },
    { value: 'cancelado', label: 'Cancelado' }
  ];

  tenantId = signal<string | null>(null);
  activeTab = signal<AdminTab>('orders');
  orders = signal<AdminOrder[]>([]);
  products = signal<Product[]>([]);
  statusFilter = signal<StatusFilter>('todos');
  searchTerm = signal('');
  loading = signal(true);
  updatingId = signal<string | null>(null);
  stockUpdatingId = signal<string | null>(null);
  stockDeltas = signal<Record<string, number>>({});
  errorMsg = signal<string | null>(null);

  filteredOrders = computed(() => {
    const q = this.searchTerm().trim().toLowerCase();
    const list = this.orders();
    if (!q) return list;

    return list.filter((o) =>
      o.ticket_code?.toLowerCase().includes(q) ||
      o.customer_name?.toLowerCase().includes(q) ||
      (o.customer_phone ?? '').toLowerCase().includes(q)
    );
  });

  pendingCount = computed(
    () => this.orders().filter((o) => o.status === 'pendiente').length
  );
  readyCount = computed(
    () => this.orders().filter((o) => o.status === 'listo').length
  );
  completedCount = computed(
    () => this.orders().filter((o) => o.status === 'retirado').length
  );

  constructor(
    private ordersService: OrdersService,
    private catalogService: CatalogService,
    private supabase: SupabaseService,
    private router: Router
  ) {}

  async ngOnInit(): Promise<void> {
    await this.resolveTenantAndLoad();
  }

  async setFilter(filter: StatusFilter): Promise<void> {
    this.statusFilter.set(filter);
    await this.loadOrders();
  }

  private async resolveTenantAndLoad(): Promise<void> {
    this.loading.set(true);
    this.errorMsg.set(null);

    try {
      const tenant = await this.catalogService.getTenantBySlug(DEFAULT_TENANT_SLUG);
      if (!tenant?.id) {
        this.tenantId.set(null);
        this.orders.set([]);
        this.products.set([]);
        this.errorMsg.set(`No se encontró el local "${DEFAULT_TENANT_SLUG}".`);
        return;
      }

      this.tenantId.set(tenant.id);
      await Promise.all([
        this.loadOrders(false),
        this.loadProducts()
      ]);
    } catch (err: any) {
      this.errorMsg.set(err?.message ?? 'Error al resolver el local');
    } finally {
      this.loading.set(false);
    }
  }

  async loadOrders(manageLoading = true): Promise<void> {
    const currentTenantId = this.tenantId();
    if (!currentTenantId) {
      this.orders.set([]);
      return;
    }

    if (manageLoading) {
      this.loading.set(true);
      this.errorMsg.set(null);
    }

    try {
      const currentFilter = this.statusFilter();
      const rows = await this.ordersService.getOrders({
        status: currentFilter === 'todos' ? undefined : currentFilter,
        tenantId: currentTenantId
      });
      this.orders.set(rows);
    } catch (err: any) {
      this.errorMsg.set(err?.message ?? 'Error al cargar pedidos');
    } finally {
      if (manageLoading) {
        this.loading.set(false);
      }
    }
  }

  async loadProducts(): Promise<void> {
    const currentTenantId = this.tenantId();
    if (!currentTenantId) {
      this.products.set([]);
      return;
    }

    try {
      const rows = await this.catalogService.getProducts({
        tenantId: currentTenantId,
        includeOutOfStock: true,
        includeInactive: true
      });
      this.products.set(rows);
    } catch (err: any) {
      this.errorMsg.set(err?.message ?? 'Error al cargar productos');
    }
  }

  async changeStatus(orderId: string, nextStatus: OrderStatus): Promise<void> {
    this.updatingId.set(orderId);
    this.errorMsg.set(null);

    try {
      await this.ordersService.updateOrderStatus(orderId, nextStatus);
      await this.loadOrders();
      if (nextStatus === 'cancelado') {
        await this.loadProducts();
      }
    } catch (err: any) {
      this.errorMsg.set(err?.message ?? 'No se pudo actualizar el estado');
    } finally {
      this.updatingId.set(null);
    }
  }

  setStockDelta(productId: string, rawValue: string): void {
    const parsed = parseInt(rawValue, 10);
    this.stockDeltas.update((prev) => ({
      ...prev,
      [productId]: Number.isNaN(parsed) ? 0 : parsed
    }));
  }

  getStockDelta(productId: string): number {
    return this.stockDeltas()[productId] ?? 0;
  }

  async applyStockAdjustment(product: Product, customDelta?: number): Promise<void> {
    const delta = customDelta ?? this.getStockDelta(product.id);
    if (!delta || delta === 0) return;

    this.stockUpdatingId.set(product.id);
    this.errorMsg.set(null);

    try {
      const reason = delta > 0 ? 'manual_restock' : 'manual_adjustment';
      const newStock = await this.catalogService.adjustProductStock(
        product.id,
        delta,
        reason
      );

      this.products.update((list) =>
        list.map((p) => (p.id === product.id ? { ...p, stock: newStock } : p))
      );
      this.stockDeltas.update((prev) => ({ ...prev, [product.id]: 0 }));
    } catch (err: any) {
      this.errorMsg.set(err?.message ?? 'No se pudo ajustar el stock');
    } finally {
      this.stockUpdatingId.set(null);
    }
  }

  async toggleProductActive(product: Product): Promise<void> {
    const nextActive = !product.is_active;
    this.stockUpdatingId.set(product.id);
    this.errorMsg.set(null);

    try {
      await this.catalogService.setProductActive(product.id, nextActive);
      this.products.update((list) =>
        list.map((p) => (p.id === product.id ? { ...p, is_active: nextActive } : p))
      );
    } catch (err: any) {
      this.errorMsg.set(err?.message ?? 'No se pudo actualizar el estado del producto');
    } finally {
      this.stockUpdatingId.set(null);
    }
  }

  async logout(): Promise<void> {
    this.tenantId.set(null);
    this.orders.set([]);
    this.products.set([]);
    this.stockDeltas.set({});
    this.activeTab.set('orders');
    await this.supabase.signOut();
    await this.router.navigate(['/admin/login']);
  }
}