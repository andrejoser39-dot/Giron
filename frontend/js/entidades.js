import { actualizarEstadoReporte, obtenerReportes } from "./api.js";

const tbody = document.getElementById("tabla-reportes");
const avisoEntidades = document.getElementById("aviso-entidades");
const subtituloAcceso = document.getElementById("subtitulo-acceso");

const ESTADOS = ["Recibido", "En revisión", "En reparación", "Solucionado"];

function obtenerUsuarioSesion() {
  try {
    const raw = sessionStorage.getItem("gironUsuario");
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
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

function formatearTiempo(horas) {
  if (horas === null || horas === undefined || horas === "") return "Sin asignar";
  const n = Number(horas);
  if (Number.isNaN(n)) return "Sin asignar";
  if (n >= 24 && n % 24 === 0) {
    const dias = n / 24;
    return `${n} h (${dias} ${dias === 1 ? "día" : "días"})`;
  }
  return `${n} h`;
}

function renderizarReportes(reportes, puedeEditar) {
  if (!tbody) return;
  tbody.innerHTML = "";

  if (!Array.isArray(reportes) || reportes.length === 0) {
    const filaVacia = document.createElement("tr");
    const celda = document.createElement("td");
    celda.colSpan = 5;
    celda.textContent = "No hay reportes registrados por el momento.";
    filaVacia.appendChild(celda);
    tbody.appendChild(filaVacia);
    return;
  }

  for (const rep of reportes) {
    const tr = document.createElement("tr");

    const tdId = document.createElement("td");
    tdId.textContent = rep.codigo_seguimiento || `#${rep.id}`;

    const tdDesc = document.createElement("td");
    tdDesc.textContent = rep.descripcion || "Sin descripción";

    const tdEstado = document.createElement("td");
    const badge = document.createElement("span");
    badge.className = claseBadgeEstado(rep.estado);
    badge.textContent = rep.estado || "Recibido";
    tdEstado.appendChild(badge);

    const tdTiempo = document.createElement("td");
    const tdAccion = document.createElement("td");

    if (puedeEditar) {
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
            `Reporte ${rep.codigo_seguimiento || `#${rep.id}`} actualizado a "${res.estado}" (${formatearTiempo(res.tiempo_estimado_horas)}).`,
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
    } else {
      tdTiempo.textContent = formatearTiempo(rep.tiempo_estimado_horas);
      tdAccion.innerHTML = '<span class="card-subtitle">Solo lectura</span>';
    }

    tr.append(tdId, tdDesc, tdEstado, tdTiempo, tdAccion);
    tbody.appendChild(tr);
  }
}

async function cargarReportesVista() {
  const usuario = obtenerUsuarioSesion();
  const puedeEditar = usuario?.rol === "admin" || usuario?.rol === "entidad";

  if (subtituloAcceso) {
    subtituloAcceso.textContent = puedeEditar
      ? `Modo administrador (${usuario.email}): define el estado y las horas requeridas para cada emergencia.`
      : "Modo consulta: puedes ver el estado y tiempo estimado de cada emergencia, pero solo el administrador puede modificarlos.";
  }

  try {
    const reportes = await obtenerReportes();
    renderizarReportes(reportes, puedeEditar);
  } catch (err) {
    if (tbody) {
      tbody.innerHTML = '<tr><td colspan="5">No se pudieron cargar los reportes.</td></tr>';
    }
    mostrarAviso(`Error al cargar reportes: ${err.message}`, "error");
  }
}

cargarReportesVista();