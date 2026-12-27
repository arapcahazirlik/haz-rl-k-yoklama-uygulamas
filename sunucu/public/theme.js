try { const t = localStorage.getItem('tema'); if (t) document.documentElement.dataset.theme = t; } catch { /* storage off */ }
