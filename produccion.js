const usuarioActual = JSON.parse(sessionStorage.getItem("sesionTaller")).nombre;
let dataTallerCache = null;
let omActivaProd = null;

async function cargarProduccion() {
    const tbody = document.getElementById("tablaOrdenesProd");
    try {
        dataTallerCache = await cargarTodoTaller();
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
            const tr = document.createElement("tr");
            tr.innerHTML = `
                <td><strong>${o.Folio_OM}</strong></td>
                <td>${o.Cliente}</td>
                <td>${o.Proyecto_Descripcion}</td>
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

function abrirOrdenPiso(om) {
    omActivaProd = om;
    document.getElementById("panelEjecucion").style.display = "block";
    document.getElementById("tituloOmProd").textContent = `${om.Folio_OM} — ${om.Cliente} (${om.Proyecto_Descripcion})`;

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

    // Hojas CAM y NC
    const pasos = dataTallerCache.operaciones_cam.filter(p => p.Folio_OM === om.Folio_OM);
    const tbodyCam = document.getElementById("tablaCamProd");
    tbodyCam.innerHTML = pasos.length ? "" : "<tr><td colspan='6'>Sin operaciones CAM registradas.</td></tr>";
    pasos.forEach(p => {
        tbodyCam.innerHTML += `
            <tr>
                <td>${p.Pieza}</td>
                <td>Paso ${p.Numero_Paso}</td>
                <td><a href="${p.Archivo_Hoja_Taller}" target="_blank" class="btn">📄 Abrir Hoja</a></td>
                <td><a href="${p.Archivo_Programa_NC}" target="_blank" class="btn btn-verde">⚙️ Descargar NC</a></td>
                <td>${p.Tiempo_Estimado_Min} min</td>
                <td>${p.Comentarios || "-"}</td>
            </tr>
        `;
    });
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