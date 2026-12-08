import { Component, inject } from '@angular/core';
import { GlobalLoaderService } from '../../core/services/global-loader.service';

@Component({
  selector: 'app-global-loader',
  standalone: true,
  template: `
    @if (loader.isLoading()) {
      <div class="global-loader" role="status" aria-live="polite" aria-label="Carregando">
        <span class="global-loader__spinner" aria-hidden="true"></span>
        <span class="global-loader__label">Carregando…</span>
      </div>
    }
  `,
  styles: [`
    .global-loader {
      position: fixed;
      z-index: 11000;
      top: 1rem;
      right: 1rem;
      display: flex;
      align-items: center;
      gap: .65rem;
      padding: .65rem .85rem;
      border: 1px solid #e3ebe5;
      border-radius: 999px;
      background: #ffffffed;
      color: #315a3e;
      box-shadow: 0 6px 22px #1837231c;
      backdrop-filter: blur(8px);
      font-size: .75rem;
      font-weight: 650;
    }
    .global-loader__spinner {
      width: 17px;
      height: 17px;
      border: 2px solid #d7e8db;
      border-top-color: #246747;
      border-radius: 50%;
      animation: global-loader-spin .7s linear infinite;
    }
    @keyframes global-loader-spin { to { transform: rotate(360deg); } }
    @media (prefers-reduced-motion: reduce) {
      .global-loader__spinner { animation-duration: 1.8s; }
    }
  `]
})
export class GlobalLoaderComponent {
  protected readonly loader = inject(GlobalLoaderService);
}
