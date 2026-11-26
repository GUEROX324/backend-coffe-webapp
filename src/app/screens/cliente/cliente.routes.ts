
import { Routes } from '@angular/router';

export const CLIENTE_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('../../partials/layouts/cliente-layout/cliente-layout')
        .then(m => m.ClienteLayout),

    children: [
      {
        path: 'menu',
        title: 'Menú | Backend Coffee',
        loadComponent: () =>
          import('./menu/menu')
            .then(m => m.Menu)
      },
      {
        path: 'carrito',
        title: 'Mi carrito | Backend Coffee',
        loadComponent: () =>
          import('./carrito/carrito')
            .then(m => m.Carrito)
      }
    ]
  }
];
