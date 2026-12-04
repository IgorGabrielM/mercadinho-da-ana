import { Injectable } from '@angular/core';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { environment } from '../../../environments/environment';

@Injectable({
    providedIn: 'root'
})
export class SupabaseService {
    private readonly supabase: SupabaseClient;

    constructor() {
        this.supabase = createClient(
            environment.supabaseUrl,
            environment.supabaseKey
        );
    }

    get client(): SupabaseClient {
        return this.supabase;
    }

    async testConnection(): Promise<boolean> {
        const { data, error } = await this.supabase
            .from('products')
            .select('id')
            .limit(1);

        if (error) {
            console.error('Erro ao conectar com Supabase:', error);
            return false;
        }

        console.log('Conexão com Supabase estabelecida!', data);
        return true;
    }
}