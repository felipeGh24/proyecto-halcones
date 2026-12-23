// Arma dist/lib/planilla-v1.js: la conversión de la Planilla central (con el callejero) como un módulo ES sin dependencias.
// La función de Supabase «planilla-sincronizar» la importa desde https://proyecto-halcones.vercel.app/lib/planilla-v1.js.
// Solo contiene código y datos públicos (calles de OpenStreetMap y unidades vecinales), nada de la planilla.
import { build } from "esbuild";
import { fileURLToPath } from "node:url";

const raiz = fileURLToPath(new URL("..", import.meta.url));
await build({
  entryPoints: [`${raiz}packages/datos/src/planilla-servidor.ts`],
  bundle: true,
  format: "esm",
  platform: "neutral",
  minify: true,
  outfile: `${raiz}dist/lib/planilla-v1.js`,
  logLevel: "warning",
});
// Misma biblioteca como script (variable global PlanillaV1): la función de Supabase la descarga y la carga al iniciar.
await build({
  entryPoints: [`${raiz}packages/datos/src/planilla-servidor.ts`],
  bundle: true,
  format: "iife",
  globalName: "PlanillaV1",
  platform: "neutral",
  minify: true,
  outfile: `${raiz}dist/lib/planilla-v1.iife.js`,
  logLevel: "warning",
});
console.log("dist/lib/planilla-v1.js y planilla-v1.iife.js listos");
