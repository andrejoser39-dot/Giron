export const API_BASE_URL = "http://localhost:5000";

async function request(endpoint, options = {}) {
  const url = `${API_BASE_URL}${endpoint}`;
  const isFormData = options.body instanceof FormData;

  const headers = {
    ...(isFormData ? {} : { "Content-Type": "application/json" }),
    ...(options.headers || {}),
  };

  let response;
  try {
    response = await fetch(url, { ...options, headers });
  } catch {
    throw new Error("No fue posible conectar con el servidor. Verifica que el backend esté activo.");
  }

  let data = null;
  const contentType = response.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    data = await response.json();
  }

  if (!response.ok) {
    const mensaje = (data && (data.error || data.mensaje)) || `Error HTTP ${response.status}`;
    throw new Error(mensaje);
  }

  return data;
}

export const api = {
  verificarDuplicado(latitud, longitud, reportesActivos = []) {
    return request("/verificar-duplicado", {
      method: "POST",
      body: JSON.stringify({
        latitud,
        longitud,
        reportes_activos: reportesActivos,
      }),
    });
  },

  crearReporte(formData) {
    return request("/api/reportes", {
      method: "POST",
      body: formData,
    });
  },

  listarReportes(params = {}) {
    const query = new URLSearchParams(params).toString();
    return request(`/api/reportes${query ? `?${query}` : ""}`);
  },

  actualizarEstadoReporte(id, estado) {
    return request(`/api/reportes/${id}/estado`, {
      method: "PATCH",
      body: JSON.stringify({ estado }),
    });
  },
};