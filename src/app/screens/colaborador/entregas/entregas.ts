import { DetalleProductosPedido } from '../../../modals/detalle-productos-pedido/detalle-productos-pedido';
import { CurrencyPipe, DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { forkJoin, finalize } from 'rxjs';
import { Auth } from '../../../services/auth';
import { Pedido, Pedidos } from '../../../services/pedidos';

@Component({
  imports: [CurrencyPipe, DatePipe, FormsModule, DetalleProductosPedido],
  selector: 'app-entregas',
  styleUrl: './entregas.scss',
  templateUrl: './entregas.html',
})
export class Entregas implements OnInit {
  readonly pedidosService = inject(Pedidos);
  readonly auth = inject(Auth);

  // ==========================================
  // FILTROS Y SELECCIÓN
  // ==========================================

  readonly busqueda = signal('');
  readonly filtroEstado = signal<'listo' | 'entregado' | 'todos'>('listo');
  readonly pedidoSeleccionado = signal<number | null>(null);
  readonly confirmacionAbierta = signal(false);

  // ==========================================
  // MENSAJES Y CARGA
  // ==========================================

  readonly mensaje = signal('');
  readonly error = signal('');
  readonly cargando = signal(false);
  readonly procesando = signal(false);
  readonly datosCargados = signal(false);

  // ==========================================
  // PEDIDOS LISTOS
  // ==========================================

  readonly pedidosListos = computed<Pedido[]>(() =>
    this.pedidosService.pedidosListos().filter(pedido =>
      pedido.estado === 'listo' && pedido.pagoConfirmado
    )
  );

  // ==========================================
  // PEDIDOS ENTREGADOS
  // ==========================================

  readonly pedidosEntregados = computed<Pedido[]>(() => {
    const entregas = this.pedidosService.entregas();

    return this.pedidosService.pedidos()
      .filter(pedido => pedido.estado === 'entregado')
      .map(pedido => {
        const registro = entregas.find(
          entrega => entrega.pedidoId === pedido.id
        );

        if (!registro) {
          return pedido;
        }

        return {
          ...pedido,
          entrega: {
            colaboradorId: registro.colaboradorId,
            colaboradorNombre: registro.colaboradorNombre,
            fecha: registro.fecha
          }
        };
      });
  });

  // ==========================================
  // INDICADORES
  // ==========================================

  readonly listos = computed(() =>
    this.pedidosListos().length
  );

  readonly entregados = computed(() =>
    this.pedidosEntregados().length
  );

  // ==========================================
  // UNIFICAR PEDIDOS PARA LA PANTALLA
  // ==========================================

  readonly pedidosDisponibles = computed<Pedido[]>(() => {
    const pedidos = new Map<number, Pedido>();

    for (const pedido of this.pedidosListos()) {
      pedidos.set(pedido.id, pedido);
    }

    for (const pedido of this.pedidosEntregados()) {
      pedidos.set(pedido.id, pedido);
    }

    return Array.from(pedidos.values());
  });

  // ==========================================
  // FILTROS Y BÚSQUEDA
  // ==========================================

  readonly pedidosFiltrados = computed<Pedido[]>(() => {
    const texto = this.busqueda()
      .trim()
      .toLocaleLowerCase('es-MX');

    const filtro = this.filtroEstado();

    return this.pedidosDisponibles()
      .filter(pedido => {
        const coincideEstado =
          filtro === 'todos' || pedido.estado === filtro;

        const coincideBusqueda =
          texto === '' ||
          pedido.id.toString().includes(texto) ||
          pedido.productos.some(producto =>
            producto.nombre
              .toLocaleLowerCase('es-MX')
              .includes(texto)
          );

        return coincideEstado && coincideBusqueda;
      })
      .sort((a, b) => b.fecha.localeCompare(a.fecha));
  });

  // ==========================================
  // PEDIDO SELECCIONADO
  // ==========================================

  readonly pedidoActual = computed<Pedido | null>(() => {
    const id = this.pedidoSeleccionado();

    if (id === null) {
      return null;
    }

    return this.pedidosListos().find(
      pedido => pedido.id === id
    ) ?? null;
  });

  // ==========================================
  // CARGA INICIAL
  // ==========================================

  ngOnInit(): void {
    this.cargarDatos();
  }

  // ==========================================
  // CONSULTAR DATOS REALES
  // ==========================================

  cargarDatos(): void {
    if (this.cargando() || this.procesando()) {
      return;
    }

    this.error.set('');
    this.cargando.set(true);

    forkJoin({
      listos: this.pedidosService.cargarPedidosListos(),
      pedidos: this.pedidosService.cargarPedidos(),
      entregas: this.pedidosService.cargarEntregas()
    }).pipe(
      finalize(() => this.cargando.set(false))
    ).subscribe({
      next: () => {
        this.datosCargados.set(true);
      },
      error: error => {
        this.error.set(
          this.obtenerMensajeError(
            error,
            'No fue posible consultar los pedidos y entregas.'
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
      (total, producto) => total + producto.cantidad,
      0
    );
  }

  // ==========================================
  // ABRIR CONFIRMACIÓN
  // ==========================================

  abrirConfirmacion(pedido: Pedido): void {
    if (
      this.procesando() ||
      this.cargando() ||
      pedido.estado !== 'listo' ||
      !pedido.pagoConfirmado
    ) {
      return;
    }

    this.error.set('');
    this.mensaje.set('');
    this.pedidoSeleccionado.set(pedido.id);
    this.confirmacionAbierta.set(true);
  }

  // ==========================================
  // CERRAR CONFIRMACIÓN
  // ==========================================

  cerrarConfirmacion(): void {
    if (this.procesando()) {
      return;
    }

    this.confirmacionAbierta.set(false);
    this.pedidoSeleccionado.set(null);
    this.error.set('');
  }

  // ==========================================
  // CONFIRMAR ENTREGA EN DJANGO
  // ==========================================

  confirmarEntrega(): void {
    if (this.procesando() || this.cargando()) {
      return;
    }

    this.error.set('');

    const usuario = this.auth.usuario();
    const pedido = this.pedidoActual();

    if (!usuario) {
      this.error.set(
        'Necesitas iniciar sesión nuevamente.'
      );
      return;
    }

    if (!pedido) {
      this.error.set(
        'No se encontró el pedido seleccionado. Actualiza la lista.'
      );
      return;
    }

    if (pedido.estado !== 'listo' || !pedido.pagoConfirmado) {
      this.error.set(
        'El pedido debe estar listo y pagado para entregarse.'
      );
      return;
    }

    this.procesando.set(true);

    this.pedidosService.entregarPedido(
      pedido.id,
      usuario.id,
      usuario.nombre
    ).pipe(
      finalize(() => this.procesando.set(false))
    ).subscribe({
      next: entregado => {
        if (!entregado) {
          this.error.set(
            'No se pudo confirmar la entrega. Actualiza la lista.'
          );
          return;
        }

        this.confirmacionAbierta.set(false);
        this.pedidoSeleccionado.set(null);

        this.mensaje.set(
          `Pedido #${pedido.id} entregado correctamente.`
        );

        this.filtroEstado.set('entregado');

        // Actualizar los datos después de que Django
        // confirmó y guardó la entrega.
        // Se ejecuta tras terminar la operación HTTP.
        this.actualizarDespuesDeEntrega();
      },

      error: error => {
        this.error.set(
          this.obtenerMensajeError(
            error,
            'No fue posible guardar la entrega.'
          )
        );
      }
    });
  }

  // ==========================================
  // ACTUALIZAR DESPUÉS DE ENTREGAR
  // ==========================================

  private actualizarDespuesDeEntrega(): void {
    forkJoin({
      listos: this.pedidosService.cargarPedidosListos(),
      pedidos: this.pedidosService.cargarPedidos(),
      entregas: this.pedidosService.cargarEntregas()
    }).subscribe({
      next: () => {
        this.datosCargados.set(true);
      },
      error: () => {
        this.error.set(
          'La entrega fue confirmada, pero no se pudo actualizar el listado. Usa el botón Actualizar.'
        );
      }
    });
  }

  // ==========================================
  // LIMPIAR FILTROS
  // ==========================================

  limpiarFiltros(): void {
    this.busqueda.set('');
    this.filtroEstado.set('listo');
  }

  // ==========================================
  // ERRORES HTTP
  // ==========================================

  private obtenerMensajeError(
    error: unknown,
    predeterminado: string
  ): string {
    if (error instanceof HttpErrorResponse) {
      if (error.status === 0) {
        return (
          'No se pudo confirmar la respuesta de Django. ' +
          'Actualiza los pedidos antes de intentar nuevamente.'
        );
      }

      if (error.status === 401) {
        return 'Tu sesión ha expirado. Inicia sesión nuevamente.';
      }

      if (error.status === 403) {
        return this.extraerError(
          error,
          'No tienes permisos para registrar entregas.'
        );
      }

      if (error.status === 404) {
        return this.extraerError(
          error,
          'No se encontró el pedido o la entrega.'
        );
      }

      if (error.status === 400 || error.status === 409) {
        return this.extraerError(
          error,
          'El pedido ya no se encuentra disponible para entregar.'
        );
      }

      return this.extraerError(error, predeterminado);
    }

    return error instanceof Error
      ? error.message
      : predeterminado;
  }

  // ==========================================
  // EXTRAER MENSAJES DE DJANGO
  // ==========================================

  private extraerError(
    error: HttpErrorResponse,
    predeterminado: string
  ): string {
    const respuesta = error.error;

    if (typeof respuesta === 'string' && respuesta.trim()) {
      return respuesta;
    }

    if (typeof respuesta?.message === 'string') {
      return respuesta.message;
    }

    if (typeof respuesta?.detail === 'string') {
      return respuesta.detail;
    }

    if (
      typeof respuesta === 'object' &&
      respuesta !== null
    ) {
      const mensajes = Object.values(respuesta)
        .flatMap(valor =>
          Array.isArray(valor) ? valor : [valor]
        )
        .filter((valor): valor is string =>
          typeof valor === 'string'
        );

      if (mensajes.length > 0) {
        return mensajes.join(' ');
      }
    }

    return predeterminado;
  }
}
