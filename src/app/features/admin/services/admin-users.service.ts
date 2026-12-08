import { Injectable } from '@angular/core';
import { SupabaseService } from '../../../core/services/supabase.service';
import { UserProfile } from '../../auth/services/auth.service';

@Injectable({ providedIn: 'root' })
export class AdminUsersService {
  constructor(private readonly supabaseService: SupabaseService) {}

  async listUsers(): Promise<UserProfile[]> {
    const { data, error } = await this.supabaseService.client
      .from('profiles')
      .select('id, full_name, phone, role, is_active')
      .order('full_name');

    if (error) throw new Error(error.message || 'Não foi possível carregar os usuários.');
    return (data ?? []) as UserProfile[];
  }

  async updateRole(userId: string, role: UserProfile['role']): Promise<void> {
    const { error } = await this.supabaseService.client
      .from('profiles')
      .update({ role })
      .eq('id', userId);

    if (error) throw new Error(error.message || 'Não foi possível alterar o perfil.');
  }

  async setActive(userId: string, isActive: boolean): Promise<void> {
    const { error } = await this.supabaseService.client
      .from('profiles')
      .update({ is_active: isActive })
      .eq('id', userId);

    if (error) throw new Error(error.message || 'Não foi possível atualizar o acesso.');
  }
}
