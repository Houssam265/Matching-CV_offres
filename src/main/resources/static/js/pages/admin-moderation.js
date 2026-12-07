/* Modération des compétences proposées : validation, rejet, fusion et traitement par lots. */
(() => {
    'use strict';

    // ── API Helpers ──
    const apiHeaders = () => {
        const h = { 'Content-Type': 'application/json' };
        return h;
    };

    async function apiRequest(method, url, body) {
        const resp = await fetch(url, {
            method,
            headers: apiHeaders(),
            body: body != null ? JSON.stringify(body) : undefined
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) {
            const err = new Error(data.message || 'Erreur lors du traitement de la requête.');
            err.status = resp.status;
            throw err;
        }
        return data;
    }

    // ── Toast ──
    function toast(msg, type = 'success') {
        const container = document.getElementById('toast-container');
        if (!container) return;
        const el = document.createElement('div');
        el.className = 'toast ' + type;
        el.textContent = msg;
        container.appendChild(el);
        setTimeout(() => el.remove(), 3500);
    }

    function escapeHtml(s) {
        if (s == null) return '';
        return String(s)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    // ── État ──
    let competences = [];
    let selected = new Set();
    let currentRoleFilter = '';
    let currentSearchQuery = '';
    let allValideesCache = null;

    // Éléments DOM
    const zone = document.getElementById('mod-zone');
    const toolbarCount = document.getElementById('toolbar-count');
    const btnValiderGroupe = document.getElementById('btn-valider-groupe');
    const btnRejeterGroupe = document.getElementById('btn-rejeter-groupe');
    const btnToutSelectionner = document.getElementById('btn-tout-selectionner');
    const searchInput = document.getElementById('mod-search');

    // ── Badge Sidebar ──
    function updateSidebarBadge(count) {
        const badge = document.getElementById('sidebar-badge-moderation');
        if (!badge) return;
        if (count > 0) {
            badge.textContent = count;
            badge.style.display = 'inline-block';
        } else {
            badge.textContent = '0';
            badge.style.display = 'none';
        }
    }

    // ── Chargement de la file ──
    async function charger() {
        zone.innerHTML = `
            <div class="loading-center">
                <div class="spinner"></div>
                <span>Chargement de la file de modération…</span>
            </div>
        `;
        selected.clear();
        updateToolbar();

        try {
            const params = new URLSearchParams();
            if (currentRoleFilter) params.append('role', currentRoleFilter);
            if (currentSearchQuery) params.append('recherche', currentSearchQuery);
            const queryStr = params.toString() ? '?' + params.toString() : '';

            competences = await apiRequest('GET', '/api/admin/moderation' + queryStr);
            renderQueue();

            // Actualise le badge via le count global
            const countData = await apiRequest('GET', '/api/admin/moderation/count').catch(() => ({ count: competences.length }));
            updateSidebarBadge(countData.count ?? competences.length);
        } catch (e) {
            renderErrorState(e.message || 'Une erreur est survenue lors du chargement des compétences.');
        }
    }

    function renderErrorState(message) {
        zone.innerHTML = `
            <div class="mod-error-card">
                <div class="mod-error-body">
                    <h3 class="mod-error-title">Impossible de charger la file</h3>
                    <p class="mod-error-msg">${escapeHtml(message)}</p>
                </div>
                <button type="button" class="btn-action btn-green" id="btn-reessayer">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67"/></svg>
                    Réessayer
                </button>
            </div>
        `;
        document.getElementById('btn-reessayer')?.addEventListener('click', charger);
    }

    function renderQueue() {
        if (!competences || !competences.length) {
            zone.innerHTML = `
                <div class="mod-empty">
                    <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                        <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/>
                        <polyline points="22 4 12 14.01 9 11.01"/>
                    </svg>
                    <h3>Aucune compétence en attente</h3>
                    <p>${currentRoleFilter || currentSearchQuery ? 'Aucun résultat ne correspond aux filtres appliqués.' : 'Toutes les propositions ont été modérées. La file est à jour.'}</p>
                </div>
            `;
            updateToolbar();
            return;
        }

        zone.innerHTML = '<div class="mod-grid" id="mod-grid"></div>';
        const grid = document.getElementById('mod-grid');
        competences.forEach(c => grid.appendChild(buildCard(c)));
        updateToolbar();
    }

    function buildCard(c) {
        const el = document.createElement('article');
        el.className = 'mod-card';
        el.dataset.id = c.id;

        // Doublons probables (cliquables pour lancer la fusion pré-remplie)
        const doublons = c.doublonsProbables || c.doublonsPotentiels || [];
        const doublonsHtml = doublons.length > 0 ? `
            <div class="mod-card-doublons">
                <span style="font-weight:700;">Doublons probables :</span>
                ${doublons.map(d => `<button type="button" class="chip-doublon" data-action="quick-fusion" data-id="${c.id}" data-cible-nom="${escapeHtml(d)}" title="Fusionner directement dans « ${escapeHtml(d)} »">${escapeHtml(d)}</button>`).join('')}
            </div>
        ` : '';

        // Synonymes
        const syns = c.synonymes || [];
        const synsHtml = syns.length > 0 ? `
            <div class="mod-card-synonymes">Synonymes : <span>${escapeHtml(syns.join(', '))}</span></div>
        ` : '';

        // Dates et usages
        const dateVal = c.dateProposition || c.dateCreation;
        const dateStr = dateVal ? new Date(dateVal).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
        const usageCount = c.usage != null ? c.usage : (c.usages || 0);
        const usageLabel = usageCount === 0 ? 'Non utilisée' : `${usageCount} utilisation${usageCount > 1 ? 's' : ''}`;

        // Auteur
        const auteurNom = c.proposeeParNom || (c.proposeePar ? (c.proposeePar.prenom + ' ' + c.proposeePar.nom).trim() : null);
        const auteurRole = c.proposeeParRole || (c.proposeePar ? c.proposeePar.role : null);
        const roleLabel = auteurRole === 'RECRUTEUR' ? 'Recruteur' : 'Étudiant';
        const auteurClass = auteurRole === 'RECRUTEUR' ? 'chip-auteur recruteur' : 'chip-auteur';

        el.innerHTML = `
            <div class="mod-card-top">
                <input type="checkbox" class="mod-card-check" aria-label="Sélectionner ${escapeHtml(c.nom)}" data-id="${c.id}" />
                <div class="mod-card-body">
                    <div class="mod-card-header">
                        <h3 class="mod-card-name">${escapeHtml(c.nom)}</h3>
                        ${c.categorie ? `<span class="meta-chip chip-categorie">${escapeHtml(c.categorie)}</span>` : ''}
                    </div>
                    <div class="mod-card-meta">
                        ${auteurNom ? `<span class="meta-chip ${auteurClass}">${escapeHtml(auteurNom)} &bull; ${roleLabel}</span>` : ''}
                        <span class="meta-chip chip-date">${dateStr}</span>
                        <span class="meta-chip chip-usage">${usageLabel}</span>
                    </div>
                    ${doublonsHtml}
                    ${synsHtml}
                    <div class="mod-card-actions">
                        <button type="button" class="btn-action btn-green" data-action="valider" data-id="${c.id}">
                            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                            Valider
                        </button>
                        <button type="button" class="btn-action btn-outline-green" data-action="modifier-valider" data-id="${c.id}">
                            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                            Modifier & Valider
                        </button>
                        <button type="button" class="btn-action btn-red" data-action="rejeter" data-id="${c.id}">
                            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                            Rejeter
                        </button>
                        <button type="button" class="btn-action btn-amber" data-action="fusionner" data-id="${c.id}">
                            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="16 3 21 3 21 8"/><line x1="4" y1="20" x2="21" y2="3"/><polyline points="21 16 21 21 16 21"/><line x1="15" y1="15" x2="21" y2="21"/><line x1="4" y1="4" x2="9" y2="9"/></svg>
                            Fusionner
                        </button>
                    </div>
                </div>
            </div>
        `;

        // Checkbox sélection
        const cb = el.querySelector('.mod-card-check');
        cb.addEventListener('change', (e) => {
            if (e.target.checked) {
                selected.add(c.id);
                el.classList.add('selected');
            } else {
                selected.delete(c.id);
                el.classList.remove('selected');
            }
            updateToolbar();
        });

        // Actions
        el.querySelectorAll('[data-action]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const action = btn.dataset.action;
                const id = parseInt(btn.dataset.id, 10);
                const comp = competences.find(x => x.id === id);
                if (action === 'valider') validerTelQuel(id, comp?.nom);
                if (action === 'modifier-valider') openModalValider(comp);
                if (action === 'rejeter') openModalRejeter(id);
                if (action === 'fusionner') openModalFusionner(comp);
                if (action === 'quick-fusion') {
                    const cibleNom = btn.dataset.cibleNom;
                    openModalFusionner(comp, cibleNom);
                }
            });
        });

        return el;
    }

    function updateToolbar() {
        const n = selected.size;
        const total = competences.length;

        btnValiderGroupe.disabled = (n === 0);
        btnRejeterGroupe.disabled = (n === 0);
        btnToutSelectionner.disabled = (total === 0);

        if (n > 0) {
            toolbarCount.textContent = `${n} sélectionnée${n > 1 ? 's' : ''} sur ${total}`;
        } else {
            toolbarCount.textContent = `${total} en attente`;
        }

        const allSelected = total > 0 && n === total;
        btnToutSelectionner.textContent = allSelected ? 'Tout désélectionner' : 'Tout sélectionner';
    }

    // ── Tout sélectionner ──
    btnToutSelectionner.addEventListener('click', () => {
        if (!competences.length) return;
        const allIds = competences.map(c => c.id);
        const allSelected = allIds.every(id => selected.has(id));

        document.querySelectorAll('.mod-card-check').forEach(cb => {
            cb.checked = !allSelected;
            const card = cb.closest('.mod-card');
            const id = parseInt(cb.dataset.id, 10);
            if (!allSelected) {
                selected.add(id);
                card?.classList.add('selected');
            } else {
                selected.delete(id);
                card?.classList.remove('selected');
            }
        });
        updateToolbar();
    });

    // ── Validation directe (tel quel) ──
    async function validerTelQuel(id, nom) {
        try {
            await apiRequest('POST', `/api/admin/competences/${id}/valider`, {});
            toast(`Compétence « ${nom || id} » validée.`);
            charger();
        } catch (e) {
            toast(e.message, 'error');
            if (e.status === 409) charger();
        }
    }

    // ── Modale Valider avec modifications ──
    let currentValComp = null;
    function openModalValider(comp) {
        if (!comp) return;
        currentValComp = comp;
        document.getElementById('val-alert').style.display = 'none';
        document.getElementById('val-nom').value = comp.nom || '';
        document.getElementById('val-categorie').value = comp.categorie || '';
        document.getElementById('val-synonymes').value = (comp.synonymes || []).join(', ');
        openModal('modal-valider');
    }

    document.getElementById('val-cancel').onclick = () => closeModal('modal-valider');
    document.getElementById('val-confirm').onclick = async () => {
        if (!currentValComp) return;
        const nom = document.getElementById('val-nom').value.trim();
        const categorie = document.getElementById('val-categorie').value.trim();
        const synonymes = document.getElementById('val-synonymes').value
            .split(',')
            .map(s => s.trim())
            .filter(Boolean);

        const alertBox = document.getElementById('val-alert');
        alertBox.style.display = 'none';

        try {
            await apiRequest('POST', `/api/admin/competences/${currentValComp.id}/valider`, {
                nom: nom || currentValComp.nom,
                categorie: categorie || null,
                synonymes
            });
            closeModal('modal-valider');
            toast('Compétence validée avec succès.');
            charger();
        } catch (e) {
            alertBox.textContent = e.message;
            alertBox.style.display = 'block';
            if (e.status === 409 && e.message.includes('fusionner')) {
                // Propose bouton pour fusionner directement
                const btnFus = document.createElement('button');
                btnFus.className = 'btn-action btn-amber';
                btnFus.style.marginTop = '.5rem';
                btnFus.textContent = 'Ouvrir la fusion';
                btnFus.onclick = () => {
                    closeModal('modal-valider');
                    openModalFusionner(currentValComp, nom);
                };
                alertBox.appendChild(document.createElement('br'));
                alertBox.appendChild(btnFus);
            }
        }
    };

    // ── Modale Rejeter ──
    let pendingRejectTarget = null; // ID unique ou tableau d'IDs
    function openModalRejeter(target) {
        pendingRejectTarget = target;
        document.getElementById('rej-motif').value = '';
        openModal('modal-rejeter');
    }

    document.getElementById('rej-cancel').onclick = () => closeModal('modal-rejeter');
    document.getElementById('rej-confirm').onclick = async () => {
        const motif = document.getElementById('rej-motif').value.trim();
        try {
            if (Array.isArray(pendingRejectTarget)) {
                await apiRequest('POST', '/api/admin/competences/rejeter-lot', {
                    ids: pendingRejectTarget,
                    motif: motif || null
                });
                toast(`${pendingRejectTarget.length} compétence(s) rejetée(s).`);
            } else {
                await apiRequest('POST', `/api/admin/competences/${pendingRejectTarget}/rejeter`, {
                    motif: motif || null
                });
                toast('Compétence rejetée.');
            }
            closeModal('modal-rejeter');
            charger();
        } catch (e) {
            toast(e.message, 'error');
            if (e.status === 409) {
                closeModal('modal-rejeter');
                charger();
            }
        }
    };

    // ── Actions groupées ──
    btnValiderGroupe.onclick = async () => {
        if (!selected.size) return;
        if (!confirm(`Confirmez-vous la validation groupée de ${selected.size} compétence(s) ?`)) return;
        try {
            await apiRequest('POST', '/api/admin/competences/valider-lot', { ids: [...selected] });
            toast(`${selected.size} compétence(s) validée(s).`);
            charger();
        } catch (e) {
            toast(e.message, 'error');
        }
    };

    btnRejeterGroupe.onclick = () => {
        if (!selected.size) return;
        openModalRejeter([...selected]);
    };

    // ── Modale Fusionner ──
    let fusSrcComp = null;
    let fusSelectedCibleId = null;

    async function ensureValideesLoaded() {
        if (!allValideesCache) {
            try {
                const resp = await fetch('/api/competences');
                const list = await resp.json();
                allValideesCache = list.filter(c => c.statut === 'VALIDEE');
            } catch {
                allValideesCache = [];
            }
        }
        return allValideesCache;
    }

    async function openModalFusionner(sourceComp, preselectedCibleNom = null) {
        if (!sourceComp) return;
        fusSrcComp = sourceComp;
        fusSelectedCibleId = null;

        document.getElementById('fus-alert').style.display = 'none';
        document.getElementById('fus-source-info').innerHTML =
            `Compétence source : <strong>« ${escapeHtml(sourceComp.nom)} »</strong> (sera supprimée après fusion).`;
        document.getElementById('fus-search').value = '';
        document.getElementById('fus-cible-display').textContent = 'Aucune cible choisie';
        document.getElementById('fus-confirm').disabled = true;

        const validees = await ensureValideesLoaded();

        // Doublons probables pré-proposés
        const doublons = sourceComp.doublonsProbables || sourceComp.doublonsPotentiels || [];
        const doublonsContainer = document.getElementById('fus-doublons-container');
        const doublonsChips = document.getElementById('fus-doublons-chips');

        if (doublons.length > 0) {
            doublonsContainer.style.display = 'block';
            doublonsChips.innerHTML = doublons.map(nom => `
                <button type="button" class="chip-doublon" style="background:#eef6f2;color:#184b32;border-color:#b8deca;font-size:.82rem;padding:3px 10px;" data-pick-nom="${escapeHtml(nom)}">
                    ${escapeHtml(nom)}
                </button>
            `).join('');

            doublonsChips.querySelectorAll('[data-pick-nom]').forEach(btn => {
                btn.onclick = () => {
                    const cible = validees.find(v => v.nom.toLowerCase() === btn.dataset.pickNom.toLowerCase());
                    if (cible) {
                        selectCible(cible.id, cible.nom);
                    } else {
                        document.getElementById('fus-search').value = btn.dataset.pickNom;
                        filterSuggestions(btn.dataset.pickNom);
                    }
                };
            });
        } else {
            doublonsContainer.style.display = 'none';
        }

        // Si une cible était pré-sélectionnée
        if (preselectedCibleNom) {
            const cible = validees.find(v => v.nom.toLowerCase() === preselectedCibleNom.toLowerCase());
            if (cible) {
                selectCible(cible.id, cible.nom);
            } else {
                document.getElementById('fus-search').value = preselectedCibleNom;
                filterSuggestions(preselectedCibleNom);
            }
        }

        openModal('modal-fusionner');
    }

    function selectCible(cibleId, cibleNom) {
        fusSelectedCibleId = cibleId;
        document.getElementById('fus-cible-display').innerHTML = `« ${escapeHtml(cibleNom)} » <span style="font-weight:normal;color:#2e9c65;">(Prête pour fusion)</span>`;
        document.getElementById('fus-confirm').disabled = false;
        document.getElementById('fus-suggestions').style.display = 'none';
    }

    function filterSuggestions(query) {
        const box = document.getElementById('fus-suggestions');
        const q = query.trim().toLowerCase();
        if (!q || !allValideesCache) {
            box.style.display = 'none';
            return;
        }

        const matches = allValideesCache
            .filter(c => c.id !== fusSrcComp?.id && (
                c.nom.toLowerCase().includes(q) ||
                (c.synonymes && c.synonymes.some(s => s.toLowerCase().includes(q)))
            ))
            .slice(0, 8);

        if (!matches.length) {
            box.style.display = 'block';
            box.innerHTML = '<div style="padding:.5rem;font-size:.8rem;color:var(--admin-muted);text-align:center;">Aucune compétence validée trouvée.</div>';
            return;
        }

        box.style.display = 'block';
        box.innerHTML = matches.map(c => `
            <button type="button" class="fus-sugg-btn ${c.id === fusSelectedCibleId ? 'active' : ''}" data-cible-id="${c.id}" data-cible-nom="${escapeHtml(c.nom)}">
                <span>${escapeHtml(c.nom)} ${c.categorie ? `<em style="font-size:.75rem;color:var(--admin-muted);font-weight:normal;">(${escapeHtml(c.categorie)})</em>` : ''}</span>
                <span style="font-size:.72rem;color:#2e9c65;">Choisir</span>
            </button>
        `).join('');

        box.querySelectorAll('.fus-sugg-btn').forEach(btn => {
            btn.onclick = () => {
                const id = parseInt(btn.dataset.cibleId, 10);
                const nom = btn.dataset.cibleNom;
                selectCible(id, nom);
            };
        });
    }

    document.getElementById('fus-search').addEventListener('input', (e) => {
        filterSuggestions(e.target.value);
    });

    document.getElementById('fus-cancel').onclick = () => closeModal('modal-fusionner');
    document.getElementById('fus-confirm').onclick = async () => {
        if (!fusSrcComp || !fusSelectedCibleId) return;
        const alertBox = document.getElementById('fus-alert');
        alertBox.style.display = 'none';

        try {
            await apiRequest('POST', `/api/admin/competences/${fusSrcComp.id}/fusionner`, {
                cibleId: fusSelectedCibleId
            });
            closeModal('modal-fusionner');
            toast('Compétence fusionnée avec succès.');
            allValideesCache = null; // invalide le cache
            charger();
        } catch (e) {
            alertBox.textContent = e.message;
            alertBox.style.display = 'block';
        }
    };

    // ── Gestionnaires de Modales ──
    function openModal(id) {
        document.getElementById(id)?.classList.add('open');
    }
    function closeModal(id) {
        document.getElementById(id)?.classList.remove('open');
    }
    document.querySelectorAll('.modal-overlay').forEach(overlay => {
        overlay.addEventListener('click', (e) => {
            if (e.target === overlay) overlay.classList.remove('open');
        });
    });

    // ── Filtres de la barre ──
    document.querySelectorAll('.mod-pill-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.mod-pill-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            currentRoleFilter = btn.dataset.role || '';
            charger();
        });
    });

    let searchTimer = null;
    searchInput.addEventListener('input', (e) => {
        clearTimeout(searchTimer);
        searchTimer = setTimeout(() => {
            currentSearchQuery = e.target.value.trim();
            charger();
        }, 300);
    });

    // ── Écoute en direct des notifications COMPETENCE_A_MODERER ──
    window.addEventListener('matchingcv-notification', (e) => {
        if (e.detail?.type === 'COMPETENCE_A_MODERER' || e.detail?.type?.includes('COMPETENCE')) {
            charger();
        }
    });

    // ── Initialisation ──
    charger();
})();
