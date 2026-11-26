
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { EMPTY, Observable, expand, map, reduce, tap } from 'rxjs';
import { environment } from '../environments/environment';
import { Auth } from './auth';

export interface Categoria {
  id: number;
  nombre: string;
  descripcion: string;
  activa: boolean;
}

export type DatosCategoria = Omit<Categoria, 'id'>;

export interface Producto {
  id: number;
  nombre: string;
  descripcion: string;
  precio: number;
  categoriaId: number;
  disponible: boolean;
  tiempoPreparacion: number;
  imagen: string | null;
}

export type DatosProducto = Omit<Producto, 'id' | 'imagen'>;

interface CategoriaAPI {
  id: number;
  nombre: string;
  descripcion: string;
  activo: boolean;
}

interface RespuestaCategoria {
  message: string;
  categoria: CategoriaAPI;
}

interface ProductoAPI {
  id: number;
  nombre: string;
  descripcion: string;
  precio: number | string;
  categoria: number;
  categoria_nombre: string;
  disponible: boolean;
  tiempo_preparacion: number;
  imagen: string | null;
}

interface RespuestaProducto {
  message: string;
  producto: ProductoAPI;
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
export class Catalogo {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(Auth);
  private readonly urlApi = environment.url_api;

  private readonly categoriasData = signal<Categoria[]>([]);
  private readonly productosData = signal<Producto[]>([]);

  readonly categorias = this.categoriasData.asReadonly();
  readonly productos = this.productosData.asReadonly();

  readonly categoriasActivas = computed(() =>
    this.categorias().filter(categoria => categoria.activa)
  );

  readonly productosDisponibles = computed(() =>
    this.productos().filter(producto =>
      producto.disponible &&
      this.categoriasActivas().some(
        categoria => categoria.id === producto.categoriaId
      )
    )
  );

  // ==========================================
  // CATEGORÍAS
  // ==========================================

  cargarCategorias(): Observable<Categoria[]> {
    return this.obtenerTodasLasPaginas<CategoriaAPI>(
      `${this.urlApi}/categorias/`
    ).pipe(
      map(categorias =>
        categorias.map(categoria =>
          this.convertirCategoria(categoria)
        )
      ),
      tap(categorias => this.categoriasData.set(categorias))
    );
  }

  obtenerCategoria(id: number): Categoria | undefined {
    return this.categorias().find(categoria =>
      categoria.id === id
    );
  }

  crearCategoria(datos: DatosCategoria): Observable<Categoria> {
    const nombre = datos.nombre.trim();

    if (!nombre) {
      throw new Error(
        'El nombre de la categoría es obligatorio.'
      );
    }

    return this.http.post<RespuestaCategoria>(
      `${this.urlApi}/categorias/`,
      {
        nombre,
        descripcion: datos.descripcion.trim(),
        activo: datos.activa
      },
      { headers: this.obtenerHeaders() }
    ).pipe(
      map(respuesta =>
        this.convertirCategoria(respuesta.categoria)
      ),
      tap(categoria =>
        this.categoriasData.update(actuales =>
          [...actuales, categoria]
        )
      )
    );
  }

  actualizarCategoria(
    id: number,
    datos: DatosCategoria
  ): Observable<Categoria> {
    const nombre = datos.nombre.trim();

    if (!nombre) {
      throw new Error(
        'El nombre de la categoría es obligatorio.'
      );
    }

    return this.http.patch<RespuestaCategoria | CategoriaAPI>(
      `${this.urlApi}/categorias/${id}/`,
      {
        nombre,
        descripcion: datos.descripcion.trim(),
        activo: datos.activa
      },
      { headers: this.obtenerHeaders() }
    ).pipe(
      map(respuesta =>
        this.convertirCategoria(
          'categoria' in respuesta
            ? respuesta.categoria
            : respuesta
        )
      ),
      tap(categoria =>
        this.categoriasData.update(actuales =>
          actuales.map(actual =>
            actual.id === categoria.id ? categoria : actual
          )
        )
      )
    );
  }

  // ==========================================
  // ELIMINAR CATEGORÍA
  // ==========================================

  eliminarCategoria(id: number): Observable<void> {
    return this.http.delete<void>(
      `${this.urlApi}/categorias/${id}/`,
      { headers: this.obtenerHeaders() }
    ).pipe(
      tap(() => {
        this.categoriasData.update(actuales =>
          actuales.filter(categoria => categoria.id !== id)
        );
      })
    );
  }

  existeNombreCategoria(
    nombre: string,
    excluirId: number | null = null
  ): boolean {
    const normalizado = nombre.trim()
      .toLocaleLowerCase('es-MX');

    return this.categorias().some(categoria =>
      categoria.id !== excluirId &&
      categoria.nombre.trim()
        .toLocaleLowerCase('es-MX') === normalizado
    );
  }

  contarProductosCategoria(categoriaId: number): number {
    return this.productos().filter(
      producto => producto.categoriaId === categoriaId
    ).length;
  }

  // ==========================================
  // PRODUCTOS
  // ==========================================

  cargarProductos(): Observable<Producto[]> {
    return this.obtenerTodasLasPaginas<ProductoAPI>(
      `${this.urlApi}/productos/`
    ).pipe(
      map(productos =>
        productos.map(producto =>
          this.convertirProducto(producto)
        )
      ),
      tap(productos => this.productosData.set(productos))
    );
  }

  obtenerProducto(id: number): Producto | undefined {
    return this.productos().find(producto =>
      producto.id === id
    );
  }

  obtenerProductosPorCategoria(categoriaId: number): Producto[] {
    return this.productosDisponibles().filter(
      producto => producto.categoriaId === categoriaId
    );
  }

  crearProducto(
    datos: DatosProducto,
    imagen: File | null = null
  ): Observable<Producto> {
    this.validarProducto(datos);

    const contenido = this.prepararDatosProducto(
      datos,
      imagen
    );

    return this.http.post<RespuestaProducto>(
      `${this.urlApi}/productos/`,
      contenido,
      { headers: this.obtenerHeaders() }
    ).pipe(
      map(respuesta =>
        this.convertirProducto(respuesta.producto)
      ),
      tap(producto =>
        this.productosData.update(actuales =>
          [...actuales, producto]
        )
      )
    );
  }

  actualizarProducto(
    id: number,
    datos: DatosProducto,
    imagen: File | null = null
  ): Observable<Producto> {
    this.validarProducto(datos);

    const contenido = this.prepararDatosProducto(
      datos,
      imagen
    );

    return this.http.patch<RespuestaProducto>(
      `${this.urlApi}/productos/${id}/`,
      contenido,
      { headers: this.obtenerHeaders() }
    ).pipe(
      map(respuesta =>
        this.convertirProducto(respuesta.producto)
      ),
      tap(producto =>
        this.productosData.update(actuales =>
          actuales.map(actual =>
            actual.id === producto.id ? producto : actual
          )
        )
      )
    );
  }

  // ==========================================
  // ELIMINAR PRODUCTO
  // ==========================================

  eliminarProducto(id: number): Observable<void> {
    return this.http.delete<void>(
      `${this.urlApi}/productos/${id}/`,
      { headers: this.obtenerHeaders() }
    ).pipe(
      tap(() => {
        this.productosData.update(actuales =>
          actuales.filter(producto => producto.id !== id)
        );
      })
    );
  }

  // ==========================================
  // PREPARAR DATOS DE PRODUCTO
  // ==========================================

  private prepararDatosProducto(
    datos: DatosProducto,
    imagen: File | null
  ): FormData | object {
    const contenido = {
      nombre: datos.nombre.trim(),
      descripcion: datos.descripcion.trim(),
      precio: datos.precio,
      categoria: datos.categoriaId,
      disponible: datos.disponible,
      tiempo_preparacion: datos.tiempoPreparacion
    };

    if (!imagen) {
      return contenido;
    }

    const formulario = new FormData();

    formulario.append('nombre', contenido.nombre);
    formulario.append('descripcion', contenido.descripcion);
    formulario.append('precio', String(contenido.precio));
    formulario.append('categoria', String(contenido.categoria));
    formulario.append('disponible', String(contenido.disponible));
    formulario.append(
      'tiempo_preparacion',
      String(contenido.tiempo_preparacion)
    );
    formulario.append('imagen', imagen, imagen.name);

    return formulario;
  }

  // ==========================================
  // FUNCIONES INTERNAS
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

  private obtenerTodasLasPaginas<T>(
    url: string
  ): Observable<T[]> {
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
      reduce(
        (acumulados, pagina) => [...acumulados, ...pagina],
        [] as T[]
      )
    );
  }

  private convertirCategoria(categoria: CategoriaAPI): Categoria {
    return {
      id: categoria.id,
      nombre: categoria.nombre,
      descripcion: categoria.descripcion ?? '',
      activa: categoria.activo
    };
  }

  private convertirProducto(producto: ProductoAPI): Producto {
    return {
      id: producto.id,
      nombre: producto.nombre,
      descripcion: producto.descripcion ?? '',
      precio: Number(producto.precio),
      categoriaId: producto.categoria,
      disponible: producto.disponible,
      tiempoPreparacion: producto.tiempo_preparacion,
      imagen: producto.imagen ?? null
    };
  }

  private validarProducto(datos: DatosProducto): void {
    if (!datos.nombre.trim()) {
      throw new Error(
        'El nombre del producto es obligatorio.'
      );
    }

    if (
      !Number.isFinite(datos.precio) ||
      datos.precio <= 0
    ) {
      throw new Error(
        'El precio debe ser mayor que cero.'
      );
    }

    if (
      !Number.isInteger(datos.categoriaId) ||
      datos.categoriaId <= 0
    ) {
      throw new Error(
        'Selecciona una categoría válida.'
      );
    }

    if (
      !Number.isInteger(datos.tiempoPreparacion) ||
      datos.tiempoPreparacion < 1 ||
      datos.tiempoPreparacion > 32767
    ) {
      throw new Error(
        'El tiempo de preparación debe ser un número entero válido.'
      );
    }
  }
}
