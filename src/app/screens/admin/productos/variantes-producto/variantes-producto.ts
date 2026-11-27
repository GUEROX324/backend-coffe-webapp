import { CurrencyPipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, Input, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { finalize } from 'rxjs';
import { DatosVariante, Personalizacion, VarianteProducto } from '../../../../services/personalizacion';

@Component({
  selector: 'app-variantes-producto',
  standalone: true,
  imports: [CurrencyPipe, FormsModule],
  template: `
    <section class="variantes-panel">

      <div class="panel-heading">
        <div>
          <h3><i class="bi bi-cup-hot"></i> Tamaños y precios</h3>
          <p>Administra las presentaciones de este producto.</p>
        </div>
      </div>

      @if (mensaje()) {
        <p class="mensaje exito" role="status">{{ mensaje() }}</p>
      }

      @if (error()) {
        <p class="mensaje fallo" role="alert">{{ error() }}</p>
      }

      @if (cargando()) {
        <p class="estado">Cargando variantes...</p>
      } @else {

        @if (variantes().length === 0) {
          <p class="estado">
            Este producto todavía no tiene tamaños registrados.
          </p>
        } @else {
          <div class="tabla-contenedor">
            <table>
              <thead>
                <tr>
                  <th>Tamaño</th>
                  <th>Precio</th>
                  <th>Estado</th>
                  <th>Acción</th>
                </tr>
              </thead>

              <tbody>
                @for (variante of variantes(); track variante.id) {
                  <tr>
                    <td>
                      <strong>{{ variante.nombre }}</strong>
                      <small>Orden {{ variante.orden }}</small>
                    </td>

                    <td>
                      {{ +variante.precio | currency:'MXN':'symbol':'1.2-2' }}
                    </td>

                    <td>
                      <span [class.inactiva]="!variante.activo"
                            class="estado-variante">
                        {{ variante.activo ? 'Activa' : 'Inactiva' }}
                      </span>
                    </td>

                    <td>
                      <button
                        type="button"
                        class="boton-secundario"
                        [disabled]="guardando()"
                        (click)="editar(variante)">
                        <i class="bi bi-pencil-square"></i>
                        Editar
                      </button>
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }

        <form class="formulario-variante" (ngSubmit)="guardar()">
          <h4>
            {{ varianteEditando() === null
              ? 'Agregar tamaño'
              : 'Editar tamaño' }}
          </h4>

          <div class="campos">
            <label>
              <span>Nombre *</span>
              <input
                type="text"
                name="nombreVariante"
                [(ngModel)]="nombre"
                maxlength="100"
                placeholder="Ej. Mediano"
                [disabled]="guardando()"
                required>
            </label>

            <label>
              <span>Precio (MXN) *</span>
              <input
                type="number"
                name="precioVariante"
                [(ngModel)]="precio"
                min="0"
                step="0.01"
                [disabled]="guardando()"
                required>
            </label>

            <label>
              <span>Orden</span>
              <input
                type="number"
                name="ordenVariante"
                [(ngModel)]="orden"
                min="0"
                step="1"
                [disabled]="guardando()"
                required>
            </label>
          </div>

          <label class="opcion-activa">
            <input
              type="checkbox"
              name="activoVariante"
              [(ngModel)]="activo"
              [disabled]="guardando()">
            Tamaño disponible
          </label>

          <div class="acciones">
            @if (varianteEditando() !== null) {
              <button
                type="button"
                class="boton-secundario"
                [disabled]="guardando()"
                (click)="limpiarFormulario()">
                Cancelar edición
              </button>
            }

            <button
              type="submit"
              class="boton-primario"
              [disabled]="guardando()">
              <i class="bi bi-check-lg"></i>
              {{ guardando()
                ? 'Guardando...'
                : varianteEditando() === null
                  ? 'Agregar tamaño'
                  : 'Guardar tamaño' }}
            </button>
          </div>
        </form>
      }
    </section>
  `,
  styles: [`
    :host {
      display: block;
    }

    .variantes-panel {
      padding: 20px;
      border-top: 1px solid var(--coffee-border);
      color: var(--coffee-text);
    }

    .panel-heading h3 {
      margin: 0 0 6px;
      font-size: 17px;
      display: flex;
      align-items: center;
      gap: 9px;
    }

    .panel-heading p,
    .estado {
      margin: 0 0 16px;
      font-size: 13px;
      color: var(--coffee-text-secondary);
    }

    .mensaje {
      padding: 10px 12px;
      border-radius: 8px;
      font-size: 13px;
      margin: 12px 0;
    }

    .exito {
      color: #167a50;
      background: rgba(16, 185, 129, .1);
    }

    .fallo {
      color: #cf5353;
      background: rgba(220, 99, 99, .1);
    }

    .tabla-contenedor {
      width: 100%;
      overflow-x: auto;
      margin: 16px 0;
    }

    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 13px;
    }

    th, td {
      padding: 12px 8px;
      text-align: left;
      border-bottom: 1px solid var(--coffee-border);
    }

    th {
      color: var(--coffee-text-secondary);
      font-weight: 600;
    }

    td small {
      display: block;
      margin-top: 3px;
      color: var(--coffee-text-secondary);
    }

    .estado-variante {
      color: #19a572;
      font-weight: 600;
    }

    .estado-variante.inactiva {
      color: #df7777;
    }

    .formulario-variante {
      padding: 16px;
      border: 1px solid var(--coffee-border);
      border-radius: 10px;
      background: var(--coffee-surface-secondary);
    }

    .formulario-variante h4 {
      margin: 0 0 16px;
      font-size: 15px;
    }

    .campos {
      display: grid;
      grid-template-columns: 1.5fr 1fr .8fr;
      gap: 12px;
    }

    .campos label {
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 6px;
      font-size: 12px;
      font-weight: 600;
    }

    input[type="text"],
    input[type="number"] {
      box-sizing: border-box;
      width: 100%;
      padding: 10px 12px;
      border: 1px solid var(--coffee-border);
      border-radius: 8px;
      background: var(--coffee-bg);
      color: var(--coffee-text);
      font-size: 13px;
    }

    .opcion-activa {
      display: flex;
      align-items: center;
      gap: 8px;
      margin-top: 15px;
      font-size: 13px;
    }

    .acciones {
      display: flex;
      justify-content: flex-end;
      flex-wrap: wrap;
      gap: 10px;
      margin-top: 16px;
    }

    .boton-secundario,
    .boton-primario {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 7px;
      padding: 9px 13px;
      border-radius: 8px;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
    }

    .boton-secundario {
      border: 1px solid var(--coffee-border);
      color: var(--coffee-text);
      background: var(--coffee-surface);
    }

    .boton-primario {
      border: 0;
      color: white;
      background: var(--coffee-primary);
    }

    button:disabled {
      opacity: .55;
      cursor: not-allowed;
    }

    @media (max-width: 650px) {
      .campos {
        grid-template-columns: 1fr;
      }
    }
  `]
})
export class VariantesProducto implements OnInit {
  @Input({ required: true }) productoId!: number;

  private readonly personalizacion = inject(Personalizacion);

  readonly variantes = signal<VarianteProducto[]>([]);
  readonly cargando = signal(false);
  readonly guardando = signal(false);
  readonly mensaje = signal('');
  readonly error = signal('');
  readonly varianteEditando = signal<number | null>(null);

  nombre = '';
  precio: number | null = null;
  orden = 0;
  activo = true;

  ngOnInit(): void {
    this.cargar();
  }

  cargar(): void {
    this.cargando.set(true);
    this.error.set('');

    this.personalizacion.cargarVariantes(this.productoId)
      .pipe(finalize(() => this.cargando.set(false)))
      .subscribe({
        next: variantes => {
          this.variantes.set(
            [...variantes].sort((a, b) => a.orden - b.orden)
          );
        },
        error: error => {
          this.error.set(this.mensajeError(error));
        }
      });
  }

  editar(variante: VarianteProducto): void {
    this.varianteEditando.set(variante.id);
    this.nombre = variante.nombre;
    this.precio = Number(variante.precio);
    this.orden = variante.orden;
    this.activo = variante.activo;
    this.mensaje.set('');
    this.error.set('');
  }

  limpiarFormulario(): void {
    this.varianteEditando.set(null);
    this.nombre = '';
    this.precio = null;
    this.orden = this.variantes().length + 1;
    this.activo = true;
  }

  guardar(): void {
    if (this.guardando()) {
      return;
    }

    const nombre = this.nombre.trim();
    const precio = this.precio === null ? NaN : Number(this.precio);
    const orden = Number(this.orden);

    if (!nombre || !Number.isFinite(precio) || precio < 0 ||
        !Number.isInteger(orden) || orden < 0) {
      this.error.set('Revisa el nombre, el precio y el orden del tamaño.');
      return;
    }

    const datos: DatosVariante = {
      producto: this.productoId,
      nombre,
      precio: precio.toFixed(2),
      orden,
      activo: this.activo
    };

    const id = this.varianteEditando();

    const solicitud = id === null
      ? this.personalizacion.crearVariante(datos)
      : this.personalizacion.actualizarVariante(id, datos);

    this.guardando.set(true);
    this.error.set('');
    this.mensaje.set('');

    solicitud.pipe(
      finalize(() => this.guardando.set(false))
    ).subscribe({
      next: () => {
        this.mensaje.set(
          id === null
            ? 'Tamaño agregado correctamente.'
            : 'Tamaño actualizado correctamente.'
        );

        this.limpiarFormulario();
        this.cargar();
      },
      error: error => {
        this.error.set(this.mensajeError(error));
      }
    });
  }

  private mensajeError(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      if (error.status === 0) {
        return 'No se pudo conectar con Django.';
      }

      if (error.status === 401 || error.status === 403) {
        return 'No tienes una sesión administrativa válida.';
      }

      if (error.status === 409) {
        return error.error?.message ?? 'El registro está en conflicto.';
      }

      const respuesta = error.error;

      if (respuesta && typeof respuesta === 'object') {
        const mensajes = Object.values(respuesta)
          .flatMap(valor => Array.isArray(valor) ? valor : [valor])
          .filter((valor): valor is string => typeof valor === 'string');

        if (mensajes.length) {
          return mensajes.join(' ');
        }
      }
    }

    return 'No fue posible realizar la operación.';
  }
}
