/* Journal d'audit (administration) : filtres, pagination et export. */
(function () {
    'use strict';

    function fmt(dt) {
        if (!dt) return '—';
        return new Date(dt).toLocaleString('fr-FR', {
            year: 'numeric', month: '2-digit', day: '2-digit',
            hour: '2-digit', minute: '2-digit', second: '2-digit'
        });
    }

    function actionChip(action) {
        if (!action) return '<span class="chip-action chip-autre">—</span>';
        if (action.includes('VALIDER'))   return `<span class="chip-action chip-valider">${action}</span>`;
        if (action.includes('REJETER'))   return `<span class="chip-action chip-rejeter">${action}</span>`;
        if (action.includes('FUSIONNER')) return `<span class="chip-action chip-fusionner">${action}</span>`;
        if (action.includes('SUSPENDRE')) return `<span class="chip-action chip-suspendre">${action}</span>`;
        if (action.includes('REACTIVER')) return `<span class="chip-action chip-reactiver">${action}</span>`;
        if (action.includes('CLOTURER'))  return `<span class="chip-action chip-cloturer">${action}</span>`;
        if (action.includes('IMPORT'))    return `<span class="chip-action chip-import">${action}</span>`;
        return `<span class="chip-action chip-autre">${action}</span>`;
    }

    function escapeHtml(s) {
        return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    }

    function loadJournal() {
        const query = document.getElementById('search-input').value.trim();
        const action = document.getElementById('filter-action').value;

        const params = new URLSearchParams();
        if (query) params.set('q', query);
        if (action) params.set('action', action);

        fetch(`/api/admin/audit-logs?${params}`)
            .then(adminReadJson)
            .then(logs => {
                const tbody = document.getElementById('journal-tbody');
                document.getElementById('journal-count').textContent = `${logs.length} entrée(s) trouvée(s)`;

                if (!logs.length) {
                    tbody.innerHTML = '<tr><td colspan="5"><div class="empty-state">Aucune entrée trouvée.</div></td></tr>';
                    return;
                }

                tbody.innerHTML = logs.map(l => `
                    <tr>
                        <td style="white-space:nowrap;color:var(--admin-muted);font-size:.8rem">${fmt(l.dateAction)}</td>
                        <td style="font-weight:600">${escapeHtml(l.adminNom || ('Admin #' + (l.adminId || '?')))}</td>
                        <td>${actionChip(l.action)}</td>
                        <td style="font-weight:500">${escapeHtml(l.cible || '—')}</td>
                        <td style="color:var(--admin-muted);font-size:.82rem">${escapeHtml(l.details || '—')}</td>
                    </tr>
                `).join('');
            })
            .catch(() => {
                document.getElementById('journal-tbody').innerHTML = '<tr><td colspan="5" class="empty-state">Erreur de chargement.</td></tr>';
            });
    }

    let debounce;
    document.getElementById('search-input').addEventListener('input', () => { clearTimeout(debounce); debounce = setTimeout(loadJournal, 350); });
    document.getElementById('filter-action').addEventListener('change', loadJournal);

    loadJournal();
})();
