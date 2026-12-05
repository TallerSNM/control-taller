const usuarioActual = JSON.parse(sessionStorage.getItem("sesionTaller")).nombre;
let inspActiva = null;

async function cargarCalidad() {
    const tbodyPend = document.getElementById("tablaCalidadPend");
    const tbodyHist = document.getElementById("tablaCalidadHist");
    try {
        const todo = await cargarTodoTaller(true);
        const lista = todo.inspecciones_calidad || [];

        const pendientes = lista.filter(x => x.Estado_Insp === "Pendiente Inspección");
        const cerradas = lista.filter(x => x.Estado_Insp !== "Pendiente Inspección");

        tbodyPend.innerHTML = pendientes.length ? "" : "<tr><td colspan='8'>✅ No hay lotes pendientes de inspección.</td></tr>";
        pendientes.forEach(i => {
            tbodyPend.innerHTML += `
                <tr>
                    <td><strong>${i.ID_Insp}</strong></td>
                    <td>${i.Fecha_Entrada}</td>
                    <td><strong>${i.Folio_OM}</strong></td>
                    <td>${i.Cliente}</td>
                    <td>${i.Pieza}</td>
                    <td><strong>${i.Cantidad_Lote} pzas</strong></td>
                    <td><span class="badge bg-pend">${i.Estado_Insp}</span></td>
                    <td><button class="btn btn-verde" onclick='abrirModalInspeccion(${JSON.stringify(i)})'>🔍 Inspeccionar</button></td>
                </tr>
            `;
        });

        tbodyHist.innerHTML = cerradas.length ? "" : "<tr><td colspan='8'>Sin inspecciones cerradas aún.</td></tr>";
        [...cerradas].reverse().forEach(i => {
            const conRech = Number(i.Piezas_Rechazadas || 0) > 0;
            tbodyHist.innerHTML += `
                <tr>
                    <td><strong>${i.ID_Insp}</strong></td>
                    <td>${i.Folio_OM}</td>
                    <td>${i.Pieza}</td>
                    <td>${i.Tipo_Inspeccion}</td>
                    <td><strong style="color:#15803d;">${i.Piezas_Aprobadas}</strong></td>
                    <td><strong style="color:${conRech ? '#dc2626' : '#64748b'};">${i.Piezas_Rechazadas}</strong></td>
                    <td><span class="badge ${conRech ? 'bg-rech' : 'bg-ok'}">${conRech ? i.Tipo_Rechazo : 'Liberado Embarque'}</span></td>
                    <td>${i.Inspector}</td>
                </tr>
            `;
        });
    } catch (e) {
        tbodyPend.innerHTML = "<tr><td colspan='8'>⚠️ Error cargando calidad: " + e.message + "</td></tr>";
    }
}

function abrirModalInspeccion(insp) {
    inspActiva = insp;
    document.getElementById("modalInspeccion").style.display = "flex";
    document.getElementById("tituloModalInsp").textContent = `🔍 Inspección: ${insp.ID_Insp} — ${insp.Folio_OM} (${insp.Cantidad_Lote} pzas)`;
    document.getElementById("inspTipo").value = Number(insp.Cantidad_Lote) > 20 ? "Muestreo Parcial (AQL)" : "Inspección 100% Total";
    ajustarMuestreo();
    document.getElementById("inspAprobadas").value = insp.Cantidad_Lote;
    document.getElementById("inspRechazadas").value = 0;
    document.getElementById("inspObs").value = "";
    toggleRechazoCal();
}

function ajustarMuestreo() {
    if (!inspActiva) return;
    const total = Number(inspActiva.Cantidad_Lote || 1);
    const tipo = document.getElementById("inspTipo").value;
    document.getElementById("inspRevisadas").value = tipo.includes("100%") ? total : Math.max(1, Math.ceil(total * 0.2));
}

function toggleRechazoCal() {
    const rech = Number(document.getElementById("inspRechazadas").value || 0);
    document.getElementById("divTipoRechazo").style.display = rech > 0 ? "block" : "none";
}

document.getElementById("formInspeccion").addEventListener("submit", async function (e) {
    e.preventDefault();
    if (!inspActiva) return;

    const btn = document.getElementById("btnGuardarInsp");
    btn.disabled = true;
    btn.textContent = "Guardando dictamen...";

    const rechazadas = Number(document.getElementById("inspRechazadas").value || 0);
    const res = await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "resolver_inspeccion_calidad",
            idInsp: inspActiva.ID_Insp,
            tipoInspeccion: document.getElementById("inspTipo").value,
            cantidadRevisada: document.getElementById("inspRevisadas").value,
            piezasAprobadas: document.getElementById("inspAprobadas").value,
            piezasRechazadas: rechazadas,
            tipoRechazo: rechazadas > 0 ? document.getElementById("inspTipoRechazo").value : "Ninguno",
            observaciones: document.getElementById("inspObs").value.trim(),
            inspector: usuarioActual
        })
    });
    const data = await res.json();
    if (data.exito) {
        alert(`✅ Dictamen registrado para ${inspActiva.ID_Insp}.`);
        document.getElementById("modalInspeccion").style.display = "none";
        await cargarCalidad();
    }
    btn.disabled = false;
    btn.textContent = "✅ Firmar y Liberar Dictamen";
});

cargarCalidad();