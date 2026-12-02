import { obtenerReportes } from "./api.js";

const metricaEl = document.getElementById("metrica-promedio");
const resumenEstadosEl = document.getElementById("resumen-estados");
const metricaRecibidoEl = document.getElementById("metrica-recibido");
const metricaRevisionEl = document.getElementById("metrica-revision");
const metricaReparacionEl = document.getElementById("metrica-reparacion");
const metricaSolucionadoEl = document.getElementById("metrica-solucionado");
const buscarInput = document.getElementById("buscar-codigo-publico");
const filtroBarrioSelect = document.getElementById("filtro-barrio-publico");
const btnLimpiarFiltros = document.getElementById("btn-limpiar-filtros-publico");
const tablaPublicaEl = document.getElementById("tabla-publica");
const avisoEl = document.getElementById("aviso-dashboard");
const navEntidades = document.getElementById("nav-entidades");

let todosLosReportes = [];

function obtenerUsuarioSesion() {
  try {
    const raw = sessionStorage.getItem("gironUsuario");
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function esAdministrador(usuario = obtenerUsuarioSesion()) {
  return (usuario?.rol || "").toLowerCase() === "admin";
}

function sincronizarNavegacionAdmin(esAdmin = esAdministrador()) {
  if (!navEntidades) return;
  navEntidades.style.display = esAdmin ? "" : "none";
}

function mostrarAviso(texto, tipo = "ok") {
  if (!avisoEl) {
    if (tipo === "error") console.error(texto);
    return;
  }
  avisoEl.textContent = texto;
  avisoEl.className = `mensaje-estado visible ${tipo}`;
}

function claseBadgeEstado(estado = "") {
  const limpio = estado
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  if (limpio.includes("revision")) return "badge revision";
  if (limpio.includes("reparacion")) return "badge reparacion";
  if (limpio.includes("solucionado")) return "badge solucionado";
  return "badge";
}

function formatearFechaHora(fechaIso) {
  if (!fechaIso) return "Sin fecha registrada";
  const fecha = new Date(fechaIso);
  if (Number.isNaN(fecha.getTime())) return String(fechaIso);

  return fecha.toLocaleString("es-CO", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function obtenerTotalAfectados(rep) {
  const raw = rep?.afectados ?? rep?.apoyos ?? 1;
  const num = Number(raw);
  return Number.isFinite(num) && num > 0 ? num : 1;
}

function calcularMetricas(reportes) {
  const lista = Array.isArray(reportes) ? reportes : [];
  const total = lista.length;

  const conteo = {
    Recibido: 0,
    "En revisión": 0,
    "En reparación": 0,
    Solucionado: 0,
  };

  const tiemposHoras = [];
  let totalAfectados = 0;

  for (const rep of lista) {
    if (conteo[rep.estado] !== undefined) {
      conteo[rep.estado] += 1;
    }

    totalAfectados += obtenerTotalAfectados(rep);

    if (
      rep.tiempo_estimado_horas !== null &&
      rep.tiempo_estimado_horas !== undefined &&
      String(rep.tiempo_estimado_horas).trim() !== ""
    ) {
      const h = Number(rep.tiempo_estimado_horas);
      if (!Number.isNaN(h) && h > 0) {
        tiemposHoras.push(h);
      }
    } else if (
      rep.estado === "Solucionado" &&
      rep.fecha_creacion &&
      rep.fecha_resolucion
    ) {
      const diffMs = new Date(rep.fecha_resolucion) - new Date(rep.fecha_creacion);
      const horasReal = diffMs / (1000 * 60 * 60);
      if (!Number.isNaN(horasReal) && horasReal > 0) {
        tiemposHoras.push(horasReal);
      }
    }
  }

  if (metricaRecibidoEl) metricaRecibidoEl.textContent = String(conteo["Recibido"]);
  if (metricaRevisionEl) metricaRevisionEl.textContent = String(conteo["En revisión"]);
  if (metricaReparacionEl) metricaReparacionEl.textContent = String(conteo["En reparación"]);
  if (metricaSolucionadoEl) metricaSolucionadoEl.textContent = String(conteo["Solucionado"]);

  if (metricaEl) {
    const sufijoAfectados = ` · ${totalAfectados} ${totalAfectados === 1 ? "vecino afectado" : "vecinos afectados"}`;
    if (tiemposHoras.length > 0) {
      const promedioHoras =
        tiemposHoras.reduce((acc, val) => acc + val, 0) / tiemposHoras.length;
      const promedioDias = (promedioHoras / 24).toFixed(1);
      metricaEl.innerHTML = `<strong>${promedioHoras.toFixed(1)} Horas</strong> (${promedioDias} días promedio en ${tiemposHoras.length} ${tiemposHoras.length === 1 ? "reporte con tiempo asignado" : "reportes con tiempo asignado"})${sufijoAfectados}`;
    } else {
      metricaEl.innerHTML = `<strong>Sin tiempo asignado aún</strong> (${total} ${total === 1 ? "emergencia validada" : "emergencias validadas"})${sufijoAfectados}`;
    }
  }

  if (resumenEstadosEl) {
    resumenEstadosEl.textContent = `Emergencias validadas: ${total} · Afectados: ${totalAfectados} · Recibidos: ${conteo["Recibido"]} · En revisión: ${conteo["En revisión"]} · En reparación: ${conteo["En reparación"]} · Solucionados: ${conteo["Solucionado"]}`;
  }
}

function poblarFiltroBarrios(reportes) {
  if (!filtroBarrioSelect) return;

  const valorPrevio = filtroBarrioSelect.value;
  const barrios = [
    ...new Set(
      (Array.isArray(reportes) ? reportes : [])
        .map((r) => (r.barrio || "").trim())
        .filter(Boolean)
    ),
  ].sort((a, b) => a.localeCompare(b, "es"));

  filtroBarrioSelect.innerHTML = '<option value="">Todos los barrios</option>';
  for (const barrio of barrios) {
    const option = document.createElement("option");
    option.value = barrio;
    option.textContent = barrio;
    if (barrio === valorPrevio) {
      option.selected = true;
    }
    filtroBarrioSelect.appendChild(option);
  }
}

function filtrarReportesPublicos() {
  const termino = (buscarInput?.value || "").trim().toLowerCase();
  const barrioSel = (filtroBarrioSelect?.value || "").trim();

  return todosLosReportes.filter((rep) => {
    if (barrioSel && (rep.barrio || "").trim() !== barrioSel) {
      return false;
    }
    if (!termino) return true;

    const codigo = String(rep.codigo_seguimiento || rep.id || "").toLowerCase();
    const barrio = String(rep.barrio || "").toLowerCase();
    const categoria = String(rep.categoria || "").toLowerCase();
    const entidad = String(rep.entidad || "").toLowerCase();
    const descripcion = String(rep.descripcion || "").toLowerCase();

    return (
      codigo.includes(termino) ||
      barrio.includes(termino) ||
      categoria.includes(termino) ||
      entidad.includes(termino) ||
      descripcion.includes(termino)
    );
  });
}

function renderizarTablaPublica(reportes) {
  if (!tablaPublicaEl) return;

  if (!Array.isArray(reportes) || reportes.length === 0) {
    tablaPublicaEl.innerHTML =
      '<tr><td colspan="7">No hay reportes públicos validados que coincidan con la búsqueda.</td></tr>';
    return;
  }

  tablaPublicaEl.innerHTML = "";

  for (const rep of reportes) {
    const tr = document.createElement("tr");
    const afectados = obtenerTotalAfectados(rep);

    const tdCodigo = document.createElement("td");
    tdCodigo.textContent = rep.codigo_seguimiento || `#${rep.id}`;

    const tdBarrio = document.createElement("td");
    tdBarrio.textContent = rep.barrio || "Sin especificar";

    const tdCatEnt = document.createElement("td");
    tdCatEnt.textContent = `${rep.categoria || "General"} · ${rep.entidad || "Entidad municipal"}`;

    const tdDesc = document.createElement("td");
    const textoBase = rep.descripcion || "Sin descripción";
    tdDesc.textContent = `${textoBase} (${afectados} ${afectados === 1 ? "afectado" : "afectados"})`;

    const tdEstado = document.createElement("td");
    const badge = document.createElement("span");
    badge.className = claseBadgeEstado(rep.estado);
    badge.textContent = rep.estado || "Recibido";
    tdEstado.appendChild(badge);

    const tdFechaCreacion = document.createElement("td");
    tdFechaCreacion.textContent = formatearFechaHora(rep.fecha_creacion);

    const tdFechaCulminacion = document.createElement("td");
    tdFechaCulminacion.textContent =
      rep.estado === "Solucionado" && rep.fecha_resolucion
        ? formatearFechaHora(rep.fecha_resolucion)
        : "Pendiente";

    tr.append(
      tdCodigo,
      tdBarrio,
      tdCatEnt,
      tdDesc,
      tdEstado,
      tdFechaCreacion,
      tdFechaCulminacion
    );
    tablaPublicaEl.appendChild(tr);
  }
}

function aplicarFiltrosPublicos() {
  renderizarTablaPublica(filtrarReportesPublicos());
}

buscarInput?.addEventListener("input", aplicarFiltrosPublicos);
filtroBarrioSelect?.addEventListener("change", aplicarFiltrosPublicos);

btnLimpiarFiltros?.addEventListener("click", () => {
  if (buscarInput) buscarInput.value = "";
  if (filtroBarrioSelect) filtroBarrioSelect.value = "";
  aplicarFiltrosPublicos();
});

async function cargarDashboardPublico() {
  sincronizarNavegacionAdmin();

  try {
    const reportes = await obtenerReportes({ solo_validados: true });
    const lista = Array.isArray(reportes) ? reportes : [];
    todosLosReportes = lista.filter((rep) => rep.validado !== false && rep.validado !== 0);
    calcularMetricas(todosLosReportes);
    poblarFiltroBarrios(todosLosReportes);
    aplicarFiltrosPublicos();
  } catch (err) {
    if (metricaEl) {
      metricaEl.innerHTML = "<strong>No disponible</strong>";
    }
    if (tablaPublicaEl) {
      tablaPublicaEl.innerHTML =
        '<tr><td colspan="7">No se pudieron cargar los reportes públicos.</td></tr>';
    }
    mostrarAviso(`Error al cargar métricas públicas: ${err.message}`, "error");
  }
}

sincronizarNavegacionAdmin();
cargarDashboardPublico();