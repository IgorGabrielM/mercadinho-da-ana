import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output } from '@angular/core';
import { ProductRecord } from '../../services/products.service';

@Component({
  selector: 'app-product-card',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './product-card.html',
  styleUrl: './product-card.css'
})
export class ProductCardComponent {
  @Input({ required: true }) product!: ProductRecord;
  @Input() category = 'Sem categoria';
  @Input() isAdmin = false;
  @Input() quantity = 0;
  @Input() busy = false;
  @Output() edit = new EventEmitter<ProductRecord>();
  @Output() add = new EventEmitter<ProductRecord>();
  @Output() quantityChange = new EventEmitter<{ product: ProductRecord; change: number }>();
  @Output() activeChange = new EventEmitter<ProductRecord>();

  protected formatMoney(value: number): string {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value);
  }
}
