
import { Producto } from './catalogo';

// =====================================================
// VARIANTES DISPONIBLES EN EL MENÚ
// =====================================================

export interface VarianteMenu {
  id: number;
  nombre: string;
  precio: number;
  orden: number;
  activo: boolean;
}

// =====================================================
// EXTRAS DISPONIBLES EN EL MENÚ
// =====================================================

export interface ExtraMenu {
  id: number;
  nombre: string;
  descripcion: string;
  precio: number;
  obligatorio: boolean;
  cantidad_maxima: number;
  activo: boolean;
}

// =====================================================
// PRODUCTO PERSONALIZABLE
// =====================================================

export interface ProductoPersonalizable extends Producto {
  variantes: VarianteMenu[];
  extras: ExtraMenu[];
}

// =====================================================
// SELECCIÓN DEL CLIENTE
// =====================================================

export interface SeleccionExtra {
  extraId: number;
  cantidad: number;
}

export interface PersonalizacionSeleccionada {
  productoId: number;
  varianteId: number | null;
  extras: SeleccionExtra[];
  cantidad: number;
}

// =====================================================
// RESULTADO DEL CÁLCULO
// =====================================================

export interface PrecioPersonalizado {
  precioBase: number;
  precioExtras: number;
  precioUnitario: number;
  cantidad: number;
  total: number;
}

// =====================================================
// RESPUESTA DEL BACKEND
// =====================================================

export interface VarianteMenuAPI {
  id: number;
  nombre: string;
  precio: number | string;
  orden: number;
  activo: boolean;
}

export interface ExtraMenuAPI {
  id: number;
  nombre: string;
  descripcion: string;
  precio: number | string;
  obligatorio: boolean;
  cantidad_maxima: number;
  activo: boolean;
}

export interface ProductoPersonalizableAPI {
  id: number;
  nombre: string;
  descripcion: string;
  precio: number | string;
  categoria: number;
  disponible: boolean;
  tiempo_preparacion: number;
  imagen: string | null;
  variantes?: VarianteMenuAPI[];
  extras?: ExtraMenuAPI[];
}

export interface CategoriaMenuAPI {
  id: number;
  nombre: string;
  descripcion: string;
  activo: boolean;
}

export interface RespuestaMenuPersonalizadoAPI {
  categorias: CategoriaMenuAPI[];
  productos: ProductoPersonalizableAPI[];
}

// =====================================================
// CONVERTIR PRECIOS A CENTAVOS
// =====================================================

function convertirACentavos(precio: number): number {
  if (!Number.isFinite(precio) || precio < 0) {
    throw new Error('El precio del producto no es válido.');
  }

  const centavos = Math.round(precio * 100);

  if (Math.abs(precio * 100 - centavos) > 0.000001) {
    throw new Error('El precio debe tener como máximo dos decimales.');
  }

  return centavos;
}

// =====================================================
// NORMALIZAR PRODUCTOS RECIBIDOS DE DJANGO
// =====================================================

export function normalizarProductoMenu(
  producto: ProductoPersonalizableAPI
): ProductoPersonalizable {

  const variantes = Array.isArray(producto.variantes)
    ? producto.variantes
    : [];

  const extras = Array.isArray(producto.extras)
    ? producto.extras
    : [];

  return {
    id: producto.id,
    nombre: producto.nombre,
    descripcion: producto.descripcion ?? '',
    precio: Number(producto.precio),
    categoriaId: producto.categoria,
    disponible: producto.disponible,
    tiempoPreparacion: producto.tiempo_preparacion,
    imagen: producto.imagen ?? null,

    variantes: variantes
      .filter(variante => variante.activo)
      .map(variante => ({
        id: variante.id,
        nombre: variante.nombre,
        precio: Number(variante.precio),
        orden: variante.orden,
        activo: variante.activo
      }))
      .sort((a, b) =>
        a.orden - b.orden || a.id - b.id
      ),

    extras: extras
      .filter(extra => extra.activo)
      .map(extra => ({
        id: extra.id,
        nombre: extra.nombre,
        descripcion: extra.descripcion ?? '',
        precio: Number(extra.precio),
        obligatorio: extra.obligatorio,
        cantidad_maxima: extra.cantidad_maxima,
        activo: extra.activo
      }))
  };
}

// =====================================================
// CALCULAR PERSONALIZACIÓN
// =====================================================

export function calcularPrecioPersonalizado(
  producto: ProductoPersonalizable,
  varianteId: number | null,
  extrasSeleccionados: SeleccionExtra[],
  cantidad: number
): PrecioPersonalizado {

  if (!producto.disponible) {
    throw new Error('Este producto no está disponible.');
  }

  if (!Number.isInteger(cantidad) || cantidad < 1) {
    throw new Error('La cantidad seleccionada no es válida.');
  }

  // ==========================================
  // PRECIO SEGÚN VARIANTE
  // ==========================================

  let precioBase = producto.precio;

  if (producto.variantes.length > 0) {

    if (varianteId === null) {
      throw new Error('Debes seleccionar un tamaño.');
    }

    const variante = producto.variantes.find(
      item => item.id === varianteId && item.activo
    );

    if (!variante) {
      throw new Error('El tamaño seleccionado no está disponible.');
    }

    precioBase = variante.precio;

  } else if (varianteId !== null) {

    throw new Error('Este producto no tiene tamaños configurados.');
  }

  const precioBaseCentavos = convertirACentavos(precioBase);

  // ==========================================
  // VALIDAR EXTRAS
  // ==========================================

  let precioExtrasCentavos = 0;
  const extrasUsados = new Set<number>();

  for (const seleccion of extrasSeleccionados) {

    if (
      !Number.isInteger(seleccion.extraId) ||
      !Number.isInteger(seleccion.cantidad) ||
      seleccion.cantidad < 1
    ) {
      throw new Error('La cantidad de un extra no es válida.');
    }

    if (extrasUsados.has(seleccion.extraId)) {
      throw new Error('No se puede repetir un mismo extra.');
    }

    extrasUsados.add(seleccion.extraId);

    const extra = producto.extras.find(
      item => item.id === seleccion.extraId && item.activo
    );

    if (!extra) {
      throw new Error('El extra seleccionado no está disponible.');
    }

    if (seleccion.cantidad > extra.cantidad_maxima) {
      throw new Error(
        `El máximo permitido para ${extra.nombre} es ${extra.cantidad_maxima}.`
      );
    }

    precioExtrasCentavos +=
      convertirACentavos(extra.precio) * seleccion.cantidad;
  }

  // ==========================================
  // COMPROBAR EXTRAS OBLIGATORIOS
  // ==========================================

  for (const extra of producto.extras) {

    if (!extra.activo || !extra.obligatorio) {
      continue;
    }

    if (!extrasUsados.has(extra.id)) {
      throw new Error(
        `Debes seleccionar el extra obligatorio: ${extra.nombre}.`
      );
    }
  }

  // ==========================================
  // TOTALES
  // ==========================================

  const unitarioCentavos =
    precioBaseCentavos + precioExtrasCentavos;

  return {
    precioBase: precioBaseCentavos / 100,
    precioExtras: precioExtrasCentavos / 100,
    precioUnitario: unitarioCentavos / 100,
    cantidad,
    total: (unitarioCentavos * cantidad) / 100
  };
}

// =====================================================
// IDENTIFICADOR DE CONFIGURACIÓN
// =====================================================

export function crearClavePersonalizacion(
  productoId: number,
  varianteId: number | null,
  extras: SeleccionExtra[]
): string {

  const extrasOrdenados = [...extras]
    .filter(extra => extra.cantidad > 0)
    .sort((a, b) => a.extraId - b.extraId);

  const identificadorExtras = extrasOrdenados
    .map(extra => `${extra.extraId}:${extra.cantidad}`)
    .join(',');

  return [
    productoId,
    varianteId ?? 'base',
    identificadorExtras
  ].join('|');
}
