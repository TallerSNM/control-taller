const usuarioActual = JSON.parse(sessionStorage.getItem("sesionTaller")).nombre;
const MAX_MB_ARCHIVO_VENTAS = 18;
const MAX_BYTES_ARCHIVO_VENTAS = MAX_MB_ARCHIVO_VENTAS * 1024 * 1024;

let dataTallerVentas = null;
let omEcoActiva = null;
let omChatActivaFolio = null;

function actualizarVistaPreviaTiempos() {
    const cant = Math.max(1, Number(document.getElementById("omCantidad").value || 1));
    const minCnc = Math.max(0, Number(document.getElementById("omMinCnc").value || 0));
    const minConv = Math.max(0, Number(document.getElementById("omMinConv").value || 0));
    const minMan = Math.max(0, Number(document.getElementById("omMinManual").value || 0));

    const totCncMin = minCnc * cant;
    const totConvMin = minConv * cant;
    const totManMin = minMan * cant;

    document.getElementById("prevCncTotal").textContent = `Total lote: ${totCncMin} min (${(totCncMin / 60).toFixed(2)} hrs)`;
    document.getElementById("prevConvTotal").textContent = `Total lote: ${totConvMin} min (${(totConvMin / 60).toFixed(2)} hrs)`;
    document.getElementById("prevManTotal").textContent = `Total lote: ${totManMin} min (${(totManMin / 60).toFixed(2)} hrs)`;
}

function leerArchivoLevantamientoBase64(file) {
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

async function cargarVentas(forzar = false) {
    try {
        dataTallerVentas = await cargarTodoTaller(forzar);
        document.getElementById("omCliente").innerHTML = generarOpcionesClientes(dataTallerVentas, document.getElementById("omCliente").value);
        renderizarSolicitudesHorasExtra();
        renderizarTablaOrdenes();
    } catch (e) {
        alert("⚠️ Error cargando Ventas: " + e.message);
    }
}

function renderizarSolicitudesHorasExtra() {
    const zona = document.getElementById("zonaHorasExtraVentas");
    const conSol = (dataTallerVentas.ordenes || []).filter(o => {
        try {
            const s = JSON.parse(String(o.Solicitud_Horas_Extra_JSON || "{}"));
            return s && s.estado === "PENDIENTE_VENTAS";
        } catch (e) { return false; }
    });

    if (conSol.length === 0) {
        zona.innerHTML = "";
        return;
    }

    let html = `<div style="background:#fffbeb; border:2px solid #d97706; border-radius:12px; padding:16px; margin-bottom:22px;">
        <h3 style="margin:0 0 10px 0; color:#92400e;">⏱️ SOLICITUDES DE AMPLIACIÓN DE TIEMPO (PLANEACIÓN)</h3>`;

    conSol.forEach(o => {
        const s = JSON.parse(String(o.Solicitud_Horas_Extra_JSON));
        const minExtra = Math.round(Number(s.horasExtra || 0) * 60);
        html += `
            <div style="background:white; border:1px solid #fde68a; border-radius:8px; padding:12px; margin-top:8px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
                <div>
                    <strong>${o.Folio_OM} — ${o.Cliente}</strong>: Planeación solicita <strong>+${minExtra} min / +${s.horasExtra} hrs (${s.tipo})</strong><br>
                    <span style="font-size:12.5px; color:#475569;">Motivo: ${s.motivo} (Solicitó: ${s.solicitante})</span>
                </div>
                <div style="display:flex; gap:8px;">
                    <button type="button" class="btn btn-verde" onclick="responderHorasExtra('${o.Folio_OM}', true)">✅ Autorizar</button>
                    <button type="button" class="btn btn-rojo" onclick="responderHorasExtra('${o.Folio_OM}', false)">❌ Rechazar</button>
                </div>
            </div>
        `;
    });

    html += `</div>`;
    zona.innerHTML = html;
}

async function responderHorasExtra(folioOM, aprobado) {
    const nota = prompt(aprobado ? "Comentario de autorización (opcional):" : "Motivo del rechazo:");
    if (nota === null) return;
    await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "responder_ampliacion_horas_ventas",
            folioOM, aprobado, nota: nota.trim(), usuario: usuarioActual
        })
    });
    await cargarVentas(true);
}

document.getElementById("formNuevaOrden").addEventListener("submit", async function (e) {
    e.preventDefault();
    const cliente = document.getElementById("omCliente").value.trim();
    if (!cliente) return alert("⚠️ Selecciona o crea un Cliente primero.");

    const inputArchivos = document.getElementById("omArchivosLevantamiento");
    const archivos = inputArchivos && inputArchivos.files ? Array.from(inputArchivos.files) : [];

    const excedidos = archivos.filter(f => f.size > MAX_BYTES_ARCHIVO_VENTAS);
    if (excedidos.length > 0) {
        return alert(`🚫 Los siguientes archivos superan los ${MAX_MB_ARCHIVO_VENTAS} MB permitidos:\n` + excedidos.map(f => `• ${f.name}`).join("\n"));
    }

    const cantPiezas = Math.max(1, Number(document.getElementById("omCantidad").value || 1));
    const minCncPza = Math.max(0, Number(document.getElementById("omMinCnc").value || 0));
    const minConvPza = Math.max(0, Number(document.getElementById("omMinConv").value || 0));
    const minManPza = Math.max(0, Number(document.getElementById("omMinManual").value || 0));

    // Convertimos (Minutos por pieza * Cantidad de piezas) / 60 a horas totales del lote para el Banco de Planeación
    const horasCncTotal = Number(((minCncPza * cantPiezas) / 60).toFixed(4));
    const horasConvTotal = Number(((minConvPza * cantPiezas) / 60).toFixed(4));
    const horasManualTotal = Number(((minManPza * cantPiezas) / 60).toFixed(4));

    const btn = document.getElementById("btnCrearOrden");
    btn.disabled = true;
    btn.textContent = "⏳ Creando Orden...";

    try {
        const res = await fetch(API_URL, {
            method: "POST",
            body: JSON.stringify({
                accion: "crear_orden_maquinado",
                cliente: cliente,
                descripcion: document.getElementById("omProyecto").value.trim(),
                cantidad: cantPiezas,
                fechaEntrega: document.getElementById("omFechaEntrega").value,
                horasCnc: horasCncTotal,
                horasConv: horasConvTotal,
                horasManual: horasManualTotal,
                materialCliente: document.getElementById("omMatCliente").checked,
                materialDescripcion: document.getElementById("omMaterialDesc").value.trim(),
                notas: document.getElementById("omNotas").value.trim(),
                usuario: usuarioActual
            })
        });
        const data = await res.json();
        if (data.exito) {
            let subidosOk = 0;
            if (archivos.length > 0) {
                for (let i = 0; i < archivos.length; i++) {
                    btn.textContent = `⬆️ Subiendo levantamiento (${i + 1}/${archivos.length})...`;
                    const archivoObj = await leerArchivoLevantamientoBase64(archivos[i]);
                    const resSub = await fetch(API_URL, {
                        method: "POST",
                        body: JSON.stringify({
                            accion: "subir_archivo_diseno_individual",
                            folioOM: data.folioOM,
                            subcarpeta: "Levantamiento_Ventas",
                            archivo: archivoObj,
                            usuario: usuarioActual
                        })
                    });
                    const dataSub = await resSub.json();
                    if (dataSub && dataSub.exito) subidosOk++;
                }
            }

            const msgArchivos = archivos.length > 0
                ? `\n📎 Levantamiento: ${subidosOk} de ${archivos.length} archivo(s) guardados (se copiarán automático a OTROS cuando CAD asigne el diseño).`
                : "";
            alert(`✅ Orden creada con éxito:\nFolio: ${data.folioOM}\nTicket CAD: ${data.idTicket}${msgArchivos}`);
            document.getElementById("formNuevaOrden").reset();
            actualizarVistaPreviaTiempos();
            await cargarVentas(true);
        } else {
            alert("❌ Error: " + data.error);
        }
    } finally {
        btn.disabled = false;
        btn.textContent = "🚀 Generar Orden de Maquinado y Enviar a CAD";
    }
});

function renderizarTablaOrdenes() {
    const tbody = document.getElementById("tablaOrdenesVentas");
    const ordenes = dataTallerVentas.ordenes || [];

    if (ordenes.length === 0) {
        tbody.innerHTML = "<tr><td colspan='9'>No hay órdenes de maquinado registradas.</td></tr>";
        return;
    }

    tbody.innerHTML = "";
    [...ordenes].reverse().forEach(o => {
        const est = String(o.Estado_General || "");
        let badge = "bg-cad";
        if (est.includes("Producción")) badge = "bg-prod";
        else if (est.includes("Terminado") || est.includes("Aprobado")) badge = "bg-ok";
        else if (est.includes("ECO") || est.includes("CANCELADA") || est.includes("DETENIDA") || est.includes("EVALUANDO") || est.includes("CAMBIO")) badge = "bg-eco";

        const cancelada = est.includes("CANCELADA");
        const matSugHtml = o.Material_Sugerido_Ventas ? `<div style="font-size:11px; color:#0f766e; margin-top:3px;">🧱 Mat: ${o.Material_Sugerido_Ventas}</div>` : "";
        const notasHtml = o.Notas_Ventas ? `<div style="font-size:11px; color:#0369a1; margin-top:2px;">📝 ${o.Notas_Ventas}</div>` : "";
        const numMsgs = o.Chat_Tecnico_OM ? String(o.Chat_Tecnico_OM).split(/\r?\n/).filter(Boolean).length : 0;

        const cant = Math.max(1, Number(o.Cantidad_Piezas || 1));
        const minCncTot = Math.round(Number(o.Horas_CNC_Cotizadas || 0) * 60);
        const minConvTot = Math.round(Number(o.Horas_Conv_Cotizadas || 0) * 60);
        const minManTot = Math.round(Number(o.Horas_Manual_Cotizadas || 0) * 60);

        const minCncPza = Math.round(minCncTot / cant);
        const minConvPza = Math.round(minConvTot / cant);
        const minManPza = Math.round(minManTot / cant);

        tbody.innerHTML += `
            <tr style="${cancelada ? 'opacity:0.65; background:#fef2f2;' : ''}">
                <td><strong>${o.Folio_OM}</strong></td>
                <td><strong>${o.Cliente}</strong></td>
                <td>${o.Proyecto_Descripcion}${matSugHtml}${notasHtml}</td>
                <td><strong>${o.Cantidad_Piezas}</strong></td>
                <td style="font-size:11.5px;">
                    CNC: <strong>${minCncPza}m/pza</strong> (${minCncTot}m tot)<br>
                    Conv: <strong>${minConvPza}m/pza</strong> | Man: <strong>${minManPza}m/pza</strong>
                </td>
                <td>${String(o.Fecha_Entrega).split("T")[0]}</td>
                <td><span class="badge ${badge}">${est}</span></td>
                <td style="font-size:12px;">${o.Avance_Produccion || "-"}</td>
                <td style="white-space:nowrap;">
                    <button type="button" class="btn btn-morado" onclick="abrirChatOmVentas('${o.Folio_OM}')">💬 Chat ${numMsgs > 0 ? `(${numMsgs})` : ''}</button>
                    ${!cancelada ? `
                        <button type="button" class="btn btn-naranja" onclick='abrirModalEco(${JSON.stringify(o)})'>🛑 ECO / Cambio</button>
                        <button type="button" class="btn btn-rojo" onclick="cancelarOrden('${o.Folio_OM}')">✖ Cancelar</button>
                    ` : ''}
                </td>
            </tr>
        `;
    });
}

function abrirChatOmVentas(folioOM) {
    omChatActivaFolio = folioOM;
    const om = (dataTallerVentas.ordenes || []).find(o => String(o.Folio_OM).trim() === String(folioOM).trim());
    document.getElementById("modalChatOmVentas").style.display = "flex";
    document.getElementById("tituloChatOmVentas").textContent = `💬 Chat Técnico: ${folioOM} (${om ? om.Cliente : ''})`;
    document.getElementById("cuerpoChatOmVentas").innerHTML = formatearChatBurbujas(om ? om.Chat_Tecnico_OM : "");
    document.getElementById("txtNuevoMsgChatVentas").value = "";
}

async function enviarMsgChatOmVentas() {
    const inp = document.getElementById("txtNuevoMsgChatVentas");
    const msg = inp.value.trim();
    if (!msg || !omChatActivaFolio) return;
    const btn = document.getElementById("btnEnviarChatVentas");
    btn.disabled = true;

    try {
        await fetch(API_URL, {
            method: "POST",
            body: JSON.stringify({
                accion: "enviar_mensaje_chat_om",
                folioOM: omChatActivaFolio,
                area: "Ventas",
                usuario: usuarioActual,
                mensaje: msg
            })
        });
        inp.value = "";
        await cargarVentas(true);
        abrirChatOmVentas(omChatActivaFolio);
    } finally {
        btn.disabled = false;
    }
}

function abrirModalEco(om) {
    omEcoActiva = om;
    document.getElementById("modalEcoVentas").style.display = "flex";
    document.getElementById("tituloModalEco").textContent = `🛑 Evaluación de Cambio (ECO) — ${om.Folio_OM} (${om.Cliente})`;
    document.getElementById("formLanzarEco").reset();

    const eco = parsearEco(om.Cambios_ECO);
    const boxFirmas = document.getElementById("estadoFirmasEcoVentas");
    const boxHist = document.getElementById("historialEcoVentas");
    const boxDuda = document.getElementById("boxResponderDudaVentas");

    if (eco) {
        const firmas = (eco.requeridos || []).map(dep => {
            const r = eco.respuestas ? eco.respuestas[dep] : null;
            if (!r) return `<div style="padding:6px 10px; background:#fef3c7; border-radius:6px; font-size:12px;">⏳ <strong>${dep}:</strong> Pendiente evaluar impacto físico</div>`;
            const icon = r.tipo === "APROBADO" ? "✅" : "❌";
            const bg = r.tipo === "APROBADO" ? "#dcfce7" : "#fee2e2";
            return `<div style="padding:6px 10px; background:${bg}; border-radius:6px; font-size:12px;">${icon} <strong>${dep} (${r.usuario}):</strong> ${r.estadoFisico || r.tipo} ${r.mensaje ? `— "${r.mensaje}"` : ""}</div>`;
        }).join("");
        boxFirmas.innerHTML = `<div style="display:flex; flex-direction:column; gap:6px;">${firmas}</div>`;
        boxHist.innerHTML = formatearChatBurbujas((eco.chat || []).join("\n"));
        boxDuda.style.display = (eco.estado === "DUDA_SOLICITANTE" || eco.estado === "DUDA_VENTAS") ? "block" : "none";
    } else {
        boxFirmas.innerHTML = "";
        boxHist.innerHTML = "";
        boxDuda.style.display = "none";
    }
}

async function responderDudaEcoComoVentas() {
    const txt = document.getElementById("txtRespDudaEcoVentas").value.trim();
    if (!txt || !omEcoActiva) return;
    await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "mensaje_chat_eco",
            folioOM: omEcoActiva.Folio_OM,
            area: "Ventas",
            usuario: usuarioActual,
            mensaje: txt
        })
    });
    document.getElementById("modalEcoVentas").style.display = "none";
    await cargarVentas(true);
}

document.getElementById("formLanzarEco").addEventListener("submit", async function (e) {
    e.preventDefault();
    if (!omEcoActiva) return;
    const res = await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "lanzar_eco_ventas",
            folioOM: omEcoActiva.Folio_OM,
            motivo: document.getElementById("ecoMotivo").value.trim(),
            detalleDiseno: document.getElementById("ecoDetalleDiseno").value.trim(),
            nuevaCantidad: document.getElementById("ecoNuevaCant").value,
            nuevaFecha: document.getElementById("ecoNuevaFecha").value,
            usuario: usuarioActual
        })
    });
    const data = await res.json();
    alert(`🛑 Orden detenida y enviada a evaluación de impacto a: ${(data.areas || []).join(", ")}.`);
    document.getElementById("modalEcoVentas").style.display = "none";
    await cargarVentas(true);
});

async function cancelarOrden(folioOM) {
    const motivo = prompt(`🚫 CANCELAR ORDEN ${folioOM}\n\nEscribe el motivo obligatorio de cancelación:`);
    if (!motivo || !motivo.trim()) return;
    await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "cancelar_orden_ventas",
            folioOM, motivo: motivo.trim(), usuario: usuarioActual
        })
    });
    await cargarVentas(true);
}

actualizarVistaPreviaTiempos();
cargarVentas(true);