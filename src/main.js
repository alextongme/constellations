import './styles/main.css';
import { createScene } from './scripts/scene.js';

const container = document.getElementById('scene-container');
createScene(container);

// Toggle hero overlay
const dismissBtn = document.getElementById('hud-dismiss');
const showBtn = document.getElementById('hud-show');
const hudCenter = document.getElementById('hud-center');

if (dismissBtn && showBtn && hudCenter) {
  dismissBtn.addEventListener('click', () => {
    hudCenter.classList.add('hidden');
    showBtn.style.display = 'flex';
  });
  showBtn.addEventListener('click', () => {
    hudCenter.classList.remove('hidden');
    showBtn.style.display = 'none';
  });
}

// Rhino home link: a mouse moving onto it starts the graze <animate> in its path.
// Touch and reduced motion get the colour change only.
document.addEventListener('pointerover', function (event) {
  var link = event.target.closest && event.target.closest('.rhino-link');
  if (!link || event.pointerType !== 'mouse' || link.contains(event.relatedTarget)) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  var graze = link.querySelector('animate');
  var now = Date.now();
  if (!graze || !graze.beginElement || now - (link.grazedAt || 0) < 1600) return;
  link.grazedAt = now;
  graze.beginElement();
});
