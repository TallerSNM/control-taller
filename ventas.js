const usuarioActual = JSON.parse(sessionStorage.getItem("sesionTaller")).nombre;
let listaOrdenesCache = [];

function mostrarCargando(mostrar, texto = "Procesando solicitud...") {
    const ov = document.getElementById("overlayCarga");
    if (ov) {
        document.getElementById("textoCarga").textContent = texto;
        ov.style.display = mostrar ? "flex" : "none";
    }
}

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

function renderizarAlertasDudasVentas(ordenes) {
    const zona = document.getElementById("zonaAlertasVentas");
    if (!zona) return;
    zona.innerHTML = "";

    const conDudaORechazo = (ordenes || []).filter(o => {
        const eco = parsearEco(o.Cambios_ECO);
        if (!eco || eco.estado === "CERRADO") return false;
        const tieneDudas = eco.dudasPendientes && Object.keys(eco.dudasPendientes).length > 0;
        const tieneRechazo = eco.estado === "RECHAZADO_DEPTO";
        return tieneDudas || tieneRechazo;
    });

    if (conDudaORechazo.length === 0) return;

    let html = `<div style="background:#fef2f2; border:2px solid #dc2626; padding:18px; border-radius:10px; margin-bottom:22px; box-shadow:0 4px 10px rgba(220,38,38,0.12);">
        <h3 style="margin:0 0 10px 0; color:#991b1b;">🚨 ATENCIÓN VENTAS: DUDAS U OBJECIONES EN CAMBIO DE CLIENTE (ECO)</h3>`;

    conDudaORechazo.forEach(o => {
        const eco = parsearEco(o.Cambios_ECO);
        const chatTexto = (eco.chat || []).join("\n");
        html += `
            <div style="background:white; border:1px solid #fecaca; border-radius:8px; padding:14px; margin-top:10px;">
                <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                    <strong style="color:#991b1b; font-size:15px;">${o.Folio_OM} — ${o.Cliente} (${o.Estado_General})</strong>
                    <button type="button" class="btn-eco" onclick="abrirPanelEco('${o.Folio_OM}')">📝 Actualizar / Relanzar ECO</button>
                </div>
                <div style="margin-top:10px; background:#f8fafc; border:1px solid #cbd5e1; border-radius:6px; padding:10px;">
                    <div style="font-size:12px; font-weight:bold; color:#475569; margin-bottom:6px;">💬 Bitácora / Chat (Al responder aquí se reactivará la alerta en el departamento):</div>
                    <pre style="margin:0 0 8px 0; white-space:pre-wrap; font-family:inherit; font-size:12px; color:#0f172a; max-height:130px; overflow-y:auto;">${chatTexto}</pre>
                    <div style="display:flex; gap:8px;">
                        <input type="text" id="respVentasEco_${o.Folio_OM}" placeholder="Escribe la aclaración de Ventas para el departamento..." style="flex:1; padding:7px; border:1px solid #cbd5e1; border-radius:6px; font-size:12px;">
                        <button type="button" class="btn" onclick="responderDudaDesdeVentas('${o.Folio_OM}')">💬 Responder y Reenviar a Depto</button>
                    </div>
                </div>
            </div>
        `;
    });

    html += `</div>`;
    zona.innerHTML = html;
}

async function responderDudaDesdeVentas(folioOM) {
    const input = document.getElementById(`respVentasEco_${folioOM}`);
    if (!input || !input.value.trim()) return alert("⚠️ Escribe tu respuesta antes de enviar.");
    mostrarCargando(true, "💬 Enviando respuesta de Ventas y notificando al departamento...");
    await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "mensaje_chat_eco",
            folioOM: folioOM,
            area: "Ventas",
            usuario: usuarioActual,
            mensaje: input.value.trim()
        })
    });
    await cargarOrdenes();
    mostrarCargando(false);
}

function formatearEstadoEcoVisual(om) {
    if (!om.Cambios_ECO || String(om.Cambios_ECO).trim() === "") return "-";
    const eco = parsearEco(om.Cambios_ECO);
    if (!eco) return String(om.Cambios_ECO);

    const nombresDepto = {
        CAD: "CAD",
        Ingenieria: "Ingeniería",
        Compras: "Compras",
        Planeacion: "Planeación",
        Produccion: "Producción"
    };

    const chips = (eco.requeridos || []).map(dep => {
        const resp = eco.respuestas ? eco.respuestas[dep] : null;
        const duda = eco.dudasPendientes ? eco.dudasPendientes[dep] : null;
        if (resp && resp.tipo === "APROBADO") {
            return `<span class="chip-ok" title="${resp.mensaje || 'Aprobado'}">✅ ${nombresDepto[dep] || dep}</span>`;
        }
        if (resp && resp.tipo === "RECHAZADO") {
            return `<span class="chip-rech" title="${resp.mensaje}">❌ ${nombresDepto[dep] || dep}</span>`;
        }
        if (duda) {
            return `<span class="chip-rech" title="${duda.mensaje}">❓ Duda ${nombresDepto[dep] || dep}</span>`;
        }
        return `<span class="chip-pend">⏳ ${nombresDepto[dep] || dep}</span>`;
    }).join(" ");

    const propInfo = eco.estado !== "CERRADO"
        ? `<div style="font-size:11px; color:#92400e; margin-top:3px;">Propuesta pendiente: <strong>${eco.propuestaCantidad || om.Cantidad_Piezas} pzas</strong> | Entrega: <strong>${eco.propuestaFecha || String(om.Fecha_Entrega).split("T")[0]}</strong></div>`
        : `<div style="font-size:11px; color:#166534; margin-top:3px;"><strong>✅ Cambios aplicados oficialmente</strong></div>`;

    return `
        <div style="margin-bottom:3px; color:#7f1d1d;"><strong>Rev.${eco.revision || 1} — Motivo:</strong> ${eco.motivo}</div>
        ${eco.detalleDiseno ? `<div style="font-size:12px; color:#1e293b; margin-bottom:3px;"><strong>Nuevo Diseño:</strong> ${eco.detalleDiseno}</div>` : ""}
        ${propInfo}
        <div style="margin:5px 0;">${chips}</div>
        <button type="button" onclick="abrirChatEcoVentas('${om.Folio_OM}')" style="background:#1e293b; color:white; border:none; padding:4px 8px; border-radius:4px; font-size:11px; cursor:pointer;">💬 Ver Bitácora / Responder (${(eco.chat || []).length})</button>
    `;
}

function renderizarTablaOrdenes(ordenes) {
    renderizarAlertasDudasVentas(ordenes);

    const tbody = document.getElementById("tablaOrdenes");
    if (!ordenes || ordenes.length === 0) {
        tbody.innerHTML = "<tr><td colspan='9'>No hay órdenes registradas aún.</td></tr>";
        return;
    }

    tbody.innerHTML = "";
    [...ordenes].reverse().forEach(om => {
        const esEco = String(om.Estado_General).includes("ECO");
        const tr = document.createElement("tr");
        if (esEco) {
            tr.style.backgroundColor = "#fee2e2";
            tr.style.borderLeft = "5px solid #dc2626";
        }
        tr.innerHTML = `
            <td><strong>${om.Folio_OM}</strong></td>
            <td>${om.Cliente}</td>
            <td style="white-space:pre-wrap;">${om.Proyecto_Descripcion}</td>
            <td><strong>${om.Cantidad_Piezas}</strong></td>
            <td>${om.Material_Cliente || "No"}</td>
            <td>${String(om.Fecha_Entrega).split("T")[0]}</td>
            <td><span class="badge ${esEco ? 'badge-eco' : ''}">${om.Estado_General}</span></td>
            <td>${formatearEstadoEcoVisual(om)}</td>
            <td style="white-space:nowrap;">
                <button type="button" class="btn-eco" onclick="abrirPanelEco('${om.Folio_OM}')">📢 Solicitar / Actualizar ECO</button>
            </td>
        `;
        tbody.appendChild(tr);
    });
}

function abrirPanelEco(folioOM) {
    const om = listaOrdenesCache.find(x => String(x.Folio_OM).trim() === String(folioOM).trim());
    if (!om) return;

    const panel = document.getElementById("panelEcoForm");
    panel.style.display = "block";
    document.getElementById("tituloPanelEco").textContent = `📢 Solicitud de Cambio de Cliente (ECO) — ${om.Folio_OM} (${om.Cliente})`;
    document.getElementById("ecoFolioOM").value = om.Folio_OM;
    document.getElementById("ecoMotivo").value = "";
    document.getElementById("ecoDetalleDiseno").value = "";
    document.getElementById("ecoNuevaCant").value = om.Cantidad_Piezas;
    document.getElementById("ecoNuevaFecha").value = String(om.Fecha_Entrega).split("T")[0];
    document.getElementById("ecoArchivosRef").value = "";
    panel.scrollIntoView({ behavior: "smooth" });
}

function cerrarPanelEco() {
    document.getElementById("panelEcoForm").style.display = "none";
}

document.getElementById("formEcoVentas").addEventListener("submit", async function (e) {
    e.preventDefault();
    const folioOM = document.getElementById("ecoFolioOM").value;
    const motivo = document.getElementById("ecoMotivo").value.trim();
    const detalleDiseno = document.getElementById("ecoDetalleDiseno").value.trim();
    const nuevaCant = document.getElementById("ecoNuevaCant").value;
    const nuevaFecha = document.getElementById("ecoNuevaFecha").value;
    const archivos = document.getElementById("ecoArchivosRef").files;

    const btn = document.getElementById("btnEnviarEco");
    btn.disabled = true;

    try {
        for (let i = 0; i < archivos.length; i++) {
            mostrarCargando(true, `📎 Subiendo referencia de cambio ${i + 1} de ${archivos.length}: ${archivos[i].name}...`);
            const fileObj = await archivoABase64(archivos[i]);
            const resUp = await fetch(API_URL, {
                method: "POST",
                body: JSON.stringify({
                    accion: "subir_archivo_diseno_individual",
                    folioOM: folioOM,
                    subcarpeta: "ECO_Referencias",
                    archivo: fileObj
                })
            });
            const dataUp = await resUp.json();
            if (!dataUp.exito) throw new Error(dataUp.error);
        }

        mostrarCargando(true, "📢 Enviando propuesta ECO a evaluación (sin alterar orden hasta aprobación)...");
        const res = await fetch(API_URL, {
            method: "POST",
            body: JSON.stringify({
                accion: "lanzar_eco_ventas",
                folioOM: folioOM,
                motivo: motivo,
                detalleDiseno: detalleDiseno,
                nuevaCantidad: nuevaCant,
                nuevaFecha: nuevaFecha,
                usuario: usuarioActual
            })
        });
        const data = await res.json();
        if (data.exito) {
            cerrarPanelEco();
            await cargarOrdenes();
            mostrarCargando(false);
            alert(`✅ Propuesta ECO enviada para ${folioOM}.\n\nLa orden conserva sus datos originales hasta que CAD/CAM e involucrados aprueben el cambio.`);
        } else {
            mostrarCargando(false);
            alert("❌ Error: " + (data.error || "Desconocido"));
        }
    } catch (err) {
        mostrarCargando(false);
        alert("⚠️ Error de conexión: " + err.message);
    } finally {
        btn.disabled = false;
    }
});

async function abrirChatEcoVentas(folioOM) {
    const om = listaOrdenesCache.find(x => String(x.Folio_OM).trim() === String(folioOM).trim());
    if (!om) return;
    const eco = parsearEco(om.Cambios_ECO);
    if (!eco) return;

    const historial = (eco.chat || []).join("\n");
    const respuesta = prompt(`💬 BITÁCORA DE CAMBIO (ECO) — ${om.Folio_OM}\n\n${historial}\n\n----------------------------------------\nEscribe un mensaje de respuesta para los departamentos (o Cancelar para cerrar):`);
    if (!respuesta || respuesta.trim() === "") return;

    mostrarCargando(true, "💬 Enviando mensaje a la bitácora ECO...");
    await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "mensaje_chat_eco",
            folioOM: om.Folio_OM,
            area: "Ventas",
            usuario: usuarioActual,
            mensaje: respuesta.trim()
        })
    });
    await cargarOrdenes();
    mostrarCargando(false);
}

async function cargarOrdenes() {
    const tbody = document.getElementById("tablaOrdenes");
    try {
        const res = await fetch(`${API_URL}?tabla=ordenes&t=${Date.now()}`, { cache: "no-store" });
        const ordenes = await res.json();
        if (ordenes.error) throw new Error(ordenes.error);

        listaOrdenesCache = ordenes;
        renderizarTablaOrdenes(listaOrdenesCache);
    } catch (e) {
        tbody.innerHTML = "<tr><td colspan='9'>⚠️ Error al cargar órdenes: " + e.message + "</td></tr>";
    }
}

document.getElementById("formOrden").addEventListener("submit", async function (e) {
    e.preventDefault();
    const btn = document.getElementById("btnGuardar");
    btn.disabled = true;
    mostrarCargando(true, "⏳ Guardando Orden de Maquinado y generando Ticket CAD...");

    const payload = {
        accion: "crear_orden_maquinado",
        cliente: document.getElementById("cliente").value.trim(),
        cantidad: document.getElementById("cantidad").value,
        fechaEntrega: document.getElementById("fechaEntrega").value,
        descripcion: document.getElementById("descripcion").value.trim(),
        materialCliente: document.getElementById("chkMaterialCliente").checked,
        usuario: usuarioActual
    };

    try {
        const res = await fetch(API_URL, {
            method: "POST",
            body: JSON.stringify(payload)
        });
        const data = await res.json();

        if (data.exito) {
            const archivosRef = document.getElementById("archivosOrdenVentas").files;
            for (let i = 0; i < archivosRef.length; i++) {
                mostrarCargando(true, `📎 Subiendo referencia ${i + 1} de ${archivosRef.length}: ${archivosRef[i].name}...`);
                const fileObj = await archivoABase64(archivosRef[i]);
                await fetch(API_URL, {
                    method: "POST",
                    body: JSON.stringify({
                        accion: "subir_archivo_diseno_individual",
                        folioOM: data.folioOM,
                        subcarpeta: "Referencias_Ventas",
                        archivo: fileObj
                    })
                });
            }

            if (data.ordenCreada) {
                listaOrdenesCache.push(data.ordenCreada);
                renderizarTablaOrdenes(listaOrdenesCache);
            } else {
                await cargarOrdenes();
            }
            document.getElementById("formOrden").reset();
            mostrarCargando(false);
            alert(`✅ Orden creada con éxito!\n\nFolio Orden: ${data.folioOM}\nTicket CAD generado: ${data.idTicket}${archivosRef.length > 0 ? `\nReferencias subidas: ${archivosRef.length} archivo(s)` : ""}`);
        } else {
            mostrarCargando(false);
            alert("❌ Error: " + data.error);
        }
    } catch (err) {
        mostrarCargando(false);
        alert("⚠️ Error de conexión: " + err.message);
    } finally {
        btn.disabled = false;
    }
});

cargarOrdenes();