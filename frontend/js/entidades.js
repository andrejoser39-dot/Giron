import { actualizarEstadoReporte, obtenerReportes } from "./api.js";

const tbody = document.getElementById("tabla-reportes");
const avisoEntidades = document.getElementById("aviso-entidades");
const subtituloAcceso = document.getElementById("subtitulo-acceso");
const bloqueRestringido = document.getElementById("bloque-acceso-restringido");
const bloqueGestionAdmin = document.getElementById("bloque-gestion-admin");
const navEntidades = document.getElementById("nav-entidades");
const buscarInput = document.getElementById("buscar-codigo-entidades");
const filtroEntidadSelect = document.getElementById("filtro-entidad-entidades");
const filtroBarrioSelect = document.getElementById("filtro-barrio-entidades");
const btnLimpiarFiltros = document.getElementById("btn-limpiar-filtros-entidades");

const ESTADOS = ["Recibido", "En revisión", "En reparación", "Solucionado"];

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
  if (!avisoEntidades) {
    if (tipo === "error") console.error(texto);
    return;
  }
  avisoEntidades.textContent = texto;
  avisoEntidades.className = `mensaje-estado visible ${tipo}`;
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

function poblarOpcionesFiltros(reportes) {
  const lista = Array.isArray(reportes) ? reportes : [];

  if (filtroEntidadSelect) {
    const prevEntidad = filtroEntidadSelect.value;
    const entidades = [
      ...new Set(
        lista
          .map((r) => (r.entidad || "").trim())
          .filter(Boolean)
      ),
    ].sort((a, b) => a.localeCompare(b, "es"));

    filtroEntidadSelect.innerHTML = '<option value="">Todas las entidades</option>';
    for (const ent of entidades) {
      const opt = document.createElement("option");
      opt.value = ent;
      opt.textContent = ent;
      if (ent === prevEntidad) opt.selected = true;
      filtroEntidadSelect.appendChild(opt);
    }
  }

  if (filtroBarrioSelect) {
    const prevBarrio = filtroBarrioSelect.value;
    const barrios = [
      ...new Set(
        lista
          .map((r) => (r.barrio || "").trim())
          .filter(Boolean)
      ),
    ].sort((a, b) => a.localeCompare(b, "es"));

    filtroBarrioSelect.innerHTML = '<option value="">Todos los barrios</option>';
    for (const bar of barrios) {
      const opt = document.createElement("option");
      opt.value = bar;
      opt.textContent = bar;
      if (bar === prevBarrio) opt.selected = true;
      filtroBarrioSelect.appendChild(opt);
    }
  }
}

function filtrarReportes() {
  const termino = (buscarInput?.value || "").trim().toLowerCase();
  const entidadSel = (filtroEntidadSelect?.value || "").trim();
  const barrioSel = (filtroBarrioSelect?.value || "").trim();

  return todosLosReportes.filter((rep) => {
    if (entidadSel && (rep.entidad || "").trim() !== entidadSel) {
      return false;
    }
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

function renderizarReportesAdmin(reportes) {
  if (!tbody) return;
  tbody.innerHTML = "";

  if (!Array.isArray(reportes) || reportes.length === 0) {
    const filaVacia = document.createElement("tr");
    const celda = document.createElement("td");
    celda.colSpan = 7;
    celda.textContent = "No hay reportes que coincidan con el filtro actual.";
    filaVacia.appendChild(celda);
    tbody.appendChild(filaVacia);
    return;
  }

  for (const rep of reportes) {
    const tr = document.createElement("tr");

    const tdId = document.createElement("td");
    tdId.textContent = rep.codigo_seguimiento || `#${rep.id}`;

    const tdBarrio = document.createElement("td");
    tdBarrio.textContent = rep.barrio || "Sin especificar";

    const tdCatEnt = document.createElement("td");
    tdCatEnt.textContent = `${rep.categoria || "General"} · ${rep.entidad || "Entidad municipal"}`;

    const tdDesc = document.createElement("td");
    tdDesc.textContent = rep.descripcion || "Sin descripción";

    const tdEstado = document.createElement("td");
    const badge = document.createElement("span");
    badge.className = claseBadgeEstado(rep.estado);
    badge.textContent = rep.estado || "Recibido";
    tdEstado.appendChild(badge);

    const tdTiempo = document.createElement("td");
    const inputHoras = document.createElement("input");
    inputHoras.type = "number";
    inputHoras.min = "1";
    inputHoras.max = "2160";
    inputHoras.placeholder = "Horas (ej. 48)";
    inputHoras.value = rep.tiempo_estimado_horas ?? "";
    inputHoras.style.width = "110px";
    inputHoras.setAttribute(
      "aria-label",
      `Tiempo requerido en horas para ${rep.codigo_seguimiento || rep.id}`
    );
    tdTiempo.appendChild(inputHoras);

    const tdAccion = document.createElement("td");
    const select = document.createElement("select");
    select.setAttribute(
      "aria-label",
      `Cambiar estado de ${rep.codigo_seguimiento || rep.id}`
    );

    for (const estado of ESTADOS) {
      const option = document.createElement("option");
      option.value = estado;
      option.textContent = estado;
      if (estado === rep.estado) {
        option.selected = true;
      }
      select.appendChild(option);
    }

    const btnGuardar = document.createElement("button");
    btnGuardar.type = "button";
    btnGuardar.className = "btn btn-primary";
    btnGuardar.textContent = "Guardar";
    btnGuardar.style.marginLeft = "0.45rem";
    btnGuardar.style.padding = "0.45rem 0.75rem";
    btnGuardar.style.fontSize = "0.82rem";

    btnGuardar.addEventListener("click", async () => {
      btnGuardar.disabled = true;
      select.disabled = true;
      inputHoras.disabled = true;

      const nuevoEstado = select.value;
      const rawHoras = inputHoras.value.trim();
      const horasNumero = rawHoras === "" ? null : Number(rawHoras);

      try {
        const res = await actualizarEstadoReporte(rep.id, nuevoEstado, horasNumero);
        rep.estado = res.estado;
        rep.tiempo_estimado_horas = res.tiempo_estimado_horas;
        badge.className = claseBadgeEstado(res.estado);
        badge.textContent = res.estado;
        inputHoras.value = res.tiempo_estimado_horas ?? "";

        mostrarAviso(
          `Reporte ${rep.codigo_seguimiento || `#${rep.id}`} actualizado a "${res.estado}".`,
          "ok"
        );
      } catch (err) {
        mostrarAviso(
          `No se pudo actualizar el reporte ${rep.codigo_seguimiento || `#${rep.id}`}: ${err.message}`,
          "error"
        );
      } finally {
        btnGuardar.disabled = false;
        select.disabled = false;
        inputHoras.disabled = false;
      }
    });

    tdAccion.appendChild(select);
    tdAccion.appendChild(btnGuardar);

    tr.append(tdId, tdBarrio, tdCatEnt, tdDesc, tdEstado, tdTiempo, tdAccion);
    tbody.appendChild(tr);
  }
}

function aplicarFiltrosYRenderizar() {
  renderizarReportesAdmin(filtrarReportes());
}

buscarInput?.addEventListener("input", aplicarFiltrosYRenderizar);
filtroEntidadSelect?.addEventListener("change", aplicarFiltrosYRenderizar);
filtroBarrioSelect?.addEventListener("change", aplicarFiltrosYRenderizar);

btnLimpiarFiltros?.addEventListener("click", () => {
  if (buscarInput) buscarInput.value = "";
  if (filtroEntidadSelect) filtroEntidadSelect.value = "";
  if (filtroBarrioSelect) filtroBarrioSelect.value = "";
  aplicarFiltrosYRenderizar();
});

async function cargarReportesVista() {
  const usuario = obtenerUsuarioSesion();
  const esAdmin = esAdministrador(usuario);
  sincronizarNavegacionAdmin(esAdmin);

  if (!esAdmin) {
    if (bloqueRestringido) bloqueRestringido.style.display = "block";
    if (bloqueGestionAdmin) bloqueGestionAdmin.style.display = "none";
    mostrarAviso(
      "Acceso restringido: esta vista es exclusiva para el administrador.",
      "error"
    );
    return;
  }

  if (bloqueRestringido) bloqueRestringido.style.display = "none";
  if (bloqueGestionAdmin) bloqueGestionAdmin.style.display = "block";

  if (subtituloAcceso) {
    subtituloAcceso.textContent = `Sesión administrativa (${usuario.email}): gestiona estados, horas requeridas y filtros por barrio o entidad.`;
  }

  try {
    const reportes = await obtenerReportes();
    todosLosReportes = Array.isArray(reportes) ? reportes : [];
    poblarOpcionesFiltros(todosLosReportes);
    aplicarFiltrosYRenderizar();
  } catch (err) {
    if (tbody) {
      tbody.innerHTML = '<tr><td colspan="7">No se pudieron cargar los reportes.</td></tr>';
    }
    mostrarAviso(`Error al cargar reportes: ${err.message}`, "error");
  }
}

sincronizarNavegacionAdmin();
cargarReportesVista();