export function obtenerUsuarioSesion() {
  try {
    const raw = sessionStorage.getItem("gironUsuario");
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function esAdministrador() {
  const usuario = obtenerUsuarioSesion();
  return (usuario?.rol || "").toLowerCase() === "admin";
}

export function sincronizarNavegacionAdmin() {
  const enlaceEntidades = document.getElementById("nav-entidades");
  if (!enlaceEntidades) return;

  enlaceEntidades.style.display = esAdministrador() ? "" : "none";
}

// Ejecutar de inmediato al cargar el módulo
sincronizarNavegacionAdmin();