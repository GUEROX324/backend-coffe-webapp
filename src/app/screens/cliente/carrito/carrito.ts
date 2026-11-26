
import { CurrencyPipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import {Component,OnInit,computed,inject,signal} from '@angular/core';
import { RouterLink } from '@angular/router';
import {CarritoCliente} from '../../../services/carrito-cliente';
import { Producto } from '../../../services/catalogo';
import { environment } from '../../../environments/environment';

interface ProductoAPI {
  id: number;
  nombre: string;
  descripcion: string;
  precio: string | number;
  categoria: number;
  disponible: boolean;
  tiempo_preparacion: number;
  imagen: string | null;
}

interface MenuAPI {
  categorias: {
    id: number;
    activo: boolean;
  }[];
  productos: ProductoAPI[];
}

@Component({
  selector: 'app-carrito',
  imports: [CurrencyPipe, RouterLink],
  templateUrl: './carrito.html',
  styleUrl: './carrito.scss'
})
export class Carrito implements OnInit {

  readonly carrito = inject(CarritoCliente);
  private readonly http = inject(HttpClient);

  readonly cargando = signal(false);
  readonly error = signal('');
  readonly mensaje = signal('');

  readonly subtotal = computed(() =>
    this.carrito.total()
  );

  ngOnInit(): void {
    this.validarCarrito();
  }

  // ==========================================
  // COMPROBAR PRODUCTOS ACTUALES
  // ==========================================

  validarCarrito(): void {
    if (this.cargando()) {
      return;
    }

    this.cargando.set(true);
    this.error.set('');

    this.http.get<MenuAPI>(
      `${environment.url_api}/menu/`
    ).subscribe({
      next: respuesta => {
        const categoriasActivas = new Set(
          respuesta.categorias
            .filter(categoria => categoria.activo)
            .map(categoria => categoria.id)
        );

        const productos: Producto[] =
          respuesta.productos
            .filter(producto =>
              producto.disponible &&
              categoriasActivas.has(producto.categoria)
            )
            .map(producto => ({
              id: producto.id,
              nombre: producto.nombre,
              descripcion: producto.descripcion ?? '',
              precio: Number(producto.precio),
              categoriaId: producto.categoria,
              disponible: producto.disponible,
              tiempoPreparacion: producto.tiempo_preparacion,
              imagen: producto.imagen
            }));

        const cantidadAnterior =
          this.carrito.cantidadTotal();

        this.carrito.sincronizarCatalogo(productos);

        if (
          cantidadAnterior !==
          this.carrito.cantidadTotal()
        ) {
          this.mensaje.set(
            'Se retiraron productos que ya no están disponibles.'
          );
        }

        this.cargando.set(false);
      },

      error: () => {
        this.cargando.set(false);
        this.error.set(
          'No pudimos comprobar la disponibilidad actual. ' +
          'Reintenta la conexión antes de continuar.'
        );
      }
    });
  }

  // ==========================================
  // CANTIDADES
  // ==========================================

  aumentar(
    productoId: number,
    cantidad: number
  ): void {
    this.carrito.cambiarCantidad(
      productoId,
      cantidad + 1
    );
  }

  disminuir(
    productoId: number,
    cantidad: number
  ): void {
    this.carrito.cambiarCantidad(
      productoId,
      cantidad - 1
    );
  }

  // ==========================================
  // ELIMINACIÓN
  // ==========================================

  eliminar(productoId: number): void {
    this.carrito.eliminarProducto(productoId);
    this.mensaje.set('Producto retirado del carrito.');
  }

  vaciar(): void {
    if (
      !window.confirm(
        '¿Deseas eliminar todos los productos del carrito?'
      )
    ) {
      return;
    }

    this.carrito.vaciarCarrito();
    this.mensaje.set('Carrito vaciado correctamente.');
  }
}
