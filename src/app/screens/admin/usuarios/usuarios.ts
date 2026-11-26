
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { finalize } from 'rxjs';

import {
  DatosUsuario,
  RolUsuario,
  UsuarioPersonal,
  Usuarios
} from '../../../services/usuarios';

import { Auth } from '../../../services/auth';

@Component({
  imports: [DatePipe, FormsModule],
  selector: 'app-usuarios',
  styleUrl: './usuarios.scss',
  templateUrl: './usuarios.html',
})
export class UsuariosAdmin implements OnInit {
  readonly usuariosService = inject(Usuarios);
  readonly auth = inject(Auth);

  // Filtros
  readonly busqueda = signal('');
  readonly filtroRol = signal<'todos' | RolUsuario>('todos');
  readonly filtroEstado = signal<'todos' | 'activos' | 'inactivos'>('todos');

  // Formulario
  readonly formularioAbierto = signal(false);
  readonly editandoId = signal<number | null>(null);

  readonly nombre = signal('');
  readonly usuario = signal('');
  readonly email = signal('');
  readonly telefono = signal('');
  readonly rol = signal<RolUsuario>('colaborador');
  readonly activo = signal(true);

  readonly password = signal('');
  readonly confirmarPassword = signal('');

  // Estados
  readonly mensaje = signal('');
  readonly error = signal('');
  readonly guardando = signal(false);
  readonly cargandoUsuarios = signal(false);

  // Confirmación
  readonly confirmacionId = signal<number | null>(null);

  // Indicadores
  readonly totalUsuarios = this.usuariosService.totalUsuarios;
  readonly totalActivos = this.usuariosService.totalActivos;
  readonly totalInactivos = this.usuariosService.totalInactivos;

  readonly usuariosFiltrados = computed(() => {
    const texto = this.busqueda().trim().toLocaleLowerCase('es-MX');
    const rol = this.filtroRol();
    const estado = this.filtroEstado();

    return this.usuariosService.usuarios()
      .filter(persona => {
        const coincideBusqueda =
          persona.nombre.toLocaleLowerCase('es-MX').includes(texto) ||
          persona.usuario.toLocaleLowerCase('es-MX').includes(texto);

        const coincideRol =
          rol === 'todos' || persona.rol === rol;

        const coincideEstado =
          estado === 'todos' ||
          (estado === 'activos' && persona.activo) ||
          (estado === 'inactivos' && !persona.activo);

        return coincideBusqueda && coincideRol && coincideEstado;
      })
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  });

  readonly tituloFormulario = computed(() =>
    this.editandoId() === null
      ? 'Registrar colaborador'
      : 'Editar colaborador'
  );

  readonly usuarioConfirmacion = computed(() => {
    const id = this.confirmacionId();

    return id === null
      ? null
      : this.usuariosService.obtenerUsuario(id) ?? null;
  });

  ngOnInit(): void {
    this.cargarUsuarios();
  }

  cargarUsuarios(): void {
    if (this.cargandoUsuarios()) return;

    this.error.set('');
    this.cargandoUsuarios.set(true);

    this.usuariosService.cargarUsuarios().pipe(
      finalize(() => this.cargandoUsuarios.set(false))
    ).subscribe({
      next: () => {
        // El servicio actualiza los signals automáticamente.
      },
      error: error => {
        this.error.set(this.obtenerMensajeError(
          error,
          'No fue posible cargar los empleados.'
        ));
      }
    });
  }

  puedeAdministrar(persona: UsuarioPersonal): boolean {
    if (!persona.esAdminPrincipal) {
      return true;
    }

    return this.auth.usuario()?.id === persona.id;
  }

  puedeCambiarEstado(persona: UsuarioPersonal): boolean {
    return (
      !persona.esAdminPrincipal &&
      this.auth.usuario()?.id !== persona.id
    );
  }

  abrirNuevo(): void {
    this.limpiarFormulario();
    this.formularioAbierto.set(true);
    this.mensaje.set('');
  }

  editar(persona: UsuarioPersonal): void {
    if (!this.puedeAdministrar(persona)) {
      this.error.set(
        'No puedes modificar al administrador principal.'
      );
      return;
    }

    this.limpiarFormulario();

    this.editandoId.set(persona.id);
    this.nombre.set(persona.nombre);
    this.usuario.set(persona.usuario);
    this.email.set(persona.email);
    this.telefono.set(persona.telefono);
    this.rol.set(persona.rol);
    this.activo.set(persona.activo);

    this.formularioAbierto.set(true);
    this.mensaje.set('');
  }

  cerrarFormulario(): void {
    if (this.guardando()) return;

    this.formularioAbierto.set(false);
    this.limpiarFormulario();
  }

  guardar(): void {
    if (this.guardando()) return;

    this.error.set('');

    const id = this.editandoId();

    const datos: DatosUsuario = {
      nombre: this.nombre(),
      usuario: this.usuario(),
      rol: this.rol(),
      activo: this.activo(),
      email: this.email(),
      telefono: this.telefono()
    };

    // Contraseña obligatoria solo al registrar.
    if (id === null) {
      if (!this.password() || !this.confirmarPassword()) {
        this.error.set(
          'Ingresa la contraseña y su confirmación.'
        );
        return;
      }
    }

    if (this.password() || this.confirmarPassword()) {
      if (this.password() !== this.confirmarPassword()) {
        this.error.set('Las contraseñas no coinciden.');
        return;
      }

      datos.password = this.password();
      datos.confirmar_password = this.confirmarPassword();
    }

    this.guardando.set(true);

    try {
      const solicitud = id === null
        ? this.usuariosService.crearUsuario(datos)
        : this.usuariosService.actualizarUsuario(id, datos);

      solicitud.pipe(
        finalize(() => this.guardando.set(false))
      ).subscribe({
        next: () => {
          this.formularioAbierto.set(false);
          this.limpiarFormulario();

          this.mensaje.set(
            id === null
              ? 'El perfil se registró correctamente.'
              : 'El perfil se actualizó correctamente.'
          );
        },
        error: error => {
          this.error.set(this.obtenerMensajeError(
            error,
            'No fue posible guardar el perfil.'
          ));
        }
      });
    } catch (error) {
      this.guardando.set(false);
      this.error.set(this.obtenerMensajeError(
        error,
        'No fue posible guardar el perfil.'
      ));
    }
  }

  solicitarCambioEstado(persona: UsuarioPersonal): void {
    if (!this.puedeCambiarEstado(persona)) {
      this.error.set(
        'No está permitido cambiar el estado de esta cuenta.'
      );
      return;
    }

    this.confirmacionId.set(persona.id);
    this.error.set('');
    this.mensaje.set('');
  }

  cancelarCambioEstado(): void {
    if (this.guardando()) return;

    this.confirmacionId.set(null);
    this.error.set('');
  }

  confirmarCambioEstado(): void {
    if (this.guardando()) return;

    const persona = this.usuarioConfirmacion();

    if (!persona) {
      this.error.set('El perfil ya no está disponible.');
      return;
    }

    if (!this.puedeCambiarEstado(persona)) {
      this.error.set(
        'No está permitido cambiar el estado de esta cuenta.'
      );
      return;
    }

    this.error.set('');
    this.guardando.set(true);

    // DELETE desactiva; PATCH permite reactivar.
    const solicitud = persona.activo
      ? this.usuariosService.desactivarUsuario(persona.id)
      : this.usuariosService.cambiarEstado(persona.id);

    solicitud.pipe(
      finalize(() => this.guardando.set(false))
    ).subscribe({
      next: () => {
        this.confirmacionId.set(null);

        this.mensaje.set(
          persona.activo
            ? 'El perfil fue desactivado correctamente.'
            : 'El perfil fue activado correctamente.'
        );
      },
      error: error => {
        this.error.set(this.obtenerMensajeError(
          error,
          'No fue posible cambiar el estado del perfil.'
        ));
      }
    });
  }

  obtenerRol(rol: RolUsuario): string {
    switch (rol) {
      case 'admin':
        return 'Administrador';
      case 'colaborador':
        return 'Colaborador';
      case 'cocinero':
        return 'Cocinero';
    }
  }

  limpiarFiltros(): void {
    this.busqueda.set('');
    this.filtroRol.set('todos');
    this.filtroEstado.set('todos');
  }

  private obtenerMensajeError(
    error: unknown,
    predeterminado: string
  ): string {
    if (error instanceof HttpErrorResponse) {
      if (error.status === 0) {
        return 'No se pudo conectar con Django.';
      }

      if (error.status === 401) {
        return 'Tu sesión ya no es válida. Inicia sesión nuevamente.';
      }

      if (error.status === 403) {
        return 'No tienes permiso para realizar esta operación.';
      }

      const respuesta = error.error;

      if (typeof respuesta === 'object' && respuesta !== null) {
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

  private limpiarFormulario(): void {
    this.editandoId.set(null);
    this.nombre.set('');
    this.usuario.set('');
    this.email.set('');
    this.telefono.set('');
    this.rol.set('colaborador');
    this.activo.set(true);
    this.password.set('');
    this.confirmarPassword.set('');
    this.error.set('');
  }
}

