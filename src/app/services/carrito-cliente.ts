
import { Injectable, computed, signal } from '@angular/core';
import { Producto } from './catalogo';

export interface ItemCarritoCliente {
  productoId: number;
  nombre: string;
  descripcion: string;
  imagen: string | null;
  precioUnitario: number;
  cantidad: number;
}

@Injectable({
  providedIn: 'root'
})
export class CarritoCliente {

  private readonly claveAlmacenamiento =
    'backend-coffee-carrito-cliente';

  private readonly itemsData =
    signal<ItemCarritoCliente[]>(this.recuperarCarrito());

  readonly items = this.itemsData.asReadonly();

  readonly cantidadTotal = computed(() =>
    this.items().reduce(
      (total, item) => total + item.cantidad,
      0
    )
  );

  readonly total = computed(() => {
    const centavos = this.items().reduce(
      (total, item) =>
        total +
        Math.round(item.precioUnitario * 100) * item.cantidad,
      0
    );

    return centavos / 100;
  });

  readonly carritoVacio = computed(() =>
    this.items().length === 0
  );

  // ==========================================
  // AGREGAR PRODUCTO
  // ==========================================

  agregarProducto(
    producto: Producto,
    cantidad: number = 1
  ): void {

    if (
      !Number.isInteger(cantidad) ||
      cantidad < 1 ||
      !producto.disponible
    ) {
      throw new Error(
        'Selecciona una cantidad válida de un producto disponible.'
      );
    }

    const actuales = this.items();
    const existente = actuales.find(
      item => item.productoId === producto.id
    );

    if (existente) {
      this.guardar([
        ...actuales.map(item =>
          item.productoId === producto.id
            ? {
                ...item,
                cantidad: item.cantidad + cantidad,
                precioUnitario: producto.precio,
                nombre: producto.nombre,
                imagen: producto.imagen
              }
            : item
        )
      ]);

      return;
    }

    this.guardar([
      ...actuales,
      {
        productoId: producto.id,
        nombre: producto.nombre,
        descripcion: producto.descripcion,
        imagen: producto.imagen,
        precioUnitario: producto.precio,
        cantidad
      }
    ]);
  }

  // ==========================================
  // CAMBIAR CANTIDAD
  // ==========================================

  cambiarCantidad(
    productoId: number,
    cantidad: number
  ): void {

    if (!Number.isInteger(cantidad)) {
      return;
    }

    if (cantidad <= 0) {
      this.eliminarProducto(productoId);
      return;
    }

    this.guardar(
      this.items().map(item =>
        item.productoId === productoId
          ? { ...item, cantidad }
          : item
      )
    );
  }

  // ==========================================
  // ELIMINAR PRODUCTO
  // ==========================================

  eliminarProducto(productoId: number): void {
    this.guardar(
      this.items().filter(
        item => item.productoId !== productoId
      )
    );
  }

  // ==========================================
  // VACIAR CARRITO
  // ==========================================

  vaciarCarrito(): void {
    this.guardar([]);
  }

  // ==========================================
  // ACTUALIZAR PRECIOS Y DISPONIBILIDAD
  // ==========================================

  sincronizarCatalogo(productos: Producto[]): void {
    const porId = new Map(
      productos.map(producto => [producto.id, producto])
    );

    const actualizados = this.items()
      .filter(item => {
        const producto = porId.get(item.productoId);
        return !!producto && producto.disponible;
      })
      .map(item => {
        const producto = porId.get(item.productoId)!;

        return {
          ...item,
          nombre: producto.nombre,
          descripcion: producto.descripcion,
          imagen: producto.imagen,
          precioUnitario: producto.precio
        };
      });

    this.guardar(actualizados);
  }

  // ==========================================
  // PERSISTENCIA LOCAL
  // ==========================================

  private guardar(items: ItemCarritoCliente[]): void {
    this.itemsData.set(items);

    if (typeof sessionStorage === 'undefined') {
      return;
    }

    try {
      sessionStorage.setItem(
        this.claveAlmacenamiento,
        JSON.stringify(items)
      );
    } catch {
      // La restricción de almacenamiento del navegador
      // no debe impedir utilizar el carrito en memoria.
    }
  }

  private recuperarCarrito(): ItemCarritoCliente[] {
    if (typeof sessionStorage === 'undefined') {
      return [];
    }

    try {
      const guardado = sessionStorage.getItem(
        this.claveAlmacenamiento
      );

      if (!guardado) {
        return [];
      }

      const datos: unknown = JSON.parse(guardado);

      if (!Array.isArray(datos)) {
        return [];
      }

      return datos.filter(
        (item): item is ItemCarritoCliente =>
          typeof item === 'object' &&
          item !== null &&
          Number.isInteger(item.productoId) &&
          item.productoId > 0 &&
          typeof item.nombre === 'string' &&
          Number.isFinite(item.precioUnitario) &&
          item.precioUnitario > 0 &&
          Number.isInteger(item.cantidad) &&
          item.cantidad > 0
      );

    } catch {
      return [];
    }
  }
}
