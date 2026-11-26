
import { Routes } from '@angular/router';

export const ADMIN_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('../../partials/layouts/admin-layout/admin-layout').then(m => m.AdminLayout),
    children: [
      {
        path: '',
        pathMatch: 'full',
        redirectTo: 'dashboard'
      },
      {
        path: 'dashboard',
        title: 'Administración | Backend Coffee',
        loadComponent: () => import('./dashboard/dashboard').then(m => m.Dashboard)
      },
      {
        path: 'productos',
        title: 'Productos | Backend Coffee',
        loadComponent: () => import('./productos/productos').then(m => m.Productos)
      },
      {
        path: 'categorias',
        title: 'Categorías | Backend Coffee',
        loadComponent: () => import('./categorias/categorias').then(m => m.Categorias)
      },
      {
        path: 'pedidos',
        title: 'Pedidos | Backend Coffee',
        loadComponent: () => import('./pedidos/pedidos').then(m => m.PedidosAdmin)
      },

      {
        path: 'reportes',
        title: 'Reportes | Backend Coffee',
        loadComponent: () => import('./reportes/reportes').then(m => m.Reportes)
      },

      {
        path: 'usuarios',
        title: 'Gestión de personal | Backend Coffee',
        loadComponent: () => import('./usuarios/usuarios').then(m => m.UsuariosAdmin)
      }


    ]
  }
];
