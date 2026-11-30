/* Programa: src/services/email.service.js | Utilidad: Servicio de envío de correos de invitación y notificaciones mediante EmailJS. */

(function (global) {
  'use strict';

  /* Configuración centralizada de EmailJS */
  const EMAILJS_CONFIG = {
    EMAILJS_PUBLIC_KEY: 'cZI7lFEaZSe94O4D1',
    EMAILJS_SERVICE_ID: 'service_mr1camw',
    EMAILJS_TEMPLATE_ID: 'template_ah4pwan',
  };

  const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const STORAGE_SENT_KEYS = 'teatro_emailjs_notifs_enviadas';
  let sdkInicializado = false;

  function esEmailValido(email) {
    return typeof email === 'string' && EMAIL_REGEX.test(email.trim());
  }

  function credencialesSonPlaceholders() {
    const { EMAILJS_PUBLIC_KEY, EMAILJS_SERVICE_ID, EMAILJS_TEMPLATE_ID } = EMAILJS_CONFIG;
    return [EMAILJS_PUBLIC_KEY, EMAILJS_SERVICE_ID, EMAILJS_TEMPLATE_ID].some(
      (valor) =>
        typeof valor !== 'string' ||
        valor.trim() === '' ||
        valor.trim().startsWith('TU_EMAILJS_')
    );
  }

  function inicializarEmailJS() {
    if (sdkInicializado) return;
    if (typeof global.emailjs === 'undefined') {
      throw new Error('El SDK de EmailJS no está cargado en el navegador.');
    }
    global.emailjs.init({
      publicKey: EMAILJS_CONFIG.EMAILJS_PUBLIC_KEY.trim(),
    });
    sdkInicializado = true;
  }

  function obtenerClavesEnviadas() {
    try {
      const raw = global.localStorage.getItem(STORAGE_SENT_KEYS);
      return raw ? JSON.parse(raw) : [];
    } catch (e) {
      return [];
    }
  }

  function marcarClaveEnviada(clave) {
    if (!clave) return;
    try {
      const lista = obtenerClavesEnviadas();
      if (!lista.includes(clave)) {
        lista.push(clave);
        global.localStorage.setItem(STORAGE_SENT_KEYS, JSON.stringify(lista.slice(-200)));
      }
    } catch (e) { }
  }

  async function enviarCorreoInvitacion(datosInvitacion) {
    const receptorEmail = (datosInvitacion?.to_email || '').trim();
    const receptorNombre = (datosInvitacion?.to_name || '').trim() || 'Invitado';

    if (!esEmailValido(receptorEmail)) {
      return {
        ok: false,
        email: receptorEmail,
        nombre: receptorNombre,
        motivo: 'El correo del receptor no tiene un formato válido.',
      };
    }

    try {
      if (credencialesSonPlaceholders()) {
        throw new Error(
          'Credenciales de EmailJS sin configurar (placeholders activos en src/services/email.service.js).'
        );
      }

      inicializarEmailJS();

      const templateParams = {
        to_email: receptorEmail,
        email: receptorEmail,
        user_email: receptorEmail,
        reply_to: (datosInvitacion?.host_email || '').trim() || receptorEmail,
        to_name: receptorNombre,
        user_name: receptorNombre,
        from_name: (datosInvitacion?.from_name || '').trim() || 'Anfitrión Primer Acto',
        host_name: (datosInvitacion?.from_name || '').trim() || 'Anfitrión Primer Acto',
        host_email: (datosInvitacion?.host_email || '').trim(),
        obra_titulo: (datosInvitacion?.obra_titulo || '').trim() || 'Obra Teatral',
        obra: (datosInvitacion?.obra_titulo || '').trim() || 'Obra Teatral',
        funcion_fecha: (datosInvitacion?.funcion_fecha || '').trim(),
        fecha_iso: (datosInvitacion?.fecha_iso || '').trim(),
        sala: (datosInvitacion?.sala || '').trim() || 'Teatro Michael Donahue UCB',
        butaca: (datosInvitacion?.butaca || '').trim(),
        asiento: (datosInvitacion?.butaca || '').trim(),
        codigo_reserva: (datosInvitacion?.codigo_reserva || '').trim(),
        codigo: (datosInvitacion?.codigo_reserva || '').trim(),
        precio_final: (datosInvitacion?.precio_final || '').trim(),
        titulo_notificacion: (datosInvitacion?.titulo_notificacion || '').trim() || 'Invitación Teatral · Primer Acto',
        subject: (datosInvitacion?.titulo_notificacion || '').trim() || 'Invitación Teatral · Primer Acto',
        fecha: (datosInvitacion?.fecha || datosInvitacion?.funcion_fecha || new Date().toLocaleString('es-BO')).trim(),
        message:
          (datosInvitacion?.mensaje || '').trim() ||
          `Has sido invitado a la obra ${datosInvitacion?.obra_titulo || 'teatral'}.`,
        mensaje:
          (datosInvitacion?.mensaje || '').trim() ||
          `Has sido invitado a la obra ${datosInvitacion?.obra_titulo || 'teatral'}.`,
      };

      const respuesta = await global.emailjs.send(
        EMAILJS_CONFIG.EMAILJS_SERVICE_ID.trim(),
        EMAILJS_CONFIG.EMAILJS_TEMPLATE_ID.trim(),
        templateParams
      );

      return {
        ok: true,
        email: receptorEmail,
        nombre: receptorNombre,
        respuesta,
      };
    } catch (error) {
      const detalle =
        error?.text || error?.message || 'Error de red o configuración al enviar con EmailJS.';
      console.error('[EmailService] No se pudo enviar la invitación a', receptorEmail, error);
      return {
        ok: false,
        email: receptorEmail,
        nombre: receptorNombre,
        motivo: detalle,
      };
    }
  }

  /**
   * Punto 4 (actualizacion.txt): Envía notificaciones de la plataforma al correo registrado
   * del usuario usando EmailJS, evitando duplicados mediante claveUnica en localStorage.
   */
  async function enviarNotificacionEmail(usuario, titulo, mensaje, claveUnica = null) {
    const receptorEmail = (usuario?.email || '').trim();
    const receptorNombre = (usuario?.nombre || '').trim() || 'Espectador Primer Acto';

    if (!esEmailValido(receptorEmail)) {
      return {
        ok: false,
        email: receptorEmail,
        nombre: receptorNombre,
        motivo: 'El usuario no posee un correo electrónico válido.',
      };
    }

    if (claveUnica) {
      const enviadas = obtenerClavesEnviadas();
      if (enviadas.includes(String(claveUnica))) {
        return {
          ok: true,
          omitido: true,
          email: receptorEmail,
          nombre: receptorNombre,
        };
      }
    }

    try {
      if (credencialesSonPlaceholders()) {
        throw new Error('Credenciales de EmailJS sin configurar.');
      }

      inicializarEmailJS();

      const fechaActual = new Date().toLocaleString('es-BO');
      const templateParams = {
        to_email: receptorEmail,
        to_name: receptorNombre,
        from_name: 'Primer Acto · Teatro UCB',
        host_email: '',
        obra_titulo: titulo || 'Notificación Primer Acto',
        titulo_notificacion: titulo || 'Notificación Primer Acto',
        funcion_fecha: fechaActual,
        fecha: fechaActual,
        sala: 'Plataforma Primer Acto · UCB',
        mensaje: mensaje || '',
      };

      const respuesta = await global.emailjs.send(
        EMAILJS_CONFIG.EMAILJS_SERVICE_ID.trim(),
        EMAILJS_CONFIG.EMAILJS_TEMPLATE_ID.trim(),
        templateParams
      );

      if (claveUnica) {
        marcarClaveEnviada(String(claveUnica));
      }

      return {
        ok: true,
        email: receptorEmail,
        nombre: receptorNombre,
        respuesta,
      };
    } catch (error) {
      const detalle =
        error?.text || error?.message || 'Error de red o configuración al enviar notificación.';
      console.error('[EmailService] Error enviando notificación a', receptorEmail, error);
      return {
        ok: false,
        email: receptorEmail,
        nombre: receptorNombre,
        motivo: detalle,
      };
    }
  }

  global.EmailService = {
    EMAILJS_CONFIG,
    esEmailValido,
    credencialesSonPlaceholders,
    enviarCorreoInvitacion,
    enviarNotificacionEmail,
  };
})(window);
