const usuarioActual = JSON.parse(sessionStorage.getItem("sesionTaller")).nombre;
let dataTallerCache = null;
let omActivaProd = null;

async function descargarArchivoDirectoProd(fileId) {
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

async function descargarPorUrlProd(url) {
    const match = String(url || "").match(/[-\w]{25,}/);
    if (!match) return alert("⚠️ Archivo no disponible.");
    await descargarArchivoDirectoProd(match[0]);
}

async function cargarProduccion() {
    const tbody = document.getElementById("tablaOrdenesProd");
    try {
        dataTallerCache = await cargarTodoTaller(true);
        mostrarBannerEcoGlobal(dataTallerCache.ordenes, "Produccion", usuarioActual, cargarProduccion);

        const enPiso = dataTallerCache.ordenes.filter(o =>
            String(o.Estado_General).includes("En Producción")
        );

        if (enPiso.length === 0) {
            tbody.innerHTML = "<tr><td colspan='8'>✅ No hay órdenes liberadas a Producción en este momento.</td></tr>";
            return;
        }

        tbody.innerHTML = "";
        enPiso.reverse().forEach(o => {
            const esParcial = String(o.Estado_General).includes("Parcial");
            const tck = (dataTallerCache.tickets_cad || []).find(t => String(t.Folio_OM).trim() === String(o.Folio_OM).trim());
            const folioDis = tck && tck.Folio_Diseno ? `<div style="margin-top:3px;"><span class="badge" style="background:#ccfbf1;color:#115e59;">📁 ${tck.Folio_Diseno}</span></div>` : "";

            const tr = document.createElement("tr");
            tr.innerHTML = `
                <td><strong>${o.Folio_OM}</strong>${folioDis}</td>
                <td>${o.Cliente}</td>
                <td style="white-space:pre-wrap;">${o.Proyecto_Descripcion}</td>
                <td><strong>${o.Cantidad_Piezas}</strong></td>
                <td style="font-size:12px;">${o.Programacion_Taller || "-"}</td>
                <td style="font-size:12px;">${o.Avance_Produccion || "0 buenas / 0 scrap"}</td>
                <td><span class="badge ${esParcial ? 'bg-parcial' : 'bg-prod'}">${o.Estado_General}</span></td>
                <td><button class="btn btn-verde" onclick='abrirOrdenPiso(${JSON.stringify(o)})'>🏭 Abrir / Reportar</button></td>
            `;
            tbody.appendChild(tr);
        });
    } catch (e) {
        tbody.innerHTML = "<tr><td colspan='8'>⚠️ Error cargando producción: " + e.message + "</td></tr>";
    }
}

async function abrirOrdenPiso(om) {
    omActivaProd = om;
    const tck = (dataTallerCache.tickets_cad || []).find(t => String(t.Folio_OM).trim() === String(om.Folio_OM).trim());
    const folioDis = tck && tck.Folio_Diseno ? String(tck.Folio_Diseno).trim() : "";

    document.getElementById("panelEjecucion").style.display = "block";
    document.getElementById("tituloOmProd").textContent = `${om.Folio_OM} — ${om.Cliente} (${om.Proyecto_Descripcion})${folioDis ? ` | Diseño PDM: ${folioDis}` : ""}`;

    const boxPlanos = document.getElementById("archivosPlanosProd");
    boxPlanos.innerHTML = "⏳ Cargando planos y archivos técnicos...";

    let htmlArchivos = "";

    const resUnif = await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "listar_archivos_paquete_completo",
            folioDiseno: folioDis,
            folioOM: om.Folio_OM
        })
    });
    const dataUnif = await resUnif.json();

    if (folioDis) {
        const archDis = dataUnif.archivosDiseno || [];
        const planos = archDis.filter(a => a.subcarpeta === "PLANOS");
        const post = archDis.filter(a => a.subcarpeta === "POSTPROCESADOS");
        const otros = archDis.filter(a => a.subcarpeta === "OTROS");

        htmlArchivos += `<div><strong>📁 Archivos del Diseño Aprobado (${folioDis}) — Descarga Directa:</strong>`;
        if (planos.length > 0) {
            htmlArchivos += `<div style="margin-top:6px;"><strong>📐 PLANOS:</strong> ` +
                planos.map(a => `<button type="button" class="btn" style="margin:2px 4px; padding:5px 10px;" onclick="descargarArchivoDirectoProd('${a.id}')">⬇️ ${a.nombre}</button>`).join("") +
                `</div>`;
        }
        if (post.length > 0) {
            htmlArchivos += `<div style="margin-top:6px;"><strong>⚙️ POSTPROCESADOS (Hojas / NC):</strong> ` +
                post.map(a => `<button type="button" class="btn btn-verde" style="margin:2px 4px; padding:5px 10px;" onclick="descargarArchivoDirectoProd('${a.id}')">⬇️ ${a.nombre}</button>`).join("") +
                `</div>`;
        }
        if (otros.length > 0) {
            htmlArchivos += `<div style="margin-top:6px;"><strong>📎 OTROS / REFERENCIAS:</strong> ` +
                otros.map(a => `<button type="button" class="btn btn-gris" style="margin:2px 4px; padding:5px 10px;" onclick="descargarArchivoDirectoProd('${a.id}')">⬇️ ${a.nombre}</button>`).join("") +
                `</div>`;
        }
        htmlArchivos += `</div>`;
    }

    const listaOm = (dataUnif.archivosOM || []).filter(a => a.carpeta !== "CAM_Hojas_NC");
    if (listaOm.length > 0) {
        htmlArchivos += `<div style="margin-top:8px;"><strong>📐 Documentos Adjuntos de la Orden (${om.Folio_OM}):</strong><br>` +
            listaOm.map(a => `<button type="button" class="btn btn-gris" style="margin:4px 6px 0 0;" onclick="descargarArchivoDirectoProd('${a.id}')">⬇️ ${a.nombre} (${a.carpeta})</button>`).join("") +
            `</div>`;
    }

    boxPlanos.innerHTML = htmlArchivos || "📐 Sin planos adjuntos en esta carpeta.";

    // Material etiquetado en rack
    const mats = dataTallerCache.requisiciones.filter(r => r.Folio_OM === om.Folio_OM);
    const tbodyMat = document.getElementById("tablaMatProd");
    tbodyMat.innerHTML = mats.length ? "" : "<tr><td colspan='5'>Sin material registrado en rack.</td></tr>";
    mats.forEach(m => {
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

    // Ruta de Fabricación (CNC, Convencional y Manual)
    const pasos = dataTallerCache.operaciones_cam.filter(p => p.Folio_OM === om.Folio_OM);
    const tbodyCam = document.getElementById("tablaCamProd");
    tbodyCam.innerHTML = pasos.length ? "" : "<tr><td colspan='6'>Sin operaciones registradas.</td></tr>";
    pasos.forEach(p => {
        const tipoOp = p.Tipo_Operacion || "CNC";
        const btnDoc1 = p.Archivo_Hoja_Taller
            ? `<button type="button" class="btn" onclick="descargarPorUrlProd('${p.Archivo_Hoja_Taller}')">${tipoOp === 'CNC' ? '📄 Descargar Hoja' : '📐 Descargar Plano/Ref'}</button>`
            : `<span style="color:#64748b; font-size:12px;">Sin plano (${tipoOp})</span>`;
        const btnDoc2 = (tipoOp === "CNC" && p.Archivo_Programa_NC)
            ? `<button type="button" class="btn btn-verde" onclick="descargarPorUrlProd('${p.Archivo_Programa_NC}')">⚙️ Descargar NC</button>`
            : `<span style="color:#64748b; font-size:12px;">N/A (${tipoOp})</span>`;

        tbodyCam.innerHTML += `
            <tr>
                <td><strong>[${tipoOp}]</strong> ${p.Pieza}</td>
                <td>Paso ${p.Numero_Paso}</td>
                <td>${btnDoc1}</td>
                <td>${btnDoc2}</td>
                <td>${p.Tiempo_Estimado_Min} min</td>
                <td>${p.Comentarios || "-"}</td>
            </tr>
        `;
    });

    document.getElementById("panelEjecucion").scrollIntoView({ behavior: "smooth" });
}

async function guardarReporteProduccion() {
    if (!omActivaProd) return;
    const buenas = document.getElementById("txtBuenas").value;
    const scrap = document.getElementById("txtScrap").value;
    const notas = document.getElementById("txtNotasProd").value.trim();
    const estado = document.getElementById("selEstadoProd").value;

    if (buenas === "" || scrap === "") return alert("⚠️ Captura piezas buenas y scrap.");

    const btn = document.getElementById("btnGuardarProd");
    btn.disabled = true;
    btn.textContent = "Guardando reporte...";

    try {
        const res = await fetch(API_URL, {
            method: "POST",
            body: JSON.stringify({
                accion: "reportar_avance_produccion",
                folioOM: omActivaProd.Folio_OM,
                piezasBuenas: buenas,
                piezasScrap: scrap,
                notas: notas,
                nuevoEstado: estado,
                operador: usuarioActual
            })
        });
        const data = await res.json();
        if (data.exito) {
            alert(`✅ Avance registrado para ${omActivaProd.Folio_OM}.`);
            document.getElementById("panelEjecucion").style.display = "none";
            omActivaProd = null;
            invalidarCacheMemoriaLocal();
            await cargarProduccion();
        }
    } catch (e) {
        alert("⚠️ Error: " + e.message);
    } finally {
        btn.disabled = false;
        btn.textContent = "💾 Guardar Reporte de Producción";
    }
}

cargarProduccion();