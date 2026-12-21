/**
 * Sirena de emergencia hecha con Web Audio (sin archivos): barrido «wail» de 600 a 1.450 Hz con dos osciladores,
 * fuerte y reconocible. El navegador solo deja sonar audio después de un toque del usuario, así que el contexto se
 * desbloquea con el primer toque en la app y se reutiliza.
 */
let ctx: AudioContext | null = null;

function contexto(): AudioContext | null {
  try {
    if (!ctx) {
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return null;
      ctx = new Ctx();
    }
    if (ctx.state === "suspended") void ctx.resume().catch(() => undefined);
    return ctx;
  } catch {
    return null;
  }
}

if (typeof window !== "undefined") {
  const desbloquear = () => {
    const c = contexto();
    if (c) {
      // Un sonido mudo para que iOS/Android habiliten el audio de la página.
      const o = c.createOscillator();
      const g = c.createGain();
      g.gain.value = 0.0001;
      o.connect(g).connect(c.destination);
      o.start();
      o.stop(c.currentTime + 0.01);
    }
    window.removeEventListener("pointerdown", desbloquear);
    window.removeEventListener("keydown", desbloquear);
  };
  window.addEventListener("pointerdown", desbloquear);
  window.addEventListener("keydown", desbloquear);
}

/** Suena la sirena durante `segundos` (por defecto 3,5 s: dos ciclos y medio). */
export function sonarSirena(segundos = 3.5, volumen = 0.35) {
  const c = contexto();
  if (!c) return;
  try {
    const t0 = c.currentTime + 0.02;
    const fin = t0 + segundos;
    const salida = c.createGain();
    salida.gain.setValueAtTime(0.0001, t0);
    salida.gain.exponentialRampToValueAtTime(volumen, t0 + 0.08);
    salida.gain.setValueAtTime(volumen, fin - 0.15);
    salida.gain.exponentialRampToValueAtTime(0.0001, fin);
    const filtro = c.createBiquadFilter();
    filtro.type = "lowpass";
    filtro.frequency.value = 3200;
    filtro.connect(salida).connect(c.destination);
    const ciclo = 1.4; // subida 0,7 s y bajada 0,7 s
    for (const [tipo, desfase] of [
      ["sawtooth", 0],
      ["square", 6],
    ] as const) {
      const o = c.createOscillator();
      o.type = tipo;
      o.detune.value = desfase;
      o.frequency.setValueAtTime(600, t0);
      for (let t = t0; t < fin; t += ciclo) {
        o.frequency.linearRampToValueAtTime(1450, Math.min(fin, t + ciclo / 2));
        o.frequency.linearRampToValueAtTime(600, Math.min(fin, t + ciclo));
      }
      const g = c.createGain();
      g.gain.value = tipo === "square" ? 0.35 : 0.65;
      o.connect(g).connect(filtro);
      o.start(t0);
      o.stop(fin + 0.05);
    }
  } catch {
    /* sin audio */
  }
}

/** Vibración larga de emergencia (si el celular la permite). */
export function vibrarEmergencia() {
  try {
    navigator.vibrate?.([800, 200, 800, 200, 800, 200, 1500]);
  } catch {
    /* sin vibración */
  }
}

/**
 * Tono de «Solicitar apoyo» (elegido por la municipalidad, n.º 45): pitidos graves «tut-tut» de 330 Hz,
 * 0,18 s encendido y 0,12 s apagado, durante 3 segundos. Lleva armónicos para que se oiga en parlantes de celular.
 */
export function sonarTutGrave(segundos = 3, volumen = 0.5) {
  const c = contexto();
  if (!c) return;
  try {
    const t0 = c.currentTime + 0.02;
    const salida = c.createGain();
    salida.gain.value = volumen;
    const filtro = c.createBiquadFilter();
    filtro.type = "lowpass";
    filtro.frequency.value = 2500;
    // Saturación suave (como el archivo de muestra): más presencia sin subir el volumen.
    const sat = c.createWaveShaper();
    const curva = new Float32Array(1024);
    for (let i = 0; i < curva.length; i++) curva[i] = Math.tanh(1.6 * ((i / (curva.length - 1)) * 2 - 1)) / Math.tanh(1.6);
    sat.curve = curva;
    filtro.connect(sat).connect(salida).connect(c.destination);
    const pulso = c.createGain();
    pulso.gain.setValueAtTime(0, t0);
    for (let t = 0; t < segundos - 0.05; t += 0.3) {
      pulso.gain.setValueAtTime(0, t0 + t);
      pulso.gain.linearRampToValueAtTime(1, t0 + t + 0.006);
      pulso.gain.setValueAtTime(1, t0 + t + 0.15);
      pulso.gain.linearRampToValueAtTime(0, t0 + t + 0.18);
    }
    pulso.connect(filtro);
    for (const [tipo, nivel] of [
      ["sawtooth", 0.5],
      ["square", 0.35],
      ["sine", 0.4],
    ] as const) {
      const o = c.createOscillator();
      o.type = tipo;
      o.frequency.value = 330;
      const g = c.createGain();
      g.gain.value = nivel;
      o.connect(g).connect(pulso);
      o.start(t0);
      o.stop(t0 + segundos);
    }
  } catch {
    /* sin audio */
  }
}

/** Vibración de «Solicitar apoyo»: sigue el ritmo de los pitidos durante 3 s, más larga y fuerte que la de un aviso. */
export function vibrarApoyo() {
  try {
    navigator.vibrate?.(Array.from({ length: 10 }, () => [260, 60]).flat());
  } catch {
    /* sin vibración */
  }
}
