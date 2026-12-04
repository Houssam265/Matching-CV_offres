/* Offres publiées (administration) : recherche, filtres et clôture. */
(function () {
    'use strict';

    const MVN_API = '/api/admin';
    let allOffres = [];
    let selectedOffreId = null;

    function fmt(dt) {
        if (!dt) return '—';
        return new Date(dt).toLocaleDateString('fr-FR');
    }
    function escHtml(s) {
        return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    }
    function statutChip(s) {
        if (s === 'ACTIVE') return '<span class="chip chip-active">Active</span>';
        if (s === 'CLOTUREE') return '<span class="chip chip-cloturee">Clôturée</span>';
        return '<span class="chip chip-draft">' + escHtml(s) + '</span>';
    }

    function loadOffres() {
        const q = document.getElementById('search-input').value.trim();
        const statut = document.getElementById('filter-statut').value;
        const domaine = document.getElementById('filter-domaine').value;

        const params = new URLSearchParams();
        if (q) params.set('q', q);
        if (statut) params.set('statut', statut);
        if (domaine) params.set('domaine', domaine);

        fetch(`${MVN_API}/offres?${params}`)
            .then(adminReadJson)
            .then(data => {
                allOffres = data;

                // Populate domaine filter
                const domSet = new Set(data.map(o => o.domaine).filter(Boolean));
                const sel = document.getElementById('filter-domaine');
                const cur = sel.value;
                sel.innerHTML = '<option value="">Tous les domaines</option>' +
                    [...domSet].sort().map(d => `<option value="${escHtml(d)}"${d===cur?' selected':''}>${escHtml(d)}</option>`).join('');

                renderTable(data);
            })
            .catch(() => {
                document.getElementById('offres-tbody').innerHTML = '<tr><td colspan="7" class="empty-state">Erreur de chargement.</td></tr>';
            });
    }

    function renderTable(offres) {
        const tbody = document.getElementById('offres-tbody');
        if (!tbody.dataset.actions) {
            tbody.dataset.actions = '1';
            tbody.addEventListener('click', e => {
                const btn = e.target.closest('button[data-action="cloturer"]');
                if (btn) window.openCloturer(Number(btn.dataset.id), btn.dataset.title);
            });
        }
        document.getElementById('offres-count').textContent = `${offres.length} offre(s)`;
        if (!offres.length) {
            tbody.innerHTML = '<tr><td colspan="7"><div class="empty-state">Aucune offre trouvée.</div></td></tr>';
            return;
        }
        tbody.innerHTML = offres.map(o => {
            const canClose = o.statut === 'ACTIVE';
            return `<tr>
                <td>
                    <div style="font-weight:600">${escHtml(o.titre || '—')}</div>
                    <div style="font-size:.78rem;color:var(--admin-muted)">${escHtml(o.typeContrat || '')} · ${escHtml(o.localisation || '')}</div>
                </td>
                <td style="color:var(--admin-muted)">${escHtml(o.entreprise || '—')}</td>
                <td style="color:var(--admin-muted)">${escHtml(o.domaine || '—')}</td>
                <td>${statutChip(o.statut)}</td>
                <td style="color:var(--admin-muted)">${fmt(o.datePublication)}</td>
                <td style="text-align:center;font-weight:600">${o.nbCandidatures != null ? o.nbCandidatures : '—'}</td>
                <td>
                    ${canClose
                        ? `<button type="button" class="btn-action btn-red btn-sm" data-action="cloturer" data-id="${o.id}" data-title="${escHtml(o.titre || '')}">Clôturer</button>`
                        : '<span style="color:var(--admin-muted);font-size:.8rem">—</span>'}
                </td>
            </tr>`;
        }).join('');
    }

    // ── Clôturer ──
    window.openCloturer = function(id, titre) {
        selectedOffreId = id;
        document.getElementById('modal-cloturer-desc').textContent = `Offre : « ${titre} »`;
        document.getElementById('motif-textarea').value = '';
        document.getElementById('cloturer-error').style.display = 'none';
        openModal('modal-cloturer');
    };

    document.getElementById('btn-cloturer-confirm').addEventListener('click', () => {
        const motif = document.getElementById('motif-textarea').value.trim();
        const errEl = document.getElementById('cloturer-error');
        errEl.style.display = 'none';

        fetch(`${MVN_API}/offres/${selectedOffreId}/cloturer`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ motif: motif || null })
        }).then(r => {
            if (!r.ok) return r.json().then(j => { throw new Error(j.message || 'Erreur ' + r.status); });
            closeModal('modal-cloturer');
            showToast('Offre clôturée avec succès');
            loadOffres();
        }).catch(e => { errEl.textContent = e.message; errEl.style.display = ''; });
    });

    document.getElementById('btn-cloturer-cancel').addEventListener('click', () => closeModal('modal-cloturer'));
    document.getElementById('modal-cloturer').addEventListener('click', e => { if (e.target === e.currentTarget) closeModal('modal-cloturer'); });

    function openModal(id) { document.getElementById(id).classList.add('open'); }
    function closeModal(id) { document.getElementById(id).classList.remove('open'); }

    function showToast(msg, isError = false) {
        const t = document.createElement('div');
        t.className = 'toast';
        if (isError) t.style.borderColor = 'rgba(239,68,68,.5)';
        t.textContent = msg;
        document.body.appendChild(t);
        setTimeout(() => t.remove(), 4000);
    }

    let debounce;
    document.getElementById('search-input').addEventListener('input', () => { clearTimeout(debounce); debounce = setTimeout(loadOffres, 350); });
    document.getElementById('filter-statut').addEventListener('change', loadOffres);
    document.getElementById('filter-domaine').addEventListener('change', loadOffres);

    loadOffres();
})();
