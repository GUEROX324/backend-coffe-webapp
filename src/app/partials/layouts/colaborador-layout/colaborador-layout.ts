
import { Component, inject, signal } from '@angular/core';
import { RouterOutlet, RouterLink, RouterLinkActive, Router } from '@angular/router';
import { Auth } from '../../../services/auth';
import { Theme } from '../../../services/theme';

@Component({
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  selector: 'app-colaborador-layout',
  styleUrl: './colaborador-layout.scss',
  templateUrl: './colaborador-layout.html',
})
export class ColaboradorLayout {
  readonly auth = inject(Auth);
  readonly theme = inject(Theme);
  private readonly router = inject(Router);

  readonly menuAbierto = signal(false);

  alternarMenu(): void {
    this.menuAbierto.update(abierto => !abierto);
  }

  cerrarMenu(): void {
    this.menuAbierto.set(false);
  }

  cerrarSesion(): void {
    this.cerrarMenu();

    this.auth.cerrarSesion().subscribe({
      complete: () => {
        this.router.navigateByUrl('/login');
      }
    });
  }
}
