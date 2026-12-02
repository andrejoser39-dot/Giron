const DEFAULT_API_BASE_URL = "http://127.0.0.1:5000";

function resolverApiBaseUrl() {
  if (typeof window !== "undefined" && window.GIRON_API_URL) {
    return String(window.GIRON_API_URL).replace(/\/+$/, "");
  }
  return DEFAULT_API_BASE_URL;
}

export const API_BASE_URL = resolverApiBaseUrl();

function obtenerCabecerasAuth() {
  const headers = {};
  try {
    const raw = sessionStorage.getItem("gironUsuario");
    const usuario = raw ? JSON.parse(raw) : null;
    if (usuario?.id) headers["X-User-Id"] = String(usuario.id);
    if (usuario?.email) headers["X-User-Email"] = String(usuario.email);
  } catch (_) {
    // Ignorar errores de lectura de sessionStorage
  }
  return headers;
}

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
 * Verifica si existen reportes activos cercanos de la misma categoría.
 * @param {number} latitud
 * @param {number} longitud
 * @param {number} [radioMetros=12]
 * @param {number|string|null} [categoriaId=null]
 */
export function verificarDuplicado(
  latitud,
  longitud,
  radioMetros = 12,
  categoriaId = null
) {
  const cuerpo = {
    latitud: Number(latitud),
    longitud: Number(longitud),
    radio_metros: Number(radioMetros),
  };
  if (categoriaId !== undefined && categoriaId !== null && categoriaId !== "") {
    cuerpo.categoria_id = Number(categoriaId);
  }

  return peticionJson("/verificar-duplicado", {
    method: "POST",
    body: JSON.stringify(cuerpo),
  });
}

/**
 * Crea un nuevo reporte ciudadano o suma como damnificado a una emergencia existente.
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
 * Lista reportes con filtros opcionales por estado, entidad, barrio, validación o archivado.
 * @param {{
 *   estado?: string,
 *   entidad_id?: number|string,
 *   barrio?: string,
 *   solo_validados?: boolean,
 *   archivado?: boolean,
 *   incluir_archivados?: boolean
 * }} [filtros={}]
 */
export function obtenerReportes(filtros = {}) {
  const params = new URLSearchParams();
  if (filtros.estado) params.set("estado", filtros.estado);
  if (filtros.entidad_id) params.set("entidad_id", filtros.entidad_id);
  if (filtros.barrio) params.set("barrio", filtros.barrio);
  if (filtros.solo_validados) params.set("solo_validados", "true");
  if (filtros.archivado !== undefined) {
    params.set("archivado", filtros.archivado ? "true" : "false");
  }
  if (filtros.incluir_archivados) params.set("incluir_archivados", "true");

  const query = params.toString();
  const ruta = query ? `/api/reportes?${query}` : "/api/reportes";
  return peticionJson(ruta, {
    method: "GET",
    headers: obtenerCabecerasAuth(),
  });
}

/**
 * Marca un reporte como validado por el administrador para hacerlo público.
 * @param {number|string} reporteId
 */
export function validarReporte(reporteId) {
  return peticionJson(`/api/reportes/${encodeURIComponent(reporteId)}/validar`, {
    method: "PATCH",
    headers: obtenerCabecerasAuth(),
  });
}

/**
 * Archiva un reporte en estado Solucionado para sacarlo de la bandeja activa.
 * @param {number|string} reporteId
 */
export function archivarReporte(reporteId) {
  return peticionJson(`/api/reportes/${encodeURIComponent(reporteId)}/archivar`, {
    method: "PATCH",
    headers: obtenerCabecerasAuth(),
  });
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
    headers: obtenerCabecerasAuth(),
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

/**
 * Elimina definitivamente un reporte en MySQL (solo administrador).
 * @param {number|string} reporteId
 */
export function eliminarReporte(reporteId) {
  return peticionJson(`/api/reportes/${encodeURIComponent(reporteId)}`, {
    method: "DELETE",
    headers: obtenerCabecerasAuth(),
  });
}