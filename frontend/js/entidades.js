import {
  actualizarEstadoReporte,
  archivarReporte,
  eliminarReporte,
  obtenerReportes,
  validarReporte,
} from "./api.js";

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
const btnToggleArchivados = document.getElementById("btn-toggle-archivados");

const ESTADOS = ["Recibido", "En revisión", "En reparación", "Solucionado"];

let todosLosReportes = [];
let viendoArchivados = false;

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

function formatearFechaHora(fechaIso) {
  if (!fechaIso) return "Sin registro";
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

function estaValidado(rep) {
  return rep?.validado === true || rep?.validado === 1;
}

function resumirResolucionYEficacia(rep) {
  const inicio = rep.fecha_creacion ? new Date(rep.fecha_creacion) : null;
  const fin = rep.fecha_resolucion ? new Date(rep.fecha_resolucion) : null;

  if (rep.estado === "Solucionado" && fin && !Number.isNaN(fin.getTime())) {
    let eficaciaTexto = "Resuelto";
    if (inicio && !Number.isNaN(inicio.getTime())) {
      const horas = Math.max(0.1, (fin - inicio) / (1000 * 60 * 60));
      eficaciaTexto =
        horas >= 24
          ? `Resuelto en ${horas.toFixed(1)} h (${(horas / 24).toFixed(1)} d)`
          : `Resuelto en ${horas.toFixed(1)} h`;
    }
    return {
      fechaTexto: formatearFechaHora(rep.fecha_resolucion),
      eficaciaTexto,
    };
  }

  let abiertoTexto = "En curso";
  if (inicio && !Number.isNaN(inicio.getTime())) {
    const horasAbierto = Math.max(0, (Date.now() - inicio) / (1000 * 60 * 60));
    abiertoTexto = `Abierto hace ${horasAbierto.toFixed(1)} h`;
  }

  return {
    fechaTexto: "Pendiente",
    eficaciaTexto: abiertoTexto,
  };
}

function sincronizarBotonArchivados() {
  if (!btnToggleArchivados) return;
  btnToggleArchivados.textContent = viendoArchivados
    ? "Ver activos"
    : "Ver archivados";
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
    celda.colSpan = 8;
    celda.textContent = viendoArchivados
      ? "No hay reportes archivados que coincidan con el filtro actual."
      : "No hay reportes que coincidan con el filtro actual.";
    filaVacia.appendChild(celda);
    tbody.appendChild(filaVacia);
    return;
  }

  for (const rep of reportes) {
    const tr = document.createElement("tr");
    const afectados = obtenerTotalAfectados(rep);

    const tdId = document.createElement("td");
    tdId.textContent = rep.codigo_seguimiento || `#${rep.id}`;

    const tdBarrio = document.createElement("td");
    tdBarrio.textContent = rep.barrio || "Sin especificar";

    const tdCatEnt = document.createElement("td");
    tdCatEnt.textContent = `${rep.categoria || "General"} · ${rep.entidad || "Entidad municipal"}`;

    const tdDesc = document.createElement("td");
    const estadoArchivo = viendoArchivados
      ? `Archivado${rep.archivado_en ? ` · ${formatearFechaHora(rep.archivado_en)}` : ""}`
      : estaValidado(rep)
        ? "Validado"
        : "Pendiente validación";
    tdDesc.innerHTML = `<div>${rep.descripcion || "Sin descripción"}</div><small>${afectados} ${afectados === 1 ? "afectado" : "afectados"} · ${estadoArchivo}</small>`;

    const tdEstado = document.createElement("td");
    const badge = document.createElement("span");
    badge.className = claseBadgeEstado(rep.estado);
    badge.textContent = rep.estado || "Recibido";
    tdEstado.appendChild(badge);

    const tdCreacion = document.createElement("td");
    tdCreacion.textContent = formatearFechaHora(rep.fecha_creacion);

    const tdResolucion = document.createElement("td");
    const infoRes = resumirResolucionYEficacia(rep);
    tdResolucion.innerHTML = `<div>${infoRes.fechaTexto}</div><small>${infoRes.eficaciaTexto}</small>`;

    const tdAccion = document.createElement("td");
    const contenedorAcciones = document.createElement("div");
    contenedorAcciones.className = "acciones-reporte";

    const filaSecundarios = document.createElement("div");
    filaSecundarios.className = "acciones-fila-secundarios";

    const btnBorrar = document.createElement("button");
    btnBorrar.type = "button";
    btnBorrar.className = "btn-accion-tabla btn-accion-borrar";
    btnBorrar.textContent = "Borrar";

    let select = null;
    let btnGuardar = null;
    let btnValidar = null;
    let btnArchivar = null;

    const bloquearControles = (bloqueado) => {
      btnBorrar.disabled = bloqueado;
      if (btnGuardar) btnGuardar.disabled = bloqueado;
      if (select) select.disabled = bloqueado;
      if (btnValidar) btnValidar.disabled = bloqueado;
      if (btnArchivar) btnArchivar.disabled = bloqueado;
    };

    if (!viendoArchivados) {
      const filaEstado = document.createElement("div");
      filaEstado.className = "acciones-fila-estado";

      select = document.createElement("select");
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

      btnGuardar = document.createElement("button");
      btnGuardar.type = "button";
      btnGuardar.className = "btn-accion-tabla btn-accion-guardar";
      btnGuardar.textContent = "Guardar";

      filaEstado.append(select, btnGuardar);
      contenedorAcciones.appendChild(filaEstado);

      if (!estaValidado(rep)) {
        btnValidar = document.createElement("button");
        btnValidar.type = "button";
        btnValidar.className = "btn-accion-tabla btn-accion-validar";
        btnValidar.textContent = "Validar";
        filaSecundarios.appendChild(btnValidar);

        btnValidar.addEventListener("click", async () => {
          bloquearControles(true);
          try {
            await validarReporte(rep.id);
            rep.validado = true;
            mostrarAviso(
              `Reporte ${rep.codigo_seguimiento || `#${rep.id}`} validado y visible en Control Público.`,
              "ok"
            );
            aplicarFiltrosYRenderizar();
          } catch (err) {
            mostrarAviso(
              `No se pudo validar el reporte ${rep.codigo_seguimiento || `#${rep.id}`}: ${err.message}`,
              "error"
            );
            bloquearControles(false);
          }
        });
      }

      if (rep.estado === "Solucionado") {
        btnArchivar = document.createElement("button");
        btnArchivar.type = "button";
        btnArchivar.className = "btn-accion-tabla btn-accion-archivar";
        btnArchivar.textContent = "Archivar";
        filaSecundarios.appendChild(btnArchivar);

        btnArchivar.addEventListener("click", async () => {
          bloquearControles(true);
          try {
            await archivarReporte(rep.id);
            todosLosReportes = todosLosReportes.filter((item) => item.id !== rep.id);
            poblarOpcionesFiltros(todosLosReportes);
            aplicarFiltrosYRenderizar();
            mostrarAviso(
              `Reporte resuelto ${rep.codigo_seguimiento || `#${rep.id}`} archivado sin perder su historial.`,
              "ok"
            );
          } catch (err) {
            mostrarAviso(
              `No se pudo archivar el reporte ${rep.codigo_seguimiento || `#${rep.id}`}: ${err.message}`,
              "error"
            );
            bloquearControles(false);
          }
        });
      }

      btnGuardar.addEventListener("click", async () => {
        bloquearControles(true);
        const nuevoEstado = select.value;

        try {
          const res = await actualizarEstadoReporte(rep.id, nuevoEstado);
          rep.estado = res.estado;
          if (res.validado === true) {
            rep.validado = true;
          }
          if (res.estado === "Solucionado") {
            rep.fecha_resolucion = res.fecha_resolucion || new Date().toISOString();
          } else {
            rep.fecha_resolucion = null;
          }

          mostrarAviso(
            `Reporte ${rep.codigo_seguimiento || `#${rep.id}`} actualizado a "${rep.estado}".`,
            "ok"
          );
          aplicarFiltrosYRenderizar();
        } catch (err) {
          mostrarAviso(
            `No se pudo actualizar el reporte ${rep.codigo_seguimiento || `#${rep.id}`}: ${err.message}`,
            "error"
          );
          bloquearControles(false);
        }
      });
    }

    filaSecundarios.appendChild(btnBorrar);
    contenedorAcciones.appendChild(filaSecundarios);
    tdAccion.appendChild(contenedorAcciones);

    btnBorrar.addEventListener("click", async () => {
      const codigo = rep.codigo_seguimiento || `#${rep.id}`;
      const confirmado = window.confirm(
        `¿Eliminar definitivamente el reporte ${codigo}? Esta acción no se puede deshacer.`
      );
      if (!confirmado) return;

      bloquearControles(true);

      try {
        await eliminarReporte(rep.id);
        todosLosReportes = todosLosReportes.filter((item) => item.id !== rep.id);
        poblarOpcionesFiltros(todosLosReportes);
        aplicarFiltrosYRenderizar();
        mostrarAviso(`Reporte ${codigo} eliminado de la base de datos.`, "ok");
      } catch (err) {
        mostrarAviso(
          `No se pudo eliminar el reporte ${codigo}: ${err.message}`,
          "error"
        );
        bloquearControles(false);
      }
    });

    tr.append(tdId, tdBarrio, tdCatEnt, tdDesc, tdEstado, tdCreacion, tdResolucion, tdAccion);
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

btnToggleArchivados?.addEventListener("click", () => {
  viendoArchivados = !viendoArchivados;
  sincronizarBotonArchivados();
  cargarReportesVista();
});

async function cargarReportesVista() {
  const usuario = obtenerUsuarioSesion();
  const esAdmin = esAdministrador(usuario);
  sincronizarNavegacionAdmin(esAdmin);
  sincronizarBotonArchivados();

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
    subtituloAcceso.textContent = viendoArchivados
      ? `Sesión administrativa (${usuario.email}): revisando reportes archivados. Puedes eliminarlos definitivamente si ya no son necesarios.`
      : `Sesión administrativa (${usuario.email}): valida reportes, gestiona estados, archiva resueltos y revisa vecinos afectados.`;
  }

  try {
    const reportes = await obtenerReportes({ archivado: viendoArchivados });
    todosLosReportes = Array.isArray(reportes) ? reportes : [];
    poblarOpcionesFiltros(todosLosReportes);
    aplicarFiltrosYRenderizar();
  } catch (err) {
    if (tbody) {
      tbody.innerHTML = '<tr><td colspan="8">No se pudieron cargar los reportes.</td></tr>';
    }
    mostrarAviso(`Error al cargar reportes: ${err.message}`, "error");
  }
}

sincronizarNavegacionAdmin();
cargarReportesVista();