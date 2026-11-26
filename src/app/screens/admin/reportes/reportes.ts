
import { CurrencyPipe, DatePipe } from '@angular/common';
import { HttpClient, HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { EMPTY, expand, finalize, forkJoin, map, reduce } from 'rxjs';
import { environment } from '../../../environments/environment';
import { Auth } from '../../../services/auth';
import { Caja, TurnoCaja } from '../../../services/caja';
import { MetodoPago, Pedido, Pedidos } from '../../../services/pedidos';
import { ExportarReportes } from '../../../services/exportar-reportes';

interface VentaDiaria {
  fecha: string;
  pedidos: number;
  importe: number;
}

interface VentaColaborador {
  id: number;
  nombre: string;
  pedidos: number;
  efectivo: number;
  terminal: number;
  total: number;
}

interface TurnoConteoAPI {
  id: number;
  cantidad_pedidos: number;
}

interface PaginaAPI<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

interface ResumenHistoricoAPI {
  cantidad_ventas: number;
  ventas_efectivo: number | string;
  ventas_terminal: number | string;
  ventas_totales: number | string;
  entradas: number | string;
  retiros: number | string;
  efectivo_esperado: number | string;
}

interface VentaHistoricaAPI {
  id: number;
  turno: number;
  pedido: number;
  total: number | string;
  metodo_pago: MetodoPago;
  fecha: string;
}

interface MovimientoHistoricoAPI {
  id: number;
  turno: number;
  colaborador: number;
  colaborador_nombre: string;
  tipo: 'entrada' | 'retiro';
  monto: number | string;
  motivo: string;
  fecha: string;
}

interface DetalleHistoricoAPI {
  turno: TurnoConteoAPI;
  resumen: ResumenHistoricoAPI;
  ventas: VentaHistoricaAPI[];
  movimientos: MovimientoHistoricoAPI[];
}

@Component({
  imports: [CurrencyPipe, DatePipe, FormsModule],
  selector: 'app-reportes',
  styleUrl: './reportes.scss',
  templateUrl: './reportes.html',
})
export class Reportes implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(Auth);
  private readonly urlApi = environment.url_api;

  readonly pedidosService = inject(Pedidos);
  readonly cajaService = inject(Caja);
  readonly exportador = inject(ExportarReportes);

  // ==========================================
  // CARGA Y EXPORTACIÓN
  // ==========================================

  readonly cargando = signal(false);
  readonly datosCargados = signal(false);
  readonly errorCarga = signal('');
  readonly errorExportacion = signal('');
  readonly exportandoPDF = signal(false);

  // ==========================================
  // FILTROS
  // ==========================================

  readonly fechaInicio = signal('');
  readonly fechaFin = signal('');
  readonly filtroPago = signal<'todos' | MetodoPago>('todos');

  readonly fechasInvalidas = computed(() =>
    this.fechaInicio() !== '' &&
    this.fechaFin() !== '' &&
    this.fechaInicio() > this.fechaFin()
  );

  readonly hayFiltros = computed(() =>
    this.fechaInicio() !== '' ||
    this.fechaFin() !== '' ||
    this.filtroPago() !== 'todos'
  );

  readonly puedeExportar = computed(() =>
    this.datosCargados() &&
    !this.cargando() &&
    !this.fechasInvalidas() &&
    !this.exportandoPDF() &&
    this.errorCarga() === ''
  );

  // ==========================================
  // DETALLE HISTÓRICO DE CAJA
  // ==========================================

  readonly turnoSeleccionadoId = signal<number | null>(null);
  readonly pedidosPorTurno = signal<Map<number, number>>(new Map());

  readonly cargandoDetalle = signal(false);
  readonly errorDetalle = signal('');
  readonly detalleHistorico = signal<DetalleHistoricoAPI | null>(null);

  readonly turnoSeleccionado = computed<TurnoCaja | null>(() => {
    const id = this.turnoSeleccionadoId();

    if (id === null) return null;

    return (
      this.cajaService.historial().find(turno => turno.id === id) ??
      this.cajaService.turnos().find(turno => turno.id === id) ??
      null
    );
  });

  readonly resumenTurnoSeleccionado = computed(() =>
    this.detalleHistorico()?.resumen ?? null
  );

  readonly ventasTurnoSeleccionado = computed(() =>
    this.detalleHistorico()?.ventas ?? []
  );

  readonly movimientosTurnoSeleccionado = computed(() =>
    this.detalleHistorico()?.movimientos ?? []
  );

  // ==========================================
  // PEDIDOS FILTRADOS
  // ==========================================

  readonly pedidosFiltrados = computed<Pedido[]>(() => {
    if (this.fechasInvalidas()) return [];

    const pago = this.filtroPago();

    return this.pedidosService.pedidos()
      .filter(pedido =>
        pedido.pagoConfirmado &&
        this.coincideFecha(pedido.fecha) &&
        (pago === 'todos' || pedido.metodoPago === pago)
      )
      .sort((a, b) =>
        b.fecha.localeCompare(a.fecha) || b.id - a.id
      );
  });

  // ==========================================
  // INDICADORES DE VENTAS
  // ==========================================

  readonly totalPedidos = computed(() =>
    this.pedidosFiltrados().length
  );

  readonly ventasEfectivo = computed(() =>
    this.sumarImportes(
      this.pedidosFiltrados().filter(pedido =>
        pedido.metodoPago === 'efectivo'
      )
    )
  );

  readonly ventasTerminal = computed(() =>
    this.sumarImportes(
      this.pedidosFiltrados().filter(pedido =>
        pedido.metodoPago === 'terminal'
      )
    )
  );

  readonly ventasTotales = computed(() =>
    this.redondear(this.ventasEfectivo() + this.ventasTerminal())
  );

  readonly ticketPromedio = computed(() =>
    this.totalPedidos() > 0
      ? this.redondear(this.ventasTotales() / this.totalPedidos())
      : 0
  );

  readonly unidadesVendidas = computed(() =>
    this.pedidosFiltrados().reduce(
      (total, pedido) =>
        total + pedido.productos.reduce(
          (cantidad, producto) => cantidad + producto.cantidad,
          0
        ),
      0
    )
  );

  // ==========================================
  // GRÁFICA DE VENTAS POR DÍA
  // ==========================================

  readonly ventasDiarias = computed<VentaDiaria[]>(() => {
    const agrupadas = new Map<string, VentaDiaria>();

    for (const pedido of this.pedidosFiltrados()) {
      const fecha = this.obtenerFechaLocal(pedido.fecha);

      if (!fecha) continue;

      const existente = agrupadas.get(fecha);

      if (existente) {
        existente.pedidos++;
        existente.importe = this.redondear(
          existente.importe + pedido.total
        );
      } else {
        agrupadas.set(fecha, {
          fecha,
          pedidos: 1,
          importe: this.redondear(pedido.total)
        });
      }
    }

    return [...agrupadas.values()]
      .sort((a, b) => a.fecha.localeCompare(b.fecha));
  });

  readonly mayorVentaDiaria = computed(() =>
    Math.max(1, ...this.ventasDiarias().map(dia => dia.importe))
  );

  // ==========================================
  // VENTAS POR COLABORADOR
  // ==========================================

  readonly ventasColaboradores = computed<VentaColaborador[]>(() => {
    const agrupados = new Map<number, VentaColaborador>();

    for (const pedido of this.pedidosFiltrados()) {
      let colaborador = agrupados.get(pedido.cajeroId);

      if (!colaborador) {
        colaborador = {
          id: pedido.cajeroId,
          nombre: pedido.cajeroNombre,
          pedidos: 0,
          efectivo: 0,
          terminal: 0,
          total: 0
        };

        agrupados.set(pedido.cajeroId, colaborador);
      }

      colaborador.pedidos++;

      if (pedido.metodoPago === 'efectivo') {
        colaborador.efectivo = this.redondear(
          colaborador.efectivo + pedido.total
        );
      } else {
        colaborador.terminal = this.redondear(
          colaborador.terminal + pedido.total
        );
      }

      colaborador.total = this.redondear(
        colaborador.efectivo + colaborador.terminal
      );
    }

    return [...agrupados.values()]
      .sort((a, b) => b.total - a.total);
  });

  // ==========================================
  // HISTORIAL DE TURNOS
  // ==========================================

  readonly turnosCerrados = computed<TurnoCaja[]>(() => {
    if (this.fechasInvalidas()) return [];

    return this.cajaService.historial()
      .filter(turno =>
        turno.cierre !== null &&
        this.coincideFecha(turno.cierre)
      )
      .sort((a, b) =>
        (b.cierre ?? '').localeCompare(a.cierre ?? '')
      );
  });

  readonly totalTurnosCerrados = computed(() =>
    this.turnosCerrados().length
  );

  readonly turnosCuadrados = computed(() =>
    this.turnosCerrados().filter(turno =>
      turno.diferencia === 0
    ).length
  );

  readonly turnosConDiferencia = computed(() =>
    this.turnosCerrados().filter(turno =>
      turno.diferencia !== null && turno.diferencia !== 0
    ).length
  );

  readonly totalDiferencias = computed(() =>
    this.redondear(
      this.turnosCerrados().reduce(
        (total, turno) => total + (turno.diferencia ?? 0),
        0
      )
    )
  );

  // ==========================================
  // CARGAR REPORTES
  // ==========================================

  ngOnInit(): void {
    this.cargarReportes();
  }

  cargarReportes(): void {
    if (this.cargando() || this.exportandoPDF()) return;

    this.errorCarga.set('');
    this.errorExportacion.set('');
    this.datosCargados.set(false);
    this.cargando.set(true);

    let headers: HttpHeaders;

    try {
      headers = this.obtenerHeaders();
    } catch (error) {
      this.cargando.set(false);
      this.errorCarga.set(
        error instanceof Error
          ? error.message
          : 'No existe una sesión activa.'
      );
      return;
    }

    const obtenerConteos = this.http.get<PaginaAPI<TurnoConteoAPI>>(
      `${this.urlApi}/caja/historial/`,
      { headers }
    ).pipe(
      expand(pagina =>
        pagina.next
          ? this.http.get<PaginaAPI<TurnoConteoAPI>>(
              pagina.next,
              { headers }
            )
          : EMPTY
      ),
      map(pagina => pagina.results),
      reduce(
        (todos, pagina) => [...todos, ...pagina],
        [] as TurnoConteoAPI[]
      )
    );

    forkJoin({
      pedidos: this.pedidosService.cargarPedidos(),
      turnos: this.cajaService.cargarHistorial(),
      conteos: obtenerConteos
    }).pipe(
      finalize(() => this.cargando.set(false))
    ).subscribe({
      next: respuesta => {
        this.pedidosPorTurno.set(
          new Map(
            respuesta.conteos
              .filter(turno =>
                Number.isInteger(turno.cantidad_pedidos)
              )
              .map(turno => [
                turno.id,
                turno.cantidad_pedidos
              ])
          )
        );

        this.datosCargados.set(true);
      },
      error: error => {
        this.errorCarga.set(
          this.obtenerMensajeError(
            error,
            'No fue posible cargar los reportes administrativos.'
          )
        );
      }
    });
  }

  // ==========================================
  // CONSULTAR DETALLE HISTÓRICO
  // ==========================================

  verTurno(turno: TurnoCaja): void {
    if (this.cargandoDetalle()) return;

    this.turnoSeleccionadoId.set(turno.id);
    this.detalleHistorico.set(null);
    this.errorDetalle.set('');
    this.cargandoDetalle.set(true);

    let headers: HttpHeaders;

    try {
      headers = this.obtenerHeaders();
    } catch (error) {
      this.cargandoDetalle.set(false);
      this.errorDetalle.set(
        error instanceof Error
          ? error.message
          : 'No existe una sesión activa.'
      );
      return;
    }

    this.http.get<DetalleHistoricoAPI>(
      `${this.urlApi}/caja/historial/${turno.id}/`,
      { headers }
    ).pipe(
      finalize(() => this.cargandoDetalle.set(false))
    ).subscribe({
      next: detalle => {
        if (this.turnoSeleccionadoId() !== turno.id) return;

        this.detalleHistorico.set(detalle);

        this.pedidosPorTurno.update(actuales => {
          const nuevos = new Map(actuales);
          nuevos.set(turno.id, detalle.resumen.cantidad_ventas);
          return nuevos;
        });
      },
      error: error => {
        if (this.turnoSeleccionadoId() !== turno.id) return;

        this.errorDetalle.set(
          this.obtenerMensajeError(
            error,
            'No fue posible consultar las ventas del turno.'
          )
        );
      }
    });
  }

  cerrarDetalle(): void {
    this.turnoSeleccionadoId.set(null);
    this.detalleHistorico.set(null);
    this.errorDetalle.set('');
  }

  contarPedidosTurno(turno: TurnoCaja): number | null {
    return this.pedidosPorTurno().get(turno.id) ?? null;
  }

  // ==========================================
  // FILTROS
  // ==========================================

  limpiarFiltros(): void {
    this.fechaInicio.set('');
    this.fechaFin.set('');
    this.filtroPago.set('todos');
  }

  // ==========================================
  // PRESENTACIÓN
  // ==========================================

  obtenerAnchoBarra(importe: number): number {
    return importe / this.mayorVentaDiaria() * 100;
  }

  obtenerMetodoPago(metodo: MetodoPago | 'todos'): string {
    switch (metodo) {
      case 'efectivo': return 'Efectivo';
      case 'terminal': return 'Terminal';
      case 'todos': return 'Todos los métodos';
      default: return 'Desconocido';
    }
  }

  obtenerResultado(diferencia: number | null): string {
    if (diferencia === null) return 'Sin arqueo';
    if (diferencia === 0) return 'Caja cuadrada';

    return diferencia > 0 ? 'Sobrante' : 'Faltante';
  }

  private coincideFecha(fecha: string): boolean {
    const fechaLocal = this.obtenerFechaLocal(fecha);

    if (!fechaLocal) return false;

    return (
      (!this.fechaInicio() || fechaLocal >= this.fechaInicio()) &&
      (!this.fechaFin() || fechaLocal <= this.fechaFin())
    );
  }

  private obtenerFechaLocal(fecha: string): string {
    const valor = new Date(fecha);

    if (Number.isNaN(valor.getTime())) return '';

    const anio = valor.getFullYear();
    const mes = String(valor.getMonth() + 1).padStart(2, '0');
    const dia = String(valor.getDate()).padStart(2, '0');

    return `${anio}-${mes}-${dia}`;
  }

  private sumarImportes(pedidos: Pedido[]): number {
    const centavos = pedidos.reduce(
      (total, pedido) =>
        total + Math.round(pedido.total * 100),
      0
    );

    return centavos / 100;
  }

  private redondear(valor: number): number {
    return Math.round(valor * 100) / 100;
  }

  private obtenerHeaders(): HttpHeaders {
    const token = this.auth.obtenerToken();

    if (!token) {
      throw new Error('No existe una sesión activa.');
    }

    return new HttpHeaders({
      Authorization: `Bearer ${token}`
    });
  }

  private obtenerMensajeError(
    error: unknown,
    predeterminado: string
  ): string {
    if (error instanceof HttpErrorResponse) {
      if (error.status === 0) {
        return 'No fue posible conectar con Django.';
      }

      if (error.status === 401) {
        return 'La sesión ha expirado. Inicia sesión nuevamente.';
      }

      if (error.status === 403) {
        return 'No tienes permisos para consultar esta información.';
      }

      if (typeof error.error?.detail === 'string') {
        return error.error.detail;
      }

      if (typeof error.error?.message === 'string') {
        return error.error.message;
      }
    }

    return error instanceof Error ? error.message : predeterminado;
  }

  // ==========================================
  // EXPORTACIONES EXISTENTES
  // ==========================================

  descargarVentasCSV(): void {
    if (!this.puedeExportar()) return;

    this.errorExportacion.set('');

    try {
      this.exportador.exportarVentasCSV(this.pedidosFiltrados());
    } catch {
      this.errorExportacion.set(
        'No fue posible descargar el reporte de ventas.'
      );
    }
  }

  descargarColaboradoresCSV(): void {
    if (!this.puedeExportar()) return;

    this.errorExportacion.set('');

    try {
      this.exportador.exportarColaboradoresCSV(
        this.ventasColaboradores()
      );
    } catch {
      this.errorExportacion.set(
        'No fue posible descargar el reporte de colaboradores.'
      );
    }
  }

  descargarCierresCSV(): void {
    if (!this.puedeExportar()) return;

    this.errorExportacion.set('');

    try {
      this.exportador.exportarCierresCSV(this.turnosCerrados());
    } catch {
      this.errorExportacion.set(
        'No fue posible descargar el reporte de caja.'
      );
    }
  }

  async descargarPDF(): Promise<void> {
    if (!this.puedeExportar()) return;

    this.errorExportacion.set('');
    this.exportandoPDF.set(true);

    try {
      await this.exportador.exportarPDF(
        {
          inicio: this.fechaInicio(),
          fin: this.fechaFin(),
          metodoPago: this.obtenerMetodoPago(this.filtroPago()),
          ventasEfectivo: this.ventasEfectivo(),
          ventasTerminal: this.ventasTerminal(),
          totalVentas: this.ventasTotales(),
          ticketPromedio: this.ticketPromedio(),
          unidadesVendidas: this.unidadesVendidas()
        },
        this.ventasDiarias(),
        this.ventasColaboradores(),
        this.turnosCerrados(),
        this.pedidosFiltrados()
      );
    } catch {
      this.errorExportacion.set(
        'No fue posible generar el reporte general PDF.'
      );
    } finally {
      this.exportandoPDF.set(false);
    }
  }
}
