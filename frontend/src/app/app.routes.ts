import { Routes } from '@angular/router';
import { adminGuard } from './guards/admin.guard';

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    loadComponent: () =>
      import('./pages/catalog/catalog.component').then((m) => m.CatalogComponent)
  },
  {
    path: 'checkout',
    loadComponent: () =>
      import('./pages/checkout/checkout.component').then((m) => m.CheckoutComponent)
  },
  {
    path: 'admin/login',
    loadComponent: () =>
      import('./pages/admin/login/admin-login.component').then(
        (m) => m.AdminLoginComponent
      )
  },
  {
    path: 'admin',
    //canActivate: [adminGuard],
    loadComponent: () =>
      import('./pages/admin/dashboard/admin.component').then((m) => m.AdminComponent)
  },
  { path: '**', redirectTo: '' }
];