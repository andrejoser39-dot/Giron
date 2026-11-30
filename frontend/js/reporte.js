import { crearReporte, verificarDuplicado } from "./api.js";

const btnAnonimo = document.getElementById("btn-anonimo");
const formReporte = document.getElementById("form-reporte");
const inputLat = document.getElementById("latitud");
const inputLng = document.getElementById("longitud");
const avisoBox = document.getElementById("aviso-reporte");

const LAT_INICIAL = 7.0677;
const LNG_INICIAL = -73.1706;
const RADIO_DUPLICADO_METROS = 20;

let mapa = null;
let marcador = null;

function mostrarAviso(texto, tipo = "ok") {
  if (!avisoBox) return;
  avisoBox.textContent = texto;
  avisoBox.className = `mensaje-estado visible ${tipo}`;
}

function actualizarCoordenadas(lat, lng) {
  if (inputLat) inputLat.value = Number(lat).toFixed(8);
  if (inputLng) inputLng.value = Number(lng).toFixed(8);
}

function limpiarUbicacion() {
  if (inputLat) inputLat.value = "";
  if (inputLng) inputLng.value = "";
  if (marcador && mapa) {
    mapa.removeLayer(marcador);
    marcador = null;
  }
}

function iniciarMapa() {
  const mapaEl = document.getElementById("mapa");
  if (!mapaEl || typeof L === "undefined") return;

  mapa = L.map("mapa").setView([LAT_INICIAL, LNG_INICIAL], 14);

  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: "&copy; OpenStreetMap contributors",
  }).addTo(mapa);

  mapa.on("click", async (e) => {
    const { lat, lng } = e.latlng;
    actualizarCoordenadas(lat, lng);

    if (marcador) {
      marcador.setLatLng([lat, lng]);
    } else {
      marcador = L.marker([lat, lng]).addTo(mapa);
    }

    try {
      const res = await verificarDuplicado(lat, lng, RADIO_DUPLICADO_METROS);
      if (res?.es_duplicado) {
        mostrarAviso(
          res.mensaje || "Ya existe un reporte cercano registrado en esta zona.",
          "ok"
        );
      }
    } catch (err) {
      console.warn("Verificación de duplicados no disponible:", err.message);
    }
  });
}

btnAnonimo?.addEventListener("click", () => {
  sessionStorage.setItem("modoReporte", "anonimo");
  mostrarAviso(
    "Modo incógnito activado: tu denuncia se registrará sin asociar tu identidad.",
    "ok"
  );
  document.getElementById("reporte-seccion")?.scrollIntoView({ behavior: "smooth" });
});

formReporte?.addEventListener("submit", async (e) => {
  e.preventDefault();

  const lat = parseFloat(inputLat?.value);
  const lng = parseFloat(inputLng?.value);

  if (Number.isNaN(lat) || Number.isNaN(lng)) {
    mostrarAviso("Selecciona primero la ubicación del problema en el mapa.", "error");
    return;
  }

  const botonSubmit = formReporte.querySelector('button[type="submit"]');
  if (botonSubmit) botonSubmit.disabled = true;

  const formData = new FormData(formReporte);
  const esAnonimo = sessionStorage.getItem("modoReporte") === "anonimo";
  formData.append("modo_anonimo", esAnonimo ? "true" : "false");

  try {
    const resultado = await crearReporte(formData);
    const partes = ["Reporte enviado correctamente."];

    if (resultado?.codigo_seguimiento) {
      partes.push(`Código de seguimiento: ${resultado.codigo_seguimiento}.`);
    }
    if (resultado?.agrupado_a_codigo) {
      partes.push(`Se vinculó como apoyo al ticket ${resultado.agrupado_a_codigo}.`);
    }

    mostrarAviso(partes.join(" "), "ok");
    formReporte.reset();
    limpiarUbicacion();
  } catch (err) {
    mostrarAviso(err.message, "error");
  } finally {
    if (botonSubmit) botonSubmit.disabled = false;
  }
});

iniciarMapa();