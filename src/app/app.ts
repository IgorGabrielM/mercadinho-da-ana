import {Component, HostListener, inject, signal} from '@angular/core';
import { NavigationCancel, NavigationEnd, NavigationError, NavigationStart, Router, RouterOutlet } from '@angular/router';
import {SupabaseService} from "./core/services/supabase.service";
import {AuthService} from './features/auth/services/auth.service';
import {ToastContainerComponent} from "./shared/components/toast.component";
import {NavItem, SidebarComponent} from "./shared/components/sidebar.component";
import { GlobalLoaderComponent } from './shared/components/global-loader.component';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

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
  protected readonly installPromptVisible = signal(false);
  protected readonly installInstructionsVisible = signal(false);
  protected readonly installInstructions = signal('');
  protected readonly iosInstall = signal(false);
  private installPromptEvent: BeforeInstallPromptEvent | null = null;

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
    this.setupInstallPrompt();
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

  protected async installSite(): Promise<void> {
    if (this.iosInstall()) {
      this.installInstructions.set('Toque em Compartilhar no navegador e depois em “Adicionar à Tela de Início”.');
      this.installInstructionsVisible.set(true);
      return;
    }

    if (!this.installPromptEvent) {
      this.installInstructions.set('Abra o menu do navegador e escolha “Instalar app” ou “Adicionar à tela inicial”.');
      this.installInstructionsVisible.set(true);
      return;
    }

    const promptEvent = this.installPromptEvent;
    this.installPromptEvent = null;
    await promptEvent.prompt();
    const choice = await promptEvent.userChoice;
    if (choice.outcome === 'accepted') {
      localStorage.setItem('pwa-install-dismissed-at', String(Date.now()));
      this.installPromptVisible.set(false);
    } else {
      this.dismissInstallPrompt();
    }
  }

  protected dismissInstallPrompt(): void {
    localStorage.setItem('pwa-install-dismissed-at', String(Date.now()));
    this.installPromptVisible.set(false);
  }

  private setupInstallPrompt(): void {
    if (typeof window === 'undefined') return;

    if ('serviceWorker' in navigator && window.isSecureContext) {
      void navigator.serviceWorker.register('/sw.js').catch(() => undefined);
    }

    const standalone = window.matchMedia('(display-mode: standalone)').matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (standalone) return;

    const userAgent = navigator.userAgent;
    const isIOS = /iPad|iPhone|iPod/.test(userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const isMobile = isIOS || /Android|Mobile/i.test(userAgent);
    if (!isMobile) return;

    this.iosInstall.set(isIOS);
    window.addEventListener('beforeinstallprompt', (event: Event) => {
      event.preventDefault();
      this.installPromptEvent = event as BeforeInstallPromptEvent;
    });
    window.addEventListener('appinstalled', () => {
      localStorage.setItem('pwa-install-dismissed-at', String(Date.now()));
      this.installPromptVisible.set(false);
    });

    const dismissedAt = Number(localStorage.getItem('pwa-install-dismissed-at') || 0);
    const dismissalWindow = 7 * 24 * 60 * 60 * 1000;
    if (Date.now() - dismissedAt < dismissalWindow) return;

    window.setTimeout(() => this.installPromptVisible.set(true), 1200);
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
