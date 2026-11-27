
import { Injectable, computed, signal } from '@angular/core';
import { Producto } from './catalogo';
import { ProductoPersonalizable, SeleccionExtra, calcularPrecioPersonalizado, crearClavePersonalizacion } from './menu-personalizado';

// =====================================================
// EXTRAS DE UN ARTÍCULO DEL CARRITO
// =====================================================

export interface ExtraCarritoCliente {
  extraId: number;
  nombre: string;
  precio: number;
  cantidad: number;
}

// =====================================================
// ARTÍCULO DEL CARRITO
// =====================================================

export interface ItemCarritoCliente {
  clave: string;
  productoId: number;
  nombre: string;
  descripcion: string;
  imagen: string | null;
  varianteId: number | null;
  varianteNombre: string | null;
  extras: ExtraCarritoCliente[];
  precioUnitario: number;
  cantidad: number;
}

// =====================================================
// SERVICIO DEL CARRITO
// =====================================================

@Injectable({
  providedIn: 'root'
})
export class CarritoCliente {

  private readonly claveAlmacenamiento =
    'backend-coffee-carrito-cliente';

  private readonly itemsData = signal<ItemCarritoCliente[]>(
    this.recuperarCarrito()
  );

  readonly items = this.itemsData.asReadonly();

  // =====================================================
  // CANTIDAD TOTAL DE PRODUCTOS
  // =====================================================

  readonly cantidadTotal = computed(() =>
    this.items().reduce(
      (total, item) => total + item.cantidad,
      0
    )
  );

  // =====================================================
  // TOTAL DEL CARRITO
  // =====================================================

  readonly total = computed(() => {

    const centavos = this.items().reduce(
      (acumulado, item) =>
        acumulado +
        Math.round(item.precioUnitario * 100) * item.cantidad,
      0
    );

    return centavos / 100;
  });

  readonly carritoVacio = computed(() =>
    this.items().length === 0
  );

  // =====================================================
  // AGREGAR PRODUCTO BÁSICO
  // =====================================================
  // Conservamos este método para las pantallas
  // que todavía utilizan el carrito anterior.
  // =====================================================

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

    const precio = Number(producto.precio);

    this.validarPrecio(precio);

    const clave = crearClavePersonalizacion(
      producto.id,
      null,
      []
    );

    this.agregarItem({
      clave,
      productoId: producto.id,
      nombre: producto.nombre,
      descripcion: producto.descripcion,
      imagen: producto.imagen,
      varianteId: null,
      varianteNombre: null,
      extras: [],
      precioUnitario: precio,
      cantidad
    });
  }

  // =====================================================
  // AGREGAR PRODUCTO PERSONALIZADO
  // =====================================================

  agregarProductoPersonalizado(
    producto: ProductoPersonalizable,
    varianteId: number | null,
    extrasSeleccionados: SeleccionExtra[],
    cantidad: number = 1
  ): void {

    const calculo = calcularPrecioPersonalizado(
      producto,
      varianteId,
      extrasSeleccionados,
      cantidad
    );

    const extras: ExtraCarritoCliente[] =
      extrasSeleccionados
        .filter(seleccion => seleccion.cantidad > 0)
        .map(seleccion => {

          const extra = producto.extras.find(
            item => item.id === seleccion.extraId
          );

          if (!extra) {
            throw new Error(
              'Uno de los extras seleccionados no existe.'
            );
          }

          return {
            extraId: extra.id,
            nombre: extra.nombre,
            precio: extra.precio,
            cantidad: seleccion.cantidad
          };
        });

    const variante = varianteId === null
      ? null
      : producto.variantes.find(
        item => item.id === varianteId
      );

    const clave = crearClavePersonalizacion(
      producto.id,
      varianteId,
      extrasSeleccionados
    );

    this.agregarItem({
      clave,
      productoId: producto.id,
      nombre: producto.nombre,
      descripcion: producto.descripcion,
      imagen: producto.imagen,
      varianteId,
      varianteNombre: variante?.nombre ?? null,
      extras,
      precioUnitario: calculo.precioUnitario,
      cantidad
    });
  }

  // =====================================================
  // AGREGAR O AGRUPAR ARTÍCULOS
  // =====================================================

  private agregarItem(itemNuevo: ItemCarritoCliente): void {

    const actuales = this.items();

    const existente = actuales.find(
      item => item.clave === itemNuevo.clave
    );

    if (existente) {

      this.guardar(
        actuales.map(item =>
          item.clave === itemNuevo.clave
            ? {
              ...itemNuevo,
              cantidad: item.cantidad + itemNuevo.cantidad
            }
            : item
        )
      );

      return;
    }

    this.guardar([
      ...actuales,
      itemNuevo
    ]);
  }

  // =====================================================
  // CAMBIAR CANTIDAD DE UN ARTÍCULO
  // =====================================================
  // Acepta la clave nueva o el ID numérico antiguo.
  // =====================================================

  cambiarCantidad(
    identificador: string | number,
    cantidad: number
  ): void {

    if (!Number.isInteger(cantidad)) {
      return;
    }

    const clave = this.resolverClave(identificador);

    if (!clave) {
      return;
    }

    if (cantidad <= 0) {
      this.eliminarProducto(clave);
      return;
    }

    this.guardar(
      this.items().map(item =>
        item.clave === clave
          ? { ...item, cantidad }
          : item
      )
    );
  }

  // =====================================================
  // ELIMINAR UN ARTÍCULO
  // =====================================================

  eliminarProducto(identificador: string | number): void {

    const clave = this.resolverClave(identificador);

    if (!clave) {
      return;
    }

    this.guardar(
      this.items().filter(
        item => item.clave !== clave
      )
    );
  }

  // =====================================================
  // VACIAR CARRITO
  // =====================================================

  vaciarCarrito(): void {
    this.guardar([]);
  }

  // =====================================================
  // SINCRONIZAR PRECIOS Y DISPONIBILIDAD
  // =====================================================
  // Si un producto, tamaño o extra deja de estar
  // disponible, se retira esa configuración.
  // =====================================================

  sincronizarCatalogo(
    productos: Producto[]
  ): void {

    const porId = new Map(
      productos.map(producto => [
        producto.id,
        producto
      ])
    );

    const actualizados: ItemCarritoCliente[] = [];

    for (const item of this.items()) {

      const producto = porId.get(item.productoId);

      if (!producto || !producto.disponible) {
        continue;
      }

      // ========================================
      // PRODUCTO SIN PERSONALIZACIONES
      // ========================================

      if (!this.esProductoPersonalizable(producto)) {

        // No tenemos datos de variantes ni extras.
        // No podemos validar configuraciones
        // personalizadas con esta información.
        if (
          item.varianteId !== null ||
          item.extras.length > 0
        ) {
          continue;
        }

        const precio = Number(producto.precio);

        if (!this.precioValido(precio)) {
          continue;
        }

        actualizados.push({
          ...item,
          nombre: producto.nombre,
          descripcion: producto.descripcion,
          imagen: producto.imagen,
          precioUnitario: precio
        });

        continue;
      }

      // ========================================
      // PRODUCTO PERSONALIZABLE
      // ========================================

      const seleccionExtras: SeleccionExtra[] =
        item.extras.map(extra => ({
          extraId: extra.extraId,
          cantidad: extra.cantidad
        }));

      try {

        // Los artículos básicos anteriores
        // conservan su precio base mientras
        // habilitamos el selector del menú.
        if (
          item.varianteId === null &&
          item.extras.length === 0
        ) {

          const precio = Number(producto.precio);

          this.validarPrecio(precio);

          actualizados.push({
            ...item,
            nombre: producto.nombre,
            descripcion: producto.descripcion,
            imagen: producto.imagen,
            precioUnitario: precio
          });

          continue;
        }

        const calculo = calcularPrecioPersonalizado(
          producto,
          item.varianteId,
          seleccionExtras,
          item.cantidad
        );

        const variante = item.varianteId === null
          ? null
          : producto.variantes.find(
            variante => variante.id === item.varianteId
          );

        const extrasActualizados: ExtraCarritoCliente[] =
          seleccionExtras.map(seleccion => {

            const extra = producto.extras.find(
              extra => extra.id === seleccion.extraId
            )!;

            return {
              extraId: extra.id,
              nombre: extra.nombre,
              precio: extra.precio,
              cantidad: seleccion.cantidad
            };
          });

        actualizados.push({
          ...item,
          nombre: producto.nombre,
          descripcion: producto.descripcion,
          imagen: producto.imagen,
          varianteNombre: variante?.nombre ?? null,
          extras: extrasActualizados,
          precioUnitario: calculo.precioUnitario
        });

      } catch {
        // Configuración retirada del menú
        // o que incumple las reglas actuales.
      }
    }

    this.guardar(actualizados);
  }

  // =====================================================
  // RESOLVER IDENTIFICADOR
  // =====================================================
  // Clave: identifica una configuración exacta.
  // ID: compatible con el carrito antiguo.
  // =====================================================

  private resolverClave(
    identificador: string | number
  ): string | null {

    if (typeof identificador === 'string') {
      return this.items().some(
        item => item.clave === identificador
      ) ? identificador : null;
    }

    const coincidencias = this.items().filter(
      item => item.productoId === identificador
    );

    // Evitamos modificar accidentalmente varias
    // configuraciones de un mismo producto.
    return coincidencias.length === 1
      ? coincidencias[0].clave
      : null;
  }

  // =====================================================
  // IDENTIFICAR PRODUCTOS PERSONALIZABLES
  // =====================================================

  private esProductoPersonalizable(
    producto: Producto
  ): producto is ProductoPersonalizable {

    const candidato = producto as ProductoPersonalizable;

    return (
      Array.isArray(candidato.variantes) &&
      Array.isArray(candidato.extras)
    );
  }

  // =====================================================
  // VALIDAR PRECIOS
  // =====================================================

  private precioValido(precio: number): boolean {
    return (
      Number.isFinite(precio) &&
      precio >= 0 &&
      Math.abs(
        precio * 100 - Math.round(precio * 100)
      ) < 0.000001
    );
  }

  private validarPrecio(precio: number): void {

    if (!this.precioValido(precio)) {
      throw new Error(
        'El precio del producto no es válido.'
      );
    }
  }

  // =====================================================
  // GUARDAR EN MEMORIA Y SESSIONSTORAGE
  // =====================================================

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
      // Si el almacenamiento está restringido,
      // el carrito continúa funcionando en memoria.
    }
  }

  // =====================================================
  // RECUPERAR ARTÍCULOS GUARDADOS
  // =====================================================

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

      const recuperados: ItemCarritoCliente[] = [];

      for (const dato of datos) {

        if (
          typeof dato !== 'object' ||
          dato === null
        ) {
          continue;
        }

        const item = dato as Record<string, unknown>;

        const productoId = Number(item['productoId']);
        const cantidad = Number(item['cantidad']);
        const precioUnitario = Number(item['precioUnitario']);

        if (
          !Number.isInteger(productoId) ||
          productoId < 1 ||
          !Number.isInteger(cantidad) ||
          cantidad < 1 ||
          typeof item['nombre'] !== 'string' ||
          !this.precioValido(precioUnitario)
        ) {
          continue;
        }

        // ========================================
        // COMPATIBILIDAD CON CARRITO ANTERIOR
        // ========================================

        const varianteGuardada = Number(item['varianteId']);

        const varianteId =
          item['varianteId'] !== null &&
            item['varianteId'] !== undefined &&
            Number.isInteger(varianteGuardada) &&
            varianteGuardada > 0
            ? varianteGuardada
            : null;

        const extras: ExtraCarritoCliente[] = [];

        if (Array.isArray(item['extras'])) {

          for (const datoExtra of item['extras']) {

            if (
              typeof datoExtra !== 'object' ||
              datoExtra === null
            ) {
              continue;
            }

            const extra = datoExtra as Record<string, unknown>;
            const extraId = Number(extra['extraId']);
            const cantidadExtra = Number(extra['cantidad']);
            const precioExtra = Number(extra['precio']);

            if (
              !Number.isInteger(extraId) ||
              extraId < 1 ||
              !Number.isInteger(cantidadExtra) ||
              cantidadExtra < 1 ||
              !this.precioValido(precioExtra)
            ) {
              continue;
            }

            extras.push({
              extraId,
              nombre: typeof extra['nombre'] === 'string'
                ? extra['nombre']
                : '',
              precio: precioExtra,
              cantidad: cantidadExtra
            });
          }
        }

        const clave = crearClavePersonalizacion(
          productoId,
          varianteId,
          extras.map(extra => ({
            extraId: extra.extraId,
            cantidad: extra.cantidad
          }))
        );

        recuperados.push({
          clave,
          productoId,
          nombre: item['nombre'],
          descripcion: typeof item['descripcion'] === 'string'
            ? item['descripcion']
            : '',
          imagen: typeof item['imagen'] === 'string'
            ? item['imagen']
            : null,
          varianteId,
          varianteNombre:
            typeof item['varianteNombre'] === 'string'
              ? item['varianteNombre']
              : null,
          extras,
          precioUnitario,
          cantidad
        });
      }

      // Unificar duplicados por configuración.
      const unificados = new Map<string, ItemCarritoCliente>();

      for (const item of recuperados) {

        const anterior = unificados.get(item.clave);

        unificados.set(
          item.clave,
          anterior
            ? {
              ...item,
              cantidad: anterior.cantidad + item.cantidad
            }
            : item
        );
      }

      return [...unificados.values()];

    } catch {
      return [];
    }
  }
}
