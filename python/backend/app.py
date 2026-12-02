import math
import os
import secrets
from datetime import datetime, timezone
from pathlib import Path

from dbutils.pooled_db import PooledDB
from dotenv import load_dotenv
from flask import Flask, jsonify, request, send_from_directory
from flask_cors import CORS
import pymysql
from werkzeug.security import check_password_hash, generate_password_hash
from werkzeug.utils import secure_filename

BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR.parent.parent / ".env")

app = Flask(__name__)
CORS(app)

UPLOAD_FOLDER = BASE_DIR / "uploads"
UPLOAD_FOLDER.mkdir(parents=True, exist_ok=True)
ALLOWED_EXTENSIONS = {"png", "jpg", "jpeg", "webp"}

max_upload_mb = int(os.getenv("MAX_UPLOAD_MB", "5"))
app.config["MAX_CONTENT_LENGTH"] = max_upload_mb * 1024 * 1024

pool = PooledDB(
    creator=pymysql,
    maxconnections=10,
    mincached=2,
    maxcached=5,
    blocking=True,
    host=os.getenv("DB_HOST", "127.0.0.1"),
    port=int(os.getenv("DB_PORT", "3306")),
    user=os.getenv("DB_USER", "root"),
    password=os.getenv("DB_PASSWORD", ""),
    database=os.getenv("DB_NAME", "giron_db"),
    charset="utf8mb4",
    cursorclass=pymysql.cursors.DictCursor,
    autocommit=False,
)


def obtener_conexion():
    return pool.connection()


def extension_permitida(filename: str) -> bool:
    return "." in filename and filename.rsplit(".", 1)[1].lower() in ALLOWED_EXTENSIONS


def distancia_metros(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    radio_tierra = 6371000.0
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lambda = math.radians(lon2 - lon1)

    a = (
        math.sin(d_phi / 2) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2) ** 2
    )
    return 2 * radio_tierra * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def generar_codigo_seguimiento() -> str:
    return f"GIR-{secrets.token_hex(3).upper()}"


def obtener_usuario_solicitante(cur):
    """Verifica el usuario por cabecera X-User-Id o X-User-Email contra MySQL."""
    user_id = (request.headers.get("X-User-Id") or "").strip()
    user_email = (request.headers.get("X-User-Email") or "").strip().lower()

    if user_id.isdigit():
        cur.execute(
            "SELECT id, nombre, email, rol FROM usuarios WHERE id = %s",
            (int(user_id),),
        )
        return cur.fetchone()

    if user_email:
        cur.execute(
            "SELECT id, nombre, email, rol FROM usuarios WHERE email = %s",
            (user_email,),
        )
        return cur.fetchone()

    return None


@app.errorhandler(400)
def bad_request(err):
    return jsonify({"error": getattr(err, "description", "Solicitud inválida")}), 400


@app.errorhandler(404)
def not_found(err):
    return jsonify({"error": "Recurso no encontrado"}), 404


@app.errorhandler(413)
def archivo_muy_grande(err):
    return jsonify({"error": f"El archivo supera el límite de {max_upload_mb} MB"}), 413


@app.errorhandler(Exception)
def internal_error(err):
    app.logger.exception("Error no controlado en el servidor: %s", err)
    return jsonify({"error": "Error interno del servidor"}), 500


@app.route("/api/health", methods=["GET"])
def health():
    conn = None
    try:
        conn = obtener_conexion()
        with conn.cursor() as cur:
            cur.execute("SELECT 1 AS ok")
            cur.fetchone()
        return jsonify({"status": "ok", "database": "conectada"}), 200
    finally:
        if conn:
            conn.close()


@app.route("/api/usuarios", methods=["POST"])
def registrar_usuario():
    datos = request.get_json(silent=True) or request.form or {}
    email = (datos.get("email") or datos.get("correo") or "").strip().lower()
    password = datos.get("password") or datos.get("contrasena") or ""
    nombre = (datos.get("nombre") or "").strip()

    if not email or "@" not in email or "." not in email.split("@")[-1]:
        return jsonify({"error": "Ingresa un correo electrónico válido"}), 400

    if len(password) < 6:
        return jsonify({"error": "La contraseña debe tener al menos 6 caracteres"}), 400

    if not nombre:
        nombre = email.split("@")[0][:120] or "Ciudadano"

    password_hash = generate_password_hash(password)

    conn = None
    try:
        conn = obtener_conexion()
        with conn.cursor() as cur:
            cur.execute("SELECT id FROM usuarios WHERE email = %s", (email,))
            if cur.fetchone():
                return jsonify({"error": "Ese correo ya está registrado"}), 409

            cur.execute(
                "INSERT INTO usuarios (nombre, email, password_hash) VALUES (%s, %s, %s)",
                (nombre, email, password_hash),
            )
            nuevo_id = cur.lastrowid

        conn.commit()
        return jsonify({
            "id": nuevo_id,
            "nombre": nombre,
            "email": email,
            "rol": "ciudadano",
            "mensaje": "Usuario registrado correctamente",
        }), 201
    except Exception:
        if conn:
            conn.rollback()
        raise
    finally:
        if conn:
            conn.close()


@app.route("/api/login", methods=["POST"])
def iniciar_sesion():
    datos = request.get_json(silent=True) or request.form or {}
    email = (datos.get("email") or datos.get("correo") or "").strip().lower()
    password = datos.get("password") or datos.get("contrasena") or ""

    if not email or not password:
        return jsonify({"error": "Debes ingresar tu correo y contraseña"}), 400

    conn = None
    try:
        conn = obtener_conexion()
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT id, nombre, email, password_hash, rol
                FROM usuarios
                WHERE email = %s
                """,
                (email,),
            )
            usuario = cur.fetchone()

        if not usuario or not check_password_hash(usuario["password_hash"], password):
            return jsonify({"error": "Correo o contraseña incorrectos"}), 401

        return jsonify({
            "id": usuario["id"],
            "nombre": usuario["nombre"],
            "email": usuario["email"],
            "rol": usuario["rol"],
            "mensaje": f"Sesión iniciada como {usuario['rol']}",
        }), 200
    finally:
        if conn:
            conn.close()


@app.route("/verificar-duplicado", methods=["POST"])
def verificar_duplicado():
    data = request.get_json(silent=True) or {}
    try:
        lat = float(data.get("latitud"))
        lng = float(data.get("longitud"))
    except (TypeError, ValueError):
        return jsonify({"error": "Latitud y longitud válidas son obligatorias"}), 400

    radio_metros = float(data.get("radio_metros", 12.0))
    categoria_raw = data.get("categoria_id")
    categoria_id = None
    if categoria_raw is not None and str(categoria_raw).strip() != "":
        try:
            categoria_id = int(categoria_raw)
        except (TypeError, ValueError):
            categoria_id = None

    delta = max(radio_metros / 111000.0 * 1.5, 0.0002)

    sql = """
        SELECT id, codigo_seguimiento, descripcion, categoria_id, latitud, longitud, afectados, estado
        FROM reportes
        WHERE estado != 'Solucionado'
          AND archivado = 0
          AND reporte_padre_id IS NULL
          AND latitud BETWEEN %s AND %s
          AND longitud BETWEEN %s AND %s
    """
    params = [lat - delta, lat + delta, lng - delta, lng + delta]

    if categoria_id is not None:
        sql += " AND categoria_id = %s"
        params.append(categoria_id)

    conn = None
    try:
        conn = obtener_conexion()
        with conn.cursor() as cur:
            cur.execute(sql, params)
            candidatos = cur.fetchall()

        cercanos = []
        for rep in candidatos:
            dist = distancia_metros(lat, lng, float(rep["latitud"]), float(rep["longitud"]))
            if dist <= radio_metros:
                cercanos.append({**rep, "distancia_metros": round(dist, 1)})

        cercanos.sort(key=lambda item: item["distancia_metros"])

        if cercanos:
            principal = cercanos[0]
            return jsonify({
                "es_duplicado": True,
                "reporte_id": principal["id"],
                "codigo_seguimiento": principal["codigo_seguimiento"],
                "afectados": principal["afectados"],
                "distancia_metros": principal["distancia_metros"],
                "mensaje": (
                    f"Ya existe una emergencia activa de esta categoría a {principal['distancia_metros']} m "
                    f"(código {principal['codigo_seguimiento']}, {principal['afectados']} afectados). "
                    f"Al enviar te sumarás como damnificado."
                ),
            }), 200

        return jsonify({"es_duplicado": False}), 200
    finally:
        if conn:
            conn.close()


@app.route("/api/reportes", methods=["POST"])
def crear_reporte():
    datos = request.form if request.form else (request.get_json(silent=True) or {})

    descripcion = (datos.get("descripcion") or "").strip()
    if not descripcion:
        return jsonify({"error": "La descripción es obligatoria"}), 400

    barrio_raw = (datos.get("barrio") or "").strip()
    barrio = barrio_raw[:100] if barrio_raw else None

    try:
        categoria_id = int(datos.get("categoria_id", 1))
        lat = float(datos.get("latitud"))
        lng = float(datos.get("longitud"))
    except (TypeError, ValueError):
        return jsonify({"error": "Categoría, latitud y longitud deben ser valores válidos"}), 400

    if not (-90.0 <= lat <= 90.0 and -180.0 <= lng <= 180.0):
        return jsonify({"error": "Coordenadas fuera de rango"}), 400

    es_anonimo = str(datos.get("modo_anonimo", "false")).lower() == "true"
    usuario_id = None
    if not es_anonimo and datos.get("usuario_id"):
        try:
            usuario_id = int(datos.get("usuario_id"))
        except ValueError:
            usuario_id = None

    radio_afectacion_metros = 12.0
    delta = 0.0002

    conn = None
    try:
        conn = obtener_conexion()
        with conn.cursor() as cur:
            cur.execute("SELECT id, entidad_id FROM categorias WHERE id = %s", (categoria_id,))
            cat = cur.fetchone()
            if not cat:
                return jsonify({"error": "La categoría seleccionada no existe"}), 400

            entidad_id = cat["entidad_id"]

            # Solo sumar como afectado si existe emergencia activa no archivada cercana (< 12 m)
            # de la MISMA categoría, para no fusionar problemas distintos en la misma cuadra.
            cur.execute(
                """
                SELECT id, codigo_seguimiento, barrio, estado, validado, afectados, latitud, longitud
                FROM reportes
                WHERE estado != 'Solucionado'
                  AND archivado = 0
                  AND reporte_padre_id IS NULL
                  AND categoria_id = %s
                  AND latitud BETWEEN %s AND %s
                  AND longitud BETWEEN %s AND %s
                ORDER BY creado_en ASC
                """,
                (categoria_id, lat - delta, lat + delta, lng - delta, lng + delta),
            )
            emergencia_existente = None
            for cand in cur.fetchall():
                if (
                    distancia_metros(lat, lng, float(cand["latitud"]), float(cand["longitud"]))
                    <= radio_afectacion_metros
                ):
                    emergencia_existente = cand
                    break

            if emergencia_existente:
                emergencia_id = emergencia_existente["id"]
                ya_registrado = False

                if usuario_id is not None:
                    cur.execute(
                        """
                        SELECT id FROM reporte_afectados
                        WHERE reporte_id = %s AND usuario_id = %s
                        """,
                        (emergencia_id, usuario_id),
                    )
                    ya_registrado = cur.fetchone() is not None

                if not ya_registrado:
                    cur.execute(
                        """
                        INSERT INTO reporte_afectados (reporte_id, usuario_id, es_anonimo)
                        VALUES (%s, %s, %s)
                        """,
                        (emergencia_id, usuario_id, 1 if es_anonimo else 0),
                    )
                    cur.execute(
                        """
                        UPDATE reportes
                        SET afectados = afectados + 1, apoyos = apoyos + 1
                        WHERE id = %s
                        """,
                        (emergencia_id,),
                    )

                cur.execute("SELECT afectados FROM reportes WHERE id = %s", (emergencia_id,))
                actualizada = cur.fetchone()

                conn.commit()
                return jsonify({
                    "id": emergencia_id,
                    "codigo_seguimiento": emergencia_existente["codigo_seguimiento"],
                    "barrio": emergencia_existente["barrio"] or barrio,
                    "estado": emergencia_existente["estado"],
                    "validado": bool(emergencia_existente["validado"]),
                    "afectados": actualizada["afectados"] if actualizada else emergencia_existente["afectados"],
                    "sumado_a_emergencia": True,
                    "ya_estaba_registrado": ya_registrado,
                }), 200

            foto_url = None
            archivo_foto = request.files.get("foto")
            if archivo_foto and archivo_foto.filename:
                if not extension_permitida(archivo_foto.filename):
                    return jsonify({"error": "Formato de imagen no permitido (usa png, jpg, jpeg o webp)"}), 400
                ext = archivo_foto.filename.rsplit(".", 1)[1].lower()
                nombre_seguro = secure_filename(f"{secrets.token_hex(8)}.{ext}")
                archivo_foto.save(UPLOAD_FOLDER / nombre_seguro)
                foto_url = f"/uploads/{nombre_seguro}"

            codigo = generar_codigo_seguimiento()
            cur.execute(
                """
                INSERT INTO reportes (
                    codigo_seguimiento, usuario_id, categoria_id, entidad_id,
                    reporte_padre_id, descripcion, barrio, latitud, longitud,
                    foto_url, estado, validado, afectados
                ) VALUES (%s, %s, %s, %s, NULL, %s, %s, %s, %s, %s, 'Recibido', FALSE, 1)
                """,
                (
                    codigo,
                    usuario_id,
                    categoria_id,
                    entidad_id,
                    descripcion,
                    barrio,
                    lat,
                    lng,
                    foto_url,
                ),
            )
            nuevo_id = cur.lastrowid

            cur.execute(
                """
                INSERT INTO reporte_afectados (reporte_id, usuario_id, es_anonimo)
                VALUES (%s, %s, %s)
                """,
                (nuevo_id, usuario_id, 1 if es_anonimo else 0),
            )

        conn.commit()
        return jsonify({
            "id": nuevo_id,
            "codigo_seguimiento": codigo,
            "barrio": barrio,
            "estado": "Recibido",
            "validado": False,
            "afectados": 1,
            "sumado_a_emergencia": False,
        }), 201
    except Exception:
        if conn:
            conn.rollback()
        raise
    finally:
        if conn:
            conn.close()


@app.route("/api/reportes", methods=["GET"])
def listar_reportes():
    estado = (request.args.get("estado") or "").strip()
    entidad_id = (request.args.get("entidad_id") or "").strip()
    barrio = (request.args.get("barrio") or "").strip()
    solo_validados = (request.args.get("solo_validados") or "").strip().lower() in {
        "1",
        "true",
        "si",
        "sí",
    }
    archivado_raw = (request.args.get("archivado") or "").strip().lower()
    incluir_archivados_raw = (request.args.get("incluir_archivados") or "").strip().lower()

    ver_archivados = archivado_raw in {"1", "true", "si", "sí", "yes"}
    incluir_archivados = incluir_archivados_raw in {"1", "true", "si", "sí", "yes"}

    sql = """
        SELECT
            r.id,
            r.codigo_seguimiento,
            r.descripcion,
            r.barrio,
            r.latitud,
            r.longitud,
            r.foto_url,
            r.estado,
            r.validado,
            r.archivado,
            r.archivado_en,
            r.tiempo_estimado_horas,
            r.apoyos,
            r.afectados,
            r.reporte_padre_id,
            r.creado_en AS fecha_creacion,
            r.actualizado_en,
            r.fecha_resolucion,
            c.nombre AS categoria,
            e.id AS entidad_id,
            e.nombre AS entidad
        FROM reportes r
        JOIN categorias c ON r.categoria_id = c.id
        JOIN entidades e ON r.entidad_id = e.id
        WHERE 1=1
    """
    params = []

    conn = None
    try:
        conn = obtener_conexion()
        with conn.cursor() as cur:
            if ver_archivados or incluir_archivados:
                solicitante = obtener_usuario_solicitante(cur)
                if not solicitante or (solicitante.get("rol") or "").lower() != "admin":
                    return jsonify({"error": "Acceso exclusivo para administradores"}), 403

            if ver_archivados:
                sql += " AND COALESCE(r.archivado, 0) = 1"
            elif not incluir_archivados:
                sql += " AND COALESCE(r.archivado, 0) = 0"

            if solo_validados:
                sql += " AND r.validado = 1"

            if estado:
                sql += " AND r.estado = %s"
                params.append(estado)

            if entidad_id:
                sql += " AND r.entidad_id = %s"
                params.append(entidad_id)

            if barrio:
                sql += " AND LOWER(TRIM(r.barrio)) = LOWER(%s)"
                params.append(barrio)

            sql += " ORDER BY r.creado_en DESC LIMIT 200"

            cur.execute(sql, params)
            filas = cur.fetchall()

        for fila in filas:
            fila["validado"] = bool(fila.get("validado"))
            fila["archivado"] = bool(fila.get("archivado"))
            for campo in ("fecha_creacion", "actualizado_en", "fecha_resolucion", "archivado_en"):
                if isinstance(fila.get(campo), datetime):
                    fila[campo] = fila[campo].isoformat()

        return jsonify(filas), 200
    finally:
        if conn:
            conn.close()


@app.route("/api/reportes/<int:reporte_id>/validar", methods=["PATCH"])
def validar_reporte(reporte_id: int):
    conn = None
    try:
        conn = obtener_conexion()
        with conn.cursor() as cur:
            solicitante = obtener_usuario_solicitante(cur)
            if not solicitante:
                return jsonify({"error": "Debes iniciar sesión para validar reportes"}), 401

            if (solicitante.get("rol") or "").lower() != "admin":
                return jsonify({"error": "Acceso exclusivo para administradores"}), 403

            cur.execute("SELECT id, validado FROM reportes WHERE id = %s", (reporte_id,))
            rep = cur.fetchone()
            if not rep:
                return jsonify({"error": "Reporte no encontrado"}), 404

            cur.execute("UPDATE reportes SET validado = TRUE WHERE id = %s", (reporte_id,))

        conn.commit()
        return jsonify({"id": reporte_id, "validado": True}), 200
    except Exception:
        if conn:
            conn.rollback()
        raise
    finally:
        if conn:
            conn.close()


@app.route("/api/reportes/<int:reporte_id>/archivar", methods=["PATCH"])
def archivar_reporte(reporte_id: int):
    conn = None
    try:
        conn = obtener_conexion()
        with conn.cursor() as cur:
            solicitante = obtener_usuario_solicitante(cur)
            if not solicitante:
                return jsonify({"error": "Debes iniciar sesión para archivar reportes"}), 401

            if (solicitante.get("rol") or "").lower() != "admin":
                return jsonify({"error": "Acceso exclusivo para administradores"}), 403

            cur.execute(
                "SELECT id, estado, archivado FROM reportes WHERE id = %s",
                (reporte_id,),
            )
            rep = cur.fetchone()
            if not rep:
                return jsonify({"error": "Reporte no encontrado"}), 404

            if rep["estado"] != "Solucionado":
                return jsonify({"error": "Solo se pueden archivar reportes en estado Solucionado"}), 400

            ahora = datetime.now(timezone.utc).replace(tzinfo=None)
            cur.execute(
                """
                UPDATE reportes
                SET archivado = TRUE, archivado_en = %s, validado = TRUE
                WHERE id = %s
                """,
                (ahora, reporte_id),
            )

        conn.commit()
        return jsonify({"id": reporte_id, "archivado": True}), 200
    except Exception:
        if conn:
            conn.rollback()
        raise
    finally:
        if conn:
            conn.close()


@app.route("/api/reportes/<int:reporte_id>", methods=["DELETE"])
def eliminar_reporte(reporte_id: int):
    conn = None
    try:
        conn = obtener_conexion()
        with conn.cursor() as cur:
            solicitante = obtener_usuario_solicitante(cur)
            if not solicitante:
                return jsonify({"error": "Debes iniciar sesión para eliminar reportes"}), 401

            if (solicitante.get("rol") or "").lower() != "admin":
                return jsonify({"error": "Acceso exclusivo para administradores"}), 403

            cur.execute("SELECT id FROM reportes WHERE id = %s", (reporte_id,))
            rep = cur.fetchone()
            if not rep:
                return jsonify({"error": "Reporte no encontrado"}), 404

            cur.execute("DELETE FROM reportes WHERE id = %s", (reporte_id,))

        conn.commit()
        return jsonify({"id": reporte_id, "eliminado": True}), 200
    except Exception:
        if conn:
            conn.rollback()
        raise
    finally:
        if conn:
            conn.close()


@app.route("/api/reportes/<int:reporte_id>/estado", methods=["PATCH"])
def actualizar_estado_reporte(reporte_id: int):
    data = request.get_json(silent=True) or {}
    nuevo_estado = (data.get("estado") or "").strip()
    estados_validos = {"Recibido", "En revisión", "En reparación", "Solucionado"}

    if nuevo_estado not in estados_validos:
        return jsonify({"error": "Estado no válido"}), 400

    tiempo_raw = data.get("tiempo_estimado_horas")
    tiempo_horas = None
    if tiempo_raw is not None and str(tiempo_raw).strip() != "":
        try:
            tiempo_horas = int(tiempo_raw)
            if tiempo_horas < 1 or tiempo_horas > 2160:
                return jsonify({"error": "El tiempo requerido debe estar entre 1 y 2160 horas"}), 400
        except (TypeError, ValueError):
            return jsonify({"error": "El tiempo requerido debe ser un número entero de horas"}), 400

    conn = None
    try:
        conn = obtener_conexion()
        with conn.cursor() as cur:
            solicitante = obtener_usuario_solicitante(cur)
            if not solicitante:
                return jsonify({"error": "Debes iniciar sesión para modificar reportes"}), 401

            if (solicitante.get("rol") or "").lower() != "admin":
                return jsonify({"error": "Acceso exclusivo para administradores"}), 403

            cur.execute(
                "SELECT id, estado, tiempo_estimado_horas FROM reportes WHERE id = %s",
                (reporte_id,),
            )
            actual = cur.fetchone()
            if not actual:
                return jsonify({"error": "Reporte no encontrado"}), 404

            tiempo_final = (
                tiempo_horas if tiempo_raw is not None and str(tiempo_raw).strip() != ""
                else actual["tiempo_estimado_horas"]
            )

            validar_al_avanzar = nuevo_estado != "Recibido"

            if nuevo_estado == "Solucionado":
                ahora = datetime.now(timezone.utc).replace(tzinfo=None)
                cur.execute(
                    """
                    UPDATE reportes
                    SET estado = %s,
                        tiempo_estimado_horas = %s,
                        fecha_resolucion = %s,
                        validado = CASE WHEN %s THEN TRUE ELSE validado END
                    WHERE id = %s
                    """,
                    (nuevo_estado, tiempo_final, ahora, 1 if validar_al_avanzar else 0, reporte_id),
                )
            else:
                cur.execute(
                    """
                    UPDATE reportes
                    SET estado = %s,
                        tiempo_estimado_horas = %s,
                        fecha_resolucion = NULL,
                        validado = CASE WHEN %s THEN TRUE ELSE validado END
                    WHERE id = %s
                    """,
                    (nuevo_estado, tiempo_final, 1 if validar_al_avanzar else 0, reporte_id),
                )

        conn.commit()
        return jsonify({
            "id": reporte_id,
            "estado": nuevo_estado,
            "tiempo_estimado_horas": tiempo_final,
            "validado": True if validar_al_avanzar else None,
        }), 200
    except Exception:
        if conn:
            conn.rollback()
        raise
    finally:
        if conn:
            conn.close()


@app.route("/uploads/<path:filename>", methods=["GET"])
def servir_evidencia(filename):
    return send_from_directory(UPLOAD_FOLDER, filename)


if __name__ == "__main__":
    puerto = int(os.getenv("FLASK_PORT", "5000"))
    app.run(host="0.0.0.0", port=puerto, debug=os.getenv("FLASK_ENV") == "development")