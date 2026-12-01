const sesionGuardada = sessionStorage.getItem("sesionTaller");
const usuario = JSON.parse(sesionGuardada);

document.getElementById("lblUsuario").textContent = `👤 ${usuario.nombre}`;

let tieneAlgunPermiso = false;

// Recorre los permisos que vinieron de Google Sheets
for (const [area, permitido] of Object.entries(usuario.permisos)) {
    if (permitido === true) {
        const tarjeta = document.getElementById(`mod-${area}`);
        if (tarjeta) {
            tarjeta.style.display = "block"; // Solo muestra las que tienen palomita
            tieneAlgunPermiso = true;
        }
    }
}

if (!tieneAlgunPermiso) {
    document.getElementById("sinPermisos").style.display = "block";
}

function abrirModulo(pagina) {
    
    window.location.href = pagina;
}

function cerrarSesion() {
    sessionStorage.removeItem("sesionTaller");
    window.location.replace("index.html");
}