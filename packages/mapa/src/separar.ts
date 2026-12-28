/**
 * Íconos que caen casi en el mismo lugar de la pantalla (lugares, puntos fijos): en vez de quedar uno encima
 * del otro, se abren en abanico alrededor del punto. Se recalcula al hacer zoom; al acercar, cada uno vuelve a su sitio.
 */

export interface PuntoPantalla {
  x: number;
  y: number;
}

/** Distancia mínima (px) entre centros de íconos de 30 px, con un poco de aire. */
export const SEPARACION_MIN = 34;

/**
 * Agrupa los puntos que están a menos de `min` px de algún otro del grupo y devuelve, para cada punto,
 * el desplazamiento [dx, dy] en px: 0 si está solo; en círculo alrededor del centro del grupo si no.
 */
export function desplazamientos(puntos: PuntoPantalla[], min = SEPARACION_MIN): [number, number][] {
  const n = puntos.length;
  const grupo = Array.from({ length: n }, (_, i) => i);
  const raiz = (i: number): number => (grupo[i] === i ? i : (grupo[i] = raiz(grupo[i])));
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++) {
      const dx = puntos[i].x - puntos[j].x, dy = puntos[i].y - puntos[j].y;
      if (dx * dx + dy * dy < min * min) grupo[raiz(i)] = raiz(j);
    }
  const miembros = new Map<number, number[]>();
  for (let i = 0; i < n; i++) {
    const r = raiz(i);
    miembros.set(r, [...(miembros.get(r) ?? []), i]);
  }
  const salida: [number, number][] = puntos.map(() => [0, 0]);
  for (const ids of miembros.values()) {
    if (ids.length < 2) continue;
    const cx = ids.reduce((s, i) => s + puntos[i].x, 0) / ids.length;
    const cy = ids.reduce((s, i) => s + puntos[i].y, 0) / ids.length;
    // Radio para que los íconos del anillo no se toquen entre sí (perímetro ≥ n · min).
    const radio = Math.max(min * 0.75, (ids.length * min) / (2 * Math.PI));
    // Orden estable: por ángulo real alrededor del centro, para no cruzarlos.
    const orden = [...ids].sort((a, b) => Math.atan2(puntos[a].y - cy, puntos[a].x - cx) - Math.atan2(puntos[b].y - cy, puntos[b].x - cx));
    orden.forEach((i, k) => {
      const ang = -Math.PI / 2 + (2 * Math.PI * k) / ids.length;
      salida[i] = [Math.round(cx + radio * Math.cos(ang) - puntos[i].x), Math.round(cy + radio * Math.sin(ang) - puntos[i].y)];
    });
  }
  return salida;
}
