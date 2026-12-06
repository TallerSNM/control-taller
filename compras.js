const usuarioActual = JSON.parse(sessionStorage.getItem("sesionTaller")).nombre;
let reqSeleccionada = null;

async function cargarCompras(forzar = false) {
    const tbody = document.getElementById("tablaCompras");
    try {
        const todo = await cargarTodoTaller(forzar);
        mostrarBannerEcoGlobal(todo.ordenes, "Compras", usuarioActual, () => cargarCompras(false));

        const reqs = todo.requisiciones || [];
        const stops = reqs.filter(r => r.Estado_Material === "DETENIDA - Solicitud Cambio Ing");
        const boxStop = document.getElementById("alertaStopIng");
        if (stops.length > 0) {
            boxStop.style.display = "block";
            document.getElementById("listaStopsIng").innerHTML = stops.map(s => `
                <div style="background:white; padding:12px; border-radius:8px; margin-bottom:8px; display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:10px;">
                    <div style="flex:1; min-width:280px;">
                        <strong>${s.ID_Req} (${s.Folio_OM})</strong> — ${s.Material} (${s.Medidas_Bruto}) x ${s.Cantidad}
                        <div style="margin-top:6px;">${formatearChatBurbujas(s.Comentarios)}</div>
                    </div>
                    <div style="display:flex; gap:8px;">
                        <button class="btn btn-verde" onclick="responderStop('${s.ID_Req}', true)">✅ Autorizar Cambio (Aún no pido)</button>
                        <button class="btn btn-rojo" onclick="responderStop('${s.ID_Req}', false)">❌ Rechazar (Mantener Original)</button>
                    </div>
                </div>
            `).join("");
        } else {
            boxStop.style.display = "none";
        }

        const visibles = reqs.filter(r =>
            r.Estado_Material !== "Pendiente Aprobación Ing" &&
            r.Estado_Material !== "Por Revisar Sobrante (Planeación)" &&
            r.Estado_Material !== "Espera Material Cliente"
        );

        if (visibles.length === 0) {
            tbody.innerHTML = "<tr><td colspan='9'>No hay requisiciones autorizadas para compra.</td></tr>";
            return;
        }

        tbody.innerHTML = "";
        visibles.reverse().forEach(r => {
            const est = String(r.Estado_Material || "");
            const esperandoIng = est === "Devuelto a Ing (Duda Compras)" || est === "DETENIDA - Solicitud Cambio Ing" || est === "Modificación Autorizada por Compras";
            const yaEnRack = est.includes("Rack") || est.includes("Máquina");

            let badge = "bg-aut";
            if (est.includes("Ordenado")) badge = "bg-ord";
            else if (esperandoIng) badge = "bg-stop";
            else if (yaEnRack) badge = "bg-rack";

            let accionesHtml = "";
            if (esperandoIng) {
                accionesHtml = `<span style="font-size:11.5px; color:#b45309; font-weight:bold;">⏳ Esperando respuesta de Ingeniería</span>`;
            } else if (yaEnRack) {
                accionesHtml = `<span style="font-size:11.5px; color:#166534; font-weight:bold;">✅ Recibido en Planta</span>`;
            } else {
                accionesHtml = `
                    <button class="btn" onclick='abrirModalCompra(${JSON.stringify(r)})'>🛒 Gestionar</button>
                    ${Number(r.Cantidad) > 1 ? `<button class="btn btn-naranja" onclick='abrirModalDividir(${JSON.stringify(r)})'>✂️ Dividir</button>` : ""}
                    <button class="btn btn-rojo" onclick="devolverDudaIng('${r.ID_Req}')">❓ Duda a Ing</button>
                `;
            }

            tbody.innerHTML += `
                <tr>
                    <td><strong>${r.ID_Req}</strong></td>
                    <td>${r.Folio_OM}</td>
                    <td><strong>${r.Material}</strong></td>
                    <td>${r.Medidas_Bruto}</td>
                    <td><strong>${r.Cantidad}</strong></td>
                    <td><span class="badge ${badge}">${est}</span></td>
                    <td>${r.Proveedor_Fecha_Compra || r.Info_Compra || "-"}</td>
                    <td>${formatearChatBurbujas(r.Comentarios)}</td>
                    <td style="white-space:nowrap;">${accionesHtml}</td>
                </tr>
            `;
        });
    } catch (err) {
        tbody.innerHTML = `<tr><td colspan='9'>⚠️ Error: ${err.message}</td></tr>`;
    }
}

async function responderStop(idReq, autorizado) {
    const nota = prompt(autorizado
        ? "Escribe nota para Ingeniería (ej. Orden detenida a tiempo, puedes modificar):"
        : "Escribe nota para Ingeniería (ej. Ya se colocó o no procede cambio, se mantiene requisición original):");
    if (nota === null) return;

    await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "responder_solicitud_cambio_compras",
            idReq: idReq,
            autorizado: autorizado,
            nota: nota.trim(),
            usuario: usuarioActual
        })
    });
    await cargarCompras(false);
}

async function devolverDudaIng(idReq) {
    const duda = prompt(`❓ Enviar duda técnica a Ingeniería sobre ${idReq}:\n(Ej. Solo hay barra de 2.5" o placa 1018 en lugar de 4140, ¿autorizas?)`);
    if (!duda || duda.trim() === "") return;

    await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "devolver_requisicion_duda_compras",
            idReq: idReq,
            duda: duda.trim(),
            usuario: usuarioActual
        })
    });
    alert(`❓ Duda enviada a Ingeniería. El botón Gestionar quedará pausado hasta recibir respuesta.`);
    await cargarCompras(false);
}

function abrirModalCompra(req) {
    reqSeleccionada = req;
    document.getElementById("modalCompra").style.display = "flex";
    document.getElementById("tituloModalCompra").textContent = `Gestionar Compra: ${req.ID_Req} — ${req.Material} (${req.Cantidad} pzas)`;
    document.getElementById("proveedor").value = "";
    document.getElementById("fechaPromesa").value = "";
}

document.getElementById("formCompra").addEventListener("submit", async function (e) {
    e.preventDefault();
    const btn = document.getElementById("btnGuardarCompra");
    btn.disabled = true;

    const est = document.getElementById("estadoCompra").value;
    const prov = document.getElementById("proveedor").value.trim();
    const fecha = document.getElementById("fechaPromesa").value;

    await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "actualizar_compra_requisicion",
            idReq: reqSeleccionada.ID_Req,
            estadoMaterial: est,
            infoCompra: `${prov} | Entrega: ${fecha}`,
            usuario: usuarioActual
        })
    });

    document.getElementById("modalCompra").style.display = "none";
    btn.disabled = false;
    await cargarCompras(false);
});

function abrirModalDividir(req) {
    reqSeleccionada = req;
    document.getElementById("modalDividir").style.display = "flex";
    document.getElementById("tituloModalDividir").textContent = `✂️ Dividir ${req.ID_Req} (Total: ${req.Cantidad} pzas)`;
    document.getElementById("divCant1").max = Number(req.Cantidad) - 1;
    document.getElementById("divCant1").value = Math.floor(Number(req.Cantidad) / 2);
}

document.getElementById("formDividir").addEventListener("submit", async function (e) {
    e.preventDefault();
    const btn = document.getElementById("btnGuardarDividir");
    btn.disabled = true;

    const c1 = Number(document.getElementById("divCant1").value);
    const p1 = document.getElementById("divProv1").value.trim();
    const f1 = document.getElementById("divFecha1").value;
    const p2 = document.getElementById("divProv2").value.trim();
    const f2 = document.getElementById("divFecha2").value;

    const res = await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "dividir_compra_requisicion",
            idReq: reqSeleccionada.ID_Req,
            cantidadPartida1: c1,
            infoPartida1: `${p1} | Entrega: ${f1}`,
            estadoPartida2: p2 && f2 ? "Ordenado a Proveedor" : "En Cotización / Compra",
            infoPartida2: p2 ? `${p2} | Entrega: ${f2 || 'Por confirmar'}` : "",
            usuario: usuarioActual
        })
    });
    const data = await res.json();
    if (!data.exito) alert("❌ " + data.error);

    document.getElementById("modalDividir").style.display = "none";
    btn.disabled = false;
    await cargarCompras(false);
});

cargarCompras(true);