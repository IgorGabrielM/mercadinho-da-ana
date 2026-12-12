import { Component, OnInit, inject } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../../../auth/services/auth.service';

@Component({
  selector: 'app-payment-return-page',
  standalone: true,
  template: '',
})
export class PaymentReturnPage implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  async ngOnInit(): Promise<void> {
    let destination = '/login';

    try {
      if (await this.auth.getCurrentSession()) {
        destination = '/produtos';
      }
    } catch {
      // Sem uma sessão válida, o retorno do checkout deve levar ao login.
    }

    await this.router.navigateByUrl(destination, { replaceUrl: true });
  }
}
