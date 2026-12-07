/* Référentiel des compétences (administration) : liste, filtres, création, modification, fusion. */
(function () {
    'use strict';

    let allCompetences = [];
    let currentTab = 'VALIDEE';
    let editingCompetenceId = null;

    function statutBadge(s) {
        if (s === 'VALIDEE') return '<span class="chip chip-validee">Validée</span>';
        if (s === 'EN_ATTENTE') return '<span class="chip chip-attente">En attente</span>';
        if (s === 'REJETEE') return '<span class="chip chip-rejetee">Rejetée</span>';
        return '<span class="chip">' + escapeHtml(s) + '</span>';
    }

    function escapeHtml(s) {
        return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    }

    function loadCompetences() {
        fetch('/api/competences')
            .then(adminReadJson)
            .then(list => {
                allCompetences = list;
                updateBadges();
                updateCategoriesSelect();
                filterAndRender();
            })
            .catch(() => {
                document.getElementById('competences-tbody').innerHTML = '<tr><td colspan="6" class="empty-state">Impossible de charger les compétences.</td></tr>';
            });
    }

    function updateBadges() {
        const val = allCompetences.filter(c => c.statut === 'VALIDEE').length;
        const att = allCompetences.filter(c => c.statut === 'EN_ATTENTE').length;
        const rej = allCompetences.filter(c => c.statut === 'REJETEE').length;
        document.getElementById('badge-validees').textContent = val;
        document.getElementById('badge-attente').textContent = att;
        document.getElementById('badge-rejetees').textContent = rej;
        document.getElementById('badge-toutes').textContent = allCompetences.length;
    }

    function updateCategoriesSelect() {
        const cats = new Set(allCompetences.map(c => c.categorie).filter(Boolean));
        const sel = document.getElementById('filter-categorie');
        const cur = sel.value;
        sel.innerHTML = '<option value="">Toutes les catégories</option>' +
            [...cats].sort().map(c => `<option value="${escapeHtml(c)}"${c===cur?' selected':''}>${escapeHtml(c)}</option>`).join('');
    }

    function filterAndRender() {
        const q = document.getElementById('search-input').value.trim().toLowerCase();
        const cat = document.getElementById('filter-categorie').value;

        const filtered = allCompetences.filter(c => {
            if (currentTab !== 'TOUTES' && c.statut !== currentTab) return false;
            if (cat && c.categorie !== cat) return false;
            if (q) {
                const nom = (c.nom || '').toLowerCase();
                const categ = (c.categorie || '').toLowerCase();
                const syns = (c.synonymes || []).join(' ').toLowerCase();
                if (!nom.includes(q) && !categ.includes(q) && !syns.includes(q)) return false;
            }
            return true;
        });

        renderTable(filtered);
    }

    function renderTable(list) {
        const tbody = document.getElementById('competences-tbody');
        if (!tbody.dataset.actions) {
            tbody.dataset.actions = '1';
            tbody.addEventListener('click', e => {
                const btn = e.target.closest('button[data-action]');
                if (!btn) return;
                const id = Number(btn.dataset.id);
                if (btn.dataset.action === 'edit') window.openEdit(id);
                else if (btn.dataset.action === 'accept') window.accepterComp(id, btn);
                else if (btn.dataset.action === 'delete') window.supprimerComp(id);
            });
        }
        document.getElementById('competences-count').textContent = `${list.length} compétence(s) affichée(s)`;

        if (!list.length) {
            tbody.innerHTML = '<tr><td colspan="6"><div class="empty-state">Aucune compétence trouvée.</div></td></tr>';
            return;
        }

        tbody.innerHTML = list.map(c => {
            const syns = (c.synonymes || []).map(s => `<span class="synonyme-tag">${escapeHtml(s)}</span>`).join('');
            return `<tr>
                <td style="color:var(--admin-muted);font-size:.8rem">#${c.id}</td>
                <td style="font-weight:700;color:var(--admin-text)">${escapeHtml(c.nom || '')}</td>
                <td style="color:var(--admin-muted)">${escapeHtml(c.categorie || '—')}</td>
                <td><div class="synonymes-list">${syns || '<span style="color:var(--admin-muted)">—</span>'}</div></td>
                <td>${statutBadge(c.statut)}</td>
                <td style="text-align:right">
                    <div style="display:inline-flex;gap:.4rem">
                        <button type="button" class="btn-action btn-indigo btn-sm" data-action="edit" data-id="${c.id}">Modifier</button>
                        ${c.statut === 'EN_ATTENTE' ? `<button type="button" class="btn-action btn-green btn-sm" data-action="accept" data-id="${c.id}">Accepter</button>` : ''}
                        <button type="button" class="btn-action btn-red btn-sm" data-action="delete" data-id="${c.id}">Supprimer</button>
                    </div>
                </td>
            </tr>`;
        }).join('');
    }

    window.accepterComp = async function(id, button) {
        if (!confirm('Accepter cette compétence dans le référentiel ?')) return;
        button.disabled = true;
        try {
            const response = await fetch(`/api/admin/competences/${id}/valider`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({})
            });
            await adminReadJson(response);
            showToast('Compétence acceptée.');
            loadCompetences();
        } catch (error) {
            showToast(error.message, true);
        } finally {
            button.disabled = false;
        }
    };

    // ── Onglets ──
    document.querySelectorAll('.tab-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            currentTab = btn.dataset.tab;
            filterAndRender();
        });
    });

    // ── Suppression avec gestion 409 ──
    window.supprimerComp = function(id) {
        if (!confirm('Êtes-vous sûr de vouloir supprimer cette compétence ?')) return;

        fetch(`/api/competences/${id}`, {
            method: 'DELETE',
        }).then(async r => {
            if (r.status === 204) {
                showToast('Compétence supprimée.');
                loadCompetences();
            } else if (r.status === 409) {
                const j = await r.json().catch(() => ({}));
                showToast('Impossible : ' + (j.message || 'La compétence est déjà utilisée par des utilisateurs ou des offres.'), true);
            } else {
                const j = await r.json().catch(() => ({}));
                showToast('Erreur : ' + (j.message || r.statusText), true);
            }
        }).catch(err => showToast('Erreur réseau : ' + err.message, true));
    };

    // ── Créer / Modifier Modal ──
    window.openEdit = function(id) {
        editingCompetenceId = id;
        document.getElementById('comp-synonymes').closest('.modal-row').hidden = false;
        const comp = allCompetences.find(c => c.id === id);
        if (!comp) return;

        document.getElementById('modal-competence-title').textContent = 'Modifier la compétence';
        document.getElementById('comp-nom').value = comp.nom || '';
        document.getElementById('comp-categorie').value = comp.categorie || '';
        document.getElementById('comp-synonymes').value = (comp.synonymes || []).join(', ');
        document.getElementById('comp-error').style.display = 'none';
        openModal('modal-competence');
    };

    document.getElementById('btn-creer-modal').addEventListener('click', () => {
        editingCompetenceId = null;
        document.getElementById('comp-synonymes').closest('.modal-row').hidden = true;
        document.getElementById('modal-competence-title').textContent = 'Créer une compétence';
        document.getElementById('comp-nom').value = '';
        document.getElementById('comp-categorie').value = '';
        document.getElementById('comp-synonymes').value = '';
        document.getElementById('comp-error').style.display = 'none';
        openModal('modal-competence');
    });

    document.getElementById('btn-comp-cancel').addEventListener('click', () => closeModal('modal-competence'));
    document.getElementById('btn-comp-save').addEventListener('click', () => {
        const nom = document.getElementById('comp-nom').value.trim();
        const cat = document.getElementById('comp-categorie').value.trim();
        const synRaw = document.getElementById('comp-synonymes').value.trim();
        const errEl = document.getElementById('comp-error');
        errEl.style.display = 'none';

        if (!nom) {
            errEl.textContent = 'Le nom est obligatoire.';
            errEl.style.display = '';
            return;
        }

        const syn = synRaw ? synRaw.split(/[,;]+/).map(s => s.trim()).filter(Boolean) : [];

        if (editingCompetenceId) {
            // Modifier (PUT /api/admin/competences/{id})
            fetch(`/api/admin/competences/${editingCompetenceId}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ nom, categorie: cat, synonymes: syn })
            }).then(r => {
                if (!r.ok) return r.json().then(j => { throw new Error(j.message || 'Erreur ' + r.status); });
                closeModal('modal-competence');
                showToast('Compétence modifiée');
                loadCompetences();
            }).catch(e => { errEl.textContent = e.message; errEl.style.display = ''; });
        } else {
            // Créer (POST /api/competences)
            fetch('/api/competences', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ nom, categorie: cat })
            }).then(r => {
                if (!r.ok) return r.json().then(j => { throw new Error(j.message || 'Erreur ' + r.status); });
                closeModal('modal-competence');
                showToast('Compétence créée');
                loadCompetences();
            }).catch(e => { errEl.textContent = e.message; errEl.style.display = ''; });
        }
    });

    // ── Import CSV ──
    document.getElementById('btn-import-modal').addEventListener('click', () => {
        document.getElementById('import-file').value = '';
        document.getElementById('import-rapport').style.display = 'none';
        openModal('modal-import');
    });
    document.getElementById('btn-import-cancel').addEventListener('click', () => closeModal('modal-import'));
    document.getElementById('btn-import-submit').addEventListener('click', () => {
        const input = document.getElementById('import-file');
        if (!input.files || !input.files[0]) {
            alert('Veuillez sélectionner un fichier CSV.');
            return;
        }
        const formData = new FormData();
        formData.append('file', input.files[0]);

        fetch('/api/admin/competences/import-csv', {
            method: 'POST',
            body: formData
        }).then(adminReadJson).then(res => {
            const rap = document.getElementById('import-rapport');
            rap.innerHTML = `<strong>Rapport d'import :</strong><br/>
                Compétences créées : <strong>${res.creees || 0}</strong><br/>
                 Ignorées (doublons ou invalides) : <strong>${res.ignorees || 0}</strong>`;
            rap.style.display = '';
            showToast('Import terminé !');
            loadCompetences();
        }).catch(err => {
            alert('Erreur lors de l\'import : ' + err.message);
        });
    });

    function openModal(id) { document.getElementById(id).classList.add('open'); }
    function closeModal(id) { document.getElementById(id).classList.remove('open'); }
    document.querySelectorAll('.modal-overlay').forEach(m => {
        m.addEventListener('click', e => { if (e.target === m) closeModal(m.id); });
    });

    function showToast(msg, isError = false) {
        const t = document.createElement('div');
        t.className = 'toast';
        if (isError) t.style.borderColor = 'rgba(239,68,68,.5)';
        t.textContent = msg;
        document.body.appendChild(t);
        setTimeout(() => t.remove(), 4000);
    }

    let debounce;
    document.getElementById('search-input').addEventListener('input', () => { clearTimeout(debounce); debounce = setTimeout(filterAndRender, 300); });
    document.getElementById('filter-categorie').addEventListener('change', filterAndRender);

    loadCompetences();
})();
