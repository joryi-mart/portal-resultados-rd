import { Space_Grotesk, Manrope, IBM_Plex_Mono } from "next/font/google";
import { inicioSorteoISO } from "@/lib/eventoSorteo";
import { Suspense } from "react";

// 180s en vez de 60s: la portada no tiene refresco automatico como
// /en-directo, asi que nadie nota 3 minutos de diferencia, pero reduce
// bastante las escrituras ISR (Vercel Hobby, limite de 200,000/mes).
export const revalidate = 180;

export const metadata = {
  title: { absolute: "Resultados de Loterías Dominicanas Hoy en Vivo | La Bankera RD" },
  description: "Números ganadores de hoy de Leidsa, Lotería Nacional, Loteka, Real y +50 sorteos al día, actualizados en vivo.",
  openGraph: {
    title: "Resultados de Loterías Dominicanas Hoy en Vivo | La Bankera RD 🇩🇴",
    description: "Números ganadores de hoy de Leidsa, Lotería Nacional, Loteka, Real y +50 sorteos al día, actualizados en vivo.",
    siteName: "La Bankera RD",
    locale: "es_DO",
    type: "website",
  },
  // Sin esto, las variantes "/?fecha=..." compiten con la portada.
  alternates: { canonical: "https://labankerard.com" },
};
import { supabase } from "@/lib/supabase";
import SeccionExplorar, { IconoCalculadora } from "./SeccionExplorar";
import { ResultadosPortada } from "./PortadaCliente";
import { slugSorteo } from "@/lib/slug";
import {
  hoyISO,
  formatearFechaTitulo,
  etiquetaFechaResumen,
  COLOR_AZUL,
  COLOR_TEXTO_SECUNDARIO,
  COLOR_VERDE_RD,
  PizarronDelDia,
  formatearHora12,
  horaSorteoEfectiva,
  type Loteria,
  type UltimoResultado,
} from "./componentesResultados";

export const display = Space_Grotesk({
  subsets: ["latin"],
  weight: ["500", "700"],
  variable: "--font-display",
});
export const body = Manrope({
  subsets: ["latin"],
  weight: ["400", "500", "600", "800"],
  variable: "--font-body",
});
export const mono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "600"],
  variable: "--font-mono",
});

// Cuantos dias hacia atras trae la portada. La navegacion "dia anterior" del
// pizarron solo se usa unos pocos dias hacia atras en la practica (no hay
// ningun enlace que salte directo a una fecha vieja); con esto alcanza de
// sobra y evita traer TODO el historial de resultados en cada carga de la
// portada, que sin este limite crece sin parar desde que existe el sitio.
const DIAS_RESULTADOS_PORTADA = 14;

export default async function Home() {
  const hoy = hoyISO();
  const hoyRD = new Date(Date.now() - 4 * 60 * 60 * 1000);
  const desdeISO = new Date(hoyRD.getTime() - DIAS_RESULTADOS_PORTADA * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

  const loteriasResult = await supabase
    .from("loterias")
    .select("id, nombre, slug, activa, sorteos ( id, nombre, hora_sorteo, dias_semana, resultados ( numeros, fecha, creado_en ) )")
    .eq("activa", true)
    .gte("sorteos.resultados.fecha", desdeISO)
    .order("id");
  const loterias = loteriasResult.data;
  const error = loteriasResult.error;


  // Sorteos que la fuente de datos ya no ofrece (descontinuados o renombrados).
  // Se ocultan aquí en vez de borrarlos de la base de datos, para no perder el historial.
  const SORTEOS_DESCONTINUADOS = [73, 78, 119];
  // Las loterias mas jugadas van primero; el resto mantiene su orden habitual.
  const ORDEN_PRIORIDAD = ["leidsa", "nacional", "real", "la-suerte"];
  const listaLoterias = (loterias || [])
    .map(function (l) {
      return { ...l, sorteos: (l.sorteos || []).filter(function (s) { return !SORTEOS_DESCONTINUADOS.includes(s.id); }) };
    })
    .filter(function (l) { return l.sorteos.length > 0; })
    .sort(function (a, b) {
      const posA = ORDEN_PRIORIDAD.indexOf(a.slug);
      const posB = ORDEN_PRIORIDAD.indexOf(b.slug);
      if (posA === -1 && posB === -1) return 0;
      if (posA === -1) return 1;
      if (posB === -1) return -1;
      return posA - posB;
    });
  const ultimosResultados: UltimoResultado[] = [];
  for (let i = 0; i < listaLoterias.length; i++) {
    const loteria = listaLoterias[i];
    const sorteos = loteria.sorteos || [];
    for (let j = 0; j < sorteos.length; j++) {
      const sorteo = sorteos[j];
      const resultados = sorteo.resultados || [];
      for (let k = 0; k < resultados.length; k++) {
        const r = resultados[k];
        if (r.creado_en) {
          ultimosResultados.push({
            loteriaNombre: loteria.nombre,
            loteriaSlug: loteria.slug,
            sorteoId: sorteo.id,
            sorteoNombre: sorteo.nombre,
            horaSorteo: sorteo.hora_sorteo,
            numeros: r.numeros,
            fecha: r.fecha,
            creadoEn: r.creado_en,
          });
        }
      }
    }
  }
  ultimosResultados.sort(function (a, b) { return new Date(b.creadoEn).getTime() - new Date(a.creadoEn).getTime(); });

  const fechaTitulo = formatearFechaTitulo(hoy);

  // Lo que viaja al navegador para la parte que cambia con "?fecha=": solo los
  // campos que usa. creado_en solo se manda en los de hoy (para el resto no se
  // usa) y se quitan las columnas que el navegador no necesita.
  const loteriasCliente: Loteria[] = listaLoterias.map(function (l) {
    return {
      ...l,
      sorteos: l.sorteos.map(function (s) {
        return {
          ...s,
          resultados: (s.resultados || []).map(function (r) {
            return { numeros: r.numeros, fecha: r.fecha, creado_en: r.fecha === hoy ? r.creado_en : "" };
          }),
        };
      }),
    };
  });

  // Hora del ultimo resultado publicado hoy (hora de RD), para que se vea que
  // los datos estan frescos. creado_en viene en UTC sin zona horaria explicita.
  let horaUltimoResultado = "";
  if (ultimosResultados.length > 0) {
    const bruto = ultimosResultados[0].creadoEn;
    const ultimo = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(bruto) ? bruto : bruto + "Z");
    const diaRD = new Date(ultimo.getTime() - 4 * 60 * 60 * 1000).toISOString().slice(0, 10);
    if (!isNaN(ultimo.getTime()) && diaRD === hoy) {
      horaUltimoResultado = ultimo.toLocaleTimeString("es-DO", { timeZone: "America/Santo_Domingo", hour: "numeric", minute: "2-digit", hour12: true });
    }
  }

  // Datos estructurados (schema.org) con los resultados de hoy, para que Google
  // pueda leer los números ganadores directamente, no solo el texto. Se calculan
  // siempre a partir de "hoy" (no de la fecha que esté mirando cada visitante),
  // para que esta parte de la página se pueda guardar en caché.
  const resultadosDeHoyEstricto = ultimosResultados.filter(function (r) { return r.fecha === hoy; });
  const eventosParaGoogle = resultadosDeHoyEstricto.map(function (r) {
    return {
      "@type": "Event",
      name: `${r.sorteoNombre} - ${r.loteriaNombre} - ${r.fecha}`,
      startDate: inicioSorteoISO(r.fecha, r.horaSorteo),
      eventStatus: "https://schema.org/EventScheduled",
      eventAttendanceMode: "https://schema.org/OnlineEventAttendanceMode",
      location: { "@type": "VirtualLocation", url: `https://labankerard.com/${r.loteriaSlug}/${r.fecha}` },
      organizer: { "@type": "Organization", name: r.loteriaNombre },
      description: "Números ganadores: " + r.numeros,
    };
  });
  const datosEstructurados =
    eventosParaGoogle.length > 0 ? { "@context": "https://schema.org", "@graph": eventosParaGoogle } : null;

  // Mismo relleno que usa ResultadosPortada para "hoy": si todavía no hay nada
  // publicado hoy (ej. madrugada), se usa el día más reciente que sí tenga algo.
  // Esto es lo que se muestra en el instante antes de que el navegador confirme
  // qué fecha está mirando el visitante (ver PortadaCliente.tsx).
  const fechaResumenRelleno = ultimosResultados.some(function (r) { return r.fecha === hoy; })
    ? hoy
    : (ultimosResultados[0]?.fecha || hoy);
  const resumenRelleno = ultimosResultados.filter(function (r) { return r.fecha === fechaResumenRelleno; });

  // Diseno minimalista (5-dic-2026): "Lo ultimo que salio" y "Lo que falta hoy"
  // arriba, como hacen las paginas de loteria mas visitadas.
  const deHoy = ultimosResultados.filter(function (r) { return r.fecha === hoy; });
  // Por hora del sorteo (no por cuando se guardo: una carga atrasada no debe salir primero).
  const claveHora = function (r: UltimoResultado) { return r.fecha + " " + horaSorteoEfectiva(r.sorteoId, r.horaSorteo || "00:00", r.fecha); };
  const loUltimo = (deHoy.length > 0 ? deHoy.slice() : ultimosResultados.slice(0, 30))
    .sort(function (a, b) { return claveHora(b).localeCompare(claveHora(a)); })
    .slice(0, 8);
  const minutosAhora = hoyRD.getUTCHours() * 60 + hoyRD.getUTCMinutes();
  const letraHoy = ["D", "L", "M", "X", "J", "V", "S"][hoyRD.getUTCDay()];
  type Falta = { loteriaNombre: string; loteriaSlug: string; sorteoNombre: string; hora: string };
  const loQueFalta: Falta[] = [];
  listaLoterias.forEach(function (l: Loteria) {
    (l.sorteos || []).forEach(function (s) {
      if (!s.hora_sorteo) return;
      const dias = (s.dias_semana || "").split(",").map(function (d: string) { return d.trim(); }).filter(Boolean);
      if (dias.length > 0 && !dias.includes(letraHoy)) return;
      if ((s.resultados || []).some(function (r) { return r.fecha === hoy; })) return;
      const hora = horaSorteoEfectiva(s.id, s.hora_sorteo, hoy).slice(0, 5);
      const [hh, mm] = hora.split(":").map(Number);
      if (hh * 60 + mm < minutosAhora - 20) return;
      loQueFalta.push({ loteriaNombre: l.nombre, loteriaSlug: l.slug, sorteoNombre: s.nombre, hora: hora });
    });
  });
  loQueFalta.sort(function (a, b) { return a.hora.localeCompare(b.hora); });
  const CHIPS = listaLoterias.slice(0, 6).map(function (l: Loteria) { return { nombre: l.nombre.replace(/^Lotería /, ""), slug: l.slug }; });

  return (
    <div id="top" className={display.variable + " " + body.variable + " " + mono.variable + " min-h-screen bg-[#F6F5F1] font-[family-name:var(--font-body)] text-[#10203A]"}>
      {datosEstructurados ? (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(datosEstructurados) }}
        />
      ) : null}
      <div className="mx-auto max-w-5xl px-4 pt-5 sm:px-8">
        <p className="text-sm font-semibold text-[#5C6B78]">{fechaTitulo.charAt(0).toUpperCase() + fechaTitulo.slice(1).toLowerCase()}</p>
        <h1 className="mt-1 font-[family-name:var(--font-display)] text-3xl font-bold leading-tight text-[#10203A] sm:text-4xl">
          Loterías dominicanas de hoy
        </h1>
        {horaUltimoResultado ? (
          <p className="mt-1 text-sm text-[#5C6B78]">Último resultado a las {horaUltimoResultado}</p>
        ) : null}
        <nav aria-label="Elegir lotería" className="-mx-4 mt-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0">
          {CHIPS.map(function (c) {
            return (
              <a key={c.slug} href={"/" + c.slug} className="shrink-0 rounded-full border border-[#E0DDD4] bg-white px-4 py-2 text-sm font-semibold text-[#10203A] hover:border-[#10203A]">
                {c.nombre}
              </a>
            );
          })}
          <a href="/loterias" className="shrink-0 rounded-full bg-[#10203A] px-4 py-2 text-sm font-bold text-white">Todas</a>
        </nav>
      </div>

      <main className="mx-auto max-w-5xl px-4 pb-6 pt-5 sm:px-8">
        <section className="mb-6">
          <h2 className="mb-3 text-base font-bold text-[#10203A]">{deHoy.length > 0 ? "Lo último que salió" : "Los últimos resultados"}</h2>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {loUltimo.map(function (r) {
              const numeros = r.numeros.split("-");
              return (
                <a
                  key={r.sorteoId + r.fecha}
                  href={"/" + r.loteriaSlug + "/sorteo/" + slugSorteo(r.sorteoNombre)}
                  className="flex flex-col gap-2 rounded-2xl border border-[#E6E3DB] bg-white p-3.5 hover:border-[#10203A]/40"
                >
                  <span className="text-xs font-bold text-[#5C6B78]">{r.horaSorteo ? formatearHora12(horaSorteoEfectiva(r.sorteoId, r.horaSorteo, r.fecha)) : ""}</span>
                  <span className="text-[15px] font-bold leading-tight text-[#10203A]">{r.sorteoNombre}</span>
                  <span className="text-xs text-[#5C6B78]">{r.loteriaNombre}</span>
                  <span className="flex flex-wrap gap-1.5">
                    {numeros.slice(0, 6).map(function (n, k) {
                      return (
                        <span
                          key={k}
                          className={"flex h-9 w-9 items-center justify-center rounded-full font-[family-name:var(--font-display)] text-[15px] font-bold " + (k === 0 ? "bg-[#E7A63C] text-[#10203A]" : "bg-[#10203A] text-white")}
                        >
                          {n}
                        </span>
                      );
                    })}
                    {numeros.length > 6 ? <span className="self-center text-xs font-bold text-[#5C6B78]">+{numeros.length - 6}</span> : null}
                  </span>
                </a>
              );
            })}
          </div>
        </section>

        {loQueFalta.length > 0 ? (
          <section className="mb-6">
            <h2 className="mb-3 text-base font-bold text-[#10203A]">Lo que falta hoy</h2>
            <div className="divide-y divide-[#EFECE5] rounded-2xl border border-[#E6E3DB] bg-white">
              {loQueFalta.slice(0, 5).map(function (x) {
                return (
                  <div key={x.loteriaSlug + x.sorteoNombre} className="flex items-center justify-between gap-3 px-4 py-3">
                    <div className="min-w-0">
                      <p className="truncate text-[15px] font-bold text-[#10203A]">{x.sorteoNombre}</p>
                      <p className="text-sm text-[#5C6B78]">{x.loteriaNombre} · {formatearHora12(x.hora)}</p>
                    </div>
                    <a href={"/" + x.loteriaSlug + "#avisos"} className="flex min-h-[40px] shrink-0 items-center rounded-full border border-[#10203A] px-4 text-sm font-bold text-[#10203A] hover:bg-[#10203A] hover:text-white">
                      Avísame
                    </a>
                  </div>
                );
              })}
            </div>
          </section>
        ) : null}

        <form
          action="/buscador"
          method="get"
          className="mb-8 flex flex-col gap-2 rounded-2xl bg-[#10203A] p-4 sm:flex-row sm:items-center sm:gap-4 sm:px-5"
        >
          <label htmlFor="numero-portada" className="text-base font-bold text-white sm:shrink-0">
            ¿Salió tu número? <span className="font-normal text-white/75">Mira cuándo salió por última vez</span>
          </label>
          <div className="flex flex-1 gap-2">
            <input
              id="numero-portada"
              name="numero"
              type="text"
              inputMode="numeric"
              pattern="[0-9]{1,2}"
              maxLength={2}
              required
              placeholder="Ej: 27"
              className="h-12 w-full min-w-0 rounded-xl border-0 bg-white px-4 text-center font-mono text-xl font-bold text-[#10203A] placeholder:text-[#7B858F] focus:outline-none focus:ring-2 focus:ring-[#E7A63C] sm:max-w-[160px]"
            />
            <button type="submit" className="h-12 shrink-0 rounded-xl bg-[#E7A63C] px-6 text-base font-bold text-[#10203A] hover:opacity-90">
              Buscar
            </button>
          </div>
        </form>


        <Suspense
          fallback={
            <>
              <div className="mb-8">
                <PizarronDelDia loterias={listaLoterias} fechaSeleccionada={hoy} fechaTitulo={fechaTitulo} />
              </div>

              <a
                href="/resumen"
                className="mb-8 flex items-center justify-between rounded-xl border border-[#10203A]/12 bg-white px-5 py-4 shadow-[0_1px_3px_rgba(16,32,58,0.08)] transition hover:shadow-md"
              >
                <div>
                  <p className="font-[family-name:var(--font-display)] text-lg font-bold text-[#10203A]">Resumen de resultados de {etiquetaFechaResumen(fechaResumenRelleno).toLowerCase()}</p>
                  <p className="font-mono text-xs" style={{ color: COLOR_TEXTO_SECUNDARIO }}>{resumenRelleno.length} resultados publicados, agrupados por lotería</p>
                </div>
                <span className="font-mono text-sm font-semibold text-[#1E4D8C]">Ver resumen →</span>
              </a>

              <a
                href={"https://wa.me/?text=" + encodeURIComponent(`🎯 Resultados de hoy ${fechaTitulo} — La Bankera RD\n\nVer todos los resultados 👉 https://labankerard.com`)}
                target="_blank"
                rel="noopener noreferrer"
                className="mb-8 flex items-center justify-between rounded-xl border border-[#10203A]/12 bg-white px-5 py-4 shadow-[0_1px_3px_rgba(16,32,58,0.08)] transition hover:shadow-md"
              >
                <div>
                  <p className="font-[family-name:var(--font-display)] text-lg font-bold text-[#10203A]">Compartir resultados de hoy por WhatsApp</p>
                  <p className="font-mono text-xs" style={{ color: COLOR_TEXTO_SECUNDARIO }}>Abre WhatsApp con el mensaje ya escrito, listo para enviar</p>
                </div>
                <span className="font-mono text-sm font-semibold text-[#007A33]">Compartir →</span>
              </a>
            </>
          }
        >
          <ResultadosPortada loterias={loteriasCliente} fechaMasReciente={ultimosResultados[0]?.fecha || hoy} hoy={hoy} />
        </Suspense>

        <SeccionExplorar />

        {error ? (
          <div className="mb-6 rounded-lg border border-[#E4573D]/40 bg-[#E4573D]/5 p-4 text-sm text-[#B23B26]">No pudimos cargar los datos: {error.message}</div>
        ) : null}

        <a
          href="/loterias"
          className="mb-8 flex items-center justify-between rounded-xl border border-[#10203A]/12 bg-white px-5 py-4 shadow-[0_1px_3px_rgba(16,32,58,0.08)] transition hover:shadow-md"
        >
          <div>
            <p className="font-[family-name:var(--font-display)] text-lg font-bold text-[#10203A]">Ver todas las loterías</p>
            <p className="font-mono text-xs" style={{ color: COLOR_TEXTO_SECUNDARIO }}>{listaLoterias.length} loterías activas y sus horarios</p>
          </div>
          <span className="font-mono text-sm font-semibold text-[#1E4D8C]">Ver todas →</span>
        </a>

        <div className="mb-8 rounded-xl border border-[#10203A]/12 bg-white px-5 py-4 shadow-[0_1px_3px_rgba(16,32,58,0.08)]">
          <div className="mb-3 flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl" style={{ backgroundColor: "#007A331A" }}>
              <IconoCalculadora />
            </div>
            <div>
              <p className="font-[family-name:var(--font-display)] text-lg font-bold text-[#10203A]">Calculadoras laborales RD</p>
              <p className="text-base text-[#2E3B48]">Saca tus cuentas según el Código de Trabajo</p>
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <a
              href="/calculadora-regalia-pascual"
              className="overflow-hidden rounded-xl border border-[#10203A]/12 bg-[#FBF7EE] transition hover:shadow-md"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/api/tarjeta-explorar/regalia" alt="Regalía pascual" className="aspect-[1.9/1] w-full object-cover" />
              <div className="flex items-center justify-between px-4 py-3">
                <div>
                  <p className="text-lg font-bold text-[#10203A]">Calculadora de regalía pascual</p>
                  <p className="text-base text-[#2E3B48]">¿Cuánto te toca de doble sueldo?</p>
                </div>
                <span className="font-mono text-sm font-semibold text-[#007A33]">→</span>
              </div>
            </a>
            <a
              href="/calcular-prestaciones-rd"
              className="overflow-hidden rounded-xl border border-[#10203A]/12 bg-[#FBF7EE] transition hover:shadow-md"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/api/tarjeta-explorar/prestaciones" alt="Prestaciones laborales" className="aspect-[1.9/1] w-full object-cover" />
              <div className="flex items-center justify-between px-4 py-3">
                <div>
                  <p className="text-lg font-bold text-[#10203A]">Calculadora de prestaciones laborales</p>
                  <p className="text-base text-[#2E3B48]">¿Te botaron o renunciaste?</p>
                </div>
                <span className="font-mono text-sm font-semibold text-[#007A33]">→</span>
              </div>
            </a>
          </div>
        </div>

        <section className="mt-8 rounded-xl border border-[#10203A]/12 bg-white p-5 sm:p-8">
          <h2 className="mb-4 font-[family-name:var(--font-display)] text-2xl font-bold text-[#10203A]">
            Guía de las Loterías Dominicanas
          </h2>
          <p className="mb-8 text-base leading-relaxed">
            En La Bankera RD reunimos cada día los resultados de las principales loterías de República Dominicana en
            un solo lugar, para que consultarlos sea rápido y sencillo. Aquí te explicamos qué lotería es cada una,
            qué productos ofrece y a qué hora se juega, para que sepas exactamente cuándo revisar tu número.
          </p>

          <div className="mb-6">
            <h3 className="mb-3 inline-block rounded-lg px-3 py-1.5 font-[family-name:var(--font-display)] text-lg font-bold text-white" style={{ backgroundColor: COLOR_VERDE_RD }}>Leidsa</h3>
            <p className="mb-2 text-base leading-relaxed" style={{ color: COLOR_TEXTO_SECUNDARIO }}>
              Una de las loterías más jugadas del país, con varios sorteos seguidos cada noche. Los domingos el
              sorteo se adelanta a las 3:55 p.m.
            </p>
            <ul className="ml-5 list-disc text-base">
              <li>Quiniela Palé — 8:55 p.m. (3:55 p.m. los domingos)</li>
              <li>Pega 3 Más — 8:55 p.m. (3:55 p.m. los domingos)</li>
              <li>Loto Pool — 8:55 p.m. (3:55 p.m. los domingos)</li>
              <li>Super Kino TV — 8:55 p.m. (3:55 p.m. los domingos)</li>
              <li>Loto Más (miércoles y sábados) — 8:55 p.m.</li>
            </ul>
          </div>

          <div className="mb-6">
            <h3 className="mb-3 inline-block rounded-lg px-3 py-1.5 font-[family-name:var(--font-display)] text-lg font-bold text-white" style={{ backgroundColor: COLOR_VERDE_RD }}>Lotería Nacional</h3>
            <p className="mb-2 text-base leading-relaxed" style={{ color: COLOR_TEXTO_SECUNDARIO }}>
              Una de las loterías con más historia en el país, con sorteo de tarde y de noche.
            </p>
            <ul className="ml-5 list-disc text-base">
              <li>Gana Más — 2:30 p.m.</li>
              <li>Juega + Pega + — 2:30 p.m.</li>
              <li>Quiniela Nacional (Noche) — 9:00 p.m. de lunes a sábado, 6:00 p.m. los domingos</li>
            </ul>
          </div>

          <div className="mb-6">
            <h3 className="mb-3 inline-block rounded-lg px-3 py-1.5 font-[family-name:var(--font-display)] text-lg font-bold text-white" style={{ backgroundColor: COLOR_VERDE_RD }}>Loteka</h3>
            <p className="mb-2 text-base leading-relaxed" style={{ color: COLOR_TEXTO_SECUNDARIO }}>
              Todos sus sorteos corren a la misma hora, por la noche.
            </p>
            <ul className="ml-5 list-disc text-base">
              <li>Quiniela Loteka — 7:55 p.m.</li>
              <li>Mega Lotto (lunes y jueves) — 7:55 p.m.</li>
              <li>Mega Chances — 7:55 p.m.</li>
              <li>La Repartidera — 7:55 p.m.</li>
              <li>Toca 3 — 7:55 p.m.</li>
            </ul>
          </div>

          <div className="mb-6">
            <h3 className="mb-3 inline-block rounded-lg px-3 py-1.5 font-[family-name:var(--font-display)] text-lg font-bold text-white" style={{ backgroundColor: COLOR_VERDE_RD }}>Lotería Real</h3>
            <p className="mb-2 text-base leading-relaxed" style={{ color: COLOR_TEXTO_SECUNDARIO }}>
              Sortea al mediodía, antes que la mayoría de las demás loterías.
            </p>
            <ul className="ml-5 list-disc text-base">
              <li>Quiniela Real — 12:55 p.m.</li>
              <li>Tu Fecha — 12:55 p.m.</li>
              <li>Loto Pool Real — 12:55 p.m.</li>
              <li>Nueva Yol Real — 12:55 p.m.</li>
              <li>Repartidera Real — 1:00 p.m.</li>
              <li>Loto Real (martes y viernes) — 12:55 p.m.</li>
              <li>Chance Real — 8:00 p.m.</li>
              <li>Súper Palé Real — 8:00 p.m.</li>
              <li>Loto Pool Noche — 8:00 p.m.</li>
            </ul>
          </div>

          <div className="mb-6">
            <h3 className="mb-3 inline-block rounded-lg px-3 py-1.5 font-[family-name:var(--font-display)] text-lg font-bold text-white" style={{ backgroundColor: COLOR_VERDE_RD }}>LoteDom</h3>
            <ul className="ml-5 list-disc text-base">
              <li>Quiniela Lotedom — 12:00 p.m.</li>
              <li>Quemaito — 12:00 p.m.</li>
              <li>Lotedom Super Palé — 12:00 p.m.</li>
              <li>Agarra 4 — 12:00 p.m.</li>
            </ul>
          </div>

          <div className="mb-6">
            <h3 className="mb-3 inline-block rounded-lg px-3 py-1.5 font-[family-name:var(--font-display)] text-lg font-bold text-white" style={{ backgroundColor: COLOR_VERDE_RD }}>La Primera y La Suerte Dominicana</h3>
            <ul className="ml-5 list-disc text-base">
              <li>Quiniela La Primera — 12:00 p.m.</li>
              <li>Quinielón Día — 12:00 p.m.</li>
              <li>La Primera Noche — 8:00 p.m.</li>
              <li>Quinielón Noche — 8:00 p.m.</li>
              <li>Loto 5 — 8:00 p.m.</li>
              <li>Quiniela La Suerte — 12:30 p.m.</li>
              <li>La Suerte Tarde — 6:00 p.m.</li>
            </ul>
          </div>

          <div className="mb-6">
            <h3 className="mb-3 inline-block rounded-lg px-3 py-1.5 font-[family-name:var(--font-display)] text-lg font-bold text-white" style={{ backgroundColor: COLOR_VERDE_RD }}>Loterías internacionales</h3>
            <p className="mb-2 text-base leading-relaxed" style={{ color: COLOR_TEXTO_SECUNDARIO }}>
              Además de las loterías dominicanas, en La Bankera RD también puedes consultar resultados de sorteos que
              se juegan en Estados Unidos y el Caribe.
            </p>
            <ul className="ml-5 list-disc text-base">
              <li>New York — tarde (2:30 p.m.) y noche (10:30 p.m.)</li>
              <li>Florida — día (1:30 p.m.) y noche (10:00 p.m.)</li>
              <li>Anguila — 10:00 a.m., mediodía (1:00 p.m.), tarde (6:00 p.m.) y noche (9:00 p.m.)</li>
              <li>Haití Bolet — seis sorteos al día, de 9:30 a.m. a 7:30 p.m.</li>
              <li>Sint Maarten (King Lottery) — mediodía (12:30 p.m.) y noche (7:30 p.m.)</li>
              <li>Loterías Americanas — New Jersey y Georgia, varios sorteos al día</li>
              <li>PowerBall — lunes, miércoles y sábado (11:00 p.m.)</li>
              <li>Mega Millions — martes y viernes (11:00 p.m.)</li>
            </ul>
          </div>

          <div>
            <h3 className="mb-3 inline-block rounded-lg px-3 py-1.5 font-[family-name:var(--font-display)] text-lg font-bold text-white" style={{ backgroundColor: COLOR_VERDE_RD }}>¿Qué es una Quiniela, un Palé y una Tripleta?</h3>
            <p className="text-base leading-relaxed">
              Son las formas más comunes de jugar en las loterías dominicanas, usando números del 00 al 99. En una
              <strong> quiniela</strong> se juega un solo número; en un <strong>palé</strong>, dos números combinados;
              y en una <strong>tripleta</strong>, tres números juntos. Cada lotería tiene sus propias reglas de premios
              según cuántos números aciertes y en qué posición salgan.
            </p>
          </div>
        </section>
      </main>

      <footer className="border-t border-[#10203A]/8 px-6 py-8 text-center sm:px-10">
        <p className="font-mono text-base text-[#10203A]">La Bankera RD — labankerard.com</p>
        <a href="/dias-feriados" className="mt-2 inline-block font-mono text-sm text-[#1E4D8C] hover:underline">
          Días feriados en República Dominicana 2026
        </a>
        <span className="mx-2 font-mono text-sm text-[#10203A]/30">·</span>
        <a href="/nosotros" className="mt-2 inline-block font-mono text-sm text-[#1E4D8C] hover:underline">
          Nosotros
        </a>
        <span className="mx-2 font-mono text-sm text-[#10203A]/30">·</span>
        <a href="/contacto" className="mt-2 inline-block font-mono text-sm text-[#1E4D8C] hover:underline">
          Contacto
        </a>
        <span className="mx-2 font-mono text-sm text-[#10203A]/30">·</span>
        <a href="/politica-de-privacidad" className="mt-2 inline-block font-mono text-sm text-[#1E4D8C] hover:underline">
          Política de Privacidad
        </a>
        <span className="mx-2 font-mono text-sm text-[#10203A]/30">·</span>
        <a href="/aviso-legal" className="mt-2 inline-block font-mono text-sm text-[#1E4D8C] hover:underline">
          Aviso Legal
        </a>
        <p className="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-[#10203A]">
          Aviso: Labankerard.com es un portal estrictamente informativo y no representa de manera oficial a la Lotería Nacional Dominicana ni a ninguna otra institución de juegos de azar. Para consultar reglamentos, premios vigentes, resultados definitivos y demás información institucional, le sugerimos visitar los canales oficiales autorizados de las respectivas loterías.
        </p>
      </footer>

      <a
        href="#top"
        className="fixed bottom-5 right-5 z-50 flex h-12 w-12 items-center justify-center rounded-full text-white shadow-lg"
        style={{ backgroundColor: COLOR_AZUL }}
        aria-label="Volver arriba"
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 19V5" />
          <path d="M5 12l7-7 7 7" />
        </svg>
      </a>
    </div>
  );
}
