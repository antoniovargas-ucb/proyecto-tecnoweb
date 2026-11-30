/* Programa: src/router.js | Utilidad: Enrutador SPA por hash (#/pantalla) y guardas de rol para Primer Acto. */
(function (global) {
  'use strict';

  const PANTALLAS_VALIDAS = ['inicio', 'catalogo', 'calendario', 'membresias', 'boletos', 'perfil'];

  function normalizarPantalla(id) {
    let raw = String(id || '').replace(/^#\/?/, '').trim().toLowerCase();
    if (raw === 'mis-boletos') raw = 'boletos';
    return PANTALLAS_VALIDAS.includes(raw) ? raw : 'inicio';
  }

  function parsearHash() {
    return normalizarPantalla(global.location.hash);
  }

  function requiereRol(rolesPermitidos, usuario) {
    if (!usuario || !usuario.rol) return false;
    const rol = String(usuario.rol).toLowerCase();
    return Array.isArray(rolesPermitidos) && rolesPermitidos.map(r => String(r).toLowerCase()).includes(rol);
  }

  function inicializarRouter() {
    if (typeof global.navegarAPantalla !== 'function') return;

    const navegarOriginal = global.navegarAPantalla;
    let sincronizandoDesdeHash = false;

    global.navegarAPantalla = function (idPantalla) {
      const destino = normalizarPantalla(idPantalla);
      navegarOriginal(destino);
      if (!sincronizandoDesdeHash) {
        const nuevoHash = `#/${destino}`;
        if (global.location.hash !== nuevoHash) {
          global.location.hash = nuevoHash;
        }
      }
    };

    global.addEventListener('hashchange', () => {
      const destino = parsearHash();
      sincronizandoDesdeHash = true;
      try {
        navegarOriginal(destino);
      } finally {
        sincronizandoDesdeHash = false;
      }
    });

    if (global.location.hash) {
      const inicial = parsearHash();
      if (inicial !== 'inicio') {
        sincronizandoDesdeHash = true;
        try {
          navegarOriginal(inicial);
        } finally {
          sincronizandoDesdeHash = false;
        }
      }
    }
  }

  global.TeatroRouter = {
    PANTALLAS_VALIDAS,
    normalizarPantalla,
    parsearHash,
    requiereRol,
    init: inicializarRouter,
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', inicializarRouter);
  } else {
    inicializarRouter();
  }
})(window);
