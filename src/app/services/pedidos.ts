
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { EMPTY, Observable, expand, map, reduce, tap } from 'rxjs';
import { environment } from '../environments/environment';
import { Auth } from './auth';
import { crearClavePersonalizacion } from './menu-personalizado';

export type MetodoPago = 'efectivo' | 'terminal';
export type EstadoPedido = 'pendiente' | 'preparacion' | 'listo' | 'entregado' | 'cancelado';
export type EstadoPreparacion = 'pendiente' | 'preparacion' | 'lista';

export interface DetallePedidoExtra {
  id?: number;
  extraId: number;
  nombre: string;
  precioUnitario: number;
  cantidad: number;
}

export interface DetallePedido {
  detalleId?: number;
  productoId: number;
  nombre: string;
  varianteId?: number | null;
  nombreVariante?: string;
  precioBase?: number | null;
  precioUnitario: number;
  cantidad: number;
  subtotal: number;
  extras?: DetallePedidoExtra[];
}

export interface ExtraPreparacion {
  id: number;
  extraId: number;
  nombre: string;
  cantidad: number;
}

export interface Preparacion {
  id: string;
  detalleId?: number;
  productoId: number;
  nombre: string;
  varianteId?: number | null;
  nombreVariante?: string;
  numeroUnidad?: number;
  totalUnidades?: number;
  extras?: ExtraPreparacion[];
  estado: EstadoPreparacion;
  responsableId: number | null;
  responsableNombre: string | null;
  inicio: string | null;
  finalizacion: string | null;
}

export interface EntregaPedido {
  colaboradorId: number;
  colaboradorNombre: string;
  fecha: string;
}

export interface Pedido {
  id: number;
  fecha: string;
  cajeroId: number;
  cajeroNombre: string;
  productos: DetallePedido[];
  preparaciones: Preparacion[];
  total: number;
  metodoPago: MetodoPago;
  pagoConfirmado: boolean;
  efectivoRecibido: number | null;
  cambio: number;
  estado: EstadoPedido;
  entrega?: EntregaPedido | null;
}

export interface NuevoPedido {
  cajeroId: number;
  cajeroNombre: string;
  productos: DetallePedido[];
  metodoPago: MetodoPago;
  efectivoRecibido: number | null;
}

export interface PreparacionCocina extends Preparacion {
  pedidoId: number;
  fechaPedido: string;
}

export interface PedidoCocina {
  id: number;
  fecha: string;
  estado: EstadoPedido;
  preparaciones: Preparacion[];
}

export interface RegistroEntrega {
  id: number;
  pedidoId: number;
  colaboradorId: number;
  colaboradorNombre: string;
  fecha: string;
  observaciones: string;
}

// =====================================================
// ESTRUCTURAS RECIBIDAS DESDE DJANGO
// =====================================================

interface DetallePedidoExtraAPI {
  id: number;
  extra: number;
  nombre_extra: string;
  precio_unitario: number | string;
  cantidad: number;
}

interface DetallePedidoAPI {
  id: number;
  producto: number;
  nombre_producto: string;
  variante?: number | null;
  nombre_variante?: string;
  precio_base?: number | string | null;
  precio_unitario: number | string;
  cantidad: number;
  subtotal: number | string;
  extras?: DetallePedidoExtraAPI[];
}

interface CrearDetallePedidoAPI {
  producto: number;
  variante: number | null;
  cantidad: number;
  extras: {
    extra: number;
    cantidad: number;
  }[];
}

interface CrearPedidoAPI {
  metodo_pago: MetodoPago;
  efectivo_recibido?: number;
  detalles: CrearDetallePedidoAPI[];
}

interface PedidoAPI {
  id: number;
  cajero: number;
  cajero_nombre: string;
  total: number | string;
  metodo_pago: MetodoPago;
  pago_confirmado: boolean;
  efectivo_recibido: number | string | null;
  cambio: number | string;
  estado: EstadoPedido;
  fecha: string;
  detalles: DetallePedidoAPI[];
}

interface PreparacionAPI {
  id: number;
  detalle: number;
  numero_unidad: number;
  responsable: number | null;
  responsable_nombre: string | null;
  estado: 'pendiente' | 'preparacion' | 'listo';
  fecha_inicio: string | null;
  fecha_fin: string | null;
}

interface ExtraCocinaAPI {
  id: number;
  extra: number;
  nombre_extra: string;
  cantidad: number;
}

interface DetalleCocinaAPI {
  id: number;
  producto: number;
  nombre_producto: string;
  variante?: number | null;
  nombre_variante?: string;
  cantidad: number;
  extras?: ExtraCocinaAPI[];
  preparaciones: PreparacionAPI[];
}

interface PedidoCocinaAPI {
  id: number;
  estado: EstadoPedido;
  fecha: string;
  detalles: DetalleCocinaAPI[];
}

interface EntregaAPI {
  id: number;
  pedido: PedidoAPI;
  responsable: number;
  responsable_nombre: string;
  fecha: string;
  observaciones: string;
}

interface RespuestaPedido {
  message: string;
  pedido: PedidoAPI;
}

interface RespuestaPreparacion {
  message: string;
  preparacion: PreparacionAPI;
  pedido: {
    id: number;
    estado: EstadoPedido;
    total_unidades: number;
    unidades_listas: number;
  };
}

interface RespuestaEntrega {
  message: string;
  entrega: EntregaAPI;
}

interface PaginaAPI<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

@Injectable({
  providedIn: 'root'
})
export class Pedidos {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(Auth);
  private readonly urlApi = environment.url_api;

  private readonly pedidosData = signal<Pedido[]>([]);
  private readonly pedidosCocinaData = signal<PedidoCocina[]>([]);
  private readonly pedidosListosData = signal<Pedido[]>([]);
  private readonly entregasData = signal<RegistroEntrega[]>([]);

  readonly pedidos = this.pedidosData.asReadonly();
  readonly pedidosCocina = this.pedidosCocinaData.asReadonly();
  readonly pedidosListos = this.pedidosListosData.asReadonly();
  readonly entregas = this.entregasData.asReadonly();

  readonly totalPedidos = computed(() => this.pedidos().length);

  readonly pedidosPendientes = computed(() =>
    this.pedidos().filter(pedido => pedido.estado === 'pendiente')
  );

  readonly preparaciones = computed<PreparacionCocina[]>(() =>
    this.pedidosCocina()
      .filter(pedido => pedido.estado !== 'entregado' && pedido.estado !== 'cancelado')
      .flatMap(pedido =>
        pedido.preparaciones.map(preparacion => ({
          ...preparacion,
          pedidoId: pedido.id,
          fechaPedido: pedido.fecha
        }))
      )
  );

  // =====================================================
  // CONSULTAR PEDIDOS
  // =====================================================

  cargarPedidos(): Observable<Pedido[]> {
    return this.obtenerTodasLasPaginas<PedidoAPI>(
      `${this.urlApi}/pedidos/`
    ).pipe(
      map(pedidos => pedidos.map(pedido => this.convertirPedido(pedido))),
      tap(pedidos => this.pedidosData.set(pedidos))
    );
  }

  consultarPedido(id: number): Observable<Pedido> {
    return this.http.get<RespuestaPedido>(
      `${this.urlApi}/pedidos/${id}/`,
      { headers: this.obtenerHeaders() }
    ).pipe(
      map(respuesta => this.convertirPedido(respuesta.pedido)),
      tap(pedido => this.guardarPedidoEnSignal(pedido))
    );
  }

  obtenerPedido(id: number): Pedido | undefined {
    return this.pedidos().find(pedido => pedido.id === id);
  }

  // =====================================================
  // REGISTRAR PEDIDOS
  // =====================================================

registrarPedido(datos: NuevoPedido): Observable<Pedido> {
  this.validarNuevoPedido(datos);

  const detalles = new Map<string, CrearDetallePedidoAPI>();

  for (const producto of datos.productos) {
    const varianteId = producto.varianteId ?? null;

    if (
      varianteId !== null &&
      (!Number.isInteger(varianteId) || varianteId <= 0)
    ) {
      throw new Error('El pedido contiene una variante inválida.');
    }

    const extras = (producto.extras ?? [])
      .map(extra => ({
        extraId: extra.extraId,
        cantidad: extra.cantidad
      }))
      .sort((a, b) => a.extraId - b.extraId);

    const extrasUtilizados = new Set<number>();

    for (const extra of extras) {
      if (
        !Number.isInteger(extra.extraId) ||
        extra.extraId <= 0 ||
        !Number.isInteger(extra.cantidad) ||
        extra.cantidad <= 0 ||
        extra.cantidad > 32767
      ) {
        throw new Error('El pedido contiene extras inválidos.');
      }

      if (extrasUtilizados.has(extra.extraId)) {
        throw new Error('No puedes repetir un mismo extra.');
      }

      extrasUtilizados.add(extra.extraId);
    }

    const clave = crearClavePersonalizacion(
      producto.productoId,
      varianteId,
      extras
    );

    const existente = detalles.get(clave);

    if (existente) {
      existente.cantidad += producto.cantidad;
      continue;
    }

    detalles.set(clave, {
      producto: producto.productoId,
      variante: varianteId,
      cantidad: producto.cantidad,
      extras: extras.map(extra => ({
        extra: extra.extraId,
        cantidad: extra.cantidad
      }))
    });
  }

  const contenido: CrearPedidoAPI = {
    metodo_pago: datos.metodoPago,
    detalles: Array.from(detalles.values())
  };

  if (datos.metodoPago === 'efectivo') {
    contenido.efectivo_recibido = datos.efectivoRecibido!;
  }

  return this.http.post<RespuestaPedido>(
    `${this.urlApi}/pedidos/`,
    contenido,
    { headers: this.obtenerHeaders() }
  ).pipe(
    map(respuesta => this.convertirPedido(respuesta.pedido)),
    tap(pedido => this.guardarPedidoEnSignal(pedido))
  );
}

  // =====================================================
  // CONSULTAR COCINA
  // =====================================================

  cargarPedidosCocina(): Observable<PedidoCocina[]> {
    return this.obtenerTodasLasPaginas<PedidoCocinaAPI>(
      `${this.urlApi}/cocina/pedidos/`
    ).pipe(
      map(pedidos => pedidos.map(pedido => this.convertirPedidoCocina(pedido))),
      tap(pedidos => this.pedidosCocinaData.set(pedidos))
    );
  }

  consultarPedidoCocina(id: number): Observable<PedidoCocina> {
    return this.http.get<{ pedido: PedidoCocinaAPI }>(
      `${this.urlApi}/cocina/pedidos/${id}/`,
      { headers: this.obtenerHeaders() }
    ).pipe(
      map(respuesta => this.convertirPedidoCocina(respuesta.pedido)),
      tap(pedido => this.guardarPedidoCocinaEnSignal(pedido))
    );
  }

  // =====================================================
  // INICIAR PREPARACIÓN
  // =====================================================

  iniciarPreparacion(
    pedidoId: number,
    preparacionId: string,
    usuarioId: number,
    nombre: string
  ): Observable<boolean> {
    return this.actualizarPreparacion(
      pedidoId,
      preparacionId,
      'iniciar'
    );
  }

  // =====================================================
  // FINALIZAR PREPARACIÓN
  // =====================================================

  finalizarPreparacion(
    pedidoId: number,
    preparacionId: string,
    usuarioId: number
  ): Observable<boolean> {
    return this.actualizarPreparacion(
      pedidoId,
      preparacionId,
      'finalizar'
    );
  }

  private actualizarPreparacion(
    pedidoId: number,
    preparacionId: string,
    accion: 'iniciar' | 'finalizar'
  ): Observable<boolean> {
    const id = Number(preparacionId);

    if (!Number.isInteger(id) || id <= 0) {
      throw new Error('El identificador de preparación no es válido.');
    }

    return this.http.patch<RespuestaPreparacion>(
      `${this.urlApi}/cocina/preparaciones/${id}/`,
      { accion },
      { headers: this.obtenerHeaders() }
    ).pipe(
      tap(respuesta => {
        this.actualizarPreparacionLocal(
          pedidoId,
          respuesta.preparacion,
          respuesta.pedido.estado
        );
      }),
      map(() => true)
    );
  }

  private actualizarPreparacionLocal(
    pedidoId: number,
    preparacion: PreparacionAPI,
    estadoPedido: EstadoPedido
  ): void {
    this.pedidosCocinaData.update(pedidos =>
      pedidos.map(pedido => {
        if (pedido.id !== pedidoId) {
          return pedido;
        }

        return {
          ...pedido,
          estado: estadoPedido,
          preparaciones: pedido.preparaciones.map(actual =>
            actual.id === String(preparacion.id)
              ? {
                  ...actual,
                  estado: this.convertirEstadoPreparacion(preparacion.estado),
                  responsableId: preparacion.responsable,
                  responsableNombre: preparacion.responsable_nombre,
                  inicio: preparacion.fecha_inicio,
                  finalizacion: preparacion.fecha_fin
                }
              : actual
          )
        };
      })
    );

    this.pedidosData.update(pedidos =>
      pedidos.map(pedido =>
        pedido.id === pedidoId
          ? { ...pedido, estado: estadoPedido }
          : pedido
      )
    );

    this.pedidosListosData.update(pedidos =>
      pedidos.map(pedido =>
        pedido.id === pedidoId
          ? { ...pedido, estado: estadoPedido }
          : pedido
      )
    );
  }

  // =====================================================
  // PEDIDOS LISTOS PARA ENTREGA
  // =====================================================

  cargarPedidosListos(): Observable<Pedido[]> {
    return this.obtenerTodasLasPaginas<PedidoAPI>(
      `${this.urlApi}/entregas/pendientes/`
    ).pipe(
      map(pedidos => pedidos.map(pedido => this.convertirPedido(pedido))),
      tap(pedidos => this.pedidosListosData.set(pedidos))
    );
  }

  // =====================================================
  // ENTREGAR PEDIDO
  // =====================================================

  entregarPedido(
    pedidoId: number,
    colaboradorId: number,
    colaboradorNombre: string
  ): Observable<boolean> {
    if (!Number.isInteger(pedidoId) || pedidoId <= 0) {
      throw new Error('El identificador del pedido no es válido.');
    }

    return this.http.post<RespuestaEntrega>(
      `${this.urlApi}/entregas/`,
      { pedido: pedidoId },
      { headers: this.obtenerHeaders() }
    ).pipe(
      tap(respuesta => {
        const entrega = this.convertirEntrega(respuesta.entrega);

        this.entregasData.update(actuales => [
          entrega,
          ...actuales.filter(actual => actual.id !== entrega.id)
        ]);

        this.pedidosListosData.update(pedidos =>
          pedidos.filter(pedido => pedido.id !== pedidoId)
        );

        this.pedidosData.update(pedidos =>
          pedidos.map(pedido =>
            pedido.id === pedidoId
              ? {
                  ...pedido,
                  estado: 'entregado' as EstadoPedido,
                  entrega: {
                    colaboradorId: entrega.colaboradorId,
                    colaboradorNombre: entrega.colaboradorNombre,
                    fecha: entrega.fecha
                  }
                }
              : pedido
          )
        );

        this.pedidosCocinaData.update(pedidos =>
          pedidos.filter(pedido => pedido.id !== pedidoId)
        );
      }),
      map(() => true)
    );
  }

  // =====================================================
  // HISTORIAL DE ENTREGAS
  // =====================================================

  cargarEntregas(): Observable<RegistroEntrega[]> {
    return this.obtenerTodasLasPaginas<EntregaAPI>(
      `${this.urlApi}/entregas/`
    ).pipe(
      map(entregas => entregas.map(entrega => this.convertirEntrega(entrega))),
      tap(entregas => {
        this.entregasData.set(entregas);

        const entregasPorPedido = new Map(
          entregas.map(entrega => [entrega.pedidoId, entrega])
        );

        this.pedidosData.update(pedidos =>
          pedidos.map(pedido => {
            const entrega = entregasPorPedido.get(pedido.id);

            return entrega
              ? {
                  ...pedido,
                  estado: 'entregado' as EstadoPedido,
                  entrega: {
                    colaboradorId: entrega.colaboradorId,
                    colaboradorNombre: entrega.colaboradorNombre,
                    fecha: entrega.fecha
                  }
                }
              : pedido;
          })
        );
      })
    );
  }

  // =====================================================
  // CONVERSIÓN DE DATOS
  // =====================================================

  private convertirPedido(pedido: PedidoAPI): Pedido {
  return {
    id: pedido.id,
    fecha: pedido.fecha,
    cajeroId: pedido.cajero,
    cajeroNombre: pedido.cajero_nombre,

    productos: pedido.detalles.map(detalle => ({
      detalleId: detalle.id,
      productoId: detalle.producto,
      nombre: detalle.nombre_producto,

      varianteId: detalle.variante ?? null,
      nombreVariante: detalle.nombre_variante ?? '',

      precioBase: detalle.precio_base == null
        ? null
        : Number(detalle.precio_base),

      precioUnitario: Number(detalle.precio_unitario),
      cantidad: detalle.cantidad,
      subtotal: Number(detalle.subtotal),

      extras: (detalle.extras ?? []).map(extra => ({
        id: extra.id,
        extraId: extra.extra,
        nombre: extra.nombre_extra,
        precioUnitario: Number(extra.precio_unitario),
        cantidad: extra.cantidad
      }))
    })),

    preparaciones: [],

    total: Number(pedido.total),
    metodoPago: pedido.metodo_pago,
    pagoConfirmado: pedido.pago_confirmado,

    efectivoRecibido: pedido.efectivo_recibido === null
      ? null
      : Number(pedido.efectivo_recibido),

    cambio: Number(pedido.cambio),
    estado: pedido.estado,
    entrega: null
  };
}

  private convertirPedidoCocina(pedido: PedidoCocinaAPI): PedidoCocina {
  return {
    id: pedido.id,
    fecha: pedido.fecha,
    estado: pedido.estado,

    preparaciones: pedido.detalles.flatMap(detalle =>
      detalle.preparaciones.map(preparacion => ({
        id: String(preparacion.id),

        detalleId: detalle.id,
        productoId: detalle.producto,
        nombre: detalle.nombre_producto,

        varianteId: detalle.variante ?? null,
        nombreVariante: detalle.nombre_variante ?? '',

        numeroUnidad: preparacion.numero_unidad,
        totalUnidades: detalle.cantidad,

        extras: (detalle.extras ?? []).map(extra => ({
          id: extra.id,
          extraId: extra.extra,
          nombre: extra.nombre_extra,
          cantidad: extra.cantidad
        })),

        estado: this.convertirEstadoPreparacion(
          preparacion.estado
        ),

        responsableId: preparacion.responsable,
        responsableNombre: preparacion.responsable_nombre,

        inicio: preparacion.fecha_inicio,
        finalizacion: preparacion.fecha_fin
      }))
    )
  };
}

  private convertirEstadoPreparacion(
    estado: PreparacionAPI['estado']
  ): EstadoPreparacion {
    return estado === 'listo' ? 'lista' : estado;
  }

  private convertirEntrega(entrega: EntregaAPI): RegistroEntrega {
    return {
      id: entrega.id,
      pedidoId: entrega.pedido.id,
      colaboradorId: entrega.responsable,
      colaboradorNombre: entrega.responsable_nombre,
      fecha: entrega.fecha,
      observaciones: entrega.observaciones ?? ''
    };
  }

  // =====================================================
  // ACTUALIZAR SIGNALS
  // =====================================================

  private guardarPedidoEnSignal(pedido: Pedido): void {
    this.pedidosData.update(actuales => {
      const existe = actuales.some(actual => actual.id === pedido.id);

      if (existe) {
        return actuales.map(actual =>
          actual.id === pedido.id ? pedido : actual
        );
      }

      return [pedido, ...actuales];
    });
  }

  private guardarPedidoCocinaEnSignal(pedido: PedidoCocina): void {
    this.pedidosCocinaData.update(actuales => {
      const existe = actuales.some(actual => actual.id === pedido.id);

      if (existe) {
        return actuales.map(actual =>
          actual.id === pedido.id ? pedido : actual
        );
      }

      return [...actuales, pedido];
    });
  }

  // =====================================================
  // VALIDACIONES
  // =====================================================

private validarNuevoPedido(datos: NuevoPedido): void {
  if (!datos.productos.length) {
    throw new Error('Agrega al menos un producto al pedido.');
  }

  if (
    datos.metodoPago !== 'efectivo' &&
    datos.metodoPago !== 'terminal'
  ) {
    throw new Error('Selecciona un método de pago válido.');
  }

  let totalUnidades = 0;

  for (const producto of datos.productos) {
    if (
      !Number.isInteger(producto.productoId) ||
      producto.productoId <= 0 ||
      !Number.isInteger(producto.cantidad) ||
      producto.cantidad <= 0
    ) {
      throw new Error(
        'El pedido contiene productos o cantidades inválidas.'
      );
    }

    totalUnidades += producto.cantidad;
  }

  if (totalUnidades > 30) {
    throw new Error(
      'No puedes registrar más de 30 unidades por pedido.'
    );
  }

  if (datos.metodoPago === 'efectivo') {
    const recibido = datos.efectivoRecibido;

    if (
      recibido === null ||
      !Number.isFinite(recibido) ||
      recibido < 0 ||
      Math.abs(recibido * 100 - Math.round(recibido * 100)) > 0.000001
    ) {
      throw new Error(
        'Ingresa un importe válido de efectivo con máximo dos decimales.'
      );
    }
  }

  if (
    datos.metodoPago === 'terminal' &&
    datos.efectivoRecibido !== null
  ) {
    throw new Error(
      'No debes registrar efectivo en un pago con terminal.'
    );
  }
}

  // =====================================================
  // AUTORIZACIÓN Y PAGINACIÓN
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
  // LIMPIAR DATOS AL CERRAR SESIÓN
  // =====================================================

  limpiarPedidos(): void {
    this.pedidosData.set([]);
    this.pedidosCocinaData.set([]);
    this.pedidosListosData.set([]);
    this.entregasData.set([]);
  }
}
