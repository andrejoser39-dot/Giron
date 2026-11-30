import { api } from "./api.js";

const tiempoPromedioEl = document.getElementById("tiempo-promedio");
const canvasRetrasos = document.getElementById("graficoRetrasos");
const avisoDashboard = document.getElementById("aviso-dashboard");

let instanciaGrafico = null;

function mostrarAviso(texto, tipo = "error") {
  if (!avisoDashboard) {
    console.error(texto);
    return;
  }
  avisoDashboard.textContent = texto;
  avisoDashboard.className = `mensaje-estado visible ${tipo}`;
}

function calcularPromedioDias(reportes) {
  const resueltos = reportes.filter((r) => r.fecha_creacion && r.fecha_resolucion);
  if (resueltos.length === 0) return "Sin datos";

  const totalDias = resueltos.reduce((acc, r) => {
    const inicio = new Date(r.fecha_creacion).getTime();
    const fin = new Date(r.fecha_resolucion).getTime();
    if (Number.isNaN(inicio) || Number.isNaN(fin) || fin < inicio) return acc;
    return acc + (fin - inicio) / (1000 * 60 * 60 * 24);
  }, 0);

  return `${(totalDias / resueltos.length).toFixed(1)} Días`;
}

function pintarGraficoPorEntidad(reportes) {
  if (!canvasRetrasos || typeof Chart === "undefined") return;

  const conteoPorEntidad = {};
  reportes.forEach((r) => {
    if (r.estado !== "Solucionado") {
      const entidad = r.entidad || r.nombre_entidad || "Sin asignar";
      conteoPorEntidad[entidad] = (conteoPorEntidad[entidad] || 0) + 1;
    }
  });

  const labels = Object.keys(conteoPorEntidad);
  const valores = Object.values(conteoPorEntidad);

  if (instanciaGrafico) {
    instanciaGrafico.destroy();
  }

  instanciaGrafico = new Chart(canvasRetrasos.getContext("2d"), {
    type: "bar",
    data: {
      labels: labels.length ? labels : ["Sin reportes activos"],
      datasets: [
        {
          label: "Reportes activos",
          data: valores.length ? valores : [0],
          backgroundColor: ["#1e3a8a", "#0284c7", "#0d9488", "#d97706"],
        },
      ],
    },
    options: {
      responsive: true,
      scales: {
        y: {
          beginAtZero: true,
          ticks: {
            precision: 0,
          },
        },
      },
    },
  });
}

async function iniciarDashboard() {
  try {
    const reportes = await api.listarReportes();
    if (!Array.isArray(reportes)) return;

    if (tiempoPromedioEl) {
      tiempoPromedioEl.textContent = calcularPromedioDias(reportes);
    }

    pintarGraficoPorEntidad(reportes);
  } catch (err) {
    if (tiempoPromedioEl) tiempoPromedioEl.textContent = "--";
    mostrarAviso(`No se pudieron cargar las métricas: ${err.message}`, "error");
  }
}

iniciarDashboard();