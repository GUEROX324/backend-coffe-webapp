
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import { EMPTY, Observable, expand, map, reduce, tap, throwError } from 'rxjs';
import { environment } from '../environments/environment';
import { Auth } from './auth';

export type RolUsuario = 'admin' | 'colaborador' | 'cocinero';

export interface UsuarioPersonal {
  id: number;
  nombre: string;
  usuario: string;
  rol: RolUsuario;
  activo: boolean;
  fechaRegistro: string;
  fechaActualizacion?: string;
  email: string;
  telefono: string;
  esAdminPrincipal: boolean;
}

export interface DatosUsuario {
  nombre: string;
  usuario: string;
  rol: RolUsuario;
  activo: boolean;
  email?: string;
  telefono?: string;
  password?: string;
  confirmar_password?: string;
}

interface EmpleadoAPI {
  id: number;
  username: string;
  first_name: string;
  last_name: string;
  email: string;
  telefono: string;
  rol: RolUsuario;
  is_active: boolean;
  date_joined: string;
  es_admin_principal: boolean;
}

interface RespuestaEmpleado {
  message?: string;
  usuario: EmpleadoAPI;
}

interface PaginaEmpleados {
  count: number;
  next: string | null;
  previous: string | null;
  results: EmpleadoAPI[];
}

@Injectable({
  providedIn: 'root'
})
export class Usuarios {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(Auth);
  private readonly urlApi = environment.url_api;

  private readonly usuariosData = signal<UsuarioPersonal[]>([]);

  readonly usuarios = this.usuariosData.asReadonly();

  readonly totalUsuarios = computed(() => this.usuarios().length);

  readonly totalActivos = computed(
    () => this.usuarios().filter(usuario => usuario.activo).length
  );

  readonly totalInactivos = computed(
    () => this.usuarios().filter(usuario => !usuario.activo).length
  );

  cargarUsuarios(): Observable<UsuarioPersonal[]> {
    return this.http.get<PaginaEmpleados>(
      `${this.urlApi}/usuarios/`,
      { headers: this.obtenerHeaders() }
    ).pipe(
      expand(respuesta =>
        respuesta.next
          ? this.http.get<PaginaEmpleados>(
              respuesta.next,
              { headers: this.obtenerHeaders() }
            )
          : EMPTY
      ),
      map(respuesta => respuesta.results.map(
        usuario => this.convertirUsuario(usuario)
      )),
      reduce(
        (acumulados, pagina) => [...acumulados, ...pagina],
        [] as UsuarioPersonal[]
      ),
      tap(usuarios => this.usuariosData.set(usuarios))
    );
  }

  crearUsuario(datos: DatosUsuario): Observable<UsuarioPersonal> {
    const payload = this.prepararDatos(datos, true);

    return this.http.post<RespuestaEmpleado>(
      `${this.urlApi}/usuarios/`,
      payload,
      { headers: this.obtenerHeaders() }
    ).pipe(
      map(respuesta => this.convertirUsuario(respuesta.usuario)),
      tap(usuario => {
        this.usuariosData.update(actuales => [...actuales, usuario]);
      })
    );
  }

  actualizarUsuario(
    id: number,
    datos: DatosUsuario
  ): Observable<UsuarioPersonal> {
    const payload = this.prepararDatos(datos, false);

    return this.http.patch<RespuestaEmpleado>(
      `${this.urlApi}/usuarios/${id}/`,
      payload,
      { headers: this.obtenerHeaders() }
    ).pipe(
      map(respuesta => this.convertirUsuario(respuesta.usuario)),
      tap(usuario => this.actualizarEnLista(usuario))
    );
  }

  cambiarEstado(id: number): Observable<UsuarioPersonal> {
    const usuario = this.obtenerUsuario(id);

    if (!usuario) {
      return throwError(() => new Error(
        'Primero debes cargar los datos de este empleado.'
      ));
    }

    return this.http.patch<RespuestaEmpleado>(
      `${this.urlApi}/usuarios/${id}/`,
      { is_active: !usuario.activo },
      { headers: this.obtenerHeaders() }
    ).pipe(
      map(respuesta => this.convertirUsuario(respuesta.usuario)),
      tap(actualizado => this.actualizarEnLista(actualizado))
    );
  }

  desactivarUsuario(id: number): Observable<UsuarioPersonal> {
    return this.http.delete<RespuestaEmpleado>(
      `${this.urlApi}/usuarios/${id}/`,
      { headers: this.obtenerHeaders() }
    ).pipe(
      map(respuesta => this.convertirUsuario(respuesta.usuario)),
      tap(actualizado => this.actualizarEnLista(actualizado))
    );
  }

  obtenerUsuario(id: number): UsuarioPersonal | undefined {
    return this.usuarios().find(usuario => usuario.id === id);
  }

  consultarUsuario(id: number): Observable<UsuarioPersonal> {
    return this.http.get<RespuestaEmpleado>(
      `${this.urlApi}/usuarios/${id}/`,
      { headers: this.obtenerHeaders() }
    ).pipe(
      map(respuesta => this.convertirUsuario(respuesta.usuario)),
      tap(usuario => this.actualizarEnLista(usuario))
    );
  }

  limpiarUsuarios(): void {
    this.usuariosData.set([]);
  }

  private obtenerHeaders(): HttpHeaders {
    const token = this.auth.obtenerToken();

    if (!token) {
      throw new Error('No existe una sesión activa.');
    }

    return new HttpHeaders({
      Authorization: `Bearer ${token}`
    });
  }

  private prepararDatos(datos: DatosUsuario, esNuevo: boolean) {
    const nombre = datos.nombre.trim().replace(/\s+/g, ' ');
    const partes = nombre.split(' ');
    const first_name = partes.shift() ?? '';
    const last_name = partes.join(' ');

    if (!first_name || !last_name) {
      throw new Error('Ingresa nombre y al menos un apellido.');
    }

    if (!datos.usuario.trim()) {
      throw new Error('El nombre de usuario es obligatorio.');
    }

    const payload: Record<string, unknown> = {
      username: datos.usuario.trim(),
      first_name,
      last_name,
      rol: datos.rol,
      is_active: datos.activo
    };

    if (datos.email !== undefined) {
      payload['email'] = datos.email.trim();
    }

    if (datos.telefono !== undefined) {
      payload['telefono'] = datos.telefono.trim();
    }

    if (esNuevo) {
      if (!datos.email?.trim()) {
        throw new Error('El correo electrónico es obligatorio.');
      }

      if (!datos.password || !datos.confirmar_password) {
        throw new Error('La contraseña y su confirmación son obligatorias.');
      }
    }

    if (datos.password || datos.confirmar_password) {
      payload['password'] = datos.password;
      payload['confirmar_password'] = datos.confirmar_password;
    }

    return payload;
  }

  private convertirUsuario(usuario: EmpleadoAPI): UsuarioPersonal {
    return {
      id: usuario.id,
      nombre: [usuario.first_name, usuario.last_name]
        .filter(Boolean)
        .join(' '),
      usuario: usuario.username,
      rol: usuario.rol,
      activo: usuario.is_active,
      fechaRegistro: usuario.date_joined,
      email: usuario.email,
      telefono: usuario.telefono ?? '',
      esAdminPrincipal: usuario.es_admin_principal
    };
  }

  private actualizarEnLista(usuario: UsuarioPersonal): void {
    this.usuariosData.update(actuales => {
      const existe = actuales.some(actual => actual.id === usuario.id);

      if (!existe) {
        return [...actuales, usuario];
      }

      return actuales.map(actual =>
        actual.id === usuario.id ? usuario : actual
      );
    });
  }
}
