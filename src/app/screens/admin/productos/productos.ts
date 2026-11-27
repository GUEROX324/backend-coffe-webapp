
import { CurrencyPipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {Component,OnDestroy,OnInit,computed,inject,signal,effect} from '@angular/core';
import {FormBuilder,FormsModule,ReactiveFormsModule,Validators} from '@angular/forms';
import { finalize } from 'rxjs';
import {Catalogo,DatosProducto,Producto} from '../../../services/catalogo';
import { VariantesProducto } from './variantes-producto/variantes-producto';
import { ConfiguracionProducto } from './configuracion-producto/configuracion-producto';

@Component({
  imports: [CurrencyPipe,FormsModule,ReactiveFormsModule,VariantesProducto,ConfiguracionProducto],
  selector: 'app-productos',
  styleUrl: './productos.scss',
  templateUrl: './productos.html',
})
export class Productos implements OnInit, OnDestroy {
  readonly catalogo = inject(Catalogo);
  private readonly fb = inject(FormBuilder);
  readonly seccionProducto = signal<'general' | 'variantes' | 'recetas'>('general');
  // ==========================================
  // FILTROS
  // ==========================================

  readonly busqueda = signal('');
  readonly categoriaSeleccionada = signal(0);
  readonly disponibilidadSeleccionada = signal('todos');

  // ==========================================
  // FORMULARIO Y ESTADOS
  // ==========================================

  readonly formularioAbierto = signal(false);
  readonly productoEditando = signal<number | null>(null);

  readonly mensaje = signal('');
  readonly error = signal('');
  readonly guardando = signal(false);
  readonly cargandoProductos = signal(false);
  readonly cargandoCategorias = signal(false);

  readonly imagenSeleccionada = signal<File | null>(null);
  readonly vistaPreviaImagen = signal<string | null>(null);
  readonly errorImagen = signal('');

  private urlTemporalImagen: string | null = null;

  // ==========================================
  // ELIMINACIÓN
  // ==========================================

  readonly productoPorEliminar = signal<Producto | null>(null);
  readonly eliminando = signal(false);

  readonly operacionEnCurso = computed(() =>
    this.guardando() ||
    this.eliminando() ||
    this.cargandoProductos()
  );

  readonly formulario = this.fb.nonNullable.group({
    nombre: ['', [
      Validators.required,
      Validators.maxLength(100)
    ]],
    descripcion: ['', [
      Validators.required,
      Validators.maxLength(500)
    ]],
    precio: [0, [
      Validators.required,
      Validators.min(0.01)
    ]],
    categoriaId: [0, [
      Validators.required,
      Validators.min(1)
    ]],
    tiempoPreparacion: [1, [
      Validators.required,
      Validators.min(1),
      Validators.pattern(/^\d+$/)
    ]],
    disponible: [true]
  });

  // ==========================================
  // PRODUCTOS FILTRADOS
  // ==========================================

  readonly productosFiltrados = computed(() => {
    const texto = this.busqueda().trim().toLowerCase();
    const categoria = this.categoriaSeleccionada();
    const disponibilidad = this.disponibilidadSeleccionada();

    return this.catalogo.productos().filter(producto => {
      const coincideBusqueda =
        (producto.nombre ?? '')
          .toLowerCase().includes(texto) ||
        (producto.descripcion ?? '')
          .toLowerCase().includes(texto);

      const coincideCategoria =
        categoria === 0 ||
        producto.categoriaId === categoria;

      const coincideDisponibilidad =
        disponibilidad === 'todos' ||
        (
          disponibilidad === 'disponibles' &&
          producto.disponible
        ) ||
        (
          disponibilidad === 'no-disponibles' &&
          !producto.disponible
        );

      return (
        coincideBusqueda &&
        coincideCategoria &&
        coincideDisponibilidad
      );
    });
  });

  // ==========================================
  // INDICADORES
  // ==========================================

  readonly totalProductos = computed(() =>
    this.catalogo.productos().length
  );

  readonly totalDisponibles = computed(() =>
    this.catalogo.productos()
      .filter(producto => producto.disponible).length
  );

  readonly totalNoDisponibles = computed(() =>
    this.catalogo.productos()
      .filter(producto => !producto.disponible).length
  );

  readonly tituloFormulario = computed(() =>
    this.productoEditando() === null
      ? 'Registrar producto'
      : 'Editar producto'
  );

  // ==========================================
  // CARGAR DATOS
  // ==========================================

  ngOnInit(): void {
    this.cargarCategorias();
    this.cargarProductos();
  }

  ngOnDestroy(): void {
    this.liberarImagenTemporal();
  }

  cargarCategorias(): void {
    if (this.cargandoCategorias()) {
      return;
    }

    this.cargandoCategorias.set(true);

    this.catalogo.cargarCategorias().pipe(
      finalize(() => this.cargandoCategorias.set(false))
    ).subscribe({
      error: error => {
        this.error.set(
          this.obtenerMensajeError(
            error,
            'No fue posible cargar las categorías.'
          )
        );
      }
    });
  }

  cargarProductos(): void {
    if (this.cargandoProductos()) {
      return;
    }

    this.cargandoProductos.set(true);

    this.catalogo.cargarProductos().pipe(
      finalize(() => this.cargandoProductos.set(false))
    ).subscribe({
      error: error => {
        this.error.set(
          this.obtenerMensajeError(
            error,
            'No fue posible cargar los productos.'
          )
        );
      }
    });
  }

  // ==========================================
  // CONSULTAS Y FILTROS
  // ==========================================

  obtenerCategoria(categoriaId: number): string {
    return this.catalogo.obtenerCategoria(categoriaId)?.nombre ??
      'Sin categoría';
  }

  limpiarFiltros(): void {
    this.busqueda.set('');
    this.categoriaSeleccionada.set(0);
    this.disponibilidadSeleccionada.set('todos');
  }

  // ==========================================
  // FORMULARIO
  // ==========================================

  nuevoProducto(): void {
    this.seccionProducto.set('general');
    if (
      this.operacionEnCurso() ||
      this.cargandoCategorias()
    ) {
      return;
    }

    this.productoEditando.set(null);
    this.mensaje.set('');
    this.error.set('');

    this.limpiarImagenFormulario();

    this.formulario.reset({
      nombre: '',
      descripcion: '',
      precio: 0,
      categoriaId: 0,
      tiempoPreparacion: 1,
      disponible: true
    });

    this.formularioAbierto.set(true);
  }

  editarProducto(producto: Producto): void {
    this.seccionProducto.set('general');
    if (this.operacionEnCurso()) {
      return;
    }

    this.productoEditando.set(producto.id);
    this.mensaje.set('');
    this.error.set('');

    this.limpiarImagenFormulario();

    this.formulario.reset({
      nombre: producto.nombre,
      descripcion: producto.descripcion,
      precio: producto.precio,
      categoriaId: producto.categoriaId,
      tiempoPreparacion: producto.tiempoPreparacion,
      disponible: producto.disponible
    });

    this.vistaPreviaImagen.set(producto.imagen);
    this.formularioAbierto.set(true);
  }

  cerrarFormulario(): void {
    if (this.guardando()) {
      return;
    }

    this.cerrarFormularioInterno();
    this.error.set('');
  }

  private cerrarFormularioInterno(): void {
    this.formularioAbierto.set(false);
    this.productoEditando.set(null);
    this.limpiarImagenFormulario();
  }

  // ==========================================
  // IMÁGENES
  // ==========================================

  seleccionarImagen(evento: Event): void {
    const input = evento.target as HTMLInputElement;
    const archivo = input.files?.[0];

    if (!archivo) {
      return;
    }

    const formatosPermitidos = [
      'image/jpeg',
      'image/png',
      'image/webp'
    ];

    const tamanoMaximo = 5 * 1024 * 1024;

    this.errorImagen.set('');

    if (!formatosPermitidos.includes(archivo.type)) {
      this.errorImagen.set(
        'Selecciona una imagen JPG, PNG o WebP.'
      );
      input.value = '';
      return;
    }

    if (archivo.size > tamanoMaximo) {
      this.errorImagen.set(
        'La imagen no debe superar los 5 MB.'
      );
      input.value = '';
      return;
    }

    this.liberarImagenTemporal();

    this.imagenSeleccionada.set(archivo);
    this.urlTemporalImagen =
      URL.createObjectURL(archivo);

    this.vistaPreviaImagen.set(
      this.urlTemporalImagen
    );
  }

  quitarImagenSeleccionada(): void {
    if (!this.imagenSeleccionada()) {
      return;
    }

    this.liberarImagenTemporal();

    this.imagenSeleccionada.set(null);
    this.errorImagen.set('');

    const id = this.productoEditando();

    const imagenAnterior = id === null
      ? null
      : this.catalogo.obtenerProducto(id)?.imagen ?? null;

    this.vistaPreviaImagen.set(imagenAnterior);
  }

  private limpiarImagenFormulario(): void {
    this.liberarImagenTemporal();
    this.imagenSeleccionada.set(null);
    this.vistaPreviaImagen.set(null);
    this.errorImagen.set('');
  }

  private liberarImagenTemporal(): void {
    if (this.urlTemporalImagen) {
      URL.revokeObjectURL(this.urlTemporalImagen);
      this.urlTemporalImagen = null;
    }
  }

  // ==========================================
  // REGISTRAR Y EDITAR PRODUCTOS
  // ==========================================

  guardarProducto(): void {
    if (this.guardando() || this.eliminando()) {
      return;
    }

    this.mensaje.set('');
    this.error.set('');

    const valores = this.formulario.getRawValue();
    const nombre = valores.nombre.trim();
    const descripcion = valores.descripcion.trim();

    if (
      this.formulario.invalid ||
      !nombre ||
      !descripcion ||
      this.errorImagen()
    ) {
      this.formulario.markAllAsTouched();
      this.error.set(
        'Revisa los datos del producto antes de guardar.'
      );
      return;
    }

    const datos: DatosProducto = {
      nombre,
      descripcion,
      precio: Number(valores.precio),
      categoriaId: Number(valores.categoriaId),
      tiempoPreparacion: Number(valores.tiempoPreparacion),
      disponible: valores.disponible
    };

    const categoria = this.catalogo.obtenerCategoria(
      datos.categoriaId
    );

    if (!categoria) {
      this.error.set(
        'Selecciona una categoría válida.'
      );
      return;
    }

    if (!categoria.activa && datos.disponible) {
      this.error.set(
        'No puedes habilitar un producto dentro de una categoría inactiva.'
      );
      return;
    }

    const id = this.productoEditando();
    const imagen = this.imagenSeleccionada();

    this.guardando.set(true);

    try {
      const solicitud = id === null
        ? this.catalogo.crearProducto(datos, imagen)
        : this.catalogo.actualizarProducto(
            id,
            datos,
            imagen
          );

      solicitud.pipe(
        finalize(() => this.guardando.set(false))
      ).subscribe({
        next: () => {
          this.cerrarFormularioInterno();

          this.mensaje.set(
            id === null
              ? 'Producto registrado correctamente.'
              : 'Producto actualizado correctamente.'
          );
        },
        error: error => {
          this.error.set(
            this.obtenerMensajeError(
              error,
              'No fue posible guardar el producto.'
            )
          );
        }
      });
    } catch (error) {
      this.guardando.set(false);

      this.error.set(
        this.obtenerMensajeError(
          error,
          'No fue posible guardar el producto.'
        )
      );
    }
  }

  // ==========================================
  // ELIMINAR PRODUCTO
  // ==========================================

  solicitarEliminar(producto: Producto): void {
    if (
      this.operacionEnCurso() ||
      this.formularioAbierto()
    ) {
      return;
    }

    this.error.set('');
    this.mensaje.set('');

    this.productoPorEliminar.set(producto);
  }

  cancelarEliminar(): void {
    if (this.eliminando()) {
      return;
    }

    this.productoPorEliminar.set(null);
  }

  confirmarEliminar(): void {
    const producto = this.productoPorEliminar();

    if (!producto || this.eliminando()) {
      return;
    }

    this.error.set('');
    this.eliminando.set(true);

    try {
      this.catalogo.eliminarProducto(producto.id).pipe(
        finalize(() => this.eliminando.set(false))
      ).subscribe({
        next: () => {
          this.productoPorEliminar.set(null);

          this.mensaje.set(
            `Producto "${producto.nombre}" eliminado correctamente.`
          );
        },
        error: error => {
          this.productoPorEliminar.set(null);

          this.error.set(
            this.obtenerMensajeError(
              error,
              'No fue posible eliminar el producto.'
            )
          );
        }
      });
    } catch (error) {
      this.eliminando.set(false);
      this.productoPorEliminar.set(null);

      this.error.set(
        this.obtenerMensajeError(
          error,
          'No fue posible eliminar el producto.'
        )
      );
    }
  }

  // ==========================================
  // ERRORES
  // ==========================================

  private obtenerMensajeError(
    error: unknown,
    predeterminado: string
  ): string {
    if (error instanceof HttpErrorResponse) {
      if (error.status === 0) {
        return 'No se pudo establecer conexión con Django.';
      }

      if (error.status === 401) {
        return 'Tu sesión no es válida. Inicia sesión nuevamente.';
      }

      if (error.status === 403) {
        return 'No tienes permiso para realizar esta operación.';
      }

      if (error.status === 404) {
        return 'No se encontró el producto solicitado.';
      }

      if (error.status === 409) {
        return (
          error.error?.message ??
          'El producto tiene registros relacionados y no puede eliminarse.'
        );
      }

      const respuesta = error.error;

      if (
        typeof respuesta === 'object' &&
        respuesta !== null
      ) {
        const mensajes = Object.values(respuesta)
          .flatMap(valor =>
            Array.isArray(valor) ? valor : [valor]
          )
          .filter((valor): valor is string =>
            typeof valor === 'string'
          );

        if (mensajes.length > 0) {
          return mensajes.join(' ');
        }
      }

      return predeterminado;
    }

    return error instanceof Error
      ? error.message
      : predeterminado;
  }
}
