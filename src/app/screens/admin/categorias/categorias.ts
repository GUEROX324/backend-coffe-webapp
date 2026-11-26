
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import {
  FormBuilder,
  FormsModule,
  ReactiveFormsModule,
  Validators
} from '@angular/forms';
import { finalize } from 'rxjs';

import {
  Catalogo,
  Categoria,
  DatosCategoria
} from '../../../services/catalogo';

@Component({
  imports: [FormsModule, ReactiveFormsModule],
  selector: 'app-categorias',
  styleUrl: './categorias.scss',
  templateUrl: './categorias.html',
})
export class Categorias implements OnInit {
  readonly catalogo = inject(Catalogo);
  private readonly fb = inject(FormBuilder);

  // ==========================================
  // FILTROS
  // ==========================================

  readonly busqueda = signal('');
  readonly filtroEstado = signal('todas');

  // ==========================================
  // FORMULARIO
  // ==========================================

  readonly formularioAbierto = signal(false);
  readonly categoriaEditando = signal<number | null>(null);

  readonly formulario = this.fb.nonNullable.group({
    nombre: ['', [
      Validators.required,
      Validators.maxLength(80)
    ]],
    descripcion: ['', [
      Validators.required,
      Validators.maxLength(300)
    ]],
    activa: [true]
  });

  // ==========================================
  // MENSAJES Y ESTADOS
  // ==========================================

  readonly mensaje = signal('');
  readonly error = signal('');
  readonly guardando = signal(false);
  readonly cargandoCategorias = signal(false);

  // ==========================================
  // ELIMINACIÓN
  // ==========================================

  readonly categoriaPorEliminar = signal<Categoria | null>(null);
  readonly eliminando = signal(false);

  readonly operacionEnCurso = computed(() =>
    this.guardando() ||
    this.eliminando() ||
    this.cargandoCategorias()
  );

  readonly categoriasFiltradas = computed(() => {
    const texto = this.busqueda().trim().toLowerCase();
    const estado = this.filtroEstado();

    return this.catalogo.categorias().filter(categoria => {
      const coincideTexto =
        categoria.nombre.toLowerCase().includes(texto) ||
        categoria.descripcion.toLowerCase().includes(texto);

      const coincideEstado =
        estado === 'todas' ||
        (estado === 'activas' && categoria.activa) ||
        (estado === 'inactivas' && !categoria.activa);

      return coincideTexto && coincideEstado;
    });
  });

  readonly totalCategorias = computed(() =>
    this.catalogo.categorias().length
  );

  readonly totalActivas = computed(() =>
    this.catalogo.categorias()
      .filter(categoria => categoria.activa).length
  );

  readonly totalInactivas = computed(() =>
    this.catalogo.categorias()
      .filter(categoria => !categoria.activa).length
  );

  readonly tituloFormulario = computed(() =>
    this.categoriaEditando() === null
      ? 'Nueva categoría'
      : 'Editar categoría'
  );

  // ==========================================
  // CARGAR DATOS
  // ==========================================

  ngOnInit(): void {
    this.cargarCategorias();

    this.catalogo.cargarProductos().subscribe({
      error: error => {
        console.error(
          'No fue posible cargar los productos de las categorías.',
          error
        );
      }
    });
  }

  cargarCategorias(): void {
    if (this.cargandoCategorias()) {
      return;
    }

    this.error.set('');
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

  // ==========================================
  // CREAR Y EDITAR
  // ==========================================

  nuevaCategoria(): void {
    if (this.operacionEnCurso()) {
      return;
    }

    this.categoriaEditando.set(null);
    this.error.set('');
    this.mensaje.set('');

    this.formulario.reset({
      nombre: '',
      descripcion: '',
      activa: true
    });

    this.formularioAbierto.set(true);
  }

  editarCategoria(categoria: Categoria): void {
    if (this.operacionEnCurso()) {
      return;
    }

    this.categoriaEditando.set(categoria.id);
    this.error.set('');
    this.mensaje.set('');

    this.formulario.reset({
      nombre: categoria.nombre,
      descripcion: categoria.descripcion,
      activa: categoria.activa
    });

    this.formularioAbierto.set(true);
  }

  cerrarFormulario(): void {
    if (this.guardando()) {
      return;
    }

    this.formularioAbierto.set(false);
    this.categoriaEditando.set(null);
    this.error.set('');
  }

  guardarCategoria(): void {
    if (this.guardando() || this.eliminando()) {
      return;
    }

    this.error.set('');

    const valores = this.formulario.getRawValue();
    const nombre = valores.nombre.trim();
    const descripcion = valores.descripcion.trim();

    if (
      this.formulario.invalid ||
      !nombre ||
      !descripcion
    ) {
      this.formulario.markAllAsTouched();
      this.error.set(
        'Completa correctamente el nombre y la descripción.'
      );
      return;
    }

    const id = this.categoriaEditando();

    if (this.catalogo.existeNombreCategoria(nombre, id)) {
      this.error.set(
        'Ya existe una categoría con ese nombre.'
      );
      return;
    }

    const datos: DatosCategoria = {
      nombre,
      descripcion,
      activa: valores.activa
    };

    this.guardando.set(true);

    try {
      const solicitud = id === null
        ? this.catalogo.crearCategoria(datos)
        : this.catalogo.actualizarCategoria(id, datos);

      solicitud.pipe(
        finalize(() => this.guardando.set(false))
      ).subscribe({
        next: () => {
          this.formularioAbierto.set(false);
          this.categoriaEditando.set(null);
          this.error.set('');

          this.mensaje.set(
            id === null
              ? 'Categoría registrada correctamente.'
              : 'Categoría actualizada correctamente.'
          );
        },
        error: error => {
          this.error.set(
            this.obtenerMensajeError(
              error,
              'No fue posible guardar la categoría.'
            )
          );
        }
      });

    } catch (error) {
      this.guardando.set(false);

      this.error.set(
        this.obtenerMensajeError(
          error,
          'No fue posible guardar la categoría.'
        )
      );
    }
  }

  // ==========================================
  // ELIMINAR CATEGORÍA
  // ==========================================

  solicitarEliminar(categoria: Categoria): void {
    if (
      this.operacionEnCurso() ||
      this.formularioAbierto()
    ) {
      return;
    }

    this.error.set('');
    this.mensaje.set('');

    const cantidadProductos =
      this.catalogo.contarProductosCategoria(categoria.id);

    if (cantidadProductos > 0) {
      this.error.set(
        `No puedes eliminar "${categoria.nombre}" porque ` +
        `tiene ${cantidadProductos} producto(s) asociado(s). ` +
        'Primero elimina o reasigna esos productos.'
      );
      return;
    }

    this.categoriaPorEliminar.set(categoria);
  }

  cancelarEliminar(): void {
    if (this.eliminando()) {
      return;
    }

    this.categoriaPorEliminar.set(null);
  }

  confirmarEliminar(): void {
    const categoria = this.categoriaPorEliminar();

    if (!categoria || this.eliminando()) {
      return;
    }

    this.error.set('');
    this.eliminando.set(true);

    try {
      this.catalogo.eliminarCategoria(categoria.id).pipe(
        finalize(() => this.eliminando.set(false))
      ).subscribe({
        next: () => {
          this.categoriaPorEliminar.set(null);
          this.mensaje.set(
            `Categoría "${categoria.nombre}" eliminada correctamente.`
          );
        },
        error: error => {
          this.categoriaPorEliminar.set(null);
          this.error.set(
            this.obtenerMensajeError(
              error,
              'No fue posible eliminar la categoría.'
            )
          );
        }
      });
    } catch (error) {
      this.eliminando.set(false);
      this.categoriaPorEliminar.set(null);
      this.error.set(
        this.obtenerMensajeError(
          error,
          'No fue posible eliminar la categoría.'
        )
      );
    }
  }

  // ==========================================
  // FILTROS
  // ==========================================

  limpiarFiltros(): void {
    this.busqueda.set('');
    this.filtroEstado.set('todas');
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
        return 'No se pudo conectar con Django.';
      }

      if (error.status === 401) {
        return 'Tu sesión no es válida. Inicia sesión nuevamente.';
      }

      if (error.status === 403) {
        return 'No tienes permiso para realizar esta operación.';
      }

      if (error.status === 404) {
        return 'No se encontró la categoría solicitada.';
      }

      if (error.status === 409) {
        return (
          error.error?.message ??
          'La categoría tiene registros relacionados y no puede eliminarse.'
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
