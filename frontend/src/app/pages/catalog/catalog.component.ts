import { Component, OnInit, computed, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import {
  CatalogService,
  Category,
  DEFAULT_TENANT_SLUG,
  Product,
  StoreSettings,
  TenantInfo
} from '../../services/catalog.service';
import { CartService } from '../../services/cart.service';

@Component({
  selector: 'app-catalog',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './catalog.component.html',
  styleUrl: './catalog.component.css'
})
export class CatalogComponent implements OnInit {
  tenant = signal<TenantInfo | null>(null);
  settings = signal<StoreSettings | null>(null);
  categories = signal<Category[]>([]);
  products = signal<Product[]>([]);
  alternativesByProduct = signal<Record<string, Product[]>>({});
  selectedCategoryId = signal<string | null>(null);
  searchQuery = signal('');
  loading = signal(true);
  errorMsg = signal<string | null>(null);
  brokenImages = signal<Set<string>>(new Set());

  filteredProducts = computed(() => {
    const query = this.searchQuery().trim().toLowerCase();
    const list = this.products();
    if (!query) return list;

    return list.filter(
      product =>
        product.name.toLowerCase().includes(query) ||
        (product.description ?? '').toLowerCase().includes(query) ||
        (product.sku ?? '').toLowerCase().includes(query)
    );
  });

  constructor(
    private catalogService: CatalogService,
    public cartService: CartService
  ) {}

  async ngOnInit(): Promise<void> {
    await this.loadCatalog();
  }

  async loadCatalog(): Promise<void> {
    this.loading.set(true);
    this.errorMsg.set(null);

    try {
      const tenant = await this.catalogService.getTenantBySlug(DEFAULT_TENANT_SLUG);
      this.tenant.set(tenant);
      const tenantId = tenant?.id;

      const [settings, categories, products] = await Promise.all([
        this.catalogService.getStoreSettings(tenantId),
        this.catalogService.getCategories(tenantId),
        this.catalogService.getProducts({
          tenantId,
          includeOutOfStock: true
        })
      ]);

      this.settings.set(settings);
      this.categories.set(categories);
      this.products.set(products);
      await this.loadAlternativesForProducts(products, tenantId);
    } catch (err: any) {
      this.errorMsg.set(err?.message ?? 'Error al cargar el catálogo');
    } finally {
      this.loading.set(false);
    }
  }

  async filterByCategory(categoryId: string | null): Promise<void> {
    this.selectedCategoryId.set(categoryId);
    this.loading.set(true);
    this.errorMsg.set(null);

    try {
      const tenantId = this.tenant()?.id;
      const filtered = await this.catalogService.getProducts({
        tenantId,
        categoryId: categoryId ?? undefined,
        includeOutOfStock: true
      });
      this.products.set(filtered);
      await this.loadAlternativesForProducts(filtered, tenantId);
    } catch (err: any) {
      this.errorMsg.set(err?.message ?? 'Error al filtrar productos');
    } finally {
      this.loading.set(false);
    }
  }

  private async loadAlternativesForProducts(
    products: Product[],
    tenantId?: string
  ): Promise<void> {
    const outOfStockIds = products
      .filter(p => p.stock <= 0)
      .map(p => p.id);

    if (outOfStockIds.length === 0) {
      this.alternativesByProduct.set({});
      return;
    }

    const grouped = await this.catalogService.getAvailableAlternatives(
      outOfStockIds,
      tenantId
    );
    this.alternativesByProduct.set(grouped);
  }

  getAlternatives(productId: string): Product[] {
    return this.alternativesByProduct()[productId] ?? [];
  }

  getLowStockThreshold(product: Product): number {
    return product.min_stock && product.min_stock > 0 ? product.min_stock : 3;
  }

  onSearchInput(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.searchQuery.set(value);
  }

  onImageError(productId: string): void {
    this.brokenImages.update(prev => {
      const next = new Set(prev);
      next.add(productId);
      return next;
    });
  }

  isImageBroken(productId: string): boolean {
    return this.brokenImages().has(productId);
  }

  getInitials(name: string): string {
    return name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map(part => part[0]?.toUpperCase() ?? '')
      .join('');
  }

  getQuantityInCart(productId: string): number {
    return this.cartService.items().find(item => item.product.id === productId)?.quantity ?? 0;
  }

  addToCart(product: Product): void {
    if (product.stock <= 0) return;
    const current = this.getQuantityInCart(product.id);
    if (current >= product.stock) return;
    this.cartService.addItem(product);
  }

  decrementFromCart(product: Product): void {
    const current = this.getQuantityInCart(product.id);
    if (current <= 1) {
      this.cartService.removeItem(product.id);
    } else {
      this.cartService.updateQuantity(product.id, current - 1);
    }
  }
}