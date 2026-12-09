/* Comptes utilisateurs (administration) : recherche, fiche, activation et création d'administrateurs. */
(function () {
    'use strict';

    const MVN_API = '/api/admin';
    const user = MatchingCVSession.read();
    // ── State ──
    let allUsers = [];
    let currentDetailUser = null;

    function fmt(dt) {
        if (!dt) return '—';
        return new Date(dt).toLocaleDateString('fr-FR');
    }
    function roleChip(r) {
        if (r === 'ETUDIANT') return '<span class="chip chip-etudiant">Candidat</span>';
        if (r === 'RECRUTEUR') return '<span class="chip chip-recruteur">Recruteur</span>';
        return '<span class="chip chip-admin">Admin</span>';
    }

    // Lien direct depuis un signalement : ?q=Nom pré-remplit la recherche.
    const params0 = new URLSearchParams(location.search);
    const initialQuery = params0.get('q');
    if (initialQuery) document.getElementById('search-input').value = initialQuery;
    // Lien depuis le tableau de bord : ?role=ETUDIANT ou ?role=RECRUTEUR.
    const initialRole = params0.get('role');
    if (initialRole && document.querySelector(`#filter-role option[value="${CSS.escape(initialRole)}"]`))
        document.getElementById('filter-role').value = initialRole;

    // ── Load users ──
    function loadUsers() {
        const q = document.getElementById('search-input').value.trim();
        const role = document.getElementById('filter-role').value;
        const actif = document.getElementById('filter-actif').value;

        const params = new URLSearchParams();
        if (q)    params.set('q', q);
        if (role) params.set('role', role);
        if (actif !== '') params.set('actif', actif);

        fetch(`${MVN_API}/utilisateurs?${params}`)
            .then(adminReadJson)
            .then(data => {
                allUsers = data;
                renderTable(data);
            })
            .catch(err => {
                console.error(err);
                document.getElementById('users-tbody').innerHTML = '<tr><td colspan="6" class="empty-state">Erreur de chargement.</td></tr>';
            });
    }

    function renderTable(users) {
        const tbody = document.getElementById('users-tbody');
        if (!tbody.dataset.actions) {
            tbody.dataset.actions = '1';
            tbody.addEventListener('click', e => {
                const btn = e.target.closest('button[data-action]');
                if (!btn) return;
                const id = Number(btn.dataset.id);
                if (btn.dataset.action === 'detail') window.openDetail(id);
                else if (btn.dataset.action === 'statut') window.toggleStatut(id, btn.dataset.actif === 'true');
                else if (btn.dataset.action === 'supprimer') supprimerUtilisateur(id, btn.dataset.nom);
            });
        }
        document.getElementById('users-count').textContent = `${users.length} utilisateur(s)`;
        if (!users.length) {
            tbody.innerHTML = '<tr><td colspan="6"><div class="empty-state">Aucun utilisateur trouvé.</div></td></tr>';
            return;
        }
        tbody.innerHTML = users.map(u => {
            const statusChip = u.actif
                ? '<span class="chip chip-actif">Actif</span>'
                : '<span class="chip chip-suspendu">Suspendu</span>';
            const org = u.organisation || '—';
            const toggleLabel = u.actif ? 'Suspendre' : 'Réactiver';
            const toggleClass = u.actif ? 'btn-red' : 'btn-green';
            const moi = Number(u.id) === Number(window.MatchingCVSession?.read()?.id);
            return `<tr>
                <td>
                    <div class="user-name">${escHtml(u.prenom || '')} ${escHtml(u.nom || '')}</div>
                    <div class="user-email">${escHtml(u.email || '')}</div>
                </td>
                <td>${roleChip(u.role)}</td>
                <td style="color:var(--admin-muted)">${escHtml(org)}</td>
                <td>${statusChip}</td>
                <td style="color:var(--admin-muted)">${fmt(u.dateInscription)}</td>
                <td>
                    <div class="table-actions">
                        <button type="button" class="btn-action btn-indigo btn-sm" data-action="detail" data-id="${u.id}">Fiche</button>
                        ${moi ? '<span class="chip" title="Vous ne pouvez pas suspendre votre propre compte">Vous</span>'
                              : `<button type="button" class="btn-action ${toggleClass} btn-sm" data-action="statut" data-id="${u.id}" data-actif="${!u.actif}">${toggleLabel}</button>`}
                        ${moi || u.role === 'ADMIN' ? ''
                              : `<button type="button" class="btn-action btn-danger-solid btn-sm" data-action="supprimer" data-id="${u.id}" data-nom="${escHtml(`${u.prenom || ''} ${u.nom || ''}`.trim() || u.email || '')}" title="Supprimer définitivement ce compte">Supprimer</button>`}
                    </div>
                </td>
            </tr>`;
        }).join('');
    }

    function escHtml(s) {
        return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    }

    // ── Toggle statut ──
    window.toggleStatut = function(id, actif) {
        if (!confirm(actif ? 'Réactiver ce compte ?' : 'Suspendre ce compte ?')) return;
        fetch(`${MVN_API}/utilisateurs/${id}/statut`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ actif })
        }).then(async r => {
            if (!r.ok) { const d = await r.json().catch(() => null); throw new Error(d?.message || 'Opération impossible.'); }
            showToast(actif ? 'Utilisateur réactivé' : 'Utilisateur suspendu');
            loadUsers();
        }).catch(e => { showToast(e.message, true); });
    };

    // ── Suppression définitive ──
    function supprimerUtilisateur(id, nom) {
        const saisie = prompt(`Supprimer définitivement le compte de ${nom} ?\n\n`
            + 'Ses données personnelles et documents seront effacés, ses coordonnées anonymisées et ses sessions fermées. '
            + 'Ses candidatures en cours seront retirées (ou ses offres actives clôturées).\n\n'
            + 'Tapez SUPPRIMER pour confirmer.');
        if (saisie === null) return;
        if (saisie.trim().toUpperCase() !== 'SUPPRIMER') { showToast('Suppression annulée : confirmation incorrecte.', true); return; }
        fetch(`${MVN_API}/utilisateurs/${id}`, { method: 'DELETE' })
            .then(async r => {
                const d = await r.json().catch(() => null);
                if (!r.ok) throw new Error(d?.message || 'Suppression impossible.');
                showToast(d?.message || 'Compte supprimé.');
                loadUsers();
            })
            .catch(e => showToast(e.message, true));
    }

    // ── Fiche détaillée ──
    window.openDetail = function(id) {
        fetch(`${MVN_API}/utilisateurs/${id}`)
            .then(adminReadJson)
            .then(d => {
                currentDetailUser = d;
                const content = document.getElementById('modal-detail-content');
                const rows = [
                    ['ID', d.id],
                    ['Prénom', d.prenom || '—'],
                    ['Nom', d.nom || '—'],
                    ['Email', d.email || '—'],
                    ['Rôle', ({ ETUDIANT: 'Candidat', RECRUTEUR: 'Recruteur', ADMIN: 'Administrateur' })[d.role] || '—'],
                    ['Statut', d.actif ? 'Actif' : 'Suspendu'],
                    ['Inscription', fmt(d.dateInscription)],
                ];
                if (d.role === 'ETUDIANT') {
                    rows.push(['Filière', d.filiere || '—']);
                    rows.push(['Établissement', d.etablissement || '—']);
                    rows.push(['Compétences', d.nbCompetences || 0]);
                    rows.push(['Projets', d.nbProjets || 0]);
                    rows.push(['Candidatures', d.nbCandidatures || 0]);
                } else if (d.role === 'RECRUTEUR') {
                    rows.push(['Entreprise', d.nomEntreprise || '—']);
                    rows.push(['Secteur', d.secteurActivite || '—']);
                    rows.push(['Offres publiées', d.nbOffres || 0]);
                    rows.push(['Candidatures reçues', d.nbCandidaturesRecues || 0]);
                }
                content.innerHTML = rows.map(([k, v]) =>
                    `<div class="detail-row"><span class="detail-key">${escHtml(String(k))}</span><span class="detail-val">${escHtml(String(v))}</span></div>`
                ).join('');

                const btn = document.getElementById('detail-action-btn');
                btn.style.display = '';
                if (Number(d.id) === Number(window.MatchingCVSession?.read()?.id)) {
                    btn.style.display = 'none'; // son propre compte : pas de suspension
                } else if (d.actif) {
                    btn.textContent = 'Suspendre';
                    btn.className = 'btn-action btn-red';
                    btn.onclick = () => { closeModal('modal-detail'); toggleStatut(d.id, false); };
                } else {
                    btn.textContent = 'Réactiver';
                    btn.className = 'btn-action btn-green';
                    btn.onclick = () => { closeModal('modal-detail'); toggleStatut(d.id, true); };
                }
                openModal('modal-detail');
            })
            .catch(e => showToast('Erreur chargement fiche : ' + e.message, true));
    };

    // ── Créer admin ──
    document.getElementById('btn-creer-admin').addEventListener('click', () => openModal('modal-creer-admin'));
    document.getElementById('btn-creer-cancel').addEventListener('click', () => closeModal('modal-creer-admin'));
    document.getElementById('btn-creer-submit').addEventListener('click', () => {
        const prenom = document.getElementById('adm-prenom').value.trim();
        const nom    = document.getElementById('adm-nom').value.trim();
        const email  = document.getElementById('adm-email').value.trim();
        const pwd    = document.getElementById('adm-password').value;
        const errEl  = document.getElementById('creer-error');
        errEl.style.display = 'none';

        if (!prenom || !nom || !email || !pwd) {
            errEl.textContent = 'Tous les champs sont obligatoires.';
            errEl.style.display = '';
            return;
        }

        if (!document.getElementById('adm-email').reportValidity()) return;
        fetch(`${MVN_API}/utilisateurs/admin`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ prenom, nom, email, motDePasse: pwd })
        }).then(r => {
            if (!r.ok) return r.json().then(j => { throw new Error(j.message || 'Erreur ' + r.status); });
            return r.json();
        }).then(() => {
            closeModal('modal-creer-admin');
            document.getElementById('adm-prenom').value = '';
            document.getElementById('adm-nom').value = '';
            document.getElementById('adm-email').value = '';
            document.getElementById('adm-password').value = '';
            showToast('Administrateur créé');
            loadUsers();
        }).catch(e => { errEl.textContent = e.message; errEl.style.display = ''; });
    });

    // ── Helpers ──
    function openModal(id) { document.getElementById(id).classList.add('open'); }
    function closeModal(id) { document.getElementById(id).classList.remove('open'); }

    document.getElementById('detail-close').addEventListener('click', () => closeModal('modal-detail'));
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

    // ── Filters ──
    let debounce;
    document.getElementById('search-input').addEventListener('input', () => { clearTimeout(debounce); debounce = setTimeout(loadUsers, 350); });
    document.getElementById('filter-role').addEventListener('change', loadUsers);
    document.getElementById('filter-actif').addEventListener('change', loadUsers);

    loadUsers();
})();
