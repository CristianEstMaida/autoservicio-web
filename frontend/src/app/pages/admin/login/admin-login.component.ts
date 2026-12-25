import { Component, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { SupabaseService } from '../../../services/supabase.service';

@Component({
  selector: 'app-admin-login',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  template: `
    <section class="admin-login">
      <h1>Ingreso al panel</h1>
      <form (ngSubmit)="onSubmit()">
        <label>
          Email
          <input type="email" name="email" [(ngModel)]="email" required />
        </label>
        <label>
          Contraseña
          <input type="password" name="password" [(ngModel)]="password" required />
        </label>
        <p *ngIf="errorMsg()" class="error">{{ errorMsg() }}</p>
        <button type="submit" [disabled]="loading()">
          {{ loading() ? 'Ingresando...' : 'Entrar' }}
        </button>
      </form>
      <a routerLink="/">← Volver al catálogo</a>
    </section>
  `
})
export class AdminLoginComponent {
  email = '';
  password = '';
  loading = signal(false);
  errorMsg = signal<string | null>(null);

  constructor(
    private supabase: SupabaseService,
    private router: Router
  ) {}

  async onSubmit(): Promise<void> {
    this.loading.set(true);
    this.errorMsg.set(null);

    try {
      await this.supabase.signIn(this.email.trim(), this.password);
      await this.router.navigate(['/admin']);
    } catch (err: any) {
      this.errorMsg.set(err?.message ?? 'No se pudo iniciar sesión');
    } finally {
      this.loading.set(false);
    }
  }
}