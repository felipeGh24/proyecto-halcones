import { blobDeAdjunto, fechaHora, hora, obtenerClave, obtenerCliente, type Adjunto, type Procedimiento, type Reporte, type Usuario } from "@plataforma/datos";

const TIPOS: Record<Reporte["tipo"], string> = {
  patrullaje_preventivo: "Patrullaje preventivo",
  procedimiento: "Procedimiento",
  punto_estatico: "Punto estático",
};

const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

function aDataUrl(b: Blob): Promise<string> {
  return new Promise((ok, mal) => {
    const r = new FileReader();
    r.onload = () => ok(r.result as string);
    r.onerror = () => mal(r.error);
    r.readAsDataURL(b);
  });
}

async function figuras(adjuntos: Adjunto[]): Promise<string> {
  const partes: string[] = [];
  for (const a of adjuntos) {
    if (a.tipo !== "imagen") {
      partes.push(`<p class="video">Video «${esc(a.nombre)}»: no se incluye en el documento; está en la plataforma.</p>`);
      continue;
    }
    const b = await blobDeAdjunto(a);
    if (!b) {
      partes.push(`<p class="video">Foto «${esc(a.nombre)}» no disponible (aún subiendo o ya eliminada).</p>`);
      continue;
    }
    partes.push(`<figure><img src="${await aDataUrl(b)}" alt="${esc(a.nombre)}"/><figcaption>${esc(a.sello ?? a.nombre)}${a.tomadaEn ? ` · ${esc(fechaHora(a.tomadaEn))}` : ""}</figcaption></figure>`);
  }
  return partes.join("");
}

/**
 * «Descargar reporte»: arma un documento con los datos del reporte, la descripción y las fotos insertadas,
 * y abre el diálogo de impresión para guardarlo como PDF. No borra nada del servidor.
 */
export async function descargarReporte(r: Reporte, proc: Procedimiento | undefined, por: Usuario) {
  // La ventana se abre antes de esperar las fotos: si no, el navegador la bloquea.
  const v = window.open("", "_blank");
  if (!v) throw new Error("El navegador bloqueó la ventana. Permite las ventanas emergentes para este sitio.");
  v.document.write("<p style='font:16px system-ui;padding:24px'>Preparando el reporte con sus fotos…</p>");

  const fila = (k: string, val: string) => `<tr><th>${k}</th><td>${esc(val || "—")}</td></tr>`;
  const cuerpo = `
    <header>
      <div><strong>Municipalidad de Conchalí</strong><br/>Dirección de Seguridad Pública</div>
      <div class="folio">Reporte ${esc(r.folio)}</div>
    </header>
    <h1>${TIPOS[r.tipo]}</h1>
    <table>
      ${fila("Fecha y hora", fechaHora(r.creadoEn))}
      ${fila("Unidad", r.unidad)}
      ${fila("Patrullero", r.patrullero)}
      ${fila("N.º de halcón", r.halcon)}
      ${fila("Dirección", r.direccion)}
      ${fila("Barrio", r.barrio ?? "")}
      ${fila("Unidad vecinal", r.unidadVecinal ? `UV ${String(r.unidadVecinal).padStart(2, "0")}` : "")}
      ${proc ? fila("Procedimiento", `${proc.folio} · ${proc.claveNumero} ${obtenerClave(proc.claveNumero)?.nombre ?? ""}`) : ""}
      ${r.clasificacion?.tipoProcedimiento ? fila("Tipo de procedimiento", String(r.clasificacion.tipoProcedimiento)) : ""}
    </table>
    <h2>Descripción</h2>
    <p class="texto">${esc(r.observaciones || "Sin observaciones")}</p>
    ${await figuras(r.adjuntos)}
    ${(await Promise.all(
      r.complementos.map(async (c) => `<h2>Añadido a las ${esc(hora(c.en))}</h2>${c.texto ? `<p class="texto">${esc(c.texto)}</p>` : ""}${await figuras(c.adjuntos)}`),
    )).join("")}
    <footer>Documento generado el ${esc(fechaHora(new Date().toISOString()))} por ${esc(por.nombre)} desde la Plataforma de Seguridad Pública. Uso interno: contiene datos personales (Ley 21.719).</footer>`;

  v.document.open();
  v.document.write(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Reporte ${esc(r.folio)}</title>
  <style>
    @page { size: A4; margin: 16mm; }
    body { font: 12pt/1.45 system-ui, -apple-system, "Segoe UI", sans-serif; color: #0f172a; margin: 0 auto; max-width: 780px; padding: 16px; }
    header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 3px solid #1d4ed8; padding-bottom: 10px; margin-bottom: 14px; font-size: 11pt; }
    .folio { font-weight: 700; font-size: 14pt; color: #1d4ed8; }
    h1 { font-size: 18pt; margin: 0 0 10px; }
    h2 { font-size: 13pt; margin: 18px 0 6px; }
    table { width: 100%; border-collapse: collapse; }
    th, td { text-align: left; padding: 5px 8px; border-bottom: 1px solid #e2e8f0; vertical-align: top; }
    th { width: 32%; color: #475569; font-weight: 600; }
    .texto { white-space: pre-wrap; }
    figure { margin: 12px 0; break-inside: avoid; }
    img { max-width: 100%; max-height: 120mm; display: block; border: 1px solid #cbd5e1; }
    figcaption { font-size: 10pt; color: #475569; margin-top: 4px; }
    .video { font-size: 10.5pt; color: #92400e; }
    footer { margin-top: 24px; padding-top: 8px; border-top: 1px solid #cbd5e1; font-size: 9.5pt; color: #64748b; }
  </style></head><body>${cuerpo}<script>window.onload=()=>setTimeout(()=>print(),300)</script></body></html>`);
  v.document.close();
  obtenerCliente().registrarDescarga(por, { id: r.id, folio: r.folio });
}
