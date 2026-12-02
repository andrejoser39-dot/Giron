import {
  crearReporte,
  iniciarSesion,
  registrarUsuario,
  verificarDuplicado,
} from "./api.js";

const formRegistro = document.getElementById("form-registro");
const correoInput = document.getElementById("registro-correo");
const passwordInput = document.getElementById("registro-password");
const btnAnonimo = document.getElementById("btn-anonimo");
const formReporte = document.getElementById("form-reporte");
const selectCategoria = document.getElementById("categoria_id");
const inputBarrio = document.getElementById("barrio");
const inputLat = document.getElementById("latitud");
const inputLng = document.getElementById("longitud");
const avisoBox = document.getElementById("aviso-reporte");
const navEntidades = document.getElementById("nav-entidades");

const LAT_INICIAL = 7.0677;
const LNG_INICIAL = -73.1706;
const RADIO_AFECTACION_METROS = 12;

let mapa = null;
let marcador = null;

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

function guardarUsuarioSesion(usuario) {
  sessionStorage.setItem("gironUsuario", JSON.stringify(usuario));
  sessionStorage.removeItem("modoReporte");
  sincronizarNavegacionAdmin();
}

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

async function consultarEmergenciaCercana(lat, lng) {
  const categoriaId = selectCategoria?.value || null;
  try {
    const res = await verificarDuplicado(
      lat,
      lng,
      RADIO_AFECTACION_METROS,
      categoriaId
    );
    if (res?.es_duplicado) {
      mostrarAviso(
        res.mensaje ||
          "Ya existe una emergencia activa de esta categoría cerca; al enviar te sumarás como afectado.",
        "ok"
      );
    }
  } catch (err) {
    console.warn("Verificación de emergencia cercana no disponible:", err.message);
  }
}

function iniciarMapa() {
  const mapaEl = document.getElementById("mapa");
  if (!mapaEl || typeof L === "undefined") return;

  mapa = L.map("mapa").setView([LAT_INICIAL, LNG_INICIAL], 14);

  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: "&copy; OpenStreetMap contributors",
  }).addTo(mapa);

  setTimeout(() => {
    mapa?.invalidateSize();
  }, 150);

  mapa.on("click", async (e) => {
    const { lat, lng } = e.latlng;
    actualizarCoordenadas(lat, lng);

    if (marcador) {
      marcador.setLatLng([lat, lng]);
    } else {
      marcador = L.marker([lat, lng]).addTo(mapa);
    }

    await consultarEmergenciaCercana(lat, lng);
  });
}

selectCategoria?.addEventListener("change", async () => {
  const lat = parseFloat(inputLat?.value);
  const lng = parseFloat(inputLng?.value);
  if (!Number.isNaN(lat) && !Number.isNaN(lng)) {
    await consultarEmergenciaCercana(lat, lng);
  }
});

formRegistro?.addEventListener("submit", async (e) => {
  e.preventDefault();

  const email = correoInput?.value.trim() || "";
  const password = passwordInput?.value || "";

  if (!email || !password) {
    mostrarAviso("Ingresa tu correo electrónico y contraseña.", "error");
    return;
  }

  const botonSubmit = formRegistro.querySelector('button[type="submit"]');
  if (botonSubmit) botonSubmit.disabled = true;

  try {
    const creado = await registrarUsuario({ email, password });
    guardarUsuarioSesion({
      id: creado.id,
      nombre: creado.nombre || email.split("@")[0],
      email: creado.email || email,
      rol: creado.rol || "ciudadano",
    });
    mostrarAviso(
      `Registro exitoso (${creado.email || email}). Ya puedes enviar tu reporte.`,
      "ok"
    );
    formRegistro.reset();
  } catch (err) {
    // Si ya existe en MySQL (409), intentamos iniciar sesión para recuperar su rol (ej. admin)
    if (err.status === 409) {
      try {
        const sesion = await iniciarSesion({ email, password });
        guardarUsuarioSesion(sesion);
        mostrarAviso(
          `Sesión iniciada como ${sesion.nombre} (${sesion.rol}).`,
          "ok"
        );
        formRegistro.reset();
        if ((sesion.rol || "").toLowerCase() === "admin") {
          window.location.href = "./entidades.html";
        }
        return;
      } catch (loginErr) {
        mostrarAviso(
          loginErr.message || "El correo ya existe; verifica tu contraseña.",
          "error"
        );
        return;
      }
    }
    mostrarAviso(err.message || "No se pudo completar el registro.", "error");
  } finally {
    if (botonSubmit) botonSubmit.disabled = false;
  }
});

btnAnonimo?.addEventListener("click", () => {
  sessionStorage.setItem("modoReporte", "anonimo");
  sessionStorage.removeItem("gironUsuario");
  sincronizarNavegacionAdmin(false);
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

  const barrio = inputBarrio?.value.trim() || "";
  if (inputBarrio && !barrio) {
    mostrarAviso("Escribe el barrio o sector donde ocurre el problema.", "error");
    inputBarrio.focus();
    return;
  }

  const botonSubmit = formReporte.querySelector('button[type="submit"]');
  if (botonSubmit) botonSubmit.disabled = true;

  const formData = new FormData(formReporte);
  if (barrio) {
    formData.set("barrio", barrio);
  }

  const esAnonimo = sessionStorage.getItem("modoReporte") === "anonimo";
  const usuario = obtenerUsuarioSesion();

  formData.append("modo_anonimo", esAnonimo ? "true" : "false");
  if (!esAnonimo && usuario?.id) {
    formData.append("usuario_id", String(usuario.id));
  }

  try {
    const resultado = await crearReporte(formData);
    const partes = [];

    if (resultado?.sumado_a_emergencia) {
      if (resultado.ya_estaba_registrado) {
        partes.push(
          `Ya estabas registrado como afectado en la emergencia ${resultado.codigo_seguimiento}.`
        );
      } else {
        partes.push(
          `Te sumaste como vecino afectado a la emergencia ${resultado.codigo_seguimiento}.`
        );
      }
      if (resultado.afectados !== undefined) {
        partes.push(
          `Total de afectados reportados: ${resultado.afectados}.`
        );
      }
    } else {
      partes.push("Reporte enviado correctamente.");
      if (resultado?.codigo_seguimiento) {
        partes.push(`Código de seguimiento: ${resultado.codigo_seguimiento}.`);
      }
      partes.push(
        "Queda pendiente de validación por el administrador antes de publicarse en Control Público."
      );
    }

    mostrarAviso(partes.join(" "), "ok");
    formReporte.reset();
    limpiarUbicacion();
    sincronizarNavegacionAdmin();
  } catch (err) {
    mostrarAviso(err.message, "error");
  } finally {
    if (botonSubmit) botonSubmit.disabled = false;
  }
});

sincronizarNavegacionAdmin();
const usuarioInicial = obtenerUsuarioSesion();
if (usuarioInicial?.email && sessionStorage.getItem("modoReporte") !== "anonimo") {
  mostrarAviso(
    `Sesión activa como ${usuarioInicial.nombre || usuarioInicial.email} (${usuarioInicial.rol || "ciudadano"}).`,
    "ok"
  );
}
iniciarMapa();