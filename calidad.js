const usuarioActual = JSON.parse(sessionStorage.getItem("sesionTaller")).nombre;
let dataTallerCal = null;
let inspSeleccionada = null;

async function cargarCalidad(forzar = false) {
    try {
        dataTallerCal = await cargarTodoTaller(forzar);
        mostrarBannerEcoGlobal(dataTallerCal.ordenes, "Calidad", usuarioActual, () => cargarCalidad(false));

        const lista = dataTallerCal.inspecciones_calidad || [];
        const pendientes = lista.filter(x => x.Estado_Insp === "Pendiente Inspección");
        const cerradas = lista.filter(x => x.Estado_Insp !== "Pendiente Inspección");

        const tbodyPend = document.getElementById("tablaCalidadPendiente");
        tbodyPend.innerHTML = pendientes.length ? "" : "<tr><td colspan='8'>✅ Sin lotes pendientes en Control de Calidad.</td></tr>";

        pendientes.forEach(i => {
            tbodyPend.innerHTML += `
                <tr>
                    <td><strong>${i.ID_Insp}</strong></td>
                    <td>${i.Fecha_Entrada}</td>
                    <td><strong>${i.Folio_OM}</strong> (${i.ID_OT})</td>
                    <td>${i.Cliente}</td>
                    <td><strong>${i.Pieza}</strong></td>
                    <td><strong>${i.Cantidad_Lote} pzas</strong></td>
                    <td><span class="badge bg-pend">${i.Estado_Insp}</span></td>
                    <td><button class="btn btn-verde" onclick='abrirModalInspeccion(${JSON.stringify(i)})'>🔍 Inspeccionar y Dictaminar</button></td>
                </tr>
            `;
        });

        const tbodyHist = document.getElementById("tablaCalidadHistorial");
        tbodyHist.innerHTML = cerradas.length ? "" : "<tr><td colspan='9'>Aún no hay inspecciones cerradas.</td></tr>";
        [...cerradas].reverse().forEach(h => {
            const rech = Number(h.Piezas_Rechazadas || 0);
            tbodyHist.innerHTML += `
                <tr>
                    <td><strong>${h.ID_Insp}</strong></td>
                    <td>${h.Folio_OM}</td>
                    <td>${h.Pieza}</td>
                    <td>${h.Tipo_Inspeccion}</td>
                    <td>${h.Cantidad_Revisada}</td>
                    <td><strong style="color:#15803d;">${h.Piezas_Aprobadas}</strong></td>
                    <td><strong style="color:${rech > 0 ? '#dc2626' : '#64748b'};">${rech}</strong></td>
                    <td><span class="badge ${rech > 0 ? 'bg-rech' : 'bg-ok'}">${h.Estado_Insp}</span></td>
                    <td>${h.Inspector}</td>
                </tr>
            `;
        });
    } catch (e) {
        alert("⚠️ Error cargando Calidad: " + e.message);
    }
}

function agregarFilaCotaDimensional() {
    const tbody = document.getElementById("tbodyCotasDimensionales");
    const tr = document.createElement("tr");
    tr.innerHTML = `
        <td><input type="text" class="dim-desc" placeholder="Ej. Diámetro Barreno Central" required></td>
        <td><input type="text" class="dim-nom" placeholder="Ej. 25.00 mm" required></td>
        <td><input type="text" class="dim-tol" value="±0.05 mm" placeholder="Abierta"></td>
        <td><input type="text" class="dim-real" placeholder="Ej. 25.02 mm" required></td>
        <td style="text-align:center;"><input type="checkbox" class="dim-pasa" checked style="width:auto; transform:scale(1.3);"></td>
        <td><button type="button" class="btn btn-rojo" style="padding:4px 8px;" onclick="this.closest('tr').remove()">✖</button></td>
    `;
    tbody.appendChild(tr);
}

function abrirModalInspeccion(insp) {
    inspSeleccionada = insp;
    document.getElementById("modalInspeccion").style.display = "flex";
    document.getElementById("tituloInspeccion").textContent = `🔍 Inspección ${insp.ID_Insp} — ${insp.Folio_OM} (${insp.Pieza})`;
    document.getElementById("calTipo").value = "Inspección 100%";
    document.getElementById("calRevisadas").value = insp.Cantidad_Lote;
    document.getElementById("calAprobadas").value = insp.Cantidad_Lote;
    document.getElementById("calRechazadas").value = 0;
    document.getElementById("calEntregaParcial").checked = false;
    document.getElementById("calObs").value = "";
    document.getElementById("tbodyCotasDimensionales").innerHTML = "";
    agregarFilaCotaDimensional();
    toggleTipoRechazo();
}

function ajustarMuestraCalidad() {
    const tipo = document.getElementById("calTipo").value;
    const total = Number(inspSeleccionada.Cantidad_Lote || 1);
    if (tipo === "Inspección 100%") {
        document.getElementById("calRevisadas").value = total;
    } else {
        document.getElementById("calRevisadas").value = Math.min(total, Math.max(2, Math.ceil(total * 0.2)));
    }
}

function toggleTipoRechazo() {
    const rech = Number(document.getElementById("calRechazadas").value || 0);
    document.getElementById("boxTipoRechazo").style.display = rech > 0 ? "block" : "none";
}

document.getElementById("formInspeccion").addEventListener("submit", async function (e) {
    e.preventDefault();
    const rech = Number(document.getElementById("calRechazadas").value || 0);

    const cotasDimensionales = [];
    document.querySelectorAll("#tbodyCotasDimensionales tr").forEach(tr => {
        const desc = tr.querySelector(".dim-desc").value.trim();
        const nom = tr.querySelector(".dim-nom").value.trim();
        const tol = tr.querySelector(".dim-tol").value.trim();
        const real = tr.querySelector(".dim-real").value.trim();
        const pasa = tr.querySelector(".dim-pasa").checked;
        if (desc || nom || real) {
            cotasDimensionales.push({ descripcion: desc, nominal: nom, tolerancia: tol, real: real, pasa: pasa });
        }
    });

    await fetch(API_URL, {
        method: "POST",
        body: JSON.stringify({
            accion: "resolver_inspeccion_calidad",
            idInsp: inspSeleccionada.ID_Insp,
            tipoInspeccion: document.getElementById("calTipo").value,
            cantidadRevisada: document.getElementById("calRevisadas").value,
            piezasAprobadas: document.getElementById("calAprobadas").value,
            piezasRechazadas: rech,
            tipoRechazo: rech > 0 ? document.getElementById("calTipoRechazo").value : "Ninguno",
            entregaParcialCliente: document.getElementById("calEntregaParcial").checked,
            cotasDimensionales: cotasDimensionales,
            observaciones: document.getElementById("calObs").value.trim(),
            inspector: usuarioActual
        })
    });

    alert("✅ Dictamen registrado y aplicado al flujo de la orden.");
    document.getElementById("modalInspeccion").style.display = "none";
    await cargarCalidad(false);
});

cargarCalidad(true);