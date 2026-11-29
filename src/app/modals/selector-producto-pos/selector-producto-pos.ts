import { CurrencyPipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { PersonalizacionSeleccionada, PrecioPersonalizado, ProductoPersonalizable, SeleccionExtra, calcularPrecioPersonalizado } from '../../services/menu-personalizado';

export interface DatosSelectorProductoPos {
  producto: ProductoPersonalizable;
  maximo: number;
}

@Component({
  imports: [CurrencyPipe, MatDialogModule],
  selector: 'app-selector-producto-pos',
  styleUrl: './selector-producto-pos.scss',
  templateUrl: './selector-producto-pos.html',
})
export class SelectorProductoPos {

  // =====================================================
  // DATOS DEL MODAL
  // =====================================================

  private readonly dialogRef = inject(MatDialogRef<SelectorProductoPos, PersonalizacionSeleccionada>);
  private readonly datos = inject<DatosSelectorProductoPos>(MAT_DIALOG_DATA);

  readonly producto = this.datos.producto;
  readonly maximoProductos = Math.min(30, this.datos.maximo);

  // =====================================================
  // PERSONALIZACIÓN
  // =====================================================

  readonly varianteSeleccionada = signal<number | null>(
    this.producto.variantes[0]?.id ?? null
  );

  readonly extrasSeleccionados = signal<Record<number, number>>({});
  readonly cantidadSeleccionada = signal(1);

  // =====================================================
  // EXTRAS SELECCIONADOS
  // =====================================================

  readonly seleccionExtras = computed<SeleccionExtra[]>(() => {
    const cantidades = this.extrasSeleccionados();

    return this.producto.extras
      .filter(extra => (cantidades[extra.id] ?? 0) > 0)
      .map(extra => ({
        extraId: extra.id,
        cantidad: cantidades[extra.id]
      }));
  });

  // =====================================================
  // CÁLCULO DEL PRECIO
  // =====================================================

  readonly resultadoPrecio = computed<{
    calculo: PrecioPersonalizado | null;
    error: string;
  }>(() => {
    try {
      if (this.cantidadSeleccionada() > this.maximoProductos) {
        throw new Error('Superaste el máximo de unidades permitido.');
      }

      return {
        calculo: calcularPrecioPersonalizado(
          this.producto,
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
          : 'La configuración seleccionada no es válida.'
      };
    }
  });

  readonly seleccionValida = computed(() =>
    this.resultadoPrecio().calculo !== null
  );

  // =====================================================
  // SELECCIONAR TAMAÑO
  // =====================================================

  seleccionarVariante(id: number): void {
    const disponible = this.producto.variantes.some(
      variante => variante.id === id && variante.activo
    );

    if (!disponible) {
      return;
    }

    this.varianteSeleccionada.set(id);
  }

  // =====================================================
  // CONTROL DE EXTRAS
  // =====================================================

  cantidadExtra(extraId: number): number {
    return this.extrasSeleccionados()[extraId] ?? 0;
  }

  cambiarCantidadExtra(extraId: number, cambio: number): void {
    const extra = this.producto.extras.find(
      item => item.id === extraId && item.activo
    );

    if (!extra) {
      return;
    }

    const cantidad = Math.max(
      0,
      Math.min(
        extra.cantidad_maxima,
        this.cantidadExtra(extraId) + cambio
      )
    );

    this.extrasSeleccionados.update(actuales => {
      const siguientes = { ...actuales };

      if (cantidad === 0) {
        delete siguientes[extraId];
      } else {
        siguientes[extraId] = cantidad;
      }

      return siguientes;
    });
  }

  // =====================================================
  // CANTIDAD DE PRODUCTOS
  // =====================================================

  aumentarCantidad(): void {
    this.cantidadSeleccionada.update(cantidad =>
      Math.min(this.maximoProductos, cantidad + 1)
    );
  }

  disminuirCantidad(): void {
    this.cantidadSeleccionada.update(cantidad =>
      Math.max(1, cantidad - 1)
    );
  }

  // =====================================================
  // CONFIRMAR PERSONALIZACIÓN
  // =====================================================

  confirmar(): void {
    if (!this.seleccionValida()) {
      return;
    }

    const seleccion: PersonalizacionSeleccionada = {
      productoId: this.producto.id,
      varianteId: this.varianteSeleccionada(),
      extras: this.seleccionExtras(),
      cantidad: this.cantidadSeleccionada()
    };

    this.dialogRef.close(seleccion);
  }

  cancelar(): void {
    this.dialogRef.close();
  }
}
