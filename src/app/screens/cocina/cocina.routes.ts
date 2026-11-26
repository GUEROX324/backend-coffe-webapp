
import { Routes } from '@angular/router';

export const COCINA_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('../../partials/layouts/cocina-layout/cocina-layout').then(m => m.CocinaLayout),
    children: [
      {
        path: '',
        pathMatch: 'full',
        redirectTo: 'pedidos'
      },
      {
        path: 'pedidos',
        title: 'Cocina | Backend Coffee',
        loadComponent: () => import('./pedidos/pedidos').then(m => m.PedidosCocina)
      }
    ]
  }
];
