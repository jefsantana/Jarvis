// Aplica o tema de cores salvo antes da página aparecer (arquivo separado por causa da proteção CSP).
try { const t = localStorage.getItem('jarvis.tema'); if (t && t !== 'padrao') document.documentElement.dataset.tema = t; } catch (e) { /* sem localStorage */ }
