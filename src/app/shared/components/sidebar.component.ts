// src/app/shared/components/sidebar/sidebar.component.ts
import { Component, inject, input, OnInit, signal } from '@angular/core';
import { Router, RouterLink, RouterLinkActive } from '@angular/router';
import { AuthService } from '../../features/auth/services/auth.service';

export interface NavItem {
    label: string;
    route: string;
    exact?: boolean;
}

@Component({
    selector: 'app-sidebar',
    standalone: true,
    imports: [RouterLink, RouterLinkActive],
    template: `
    <button
      type="button"
      class="sidebar__mobile-toggle"
      [attr.aria-expanded]="isMobileOpen()"
      aria-controls="main-navigation"
      [attr.aria-label]="isMobileOpen() ? 'Fechar menu' : 'Abrir menu'"
      (click)="toggleMobile()"
    >
      @if (isMobileOpen()) { <span aria-hidden="true">×</span> } @else { <span aria-hidden="true">☰</span> }
    </button>

    @if (isMobileOpen()) {
      <button class="sidebar__backdrop" type="button" aria-label="Fechar menu" (click)="closeMobile()"></button>
    }

    <aside
      class="sidebar"
      [class.sidebar--collapsed]="isCollapsed()"
      [class.sidebar--mobile-open]="isMobileOpen()"
      id="main-navigation"
      aria-label="Menu principal"
    >
      <div class="sidebar__header">
        @if (!isCollapsed()) {
          <span class="sidebar__brand">{{ brandName() }}</span>
        }
        <button
          type="button"
          class="sidebar__toggle"
          [attr.aria-expanded]="!isCollapsed()"
          aria-label="Alternar menu lateral"
          (click)="toggle()"
        >
          {{ isCollapsed() ? '»' : '«' }}
        </button>
      </div>

      <nav class="sidebar__nav">
        @for (item of items(); track item.route) {
          @if ((isGuest() && item.route === '/produtos') ||
               (!isGuest() &&
                (isAdmin() || (item.route !== '/estoque' && item.route !== '/usuarios' && item.route !== '/movimentacoes-estoque')) &&
                (isAdmin() || item.route !== '/dashboard') &&
                (!isAdmin() || (item.route !== '/meu-fiado' && item.route !== '/historico-compras')))) {
          <a
            [routerLink]="item.route === '/dashboard' && !isAdmin() ? '/produtos' : item.route"
            routerLinkActive="is-active"
            [routerLinkActiveOptions]="{ exact: item.exact ?? false }"
            class="nav-item"
            (click)="closeMobile()"
          >
            @if (!isCollapsed()) {
              <span>{{ item.label }}</span>
            }
          </a>
          }
          }
        }
      </nav>
      @if (!isCollapsed() && (userName() || userEmail())) {
        <div class="sidebar__account" aria-label="Conta atual">
          @if (userName()) { <span class="sidebar__account-name">{{ userName() }}</span> }
          @if (userEmail()) { <span class="sidebar__account-email">{{ userEmail() }}</span> }
        </div>
      }
      <button type="button" class="nav-item sidebar__logout" (click)="logout()" aria-label="Sair da conta">
        @if (!isCollapsed()) {
          <span>Sair</span>
        } @else {
          <span aria-hidden="true">↪</span>
        }
      </button>
    </aside>
  `,
    styles: [`
    .sidebar {
      width: 15rem;
      min-height: 100dvh;
      background-color: #111827;
      color: #f9fafb;
      padding: 1rem 0.75rem;
      display: flex;
      flex-direction: column;
      gap: 1.5rem;
      transition: width 0.2s ease;
      flex-shrink: 0;
      z-index: 1001;
    }

    .sidebar--collapsed {
      width: 4rem;
    }

    .sidebar__header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem;
    }

    .sidebar__brand {
      font-weight: 600;
      white-space: nowrap;
      overflow: hidden;
    }

    .sidebar__toggle {
      border: 1px solid rgba(255, 255, 255, 0.2);
      background: transparent;
      color: inherit;
      border-radius: 0.375rem;
      cursor: pointer;
      padding: 0.25rem 0.5rem;
    }

    .sidebar__nav {
      display: flex;
      flex-direction: column;
      gap: 0.25rem;
    }

    .nav-item {
      display: flex;
      align-items: center;
      padding: 0.625rem 0.75rem;
      border-radius: 0.375rem;
      color: #d1d5db;
      text-decoration: none;
      white-space: nowrap;
    }

    .nav-item:hover {
      background-color: rgba(255, 255, 255, 0.08);
      color: #ffffff;
    }

    .nav-item.is-active {
      background-color: #2563eb;
      color: #ffffff;
      font-weight: 500;
    }

    .sidebar__logout {
      width: 100%;
      border: 0;
      background: transparent;
      color: #d1d5db;
      cursor: pointer;
      font: inherit;
      text-align: left;
      margin-top: 0;
    }

    .sidebar__account {
      display: grid;
      gap: 0.2rem;
      min-width: 0;
      margin-top: auto;
      padding: 0.6rem 0.75rem 0.35rem;
      color: rgba(249, 250, 251, 0.62);
    }

    .sidebar__account-name,
    .sidebar__account-email {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .sidebar__account-name {
      color: rgba(249, 250, 251, 0.78);
      font-size: 0.8rem;
      font-weight: 600;
    }

    .sidebar__account-email {
      font-size: 0.7rem;
    }

    .sidebar__mobile-toggle,
    .sidebar__backdrop {
      display: none;
    }

    @media (max-width: 767px) {
      .sidebar__mobile-toggle {
        position: fixed;
        z-index: 1003;
        top: 0.75rem;
        left: 0.75rem;
        display: grid;
        width: 2.75rem;
        height: 2.75rem;
        place-items: center;
        border: 1px solid #dcdce6;
        border-radius: 0.75rem;
        background: #ffffff;
        color: #1d4ed8;
        box-shadow: 0 4px 14px rgba(27, 24, 55, 0.14);
        cursor: pointer;
        font-size: 1.25rem;
      }

      .sidebar__header {
        min-height: 2.75rem;
        padding-left: 3.5rem;
      }

      .sidebar__backdrop {
        position: fixed;
        z-index: 999;
        inset: 0;
        display: block;
        border: 0;
        background: rgba(17, 24, 39, 0.4);
      }

      .sidebar {
        position: fixed;
        top: 0;
        bottom: 0;
        left: 0;
        width: 16rem;
        min-height: 100dvh;
        transform: translateX(-100%);
        transition: transform 0.22s ease;
        box-shadow: 8px 0 28px rgba(0, 0, 0, 0.16);
      }

      .sidebar.sidebar--collapsed {
        width: 16rem;
      }

      .sidebar.sidebar--mobile-open {
        transform: translateX(0);
      }

      .sidebar__toggle {
        display: none;
      }

      .sidebar .sidebar__brand,
      .sidebar .nav-item span {
        display: inline;
      }

      .sidebar .nav-item {
        min-height: 2.75rem;
      }
    }
  `]
})
export class SidebarComponent implements OnInit {
    private readonly authService = inject(AuthService);
    private readonly router = inject(Router);
    readonly brandName = input('Meu App');
    readonly items = input<NavItem[]>([]);
    protected readonly isCollapsed = signal(false);
    protected readonly isMobileOpen = signal(false);
    protected readonly isAdmin = signal(false);
    protected readonly isGuest = signal(false);
    protected readonly userName = signal('');
    protected readonly userEmail = signal('');

    async ngOnInit(): Promise<void> {
        try {
            const [profile, user] = await Promise.all([
                this.authService.getCurrentProfile(),
                this.authService.getCurrentUser()
            ]);
            this.isGuest.set(!user);
            this.isAdmin.set(profile?.is_active === true && profile.role === 'admin');
            this.userName.set(profile?.full_name || '');
            this.userEmail.set(user?.email || '');
        } catch {
            this.isAdmin.set(false);
            this.isGuest.set(!(await this.authService.getCurrentSession().catch(() => null)));
        }
    }

    protected toggle(): void {
        this.isCollapsed.update((value) => !value);
    }

    protected toggleMobile(): void {
        if (!this.isMobileOpen()) this.isCollapsed.set(false);
        this.isMobileOpen.update((value) => !value);
    }

    protected closeMobile(): void {
        this.isMobileOpen.set(false);
    }

    protected async logout(): Promise<void> {
        try {
            if (!this.isGuest()) await this.authService.logout();
        } finally {
            this.isAdmin.set(false);
            this.isGuest.set(false);
            this.closeMobile();
            await this.router.navigateByUrl('/login');
        }
    }
}
