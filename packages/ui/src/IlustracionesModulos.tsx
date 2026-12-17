import { useId } from "react";

/**
 * Ilustraciones de los cuatro módulos (pantalla «¿A qué módulo quieres entrar?», inicio de turno y Central).
 * Estilo «hora azul»: cada módulo tiene su color (Central azul, Patrullero ámbar, Mapa esmeralda, Análisis violeta),
 * con degradados y luces suaves. Los id de degradados y filtros salen de useId, así no chocan si hay varias en la página.
 */

type P = { className?: string };

/** Colores de cada módulo, para usar también en tarjetas y botones. */
export const COLOR_MODULO = {
  central: { base: "#2F6BFF", claro: "#DCE7FF", oscuro: "#1E3A8A" },
  patrulla: { base: "#F59E0B", claro: "#FEF3C7", oscuro: "#92400E" },
  mapa: { base: "#10B981", claro: "#D1FAE5", oscuro: "#065F46" },
  analisis: { base: "#8B5CF6", claro: "#EDE9FE", oscuro: "#4C1D95" },
} as const;

const CIAN = "#22D3EE";
const ROJO = "#EF4444";
const AMBAR = "#FBBF24";
const VERDE = "#22C55E";
const BLANCO = "#FFFFFF";

function useIds(...nombres: string[]) {
  const base = useId().replace(/:/g, "");
  return Object.fromEntries(nombres.map((n) => [n, `${base}-${n}`])) as Record<string, string>;
}
const url = (id: string) => `url(#${id})`;

/** Central de Operaciones: sala de noche con muro de pantallas (mapa, cola y cifras) y el operador con audífonos. */
export function IlustracionModuloCentral({ className }: P) {
  const id = useIds("clip", "fondo", "pantalla", "brillo", "mesa", "luz", "barra", "ciudad");
  return (
    <svg className={className} viewBox="0 0 520 360" role="presentation" aria-hidden="true">
      <defs>
        <clipPath id={id.clip}>
          <rect width="520" height="360" rx="24" />
        </clipPath>
        <linearGradient id={id.fondo} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0A1430" />
          <stop offset="1" stopColor="#1C2F78" />
        </linearGradient>
        <linearGradient id={id.ciudad} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#2B3F95" />
          <stop offset="1" stopColor="#16245E" />
        </linearGradient>
        <linearGradient id={id.pantalla} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#123A7A" />
          <stop offset="1" stopColor="#0B2253" />
        </linearGradient>
        <linearGradient id={id.mesa} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#334A9C" />
          <stop offset="1" stopColor="#1A2766" />
        </linearGradient>
        <linearGradient id={id.barra} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={CIAN} />
          <stop offset="1" stopColor="#2F6BFF" />
        </linearGradient>
        <radialGradient id={id.luz} cx=".5" cy=".5" r=".5">
          <stop offset="0" stopColor="#3B82F6" stopOpacity=".55" />
          <stop offset="1" stopColor="#3B82F6" stopOpacity="0" />
        </radialGradient>
        <filter id={id.brillo} x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="10" />
        </filter>
      </defs>
      <g clipPath={url(id.clip)}>
        <rect width="520" height="360" fill={url(id.fondo)} />
        {/* ventanal con ciudad */}
        <circle cx="446" cy="52" r="16" fill="#FDE68A" />
        <circle cx="446" cy="52" r="30" fill="#FDE68A" opacity=".18" />
        {[0, 34, 62, 104, 140, 176, 214, 252, 292, 330, 366, 404, 440, 474].map((x, i) => {
          const h = 46 + ((i * 41) % 64);
          return (
            <g key={x}>
              <rect x={x} y={130 - h} width={30} height={h} fill={url(id.ciudad)} />
              {[0, 1, 2].map((f) => (
                <rect key={f} x={x + 6 + (f % 2) * 11} y={130 - h + 10 + f * 13} width="6" height="6" rx="1" fill={(i + f) % 3 ? "#FCD34D" : "#60A5FA"} opacity={(i + f) % 4 ? 0.9 : 0.35} />
              ))}
            </g>
          );
        })}
        {/* resplandor del muro de pantallas */}
        <ellipse cx="260" cy="168" rx="240" ry="90" fill={url(id.luz)} />
        {/* muro de pantallas */}
        {[
          { x: 34, w: 140 },
          { x: 190, w: 140 },
          { x: 346, w: 140 },
        ].map((s) => (
          <g key={s.x}>
            <rect x={s.x - 6} y={102} width={s.w + 12} height={112} rx="12" fill="#081029" />
            <rect x={s.x} y={108} width={s.w} height={100} rx="8" fill={url(id.pantalla)} />
          </g>
        ))}
        {/* pantalla 1: mapa */}
        <g>
          <path d="M40 120 L104 114 L110 160 L44 168Z" fill="#1D4ED8" opacity=".55" />
          <path d="M104 114 L168 112 L168 150 L110 160Z" fill="#0E7490" opacity=".6" />
          <path d="M44 168 L110 160 L118 204 L40 204Z" fill="#6D28D9" opacity=".45" />
          <path d="M110 160 L168 150 L168 204 L118 204Z" fill="#047857" opacity=".55" />
          <path d="M34 150 L174 136 M98 108 L122 208 M34 186 L174 176" stroke="#93C5FD" strokeWidth="3" opacity=".8" />
          <path d="M60 182 C 80 160, 100 150, 136 132" stroke={CIAN} strokeWidth="3" strokeDasharray="6 5" fill="none" />
          <circle cx="136" cy="132" r="12" fill={ROJO} opacity=".3" />
          <circle cx="136" cy="132" r="6" fill={ROJO} />
          <circle cx="60" cy="182" r="6" fill={CIAN} stroke={BLANCO} strokeWidth="2" />
          <circle cx="150" cy="186" r="5" fill="#60A5FA" stroke={BLANCO} strokeWidth="2" />
        </g>
        {/* pantalla 2: cola con semáforo */}
        {[ROJO, AMBAR, ROJO, VERDE, AMBAR].map((c, i) => (
          <g key={i} transform={`translate(200 ${118 + i * 17})`}>
            <rect width="120" height="13" rx="4" fill={BLANCO} opacity={i === 0 ? 0.22 : 0.1} />
            <circle cx="9" cy="6.5" r="4" fill={c} />
            <rect x="18" y="3.5" width={50 + ((i * 23) % 36)} height="6" rx="3" fill="#BFDBFE" opacity=".85" />
          </g>
        ))}
        {/* pantalla 3: cifras */}
        {[38, 58, 46, 72, 62, 84].map((h, i) => (
          <rect key={i} x={360 + i * 19} y={198 - h} width="12" height={h} rx="3" fill={url(id.barra)} />
        ))}
        <path d="M358 150 L380 140 L398 146 L418 124 L438 130 L466 112" stroke={AMBAR} strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="466" cy="112" r="4" fill={AMBAR} />
        {/* mesa */}
        <path d="M0 262 L520 262 L520 360 L0 360Z" fill="#0A1233" />
        <path d="M18 246 L502 246 L520 266 L0 266Z" fill={url(id.mesa)} />
        <rect x="0" y="264" width="520" height="6" fill="#4F6BD8" opacity=".5" />
        {/* teclado, taza y radio */}
        <rect x="190" y="232" width="120" height="16" rx="4" fill="#24356F" />
        <rect x="196" y="236" width="108" height="8" rx="2" fill="#3B4F98" />
        <rect x="380" y="220" width="26" height="28" rx="5" fill="#F97316" />
        <path d="M406 226 q12 2 0 14" stroke="#F97316" strokeWidth="4" fill="none" />
        <rect x="96" y="206" width="22" height="42" rx="5" fill="#1F2A5C" />
        <rect x="100" y="212" width="14" height="10" rx="2" fill={VERDE} />
        <rect x="104" y="196" width="4" height="12" rx="2" fill="#1F2A5C" />
        {/* operador (de espaldas) */}
        <path d="M200 360 C 200 300, 220 276, 262 276 C 304 276, 324 300, 324 360Z" fill="#0F1A45" />
        <path d="M206 360 C 208 312, 226 290, 262 290 C 298 290, 316 312, 318 360Z" fill="#2F6BFF" />
        <circle cx="262" cy="246" r="30" fill="#2A1E1B" />
        <path d="M232 246 a30 30 0 0 1 60 0" stroke="#0A1233" strokeWidth="6" fill="none" />
        <rect x="224" y="238" width="12" height="22" rx="5" fill="#0A1233" />
        <rect x="288" y="238" width="12" height="22" rx="5" fill="#0A1233" />
        <path d="M230 256 q-8 18 14 22" stroke="#0A1233" strokeWidth="3" fill="none" />
        <circle cx="245" cy="278" r="4" fill={CIAN} />
        <circle cx="245" cy="278" r="10" fill={CIAN} opacity=".25" filter={url(id.brillo)} />
      </g>
    </svg>
  );
}

/** Patrullero: móvil municipal al atardecer, con balizas encendidas, y el celular con el despacho. */
export function IlustracionModuloPatrulla({ className }: P) {
  const id = useIds("clip", "cielo", "sol", "lejos", "cerca", "carro", "vidrio", "foco", "brillo", "pantalla");
  return (
    <svg className={className} viewBox="0 0 520 360" role="presentation" aria-hidden="true">
      <defs>
        <clipPath id={id.clip}>
          <rect width="520" height="360" rx="24" />
        </clipPath>
        <linearGradient id={id.cielo} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1E1B4B" />
          <stop offset=".45" stopColor="#6D28D9" />
          <stop offset=".75" stopColor="#F97316" />
          <stop offset="1" stopColor="#FDBA74" />
        </linearGradient>
        <radialGradient id={id.sol} cx=".5" cy=".5" r=".5">
          <stop offset="0" stopColor="#FEF08A" />
          <stop offset=".4" stopColor="#FDBA74" stopOpacity=".8" />
          <stop offset="1" stopColor="#FB923C" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={id.lejos} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#7C3AED" />
          <stop offset="1" stopColor="#4C1D95" />
        </linearGradient>
        <linearGradient id={id.cerca} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#3B1A78" />
          <stop offset="1" stopColor="#1E1046" />
        </linearGradient>
        <linearGradient id={id.carro} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFFFFF" />
          <stop offset="1" stopColor="#DCE3EE" />
        </linearGradient>
        <linearGradient id={id.vidrio} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#93C5FD" />
          <stop offset="1" stopColor="#1E3A8A" />
        </linearGradient>
        <linearGradient id={id.foco} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#FEF9C3" stopOpacity=".85" />
          <stop offset="1" stopColor="#FEF9C3" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={id.pantalla} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0F172A" />
          <stop offset="1" stopColor="#1E293B" />
        </linearGradient>
        <filter id={id.brillo} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="9" />
        </filter>
      </defs>
      <g clipPath={url(id.clip)}>
        <rect width="520" height="360" fill={url(id.cielo)} />
        <circle cx="150" cy="214" r="120" fill={url(id.sol)} />
        <circle cx="150" cy="214" r="34" fill="#FEF08A" opacity=".95" />
        {/* ciudad lejana y cercana */}
        {[0, 40, 70, 118, 150, 196, 236, 268, 318, 352, 398, 436, 470].map((x, i) => {
          const h = 50 + ((i * 29) % 56);
          return <rect key={x} x={x} y={232 - h} width={34} height={h} fill={url(id.lejos)} opacity=".85" />;
        })}
        {[-10, 60, 128, 212, 296, 368, 440].map((x, i) => {
          const h = 64 + ((i * 37) % 50);
          return (
            <g key={x}>
              <rect x={x} y={244 - h} width={60} height={h} rx="3" fill={url(id.cerca)} />
              {[0, 1, 2, 3].map((f) => (
                <rect key={f} x={x + 10 + (f % 2) * 24} y={244 - h + 12 + Math.floor(f / 2) * 18} width="10" height="9" rx="1.5" fill="#FCD34D" opacity={(i + f) % 3 ? 0.95 : 0.3} />
              ))}
            </g>
          );
        })}
        {/* calle */}
        <rect y="244" width="520" height="116" fill="#1B1E33" />
        <rect y="244" width="520" height="8" fill="#2E3356" />
        {[20, 120, 220, 320, 420].map((x) => (
          <rect key={x} x={x} y="318" width="56" height="7" rx="3.5" fill={AMBAR} />
        ))}
        {[0, 1, 2].map((i) => (
          <rect key={i} x={30 + i * 14} y={262 + i * 14} width={60 - i * 12} height="3" rx="1.5" fill={BLANCO} opacity=".35" />
        ))}
        {/* haz de los focos */}
        <path d="M352 276 L520 252 L520 316 Z" fill={url(id.foco)} />
        {/* balizas con resplandor */}
        <ellipse cx="232" cy="190" rx="30" ry="18" fill={ROJO} opacity=".7" filter={url(id.brillo)} />
        <ellipse cx="276" cy="190" rx="30" ry="18" fill="#3B82F6" opacity=".75" filter={url(id.brillo)} />
        {/* móvil */}
        <ellipse cx="250" cy="304" rx="140" ry="10" fill="#000" opacity=".35" />
        <path d="M118 270 C 118 250, 132 242, 150 240 L 196 236 L 222 206 C 228 200, 236 198, 246 198 L 318 198 C 330 198, 338 202, 344 210 L 366 238 L 378 242 C 392 246, 398 256, 398 270 L 398 286 C 398 292, 394 296, 388 296 L 128 296 C 122 296, 118 292, 118 286 Z" fill={url(id.carro)} />
        <path d="M230 210 C 234 205, 240 204, 246 204 L 282 204 L 282 236 L 206 236 Z" fill={url(id.vidrio)} />
        <path d="M290 204 L 318 204 C 326 204, 332 207, 336 212 L 356 236 L 290 236 Z" fill={url(id.vidrio)} />
        <rect x="118" y="256" width="280" height="14" fill="#2F6BFF" />
        <rect x="118" y="270" width="280" height="5" fill={CIAN} />
        <text x="258" y="267" textAnchor="middle" fontSize="9" fontWeight="800" fill={BLANCO} fontFamily="Inter, system-ui, sans-serif" letterSpacing="1.2">
          SEGURIDAD MUNICIPAL
        </text>
        <rect x="380" y="246" width="16" height="9" rx="3" fill="#FEF9C3" />
        <rect x="120" y="248" width="10" height="9" rx="3" fill={ROJO} />
        <rect x="222" y="188" width="64" height="11" rx="5" fill="#E2E8F0" />
        <rect x="224" y="189" width="29" height="9" rx="4" fill={ROJO} />
        <rect x="255" y="189" width="29" height="9" rx="4" fill="#3B82F6" />
        {[170, 342].map((cx) => (
          <g key={cx}>
            <circle cx={cx} cy="296" r="22" fill="#0F172A" />
            <circle cx={cx} cy="296" r="11" fill="#94A3B8" />
            <circle cx={cx} cy="296" r="4" fill="#0F172A" />
          </g>
        ))}
        {/* celular con el despacho */}
        <g transform="rotate(6 450 130)">
          <rect x="404" y="40" width="96" height="176" rx="16" fill="#0B1020" />
          <rect x="410" y="48" width="84" height="160" rx="11" fill={url(id.pantalla)} />
          <rect x="416" y="60" width="72" height="62" rx="8" fill="#1D4ED8" />
          <path d="M420 108 L440 92 L456 100 L484 74" stroke={CIAN} strokeWidth="3" fill="none" strokeLinecap="round" />
          <circle cx="484" cy="74" r="5" fill={ROJO} />
          <rect x="416" y="130" width="72" height="44" rx="8" fill={AMBAR} />
          <rect x="423" y="138" width="44" height="6" rx="3" fill="#78350F" />
          <rect x="423" y="150" width="56" height="5" rx="2.5" fill="#92400E" opacity=".7" />
          <rect x="423" y="160" width="36" height="5" rx="2.5" fill="#92400E" opacity=".7" />
          <rect x="416" y="182" width="72" height="18" rx="9" fill={VERDE} />
          <rect x="434" y="189" width="36" height="4" rx="2" fill={BLANCO} />
        </g>
      </g>
    </svg>
  );
}

/** Mapa en vivo: plano de la comuna con las unidades vecinales de colores, móviles con su recorrido y un procedimiento. */
export function IlustracionModuloMapa({ className }: P) {
  const id = useIds("clip", "fondo", "luz", "pin", "brillo", "sombra");
  const zonas = ["#FDE68A", "#A7F3D0", "#BFDBFE", "#FBCFE8", "#DDD6FE", "#FECACA", "#99F6E4", "#FED7AA", "#C7D2FE"];
  return (
    <svg className={className} viewBox="0 0 520 360" role="presentation" aria-hidden="true">
      <defs>
        <clipPath id={id.clip}>
          <rect width="520" height="360" rx="24" />
        </clipPath>
        <linearGradient id={id.fondo} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#064E3B" />
          <stop offset="1" stopColor="#0F766E" />
        </linearGradient>
        <radialGradient id={id.luz} cx=".5" cy=".5" r=".5">
          <stop offset="0" stopColor="#34D399" stopOpacity=".5" />
          <stop offset="1" stopColor="#34D399" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={id.pin} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FB7185" />
          <stop offset="1" stopColor="#E11D48" />
        </linearGradient>
        <filter id={id.brillo} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="6" />
        </filter>
        <filter id={id.sombra} x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="12" />
        </filter>
      </defs>
      <g clipPath={url(id.clip)}>
        <rect width="520" height="360" fill={url(id.fondo)} />
        <circle cx="430" cy="40" r="180" fill={url(id.luz)} />
        {[0, 1, 2, 3, 4, 5, 6].map((i) => (
          <path key={i} d={`M${-40 + i * 90} 0 L${40 + i * 90} 360`} stroke="#34D399" strokeOpacity=".12" strokeWidth="1" />
        ))}
        {/* plano inclinado */}
        <g transform="translate(260 196) skewX(-14) scale(1 .78) translate(-200 -150)">
          <rect x="6" y="14" width="400" height="300" rx="18" fill="#022C22" opacity=".5" filter={url(id.sombra)} />
          <rect width="400" height="300" rx="16" fill="#F8FAFC" />
          {zonas.map((c, i) => {
            const x = (i % 3) * 133;
            const y = Math.floor(i / 3) * 100;
            return <rect key={i} x={x + 4} y={y + 4} width="125" height="92" rx="10" fill={c} />;
          })}
          {/* avenidas */}
          <path d="M0 100 L400 100 M0 200 L400 200 M133 0 L133 300 M266 0 L266 300" stroke={BLANCO} strokeWidth="10" />
          <path d="M0 260 C 120 230, 220 140, 400 40" stroke={AMBAR} strokeWidth="12" fill="none" />
          <path d="M0 260 C 120 230, 220 140, 400 40" stroke="#FEF3C7" strokeWidth="2" strokeDasharray="10 10" fill="none" />
          {/* recorrido de un móvil */}
          <path d="M40 60 C 90 90, 110 150, 200 160 S 300 210, 330 250" stroke="#2563EB" strokeWidth="5" strokeDasharray="2 10" strokeLinecap="round" fill="none" />
        </g>
        {/* procedimiento con pulso */}
        <circle cx="300" cy="204" r="44" fill={ROJO} opacity=".12" />
        <circle cx="300" cy="204" r="28" fill={ROJO} opacity=".2" />
        <circle cx="300" cy="204" r="10" fill={ROJO} stroke={BLANCO} strokeWidth="3" />
        {/* móviles */}
        {[
          { x: 168, y: 124, c: "#2563EB" },
          { x: 370, y: 268, c: "#2563EB" },
          { x: 214, y: 270, c: VERDE },
          { x: 404, y: 142, c: VERDE },
        ].map((m) => (
          <g key={`${m.x}-${m.y}`}>
            <circle cx={m.x} cy={m.y} r="16" fill={m.c} opacity=".35" filter={url(id.brillo)} />
            <circle cx={m.x} cy={m.y} r="11" fill={BLANCO} />
            <circle cx={m.x} cy={m.y} r="7" fill={m.c} />
          </g>
        ))}
        {/* pin grande */}
        <g transform="translate(392 56)">
          <ellipse cx="22" cy="78" rx="16" ry="5" fill="#022C22" opacity=".45" />
          <path d="M22 0 C 40 0, 52 13, 52 30 C 52 50, 30 66, 22 76 C 14 66, -8 50, -8 30 C -8 13, 4 0, 22 0Z" fill={url(id.pin)} />
          <circle cx="22" cy="29" r="11" fill={BLANCO} />
        </g>
      </g>
    </svg>
  );
}

/** Análisis de eventos: informes con barras, tendencia, mapa de calor por hora y lupa. */
export function IlustracionModuloAnalisis({ className }: P) {
  const id = useIds("clip", "fondo", "luz", "barra", "barra2", "area", "lente", "sombra");
  const calor = ["#FEF3C7", "#FDE68A", "#FBBF24", "#F97316", "#EF4444", "#BE123C"];
  return (
    <svg className={className} viewBox="0 0 520 360" role="presentation" aria-hidden="true">
      <defs>
        <clipPath id={id.clip}>
          <rect width="520" height="360" rx="24" />
        </clipPath>
        <linearGradient id={id.fondo} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#2E1065" />
          <stop offset="1" stopColor="#7C3AED" />
        </linearGradient>
        <radialGradient id={id.luz} cx=".5" cy=".5" r=".5">
          <stop offset="0" stopColor="#F0ABFC" stopOpacity=".45" />
          <stop offset="1" stopColor="#F0ABFC" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={id.barra} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#A78BFA" />
          <stop offset="1" stopColor="#6D28D9" />
        </linearGradient>
        <linearGradient id={id.barra2} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={CIAN} />
          <stop offset="1" stopColor="#2563EB" />
        </linearGradient>
        <linearGradient id={id.area} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FB7185" stopOpacity=".45" />
          <stop offset="1" stopColor="#FB7185" stopOpacity="0" />
        </linearGradient>
        <radialGradient id={id.lente} cx=".35" cy=".35" r=".7">
          <stop offset="0" stopColor="#CFFAFE" stopOpacity=".95" />
          <stop offset="1" stopColor="#67E8F9" stopOpacity=".35" />
        </radialGradient>
        <filter id={id.sombra} x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="10" />
        </filter>
      </defs>
      <g clipPath={url(id.clip)}>
        <rect width="520" height="360" fill={url(id.fondo)} />
        <circle cx="90" cy="60" r="190" fill={url(id.luz)} />
        {/* hoja de atrás: mapa de calor */}
        <g transform="rotate(5 380 150)">
          <rect x="292" y="56" width="190" height="178" rx="16" fill="#1E0B4B" opacity=".5" filter={url(id.sombra)} />
          <rect x="286" y="48" width="190" height="178" rx="16" fill={BLANCO} />
          <rect x="304" y="66" width="90" height="10" rx="5" fill="#4C1D95" />
          {Array.from({ length: 6 * 7 }, (_, i) => {
            const f = Math.floor(i / 7);
            const c = i % 7;
            const v = (f * 3 + c * 5 + ((f * c) % 4)) % 6;
            return <rect key={i} x={304 + c * 22} y={90 + f * 21} width="18" height="17" rx="4" fill={calor[v]} />;
          })}
        </g>
        {/* hoja principal: barras y tendencia */}
        <rect x="46" y="84" width="270" height="222" rx="18" fill="#1E0B4B" opacity=".5" filter={url(id.sombra)} />
        <rect x="40" y="76" width="270" height="222" rx="18" fill={BLANCO} />
        <rect x="60" y="96" width="24" height="24" rx="7" fill="#EDE9FE" />
        <path d="M66 112 l5 -6 5 3 5 -7" stroke="#7C3AED" strokeWidth="2.5" fill="none" strokeLinecap="round" />
        <rect x="92" y="98" width="110" height="9" rx="4.5" fill="#1F2937" />
        <rect x="92" y="112" width="70" height="7" rx="3.5" fill="#9CA3AF" />
        {/* cifras */}
        {[
          { x: 60, c: "#7C3AED" },
          { x: 140, c: "#0EA5E9" },
          { x: 220, c: "#F43F5E" },
        ].map((k) => (
          <g key={k.x}>
            <rect x={k.x} y="132" width="72" height="34" rx="9" fill="#F5F3FF" />
            <rect x={k.x + 8} y="140" width="34" height="9" rx="4" fill={k.c} />
            <rect x={k.x + 8} y="154" width="50" height="5" rx="2.5" fill="#C4B5FD" />
          </g>
        ))}
        {/* barras */}
        <path d="M60 284 L290 284" stroke="#E5E7EB" strokeWidth="2" />
        {[44, 70, 52, 88, 64, 100, 78, 92].map((h, i) => (
          <rect key={i} x={66 + i * 27} y={282 - h} width="17" height={h} rx="5" fill={i % 2 ? url(id.barra2) : url(id.barra)} />
        ))}
        {/* tendencia */}
        <path d="M66 232 L93 214 L120 222 L147 196 L174 204 L201 178 L228 186 L262 160 L290 160 L290 284 L66 284Z" fill={url(id.area)} />
        <path d="M66 232 L93 214 L120 222 L147 196 L174 204 L201 178 L228 186 L262 160" stroke="#F43F5E" strokeWidth="3.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="262" cy="160" r="6" fill="#F43F5E" stroke={BLANCO} strokeWidth="2.5" />
        {/* dona */}
        <g transform="translate(430 280)">
          <circle r="40" fill="#1E0B4B" opacity=".35" />
          <circle r="30" fill="none" stroke="#F5F3FF" strokeWidth="14" />
          <circle r="30" fill="none" stroke={AMBAR} strokeWidth="14" strokeDasharray="70 189" transform="rotate(-90)" />
          <circle r="30" fill="none" stroke={CIAN} strokeWidth="14" strokeDasharray="56 189" strokeDashoffset="-70" transform="rotate(-90)" />
          <circle r="30" fill="none" stroke="#F43F5E" strokeWidth="14" strokeDasharray="40 189" strokeDashoffset="-126" transform="rotate(-90)" />
        </g>
        {/* lupa */}
        <g transform="translate(330 172)">
          <path d="M44 44 L80 80" stroke="#0F172A" strokeWidth="14" strokeLinecap="round" />
          <path d="M44 44 L80 80" stroke={AMBAR} strokeWidth="6" strokeLinecap="round" />
          <circle r="42" fill={url(id.lente)} stroke="#0F172A" strokeWidth="9" />
          <path d="M-20 10 L-6 -4 L6 4 L22 -16" stroke="#6D28D9" strokeWidth="4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M-22 -22 a30 30 0 0 1 22 -10" stroke={BLANCO} strokeWidth="5" fill="none" strokeLinecap="round" opacity=".9" />
        </g>
      </g>
    </svg>
  );
}
