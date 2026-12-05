import type { Metadata } from "next";
import Image from "next/image";
import "./globals.css";
import GoogleAnalytics from "./GoogleAnalytics";
import RegistrarServiceWorker from "./RegistrarServiceWorker";
import AvisoCookies from "./AvisoCookies";
import PieLoterias from "./PieLoterias";

export const metadata: Metadata = {
  metadataBase: new URL("https://labankerard.com"),
  title: {
    default: "La Bankera RD | Resultados de Loterías Dominicanas en Vivo",
    template: "%s | La Bankera RD",
  },
  description:
    "Resultados en vivo de las loterías dominicanas: Nacional, Leidsa, Loteka, Real, Lotedom, La Primera y más. Además, Béisbol/MLB, NBA, Fútbol y Cine en un solo lugar.",
  keywords: [
    "loterias dominicanas",
    "resultados leidsa",
    "loteria nacional resultados",
    "loteka resultados",
    "quiniela dominicana",
    "resultados de hoy republica dominicana",
  ],
  openGraph: {
    title: "La Bankera RD | Resultados de Loterías Dominicanas en Vivo",
    description:
      "Resultados en vivo de las loterías dominicanas, actualizados al instante. Consulta Leidsa, Nacional, Loteka, Real y más.",
    siteName: "La Bankera RD",
    locale: "es_DO",
    type: "website",
  },
  robots: {
    index: true,
    follow: true,
  },
  verification: {
    google: "apU7UVQ3xQ4OMuAYP_tnxutKp5PFpskn8X6PuS_BT3M",
  },
  appleWebApp: {
    title: "La Bankera RD",
    statusBarStyle: "black-translucent",
  },
};

export const viewport = {
  themeColor: "#FFFFFF",
};

// WebSite + Organization: la organizacion (nombre, logo y redes) ayuda a que
// Google reconozca la marca "La Bankera RD" como una entidad propia.
const datosEstructurados = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": "https://labankerard.com/#organizacion",
      name: "La Bankera RD",
      alternateName: "La Bankera",
      url: "https://labankerard.com",
      logo: { "@type": "ImageObject", url: "https://labankerard.com/logo-icon.png", width: 512, height: 512 },
      description: "Portal informativo de República Dominicana: resultados de loterías, deportes, calculadoras laborales y datos útiles.",
      areaServed: { "@type": "Country", name: "República Dominicana" },
      sameAs: ["https://www.facebook.com/profile.php?id=1315560834976047"],
    },
    {
      "@type": "WebSite",
      "@id": "https://labankerard.com/#sitio",
      name: "La Bankera RD",
      url: "https://labankerard.com",
      description:
        "Resultados en vivo de las loterías dominicanas, Béisbol/MLB, NBA, Fútbol y Cine.",
      inLanguage: "es-DO",
      publisher: { "@id": "https://labankerard.com/#organizacion" },
      potentialAction: {
        "@type": "SearchAction",
        target: "https://labankerard.com/buscador?numero={search_term_string}",
        "query-input": "required name=search_term_string",
      },
    },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es" className="h-full antialiased">
      <head>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(datosEstructurados) }}
        />
        <GoogleAnalytics />
        <RegistrarServiceWorker />
        {/* Google AdSense. Va como <script async> normal (no next/script)
            para que el verificador de AdSense lo vea en el HTML de cada
            pagina; async hace que no frene la carga de los resultados. */}
        <script
          async
          src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-4284071944196543"
          crossOrigin="anonymous"
        ></script>
      </head>
      <body className="min-h-full flex flex-col">
        {/* Encabezado claro y minimalista (5-dic-2026). */}
        <div className="sticky top-0 z-50 border-b border-[#E6E3DB] bg-white px-4 py-1.5 sm:px-8">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-3">
            <a href="/" className="flex items-center gap-2">
              <Image src="/logo-circulo.png" alt="Logo de La Bankera RD" width={28} height={28} className="h-7 w-7" priority />
              <span className="text-lg font-bold leading-none text-[#10203A]">
                La Bankera<span className="text-[#B7791F]">RD</span>
              </span>
            </a>
            <a href="/buscador" aria-label="Buscar un número" className="flex h-11 w-11 items-center justify-center rounded-full text-[#10203A] hover:bg-[#F6F5F1]">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                <circle cx="11" cy="11" r="7" />
                <path d="M20 20l-3.5-3.5" />
              </svg>
            </a>
          </div>
        </div>
        {children}
        <PieLoterias />
        <AvisoCookies />
      </body>
    </html>
  );
}