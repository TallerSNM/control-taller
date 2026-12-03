const usuarioActual = JSON.parse(sessionStorage.getItem("sesionTaller")).nombre;
let reqSeleccionada = null;

async function cargarRequisiciones() {
    const tbody = document.getElementById("tablaRequisiciones");
    try {
        const todo = await cargarTodoTaller();
        mostrarBannerEcoGlobal(todo.ordenes, "Compras", usuarioActual, cargarRequisiciones);
        const reqs = todo.requisiciones || [];

        const estadosCompras = [
            "Autorizado Compras",
            "En Cotización / Compra",
            "Ordenado a Proveedor",
            "DETENIDA - Solicitud Cambio Ing",
            "Devuelto a Ing (Duda Compras)",
            "Modificación Autorizada por Compras",
            "Recibido Parcial en Rack",
            "En Rack Producción"
        ];

        const activas = reqs.filter(r => estadosCompras.includes(r.Estado_Material) && r.Origen_Material !== "Sobrante Taller" && r.Origen_Material !== "Material Cliente");

        if (activas.length === 0) {
            tbody.innerHTML = "<tr><td colspan='9'>✅ No hay requisiciones autorizadas pendientes por comprar.</td></tr>";
            return;
        }

        tbody.innerHTML = "";
        activas.reverse().forEach(r => {
            const estaDetenida = r.Estado_Material === "DETENIDA - Solicitud Cambio Ing";
            const enIng = r.Estado_Material === "Devuelto a Ing (Duda Compras)" || r.Estado_Material === "Modificación Autorizada por Compras";
            const yaEnRack = r.Estado_Material === "En Rack Producción";

            let claseBadge = "bg-autorizado";
            if (r.Estado_Material === "Ordenado a Proveedor" || r.Estado_Material === "En Cotización / Compra") claseBadge = "bg-ordenado";
            if (estaDetenida) claseBadge = "bg-stop";
            if (yaEnRack) claseBadge = "bg-recibido";

            let accionesHTML = "";
            if (estaDetenida) {
                accionesHTML = `
                    <button class="btn btn-verde" onclick="responderStopOrder('${r.ID_Req}', true)">✅ Autorizar Cambio</button>
                    <button class="btn btn-rojo" onclick="responderStopOrder('${r.ID_Req}', false)">🔒 Ya Pedido</button>
                `;
            } else if (enIng) {
                accionesHTML = `<span style="color:#b45309; font-size:12px; font-weight:bold;">⏳ En revisión Ingeniería</span>`;
            } else if (yaEnRack) {
                accionesHTML = `<span style="color:#166534; font-size:12px; font-weight:bold;">✅ En Rack</span>`;
            } else {
                accionesHTML = `
                    <button class="btn" onclick='abrirGestionCompra(${JSON.stringify(r)})'>🛒 OC</button>
                    <button class="btn btn-naranja" onclick="devolverPorDuda('${r.ID_Req}')">↩️ Duda a Ing</button>
                `;
            }

            const tr = document.createElement("tr");
            tr.innerHTML = `
                <td><strong>${r.ID_Req}</strong></td>
                <td>${r.Folio_OM}</td>
                <td><strong>${r.Material}</strong></td>
                <td>${r.Medidas_Bruto}</td>
                <td>${r.Cantidad}</td>
                <td style="font-size:12px;">${r.Comentarios || "-"}</td>
                <td><span class="badge ${claseBadge}">${r.Estado_Material}</span></td>
                <td>${r.OC_Proveedor || "-"}</td>
                <td style="white-space:nowrap;">${accionesHTML}</td>
            `;
            tbody.appendChild(tr);
        });
    } catch (e) {
        tbody.innerHTML = "<tr><td colspan='9'>⚠️ Error cargando requisiciones: " + e.message + "</td></tr>";
    }
}

function abrirGestionCompra(req) {
    reqSeleccionada = req;
    document.getElementById("panelGestionCompra").style.display = "block";
    document.getElementById("tituloReqActiva").textContent = `Gestionar OC para ${req.ID_Req} (${req.Folio_OM}) — ${req.Material} (${req.Medidas_Bruto})`;
    document.getElementById("formCompra").reset();
}

document.getElementById("formCompra").addEventListener("submit", async function (e) {
    e.preventDefault();
    if (!reqSeleccionada) return;

    const btn = document.getElementById("btnGuardarCompra");
    btn.disabled = true;
    btn.textContent = "Guardando...";

    const estado = document.getElementById("selEstadoMat").value;
    const oc = document.getElementById("txtNumOC").value.trim();
    const prov = document.getElementById("txtProveedor").value.trim();
    const fecha = document.getElementById("txtFechaLlegada").value;
    const infoConcatenada = `OC: ${oc} | Prov: ${prov} | Llega: ${fecha}`;

    try {
        const res = await fetch(API_URL, {
            method: "POST",
            body: JSON.stringify({
                accion: "actualizar_compra_requisicion",
                idReq: reqSeleccionada.ID_Req,
                estadoMaterial: estado,
                infoCompra: infoConcatenada
            })
        });
        const data = await res.json();
        if (data.exito) {
            alert("✅ Orden de compra registrada. Planeación ya tiene habilitado el ingreso a Rack cuando llegue el material.");
            document.getElementById("panelGestionCompra").style.display = "none";
            reqSeleccionada = null;
            await cargarRequisiciones();
        } else {
            alert("❌ Error: " + data.error);
        }
    } catch (err) {
        alert("⚠️ Error de conexión: " + err.message);
    } finally {
        btn.disabled = false;
        btn.textContent = "💾 Guardar Orden de Compra";
    }
});

async function devolverPorDuda(idReq) {
    const duda = prompt(`↩️ DEVOLVER REQUISICIÓN ${idReq} A INGENIERÍA\n\nEscribe la duda, falta de medida o alternativa que ofrece el proveedor:`);
    if (!duda || duda.trim() === "") return;

    const res = await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "devolver_requisicion_duda_compras",
            idReq: idReq,
            duda: duda.trim()
        })
    });
    const data = await res.json();
    if (data.exito) {
        alert(`↩️ Requisición ${idReq} devuelta a Ingeniería para aclaración.`);
        await cargarRequisiciones();
    }
}

async function responderStopOrder(idReq, autorizado) {
    const mensajePrompt = autorizado
        ? `✅ AUTORIZAR MODIFICACIÓN EN ${idReq}\n\nConfirma que aún NO se ha comprado y escribe una nota para Ingeniería:`
        : `🔒 RECHAZAR MODIFICACIÓN EN ${idReq}\n\nIndica el N° de OC o estatus con el que ya fue pedido este material:`;

    const nota = prompt(mensajePrompt);
    if (!nota || nota.trim() === "") return;

    const res = await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "responder_solicitud_cambio_compras",
            idReq: idReq,
            autorizado: autorizado,
            nota: nota.trim()
        })
    });
    const data = await res.json();
    if (data.exito) {
        alert(autorizado
            ? `✅ Cambio autorizado. Ingeniería ya puede editar ${idReq}.`
            : `🔒 Cambio rechazado. Se notificó a Ingeniería que ${idReq} ya está ordenado.`);
        await cargarRequisiciones();
    }
}

cargarRequisiciones();