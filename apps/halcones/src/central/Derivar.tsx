import { useState } from "react";
import { hora, INSTITUCIONES, institucionesSugeridas, MEDIOS, nombreDerivacion, obtenerCliente, puede, textoDerivacion, type Institucion, type MedioDerivacion, type Procedimiento } from "@plataforma/datos";
import { avisar, Boton, Campo, Insignia, Modal, Segmentos, TextoParaCompartir, useUsuario } from "@plataforma/ui";

const ORDEN: Institucion[] = ["carabineros", "samu", "bomberos", "pdi", "otra"];

/**
 * Derivar un procedimiento a Carabineros, PDI, SAMU, Bomberos u otra institución:
 * la ficha queda lista para leer o enviar, y la derivación queda registrada con hora y referencia.
 */
export function BloqueDerivar({ p }: { p: Procedimiento }) {
  const usuario = useUsuario();
  const [abierta, setAbierta] = useState<Institucion | null>(null);
  const sugeridas = institucionesSugeridas(p.claveNumero);
  const hechas = p.derivaciones ?? [];
  const puedeDerivar = puede(usuario.rol, "crear_procedimiento");

  return (
    <div className="detalle__bloque">
      <h3>Derivar a otra institución</h3>
      {hechas.length > 0 && (
        <ul className="derivaciones">
          {hechas.map((d, i) => (
            <li key={i}>
              <Insignia tono="info" punto>
                {nombreDerivacion(d)}
              </Insignia>
              <span className="pequeno texto-2">
                {hora(d.en)} · {MEDIOS[d.medio].toLowerCase()} · {d.porNombre}
                {d.referencia ? ` · ref. ${d.referencia}` : ""}
              </span>
              {d.nota && <span className="pequeno">{d.nota}</span>}
            </li>
          ))}
        </ul>
      )}
      {puedeDerivar && (
        <div className="derivar__botones" role="group" aria-label="Derivar a">
          {ORDEN.map((i) => (
            <button key={i} type="button" className={`derivar__boton${sugeridas.includes(i) ? " derivar__boton--sugerida" : ""}`} onClick={() => setAbierta(i)}>
              {INSTITUCIONES[i].corto}
              {INSTITUCIONES[i].telefono && <span>{INSTITUCIONES[i].telefono}</span>}
            </button>
          ))}
        </div>
      )}
      {sugeridas.length > 0 && hechas.length === 0 && <p className="pequeno texto-3">Para esta clave se suele avisar a {sugeridas.map((i) => INSTITUCIONES[i].corto).join(" y ")}.</p>}
      {abierta && <ModalDerivar p={p} institucion={abierta} onCerrar={() => setAbierta(null)} />}
    </div>
  );
}

function ModalDerivar({ p, institucion, onCerrar }: { p: Procedimiento; institucion: Institucion; onCerrar: () => void }) {
  const usuario = useUsuario();
  const [otra, setOtra] = useState("");
  const [medio, setMedio] = useState<MedioDerivacion>(institucion === "otra" ? "whatsapp" : "telefono");
  const [referencia, setReferencia] = useState("");
  const [nota, setNota] = useState("");
  const [conTelefono, setConTelefono] = useState(false);
  const info = INSTITUCIONES[institucion];
  const texto = textoDerivacion(p, institucion, { otra, conTelefono });

  function registrar() {
    try {
      const d = obtenerCliente().derivar(p.id, { institucion, otra, medio, referencia, nota }, usuario);
      avisar(`${p.folio}: derivado a ${nombreDerivacion(d)} a las ${hora(d.en)}`);
      onCerrar();
    } catch (e) {
      avisar(e instanceof Error ? e.message : "No se pudo registrar");
    }
  }

  return (
    <Modal
      titulo={`Derivar a ${institucion === "otra" ? "otra institución" : info.corto}`}
      subtitulo={`${p.folio} · usa la ficha para leerla por teléfono o radio, o envíala por WhatsApp o correo`}
      onCerrar={onCerrar}
      pie={
        <>
          <Boton onClick={onCerrar}>Cancelar</Boton>
          <Boton variante="primario" icono="check" disabled={institucion === "otra" && !otra.trim()} onClick={registrar}>
            Registrar derivación
          </Boton>
        </>
      }
    >
      <div className="derivar">
        {info.telefono && (
          <a className="ui-boton ui-boton--secundario derivar__llamar" href={`tel:${info.telefono}`}>
            Llamar al {info.telefono} ({info.nombre})
          </a>
        )}
        {institucion === "otra" && (
          <Campo etiqueta="Institución" htmlFor="der-otra" ayuda="Por ejemplo: Fiscalía, Seguridad de otra comuna, empresa eléctrica.">
            <input id="der-otra" className="ui-entrada" value={otra} maxLength={80} onChange={(e) => setOtra(e.target.value)} autoFocus />
          </Campo>
        )}
        <TextoParaCompartir titulo="Ficha para derivar" texto={texto} whatsapp />
        {p.telefono && (
          <label className="interruptor">
            <input type="checkbox" checked={conTelefono} onChange={(e) => setConTelefono(e.target.checked)} />
            <span>Incluir el teléfono del que llamó (solo si la institución lo necesita)</span>
          </label>
        )}
        <Campo etiqueta="Cómo se avisó" htmlFor="der-medio">
          <Segmentos<MedioDerivacion> etiqueta="Cómo se avisó" valor={medio} onCambio={setMedio} opciones={(Object.keys(MEDIOS) as MedioDerivacion[]).map((m) => ({ valor: m, texto: MEDIOS[m] }))} />
        </Campo>
        <div className="dos-columnas">
          <Campo etiqueta="Referencia" htmlFor="der-ref" ayuda="N.º de parte o atención, o quién recibió. Opcional.">
            <input id="der-ref" className="ui-entrada" value={referencia} maxLength={80} onChange={(e) => setReferencia(e.target.value)} />
          </Campo>
          <Campo etiqueta="Nota" htmlFor="der-nota" ayuda="Opcional. Ej.: envían radiopatrulla en 10 min.">
            <input id="der-nota" className="ui-entrada" value={nota} maxLength={300} onChange={(e) => setNota(e.target.value)} />
          </Campo>
        </div>
      </div>
    </Modal>
  );
}
