
import { HttpErrorResponse } from '@angular/common/http';
import { Component, Input, OnChanges, SimpleChanges, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CurrencyPipe, DecimalPipe } from '@angular/common';
import { Observable, finalize, forkJoin } from 'rxjs';
import { Personalizacion, VarianteProducto, Ingrediente, RecetaDetalle, Extra, ExtraPermitido, DatosIngrediente, DatosReceta, DatosExtra, DatosExtraPermitido, UnidadIngrediente } from '../../../../services/personalizacion';

@Component({
  selector: 'app-configuracion-producto',
  standalone: true,
  imports: [FormsModule, CurrencyPipe, DecimalPipe],
  templateUrl: './configuracion-producto.html',
  styleUrl: './configuracion-producto.scss'
})
export class ConfiguracionProducto implements OnChanges {

  @Input({ required: true }) productoId!: number;

  private readonly personalizacion = inject(Personalizacion);

  // ==========================================
  // ESTADOS
  // ==========================================

  readonly cargando = signal(false);
  readonly cargandoRecetas = signal(false);
  readonly guardando = signal(false);
  readonly mensaje = signal('');
  readonly error = signal('');

  // ==========================================
  // DATOS
  // ==========================================

  readonly variantes = signal<VarianteProducto[]>([]);
  readonly ingredientes = signal<Ingrediente[]>([]);
  readonly recetas = signal<RecetaDetalle[]>([]);
  readonly extras = signal<Extra[]>([]);
  readonly extrasPermitidos = signal<ExtraPermitido[]>([]);

  readonly varianteSeleccionada = signal<number | null>(null);
  readonly recetaEditando = signal<number | null>(null);
  readonly permisoEditando = signal<number | null>(null);

  // ==========================================
  // FORMULARIO DE RECETAS
  // ==========================================

  ingredienteReceta: number | null = null;
  cantidadReceta: number | null = null;

  // ==========================================
  // FORMULARIO DE INGREDIENTES
  // ==========================================

  nombreIngrediente = '';
  descripcionIngrediente = '';
  unidadIngrediente: UnidadIngrediente = 'ml';

  // ==========================================
  // FORMULARIO DE EXTRAS PERMITIDOS
  // ==========================================

  extraSeleccionado: number | null = null;
  cantidadMaxima = 1;
  obligatorio = false;
  permisoActivo = true;

  // ==========================================
  // FORMULARIO DE EXTRAS
  // ==========================================

  nombreExtra = '';
  descripcionExtra = '';
  precioExtra: number | null = null;

  // ==========================================
  // CICLO DE VIDA
  // ==========================================

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['productoId'] && this.productoId > 0) {
      this.limpiarReceta();
      this.limpiarPermiso();
      this.varianteSeleccionada.set(null);
      this.recetas.set([]);
      this.cargarConfiguracion();
    }
  }

  // ==========================================
  // CARGAR CONFIGURACIÓN
  // ==========================================

  cargarConfiguracion(): void {
    const idProducto = this.productoId;

    this.cargando.set(true);
    this.error.set('');

    forkJoin({
      variantes: this.personalizacion.cargarVariantes(idProducto),
      ingredientes: this.personalizacion.cargarIngredientes(),
      extras: this.personalizacion.cargarExtras(),
      permisos: this.personalizacion.cargarExtrasPermitidos(idProducto)
    })
    .pipe(finalize(() => this.cargando.set(false)))
    .subscribe({
      next: datos => {
        if (this.productoId !== idProducto) {
          return;
        }

        this.variantes.set(
          [...datos.variantes].sort((a, b) => a.orden - b.orden)
        );

        this.ingredientes.set(datos.ingredientes);
        this.extras.set(datos.extras);
        this.extrasPermitidos.set(datos.permisos);

        const varianteActual = this.varianteSeleccionada();

        const existeActual = datos.variantes.some(
          variante => variante.id === varianteActual
        );

        const primeraVariante = datos.variantes[0]?.id ?? null;

        const seleccion = existeActual
          ? varianteActual
          : primeraVariante;

        if (seleccion !== null) {
          this.seleccionarVariante(seleccion);
        } else {
          this.varianteSeleccionada.set(null);
          this.recetas.set([]);
        }
      },
      error: err => this.mostrarError(err)
    });
  }

  // ==========================================
  // RECETAS
  // ==========================================

  seleccionarVariante(id: number): void {
    const varianteId = Number(id);

    this.varianteSeleccionada.set(varianteId);
    this.limpiarReceta();
    this.cargarRecetas(varianteId);
  }

  cargarRecetas(varianteId: number): void {
    this.cargandoRecetas.set(true);
    this.recetas.set([]);

    this.personalizacion.cargarRecetas(varianteId)
      .pipe(finalize(() => this.cargandoRecetas.set(false)))
      .subscribe({
        next: registros => {
          if (this.varianteSeleccionada() === varianteId) {
            this.recetas.set(registros);
          }
        },
        error: err => this.mostrarError(err)
      });
  }

  editarReceta(receta: RecetaDetalle): void {
    this.recetaEditando.set(receta.id);
    this.ingredienteReceta = receta.ingrediente;
    this.cantidadReceta = Number(receta.cantidad);

    this.limpiarMensajes();
  }

  limpiarReceta(): void {
    this.recetaEditando.set(null);
    this.ingredienteReceta = null;
    this.cantidadReceta = null;
  }

  guardarReceta(): void {
    if (this.guardando()) return;

    const variante = this.varianteSeleccionada();
    const ingrediente = this.ingredienteReceta;
    const cantidad = Number(this.cantidadReceta);

    if (
      variante === null ||
      ingrediente === null ||
      this.cantidadReceta === null ||
      !Number.isFinite(cantidad) ||
      cantidad <= 0 ||
      Math.abs(cantidad * 1000 - Math.round(cantidad * 1000)) > 0.000001
    ) {
      this.error.set(
        'Selecciona un ingrediente y una cantidad válida de hasta tres decimales.'
      );
      return;
    }

    const datos: DatosReceta = {
      variante,
      ingrediente,
      cantidad: cantidad.toFixed(3)
    };

    const id = this.recetaEditando();

    const solicitud = id === null
      ? this.personalizacion.crearReceta(datos)
      : this.personalizacion.actualizarReceta(id, {
          cantidad: datos.cantidad
        });

    this.ejecutarGuardado(
      solicitud,
      id === null
        ? 'Ingrediente agregado a la receta.'
        : 'Receta actualizada correctamente.',
      () => {
        this.limpiarReceta();
        this.cargarRecetas(variante);
      }
    );
  }

  // ==========================================
  // INGREDIENTES
  // ==========================================

  guardarIngrediente(): void {
    if (this.guardando()) return;

    const nombre = this.nombreIngrediente.trim();

    if (!nombre) {
      this.error.set('Escribe el nombre del ingrediente.');
      return;
    }

    const datos: DatosIngrediente = {
      nombre,
      descripcion: this.descripcionIngrediente.trim(),
      unidad: this.unidadIngrediente,
      activo: true
    };

    this.ejecutarGuardado(
      this.personalizacion.crearIngrediente(datos),
      'Ingrediente registrado correctamente.',
      ingrediente => {
        this.ingredientes.update(lista => [...lista, ingrediente]);

        this.nombreIngrediente = '';
        this.descripcionIngrediente = '';
        this.unidadIngrediente = 'ml';

        this.ingredienteReceta = ingrediente.id;
      }
    );
  }

  // ==========================================
  // EXTRAS PERMITIDOS
  // ==========================================

  editarPermiso(permiso: ExtraPermitido): void {
    this.permisoEditando.set(permiso.id);
    this.extraSeleccionado = permiso.extra;
    this.cantidadMaxima = permiso.cantidad_maxima;
    this.obligatorio = permiso.obligatorio;
    this.permisoActivo = permiso.activo;

    this.limpiarMensajes();
  }

  limpiarPermiso(): void {
    this.permisoEditando.set(null);
    this.extraSeleccionado = null;
    this.cantidadMaxima = 1;
    this.obligatorio = false;
    this.permisoActivo = true;
  }

  guardarPermiso(): void {
    if (this.guardando()) return;

    const extraId = this.extraSeleccionado;
    const cantidad = Number(this.cantidadMaxima);

    if (
      extraId === null ||
      !Number.isInteger(cantidad) ||
      cantidad < 1
    ) {
      this.error.set(
        'Selecciona un extra y una cantidad máxima válida.'
      );
      return;
    }

    const extra = this.extras().find(e => e.id === extraId);

    if (!extra || (!extra.activo && this.permisoActivo)) {
      this.error.set(
        'No se puede habilitar un extra que no está activo.'
      );
      return;
    }

    const datos: DatosExtraPermitido = {
      producto: this.productoId,
      extra: extraId,
      obligatorio: this.obligatorio,
      cantidad_maxima: cantidad,
      activo: this.permisoActivo
    };

    const id = this.permisoEditando();

    const solicitud = id === null
      ? this.personalizacion.crearExtraPermitido(datos)
      : this.personalizacion.actualizarExtraPermitido(id, {
          obligatorio: datos.obligatorio,
          cantidad_maxima: datos.cantidad_maxima,
          activo: datos.activo
        });

    this.ejecutarGuardado(
      solicitud,
      id === null
        ? 'Extra asignado al producto.'
        : 'Extra permitido actualizado.',
      permiso => {
        this.extrasPermitidos.update(lista =>
          id === null
            ? [...lista, permiso]
            : lista.map(actual =>
                actual.id === id ? permiso : actual
              )
        );

        this.limpiarPermiso();
      }
    );
  }

  // ==========================================
  // EXTRAS
  // ==========================================

  guardarExtra(): void {
    if (this.guardando()) return;

    const nombre = this.nombreExtra.trim();
    const precio = Number(this.precioExtra);

    if (
      !nombre ||
      this.precioExtra === null ||
      !Number.isFinite(precio) ||
      precio < 0 ||
      Math.abs(precio * 100 - Math.round(precio * 100)) > 0.000001
    ) {
      this.error.set(
        'Escribe un nombre y un precio válido de hasta dos decimales.'
      );
      return;
    }

    const datos: DatosExtra = {
      nombre,
      descripcion: this.descripcionExtra.trim(),
      precio: precio.toFixed(2),
      activo: true
    };

    this.ejecutarGuardado(
      this.personalizacion.crearExtra(datos),
      'Extra registrado correctamente.',
      extra => {
        this.extras.update(lista => [...lista, extra]);

        this.nombreExtra = '';
        this.descripcionExtra = '';
        this.precioExtra = null;

        this.extraSeleccionado = extra.id;
      }
    );
  }

  // ==========================================
  // OPERACIONES COMPARTIDAS
  // ==========================================

  private ejecutarGuardado<T>(
    solicitud: Observable<T>,
    mensaje: string,
    alGuardar: (registro: T) => void
  ): void {
    this.guardando.set(true);
    this.limpiarMensajes();

    solicitud
      .pipe(finalize(() => this.guardando.set(false)))
      .subscribe({
        next: registro => {
          alGuardar(registro);
          this.mensaje.set(mensaje);
        },
        error: err => this.mostrarError(err)
      });
  }

  private limpiarMensajes(): void {
    this.mensaje.set('');
    this.error.set('');
  }

  private mostrarError(err: unknown): void {
    if (err instanceof HttpErrorResponse) {
      if (err.status === 0) {
        this.error.set('No se pudo conectar con Django.');
        return;
      }

      if (err.status === 401 || err.status === 403) {
        this.error.set('No tienes permisos administrativos válidos.');
        return;
      }

      const datos = err.error;

      if (datos?.message && typeof datos.message === 'string') {
        this.error.set(datos.message);
        return;
      }

      if (datos && typeof datos === 'object') {
        const mensajes = Object.values(datos)
          .flatMap(valor =>
            Array.isArray(valor) ? valor : [valor]
          )
          .filter((valor): valor is string =>
            typeof valor === 'string'
          );

        if (mensajes.length) {
          this.error.set(mensajes.join(' '));
          return;
        }
      }
    }

    this.error.set('No se pudo completar la operación.');
  }
}
