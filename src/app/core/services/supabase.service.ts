import { Injectable, inject } from '@angular/core';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { environment } from '../../../environments/environment';
import { GlobalLoaderService } from './global-loader.service';

@Injectable({
    providedIn: 'root'
})
export class SupabaseService {
    private readonly supabase: SupabaseClient;
    private readonly trackedClient: SupabaseClient;
    private readonly loader = inject(GlobalLoaderService);

    constructor() {
        this.supabase = createClient(
            environment.supabaseUrl,
            environment.supabaseKey
        );

        this.trackedClient = new Proxy(this.supabase, {
            get: (target, property) => {
                const value = Reflect.get(target, property, target);
                if (property === 'auth' || property === 'functions') {
                    return this.trackObject(value);
                }
                if (property === 'from' || property === 'rpc') {
                    return (...args: unknown[]) => this.trackObject(Reflect.apply(value, target, args) as object);
                }
                return typeof value === 'function' ? value.bind(target) : value;
            }
        }) as SupabaseClient;
    }

    get client(): SupabaseClient {
        return this.trackedClient;
    }

    async testConnection(): Promise<boolean> {
        const { data, error } = await this.client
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

    private trackObject<T extends object>(target: T): T {
        return new Proxy(target, {
            get: (object, property) => {
                const value = Reflect.get(object, property, object);
                if (typeof value !== 'function') return value;

                return (...args: unknown[]) => {
                    const result = Reflect.apply(value, object, args);
                    if (result instanceof Promise) {
                        return this.loader.track(result);
                    }
                    if (result && (typeof result === 'object' || typeof result === 'function') &&
                        typeof (result as { then?: unknown }).then === 'function') {
                        return this.trackObject(result as object);
                    }
                    return result;
                };
            }
        });
    }
}
