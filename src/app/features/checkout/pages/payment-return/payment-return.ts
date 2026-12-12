import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-payment-return-page',
  standalone: true,
  imports: [RouterLink],
  template: `
    <main class="min-h-[70vh] grid place-items-center px-4 py-10">
      <section class="max-w-lg rounded-2xl bg-white p-8 text-center shadow-sm">
        <p class="text-xs font-semibold tracking-[.18em] text-emerald-700">CHECKOUT</p>
        <h1 class="mt-3 text-2xl font-bold text-[#353448]">Você voltou do pagamento</h1>
        <p class="mt-3 text-sm leading-6 text-[#727280]" role="status">
          A confirmação pode levar alguns instantes. Consulte o histórico de compras para
          acompanhar o status do pedido.
        </p>
        <nav class="mt-6 flex flex-wrap justify-center gap-3">
          <a class="rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white" routerLink="/historico-compras">
            Ver histórico de compras
          </a>
          <a class="rounded-lg border border-gray-200 px-4 py-2.5 text-sm font-semibold text-[#353448]" routerLink="/produtos">
            Voltar aos produtos
          </a>
        </nav>
      </section>
    </main>
  `,
})
export class PaymentReturnPage {}
