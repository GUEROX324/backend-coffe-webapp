
import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { finalize } from 'rxjs';
import { Auth } from '../../../services/auth';
import { EstadoPreparacion, Pedidos, PreparacionCocina } from '../../../services/pedidos';

@Component({
  imports: [DatePipe],
  selector: 'app-pedidos',
  styleUrl: './pedidos.scss',
  templateUrl: './pedidos.html',
})
export class PedidosCocina implements OnInit {
  readonly pedidosService = inject(Pedidos);
  readonly auth = inject(Auth);

  // ==========================================
  // FILTROS Y MENSAJES
  // ==========================================

  readonly filtro = signal<'todas' | EstadoPreparacion>('todas');
  readonly mensaje = signal('');
  readonly error = signal('');

  // ==========================================
  // ESTADOS DE CARGA
  // ==========================================

  readonly cargando = signal(false);
  readonly accionEnCurso = signal<string | null>(null);
  readonly datosCargados = signal(false);

  // ==========================================
  // INDICADORES
  // ==========================================

  readonly pendientes = computed(() =>
    this.pedidosService.preparaciones()
      .filter(preparacion => preparacion.estado === 'pendiente')
      .length
  );

  readonly enPreparacion = computed(() =>
    this.pedidosService.preparaciones()
      .filter(preparacion => preparacion.estado === 'preparacion')
      .length
  );

  readonly listas = computed(() =>
    this.pedidosService.preparaciones()
      .filter(preparacion => preparacion.estado === 'lista')
      .length
  );

  // ==========================================
  // FILTRADO Y ORDENAMIENTO
  // ==========================================

  readonly preparacionesFiltradas = computed(() => {
    const filtro = this.filtro();

    const prioridad: Record<EstadoPreparacion, number> = {
      pendiente: 0,
      preparacion: 1,
      lista: 2
    };

    return this.pedidosService.preparaciones()
      .filter(preparacion =>
        filtro === 'todas' || preparacion.estado === filtro
      )
      .sort((a, b) =>
        prioridad[a.estado] - prioridad[b.estado] ||
        a.fechaPedido.localeCompare(b.fechaPedido) ||
        Number(a.id) - Number(b.id)
      );
  });

  // ==========================================
  // CARGA INICIAL
  // ==========================================

  ngOnInit(): void {
    this.cargarPreparaciones();
  }

  // ==========================================
  // CONSULTAR PEDIDOS DE COCINA
  // ==========================================

  cargarPreparaciones(): void {
    if (this.cargando() || this.accionEnCurso() !== null) {
      return;
    }

    this.error.set('');
    this.cargando.set(true);

    this.pedidosService.cargarPedidosCocina().pipe(
      finalize(() => this.cargando.set(false))
    ).subscribe({
      next: () => {
        this.datosCargados.set(true);
      },
      error: error => {
        this.error.set(
          this.obtenerMensajeError(
            error,
            'No fue posible consultar los pedidos de cocina.'
          )
        );
      }
    });
  }

  // ==========================================
  // CAMBIAR FILTRO
  // ==========================================

  cambiarFiltro(filtro: 'todas' | EstadoPreparacion): void {
    this.filtro.set(filtro);
  }

  // ==========================================
  // TEXTO DE LOS ESTADOS
  // ==========================================

  obtenerEstado(estado: EstadoPreparacion): string {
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
// IDENTIFICACIÓN DE LA PREPARACIÓN
// ==========================================

obtenerNombrePreparacion(preparacion: PreparacionCocina): string {
  const variante = preparacion.nombreVariante?.trim();

  return variante
    ? `${preparacion.nombre} - ${variante}`
    : preparacion.nombre;
}

  // ==========================================
  // PERMISOS PARA FINALIZAR
  // ==========================================

  puedeFinalizar(preparacion: PreparacionCocina): boolean {
    const usuario = this.auth.usuario();

    return (
      preparacion.estado === 'preparacion' &&
      usuario !== null &&
      preparacion.responsableId === usuario.id
    );
  }

  // ==========================================
  // INICIAR PREPARACIÓN
  // ==========================================

  iniciar(preparacion: PreparacionCocina): void {
    if (this.accionEnCurso() !== null || this.cargando()) {
      return;
    }

    this.limpiarMensajes();

    const usuario = this.auth.usuario();

    if (!usuario) {
      this.error.set('Necesitas iniciar sesión.');
      return;
    }

    if (preparacion.estado !== 'pendiente') {
      this.error.set('Esta preparación ya no está pendiente.');
      return;
    }

    this.accionEnCurso.set(preparacion.id);

    try {
      this.pedidosService.iniciarPreparacion(
        preparacion.pedidoId,
        preparacion.id,
        usuario.id,
        usuario.nombre
      ).pipe(
        finalize(() => this.accionEnCurso.set(null))
      ).subscribe({
        next: () => {
          this.mensaje.set(
  `${this.obtenerNombrePreparacion(preparacion)}: preparación iniciada correctamente.`
);
        },
        error: error => {
          this.error.set(
            this.obtenerMensajeError(
              error,
              'No fue posible iniciar la preparación.'
            )
          );
        }
      });
    } catch (error) {
      this.accionEnCurso.set(null);
      this.error.set(
        this.obtenerMensajeError(
          error,
          'No fue posible iniciar la preparación.'
        )
      );
    }
  }

  // ==========================================
  // FINALIZAR PREPARACIÓN
  // ==========================================

  finalizar(preparacion: PreparacionCocina): void {
    if (this.accionEnCurso() !== null || this.cargando()) {
      return;
    }

    this.limpiarMensajes();

    const usuario = this.auth.usuario();

    if (!usuario) {
      this.error.set('Necesitas iniciar sesión.');
      return;
    }

    if (!this.puedeFinalizar(preparacion)) {
      this.error.set(
        'Solo el cocinero responsable puede finalizar esta preparación.'
      );
      return;
    }

    this.accionEnCurso.set(preparacion.id);

    try {
      this.pedidosService.finalizarPreparacion(
        preparacion.pedidoId,
        preparacion.id,
        usuario.id
      ).pipe(
        finalize(() => this.accionEnCurso.set(null))
      ).subscribe({
        next: () => {
          this.mensaje.set(
  `${this.obtenerNombrePreparacion(preparacion)}: preparación terminada correctamente.`
);
        },
        error: error => {
          this.error.set(
            this.obtenerMensajeError(
              error,
              'No fue posible finalizar la preparación.'
            )
          );
        }
      });
    } catch (error) {
      this.accionEnCurso.set(null);
      this.error.set(
        this.obtenerMensajeError(
          error,
          'No fue posible finalizar la preparación.'
        )
      );
    }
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
        return 'No se pudo confirmar la operación con Django. Actualiza las preparaciones antes de volver a intentarlo.';
      }

      if (error.status === 401) {
        return 'Tu sesión ha expirado. Inicia sesión nuevamente.';
      }

      if (error.status === 403) {
        return typeof error.error?.message === 'string'
          ? error.error.message
          : 'No tienes permiso para realizar esta operación.';
      }

      if (error.status === 404) {
        return typeof error.error?.message === 'string'
          ? error.error.message
          : 'La preparación solicitada no existe.';
      }

      if (error.status === 409) {
        return typeof error.error?.message === 'string'
          ? error.error.message
          : 'El estado de esta preparación ha cambiado. Actualiza la lista.';
      }

      const respuesta = error.error;

      if (typeof respuesta?.message === 'string') {
        return respuesta.message;
      }

      if (typeof respuesta === 'object' && respuesta !== null) {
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

    return error instanceof Error
      ? error.message
      : predeterminado;
  }

  // ==========================================
  // LIMPIAR MENSAJES
  // ==========================================

  private limpiarMensajes(): void {
    this.mensaje.set('');
    this.error.set('');
  }
}
