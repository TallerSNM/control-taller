const usuarioActual = JSON.parse(sessionStorage.getItem("sesionTaller")).nombre;
let dataTallerCache = null;
let reqActivaSobrante = null;
let reqActivaRecepcion = null;
let omActivaProgramar = null;
let omActivaPiso = null;
let pasosOmActivaCache = [];
let reqsOmActivaCache = [];

async function descargarArchivoDirectoPlan(fileId) {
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

async function descargarPorUrlPlan(url) {
    const match = String(url || "").match(/[-\w]{25,}/);
    if (!match) return alert("⚠️ Archivo no disponible.");
    await descargarArchivoDirectoPlan(match[0]);
}

async function cargarPlaneacion() {
    try {
        dataTallerCache = await cargarTodoTaller(true);
        mostrarBannerEcoGlobal(dataTallerCache.ordenes, "Planeacion", usuarioActual, cargarPlaneacion);
        renderizarSobrantes();
        renderizarRecepcion();
        renderizarOrdenesPlaneacion();
    } catch (e) {
        alert("⚠️ Error cargando planeación: " + e.message);
    }
}

function renderizarSobrantes() {
    const tbody = document.getElementById("tablaSobrantes");
    const pendientes = dataTallerCache.requisiciones.filter(r => r.Estado_Material === "Por Revisar Sobrante (Planeación)");
    if (pendientes.length === 0) {
        tbody.innerHTML = "<tr><td colspan='7'>✅ No hay requisiciones pendientes de revisión de sobrante.</td></tr>";
        return;
    }
    tbody.innerHTML = "";
    pendientes.forEach(r => {
        tbody.innerHTML += `
            <tr>
                <td><strong>${r.ID_Req}</strong></td>
                <td>${r.Folio_OM}</td>
                <td><strong>${r.Material}</strong></td>
                <td>${r.Medidas_Bruto}</td>
                <td><strong>${r.Cantidad}</strong></td>
                <td style="font-size:12px;">${r.Comentarios || "-"}</td>
                <td style="white-space:nowrap;">
                    <button class="btn btn-verde" onclick='abrirModalSobrante(${JSON.stringify(r)})'>♻️ Usar Sobrante</button>
                    <button class="btn" onclick="mandarTodoACompras('${r.ID_Req}')">🛒 Comprar Todo</button>
                </td>
            </tr>
        `;
    });
}

function abrirModalSobrante(req) {
    reqActivaSobrante = req;
    document.getElementById("panelSobrante").style.display = "block";
    document.getElementById("tituloSobrante").textContent = `Asignar Sobrante para ${req.ID_Req} (${req.Material} - Total pedido: ${req.Cantidad})`;
    document.getElementById("sobCantidad").max = req.Cantidad;
    document.getElementById("sobCantidad").value = req.Cantidad;
    document.getElementById("sobRack").value = "";
    document.getElementById("panelSobrante").scrollIntoView({ behavior: "smooth" });
}

document.getElementById("formSobrante").addEventListener("submit", async function (e) {
    e.preventDefault();
    const btn = document.getElementById("btnConfirmarSobrante");
    btn.disabled = true;
    btn.textContent = "Generando etiqueta...";

    const res = await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "decidir_sobrante_planeacion",
            idReq: reqActivaSobrante.ID_Req,
            usarSobrante: true,
            cantidadSobrante: document.getElementById("sobCantidad").value,
            ubicacionRack: document.getElementById("sobRack").value.trim()
        })
    });
    const data = await res.json();
    if (data.exito) {
        let msg = `✅ Etiqueta generada: ${data.folioEtiqueta}. Material reservado en rack.`;
        if (data.restoACompras > 0) msg += `\n🛒 Se generó requisición automática a Compras por las ${data.restoACompras} piezas faltantes.`;
        alert(msg);
        document.getElementById("panelSobrante").style.display = "none";
        invalidarCacheMemoriaLocal();
        await cargarPlaneacion();
    }
    btn.disabled = false;
    btn.textContent = "🏷️ Generar Etiqueta y Reservar";
});

async function mandarTodoACompras(idReq) {
    if (!confirm(`¿Confirmas que no hay sobrante disponible y autorizas la compra total de ${idReq}?`)) return;
    await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({ accion: "decidir_sobrante_planeacion", idReq: idReq, usarSobrante: false })
    });
    alert(`🛒 ${idReq} liberada a Compras.`);
    invalidarCacheMemoriaLocal();
    await cargarPlaneacion();
}

function renderizarRecepcion() {
    const tbody = document.getElementById("tablaRecepcion");
    const estadosRecepcion = [
        "Espera Material Cliente",
        "Autorizado Compras",
        "En Cotización / Compra",
        "Ordenado a Proveedor",
        "Recibido Parcial en Rack"
    ];
    const lista = dataTallerCache.requisiciones.filter(r => estadosRecepcion.includes(r.Estado_Material));

    if (lista.length === 0) {
        tbody.innerHTML = "<tr><td colspan='8'>✅ No hay materiales pendientes de recepción física.</td></tr>";
        return;
    }

    tbody.innerHTML = "";
    lista.forEach(r => {
        const recibido = Number(r.Cantidad_Recibida || 0);
        const total = Number(r.Cantidad);
        const faltante = total - recibido;
        const esParcial = recibido > 0;

        tbody.innerHTML += `
            <tr>
                <td><strong>${r.ID_Req}</strong></td>
                <td>${r.Folio_OM}</td>
                <td><span class="badge ${r.Origen_Material === 'Material Cliente' ? 'bg-rack' : 'bg-rev'}">${r.Origen_Material || 'Compra'}</span></td>
                <td><strong>${r.Material}</strong><br><small>${r.Medidas_Bruto}</small></td>
                <td><strong>${recibido} de ${total}</strong></td>
                <td><span class="badge ${esParcial ? 'bg-parcial' : 'bg-rev'}">${r.Estado_Material}</span></td>
                <td style="font-size:12px;">${r.Ubicacion_Rack || "-"}</td>
                <td><button class="btn btn-verde" onclick='abrirModalRecepcion(${JSON.stringify(r)}, ${faltante})'>📥 Ingresar a Rack</button></td>
            </tr>
        `;
    });
}

function abrirModalRecepcion(req, faltante) {
    reqActivaRecepcion = req;
    document.getElementById("panelRecepcion").style.display = "block";
    document.getElementById("tituloRecepcion").textContent = `Ingreso Físico a Rack: ${req.ID_Req} — ${req.Material} (Faltan ${faltante} pzas)`;
    document.getElementById("recCantidad").max = faltante;
    document.getElementById("recCantidad").value = faltante;
    document.getElementById("recRack").value = "";
    document.getElementById("panelRecepcion").scrollIntoView({ behavior: "smooth" });
}

document.getElementById("formRecepcion").addEventListener("submit", async function (e) {
    e.preventDefault();
    const btn = document.getElementById("btnConfirmarRecepcion");
    btn.disabled = true;
    btn.textContent = "Etiquetando...";

    const res = await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "ingreso_material_rack_planeacion",
            idReq: reqActivaRecepcion.ID_Req,
            cantidadRecibida: document.getElementById("recCantidad").value,
            ubicacionRack: document.getElementById("recRack").value.trim()
        })
    });
    const data = await res.json();
    if (data.exito) {
        alert(`✅ Ingreso registrado con etiqueta: ${data.folioEtiqueta}\nEstado: ${data.estadoFinal} (${data.acumulado} de ${data.total} pzas).`);
        document.getElementById("panelRecepcion").style.display = "none";
        invalidarCacheMemoriaLocal();
        await cargarPlaneacion();
    }
    btn.disabled = false;
    btn.textContent = "🏷️ Etiquetar e Ingresar";
});

function renderizarOrdenesPlaneacion() {
    const tbody = document.getElementById("tablaOrdenesPlan");
    const activas = dataTallerCache.ordenes.filter(o =>
        o.Estado_General.includes("Planeación") || o.Estado_General.includes("Producción")
    );

    if (activas.length === 0) {
        tbody.innerHTML = "<tr><td colspan='8'>No hay órdenes listas para programación o en piso.</td></tr>";
        return;
    }

    tbody.innerHTML = "";
    activas.reverse().forEach(o => {
        const reqsOm = dataTallerCache.requisiciones.filter(r => r.Folio_OM === o.Folio_OM);
        const resumenMat = reqsOm.map(r => `${r.ID_Req}: ${r.Cantidad_Recibida || 0}/${r.Cantidad} (${r.Folio_Etiqueta || 'Sin etiq.'})`).join("<br>") || "Sin reqs";
        const tieneAlgoEnRack = reqsOm.some(r => Number(r.Cantidad_Recibida || 0) > 0);
        const enPiso = String(o.Estado_General).includes("Producción");

        const tck = (dataTallerCache.tickets_cad || []).find(t => String(t.Folio_OM).trim() === String(o.Folio_OM).trim());
        const folioDis = tck && tck.Folio_Diseno ? `<div style="margin-top:3px;"><span class="badge" style="background:#ccfbf1;color:#115e59;">📁 ${tck.Folio_Diseno}</span></div>` : "";

        const tieneParo = String(o.Programacion_Taller || "").includes("SOPORTE URGENTE");
        const tieneReworkListo = String(o.Programacion_Taller || "").includes("RETRABAJO LISTO");

        const tr = document.createElement("tr");
        if (tieneParo) tr.style.backgroundColor = "#fef2f2";

        tr.innerHTML = `
            <td><strong>${o.Folio_OM}</strong>${folioDis}</td>
            <td><strong>${o.Cliente}</strong><br><small>${o.Proyecto_Descripcion}</small></td>
            <td><strong>${o.Cantidad_Piezas}</strong></td>
            <td>${String(o.Fecha_Entrega).split("T")[0]}</td>
            <td style="font-size:12px;">${resumenMat}</td>
            <td style="font-size:12px;">${o.Avance_Produccion || "0 buenas / 0 scrap"}</td>
            <td>
                <span class="badge ${enPiso ? 'bg-prod' : 'bg-rev'}">${o.Estado_General}</span>
                ${tieneParo ? '<div style="margin-top:3px;"><span class="badge" style="background:#fee2e2;color:#991b1b;">🚨 PARO MÁQUINA</span></div>' : ''}
                ${tieneReworkListo ? '<div style="margin-top:3px;"><span class="badge bg-rack">⚡ RETRABAJO LISTO</span></div>' : ''}
            </td>
            <td style="white-space:nowrap;">
                <button class="btn ${tieneAlgoEnRack ? 'btn-verde' : 'btn-naranja'}" onclick='abrirModalProgramar(${JSON.stringify(o)})'>📅 Asignar Máquina</button>
                ${enPiso ? ` <button class="btn" onclick='abrirEjecucionPiso(${JSON.stringify(o)})'>🏭 Piso / Planos / Scrap</button>` : ''}
            </td>
        `;
        tbody.appendChild(tr);
    });
}

function abrirModalProgramar(om) {
    omActivaProgramar = om;
    document.getElementById("panelProgramar").style.display = "block";
    document.getElementById("tituloProgramar").textContent = `Programar en Máquina: ${om.Folio_OM} — ${om.Cliente}`;
    document.getElementById("panelProgramar").scrollIntoView({ behavior: "smooth" });
}

async function guardarProgramacion() {
    const maq = document.getElementById("txtMaquina").value.trim();
    const fecha = document.getElementById("txtFechaInicio").value;
    const notas = document.getElementById("txtNotasPlan").value.trim();
    const estado = document.getElementById("selTipoLib").value;

    if (!maq || !fecha) return alert("⚠️ Indica la máquina y la fecha de inicio.");

    const btn = document.getElementById("btnGuardarProg");
    btn.disabled = true;
    btn.textContent = "Liberando...";

    const detalle = `Máquina: ${maq} | Inicio: ${fecha}${notas ? ` | ${notas}` : ""}`;
    await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "programar_orden_planeacion",
            folioOM: omActivaProgramar.Folio_OM,
            nuevoEstado: estado,
            detalleProgramacion: detalle
        })
    });

    alert(`🚀 Orden ${omActivaProgramar.Folio_OM} liberada (${estado}) en ${maq}.`);
    document.getElementById("panelProgramar").style.display = "none";
    btn.disabled = false;
    btn.textContent = "🚀 Liberar Orden a Piso";
    invalidarCacheMemoriaLocal();
    await cargarPlaneacion();
}

// --- EJECUCIÓN EN PISO, PLANOS, SOPORTE URGENTE Y SCRAP ---
async function abrirEjecucionPiso(om) {
    omActivaPiso = om;
    const tck = (dataTallerCache.tickets_cad || []).find(t => String(t.Folio_OM).trim() === String(om.Folio_OM).trim());
    const folioDis = tck && tck.Folio_Diseno ? String(tck.Folio_Diseno).trim() : "";

    document.getElementById("panelEjecucionPiso").style.display = "block";
    document.getElementById("boxSoporteUrgente").style.display = "none";
    document.getElementById("cajaReposicionScrap").style.display = "none";
    document.getElementById("txtBuenasPiso").value = "0";
    document.getElementById("txtScrapPiso").value = "0";
    document.getElementById("txtNotasPiso").value = "";
    document.getElementById("tituloOmPiso").textContent = `${om.Folio_OM} — ${om.Cliente} (${om.Proyecto_Descripcion})${folioDis ? ` | Diseño PDM: ${folioDis}` : ""}`;

    // Material etiquetado en rack
    reqsOmActivaCache = dataTallerCache.requisiciones.filter(r => r.Folio_OM === om.Folio_OM);
    const tbodyMat = document.getElementById("tablaMatPiso");
    tbodyMat.innerHTML = reqsOmActivaCache.length ? "" : "<tr><td colspan='5'>Sin material registrado en rack.</td></tr>";
    reqsOmActivaCache.forEach(m => {
        tbodyMat.innerHTML += `
            <tr>
                <td><strong>${m.Folio_Etiqueta || "Pendiente"}</strong></td>
                <td>${m.Material}</td>
                <td>${m.Medidas_Bruto}</td>
                <td>${m.Cantidad_Recibida || 0} de ${m.Cantidad}</td>
                <td>${m.Ubicacion_Rack || "-"}</td>
            </tr>
        `;
    });

    // Ruta de Fabricación (CNC, Convencional, Manual + Material ligado)
    pasosOmActivaCache = dataTallerCache.operaciones_cam.filter(p => p.Folio_OM === om.Folio_OM);
    const tbodyCam = document.getElementById("tablaCamPiso");
    tbodyCam.innerHTML = pasosOmActivaCache.length ? "" : "<tr><td colspan='7'>Sin operaciones registradas.</td></tr>";
    pasosOmActivaCache.forEach(p => {
        const tipoOp = p.Tipo_Operacion || "CNC";
        const reqMat = reqsOmActivaCache.find(x => String(x.ID_Req).trim() === String(p.ID_Req_Material || "").trim());
        const matTxt = reqMat
            ? `<span class="badge bg-rack">📦 ${reqMat.ID_Req} (${reqMat.Folio_Etiqueta || 'Sin etiq.'}) - ${reqMat.Material}</span>`
            : `<span style="color:#64748b; font-size:12px;">Paso anterior</span>`;

        const btnDoc1 = p.Archivo_Hoja_Taller
            ? `<button type="button" class="btn" onclick="descargarPorUrlPlan('${p.Archivo_Hoja_Taller}')">${tipoOp === 'CNC' ? '📄 Descargar Hoja' : '📐 Descargar Plano/Ref'}</button>`
            : `<span style="color:#64748b; font-size:12px;">Sin plano (${tipoOp})</span>`;
        const btnDoc2 = (tipoOp === "CNC" && p.Archivo_Programa_NC)
            ? `<button type="button" class="btn btn-verde" onclick="descargarPorUrlPlan('${p.Archivo_Programa_NC}')">⚙️ Descargar NC</button>`
            : `<span style="color:#64748b; font-size:12px;">N/A (${tipoOp})</span>`;

        tbodyCam.innerHTML += `
            <tr>
                <td><strong>[${tipoOp}]</strong> ${p.Pieza}</td>
                <td>Paso ${p.Numero_Paso}</td>
                <td>${matTxt}</td>
                <td>${btnDoc1}</td>
                <td>${btnDoc2}</td>
                <td>${p.Tiempo_Estimado_Min} min</td>
                <td>${p.Comentarios || "-"}</td>
            </tr>
        `;
    });

    // Llenar selectores de soporte urgente y reposición de scrap
    const optsPasos = pasosOmActivaCache.length
        ? pasosOmActivaCache.map(p => `<option value="Paso ${p.Numero_Paso} - ${p.Pieza} (${p.Tipo_Operacion || 'CNC'})">Paso ${p.Numero_Paso} - ${p.Pieza} (${p.Tipo_Operacion || 'CNC'})</option>`).join("")
        : `<option value="Paso 1 - General">Paso 1 - General</option>`;
    document.getElementById("urgPasoAfectado").innerHTML = optsPasos;
    document.getElementById("scrapPasoSelect").innerHTML = optsPasos;

    document.getElementById("scrapMaterialSelect").innerHTML = reqsOmActivaCache.length
        ? reqsOmActivaCache.map(r => `<option value="${r.ID_Req}">${r.ID_Req}: ${r.Material} (${r.Medidas_Bruto})</option>`).join("")
        : `<option value="">-- Sin requisición previa --</option>`;

    document.getElementById("panelEjecucionPiso").scrollIntoView({ behavior: "smooth" });

    // Cargar archivos técnicos + programas temporales de retrabajo
    const boxPlanos = document.getElementById("archivosPlanosPiso");
    boxPlanos.innerHTML = "⏳ Cargando planos y programas...";

    const resUnif = await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "listar_archivos_paquete_completo",
            folioDiseno: folioDis,
            folioOM: om.Folio_OM
        })
    });
    const dataUnif = await resUnif.json();
    let htmlArchivos = "";

    const reworks = (dataUnif.archivosOM || []).filter(a => a.carpeta === "_Retrabajos_Temporales");
    if (reworks.length > 0) {
        htmlArchivos += `<div style="background:#fef3c7; border:2px solid #d97706; padding:10px; border-radius:8px; margin-bottom:10px;">
            <strong style="color:#92400e;">⚡ PROGRAMAS TEMPORALES DE RETRABAJO (1 USO - SOPORTE URGENTE CAD):</strong><br>` +
            reworks.map(a => `<button type="button" class="btn btn-naranja" style="margin:4px 6px 0 0;" onclick="descargarArchivoDirectoPlan('${a.id}')">⚡ Descargar ${a.nombre}</button>`).join("") +
            `</div>`;
    }

    if (folioDis) {
        const archDis = dataUnif.archivosDiseno || [];
        const planos = archDis.filter(a => a.subcarpeta === "PLANOS");
        const post = archDis.filter(a => a.subcarpeta === "POSTPROCESADOS");
        const otros = archDis.filter(a => a.subcarpeta === "OTROS");

        htmlArchivos += `<div><strong>📁 Archivos del Diseño Aprobado (${folioDis}) — Descarga Directa:</strong>`;
        if (planos.length > 0) {
            htmlArchivos += `<div style="margin-top:6px;"><strong>📐 PLANOS:</strong> ` +
                planos.map(a => `<button type="button" class="btn" style="margin:2px 4px; padding:5px 10px;" onclick="descargarArchivoDirectoPlan('${a.id}')">⬇️ ${a.nombre}</button>`).join("") +
                `</div>`;
        }
        if (post.length > 0) {
            htmlArchivos += `<div style="margin-top:6px;"><strong>⚙️ POSTPROCESADOS (Hojas / NC):</strong> ` +
                post.map(a => `<button type="button" class="btn btn-verde" style="margin:2px 4px; padding:5px 10px;" onclick="descargarArchivoDirectoPlan('${a.id}')">⬇️ ${a.nombre}</button>`).join("") +
                `</div>`;
        }
        if (otros.length > 0) {
            htmlArchivos += `<div style="margin-top:6px;"><strong>📎 OTROS / REFERENCIAS:</strong> ` +
                otros.map(a => `<button type="button" class="btn btn-gris" style="margin:2px 4px; padding:5px 10px;" onclick="descargarArchivoDirectoPlan('${a.id}')">⬇️ ${a.nombre}</button>`).join("") +
                `</div>`;
        }
        htmlArchivos += `</div>`;
    }

    const listaOm = (dataUnif.archivosOM || []).filter(a => a.carpeta !== "CAM_Hojas_NC" && a.carpeta !== "_Retrabajos_Temporales");
    if (listaOm.length > 0) {
        htmlArchivos += `<div style="margin-top:8px;"><strong>📐 Documentos Adjuntos de la Orden (${om.Folio_OM}):</strong><br>` +
            listaOm.map(a => `<button type="button" class="btn btn-gris" style="margin:4px 6px 0 0;" onclick="descargarArchivoDirectoPlan('${a.id}')">⬇️ ${a.nombre} (${a.carpeta})</button>`).join("") +
            `</div>`;
    }

    boxPlanos.innerHTML = htmlArchivos || "📐 Sin planos adjuntos en esta carpeta.";
}

function abrirModalSoporteUrgente() {
    document.getElementById("boxSoporteUrgente").style.display = "block";
    document.getElementById("urgDetalle").value = "";
}

async function enviarSolicitudUrgenteMaquina() {
    if (!omActivaPiso) return;
    const pasoInfo = document.getElementById("urgPasoAfectado").value;
    const motivo = document.getElementById("urgMotivo").value;
    const detalle = document.getElementById("urgDetalle").value.trim();
    if (!detalle) return alert("⚠️ Describe qué sucedió en la máquina para que CAD/CAM prepare el programa temporal.");

    const tck = (dataTallerCache.tickets_cad || []).find(t => String(t.Folio_OM).trim() === String(omActivaPiso.Folio_OM).trim());
    const folioDis = tck && tck.Folio_Diseno ? String(tck.Folio_Diseno).trim() : "";

    const btn = document.getElementById("btnEnviarUrgente");
    btn.disabled = true;
    btn.textContent = "Enviando alerta...";

    try {
        const res = await fetch(API_URL, {
            method: "POST",
            body: JSON.stringify({
                accion: "solicitar_soporte_urgente_maquina",
                folioOM: omActivaPiso.Folio_OM,
                folioDiseno: folioDis,
                pasoInfo: pasoInfo,
                motivo: motivo,
                detalle: detalle,
                solicitante: usuarioActual
            })
        });
        const data = await res.json();
        if (data.exito) {
            alert(`🚨 Alerta enviada a CAD/CAM (${data.idTicket}). En cuanto liberen el programa temporal aparecerá aquí arriba para descarga directa.`);
            document.getElementById("boxSoporteUrgente").style.display = "none";
            invalidarCacheMemoriaLocal();
            await cargarPlaneacion();
        }
    } finally {
        btn.disabled = false;
        btn.textContent = "🚨 Enviar Alerta Inmediata a CAD/CAM";
    }
}

function toggleCajaReposicionScrap() {
    const scrap = Number(document.getElementById("txtScrapPiso").value || 0);
    document.getElementById("cajaReposicionScrap").style.display = scrap > 0 ? "block" : "none";
}

async function solicitarReposicionScrapPiso() {
    if (!omActivaPiso) return;
    const scrapCant = Number(document.getElementById("txtScrapPiso").value || 0);
    if (scrapCant <= 0) return alert("⚠️ Indica primero cuántas piezas de scrap hubo.");

    const idReqSel = document.getElementById("scrapMaterialSelect").value;
    const reqObj = reqsOmActivaCache.find(r => String(r.ID_Req).trim() === String(idReqSel).trim());
    const pasoInfo = document.getElementById("scrapPasoSelect").value;
    const motivo = document.getElementById("scrapMotivoInput").value.trim();

    if (!reqObj) return alert("⚠️ Selecciona el material a reponer.");
    if (!motivo) return alert("⚠️ Escribe el motivo del scrap.");

    const btn = document.getElementById("btnPedirReposicionScrap");
    btn.disabled = true;
    btn.textContent = "Generando reposición...";

    try {
        const res = await fetch(API_URL, {
            method: "POST",
            body: JSON.stringify({
                accion: "solicitar_reposicion_scrap",
                folioOM: omActivaPiso.Folio_OM,
                pasoInfo: pasoInfo,
                material: reqObj.Material,
                medidas: reqObj.Medidas_Bruto,
                cantidadScrap: scrapCant,
                motivo: motivo,
                usuario: usuarioActual
            })
        });
        const data = await res.json();
        if (data.exito) {
            alert(`✅ Requisición de reposición ${data.idReq} creada por ${scrapCant} pzas de ${reqObj.Material}.\n\nYa aparece arriba en "1. Filtro de Sobrantes de Taller" para revisar sobrante o mandar directo a Compras sin regresar a CAD/CAM.`);
            document.getElementById("scrapMotivoInput").value = "";
            invalidarCacheMemoriaLocal();
            await cargarPlaneacion();
        }
    } finally {
        btn.disabled = false;
        btn.textContent = "🔄 Generar Requisición de Reposición";
    }
}

async function guardarReporteAvancePiso() {
    if (!omActivaPiso) return;
    const buenas = document.getElementById("txtBuenasPiso").value;
    const scrap = document.getElementById("txtScrapPiso").value;
    const notas = document.getElementById("txtNotasPiso").value.trim();
    const estado = document.getElementById("selEstadoPiso").value;

    if (buenas === "" || scrap === "") return alert("⚠️ Captura piezas buenas y scrap.");

    const btn = document.getElementById("btnGuardarAvancePiso");
    btn.disabled = true;
    btn.textContent = "Guardando avance...";

    try {
        const res = await fetch(API_URL, {
            method: "POST",
            body: JSON.stringify({
                accion: "reportar_avance_produccion",
                folioOM: omActivaPiso.Folio_OM,
                piezasBuenas: buenas,
                piezasScrap: scrap,
                notas: notas,
                nuevoEstado: estado,
                operador: usuarioActual
            })
        });
        const data = await res.json();
        if (data.exito) {
            alert(`✅ Avance registrado para ${omActivaPiso.Folio_OM}.`);
            document.getElementById("panelEjecucionPiso").style.display = "none";
            omActivaPiso = null;
            invalidarCacheMemoriaLocal();
            await cargarPlaneacion();
        }
    } catch (e) {
        alert("⚠️ Error: " + e.message);
    } finally {
        btn.disabled = false;
        btn.textContent = "💾 Guardar Reporte de Avance";
    }
}

cargarPlaneacion();