const usuarioActual = JSON.parse(sessionStorage.getItem("sesionTaller")).nombre;
const URL_PUENTE_LOCAL = "https://localhost:7252";
let puenteDisponible = false;

let dataTallerCache = null;
let ticketAuditoria = null;
let reqEditandoDuda = null;

async function verificarPuenteLocal() {
    try {
        const res = await fetch(`${URL_PUENTE_LOCAL}/ping`, { headers: { "X-Silencioso": "1" } });
        const data = await res.json();
        if (data.status === "ok") puenteDisponible = true;
    } catch (e) {
        puenteDisponible = false;
    }
}

async function cargarBandejaIngenieria(forzar = false) {
    try {
        dataTallerCache = await cargarTodoTaller(forzar);
        mostrarBannerEcoGlobal(dataTallerCache.ordenes, "Ingenieria", usuarioActual, () => cargarBandejaIngenieria(false));

        renderizarRescatesScrapIng();
        renderizarDudasCompras();
        renderizarTicketsRevision();
        renderizarReqsActivasIng();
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
    await cargarBandejaIngenieria(false);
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
                <td style="font-size:12px; color:#991b1b;">${r.Comentarios || ""}</td>
                <td><button class="btn btn-verde" onclick='abrirModalResolverDuda(${JSON.stringify(r)})'>✏️ Editar y Responder</button></td>
            </tr>
        `;
    });
}

function abrirModalResolverDuda(req) {
    reqEditandoDuda = req;
    document.getElementById("modalResolverDuda").style.display = "flex";
    document.getElementById("tituloModalDuda").textContent = `✏️ Corregir Requisición ${req.ID_Req} (${req.Folio_OM})`;
    document.getElementById("historialDudaBox").textContent = req.Comentarios || "Sin historial";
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
    document.getElementById("modalResolverDuda").style.display = "none";
    btn.disabled = false;
    await cargarBandejaIngenieria(false);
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
                <td>${t.Descripcion_Pieza}</td>
                <td>${String(t.Fecha_Compromiso).split("T")[0]}</td>
                <td><span class="badge ${enEdicion ? 'bg-edit' : 'bg-rev'}">${est}</span></td>
                <td><button class="btn" onclick="abrirAuditoria('${t.ID_Ticket}')">🔍 Auditar Paquete</button></td>
            </tr>
        `;
    });
}

function renderizarReqsActivasIng() {
    const tbody = document.getElementById("tablaReqsActivasIng");
    const estadosBloqueables = ["Autorizado Compras", "En Cotización / Compra", "Ordenado a Proveedor", "Modificación Autorizada por Compras", "Rechazado por Compras (Mantener Original)"];
    const lista = dataTallerCache.requisiciones.filter(r => estadosBloqueables.includes(r.Estado_Material));

    if (lista.length === 0) {
        tbody.innerHTML = "<tr><td colspan='7'>Sin requisiciones activas en proceso de compra.</td></tr>";
        return;
    }

    tbody.innerHTML = "";
    lista.reverse().forEach(r => {
        const yaAutorizada = r.Estado_Material === "Modificación Autorizada por Compras";
        tbody.innerHTML += `
            <tr>
                <td><strong>${r.ID_Req}</strong></td>
                <td>${r.Folio_OM}</td>
                <td>${r.Material}</td>
                <td>${r.Medidas_Bruto}</td>
                <td>${r.Cantidad}</td>
                <td><span class="badge bg-rev">${r.Estado_Material}</span></td>
                <td>
                    ${yaAutorizada
                ? `<button class="btn btn-verde" onclick='abrirModalResolverDuda(${JSON.stringify(r)})'>✏️ Editar Requisición</button>`
                : `<button class="btn btn-rojo" onclick="solicitarDetencionCompras('${r.ID_Req}')">🛑 Solicitar Detención / Cambio</button>`}
                </td>
            </tr>
        `;
    });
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
    await cargarBandejaIngenieria(false);
}

async function abrirAuditoria(idTicket) {
    ticketAuditoria = dataTallerCache.tickets_cad.find(t => String(t.ID_Ticket).trim() === String(idTicket).trim());
    if (!ticketAuditoria) return;

    document.getElementById("modalAuditoria").style.display = "flex";
    const folioDis = String(ticketAuditoria.Folio_Diseno || "").trim();
    const atiendeCad = ticketAuditoria.Usuario_Atiende_CAD || "No registrado";
    document.getElementById("tituloAuditoria").textContent = `Auditoría: ${ticketAuditoria.ID_Ticket} (${ticketAuditoria.Folio_OM}) — Atendió CAD: ${atiendeCad}`;
    document.getElementById("obsRechazo").value = "";

    const reqs = dataTallerCache.requisiciones.filter(r => r.Folio_OM === ticketAuditoria.Folio_OM);
    document.getElementById("tbodyAudReq").innerHTML = reqs.length
        ? reqs.map(r => `<tr><td>${r.ID_Req}</td><td>${r.Material}</td><td>${r.Medidas_Bruto}</td><td>${r.Cantidad}</td><td>${r.Comentarios || "-"}</td></tr>`).join("")
        : "<tr><td colspan='5'>Sin requisiciones</td></tr>";

    const pasos = dataTallerCache.operaciones_cam.filter(p => p.Folio_OM === ticketAuditoria.Folio_OM);
    document.getElementById("tbodyAudCam").innerHTML = pasos.length
        ? pasos.map(p => {
            const tipoOp = p.Tipo_Operacion || "CNC";
            const reqMat = reqs.find(x => String(x.ID_Req).trim() === String(p.ID_Req_Material || "").trim());
            const matTxt = reqMat ? `📦 ${reqMat.ID_Req} (${reqMat.Material})` : "Paso anterior";
            return `<tr>
                <td><strong>${tipoOp}</strong></td>
                <td>${p.Pieza}</td>
                <td>Paso ${p.Numero_Paso}</td>
                <td>${matTxt}</td>
                <td>${p.Archivo_Hoja_Taller ? `<button type="button" class="btn" style="padding:4px 8px; font-size:11px;" onclick="abrirVisorArchivo('${p.Archivo_Hoja_Taller}', 'Hoja_Paso_${p.Numero_Paso}')">👁️ Ver</button>` : '-'}</td>
                <td>${(tipoOp === 'CNC' && p.Archivo_Programa_NC) ? `<button type="button" class="btn btn-verde" style="padding:4px 8px; font-size:11px;" onclick="abrirVisorArchivo('${p.Archivo_Programa_NC}', 'Programa_Paso_${p.Numero_Paso}.nc')">👁️ Ver NC</button>` : (tipoOp === 'CNC' ? '-' : 'N/A')}</td>
                <td>${p.Tiempo_Estimado_Min} min</td>
                <td>${p.Comentarios || "-"}</td>
            </tr>`;
        }).join("")
        : "<tr><td colspan='8'>Sin operaciones registradas</td></tr>";

    await actualizarPanelCarpetaPuente();
}

function cerrarModalAuditoria() {
    document.getElementById("modalAuditoria").style.display = "none";
}

async function actualizarPanelCarpetaPuente() {
    const panel = document.getElementById("panelCarpetaPuenteIng");
    const est = String(ticketAuditoria.Estado_CAD || ticketAuditoria.Estado || "").trim();
    const folioDis = String(ticketAuditoria.Folio_Diseno || "").trim();

    if (!puenteDisponible) {
        panel.innerHTML = `<strong>⚠️ CarpetaPuente no activa en esta PC.</strong>`;
        return;
    }

    if (est === "En Revisión Ingeniería") {
        let archivosHtml = "";
        if (folioDis) {
            const res = await fetch(API_URL, { method: "POST", body: JSON.stringify({ accion: "listar_archivos_diseno", folioDiseno: folioDis }) });
            const d = await res.json();
            const lista = d.archivos || [];
            if (lista.length > 0) {
                archivosHtml = `<div style="margin-top:8px;"><strong>Archivos en ${folioDis} (Clic para vista previa):</strong><br>` +
                    lista.map(a => `<button type="button" class="btn" style="margin:3px 4px 0 0; padding:4px 9px; font-size:11px;" onclick="abrirVisorArchivo('${a.id}', '${a.nombre}')">👁️ [${a.subcarpeta}] ${a.nombre}</button>`).join("") +
                    `</div>`;
            }
        }

        panel.innerHTML = `
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
                <div>
                    <strong>📂 Revisión / Edición Local en Inventor ${folioDis ? `(Diseño PDM: ${folioDis})` : ""}</strong><br>
                    <span style="font-size:12px;">Bloquea y descarga los archivos a <code>C:\\CarpetaPuente</code> para revisarlos o modificarlos.</span>
                </div>
                <button type="button" class="btn btn-naranja" onclick="hacerCheckoutIngenieria()">🔒 Check-Out (Abrir en CarpetaPuente)</button>
            </div>
            ${archivosHtml}
        `;
    } else if (est === "En Edición Ingeniería") {
        panel.innerHTML = `
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
                <div>
                    <strong>✏️ Edición en Curso en CarpetaPuente ${folioDis ? `(${folioDis})` : ""}</strong><br>
                    <span style="font-size:12px; color:#92400e;">Guarda tus cambios en Inventor y presiona Check-In para sincronizar y desbloquear.</span>
                </div>
                <button type="button" class="btn btn-verde" onclick="hacerCheckinIngenieria()">🔓 Check-In (Sincronizar y Desbloquear)</button>
            </div>
        `;
    }
}

async function hacerCheckoutIngenieria() {
    const folioDis = String(ticketAuditoria.Folio_Diseno || "").trim();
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
        const resList = await fetch(API_URL, {
            method: "POST",
            body: JSON.stringify({ accion: "listar_archivos_diseno", folioDiseno: folioDis })
        });
        const dataList = await resList.json();
        const archivosDesc = [];
        for (const arc of (dataList.archivos || [])) {
            const rF = await fetch(API_URL, { method: "POST", body: JSON.stringify({ accion: "descargar_archivo_drive", fileId: arc.id }) });
            const dF = await rF.json();
            if (dF.exito) archivosDesc.push({ nombre: dF.nombre, subcarpeta: arc.subcarpeta, base64: dF.base64 });
        }
        await fetch(`${URL_PUENTE_LOCAL}/pdm/checkout`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ folioDiseno: folioDis, archivos: archivosDesc })
        });
    } else {
        await fetch(`${URL_PUENTE_LOCAL}/checkout`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ folioOM: ticketAuditoria.Folio_OM, archivos: data.archivos })
        });
    }

    alert(`📂 Diseño bloqueado y abierto en CarpetaPuente.`);
    await cargarBandejaIngenieria(false);
    await abrirAuditoria(ticketAuditoria.ID_Ticket);
}

async function hacerCheckinIngenieria() {
    const folioDis = String(ticketAuditoria.Folio_Diseno || "").trim();
    if (folioDis) {
        const resPuente = await fetch(`${URL_PUENTE_LOCAL}/pdm/checkin`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ folioDiseno: folioDis })
        });
        const dataPuente = await resPuente.json();
        if (!dataPuente.exito) return alert("⚠️ Error en CarpetaPuente: " + dataPuente.error);

        const archivosLocales = dataPuente.archivos || [];
        for (const sub of ["CAD_CAM", "POSTPROCESADOS", "PLANOS", "OTROS"]) {
            await fetch(API_URL, {
                method: "POST",
                body: JSON.stringify({ accion: "preparar_sobrescritura_diseno", folioDiseno: folioDis, subcarpeta: sub })
            });
        }
        for (const arc of archivosLocales) {
            await fetch(API_URL, {
                method: "POST",
                body: JSON.stringify({
                    accion: "subir_archivo_diseno_pdm",
                    folioDiseno: folioDis,
                    subcarpeta: arc.subcarpeta,
                    archivo: { nombre: arc.nombre, tipo: "application/octet-stream", base64: arc.base64 }
                })
            });
        }
    } else {
        const resPuente = await fetch(`${URL_PUENTE_LOCAL}/checkin`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ folioOM: ticketAuditoria.Folio_OM })
        });
        const dataPuente = await resPuente.json();
        if (!dataPuente.exito) return alert("⚠️ Error en CarpetaPuente: " + dataPuente.error);

        const archivosLocales = dataPuente.archivos || [];
        for (const arc of archivosLocales) {
            await fetch(API_URL, {
                method: "POST",
                body: JSON.stringify({
                    accion: "subir_archivo_diseno_individual",
                    folioOM: ticketAuditoria.Folio_OM,
                    archivo: { nombre: arc.nombre, tipo: "application/octet-stream", base64: arc.base64 }
                })
            });
        }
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
    await cargarBandejaIngenieria(false);
    await abrirAuditoria(ticketAuditoria.ID_Ticket);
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
    await cargarBandejaIngenieria(false);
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
    await cargarBandejaIngenieria(false);
}

verificarPuenteLocal();
cargarBandejaIngenieria(true);