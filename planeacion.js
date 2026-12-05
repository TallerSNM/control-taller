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
    document.getElementById("modalSobrante").style.display = "flex";
    document.getElementById("tituloSobrante").textContent = `♻️ Asignar Sobrante: ${req.ID_Req} (${req.Material} - Pedido: ${req.Cantidad})`;
    document.getElementById("sobCantidad").max = req.Cantidad;
    document.getElementById("sobCantidad").value = req.Cantidad;
    document.getElementById("sobRack").value = "";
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
            ubicacionRack: document.getElementById("sobRack").value.trim(),
            usuario: usuarioActual
        })
    });
    const data = await res.json();
    if (data.exito) {
        let msg = `✅ Etiqueta generada: ${data.folioEtiqueta}. Material reservado.`;
        if (data.restoACompras > 0) msg += `\n🛒 Se generó requisición automática a Compras por las ${data.restoACompras} piezas faltantes.`;
        alert(msg);
        document.getElementById("modalSobrante").style.display = "none";
        await cargarPlaneacion();
    }
    btn.disabled = false;
    btn.textContent = "🏷️ Generar Etiqueta y Reservar";
});

async function mandarTodoACompras(idReq) {
    if (!confirm(`¿Confirmas que no hay sobrante disponible y autorizas la compra total de ${idReq}?`)) return;
    await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({ accion: "decidir_sobrante_planeacion", idReq: idReq, usarSobrante: false, usuario: usuarioActual })
    });
    alert(`🛒 ${idReq} liberada a Compras.`);
    await cargarPlaneacion();
}

function renderizarRecepcion() {
    const tbody = document.getElementById("tablaRecepcion");
    const estadosVisibles = [
        "Espera Material Cliente",
        "Autorizado Compras",
        "En Cotización / Compra",
        "Ordenado a Proveedor",
        "Recibido Parcial en Rack",
        "En Rack Producción",
        "En Proceso en Máquina"
    ];
    const lista = dataTallerCache.requisiciones.filter(r => estadosVisibles.includes(r.Estado_Material));

    if (lista.length === 0) {
        tbody.innerHTML = "<tr><td colspan='8'>✅ No hay materiales activos en tránsito o rack.</td></tr>";
        return;
    }

    tbody.innerHTML = "";
    lista.reverse().forEach(r => {
        const recibido = Number(r.Cantidad_Recibida || 0);
        const total = Number(r.Cantidad);
        const faltante = total - recibido;
        const est = String(r.Estado_Material || "");

        const puedeIngresarRack = (
            est === "Ordenado a Proveedor" ||
            est === "Recibido Parcial en Rack" ||
            est === "Espera Material Cliente"
        );

        const puedeRecuperarACompras = (
            est === "Autorizado Compras" ||
            est === "En Cotización / Compra"
        );

        const esSobranteRevertible = (
            est === "En Rack Producción" &&
            String(r.Origen_Material || "").includes("Sobrante")
        );

        let botonesAccion = "";
        if (puedeIngresarRack && faltante > 0) {
            botonesAccion += `<button class="btn btn-verde" onclick='abrirModalRecepcion(${JSON.stringify(r)}, ${faltante})'>📥 Ingresar a Rack</button> `;
        }
        if (puedeRecuperarACompras) {
            botonesAccion += `<button class="btn btn-naranja" onclick="recuperarCompraASobrante('${r.ID_Req}')">♻️ Recuperar (Hay Sobrante)</button> `;
        }
        if (esSobranteRevertible) {
            botonesAccion += `<button class="btn btn-rojo" onclick="revertirSobranteACompras('${r.ID_Req}')">↩️ No había sobrante -> Compras</button> `;
        }
        if (r.Folio_Etiqueta) {
            botonesAccion += `<button class="btn btn-oscuro" onclick='imprimirEtiquetaRack(${JSON.stringify(r)})' title="Listo para impresora térmica o normal">🏷️ Etiqueta</button> `;
        }
        if (!botonesAccion) {
            botonesAccion = `<span style="color:#64748b; font-size:12px;">⏳ Esperando orden a proveedor</span>`;
        }

        tbody.innerHTML += `
            <tr>
                <td><strong>${r.ID_Req}</strong></td>
                <td>${r.Folio_OM}</td>
                <td><span class="badge ${r.Origen_Material === 'Material Cliente' ? 'bg-rack' : 'bg-rev'}">${r.Origen_Material || 'Compra'}</span></td>
                <td><strong>${r.Material}</strong><br><small>${r.Medidas_Bruto}</small></td>
                <td><strong>${recibido} de ${total}</strong></td>
                <td><span class="badge ${est.includes('Rack') || est.includes('Máquina') ? 'bg-rack' : (est.includes('Ordenado') ? 'bg-prod' : 'bg-rev')}">${est}</span></td>
                <td style="font-size:12px;">${r.Ubicacion_Rack || "-"}</td>
                <td style="white-space:nowrap;">${botonesAccion}</td>
            </tr>
        `;
    });
}

function imprimirEtiquetaRack(req) {
    const etiq = String(req.Folio_Etiqueta || "SIN-ETIQUETA").split(",")[0].trim();
    const win = window.open("", "_blank", "width=550,height=420");
    win.document.write(`
        <!DOCTYPE html>
        <html lang="es">
        <head>
            <meta charset="UTF-8">
            <title>Etiqueta Rack - ${etiq}</title>
            <script src="https://cdn.jsdelivr.net/npm/jsbarcode@3.11.6/dist/JsBarcode.all.min.js"><\/script>
            <style>
                body { font-family: Arial, sans-serif; padding: 20px; text-align: center; }
                .etiqueta { border: 3px solid #000; border-radius: 10px; padding: 16px; max-width: 400px; margin: auto; }
                h2 { margin: 0 0 4px 0; font-size: 20px; }
                .meta { font-size: 13px; text-align: left; margin-top: 10px; border-top: 1px dashed #333; padding-top: 8px; line-height: 1.5; }
                @media print { .no-print { display: none; } }
            </style>
        </head>
        <body>
            <div class="no-print" style="margin-bottom:14px;">
                <button onclick="window.print()" style="padding:8px 18px; background:#0f172a; color:white; border:none; border-radius:6px; font-weight:bold; cursor:pointer;">🖨️ Imprimir Etiqueta</button>
            </div>
            <div class="etiqueta">
                <h2>IDENTIFICACIÓN DE MATERIAL</h2>
                <svg id="barcodeMat"></svg>
                <div class="meta">
                    <strong>Orden (OM):</strong> ${req.Folio_OM} &nbsp;|&nbsp; <strong>Req:</strong> ${req.ID_Req}<br>
                    <strong>Material:</strong> ${req.Material}<br>
                    <strong>Medidas:</strong> ${req.Medidas_Bruto}<br>
                    <strong>Cantidad:</strong> ${req.Cantidad_Recibida || req.Cantidad} pzas<br>
                    <strong>Ubicación:</strong> ${req.Ubicacion_Rack || "Rack General"}
                </div>
            </div>
            <script>
                JsBarcode("#barcodeMat", "${etiq}", { format: "CODE128", width: 2, height: 55, displayValue: true, fontSize: 16 });
            <\/script>
        </body>
        </html>
    `);
    win.document.close();
}

async function recuperarCompraASobrante(idReq) {
    if (!confirm(`♻️ ¿Encontraste sobrante en taller para ${idReq}?\n\nComo Compras aún no lo ordena a proveedor, se regresará a "Filtro de Sobrantes" para que lo etiquetes.`)) return;
    const res = await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({ accion: "recuperar_compra_a_sobrante", idReq, usuario: usuarioActual })
    });
    const data = await res.json();
    if (!data.exito) alert("❌ " + data.error);
    await cargarPlaneacion();
}

async function revertirSobranteACompras(idReq) {
    if (!confirm(`↩️ ¿El sobrante reservado para ${idReq} siempre no estaba disponible?\n\nSe quitará la etiqueta de rack y se enviará directo a Compras.`)) return;
    await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({ accion: "revertir_sobrante_a_compras", idReq, usuario: usuarioActual })
    });
    alert(`🛒 ${idReq} enviado a Compras.`);
    await cargarPlaneacion();
}

function abrirModalRecepcion(req, faltante) {
    reqActivaRecepcion = req;
    document.getElementById("modalRecepcion").style.display = "flex";
    document.getElementById("tituloRecepcion").textContent = `📥 Ingreso a Rack: ${req.ID_Req} — ${req.Material} (Faltan ${faltante} pzas)`;
    document.getElementById("recCantidad").max = faltante;
    document.getElementById("recCantidad").value = faltante;
    document.getElementById("recRack").value = "";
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
            ubicacionRack: document.getElementById("recRack").value.trim(),
            usuario: usuarioActual
        })
    });
    const data = await res.json();
    if (data.exito) {
        alert(`✅ Ingreso registrado con etiqueta: ${data.folioEtiqueta}\nEstado: ${data.estadoFinal} (${data.acumulado} de ${data.total} pzas).`);
        document.getElementById("modalRecepcion").style.display = "none";
        await cargarPlaneacion();
    }
    btn.disabled = false;
    btn.textContent = "🏷️ Etiquetar e Ingresar";
});

function renderizarOrdenesPlaneacion() {
    const tbody = document.getElementById("tablaOrdenesPlan");
    const activas = dataTallerCache.ordenes.filter(o =>
        o.Estado_General.includes("Planeación") || o.Estado_General.includes("Producción") || o.Estado_General.includes("Calidad")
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
        const enPiso = String(o.Estado_General).includes("Producción") || String(o.Estado_General).includes("Calidad");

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
                ${!enPiso ? `<button class="btn ${tieneAlgoEnRack ? 'btn-verde' : 'btn-naranja'}" onclick='abrirModalProgramar(${JSON.stringify(o)})'>🚀 Liberar a Producción</button>` : ''}
                <button class="btn btn-oscuro" onclick='imprimirHojaViajeraDirecta(${JSON.stringify(o)})'>🖨️ Hoja Viajera</button>
                <button class="btn" onclick='abrirEjecucionPiso(${JSON.stringify(o)})'>📐 Planos / Soporte / Scrap</button>
            </td>
        `;
        tbody.appendChild(tr);
    });
}

function imprimirHojaViajeraOM() {
    if (omActivaPiso) imprimirHojaViajeraDirecta(omActivaPiso);
}

function imprimirHojaViajeraDirecta(om) {
    const otsOm = (dataTallerCache.ordenes_trabajo || [])
        .filter(x => String(x.Folio_OM).trim() === String(om.Folio_OM).trim())
        .sort((a, b) => Number(a.Numero_Paso || 1) - Number(b.Numero_Paso || 1));

    const pasosCam = (dataTallerCache.operaciones_cam || [])
        .filter(p => String(p.Folio_OM).trim() === String(om.Folio_OM).trim())
        .sort((a, b) => Number(a.Numero_Paso || 1) - Number(b.Numero_Paso || 1));

    const reqsOm = (dataTallerCache.requisiciones || []).filter(r => String(r.Folio_OM).trim() === String(om.Folio_OM).trim());

    if (otsOm.length === 0) {
        return alert("⚠️ Primero presiona '🚀 Liberar a Producción' para que se generen los folios OT-2026-XXX con código de barras.");
    }

    const filasHtml = otsOm.map((ot, idx) => {
        const camObj = pasosCam.find(c => String(c.ID_Paso).trim() === String(ot.ID_Paso_CAM).trim());
        const notasSetup = camObj && camObj.Comentarios ? camObj.Comentarios : "-";
        return `
            <tr>
                <td style="text-align:center; width:210px;">
                    <svg class="barcode-ot" data-code="${ot.ID_OT}"></svg>
                </td>
                <td>
                    <strong>Paso ${ot.Numero_Paso} (${ot.Tipo_Operacion}) — ${ot.Pieza}</strong><br>
                    <small><strong>Máquina:</strong> ${ot.Maquina_Asignada} | <strong>Lote:</strong> ${ot.Cantidad_Lote} pzas | <strong>Estándar:</strong> ${ot.Tiempo_Est_Total_Min} min</small><br>
                    <small><strong>Setup / Notas CAM:</strong> ${notasSetup}</small>
                </td>
                <td style="width:140px; font-size:11px;">
                    Buenas: ______<br><br>
                    Scrap: _______<br><br>
                    Firma: _______
                </td>
            </tr>
        `;
    }).join("");

    const matHtml = reqsOm.map(r => `${r.ID_Req}: ${r.Material} (${r.Medidas_Bruto}) — Etiqueta: <strong>${r.Folio_Etiqueta || "Pendiente"}</strong> [${r.Ubicacion_Rack || "Rack"}]`).join("<br>") || "Sin requisiciones";

    const win = window.open("", "_blank", "width=920,height=950");
    win.document.write(`
        <!DOCTYPE html>
        <html lang="es">
        <head>
            <meta charset="UTF-8">
            <title>Hoja Viajera - ${om.Folio_OM}</title>
            <script src="https://cdn.jsdelivr.net/npm/jsbarcode@3.11.6/dist/JsBarcode.all.min.js"><\/script>
            <style>
                body { font-family: Arial, sans-serif; padding: 28px; color: #111; }
                .header { border-bottom: 3px solid #000; padding-bottom: 10px; margin-bottom: 16px; display: flex; justify-content: space-between; align-items: center; }
                h1 { margin: 0; font-size: 20px; }
                .info-box { border: 1px solid #333; padding: 10px 14px; background: #f8fafc; margin-bottom: 16px; font-size: 13px; line-height: 1.5; }
                table { width: 100%; border-collapse: collapse; }
                th, td { border: 1px solid #333; padding: 8px; text-align: left; font-size: 13px; vertical-align: middle; }
                th { background: #e2e8f0; }
                @media print { .no-print { display: none; } }
            </style>
        </head>
        <body>
            <div class="no-print" style="text-align:right; margin-bottom:14px;">
                <button onclick="window.print()" style="padding:10px 20px; background:#0f172a; color:white; border:none; border-radius:6px; font-weight:bold; cursor:pointer;">🖨️ Imprimir Hoja Viajera</button>
            </div>
            <div class="header">
                <div>
                    <h1>HOJA VIAJERA DE PRODUCCIÓN (RUTA CONTROLADA)</h1>
                    <div>Escanear código de barras en estación de Producción al iniciar y pausar cada paso</div>
                </div>
                <div style="text-align:right;">
                    <strong style="font-size:18px;">${om.Folio_OM}</strong><br>
                    Entrega: <strong>${String(om.Fecha_Entrega).split("T")[0]}</strong>
                </div>
            </div>

            <div class="info-box">
                <strong>Cliente:</strong> ${om.Cliente} &nbsp;|&nbsp; <strong>Cantidad Lote:</strong> ${om.Cantidad_Piezas} piezas<br>
                <strong>Proyecto / Pieza:</strong> ${om.Proyecto_Descripcion}<br>
                <strong>Materiales Asignados:</strong><br>${matHtml}
            </div>

            <table>
                <thead>
                    <tr>
                        <th style="text-align:center;">Código de Barras OT</th>
                        <th>Operación / Especificaciones</th>
                        <th>Control Piso</th>
                    </tr>
                </thead>
                <tbody>${filasHtml}</tbody>
            </table>

            <script>
                document.querySelectorAll(".barcode-ot").forEach(svg => {
                    const code = svg.getAttribute("data-code");
                    JsBarcode(svg, code, { format: "CODE128", width: 1.8, height: 48, displayValue: true, fontSize: 14 });
                });
            <\/script>
        </body>
        </html>
    `);
    win.document.close();
}

function abrirModalProgramar(om) {
    omActivaProgramar = om;
    document.getElementById("modalProgramar").style.display = "flex";
    document.getElementById("tituloProgramar").textContent = `🚀 Liberar a Producción: ${om.Folio_OM} — ${om.Cliente}`;
    document.getElementById("txtCantLoteLib").value = om.Cantidad_Piezas || 1;
}

async function guardarProgramacion() {
    const maq = document.getElementById("txtMaquina").value.trim();
    const oper = document.getElementById("txtOperarioInit").value.trim() || "Por Asignar";
    const fecha = document.getElementById("txtFechaInicio").value;
    const notas = document.getElementById("txtNotasPlan").value.trim();
    const politica = document.getElementById("selPoliticaEntrega").value;
    const cantLote = Number(document.getElementById("txtCantLoteLib").value || omActivaProgramar.Cantidad_Piezas);
    const prioridad = document.getElementById("selPrioridadLib").value;

    if (!maq || !fecha) return alert("⚠️ Indica la máquina y la fecha de inicio.");

    const btn = document.getElementById("btnGuardarProg");
    btn.disabled = true;
    btn.textContent = "Generando OTs...";

    const nuevoEstado = cantLote < Number(omActivaProgramar.Cantidad_Piezas) ? "En Producción Parcial" : "En Producción";
    const detalle = `Máquina: ${maq} | Operario: ${oper} | ${politica} (${cantLote} pzas) | Inicio: ${fecha}${notas ? ` | ${notas}` : ""}`;

    await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "programar_orden_planeacion",
            folioOM: omActivaProgramar.Folio_OM,
            nuevoEstado: nuevoEstado,
            detalleProgramacion: detalle,
            tipoEntrega: politica,
            cantidadLote: cantLote,
            prioridad: prioridad,
            maquina: maq,
            operario: oper,
            usuario: usuarioActual
        })
    });

    alert(`🚀 Orden ${omActivaProgramar.Folio_OM} liberada a Producción. Ya puedes imprimir su Hoja Viajera con códigos de barras.`);
    document.getElementById("modalProgramar").style.display = "none";
    btn.disabled = false;
    btn.textContent = "🚀 Crear Órdenes de Trabajo y Liberar";
    await cargarPlaneacion();
}

async function abrirEjecucionPiso(om) {
    omActivaPiso = om;
    const tck = (dataTallerCache.tickets_cad || []).find(t => String(t.Folio_OM).trim() === String(om.Folio_OM).trim());
    const folioDis = tck && tck.Folio_Diseno ? String(tck.Folio_Diseno).trim() : "";

    document.getElementById("modalEjecucionPiso").style.display = "flex";
    document.getElementById("boxSoporteUrgente").style.display = "none";
    document.getElementById("tituloOmPiso").textContent = `${om.Folio_OM} — ${om.Cliente} (${om.Proyecto_Descripcion})${folioDis ? ` | Diseño PDM: ${folioDis}` : ""}`;

    reqsOmActivaCache = dataTallerCache.requisiciones.filter(r => r.Folio_OM === om.Folio_OM);
    const tbodyMat = document.getElementById("tablaMatPiso");
    tbodyMat.innerHTML = reqsOmActivaCache.length ? "" : "<tr><td colspan='6'>Sin material registrado en rack.</td></tr>";
    reqsOmActivaCache.forEach(m => {
        tbodyMat.innerHTML += `
            <tr>
                <td><strong>${m.Folio_Etiqueta || "Pendiente"}</strong></td>
                <td>${m.ID_Req}</td>
                <td>${m.Material}</td>
                <td>${m.Medidas_Bruto}</td>
                <td>${m.Cantidad_Recibida || 0} de ${m.Cantidad}</td>
                <td>${m.Ubicacion_Rack || "-"}</td>
            </tr>
        `;
    });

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

    const optsPasos = pasosOmActivaCache.length
        ? pasosOmActivaCache.map(p => `<option value="Paso ${p.Numero_Paso} - ${p.Pieza} (${p.Tipo_Operacion || 'CNC'})">Paso ${p.Numero_Paso} - ${p.Pieza} (${p.Tipo_Operacion || 'CNC'})</option>`).join("")
        : `<option value="Paso 1 - General">Paso 1 - General</option>`;
    document.getElementById("urgPasoAfectado").innerHTML = optsPasos;
    document.getElementById("scrapPasoSelect").innerHTML = optsPasos;

    document.getElementById("scrapMaterialSelect").innerHTML = reqsOmActivaCache.length
        ? reqsOmActivaCache.map(r => `<option value="${r.ID_Req}">${r.ID_Req}: ${r.Material} (${r.Medidas_Bruto})</option>`).join("")
        : `<option value="">-- Sin requisición previa --</option>`;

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
            alert(`🚨 Alerta enviada a CAD/CAM (${data.idTicket}).`);
            document.getElementById("boxSoporteUrgente").style.display = "none";
            await cargarPlaneacion();
        }
    } finally {
        btn.disabled = false;
        btn.textContent = "🚨 Enviar Alerta Inmediata a CAD/CAM";
    }
}

async function solicitarReposicionScrapPiso() {
    if (!omActivaPiso) return;
    const scrapCant = Number(document.getElementById("txtScrapCantDirecto").value || 0);
    if (scrapCant <= 0) return alert("⚠️ Indica cuántas piezas de scrap hubo.");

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
            alert(`✅ Requisición de reposición ${data.idReq} creada por ${scrapCant} pzas de ${reqObj.Material}.`);
            document.getElementById("scrapMotivoInput").value = "";
            await cargarPlaneacion();
        }
    } finally {
        btn.disabled = false;
        btn.textContent = "🔄 Reponer Material";
    }
}

cargarPlaneacion();