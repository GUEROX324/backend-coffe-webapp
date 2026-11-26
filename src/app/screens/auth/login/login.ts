
import { Component, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Auth } from '../../../services/auth';
import { finalize } from 'rxjs';

@Component({
  imports: [ReactiveFormsModule, RouterLink],
  selector: 'app-login',
  styleUrl: './login.scss',
  templateUrl: './login.html',
})
export class Login {
  private readonly fb = inject(FormBuilder);
  private readonly router = inject(Router);
  private readonly auth = inject(Auth);

  readonly mostrarContrasena = signal(false);
  readonly error = signal('');
  readonly cargando = signal(false);

  readonly formulario = this.fb.nonNullable.group({
    usuario: ['', [Validators.required]],
    contrasena: ['', [Validators.required]]
  });

  iniciarSesion(): void {
    if (this.cargando()) {
      return;
    }

    this.error.set('');

    if (this.formulario.invalid) {
      this.formulario.markAllAsTouched();
      return;
    }

    const { usuario, contrasena } = this.formulario.getRawValue();

    this.cargando.set(true);

    this.auth.iniciarSesion(usuario, contrasena).pipe(
      finalize(() => this.cargando.set(false))
    ).subscribe({
      next: () => {
        this.router.navigateByUrl(this.auth.obtenerRutaInicial());
      },
      error: (error: unknown) => {
        if (error instanceof HttpErrorResponse) {
          if (error.status === 400 || error.status === 401) {
            this.error.set('El usuario o la contraseña son incorrectos, o la cuenta está desactivada.');
          } else if (error.status === 0) {
            this.error.set('No se pudo conectar con el servidor. Verifica que Django esté funcionando.');
          } else {
            this.error.set('Ocurrió un error al iniciar sesión. Inténtalo nuevamente.');
          }
        } else {
          this.error.set('No fue posible iniciar sesión. Verifica que tu cuenta tenga un rol válido.');
        }
      }
    });
  }

  alternarContrasena(): void {
    this.mostrarContrasena.update(valor => !valor);
  }
}
