
import { Routes } from '@angular/router';
import { authGuard } from './guards/auth-guard-guard';
import { roleGuard } from './guards/role-guard-guard';
export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    redirectTo: 'menu'
  },
  {
    path: 'login',
    title: 'Iniciar sesión | Backend Coffee',
    loadComponent: () => import('./screens/auth/login/login').then(m => m.Login)
  },
  {
    path: 'admin',
    canActivate: [authGuard, roleGuard],
    data: { roles: ['admin_principal', 'admin_secundario'] },
    loadChildren: () => import('./screens/admin/admin.routes').then(m => m.ADMIN_ROUTES)
  },
  {
    path: 'colaborador',
    canActivate: [authGuard, roleGuard],
    data: { roles: ['admin_principal', 'admin_secundario', 'colaborador'] },
    loadChildren: () => import('./screens/colaborador/colaborador.routes').then(m => m.COLABORADOR_ROUTES)
  },
  {
    path: 'cocina',
    canActivate: [authGuard, roleGuard],
    data: { roles: ['admin_principal', 'admin_secundario', 'cocinero'] },
    loadChildren: () => import('./screens/cocina/cocina.routes').then(m => m.COCINA_ROUTES)
  },
  {
    path: '',
    loadChildren: () => import('./screens/cliente/cliente.routes').then(m => m.CLIENTE_ROUTES)
  },
  {
    path: '**',
    redirectTo: 'menu'
  }
];
