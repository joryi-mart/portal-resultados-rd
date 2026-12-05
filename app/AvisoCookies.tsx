"use client";

import { useEffect, useState } from "react";

const CLAVE_LOCALSTORAGE = "aviso-cookies-aceptado";

export default function AvisoCookies() {
  const [visible, setVisible] = useState(false);

  useEffect(function () {
    try {
      if (localStorage.getItem(CLAVE_LOCALSTORAGE) !== "1") {
        setVisible(true);
      }
    } catch {
      // Si el navegador bloquea localStorage, mostramos el aviso igual.
      setVisible(true);
    }
  }, []);

  function aceptar() {
    try {
      localStorage.setItem(CLAVE_LOCALSTORAGE, "1");
    } catch {
      // Sin localStorage el aviso volverá a salir en la próxima visita, no es grave.
    }
    setVisible(false);
  }

  if (!visible) return null;

  return (
    // Franja delgada (5-dic-2026): antes tapaba una cuarta parte de la pantalla del celular.
    <div className="fixed inset-x-0 bottom-0 z-[60] border-t border-[#10203A]/10 bg-[#10203A] px-4 py-2 sm:px-8">
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-3">
        <p className="text-xs leading-snug text-[#D5DEEA] sm:text-sm">
          Usamos cookies para medir las visitas.{" "}
          <a href="/politica-de-privacidad" className="underline">Más información</a>
        </p>
        <button
          onClick={aceptar}
          className="shrink-0 rounded-lg px-4 py-2 font-mono text-sm font-bold text-[#10203A]"
          style={{ backgroundColor: "#E7A63C" }}
        >
          Entendido
        </button>
      </div>
    </div>
  );
}
