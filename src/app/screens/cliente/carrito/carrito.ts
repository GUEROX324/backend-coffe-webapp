
import { CurrencyPipe } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { CarritoCliente } from '../../../services/carrito-cliente';
import { ProductoPersonalizable, RespuestaMenuPersonalizadoAPI, normalizarProductoMenu } from '../../../services/menu-personalizado';
import { environment } from '../../../environments/environment';

@Component({
  selector: 'app-carrito',
  standalone: true,
  imports: [CurrencyPipe, RouterLink],
  templateUrl: './carrito.html',
  styleUrl: './carrito.scss'
})
export class Carrito implements OnInit {

  // =====================================================
  // SERVICIOS
  // =====================================================

  readonly carrito = inject(CarritoCliente);
  private readonly http = inject(HttpClient);

  private readonly urlMenu = `${environment.url_api}/menu/`;

  // =====================================================
  // ESTADOS
  // =====================================================

  readonly cargando = signal(false);
  readonly error = signal('');
  readonly mensaje = signal('');
  readonly catalogoValidado = signal(false);

  // =====================================================
  // TOTALES
  // =====================================================

  readonly subtotal = computed(() => this.carrito.total());

  readonly configuracionesTotales = computed(() =>
    this.carrito.items().length
  );

  // =====================================================
  // INICIALIZACIÓN
  // =====================================================

  ngOnInit(): void {
    this.validarCarrito();
  }

  // =====================================================
  // COMPROBAR PRODUCTOS Y PERSONALIZACIONES
  // =====================================================

  validarCarrito(): void {

    if (this.cargando()) {
      return;
    }

    this.cargando.set(true);
    this.error.set('');
    this.mensaje.set('');
    this.catalogoValidado.set(false);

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
          this.error.set(
            'La respuesta del menú público no tiene un formato válido.'
          );
          return;
        }

        // ==========================================
        // CATEGORÍAS ACTIVAS
        // ==========================================

        const categoriasActivas = new Set(
          respuesta.categorias
            .filter(categoria => categoria.activo)
            .map(categoria => categoria.id)
        );

        // ==========================================
        // PRODUCTOS CON VARIANTES Y EXTRAS
        // ==========================================

        const productos: ProductoPersonalizable[] =
          respuesta.productos
            .filter(producto =>
              producto.disponible &&
              categoriasActivas.has(producto.categoria)
            )
            .map(normalizarProductoMenu);

        // ==========================================
        // IDENTIFICAR CONFIGURACIONES ANTERIORES
        // ==========================================

        const clavesAnteriores = new Set(
          this.carrito.items().map(item => item.clave)
        );

        // ==========================================
        // SINCRONIZAR CON EL CATÁLOGO
        // ==========================================

        this.carrito.sincronizarCatalogo(productos);

        // ==========================================
        // IDENTIFICAR CONFIGURACIONES RETIRADAS
        // ==========================================

        const clavesActuales = new Set(
          this.carrito.items().map(item => item.clave)
        );

        const retiradas = [...clavesAnteriores].filter(
          clave => !clavesActuales.has(clave)
        );

        if (retiradas.length > 0) {
          this.mensaje.set(
            `Se retiraron ${retiradas.length} configuraciones ` +
            'que ya no están disponibles.'
          );
        }

        this.catalogoValidado.set(true);
      },

      error: error => {
        this.catalogoValidado.set(false);
        this.error.set(this.obtenerMensajeError(error));
      }

    });
  }

  // =====================================================
  // AUMENTAR CANTIDAD
  // =====================================================

  aumentar(clave: string, cantidad: number): void {

    if (
      !this.catalogoValidado() ||
      !Number.isInteger(cantidad) ||
      cantidad < 1
    ) {
      return;
    }

    this.carrito.cambiarCantidad(clave, cantidad + 1);
    this.mensaje.set('');
  }

  // =====================================================
  // DISMINUIR CANTIDAD
  // =====================================================

  disminuir(clave: string, cantidad: number): void {

    if (
      !this.catalogoValidado() ||
      !Number.isInteger(cantidad) ||
      cantidad < 1
    ) {
      return;
    }

    this.carrito.cambiarCantidad(clave, cantidad - 1);
    this.mensaje.set('');
  }

  // =====================================================
  // ELIMINAR CONFIGURACIÓN
  // =====================================================

  eliminar(clave: string): void {

    this.carrito.eliminarProducto(clave);

    this.mensaje.set(
      'El producto seleccionado se retiró del carrito.'
    );
  }

  // =====================================================
  // VACIAR CARRITO
  // =====================================================

  vaciar(): void {

    if (this.carrito.carritoVacio()) {
      return;
    }

    const confirmar = window.confirm(
      '¿Deseas eliminar todos los productos del carrito?'
    );

    if (!confirmar) {
      return;
    }

    this.carrito.vaciarCarrito();

    this.mensaje.set('Carrito vaciado correctamente.');
  }

  // =====================================================
  // MENSAJES DE ERROR
  // =====================================================

  private obtenerMensajeError(error: unknown): string {

    if (error instanceof HttpErrorResponse) {

      if (error.status === 0) {
        return 'No se pudo conectar con el servidor Django.';
      }

      if (error.status === 401 || error.status === 403) {
        return 'El servidor rechazó la consulta del menú público.';
      }

      if (error.status === 404) {
        return 'No se encontró el endpoint del menú público.';
      }

      if (error.status >= 500) {
        return 'El servidor presentó un problema al validar el carrito.';
      }

    }

    return (
      'No pudimos comprobar la disponibilidad y los precios. ' +
      'Reintenta la conexión antes de continuar.'
    );
  }

}
