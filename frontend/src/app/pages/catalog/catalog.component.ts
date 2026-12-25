import { Component, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { CatalogService, Category, Product, StoreSettings } from '../../services/catalog.service';
import { CartService } from '../../services/cart.service';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-catalog',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './catalog.component.html'
})
export class CatalogComponent implements OnInit {
  settings = signal<StoreSettings | null>(null);
  categories = signal<Category[]>([]);
  products = signal<Product[]>([]);
  selectedCategoryId = signal<string | null>(null);
  loading = signal(true);
  errorMsg = signal<string | null>(null);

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
      const [settings, categories, products] = await Promise.all([
        this.catalogService.getStoreSettings(),
        this.catalogService.getCategories(),
        this.catalogService.getProducts()
      ]);

      this.settings.set(settings);
      this.categories.set(categories);
      this.products.set(products);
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
      const filtered = await this.catalogService.getProducts(categoryId ?? undefined);
      this.products.set(filtered);
    } catch (err: any) {
      this.errorMsg.set(err?.message ?? 'Error al filtrar productos');
    } finally {
      this.loading.set(false);
    }
  }

  addToCart(product: Product): void {
    this.cartService.addItem(product);
  }
}