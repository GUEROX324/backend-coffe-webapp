import { Pedido } from './pedidos';

// =====================================================
// FORMATO MONETARIO
// =====================================================

const formatoMoneda = new Intl.NumberFormat('es-MX', {
  style: 'currency',
  currency: 'MXN',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
});

const formatoFecha = new Intl.DateTimeFormat('es-MX', {
  dateStyle: 'short',
  timeStyle: 'short'
});

// =====================================================
// GENERAR CONTENIDO DEL TICKET
// =====================================================

export function generarContenidoTicket(pedido: Pedido): string {
  const separador = '-'.repeat(32);

  const lineas: string[] = [
    `Pedido #${pedido.id}`,
    `Fecha: ${formatoFecha.format(new Date(pedido.fecha))}`,
    `Cajero: ${pedido.cajeroNombre}`,
    separador,
    'PRODUCTOS',
    separador
  ];

  for (const producto of pedido.productos) {
    lineas.push(
      `${producto.cantidad} x ${producto.nombre}`
    );

    if (producto.nombreVariante) {
      lineas.push(`Tamano: ${producto.nombreVariante}`);
    }

    if (producto.precioBase != null) {
      lineas.push(
        `Base c/u: ${formatoMoneda.format(producto.precioBase)}`
      );
    }

    if (producto.extras?.length) {
      lineas.push('Extras por unidad:');

      for (const extra of producto.extras) {
        lineas.push(
          `  ${extra.cantidad} x ${extra.nombre}`
        );

        lineas.push(
          `  +${formatoMoneda.format(
            extra.precioUnitario * extra.cantidad
          )} por producto`
        );
      }
    }

    lineas.push(
      `Precio c/u: ${formatoMoneda.format(producto.precioUnitario)}`
    );

    lineas.push(
      `Subtotal: ${formatoMoneda.format(producto.subtotal)}`
    );

    lineas.push(separador);
  }

  const unidades = pedido.productos.reduce(
    (total, producto) => total + producto.cantidad,
    0
  );

  lineas.push(`Unidades: ${unidades}`);
  lineas.push(`TOTAL: ${formatoMoneda.format(pedido.total)}`);
  lineas.push(separador);

  lineas.push(
    `Pago: ${pedido.metodoPago === 'efectivo'
      ? 'Efectivo'
      : 'Terminal bancaria'}`
  );

  lineas.push(
    `Pago confirmado: ${pedido.pagoConfirmado ? 'Si' : 'No'}`
  );

  if (pedido.metodoPago === 'efectivo') {
    if (pedido.efectivoRecibido != null) {
      lineas.push(
        `Recibido: ${formatoMoneda.format(pedido.efectivoRecibido)}`
      );
    }

    lineas.push(
      `Cambio: ${formatoMoneda.format(pedido.cambio)}`
    );
  }

  lineas.push(separador);
  lineas.push('');
  lineas.push('Gracias por tu compra!');
  lineas.push('');
  lineas.push('Comprobante no fiscal.');

  return lineas.join('\n');
}

// =====================================================
// ABRIR TICKET IMPRIMIBLE
// =====================================================

export function imprimirTicketVenta(pedido: Pedido): void {
  const ventana = window.open(
    '',
    '_blank',
    'popup,width=440,height=720'
  );

  if (!ventana) {
    window.alert(
      'Permite las ventanas emergentes para visualizar el ticket.'
    );
    return;
  }

  ventana.opener = null;

  const documento = ventana.document;

  documento.title = `Backend Coffee - Pedido ${pedido.id}`;
  documento.documentElement.lang = 'es-MX';

  const meta = documento.createElement('meta');
  meta.setAttribute('charset', 'UTF-8');
  documento.head.appendChild(meta);

  // =====================================================
  // ESTILOS DE IMPRESIÓN
  // =====================================================

  const estilos = documento.createElement('style');

  estilos.textContent = `
    * {
      box-sizing: border-box;
    }

    body {
      margin: 0;
      padding: 20px;
      background: #eeeeee;
      color: #111111;
      font-family: Arial, sans-serif;
    }

    .ticket {
      width: 100%;
      max-width: 76mm;
      margin: 0 auto;
      padding: 12px;
      background: #ffffff;
    }

    .ticket-header {
      text-align: center;
      padding-bottom: 12px;
      border-bottom: 1px dashed #222222;
    }

    .ticket-header h1 {
      margin: 0 0 6px;
      font-size: 19px;
      letter-spacing: 1px;
    }

    .ticket-header p {
      margin: 0;
      font-size: 11px;
    }

    .ticket-content {
      margin: 12px 0 0;
      font-family: monospace;
      font-size: 11px;
      line-height: 1.5;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }

    .ticket-actions {
      display: flex;
      justify-content: center;
      gap: 10px;
      margin: 20px auto;
    }

    button {
      padding: 10px 16px;
      border: 1px solid #795548;
      border-radius: 7px;
      background: #795548;
      color: #ffffff;
      font-size: 13px;
      cursor: pointer;
    }

    button.secondary {
      background: #ffffff;
      color: #222222;
    }

    @page {
      margin: 2mm;
    }

    @media print {
      body {
        margin: 0;
        padding: 0;
        background: #ffffff;
      }

      .ticket {
        padding: 3mm;
        margin: 0 auto;
        width: 100%;
        max-width: 76mm;
      }

      .ticket-actions {
        display: none;
      }
    }
  `;

  documento.head.appendChild(estilos);

  // =====================================================
  // CONSTRUIR TICKET
  // =====================================================

  const ticket = documento.createElement('main');
  ticket.className = 'ticket';

  const encabezado = documento.createElement('header');
  encabezado.className = 'ticket-header';

  const titulo = documento.createElement('h1');
  titulo.textContent = 'BACKEND COFFEE';

  const subtitulo = documento.createElement('p');
  subtitulo.textContent = 'Comprobante de venta';

  encabezado.append(titulo, subtitulo);

  const contenido = documento.createElement('pre');
  contenido.className = 'ticket-content';
  contenido.textContent = generarContenidoTicket(pedido);

  ticket.append(encabezado, contenido);

  // =====================================================
  // BOTONES
  // =====================================================

  const acciones = documento.createElement('div');
  acciones.className = 'ticket-actions';

  const botonImprimir = documento.createElement('button');
  botonImprimir.type = 'button';
  botonImprimir.textContent = 'Imprimir / Guardar PDF';

  botonImprimir.addEventListener('click', () => {
    ventana.focus();
    ventana.print();
  });

  const botonCerrar = documento.createElement('button');
  botonCerrar.type = 'button';
  botonCerrar.className = 'secondary';
  botonCerrar.textContent = 'Cerrar';

  botonCerrar.addEventListener('click', () => {
    ventana.close();
  });

  acciones.append(botonImprimir, botonCerrar);

  documento.body.replaceChildren(ticket, acciones);

  ventana.focus();
}
