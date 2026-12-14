#!/usr/bin/env python3
"""Arma las calles propias de Senda para la zona de la congregación, directo desde OpenStreetMap.

Lo corre GitHub Actions cada noche (.github/workflows/publicar.yml). Baja el extracto de Chile de Geofabrik
(se actualiza a diario), lo pasa por Planetiler con el esquema OpenMapTiles (el mismo que usa OpenFreeMap, así que
los estilos de index.html sirven igual) y deja los cuadritos z12-14 de la zona en <salida>/calles/, más
<salida>/calles/indice.json con la versión. Fuera de esos cuadritos la app sigue usando OpenFreeMap.

Uso: python3 dev/calles.py [salida]   (por defecto _site)
Variables opcionales: OSM_PBF=ruta (no baja Chile; para probar con otro archivo), ZONA="lon0,lat0,lon1,lat1".
"""
import gzip, hashlib, json, math, os, re, sqlite3, subprocess, sys, time, urllib.request, zipfile
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
SALIDA = Path(sys.argv[1] if len(sys.argv) > 1 else RAIZ / '_site').resolve()
TRABAJO = Path(os.environ.get('CALLES_TMP', RAIZ / 'dev' / '.calles')).resolve()
PLANETILER = 'https://github.com/onthegomap/planetiler/releases/download/v0.10.0/planetiler.jar'
CHILE = 'https://download.geofabrik.de/south-america/chile-latest.osm.pbf'
ZOOMS = (12, 13, 14)
CAPAS = 'housenumber,landcover,landuse,park,poi,transportation,transportation_name,water,waterway'


def zona():
    if os.environ.get('ZONA'):
        return [float(v) for v in os.environ['ZONA'].split(',')]
    # una sola fuente de verdad: la misma ZONA que guarda el service worker
    m = re.search(r"ZONA = \[([^\]]+)\]", (RAIZ / 'sw.js').read_text())
    return [float(v) for v in m.group(1).split(',')]


def tx(lon, z): return math.floor((lon + 180) / 360 * 2 ** z)
def ty(lat, z):
    r = math.radians(lat)
    return math.floor((1 - math.log(math.tan(r) + 1 / math.cos(r)) / math.pi) / 2 * 2 ** z)
def lon_de(x, z): return x / 2 ** z * 360 - 180
def lat_de(y, z): return math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * y / 2 ** z))))


def rangos(Z):
    # los mismos cuadritos que el service worker guarda para usar sin señal (con un cuadrito de margen)
    return {z: (tx(Z[0], z) - 1, tx(Z[2], z) + 1, ty(Z[3], z) - 1, ty(Z[1], z) + 1) for z in ZOOMS}


def bajar(url, destino):
    if destino.exists():
        return
    print('bajando', url, flush=True)
    tmp = destino.with_suffix('.parcial')
    req = urllib.request.Request(url, headers={'User-Agent': 'Senda-territorios (GitHub Actions)'})
    # a veces la red del runner falla al conectar (p. ej. "Network is unreachable"): reintenta antes de rendirse
    for intento in range(5):
        try:
            with urllib.request.urlopen(req, timeout=120) as r, open(tmp, 'wb') as f:
                while chunk := r.read(1 << 20):
                    f.write(chunk)
            break
        except OSError as e:
            if intento == 4:
                raise
            espera = 15 * 2 ** intento
            print(f'falló ({e}); reintento en {espera} s', flush=True)
            time.sleep(espera)
    tmp.rename(destino)


def fuentes_vacias(d):
    """Planetiler pide mar, lagos y Natural Earth aunque en z12-14 de Santiago no se usan: van vacíos."""
    d.mkdir(parents=True, exist_ok=True)
    def shp(nombre, tipo, prj):
        # shapefile sin figuras: encabezado de 100 bytes en .shp y .shx, y un .dbf con un campo
        cab = lambda largo: (9994).to_bytes(4, 'big') + bytes(20) + (largo // 2).to_bytes(4, 'big') + \
            (1000).to_bytes(4, 'little') + tipo.to_bytes(4, 'little') + bytes(64)
        dbf = bytes([3, 126, 1, 1]) + (0).to_bytes(4, 'little') + (65).to_bytes(2, 'little') + (5).to_bytes(2, 'little') + bytes(20) + \
            b'name'.ljust(11, b'\0') + b'C' + bytes(4) + bytes([4, 0]) + bytes(14) + b'\r\x1a'
        z = d / nombre
        if z.exists():
            return
        base = z.name.split('.')[0]
        with zipfile.ZipFile(z, 'w') as f:
            f.writestr(base + '.shp', cab(100)); f.writestr(base + '.shx', cab(100))
            f.writestr(base + '.dbf', dbf); f.writestr(base + '.prj', prj)
    GEO = 'GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984",SPHEROID["WGS_1984",6378137.0,298.257223563]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]]'
    MERC = 'PROJCS["WGS_1984_Web_Mercator_Auxiliary_Sphere",' + GEO + ',PROJECTION["Mercator_Auxiliary_Sphere"],PARAMETER["False_Easting",0.0],PARAMETER["False_Northing",0.0],PARAMETER["Central_Meridian",0.0],PARAMETER["Standard_Parallel_1",0.0],PARAMETER["Auxiliary_Sphere_Type",0.0],UNIT["Meter",1.0]]'
    shp('lake_centerline.shp.zip', 3, GEO)
    shp('water-polygons-split-3857.zip', 5, MERC)
    ne = d / 'natural_earth_vector.sqlite.zip'
    if not ne.exists():
        db = d / 'natural_earth_vector.sqlite'
        c = sqlite3.connect(db); c.execute('create table vacio(x)'); c.commit(); c.close()
        with zipfile.ZipFile(ne, 'w') as f:
            f.write(db, db.name)
        db.unlink()


def main():
    # Al publicar código (sin tocar este script) no hace falta volver a armar las calles: se reusan las ya publicadas,
    # que la corrida de cada noche mantiene al día. Así una publicación toma 1-2 minutos en vez de 10
    if os.environ.get('CALLES_REUSAR') == '1':
        if respaldo():
            return
        print('::notice::No se pudieron reusar las calles publicadas; se arman de nuevo', flush=True)
    Z = zona()
    R = rangos(Z)
    x0, x1, y0, y1 = R[ZOOMS[0]]
    # el área completa de los cuadritos más grandes, para que ninguno quede cortado
    bounds = [lon_de(x0, ZOOMS[0]), lat_de(y1 + 1, ZOOMS[0]), lon_de(x1 + 1, ZOOMS[0]), lat_de(y0, ZOOMS[0])]
    TRABAJO.mkdir(parents=True, exist_ok=True)
    src = TRABAJO / 'sources'
    fuentes_vacias(src)
    jar = TRABAJO / 'planetiler-0.10.0.jar'
    bajar(PLANETILER, jar)
    pbf = Path(os.environ['OSM_PBF']).resolve() if os.environ.get('OSM_PBF') else TRABAJO / 'chile.osm.pbf'
    if not os.environ.get('OSM_PBF'):
        if pbf.exists() and time.time() - pbf.stat().st_mtime > 6 * 3600:
            pbf.unlink()
        try:
            bajar(CHILE, pbf)
        except OSError as e:
            # Geofabrik no respondió ni tras reintentar: se publican las calles que ya están en línea (las de ayer),
            # así una caída de la red no deja a Senda sin sus calles hasta la noche siguiente
            print(f'::warning::No se pudo bajar Chile de Geofabrik ({e}); se reusan las calles ya publicadas', flush=True)
            if not respaldo():
                raise
            return
    mb = TRABAJO / 'zona.mbtiles'
    cmd = ['java', '-Xmx3g', '-jar', str(jar), f'--osm_path={pbf}', f'--output={mb}', '--force',
           f'--lake_centerlines_path={src / "lake_centerline.shp.zip"}',
           f'--water_polygons_path={src / "water-polygons-split-3857.zip"}',
           f'--natural_earth_path={src / "natural_earth_vector.sqlite.zip"}',
           f'--bounds={",".join(f"{v:.6f}" for v in bounds)}', f'--minzoom={ZOOMS[0]}', f'--maxzoom={ZOOMS[-1]}',
           f'--only_layers={CAPAS}', '--tmpdir=' + str(TRABAJO / 'tmp')]
    print(' '.join(cmd), flush=True)
    subprocess.run(cmd, check=True)

    import shutil
    out = TRABAJO / 'calles'
    shutil.rmtree(out, ignore_errors=True)
    db = sqlite3.connect(mb)
    h, n, total, vacios = hashlib.sha1(), 0, 0, 0
    for z in ZOOMS:
        a, b, c, d = R[z]
        for x in range(a, b + 1):
            for y in range(c, d + 1):
                fila = db.execute('select tile_data from tiles where zoom_level=? and tile_column=? and tile_row=?',
                                  (z, x, 2 ** z - 1 - y)).fetchone()
                datos = fila[0] if fila else gzip.compress(b'')
                if not fila:
                    vacios += 1
                p = out / str(z) / str(x) / f'{y}.pbf'
                p.parent.mkdir(parents=True, exist_ok=True)
                p.write_bytes(datos)
                h.update(f'{z}/{x}/{y}'.encode()); h.update(gzip.decompress(datos))
                n += 1; total += len(datos)
    if vacios > n // 2 and not os.environ.get('OSM_PBF'):
        raise SystemExit(f'{vacios} de {n} cuadritos vacíos: algo salió mal, no se publican')
    fecha = time.strftime('%Y-%m-%dT%H:%MZ', time.gmtime(pbf.stat().st_mtime))
    indice = {'v': h.hexdigest()[:12], 'datos': fecha, 'z': list(ZOOMS),
              'r': {str(z): R[z] for z in ZOOMS}, 'gz': 1}
    (out / 'indice.json').write_text(json.dumps(indice, separators=(',', ':')))
    shutil.rmtree(SALIDA / 'calles', ignore_errors=True)
    SALIDA.mkdir(parents=True, exist_ok=True)
    shutil.move(str(out), str(SALIDA / 'calles'))
    print(f'{n} cuadritos ({vacios} vacíos), {total / 1e6:.2f} MB, versión {indice["v"]}, datos {fecha}')



def respaldo():
    """Copia a <salida>/calles los cuadritos que la página publicada ya tiene. Devuelve False si no se pudo."""
    import shutil, urllib.error
    repo = os.environ.get('GITHUB_REPOSITORY', 'FMelladoIturriaga/mapa-territorios')
    base = os.environ.get('CALLES_RESPALDO') or f'https://{repo.split("/")[0].lower()}.github.io/{repo.split("/")[1]}/calles/'
    out = TRABAJO / 'calles-respaldo'
    shutil.rmtree(out, ignore_errors=True)
    traer = lambda ruta: urllib.request.urlopen(urllib.request.Request(base + ruta, headers={'User-Agent': 'Senda-territorios (GitHub Actions)'}), timeout=60).read()
    try:
        crudo = traer('indice.json')
        indice = json.loads(crudo)
        n = 0
        for z, (a, b, c, d) in indice['r'].items():
            for x in range(a, b + 1):
                for y in range(c, d + 1):
                    p = out / z / str(x) / f'{y}.pbf'
                    p.parent.mkdir(parents=True, exist_ok=True)
                    p.write_bytes(traer(f'{z}/{x}/{y}.pbf'))
                    n += 1
    except (OSError, ValueError, KeyError) as e:
        print(f'tampoco se pudieron traer las calles publicadas ({e})', flush=True)
        return False
    (out / 'indice.json').write_bytes(crudo)
    shutil.rmtree(SALIDA / 'calles', ignore_errors=True)
    SALIDA.mkdir(parents=True, exist_ok=True)
    shutil.move(str(out), str(SALIDA / 'calles'))
    print(f'{n} cuadritos reusados de {base}, versión {indice.get("v")}, datos {indice.get("datos")}')
    return True


if __name__ == '__main__':
    main()
