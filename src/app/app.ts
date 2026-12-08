import {Component, inject, signal} from '@angular/core';
import { RouterOutlet } from '@angular/router';
import {SupabaseService} from "./core/services/supabase.service";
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

  protected readonly menuItems: NavItem[] = [
    { label: 'Início', route: '/dashboard', exact: true },
    { label: 'Produtos', route: '/produtos' },
    { label: 'Estoque', route: '/estoque' },
    { label: 'Usuários', route: '/usuarios' },
    { label: 'Configurações', route: '/configuracoes' }
  ];

  constructor() {
    this.supabaseService.testConnection();
  }
}
