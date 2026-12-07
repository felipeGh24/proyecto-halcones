/**
 * Ilustraciones de los cuatro módulos de la plataforma (pantalla «¿A qué módulo quieres entrar?» e inicio de turno).
 * Estilo plano, misma paleta del logo: grafito, acero, cian de acento y rojo/ámbar/verde solo para el semáforo.
 * Sin degradados con id (evita choques de id cuando hay varias en la misma página).
 */

const G = "#161B22"; // grafito
const G2 = "#2A323D";
const A = "#6B7785"; // acero
const A2 = "#AAB4C0";
const FONDO = "#EEF2F6";
const CIAN = "#0891B2";
const CIAN2 = "#67D4EA";
const ROJO = "#D92D20";
const AMBAR = "#F79009";
const VERDE = "#12B76A";
const BLANCO = "#FFFFFF";

type P = { className?: string };

/** Central de Operaciones: puesto del operador con tres pantallas (mapa, cola y cifras). */
export function IlustracionModuloCentral({ className }: P) {
  return (
    <svg className={className} viewBox="0 0 520 360" role="presentation" aria-hidden="true">
      <rect width="520" height="360" rx="24" fill={FONDO} />
      {/* ventana con ciudad de noche */}
      <rect x="40" y="34" width="440" height="150" rx="14" fill="#24364D" />
      <circle cx="420" cy="66" r="14" fill="#F5E6B8" opacity=".9" />
      {[60, 92, 120, 160, 196, 236, 268, 310, 344, 380, 416, 446].map((x, i) => (
        <rect key={x} x={x} y={184 - (40 + ((i * 37) % 70))} width={26} height={40 + ((i * 37) % 70)} fill="#3A4E68" />
      ))}
      {[66, 98, 126, 166, 202, 242, 274, 316, 350, 386, 422, 452].map((x, i) =>
        [0, 1, 2].map((k) => (i + k) % 2 === 0 && <rect key={`${x}-${k}`} x={x + (k % 2) * 8} y={150 - k * 16 - ((i * 13) % 20)} width="5" height="5" rx="1" fill={k === 1 ? CIAN2 : "#F5C451"} opacity=".8" />),
      )}
      {/* escritorio */}
      <rect x="20" y="268" width="480" height="18" rx="9" fill={A} />
      <rect x="40" y="286" width="14" height="60" fill={A2} />
      <rect x="466" y="286" width="14" height="60" fill={A2} />
      {/* pantalla izquierda: mapa */}
      <g transform="translate(46 118)">
        <rect width="140" height="104" rx="10" fill={G} />
        <rect x="7" y="7" width="126" height="90" rx="5" fill="#E8EEF4" />
        <path d="M7 60 L60 30 L133 55 M40 97 L70 7 M95 97 L110 7" stroke="#F2C94C" strokeWidth="5" fill="none" />
        <path d="M30 70 Q60 64 82 40 T118 30" stroke={CIAN} strokeWidth="2.5" strokeDasharray="5 4" fill="none" />
        <circle cx="30" cy="70" r="6" fill={BLANCO} stroke={CIAN} strokeWidth="3" />
        <circle cx="118" cy="30" r="7" fill={ROJO} />
        <circle cx="92" cy="78" r="5" fill={AMBAR} />
        <circle cx="52" cy="26" r="5" fill={BLANCO} stroke={VERDE} strokeWidth="3" />
        <rect x="64" y="104" width="12" height="20" fill={G2} />
      </g>
      {/* pantalla central: cola de procedimientos */}
      <g transform="translate(196 96)">
        <rect width="150" height="126" rx="10" fill={G} />
        <rect x="7" y="7" width="136" height="112" rx="5" fill={BLANCO} />
        {[ROJO, ROJO, AMBAR, VERDE].map((c, i) => (
          <g key={i} transform={`translate(14 ${16 + i * 25})`}>
            <rect width="122" height="19" rx="4" fill="#F4F6F9" />
            <rect width="4" height="19" rx="2" fill={c} />
            <circle cx="14" cy="9.5" r="4" fill={c} />
            <rect x="24" y="5" width={60 - i * 8} height="4" rx="2" fill={G2} />
            <rect x="24" y="12" width={42 + i * 6} height="3" rx="1.5" fill={A2} />
          </g>
        ))}
        <rect x="69" y="126" width="12" height="20" fill={G2} />
      </g>
      {/* pantalla derecha: cifras */}
      <g transform="translate(356 118)">
        <rect width="120" height="104" rx="10" fill={G} />
        <rect x="7" y="7" width="106" height="90" rx="5" fill="#E8EEF4" />
        {[34, 54, 40, 66, 48].map((h, i) => (
          <rect key={i} x={18 + i * 18} y={86 - h} width="11" height={h} rx="2" fill={i === 3 ? CIAN : A} />
        ))}
        <rect x="54" y="104" width="12" height="20" fill={G2} />
      </g>
      {/* operador de espaldas con audífono */}
      <g transform="translate(232 214)">
        <path d="M-58 72 Q-56 22 0 18 Q56 22 58 72 Z" fill={G2} />
        <circle cx="0" cy="0" r="28" fill="#3B4552" />
        <path d="M-27 -4 Q0 -40 27 -4" stroke={A2} strokeWidth="5" fill="none" />
        <rect x="-33" y="-8" width="10" height="16" rx="4" fill={CIAN} />
        <path d="M-26 8 Q-22 26 -6 24" stroke={CIAN} strokeWidth="3" fill="none" />
      </g>
      {/* radio y taza */}
      <rect x="400" y="236" width="22" height="34" rx="5" fill={G} />
      <rect x="406" y="224" width="4" height="14" rx="2" fill={G} />
      <circle cx="411" cy="248" r="5" fill={CIAN2} />
      <rect x="80" y="246" width="22" height="22" rx="4" fill={BLANCO} />
      <path d="M102 252 q8 0 8 6 t-8 6" stroke={BLANCO} strokeWidth="4" fill="none" />
    </svg>
  );
}

/** Patrullero: camioneta municipal en la calle y el celular en el soporte con un despacho entrante. */
export function IlustracionModuloPatrulla({ className }: P) {
  return (
    <svg className={className} viewBox="0 0 520 360" role="presentation" aria-hidden="true">
      <rect width="520" height="360" rx="24" fill={FONDO} />
      {/* ciudad */}
      {[30, 80, 150, 210, 290, 360, 420].map((x, i) => (
        <rect key={x} x={x} y={90 + ((i * 29) % 50)} width={i % 2 ? 56 : 64} height={170 - ((i * 29) % 50)} rx="4" fill={i % 2 ? "#D5DCE4" : "#C8D1DB"} />
      ))}
      {[38, 88, 158, 218, 298, 368, 428].map((x, i) =>
        [0, 1, 2, 3].map((k) => <rect key={`${x}-${k}`} x={x + (k % 2) * 22} y={110 + ((i * 29) % 50) + Math.floor(k / 2) * 26} width="12" height="12" rx="2" fill={BLANCO} opacity=".85" />),
      )}
      {/* calle */}
      <path d="M0 258 H520 V336 a24 24 0 0 1 -24 24 H24 a24 24 0 0 1 -24 -24 Z" fill="#3B4552" />
      {[20, 120, 220, 320, 420].map((x) => (
        <rect key={x} x={x} y="318" width="60" height="6" rx="3" fill="#F2C94C" />
      ))}
      <rect x="0" y="252" width="520" height="8" fill={A2} />
      {/* camioneta */}
      <g transform="translate(26 168)">
        <ellipse cx="150" cy="128" rx="150" ry="10" fill="#000" opacity=".18" />
        <path d="M10 110 L10 74 Q12 58 30 56 L92 52 L130 18 Q138 10 152 10 L232 10 Q246 10 250 22 L262 56 L292 62 Q306 66 306 82 L306 110 Z" fill={BLANCO} stroke={G} strokeWidth="3" />
        <path d="M138 24 Q142 18 152 18 L188 18 L188 54 L104 54 Z" fill="#9FB3C8" />
        <path d="M196 18 L230 18 Q238 18 240 26 L250 54 L196 54 Z" fill="#9FB3C8" />
        <rect x="10" y="78" width="296" height="14" fill={CIAN} />
        <text x="158" y="89" textAnchor="middle" fontSize="10" fontWeight="800" fill={BLANCO} fontFamily="Inter, system-ui, sans-serif" letterSpacing="1">
          SEGURIDAD MUNICIPAL
        </text>
        {/* baliza */}
        <rect x="150" y="0" width="58" height="11" rx="5" fill={G} />
        <rect x="153" y="2" width="25" height="7" rx="3" fill={ROJO} />
        <rect x="180" y="2" width="25" height="7" rx="3" fill="#2563EB" />
        <circle cx="166" cy="-4" r="16" fill={ROJO} opacity=".18" />
        <circle cx="192" cy="-4" r="16" fill="#2563EB" opacity=".18" />
        {/* ruedas */}
        {[72, 246].map((x) => (
          <g key={x}>
            <circle cx={x} cy="110" r="24" fill={G} />
            <circle cx={x} cy="110" r="11" fill={A2} />
          </g>
        ))}
        <rect x="296" y="70" width="10" height="8" rx="2" fill="#F5C451" />
      </g>
      {/* celular con despacho */}
      <g transform="translate(366 28)">
        <rect width="122" height="214" rx="20" fill={G} />
        <rect x="8" y="14" width="106" height="188" rx="12" fill="#E8EEF4" />
        <path d="M8 120 L60 80 L114 110 M40 202 L70 14" stroke="#F2C94C" strokeWidth="6" fill="none" />
        <circle cx="62" cy="96" r="12" fill={CIAN} opacity=".25" />
        <circle cx="62" cy="96" r="6" fill={CIAN} stroke={BLANCO} strokeWidth="2" />
        <rect x="14" y="132" width="94" height="62" rx="10" fill={BLANCO} />
        <rect x="14" y="132" width="5" height="62" rx="2.5" fill={ROJO} />
        <rect x="26" y="142" width="58" height="7" rx="3" fill={ROJO} />
        <rect x="26" y="155" width="70" height="5" rx="2.5" fill={G2} />
        <rect x="26" y="174" width="70" height="13" rx="6" fill="#2563EB" />
      </g>
      <path d="M352 132 q-20 4 -26 26" stroke={CIAN} strokeWidth="3" fill="none" strokeDasharray="4 5" />
    </svg>
  );
}

/** Mapa en vivo: plano de la comuna con móviles, procedimientos, ruta y zona de calor. */
export function IlustracionModuloMapa({ className }: P) {
  return (
    <svg className={className} viewBox="0 0 520 360" role="presentation" aria-hidden="true">
      <rect width="520" height="360" rx="24" fill={FONDO} />
      <g transform="translate(60 34)">
        <path d="M30 0 L360 30 L400 292 L0 292 Z" fill={BLANCO} stroke={A2} strokeWidth="3" />
        {/* barrios */}
        <path d="M30 0 L190 14 L170 140 L14 150 Z" fill="#FDF3D7" />
        <path d="M190 14 L360 30 L374 120 L170 140 Z" fill="#DDF3EE" />
        <path d="M14 150 L170 140 L180 292 L0 292 Z" fill="#E4ECFB" />
        <path d="M170 140 L374 120 L400 292 L180 292 Z" fill="#FBE5E7" />
        {/* calles */}
        <path d="M100 6 L60 292 M250 22 L300 292 M20 90 L380 70 M6 220 L392 200" stroke="#F2C94C" strokeWidth="9" fill="none" strokeLinecap="round" />
        <path d="M20 40 L360 60 M10 180 L390 160 M160 10 L140 292 M330 30 L350 292" stroke="#E2E8F0" strokeWidth="4" fill="none" />
        {/* zona de calor */}
        <circle cx="290" cy="220" r="52" fill={ROJO} opacity=".12" />
        <circle cx="290" cy="220" r="30" fill={ROJO} opacity=".16" />
        <circle cx="290" cy="220" r="52" fill="none" stroke={G} strokeWidth="2" strokeDasharray="6 5" />
        {/* ruta */}
        <path d="M110 120 Q180 140 210 180 T290 220" stroke="#2563EB" strokeWidth="3" strokeDasharray="7 6" fill="none" />
        {/* móviles */}
        <circle cx="110" cy="120" r="11" fill={BLANCO} stroke="#2563EB" strokeWidth="5" />
        {[
          [210, 60],
          [70, 236],
          [340, 110],
        ].map(([x, y]) => (
          <circle key={x} cx={x} cy={y} r="10" fill={BLANCO} stroke={VERDE} strokeWidth="5" />
        ))}
        {/* procedimientos */}
        <circle cx="290" cy="220" r="12" fill={ROJO} stroke={BLANCO} strokeWidth="3" />
        <circle cx="150" cy="60" r="9" fill={AMBAR} stroke={BLANCO} strokeWidth="3" />
        <circle cx="240" cy="270" r="8" fill={VERDE} stroke={BLANCO} strokeWidth="3" />
        {/* lugar GAMA */}
        <circle cx="40" cy="70" r="15" fill={BLANCO} stroke={A2} strokeWidth="2" />
        <path d="M31 77 h18 M33 74 v-9 M38 74 v-9 M43 74 v-9 M47 74 v-9 M30 65 l10 -6 l10 6 z" stroke={G} strokeWidth="2" fill="none" />
      </g>
      {/* pin grande */}
      <g transform="translate(420 40)">
        <path d="M30 0 C13 0 0 13 0 30 C0 52 30 80 30 80 C30 80 60 52 60 30 C60 13 47 0 30 0 Z" fill={G} />
        <circle cx="30" cy="30" r="12" fill={CIAN2} />
      </g>
    </svg>
  );
}

/** Análisis de eventos: informe con gráficos, cuadro de calor y lupa. */
export function IlustracionModuloAnalisis({ className }: P) {
  return (
    <svg className={className} viewBox="0 0 520 360" role="presentation" aria-hidden="true">
      <rect width="520" height="360" rx="24" fill={FONDO} />
      {/* hoja de fondo */}
      <rect x="250" y="40" width="200" height="260" rx="12" fill={BLANCO} stroke={A2} strokeWidth="2" transform="rotate(6 350 170)" />
      {/* informe */}
      <g transform="translate(70 30)">
        <rect width="260" height="300" rx="14" fill={BLANCO} stroke={A2} strokeWidth="2" />
        <rect x="20" y="20" width="36" height="36" rx="8" fill={G} />
        <path d="M27 44 q8 -16 22 -10 q-6 2 -8 8" stroke={CIAN2} strokeWidth="3" fill="none" />
        <rect x="66" y="24" width="120" height="9" rx="4" fill={G} />
        <rect x="66" y="40" width="80" height="6" rx="3" fill={A2} />
        {/* cifras */}
        {[0, 1, 2].map((i) => (
          <g key={i} transform={`translate(${20 + i * 78} 72)`}>
            <rect width="68" height="48" rx="8" fill="#F4F6F9" />
            <rect x="10" y="12" width={i === 1 ? 30 : 40} height="11" rx="3" fill={i === 1 ? ROJO : G} />
            <rect x="10" y="30" width="46" height="5" rx="2.5" fill={A2} />
          </g>
        ))}
        {/* barras */}
        {[60, 92, 74, 118, 84, 100, 70].map((h, i) => (
          <rect key={i} x={26 + i * 30} y={250 - h} width="18" height={h} rx="3" fill={i === 3 ? CIAN : A} />
        ))}
        <path d="M24 196 L56 176 L86 186 L116 150 L146 164 L176 138 L206 150" stroke={ROJO} strokeWidth="3" fill="none" strokeLinejoin="round" />
        <rect x="20" y="256" width="220" height="3" rx="1.5" fill={A2} />
        <rect x="20" y="270" width="150" height="6" rx="3" fill={A2} />
      </g>
      {/* cuadro de calor día × hora */}
      <g transform="translate(306 72)">
        <rect width="150" height="112" rx="12" fill={BLANCO} stroke={A2} strokeWidth="2" />
        {Array.from({ length: 5 }).map((_, f) =>
          Array.from({ length: 7 }).map((__, c) => {
            const v = ((f * 7 + c * 3) % 9) / 8;
            return <rect key={`${f}-${c}`} x={14 + c * 18} y={14 + f * 18} width="15" height="15" rx="3" fill={CIAN} opacity={0.15 + v * 0.85} />;
          }),
        )}
      </g>
      {/* lupa */}
      <g transform="translate(330 196)">
        <circle cx="50" cy="50" r="42" fill={BLANCO} stroke={G} strokeWidth="10" />
        <circle cx="50" cy="50" r="30" fill={CIAN2} opacity=".25" />
        <path d="M38 62 L48 44 L58 54 L68 36" stroke={G} strokeWidth="5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <rect x="82" y="80" width="56" height="18" rx="9" fill={G} transform="rotate(45 82 80)" />
      </g>
    </svg>
  );
}
