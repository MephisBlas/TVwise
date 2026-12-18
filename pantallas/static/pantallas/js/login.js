// Si el navegador restaura la página de login desde su caché (botón Atrás),
// recargamos para que el servidor redirija al panel si la sesión sigue activa.
window.addEventListener("pageshow", function (event) {
    if (event.persisted) {
        window.location.reload();
    }
});

(function () {
    var btn = document.getElementById("togglePassword");
    var wrap = btn ? btn.closest(".input-wrap") : null;
    var input = wrap ? wrap.querySelector("input") : document.querySelector('.auth-form input[name="password"]');
    var icon = document.getElementById("togglePasswordIcon");
    if (!btn || !input) return;
    btn.addEventListener("click", function () {
        var show = input.type === "password";
        input.type = show ? "text" : "password";
        btn.setAttribute("aria-pressed", show ? "true" : "false");
        btn.setAttribute("aria-label", show ? "Ocultar contraseña" : "Mostrar contraseña");
        if (icon) {
            icon.innerHTML = show
                ? '<path d="M3 3l18 18"></path><path d="M10.58 10.58a2 2 0 1 0 2.83 2.83"></path><path d="M9.36 5.37A10.94 10.94 0 0 1 12 5c6.5 0 10 7 10 7a17.3 17.3 0 0 1-4.07 4.88M6.61 6.61A17.27 17.27 0 0 0 2 12s3.5 7 10 7a10.9 10.9 0 0 0 5.39-1.39"></path>'
                : '<path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6Z"></path><circle cx="12" cy="12" r="2.8"></circle>';
        }
    });
})();
