/**
 * Celular en vertical (Etapa 14): JUNO se juega en horizontal.
 *
 * - Pantalla táctil en vertical → aviso a pantalla completa "Gira tu teléfono" (solo CSS: aparece y
 *   desaparece solo al girar, sin JavaScript en cada cuadro).
 * - Android (Chrome): al primer toque se pide pantalla completa y se fija la orientación horizontal.
 * - iPhone (Safari) no deja fijar la orientación desde una página web: el aviso explica que hay que
 *   quitar el "bloqueo de rotación" del Centro de control si el teléfono no gira.
 */
export function installRotateHint() {
  const el = document.createElement('div');
  el.className = 'rotate-hint';
  const ios = /iP(hone|od|ad)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  el.innerHTML = `
    <div class="rotate-phone" aria-hidden="true"><i></i></div>
    <h2>Gira tu teléfono</h2>
    <p>JUNO se juega en horizontal.</p>
    ${ios ? '<p class="rotate-tip">¿No gira? Abre el Centro de control y quita el <b>bloqueo de rotación</b> (el candado con flecha).</p>' : ''}`;
  document.body.appendChild(el);

  if (ios) return;
  const lock = async () => {
    window.removeEventListener('pointerdown', lock);
    try {
      if (!window.matchMedia('(pointer: coarse)').matches) return;
      if (!document.fullscreenElement) await document.documentElement.requestFullscreen?.({ navigationUI: 'hide' });
      await screen.orientation?.lock?.('landscape');
    } catch {
      // Algunos navegadores no lo permiten: queda el aviso.
    }
  };
  window.addEventListener('pointerdown', lock);
}
