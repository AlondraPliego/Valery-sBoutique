// auth.js — Helper de autenticación, permisos y timeout de sesión (RNF-03)

const ROLES = {
    ADMIN: 1,
    CAJERO: 2,
    ALMACENISTA: 3,
    SUPERVISOR: 5,
    VENDEDOR: 6
};

const SESSION_TIMEOUT_MS = 15 * 60 * 1000; // 15 minutos
let _sessionTimer = null;

function getUsuario() {
    return {
        id: parseInt(localStorage.getItem('usuarioID')),
        nombre: localStorage.getItem('usuarioNombre'),
        rol: localStorage.getItem('usuarioRol'),
        idRol: parseInt(localStorage.getItem('usuarioIdRol'))
    };
}

function authHeaders() {
    const u = getUsuario();
    return {
        'Content-Type': 'application/json',
        'x-empleado': u.id,
        'x-rol': u.idRol
    };
}

async function apiFetch(url, options = {}) {
    const u = getUsuario();
    const headers = {
        'Content-Type': 'application/json',
        'x-empleado': u.id,
        'x-rol': u.idRol,
        ...(options.headers || {})
    };
    _resetSessionTimer(); // Reiniciar timer en cada petición
    return fetch(url, { ...options, headers });
}

function requireLogin() {
    const u = getUsuario();
    if (!u.id || !u.idRol) {
        window.location.href = 'Login.html';
        return false;
    }
    _startSessionTimer();
    return true;
}

function requireRolPage(...rolesPermitidos) {
    const u = getUsuario();
    if (!u.id || !u.idRol) { window.location.href = 'Login.html'; return false; }
    if (!rolesPermitidos.includes(u.idRol)) {
        alert('No tienes permiso para acceder a esta sección.');
        window.history.back();
        return false;
    }
    return true;
}

function ocultarSiNoTieneRol(selectorCSS, ...rolesPermitidos) {
    const u = getUsuario();
    if (!rolesPermitidos.includes(u.idRol)) {
        document.querySelectorAll(selectorCSS).forEach(el => el.style.display = 'none');
    }
}

function mostrarUsuarioActual(selectorCSS) {
    const u = getUsuario();
    document.querySelectorAll(selectorCSS).forEach(el => {
        el.textContent = `${u.nombre} (${u.rol})`;
    });
}

// ── FIX RNF-03 CP-02: Timeout de sesión por inactividad (15 minutos) ──
function _cerrarSesionPorInactividad() {
    localStorage.clear();
    alert('Tu sesión ha expirado por inactividad (15 minutos). Por favor inicia sesión nuevamente.');
    window.location.href = 'Login.html';
}

function _startSessionTimer() {
    _resetSessionTimer();
}

function _resetSessionTimer() {
    if (_sessionTimer) clearTimeout(_sessionTimer);
    _sessionTimer = setTimeout(_cerrarSesionPorInactividad, SESSION_TIMEOUT_MS);
}

// Reiniciar timer en interacción del usuario
if (typeof window !== 'undefined') {
    ['click', 'keydown', 'mousemove', 'touchstart', 'scroll'].forEach(evt => {
        document.addEventListener(evt, () => {
            if (getUsuario().id) _resetSessionTimer();
        }, { passive: true });
    });
}
