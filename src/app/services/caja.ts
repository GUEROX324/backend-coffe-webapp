
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { EMPTY, Observable, expand, map, reduce, tap } from 'rxjs';
import { environment } from '../environments/environment';
import { Auth } from './auth';

export type EstadoCaja = 'abierta' | 'cerrada';
export type TipoMovimientoCaja = 'entrada' | 'retiro';

export interface MovimientoCaja {
  id: string;
  tipo: TipoMovimientoCaja;
  monto: number;
  motivo: string;
  fecha: string;
  colaboradorId: number;
  colaboradorNombre: string;
}

export interface TurnoCaja {
  id: number;
  estado: EstadoCaja;
  apertura: string;
  cierre: string | null;
  colaboradorId: number;
  colaboradorNombre: string;
  fondoInicial: number;
  pedidosIds: number[];
  movimientos: MovimientoCaja[];
  efectivoDeclarado: number | null;
  efectivoEsperadoCierre: number | null;
  diferencia: number | null;
}

export interface ResumenCaja {
  totalPedidos: number;
  ventasEfectivo: number;
  ventasTerminal: number;
  totalVentas: number;
  entradas: number;
  retiros: number;
  efectivoEsperado: number;
}

// =====================================================
// RESPUESTAS DE DJANGO
// =====================================================

interface TurnoCajaAPI {
  id: number;
  estado: EstadoCaja;
  apertura: string;
  cierre: string | null;
  colaborador: number;
  colaborador_nombre: string;
  fondo_inicial: number | string;
  efectivo_declarado: number | string | null;
  efectivo_esperado_cierre: number | string | null;
  diferencia: number | string | null;
}

interface MovimientoCajaAPI {
  id: number;
  turno: number;
  colaborador: number;
  colaborador_nombre: string;
  tipo: TipoMovimientoCaja;
  monto: number | string;
  motivo: string;
  fecha: string;
}

interface ResumenCajaAPI {
  cantidad_ventas: number;
  ventas_efectivo: number | string;
  ventas_terminal: number | string;
  ventas_totales: number | string;
  entradas: number | string;
  retiros: number | string;
  efectivo_esperado: number | string;
}

interface RespuestaAbrirCaja {
  message: string;
  turno: TurnoCajaAPI;
}

interface RespuestaTurnoActivo {
  message?: string;
  turno: TurnoCajaAPI | null;
  es_responsable?: boolean;
}

interface RespuestaResumenCaja {
  turno: TurnoCajaAPI;
  resumen: ResumenCajaAPI;
}

interface RespuestaMovimientoCaja {
  message: string;
  movimiento: MovimientoCajaAPI;
}

interface RespuestaCerrarCaja {
  message: string;
  turno: TurnoCajaAPI;
  resumen: ResumenCajaAPI;
}

interface PaginaAPI<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

@Injectable({ providedIn: 'root' })
export class Caja {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(Auth);
  private readonly urlApi = environment.url_api;

  private readonly turnosData = signal<TurnoCaja[]>([]);
  private readonly movimientosData = signal<MovimientoCaja[]>([]);
  private readonly resumenData = signal<ResumenCaja | null>(null);

  readonly turnos = this.turnosData.asReadonly();
  readonly movimientos = this.movimientosData.asReadonly();

  readonly turnoActivo = computed(() =>
    this.turnos().find(turno => turno.estado === 'abierta') ?? null
  );

  readonly historial = computed(() =>
    this.turnos()
      .filter(turno => turno.estado === 'cerrada')
      .sort((a, b) => b.id - a.id)
  );

  readonly resumenActivo = computed<ResumenCaja | null>(() =>
    this.turnoActivo() ? this.resumenData() : null
  );

  // =====================================================
  // CONSULTAR TURNO ACTIVO
  // =====================================================

  cargarTurnoActivo(): Observable<TurnoCaja | null> {
    return this.http.get<RespuestaTurnoActivo>(
      `${this.urlApi}/caja/turno/`,
      { headers: this.obtenerHeaders() }
    ).pipe(
      map(respuesta =>
        respuesta.turno
          ? this.convertirTurno(respuesta.turno)
          : null
      ),
      tap(turno => {
        const turnoAnterior = this.turnoActivo();

        if (turnoAnterior?.id !== turno?.id) {
          this.resumenData.set(null);
          this.movimientosData.set([]);
        }

        this.turnosData.update(actuales => {
          const cerrados = actuales.filter(item =>
            item.estado === 'cerrada'
          );

          return turno
            ? [...cerrados, turno]
            : cerrados;
        });
      })
    );
  }

  // =====================================================
  // ABRIR CAJA
  // =====================================================

  abrirCaja(
    colaboradorId: number,
    colaboradorNombre: string,
    fondoInicial: number
  ): Observable<TurnoCaja> {
    if (
      !Number.isInteger(colaboradorId) ||
      colaboradorId <= 0 ||
      !colaboradorNombre.trim()
    ) {
      throw new Error('Los datos del colaborador no son válidos.');
    }

    if (!this.montoValido(fondoInicial)) {
      throw new Error('Ingresa un fondo inicial válido.');
    }

    return this.http.post<RespuestaAbrirCaja>(
      `${this.urlApi}/caja/abrir/`,
      { fondo_inicial: this.redondear(fondoInicial) },
      { headers: this.obtenerHeaders() }
    ).pipe(
      map(respuesta => this.convertirTurno(respuesta.turno)),
      tap(turno => {
        this.turnosData.update(actuales => [
          ...actuales.filter(actual => actual.id !== turno.id),
          turno
        ]);

        this.resumenData.set(null);
        this.movimientosData.set([]);
      })
    );
  }

  // =====================================================
  // CONSULTAR RESUMEN REAL
  // =====================================================

  cargarResumen(): Observable<ResumenCaja> {
    return this.http.get<RespuestaResumenCaja>(
      `${this.urlApi}/caja/resumen/`,
      { headers: this.obtenerHeaders() }
    ).pipe(
      tap(respuesta => {
        const turno = this.convertirTurno(respuesta.turno);

        this.turnosData.update(actuales => [
          ...actuales.filter(actual =>
            actual.id !== turno.id && actual.estado === 'cerrada'
          ),
          turno
        ]);
      }),
      map(respuesta => this.convertirResumen(respuesta.resumen)),
      tap(resumen => this.resumenData.set(resumen))
    );
  }

  obtenerResumen(turno: TurnoCaja): ResumenCaja | null {
    const activo = this.turnoActivo();

    if (!activo || activo.id !== turno.id) {
      return null;
    }

    return this.resumenActivo();
  }

  // =====================================================
  // CONSULTAR MOVIMIENTOS
  // =====================================================

  cargarMovimientos(): Observable<MovimientoCaja[]> {
    return this.obtenerTodasLasPaginas<MovimientoCajaAPI>(
      `${this.urlApi}/caja/movimientos/`
    ).pipe(
      map(movimientos =>
        movimientos.map(item => this.convertirMovimiento(item))
      ),
      tap(movimientos => {
        this.movimientosData.set(movimientos);
        this.actualizarMovimientosTurnoActivo(movimientos);
      })
    );
  }

  // =====================================================
  // REGISTRAR ENTRADAS Y RETIROS
  // =====================================================

  registrarMovimiento(
    tipo: TipoMovimientoCaja,
    monto: number,
    motivo: string,
    colaboradorId: number,
    colaboradorNombre: string
  ): Observable<boolean> {
    if (tipo !== 'entrada' && tipo !== 'retiro') {
      throw new Error('Selecciona un tipo de movimiento válido.');
    }

    if (!this.montoValido(monto, false)) {
      throw new Error('El importe del movimiento no es válido.');
    }

    if (!motivo.trim()) {
      throw new Error('Debes indicar el motivo del movimiento.');
    }

    const turno = this.turnoActivo();

    if (!turno || turno.colaboradorId !== colaboradorId) {
      throw new Error('No tienes un turno de caja activo a tu nombre.');
    }

    if (!colaboradorNombre.trim()) {
      throw new Error('El nombre del colaborador no es válido.');
    }

    return this.http.post<RespuestaMovimientoCaja>(
      `${this.urlApi}/caja/movimientos/`,
      {
        tipo,
        monto: this.redondear(monto),
        motivo: motivo.trim()
      },
      { headers: this.obtenerHeaders() }
    ).pipe(
      map(respuesta => this.convertirMovimiento(respuesta.movimiento)),
      tap(movimiento => {
        this.movimientosData.update(actuales => [
          movimiento,
          ...actuales.filter(actual => actual.id !== movimiento.id)
        ]);

        this.actualizarMovimientosTurnoActivo(this.movimientosData());

        // El saldo anterior ya no es válido después del movimiento.
        // Debe consultarse nuevamente desde Django.
        this.resumenData.set(null);
      }),
      map(() => true)
    );
  }

  // =====================================================
  // CERRAR CAJA
  // =====================================================

  cerrarCaja(
    colaboradorId: number,
    efectivoDeclarado: number
  ): Observable<boolean> {
    const turno = this.turnoActivo();

    if (!turno || turno.colaboradorId !== colaboradorId) {
      throw new Error('No tienes un turno de caja activo a tu nombre.');
    }

    if (!this.montoValido(efectivoDeclarado)) {
      throw new Error('Ingresa un importe de cierre válido.');
    }

    return this.http.post<RespuestaCerrarCaja>(
      `${this.urlApi}/caja/cerrar/`,
      { efectivo_declarado: this.redondear(efectivoDeclarado) },
      { headers: this.obtenerHeaders() }
    ).pipe(
      tap(respuesta => {
        const turnoCerrado = this.convertirTurno(respuesta.turno);

        this.turnosData.update(actuales => [
          ...actuales.filter(actual => actual.id !== turnoCerrado.id),
          turnoCerrado
        ]);

        this.resumenData.set(null);
        this.movimientosData.set([]);
      }),
      map(() => true)
    );
  }

  // =====================================================
  // HISTORIAL DE CAJA
  // =====================================================

  cargarHistorial(): Observable<TurnoCaja[]> {
    return this.obtenerTodasLasPaginas<TurnoCajaAPI>(
      `${this.urlApi}/caja/historial/`
    ).pipe(
      map(turnos => turnos.map(turno => this.convertirTurno(turno))),
      tap(turnos => {
        const activoActual = this.turnoActivo();

        const cerrados = turnos.filter(turno =>
          turno.estado === 'cerrada'
        );

        this.turnosData.set(
          activoActual
            ? [...cerrados, activoActual]
            : cerrados
        );
      })
    );
  }

  // =====================================================
  // CONVERTIR RESPUESTAS DE DJANGO
  // =====================================================

  private convertirTurno(turno: TurnoCajaAPI): TurnoCaja {
    return {
      id: turno.id,
      estado: turno.estado,
      apertura: turno.apertura,
      cierre: turno.cierre,
      colaboradorId: turno.colaborador,
      colaboradorNombre: turno.colaborador_nombre,
      fondoInicial: Number(turno.fondo_inicial),

      // Estos datos no se incluyen en TurnoCajaSerializer.
      pedidosIds: [],
      movimientos: turno.estado === 'abierta' &&
        this.turnoActivo()?.id === turno.id
          ? this.movimientosData()
          : [],

      efectivoDeclarado: turno.efectivo_declarado === null
        ? null
        : Number(turno.efectivo_declarado),

      efectivoEsperadoCierre: turno.efectivo_esperado_cierre === null
        ? null
        : Number(turno.efectivo_esperado_cierre),

      diferencia: turno.diferencia === null
        ? null
        : Number(turno.diferencia)
    };
  }

  private convertirMovimiento(movimiento: MovimientoCajaAPI): MovimientoCaja {
    return {
      id: String(movimiento.id),
      tipo: movimiento.tipo,
      monto: Number(movimiento.monto),
      motivo: movimiento.motivo,
      fecha: movimiento.fecha,
      colaboradorId: movimiento.colaborador,
      colaboradorNombre: movimiento.colaborador_nombre
    };
  }

  private convertirResumen(resumen: ResumenCajaAPI): ResumenCaja {
    return {
      totalPedidos: resumen.cantidad_ventas,
      ventasEfectivo: Number(resumen.ventas_efectivo),
      ventasTerminal: Number(resumen.ventas_terminal),
      totalVentas: Number(resumen.ventas_totales),
      entradas: Number(resumen.entradas),
      retiros: Number(resumen.retiros),
      efectivoEsperado: Number(resumen.efectivo_esperado)
    };
  }

  private actualizarMovimientosTurnoActivo(
    movimientos: MovimientoCaja[]
  ): void {
    const turno = this.turnoActivo();

    if (!turno) {
      return;
    }

    this.turnosData.update(actuales =>
      actuales.map(actual =>
        actual.id === turno.id
          ? { ...actual, movimientos }
          : actual
      )
    );
  }

  // =====================================================
  // VALIDAR IMPORTES
  // =====================================================

  private montoValido(monto: number, permiteCero = true): boolean {
    return Number.isFinite(monto) &&
      (permiteCero ? monto >= 0 : monto > 0) &&
      Math.abs(monto * 100 - Math.round(monto * 100)) < 0.000001;
  }

  private redondear(monto: number): number {
    return Math.round(monto * 100) / 100;
  }

  // =====================================================
  // AUTORIZACIÓN
  // =====================================================

  private obtenerHeaders(): HttpHeaders {
    const token = this.auth.obtenerToken();

    if (!token) {
      throw new Error('No existe una sesión activa.');
    }

    return new HttpHeaders({
      Authorization: `Bearer ${token}`
    });
  }

  // =====================================================
  // PAGINACIÓN DE DJANGO
  // =====================================================

  private obtenerTodasLasPaginas<T>(url: string): Observable<T[]> {
    return this.http.get<PaginaAPI<T>>(
      url,
      { headers: this.obtenerHeaders() }
    ).pipe(
      expand(respuesta =>
        respuesta.next
          ? this.http.get<PaginaAPI<T>>(
              respuesta.next,
              { headers: this.obtenerHeaders() }
            )
          : EMPTY
      ),
      map(respuesta => respuesta.results),
      reduce((acumulados, pagina) => [...acumulados, ...pagina], [] as T[])
    );
  }

  // =====================================================
  // LIMPIAR DATOS DE LA SESIÓN
  // =====================================================

  limpiarCaja(): void {
    this.turnosData.set([]);
    this.movimientosData.set([]);
    this.resumenData.set(null);
  }
}
