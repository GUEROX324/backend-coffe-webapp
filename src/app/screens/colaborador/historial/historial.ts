import { DetalleProductosPedido } from '../../../modals/detalle-productos-pedido/detalle-productos-pedido';
import { CurrencyPipe, DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { EstadoPedido, EstadoPreparacion, MetodoPago, Pedido, Pedidos } from '../../../services/pedidos';
import { forkJoin, finalize, catchError, of } from 'rxjs';
import { imprimirTicketVenta } from '../../../services/ticket-venta';

@Component({
  imports: [CurrencyPipe, DatePipe, FormsModule, DetalleProductosPedido],
  selector: 'app-historial',
  styleUrl: './historial.scss',
  templateUrl: './historial.html',
})
export class Historial implements OnInit {

  readonly pedidosService = inject(Pedidos);

  // ==========================================
  // FILTROS
  // ==========================================

  readonly busqueda = signal('');
  readonly filtroEstado = signal('todos');
  readonly filtroPago = signal('todos');
  readonly pedidoSeleccionado = signal<number | null>(null);

  // ==========================================
  // ESTADOS DE CARGA Y MENSAJES
  // ==========================================

  readonly cargando = signal(false);
  readonly datosCargados = signal(false);
  readonly error = signal('');

  // ==========================================
  // HISTORIAL DE PEDIDOS
  // ==========================================

  readonly pedidos = computed<Pedido[]>(() =>
    this.pedidosService.pedidos()
  );

  // ==========================================
  // INDICADORES
  // ==========================================

  readonly totalPedidos = computed(() =>
    this.pedidos().length
  );

  readonly enProceso = computed(() =>
    this.pedidos().filter(pedido =>
      pedido.estado === 'pendiente' ||
      pedido.estado === 'preparacion'
    ).length
  );

  readonly listos = computed(() =>
    this.pedidos().filter(pedido =>
      pedido.estado === 'listo'
    ).length
  );

  readonly entregados = computed(() =>
    this.pedidos().filter(pedido =>
      pedido.estado === 'entregado'
    ).length
  );

  // ==========================================
  // FILTROS Y BÚSQUEDA
  // ==========================================

  readonly pedidosFiltrados = computed<Pedido[]>(() => {
    const texto = this.busqueda()
      .trim()
      .toLocaleLowerCase('es-MX');

    const estado = this.filtroEstado();
    const pago = this.filtroPago();

    return this.pedidos()
      .filter(pedido => {
        const coincideBusqueda =
          texto === '' ||
          pedido.id.toString().includes(texto) ||
          pedido.cajeroNombre
            .toLocaleLowerCase('es-MX')
            .includes(texto) ||
          pedido.productos.some(producto =>
            [
              producto.nombre,
              producto.nombreVariante ?? '',
              ...(producto.extras ?? []).map(extra => extra.nombre)
            ].some(valor =>
              valor.toLocaleLowerCase('es-MX').includes(texto)
            )
          );

        const coincideEstado =
          estado === 'todos' ||
          pedido.estado === estado;

        const coincidePago =
          pago === 'todos' ||
          pedido.metodoPago === pago;

        return (
          coincideBusqueda &&
          coincideEstado &&
          coincidePago
        );
      })
      .sort((a, b) =>
        b.fecha.localeCompare(a.fecha) ||
        b.id - a.id
      );
  });

  // ==========================================
  // PEDIDO SELECCIONADO
  // ==========================================

  readonly pedidoActual = computed<Pedido | null>(() => {
    const id = this.pedidoSeleccionado();

    if (id === null) {
      return null;
    }

    const pedido = this.pedidos().find(
      item => item.id === id
    );

    if (!pedido) {
      return null;
    }

    // Recuperamos la información de entrega
    // cuando existe un registro asociado.

    const registroEntrega = this.pedidosService.entregas()
      .find(entrega => entrega.pedidoId === pedido.id);

    if (!registroEntrega) {
      return pedido;
    }

    return {
      ...pedido,
      entrega: {
        colaboradorId: registroEntrega.colaboradorId,
        colaboradorNombre: registroEntrega.colaboradorNombre,
        fecha: registroEntrega.fecha
      }
    };
  });

  // ==========================================
  // TOTAL FILTRADO
  // ==========================================

  readonly totalFiltrado = computed(() => {
    const centavos = this.pedidosFiltrados().reduce(
      (total, pedido) =>
        total + Math.round(pedido.total * 100),
      0
    );

    return centavos / 100;
  });

  // ==========================================
  // CARGA INICIAL
  // ==========================================

  ngOnInit(): void {
    this.cargarHistorial();
  }

  // ==========================================
  // CONSULTAR DJANGO
  // ==========================================

  cargarHistorial(): void {
    if (this.cargando()) {
      return;
    }

    this.error.set('');
    this.cargando.set(true);

    forkJoin({
      pedidos: this.pedidosService.cargarPedidos(),

      entregas: this.pedidosService.cargarEntregas().pipe(
        catchError(error => {
          console.error('Error al cargar entregas:', error);

          this.error.set(
            'Los pedidos pueden consultarse, pero no fue posible actualizar las entregas.'
          );

          return of(null);
        })
      )
    }).pipe(
      finalize(() => this.cargando.set(false))
    ).subscribe({
      next: () => {
        this.datosCargados.set(true);
      },
      error: error => {
        console.error('Error al cargar pedidos:', error);

        this.error.set(
          this.obtenerMensajeError(
            error,
            'No fue posible consultar el historial de pedidos.'
          )
        );
      }
    });
  }

  // ==========================================
  // CONTAR UNIDADES
  // ==========================================

  contarUnidades(pedido: Pedido): number {
    return pedido.productos.reduce(
      (total, producto) =>
        total + producto.cantidad,
      0
    );
  }

  // ==========================================
  // PREPARACIONES LISTAS
  // ==========================================

  contarPreparacionesListas(pedido: Pedido): number {
    return pedido.preparaciones.filter(
      preparacion => preparacion.estado === 'lista'
    ).length;
  }

  // ==========================================
  // ESTADO GENERAL DEL PEDIDO
  // ==========================================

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

  // ==========================================
  // ESTADO DE PREPARACIONES
  // ==========================================

  obtenerEstadoPreparacion(
    estado: EstadoPreparacion
  ): string {
    switch (estado) {
      case 'pendiente':
        return 'Pendiente';

      case 'preparacion':
        return 'En preparación';

      case 'lista':
        return 'Lista';

      default:
        return 'Desconocido';
    }
  }

  // ==========================================
  // MÉTODO DE PAGO
  // ==========================================

  obtenerMetodoPago(metodo: MetodoPago): string {
    return metodo === 'efectivo'
      ? 'Efectivo'
      : 'Terminal bancaria';
  }

  // ==========================================
  // ABRIR DETALLE
  // ==========================================

  verDetalle(pedido: Pedido): void {
    this.pedidoSeleccionado.set(pedido.id);
  }

  // ==========================================
  // CERRAR DETALLE
  // ==========================================

  cerrarDetalle(): void {
    this.pedidoSeleccionado.set(null);
  }

  // ==========================================
  // LIMPIAR FILTROS
  // ==========================================

  limpiarFiltros(): void {
    this.busqueda.set('');
    this.filtroEstado.set('todos');
    this.filtroPago.set('todos');
  }

  // =====================================================
  // REIMPRESIÓN DE TICKET
  // =====================================================

  imprimirTicket(pedido: Pedido): void {
    imprimirTicketVenta(pedido);
  }

  // ==========================================
  // MANEJO DE ERRORES HTTP
  // ==========================================

  private obtenerMensajeError(
    error: unknown,
    predeterminado: string
  ): string {
    if (error instanceof HttpErrorResponse) {
      if (error.status === 0) {
        return (
          'No fue posible conectar con Django. ' +
          'Verifica que el servidor esté en ejecución.'
        );
      }

      if (error.status === 401) {
        return 'Tu sesión ha expirado. Inicia sesión nuevamente.';
      }

      if (error.status === 403) {
        return 'No tienes permiso para consultar este historial.';
      }

      const respuesta = error.error;

      if (typeof respuesta?.message === 'string') {
        return respuesta.message;
      }

      if (typeof respuesta?.detail === 'string') {
        return respuesta.detail;
      }

      return predeterminado;
    }

    return error instanceof Error
      ? error.message
      : predeterminado;
  }
}
