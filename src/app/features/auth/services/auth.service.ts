import { Injectable } from '@angular/core';
import { SupabaseService } from '../../../core/services/supabase.service';

export interface UserProfile {
  id: string;
  full_name: string;
  phone: string | null;
  role: 'admin' | 'employee';
  is_active: boolean;
}

export interface RegisterData {
  phone: string;
  cep: string;
  endereco: string;
  numero: string;
  complemento: string;
  bairro: string;
  cidade: string;
  estado: string;
}

@Injectable({
  providedIn: 'root'
})
export class AuthService {
  constructor(
    private readonly supabaseService: SupabaseService
  ) {}

  async login(email: string, password: string): Promise<UserProfile> {
    const { data, error } =
      await this.supabaseService.client.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password
      });

    if (error || !data.user) {
      throw new Error('E-mail ou senha inválidos.');
    }

    const { data: profile, error: profileError } =
      await this.supabaseService.client
        .from('profiles')
        .select('id, full_name, phone, role, is_active')
        .eq('id', data.user.id)
        .single();

    if (profileError || !profile) {
      await this.supabaseService.client.auth.signOut();
      throw new Error('Não foi possível carregar seu perfil.');
    }

    if (!profile.is_active) {
      await this.supabaseService.client.auth.signOut();
      throw new Error('Seu acesso está desativado. Procure o administrador.');
    }

    return profile as UserProfile;
  }

  async register(
      fullName: string,
      email: string,
      password: string,
      address: RegisterData
  ): Promise<UserProfile> {
    const { data, error } =
        await this.supabaseService.client.auth.signUp({
          email: email.trim().toLowerCase(),
          password,
          options: {
            data: {
              full_name: fullName.trim(),
              phone: address.phone,
              cep: address.cep,
              endereco: address.endereco,
              numero: address.numero,
              complemento: address.complemento,
              bairro: address.bairro,
              cidade: address.cidade,
              estado: address.estado
            }
          }
        });

    if (error) {
      throw new Error(error.message);
    }

    if (!data.user) {
      throw new Error('Não foi possível criar a conta. Tente novamente.');
    }

    let userId = data.user.id;

    if (!data.session) {
      const { data: signInData, error: signInError } =
        await this.supabaseService.client.auth.signInWithPassword({
          email: email.trim().toLowerCase(),
          password
        });

      if (signInError || !signInData.session || !signInData.user) {
        throw new Error(
          'A conta foi criada, mas o Supabase exige a confirmação do e-mail antes do primeiro acesso. Confirme o e-mail enviado e depois entre com sua conta.'
        );
      }

      userId = signInData.user.id;
    }

    const { data: profile, error: profileError } =
        await this.supabaseService.client
            .from('profiles')
            .select('id, full_name, phone, role, is_active')
            .eq('id', userId)
            .single();

    if (profileError || !profile) {
      await this.supabaseService.client.auth.signOut();
      throw new Error('Não foi possível carregar seu perfil.');
    }

    if (!profile.is_active) {
      await this.supabaseService.client.auth.signOut();
      throw new Error('Seu acesso está desativado.');
    }

    return profile as UserProfile;
  }

  async logout(): Promise<void> {
    const { error } =
      await this.supabaseService.client.auth.signOut();

    if (error) {
      throw new Error('Não foi possível encerrar a sessão.');
    }
  }

  async getCurrentSession() {
    const { data, error } =
      await this.supabaseService.client.auth.getSession();

    if (error) {
      throw error;
    }

    return data.session;
  }
}
