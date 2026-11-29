import { CurrencyPipe } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { defer, finalize, map, switchMap } from 'rxjs';
import { Auth } from '../../../services/auth';
import { Catalogo, Producto } from '../../../services/catalogo';
import { MetodoPago, Pedido, Pedidos } from '../../../services/pedidos';
import { Caja } from '../../../services/caja';
import { DatosSelectorProductoPos, SelectorProductoPos } from '../../../modals/selector-producto-pos/selector-producto-pos';
import { environment } from "../../../environments/environment";
import { PersonalizacionSeleccionada, ProductoPersonalizable, RespuestaMenuPersonalizadoAPI, calcularPrecioPersonalizado, normalizarProductoMenu, crearClavePersonalizacion } from '../../../services/menu-personalizado';
import { imprimirTicketVenta } from '../../../services/ticket-venta';

interface ItemCarrito extends PersonalizacionSeleccionada {
  clave: string;
}

@Component({
  imports: [CurrencyPipe, FormsModule, MatDialogModule],
  selector: 'app-pos',
  styleUrl: './pos.scss',
  templateUrl: './pos.html',
})
export class Pos implements OnInit {
  readonly catalogo = inject(Catalogo);
  readonly auth = inject(Auth);
  readonly pedidosService = inject(Pedidos);
  readonly cajaService = inject(Caja);

  // =====================================================
  // BÚSQUEDA Y CATEGORÍAS
  // =====================================================

  readonly busqueda = signal('');
  readonly categoriaSeleccionada = signal(0);

  // =====================================================
  // CARRITO
  // =====================================================

  private readonly carritoData = signal<ItemCarrito[]>([]);
  readonly carrito = this.carritoData.asReadonly();

  // =====================================================
  // COBRO
  // =====================================================

  readonly modalCobroAbierto = signal(false);
  readonly metodoPago = signal<MetodoPago>('efectivo');
  readonly efectivoRecibido = signal('');
  readonly terminalConfirmada = signal(false);
  readonly procesando = signal(false);

  // =====================================================
  // CARGA Y MENSAJES
  // =====================================================

  readonly cargandoCatalogo = signal(false);
  readonly mensaje = signal('');
  readonly error = signal('');
  readonly errorCobro = signal('');
  readonly ultimoPedido = signal<Pedido | null>(null);

  // =====================================================
  // PRODUCTOS Y FILTROS
  // =====================================================

  readonly productosFiltrados = computed(() => {
    const texto = this.busqueda().trim().toLocaleLowerCase('es-MX');
    const categoria = this.categoriaSeleccionada();

    return this.catalogo.productosDisponibles().filter(producto => {
      const coincideTexto =
        producto.nombre.toLocaleLowerCase('es-MX').includes(texto) ||
        producto.descripcion.toLocaleLowerCase('es-MX').includes(texto);

      const coincideCategoria =
        categoria === 0 || producto.categoriaId === categoria;

      return coincideTexto && coincideCategoria;
    });
  });

  // =====================================================
  // DETALLE DEL CARRITO
  // =====================================================

  readonly detalleCarrito = computed(() =>
    this.carrito().map(item => {
      const producto = this.obtenerProductoPersonalizable(item.productoId);

      const productoCatalogo = this.catalogo.obtenerProducto(
        item.productoId
      );

      const variante = producto?.variantes.find(
        actual => actual.id === item.varianteId
      );

      const extras = item.extras.map(seleccion => {
        const extra = producto?.extras.find(
          actual => actual.id === seleccion.extraId
        );

        return {
          id: seleccion.extraId,
          nombre: extra?.nombre ?? `Extra #${seleccion.extraId}`,
          cantidad: seleccion.cantidad,
          precio: extra?.precio ?? 0
        };
      });

      let disponible = false;
      let precioBase = 0;
      let precioExtras = 0;
      let precio = 0;
      let subtotal = 0;
      let motivo = '';

      try {
        const disponibleCatalogo = this.catalogo.productosDisponibles()
          .some(actual => actual.id === item.productoId);

        if (!producto || !disponibleCatalogo) {
          throw new Error('El producto ya no está disponible.');
        }

        const calculo = calcularPrecioPersonalizado(
          producto,
          item.varianteId,
          item.extras,
          item.cantidad
        );

        const esBasico = item.varianteId === null &&
          item.extras.length === 0;

        if (esBasico && productoCatalogo?.precio !== calculo.precioBase) {
          throw new Error('El precio cambió. Actualiza el catálogo.');
        }

        precioBase = calculo.precioBase;
        precioExtras = calculo.precioExtras;
        precio = calculo.precioUnitario;
        subtotal = calculo.total;
        disponible = true;

      } catch (error) {
        motivo = error instanceof Error
          ? error.message
          : 'La configuración ya no está disponible.';
      }

      return {
        clave: item.clave,
        productoId: item.productoId,
        varianteId: item.varianteId,
        nombre: producto?.nombre ??
          productoCatalogo?.nombre ??
          'Producto no encontrado',
        nombreVariante: variante?.nombre ??
          (item.varianteId !== null ? 'Tamaño no disponible' : ''),
        extras,
        precioBase,
        precioExtras,
        precio,
        cantidad: item.cantidad,
        subtotal,
        disponible,
        motivo
      };
    })
  );

  // =====================================================
  // TOTALES DE LA VENTA
  // =====================================================

  readonly totalUnidades = computed(() =>
    this.carrito().reduce(
      (total, item) => total + item.cantidad,
      0
    )
  );

  readonly subtotal = computed(() => {
    const centavos = this.detalleCarrito()
      .filter(item => item.disponible)
      .reduce(
        (total, item) => total + Math.round(item.subtotal * 100),
        0
      );

    return centavos / 100;
  });

  readonly total = computed(() => this.subtotal());

  readonly hayProductosNoDisponibles = computed(() =>
    this.detalleCarrito().some(item => !item.disponible)
  );

  // =====================================================
  // CONTROL DE PERSONALIZACIONES
  // =====================================================

  readonly hayPersonalizaciones = computed(() =>
    this.carrito().some(item =>
      item.varianteId !== null ||
      item.extras.length > 0
    )
  );

  readonly carritoBloqueado = computed(() =>
    this.procesando() ||
    this.selectorAbierto() ||
    this.modalCobroAbierto()
  );

  // =====================================================
  // VALIDAR CONTINUACIÓN AL COBRO
  // =====================================================

  readonly puedeContinuar = computed(() =>
    this.totalUnidades() > 0 &&
    this.totalUnidades() <= 30 &&
    !this.hayProductosNoDisponibles() &&
    this.total() > 0 &&
    !this.cargandoCatalogo() &&
    !this.procesando() &&
    this.menuPersonalizadoListo() &&
    !this.selectorAbierto()
  );
  // =====================================================
  // VALIDACIÓN DEL PAGO
  // =====================================================

  readonly efectivoValido = computed(() => {
    const valor = this.efectivoRecibido().trim();

    return /^\d+(\.\d{1,2})?$/.test(valor) &&
      Number.isFinite(Number(valor));
  });

  readonly cambio = computed(() => {
    if (!this.efectivoValido()) {
      return 0;
    }

    const recibido = Math.round(Number(this.efectivoRecibido()) * 100);
    const total = Math.round(this.total() * 100);

    return Math.max(0, recibido - total) / 100;
  });

  readonly pagoValido = computed(() => {
    if (!this.puedeContinuar()) {
      return false;
    }

    if (this.metodoPago() === 'terminal') {
      return this.terminalConfirmada();
    }

    return this.efectivoValido() &&
      Math.round(Number(this.efectivoRecibido()) * 100) >=
      Math.round(this.total() * 100);
  });

  // =====================================================
  // CARGA INICIAL
  // =====================================================

  ngOnInit(): void {
    this.cargarCatalogo();

    this.cajaService.cargarTurnoActivo().subscribe({
      error: error => {
        this.error.set(
          this.obtenerMensajeError(
            error,
            'No fue posible consultar el turno de caja.'
          )
        );
      }
    });
  }

  cargarCatalogo(): void {
    if (this.cargandoCatalogo()) {
      return;
    }

    this.cargandoCatalogo.set(true);
    this.menuPersonalizadoListo.set(false);
    this.productosPersonalizados.set([]);
    this.error.set('');

    defer(() => this.catalogo.cargarCategorias()).pipe(

      switchMap(() =>
        this.catalogo.cargarProductos()
      ),

      switchMap(() =>
        this.http.get<RespuestaMenuPersonalizadoAPI>(
          `${environment.url_api}/menu/`
        )
      ),

      map(respuesta => {
        if (
          !respuesta ||
          !Array.isArray(respuesta.productos) ||
          !Array.isArray(respuesta.categorias)
        ) {
          throw new Error('El catálogo personalizado no tiene un formato válido.');
        }

        if (respuesta.productos.some(producto =>
          !Array.isArray(producto.variantes) ||
          !Array.isArray(producto.extras)
        )) {
          throw new Error('El catálogo no contiene la información de personalización.');
        }

        return respuesta.productos.map(normalizarProductoMenu);
      }),

      finalize(() => this.cargandoCatalogo.set(false))

    ).subscribe({

      next: productos => {
        this.productosPersonalizados.set(productos);
        this.menuPersonalizadoListo.set(true);
      },

      error: error => {
        this.menuPersonalizadoListo.set(false);

        this.error.set(
          this.obtenerMensajeError(
            error,
            'No fue posible cargar el catálogo personalizado.'
          )
        );
      }

    });
  }

  // =====================================================
  // CATEGORÍAS
  // =====================================================

  seleccionarCategoria(id: number): void {
    this.categoriaSeleccionada.set(id);
  }

  limpiarFiltros(): void {
    this.busqueda.set('');
    this.categoriaSeleccionada.set(0);
  }

  obtenerCategoria(categoriaId: number): string {
    return this.catalogo.obtenerCategoria(categoriaId)?.nombre ?? 'Sin categoría';
  }

  obtenerIcono(producto: Producto): string {
    const categoria = this.obtenerCategoria(producto.categoriaId).toLowerCase();

    if (categoria.includes('café') || categoria.includes('caliente')) {
      return 'bi bi-cup-hot-fill';
    }

    if (categoria.includes('fría') || categoria.includes('fria')) {
      return 'bi bi-cup-straw';
    }

    if (categoria.includes('pan') || categoria.includes('postre')) {
      return 'bi bi-basket2-fill';
    }

    if (categoria.includes('alimento')) {
      return 'bi bi-egg-fried';
    }

    return 'bi bi-cup-hot';
  }


  // =====================================================
  // PERSONALIZACIÓN DE PRODUCTOS
  // =====================================================

  obtenerProductoPersonalizable(id: number): ProductoPersonalizable | undefined {
    return this.productosPersonalizados().find(
      producto => producto.id === id
    );
  }

  tienePersonalizacion(id: number): boolean {
    const producto = this.obtenerProductoPersonalizable(id);

    return !!producto && (
      producto.variantes.length > 0 ||
      producto.extras.length > 0
    );
  }

  precioDesde(producto: Producto): number {
    const personalizado = this.obtenerProductoPersonalizable(producto.id);

    if (!personalizado || personalizado.variantes.length === 0) {
      return producto.precio;
    }

    return Math.min(
      ...personalizado.variantes.map(variante => variante.precio)
    );
  }

  abrirSelectorProducto(producto: Producto): void {
    if (
      this.carritoBloqueado() ||
      this.cargandoCatalogo()
    ) {
      return;
    }

    if (!this.menuPersonalizadoListo()) {
      this.mensaje.set(
        'El catálogo personalizado todavía no está disponible.'
      );
      return;
    }

    const disponible = this.catalogo.productosDisponibles().some(
      item => item.id === producto.id
    );

    const personalizado = this.obtenerProductoPersonalizable(
      producto.id
    );

    if (!disponible || !personalizado || !personalizado.disponible) {
      this.mensaje.set('Este producto no está disponible.');
      return;
    }

    const unidadesDisponibles = 30 - this.totalUnidades();

    if (unidadesDisponibles <= 0) {
      this.mensaje.set(
        'No puedes registrar más de 30 unidades por pedido.'
      );
      return;
    }

    // Los productos básicos se agregan directamente.

    if (!this.tienePersonalizacion(producto.id)) {
      if (producto.precio !== personalizado.precio) {
        this.mensaje.set(
          'El precio del producto cambió. Actualiza el catálogo.'
        );
        return;
      }

      this.agregarProducto(producto);
      return;
    }

    // Los productos personalizados abren el selector.

    this.selectorAbierto.set(true);
    this.mensaje.set('');

    const datos: DatosSelectorProductoPos = {
      producto: personalizado,
      maximo: unidadesDisponibles
    };

    const referencia = this.dialog.open<
      SelectorProductoPos,
      DatosSelectorProductoPos,
      PersonalizacionSeleccionada
    >(SelectorProductoPos, {
      width: '600px',
      maxWidth: 'calc(100vw - 24px)',
      maxHeight: '92dvh',
      ariaLabel: `Personalizar ${producto.nombre}`,
      data: datos
    });

    referencia.afterClosed().subscribe(seleccion => {
      this.selectorAbierto.set(false);

      if (!seleccion) {
        return;
      }

      this.agregarSeleccion(seleccion);
    });
  }

  // =====================================================
  // AGREGAR PRODUCTOS BÁSICOS
  // =====================================================

  agregarProducto(producto: Producto): void {
    this.agregarSeleccion({
      productoId: producto.id,
      varianteId: null,
      extras: [],
      cantidad: 1
    });
  }

  // =====================================================
  // AGREGAR CONFIGURACIÓN AL CARRITO
  // =====================================================

  private agregarSeleccion(
    seleccion: PersonalizacionSeleccionada
  ): void {
    if (
      this.carritoBloqueado() ||
      this.cargandoCatalogo() ||
      !this.menuPersonalizadoListo()
    ) {
      return;
    }

    try {
      if (
        !Number.isInteger(seleccion.cantidad) ||
        seleccion.cantidad < 1
      ) {
        throw new Error('La cantidad seleccionada no es válida.');
      }

      if (this.totalUnidades() + seleccion.cantidad > 30) {
        throw new Error(
          'No puedes registrar más de 30 unidades por pedido.'
        );
      }

      const producto = this.obtenerProductoPersonalizable(
        seleccion.productoId
      );

      const productoCatalogo = this.catalogo.obtenerProducto(
        seleccion.productoId
      );

      const disponible = this.catalogo.productosDisponibles().some(
        actual => actual.id === seleccion.productoId
      );

      if (!producto || !disponible) {
        throw new Error('Este producto ya no está disponible.');
      }

      const calculo = calcularPrecioPersonalizado(
        producto,
        seleccion.varianteId,
        seleccion.extras,
        seleccion.cantidad
      );

      const esBasico = seleccion.varianteId === null &&
        seleccion.extras.length === 0;

      if (esBasico && productoCatalogo?.precio !== calculo.precioBase) {
        throw new Error(
          'El precio del producto cambió. Actualiza el catálogo.'
        );
      }

      const extrasOrdenados = seleccion.extras
        .map(extra => ({ ...extra }))
        .sort((a, b) => a.extraId - b.extraId);

      const clave = crearClavePersonalizacion(
        seleccion.productoId,
        seleccion.varianteId,
        extrasOrdenados
      );

      this.carritoData.update(carrito => {
        const existente = carrito.find(
          item => item.clave === clave
        );

        // Agrupar únicamente configuraciones idénticas.

        if (existente) {
          return carrito.map(item =>
            item.clave === clave
              ? {
                ...item,
                cantidad: item.cantidad + seleccion.cantidad
              }
              : item
          );
        }

        // Crear una línea independiente para cada configuración.

        return [
          ...carrito,
          {
            clave,
            productoId: seleccion.productoId,
            varianteId: seleccion.varianteId,
            extras: extrasOrdenados,
            cantidad: seleccion.cantidad
          }
        ];
      });

      const variante = producto.variantes.find(
        item => item.id === seleccion.varianteId
      );

      const nombre = variante
        ? `${producto.nombre} - ${variante.nombre}`
        : producto.nombre;

      this.error.set('');
      this.mensaje.set(`${nombre} agregado a la venta.`);

    } catch (error) {
      this.error.set(
        this.obtenerMensajeError(
          error,
          'No fue posible agregar el producto a la venta.'
        )
      );
    }
  }

  // =====================================================
  // AUMENTAR CANTIDAD
  // =====================================================

  aumentarCantidad(clave: string): void {
    if (
      this.carritoBloqueado() ||
      this.totalUnidades() >= 30
    ) {
      return;
    }

    const item = this.carrito().find(
      actual => actual.clave === clave
    );

    if (!item) {
      return;
    }

    this.agregarSeleccion({
      productoId: item.productoId,
      varianteId: item.varianteId,
      extras: item.extras,
      cantidad: 1
    });
  }

  // =====================================================
  // DISMINUIR CANTIDAD
  // =====================================================

  disminuirCantidad(clave: string): void {
    if (this.carritoBloqueado()) {
      return;
    }

    this.carritoData.update(carrito =>
      carrito
        .map(item =>
          item.clave === clave
            ? { ...item, cantidad: item.cantidad - 1 }
            : item
        )
        .filter(item => item.cantidad > 0)
    );
  }

  // =====================================================
  // QUITAR CONFIGURACIÓN
  // =====================================================

  quitarProducto(clave: string): void {
    if (this.carritoBloqueado()) {
      return;
    }

    this.carritoData.update(carrito =>
      carrito.filter(item => item.clave !== clave)
    );
  }

  // =====================================================
  // VACIAR CARRITO
  // =====================================================

  vaciarCarrito(): void {
    if (this.carritoBloqueado()) {
      return;
    }

    this.carritoData.set([]);
    this.mensaje.set('Se vació la venta actual.');
  }
  // =====================================================
  // VENTANA DE COBRO
  // =====================================================

  continuarVenta(): void {
    if (!this.puedeContinuar()) {
      this.mensaje.set('Revisa los productos antes de continuar.');
      return;
    }

    const usuario = this.auth.usuario();
    const turno = this.cajaService.turnoActivo();

    if (!usuario) {
      this.error.set('Debes iniciar sesión para registrar una venta.');
      return;
    }

    if (!turno) {
      this.error.set('Debes abrir tu caja antes de registrar una venta.');
      return;
    }

    if (turno.colaboradorId !== usuario.id) {
      this.error.set('La caja activa pertenece a otro colaborador.');
      return;
    }

    this.error.set('');
    this.metodoPago.set('efectivo');
    this.efectivoRecibido.set('');
    this.terminalConfirmada.set(false);
    this.errorCobro.set('');
    this.modalCobroAbierto.set(true);
  }

  cambiarMetodoPago(metodo: MetodoPago): void {
    if (this.procesando()) {
      return;
    }

    this.metodoPago.set(metodo);
    this.errorCobro.set('');
    this.terminalConfirmada.set(false);
    this.efectivoRecibido.set('');
  }

  cerrarCobro(): void {
    if (this.procesando()) {
      return;
    }

    this.modalCobroAbierto.set(false);
    this.errorCobro.set('');
  }

  // =====================================================
  // CONFIRMAR COBRO Y REGISTRAR PEDIDO
  // =====================================================

  confirmarCobro(): void {
    if (this.procesando() || !this.modalCobroAbierto()) {
      return;
    }

    this.errorCobro.set('');

    const usuario = this.auth.usuario();
    const turno = this.cajaService.turnoActivo();

    // =====================================================
    // VALIDAR SESIÓN
    // =====================================================

    if (!usuario) {
      this.errorCobro.set(
        'Tu sesión no está disponible. Inicia sesión nuevamente.'
      );
      return;
    }

    // =====================================================
    // VALIDAR CAJA
    // =====================================================

    if (!turno) {
      this.errorCobro.set(
        'Debes abrir tu caja antes de registrar una venta.'
      );
      return;
    }

    if (turno.colaboradorId !== usuario.id) {
      this.errorCobro.set(
        'La caja activa pertenece a otro colaborador.'
      );
      return;
    }

    // =====================================================
    // VALIDAR CARRITO
    // =====================================================

    if (!this.puedeContinuar()) {
      this.errorCobro.set(
        'Revisa los productos y sus configuraciones antes de continuar.'
      );
      return;
    }

    if (this.totalUnidades() > 30) {
      this.errorCobro.set(
        'No puedes registrar más de 30 unidades por pedido.'
      );
      return;
    }

    // =====================================================
    // VALIDAR MÉTODO DE PAGO
    // =====================================================

    if (!this.pagoValido()) {
      this.errorCobro.set(
        'Verifica el método de pago y el importe recibido.'
      );
      return;
    }

    // =====================================================
    // PREPARAR PRODUCTOS Y PERSONALIZACIONES
    // =====================================================

    const productos = this.detalleCarrito().map(item => ({
      productoId: item.productoId,
      nombre: item.nombre,

      varianteId: item.varianteId,
      nombreVariante: item.nombreVariante,

      precioBase: item.precioBase,
      precioUnitario: item.precio,

      cantidad: item.cantidad,
      subtotal: item.subtotal,

      extras: item.extras.map(extra => ({
        extraId: extra.id,
        nombre: extra.nombre,
        precioUnitario: extra.precio,
        cantidad: extra.cantidad
      }))
    }));

    const totalEstimado = this.total();
    const metodo = this.metodoPago();

    const efectivo = metodo === 'efectivo'
      ? Number(this.efectivoRecibido())
      : null;

    this.procesando.set(true);

    // =====================================================
    // REGISTRAR PEDIDO EN DJANGO
    // =====================================================

    try {
      this.pedidosService.registrarPedido({
        cajeroId: usuario.id,
        cajeroNombre: usuario.nombre,
        productos,
        metodoPago: metodo,
        efectivoRecibido: efectivo
      }).pipe(
        finalize(() => this.procesando.set(false))
      ).subscribe({

        next: pedido => {

          // Utilizar exclusivamente los datos definitivos de Django.

          this.ultimoPedido.set(pedido);
          this.carritoData.set([]);
          this.modalCobroAbierto.set(false);

          this.efectivoRecibido.set('');
          this.terminalConfirmada.set(false);

          this.errorCobro.set('');
          this.error.set('');

          const totalDiferente =
            Math.round(totalEstimado * 100) !==
            Math.round(pedido.total * 100);

          if (totalDiferente) {
            this.mensaje.set(
              `Pedido #${pedido.id} registrado por ` +
              `${pedido.total.toFixed(2)} MXN.`
            );

            this.error.set(
              'El importe definitivo cambió respecto al estimado. ' +
              'Verifica el pago y realiza la conciliación correspondiente. ' +
              'No registres nuevamente el pedido.'
            );

            return;
          }

          if (pedido.metodoPago === 'efectivo') {
            this.mensaje.set(
              `Pedido #${pedido.id} registrado correctamente. ` +
              `Total: $${pedido.total.toFixed(2)} MXN. ` +
              `Cambio: $${pedido.cambio.toFixed(2)} MXN.`
            );
          } else {
            this.mensaje.set(
              `Pedido #${pedido.id} registrado correctamente. ` +
              `Total: $${pedido.total.toFixed(2)} MXN.`
            );
          }
        },

        error: error => {

          // Conservar el carrito cuando la solicitud falle.

          if (
            error instanceof HttpErrorResponse &&
            (error.status === 0 || error.status >= 500)
          ) {
            this.errorCobro.set(
              'No fue posible confirmar el resultado de la operación. ' +
              'Consulta el historial antes de reintentar para evitar ' +
              'registrar una venta duplicada.'
            );

            return;
          }

          this.errorCobro.set(
            this.obtenerMensajeError(
              error,
              'No fue posible registrar el pedido.'
            )
          );
        }

      });

    } catch (error) {
      this.procesando.set(false);

      this.errorCobro.set(
        this.obtenerMensajeError(
          error,
          'No fue posible registrar el pedido.'
        )
      );
    }
  }

  // =====================================================
  // IMPRIMIR TICKET
  // =====================================================

  imprimirTicket(pedido: Pedido): void {
    imprimirTicketVenta(pedido);
  }
  // =====================================================
  // MENSAJES DE ERROR
  // =====================================================

  private obtenerMensajeError(error: unknown, predeterminado: string): string {
    if (error instanceof HttpErrorResponse) {
      if (error.status === 0) {
        return 'No se pudo confirmar la operación con Django. Antes de reintentar, verifica si el pedido quedó registrado para evitar una venta duplicada.';
      }

      if (error.status === 401) {
        return 'Tu sesión ha expirado. Inicia sesión nuevamente.';
      }

      if (error.status === 403) {
        return 'No tienes permiso para registrar esta venta o la caja pertenece a otro colaborador.';
      }

      if (error.status === 409) {
        return typeof error.error?.message === 'string'
          ? error.error.message
          : 'No existe un turno de caja válido para registrar la venta.';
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

  private readonly http = inject(HttpClient);
  private readonly dialog = inject(MatDialog);

  private readonly productosPersonalizados = signal<ProductoPersonalizable[]>([]);

  readonly menuPersonalizadoListo = signal(false);
  readonly selectorAbierto = signal(false);


}
