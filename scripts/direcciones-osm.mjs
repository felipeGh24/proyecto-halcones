// Convierte scripts/datos/direcciones-conchali.txt en packages/datos/src/geo/direcciones-osm.ts
// (direcciones reales con número, embebidas en el sistema para que el buscador ubique cada casa sin internet).
//
// Cómo se obtuvo el archivo (repetir para actualizar o para otro municipio):
//   1. Consulta en Overpass (https://overpass-turbo.eu), cambiando el nombre de la comuna:
//        [out:json][timeout:90];
//        area["name"="Conchalí"]["admin_level"="8"]->.c;
//        nwr(area.c)["addr:housenumber"];
//        out center tags;
//   2. Una línea por elemento: «calle|número|lat|lng|tipo(n/w/r)|nombre».
// Datos © colaboradores de OpenStreetMap, licencia ODbL: el mapa debe mostrar ese crédito.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const lineas = readFileSync(join(raiz, "scripts/datos/direcciones-conchali.txt"), "utf8").split(/\r?\n/).filter(Boolean);

const calles = [];
const indice = new Map();
const filas = [];
const vistos = new Set();
for (const l of lineas) {
  const [calle, numero, lat, lng, , ...resto] = l.split("|");
  const nombre = resto.join(" ").replace(/[;,]/g, " ").replace(/\s+/g, " ").trim();
  const num = numero.trim().replace(/[;,|]/g, "/");
  if (!calle.trim() || !num || !lat || !lng) continue;
  const clave = `${calle}|${num}|${nombre}`;
  if (vistos.has(clave)) continue;
  vistos.add(clave);
  if (!indice.has(calle)) {
    indice.set(calle, calles.length);
    calles.push(calle);
  }
  const y = Math.round((Number(lat) + 33.5) * 1e5);
  const x = Math.round((Number(lng) + 70.8) * 1e5);
  filas.push([indice.get(calle).toString(36), num, y.toString(36), x.toString(36), nombre].join(","));
}
const texto = `${JSON.stringify(calles)}\n${filas.join(";")}`;
const hoy = new Date().toLocaleDateString("es-CL", { timeZone: "America/Santiago" });
writeFileSync(
  join(raiz, "packages/datos/src/geo/direcciones-osm.ts"),
  `/* Generado con «node scripts/direcciones-osm.mjs» desde OpenStreetMap (© colaboradores de OpenStreetMap, ODbL).\n * ${filas.length} direcciones con número de Conchalí, descargadas el ${hoy}. No editar a mano.\n * Formato: cabecera JSON con los nombres de calle; por dirección «calle(base36),número,lat(base36),lng(base36),nombre»,\n * con lat = (latitud + 33,5) × 1e5 y lng = (longitud + 70,8) × 1e5. */\nexport const DIRECCIONES_OSM = ${JSON.stringify(texto)};\n`,
);
console.log(`direcciones-osm.ts: ${filas.length} direcciones, ${calles.length} calles`);
