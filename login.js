document.getElementById("formLogin").addEventListener("submit", async function (e) {
    e.preventDefault();

    const usuarioInput = document.getElementById("txtUsuario").value.trim();
    const passInput = document.getElementById("txtPassword").value.trim();
    const btn = document.getElementById("btnEntrar");

    btn.disabled = true;
    btn.textContent = "Verificando...";

    try {
        const respuesta = await fetch(`${API_URL}?tabla=usuarios`);
        if (!respuesta.ok) throw new Error("No se pudo conectar con Google Apps Script.");

        const usuarios = await respuesta.json();
        if (usuarios.error) throw new Error(usuarios.error);

        const encontrado = usuarios.find(
            u => u.nombre.toLowerCase() === usuarioInput.toLowerCase() && u.contrasena === passInput
        );

        if (encontrado) {
            sessionStorage.setItem("sesionTaller", JSON.stringify(encontrado));
            window.location.href = "menu.html";
        } else {
            alert("❌ Usuario o contraseña incorrectos.");
        }
    } catch (error) {
        alert("⚠️ Error de conexión: " + error.message);
        console.error(error);
    } finally {
        btn.disabled = false;
        btn.textContent = "Entrar";
    }
});