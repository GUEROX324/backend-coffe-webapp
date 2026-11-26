import { environment } from '../environments/environment';
import { isPlatformBrowser } from '@angular/common';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import {Injectable,PLATFORM_ID,computed,inject,signal} from '@angular/core';
import {Observable,catchError,finalize, map,of,throwError} from 'rxjs';


export type Rol =
  | 'admin_principal'
  | 'admin_secundario'
  | 'colaborador'
  | 'cocinero';

export interface UsuarioSesion {
  id: number;
  nombre: string;
  usuario: string;
  rol: Rol;
}

interface UsuarioAPI {
  id: number;
  username: string;
  first_name: string;
  last_name: string;
  email: string;
  is_active: boolean;
  rol: string | null;
  es_admin_principal: boolean;
}

interface LoginResponse {
  message: string;
  token: string;
  usuario: UsuarioAPI;
}

interface UsuarioResponse {
  usuario: UsuarioAPI;
}

@Injectable({
  providedIn: 'root'
})
export class Auth {

  private readonly http = inject(HttpClient);
  private readonly platformId = inject(PLATFORM_ID);

  private readonly urlApi = environment.url_api;
  private readonly storageKey = 'backend-coffee-session';
  private readonly tokenKey = 'backend-coffee-token';

  private readonly usuarioActual = signal<UsuarioSesion | null>(null);
  private readonly sesionVerificada = signal(false);

  readonly usuario = this.usuarioActual.asReadonly();

  readonly autenticado = computed(
    () => this.usuarioActual() !== null
  );

  readonly rol = computed(
    () => this.usuarioActual()?.rol ?? null
  );

  readonly sesionLista = this.sesionVerificada.asReadonly();

  constructor() {
    this.recuperarSesion();
  }

  iniciarSesion(
    usuario: string,
    contrasena: string
  ): Observable<boolean> {

    return this.http.post<LoginResponse>(
      `${this.urlApi}/token/`,
      {
        username: usuario.trim(),
        password: contrasena
      }
    ).pipe(
      map(respuesta => {
        const datos = this.convertirUsuario(
          respuesta.usuario
        );

        this.guardarSesion(
          datos,
          respuesta.token
        );

        this.usuarioActual.set(datos);
        this.sesionVerificada.set(true);

        return true;
      })
    );
  }

  cerrarSesion(): Observable<void> {

    const token = this.obtenerToken();

    if (!token) {
      this.limpiarSesion();
      return of(void 0);
    }

    return this.http.post<void>(
      `${this.urlApi}/logout/`,
      {},
      {
        headers: this.crearHeaders(token)
      }
    ).pipe(
      catchError(() => of(void 0)),
      finalize(() => {
        this.limpiarSesion();
      })
    );
  }

  consultarUsuario(): Observable<UsuarioSesion> {

    const token = this.obtenerToken();

    if (!token) {
      return throwError(
        () => new Error('No existe una sesión activa.')
      );
    }

    return this.http.get<UsuarioResponse>(
      `${this.urlApi}/usuario/`,
      {
        headers: this.crearHeaders(token)
      }
    ).pipe(
      map(respuesta => {
        const datos = this.convertirUsuario(
          respuesta.usuario
        );

        this.usuarioActual.set(datos);

        return datos;
      })
    );
  }

  obtenerToken(): string | null {

    if (!isPlatformBrowser(this.platformId)) {
      return null;
    }

    return sessionStorage.getItem(this.tokenKey);
  }

  tieneRol(rolesPermitidos: Rol[]): boolean {

    const rolActual = this.rol();

    return rolActual !== null &&
      rolesPermitidos.includes(rolActual);
  }

  obtenerRutaInicial(): string {

    switch (this.rol()) {

      case 'admin_principal':
      case 'admin_secundario':
        return '/admin/dashboard';

      case 'colaborador':
        return '/colaborador/pos';

      case 'cocinero':
        return '/cocina/pedidos';

      default:
        return '/login';
    }
  }

  private convertirUsuario(
    usuario: UsuarioAPI
  ): UsuarioSesion {

    let rol: Rol;

    switch (usuario.rol) {

      case 'admin':
        rol = usuario.es_admin_principal
          ? 'admin_principal'
          : 'admin_secundario';
        break;

      case 'colaborador':
        rol = 'colaborador';
        break;

      case 'cocinero':
        rol = 'cocinero';
        break;

      default:
        throw new Error(
          'El usuario no tiene un rol válido.'
        );
    }

    const nombre = [
      usuario.first_name,
      usuario.last_name
    ].filter(Boolean).join(' ').trim();

    return {
      id: usuario.id,
      nombre: nombre || usuario.username,
      usuario: usuario.username,
      rol
    };
  }

  private crearHeaders(token: string): HttpHeaders {

    return new HttpHeaders({
      Authorization: `Bearer ${token}`
    });
  }

  private guardarSesion(
    usuario: UsuarioSesion,
    token: string
  ): void {

    if (!isPlatformBrowser(this.platformId)) {
      return;
    }

    sessionStorage.setItem(
      this.storageKey,
      JSON.stringify(usuario)
    );

    sessionStorage.setItem(
      this.tokenKey,
      token
    );
  }

  private recuperarSesion(): void {

    if (!isPlatformBrowser(this.platformId)) {
      this.sesionVerificada.set(true);
      return;
    }

    const token = this.obtenerToken();

    if (!token) {
      this.limpiarSesion();
      return;
    }

    this.consultarUsuario().subscribe({
      next: usuario => {
        this.guardarSesion(usuario, token);
        this.sesionVerificada.set(true);
      },
      error: () => {
        this.limpiarSesion();
      }
    });
  }

  private limpiarSesion(): void {

    this.usuarioActual.set(null);
    this.sesionVerificada.set(true);

    if (!isPlatformBrowser(this.platformId)) {
      return;
    }

    sessionStorage.removeItem(this.storageKey);
    sessionStorage.removeItem(this.tokenKey);

    // Elimina la sesión de prueba anterior.
    localStorage.removeItem(this.storageKey);
  }
}

