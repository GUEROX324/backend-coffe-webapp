
import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { Injectable, PLATFORM_ID, inject, signal } from '@angular/core';

export type Tema = 'dark' | 'light';

@Injectable({
  providedIn: 'root'
})
export class Theme {
  private readonly document = inject(DOCUMENT);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly storageKey = 'backend-coffee-theme';

  readonly tema = signal<Tema>('dark');

  constructor() {
    if (isPlatformBrowser(this.platformId)) {
      const guardado = localStorage.getItem(this.storageKey);

      if (guardado === 'dark' || guardado === 'light') {
        this.tema.set(guardado);
      }
    }

    this.aplicarTema();
  }

  cambiarTema(tema: Tema): void {
    this.tema.set(tema);
    this.aplicarTema();

    if (isPlatformBrowser(this.platformId)) {
      localStorage.setItem(this.storageKey, tema);
    }
  }

  alternarTema(): void {
    this.cambiarTema(this.tema() === 'dark' ? 'light' : 'dark');
  }

  private aplicarTema(): void {
    const tema = this.tema();

    this.document.documentElement.setAttribute('data-theme', tema);
    this.document.documentElement.setAttribute('data-bs-theme', tema);
  }
}
