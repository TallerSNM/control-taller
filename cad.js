const usuarioActual = JSON.parse(sessionStorage.getItem("sesionTaller")).nombre;
let ticketActivo = null;
let ticketInternoActivo = null;
let listaTicketsOmCache = [];
let listaTicketsIntCache = [];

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

function obtenerEstadoTicket(t) {
    return String(t.Estado_CAD || t.Estado || "").trim();
}
function obtenerDescripcionTicket(t) {
    return t.Descripcion_Trabajo || t.Descripcion || "";
}
function obtenerFechaEntregaTicket(t) {
    const f = t.Fecha_Entrega || t.Fecha_Entrega_Solicitada || t.Fecha_Entrega_Cliente || "";
    return String(f).split("T")[0];
}

async function inicializarBandejaCad() {
    const tbodyOm = document.getElementById("tablaTickets");
    const tbodyInt = document.getElementById("tablaTicketsInternos");
    try {
        const res = await fetch(`${API_URL}?tabla=todo&t=${Date.now()}`, { cache: "no-store" });
        const todo = await res.json();
        if (todo.error) throw new Error(todo.error);

        // Banner universal ECO con Aprobar / Rechazar y Chat
        if (typeof mostrarBannerEcoGlobal === "function") {
            mostrarBannerEcoGlobal(todo.ordenes || [], "CAD", usuarioActual, inicializarBandejaCad);
        }

        const ordenesConEco = new Set(
            (todo.ordenes || [])
                .filter(o => String(o.Estado_General).includes("ECO"))
                .map(o => String(o.Folio_OM).trim())
        );

        // Tabla 1: Órdenes de Maquinado (Ventas)
        listaTicketsOmCache = todo.tickets_cad || [];
        const pendientes = listaTicketsOmCache.filter(t => {
            const est = obtenerEstadoTicket(t);
            return est === "Pendiente CAD" || est === "Rechazado por Ing";
        });

        if (pendientes.length === 0) {
            tbodyOm.innerHTML = "<tr><td colspan='6'>✅ No tienes órdenes de maquinado pendientes.</td></tr>";
        } else {
            tbodyOm.innerHTML = "";
            pendientes.forEach(t => {
                const est = obtenerEstadoTicket(t);
                const esRechazo = est === "Rechazado por Ing";
                const tieneEco = ordenesConEco.has(String(t.Folio_OM).trim());
                const tr = document.createElement("tr");
                if (tieneEco) {
                    tr.style.backgroundColor = "#fee2e2";
                    tr.style.borderLeft = "5px solid #dc2626";
                }
                tr.innerHTML = `
                    <td><strong>${t.ID_Ticket}</strong> ${tieneEco ? '<span style="color:#dc2626;font-weight:bold;">🚨 ECO</span>' : ''}</td>
                    <td>${t.Folio_OM}</td>
                    <td>${obtenerDescripcionTicket(t)}</td>
                    <td>${obtenerFechaEntregaTicket(t)}</td>
                    <td><span class="badge ${esRechazo || tieneEco ? 'bg-rechazado' : 'bg-pendiente'}">${tieneEco ? 'CAMBIO CLIENTE (ECO)' : est}</span></td>
                    <td><button type="button" class="btn" onclick="abrirTicket('${t.ID_Ticket}')">Abrir Paquete</button></td>
                `;
                tbodyOm.appendChild(tr);
            });
        }

        // Tabla 2: Tickets Internos Directos
        listaTicketsIntCache = todo.tickets_internos_cad || [];
        const activosInt = listaTicketsIntCache.filter(t => t.Estado !== "Entregado / Cerrado");

        if (activosInt.length === 0) {
            tbodyInt.innerHTML = "<tr><td colspan='8'>✅ No tienes tickets internos pendientes.</td></tr>";
        } else {
            tbodyInt.innerHTML = "";
            activosInt.forEach(t => {
                const tr = document.createElement("tr");
                tr.innerHTML = `
                    <td><strong>${t.ID_Ticket_Int}</strong></td>
                    <td>${t.Solicitante}</td>
                    <td><strong>${t.Titulo_Pieza}</strong></td>
                    <td>${t.Prioridad === "Urgente" ? "🔥 Urgente" : "Normal"}</td>
                    <td>${String(t.Fecha_Solicitada).split("T")[0]}</td>
                    <td><strong>${String(t.Fecha_Compromiso_CAD).split("T")[0]}</strong></td>
                    <td><span class="badge bg-pendiente">${t.Estado}</span></td>
                    <td><button type="button" class="btn" onclick="abrirTicketInterno('${t.ID_Ticket_Int}')">Gestionar / Confirmar Fecha</button></td>
                `;
                tbodyInt.appendChild(tr);
            });
        }
    } catch (e) {
        tbodyOm.innerHTML = "<tr><td colspan='6'>⚠️ Error cargando tickets: " + e.message + "</td></tr>";
        tbodyInt.innerHTML = "<tr><td colspan='8'>⚠️ Error cargando tickets internos: " + e.message + "</td></tr>";
    }
}

async function abrirTicket(idTicket) {
    const ticket = listaTicketsOmCache.find(x => String(x.ID_Ticket).trim() === String(idTicket).trim());
    if (!ticket) return alert("⚠️ No se encontró el ticket " + idTicket);

    ticketActivo = ticket;
    document.getElementById("panelTrabajo").style.display = "block";
    document.getElementById("tituloTicketActivo").textContent = `Trabajando en ${ticket.ID_Ticket} (${ticket.Folio_OM}) — ${obtenerDescripcionTicket(ticket)}`;

    const boxRechazo = document.getElementById("boxRechazo");
    if (obtenerEstadoTicket(ticket) === "Rechazado por Ing" && ticket.Observaciones_Ing) {
        boxRechazo.style.display = "block";
        boxRechazo.innerHTML = `<strong>⚠️ Motivo de Rechazo de Ingeniería:</strong> ${ticket.Observaciones_Ing}`;
    } else {
        boxRechazo.style.display = "none";
    }

    cancelarEdicionCam();
    cancelarEdicionReq();
    await cargarDetallesOM();
    document.getElementById("panelTrabajo").scrollIntoView({ behavior: "smooth" });
}

async function cargarDetallesOM() {
    const res = await fetch(`${API_URL}?tabla=todo&t=${Date.now()}`, { cache: "no-store" });
    const todo = await res.json();
    const pasos = (todo.operaciones_cam || []).filter(p => p.Folio_OM === ticketActivo.Folio_OM);
    const reqs = (todo.requisiciones || []).filter(r => r.Folio_OM === ticketActivo.Folio_OM);

    const tbodyCam = document.getElementById("tablaPasosCam");
    tbodyCam.innerHTML = pasos.length ? "" : "<tr><td colspan='7'>Sin pasos CAM registrados aún.</td></tr>";
    pasos.forEach(p => {
        tbodyCam.innerHTML += `<tr>
            <td>${p.Pieza}</td>
            <td>Paso ${p.Numero_Paso}</td>
            <td><button type="button" class="btn btn-gris" onclick="descargarPorUrlDrive('${p.Archivo_Hoja_Taller}')">📄 Descargar Hoja</button></td>
            <td><button type="button" class="btn btn-gris" onclick="descargarPorUrlDrive('${p.Archivo_Programa_NC}')">⚙️ Descargar NC</button></td>
            <td>${p.Tiempo_Estimado_Min} min</td>
            <td>${p.Comentarios || ""}</td>
            <td style="white-space:nowrap;">
                <button type="button" class="btn btn-naranja" onclick='prepararEdicionCam(${JSON.stringify(p)})'>✏️</button>
                <button type="button" class="btn btn-rojo" onclick="eliminarPasoCam('${p.ID_Paso}')">🗑️</button>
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
                <button type="button" class="btn btn-naranja" onclick='prepararEdicionReq(${JSON.stringify(r)})'>✏️</button>
                <button type="button" class="btn btn-rojo" onclick="eliminarReq('${r.ID_Req}')">🗑️</button>
            </td>
        </tr>`;
    });
}

async function descargarPorUrlDrive(url) {
    const match = String(url || "").match(/[-\w]{25,}/);
    if (!match) return alert("⚠️ Archivo no disponible.");
    await descargarArchivoDirectoCad(match[0]);
}

async function descargarArchivoDirectoCad(fileId) {
    try {
        const res = await fetch(API_URL, {
            method: "POST",
            body: JSON.stringify({ accion: "descargar_archivo_drive", fileId: fileId })
        });
        const data = await res.json();
        if (!data.exito) throw new Error(data.error);

        const byteChars = atob(data.base64);
        const byteNums = new Array(byteChars.length);
        for (let i = 0; i < byteChars.length; i++) byteNums[i] = byteChars.charCodeAt(i);
        const blob = new Blob([new Uint8Array(byteNums)], { type: data.tipo });

        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = data.nombre;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
    } catch (e) {
        alert("⚠️ Error al descargar archivo: " + e.message);
    }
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
    if (!confirm("¿Eliminar este paso CAM?")) return;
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
    btn.disabled =