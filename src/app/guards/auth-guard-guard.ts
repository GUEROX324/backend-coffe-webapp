
import { inject } from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import { CanActivateFn, Router } from '@angular/router';
import { filter, map, take } from 'rxjs';
import { Auth } from '../services/auth';

export const authGuard: CanActivateFn = () => {
  const auth = inject(Auth);
  const router = inject(Router);

  return toObservable(auth.sesionLista).pipe(
    filter(lista => lista),
    take(1),
    map(() => {
      if (auth.autenticado()) {
        return true;
      }

      return router.createUrlTree(['/login']);
    })
  );
};
