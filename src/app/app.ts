import {Component, inject, signal} from '@angular/core';
import { RouterOutlet } from '@angular/router';
import {SupabaseService} from "./core/services/supabase.service";

@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  templateUrl: './app.html',
  styleUrl: './app.css'
})
export class App {
  private readonly supabaseService = inject(SupabaseService);

  protected readonly title = signal('mercadinho-da-ana');

  constructor() {
    this.supabaseService.testConnection();
  }
}
