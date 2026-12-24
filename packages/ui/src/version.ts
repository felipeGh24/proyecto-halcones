/**
 * Versión nueva publicada mientras la pestaña está abierta.
 * Al abrir el enlace siempre llega la última versión; una pestaña que quedó abierta seguía con la antigua.
 * Cada 5 minutos (y al volver a la pestaña) se compara el archivo principal publicado con el que está cargado:
 * si cambió, aparece un aviso «Actualizar». Donde no se escribe nada a medias (Análisis, Mapa en vivo) se puede
 * recargar sola mientras la pestaña está en segundo plano.
 */
export function vigilarVersion({ recargarSiOculta = false }: { recargarSiOculta?: boolean } = {}) {
  if (typeof window === "undefined" || import.meta.env.DEV || import.meta.env.VITE_ENRUTADOR === "hash") return;
  const actual = document.querySelector('script[type="module"][src]')?.getAttribute("src");
  if (!actual) return;
  const base = `/${location.pathname.split("/")[1] ?? ""}/`;
  let hayNueva = false;
  let ultima = 0;

  async function revisar() {
    if (hayNueva || Date.now() - ultima < 60_000) return;
    ultima = Date.now();
    try {
      const html = await (await fetch(base, { cache: "no-store" })).text();
      const src = html.match(/<script[^>]*type="module"[^>]*src="([^"]+)"/)?.[1];
      if (src && src !== actual) nueva();
    } catch {
      /* sin señal: se revisa la próxima vez */
    }
  }

  function nueva() {
    hayNueva = true;
    if (recargarSiOculta && document.hidden) return location.reload();
    if (document.getElementById("aviso-version")) return;
    const aviso = document.createElement("div");
    aviso.id = "aviso-version";
    aviso.className = "aviso-version";
    aviso.setAttribute("role", "status");
    aviso.innerHTML =
      '<span>Hay una versión nueva de la plataforma.</span><button type="button" class="aviso-version__si">Actualizar</button><button type="button" class="aviso-version__no" aria-label="Más tarde">Más tarde</button>';
    aviso.querySelector(".aviso-version__si")!.addEventListener("click", () => location.reload());
    aviso.querySelector(".aviso-version__no")!.addEventListener("click", () => aviso.remove());
    document.body.appendChild(aviso);
  }

  setInterval(() => void revisar(), 5 * 60_000);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) void revisar();
    else if (hayNueva && recargarSiOculta) location.reload();
  });
  window.addEventListener("online", () => void revisar());
}
