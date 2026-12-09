/* Offres publiées (administration) : recherche, filtres, clôture et suppression. */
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
                const btn = e.target.closest('button[data-action]');
                if (!btn) return;
                if (btn.dataset.action === 'cloturer') window.openCloturer(Number(btn.dataset.id), btn.dataset.title);
                else if (btn.dataset.action === 'supprimer') openSupprimer(Number(btn.dataset.id), btn.dataset.title, Number(btn.dataset.nb || 0));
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
                    <div class="table-actions">
                    ${canClose
                        ? `<button type="button" class="btn-action btn-amber btn-sm" data-action="cloturer" data-id="${o.id}" data-title="${escHtml(o.titre || '')}">Clôturer</button>`
                        : ''}
                    <button type="button" class="btn-action btn-red btn-sm" data-action="supprimer" data-id="${o.id}" data-nb="${o.nbCandidatures || 0}" data-title="${escHtml(o.titre || '')}">Supprimer</button>
                    </div>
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

    // ── Supprimer ──
    function openSupprimer(id, titre, nb) {
        selectedOffreId = id;
        document.getElementById('modal-supprimer-desc').textContent = `Offre : « ${titre} »`;
        document.getElementById('modal-supprimer-impact').textContent = nb
            ? `Ses ${nb} candidature(s), leurs messages et leur historique seront aussi supprimés. Le recruteur et les candidats seront prévenus.`
            : 'Aucune candidature n’est liée à cette offre. Le recruteur sera prévenu.';
        document.getElementById('supprimer-motif').value = '';
        document.getElementById('supprimer-error').style.display = 'none';
        openModal('modal-supprimer');
    }

    document.getElementById('btn-supprimer-confirm').addEventListener('click', e => {
        const btn = e.currentTarget;
        const errEl = document.getElementById('supprimer-error');
        errEl.style.display = 'none';
        btn.disabled = true;
        fetch(`${MVN_API}/offres/${selectedOffreId}`, {
            method: 'DELETE',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ motif: document.getElementById('supprimer-motif').value.trim() || null })
        }).then(async r => {
            const d = await r.json().catch(() => null);
            if (!r.ok) throw new Error(d?.message || 'Suppression impossible.');
            closeModal('modal-supprimer');
            showToast(d?.message || 'Offre supprimée.');
            loadOffres();
        }).catch(err => { errEl.textContent = err.message; errEl.style.display = ''; })
          .finally(() => { btn.disabled = false; });
    });
    document.getElementById('btn-supprimer-cancel').addEventListener('click', () => closeModal('modal-supprimer'));
    document.getElementById('modal-supprimer').addEventListener('click', e => { if (e.target === e.currentTarget) closeModal('modal-supprimer'); });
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
