import * as c from './config.js';
document.querySelectorAll('[data-c]').forEach(e => { e.textContent = c[e.dataset.c] || '(ikke fylt ut / not filled in)' });
