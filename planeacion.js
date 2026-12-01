let omSeleccionada = null;
let todasRequisiciones = [];
let todosPasosCam = [];

async function cargarDatosPlaneacion() {
    const tbody = document.getElementById("tablaOrdenesPlan");
    try {
        const [resOm, resReq, resCam] = await Promise.all([
            fetch(`${API_URL}?tabla=ordenes`),
            fetch(`${API_URL}?tabla=requisiciones`),
            fetch(`${API_URL}?tabla=operaciones_cam`)
        ]);

        const ordenes = await resOm.json();
        todasRequisiciones = await resReq.json();
        todosPasosCam = await resCam.json();

        const relevantes = ordenes.filter(o =>
            o.Estado_General === "En Planeación / Espera Material" ||
            o.Estado_General === "Programado (En Espera Material)" ||
            o.Estado_General === "En Producción (Parcial)" ||
            o.Estado_General === "En Producción"
        );

        if (relevantes.length === 0) {
            tbody.innerHTML = "<tr><td colspan='8'>✅ No hay órdenes liberadas por Ingeniería pendientes de planeación.</td></tr>";
            return;
        }

        tbody.innerHTML = "";
        relevantes.reverse().forEach(o => {
            const enProd = o.Estado_General.includes("En Producción");
            const claseBadge = enProd ? "bg-produccion" : "bg-espera";
            const tr = document.createElement("tr");
            tr.innerHTML = `
                <td><strong>${o.Folio_OM}</strong></td>
                <td>${o.Cliente}</td>
                <td>${o.Proyecto_Descripcion}</td>
                <td>${o.Cantidad_Piezas}</td>
                <td>${String(o.Fecha_Entrega).split("T")[0]}</td>
                <td><span class="badge ${claseBadge}">${o.Estado_General}</span></td>
                <td>${o.Programacion_Taller || "-"}</td>
                <td><button class="btn" onclick='abrirProgramacion(${JSON.stringify(o)})'>Gestionar / Programar</button></td>
            `;
            tbody.appendChild(tr);
        });
    } catch (e) {
        tbody.innerHTML = "<tr><td colspan='8'>⚠️ Error cargando datos de planeación: " + e.message + "</td></tr>";
    }
}

function abrirProgramacion(om) {
    omSeleccionada = om;
    document.getElementById("panelProgramacion").style.display = "block";
    document.getElementById("tituloPlanOM").textContent = `Gestionando ${om.Folio_OM} — ${om.Cliente} (${om.Proyecto_Descripcion})`;

    renderizarTablaMaterialesOM();

    const pasos = todosPasosCam.filter(p => p.Folio_OM === om.Folio_OM);
    const totalMin = pasos.reduce((acc, p) => acc + (Number(p.Tiempo_Estimado_Min) || 0), 0);
    const horas = (totalMin / 60).toFixed(1);
    document.getElementById("resumenCamPlan").innerHTML = `
        <strong>Operaciones CAM programadas:</strong> ${pasos.length} pasos &nbsp;|&nbsp;
        <strong>Tiempo estimado por ciclo/lote:</strong> ${totalMin} minutos (${horas} hrs)
    `;
}

function renderizarTablaMaterialesOM() {
    const tbodyMat = document.getElementById("tablaMatPlan");
    const mats = todasRequisiciones.filter(r => r.Folio_OM === omSeleccionada.Folio_OM);

    if (mats.length === 0) {
        tbodyMat.innerHTML = "<tr><td colspan='9'>Esta orden no requiere requisición de material.</td></tr>";
        return;
    }

    tbodyMat.innerHTML = "";
    mats.forEach(m => {
        const porRevisarSobrante = m.Estado_Material === "Por Revisar Sobrante (Planeación)";
        const habilitadoIngreso =
            m.Estado_Material === "Ordenado a Proveedor" ||
            m.Estado_Material === "Recibido Parcial en Rack" ||
            m.Estado_Material === "Espera Material Cliente";
        const yaCompletoEnRack = m.Estado_Material === "En Rack Producción";

        let claseBadge = "bg-espera";
        if (yaCompletoEnRack || m.Estado_Material === "Recibido Parcial en Rack") claseBadge = "bg-rack";

        let botones = "";
        if (porRevisarSobrante) {
            botones = `
                <button class="btn btn-sobrante" onclick='usarSobranteTaller(${JSON.stringify(m)})'>♻️ Usar Sobrante</button>
                <button class="btn" onclick="mandarACompras('${m.ID_Req}')">🛒 Mandar a Compras</button>
            `;
        } else if (yaCompletoEnRack) {
            botones = `<button class="btn btn-etiqueta" onclick='imprimirEtiquetaMaterial(${JSON.stringify(m)})'>🏷️ Imprimir Etiqueta</button>`;
        } else {
            const disAttr = habilitadoIngreso ? "" : "disabled title='Bloqueado hasta que Compras marque Ordenado a Proveedor'";
            const btnEtiqParcial = m.Folio_Etiqueta ? ` <button class="btn btn-etiqueta" onclick='imprimirEtiquetaMaterial(${JSON.stringify(m)})'>🏷️</button>` : "";
            botones = `<button class="btn btn-ingreso" ${disAttr} onclick='darIngresoARack(${JSON.stringify(m)})'>📥 Dar Ingreso a Rack</button>${btnEtiqParcial}`;
        }

        const recibidas = Number(m.Cantidad_Recibida || 0);
        tbodyMat.innerHTML += `
            <tr>
                <td><strong>${m.ID_Req}</strong></td>
                <td><strong>${m.Material}</strong></td>
                <td>${m.Medidas_Bruto}</td>
                <td><strong>${recibidas} / ${m.Cantidad}</strong></td>
                <td style="font-size:12px;">${m.OC_Proveedor || m.Origen_Material || "-"}</td>
                <td><span class="badge ${claseBadge}">${m.Estado_Material}</span></td>
                <td><strong style="color:#0f172a; font-size:13px;">${m.Folio_Etiqueta || "-"}</strong></td>
                <td style="font-size:12px;">${m.Ubicacion_Rack || "-"}</td>
                <td style="white-space:nowrap;">${botones}</td>
            </tr>
        `;
    });
}

async function usarSobranteTaller(mat) {
    const cantStr = prompt(`♻️ USAR SOBRANTE EN TALLER para ${mat.Material} (${mat.Medidas_Bruto})\n\nCantidad total requerida: ${mat.Cantidad}\n¿Cuántas piezas cubre el sobrante disponible en taller?`, mat.Cantidad);
    if (!cantStr) return;
    const cantSobrante = Number(cantStr);
    if (isNaN(cantSobrante) || cantSobrante <= 0 || cantSobrante > Number(mat.Cantidad)) {
        return alert("⚠️ Cantidad inválida. Debe ser entre 1 y " + mat.Cantidad);
    }

    const rack = prompt("Ingresa el Rack donde quedará etiquetado este sobrante:", "Rack Sobrantes-01");
    if (!rack || rack.trim() === "") return;

    const res = await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "decidir_sobrante_planeacion",
            idReq: mat.ID_Req,
            usarSobrante: true,
            cantidadSobrante: cantSobrante,
            ubicacionRack: rack.trim()
        })
    });
    const data = await res.json();
    if (data.exito) {
        let msg = `✅ Sobrante ingresado al Rack con etiqueta: ${data.folioEtiqueta}`;
        if (data.restoACompras > 0) {
            msg += `\n🛒 Se envió automáticamente una requisición a Compras por las ${data.restoACompras} piezas faltantes.`;
        }
        alert(msg);
        await refrescarRequisicionesOM();
    }
}

async function mandarACompras(idReq) {
    if (!confirm(`¿Confirmas que no hay sobrante en taller y deseas liberar ${idReq} a Compras?`)) return;
    const res = await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "decidir_sobrante_planeacion",
            idReq: idReq,
            usarSobrante: false
        })
    });
    const data = await res.json();
    if (data.exito) {
        alert(`🛒 Requisición ${idReq} enviada a Compras.`);
        await refrescarRequisicionesOM();
    }
}

async function darIngresoARack(mat) {
    const pendientes = Number(mat.Cantidad) - Number(mat.Cantidad_Recibida || 0);
    const cantStr = prompt(`📥 INGRESO A RACK DE PRODUCCIÓN (${mat.Material})\n\nFaltan por recibir: ${pendientes} de ${mat.Cantidad}\n¿Cuántas piezas estás ingresando hoy?`, pendientes);
    if (!cantStr) return;
    const cantHoy = Number(cantStr);
    if (isNaN(cantHoy) || cantHoy <= 0 || cantHoy > pendientes) {
        return alert("⚠️ Cantidad inválida. Debe ser entre 1 y " + pendientes);
    }

    const rack = prompt("Ingresa la ubicación o número de Rack:", "Rack A-01");
    if (!rack || rack.trim() === "") return;

    const res = await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "ingreso_material_rack_planeacion",
            idReq: mat.ID_Req,
            cantidadRecibida: cantHoy,
            ubicacionRack: rack.trim()
        })
    });
    const data = await res.json();
    if (data.exito) {
        alert(`✅ Material ingresado al Rack.\n\nEtiqueta generada: ${data.folioEtiqueta}\nAcumulado recibido: ${data.acumulado} de ${data.total}`);
        await refrescarRequisicionesOM();
    } else {
        alert("❌ Error: " + data.error);
    }
}

async function refrescarRequisicionesOM() {
    const resReq = await fetch(`${API_URL}?tabla=requisiciones`);
    todasRequisiciones = await resReq.json();
    renderizarTablaMaterialesOM();
}

function imprimirEtiquetaMaterial(mat) {
    const ventana = window.open("", "_blank", "width=440,height=360");
    ventana.document.write(`
        <html>
        <head>
            <title>Etiqueta ${mat.Folio_Etiqueta}</title>
            <style>
                body { font-family: Arial, sans-serif; margin: 15px; }
                .etiqueta { border: 3px solid #000; padding: 14px; border-radius: 6px; }
                .folio { font-size: 24px; font-weight: bold; text-align: center; border-bottom: 2px solid #000; padding-bottom: 6px; margin-bottom: 10px; }
                .fila { font-size: 14px; margin-bottom: 6px; }
                .rack { font-size: 16px; font-weight: bold; background: #eee; padding: 6px; text-align: center; margin-top: 10px; border: 1px dashed #000; }
            </style>
        </head>
        <body onload="window.print();">
            <div class="etiqueta">
                <div class="folio">${mat.Folio_Etiqueta}</div>
                <div class="fila"><strong>ORDEN (OM):</strong> ${mat.Folio_OM}</div>
                <div class="fila"><strong>MATERIAL:</strong> ${mat.Material}</div>
                <div class="fila"><strong>MEDIDAS:</strong> ${mat.Medidas_Bruto}</div>
                <div class="fila"><strong>RECIBIDO:</strong> ${mat.Cantidad_Recibida || mat.Cantidad} de ${mat.Cantidad} pzas</div>
                <div class="rack">UBICACIÓN: ${mat.Ubicacion_Rack}</div>
            </div>
        </body>
        </html>
    `);
    ventana.document.close();
}

async function guardarProgramacion() {
    if (!omSeleccionada) return;
    const maquina = document.getElementById("txtMaquina").value.trim();
    const operador = document.getElementById("txtOperador").value.trim();
    const fechaIni = document.getElementById("txtFechaInicio").value;
    const notaParcial = document.getElementById("txtNotaParcial").value.trim();
    const nuevoEstado = document.getElementById("selEstadoPlan").value;

    if (!maquina || !operador || !fechaIni) {
        return alert("⚠️ Completa Máquina, Operador y Fecha de Inicio.");
    }

    const btn = document.getElementById("btnGuardarPlan");
    btn.disabled = true;
    btn.textContent = "Guardando programación...";

    const detalle = `Máq: ${maquina} | Op: ${operador} | Inicio: ${fechaIni}${notaParcial ? ` | Alcance: ${notaParcial}` : ""}`;

    try {
        const res = await fetch(API_URL, {
            method: "POST",
            body: JSON.stringify({
                accion: "programar_orden_planeacion",
                folioOM: omSeleccionada.Folio_OM,
                nuevoEstado: nuevoEstado,
                detalleProgramacion: detalle
            })
        });
        const data = await res.json();
        if (data.exito) {
            alert(`✅ Orden ${omSeleccionada.Folio_OM} actualizada a "${nuevoEstado}".`);
            document.getElementById("panelProgramacion").style.display = "none";
            omSeleccionada = null;
            await cargarDatosPlaneacion();
        } else {
            alert("❌ Error: " + data.error);
        }
    } catch (err) {
        alert("⚠️ Error de conexión: " + err.message);
    } finally {
        btn.disabled = false;
        btn.textContent = "💾 Guardar Programación / Liberar a Piso";
    }
}

cargarDatosPlaneacion();