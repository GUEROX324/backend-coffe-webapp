
import { CurrencyPipe, DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { finalize, forkJoin, of, switchMap } from 'rxjs';
import { Auth } from '../../../services/auth';
import { Caja, TipoMovimientoCaja, TurnoCaja } from '../../../services/caja';

@Component({
  imports: [CurrencyPipe, DatePipe, FormsModule],
  selector: 'app-caja',
  styleUrl: './caja.scss',
  templateUrl: './caja.html',
})
export class CajaColaborador implements OnInit {
  readonly cajaService = inject(Caja);
  readonly auth = inject(Auth);

  // =====================================================
  // INFORMACIÓN DE CAJA
  // =====================================================

  readonly turnoActivo = this.cajaService.turnoActivo;
  readonly resumen = this.cajaService.resumenActivo;
  readonly historial = this.cajaService.historial;

  // =====================================================
  // FORMULARIOS
  // =====================================================

  readonly fondoInicial = signal<number | null>(null);
  readonly tipoMovimiento = signal<TipoMovimientoCaja>('entrada');
  readonly montoMovimiento = signal<number | null>(null);
  readonly motivoMovimiento = signal('');
  readonly efectivoDeclarado = signal<number | null>(null);

  // =====================================================
  // ESTADOS
  // =====================================================

  readonly mostrarCierre = signal(false);
  readonly mensaje = signal('');
  readonly error = signal('');
  readonly turnoDetalleId = signal<number | null>(null);

  readonly cargando = signal(false);
  readonly procesando = signal(false);

  // =====================================================
  // INFORMACIÓN CALCULADA
  // =====================================================

  readonly turnoDetalle = computed(() => {
    const id = this.turnoDetalleId();

    return id === null
      ? null
      : this.cajaService.turnos().find(turno => turno.id === id) ?? null;
  });

  readonly diferenciaPrevista = computed(() => {
    const declarado = this.efectivoDeclarado();
    const esperado = this.resumen()?.efectivoEsperado;

    if (declarado === null || esperado === undefined) {
      return null;
    }

    return Math.round((declarado - esperado) * 100) / 100;
  });

  readonly movimientosOrdenados = computed(() =>
    [...(this.turnoActivo()?.movimientos ?? [])]
      .sort((a, b) => b.fecha.localeCompare(a.fecha))
  );

  // =====================================================
  // CARGA INICIAL
  // =====================================================

  ngOnInit(): void {
    this.cargarCaja();
  }

  cargarCaja(): void {
    if (this.cargando() || this.procesando()) {
      return;
    }

    this.limpiarMensajes();
    this.cargando.set(true);

    this.cajaService.cargarTurnoActivo().pipe(
      switchMap(turno => {
        const consultas = [
          this.cajaService.cargarHistorial()
        ];

        if (turno) {
          return forkJoin({
            historial: this.cajaService.cargarHistorial(),
            resumen: this.cajaService.cargarResumen(),
            movimientos: this.cajaService.cargarMovimientos()
          });
        }

        return forkJoin({
          historial: this.cajaService.cargarHistorial(),
          resumen: of(null),
          movimientos: of([])
        });
      }),
      finalize(() => this.cargando.set(false))
    ).subscribe({
      next: () => {
        // Los servicios actualizan sus signals automáticamente.
      },
      error: error => {
        this.error.set(
          this.obtenerMensajeError(
            error,
            'No fue posible consultar la información de caja.'
          )
        );
      }
    });
  }

  // =====================================================
  // ABRIR CAJA
  // =====================================================

  abrirCaja(): void {
    if (this.procesando() || this.cargando()) {
      return;
    }

    this.limpiarMensajes();

    const usuario = this.auth.usuario();
    const fondo = this.fondoInicial();

    if (!usuario) {
      this.error.set('Necesitas iniciar sesión.');
      return;
    }

    if (this.turnoActivo()) {
      this.error.set('Ya existe una caja abierta.');
      return;
    }

    if (fondo === null || !this.montoValido(fondo)) {
      this.error.set('Ingresa un fondo inicial válido, con máximo dos decimales.');
      return;
    }

    this.procesando.set(true);

    try {
      this.cajaService.abrirCaja(
        usuario.id,
        usuario.nombre,
        fondo
      ).pipe(
        finalize(() => this.procesando.set(false))
      ).subscribe({
        next: () => {
          this.fondoInicial.set(null);
          this.mensaje.set('La caja se abrió correctamente.');

          this.actualizarDatosTurno();
        },
        error: error => {
          this.error.set(
            this.obtenerMensajeError(
              error,
              'No fue posible abrir la caja.'
            )
          );
        }
      });
    } catch (error) {
      this.procesando.set(false);
      this.error.set(
        this.obtenerMensajeError(error, 'No fue posible abrir la caja.')
      );
    }
  }

  // =====================================================
  // REGISTRAR ENTRADA O RETIRO
  // =====================================================

  registrarMovimiento(): void {
    if (this.procesando() || this.cargando()) {
      return;
    }

    this.limpiarMensajes();

    const usuario = this.auth.usuario();
    const monto = this.montoMovimiento();
    const motivo = this.motivoMovimiento().trim();

    if (!usuario) {
      this.error.set('Necesitas iniciar sesión.');
      return;
    }

    if (!this.puedeOperar()) {
      this.error.set('Solo el responsable del turno puede registrar movimientos.');
      return;
    }

    if (monto === null || !this.montoValido(monto, false)) {
      this.error.set('Ingresa un monto mayor que cero, con máximo dos decimales.');
      return;
    }

    if (!motivo) {
      this.error.set('Escribe el motivo del movimiento.');
      return;
    }

    this.procesando.set(true);

    try {
      this.cajaService.registrarMovimiento(
        this.tipoMovimiento(),
        monto,
        motivo,
        usuario.id,
        usuario.nombre
      ).pipe(
        finalize(() => this.procesando.set(false))
      ).subscribe({
        next: () => {
          this.montoMovimiento.set(null);
          this.motivoMovimiento.set('');

          this.mensaje.set('Movimiento registrado correctamente.');

          this.actualizarResumen();
        },
        error: error => {
          this.error.set(
            this.obtenerMensajeError(
              error,
              'No fue posible registrar el movimiento.'
            )
          );
        }
      });
    } catch (error) {
      this.procesando.set(false);
      this.error.set(
        this.obtenerMensajeError(error, 'No fue posible registrar el movimiento.')
      );
    }
  }

  // =====================================================
  // CONFIRMACIÓN DE CIERRE
  // =====================================================

  abrirConfirmacionCierre(): void {
    if (this.procesando() || this.cargando()) {
      return;
    }

    this.limpiarMensajes();

    if (!this.puedeOperar()) {
      this.error.set('Solo el responsable del turno puede cerrar la caja.');
      return;
    }

    if (!this.resumen()) {
      this.error.set('Primero debes consultar el resumen actualizado de caja.');
      this.actualizarResumen();
      return;
    }

    this.efectivoDeclarado.set(null);
    this.mostrarCierre.set(true);
  }

  cancelarCierre(): void {
    if (this.procesando()) {
      return;
    }

    this.mostrarCierre.set(false);
    this.efectivoDeclarado.set(null);
    this.error.set('');
  }

  // =====================================================
  // CERRAR CAJA
  // =====================================================

  cerrarCaja(): void {
    if (this.procesando() || this.cargando()) {
      return;
    }

    this.limpiarMensajes();

    const usuario = this.auth.usuario();
    const declarado = this.efectivoDeclarado();

    if (!usuario) {
      this.error.set('Necesitas iniciar sesión.');
      return;
    }

    if (!this.puedeOperar()) {
      this.error.set('Solo el responsable del turno puede cerrar la caja.');
      return;
    }

    if (declarado === null || !this.montoValido(declarado)) {
      this.error.set('Ingresa el efectivo contado, con máximo dos decimales.');
      return;
    }

    this.procesando.set(true);

    try {
      this.cajaService.cerrarCaja(
        usuario.id,
        declarado
      ).pipe(
        finalize(() => this.procesando.set(false))
      ).subscribe({
        next: () => {
          this.mostrarCierre.set(false);
          this.efectivoDeclarado.set(null);

          this.mensaje.set(
            'Caja cerrada correctamente. El arqueo quedó guardado en MySQL.'
          );

          this.cajaService.cargarHistorial().subscribe({
            error: error => {
              this.error.set(
                this.obtenerMensajeError(
                  error,
                  'La caja se cerró, pero no fue posible actualizar el historial.'
                )
              );
            }
          });
        },
        error: error => {
          this.error.set(
            this.obtenerMensajeError(
              error,
              'No fue posible cerrar la caja.'
            )
          );
        }
      });
    } catch (error) {
      this.procesando.set(false);
      this.error.set(
        this.obtenerMensajeError(error, 'No fue posible cerrar la caja.')
      );
    }
  }

  // =====================================================
  // HISTORIAL
  // =====================================================

  verTurno(turno: TurnoCaja): void {
    this.turnoDetalleId.set(turno.id);
  }

  cerrarDetalle(): void {
    this.turnoDetalleId.set(null);
  }

  obtenerResultado(diferencia: number | null): string {
    if (diferencia === null) return 'Sin arqueo';
    if (diferencia === 0) return 'Caja cuadrada';

    return diferencia > 0 ? 'Sobrante' : 'Faltante';
  }

  // =====================================================
  // PERMISOS
  // =====================================================

  puedeOperar(): boolean {
    return this.turnoActivo()?.colaboradorId === this.auth.usuario()?.id;
  }

  // =====================================================
  // ACTUALIZAR RESUMEN Y MOVIMIENTOS
  // =====================================================

  private actualizarDatosTurno(): void {
    forkJoin({
      resumen: this.cajaService.cargarResumen(),
      movimientos: this.cajaService.cargarMovimientos()
    }).subscribe({
      error: error => {
        this.error.set(
          this.obtenerMensajeError(
            error,
            'El turno se abrió, pero no fue posible actualizar su información.'
          )
        );
      }
    });
  }

  private actualizarResumen(): void {
    this.cajaService.cargarResumen().subscribe({
      error: error => {
        this.error.set(
          this.obtenerMensajeError(
            error,
            'El movimiento se registró, pero no fue posible actualizar el saldo.'
          )
        );
      }
    });
  }

  // =====================================================
  // VALIDACIONES Y ERRORES
  // =====================================================

  private montoValido(monto: number, permiteCero = true): boolean {
    return Number.isFinite(monto) &&
      (permiteCero ? monto >= 0 : monto > 0) &&
      Math.abs(monto * 100 - Math.round(monto * 100)) < 0.000001;
  }

  private obtenerMensajeError(error: unknown, predeterminado: string): string {
    if (error instanceof HttpErrorResponse) {
      if (error.status === 0) {
        return 'No se pudo confirmar la operación con Django. Verifica el estado de la caja antes de reintentar.';
      }

      if (error.status === 401) {
        return 'Tu sesión no es válida. Inicia sesión nuevamente.';
      }

      if (error.status === 403) {
        return 'No tienes permiso para realizar esta operación.';
      }

      if (error.status === 404) {
        return 'No se encontró el turno de caja solicitado.';
      }

      if (error.status === 409) {
        return typeof error.error?.message === 'string'
          ? error.error.message
          : 'La operación entra en conflicto con el estado actual de la caja.';
      }

      const respuesta = error.error;

      if (typeof respuesta?.message === 'string') {
        return respuesta.message;
      }

      if (typeof respuesta === 'object' && respuesta !== null) {
        const mensajes = Object.values(respuesta)
          .flatMap(valor => Array.isArray(valor) ? valor : [valor])
          .filter((valor): valor is string => typeof valor === 'string');

        if (mensajes.length > 0) {
          return mensajes.join(' ');
        }
      }

      return predeterminado;
    }

    return error instanceof Error ? error.message : predeterminado;
  }

  private limpiarMensajes(): void {
    this.mensaje.set('');
    this.error.set('');
  }
}
