
import { inject } from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import { CanActivateFn, Router } from '@angular/router';
import { filter, map, take } from 'rxjs';
import { Auth, Rol } from '../services/auth';

export const roleGuard: CanActivateFn = (route) => {
  const auth = inject(Auth);
  const router = inject(Router);

  const rolesPermitidos = route.data['roles'] as Rol[] | undefined;

  return toObservable(auth.sesionLista).pipe(
    filter(lista => lista),
    take(1),
    map(() => {
      if (!auth.autenticado()) {
        return router.createUrlTree(['/login']);
      }

      if (rolesPermitidos?.length && auth.tieneRol(rolesPermitidos)) {
        return true;
      }

      return router.parseUrl(auth.obtenerRutaInicial());
    })
  );
};
