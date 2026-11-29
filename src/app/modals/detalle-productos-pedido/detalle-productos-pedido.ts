import { CurrencyPipe } from '@angular/common';
import { Component, input } from '@angular/core';
import { DetallePedido } from '../../services/pedidos';

@Component({
  imports: [CurrencyPipe],
  selector: 'app-detalle-productos-pedido',
  styleUrl: './detalle-productos-pedido.scss',
  templateUrl: './detalle-productos-pedido.html',
})
export class DetalleProductosPedido {

  readonly productos = input.required<DetallePedido[]>();
  readonly mostrarPrecios = input(true);

}
