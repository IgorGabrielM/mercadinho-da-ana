import { CommonModule } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService, UserProfile } from '../../../auth/services/auth.service';
import { AdminUsersService } from '../../services/admin-users.service';

@Component({
  selector: 'app-admin-users',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './users.html',
  styleUrl: './users.css'
})
export class AdminUsersPage {
  private readonly auth = inject(AuthService);
  private readonly usersService = inject(AdminUsersService);
  private readonly router = inject(Router);

  protected readonly users = signal<UserProfile[]>([]);
  protected readonly loading = signal(true);
  protected readonly busyUserId = signal<string | null>(null);
  protected readonly expandedUserId = signal<string | null>(null);
  protected readonly currentUserId = signal<string | null>(null);
  protected readonly errorMessage = signal('');

  constructor() {
    void this.load();
  }

  private async load(): Promise<void> {
    this.loading.set(true);
    this.errorMessage.set('');
    try {
      const current = await this.auth.getCurrentUser();
      if (!current) {
        await this.router.navigate(['/login']);
        return;
      }
      this.currentUserId.set(current.id);
      const role = await this.auth.getCurrentUserRole();
      if (role !== 'admin') {
        await this.router.navigate(['/login']);
        return;
      }
      this.users.set(await this.usersService.listUsers());
    } catch (error) {
      this.errorMessage.set(error instanceof Error ? error.message : 'Não foi possível carregar os usuários.');
    } finally {
      this.loading.set(false);
    }
  }

  protected async changeRole(user: UserProfile, role: UserProfile['role']): Promise<void> {
    if (this.isSelf(user)) return;
    await this.perform(user, async () => {
      await this.usersService.updateRole(user.id, role);
      this.users.update((items) => items.map((item) => item.id === user.id ? { ...item, role } : item));
    });
  }

  protected async toggleActive(user: UserProfile): Promise<void> {
    if (this.isSelf(user)) return;
    const isActive = !user.is_active;
    await this.perform(user, async () => {
      await this.usersService.setActive(user.id, isActive);
      this.users.update((items) => items.map((item) => item.id === user.id ? { ...item, is_active: isActive } : item));
    });
  }

  private async perform(user: UserProfile, action: () => Promise<void>): Promise<void> {
    this.busyUserId.set(user.id);
    this.errorMessage.set('');
    try { await action(); }
    catch (error) { this.errorMessage.set(error instanceof Error ? error.message : 'Não foi possível atualizar o usuário.'); }
    finally { this.busyUserId.set(null); }
  }

  protected toggleExpanded(userId: string): void {
    this.expandedUserId.set(this.expandedUserId() === userId ? null : userId);
  }

  protected isSelf(user: UserProfile): boolean { return user.id === this.currentUserId(); }
}
