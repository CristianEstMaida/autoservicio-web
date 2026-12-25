import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { CatalogService, Category, Product, StoreSettings } from '../../services/catalog.service';

@Component({
  selector: 'app-catalog',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './catalog.component.html'
})
export class CatalogComponent implements OnInit {
  settings: StoreSettings | null = null;
  categories: Category[] = [];
  products: Product[] = [];
  selectedCategoryId: string | null = null;
  loading = true;
  errorMsg: string | null = null;

  constructor(private catalogService: CatalogService) {}

  async ngOnInit(): Promise<void> {
    await this.loadCatalog();
  }

  async loadCatalog(): Promise<void> {
    this.loading = true;
    this.errorMsg = null;

    try {
      const [settings, categories, products] = await Promise.all([
        this.catalogService.getStoreSettings(),
        this.catalogService.getCategories(),
        this.catalogService.getProducts()
      ]);

      this.settings = settings;
      this.categories = categories;
      this.products = products;
    } catch (err: any) {
      this.errorMsg = err?.message ?? 'Error al cargar el catálogo';
    } finally {
      this.loading = false;
    }
  }

  async filterByCategory(categoryId: string | null): Promise<void> {
    this.selectedCategoryId = categoryId;
    this.loading = true;

    try {
      this.products = await this.catalogService.getProducts(categoryId ?? undefined);
    } catch (err: any) {
      this.errorMsg = err?.message ?? 'Error al filtrar productos';
    } finally {
      this.loading = false;
    }
  }
}