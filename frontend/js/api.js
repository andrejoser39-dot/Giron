const DEFAULT_API_BASE_URL = "http://127.0.0.1:5000";

function resolverApiBaseUrl() {
  if (typeof window !== "undefined" && window.GIRON_API_URL) {
    return String(window.GIRON_API_URL).replace(/\/+$/, "");
  }
  return DEFAULT_API_BASE_URL;
}

export const API_BASE_URL = resolverApiBaseUrl();

async function peticionJson(ruta, opciones = {}) {
  const url = `${API_BASE_URL}${ruta}`;
  const headers = {
    ...(opciones.headers || {}),
  };

  // Solo asignar Content-Type JSON cuando el body no es FormData
  const esFormData =
    typeof FormData !== "undefined" && opciones.body instanceof FormData;
  if (!esFormData && opciones.body && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }

  let respuesta;
  try {
    respuesta = await fetch(url, {
      ...opciones,
      headers,
    });
  } catch (errorRed) {
    throw new Error(
      `No se pudo conectar con el servidor GIRON (${API_BASE_URL}). Verifica que Flask esté encendido.`
    );
  }

  let datos = null;
  const texto = await respuesta.text();
  if (texto) {
    try {
      datos = JSON.parse(texto);
    } catch (_) {
      datos = { mensaje: texto };
    }
  }

  if (!respuesta.ok) {
    const mensajeError =
      (datos && (datos.error || datos.mensaje)) ||
      `Error HTTP ${respuesta.status}`;
    const err = new Error(mensajeError);
    err.status = respuesta.status;
    err.data = datos;
    throw err;
  }

  return datos;
}

/**
 * Comprueba el estado del backend y la conexión a MySQL.
 * Retorna: { status: "ok", database: "conectada" }
 */
export function verificarSalud() {
  return peticionJson("/api/health", { method: "GET" });
}

/**
 * Verifica si existen reportes activos cercanos a las coordenadas dadas.
 * @param {number} latitud
 * @param {number} longitud
 * @param {number} [radioMetros=20]
 */
export function verificarDuplicado(latitud, longitud, radioMetros = 20) {
  return peticionJson("/verificar-duplicado", {
    method: "POST",
    body: JSON.stringify({
      latitud: Number(latitud),
      longitud: Number(longitud),
      radio_metros: Number(radioMetros),
    }),
  });
}

/**
 * Crea un nuevo reporte ciudadano (soporta FormData con foto y barrio o payload JSON).
 * @param {FormData|Object} payload
 */
export function crearReporte(payload) {
  const esFormData =
    typeof FormData !== "undefined" && payload instanceof FormData;

  return peticionJson("/api/reportes", {
    method: "POST",
    body: esFormData ? payload : JSON.stringify(payload),
  });
}

/**
 * Lista reportes con filtros opcionales por estado, entidad o barrio.
 * @param {{ estado?: string, entidad_id?: number|string, barrio?: string }} [filtros={}]
 */
export function obtenerReportes(filtros = {}) {
  const params = new URLSearchParams();
  if (filtros.estado) params.set("estado", filtros.estado);
  if (filtros.entidad_id) params.set("entidad_id", filtros.entidad_id);
  if (filtros.barrio) params.set("barrio", filtros.barrio);

  const query = params.toString();
  const ruta = query ? `/api/reportes?${query}` : "/api/reportes";
  return peticionJson(ruta, { method: "GET" });
}

/**
 * Actualiza el estado, opcionalmente el tiempo estimado (en horas)
 * y la reclasificación de categoría/entidad de un reporte en MySQL.
 * @param {number|string} reporteId
 * @param {"Recibido"|"En revisión"|"En reparación"|"Solucionado"} estado
 * @param {number|null} [tiempoEstimadoHoras=null]
 * @param {{ categoria_id?: number|null, entidad_id?: number|null }} [clasificacion={}]
 */
export function actualizarEstadoReporte(
  reporteId,
  estado,
  tiempoEstimadoHoras = null,
  clasificacion = {}
) {
  const headers = {};
  try {
    const raw = sessionStorage.getItem("gironUsuario");
    const usuario = raw ? JSON.parse(raw) : null;
    if (usuario?.id) headers["X-User-Id"] = String(usuario.id);
    if (usuario?.email) headers["X-User-Email"] = String(usuario.email);
  } catch (_) {
    // Ignorar errores de lectura de sessionStorage
  }

  const cuerpo = { estado };
  if (tiempoEstimadoHoras !== undefined && tiempoEstimadoHoras !== null) {
    cuerpo.tiempo_estimado_horas = tiempoEstimadoHoras;
  }
  if (clasificacion.categoria_id !== undefined && clasificacion.categoria_id !== null) {
    cuerpo.categoria_id = clasificacion.categoria_id;
  }
  if (clasificacion.entidad_id !== undefined && clasificacion.entidad_id !== null) {
    cuerpo.entidad_id = clasificacion.entidad_id;
  }

  return peticionJson(`/api/reportes/${encodeURIComponent(reporteId)}/estado`, {
    method: "PATCH",
    headers,
    body: JSON.stringify(cuerpo),
  });
}

/**
 * Construye la URL pública de una evidencia subida en /uploads/...
 * @param {string|null|undefined} fotoUrl
 */
export function resolverUrlEvidencia(fotoUrl) {
  if (!fotoUrl) return "";
  if (/^https?:\/\//i.test(fotoUrl)) return fotoUrl;
  const rutaNormalizada = fotoUrl.startsWith("/") ? fotoUrl : `/${fotoUrl}`;
  return `${API_BASE_URL}${rutaNormalizada}`;
}

/**
 * Registra un nuevo usuario ciudadano en MySQL.
 * @param {{ nombre?: string, email: string, password: string }} datos
 */
export function registrarUsuario(datos) {
  return peticionJson("/api/usuarios", {
    method: "POST",
    body: JSON.stringify({
      nombre: datos.nombre,
      email: datos.email,
      password: datos.password,
    }),
  });
}

/**
 * Autentica un usuario existente y devuelve su perfil y rol.
 * @param {{ email: string, password: string }} credenciales
 */
export function iniciarSesion(credenciales) {
  return peticionJson("/api/login", {
    method: "POST",
    body: JSON.stringify({
      email: credenciales.email,
      password: credenciales.password,
    }),
  });
}