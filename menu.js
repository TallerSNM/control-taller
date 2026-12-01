const sesionGuardada = sessionStorage.getItem("sesionTaller");

if (!sesionGuardada) {
    window.location.replace("index.html");
}

const usuarioActivo = JSON.parse(sesionGuardada);
const elSaludo = document.getElementById("saludoUsuario");
if (elSaludo) {
    elSaludo.textContent = `Bienvenido, ${usuarioActivo.nombre}`;
}

const catalogoModulos = [
    {
        permiso: "Ventas",
        titulo: "Ventas / Órdenes",
        descripcion: "Dar de alta órdenes de maquinado y fechas de entrega.",
        icono: "📋",
        ruta: "ventas.html"
    },
    {
        permiso: "Tickets CAD",
        titulo: "Tickets a CAD-CAM",
        descripcion: "Solicitar planos, modelado o programas sin orden de venta.",
        icono: "🎫",
        ruta: "tickets_cad.html"
    },
    {
        permiso: "CAD",
        titulo: "Diseño CAD / CAM",
        descripcion: "Bandeja de tickets, programas CNC y requisición de material.",
        icono: "🖥️",
        ruta: "cad.html"
    },
    {
        permiso: "Ingenieria",
        titulo: "Ingeniería",
        descripcion: "Validación técnica, liberación de planos y control de cambios.",
        icono: "⚙️",
        ruta: "ingenieria.html"
    },
    {
        permiso: "Compras",
        titulo: "Compras",
        descripcion: "Cotización, órdenes de compra y seguimiento de proveedores.",
        icono: "🛒",
        ruta: "compras.html"
    },
    {
        permiso: "Planeacion",
        titulo: "Planeación",
        descripcion: "Filtro de sobrantes, etiquetado en rack y carga de máquinas.",
        icono: "📅",
        ruta: "planeacion.html"
    },
    {
        permiso: "Produccion",
        titulo: "Producción",
        descripcion: "Ejecución en máquina, hojas de proceso y reporte de piezas.",
        icono: "🏭",
        ruta: "produccion.html"
    }
];

const grid = document.getElementById("gridModulos");
let tieneAlgunPermiso = false;

catalogoModulos.forEach(mod => {
    if (usuarioActivo.permisos && usuarioActivo.permisos[mod.permiso] === true) {
        tieneAlgunPermiso = true;
        const tarjeta = document.createElement("div");
        tarjeta.className = "card-modulo";
        tarjeta.innerHTML = `
            <div class="icono">${mod.icono}</div>
            <h3>${mod.titulo}</h3>
            <p>${mod.descripcion}</p>
        `;
        tarjeta.onclick = () => {
            window.location.href = mod.ruta;
        };
        grid.appendChild(tarjeta);
    }
});

if (!tieneAlgunPermiso) {
    grid.innerHTML = "<p>No tienes módulos asignados. Cierra sesión y vuelve a entrar para refrescar permisos.</p>";
}

function cerrarSesion() {
    sessionStorage.removeItem("sesionTaller");
    window.location.replace("index.html");
}