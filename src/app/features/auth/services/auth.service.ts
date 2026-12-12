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

  async requestPasswordReset(email: string): Promise<void> {
    const { error } = await this.supabaseService.client.auth.resetPasswordForEmail(
      email.trim().toLowerCase(),
      { redirectTo: `${window.location.origin}/redefinir-senha` }
    );
    if (error) throw new Error(error.message);
  }

  async updatePassword(password: string): Promise<void> {
    const { error } = await this.supabaseService.client.auth.updateUser({ password });
    if (error) throw new Error(error.message);
  }

  async register(
      fullName: string,
      email: string,
      password: string,
      address: RegisterData
  ): Promise<UserProfile | null> {
    const { data, error } =
        await this.supabaseService.client.auth.signUp({
          email: email.trim().toLowerCase(),
          password,
          options: {
            emailRedirectTo: `${window.location.origin}/auth/callback`,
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
      if (data.user.identities?.length === 0) {
        throw new Error('Este e-mail já está cadastrado. Entre na sua conta ou use outro e-mail.');
      }

      const { data: signInData, error: signInError } =
          await this.supabaseService.client.auth.signInWithPassword({
            email: email.trim().toLowerCase(),
            password
          });

      if (signInError || !signInData.session || !signInData.user) {
        // A new account without a session must confirm its e-mail before login.
        return null;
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

  async getCurrentUser() {
    const { data, error } =
        await this.supabaseService.client.auth.getUser();

    if (error) {
      throw error;
    }

    return data.user;
  }

  async getCurrentUserRole(): Promise<UserProfile['role'] | null> {
    const user = await this.getCurrentUser();
    if (!user) return null;

    const { data, error } = await this.supabaseService.client
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .single();

    if (error || !data) return null;
    return data.role as UserProfile['role'];
  }

  async getCurrentProfile(): Promise<UserProfile | null> {
    const user = await this.getCurrentUser();
    if (!user) return null;

    const { data, error } = await this.supabaseService.client
      .from('profiles')
      .select('id, full_name, phone, role, is_active')
      .eq('id', user.id)
      .single();

    if (error || !data) return null;
    return data as UserProfile;
  }

  async getCurrentSession() {
    const { data, error } =
        await this.supabaseService.client.auth.getSession();

    if (error) {
      throw error;
    }

    return data.session;
  }

  async signInWithGoogle(
      redirectTo: string = `${window.location.origin}/dashboard`
  ): Promise<void> {
    const { error } =
        await this.supabaseService.client.auth.signInWithOAuth({
          provider: 'google',
          options: {
            redirectTo
          }
        });

    if (error) {
      throw new Error(`Erro ao iniciar login com Google: ${error.message}`);
    }
  }

  async completeGoogleProfile(
      fullName: string,
      address: RegisterData
  ): Promise<UserProfile> {
    const user = await this.getCurrentUser();

    if (!user) {
      throw new Error('Sessão do Google não encontrada. Tente novamente.');
    }

    const cleanName =
        fullName.trim() ||
        (user.user_metadata?.['full_name'] as string) ||
        (user.user_metadata?.['name'] as string) ||
        '';

    // Mantém os dados espelhados no user_metadata caso o backend/trigger use metadados
    const { error: updateMetaError } =
        await this.supabaseService.client.auth.updateUser({
          data: {
            full_name: cleanName,
            phone: address.phone,
            cep: address.cep,
            endereco: address.endereco,
            numero: address.numero,
            complemento: address.complemento,
            bairro: address.bairro,
            cidade: address.cidade,
            estado: address.estado
          }
        });

    if (updateMetaError) {
      throw new Error(updateMetaError.message);
    }

    // Avoid a write when an auth.users trigger already created this profile.
    const { data: existingProfile, error: existingProfileError } = await this.supabaseService.client
      .from('profiles')
      .select('id')
      .eq('id', user.id)
      .maybeSingle();

    if (existingProfileError) {
      await this.supabaseService.client.auth.signOut();
      throw new Error(`Não foi possível consultar seu perfil: ${existingProfileError.message}`);
    }

    if (!existingProfile) {
      // A duplicate can still happen if a database trigger inserts the row between
      // the lookup and this insert. Treat that race as an already-created profile.
      const { error: insertError } = await this.supabaseService.client
        .from('profiles')
        .insert({
          id: user.id,
          full_name: cleanName,
          phone: address.phone || null,
          role: 'employee',
          is_active: true
        });

      if (insertError && insertError.code !== '23505') {
        await this.supabaseService.client.auth.signOut();
        throw new Error(`Não foi possível salvar seu perfil: ${insertError.message}`);
      }
    }

    const { data: profile, error: profileError } = await this.supabaseService.client
      .from('profiles')
      .select('id, full_name, phone, role, is_active')
      .eq('id', user.id)
      .single();

    if (profileError || !profile) {
      await this.supabaseService.client.auth.signOut();
      throw new Error('Não foi possível salvar seu perfil.');
    }

    if (!profile.is_active) {
      await this.supabaseService.client.auth.signOut();
      throw new Error('Seu acesso está desativado.');
    }

    // Se você tiver uma tabela de endereços (ex.: addresses), descomente e ajuste os nomes das colunas:
    /*
    const { error: addressError } = await this.supabaseService.client
      .from('addresses')
      .upsert(
        {
          user_id: user.id,
          cep: address.cep,
          street: address.endereco,
          number: address.numero,
          complement: address.complemento,
          neighborhood: address.bairro,
          city: address.cidade,
          state: address.estado
        },
        { onConflict: 'user_id' }
      );

    if (addressError) {
      throw new Error('Perfil salvo, mas não foi possível salvar o endereço.');
    }
    */

    return profile as UserProfile;
  }

  async logout(): Promise<void> {
    const { error } =
        await this.supabaseService.client.auth.signOut();

    if (error) {
      throw new Error('Não foi possível encerrar a sessão.');
    }
  }

  async signOut(): Promise<void> {
    await this.logout();
  }
}
