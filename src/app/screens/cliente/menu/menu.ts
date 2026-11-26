
import { CurrencyPipe } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import {
  Component,
  OnInit,
  computed,
  inject,
  signal
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';

import {
  Categoria,
  Producto
} from '../../../services/catalogo';

import {
  CarritoCliente
} from '../../../services/carrito-cliente';

import { environment } from '../../../environments/environment';

interface CategoriaMenuAPI {
  id: number;
  nombre: string;
  descripcion: string;
  activo: boolean;
}

interface ProductoMenuAPI {
  id: number;
  nombre: string;
  descripcion: string;
  precio: number | string;
  categoria: number;
  disponible: boolean;
  tiempo_preparacion: number;
  imagen: string | null;
}

interface RespuestaMenuAPI {
  categorias: CategoriaMenuAPI[];
  productos: ProductoMenuAPI[];
}

@Component({
  imports: [
    CurrencyPipe,
    FormsModule,
    RouterLink
  ],
  selector: 'app-menu',
  styleUrl: './menu.scss',
  templateUrl: './menu.html',
})
export class Menu implements OnInit {

  private readonly http = inject(HttpClient);

  readonly carrito = inject(CarritoCliente);

  private readonly urlMenu =
    `${environment.url_api}/menu/`;

  readonly categorias = signal<Categoria[]>([]);
  readonly productos = signal<Producto[]>([]);

  readonly busqueda = signal('');
  readonly categoriaSeleccionada = signal(0);

  readonly cargando = signal(false);
  readonly error = signal('');
  readonly menuCargado = signal(false);

  // ==========================================
  // SELECCIÓN DE PRODUCTO
  // ==========================================

  readonly productoSeleccionado =
    signal<Producto | null>(null);

  readonly cantidadSeleccionada = signal(1);

  readonly mensajeCarrito = signal('');

  // ==========================================
  // CATÁLOGO
  // ==========================================

  readonly categoriasVisibles = computed(() =>
    this.categorias().filter(categoria => categoria.activa)
  );

  readonly productosDisponibles = computed(() =>
    this.productos().filter(producto => {
      if (!producto.disponible) {
        return false;
      }

      return this.categoriasVisibles().some(
        categoria => categoria.id === producto.categoriaId
      );
    })
  );

  readonly productosFiltrados = computed(() => {
    const texto = this.busqueda()
      .trim()
      .toLocaleLowerCase('es-MX');

    const categoriaId = this.categoriaSeleccionada();

    return this.productosDisponibles().filter(producto => {
      const coincideTexto =
        producto.nombre.toLocaleLowerCase('es-MX')
          .includes(texto) ||
        producto.descripcion.toLocaleLowerCase('es-MX')
          .includes(texto);

      const coincideCategoria =
        categoriaId === 0 ||
        producto.categoriaId === categoriaId;

      return coincideTexto && coincideCategoria;
    });
  });

  readonly totalProductos = computed(() =>
    this.productosDisponibles().length
  );

  readonly totalSeleccionado = computed(() => {
    const producto = this.productoSeleccionado();

    return producto
      ? producto.precio * this.cantidadSeleccionada()
      : 0;
  });

  ngOnInit(): void {
    this.cargarMenu();
  }

  // ==========================================
  // CARGA PÚBLICA
  // ==========================================

  cargarMenu(): void {
    if (this.cargando()) {
      return;
    }

    this.error.set('');
    this.cargando.set(true);

    this.http.get<RespuestaMenuAPI>(
      this.urlMenu
    ).pipe(
      finalize(() => this.cargando.set(false))
    ).subscribe({

      next: respuesta => {
        const categorias = (
          Array.isArray(respuesta?.categorias)
            ? respuesta.categorias
            : []
        ).map(categoria => ({
          id: categoria.id,
          nombre: categoria.nombre,
          descripcion: categoria.descripcion ?? '',
          activa: categoria.activo
        }));

        const productos = (
          Array.isArray(respuesta?.productos)
            ? respuesta.productos
            : []
        ).map(producto => ({
          id: producto.id,
          nombre: producto.nombre,
          descripcion: producto.descripcion ?? '',
          precio: Number(producto.precio),
          categoriaId: producto.categoria,
          disponible: producto.disponible,
          tiempoPreparacion: producto.tiempo_preparacion,
          imagen: producto.imagen ?? null
        }));

        this.categorias.set(categorias);
        this.productos.set(productos);
        this.menuCargado.set(true);

        // Al cargar correctamente, actualizar los
        // precios de artículos guardados en el carrito.
        this.carrito.sincronizarCatalogo(
          productos.filter(producto =>
            producto.disponible &&
            categorias.some(categoria =>
              categoria.activa &&
              categoria.id === producto.categoriaId
            )
          )
        );

        if (
          this.categoriaSeleccionada() !== 0 &&
          !categorias.some(categoria =>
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
        this.error.set(
          this.obtenerMensajeError(error)
        );
      }
    });
  }

  // ==========================================
  // SELECCIONAR PRODUCTO
  // ==========================================

  verProducto(producto: Producto): void {
    this.productoSeleccionado.set(producto);
    this.cantidadSeleccionada.set(1);
    this.mensajeCarrito.set('');
  }

  cerrarProducto(): void {
    this.productoSeleccionado.set(null);
  }

  aumentarCantidad(): void {
    this.cantidadSeleccionada.update(
      cantidad => cantidad + 1
    );
  }

  disminuirCantidad(): void {
    this.cantidadSeleccionada.update(
      cantidad => Math.max(1, cantidad - 1)
    );
  }

  agregarAlCarrito(): void {
    const producto = this.productoSeleccionado();

    if (!producto) {
      return;
    }

    try {
      this.carrito.agregarProducto(
        producto,
        this.cantidadSeleccionada()
      );

      this.productoSeleccionado.set(null);
      this.mensajeCarrito.set(
        `"${producto.nombre}" agregado al carrito.`
      );
    } catch (error) {
      this.error.set(
        error instanceof Error
          ? error.message
          : 'No fue posible agregar el producto.'
      );
    }
  }

  // ==========================================
  // FILTROS Y PRESENTACIÓN
  // ==========================================

  seleccionarCategoria(id: number): void {
    this.categoriaSeleccionada.set(id);
  }

  limpiarFiltros(): void {
    this.busqueda.set('');
    this.categoriaSeleccionada.set(0);
  }

  obtenerCategoria(categoriaId: number): string {
    return this.categorias().find(
      categoria => categoria.id === categoriaId
    )?.nombre ?? 'Sin categoría';
  }

  obtenerIcono(producto: Producto): string {
    const nombreCategoria = this.obtenerCategoria(
      producto.categoriaId
    ).toLocaleLowerCase('es-MX');

    if (
      nombreCategoria.includes('café') ||
      nombreCategoria.includes('cafe') ||
      nombreCategoria.includes('caliente')
    ) {
      return 'bi bi-cup-hot-fill';
    }

    if (
      nombreCategoria.includes('fría') ||
      nombreCategoria.includes('fria') ||
      nombreCategoria.includes('bebida')
    ) {
      return 'bi bi-cup-straw';
    }

    if (
      nombreCategoria.includes('postre') ||
      nombreCategoria.includes('pan')
    ) {
      return 'bi bi-basket2-fill';
    }

    if (
      nombreCategoria.includes('comida') ||
      nombreCategoria.includes('desayuno')
    ) {
      return 'bi bi-egg-fried';
    }

    return 'bi bi-cup-hot';
  }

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
