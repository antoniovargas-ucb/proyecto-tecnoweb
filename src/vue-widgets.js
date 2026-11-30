/* Programa: src/vue-widgets.js | Utilidad: Isla reactiva en Vue 3 (Composition API + composable useDebouncedRef) para el catálogo de Primer Acto. */
(function (global) {
  'use strict';

  function montarVueCartelera() {
    const grid = document.getElementById('cards-container');
    if (!grid || !grid.parentElement || document.getElementById('vue-cartelera-status')) return;

    const host = document.createElement('div');
    host.id = 'vue-cartelera-status';
    host.style.cssText = 'margin: 0 0 14px; display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:8px; background:rgba(15,23,42,0.68); border:1px solid rgba(56,189,248,0.28); border-radius:10px; padding:8px 14px; font-size:12.5px; color:#CBD5E1;';
    grid.parentElement.insertBefore(host, grid);

    if (!global.Vue || typeof global.Vue.createApp !== 'function') {
      host.innerHTML = '<span>🎭 <strong>Catálogo Primer Acto</strong> · Exploración interactiva activa</span>';
      return;
    }

    const { createApp, ref, computed, customRef, onMounted, onUnmounted } = global.Vue;

    function useDebouncedRef(initialValue, delay = 220) {
      let timeout;
      return customRef((track, trigger) => ({
        get() {
          track();
          return initialValue;
        },
        set(newValue) {
          clearTimeout(timeout);
          timeout = setTimeout(() => {
            initialValue = newValue;
            trigger();
          }, delay);
        },
      }));
    }

    createApp({
      setup() {
        const busqueda = useDebouncedRef('', 180);
        const totalVisibles = ref(grid.children.length);
        const categoria = ref('todos');

        const resumenTexto = computed(() => {
          const n = totalVisibles.value;
          const cat = categoria.value === 'todos' ? 'Todas las categorías' : categoria.value;
          return `${n} obra${n === 1 ? '' : 's'} en pantalla · ${cat}`;
        });

        let observer = null;
        const sincronizar = () => {
          totalVisibles.value = grid.querySelectorAll('article, .obra-card').length || grid.children.length;
          const btnAct = document.querySelector('.filtro-chip.active, [data-cat].active');
          if (btnAct) categoria.value = btnAct.textContent.trim();
        };

        onMounted(() => {
          sincronizar();
          observer = new MutationObserver(sincronizar);
          observer.observe(grid, { childList: true });
          const searchInput = document.getElementById('search-input') || document.getElementById('buscador-obras');
          if (searchInput) {
            searchInput.addEventListener('input', (e) => {
              busqueda.value = e.target.value || '';
            });
          }
        });

        onUnmounted(() => {
          if (observer) observer.disconnect();
        });

        return { busqueda, totalVisibles, resumenTexto };
      },
      template: `
        <div style="display:flex; align-items:center; justify-content:space-between; width:100%; flex-wrap:wrap; gap:8px;">
          <span>⚡ <strong style="color:#38BDF8;">Vue 3 Reactivo</strong> · {{ resumenTexto }}</span>
          <span v-if="busqueda" style="background:rgba(242,194,48,0.16); color:#FDE047; border:1px solid rgba(242,194,48,0.4); border-radius:999px; padding:2px 10px; font-size:11px;">
            Filtro: "{{ busqueda }}"
          </span>
        </div>
      `,
    }).mount(host);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', montarVueCartelera);
  } else {
    montarVueCartelera();
  }
})(window);
