
import { isPlatformBrowser } from '@angular/common';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { inject, Injectable, PLATFORM_ID } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { environment } from '../environments/environment';
import { Auth } from './auth';
import { Caja, TurnoCaja } from './caja';
import { Pedido } from './pedidos';

// ==========================================
// INTERFACES PARA EXPORTACIONES
// ==========================================

export interface ResumenExportacion {
  inicio: string;
  fin: string;
  metodoPago: string;
  ventasEfectivo: number;
  ventasTerminal: number;
  totalVentas: number;
  ticketPromedio: number;
  unidadesVendidas: number;
}

export interface ColaboradorExportacion {
  id: number;
  nombre: string;
  pedidos: number;
  efectivo: number;
  terminal: number;
  total: number;
}

export interface VentaDiariaExportacion {
  fecha: string;
  pedidos: number;
  importe: number;
}

// ==========================================
// DATOS HISTÓRICOS DEVUELTOS POR DJANGO
// ==========================================

interface ResumenCajaHistorico {
  cantidad_ventas: number;
  ventas_efectivo: number | string;
  ventas_terminal: number | string;
  ventas_totales: number | string;
  entradas: number | string;
  retiros: number | string;
  efectivo_esperado: number | string;
}

interface VentaCajaHistorica {
  id: number;
  turno: number;
  pedido: number;
  fecha: string;
  metodo_pago: 'efectivo' | 'terminal';
  total: number | string;
}

interface MovimientoCajaHistorico {
  id: number;
  turno: number;
  tipo: 'entrada' | 'retiro';
  monto: number | string;
  motivo: string;
  fecha: string;
  colaborador_nombre?: string;
}

interface DetalleCajaHistorico {
  resumen: ResumenCajaHistorico;
  ventas: VentaCajaHistorica[];
  movimientos: MovimientoCajaHistorico[];
}

interface TurnoConDetalle {
  turno: TurnoCaja;
  detalle: DetalleCajaHistorico;
}

@Injectable({
  providedIn: 'root'
})
export class ExportarReportes {

  private readonly platformId = inject(PLATFORM_ID);
  private readonly http = inject(HttpClient);
  private readonly auth = inject(Auth);
  private readonly cajaService = inject(Caja);

  private readonly urlApi = environment.url_api;

  // ==========================================
  // EXPORTAR VENTAS A CSV
  // ==========================================

  exportarVentasCSV(pedidos: Pedido[]): void {

    const encabezados = [
      'Pedido',
      'Fecha',
      'Cajero',
      'Metodo de pago',
      'Unidades',
      'Total MXN',
      'Estado'
    ];

    const filas = pedidos.map(pedido => [
      pedido.id,
      this.formatearFecha(pedido.fecha),
      pedido.cajeroNombre,
      pedido.metodoPago === 'efectivo'
        ? 'Efectivo'
        : 'Terminal',
      pedido.productos.reduce(
        (total, producto) => total + producto.cantidad,
        0
      ),
      pedido.total,
      pedido.estado
    ]);

    this.descargarCSV(
      'backend-coffee-ventas.csv',
      encabezados,
      filas
    );
  }

  // ==========================================
  // EXPORTAR COLABORADORES A CSV
  // ==========================================

  exportarColaboradoresCSV(
    colaboradores: ColaboradorExportacion[]
  ): void {

    const encabezados = [
      'ID',
      'Colaborador',
      'Pedidos',
      'Ventas efectivo MXN',
      'Ventas terminal MXN',
      'Total MXN'
    ];

    const filas = colaboradores.map(colaborador => [
      colaborador.id,
      colaborador.nombre,
      colaborador.pedidos,
      colaborador.efectivo,
      colaborador.terminal,
      colaborador.total
    ]);

    this.descargarCSV(
      'backend-coffee-colaboradores.csv',
      encabezados,
      filas
    );
  }

  // ==========================================
  // EXPORTAR CIERRES DE CAJA A CSV
  // Se conserva el funcionamiento existente.
  // ==========================================

  exportarCierresCSV(turnos: TurnoCaja[]): void {

    const encabezados = [
      'Turno',
      'Responsable',
      'Apertura',
      'Cierre',
      'Pedidos',
      'Fondo inicial MXN',
      'Ventas efectivo MXN',
      'Ventas terminal MXN',
      'Entradas MXN',
      'Retiros MXN',
      'Efectivo esperado MXN',
      'Efectivo declarado MXN',
      'Diferencia MXN',
      'Resultado'
    ];

    const filas = turnos.map(turno => {

      const resumen = this.cajaService.obtenerResumen(turno);

      return [
        turno.id,
        turno.colaboradorNombre,
        this.formatearFecha(turno.apertura),
        turno.cierre
          ? this.formatearFecha(turno.cierre)
          : '',
        resumen?.totalPedidos ?? '',
        turno.fondoInicial,
        resumen?.ventasEfectivo ?? '',
        resumen?.ventasTerminal ?? '',
        resumen?.entradas ?? '',
        resumen?.retiros ?? '',
        turno.efectivoEsperadoCierre ??
          resumen?.efectivoEsperado ??
          '',
        turno.efectivoDeclarado ?? '',
        turno.diferencia ?? '',
        this.obtenerResultado(turno.diferencia)
      ];
    });

    this.descargarCSV(
      'backend-coffee-cierres.csv',
      encabezados,
      filas
    );
  }

  // ==========================================
  // OBTENER DETALLES HISTÓRICOS DE DJANGO
  // ==========================================

  private async obtenerDetallesHistoricos(
    turnos: TurnoCaja[]
  ): Promise<TurnoConDetalle[]> {

    if (turnos.length === 0) {
      return [];
    }

    const token = this.auth.obtenerToken();

    if (!token) {
      throw new Error(
        'No existe una sesión activa para consultar los cierres.'
      );
    }

    const headers = new HttpHeaders({
      Authorization: `Bearer ${token}`
    });

    // Cada consulta recupera exclusivamente las
    // ventas y movimientos relacionados con ese turno.

    return Promise.all(
      turnos.map(async turno => {

        const url =
          `${this.urlApi}/caja/historial/${turno.id}/`;

        try {

          const detalle =
            await firstValueFrom(
              this.http.get<DetalleCajaHistorico>(
                url,
                { headers }
              )
            );

          if (
            !detalle ||
            !detalle.resumen ||
            !Array.isArray(detalle.ventas) ||
            !Array.isArray(detalle.movimientos)
          ) {
            throw new Error(
              'El servidor devolvió un detalle incompleto.'
            );
          }

          return {
            turno,
            detalle
          };

        } catch (error) {

          console.error(
            `Error al consultar el turno #${turno.id}:`,
            error
          );

          throw new Error(
            `No se pudo recuperar el desglose histórico ` +
            `del turno #${turno.id}. ` +
            `Verifica el endpoint de Django.`
          );
        }
      })
    );
  }

  // ==========================================
  // EXPORTAR REPORTE GENERAL A PDF
  // ==========================================

  async exportarPDF(
    resumen: ResumenExportacion,
    diarios: VentaDiariaExportacion[],
    colaboradores: ColaboradorExportacion[],
    turnos: TurnoCaja[],
    pedidos: Pedido[]
  ): Promise<void> {

    if (!isPlatformBrowser(this.platformId)) {
      throw new Error(
        'La exportación requiere un navegador.'
      );
    }

    // Primero se consulta Django.
    // No se genera un PDF incompleto si falla
    // la recuperación de algún cierre.

    const cierresHistoricos =
      await this.obtenerDetallesHistoricos(turnos);

    const { jsPDF } = await import('jspdf');

    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4'
    });

    const ancho = pdf.internal.pageSize.getWidth();
    const alto = pdf.internal.pageSize.getHeight();

    const margen = 18;
    const anchoTexto = ancho - margen * 2;

    let y = 20;

    // ==========================================
    // CONTROL DE PÁGINAS
    // ==========================================

    const nuevaPagina = (): void => {
      pdf.addPage();
      y = 20;
    };

    const verificarEspacio = (cantidad: number): void => {
      if (y + cantidad > alto - 20) {
        nuevaPagina();
      }
    };

    // ==========================================
    // ESCRIBIR TEXTO
    // ==========================================

    const escribir = (
      texto: string,
      tamano = 10,
      negrita = false,
      sangria = 0
    ): void => {

      pdf.setFont(
        'helvetica',
        negrita ? 'bold' : 'normal'
      );

      pdf.setFontSize(tamano);
      pdf.setTextColor(45, 39, 35);

      const espacio = Math.max(
        30,
        anchoTexto - sangria
      );

      const lineas = pdf.splitTextToSize(
        this.textoPDF(texto),
        espacio
      ) as string[];

      for (const linea of lineas) {

        verificarEspacio(6);

        pdf.text(
          linea,
          margen + sangria,
          y
        );

        y += 5.5;
      }
    };

    // ==========================================
    // TÍTULOS DE SECCIÓN
    // ==========================================

    const tituloSeccion = (titulo: string): void => {

      verificarEspacio(18);

      y += 5;

      pdf.setDrawColor(
        205,
        186,
        168
      );

      pdf.line(
        margen,
        y - 5,
        ancho - margen,
        y - 5
      );

      escribir(titulo, 13, true);

      y += 3;
    };

    // ==========================================
    // SUBTÍTULOS
    // ==========================================

    const subtitulo = (texto: string): void => {

      verificarEspacio(12);

      y += 3;

      escribir(
        texto,
        10,
        true
      );

      y += 1;
    };

    // ==========================================
    // FORMATO DE MONEDA
    // ==========================================

    const dinero = (
      cantidad: number | string | null | undefined
    ): string => {

      const numero = this.convertirNumero(cantidad);

      return `$${numero.toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      })} MXN`;
    };

    // ==========================================
    // MAPA DE PEDIDOS PARA MOSTRAR PRODUCTOS
    // ==========================================

    const mapaPedidos = new Map<number, Pedido>();

    for (const pedido of pedidos) {
      mapaPedidos.set(pedido.id, pedido);
    }

    // ==========================================
    // ENCABEZADO DEL DOCUMENTO
    // ==========================================

    pdf.setFillColor(48, 34, 28);

    pdf.rect(
      0,
      0,
      ancho,
      40,
      'F'
    );

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(19);

    pdf.setTextColor(
      255,
      255,
      255
    );

    pdf.text(
      'BACKEND COFFEE',
      margen,
      18
    );

    pdf.setFontSize(11);

    pdf.text(
      'Reporte administrativo - Backend Coffee',
      margen,
      29
    );

    y = 52;

    escribir(
      `Generado: ${
        this.formatearFecha(
          new Date().toISOString()
        )
      }`,
      9
    );

    const periodo =
      !resumen.inicio && !resumen.fin
        ? 'Todo el historial'
        : `${
            resumen.inicio || 'Desde el inicio'
          } a ${
            resumen.fin || 'Hasta la fecha'
          }`;

    escribir(
      `Periodo: ${periodo}`,
      9
    );

    escribir(
      `Metodo de pago: ${resumen.metodoPago}`,
      9
    );

    // ==========================================
    // RESUMEN DE VENTAS
    // ==========================================

    tituloSeccion('Resumen de ventas');

    escribir(
      `Pedidos registrados: ${pedidos.length}`
    );

    escribir(
      `Unidades vendidas: ${
        resumen.unidadesVendidas
      }`
    );

    escribir(
      `Ventas en efectivo: ${
        dinero(resumen.ventasEfectivo)
      }`
    );

    escribir(
      `Ventas con terminal: ${
        dinero(resumen.ventasTerminal)
      }`
    );

    escribir(
      `Total de ventas: ${
        dinero(resumen.totalVentas)
      }`,
      11,
      true
    );

    escribir(
      `Ticket promedio: ${
        dinero(resumen.ticketPromedio)
      }`
    );

    // ==========================================
    // VENTAS POR DÍA
    // ==========================================

    tituloSeccion('Ventas por dia');

    if (!diarios.length) {

      escribir(
        'No se encontraron ventas en el periodo.'
      );

    } else {

      for (const dia of diarios) {

        const nombrePedidos =
          dia.pedidos === 1
            ? 'pedido'
            : 'pedidos';

        escribir(
          `${dia.fecha} | ` +
          `${dia.pedidos} ${nombrePedidos} | ` +
          `${dinero(dia.importe)}`,
          9
        );
      }
    }

    // ==========================================
    // VENTAS POR COLABORADOR
    // ==========================================

    tituloSeccion('Ventas por colaborador');

    if (!colaboradores.length) {

      escribir(
        'No se encontraron colaboradores con ventas.'
      );

    } else {

      for (const colaborador of colaboradores) {

        verificarEspacio(25);

        escribir(
          `${colaborador.nombre} - ` +
          `${colaborador.pedidos} pedidos`,
          10,
          true
        );

        escribir(
          `Efectivo: ${
            dinero(colaborador.efectivo)
          }`,
          9
        );

        escribir(
          `Terminal: ${
            dinero(colaborador.terminal)
          }`,
          9
        );

        escribir(
          `Total: ${
            dinero(colaborador.total)
          }`,
          9
        );

        y += 3;
      }
    }

    // ==========================================
    // CIERRES DE CAJA
    // ==========================================

    tituloSeccion('Cierres de caja');

    escribir(
      `Turnos incluidos en el reporte: ${
        cierresHistoricos.length
      }`,
      9
    );

    if (!cierresHistoricos.length) {

      escribir(
        'No se encontraron turnos de caja cerrados.'
      );

    } else {

      // ==========================================
      // RECORRER CADA TURNO CERRADO
      // ==========================================

      for (const registro of cierresHistoricos) {

        const turno = registro.turno;
        const detalle = registro.detalle;

        const datosCaja = detalle.resumen;
        const ventasCaja = detalle.ventas;
        const movimientosCaja = detalle.movimientos;

        // Reservar espacio para encabezado
        // e información inicial del cierre.

        verificarEspacio(50);

        y += 4;

        escribir(
          `Turno #${turno.id} - ${
            turno.colaboradorNombre
          }`,
          11,
          true
        );

        escribir(
          `Apertura: ${
            this.formatearFecha(turno.apertura)
          }`,
          9
        );

        if (turno.cierre) {

          escribir(
            `Cierre: ${
              this.formatearFecha(turno.cierre)
            }`,
            9
          );

        } else {

          escribir(
            'Estado: Turno abierto',
            9
          );
        }

        escribir(
          `Fondo inicial: ${
            dinero(turno.fondoInicial)
          }`,
          9
        );

        // ==========================================
        // RESUMEN HISTÓRICO DEL TURNO
        // ==========================================

        subtitulo('Resumen del turno');

        escribir(
          `Pedidos relacionados: ${
            datosCaja.cantidad_ventas
          }`,
          9
        );

        escribir(
          `Ventas en efectivo: ${
            dinero(datosCaja.ventas_efectivo)
          }`,
          9
        );

        escribir(
          `Ventas con terminal: ${
            dinero(datosCaja.ventas_terminal)
          }`,
          9
        );

        escribir(
          `Ventas totales: ${
            dinero(datosCaja.ventas_totales)
          }`,
          9,
          true
        );

        escribir(
          `Entradas adicionales: ${
            dinero(datosCaja.entradas)
          }`,
          9
        );

        escribir(
          `Retiros adicionales: ${
            dinero(datosCaja.retiros)
          }`,
          9
        );

        // ==========================================
        // VENTAS INDIVIDUALES
        // ==========================================

        subtitulo(
          'Ventas realizadas durante el turno'
        );

        if (!ventasCaja.length) {

          escribir(
            'No existen ventas confirmadas vinculadas a este turno.',
            9
          );

        } else {

          for (const venta of ventasCaja) {

            verificarEspacio(24);

            const metodo =
              venta.metodo_pago === 'efectivo'
                ? 'Efectivo'
                : 'Terminal';

            escribir(
              `Pedido #${venta.pedido} | ` +
              `${this.formatearFecha(venta.fecha)}`,
              9,
              true,
              3
            );

            escribir(
              `Metodo de pago: ${metodo}`,
              9,
              false,
              6
            );

            escribir(
              `Importe: ${
                dinero(venta.total)
              }`,
              9,
              false,
              6
            );

            // Buscar productos del pedido
            // entre los datos enviados al reporte.

            const pedidoCompleto =
              mapaPedidos.get(venta.pedido);

            if (pedidoCompleto) {

              escribir(
                'Productos:',
                9,
                true,
                6
              );

              for (
                const producto of
                pedidoCompleto.productos
              ) {

                escribir(
                  `${producto.cantidad} x ` +
                  `${producto.nombre} - ` +
                  `${dinero(producto.subtotal)}`,
                  8,
                  false,
                  9
                );
              }
            }

            y += 2;
          }
        }

        // ==========================================
        // MOVIMIENTOS ADICIONALES
        // ==========================================

        subtitulo(
          'Movimientos adicionales del turno'
        );

        if (!movimientosCaja.length) {

          escribir(
            'No se registraron entradas ni retiros adicionales.',
            9
          );

        } else {

          for (const movimiento of movimientosCaja) {

            verificarEspacio(18);

            const tipo =
              movimiento.tipo === 'entrada'
                ? 'Entrada'
                : 'Retiro';

            escribir(
              `${tipo}: ${
                dinero(movimiento.monto)
              }`,
              9,
              true,
              3
            );

            escribir(
              `Motivo: ${
                movimiento.motivo
              }`,
              9,
              false,
              6
            );

            escribir(
              `Fecha: ${
                this.formatearFecha(
                  movimiento.fecha
                )
              }`,
              8,
              false,
              6
            );

            if (movimiento.colaborador_nombre) {

              escribir(
                `Responsable: ${
                  movimiento.colaborador_nombre
                }`,
                8,
                false,
                6
              );
            }

            y += 2;
          }
        }

        // ==========================================
        // ARQUEO DE CAJA
        // ==========================================

        subtitulo('Arqueo de caja');

        const efectivoEsperado =
          turno.efectivoEsperadoCierre ??
          this.convertirNumero(
            datosCaja.efectivo_esperado
          );

        escribir(
          `Efectivo esperado: ${
            dinero(efectivoEsperado)
          }`,
          9
        );

        if (turno.efectivoDeclarado !== null) {

          escribir(
            `Efectivo declarado: ${
              dinero(turno.efectivoDeclarado)
            }`,
            9
          );

        } else {

          escribir(
            'Efectivo declarado: No disponible',
            9
          );
        }

        if (turno.diferencia !== null) {

          escribir(
            `${
              this.obtenerResultado(
                turno.diferencia
              )
            }: ${
              dinero(turno.diferencia)
            }`,
            10,
            true
          );

        } else {

          escribir(
            'Resultado: Sin arqueo registrado',
            9
          );
        }

        y += 5;
      }
    }

    // ==========================================
    // ACLARACIÓN DEL REPORTE
    // ==========================================

    tituloSeccion('Aclaracion');

    escribir(
      'Este documento presenta informacion ' +
      'obtenida del sistema Backend Coffee. ' +
      'Las ventas y los movimientos relacionados ' +
      'con cada cierre de caja se consultan desde ' +
      'el historial registrado en Django y MySQL. ' +
      'El resumen general de ventas respeta los ' +
      'filtros seleccionados; los cierres se ' +
      'incluyen segun su fecha de cierre, ' +
      'independientemente del filtro de metodo de pago. ' +
      'Los productos individuales se muestran ' +
      'cuando estan incluidos en los pedidos ' +
      'recuperados para el reporte. ' +
      'Este documento es de uso administrativo ' +
      'y no constituye un comprobante fiscal.',
      9
    );

    // ==========================================
    // NUMERACIÓN DE PÁGINAS
    // ==========================================

    const totalPaginas =
      pdf.getNumberOfPages();

    for (
      let numero = 1;
      numero <= totalPaginas;
      numero++
    ) {

      pdf.setPage(numero);

      pdf.setDrawColor(
        220,
        212,
        205
      );

      pdf.line(
        margen,
        alto - 14,
        ancho - margen,
        alto - 14
      );

      pdf.setFont(
        'helvetica',
        'normal'
      );

      pdf.setFontSize(8);

      pdf.setTextColor(
        110,
        100,
        92
      );

      pdf.text(
        `Backend Coffee | ` +
        `Pagina ${numero} de ${totalPaginas}`,
        margen,
        alto - 9
      );
    }

    // ==========================================
    // DESCARGAR PDF
    // ==========================================

    pdf.save(
      'backend-coffee-reporte-general.pdf'
    );
  }

  // ==========================================
  // GENERAR Y DESCARGAR CSV
  // ==========================================

  private descargarCSV(
    nombre: string,
    encabezados: string[],
    filas: (string | number)[][]
  ): void {

    if (!isPlatformBrowser(this.platformId)) {

      throw new Error(
        'La descarga requiere un navegador.'
      );
    }

    const contenido = [
      encabezados,
      ...filas
    ]
      .map(fila =>
        fila.map(valor =>
          this.escaparCSV(valor)
        ).join(',')
      )
      .join('\r\n');

    const archivo = new Blob(
      ['\uFEFF', contenido],
      {
        type: 'text/csv;charset=utf-8;'
      }
    );

    const url =
      URL.createObjectURL(archivo);

    const enlace =
      document.createElement('a');

    enlace.href = url;
    enlace.download = nombre;

    document.body.appendChild(enlace);

    enlace.click();
    enlace.remove();

    setTimeout(() => {
      URL.revokeObjectURL(url);
    }, 1000);
  }

  // ==========================================
  // PROTEGER VALORES CSV
  // ==========================================

  private escaparCSV(
    valor: string | number
  ): string {

    if (typeof valor === 'number') {

      return Number.isFinite(valor)
        ? String(valor)
        : '';
    }

    let texto = valor;

    // Evitar fórmulas peligrosas en Excel.

    if (/^\s*[=+\-@\t\r]/.test(texto)) {
      texto = `'${texto}`;
    }

    return `"${texto.replace(/"/g, '""')}"`;
  }

  // ==========================================
  // RESULTADO DE ARQUEO
  // ==========================================

  private obtenerResultado(
    diferencia: number | null
  ): string {

    if (diferencia === null) {
      return 'Sin arqueo';
    }

    if (diferencia === 0) {
      return 'Caja cuadrada';
    }

    return diferencia > 0
      ? 'Sobrante'
      : 'Faltante';
  }

  // ==========================================
  // CONVERTIR VALORES DECIMALES DE DJANGO
  // ==========================================

  private convertirNumero(
    valor: number | string | null | undefined
  ): number {

    if (
      valor === null ||
      valor === undefined
    ) {
      return 0;
    }

    const numero = Number(valor);

    return Number.isFinite(numero)
      ? numero
      : 0;
  }

  // ==========================================
  // FORMATEAR FECHAS
  // ==========================================

  private formatearFecha(
    valor: string
  ): string {

    const fecha = new Date(valor);

    if (
      Number.isNaN(fecha.getTime())
    ) {
      return '';
    }

    return fecha.toLocaleString(
      'es-MX',
      {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false
      }
    );
  }

  // ==========================================
  // NORMALIZAR TEXTO PARA PDF
  // ==========================================

  private textoPDF(
    texto: string
  ): string {

    return texto
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
  }
}
