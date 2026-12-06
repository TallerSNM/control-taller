const usuarioActual = JSON.parse(sessionStorage.getItem("sesionTaller")).nombre;
let ordenesCache = [];
let omActivaEco = null;

function renderizarDudasEcoVentas(ordenes) {
    const zona = document.getElementById("zonaDudasEcoVentas");
    const conDudas = ordenes.filter(o => {
        const eco = parsearEco(o.Cambios_ECO);
        return eco && eco.estado !== "CERRADO" && eco.dudasPendientes && Object.keys(eco.dudasPendientes).length > 0;
    });

    if (conDudas.length === 0) {
        zona.innerHTML = "";
        return;
    }

    let html = `<div style="background:#fef3c7; border:2px solid #d97706; border-radius:12px; padding:18px; margin-bottom:22px;">
        <h3 style="margin:0 0 10px 0; color:#92400e;">❓ DUDAS DE DEPARTAMENTOS SOBRE CAMBIOS (ECO) — REQUIEREN RESPUESTA DE VENTAS</h3>`;

    conDudas.forEach(o => {
        const eco = parsearEco(o.Cambios_ECO);
        const chatTxt = (eco.chat || []).join("\n");
        html += `
            <div style="background:white; border:1px solid #fde68a; border-radius:8px; padding:12px; margin-top:8px;">
                <strong>${o.Folio_OM} — ${o.Cliente} (${o.Proyecto_Descripcion})</strong>
                <pre style="margin:6px 0; white-space:pre-wrap; font-family:inherit; font-size:12px; background:#f8fafc; padding:8px; border-radius:6px;">${chatTxt}</pre>
                <div style="display:flex; gap:8px;">
                    <input type="text" id="respVentasEco_${o.Folio_OM}" placeholder="Responder aclaración a los departamentos...">
                    <button type="button" class="btn-sm btn-verde" onclick="responderDudaVentas('${o.Folio_OM}')">💬 Responder y Reactivar</button>
                </div>
            </div>
        `;
    });

    html += `</div>`;
    zona.innerHTML = html;
}

function renderizarSolicitudesHorasExtra(ordenes) {
    const zona = document.getElementById("zonaHorasExtraVentas");
    const pendientes = ordenes.filter(o => {
        if (!o.Solicitud_Horas_Extra_JSON) return false;
        try {
            const s = JSON.parse(String(o.Solicitud_Horas_Extra_JSON));
            return s && s.estado === "PENDIENTE_VENTAS";
        } catch (e) { return false; }
    });

    if (pendientes.length === 0) {
        zona.innerHTML = "";
        return;
    }

    let html = `<div style="background:#fff1f2; border:2px solid #e11d48; border-radius:12px; padding:18px; margin-bottom:22px;">
        <h3 style="margin:0 0 10px 0; color:#9f1239;">⏱️ SOLICITUDES DE AMPLIACIÓN DE HORAS (PLANEACIÓN EXCEDIÓ BANCO COTIZADO)</h3>`;

    pendientes.forEach(o => {
        const s = JSON.parse(String(o.Solicitud_Horas_Extra_JSON));
        html += `
            <div style="background:white; border:1px solid #fecdd3; border-radius:8px; padding:12px; margin-top:8px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
                <div>
                    <strong>${o.Folio_OM} — ${o.Cliente} (${o.Proyecto_Descripcion})</strong><br>
                    <span style="font-size:13px; color:#be1239;"><strong>Solicita: +${s.horasExtra} hrs (${s.tipo})</strong> | Por: ${s.solicitante} (${s.fecha})</span><br>
                    <span style="font-size:12.5px; color:#334155;">Motivo: "${s.motivo}"</span>
                </div>
                <div style="display:flex; gap:8px;">
                    <button type="button" class="btn-sm btn-verde" onclick="responderHorasExtra('${o.Folio_OM}', true)">✅ Autorizar Horas Extra</button>
                    <button type="button" class="btn-sm btn-rojo" onclick="responderHorasExtra('${o.Folio_OM}', false)">❌ Rechazar</button>
                </div>
            </div>
        `;
    });

    html += `</div>`;
    zona.innerHTML = html;
}

async function responderHorasExtra(folioOM, aprobado) {
    const nota = prompt(aprobado ? "Comentario de autorización (opcional):" : "Motivo de rechazo:");
    if (nota === null) return;
    await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "responder_ampliacion_horas_ventas",
            folioOM: folioOM,
            aprobado: aprobado,
            nota: nota.trim(),
            usuario: usuarioActual
        })
    });
    await cargarOrdenes(false);
}

async function responderDudaVentas(folioOM) {
    const inp = document.getElementById(`respVentasEco_${folioOM}`);
    if (!inp || !inp.value.trim()) return alert("⚠️ Escribe la respuesta para los departamentos.");
    const msg = inp.value.trim();

    await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "mensaje_chat_eco",
            folioOM: folioOM,
            area: "Ventas",
            usuario: usuarioActual,
            mensaje: msg
        })
    });
    await cargarOrdenes(false);
}

function pintarTablaOrdenes(ordenes) {
    ordenesCache = ordenes || [];
    renderizarDudasEcoVentas(ordenesCache);
    renderizarSolicitudesHorasExtra(ordenesCache);

    const tbody = document.getElementById("tablaOrdenes");
    if (ordenesCache.length === 0) {
        tbody.innerHTML = "<tr><td colspan='8'>No hay órdenes registradas aún.</td></tr>";
        return;
    }

    tbody.innerHTML = "";
    [...ordenesCache].reverse().forEach(o => {
        const est = String(o.Estado_General || "");
        const esCancelada = est.includes("CANCELADA");
        const tieneEco = est.includes("ECO") || (o.Cambios_ECO && String(o.Cambios_ECO).includes("ACTIVO"));
        const badgeClass = esCancelada ? "bg-cancel" : (tieneEco ? "bg-eco" : "");

        const hCnc = Number(o.Horas_CNC_Cotizadas || 0);
        const hConv = Number(o.Horas_Conv_Cotizadas || 0);
        const hMan = Number(o.Horas_Manual_Cotizadas || 0);
        const notasHtml = o.Notas_Ventas ? `<div style="font-size:11.5px; color:#0369a1; margin-top:2px;">📝 ${o.Notas_Ventas}</div>` : "";

        tbody.innerHTML += `
            <tr style="${esCancelada ? 'opacity:0.7; background:#f8fafc;' : ''}">
                <td><strong>${o.Folio_OM}</strong></td>
                <td>
                    <strong>${o.Cliente}</strong><br>
                    <small>${o.Proyecto_Descripcion}</small>
                    ${notasHtml}
                </td>
                <td><strong>${o.Cantidad_Piezas}</strong></td>
                <td style="font-size:11.5px;">
                    CNC: <strong>${hCnc}h</strong> | Conv: <strong>${hConv}h</strong><br>
                    Manual: <strong>${hMan}h</strong>
                </td>
                <td>${String(o.Fecha_Entrega).split("T")[0]}</td>
                <td style="font-size:12px;">${o.Avance_Produccion || "0 buenas / 0 scrap"}</td>
                <td><span class="badge ${badgeClass}">${est}</span></td>
                <td style="white-space:nowrap;">
                    ${!esCancelada ? `
                        <button class="btn-sm btn-naranja" onclick="abrirModalEco('${o.Folio_OM}')">🚨 Cambio / ECO</button>
                        <button class="btn-sm btn-rojo" onclick="cancelarOrdenVentas('${o.Folio_OM}')">🚫 Cancelar</button>
                    ` : `<span style="font-size:11px; color:#64748b;">Orden Cancelada</span>`}
                </td>
            </tr>
        `;
    });
}

async function cargarOrdenes(forzar = false) {
    const tbody = document.getElementById("tablaOrdenes");
    if (!ordenesCache.length) {
        tbody.innerHTML = "<tr><td colspan='8'>⏳ Cargando órdenes...</td></tr>";
    }
    try {
        const todo = await cargarTodoTaller(forzar);
        pintarTablaOrdenes(todo.ordenes || []);
    } catch (err) {
        tbody.innerHTML = `<tr><td colspan='8'>⚠️ Error: ${err.message}</td></tr>`;
    }
}

async function cancelarOrdenVentas(folioOM) {
    const motivo = prompt(`🚫 CANCELAR ORDEN ${folioOM}\n\nEscribe el motivo obligatorio de la cancelación por parte del cliente/Ventas:`);
    if (motivo === null) return;
    if (!motivo.trim()) return alert("⚠️ Debes indicar el motivo de cancelación.");

    await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "cancelar_orden_ventas",
            folioOM: folioOM,
            motivo: motivo.trim(),
            usuario: usuarioActual
        })
    });
    alert(`🚫 Orden ${folioOM} cancelada.`);
    await cargarOrdenes(false);
}

function abrirModalEco(folioOM) {
    const om = ordenesCache.find(x => x.Folio_OM === folioOM);
    if (!om) return;
    omActivaEco = om;

    document.getElementById("modalEco").style.display = "flex";
    document.getElementById("tituloModalEco").textContent = `🚨 Cambio de Cliente (ECO) — ${om.Folio_OM} (${om.Cliente})`;
    document.getElementById("ecoMotivo").value = "";
    document.getElementById("ecoDetalleDiseno").value = "";
    document.getElementById("ecoCantidad").value = om.Cantidad_Piezas;
    document.getElementById("ecoFecha").value = String(om.Fecha_Entrega).split("T")[0];

    const eco = parsearEco(om.Cambios_ECO);
    const boxHist = document.getElementById("historialEcoExistente");
    if (eco) {
        boxHist.style.display = "block";
        const areasHtml = (eco.requeridos || []).map(dep => {
            const r = eco.respuestas ? eco.respuestas[dep] : null;
            if (!r) return `<span style="background:#fef3c7; color:#92400e; padding:3px 7px; border-radius:5px; margin-right:6px;">⏳ ${dep}: Pendiente</span>`;
            const color = r.tipo === "APROBADO" ? "background:#dcfce7; color:#166534;" : "background:#fee2e2; color:#991b1b;";
            return `<span style="${color} padding:3px 7px; border-radius:5px; margin-right:6px;">${r.tipo === "APROBADO" ? "✅" : "❌"} ${dep}: ${r.tipo}</span>`;
        }).join("");
        document.getElementById("estadoAreasEco").innerHTML = areasHtml;
        document.getElementById("chatEcoModal").textContent = (eco.chat || []).join("\n");
    } else {
        boxHist.style.display = "none";
    }
}

document.getElementById("formEco").addEventListener("submit", async function (e) {
    e.preventDefault();
    if (!omActivaEco) return;

    const motivo = document.getElementById("ecoMotivo").value.trim();
    const detalleDiseno = document.getElementById("ecoDetalleDiseno").value.trim();
    const nuevaCant = document.getElementById("ecoCantidad").value;
    const nuevaFecha = document.getElementById("ecoFecha").value;

    const btn = document.getElementById("btnEnviarEco");
    btn.disabled = true;
    btn.textContent = "Lanzando alerta ECO...";

    await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "lanzar_eco_ventas",
            folioOM: omActivaEco.Folio_OM,
            motivo: motivo,
            detalleDiseno: detalleDiseno,
            nuevaCantidad: nuevaCant,
            nuevaFecha: nuevaFecha,
            usuario: usuarioActual
        })
    });

    alert(`🚨 Alerta ECO lanzada para ${omActivaEco.Folio_OM}.`);
    document.getElementById("modalEco").style.display = "none";
    btn.disabled = false;
    btn.textContent = "🚨 Lanzar / Relanzar Cambio Global (ECO)";
    await cargarOrdenes(false);
});

document.getElementById("formOrden").addEventListener("submit", async function (e) {
    e.preventDefault();
    const btn = document.getElementById("btnGuardar");
    btn.disabled = true;
    btn.textContent = "⏳ Creando orden...";

    const payload = {
        accion: "crear_orden_maquinado",
        cliente: document.getElementById("cliente").value.trim(),
        descripcion: document.getElementById("descripcion").value.trim(),
        cantidad: document.getElementById("cantidad").value,
        fechaEntrega: document.getElementById("fechaEntrega").value,
        horasCnc: document.getElementById("horasCnc").value || 0,
        horasConv: document.getElementById("horasConv").value || 0,
        horasManual: document.getElementById("horasManual").value || 0,
        notas: document.getElementById("notasVentas").value.trim(),
        materialCliente: document.getElementById("materialCliente").checked,
        usuario: usuarioActual
    };

    try {
        const res = await fetch(API_URL, { method: "POST", body: JSON.stringify(payload) });
        const data = await res.json();
        if (data.exito) {
            alert(`✅ Orden creada con éxito:\nFolio: ${data.folioOM}\nTicket CAD: ${data.idTicket}`);
            document.getElementById("formOrden").reset();
            await cargarOrdenes(false);
        } else {
            alert("❌ Error: " + data.error);
        }
    } catch (err) {
        alert("⚠️ Error de conexión: " + err.message);
    } finally {
        btn.disabled = false;
        btn.textContent = "➕ Crear Orden y Enviar a CAD/CAM";
    }
});

cargarOrdenes(true);