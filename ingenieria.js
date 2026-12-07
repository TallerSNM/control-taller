const usuarioActual = JSON.parse(sessionStorage.getItem("sesionTaller")).nombre;
const MAX_MB_ARCHIVO = 18;
const MAX_BYTES_ARCHIVO = MAX_MB_ARCHIVO * 1024 * 1024;

let dataTallerCache = null;
let ticketAuditoria = null;
let modoControlOrdenActiva = false;
let reqEditandoDuda = null;
let reqsAuditoriaCache = [];

function obtenerDescTicket(t) {
    return t.Descripcion_Trabajo || t.Descripcion_Pieza || t.Descripcion || "";
}

function obtenerFechaTicket(t) {
    const raw = t.Fecha_Entrega || t.Fecha_Compromiso || "";
    return raw ? String(raw).split("T")[0] : "-";
}

async function cargarBandejaIngenieria(forzar = false) {
    try {
        dataTallerCache = await cargarTodoTaller(forzar);
        mostrarBannerEcoGlobal(dataTallerCache.ordenes, "Ingenieria", usuarioActual, () => cargarBandejaIngenieria(true));

        renderizarRescatesScrapIng();
        renderizarDudasCompras();
        renderizarTicketsRevision();
        renderizarOrdenesActivasIng();
    } catch (err) {
        alert("⚠️ Error cargando Ingeniería: " + err.message);
    }
}

function renderizarRescatesScrapIng() {
    const zona = document.getElementById("zonaRescatesScrapIng");
    const rescates = (dataTallerCache.tickets_internos_cad || []).filter(t => String(t.Estado || "").includes("Validación Ingeniería"));

    if (rescates.length === 0) {
        zona.innerHTML = "";
        return;
    }

    let html = `<div style="background:#fef2f2; border:2px solid #dc2626; border-radius:12px; padding:18px; margin-bottom:22px;">
        <h3 style="margin:0 0 10px 0; color:#991b1b;">🚨 RESCATES DE PARO DE MÁQUINA CON SCRAP — REQUIEREN VALIDACIÓN DE INGENIERÍA</h3>`;

    rescates.forEach(t => {
        const matchOm = String(t.Titulo_Pieza || t.Descripcion).match(/OM-2026-\d+/);
        const folioOM = matchOm ? matchOm[0] : "";
        html += `
            <div style="background:white; border:1px solid #fecaca; border-radius:8px; padding:12px; margin-top:8px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
                <div>
                    <strong>${t.ID_Ticket_Int} — ${t.Titulo_Pieza}</strong> (Diseño: ${t.Folio_Diseno || "N/A"})<br>
                    <span style="font-size:12.5px;">Archivo seleccionado por CAD: <strong>${t.Archivo_Rescate_Nombre || "N/A"}</strong></span>
                    ${t.Archivo_Rescate_URL ? ` <button type="button" class="btn" style="padding:3px 8px; font-size:11px;" onclick="abrirVisorArchivo('${t.Archivo_Rescate_URL}', '${t.Archivo_Rescate_Nombre || 'Rescate'}')">👁️ Ver Archivo</button>` : ""}
                    <div style="font-size:12px; color:#475569; margin-top:4px;">${t.Descripcion}</div>
                </div>
                <div>
                    <button type="button" class="btn btn-verde" onclick="validarRescateScrap('${t.ID_Ticket_Int}', '${folioOM}')">✅ Validar y Liberar a Producción</button>
                </div>
            </div>
        `;
    });

    html += `</div>`;
    zona.innerHTML = html;
}

async function validarRescateScrap(idTicket, folioOM) {
    const obs = prompt("Notas de validación de Ingeniería para piso (opcional):");
    if (obs === null) return;
    await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "aprobar_rescate_scrap_ingenieria",
            idTicket: idTicket,
            folioOM: folioOM,
            observaciones: obs.trim(),
            usuario: usuarioActual
        })
    });
    alert("✅ Rescate validado y liberado a Producción.");
    await cargarBandejaIngenieria(true);
}

function renderizarDudasCompras() {
    const tbody = document.getElementById("tablaDudasCompras");
    const dudas = dataTallerCache.requisiciones.filter(r => r.Estado_Material === "Devuelto a Ing (Duda Compras)");
    if (dudas.length === 0) {
        tbody.innerHTML = "<tr><td colspan='7'>✅ Sin dudas pendientes de Compras.</td></tr>";
        return;
    }
    tbody.innerHTML = "";
    dudas.forEach(r => {
        tbody.innerHTML += `
            <tr>
                <td><strong>${r.ID_Req}</strong></td>
                <td>${r.Folio_OM}</td>
                <td><strong>${r.Material}</strong></td>
                <td>${r.Medidas_Bruto}</td>
                <td>${r.Cantidad}</td>
                <td>${formatearChatBurbujas(r.Comentarios)}</td>
                <td><button class="btn btn-verde" onclick='abrirModalResolverDuda(${JSON.stringify(r)})'>✏️ Editar y Responder</button></td>
            </tr>
        `;
    });
}

function abrirModalResolverDuda(req) {
    reqEditandoDuda = req;
    document.getElementById("modalResolverDuda").style.display = "flex";
    document.getElementById("tituloModalDuda").textContent = `✏️ Corregir Requisición ${req.ID_Req} (${req.Folio_OM})`;
    document.getElementById("historialDudaBox").innerHTML = formatearChatBurbujas(req.Comentarios);
    document.getElementById("dudaMat").value = req.Material;
    document.getElementById("dudaMed").value = req.Medidas_Bruto;
    document.getElementById("dudaCant").value = req.Cantidad;
    document.getElementById("dudaRespuesta").value = "";
}

document.getElementById("formResolverDuda").addEventListener("submit", async function (e) {
    e.preventDefault();
    if (!reqEditandoDuda) return;

    const btn = document.getElementById("btnGuardarDudaIng");
    btn.disabled = true;

    const estActual = String(reqEditandoDuda.Estado_Material || "").trim();
    const esDeCompras = (estActual === "Devuelto a Ing (Duda Compras)" || estActual === "Modificación Autorizada por Compras");

    if (esDeCompras) {
        await fetch(API_URL, {
            method: "POST",
            body: JSON.stringify({
                accion: "resolver_y_reenviar_requisicion_ing",
                idReq: reqEditandoDuda.ID_Req,
                material: document.getElementById("dudaMat").value.trim(),
                medidas: document.getElementById("dudaMed").value.trim(),
                cantidad: document.getElementById("dudaCant").value,
                respuesta: document.getElementById("dudaRespuesta").value.trim(),
                usuario: usuarioActual
            })
        });
        alert(`✅ Requisición ${reqEditandoDuda.ID_Req} actualizada y reenviada a Compras.`);
    } else {
        const respTxt = document.getElementById("dudaRespuesta").value.trim();
        const comPrev = String(reqEditandoDuda.Comentarios || "").trim();
        const comFinal = respTxt ? (comPrev ? `${comPrev} | [AJUSTE ING]: ${respTxt}` : `[AJUSTE ING]: ${respTxt}`) : comPrev;

        const res = await fetch(API_URL, {
            method: "POST",
            body: JSON.stringify({
                accion: "editar_requisicion",
                idReq: reqEditandoDuda.ID_Req,
                material: document.getElementById("dudaMat").value.trim(),
                medidas: document.getElementById("dudaMed").value.trim(),
                cantidad: document.getElementById("dudaCant").value,
                comentarios: comFinal,
                usuario: usuarioActual
            })
        });
        const data = await res.json();
        if (!data.exito) alert("❌ " + data.error);
        else alert(`✅ Requisición ${reqEditandoDuda.ID_Req} actualizada.`);
    }

    document.getElementById("modalResolverDuda").style.display = "none";
    btn.disabled = false;
    await cargarBandejaIngenieria(true);
    if (ticketAuditoria) renderizarReqsAuditoria();
});

function renderizarTicketsRevision() {
    const tbody = document.getElementById("tablaRevision");
    const pendientes = dataTallerCache.tickets_cad.filter(t => {
        const est = String(t.Estado_CAD || t.Estado || "").trim();
        return est === "En Revisión Ingeniería" || est === "En Edición Ingeniería";
    });

    if (pendientes.length === 0) {
        tbody.innerHTML = "<tr><td colspan='8'>✅ No hay paquetes pendientes de revisión técnica.</td></tr>";
        return;
    }

    tbody.innerHTML = "";
    pendientes.forEach(t => {
        const est = String(t.Estado_CAD || t.Estado || "").trim();
        const enEdicion = est === "En Edición Ingeniería";
        const disBadge = t.Folio_Diseno
            ? `<span class="badge bg-pdm">📁 ${t.Folio_Diseno}</span>`
            : `<span style="color:#94a3b8; font-size:11px;">Paquete OM</span>`;
        const atiendeCad = t.Usuario_Atiende_CAD || "No registrado";

        tbody.innerHTML += `
            <tr>
                <td><strong>${t.ID_Ticket}</strong></td>
                <td><strong>${t.Folio_OM}</strong></td>
                <td><strong>👤 ${atiendeCad}</strong></td>
                <td>${disBadge}</td>
                <td>${obtenerDescTicket(t)}</td>
                <td>${obtenerFechaTicket(t)}</td>
                <td><span class="badge ${enEdicion ? 'bg-edit' : 'bg-rev'}">${est}</span></td>
                <td><button class="btn" onclick="abrirAuditoria('${t.ID_Ticket}', false)">🔍 Auditar / Editar Paquete</button></td>
            </tr>
        `;
    });
}

function renderizarOrdenesActivasIng() {
    const tbody = document.getElementById("tablaOrdenesActivasIng");
    const ordenes = dataTallerCache.ordenes || [];
    const tickets = dataTallerCache.tickets_cad || [];

    const activas = ordenes.filter(o => {
        const est = String(o.Estado_General || "").trim();
        if (est.includes("CANCELADA") || est.includes("Terminado / Aprobado Calidad")) return false;
        return !est.includes("En Diseño CAD") && !est.includes("En Corrección CAD") && !est.includes("En Revisión Ingeniería");
    });

    if (activas.length === 0) {
        tbody.innerHTML = "<tr><td colspan='7'>No hay órdenes activas en Planeación, Compras o Producción.</td></tr>";
        return;
    }

    tbody.innerHTML = "";
    [...activas].reverse().forEach(o => {
        const est = String(o.Estado_General || "").trim();
        const enCambioIng = est.includes("EVALUANDO") || est.includes("EDICIÓN ING") || est.includes("OBJECIÓN");
        const tck = tickets.find(t => String(t.Folio_OM).trim() === String(o.Folio_OM).trim());
        const idTck = tck ? tck.ID_Ticket : "";
        const numMsgs = o.Chat_Tecnico_OM ? String(o.Chat_Tecnico_OM).split(/\r?\n/).filter(Boolean).length : 0;

        tbody.innerHTML += `
            <tr style="${enCambioIng ? 'background:#fef2f2;' : ''}">
                <td><strong>${o.Folio_OM}</strong></td>
                <td><strong>${o.Cliente}</strong></td>
                <td>${o.Proyecto_Descripcion}${numMsgs > 0 ? `<div style="font-size:11px; color:#2563eb; font-weight:bold;">💬 ${numMsgs} msg(s)</div>` : ''}</td>
                <td><strong>${o.Cantidad_Piezas}</strong></td>
                <td>${String(o.Fecha_Entrega).split("T")[0]}</td>
                <td><span class="badge ${enCambioIng ? 'bg-duda' : 'bg-ok'}">${est}</span></td>
                <td style="white-space:nowrap;">
                    ${idTck ? `<button type="button" class="btn ${enCambioIng ? 'btn-rojo' : 'btn-morado'}" onclick="abrirAuditoria('${idTck}', true)">🛠️ ${enCambioIng ? 'Ver Evaluación / Editar OM' : 'Solicitar Cambio OM'}</button>` : '-'}
                </td>
            </tr>
        `;
    });
}

async function abrirAuditoria(idTicket, esOrdenActiva = false) {
    await cargarBandejaIngenieria(true);
    ticketAuditoria = dataTallerCache.tickets_cad.find(t => String(t.ID_Ticket).trim() === String(idTicket).trim());
    if (!ticketAuditoria) return;

    const omObj = (dataTallerCache.ordenes || []).find(o => String(o.Folio_OM).trim() === String(ticketAuditoria.Folio_OM).trim());
    const estOm = omObj ? String(omObj.Estado_General || "") : "";
    modoControlOrdenActiva = esOrdenActiva || (!estOm.includes("En Revisión Ingeniería") && !estOm.includes("En Diseño CAD"));

    document.getElementById("modalAuditoria").style.display = "flex";
    const atiendeCad = ticketAuditoria.Usuario_Atiende_CAD || "No registrado";
    document.getElementById("tituloAuditoria").textContent = `${modoControlOrdenActiva ? '🛠️ Control de Cambios OM:' : 'Auditoría:'} ${ticketAuditoria.Folio_OM} (${ticketAuditoria.ID_Ticket}) — CAD: ${atiendeCad}`;
    document.getElementById("obsRechazo").value = "";

    document.getElementById("cuerpoChatOmIng").innerHTML = formatearChatBurbujas(omObj ? omObj.Chat_Tecnico_OM : "");
    document.getElementById("txtNuevoMsgChatIng").value = "";

    const panelStop = document.getElementById("panelStopOrdenIng");
    const zonaDictamen = document.getElementById("zonaDictamenInicialIng");

    if (modoControlOrdenActiva && omObj) {
        zonaDictamen.style.display = "none";
        panelStop.style.display = "block";
        const eco = parsearEco(omObj.Cambios_ECO);

        if (estOm.includes("CAMBIO AUTORIZADO - EN EDICIÓN ING")) {
            panelStop.innerHTML = `
                <div style="background:#ecfdf5; border:2px solid #16a34a; padding:14px; border-radius:8px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
                    <div>
                        <strong style="color:#166534;">🔓 CAMBIO AUTORIZADO POR TODAS LAS ÁREAS — EDICIÓN DESBLOQUEADA</strong>
                        <div style="font-size:12px; color:#15803d;">Aplica abajo los cambios en materiales, programas CAM o diseño y luego reactiva la orden.</div>
                    </div>
                    <button type="button" class="btn btn-verde" onclick="reactivarOrdenCompletaIng('${omObj.Folio_OM}')">✅ Finalizar Cambios y Reactivar Orden</button>
                </div>
            `;
        } else if (eco && eco.estado !== "CERRADO") {
            const firmasHtml = (eco.requeridos || []).map(dep => {
                const r = eco.respuestas ? eco.respuestas[dep] : null;
                if (!r) return `<div style="padding:5px 9px; background:#fef3c7; border-radius:6px; font-size:12px;">⏳ <strong>${dep}:</strong> Evaluando impacto físico...</div>`;
                const icon = r.tipo === "APROBADO" ? "✅" : "❌";
                const bg = r.tipo === "APROBADO" ? "#dcfce7" : "#fee2e2";
                return `<div style="padding:5px 9px; background:${bg}; border-radius:6px; font-size:12px;">${icon} <strong>${dep} (${r.usuario}):</strong> ${r.estadoFisico || r.tipo} ${r.mensaje ? `— "${r.mensaje}"` : ""}</div>`;
            }).join("");

            const boxRespDudaIng = (eco.origen === "Ingenieria" && (eco.estado === "DUDA_SOLICITANTE" || eco.estado === "DUDA_VENTAS"))
                ? `<div style="margin-top:8px; display:flex; gap:8px;">
                        <input type="text" id="txtRespDudaCambioIng" placeholder="Responder duda de los departamentos..." style="flex:1; padding:7px;">
                        <button type="button" class="btn btn-verde" onclick="responderDudaCambioComoIng('${omObj.Folio_OM}')">📨 Responder Duda</button>
                   </div>`
                : "";

            panelStop.innerHTML = `
                <div style="background:#fef2f2; border:2px solid #dc2626; padding:14px; border-radius:8px;">
                    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:8px;">
                        <strong style="color:#991b1b;">🛑 SOLICITUD DE CAMBIO EN EVALUACIÓN POR ÁREAS (${estOm})</strong>
                        <button type="button" class="btn btn-naranja" onclick="detenerOrdenCompletaIng('${omObj.Folio_OM}')">🔄 Relanzar / Actualizar Solicitud</button>
                    </div>
                    <div style="display:flex; flex-direction:column; gap:5px; margin-bottom:8px;">${firmasHtml}</div>
                    ${formatearChatBurbujas((eco.chat || []).join("\n"))}
                    ${boxRespDudaIng}
                </div>
            `;
        } else {
            panelStop.innerHTML = `
                <div style="background:#fffbeb; border:2px solid #d97706; padding:14px; border-radius:8px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
                    <div>
                        <strong style="color:#92400e;">⚠️ Orden Activa en Taller (${estOm})</strong>
                        <div style="font-size:12px; color:#78350f;">Para modificar materiales, programas CAM o diseño, primero solicita detención para que CAD, Planeación, Compras y Producción evalúen el impacto físico.</div>
                    </div>
                    <button type="button" class="btn btn-rojo" onclick="detenerOrdenCompletaIng('${omObj.Folio_OM}')">🛑 ¡Esperen! Solicitar Cambio y Evaluación de Impacto</button>
                </div>
            `;
        }
    } else {
        zonaDictamen.style.display = "block";
        panelStop.style.display = "none";
    }

    cancelarEdicionReqIng();
    cancelarEdicionCamIng();
    renderizarReqsAuditoria();
    renderizarCamAuditoria();
    actualizarPanelCarpetaPuente();
}

async function detenerOrdenCompletaIng(folioOM) {
    const motivo = prompt(`🛑 SOLICITUD DE CAMBIO TÉCNICO EN ${folioOM}\n\nDescribe el cambio que necesitas hacer (CAD, Planeación, Compras y Producción evaluarán si ya cortaron material, compraron o maquinaron piezas):`);
    if (!motivo || !motivo.trim()) return;
    const res = await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "solicitar_cambio_orden_ingenieria",
            folioOM: folioOM,
            motivo: motivo.trim(),
            usuario: usuarioActual
        })
    });
    const data = await res.json();
    alert(`🛑 Orden detenida y enviada a evaluación de impacto a: ${(data.areas || []).join(", ")}.`);
    await abrirAuditoria(ticketAuditoria.ID_Ticket, true);
}

async function responderDudaCambioComoIng(folioOM) {
    const inp = document.getElementById("txtRespDudaCambioIng");
    if (!inp || !inp.value.trim()) return;
    await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "mensaje_chat_eco",
            folioOM: folioOM,
            area: "Ingenieria",
            usuario: usuarioActual,
            mensaje: inp.value.trim()
        })
    });
    await abrirAuditoria(ticketAuditoria.ID_Ticket, true);
}

async function reactivarOrdenCompletaIng(folioOM) {
    const nota = prompt(`✅ REACTIVAR ORDEN ${folioOM}\n\nResumen de los cambios aplicados para Planeación/Compras/Producción (opcional):`);
    if (nota === null) return;
    await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "reactivar_orden_ingenieria",
            folioOM: folioOM,
            nota: nota.trim(),
            usuario: usuarioActual
        })
    });
    alert(`✅ Orden ${folioOM} reactivada con los cambios técnicos aplicados.`);
    await abrirAuditoria(ticketAuditoria.ID_Ticket, true);
}

async function enviarMsgChatOmIng() {
    if (!ticketAuditoria) return;
    const inp = document.getElementById("txtNuevoMsgChatIng");
    const msg = inp.value.trim();
    if (!msg) return;

    const btn = document.getElementById("btnEnviarChatIng");
    btn.disabled = true;

    try {
        await fetch(API_URL, {
            method: "POST",
            body: JSON.stringify({
                accion: "enviar_mensaje_chat_om",
                folioOM: ticketAuditoria.Folio_OM,
                area: "Ingenieria",
                usuario: usuarioActual,
                mensaje: msg
            })
        });
        inp.value = "";
        await cargarBandejaIngenieria(true);
        const omObj = (dataTallerCache.ordenes || []).find(o => String(o.Folio_OM).trim() === String(ticketAuditoria.Folio_OM).trim());
        document.getElementById("cuerpoChatOmIng").innerHTML = formatearChatBurbujas(omObj ? omObj.Chat_Tecnico_OM : "");
    } finally {
        btn.disabled = false;
    }
}

function cerrarModalAuditoria() {
    document.getElementById("modalAuditoria").style.display = "none";
}

function renderizarReqsAuditoria() {
    const folioOM = String(ticketAuditoria.Folio_OM || "").trim();
    reqsAuditoriaCache = (dataTallerCache.requisiciones || []).filter(r => String(r.Folio_OM || "").trim() === folioOM);

    const estadosEditablesDirecto = [
        "Pendiente Aprobación Ing",
        "Por Revisar Sobrante (Planeación)",
        "Espera Material Cliente",
        "Devuelto a Ing (Duda Compras)",
        "Modificación Autorizada por Compras"
    ];

    const tbody = document.getElementById("tbodyAudReq");
    tbody.innerHTML = reqsAuditoriaCache.length
        ? reqsAuditoriaCache.map(r => {
            const est = String(r.Estado_Material || "").trim();
            const editableDirecto = estadosEditablesDirecto.includes(est);
            const yaDetenida = est === "DETENIDA - Solicitud Cambio Ing";

            let btnAccion = "";
            if (editableDirecto) {
                btnAccion = `
                    <button type="button" class="btn" onclick='editarReqIng(${JSON.stringify(r)})'>✏️</button>
                    <button type="button" class="btn btn-rojo" onclick="eliminarReqIng('${r.ID_Req}')">🗑️</button>
                `;
            } else if (yaDetenida) {
                btnAccion = `<span style="font-size:11px; color:#b45309; font-weight:bold;">⏳ Stop enviado a Compras</span>`;
            } else {
                btnAccion = `<button type="button" class="btn btn-rojo" onclick="solicitarDetencionCompras('${r.ID_Req}')">🛑 Stop Order a Compras</button>`;
            }

            return `
                <tr>
                    <td><strong>${r.ID_Req}</strong></td>
                    <td>${r.Material}</td>
                    <td>${r.Medidas_Bruto}</td>
                    <td>${r.Cantidad}</td>
                    <td><span class="badge ${editableDirecto ? 'bg-edit' : 'bg-duda'}">${est}</span></td>
                    <td>${formatearChatBurbujas(r.Comentarios)}</td>
                    <td style="white-space:nowrap;">${btnAccion}</td>
                </tr>
            `;
        }).join("")
        : "<tr><td colspan='7'>Sin requisiciones de material.</td></tr>";

    const selCamMat = document.getElementById("ingCamReqMatSelect");
    const prevVal = selCamMat.value;
    selCamMat.innerHTML = `<option value="">-- Usa pieza del paso anterior --</option>` +
        reqsAuditoriaCache.map(r => `<option value="${r.ID_Req}">📦 ${r.ID_Req}: ${r.Material} (${r.Medidas_Bruto}) x ${r.Cantidad}</option>`).join("");
    selCamMat.value = prevVal;
}

async function solicitarDetencionCompras(idReq) {
    const motivo = prompt(`🛑 STOP ORDER para ${idReq}\n\nEscribe el motivo por el cual necesitas detener la compra y modificar esta requisición:`);
    if (!motivo || motivo.trim() === "") return;

    await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "solicitar_cambio_requisicion_ing",
            idReq: idReq,
            motivo: motivo.trim(),
            usuario: usuarioActual
        })
    });
    alert(`🛑 Solicitud de detención enviada a Compras para ${idReq}.`);
    await cargarBandejaIngenieria(true);
    renderizarReqsAuditoria();
}

function editarReqIng(req) {
    document.getElementById("ingEditReqId").value = req.ID_Req;
    document.getElementById("ingReqMat").value = req.Material;
    document.getElementById("ingReqMed").value = req.Medidas_Bruto;
    document.getElementById("ingReqCant").value = req.Cantidad;
    document.getElementById("ingReqCom").value = req.Comentarios || "";
    document.getElementById("btnIngGuardarReq").textContent = "💾 Guardar Cambios";
    document.getElementById("btnIngCancelarReq").style.display = "inline-block";
}

function cancelarEdicionReqIng() {
    document.getElementById("formIngReq").reset();
    document.getElementById("ingEditReqId").value = "";
    document.getElementById("btnIngGuardarReq").textContent = "+ Agregar Material";
    document.getElementById("btnIngCancelarReq").style.display = "none";
}

async function eliminarReqIng(idReq) {
    if (!confirm("¿Eliminar esta requisición de material?")) return;
    const res = await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({ accion: "eliminar_requisicion", idReq: idReq, usuario: usuarioActual })
    });
    const data = await res.json();
    if (!data.exito) alert("❌ " + data.error);
    await cargarBandejaIngenieria(true);
    renderizarReqsAuditoria();
}

document.getElementById("formIngReq").addEventListener("submit", async function (e) {
    e.preventDefault();
    const editId = document.getElementById("ingEditReqId").value;
    const accion = editId ? "editar_requisicion" : "agregar_requisicion";
    const btn = document.getElementById("btnIngGuardarReq");
    btn.disabled = true;

    try {
        const res = await fetch(API_URL, {
            method: "POST",
            body: JSON.stringify({
                accion: accion,
                idReq: editId,
                folioOM: ticketAuditoria.Folio_OM,
                material: document.getElementById("ingReqMat").value.trim(),
                medidas: document.getElementById("ingReqMed").value.trim(),
                cantidad: document.getElementById("ingReqCant").value,
                comentarios: document.getElementById("ingReqCom").value.trim(),
                usuario: usuarioActual
            })
        });
        const data = await res.json();
        if (!data.exito) alert("❌ " + data.error);
        cancelarEdicionReqIng();
        await cargarBandejaIngenieria(true);
        renderizarReqsAuditoria();
    } finally {
        btn.disabled = false;
    }
});

function actualizarCamposCamIng() {
    const tipo = document.getElementById("ingCamTipoOp").value;
    document.getElementById("boxIngArchivoNc").style.display = tipo === "CNC" ? "block" : "none";
    document.getElementById("lblIngArchivoHoja").textContent = tipo === "CNC" ? "Hoja de Taller (HTML/PDF)" : "Plano / Instructivo (Opcional)";
}

function renderizarCamAuditoria() {
    const folioOM = String(ticketAuditoria.Folio_OM || "").trim();
    const pasos = (dataTallerCache.operaciones_cam || []).filter(p => String(p.Folio_OM || "").trim() === folioOM);

    document.getElementById("tbodyAudCam").innerHTML = pasos.length
        ? pasos.map(p => {
            const tipoOp = p.Tipo_Operacion || "CNC";
            const reqMat = reqsAuditoriaCache.find(x => String(x.ID_Req).trim() === String(p.ID_Req_Material || "").trim());
            const matTxt = reqMat ? `📦 ${reqMat.ID_Req} (${reqMat.Material})` : "Paso anterior";
            return `<tr>
                <td><span class="badge ${tipoOp === 'CNC' ? 'bg-ok' : (tipoOp === 'Convencional' ? 'bg-bloq' : 'bg-pdm')}">${tipoOp}</span></td>
                <td>${p.Pieza}</td>
                <td>Paso ${p.Numero_Paso}</td>
                <td>${matTxt}</td>
                <td>${p.Archivo_Hoja_Taller ? `<button type="button" class="btn" style="padding:4px 8px; font-size:11px;" onclick="abrirVisorArchivo('${p.Archivo_Hoja_Taller}', 'Hoja_Paso_${p.Numero_Paso}')">👁️ Ver</button>` : '-'}</td>
                <td>${(tipoOp === 'CNC' && p.Archivo_Programa_NC) ? `<button type="button" class="btn btn-verde" style="padding:4px 8px; font-size:11px;" onclick="abrirVisorArchivo('${p.Archivo_Programa_NC}', 'Programa_Paso_${p.Numero_Paso}.nc')">👁️ Ver NC</button>` : (tipoOp === 'CNC' ? '-' : 'N/A')}</td>
                <td>${p.Tiempo_Estimado_Min} min</td>
                <td>${p.Comentarios || "-"}</td>
                <td style="white-space:nowrap;">
                    <button type="button" class="btn" onclick='editarCamIng(${JSON.stringify(p)})'>✏️</button>
                    <button type="button" class="btn btn-rojo" onclick="eliminarCamIng('${p.ID_Paso}')">🗑️</button>
                </td>
            </tr>`;
        }).join("")
        : "<tr><td colspan='9'>Sin operaciones registradas</td></tr>";
}

function editarCamIng(paso) {
    document.getElementById("ingEditCamId").value = paso.ID_Paso;
    document.getElementById("ingCamTipoOp").value = paso.Tipo_Operacion || "CNC";
    actualizarCamposCamIng();
    document.getElementById("ingCamPieza").value = paso.Pieza;
    document.getElementById("ingCamPaso").value = paso.Numero_Paso;
    document.getElementById("ingCamReqMatSelect").value = paso.ID_Req_Material || "";
    document.getElementById("ingCamTiempo").value = paso.Tiempo_Estimado_Min;
    document.getElementById("ingCamCom").value = paso.Comentarios || "";
    document.getElementById("btnIngGuardarCam").textContent = "💾 Guardar Paso";
    document.getElementById("btnIngCancelarCam").style.display = "inline-block";
}

function cancelarEdicionCamIng() {
    document.getElementById("formIngCam").reset();
    document.getElementById("ingEditCamId").value = "";
    document.getElementById("ingCamTipoOp").value = "CNC";
    actualizarCamposCamIng();
    document.getElementById("btnIngGuardarCam").textContent = "+ Agregar Paso";
    document.getElementById("btnIngCancelarCam").style.display = "none";
}

async function eliminarCamIng(idPaso) {
    if (!confirm("¿Eliminar este paso de la ruta?")) return;
    await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "eliminar_paso_cam",
            idPaso: idPaso,
            preservarArchivosPdm: Boolean(ticketAuditoria && ticketAuditoria.Folio_Diseno),
            usuario: usuarioActual
        })
    });
    await cargarBandejaIngenieria(true);
    renderizarCamAuditoria();
}

function leerArchivoBase64Ing(file) {
    return new Promise((resolve) => {
        if (!file) return resolve(null);
        const reader = new FileReader();
        reader.onload = () => resolve({ nombre: file.name, tipo: file.type || "application/octet-stream", base64: reader.result.split(",")[1] });
        reader.readAsDataURL(file);
    });
}

document.getElementById("formIngCam").addEventListener("submit", async function (e) {
    e.preventDefault();
    const btn = document.getElementById("btnIngGuardarCam");
    btn.disabled = true;

    try {
        const editId = document.getElementById("ingEditCamId").value;
        const tipoOp = document.getElementById("ingCamTipoOp").value;
        const fileHtml = await leerArchivoBase64Ing(document.getElementById("ingCamFileHtml").files[0]);
        const fileNc = tipoOp === "CNC" ? await leerArchivoBase64Ing(document.getElementById("ingCamFileNc").files[0]) : null;

        await fetch(API_URL, {
            method: "POST",
            body: JSON.stringify({
                accion: editId ? "editar_paso_cam" : "agregar_paso_cam_archivo",
                idPaso: editId,
                folioOM: ticketAuditoria.Folio_OM,
                tipoOperacion: tipoOp,
                idReqMaterial: document.getElementById("ingCamReqMatSelect").value,
                pieza: document.getElementById("ingCamPieza").value.trim(),
                numPaso: document.getElementById("ingCamPaso").value,
                tiempoEst: document.getElementById("ingCamTiempo").value,
                comentarios: document.getElementById("ingCamCom").value.trim(),
                archivoHtml: fileHtml,
                archivoNc: fileNc,
                limpiarNc: (tipoOp !== "CNC"),
                usuario: usuarioActual
            })
        });

        cancelarEdicionCamIng();
        await cargarBandejaIngenieria(true);
        renderizarCamAuditoria();
    } finally {
        btn.disabled = false;
    }
});

async function actualizarPanelCarpetaPuente() {
    const panel = document.getElementById("panelCarpetaPuenteIng");
    const est = String(ticketAuditoria.Estado_CAD || ticketAuditoria.Estado || "").trim();
    const folioDis = String(ticketAuditoria.Folio_Diseno || "").trim();

    if (est === "En Edición Ingeniería") {
        panel.innerHTML = `
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
                <div>
                    <strong>✏️ Edición en Curso en CarpetaPuente ${folioDis ? `(${folioDis})` : ""}</strong><br>
                    <span style="font-size:12px; color:#92400e;">Guarda tus cambios en Inventor y presiona Check-In para sincronizar y desbloquear.</span>
                </div>
                <button type="button" class="btn btn-verde" onclick="hacerCheckinIngenieria()">🔓 Check-In (Sincronizar y Desbloquear)</button>
            </div>
        `;
    } else {
        let archivosHtml = "";
        if (folioDis) {
            try {
                const res = await fetch(`${API_URL}?silencioso=1`, {
                    method: "POST",
                    body: JSON.stringify({ accion: "listar_archivos_diseno", folioDiseno: folioDis })
                });
                const d = await res.json();
                const lista = d.archivos || [];
                if (lista.length > 0) {
                    archivosHtml = `<div style="margin-top:8px;"><strong>Archivos en ${folioDis} (Clic para vista previa):</strong><br>` +
                        lista.map(a => `<button type="button" class="btn" style="margin:3px 4px 0 0; padding:4px 9px; font-size:11px;" onclick="abrirVisorArchivo('${a.id}', '${a.nombre}')">👁️ [${a.subcarpeta}] ${a.nombre}</button>`).join("") +
                        `</div>`;
                }
            } catch (e) { }
        }

        panel.innerHTML = `
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
                <div>
                    <strong>📂 Revisión / Edición Local en Inventor ${folioDis ? `(Diseño PDM: ${folioDis})` : ""}</strong><br>
                    <span style="font-size:12px;">Bloquea y descarga los archivos directo a tu carpeta local <code>C:\\CarpetaPuente</code> desde el navegador.</span>
                </div>
                <button type="button" class="btn btn-naranja" onclick="hacerCheckoutIngenieria()">🔒 Check-Out (Abrir en CarpetaPuente)</button>
            </div>
            ${archivosHtml}
        `;
    }
}

async function hacerCheckoutIngenieria() {
    if (!window.showDirectoryPicker) {
        return alert("⚠️ Usa Google Chrome o Microsoft Edge para conectar con C:\\CarpetaPuente.");
    }
    const folioDis = String(ticketAuditoria.Folio_Diseno || "").trim();
    const carpetaDestinoNombre = folioDis || ticketAuditoria.Folio_OM;

    alert(`📂 Selecciona tu carpeta local:\n\nC:\\CarpetaPuente\n\nSe descargará "${carpetaDestinoNombre}" para revisión/edición.`);
    let dirPuente;
    try { dirPuente = await window.showDirectoryPicker({ mode: "readwrite" }); } catch (e) { return; }

    const res = await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "checkout_ingenieria",
            idTicket: ticketAuditoria.ID_Ticket,
            folioOM: ticketAuditoria.Folio_OM,
            folioDiseno: folioDis,
            usuario: usuarioActual
        })
    });
    const data = await res.json();
    if (!data.exito) return alert("❌ " + data.error);

    if (data.vinculadoPdm) {
        const dirFolio = await dirPuente.getDirectoryHandle(folioDis, { create: true });
        const subsHandles = {};
        for (const s of ["CAD_CAM", "POSTPROCESADOS", "PLANOS", "OTROS"]) {
            subsHandles[s] = await dirFolio.getDirectoryHandle(s, { create: true });
        }

        const resList = await fetch(API_URL, {
            method: "POST",
            body: JSON.stringify({ accion: "listar_archivos_diseno", folioDiseno: folioDis })
        });
        const dataList = await resList.json();
        for (const arc of (dataList.archivos || [])) {
            const rF = await fetch(API_URL, { method: "POST", body: JSON.stringify({ accion: "descargar_archivo_drive", fileId: arc.id }) });
            const dF = await rF.json();
            if (dF.exito) {
                const byteChars = atob(dF.base64);
                const byteArray = new Uint8Array(byteChars.length);
                for (let b = 0; b < byteChars.length; b++) byteArray[b] = byteChars.charCodeAt(b);
                const fh = await subsHandles[arc.subcarpeta].getFileHandle(dF.nombre, { create: true });
                const w = await fh.createWritable();
                await w.write(byteArray);
                await w.close();
            }
        }
    } else {
        const dirOm = await dirPuente.getDirectoryHandle(ticketAuditoria.Folio_OM, { create: true });
        for (const arc of (data.archivos || [])) {
            const byteChars = atob(arc.base64);
            const byteArray = new Uint8Array(byteChars.length);
            for (let b = 0; b < byteChars.length; b++) byteArray[b] = byteChars.charCodeAt(b);
            const fh = await dirOm.getFileHandle(arc.nombre, { create: true });
            const w = await fh.createWritable();
            await w.write(byteArray);
            await w.close();
        }
    }

    alert(`📂 Archivos bloqueados y descargados en C:\\CarpetaPuente\\${carpetaDestinoNombre}.`);
    await abrirAuditoria(ticketAuditoria.ID_Ticket, modoControlOrdenActiva);
}

async function hacerCheckinIngenieria() {
    if (!window.showDirectoryPicker) return alert("⚠️ Usa Chrome o Edge.");
    const folioDis = String(ticketAuditoria.Folio_Diseno || "").trim();
    const carpetaDestinoNombre = folioDis || ticketAuditoria.Folio_OM;

    alert(`📂 Selecciona tu carpeta local:\n\nC:\\CarpetaPuente\n\nSe sincronizarán los cambios de "${carpetaDestinoNombre}".`);
    let dirPuente;
    try { dirPuente = await window.showDirectoryPicker({ mode: "readwrite" }); } catch (e) { return; }

    if (folioDis) {
        const dirFolio = await dirPuente.getDirectoryHandle(folioDis, { create: false });
        for (const sub of ["CAD_CAM", "POSTPROCESADOS", "PLANOS", "OTROS"]) {
            await fetch(API_URL, {
                method: "POST",
                body: JSON.stringify({ accion: "preparar_sobrescritura_diseno", folioDiseno: folioDis, subcarpeta: sub })
            });
            let subHandle;
            try { subHandle = await dirFolio.getDirectoryHandle(sub, { create: false }); } catch (e) { continue; }
            for await (const entry of subHandle.values()) {
                if (entry.kind === "file") {
                    const file = await entry.getFile();
                    if (file.name.startsWith("~$") || file.name.endsWith(".lck")) continue;
                    const base64 = await new Promise((res, rej) => {
                        const r = new FileReader();
                        r.onload = () => res(r.result.split(",")[1]);
                        r.onerror = rej;
                        r.readAsDataURL(file);
                    });
                    await fetch(API_URL, {
                        method: "POST",
                        body: JSON.stringify({
                            accion: "subir_archivo_diseno_pdm",
                            folioDiseno: folioDis,
                            subcarpeta: sub,
                            archivo: { nombre: file.name, tipo: file.type || "application/octet-stream", base64 }
                        })
                    });
                }
            }
        }
        try { await dirPuente.removeEntry(folioDis, { recursive: true }); } catch (e) { }
    } else {
        const dirOm = await dirPuente.getDirectoryHandle(ticketAuditoria.Folio_OM, { create: false });
        for await (const entry of dirOm.values()) {
            if (entry.kind === "file") {
                const file = await entry.getFile();
                const base64 = await new Promise((res, rej) => {
                    const r = new FileReader();
                    r.onload = () => res(r.result.split(",")[1]);
                    r.onerror = rej;
                    r.readAsDataURL(file);
                });
                await fetch(API_URL, {
                    method: "POST",
                    body: JSON.stringify({
                        accion: "subir_archivo_diseno_individual",
                        folioOM: ticketAuditoria.Folio_OM,
                        archivo: { nombre: file.name, tipo: file.type || "application/octet-stream", base64 }
                    })
                });
            }
        }
        try { await dirPuente.removeEntry(ticketAuditoria.Folio_OM, { recursive: true }); } catch (e) { }
    }

    await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "checkin_ingenieria_completado",
            idTicket: ticketAuditoria.ID_Ticket,
            folioOM: ticketAuditoria.Folio_OM,
            folioDiseno: folioDis,
            usuario: usuarioActual
        })
    });

    alert(`✅ Check-In completado. Archivos sincronizados y diseño desbloqueado.`);
    await abrirAuditoria(ticketAuditoria.ID_Ticket, modoControlOrdenActiva);
}

async function aprobarPaquete() {
    const est = String(ticketAuditoria.Estado_CAD || ticketAuditoria.Estado || "").trim();
    if (est === "En Edición Ingeniería") return alert("⚠️ Primero haz Check-In para sincronizar y desbloquear.");
    if (!confirm("¿Aprobar este paquete técnico y liberarlo a Planeación?")) return;

    await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "aprobar_ingenieria",
            idTicket: ticketAuditoria.ID_Ticket,
            folioOM: ticketAuditoria.Folio_OM,
            usuario: usuarioActual
        })
    });
    alert("✅ Paquete aprobado y liberado a Planeación.");
    document.getElementById("modalAuditoria").style.display = "none";
    await cargarBandejaIngenieria(true);
}

async function rechazarPaquete() {
    const est = String(ticketAuditoria.Estado_CAD || ticketAuditoria.Estado || "").trim();
    if (est === "En Edición Ingeniería") return alert("⚠️ Primero haz Check-In para devolver los archivos.");
    const obs = document.getElementById("obsRechazo").value.trim();
    if (!obs) return alert("⚠️ Escribe las observaciones del rechazo.");

    await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "rechazar_ingenieria",
            idTicket: ticketAuditoria.ID_Ticket,
            folioOM: ticketAuditoria.Folio_OM,
            observaciones: obs,
            usuario: usuarioActual
        })
    });
    alert("❌ Paquete devuelto a CAD/CAM.");
    document.getElementById("modalAuditoria").style.display = "none";
    await cargarBandejaIngenieria(true);
}

cargarBandejaIngenieria(true);