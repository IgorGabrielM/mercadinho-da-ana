import {Injectable} from '@angular/core';
import {GlobalLoaderService} from './global-loader.service';

export interface CepResponse {
    cep: string;
    logradouro: string;
    complemento: string;
    bairro: string;
    localidade: string;
    uf: string;
    erro?: boolean;
}

@Injectable({
    providedIn: 'root'
})
export class CepService {
    constructor(private readonly loader: GlobalLoaderService) {}

    async search(cep: string): Promise<CepResponse | null> {
        const cleanCep = cep.replace(/\D/g, '');

        if (cleanCep.length !== 8) {
            throw new Error('Informe um CEP válido.');
        }

        return this.loader.track(this.fetchCep(cleanCep));
    }

    private async fetchCep(cleanCep: string): Promise<CepResponse | null> {
        try {
            const response = await fetch(
                `https://viacep.com.br/ws/${cleanCep}/json/`
            );

            if (!response.ok) {
                throw new Error('Não foi possível consultar o CEP.');
            }

            const data: CepResponse = await response.json();

            if (data.erro) {
                return null;
            }

            return data;

        } catch {
            throw new Error('Erro ao consultar o CEP. Tente novamente.');
        }
    }
}
