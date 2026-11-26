
import { Component, inject } from '@angular/core';
import { RouterOutlet, RouterLink, RouterLinkActive } from '@angular/router';
import { Theme } from '../../../services/theme';

@Component({
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  selector: 'app-cliente-layout',
  styleUrl: './cliente-layout.scss',
  templateUrl: './cliente-layout.html',
})
export class ClienteLayout {
  readonly theme = inject(Theme);
}
