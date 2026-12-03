const usuarioActual = JSON.parse(sessionStorage.getItem("sesionTaller")).nombre;
let ticketRevActivo = null;
let dirHandleTemporal = null;
let reqEnResolucion = null;

function obtenerEstadoTicket(t) {
    return String(t.Estado_CAD || t.Estado || "").trim();
}
function obtenerDescripcionTicket(t) {
    return t.Descripcion || t.Descripcion_Trabajo || "";
}
function obtenerFechaEntregaTicket(t) {
    const f = t.Fecha_Entrega_Solicitada || t.Fecha_Entrega_Cliente || t.Fecha_Entrega || "";
    return String(f).split("T")[0];
}
function obtenerLinkDriveTicket(t) {
    return t.Link_Carpeta_Drive || t.Link_Carpeta_Di || "#";
}

function base64AArrayBuffer(base64) {
    const binaryString = atob(base64);
    const len = binaryString.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
        bytes[i] = binaryString.charCodeAt(i);
    }
    return bytes.buffer;
}

function archivoABase64(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
            const base64 = reader.result.split(",")[1];
            resolve({ nombre: file.name, tipo: file.type || "application/octet-stream", base64: base64 });
        };
        reader.onerror = reject;
        reader.readAsDataURL(file);
    });
}

async function inicializarIngenieria() {
    const tbodyIng = document.getElementById("tablaTicketsIng");
    const tbodyCtrl = document.getElementById("tablaControlReq");
    try {
        const todo = await cargarTodoTaller();
        mostrarBannerEcoGlobal(todo.ordenes, "Ingenieria", usuarioActual, inicializarIngenieria);

        renderizarTicketsIngenieria(todo.tickets_cad);
        renderizarControlRequisiciones(todo.requisiciones);
    } catch (e) {
        tbodyIng.innerHTML = "<tr><td colspan='6'>⚠️ Error cargando datos: " + e.message + "</td></tr>";
        tbodyCtrl.innerHTML = "<tr><td colspan='8'>⚠️ Error cargando datos: " + e.message + "</td></tr>";
    }
}

// ==========================================
// 1. PAQUETES PENDIENTES DE REVISIÓN
// ==========================================
function renderizarTicketsIngenieria(tickets) {
    const tbody = document.getElementById("tablaTicketsIng");
    const enRevision = (tickets || []).filter(t => {
        const est = obtenerEstadoTicket(t);
        return est === "En Revisión Ingeniería" || est === "En Edición Ingeniería";
    });

    if (enRevision.length === 0) {
        tbody.innerHTML = "<tr><td colspan='6'>✅ No hay paquetes pendientes de revisión técnica.</td></tr>";
        return;
    }

    tbody.innerHTML = "";
    enRevision.forEach(t => {
        const est = obtenerEstadoTicket(t);
        const enEdicion = est === "En Edición Ingeniería";
        const tr = document.createElement("tr");
        tr.innerHTML = `
            <td><strong>${t.ID_Ticket}</strong></td>
            <td>${t.Folio_OM}</td>
            <td>${obtenerDescripcionTicket(t)}</td>
            <td>${obtenerFechaEntregaTicket(t)}</td>
            <td><span class="badge ${enEdicion ? 'bg-edit' : 'bg-rev'}">${est}</span></td>
            <td><button class="btn" onclick='abrirRevision(${JSON.stringify(t)})'>Revisar Paquete</button></td>
        `;
        tbody.appendChild(tr);
    });
}

async function abrirRevision(ticket) {
    ticketRevActivo = ticket;
    document.getElementById("panelRevision").style.display = "block";
    document.getElementById("tituloRevActivo").textContent = `Revisando ${ticket.ID_Ticket} (${ticket.Folio_OM}) — ${obtenerDescripcionTicket(ticket)}`;
    document.getElementById("linkCarpetaDrive").href = obtenerLinkDriveTicket(ticket);
    document.getElementById("txtObservacionesIng").value = "";

    const enEdicion = obtenerEstadoTicket(ticket) === "En Edición Ingeniería";
    document.getElementById("btnCheckOut").style.display = enEdicion ? "none" : "inline-block";
    document.getElementById("archivosCheckIn").style.display = enEdicion ? "inline-block" : "none";
    document.getElementById("btnCheckIn").style.display = enEdicion ? "inline-block" : "none";
    document.getElementById("msgCheckOut").textContent = enEdicion
        ? "⚠️ Este paquete está en Check-Out. Sube los archivos corregidos desde tu carpeta temporal para liberarlo."
        : "";

    cancelarEdicionRevReq();
    await cargarDetallesRevision();
}

async function hacerCheckOut() {
    if (!window.showDirectoryPicker) {
        return alert("⚠️ Tu navegador no soporta carpetas locales directas. Usa Google Chrome o Microsoft Edge.");
    }
    try {
        alert("Selecciona o crea una carpeta vacía en tu PC/Escritorio donde se descargarán los archivos de Inventor para editar.");
        dirHandleTemporal = await window.showDirectoryPicker({ mode: "readwrite" });

        const btn = document.getElementById("btnCheckOut");
        btn.disabled = true;
        btn.textContent = "⏳ Extrayendo archivos de Drive...";

        const res = await fetch(API_URL, {
            method: "POST",
            body: JSON.stringify({
                accion: "checkout_ingenieria",
                idTicket: ticketRevActivo.ID_Ticket,
                folioOM: ticketRevActivo.Folio_OM
            })
        });
        const data = await res.json();
        if (!data.exito) throw new Error(data.error);

        for (const arch of data.archivos) {
            const fileHandle = await dirHandleTemporal.getFileHandle(arch.nombre, { create: true });
            const writable = await fileHandle.createWritable();
            await writable.write(base64AArrayBuffer(arch.base64));
            await writable.close();
        }

        alert(`✅ Check-Out completado. Se guardaron ${data.archivos.length} archivos en tu carpeta seleccionada y quedaron bloqueados en Drive.`);
        document.getElementById("btnCheckOut").style.display = "none";
        document.getElementById("archivosCheckIn").style.display = "inline-block";
        document.getElementById("btnCheckIn").style.display = "inline-block";
        document.getElementById("msgCheckOut").textContent = "🔒 Archivos en edición local. Selecciona los archivos corregidos arriba y presiona Check-In al terminar.";
        inicializarIngenieria();
    } catch (e) {
        if (e.name !== "AbortError") alert("⚠️ Error en Check-Out: " + e.message);
    } finally {
        document.getElementById("btnCheckOut").disabled = false;
        document.getElementById("btnCheckOut").textContent = "📥 Check-Out: Extraer Archivos a Carpeta Temporal";
    }
}

async function hacerCheckIn() {
    const input = document.getElementById("archivosCheckIn");
    const archivos = input.files;
    if (archivos.length === 0) return alert("⚠️ Selecciona los archivos corregidos de tu carpeta temporal antes de hacer Check-In.");

    const btn = document.getElementById("btnCheckIn");
    const msg = document.getElementById("msgCheckOut");
    btn.disabled = true;

    try {
        for (let i = 0; i < archivos.length; i++) {
            msg.textContent = `⏳ Subiendo archivo corregido ${i + 1} de ${archivos.length}: ${archivos[i].name}...`;
            const fileObj = await archivoABase64(archivos[i]);
            const res = await fetch(API_URL, {
                method: "POST",
                body: JSON.stringify({
                    accion: "subir_archivo_diseno_individual",
                    folioOM: ticketRevActivo.Folio_OM,
                    archivo: fileObj
                })
            });
            const data = await res.json();
            if (!data.exito) throw new Error(data.error);
        }

        await fetch(API_URL, {
            method: "POST",
            body: JSON.stringify({
                accion: "checkin_ingenieria_completado",
                idTicket: ticketRevActivo.ID_Ticket,
                folioOM: ticketRevActivo.Folio_OM
            })
        });

        if (dirHandleTemporal) {
            try {
                for await (const entry of dirHandleTemporal.values()) {
                    if (entry.kind === "file") await dirHandleTemporal.removeEntry(entry.name);
                }
            } catch (errClean) { }
        }

        alert("✅ Check-In completado. Archivos actualizados en Drive y carpeta temporal limpiada.");
        input.value = "";
        input.style.display = "none";
        btn.style.display = "none";
        document.getElementById("btnCheckOut").style.display = "inline-block";
        msg.textContent = "";
        inicializarIngenieria();
    } catch (e) {
        alert("⚠️ Error en Check-In: " + e.message);
    } finally {
        btn.disabled = false;
    }
}

async function cargarDetallesRevision() {
    const todo = await cargarTodoTaller();
    const pasos = (todo.operaciones_cam || []).filter(p => p.Folio_OM === ticketRevActivo.Folio_OM);
    const reqs = (todo.requisiciones || []).filter(r => r.Folio_OM === ticketRevActivo.Folio_OM);

    const tbodyCam = document.getElementById("revTablaCam");
    tbodyCam.innerHTML = pasos.length ? "" : "<tr><td colspan='6'>Sin pasos CAM registrados.</td></tr>";
    pasos.forEach(p => {
        tbodyCam.innerHTML += `<tr>
            <td>${p.Pieza}</td>
            <td>Paso ${p.Numero_Paso}</td>
            <td><a href="${p.Archivo_Hoja_Taller}" target="_blank">📄 Ver Hoja</a></td>
            <td><a href="${p.Archivo_Programa_NC}" target="_blank">⚙️ Ver NC</a></td>
            <td>${p.Tiempo_Estimado_Min} min</td>
            <td>${p.Comentarios || ""}</td>
        </tr>`;
    });

    const tbodyReq = document.getElementById("revTablaReq");
    tbodyReq.innerHTML = reqs.length ? "" : "<tr><td colspan='6'>Sin requisiciones de material.</td></tr>";
    reqs.forEach(r => {
        tbodyReq.innerHTML += `<tr>
            <td>${r.ID_Req}</td>
            <td>${r.Material}</td>
            <td>${r.Medidas_Bruto}</td>
            <td>${r.Cantidad}</td>
            <td>${r.Comentarios || ""}</td>
            <td style="white-space:nowrap;">
                <button class="btn btn-naranja" onclick='prepararEdicionRevReq(${JSON.stringify(r)})'>✏️</button>
                <button class="btn btn-rojo" onclick="eliminarRevReq('${r.ID_Req}')">🗑️</button>
            </td>
        </tr>`;
    });
}

function prepararEdicionRevReq(r) {
    document.getElementById("revEditReqId").value = r.ID_Req;
    document.getElementById("revReqMaterial").value = r.Material;
    document.getElementById("revReqMedidas").value = r.Medidas_Bruto;
    document.getElementById("revReqCantidad").value = r.Cantidad;
    document.getElementById("revReqComentarios").value = r.Comentarios || "";
    document.getElementById("btnGuardarRevReq").textContent = "💾 Actualizar";
    document.getElementById("btnGuardarRevReq").className = "btn btn-naranja";
    document.getElementById("btnCancelarRevReq").style.display = "inline-block";
}

function cancelarEdicionRevReq() {
    document.getElementById("formRevReq").reset();
    document.getElementById("revEditReqId").value = "";
    document.getElementById("btnGuardarRevReq").textContent = "➕ Agregar Material";
    document.getElementById("btnGuardarRevReq").className = "btn";
    document.getElementById("btnCancelarRevReq").style.display = "none";
}

document.getElementById("formRevReq").addEventListener("submit", async function (e) {
    e.preventDefault();
    const idEditar = document.getElementById("revEditReqId").value;
    await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: idEditar ? "editar_requisicion" : "agregar_requisicion",
            idReq: idEditar,
            folioOM: ticketRevActivo.Folio_OM,
            material: document.getElementById("revReqMaterial").value.trim(),
            medidas: document.getElementById("revReqMedidas").value.trim(),
            cantidad: document.getElementById("revReqCantidad").value,
            comentarios: document.getElementById("revReqComentarios").value.trim()
        })
    });
    cancelarEdicionRevReq();
    await cargarDetallesRevision();
});

async function eliminarRevReq(idReq) {
    if (!confirm("¿Eliminar esta requisición?")) return;
    await fetch(API_URL, { method: "POST", body: JSON.stringify({ accion: "eliminar_requisicion", idReq }) });
    await cargarDetallesRevision();
}

async function aprobarPaquete() {
    if (!confirm(`¿Confirmas aprobar técnicamente el paquete ${ticketRevActivo.Folio_OM} y liberarlo a Planeación?`)) return;
    const btn = document.getElementById("btnAprobarIng");
    btn.disabled = true;
    btn.textContent = "Liberando...";

    await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "aprobar_ingenieria",
            idTicket: ticketRevActivo.ID_Ticket,
            folioOM: ticketRevActivo.Folio_OM
        })
    });
    alert(`✅ Paquete ${ticketRevActivo.Folio_OM} aprobado y enviado a Planeación.`);
    document.getElementById("panelRevision").style.display = "none";
    btn.disabled = false;
    btn.textContent = "✅ Aprobar Paquete y Liberar a Planeación";
    await inicializarIngenieria();
}

async function rechazarPaquete() {
    const obs = document.getElementById("txtObservacionesIng").value.trim();
    if (!obs) return alert("⚠️ Escribe el motivo del rechazo en el cuadro de Observaciones antes de devolverlo a CAD.");

    const btn = document.getElementById("btnRechazarIng");
    btn.disabled = true;
    btn.textContent = "Devolviendo a CAD...";

    await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "rechazar_ingenieria",
            idTicket: ticketRevActivo.ID_Ticket,
            folioOM: ticketRevActivo.Folio_OM,
            observaciones: obs
        })
    });
    alert(`↩️ Paquete ${ticketRevActivo.Folio_OM} devuelto a CAD con tus observaciones.`);
    document.getElementById("panelRevision").style.display = "none";
    btn.disabled = false;
    btn.textContent = "❌ Rechazar y Devolver a CAD";
    await inicializarIngenieria();
}

// ==========================================
// 2. CONTROL DE REQUISICIONES LIBERADAS (DUDAS & STOP-ORDER)
// ==========================================
function renderizarControlRequisiciones(reqs) {
    const tbody = document.getElementById("tablaControlReq");
    const liberadas = (reqs || []).filter(r => r.Estado_Material !== "Pendiente Aprobación Ing");

    if (liberadas.length === 0) {
        tbody.innerHTML = "<tr><td colspan='8'>No hay requisiciones liberadas aún.</td></tr>";
        return;
    }

    tbody.innerHTML = "";
    liberadas.reverse().forEach(r => {
        const esDudaCompras = r.Estado_Material === "Devuelto a Ing (Duda Compras)";
        const esModAutorizada = r.Estado_Material === "Modificación Autorizada por Compras";
        const yaDetenida = r.Estado_Material === "DETENIDA - Solicitud Cambio Ing";
        const yaEnRack = r.Estado_Material === "En Rack Producción";

        let claseBadge = "bg-rev";
        if (esDudaCompras || esModAutorizada) claseBadge = "bg-edit";
        if (yaDetenida) claseBadge = "bg-stop";
        if (yaEnRack) claseBadge = "bg-ok";

        let botonAccion = `<span style="color:#64748b; font-size:12px;">🔒 Bloqueada</span>`;
        if (esDudaCompras || esModAutorizada) {
            botonAccion = `<button class="btn btn-naranja" onclick='abrirResolverReq(${JSON.stringify(r)})'>✏️ Responder / Ajustar</button>`;
        } else if (!yaDetenida && !yaEnRack) {
            botonAccion = `<button class="btn btn-rojo" onclick="solicitarDetencionCambio('${r.ID_Req}')">🛑 Solicitar Modificación</button>`;
        } else if (yaDetenida) {
            botonAccion = `<span style="color:#991b1b; font-weight:bold; font-size:12px;">⏳ Esperando autorización Compras</span>`;
        }

        tbody.innerHTML += `
            <tr>
                <td><strong>${r.ID_Req}</strong></td>
                <td>${r.Folio_OM}</td>
                <td><strong>${r.Material}</strong></td>
                <td>${r.Medidas_Bruto}</td>
                <td>${r.Cantidad}</td>
                <td><span class="badge ${claseBadge}">${r.Estado_Material}</span></td>
                <td style="font-size:12px;">${r.Comentarios || "-"}</td>
                <td style="white-space:nowrap;">${botonAccion}</td>
            </tr>
        `;
    });
}

async function solicitarDetencionCambio(idReq) {
    const motivo = prompt(`🛑 SOLICITUD DE DETENCIÓN (STOP-ORDER) para ${idReq}\n\nDescribe qué modificación o cancelación necesitas hacer antes de que Compras lo pida:`);
    if (!motivo || motivo.trim() === "") return;

    const res = await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "solicitar_cambio_requisicion_ing",
            idReq: idReq,
            motivo: motivo.trim()
        })
    });
    const data = await res.json();
    if (data.exito) {
        alert(`🛑 Solicitud enviada. La requisición ${idReq} quedó CONGELADA en Compras hasta que autoricen el cambio.`);
        await inicializarIngenieria();
    }
}

function abrirResolverReq(req) {
    reqEnResolucion = req;
    document.getElementById("panelResolverReq").style.display = "block";
    document.getElementById("tituloResolverReq").textContent = `Ajustar y Devolver a Compras: ${req.ID_Req} (${req.Folio_OM})`;
    document.getElementById("historialResolverReq").innerHTML = `<strong>Bitácora:</strong> ${req.Comentarios || "Sin comentarios"}`;
    document.getElementById("resMaterial").value = req.Material;
    document.getElementById("resMedidas").value = req.Medidas_Bruto;
    document.getElementById("resCantidad").value = req.Cantidad;
    document.getElementById("resRespuesta").value = "";
}

document.getElementById("formResolverReq").addEventListener("submit", async function (e) {
    e.preventDefault();
    if (!reqEnResolucion) return;

    const btn = document.getElementById("btnEnviarResReq");
    btn.disabled = true;
    btn.textContent = "Guardando...";

    await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "editar_requisicion",
            idReq: reqEnResolucion.ID_Req,
            material: document.getElementById("resMaterial").value.trim(),
            medidas: document.getElementById("resMedidas").value.trim(),
            cantidad: document.getElementById("resCantidad").value,
            comentarios: reqEnResolucion.Comentarios || ""
        })
    });

    const res = await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "reenviar_requisicion_a_compras",
            idReq: reqEnResolucion.ID_Req,
            respuesta: document.getElementById("resRespuesta").value.trim()
        })
    });
    const data = await res.json();
    if (data.exito) {
        alert(`✅ Requisición ${reqEnResolucion.ID_Req} actualizada y devuelta a Compras.`);
        document.getElementById("panelResolverReq").style.display = "none";
        reqEnResolucion = null;
        await inicializarIngenieria();
    }
    btn.disabled = false;
    btn.textContent = "✅ Guardar y Devolver a Compras";
});

inicializarIngenieria();