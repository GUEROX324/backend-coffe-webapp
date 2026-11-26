import { Component, inject } from '@angular/core';
import { RouterOutlet, RouterLink, RouterLinkActive, Router } from '@angular/router';
import { Auth } from '../../../services/auth';
import { Theme } from '../../../services/theme';

@Component({
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  selector: 'app-cocina-layout',
  styleUrl: './cocina-layout.scss',
  templateUrl: './cocina-layout.html',
})
export class CocinaLayout {
  readonly auth = inject(Auth);
  readonly theme = inject(Theme);
  private readonly router = inject(Router);


  cerrarSesion(): void {
    this.auth.cerrarSesion().subscribe({
      complete: () => {
        this.router.navigateByUrl('/login');
      }
    });
  }

}

