
import { CurrencyPipe } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { Categoria, Producto } from '../../../services/catalogo';
import { CarritoCliente } from '../../../services/carrito-cliente';
import { PrecioPersonalizado, ProductoPersonalizable, RespuestaMenuPersonalizadoAPI, SeleccionExtra, calcularPrecioPersonalizado, normalizarProductoMenu } from '../../../services/menu-personalizado';
import { environment } from '../../../environments/environment';

@Component({
  selector: 'app-menu',
  standalone: true,
  imports: [CurrencyPipe, FormsModule, RouterLink],
  templateUrl: './menu.html',
  styleUrl: './menu.scss'
})
export class Menu implements OnInit {

  // =====================================================
  // SERVICIOS
  // =====================================================

  private readonly http = inject(HttpClient);
  readonly carrito = inject(CarritoCliente);

  private readonly urlMenu = `${environment.url_api}/menu/`;

  // =====================================================
  // CATÁLOGO
  // =====================================================

  readonly categorias = signal<Categoria[]>([]);
  readonly productos = signal<ProductoPersonalizable[]>([]);

  readonly busqueda = signal('');
  readonly categoriaSeleccionada = signal(0);

  readonly cargando = signal(false);
  readonly error = signal('');
  readonly menuCargado = signal(false);
  readonly mensajeCarrito = signal('');

  // =====================================================
  // SELECTOR DE PERSONALIZACIÓN
  // =====================================================

  readonly productoSeleccionado = signal<ProductoPersonalizable | null>(null);
  readonly varianteSeleccionada = signal<number | null>(null);

  readonly extrasSeleccionados = signal<Record<number, number>>({});
  readonly cantidadSeleccionada = signal(1);

  readonly errorSeleccion = signal('');

  readonly maximoProductos = 99;

  // =====================================================
  // CATEGORÍAS ACTIVAS
  // =====================================================

  readonly categoriasVisibles = computed(() =>
    this.categorias().filter(categoria => categoria.activa)
  );

  // =====================================================
  // PRODUCTOS DISPONIBLES
  // =====================================================

  readonly productosDisponibles = computed(() =>
    this.productos().filter(producto =>
      producto.disponible &&
      this.categoriasVisibles().some(
        categoria => categoria.id === producto.categoriaId
      )
    )
  );

  // =====================================================
  // FILTROS
  // =====================================================

  readonly productosFiltrados = computed(() => {

    const texto = this.busqueda()
      .trim()
      .toLocaleLowerCase('es-MX');

    const categoriaId = this.categoriaSeleccionada();

    return this.productosDisponibles().filter(producto => {

      const coincideTexto =
        producto.nombre.toLocaleLowerCase('es-MX').includes(texto) ||
        producto.descripcion.toLocaleLowerCase('es-MX').includes(texto);

      const coincideCategoria =
        categoriaId === 0 ||
        producto.categoriaId === categoriaId;

      return coincideTexto && coincideCategoria;
    });
  });

  readonly totalProductos = computed(() =>
    this.productosDisponibles().length
  );

  // =====================================================
  // EXTRAS PARA EL CÁLCULO
  // =====================================================

  readonly seleccionExtras = computed<SeleccionExtra[]>(() => {

    const producto = this.productoSeleccionado();

    if (!producto) {
      return [];
    }

    const cantidades = this.extrasSeleccionados();

    return producto.extras
      .filter(extra => (cantidades[extra.id] ?? 0) > 0)
      .map(extra => ({
        extraId: extra.id,
        cantidad: cantidades[extra.id]
      }));
  });

  // =====================================================
  // CÁLCULO DEL PRECIO PERSONALIZADO
  // =====================================================

  readonly resultadoPrecio = computed<{
    calculo: PrecioPersonalizado | null;
    error: string;
  }>(() => {

    const producto = this.productoSeleccionado();

    if (!producto) {
      return { calculo: null, error: '' };
    }

    try {
      return {
        calculo: calcularPrecioPersonalizado(
          producto,
          this.varianteSeleccionada(),
          this.seleccionExtras(),
          this.cantidadSeleccionada()
        ),
        error: ''
      };
    } catch (error) {
      return {
        calculo: null,
        error: error instanceof Error
          ? error.message
          : 'La configuración del producto no es válida.'
      };
    }
  });

  readonly precioUnitario = computed(() =>
    this.resultadoPrecio().calculo?.precioUnitario ?? 0
  );

  readonly totalSeleccionado = computed(() =>
    this.resultadoPrecio().calculo?.total ?? 0
  );

  readonly seleccionValida = computed(() =>
    this.resultadoPrecio().calculo !== null
  );

  // =====================================================
  // INICIALIZACIÓN
  // =====================================================

  ngOnInit(): void {
    this.cargarMenu();
  }

  // =====================================================
  // CARGAR MENÚ PÚBLICO
  // =====================================================

  cargarMenu(): void {

    if (this.cargando()) {
      return;
    }

    this.cargando.set(true);
    this.error.set('');

    this.http.get<RespuestaMenuPersonalizadoAPI>(
      this.urlMenu
    ).pipe(
      finalize(() => this.cargando.set(false))
    ).subscribe({

      next: respuesta => {

        if (
          !respuesta ||
          !Array.isArray(respuesta.categorias) ||
          !Array.isArray(respuesta.productos)
        ) {
          this.menuCargado.set(false);
          this.error.set('El menú recibido no tiene un formato válido.');
          return;
        }

        const categorias: Categoria[] = respuesta.categorias
          .map(categoria => ({
            id: categoria.id,
            nombre: categoria.nombre,
            descripcion: categoria.descripcion ?? '',
            activa: categoria.activo
          }));

        const productos: ProductoPersonalizable[] =
          respuesta.productos.map(normalizarProductoMenu);

        this.categorias.set(categorias);
        this.productos.set(productos);
        this.menuCargado.set(true);

        const disponibles = productos.filter(producto =>
          producto.disponible &&
          categorias.some(categoria =>
            categoria.activa &&
            categoria.id === producto.categoriaId
          )
        );

        this.carrito.sincronizarCatalogo(disponibles);

        if (
          this.categoriaSeleccionada() !== 0 &&
          !categorias.some(categoria =>
            categoria.activa &&
            categoria.id === this.categoriaSeleccionada()
          )
        ) {
          this.categoriaSeleccionada.set(0);
        }
      },

      error: error => {
        this.menuCargado.set(false);
        this.categorias.set([]);
        this.productos.set([]);
        this.error.set(this.obtenerMensajeError(error));
      }
    });
  }

  // =====================================================
  // ABRIR SELECTOR DE PRODUCTO
  // =====================================================

  verProducto(producto: ProductoPersonalizable): void {

    this.productoSeleccionado.set(producto);

    const primeraVariante = producto.variantes[0]?.id ?? null;

    this.varianteSeleccionada.set(primeraVariante);

    this.extrasSeleccionados.set({});
    this.cantidadSeleccionada.set(1);

    this.errorSeleccion.set('');
    this.mensajeCarrito.set('');
  }

  // =====================================================
  // CERRAR SELECTOR
  // =====================================================

  cerrarProducto(): void {
    this.productoSeleccionado.set(null);
    this.varianteSeleccionada.set(null);
    this.extrasSeleccionados.set({});
    this.cantidadSeleccionada.set(1);
    this.errorSeleccion.set('');
  }

  // =====================================================
  // CAMBIAR TAMAÑO
  // =====================================================

  seleccionarVariante(id: number): void {

    const producto = this.productoSeleccionado();

    if (!producto) {
      return;
    }

    const existe = producto.variantes.some(
      variante => variante.id === id && variante.activo
    );

    if (!existe) {
      this.errorSeleccion.set('El tamaño seleccionado no está disponible.');
      return;
    }

    this.varianteSeleccionada.set(id);
    this.errorSeleccion.set('');
  }

  // =====================================================
  // CANTIDAD DE UN EXTRA
  // =====================================================

  cantidadExtra(extraId: number): number {
    return this.extrasSeleccionados()[extraId] ?? 0;
  }

  // =====================================================
  // AUMENTAR / DISMINUIR EXTRA
  // =====================================================

  cambiarCantidadExtra(
    extraId: number,
    cambio: number
  ): void {

    const producto = this.productoSeleccionado();

    if (!producto) {
      return;
    }

    const extra = producto.extras.find(
      item => item.id === extraId && item.activo
    );

    if (!extra) {
      this.errorSeleccion.set('El complemento no está disponible.');
      return;
    }

    const anterior = this.cantidadExtra(extraId);

    const nuevaCantidad = Math.max(
      0,
      Math.min(extra.cantidad_maxima, anterior + cambio)
    );

    this.extrasSeleccionados.update(actuales => {

      const siguiente = { ...actuales };

      if (nuevaCantidad === 0) {
        delete siguiente[extraId];
      } else {
        siguiente[extraId] = nuevaCantidad;
      }

      return siguiente;
    });

    this.errorSeleccion.set('');
  }

  // =====================================================
  // CANTIDAD DE PRODUCTOS
  // =====================================================

  aumentarCantidad(): void {
    this.cantidadSeleccionada.update(
      cantidad => Math.min(this.maximoProductos, cantidad + 1)
    );
    this.errorSeleccion.set('');
  }

  disminuirCantidad(): void {
    this.cantidadSeleccionada.update(
      cantidad => Math.max(1, cantidad - 1)
    );
    this.errorSeleccion.set('');
  }

  // =====================================================
  // AGREGAR PRODUCTO PERSONALIZADO AL CARRITO
  // =====================================================

  agregarAlCarrito(): void {

    const producto = this.productoSeleccionado();

    if (!producto) {
      return;
    }

    this.errorSeleccion.set('');

    try {

      const calculo = calcularPrecioPersonalizado(
        producto,
        this.varianteSeleccionada(),
        this.seleccionExtras(),
        this.cantidadSeleccionada()
      );

      if (calculo.total < 0) {
        throw new Error('El importe de la selección es inválido.');
      }

      this.carrito.agregarProductoPersonalizado(
        producto,
        this.varianteSeleccionada(),
        this.seleccionExtras(),
        this.cantidadSeleccionada()
      );

      const nombre = producto.nombre;

      this.cerrarProducto();

      this.mensajeCarrito.set(
        `"${nombre}" agregado correctamente al carrito.`
      );

    } catch (error) {

      this.errorSeleccion.set(
        error instanceof Error
          ? error.message
          : 'No fue posible agregar la selección al carrito.'
      );
    }
  }

  // =====================================================
  // FILTROS
  // =====================================================

  seleccionarCategoria(id: number): void {
    this.categoriaSeleccionada.set(id);
  }

  limpiarFiltros(): void {
    this.busqueda.set('');
    this.categoriaSeleccionada.set(0);
  }

  // =====================================================
  // NOMBRE DE CATEGORÍA
  // =====================================================

  obtenerCategoria(categoriaId: number): string {
    return this.categorias().find(
      categoria => categoria.id === categoriaId
    )?.nombre ?? 'Sin categoría';
  }

  // =====================================================
  // PRECIO INICIAL EN LAS TARJETAS
  // =====================================================

  precioDesde(producto: ProductoPersonalizable): number {

    if (producto.variantes.length === 0) {
      return producto.precio;
    }

    return Math.min(
      ...producto.variantes.map(variante => variante.precio)
    );
  }

  // =====================================================
  // ICONOS DEL CATÁLOGO
  // =====================================================

  obtenerIcono(producto: Producto): string {

    const categoria = this.obtenerCategoria(
      producto.categoriaId
    ).toLocaleLowerCase('es-MX');

    if (
      categoria.includes('café') ||
      categoria.includes('cafe') ||
      categoria.includes('caliente')
    ) {
      return 'bi bi-cup-hot-fill';
    }

    if (
      categoria.includes('fría') ||
      categoria.includes('fria') ||
      categoria.includes('bebida')
    ) {
      return 'bi bi-cup-straw';
    }

    if (
      categoria.includes('postre') ||
      categoria.includes('pan')
    ) {
      return 'bi bi-basket2-fill';
    }

    if (
      categoria.includes('comida') ||
      categoria.includes('desayuno')
    ) {
      return 'bi bi-egg-fried';
    }

    return 'bi bi-cup-hot';
  }

  // =====================================================
  // ERRORES DE LA API
  // =====================================================

  private obtenerMensajeError(error: unknown): string {

    if (error instanceof HttpErrorResponse) {

      if (error.status === 0) {
        return 'No se pudo conectar con Django.';
      }

      if (error.status === 401 || error.status === 403) {
        return 'El servidor no permitió consultar el menú público.';
      }

      if (error.status === 404) {
        return 'No se encontró el servicio del menú público.';
      }

      if (error.status >= 500) {
        return 'Ocurrió un problema en el servidor.';
      }

      return 'No fue posible cargar el menú.';
    }

    return 'Ocurrió un error inesperado.';
  }
}
