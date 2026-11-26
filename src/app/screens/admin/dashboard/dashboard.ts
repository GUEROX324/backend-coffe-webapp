
import { CurrencyPipe, DatePipe } from '@angular/common';
import { HttpClient, HttpErrorResponse, HttpHeaders, HttpParams } from '@angular/common/http';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { finalize, forkJoin } from 'rxjs';
import { environment } from '../../../environments/environment';
import { Auth } from '../../../services/auth';
import { EstadoPedido, MetodoPago, Pedido, Pedidos } from '../../../services/pedidos';

interface PeriodoAPI {
  fecha_inicio: string;
  fecha_fin: string;
}

interface ResumenAPI {
  periodo: PeriodoAPI;
  cantidad_ventas: number;
  ingresos_efectivo: number | string;
  ingresos_terminal: number | string;
  ingresos_totales: number | string;
  ticket_promedio: number | string;
}

interface EstadoAPI {
  estado: EstadoPedido;
  nombre: string;
  cantidad: number;
}

interface EstadosAPI {
  periodo: PeriodoAPI;
  total_pedidos: number;
  estados: EstadoAPI[];
}

interface ProductoAPI {
  producto_id: number;
  nombre_producto: string;
  unidades_vendidas: number;
  importe_vendido: number | string;
}

interface ProductosAPI {
  periodo: PeriodoAPI;
  productos: ProductoAPI[];
}

interface ProductoVendido {
  productoId: number;
  nombre: string;
  cantidad: number;
  importe: number;
}

interface DistribucionEstado {
  nombre: string;
  cantidad: number;
  clase: string;
  porcentaje: number;
}

@Component({
  imports: [CurrencyPipe, DatePipe],
  selector: 'app-dashboard',
  styleUrl: './dashboard.scss',
  templateUrl: './dashboard.html',
})
export class Dashboard implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(Auth);

  readonly pedidosService = inject(Pedidos);

  private readonly urlApi = environment.url_api;

  // ==========================================
  // PERIODO: ÚLTIMOS 30 DÍAS
  // ==========================================

  private readonly fechas = this.obtenerUltimos30Dias();

  readonly fechaInicio = this.fechas.inicio;
  readonly fechaFin = this.fechas.fin;

  // ==========================================
  // ESTADO DE CONSULTA
  // ==========================================

  readonly cargando = signal(false);
  readonly datosCargados = signal(false);
  readonly error = signal('');

  // ==========================================
  // RESPUESTAS DE DJANGO
  // ==========================================

  readonly resumen = signal<ResumenAPI | null>(null);
  readonly estados = signal<EstadosAPI | null>(null);
  readonly productos = signal<ProductosAPI | null>(null);

  // ==========================================
  // PEDIDOS DETALLADOS
  // ==========================================

  readonly pedidos = this.pedidosService.pedidos;

  readonly pedidosPeriodo = computed(() =>
    this.pedidos().filter(pedido =>
      this.coincidePeriodo(pedido.fecha)
    )
  );

  // ==========================================
  // INDICADORES DEL BACKEND
  // ==========================================

  readonly totalPedidos = computed(() =>
    this.estados()?.total_pedidos ?? 0
  );

  readonly ventasTotales = computed(() =>
    Number(this.resumen()?.ingresos_totales ?? 0)
  );

  readonly ticketPromedio = computed(() =>
    Number(this.resumen()?.ticket_promedio ?? 0)
  );

  // El endpoint de productos devuelve solo el top 10.
  // Para las unidades totales usamos los detalles
  // completos de pedidos del mismo periodo.

  readonly unidadesVendidas = computed(() =>
    this.pedidosPeriodo()
      .filter(pedido => pedido.pagoConfirmado)
      .reduce(
        (total, pedido) => total + this.contarUnidades(pedido),
        0
      )
  );

  // ==========================================
  // ACTIVIDAD DEL DÍA
  // ==========================================

  readonly pedidosHoy = computed(() => {
    const hoy = this.obtenerFechaLocal(new Date());

    return this.pedidos().filter(pedido =>
      this.obtenerFechaLocal(new Date(pedido.fecha)) === hoy
    ).length;
  });

  readonly ventasHoy = computed(() => {
    const hoy = this.obtenerFechaLocal(new Date(pedidoFechaActual()));

    const centavos = this.pedidos()
      .filter(pedido =>
        pedido.pagoConfirmado &&
        this.obtenerFechaLocal(new Date(pedido.fecha)) === hoy
      )
      .reduce(
        (total, pedido) => total + Math.round(pedido.total * 100),
        0
      );

    return centavos / 100;
  });

  // ==========================================
  // ESTADOS DESDE DJANGO
  // ==========================================

  readonly pendientes = computed(() =>
    this.obtenerCantidadEstado('pendiente')
  );

  readonly enPreparacion = computed(() =>
    this.obtenerCantidadEstado('preparacion')
  );

  readonly listos = computed(() =>
    this.obtenerCantidadEstado('listo')
  );

  readonly entregados = computed(() =>
    this.obtenerCantidadEstado('entregado')
  );

  readonly distribucionEstados = computed<DistribucionEstado[]>(() => {
    const total = this.totalPedidos();

    const datos = [
      {
        nombre: 'Pendientes',
        cantidad: this.pendientes(),
        clase: 'pendiente'
      },
      {
        nombre: 'En preparación',
        cantidad: this.enPreparacion(),
        clase: 'preparacion'
      },
      {
        nombre: 'Listos',
        cantidad: this.listos(),
        clase: 'listo'
      },
      {
        nombre: 'Entregados',
        cantidad: this.entregados(),
        clase: 'entregado'
      }
    ];

    return datos.map(estado => ({
      ...estado,
      porcentaje: total > 0
        ? estado.cantidad / total * 100
        : 0
    }));
  });

  // ==========================================
  // TOP 5 DE PRODUCTOS
  // ==========================================

  readonly productosMasVendidos = computed<ProductoVendido[]>(() =>
    (this.productos()?.productos ?? [])
      .slice(0, 5)
      .map(producto => ({
        productoId: producto.producto_id,
        nombre: producto.nombre_producto,
        cantidad: producto.unidades_vendidas,
        importe: Number(producto.importe_vendido)
      }))
  );

  readonly mayorCantidadVendida = computed(() =>
    Math.max(
      1,
      ...this.productosMasVendidos().map(producto => producto.cantidad)
    )
  );

  // ==========================================
  // PEDIDOS RECIENTES
  // ==========================================

  readonly ultimosPedidos = computed(() =>
    [...this.pedidos()]
      .sort((a, b) =>
        b.fecha.localeCompare(a.fecha) || b.id - a.id
      )
      .slice(0, 6)
  );

  // ==========================================
  // INICIALIZACIÓN
  // ==========================================

  ngOnInit(): void {
    this.cargarDashboard();
  }

  // ==========================================
  // CONSULTAR DJANGO
  // ==========================================

  cargarDashboard(): void {
    if (this.cargando()) {
      return;
    }

    this.error.set('');
    this.cargando.set(true);

    const params = new HttpParams()
      .set('fecha_inicio', this.fechaInicio)
      .set('fecha_fin', this.fechaFin);

    let headers: HttpHeaders;

    try {
      headers = this.obtenerHeaders();
    } catch (error) {
      this.cargando.set(false);
      this.error.set(
        error instanceof Error
          ? error.message
          : 'No existe una sesión activa.'
      );
      return;
    }

    forkJoin({
      resumen: this.http.get<ResumenAPI>(
        `${this.urlApi}/stats/resumen/`,
        { headers, params }
      ),

      estados: this.http.get<EstadosAPI>(
        `${this.urlApi}/stats/pedidos/`,
        { headers, params }
      ),

      productos: this.http.get<ProductosAPI>(
        `${this.urlApi}/stats/productos/`,
        { headers, params }
      ),

      pedidos: this.pedidosService.cargarPedidos()
    }).pipe(
      finalize(() => this.cargando.set(false))
    ).subscribe({
      next: respuesta => {
        this.resumen.set(respuesta.resumen);
        this.estados.set(respuesta.estados);
        this.productos.set(respuesta.productos);
        this.datosCargados.set(true);
      },

      error: error => {
        this.error.set(
          this.obtenerMensajeError(
            error,
            'No fue posible consultar las estadísticas administrativas.'
          )
        );
      }
    });
  }

  // ==========================================
  // ESTADOS
  // ==========================================

  private obtenerCantidadEstado(estado: EstadoPedido): number {
    return this.estados()?.estados.find(
      item => item.estado === estado
    )?.cantidad ?? 0;
  }

  obtenerEstado(estado: EstadoPedido): string {
    switch (estado) {
      case 'pendiente': return 'Pendiente';
      case 'preparacion': return 'En preparación';
      case 'listo': return 'Listo';
      case 'entregado': return 'Entregado';
      case 'cancelado': return 'Cancelado';
      default: return 'Desconocido';
    }
  }

  obtenerMetodoPago(metodo: MetodoPago): string {
    return metodo === 'efectivo'
      ? 'Efectivo'
      : 'Terminal';
  }

  // ==========================================
  // UNIDADES Y BARRAS
  // ==========================================

  contarUnidades(pedido: Pedido): number {
    return pedido.productos.reduce(
      (total, producto) => total + producto.cantidad,
      0
    );
  }

  obtenerPorcentajeProducto(cantidad: number): number {
    return cantidad / this.mayorCantidadVendida() * 100;
  }

  // ==========================================
  // FECHAS
  // ==========================================

  private obtenerUltimos30Dias(): {
    inicio: string;
    fin: string;
  } {
    const hoy = new Date();
    const inicio = new Date(hoy);

    inicio.setDate(inicio.getDate() - 29);

    return {
      inicio: this.obtenerFechaLocal(inicio),
      fin: this.obtenerFechaLocal(hoy)
    };
  }

  private coincidePeriodo(fecha: string): boolean {
    const local = this.obtenerFechaLocal(new Date(fecha));

    return local !== '' &&
      local >= this.fechaInicio &&
      local <= this.fechaFin;
  }

  private obtenerFechaLocal(fecha: Date): string {
    if (Number.isNaN(fecha.getTime())) {
      return '';
    }

    const anio = fecha.getFullYear();
    const mes = String(fecha.getMonth() + 1).padStart(2, '0');
    const dia = String(fecha.getDate()).padStart(2, '0');

    return `${anio}-${mes}-${dia}`;
  }

  // ==========================================
  // AUTORIZACIÓN
  // ==========================================

  private obtenerHeaders(): HttpHeaders {
    const token = this.auth.obtenerToken();

    if (!token) {
      throw new Error('No existe una sesión activa.');
    }

    return new HttpHeaders({
      Authorization: `Bearer ${token}`
    });
  }

  // ==========================================
  // ERRORES
  // ==========================================

  private obtenerMensajeError(
    error: unknown,
    predeterminado: string
  ): string {
    if (error instanceof HttpErrorResponse) {
      if (error.status === 0) {
        return 'No se pudo conectar con Django. Comprueba que el servidor esté funcionando.';
      }

      if (error.status === 401) {
        return 'Tu sesión ha expirado. Inicia sesión nuevamente.';
      }

      if (error.status === 403) {
        return 'No tienes permisos para consultar estadísticas administrativas.';
      }

      if (typeof error.error?.detail === 'string') {
        return error.error.detail;
      }

      if (typeof error.error?.message === 'string') {
        return error.error.message;
      }

      return predeterminado;
    }

    return error instanceof Error
      ? error.message
      : predeterminado;
  }
}

function pedidoFechaActual(): string {
  return new Date().toISOString();
}
