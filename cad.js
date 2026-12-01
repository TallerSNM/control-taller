const usuarioActual = JSON.parse(sessionStorage.getItem("sesionTaller")).nombre;
let ticketActivo = null;
let ticketInternoActivo = null;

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

// ==========================================
// SECCIÓN 1: ÓRDENES DE MAQUINADO (VENTAS)
// ==========================================
async function cargarTickets() {
    const tbody = document.getElementById("tablaTickets");
    try {
        const res = await fetch(`${API_URL}?tabla=tickets_cad`);
        const tickets = await res.json();
        const pendientes = tickets.filter(t => t.Estado === "Pendiente CAD" || t.Estado === "Rechazado por Ing");

        if (pendientes.length === 0) {
            tbody.innerHTML = "<tr><td colspan='6'>✅ No tienes órdenes de maquinado pendientes.</td></tr>";
            return;
        }

        tbody.innerHTML = "";
        pendientes.forEach(t => {
            const esRechazo = t.Estado === "Rechazado por Ing";
            const tr = document.createElement("tr");
            tr.innerHTML = `
                <td><strong>${t.ID_Ticket}</strong></td>
                <td>${t.Folio_OM}</td>
                <td>${t.Descripcion_Trabajo}</td>
                <td>${String(t.Fecha_Entrega).split("T")[0]}</td>
                <td><span class="badge ${esRechazo ? 'bg-rechazado' : 'bg-pendiente'}">${t.Estado}</span></td>
                <td><button class="btn" onclick='abrirTicket(${JSON.stringify(t)})'>Abrir Paquete</button></td>
            `;
            tbody.appendChild(tr);
        });
    } catch (e) {
        tbody.innerHTML = "<tr><td colspan='6'>⚠️ Error cargando tickets: " + e.message + "</td></tr>";
    }
}

async function abrirTicket(ticket) {
    ticketActivo = ticket;
    document.getElementById("panelTrabajo").style.display = "block";
    document.getElementById("tituloTicketActivo").textContent = `Trabajando en ${ticket.ID_Ticket} (${ticket.Folio_OM}) — ${ticket.Descripcion_Trabajo}`;

    const boxRechazo = document.getElementById("boxRechazo");
    if (ticket.Estado === "Rechazado por Ing" && ticket.Observaciones_Ing) {
        boxRechazo.style.display = "block";
        boxRechazo.innerHTML = `<strong>⚠️ Motivo de Rechazo de Ingeniería:</strong> ${ticket.Observaciones_Ing}`;
    } else {
        boxRechazo.style.display = "none";
    }

    cancelarEdicionCam();
    cancelarEdicionReq();
    await cargarDetallesOM();
}

async function cargarDetallesOM() {
    const [resCam, resReq] = await Promise.all([
        fetch(`${API_URL}?tabla=operaciones_cam`),
        fetch(`${API_URL}?tabla=requisiciones`)
    ]);
    const pasos = (await resCam.json()).filter(p => p.Folio_OM === ticketActivo.Folio_OM);
    const reqs = (await resReq.json()).filter(r => r.Folio_OM === ticketActivo.Folio_OM);

    const tbodyCam = document.getElementById("tablaPasosCam");
    tbodyCam.innerHTML = pasos.length ? "" : "<tr><td colspan='7'>Sin pasos CAM registrados aún.</td></tr>";
    pasos.forEach(p => {
        tbodyCam.innerHTML += `<tr>
            <td>${p.Pieza}</td>
            <td>Paso ${p.Numero_Paso}</td>
            <td><a href="${p.Archivo_Hoja_Taller}" target="_blank">📄 Ver Hoja</a></td>
            <td><a href="${p.Archivo_Programa_NC}" target="_blank">⚙️ Ver NC</a></td>
            <td>${p.Tiempo_Estimado_Min} min</td>
            <td>${p.Comentarios || ""}</td>
            <td style="white-space:nowrap;">
                <button class="btn btn-naranja" onclick='prepararEdicionCam(${JSON.stringify(p)})'>✏️</button>
                <button class="btn btn-rojo" onclick="eliminarPasoCam('${p.ID_Paso}')">🗑️</button>
            </td>
        </tr>`;
    });

    const tbodyReq = document.getElementById("tablaReq");
    tbodyReq.innerHTML = reqs.length ? "" : "<tr><td colspan='7'>Sin requisiciones de material aún.</td></tr>";
    reqs.forEach(r => {
        tbodyReq.innerHTML += `<tr>
            <td>${r.ID_Req}</td>
            <td>${r.Material}</td>
            <td>${r.Medidas_Bruto}</td>
            <td>${r.Cantidad}</td>
            <td>${r.Estado_Material}</td>
            <td>${r.Comentarios || ""}</td>
            <td style="white-space:nowrap;">
                <button class="btn btn-naranja" onclick='prepararEdicionReq(${JSON.stringify(r)})'>✏️</button>
                <button class="btn btn-rojo" onclick="eliminarReq('${r.ID_Req}')">🗑️</button>
            </td>
        </tr>`;
    });
}

function prepararEdicionCam(p) {
    document.getElementById("editCamId").value = p.ID_Paso;
    document.getElementById("camPieza").value = p.Pieza;
    document.getElementById("camPaso").value = p.Numero_Paso;
    document.getElementById("camTiempo").value = p.Tiempo_Estimado_Min;
    document.getElementById("camComentarios").value = p.Comentarios || "";
    document.getElementById("camArchivoHtml").required = false;
    document.getElementById("camArchivoNc").required = false;
    document.getElementById("reqHtml").textContent = "(opcional)";
    document.getElementById("reqNc").textContent = "(opcional)";
    document.getElementById("btnGuardarCam").textContent = "💾 Actualizar";
    document.getElementById("btnGuardarCam").className = "btn btn-naranja";
    document.getElementById("btnCancelarCam").style.display = "inline-block";
}

function cancelarEdicionCam() {
    document.getElementById("formCam").reset();
    document.getElementById("editCamId").value = "";
    document.getElementById("camArchivoHtml").required = true;
    document.getElementById("camArchivoNc").required = true;
    document.getElementById("reqHtml").textContent = "*";
    document.getElementById("reqNc").textContent = "*";
    document.getElementById("btnGuardarCam").textContent = "➕ Agregar Paso";
    document.getElementById("btnGuardarCam").className = "btn";
    document.getElementById("btnCancelarCam").style.display = "none";
}

document.getElementById("formCam").addEventListener("submit", async function (e) {
    e.preventDefault();
    const btn = document.getElementById("btnGuardarCam");
    btn.disabled = true;
    btn.textContent = "Guardando...";

    const idEditar = document.getElementById("editCamId").value;
    const fHtml = document.getElementById("camArchivoHtml").files[0];
    const fNc = document.getElementById("camArchivoNc").files[0];

    try {
        const payload = {
            accion: idEditar ? "editar_paso_cam" : "agregar_paso_cam_archivo",
            idPaso: idEditar,
            folioOM: ticketActivo.Folio_OM,
            pieza: document.getElementById("camPieza").value.trim(),
            numPaso: document.getElementById("camPaso").value,
            tiempoEst: document.getElementById("camTiempo").value,
            comentarios: document.getElementById("camComentarios").value.trim(),
            archivoHtml: fHtml ? await archivoABase64(fHtml) : null,
            archivoNc: fNc ? await archivoABase64(fNc) : null
        };
        const res = await fetch(API_URL, { method: "POST", body: JSON.stringify(payload) });
        const data = await res.json();
        if (!data.exito) alert("❌ Error: " + data.error);
        cancelarEdicionCam();
        await cargarDetallesOM();
    } catch (err) {
        alert("⚠️ Error: " + err.message);
    } finally {
        btn.disabled = false;
    }
});

async function eliminarPasoCam(idPaso) {
    if (!confirm("¿Eliminar este paso CAM y sus archivos de Drive?")) return;
    await fetch(API_URL, { method: "POST", body: JSON.stringify({ accion: "eliminar_paso_cam", idPaso }) });
    await cargarDetallesOM();
}

function prepararEdicionReq(r) {
    document.getElementById("editReqId").value = r.ID_Req;
    document.getElementById("reqMaterial").value = r.Material;
    document.getElementById("reqMedidas").value = r.Medidas_Bruto;
    document.getElementById("reqCantidad").value = r.Cantidad;
    document.getElementById("reqComentarios").value = r.Comentarios || "";
    document.getElementById("btnGuardarReq").textContent = "💾 Actualizar";
    document.getElementById("btnGuardarReq").className = "btn btn-naranja";
    document.getElementById("btnCancelarReq").style.display = "inline-block";
}

function cancelarEdicionReq() {
    document.getElementById("formReq").reset();
    document.getElementById("editReqId").value = "";
    document.getElementById("btnGuardarReq").textContent = "➕ Pedir Material";
    document.getElementById("btnGuardarReq").className = "btn";
    document.getElementById("btnCancelarReq").style.display = "none";
}

document.getElementById("formReq").addEventListener("submit", async function (e) {
    e.preventDefault();
    const btn = document.getElementById("btnGuardarReq");
    btn.disabled = true;
    const idEditar = document.getElementById("editReqId").value;

    const res = await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: idEditar ? "editar_requisicion" : "agregar_requisicion",
            idReq: idEditar,
            folioOM: ticketActivo.Folio_OM,
            material: document.getElementById("reqMaterial").value.trim(),
            medidas: document.getElementById("reqMedidas").value.trim(),
            cantidad: document.getElementById("reqCantidad").value,
            comentarios: document.getElementById("reqComentarios").value.trim()
        })
    });
    const data = await res.json();
    if (!data.exito) alert("❌ " + data.error);
    cancelarEdicionReq();
    btn.disabled = false;
    await cargarDetallesOM();
});

async function eliminarReq(idReq) {
    if (!confirm("¿Eliminar esta requisición de material?")) return;
    const res = await fetch(API_URL, { method: "POST", body: JSON.stringify({ accion: "eliminar_requisicion", idReq }) });
    const data = await res.json();
    if (!data.exito) alert("❌ " + data.error);
    await cargarDetallesOM();
}

async function enviarPaqueteAIngenieria() {
    const inputArchivos = document.getElementById("archivosInventor");
    const archivos = inputArchivos.files;
    if (archivos.length === 0) return alert("⚠️ Selecciona al menos un archivo de diseño (.ipt, .iam, .idw, .pdf) antes de enviar.");

    const btn = document.getElementById("btnEnviarIng");
    const estadoTxt = document.getElementById("estadoSubida");
    btn.disabled = true;
    estadoTxt.style.display = "block";

    try {
        for (let i = 0; i < archivos.length; i++) {
            estadoTxt.textContent = `⏳ Subiendo archivo ${i + 1} de ${archivos.length}: ${archivos[i].name}...`;
            const fileObj = await archivoABase64(archivos[i]);
            const res = await fetch(API_URL, {
                method: "POST",
                body: JSON.stringify({
                    accion: "subir_archivo_diseno_individual",
                    folioOM: ticketActivo.Folio_OM,
                    archivo: fileObj
                })
            });
            const data = await res.json();
            if (!data.exito) throw new Error(data.error);
        }

        estadoTxt.textContent = "⏳ Finalizando entrega a Ingeniería...";
        await fetch(API_URL, {
            method: "POST",
            body: JSON.stringify({
                accion: "finalizar_envio_ingenieria",
                idTicket: ticketActivo.ID_Ticket,
                folioOM: ticketActivo.Folio_OM
            })
        });

        alert(`✅ Paquete ${ticketActivo.Folio_OM} enviado a Ingeniería.`);
        document.getElementById("panelTrabajo").style.display = "none";
        inputArchivos.value = "";
        cargarTickets();
    } catch (e) {
        alert("⚠️ Error al subir archivos: " + e.message);
    } finally {
        btn.disabled = false;
        estadoTxt.style.display = "none";
    }
}

// ==========================================
// SECCIÓN 2: TICKETS INTERNOS DIRECTOS
// ==========================================
async function cargarTicketsInternosCad() {
    const tbody = document.getElementById("tablaTicketsInternos");
    try {
        const res = await fetch(`${API_URL}?tabla=tickets_internos_cad`);
        const lista = await res.json();
        const activos = lista.filter(t => t.Estado !== "Entregado / Cerrado");

        if (activos.length === 0) {
            tbody.innerHTML = "<tr><td colspan='8'>✅ No tienes tickets internos pendientes.</td></tr>";
            return;
        }

        tbody.innerHTML = "";
        activos.forEach(t => {
            const tr = document.createElement("tr");
            tr.innerHTML = `
                <td><strong>${t.ID_Ticket_Int}</strong></td>
                <td>${t.Solicitante}</td>
                <td><strong>${t.Titulo_Pieza}</strong></td>
                <td>${t.Prioridad === "Urgente" ? "🔥 Urgente" : "Normal"}</td>
                <td>${String(t.Fecha_Solicitada).split("T")[0]}</td>
                <td><strong>${String(t.Fecha_Compromiso_CAD).split("T")[0]}</strong></td>
                <td><span class="badge bg-pendiente">${t.Estado}</span></td>
                <td><button class="btn" onclick='abrirTicketInterno(${JSON.stringify(t)})'>Gestionar / Confirmar Fecha</button></td>
            `;
            tbody.appendChild(tr);
        });
    } catch (e) {
        tbody.innerHTML = "<tr><td colspan='8'>⚠️ Error cargando tickets internos: " + e.message + "</td></tr>";
    }
}

function abrirTicketInterno(t) {
    ticketInternoActivo = t;
    document.getElementById("panelTicketInterno").style.display = "block";
    document.getElementById("tituloTckInt").textContent = `${t.ID_Ticket_Int} — ${t.Titulo_Pieza} (Solicitado por: ${t.Solicitante})`;
    document.getElementById("linkDriveTckInt").href = t.Link_Carpeta_Drive || "#";
    document.getElementById("descTckInt").innerHTML = `<strong>Requerimiento:</strong> ${t.Descripcion} <br><strong>Fecha solicitada:</strong> ${String(t.Fecha_Solicitada).split("T")[0]}`;
    document.getElementById("chatTckInt").textContent = t.Bitacora_Chat || "";
    document.getElementById("txtNuevaFechaCad").value = String(t.Fecha_Solicitada).split("T")[0];
}

function toggleNuevaFechaCad() {
    const tipo = document.getElementById("selTipoFechaCad").value;
    document.getElementById("divNuevaFechaCad").style.display = tipo === "reprogramar" ? "block" : "none";
}

async function guardarRespuestaTicketInterno() {
    if (!ticketInternoActivo) return;
    const tipo = document.getElementById("selTipoFechaCad").value;
    const msg = document.getElementById("txtMsgCadInt").value.trim();
    if (!msg) return alert("⚠️ Escribe un mensaje o confirmación para el solicitante.");

    let fechaCompromiso = String(ticketInternoActivo.Fecha_Solicitada).split("T")[0];
    let nuevoEstado = "Fecha Confirmada por CAD";

    if (tipo === "reprogramar") {
        fechaCompromiso = document.getElementById("txtNuevaFechaCad").value;
        if (!fechaCompromiso) return alert("⚠️ Selecciona la nueva fecha compromiso.");
        nuevoEstado = "Reprogramado por CAD";
    } else if (tipo === "entregado") {
        fechaCompromiso = String(ticketInternoActivo.Fecha_Compromiso_CAD).split("T")[0];
        nuevoEstado = "Entregado / Cerrado";
    }

    const btn = document.getElementById("btnResponderTckInt");
    btn.disabled = true;
    btn.textContent = "Guardando respuesta...";

    try {
        const archivos = document.getElementById("archivosEntregablesInt").files;
        if (archivos.length > 0) {
            for (let i = 0; i < archivos.length; i++) {
                btn.textContent = `Subiendo entregable ${i + 1} de ${archivos.length}...`;
                const fileObj = await archivoABase64(archivos[i]);
                await fetch(API_URL, {
                    method: "POST",
                    body: JSON.stringify({
                        accion: "subir_archivo_diseno_individual",
                        folioOM: ticketInternoActivo.ID_Ticket_Int,
                        subcarpeta: "Entregables_CAD",
                        archivo: fileObj
                    })
                });
            }
        }

        const res = await fetch(API_URL, {
            method: "POST",
            body: JSON.stringify({
                accion: "responder_ticket_interno_cad",
                idTicket: ticketInternoActivo.ID_Ticket_Int,
                usuario: usuarioActual,
                mensaje: `${msg} [Fecha compromiso: ${fechaCompromiso}]`,
                fechaCompromiso: fechaCompromiso,
                nuevoEstado: nuevoEstado
            })
        });
        const data = await res.json();
        if (data.exito) {
            alert("✅ Respuesta y fecha compromiso guardadas.");
            document.getElementById("txtMsgCadInt").value = "";
            document.getElementById("archivosEntregablesInt").value = "";
            document.getElementById("panelTicketInterno").style.display = "none";
            await cargarTicketsInternosCad();
        }
    } catch (e) {
        alert("⚠️ Error: " + e.message);
    } finally {
        btn.disabled = false;
        btn.textContent = "💾 Confirmar Fecha / Enviar Respuesta y Archivos";
    }
}

cargarTickets();
cargarTicketsInternosCad();