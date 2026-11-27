
import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../environments/environment';
import { Auth } from './auth';

// =====================================================
// INTERFACES - VARIANTES
// =====================================================

export interface VarianteProducto {
  id: number;
  producto: number;
  producto_nombre: string;
  nombre: string;
  precio: string;
  activo: boolean;
  orden: number;
  creation: string;
  update: string;
}

export interface DatosVariante {
  producto: number;
  nombre: string;
  precio: string;
  activo: boolean;
  orden: number;
}

// =====================================================
// INTERFACES - INGREDIENTES
// =====================================================

export type UnidadIngrediente = 'g' | 'kg' | 'ml' | 'L' | 'pza';

export interface Ingrediente {
  id: number;
  nombre: string;
  descripcion: string;
  unidad: UnidadIngrediente;
  activo: boolean;
  creation: string;
  update: string;
}

export interface DatosIngrediente {
  nombre: string;
  descripcion: string;
  unidad: UnidadIngrediente;
  activo: boolean;
}

// =====================================================
// INTERFACES - RECETAS
// =====================================================

export interface RecetaDetalle {
  id: number;
  variante: number;
  variante_nombre: string;
  ingrediente: number;
  ingrediente_nombre: string;
  unidad: UnidadIngrediente;
  cantidad: string;
  creation: string;
  update: string;
}

export interface DatosReceta {
  variante: number;
  ingrediente: number;
  cantidad: string;
}

// =====================================================
// INTERFACES - EXTRAS
// =====================================================

export interface Extra {
  id: number;
  nombre: string;
  descripcion: string;
  precio: string;
  activo: boolean;
  creation: string;
  update: string;
}

export interface DatosExtra {
  nombre: string;
  descripcion: string;
  precio: string;
  activo: boolean;
}

// =====================================================
// INTERFACES - EXTRAS PERMITIDOS
// =====================================================

export interface ExtraPermitido {
  id: number;
  producto: number;
  producto_nombre: string;
  extra: number;
  extra_nombre: string;
  obligatorio: boolean;
  cantidad_maxima: number;
  activo: boolean;
}

export interface DatosExtraPermitido {
  producto: number;
  extra: number;
  obligatorio: boolean;
  cantidad_maxima: number;
  activo: boolean;
}

// =====================================================
// INTERFACES - RESPUESTAS DE DJANGO
// =====================================================

interface RespuestaRegistro<T> {
  message: string;
  registro: T;
}

interface DetalleRegistro<T> {
  registro: T;
}

// =====================================================
// SERVICIO DE PERSONALIZACION
// =====================================================

@Injectable({
  providedIn: 'root'
})
export class Personalizacion {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(Auth);
  private readonly urlApi = environment.url_api;

  // =====================================================
  // VARIANTES
  // =====================================================

  cargarVariantes(productoId?: number): Observable<VarianteProducto[]> {
    const parametros = productoId === undefined
      ? undefined
      : new HttpParams().set('producto_id', productoId);

    return this.listar<VarianteProducto>('variantes', parametros);
  }

  obtenerVariante(id: number): Observable<VarianteProducto> {
    return this.consultar<VarianteProducto>('variantes', id);
  }

  crearVariante(datos: DatosVariante): Observable<VarianteProducto> {
    return this.crear<VarianteProducto, DatosVariante>('variantes', datos);
  }

  actualizarVariante(id: number, datos: Partial<DatosVariante>): Observable<VarianteProducto> {
    return this.actualizar<VarianteProducto, DatosVariante>('variantes', id, datos);
  }

  eliminarVariante(id: number): Observable<void> {
    return this.eliminar('variantes', id);
  }

  // =====================================================
  // INGREDIENTES
  // =====================================================

  cargarIngredientes(): Observable<Ingrediente[]> {
    return this.listar<Ingrediente>('ingredientes');
  }

  obtenerIngrediente(id: number): Observable<Ingrediente> {
    return this.consultar<Ingrediente>('ingredientes', id);
  }

  crearIngrediente(datos: DatosIngrediente): Observable<Ingrediente> {
    return this.crear<Ingrediente, DatosIngrediente>('ingredientes', datos);
  }

  actualizarIngrediente(id: number, datos: Partial<DatosIngrediente>): Observable<Ingrediente> {
    return this.actualizar<Ingrediente, DatosIngrediente>('ingredientes', id, datos);
  }

  eliminarIngrediente(id: number): Observable<void> {
    return this.eliminar('ingredientes', id);
  }

  // =====================================================
  // RECETAS
  // =====================================================

  cargarRecetas(varianteId?: number): Observable<RecetaDetalle[]> {
    const parametros = varianteId === undefined
      ? undefined
      : new HttpParams().set('variante_id', varianteId);

    return this.listar<RecetaDetalle>('recetas', parametros);
  }

  obtenerReceta(id: number): Observable<RecetaDetalle> {
    return this.consultar<RecetaDetalle>('recetas', id);
  }

  crearReceta(datos: DatosReceta): Observable<RecetaDetalle> {
    return this.crear<RecetaDetalle, DatosReceta>('recetas', datos);
  }

  actualizarReceta(id: number, datos: Partial<DatosReceta>): Observable<RecetaDetalle> {
    return this.actualizar<RecetaDetalle, DatosReceta>('recetas', id, datos);
  }

  eliminarReceta(id: number): Observable<void> {
    return this.eliminar('recetas', id);
  }

  // =====================================================
  // EXTRAS
  // =====================================================

  cargarExtras(): Observable<Extra[]> {
    return this.listar<Extra>('extras');
  }

  obtenerExtra(id: number): Observable<Extra> {
    return this.consultar<Extra>('extras', id);
  }

  crearExtra(datos: DatosExtra): Observable<Extra> {
    return this.crear<Extra, DatosExtra>('extras', datos);
  }

  actualizarExtra(id: number, datos: Partial<DatosExtra>): Observable<Extra> {
    return this.actualizar<Extra, DatosExtra>('extras', id, datos);
  }

  eliminarExtra(id: number): Observable<void> {
    return this.eliminar('extras', id);
  }

  // =====================================================
  // EXTRAS PERMITIDOS
  // =====================================================

  cargarExtrasPermitidos(productoId?: number): Observable<ExtraPermitido[]> {
    const parametros = productoId === undefined
      ? undefined
      : new HttpParams().set('producto_id', productoId);

    return this.listar<ExtraPermitido>('extras-permitidos', parametros);
  }

  obtenerExtraPermitido(id: number): Observable<ExtraPermitido> {
    return this.consultar<ExtraPermitido>('extras-permitidos', id);
  }

  crearExtraPermitido(datos: DatosExtraPermitido): Observable<ExtraPermitido> {
    return this.crear<ExtraPermitido, DatosExtraPermitido>('extras-permitidos', datos);
  }

  actualizarExtraPermitido(id: number, datos: Partial<DatosExtraPermitido>): Observable<ExtraPermitido> {
    return this.actualizar<ExtraPermitido, DatosExtraPermitido>('extras-permitidos', id, datos);
  }

  eliminarExtraPermitido(id: number): Observable<void> {
    return this.eliminar('extras-permitidos', id);
  }

  // =====================================================
  // METODOS INTERNOS - PETICIONES HTTP
  // =====================================================

  private listar<T>(recurso: string, parametros?: HttpParams): Observable<T[]> {
    return this.http.get<T[]>(
      `${this.urlApi}/${recurso}/`,
      {
        headers: this.obtenerHeaders(),
        params: parametros
      }
    );
  }

  private consultar<T>(recurso: string, id: number): Observable<T> {
    return this.http.get<DetalleRegistro<T>>(
      `${this.urlApi}/${recurso}/${id}/`,
      {
        headers: this.obtenerHeaders()
      }
    ).pipe(
      map(respuesta => respuesta.registro)
    );
  }

  private crear<T, D>(recurso: string, datos: D): Observable<T> {
    return this.http.post<RespuestaRegistro<T>>(
      `${this.urlApi}/${recurso}/`,
      datos,
      {
        headers: this.obtenerHeaders()
      }
    ).pipe(
      map(respuesta => respuesta.registro)
    );
  }

  private actualizar<T, D>(recurso: string, id: number, datos: Partial<D>): Observable<T> {
    return this.http.patch<RespuestaRegistro<T>>(
      `${this.urlApi}/${recurso}/${id}/`,
      datos,
      {
        headers: this.obtenerHeaders()
      }
    ).pipe(
      map(respuesta => respuesta.registro)
    );
  }

  private eliminar(recurso: string, id: number): Observable<void> {
    return this.http.delete<void>(
      `${this.urlApi}/${recurso}/${id}/`,
      {
        headers: this.obtenerHeaders()
      }
    );
  }

  // =====================================================
  // AUTENTICACION
  // =====================================================

  private obtenerHeaders(): HttpHeaders {
    const token = this.auth.obtenerToken();

    if (!token) {
      throw new Error('No existe una sesión activa.');
    }

    return new HttpHeaders({
      Authorization: `Bearer ${token}`
    });
  }
}
