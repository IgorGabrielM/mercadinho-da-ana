import { Component, inject } from '@angular/core';
import {ToastService} from "../../core/services/toast.service";

@Component({
    selector: 'app-toast-container',
    standalone: true,
    template: `
    <div
      class="toast-viewport"
      aria-live="polite"
      aria-relevant="additions removals"
    >
      @for (toast of toastService.toasts(); track toast.id) {
        <div
          class="toast"
          [class.toast--success]="toast.type === 'success'"
          [class.toast--error]="toast.type === 'error'"
          role="status"
        >
          <span class="toast__text">{{ toast.text }}</span>
          <button
            type="button"
            class="toast__close"
            aria-label="Fechar notificação"
            (click)="toastService.dismiss(toast.id)"
          >
            ×
          </button>
        </div>
      }
    </div>
  `,
    styles: [`
    .toast-viewport {
      position: fixed;
      top: 1rem;
      right: 1rem;
      z-index: 9999;
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
      max-width: 24rem;
    }

    .toast {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.75rem;
      padding: 0.75rem 1rem;
      border-radius: 0.5rem;
      color: #ffffff;
      font-size: 0.875rem;
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.16);
    }

    .toast--success {
      background-color: #191580;
    }

    .toast--error {
      background-color: #b91c1c;
    }

    .toast__close {
      border: none;
      background: transparent;
      color: inherit;
      font-size: 1.25rem;
      line-height: 1;
      cursor: pointer;
      padding: 0;
    }
  `]
})
export class ToastContainerComponent {
    protected readonly toastService = inject(ToastService);
}