
import { CurrencyPipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { finalize } from 'rxjs';
import { Auth } from '../../../services/auth';
import { Catalogo, Producto } from '../../../services/catalogo';
import { MetodoPago, Pedido, Pedidos } from '../../../services/pedidos';
import { Caja } from '../../../services/caja';

interface ItemCarrito {
  productoId: number;
  cantidad: number;
}

@Component({
  imports: [CurrencyPipe, FormsModule],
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
      const producto = this.catalogo.obtenerProducto(item.productoId);

      const disponible = this.catalogo.productosDisponibles()
        .some(actual => actual.id === item.productoId);

      const precio = producto?.precio ?? 0;

      return {
        productoId: item.productoId,
        nombre: producto?.nombre ?? 'Producto no encontrado',
        precio,
        cantidad: item.cantidad,
        subtotal: Math.round(precio * item.cantidad * 100) / 100,
        disponible
      };
    })
  );

  readonly totalUnidades = computed(() =>
    this.detalleCarrito()
      .filter(item => item.disponible)
      .reduce((total, item) => total + item.cantidad, 0)
  );

  readonly subtotal = computed(() => {
    const centavos = this.detalleCarrito()
      .filter(item => item.disponible)
      .reduce((total, item) => total + Math.round(item.subtotal * 100), 0);

    return centavos / 100;
  });

  readonly total = computed(() => this.subtotal());

  readonly hayProductosNoDisponibles = computed(() =>
    this.detalleCarrito().some(item => !item.disponible)
  );

  readonly puedeContinuar = computed(() =>
    this.totalUnidades() > 0 &&
    this.totalUnidades() <= 30 &&
    !this.hayProductosNoDisponibles() &&
    this.total() > 0 &&
    !this.cargandoCatalogo() &&
    !this.procesando()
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
    this.error.set('');

    this.catalogo.cargarCategorias().subscribe({
      next: () => {
        this.catalogo.cargarProductos().pipe(
          finalize(() => this.cargandoCatalogo.set(false))
        ).subscribe({
          error: error => {
            this.error.set(this.obtenerMensajeError(
              error,
              'No fue posible cargar los productos.'
            ));
          }
        });
      },
      error: error => {
        this.cargandoCatalogo.set(false);
        this.error.set(this.obtenerMensajeError(
          error,
          'No fue posible cargar las categorías.'
        ));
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
  // AGREGAR PRODUCTOS AL CARRITO
  // =====================================================

  agregarProducto(producto: Producto): void {
    if (this.procesando()) {
      return;
    }

    const disponible = this.catalogo.productosDisponibles()
      .some(item => item.id === producto.id);

    if (!disponible) {
      this.mensaje.set('Este producto ya no está disponible.');
      return;
    }

    if (this.totalUnidades() >= 30) {
      this.mensaje.set('No puedes registrar más de 30 unidades por pedido.');
      return;
    }

    this.carritoData.update(carrito => {
      const existente = carrito.find(item => item.productoId === producto.id);

      if (existente) {
        return carrito.map(item =>
          item.productoId === producto.id
            ? { ...item, cantidad: item.cantidad + 1 }
            : item
        );
      }

      return [...carrito, { productoId: producto.id, cantidad: 1 }];
    });

    this.mensaje.set(`${producto.nombre} agregado a la venta.`);
  }

  aumentarCantidad(productoId: number): void {
    if (this.procesando() || this.totalUnidades() >= 30) {
      return;
    }

    const disponible = this.catalogo.productosDisponibles()
      .some(producto => producto.id === productoId);

    if (!disponible) {
      this.mensaje.set('Este producto ya no está disponible.');
      return;
    }

    this.carritoData.update(carrito =>
      carrito.map(item =>
        item.productoId === productoId
          ? { ...item, cantidad: item.cantidad + 1 }
          : item
      )
    );
  }

  disminuirCantidad(productoId: number): void {
    if (this.procesando()) {
      return;
    }

    this.carritoData.update(carrito =>
      carrito
        .map(item =>
          item.productoId === productoId
            ? { ...item, cantidad: item.cantidad - 1 }
            : item
        )
        .filter(item => item.cantidad > 0)
    );
  }

  quitarProducto(productoId: number): void {
    if (this.procesando()) {
      return;
    }

    this.carritoData.update(carrito =>
      carrito.filter(item => item.productoId !== productoId)
    );
  }

  vaciarCarrito(): void {
    if (this.procesando()) {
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
    if (this.procesando()) {
      return;
    }

    this.errorCobro.set('');

    const usuario = this.auth.usuario();
    const turno = this.cajaService.turnoActivo();

    if (!usuario) {
      this.errorCobro.set('Tu sesión no está disponible. Inicia sesión nuevamente.');
      return;
    }

    if (!turno) {
      this.errorCobro.set('Debes abrir tu caja antes de registrar una venta.');
      return;
    }

    if (turno.colaboradorId !== usuario.id) {
      this.errorCobro.set('La caja activa pertenece a otro colaborador.');
      return;
    }

    if (!this.pagoValido()) {
      this.errorCobro.set('Verifica el método de pago y el importe recibido.');
      return;
    }

    if (this.totalUnidades() > 30) {
      this.errorCobro.set('No puedes registrar más de 30 unidades por pedido.');
      return;
    }

    const productos = this.detalleCarrito().map(item => ({
      productoId: item.productoId,
      nombre: item.nombre,
      precioUnitario: item.precio,
      cantidad: item.cantidad,
      subtotal: item.subtotal
    }));

    this.procesando.set(true);

    try {
      this.pedidosService.registrarPedido({
        cajeroId: usuario.id,
        cajeroNombre: usuario.nombre,
        productos,
        metodoPago: this.metodoPago(),
        efectivoRecibido: this.metodoPago() === 'efectivo'
          ? Number(this.efectivoRecibido())
          : null
      }).pipe(
        finalize(() => this.procesando.set(false))
      ).subscribe({
        next: pedido => {
          // Django registra el pedido y su venta de caja.
          // No llamar nuevamente a cajaService.registrarPedido().

          this.ultimoPedido.set(pedido);
          this.carritoData.set([]);
          this.modalCobroAbierto.set(false);
          this.errorCobro.set('');

          this.mensaje.set(
            `Pedido #${pedido.id} registrado correctamente por ${pedido.total.toFixed(2)} MXN.`
          );
        },
        error: error => {
          this.errorCobro.set(this.obtenerMensajeError(
            error,
            'No fue posible registrar el pedido.'
          ));
        }
      });
    } catch (error) {
      this.procesando.set(false);
      this.errorCobro.set(this.obtenerMensajeError(
        error,
        'No fue posible registrar el pedido.'
      ));
    }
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
}
