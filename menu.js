const sesionActual = JSON.parse(sessionStorage.getItem("sesionTaller"));
document.getElementById("nombreUsuario").textContent = sesionActual.nombre;

const modulos = [
    { clave: "Ventas", titulo: "Ventas", desc: "Crear órdenes de maquinado y gestionar cambios (ECO).", url: "ventas.html", icono: "📋" },
    { clave: "Tickets CAD", titulo: "Tickets a CAD-CAM", desc: "Solicitudes internas de diseño directo y seguimiento.", url: "tickets_cad.html", icono: "🎫" },
    { clave: "CAD", titulo: "Diseño CAD / CAM", desc: "Paquetes 3D, hojas de taller, código NC y requisiciones.", url: "cad.html", icono: "🖥️" },
    { clave: "Ingenieria", titulo: "Ingeniería", desc: "Revisión técnica, edición Check-Out y aprobación.", url: "ingenieria.html", icono: "📐" },
    { clave: "Compras", titulo: "Compras", desc: "Cotización, órdenes de compra y dudas con Ingeniería.", url: "compras.html", icono: "🛒" },
    { clave: "Planeacion", titulo: "Planeación", desc: "Control de sobrantes, rack de material y programación.", url: "planeacion.html", icono: "📅" },
    { clave: "Produccion", titulo: "Producción en Piso", desc: "Consulta de hojas NC, planos y reporte de piezas.", url: "produccion.html", icono: "⚙️" }
];

const contenedor = document.getElementById("gridModulos");
contenedor.innerHTML = "";

modulos.forEach(m => {
    if (sesionActual.permisos && sesionActual.permisos[m.clave]) {
        const tarjeta = document.createElement("div");
        tarjeta.className = "card-modulo";
        tarjeta.innerHTML = `
            <div style="font-size: 32px; margin-bottom: 10px;">${m.icono}</div>
            <h3>${m.titulo}</h3>
            <p>${m.desc}</p>
        `;
        // Agrega ?v=Date.now() para obligar al navegador de cualquier usuario a descargar siempre la versión más reciente
        tarjeta.onclick = () => {
            window.location.href = `${m.url}?v=${Date.now()}`;
        };
        contenedor.appendChild(tarjeta);
    }
});

function cerrarSesion() {
    sessionStorage.removeItem("sesionTaller");
    window.location.replace(`index.html?v=${Date.now()}`);
}