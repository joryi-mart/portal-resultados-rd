"""
Guardar los 6 sorteos de Haiti Bolet desde enloteria.com - La BankeraRD
================================================================================
loteriasdominicanas.us (la fuente de guardar_resultados_v3.py) dejo de publicar
los sorteos de las 9:30, 10:30 y 11:30 AM el 20-nov-2026, y el de las 7:30 PM
el 23-nov. enloteria.com publica los 6 con datos estructurados (JSON-LD), igual
que Anguila (ver guardar_anguila_horas.py), asi que se leen de ahi.

Solo se usa el sorteo normal de 3 numeros ("Haiti Bolet 9:30 AM"); los "Pick 3"
y "Pick 4" de la misma hora son otros juegos y se ignoran.

Uso:
  python scraper/guardar_haiti_bolet.py            -> resultados de hoy
  python scraper/guardar_haiti_bolet.py --dias 20  -> ademas, los ultimos 20 dias
"""

import json
import re
import sys
import time
from datetime import datetime, timedelta

import requests

from guardar_anguila_horas import (
    HEADERS,
    SUPABASE_SERVICE_KEY,
    SUPABASE_URL,
    guardar,
    hoy_rd,
)

URL_HOY = "https://enloteria.com/resultados-haiti-bolet"

# Nombre exacto en enloteria.com -> (id del sorteo en Supabase, trozo de la URL por fecha)
SORTEOS = {
    "Haiti Bolet 9:30 AM": (129, "9-30-am"),
    "Haiti Bolet 10:30 AM": (130, "10-30-am"),
    "Haiti Bolet 11:30 AM": (131, "11-30-am"),
    "Haiti Bolet 5:30 PM": (132, "5-30-pm"),
    "Haiti Bolet 6:30 PM": (133, "6-30-pm"),
    "Haiti Bolet 7:30 PM": (134, "7-30-pm"),
}


def eventos_de_la_pagina(html):
    """[(nombre, fecha, [n1, n2, n3])] de los sorteos normales de Haiti Bolet."""
    salida = []
    for bloque in re.findall(r'<script type="application/ld\+json">(.*?)</script>', html, re.S):
        try:
            datos = json.loads(bloque)
        except ValueError:
            continue
        pendientes = [datos]
        while pendientes:
            nodo = pendientes.pop()
            if isinstance(nodo, list):
                pendientes.extend(nodo)
                continue
            if not isinstance(nodo, dict):
                continue
            pendientes.extend(v for v in nodo.values() if isinstance(v, (list, dict)))
            nombre = str(nodo.get("name", "")).strip()
            if nodo.get("@type") != "Event" or nombre not in SORTEOS:
                continue
            m = re.match(r"(\d{4}-\d{2}-\d{2})", str(nodo.get("startDate", "")))
            if not m:
                continue
            premios = {}
            for p in nodo.get("additionalProperty") or []:
                if "Premio" in str(p.get("name", "")):
                    premios[str(p.get("name"))] = str(p.get("value", "")).strip()
            numeros = [premios.get(k) for k in ("Primer Premio", "Segundo Premio", "Tercer Premio")]
            if all(n and re.fullmatch(r"\d{1,2}", n) for n in numeros):
                salida.append((nombre, m.group(1), [n.zfill(2) for n in numeros]))
    return salida


def main():
    if "PEGA_AQUI" in SUPABASE_URL or "PEGA_AQUI" in SUPABASE_SERVICE_KEY:
        print("Falta configurar SUPABASE_URL y SUPABASE_SERVICE_KEY.")
        return

    dias = 0
    if "--dias" in sys.argv:
        dias = int(sys.argv[sys.argv.index("--dias") + 1])

    hoy = hoy_rd()
    print(f"Hoy (RD): {hoy}\n")

    # 1) Hoy: una sola pagina trae los 6 sorteos.
    try:
        resp = requests.get(URL_HOY, headers=HEADERS, timeout=30)
        resp.raise_for_status()
        for nombre, fecha, numeros in eventos_de_la_pagina(resp.text):
            if fecha != hoy:
                continue
            sorteo_id = SORTEOS[nombre][0]
            print(f"  ✅ {nombre} -> sorteo {sorteo_id}: {numeros} ({guardar(sorteo_id, fecha, numeros)})")
    except Exception as e:
        print(f"  ❌ Error con {URL_HOY}: {e}")

    # 2) Historial (solo si se pide con --dias): una pagina por sorteo y fecha.
    for d in range(1, dias + 1):
        fecha = (datetime.strptime(hoy, "%Y-%m-%d") - timedelta(days=d)).strftime("%Y-%m-%d")
        for nombre, (sorteo_id, trozo) in SORTEOS.items():
            url = f"https://enloteria.com/resultados-haiti-bolet-{trozo}-{fecha}"
            try:
                resp = requests.get(url, headers=HEADERS, timeout=30)
                if resp.status_code != 200:
                    print(f"  ⚠️ {url}: {resp.status_code}")
                    continue
                encontrado = [e for e in eventos_de_la_pagina(resp.text) if e[0] == nombre and e[1] == fecha]
                if not encontrado:
                    print(f"  ⚠️ {fecha} {nombre}: sin resultado en la pagina")
                    continue
                print(f"  ✅ {fecha} {nombre}: {encontrado[0][2]} ({guardar(sorteo_id, fecha, encontrado[0][2])})")
            except Exception as e:
                print(f"  ❌ Error con {url}: {e}")
            time.sleep(1)  # sin apurar a la pagina de origen


if __name__ == "__main__":
    main()
