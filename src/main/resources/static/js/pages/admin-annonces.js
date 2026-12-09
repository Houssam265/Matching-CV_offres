'use strict';

/* Annonces de l'administration : rédaction, choix du public et du canal, historique. */
document.addEventListener('DOMContentLoaded', () => {
    const form = document.getElementById('an-form');
    const statusEl = document.getElementById('an-status');
    const submit = document.getElementById('an-submit');
    const userBox = document.getElementById('an-user');
    const search = document.getElementById('an-user-search');
    const results = document.getElementById('an-user-results');
    const picked = document.getElementById('an-user-picked');
    const emailBox = document.getElementById('an-email');
    const emailHint = document.getElementById('an-email-hint');
    const message = document.getElementById('an-message');
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const ROLES = { ETUDIANT: 'Candidat', RECRUTEUR: 'Recruteur', ADMIN: 'Admin' };
    const CIBLES = { ETUDIANT: 'tous les candidats', RECRUTEUR: 'tous les recruteurs', TOUS: 'tous les candidats et recruteurs' };
    let utilisateur = null;

    function say(text, kind) {
        statusEl.textContent = text;
        statusEl.className = 'an-status' + (kind ? ' is-' + kind : '');
    }

    async function api(url, options) {
        const r = await fetch(url, options);
        const body = await r.json().catch(() => null);
        if (!r.ok) throw new Error(body?.message || 'Service momentanément indisponible.');
        return body;
    }

    // Email disponible ?
    api('/api/admin/annonces/configuration').then(c => {
        if (!c.emailDisponible) {
            emailBox.checked = false;
            emailBox.disabled = true;
            emailHint.textContent = 'Le serveur d’emails n’est pas configuré (SMTP dans .env) : seule la notification dans l’application est possible.';
        } else {
            emailHint.textContent = 'L’email est envoyé à l’adresse du compte de chaque destinataire actif.';
        }
    }).catch(() => {});

    // Destinataire précis
    form.querySelectorAll('input[name="cible"]').forEach(r => r.addEventListener('change', () => {
        const precis = form.cible.value === 'UTILISATEUR';
        userBox.hidden = !precis;
        if (precis) search.focus();
    }));

    let debounce;
    search.addEventListener('input', () => {
        clearTimeout(debounce);
        const q = search.value.trim();
        if (q.length < 2) { results.innerHTML = ''; return; }
        debounce = setTimeout(async () => {
            try {
                const users = (await api('/api/admin/utilisateurs?actif=true&q=' + encodeURIComponent(q)))
                    .filter(u => u.role !== 'ADMIN').slice(0, 8);
                results.innerHTML = users.length ? users.map(u => `<li><button type="button" class="an-user-option" data-id="${u.id}"
                        data-label="${esc(`${u.prenom || ''} ${u.nom || ''}`.trim())} (${esc(ROLES[u.role] || '')})">
                        <strong>${esc(`${u.prenom || ''} ${u.nom || ''}`.trim() || 'Utilisateur')}</strong>
                        <span>${esc(u.email)} · ${esc(ROLES[u.role] || '')}</span></button></li>`).join('')
                    : '<li class="an-muted">Aucun utilisateur actif ne correspond.</li>';
            } catch (e) { results.innerHTML = `<li class="an-muted">${esc(e.message)}</li>`; }
        }, 300);
    });
    results.addEventListener('click', e => {
        const b = e.target.closest('[data-id]');
        if (!b) return;
        utilisateur = { id: Number(b.dataset.id), label: b.dataset.label };
        picked.hidden = false;
        picked.innerHTML = `Destinataire : <strong>${esc(utilisateur.label)}</strong> <button type="button" class="an-link" id="an-user-clear">Changer</button>`;
        results.innerHTML = '';
        search.value = '';
    });
    picked.addEventListener('click', e => {
        if (e.target.id !== 'an-user-clear') return;
        utilisateur = null;
        picked.hidden = true;
        search.focus();
    });

    message.addEventListener('input', () => {
        document.getElementById('an-count').textContent = `${message.value.length} / 1000`;
    });

    form.addEventListener('submit', async e => {
        e.preventDefault();
        const cible = form.cible.value;
        const titre = form.titre.value.trim();
        const texte = message.value.trim();
        const application = form.application.checked;
        const email = form.email.checked;
        if (!titre) return say('Saisissez un titre.', 'error');
        if (!texte) return say('Saisissez le message.', 'error');
        if (!application && !email) return say('Choisissez au moins un canal.', 'error');
        if (cible === 'UTILISATEUR' && !utilisateur) return say('Choisissez l’utilisateur destinataire.', 'error');
        const pour = cible === 'UTILISATEUR' ? utilisateur.label : CIBLES[cible];
        const canaux = [application && 'dans l’application', email && 'par email'].filter(Boolean).join(' et ');
        if (!confirm(`Envoyer « ${titre} » à ${pour}, ${canaux} ?`)) return;

        submit.disabled = true;
        say('Envoi en cours…');
        try {
            const r = await api('/api/admin/annonces', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    cible, utilisateurId: utilisateur?.id ?? null, titre, message: texte,
                    lien: form.lien.value || null, application, email
                })
            });
            say(r.message, 'ok');
            form.titre.value = '';
            message.value = '';
            message.dispatchEvent(new Event('input'));
            chargerHistorique();
        } catch (err) {
            say(err.message, 'error');
        } finally {
            submit.disabled = false;
        }
    });

    async function chargerHistorique() {
        const list = document.getElementById('an-history');
        try {
            const logs = await api('/api/admin/audit-logs?action=ENVOYER_ANNONCE');
            list.innerHTML = logs.length ? logs.slice(0, 20).map(l => {
                const d = new Date(l.dateAction || l.timestamp || '');
                const quand = isNaN(d) ? '' : d.toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' });
                return `<li><span class="an-history-what">${esc(l.cible)}</span><span class="an-history-meta">${esc(quand)} · ${esc(l.details || '')}</span></li>`;
            }).join('') : '<li class="an-muted">Aucune annonce envoyée pour le moment.</li>';
        } catch (e) {
            list.innerHTML = `<li class="an-muted">${esc(e.message)}</li>`;
        }
    }
    chargerHistorique();
});
