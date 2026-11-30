import { api } from "./api.js";

const tbody = document.getElementById("tabla-tickets");
const avisoEntidades = document.getElementById("aviso-entidades");
const ESTADOS = ["Recibido", "En revisión", "En reparación", "Solucionado"];

function mostrarAviso(texto, tipo = "ok") {
  if (!avisoEntidades) {
    if (tipo === "error") console.error(texto);
    return;
  }
  avisoEntidades.textContent = texto;
  avisoEntidades.className = `mensaje-estado visible ${tipo}`;
}

function crearSelectEstado(ticketId, estadoActual) {
  const select = document.createElement("select");
  select.dataset.ticketId = ticketId;
  select.setAttribute("aria-label", `Cambiar estado del ticket ${ticketId}`);

  ESTADOS.forEach((estado) => {
    const option = document.createElement("option");
    option.value = estado;
    option.textContent = estado;
    if (estado === estadoActual) {
      option.selected = true;
    }
    select.appendChild(option);
  });

  return select;
}

function renderizarTickets(tickets) {
  if (!tbody) return;
  tbody.innerHTML = "";

  if (!Array.isArray(tickets) || tickets.length === 0) {
    const filaVacia = document.createElement("tr");
    const celda = document.createElement("td");
    celda.colSpan = 4;
    celda.textContent = "No hay reportes registrados por el momento.";
    filaVacia.appendChild(celda);
    tbody.appendChild(filaVacia);
    return;
  }

  tickets.forEach((ticket) => {
    const tr = document.createElement("tr");

    const tdId = document.createElement("td");
    tdId.textContent = `#${ticket.id}`;

    const tdDesc = document.createElement("td");
    tdDesc.textContent = ticket.descripcion || "Sin descripción";

    const tdEstado = document.createElement("td");
    const badge = document.createElement("span");
    badge.className = "badge";
    badge.textContent = ticket.estado || "Recibido";
    tdEstado.appendChild(badge);

    const tdAccion = document.createElement("td");
    tdAccion.appendChild(crearSelectEstado(ticket.id, ticket.estado));

    tr.append(tdId, tdDesc, tdEstado, tdAccion);
    tbody.appendChild(tr);
  });
}

tbody?.addEventListener("change", async (e) => {
  const select = e.target.closest("select[data-ticket-id]");
  if (!select) return;

  const ticketId = select.dataset.ticketId;
  const nuevoEstado = select.value;
  const estadoAnterior = select.dataset.estadoPrevio || select.value;

  select.disabled = true;

  try {
    await api.actualizarEstadoReporte(ticketId, nuevoEstado);
    select.dataset.estadoPrevio = nuevoEstado;
    const badge = select.closest("tr")?.querySelector(".badge");
    if (badge) badge.textContent = nuevoEstado;
    mostrarAviso(`Ticket #${ticketId} actualizado a "${nuevoEstado}".`, "ok");
  } catch (err) {
    select.value = estadoAnterior;
    mostrarAviso(`No se pudo actualizar el ticket #${ticketId}: ${err.message}`, "error");
  } finally {
    select.disabled = false;
  }
});

async function cargarTickets() {
  try {
    const tickets = await api.listarReportes();
    renderizarTickets(tickets);
    document.querySelectorAll("select[data-ticket-id]").forEach((sel) => {
      sel.dataset.estadoPrevio = sel.value;
    });
  } catch (err) {
    mostrarAviso(`Error al cargar reportes: ${err.message}`, "error");
  }
}

cargarTickets();