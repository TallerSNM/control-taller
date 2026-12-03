const usuarioActual = JSON.parse(sessionStorage.getItem("sesionTaller")).nombre;
let ticketActivo = null;
let listaTicketsCache = [];

function archivoABase64(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve({
            nombre: file.name,
            tipo: file.type || "application/octet-stream",
            base64: reader.result.split(",")[1]
        });
        reader.onerror = reject;
        reader.readAsDataURL(file);
    });
}

function mostrarOverlayTck(mostrar, texto = "Enviando ticket a CAD-CAM...") {
    let ov = document.getElementById("overlayCargaTck");
    if (!ov) {
        ov = document.createElement("div");
        ov.id = "overlayCargaTck";
        ov.style.cssText = "position:fixed;inset:0;background:rgba(15,23,42,0.72);display:none;flex-direction:column;align-items:center;justify-content:center;color:white;z-index:9999;";
        ov.innerHTML = `
            <div style="width:52px;height:52px;border:5px solid rgba(255,255,255,0.25);border-top-color:#38bdf8;border-radius:50%;animation:spinTck 0.8s linear infinite;margin-bottom:14px;"></div>
            <div id="txtOverlayTck" style="font-size:16px;font-weight:bold;"></div>
            <style>@keyframes spinTck{to{transform:rotate(360deg)}}</style>
        `;
        document.body.appendChild(ov);
    }
    document.getElementById("txtOverlayTck").textContent = texto;
    ov.style.display = mostrar ? "flex" : "none";
}

function formatearFechaCorta(valor) {
    if (!valor) return "-";
    const str = String(valor);
    return str.includes("T") ? str.split("T")[0] : str.substring(0, 16);
}

async function cargarTicketsInternos() {
    const tbody = document.getElementById("tablaTicketsInt");
    try {
        const res = await fetch(`${API_URL}?tabla=tickets_internos_cad&t=${Date.now()}`, { cache: "no-store" });
        const lista = await res.json();
        listaTicketsCache = Array.isArray(lista) ? lista : [];

        if (listaTicketsCache.length === 0) {
            tbody.innerHTML = "<tr><td colspan='9'>No hay tickets internos registrados aún.</td></tr>";
            return;
        }

        tbody.innerHTML = "";
        [...listaTicketsCache].reverse().forEach(t => {
            let claseBadge = "bg-pend";
            if (t.Estado === "Fecha Confirmada por CAD") claseBadge = "bg-conf";
            if (t.Estado === "Reprogramado por CAD") claseBadge = "bg-rep";
            if (t.Estado === "Entregado / Cerrado") claseBadge = "bg-ok";

            const tr = document.createElement("tr");
            tr.innerHTML = `
                <td><strong>${t.ID_Ticket_Int}</strong></td>
                <td>${formatearFechaCorta(t.Fecha_Creacion)}</td>
                <td>${t.Solicitante}</td>
                <td><strong>${t.Titulo_Pieza}</strong></td>
                <td>${t.Prioridad === "Urgente" ? "🔥 Urgente" : "Normal"}</td>
                <td>${formatearFechaCorta(t.Fecha_Solicitada)}</td>
                <td><strong>${formatearFechaCorta(t.Fecha_Compromiso_CAD)}</strong></td>
                <td><span class="badge ${claseBadge}">${t.Estado}</span></td>
                <td><button type="button" class="btn" onclick="abrirDetalleTicket('${t.ID_Ticket_Int}')">Ver / Chat</button></td>
            `;
            tbody.appendChild(tr);
        });
    } catch (e) {
        tbody.innerHTML = "<tr><td colspan='9'>⚠️ Error cargando tickets: " + e.message + "</td></tr>";
    }
}

document.getElementById("formTicketInt").addEventListener("submit", async function (e) {
    e.preventDefault();
    const btn = document.getElementById("btnCrearTck");
    btn.disabled = true;
    mostrarOverlayTck(true, "⏳ Registrando solicitud y creando carpeta en Drive...");

    try {
        const res = await fetch(API_URL, {
            method: "POST",
            body: JSON.stringify({
                accion: "crear_ticket_interno_cad",
                solicitante: usuarioActual,
                titulo: document.getElementById("tituloTck").value.trim(),
                prioridad: document.getElementById("prioridadTck").value,
                fechaSolicitada: document.getElementById("fechaSolTck").value,
                descripcion: document.getElementById("descTck").value.trim()
            })
        });
        const data = await res.json();

        if (!data.exito) {
            mostrarOverlayTck(false);
            alert("❌ Error: " + data.error);
            return;
        }

        const archivos = document.getElementById("archivosRefTck").files;
        if (archivos.length > 0) {
            for (let i = 0; i < archivos.length; i++) {
                mostrarOverlayTck(true, `📎 Subiendo referencia ${i + 1} de ${archivos.length}: ${archivos[i].name}...`);
                const fileObj = await archivoABase64(archivos[i]);
                await fetch(API_URL, {
                    method: "POST",
                    body: JSON.stringify({
                        accion: "subir_archivo_diseno_individual",
                        folioOM: data.idTicket,
                        subcarpeta: "Referencias_Solicitante",
                        archivo: fileObj
                    })
                });
            }
        }

        document.getElementById("formTicketInt").reset();
        await cargarTicketsInternos();
        mostrarOverlayTck(false);
        alert(`✅ Ticket ${data.idTicket} enviado a CAD-CAM. Queda en espera de confirmación de fecha.`);
    } catch (err) {
        mostrarOverlayTck(false);
        alert("⚠️ Error de conexión: " + err.message);
    } finally {
        btn.disabled = false;
    }
});

function abrirDetalleTicket(idTicket) {
    const t = listaTicketsCache.find(x => String(x.ID_Ticket_Int).trim() === String(idTicket).trim());
    if (!t) return alert("⚠️ No se encontró el detalle del ticket.");

    ticketActivo = t;
    const panel = document.getElementById("panelChatTicket");
    panel.style.display = "block";
    document.getElementById("tituloChatTck").textContent = `${t.ID_Ticket_Int} — ${t.Titulo_Pieza}`;
    document.getElementById("linkCarpetaTck").href = t.Link_Carpeta_Drive || "#";
    document.getElementById("infoFechasTck").innerHTML = `
        <strong>Solicitado por:</strong> ${t.Solicitante} &nbsp;|&nbsp;
        <strong>Fecha Solicitada:</strong> ${formatearFechaCorta(t.Fecha_Solicitada)} &nbsp;|&nbsp;
        <strong>Fecha Compromiso CAD:</strong> <span style="color:#1e40af; font-weight:bold;">${formatearFechaCorta(t.Fecha_Compromiso_CAD)}</span> &nbsp;|&nbsp;
        <strong>Estado:</strong> ${t.Estado}
    `;
    document.getElementById("cajaChatTck").textContent = t.Bitacora_Chat || "Sin mensajes aún.";
    panel.scrollIntoView({ behavior: "smooth" });
}

async function enviarMensajeChat() {
    if (!ticketActivo) return;
    const input = document.getElementById("txtNuevoMsg");
    const msg = input.value.trim();
    if (!msg) return alert("⚠️ Escribe un comentario antes de enviar.");

    const btn = document.getElementById("btnEnviarMsg");
    btn.disabled = true;
    mostrarOverlayTck(true, "💬 Enviando mensaje...");

    try {
        const res = await fetch(API_URL, {
            method: "POST",
            body: JSON.stringify({
                accion: "responder_ticket_interno_cad",
                idTicket: ticketActivo.ID_Ticket_Int,
                usuario: usuarioActual,
                mensaje: msg
            })
        });
        const data = await res.json();
        if (data.exito) {
            input.value = "";
            await cargarTicketsInternos();
            abrirDetalleTicket(ticketActivo.ID_Ticket_Int);
        }
    } catch (e) {
        alert("⚠️ Error enviando mensaje: " + e.message);
    } finally {
        mostrarOverlayTck(false);
        btn.disabled = false;
    }
}

cargarTicketsInternos();