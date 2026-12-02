// Descarga del catálogo en PDF o Excel, para mandarlo por WhatsApp. Corre en el navegador.
import { gruposParaExportar, nombreArchivoCatalogo, tarjetasParaClientes, type ProductoExportar, type ProductoTarjeta } from '@/lib/catalogo';

const pesos = (n: number) => `$ ${n.toLocaleString('es-AR', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
const fechaTexto = (d: Date) => d.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' });

type Opciones = { empresa: string | null; titulo?: string; filtro?: string };

/** Comparte el archivo (en el celular abre WhatsApp y demás) o, si no se puede, lo descarga. */
async function entregar(blob: Blob, nombre: string) {
  const archivo = new File([blob], nombre, { type: blob.type });
  const nav = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean };
  const esCelular = /Android|iPhone|iPad/i.test(navigator.userAgent);
  if (esCelular && nav.canShare?.({ files: [archivo] })) {
    try {
      await nav.share({ files: [archivo], title: nombre });
      return;
    } catch (e) {
      if ((e as Error).name === 'AbortError') return; // canceló
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export async function descargarCatalogoPdf(items: ProductoExportar[], op: Opciones) {
  const [{ jsPDF }, { autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const grupos = gruposParaExportar(items);
  const hoy = new Date();
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const ancho = doc.internal.pageSize.getWidth();

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text(op.titulo || `Catálogo${op.empresa ? ` ${op.empresa}` : ''}`, 14, 16);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(100);
  doc.text(`Precios al ${fechaTexto(hoy)}${op.filtro ? ` · ${op.filtro}` : ''} · Sujetos a cambio sin previo aviso`, 14, 22);
  doc.setTextColor(0);

  const body: (string | { content: string; colSpan: number; styles: Record<string, unknown> })[][] = [];
  for (const g of grupos) {
    body.push([{ content: g.categoria.toUpperCase(), colSpan: 4, styles: { fontStyle: 'bold', fillColor: [229, 231, 235], textColor: 20 } }]);
    for (const f of g.filas) body.push([f.codigo, f.nombre, pesos(f.efectivo), pesos(f.tarjeta)]);
  }

  autoTable(doc, {
    startY: 27,
    head: [['Código', 'Descripción', 'Efectivo', 'Tarjeta']],
    body,
    theme: 'grid',
    styles: { fontSize: 8, cellPadding: 1.4, lineColor: [210, 210, 210], lineWidth: 0.1 },
    headStyles: { fillColor: [31, 41, 55], textColor: 255, fontStyle: 'bold' },
    columnStyles: {
      0: { cellWidth: 28 },
      2: { cellWidth: 26, halign: 'right', fontStyle: 'bold' },
      3: { cellWidth: 26, halign: 'right' },
    },
    margin: { left: 14, right: 14 },
    didParseCell: (c) => {
      if (c.section === 'head' && c.column.index >= 2) c.cell.styles.halign = 'right';
    },
    didDrawPage: () => {
      const pagina = doc.getCurrentPageInfo().pageNumber;
      doc.setFontSize(8);
      doc.setTextColor(130);
      doc.text(`Página ${pagina}`, ancho - 14, doc.internal.pageSize.getHeight() - 8, { align: 'right' });
      doc.setTextColor(0);
    },
  });

  await entregar(doc.output('blob'), nombreArchivoCatalogo(op.empresa, hoy, 'pdf', op.filtro));
}

export async function descargarCatalogoExcel(items: ProductoExportar[], op: Opciones) {
  const XLSX = await import('xlsx');
  const grupos = gruposParaExportar(items);
  const hoy = new Date();
  const filas: (string | number)[][] = [
    [op.titulo || `Catálogo${op.empresa ? ` ${op.empresa}` : ''}`],
    [`Precios al ${fechaTexto(hoy)}${op.filtro ? ` · ${op.filtro}` : ''}`],
    [],
    ['Código', 'Descripción', 'Efectivo', 'Tarjeta'],
  ];
  for (const g of grupos) {
    filas.push([g.categoria.toUpperCase()]);
    for (const f of g.filas) filas.push([f.codigo, f.nombre, Math.round(f.efectivo), Math.round(f.tarjeta)]);
  }
  const hoja = XLSX.utils.aoa_to_sheet(filas);
  hoja['!cols'] = [{ wch: 16 }, { wch: 60 }, { wch: 14 }, { wch: 14 }];
  const libro = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(libro, hoja, 'Catálogo');
  const datos = XLSX.write(libro, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([datos], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  await entregar(blob, nombreArchivoCatalogo(op.empresa, hoy, 'xlsx', op.filtro));
}

// ─── PDF con fotos para clientes (módulo "Maquinaria y repuestos") ─────────────────────────────

/** Foto achicada a JPEG (para que el PDF se pueda mandar por WhatsApp). null si no se puede leer. */
async function fotoParaPdf(url: string, lado = 360): Promise<{ data: string; ancho: number; alto: number } | null> {
  try {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    await Promise.race([
      new Promise<void>((ok, mal) => { img.onload = () => ok(); img.onerror = () => mal(new Error('foto')); img.src = url; }),
      new Promise<void>((_, mal) => setTimeout(() => mal(new Error('tiempo')), 12_000)),
    ]);
    const escala = Math.min(1, lado / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * escala));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * escala));
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return { data: canvas.toDataURL('image/jpeg', 0.72), ancho: canvas.width, alto: canvas.height };
  } catch {
    return null; // sin CORS, sin conexión o formato raro: va el recuadro neutro
  }
}

/** Carga las fotos de a varias a la vez. */
async function cargarFotos(urls: string[], onProgreso?: (hechas: number, total: number) => void) {
  const unicas = [...new Set(urls)];
  const fotos = new Map<string, Awaited<ReturnType<typeof fotoParaPdf>>>();
  let i = 0;
  let hechas = 0;
  const trabajar = async () => {
    while (i < unicas.length) {
      const url = unicas[i++];
      fotos.set(url, await fotoParaPdf(url));
      onProgreso?.(++hechas, unicas.length);
    }
  };
  await Promise.all(Array.from({ length: Math.min(6, unicas.length) }, trabajar));
  return fotos;
}

/**
 * Catálogo para clientes en tarjetas: foto, nombre, código, precio en efectivo y con tarjeta, y
 * "Disponible" o "A pedido". Agrupado por categoría. Sin costos, proveedores ni cantidades.
 */
export async function descargarCatalogoTarjetasPdf(
  items: ProductoTarjeta[],
  op: Opciones & { onProgreso?: (hechas: number, total: number) => void }
) {
  const { jsPDF } = await import('jspdf');
  const grupos = tarjetasParaClientes(items);
  const fotos = await cargarFotos(
    grupos.flatMap((g) => g.tarjetas.map((t) => t.imagenUrl).filter((u): u is string => !!u)),
    op.onProgreso
  );
  const hoy = new Date();
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const anchoPag = doc.internal.pageSize.getWidth();
  const altoPag = doc.internal.pageSize.getHeight();
  const margen = 12;
  const columnas = 3;
  const sep = 4;
  const anchoT = (anchoPag - margen * 2 - sep * (columnas - 1)) / columnas;
  const altoFoto = 42;
  const altoT = altoFoto + 30;
  let y = 0;

  const pie = () => {
    doc.setFontSize(8);
    doc.setTextColor(130);
    doc.text(`Página ${doc.getCurrentPageInfo().pageNumber}`, anchoPag - margen, altoPag - 7, { align: 'right' });
    doc.setTextColor(0);
  };
  const encabezado = () => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.text(op.titulo || `Catálogo${op.empresa ? ` ${op.empresa}` : ''}`, margen, 16);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(100);
    doc.text(`Precios al ${fechaTexto(hoy)}${op.filtro ? ` · ${op.filtro}` : ''} · Sujetos a cambio sin previo aviso`, margen, 22);
    doc.setTextColor(0);
    y = 28;
  };
  const nuevaPagina = () => {
    pie();
    doc.addPage();
    y = margen;
  };

  encabezado();
  for (const g of grupos) {
    if (y + 8 + altoT > altoPag - 12) nuevaPagina();
    doc.setFillColor(229, 231, 235);
    doc.rect(margen, y, anchoPag - margen * 2, 7, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text(g.categoria.toUpperCase(), margen + 2, y + 4.8);
    y += 9;

    for (let i = 0; i < g.tarjetas.length; i++) {
      const col = i % columnas;
      if (col === 0 && i > 0) y += altoT + sep;
      if (col === 0 && y + altoT > altoPag - 12) nuevaPagina();
      const t = g.tarjetas[i];
      const x = margen + col * (anchoT + sep);

      doc.setDrawColor(210);
      doc.setLineWidth(0.2);
      doc.roundedRect(x, y, anchoT, altoT, 2, 2, 'S');

      // Foto (o recuadro neutro con el nombre)
      const foto = t.imagenUrl ? fotos.get(t.imagenUrl) : null;
      if (foto) {
        const escala = Math.min((anchoT - 4) / foto.ancho, (altoFoto - 4) / foto.alto);
        const w = foto.ancho * escala;
        const h = foto.alto * escala;
        doc.addImage(foto.data, 'JPEG', x + (anchoT - w) / 2, y + 2 + (altoFoto - 4 - h) / 2, w, h);
      } else {
        doc.setFillColor(243, 244, 246);
        doc.rect(x + 2, y + 2, anchoT - 4, altoFoto - 4, 'F');
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8);
        doc.setTextColor(140);
        const lineas = doc.splitTextToSize(t.nombre, anchoT - 10).slice(0, 3);
        doc.text(lineas, x + anchoT / 2, y + altoFoto / 2 - (lineas.length - 1) * 1.6, { align: 'center' });
        doc.setTextColor(0);
      }

      // Nombre (2 líneas), código, precios y disponibilidad
      let ty = y + altoFoto + 3.5;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      const nombre = doc.splitTextToSize(t.nombre, anchoT - 4).slice(0, 2);
      doc.text(nombre, x + 2, ty);
      ty += 3.6 * nombre.length + 0.6;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(110);
      doc.text(`Cód. ${t.codigo}`, x + 2, ty);
      doc.setTextColor(0);
      const base = y + altoT - 3;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.text(pesos(t.efectivo), x + 2, base - 4.5);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.text(`Efectivo · Tarjeta ${pesos(t.tarjeta)}`, x + 2, base);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      if (t.disponible) doc.setTextColor(21, 128, 61);
      else doc.setTextColor(180, 83, 9);
      doc.text(t.disponible ? 'Disponible' : 'A pedido', x + anchoT - 2, base - 4.5, { align: 'right' });
      doc.setTextColor(0);
    }
    y += altoT + sep + 2;
  }
  pie();

  await entregar(doc.output('blob'), nombreArchivoCatalogo(op.empresa, hoy, 'pdf', op.filtro));
}
