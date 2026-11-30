/* Programa: src/chatbox.js | Utilidad: Widget interactivo y dinámico de TalkIA conectado a la plataforma Primer Acto. */
(function (global) {
  'use strict';

  let customHandler = null;
  let initialized = false;
  let history = [];
  let isBusy = false;

  const DEFAULT_CHIPS = [
    { label: '🎭 Cartelera actual', prompt: '¿Qué obras están en cartelera?' },
    { label: '📅 Próximas funciones', prompt: '¿Cuáles son los próximos horarios?' },
    { label: '🎟️ Mis boletos', prompt: '¿Cuáles son mis boletos y reservas?' },
    { label: '💳 Membresías y precios', prompt: '¿Cuáles son los precios de membresía?' },
    { label: '⭐ Mejor valoradas', prompt: '¿Cuál es la obra mejor valorada?' },
    { label: '😄 Obras de comedia', prompt: 'Muéstrame obras de comedia' },
    { label: '🎭 Obras de drama', prompt: 'Muéstrame obras de drama' },
    { label: '📊 Estadísticas en vivo', prompt: 'Dame las estadísticas de la plataforma' },
    { label: '📱 Ayuda entrada QR', prompt: '¿Cómo verifico mi entrada QR?' },
    { label: '🪑 Reserva de butacas', prompt: '¿Cómo funciona la reserva de butacas?' }
  ];

  function escaparHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function talkIaHtml() {
    return '<span class="talkia-brand"><span class="talkia-talk">Talk</span><span class="talkia-ia">IA</span></span>';
  }

  function formatBotHtml(text) {
    let html = escaparHtml(text);
    html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    html = html.replace(/\n/g, '<br>');
    html = html.replace(/TalkIA/g, talkIaHtml());
    return html;
  }

  function renderChips(chipsList) {
    const container = document.getElementById('ia-chatbox-chips');
    if (!container) return;
    const base = Array.isArray(chipsList) && chipsList.length ? chipsList : [];
    const seen = new Set();
    const merged = [];
    [...base, ...DEFAULT_CHIPS].forEach((item) => {
      const label = typeof item === 'string' ? item : item.label;
      const prompt = typeof item === 'string' ? item : (item.prompt || item.label);
      const key = prompt.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        merged.push({ label, prompt });
      }
    });

    container.innerHTML = '';
    merged.forEach((item) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ia-chatbox-chip';
      btn.textContent = item.label;
      btn.addEventListener('click', () => {
        if (!isBusy && item.prompt) {
          setPresetsOpen(false);
          handleUserSubmit(item.prompt);
        }
      });
      container.appendChild(btn);
    });
  }

  function setPresetsOpen(abierto) {
    const drawer = document.getElementById('ia-chatbox-chips');
    const toggle = document.getElementById('ia-chatbox-presets-toggle');
    if (!drawer || !toggle) return;
    drawer.classList.toggle('is-hidden', !abierto);
    toggle.setAttribute('aria-expanded', abierto ? 'true' : 'false');
    const arrow = toggle.querySelector('.ia-chatbox-presets-arrow');
    if (arrow) arrow.textContent = abierto ? '▴' : '▾';
  }

  function getWelcomeHtml() {
    const usr = global.usuarioActual;
    const nombre = usr && usr.nombre ? escaparHtml(usr.nombre.split('—')[0].trim()) : '';
    return `¡Hola${nombre ? ' <strong>' + nombre + '</strong>' : ''}! Soy ${talkIaHtml()}, tu asistente teatral conectado en vivo a <strong>Primer Acto</strong>. Pregúntame por obras, directores, disponibilidad de butacas, tus boletos o membresías.`;
  }

  function createWidget() {
    if (initialized || document.getElementById('ia-chatbox-root')) return;
    initialized = true;

    const root = document.createElement('aside');
    root.id = 'ia-chatbox-root';
    root.className = 'ia-chatbox-root';
    root.setAttribute('aria-label', 'TalkIA · Asistente virtual Primer Acto');
    root.innerHTML = `
      <button type="button" id="ia-chatbox-toggle" class="ia-chatbox-launcher" aria-expanded="false" aria-controls="ia-chatbox-panel">
        <span class="ia-chatbox-launcher-icon">🎭</span>
        ${talkIaHtml()}
      </button>

      <section id="ia-chatbox-panel" class="ia-chatbox-panel is-hidden" aria-hidden="true">
        <header class="ia-chatbox-header">
          <div class="ia-chatbox-title-group">
            <span class="ia-chatbox-avatar">🎭</span>
            <div>
              <h3 class="ia-chatbox-title">${talkIaHtml()} · Guía Teatral</h3>
            </div>
          </div>
          <div class="ia-chatbox-header-actions">
            <button type="button" id="ia-chatbox-clear" class="ia-chatbox-clear" title="Reiniciar conversación" aria-label="Reiniciar conversación">🗑️</button>
            <button type="button" id="ia-chatbox-close" class="ia-chatbox-close" aria-label="Cerrar chat de TalkIA">✕</button>
          </div>
        </header>

        <div id="ia-chatbox-messages" class="ia-chatbox-messages" role="log" aria-live="polite">
          <div class="ia-chatbox-msg is-bot">${getWelcomeHtml()}</div>
        </div>

        <div class="ia-chatbox-presets-wrap">
          <button type="button" id="ia-chatbox-presets-toggle" class="ia-chatbox-presets-toggle" aria-expanded="false" aria-controls="ia-chatbox-chips">
            <span>💡 Mensajes predeterminados</span>
            <span class="ia-chatbox-presets-arrow">▾</span>
          </button>
          <div id="ia-chatbox-chips" class="ia-chatbox-chips is-hidden"></div>
        </div>

        <form id="ia-chatbox-form" class="ia-chatbox-form" autocomplete="off">
          <input
            type="text"
            id="ia-chatbox-input"
            class="ia-chatbox-input"
            placeholder="Pregunta por una obra, butaca o horario..."
            aria-label="Mensaje para TalkIA"
            required
          />
          <button type="submit" id="ia-chatbox-send" class="ia-chatbox-send">Enviar</button>
        </form>
      </section>
    `;

    document.body.appendChild(root);
    renderChips(DEFAULT_CHIPS);

    const toggleBtn = document.getElementById('ia-chatbox-toggle');
    const closeBtn = document.getElementById('ia-chatbox-close');
    const clearBtn = document.getElementById('ia-chatbox-clear');
    const presetsToggle = document.getElementById('ia-chatbox-presets-toggle');
    const panel = document.getElementById('ia-chatbox-panel');
    const form = document.getElementById('ia-chatbox-form');
    const input = document.getElementById('ia-chatbox-input');

    function setOpen(abierto) {
      panel.classList.toggle('is-hidden', !abierto);
      panel.setAttribute('aria-hidden', abierto ? 'false' : 'true');
      toggleBtn.setAttribute('aria-expanded', abierto ? 'true' : 'false');
      if (abierto && input) {
        setTimeout(() => input.focus(), 60);
      }
    }

    toggleBtn.addEventListener('click', () => {
      setOpen(panel.classList.contains('is-hidden'));
    });

    closeBtn.addEventListener('click', () => setOpen(false));

    presetsToggle.addEventListener('click', () => {
      const drawer = document.getElementById('ia-chatbox-chips');
      setPresetsOpen(drawer ? drawer.classList.contains('is-hidden') : false);
    });

    clearBtn.addEventListener('click', () => {
      history = [];
      const list = document.getElementById('ia-chatbox-messages');
      if (list) {
        list.innerHTML = `<div class="ia-chatbox-msg is-bot">${getWelcomeHtml()}</div>`;
      }
      renderChips(DEFAULT_CHIPS);
      if (input) input.focus();
    });

    form.addEventListener('submit', (ev) => {
      ev.preventDefault();
      if (isBusy) return;
      const text = (input.value || '').trim();
      if (!text) return;
      input.value = '';
      handleUserSubmit(text);
    });

    global.TeatroChatBox._setOpen = setOpen;
  }

  function showTyping() {
    const list = document.getElementById('ia-chatbox-messages');
    if (!list) return null;
    const div = document.createElement('div');
    div.className = 'ia-chatbox-msg is-bot ia-chatbox-typing';
    div.innerHTML = '<span></span><span></span><span></span>';
    list.appendChild(div);
    list.scrollTop = list.scrollHeight;
    return div;
  }

  function appendMessage(role, payload) {
    const list = document.getElementById('ia-chatbox-messages');
    if (!list) return;
    const isObj = payload && typeof payload === 'object';
    const text = isObj ? (payload.text || '') : String(payload || '');
    const actions = isObj && Array.isArray(payload.actions) ? payload.actions : [];

    const div = document.createElement('div');
    div.className = `ia-chatbox-msg ${role === 'user' ? 'is-user' : 'is-bot'}`;

    if (role === 'user') {
      div.innerHTML = escaparHtml(text).replace(/\n/g, '<br>');
    } else {
      div.innerHTML = formatBotHtml(text);
      if (actions.length > 0) {
        const actionsWrap = document.createElement('div');
        actionsWrap.className = 'ia-chatbox-actions';
        actions.forEach((act) => {
          if (!act || !act.label) return;
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = `ia-chatbox-action-btn${act.primary ? ' is-primary' : ''}`;
          btn.textContent = act.label;
          btn.addEventListener('click', () => {
            if (typeof act.onClick === 'function') act.onClick();
          });
          actionsWrap.appendChild(btn);
        });
        div.appendChild(actionsWrap);
      }
    }

    list.appendChild(div);
    list.scrollTop = list.scrollHeight;
  }

  async function handleUserSubmit(text) {
    isBusy = true;
    const sendBtn = document.getElementById('ia-chatbox-send');
    if (sendBtn) sendBtn.disabled = true;

    appendMessage('user', text);
    history.push({ role: 'user', text });
    if (history.length > 12) history = history.slice(-12);

    const typingEl = showTyping();
    await new Promise((r) => setTimeout(r, 340));

    try {
      let reply;
      if (typeof customHandler === 'function') {
        reply = await customHandler(text, history);
      } else {
        reply = 'TalkIA recibió tu consulta. Conecta el proveedor de IA para obtener respuestas dinámicas.';
      }
      if (typingEl && typingEl.parentNode) typingEl.remove();

      if (reply) {
        appendMessage('bot', reply);
        const replyText = typeof reply === 'object' ? (reply.text || '') : String(reply);
        history.push({ role: 'bot', text: replyText });
        if (reply && typeof reply === 'object' && Array.isArray(reply.suggestions)) {
          renderChips(reply.suggestions);
        }
      }
    } catch (err) {
      if (typingEl && typingEl.parentNode) typingEl.remove();
      console.error('[TalkIA · TeatroChatBox] Error en handler IA:', err);
      appendMessage('bot', 'TalkIA encontró un error al consultar la base de datos.');
    } finally {
      isBusy = false;
      if (sendBtn) sendBtn.disabled = false;
    }
  }

  global.TeatroChatBox = {
    init: createWidget,
    open: () => global.TeatroChatBox._setOpen && global.TeatroChatBox._setOpen(true),
    close: () => global.TeatroChatBox._setOpen && global.TeatroChatBox._setOpen(false),
    toggle: () => {
      const panel = document.getElementById('ia-chatbox-panel');
      if (panel && global.TeatroChatBox._setOpen) {
        global.TeatroChatBox._setOpen(panel.classList.contains('is-hidden'));
      }
    },
    appendMessage,
    setChips: renderChips,
    setHandler: (fn) => {
      customHandler = typeof fn === 'function' ? fn : null;
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', createWidget);
  } else {
    createWidget();
  }
})(window);
