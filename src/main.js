/**
 * Punto de entrada de JUNO.
 * Carga los modelos 3D, luego crea el juego y lo arranca.
 */
import './ui/styles.css';
import { Game } from './core/Game.js';
import { Assets } from './world/models/Assets.js';
import { installRotateHint } from './ui/RotateHint.js';

installRotateHint();

const loading = document.createElement('div');
loading.className = 'juno-loading';
loading.innerHTML = '<span class="juno-loading-logo">JUNO</span><span class="juno-loading-text">Cargando…</span>';
document.body.appendChild(loading);

async function boot() {
  await Assets.load((done, total) => {
    loading.querySelector('.juno-loading-text').textContent = `Cargando modelos… ${Math.round((done / total) * 100)}%`;
  });

  const game = new Game({
    canvas: document.getElementById('game-canvas'),
    uiRoot: document.getElementById('ui-root'),
  });
  game.start();
  loading.classList.add('is-done');
  setTimeout(() => loading.remove(), 500);

  // Acceso de depuración desde la consola durante el desarrollo.
  if (import.meta.env.DEV) window.__JUNO__ = game;
}

boot();
