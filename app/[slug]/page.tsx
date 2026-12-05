import { Space_Grotesk, Manrope, IBM_Plex_Mono } from "next/font/google";
import { inicioSorteoISO } from "@/lib/eventoSorteo";
import { migaDePan } from "@/lib/breadcrumb";
import { supabase } from "@/lib/supabase";
import { slugSorteo } from "@/lib/slug";
import { COLOR_POR_POSICION_SORTEOS } from "@/app/componentesResultados";
import { notFound } from "next/navigation";
import NavPildoras from "../NavPildoras";
import PreguntasFrecuentes from "../PreguntasFrecuentes";
import EnlaceCalculadoras from "../EnlaceCalculadoras";
import CompartirYAvisos from "../CompartirYAvisos";
import AvisoRegalia from "../AvisoRegalia";
import { diasParaRegalia } from "@/lib/regalia";

const display = Space_Grotesk({ subsets: ["latin"], weight: ["500", "700"], variable: "--font-display" });
const body = Manrope({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-body" });
const mono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "600"], variable: "--font-mono" });

const COLOR_AZUL = "#1E4D8C";
const COLOR_TEXTO_SECUNDARIO = "#5C6B78";
const COLOR_VERDE_RD = "#007A33";

type Resultado = { numeros: string; fecha: string; creado_en: string };
type Sorteo = { id: number; nombre: string; hora_sorteo: string; dias_semana: string; resultados: Resultado[] };
type Loteria = { id: number; nombre: string; slug: string; activa: boolean; sorteos: Sorteo[] };

export const revalidate = 3600;

function hoyISO() {
  // Republica Dominicana esta fijo en UTC-4 (no usa horario de verano),
  // asi que restamos 4 horas sin importar en que zona horaria corra el servidor.
  const ahoraRD = new Date(Date.now() - 4 * 60 * 60 * 1000);
  return ahoraRD.toISOString().slice(0, 10);
}

// "anoche" o "ayer" si la fecha es la de ayer; "" si es otro dia.
function cuandoFue(fechaISO: string, hora24: string) {
  const ayer = new Date(new Date(hoyISO() + "T12:00:00Z").getTime() - 86400000).toISOString().slice(0, 10);
  if (fechaISO !== ayer) return "";
  return (hora24 || "").slice(0, 5) >= "18:00" ? "anoche" : "ayer";
}

// "sábado 31 de octubre".
function fechaEnTexto(fechaISO: string) {
  return new Date(fechaISO + "T12:00:00Z")
    .toLocaleDateString("es-DO", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })
    .replace(",", "");
}

function nombreDia(letra: string) {
  const mapa: Record<string, string> = { L: "Lun", M: "Mar", X: "Mié", J: "Jue", V: "Vie", S: "Sáb", D: "Dom" };
  return mapa[letra] || letra;
}

function formatearHora12(hora24: string) {
  if (!hora24) return "";
  const partes = hora24.split(":");
  let h = parseInt(partes[0], 10);
  const m = partes[1] || "00";
  const sufijo = h >= 12 ? "p.m." : "a.m.";
  h = h % 12;
  if (h === 0) h = 12;
  return h + ":" + m + " " + sufijo;
}

// Como la gente realmente escribe la hora al buscar ("anguila de la 9",
// "anguila 5 de la tarde"), no como se escribe formalmente ("9:00 p.m.").
// Con minutos solo si no es en punto ("2:30 de la tarde", "9 de la noche").
function horaColoquial(hora24: string) {
  if (!hora24) return "";
  const [hh, mm] = hora24.split(":");
  const h = parseInt(hh, 10);
  const h12 = h % 12 === 0 ? 12 : h % 12;
  const periodo = h < 12 ? "de la mañana" : h < 19 ? "de la tarde" : "de la noche";
  return `${h12}${mm && mm !== "00" ? ":" + mm : ""} ${periodo}`;
}

// "las 9 de la noche" pero "la 1 de la tarde".
function articuloHora(horaTexto: string) {
  return /^1(:| )/.test(horaTexto) ? "la" : "las";
}

// Algunos sorteos cambian de hora los domingos (confirmado con la fuente oficial):
// Leidsa sortea Quiniela Pale, Pega 3 Mas, Loto Pool y Super Kino TV a las 3:55pm
// los domingos (no 8:55pm), y Lotería Nacional sortea la Quiniela Nacional de la
// Noche a las 6:00pm los domingos (no 9:00pm).
const HORA_DOMINGO_SORTEOS: Record<number, string> = {
  65: "15:55", // Quiniela Palé (Leidsa)
  66: "15:55", // Pega 3 Más (Leidsa)
  67: "15:55", // Loto Pool (Leidsa)
  68: "15:55", // Super Kino TV (Leidsa)
  63: "18:00", // Quiniela Nacional (Noche)
};

// Horario especial de Navidad y Año Nuevo (24, 25 y 31 de diciembre, 1 de enero),
// confirmado en la página oficial de horarios festivos de loteriasdominicanas.com.
// Nacional, Leidsa y Anguila directamente no sortean esos días (por eso no están
// aquí: la página ya muestra "Pendiente" y es lo correcto). Los que sí sortean
// pero a otra hora son estos:
const HORA_FERIADO_DICIEMBRE: Record<number, { fechas: string[]; hora: string }> = {
  70: { fechas: ["12-24", "12-31"], hora: "17:00" }, // Quiniela Loteka (no sortea 25 dic ni 1 ene)
  72: { fechas: ["12-24", "12-31"], hora: "17:00" }, // Mega Chances
  74: { fechas: ["12-24", "12-31"], hora: "17:00" }, // Toca 3
  125: { fechas: ["12-24", "12-31"], hora: "17:00" }, // La Repartidera
  79: { fechas: ["12-24", "12-25", "12-31", "01-01"], hora: "14:55" }, // Quiniela Lotedom
  80: { fechas: ["12-24", "12-25", "12-31", "01-01"], hora: "14:55" }, // Quemaito
  82: { fechas: ["12-24", "12-25", "12-31", "01-01"], hora: "14:55" }, // Lotedom Super Palé
  83: { fechas: ["12-24", "12-25", "12-31", "01-01"], hora: "14:55" }, // Agarra 4
  114: { fechas: ["12-24", "12-25", "12-31", "01-01"], hora: "21:45" }, // Florida Noche
};

function horaSorteoEfectiva(sorteoId: number, hora24: string, fechaISO: string) {
  const mesDia = fechaISO.slice(5);
  const feriado = HORA_FERIADO_DICIEMBRE[sorteoId];
  if (feriado && feriado.fechas.includes(mesDia)) return feriado.hora;
  const esDomingo = new Date(fechaISO + "T00:00:00").getDay() === 0;
  if (esDomingo && HORA_DOMINGO_SORTEOS[sorteoId]) return HORA_DOMINGO_SORTEOS[sorteoId];
  return hora24;
}

function formatearDias(diasSemana: string) {
  if (!diasSemana) return "Todos los días";
  const letras = diasSemana.split(",").map(function (l) { return l.trim(); });
  if (letras.length === 7) return "Todos los días";
  return letras.map(nombreDia).join(", ");
}

function tamanoBolita(cantidad: number) {
  if (cantidad >= 6) return "h-11 w-11 text-base";
  if (cantidad >= 5) return "h-12 w-12 text-lg";
  return "h-14 w-14 text-xl";
}

const DESCRIPCIONES_LOTERIA: Record<string, string> = {
  nacional: "La lotería más antigua y tradicional de República Dominicana, de origen estatal, con sorteos que se transmiten en vivo por televisión desde 1908.",
  leidsa: "Una de las loterías privadas más grandes del país, conocida por su variedad de juegos como Loto Más, Quiniela Palé y Pega 3 Más.",
  loteka: "Lotería dominicana con sorteos nocturnos, incluyendo la Quiniela Loteka y el juego acumulativo Mega Chances.",
  real: "Empresa de loterías con sede en Santiago de los Caballeros, reconocida por sus sorteos del mediodía como Quiniela Real y Loto Real.",
  lotedom: "Lotería dominicana con varios productos de quiniela y palé a lo largo del día.",
  "la-primera": "Lotería con sorteos de mediodía y noche, incluyendo Quinielón y Loto 5.",
  "la-suerte": "Lotería dominicana con sorteos de día y tarde.",
  "new-york": "Resultados de la Lotería de Nueva York, muy seguida en República Dominicana por la comunidad dominicana en Estados Unidos.",
  florida: "Resultados de la Lotería de Florida, popular entre la comunidad dominicana en Estados Unidos.",
  anguila: "Lotería de la isla caribeña de Anguila, que en RD mucha gente llama \"las Anguilas\", con varios sorteos a lo largo del día.",
  haiti: "Lotería de Haití ('Bolet'), con múltiples sorteos diarios, muy seguida por la comunidad haitiana en República Dominicana.",
  sxm: "Lotería de la isla de San Martín (lado holandés), con sorteos de día y noche.",
  "loterias-americanas": "Resultados de loterías de estados de Estados Unidos, como Nueva Jersey y Georgia, seguidas por la comunidad dominicana allí.",
};

function numerosVistaPrevia(sorteoId: number) {
  void sorteoId;
  return ["--", "--", "--"];
}

function calcularCalientesFrios(resultados: Resultado[]) {
  const conteo: Record<string, number> = {};
  resultados.forEach(function (r) {
    r.numeros.split("-").forEach(function (n) {
      const num = n.trim().padStart(2, "0");
      if (num) conteo[num] = (conteo[num] || 0) + 1;
    });
  });
  const entradas = Object.entries(conteo).sort(function (a, b) { return b[1] - a[1]; });
  return {
    calientes: entradas.slice(0, 5),
    frios: entradas.slice(-5).reverse(),
    sorteosContados: resultados.length,
  };
}

function Bolita(props: { children: React.ReactNode; tamano: string; opaca?: boolean; color?: { fondo: string; texto: string } }) {
  const opaca = props.opaca === true;
  return (
    <div
      className={"relative flex shrink-0 items-center justify-center rounded-full font-mono font-bold " + props.tamano + (opaca ? " border-2 border-dashed border-[#9AA5AF] text-[#7B858F]" : " text-white")}
      style={opaca ? { backgroundColor: "#E4E8EB" } : props.color ? { backgroundColor: props.color.fondo, color: props.color.texto } : { backgroundColor: COLOR_AZUL }}
    >
      {props.children}
    </div>
  );
}

// Sorteos que la fuente de datos ya no ofrece (descontinuados o renombrados).
const SORTEOS_OCULTOS = [73, 78, 119];

const TITULOS_LOTERIA: Record<string, string> = {
  nacional: "Lotería Nacional: Gana Más y Nacional Noche en Vivo",
  real: "Lotería Real: Números de la Real y Loto Pool en Vivo",
  leidsa: "Leidsa: Resultados de Super Kino TV, Loto y Pega 3 en Vivo",
  loteka: "Loteka: Quiniela de las 7:55 y Mega Chances en Vivo",
  haiti: "Bolet Haití: Resultados de los 6 Sorteos en Vivo",
  "new-york": "New York Tarde y Noche (Nueva York): Resultados en Vivo",
  anguila: "Anguila en Vivo: Sorteos de las 10, 1, 6 y 9",
  // La gente busca "florida noche" y "florida día" por separado (pos. 40-46).
  florida: "Florida Noche y Florida Día: Resultados en Vivo y Horarios",
};

export async function generateMetadata(props: { params: Promise<{ slug: string }> }) {
  const params = await props.params;
  const { data } = await supabase.from("loterias").select("nombre, sorteos ( id, nombre )").eq("slug", params.slug).maybeSingle();
  // Direccion que no es una loteria (ej. /abc): 404 con noindex, no "soft 404".
  if (!data) notFound();
  const loteria = data as unknown as { nombre: string; sorteos: { id: number; nombre: string }[] };

  // Titulos con las frases que la gente escribe en Google (Search Console, oct-2026).
  // Sin "hoy": ese titulo lo usa la pagina del dia (/slug/fecha) y no deben competir.
  // Anguila sortea cada hora (8 AM a 10 PM); desde el 30-oct-2026 se guardan
  // los 15. Solo se dice "cada hora" si ya estan en la base de datos.
  const anguilaCadaHora = params.slug === "anguila" && (loteria.sorteos || []).length >= 15;
  const titulo = anguilaCadaHora
    ? "Anguila en Vivo: Sorteos de Cada Hora (8 AM a 10 PM)"
    : TITULOS_LOTERIA[params.slug] ?? `${loteria.nombre}: Resultados en Vivo, Horarios y Sorteos`;

  // La descripcion nombra los juegos reales de cada loteria (es lo que la gente
  // busca) y se recorta para no pasar de ~160 caracteres.
  const juegos = (loteria.sorteos || [])
    .filter(function (s) { return !SORTEOS_OCULTOS.includes(s.id); })
    .map(function (s) { return s.nombre; })
    .slice(0, 4);
  const armar = function (lista: string[]) {
    return `Números ganadores de ${loteria.nombre} de hoy y de ayer: ${lista.join(", ")}. Horarios de sorteos y resultados al instante.`;
  };
  let lista = juegos;
  while (lista.length > 1 && armar(lista).length > 160) lista = lista.slice(0, -1);
  const descripcion = anguilaCadaHora
    ? "Resultados de Anguila (las Anguilas) de hoy: los 15 sorteos de cada hora, de las 8 de la mañana a las 10 de la noche. Números al instante."
    : params.slug === "anguila"
    ? "Resultados de Anguila (las Anguilas) de hoy y de ayer: sorteos de las 10 de la mañana, 1 y 6 de la tarde y 9 de la noche. Números al instante."
    : lista.length > 0
    ? armar(lista)
    : `Números ganadores de ${loteria.nombre} de hoy y de ayer, horarios de sorteos y resultados al instante en República Dominicana.`;

  return {
    title: titulo,
    description: descripcion,
    openGraph: { title: `${titulo} | La Bankera RD`, description: descripcion, locale: "es_DO", type: "website" },
    alternates: {
      canonical: `https://labankerard.com/${params.slug}`,
      // Haiti Bolet tiene version en frances: se le indica a Google (hreflang).
      ...(params.slug === "haiti"
        ? { languages: { es: "https://labankerard.com/haiti", fr: "https://labankerard.com/fr/haiti", "x-default": "https://labankerard.com/haiti" } }
        : {}),
    },
  };
}

export default async function PaginaLoteria(props: { params: Promise<{ slug: string }> }) {
  const params = await props.params;
  const hoy = hoyISO();
  const ayer = new Date(new Date(hoy + "T12:00:00Z").getTime() - 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

  const { data: loteria, error } = await supabase
    .from("loterias")
    .select("id, nombre, slug, activa, sorteos ( id, nombre, hora_sorteo, dias_semana, resultados ( numeros, fecha, creado_en ) )")
    .eq("slug", params.slug)
    .eq("activa", true)
    .maybeSingle();

  if (!loteria || error) {
    notFound();
  }

  const loteriaData = loteria as unknown as Loteria;
  // Se ocultan aquí en vez de borrarlos de la base de datos, para no perder el historial.
  const sorteos = (loteriaData.sorteos || [])
    .filter(function (s) { return !SORTEOS_OCULTOS.includes(s.id); })
    .sort(function (a, b) { return (a.hora_sorteo || "99").localeCompare(b.hora_sorteo || "99"); });

  // Datos estructurados (schema.org) con los resultados de hoy, para que Google
  // pueda leer los números ganadores directamente, no solo el texto. Mismo patrón
  // que ya usan la portada y la página de resultados por fecha.
  const eventosParaGoogle = sorteos
    .map(function (sorteo) {
      const resultado = sorteo.resultados.find(function (r) { return r.fecha === hoy; });
      if (!resultado) return null;
      return {
        "@type": "Event",
        name: `${sorteo.nombre} - ${loteriaData.nombre} - ${hoy}`,
        startDate: inicioSorteoISO(hoy, horaSorteoEfectiva(sorteo.id, sorteo.hora_sorteo, hoy)),
        eventStatus: "https://schema.org/EventScheduled",
        eventAttendanceMode: "https://schema.org/OnlineEventAttendanceMode",
        location: { "@type": "VirtualLocation", url: `https://labankerard.com/${params.slug}` },
        organizer: { "@type": "Organization", name: loteriaData.nombre },
        description: "Números ganadores: " + resultado.numeros,
      };
    })
    .filter(Boolean);
  const datosEstructurados =
    eventosParaGoogle.length > 0 ? { "@context": "https://schema.org", "@graph": eventosParaGoogle } : null;

  const migas = migaDePan([
    { nombre: "Inicio", url: "https://labankerard.com/" },
    { nombre: "Loterías", url: "https://labankerard.com/loterias" },
    { nombre: loteriaData.nombre, url: `https://labankerard.com/${params.slug}` },
  ]);

  return (
    <div className={display.variable + " " + body.variable + " " + mono.variable + " min-h-screen bg-[#F6F5F1] font-[family-name:var(--font-body)] text-[#10203A]"}>
      {datosEstructurados ? (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(datosEstructurados) }}
        />
      ) : null}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(migas) }} />
      <header className="px-4 pt-5 sm:px-10 sm:pt-8">
        <div className="mx-auto max-w-3xl">
          <a href="/" className="text-sm font-semibold text-[#4A5663] hover:underline">‹ Todas las loterías</a>
          {params.slug === "haiti" ? (
            <div className="mt-3 flex flex-wrap items-center gap-2 text-sm font-semibold">
              <span className="rounded-full bg-[#10203A] px-3 py-1 text-white">🇩🇴 Español</span>
              <a href="/fr/haiti" hrefLang="fr" className="rounded-full border border-[#E0DDD4] bg-white px-3 py-1 text-[#10203A]">🇫🇷 Français</a>
            </div>
          ) : null}
          <h1 className="mt-1 font-[family-name:var(--font-display)] text-3xl font-bold text-[#10203A] sm:text-4xl">
            Resultados de {loteriaData.nombre} hoy
          </h1>
          <p className="mt-1 text-sm font-semibold text-[#5C6B78]">
            {sorteos.length} producto{sorteos.length === 1 ? "" : "s"} · resultados de hoy
          </p>
          {params.slug === "anguila" && sorteos.length > 0 ? (
            <p className="mt-3 max-w-xl text-sm font-semibold text-[#5C6B78]">
              Sortea {sorteos.map(function (s) { return s.hora_sorteo ? formatearHora12(s.hora_sorteo) : null; }).filter(Boolean).join(" · ")}
            </p>
          ) : null}
          {["new-york", "florida", "loterias-americanas"].includes(params.slug) && sorteos.length > 0 ? (
            <p className="mt-3 max-w-xl text-sm font-semibold text-[#5C6B78]">
              {sorteos.map(function (s) { return s.hora_sorteo ? `${s.nombre}: ${formatearHora12(s.hora_sorteo)}` : null; }).filter(Boolean).join(" · ")}
            </p>
          ) : null}
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-5 sm:px-10 sm:py-8">
        {/* Los resultados van primero (5-dic-2026): en el celular la gente veia
            titulo, botones, regalia y buscador antes del primer numero. */}
        {sorteos.length === 0 ? (
          <p className="text-sm" style={{ color: COLOR_TEXTO_SECUNDARIO }}>Todavía no hay productos registrados para esta lotería.</p>
        ) : (
          <div className="flex flex-col gap-4">
            {sorteos.map(function (sorteo) {
              const resultado = sorteo.resultados.find(function (r) { return r.fecha === hoy; });
              const hayResultadoReal = !!resultado;
              // Si el de hoy aun no sale, se muestra el ultimo: Google visita casi
              // siempre de dia y con "Pendiente" en todos veia la pagina vacia.
              const ultimo = !resultado
                ? sorteo.resultados.slice().sort(function (a, b) { return b.fecha.localeCompare(a.fecha); })[0]
                : undefined;
              const numerosUltimo = ultimo ? ultimo.numeros.split("-") : [];
              const letraHoy = ["D", "L", "M", "X", "J", "V", "S"][new Date(hoy + "T12:00:00Z").getUTCDay()];
              const letrasDias = (sorteo.dias_semana || "").split(",").map(function (l) { return l.trim(); }).filter(Boolean);
              const seJuegaHoy = letrasDias.length === 0 || letrasDias.includes(letraHoy);
              const numeros = resultado ? resultado.numeros.split("-") : numerosVistaPrevia(sorteo.id);
              const tamano = tamanoBolita(numeros.length);
              const { calientes, frios, sorteosContados } = calcularCalientesFrios(sorteo.resultados);
              const hayDatosSuficientes = sorteosContados >= 5;

              return (
                <div key={sorteo.id} className="rounded-2xl border border-[#E6E3DB] bg-white p-4">
                  <div className="mb-3 flex items-center justify-between gap-3">
                    <div>
                      {/* Cada juego como subtitulo (h2): la gente busca cada sorteo por su
                          nombre ("loto pool real noche") y Google le da mas peso a un titulo. */}
                      <h2 className="text-lg font-bold">
                        <a
                          href={"/" + params.slug + "/sorteo/" + slugSorteo(sorteo.nombre)}
                          className="font-[family-name:var(--font-display)] hover:underline"
                          style={{ color: COLOR_AZUL }}
                        >
                          {sorteo.nombre}
                        </a>
                      </h2>
                      <p className="font-mono text-xs" style={{ color: COLOR_TEXTO_SECUNDARIO }}>
                        {sorteo.hora_sorteo ? formatearHora12(horaSorteoEfectiva(sorteo.id, sorteo.hora_sorteo, hoy)) : "Hora por confirmar"} · {formatearDias(sorteo.dias_semana)}
                      </p>
                    </div>
                    <a
                      href={"/" + params.slug + "/historial"}
                      className="shrink-0 rounded-full border border-[#10203A]/20 px-3 py-1.5 font-mono text-xs font-semibold text-[#10203A] hover:bg-[#10203A]/5"
                    >
                      Ver historial →
                    </a>
                  </div>

                  {hayResultadoReal ? (
                    sorteo.nombre.toLowerCase().includes("kino") ? (
                      <div className="grid grid-cols-5 gap-2 sm:gap-3">
                        {numeros.map(function (n, i) {
                          return (
                            <div
                              key={i}
                              className="mx-auto flex h-9 w-9 items-center justify-center rounded-full font-mono text-sm font-bold text-white sm:h-10 sm:w-10"
                              style={{ backgroundColor: COLOR_AZUL }}
                            >
                              {n}
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2">
                        {numeros.map(function (n, i) {
                          const colorPorPosicion = COLOR_POR_POSICION_SORTEOS[sorteo.id];
                          return <Bolita key={i} tamano={tamano} color={colorPorPosicion ? colorPorPosicion(i, numeros.length) ?? undefined : undefined}>{n}</Bolita>;
                        })}
                      </div>
                    )
                  ) : ultimo ? (
                    <div>
                      <p className="mb-2 text-base font-bold text-[#2E3B48]">
                        Último: {cuandoFue(ultimo.fecha, sorteo.hora_sorteo) ? cuandoFue(ultimo.fecha, sorteo.hora_sorteo) + ", " : ""}{fechaEnTexto(ultimo.fecha)}
                      </p>
                      {sorteo.nombre.toLowerCase().includes("kino") ? (
                        <div className="grid grid-cols-5 gap-2 sm:gap-3">
                          {numerosUltimo.map(function (n, i) {
                            return (
                              <div
                                key={i}
                                className="mx-auto flex h-9 w-9 items-center justify-center rounded-full font-mono text-sm font-bold text-white sm:h-10 sm:w-10"
                                style={{ backgroundColor: COLOR_AZUL }}
                              >
                                {n}
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center gap-2">
                          {numerosUltimo.map(function (n, i) {
                            const colorPorPosicion = COLOR_POR_POSICION_SORTEOS[sorteo.id];
                            return <Bolita key={i} tamano={tamanoBolita(numerosUltimo.length)} color={colorPorPosicion ? colorPorPosicion(i, numerosUltimo.length) ?? undefined : undefined}>{n}</Bolita>;
                          })}
                        </div>
                      )}
                      <p className="mt-3 text-sm font-semibold text-[#2E3B48]">
                        {seJuegaHoy
                          ? `🕗 El de hoy sale a las ${sorteo.hora_sorteo ? formatearHora12(horaSorteoEfectiva(sorteo.id, sorteo.hora_sorteo, hoy)) : "hora por confirmar"} y aparece aquí al momento.`
                          : `Hoy no hay sorteo de ${sorteo.nombre}.`}
                      </p>
                    </div>
                  ) : (
                    <span className="inline-block rounded-full px-2.5 py-1 font-mono text-[11px] font-bold uppercase tracking-wide" style={{ backgroundColor: "#E4E8EB", color: "#7B858F" }}>
                      Pendiente
                    </span>
                  )}

                  {hayDatosSuficientes ? (
                    <details className="mt-4 border-t border-[#10203A]/8 pt-3">
                      <summary className="cursor-pointer font-mono text-xs font-semibold" style={{ color: COLOR_AZUL }}>📊 Ver números calientes y fríos</summary>
                    <div className="mt-3 grid grid-cols-2 gap-4">
                      <div>
                        <p className="mb-1.5 font-mono text-[10px] font-bold uppercase tracking-wide" style={{ color: COLOR_TEXTO_SECUNDARIO }}>🔥 Más calientes</p>
                        <div className="flex flex-wrap gap-1">
                          {calientes.map(function ([num, veces]) {
                            return (
                              <span key={num} className="rounded-full bg-[#E4573D]/10 px-2 py-1 font-mono text-xs font-bold text-[#B23B26]">
                                {num} <span className="font-normal opacity-70">({veces})</span>
                              </span>
                            );
                          })}
                        </div>
                      </div>
                      <div>
                        <p className="mb-1.5 font-mono text-[10px] font-bold uppercase tracking-wide" style={{ color: COLOR_TEXTO_SECUNDARIO }}>❄️ Más fríos</p>
                        <div className="flex flex-wrap gap-1">
                          {frios.map(function ([num, veces]) {
                            return (
                              <span key={num} className="rounded-full bg-[#1E4D8C]/8 px-2 py-1 font-mono text-xs font-bold text-[#1E4D8C]">
                                {num} <span className="font-normal opacity-70">({veces})</span>
                              </span>
                            );
                          })}
                        </div>
                      </div>
                      <p className="col-span-2 font-mono text-[10px]" style={{ color: COLOR_TEXTO_SECUNDARIO }}>
                        Basado en {sorteosContados} sorteos guardados. Entre más historial acumulemos, más útil se pone esto.
                      </p>
                    </div>
                    </details>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}

        {sorteos.length > 0 ? (
          <div id="avisos" className="scroll-mt-20">
          <CompartirYAvisos
            pagina="loteria"
            tituloAviso={`¿Te avisamos cuando salga ${loteriaData.nombre}?`}
            mensaje={(function () {
              // El ultimo resultado de cada juego (de hoy o el mas reciente).
              const lineas = sorteos
                .map(function (s) {
                  const r = s.resultados.slice().sort(function (a, b) { return b.fecha.localeCompare(a.fecha); })[0];
                  if (!r || r.numeros.split("-").length > 6) return null;
                  return `${s.nombre}${r.fecha === hoy ? "" : r.fecha === ayer ? " (ayer)" : ""}: ${r.numeros}`;
                })
                .filter(Boolean)
                .join("\n");
              return `🎯 Resultados de ${loteriaData.nombre} — La Bankera RD\n\n${lineas ? lineas + "\n\n" : ""}Míralos aquí 👉 https://labankerard.com/${params.slug}`;
            })()}
          />
          </div>
        ) : null}

        <div className="mt-8">
          <NavPildoras />
  
          <AvisoRegalia diasParaPago={diasParaRegalia()} pagina="loteria" />
  
          <a
            href="/buscador"
            className="mb-3 inline-flex items-center gap-2 rounded-full border border-[#E7A63C]/40 bg-[#E7A63C]/10 px-4 py-2 text-sm font-semibold text-[#10203A] hover:bg-[#E7A63C]/20"
          >
            🔎 ¿Buscas un número en especial? Consulta cuándo fue la última vez que salió.
          </a>
  
          <div className="mb-6 flex flex-wrap gap-2">
            <a href="/como-jugar-loteria" className="font-mono text-xs underline" style={{ color: COLOR_AZUL }}>
              ¿Cómo jugar quiniela, palé y tripleta?
            </a>
            {params.slug === "leidsa" ? (
              <a href="/juegos-de-leidsa" className="font-mono text-xs underline" style={{ color: COLOR_AZUL }}>
                · ¿Cómo funcionan los juegos de Leidsa?
              </a>
            ) : null}
            {params.slug === "nacional" ? (
              <a href="/historia-loteria-nacional" className="font-mono text-xs underline" style={{ color: COLOR_AZUL }}>
                · Historia de la Lotería Nacional
              </a>
            ) : null}
            {params.slug === "real" ? (
              <a href="/juegos-de-loteria-real" className="font-mono text-xs underline" style={{ color: COLOR_AZUL }}>
                · ¿Cómo funcionan los juegos de Lotería Real?
              </a>
            ) : null}
            {params.slug === "loteka" ? (
              <a href="/juegos-de-loteka" className="font-mono text-xs underline" style={{ color: COLOR_AZUL }}>
                · ¿Cómo funcionan los juegos de Loteka?
              </a>
            ) : null}
            {params.slug === "la-primera" ? (
              <a href="/juegos-de-la-primera" className="font-mono text-xs underline" style={{ color: COLOR_AZUL }}>
                · ¿Cómo funcionan los juegos de La Primera?
              </a>
            ) : null}
            {params.slug === "lotedom" ? (
              <a href="/juegos-de-lotedom" className="font-mono text-xs underline" style={{ color: COLOR_AZUL }}>
                · ¿Cómo funcionan los juegos de LoteDom?
              </a>
            ) : null}
            {params.slug === "la-suerte" ? (
              <a href="/juegos-de-la-suerte-dominicana" className="font-mono text-xs underline" style={{ color: COLOR_AZUL }}>
                · ¿Cómo funcionan los juegos de La Suerte Dominicana?
              </a>
            ) : null}
            {params.slug === "nacional" ? (
              <a href="/juegos-de-la-loteria-nacional" className="font-mono text-xs underline" style={{ color: COLOR_AZUL }}>
                · ¿Cómo funcionan los juegos de la Lotería Nacional?
              </a>
            ) : null}
            {params.slug === "anguila" ? (
              <a href="/que-es-anguila-lottery" className="font-mono text-xs underline" style={{ color: COLOR_AZUL }}>
                · Lotería de Anguila: horarios y cómo funciona
              </a>
            ) : null}
            {params.slug === "sxm" ? (
              <a href="/que-es-king-lottery-sint-maarten" className="font-mono text-xs underline" style={{ color: COLOR_AZUL }}>
                · King Lottery (Sint Maarten): cómo funciona
              </a>
            ) : null}
            {params.slug === "haiti" ? (
              <a href="/que-es-haiti-bolet" className="font-mono text-xs underline" style={{ color: COLOR_AZUL }}>
                · ¿Qué es el Haití Bolet?
              </a>
            ) : null}
            {["new-york", "florida", "loterias-americanas"].includes(params.slug) ? (
              <a href="/guia-loterias-americanas" className="font-mono text-xs underline" style={{ color: COLOR_AZUL }}>
                · ¿Cómo funcionan las loterías americanas?
              </a>
            ) : null}
            {["powerball", "mega-millions"].includes(params.slug) ? (
              <a href="/como-jugar-powerball" className="font-mono text-xs underline" style={{ color: COLOR_AZUL }}>
                · Cómo jugar Powerball y Mega Millions
              </a>
            ) : null}
            {["leidsa", "real", "lotedom"].includes(params.slug) ? (
              <a href="/que-es-el-super-pale" className="font-mono text-xs underline" style={{ color: COLOR_AZUL }}>
                · ¿Qué es el Súper Palé?
              </a>
            ) : null}
          </div>
  
        </div>

        {DESCRIPCIONES_LOTERIA[params.slug] ? (
          <p className="mt-8 text-sm leading-relaxed text-[#2E3B48]">
            {DESCRIPCIONES_LOTERIA[params.slug]}
          </p>
        ) : null}

        <section className="mt-10">
          <h2 className="mb-3 font-[family-name:var(--font-display)] text-xl font-bold text-[#10203A]">
            Horarios de los sorteos de {loteriaData.nombre}
          </h2>
          <div className="rounded-xl border border-[#10203A]/15 bg-white">
            {sorteos.map(function (s) {
              const horaDomingo = HORA_DOMINGO_SORTEOS[s.id];
              return (
                <div
                  key={s.id}
                  className="flex flex-col gap-1 border-t border-[#10203A]/8 px-5 py-3 first:border-t-0 sm:flex-row sm:items-center sm:justify-between"
                >
                  <span className="font-semibold text-[#10203A]">{s.nombre}</span>
                  <span className="font-mono text-xs" style={{ color: COLOR_TEXTO_SECUNDARIO }}>
                    {s.hora_sorteo ? formatearHora12(s.hora_sorteo) : "Hora por confirmar"}
                    {horaDomingo ? " (domingos: " + formatearHora12(horaDomingo) + ")" : ""} · {formatearDias(s.dias_semana)}
                  </span>
                </div>
              );
            })}
          </div>
          <p className="mt-3 text-xs leading-relaxed" style={{ color: COLOR_TEXTO_SECUNDARIO }}>
            Horarios de República Dominicana. Pueden cambiar en feriados y fechas especiales: confirma siempre en los canales oficiales de la lotería.
          </p>
        </section>

        <section className="mt-8">
          <h2 className="mb-3 font-[family-name:var(--font-display)] text-xl font-bold text-[#10203A]">
            Juegos de {loteriaData.nombre}
          </h2>
          <p className="text-sm leading-relaxed">
            {loteriaData.nombre} tiene {sorteos.length} {sorteos.length === 1 ? "juego" : "juegos"}: {sorteos.map(function (s) { return s.nombre; }).join(", ")}. En esta página ves los resultados de hoy, y puedes revisar{" "}
            <a href={"/" + params.slug + "/" + ayer} className="underline" style={{ color: COLOR_AZUL }}>los resultados de ayer de {loteriaData.nombre}</a>
            {" "}o el historial de cada sorteo.
          </p>
        </section>

        <EnlaceCalculadoras />
      </main>

      <PreguntasFrecuentes
        preguntas={[
          {
            pregunta: `¿Cuáles son los resultados de ${loteriaData.nombre} de hoy?`,
            respuesta: `Los resultados de hoy de ${loteriaData.nombre} están arriba en esta misma página, se actualizan automáticamente apenas sale cada sorteo.`,
          },
          {
            pregunta: `¿Qué salió hoy en ${loteriaData.nombre}?`,
            respuesta: `Puedes ver los números que salieron hoy en ${loteriaData.nombre} en la parte de arriba de esta página, junto con la hora de cada sorteo.`,
          },
          {
            pregunta: `¿Dónde veo los resultados de ${loteriaData.nombre} en vivo?`,
            respuesta: `Aquí mismo: esta página se actualiza sola apenas se publica un resultado nuevo de ${loteriaData.nombre}, no hace falta recargarla.`,
          },
          // Las horas como las dice la gente ("la nacional de las 9 de la
          // noche", "de las 6 de la tarde": +10% a +30% en Google Trends,
          // oct-2026), con la hora especial de los domingos.
          {
            pregunta: `¿A qué hora sale ${loteriaData.nombre}?`,
            respuesta:
              sorteos.length > 0
                ? `${loteriaData.nombre} tiene ${sorteos.length} ${sorteos.length === 1 ? "sorteo" : "sorteos"}: ` +
                  sorteos
                    .map(function (s) {
                      if (!s.hora_sorteo) return `${s.nombre} (hora por confirmar)`;
                      const domingo = HORA_DOMINGO_SORTEOS[s.id];
                      const hc = horaColoquial(s.hora_sorteo);
                      const hd = domingo ? horaColoquial(domingo) : "";
                      return `${s.nombre} a ${articuloHora(hc)} ${hc}` + (domingo ? ` (los domingos a ${articuloHora(hd)} ${hd})` : "");
                    })
                    .join(", ") +
                  ", hora de República Dominicana. Pueden cambiar en feriados y fechas especiales."
                : `Consulta los horarios de ${loteriaData.nombre} más abajo en esta página.`,
          },
          {
            pregunta: `¿Cómo veo resultados anteriores de ${loteriaData.nombre}?`,
            respuesta: `Toca "Ver historial" junto a cada sorteo, o entra a cualquier sorteo específico para ver sus últimos resultados.`,
          },
          {
            pregunta: "¿Qué significan los números 'calientes' y 'fríos'?",
            respuesta:
              "Los calientes son los que más veces han salido en el historial guardado, y los fríos los que menos. Es solo información histórica, cada sorteo es independiente y aleatorio.",
          },
          {
            pregunta: "¿Puedo buscar cuándo salió un número específico?",
            respuesta: "Sí, usa el buscador de números arriba en esta página para consultarlo al instante.",
          },
          // Anguila tiene 4 sorteos al día y la gente busca por hora exacta
          // ("anguila 10 am", "anguila de la 9"), no por el nombre del
          // sorteo: una pregunta por horario, con la frase tal como se
          // busca, responde eso directo en vez de un solo párrafo con los 4.
          // En RD mucha gente la busca en plural ("loterias anguilas",
          // "anguilas loterias": +70-80% en Google Trends, oct-2026).
          ...(params.slug === "anguila"
            ? [{
                pregunta: "¿Qué son las Anguilas?",
                respuesta: `"Las Anguilas" es como mucha gente en República Dominicana llama a la lotería de Anguila, la isla del Caribe. Tiene ${sorteos.length} sorteos al día y sus resultados de hoy están arriba en esta página.`,
              }]
            : []),
          ...(params.slug === "anguila"
            ? sorteos
                .slice()
                .sort(function (a, b) { return (a.hora_sorteo || "").localeCompare(b.hora_sorteo || ""); })
                .map(function (s) {
                const hora = s.hora_sorteo ? horaColoquial(s.hora_sorteo) : "";
                return {
                  pregunta: `¿Qué salió en la Anguila de ${articuloHora(hora)} ${hora}?`,
                  respuesta: s.hora_sorteo
                    ? `La Anguila de ${articuloHora(hora)} ${hora} (${formatearHora12(s.hora_sorteo)}, hora de República Dominicana) es el sorteo "${s.nombre}". Su resultado de hoy está arriba en esta página.`
                    : `Consulta el horario de este sorteo de Anguila más arriba en esta página.`,
                };
              })
            : []),
          // New York, Florida y Loterías Americanas ya tienen el horario en
          // el propio nombre del sorteo ("Georgia Noche", "New York Tarde"),
          // que es justo como la gente busca — una pregunta por sorteo con
          // ese nombre tal cual responde eso directo.
          ...(["new-york", "florida", "loterias-americanas"].includes(params.slug)
            ? sorteos.map(function (s) {
                return {
                  pregunta: `¿A qué hora es el sorteo de ${s.nombre}?`,
                  respuesta: s.hora_sorteo
                    ? `${s.nombre} sortea a las ${formatearHora12(s.hora_sorteo)} (hora de República Dominicana). El resultado de hoy está arriba en esta página.`
                    : `Consulta el horario de ${s.nombre} más arriba en esta página.`,
                };
              })
            : []),
        ]}
      />

      {/* Sorteos que ya no se juegan (El Extra, Pega 4, Super Pale): sus
          paginas explican que se descontinuaron y Google aun las muestra, pero
          ninguna otra pagina las enlazaba. */}
      {(function () {
        const descontinuados = (loteriaData.sorteos || []).filter(function (s) { return SORTEOS_OCULTOS.includes(s.id); });
        if (descontinuados.length === 0) return null;
        return (
          <p className="px-6 pb-6 text-center text-base text-[#2E3B48] sm:px-10">
            Sorteos que ya no se juegan:{" "}
            {descontinuados.map(function (s, i) {
              return (
                <span key={s.id}>
                  {i > 0 ? ", " : ""}
                  <a href={"/" + params.slug + "/sorteo/" + slugSorteo(s.nombre)} className="underline" style={{ color: COLOR_AZUL }}>
                    {s.nombre}
                  </a>
                </span>
              );
            })}
          </p>
        );
      })()}

      <footer className="border-t border-[#10203A]/8 px-6 py-8 text-center sm:px-10">
        <a href="/" className="font-mono text-sm text-[#1E4D8C] hover:underline">← Ver todas las loterías</a>
      </footer>
    </div>
  );
}
