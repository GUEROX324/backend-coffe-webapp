import { Component, computed, inject, signal } from '@angular/core';
import { CurrencyPipe, DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { EstadoPedido, MetodoPago, Pedido, Pedidos } from '../../../services/pedidos';

@Component({
  imports: [CurrencyPipe, DatePipe, FormsModule],
  selector: 'app-pedidos-admin',
  styleUrl: './pedidos.scss',
  templateUrl: './pedidos.html',
})
export class PedidosAdmin {
  readonly pedidosService = inject(Pedidos);

  readonly busqueda = signal('');
  readonly filtroEstado = signal('todos');
  readonly filtroPago = signal('todos');
  readonly pedidoSeleccionado = signal<Pedido | null>(null);

  readonly totalPedidos = computed(() => this.pedidosService.pedidos().length);

  readonly pendientes = computed(() =>
    this.pedidosService.pedidos().filter(pedido => pedido.estado === 'pendiente').length
  );

  readonly preparacion = computed(() =>
    this.pedidosService.pedidos().filter(pedido => pedido.estado === 'preparacion').length
  );

  readonly listos = computed(() =>
    this.pedidosService.pedidos().filter(pedido => pedido.estado === 'listo').length
  );

  readonly entregados = computed(() =>
    this.pedidosService.pedidos().filter(pedido => pedido.estado === 'entregado').length
  );

  readonly ventasSimuladas = computed(() =>
    Math.round(
      this.pedidosService.pedidos().reduce((total, pedido) => total + pedido.total, 0) * 100
    ) / 100
  );

  readonly pedidosFiltrados = computed(() => {
    const texto = this.busqueda().trim().toLocaleLowerCase('es-MX');
    const estado = this.filtroEstado();
    const pago = this.filtroPago();

    return this.pedidosService.pedidos()
      .filter(pedido => {
        const coincideTexto =
          pedido.id.toString().includes(texto) ||
          pedido.cajeroNombre.toLocaleLowerCase('es-MX').includes(texto);

        const coincideEstado = estado === 'todos' || pedido.estado === estado;
        const coincidePago = pago === 'todos' || pedido.metodoPago === pago;

        return coincideTexto && coincideEstado && coincidePago;
      })
      .sort((a, b) => b.id - a.id);
  });

  readonly pedidoActual = computed(() => {
    const seleccionado = this.pedidoSeleccionado();

    if (!seleccionado) {
      return null;
    }

    return this.pedidosService.obtenerPedido(seleccionado.id) ?? seleccionado;
  });

  obtenerEstado(estado: EstadoPedido): string {
    switch (estado) {
      case 'pendiente':
        return 'Pendiente';

      case 'preparacion':
        return 'En preparación';

      case 'listo':
        return 'Listo para entregar';

      case 'entregado':
        return 'Entregado';

      case 'cancelado':
        return 'Cancelado';

      default:
        return 'Estado desconocido';
    }
  }

  obtenerMetodoPago(metodo: MetodoPago): string {
    return metodo === 'efectivo' ? 'Efectivo' : 'Terminal bancaria';
  }

  verDetalle(pedido: Pedido): void {
    this.pedidoSeleccionado.set(pedido);
  }

  cerrarDetalle(): void {
    this.pedidoSeleccionado.set(null);
  }

  limpiarFiltros(): void {
    this.busqueda.set('');
    this.filtroEstado.set('todos');
    this.filtroPago.set('todos');
  }
}
