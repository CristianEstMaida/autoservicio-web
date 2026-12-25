import { Routes } from '@angular/router';
import { CatalogComponent } from './pages/catalog/catalog.component';
import { CheckoutComponent } from './pages/checkout/checkout.component';

export const routes: Routes = [
  { path: '', component: CatalogComponent, pathMatch: 'full' },
  { path: 'checkout', component: CheckoutComponent },
  { path: '**', redirectTo: '' }
];