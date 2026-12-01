
const usuarioActivo = JSON.parse(sessionStorage.getItem("sesionTaller"));

// Cargar órdenes existentes al abrir la página
async function cargarOrdenes() {
    const tbody = document.getElementById("tablaOrdenes");
    try {
        const res = await fetch(`${API_URL}?tabla=ordenes`);
        const ordenes = await res.json();

        if (ordenes.length === 0) {
            tbody.innerHTML = "<tr><td colspan='7'>Aún no hay órdenes registradas.</td></tr>";
            return;
        }

        tbody.innerHTML = "";
        // Mostrar las más recientes arriba
        ordenes.reverse().forEach(om => {
            const tr = document.createElement("tr");
            tr.innerHTML = `
                <td><strong>${om.Folio_OM}</strong></td>
                <td>${om.Fecha_Alta}</td>
                <td>${om.Cliente}</td>
                <td>${om.Proyecto_Descripcion}</td>
                <td>${om.Cantidad_Piezas}</td>
                <td>${String(om.Fecha_Entrega).split("T")[0]}</td>
                <td><span class="badge">${om.Estado_General}</span></td>
            `;
            tbody.appendChild(tr);
        });
    } catch (error) {
        tbody.innerHTML = "<tr><td colspan='7'>⚠️ Error cargando órdenes.</td></tr>";
    }
}

// Registrar nueva orden y disparar ticket CAD
document.getElementById("formOrden").addEventListener("submit", async function (e) {
    e.preventDefault();
    const btn = document.getElementById("btnGuardar");
    btn.disabled = true;
    btn.textContent = "Generando folios y ticket CAD...";

    const datos = {
        accion: "crear_orden_maquinado",
        cliente: document.getElementById("txtCliente").value.trim(),
        cantidad: document.getElementById("txtCantidad").value,
        fechaEntrega: document.getElementById("txtFechaEntrega").value,
        descripcion: document.getElementById("txtDescripcion").value.trim(),
        usuario: usuarioActivo.nombre
    };

    try {
        const res = await fetch(API_URL, {
            method: "POST",
            body: JSON.stringify(datos)
        });
        const resultado = await res.json();

        if (resultado.exito) {
            alert(`✅ ¡Orden registrada con éxito!\n\nFolio de Orden: ${resultado.folioOM}\nTicket enviado a CAD: ${resultado.idTicket}`);
            document.getElementById("formOrden").reset();
            cargarOrdenes();
        } else {
            alert("❌ Error al guardar: " + resultado.error);
        }
    } catch (error) {
        alert("⚠️ Error de conexión con Google Sheets.");
    } finally {
        btn.disabled = false;
        btn.textContent = "💾 Generar Orden y Enviar Ticket a CAD";
    }
});

cargarOrdenes();