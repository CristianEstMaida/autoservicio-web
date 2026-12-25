import { Component, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { SupabaseService } from '../../../services/supabase.service';

@Component({
  selector: 'app-admin-login',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './admin-login.component.html',
  styleUrl: './admin-login.component.css'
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