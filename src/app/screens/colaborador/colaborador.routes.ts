
import { Routes } from '@angular/router';

export const COLABORADOR_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('../../partials/layouts/colaborador-layout/colaborador-layout')
        .then(m => m.ColaboradorLayout),

    children: [
      {
        path: '',
        pathMatch: 'full',
        redirectTo: 'pos'
      },
      {
        path: 'pos',
        title: 'Punto de venta | Backend Coffee',
        loadComponent: () =>
          import('./pos/pos')
            .then(m => m.Pos)
      },

      {
        path: 'entregas',
        title: 'Entregas | Backend Coffee',
        loadComponent: () => import('./entregas/entregas').then(m => m.Entregas)
      },

      {
        path: 'historial',
        title: 'Historial de pedidos | Backend Coffee',
        loadComponent: () => import('./historial/historial').then(m => m.Historial)
      },

      {
        path: 'caja',
        title: 'Control de caja | Backend Coffee',
        loadComponent: () => import('./caja/caja').then(m => m.CajaColaborador)
      }


    ]
  }
];
