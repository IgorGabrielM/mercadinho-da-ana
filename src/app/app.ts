import {Component, HostListener, inject, signal} from '@angular/core';
import { NavigationCancel, NavigationEnd, NavigationError, NavigationStart, Router, RouterOutlet } from '@angular/router';
import {SupabaseService} from "./core/services/supabase.service";
import {AuthService} from './features/auth/services/auth.service';
import {ToastContainerComponent} from "./shared/components/toast.component";
import {NavItem, SidebarComponent} from "./shared/components/sidebar.component";
import { GlobalLoaderComponent } from './shared/components/global-loader.component';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, ToastContainerComponent, SidebarComponent, GlobalLoaderComponent],
  templateUrl: './app.html',
  styleUrl: './app.css'
})
export class App {
  private readonly supabaseService = inject(SupabaseService);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  private lastActivityAt = Date.now();
  private automaticLogoutInProgress = false;
  private readonly idleTimeoutMs = 2 * 60 * 1000;
  protected readonly showSidebar = signal(false);
  protected readonly navigating = signal(false);

  protected readonly menuItems: NavItem[] = [
    { label: 'Início', route: '/dashboard', exact: true },
    { label: 'Produtos', route: '/produtos' },
    { label: 'Meu Fiado', route: '/meu-fiado' },
    { label: 'Histórico de compras', route: '/historico-compras' },
    { label: 'Estoque', route: '/estoque' },
    { label: 'Movimentações de estoque', route: '/movimentacoes-estoque' },
    { label: 'Usuários', route: '/usuarios' },
  ];

  constructor() {
    this.supabaseService.testConnection();
    this.router.events.subscribe((event) => {
      if (event instanceof NavigationStart) this.navigating.set(true);
      if (event instanceof NavigationEnd) {
        const route = event.urlAfterRedirects.split('?')[0];
        this.showSidebar.set(!['/login', '/register', '/esqueci-senha', '/redefinir-senha', '/auth/callback'].includes(route));
      }
      if (event instanceof NavigationEnd || event instanceof NavigationCancel || event instanceof NavigationError) {
        this.navigating.set(false);
      }
    });
    window.setInterval(() => void this.checkInactivity(), 10_000);
  }

  @HostListener('document:pointerdown')
  @HostListener('document:keydown')
  @HostListener('document:touchstart')
  @HostListener('document:mousemove')
  protected recordActivity(): void {
    this.lastActivityAt = Date.now();
  }

  private async checkInactivity(): Promise<void> {
    if (this.automaticLogoutInProgress || localStorage.getItem('logoutAutomatic') !== 'true' ||
        this.router.url === '/login' || Date.now() - this.lastActivityAt < this.idleTimeoutMs) return;

    this.automaticLogoutInProgress = true;
    try {
      await this.authService.logout();
    } catch {
      // Even if the remote sign-out fails, end the local application flow.
    } finally {
      await this.router.navigateByUrl('/login');
      this.automaticLogoutInProgress = false;
      this.lastActivityAt = Date.now();
    }
  }
}
