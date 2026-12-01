const usuarioActual = JSON.parse(sessionStorage.getItem("sesionTaller")).nombre;

async function cargarOrdenes() {
    const tbody = document.getElementById("tablaOrdenes");
    try {
        const res = await fetch(`${API_URL}?tabla=ordenes`);
        const ordenes = await res.json();

        if (!ordenes || ordenes.length === 0) {
            tbody.innerHTML = "<tr><td colspan='8'>No hay órdenes registradas aún.</td></tr>";
            return;
        }

        tbody.innerHTML = "";
        ordenes.reverse().forEach(om => {
            const tr = document.createElement("tr");
            tr.innerHTML = `
                <td><strong>${om.Folio_OM}</strong></td>
                <td>${om.Fecha_Creacion}</td>
                <td>${om.Cliente}</td>
                <td>${om.Proyecto_Descripcion}</td>
                <td>${om.Cantidad_Piezas}</td>
                <td>${om.Material_Cliente || "No"}</td>
                <td>${String(om.Fecha_Entrega).split("T")[0]}</td>
                <td><span class="badge">${om.Estado_General}</span></td>
            `;
            tbody.appendChild(tr);
        });
    } catch (e) {
        tbody.innerHTML = "<tr><td colspan='8'>⚠️ Error al cargar órdenes: " + e.message + "</td></tr>";
    }
}

document.getElementById("formOrden").addEventListener("submit", async function (e) {
    e.preventDefault();
    const btn = document.getElementById("btnGuardar");
    btn.disabled = true;
    btn.textContent = "Generando Orden y Ticket...";

    const payload = {
        accion: "crear_orden_maquinado",
        cliente: document.getElementById("cliente").value.trim(),
        cantidad: document.getElementById("cantidad").value,
        fechaEntrega: document.getElementById("fechaEntrega").value,
        descripcion: document.getElementById("descripcion").value.trim(),
        materialCliente: document.getElementById("chkMaterialCliente").checked,
        usuario: usuarioActual
    };

    try {
        const res = await fetch(API_URL, {
            method: "POST",
            body: JSON.stringify(payload)
        });
        const data = await res.json();

        if (data.exito) {
            alert(`✅ Orden creada con éxito!\n\nFolio Orden: ${data.folioOM}\nTicket CAD generado: ${data.idTicket}`);
            document.getElementById("formOrden").reset();
            cargarOrdenes();
        } else {
            alert("❌ Error: " + data.error);
        }
    } catch (err) {
        alert("⚠️ Error de conexión: " + err.message);
    } finally {
        btn.disabled = false;
        btn.textContent = "➕ Generar Orden y Enviar Ticket a CAD";
    }
});

cargarOrdenes();