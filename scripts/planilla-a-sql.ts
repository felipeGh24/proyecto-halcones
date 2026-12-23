/**
 * Convierte filas leídas de la «Planilla central» (Google Sheets) en llamadas SQL a importar_planilla().
 * Lo usa la carga diaria automática. No escribe nada en la planilla: solo la lee.
 *
 *   npx vite-node scripts/planilla-a-sql.ts -- entrada.json salida-dir [--desde AAAA-MM-DD] [--hasta AAAA-MM-DD]
 *
 * entrada.json: [{ "hoja": "Diciembre", "values": [[encabezados…], [fila…], …] }, …]
 * (los "values" tal como los entrega la lectura de la hoja, con la fila 1 de encabezados).
 * Escribe salida-dir/lote-001.sql, lote-002.sql… (hasta 300 filas cada uno) y muestra un resumen.
 * NOMBRE, RUN y TELEFONO nunca salen de la planilla.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { BARRIOS, leerFilasPlanilla, reporteDesdePlanilla, type FilaLeida } from "../packages/datos/src/index";

const args = process.argv.slice(2).filter((a) => a !== "--");
const [entrada, salida] = args;
const opcion = (n: string) => {
  const i = args.indexOf(n);
  return i >= 0 ? args[i + 1] : undefined;
};
if (!entrada || !salida) {
  console.error("Uso: planilla-a-sql.ts entrada.json salida-dir [--desde AAAA-MM-DD] [--hasta AAAA-MM-DD]");
  process.exit(1);
}
const RESERVADAS = new Set(["NOMBRE", "RUN", "TELEFONO"]);
const libro = JSON.parse(readFileSync(entrada, "utf8")) as { hoja: string; values: string[][] }[];
const hojas = libro.map(({ hoja, values }) => {
  const cab = (values[0] ?? []).map((c) => String(c ?? "").trim().toUpperCase());
  const filas = values.slice(1).map((fila) => {
    const f: Record<string, unknown> = {};
    cab.forEach((k, i) => {
      if (k && !RESERVADAS.has(k) && fila[i] !== undefined && fila[i] !== "") f[k] = fila[i];
    });
    return f as FilaLeida;
  });
  return { hoja, filas };
});

const { reportes, omitidas } = leerFilasPlanilla(hojas, BARRIOS, new Set());
const desde = opcion("--desde");
const hasta = opcion("--hasta");
// Fechas en hora de Chile: se compara por el día local (UTC−3 aprox.).
const diaLocal = (iso: string) => new Date(Date.parse(iso) - 3 * 3600_000).toISOString().slice(0, 10);
const elegidos = reportes.filter((r) => (!desde || diaLocal(r.creadoEn) >= desde) && (!hasta || diaLocal(r.creadoEn) <= hasta));
const filas = elegidos.map((r) => reporteDesdePlanilla(r, "carga-planilla"));

mkdirSync(salida, { recursive: true });
let n = 0;
for (let i = 0; i < filas.length; i += 300) {
  n++;
  const json = JSON.stringify(filas.slice(i, i + 300));
  if (json.includes("$pln$")) throw new Error("Texto no permitido en una fila");
  writeFileSync(join(salida, `lote-${String(n).padStart(3, "0")}.sql`), `select importar_planilla($pln$${json}$pln$::jsonb) as nuevas;\n`);
}
console.log(JSON.stringify({ leidas: reportes.length, elegidas: filas.length, omitidas: omitidas.length, lotes: n }));
