'use strict';

/* Signalements de conversations : liste, lecture de l'échange, suspension du compte signalé, marquage comme traité. */
document.addEventListener('DOMContentLoaded', () => {
    const listEl = document.getElementById('rp-list');
    const statusEl = document.getElementById('rp-status');
    let filtre = 'open';
    let items = [];

    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const quand = iso => iso ? new Date(iso).toLocaleString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
    const ROLES = { ETUDIANT: 'Candidat', RECRUTEUR: 'Recruteur', ADMIN: 'Admin' };
    const personne = p => p ? `${esc(p.nom)} <span class="rp-role">${esc(ROLES[p.role] || '')}${p.actif ? '' : ' · inactif'}</span>` : '—';

    async function api(url, options) {
        const r = await fetch(url, options);
        const body = await r.json().catch(() => null);
        if (!r.ok) throw new Error(body?.message || 'Service momentanément indisponible.');
        return body;
    }

    async function charger() {
        try {
            items = await api('/api/admin/signalements');
            render();
        } catch (e) {
            statusEl.textContent = e.message;
        }
    }

    function render() {
        const open = items.filter(s => !s.traite), done = items.filter(s => s.traite);
        document.getElementById('rp-count-open').textContent = open.length ? `(${open.length})` : '';
        document.getElementById('rp-count-done').textContent = done.length ? `(${done.length})` : '';
        const badge = document.getElementById('sidebar-badge-signalements');
        if (badge) { badge.textContent = String(open.length); badge.style.display = open.length ? '' : 'none'; }
        document.querySelectorAll('.rp-filter').forEach(b => { const on = b.dataset.filter === filtre; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
        const motif = document.getElementById('rp-motif').value;
        const q = document.getElementById('rp-search').value.trim().toLocaleLowerCase('fr');
        const shown = (filtre === 'open' ? open : done).filter(s => (!motif || s.motif === motif)
            && (!q || `${s.auteur?.nom || ''} ${s.signale?.nom || ''} ${s.offreTitre || ''} ${s.details || ''}`.toLocaleLowerCase('fr').includes(q)));
        statusEl.textContent = shown.length ? '' : (motif || q) ? 'Aucun signalement ne correspond à ces filtres.'
            : (filtre === 'open' ? 'Aucun signalement à traiter.' : 'Aucun signalement traité pour le moment.');
        listEl.innerHTML = shown.map(s => `<li class="rp-card${s.traite ? ' is-done' : ''}" data-id="${s.id}">
            <div class="rp-head">
                <span class="rp-motif m-${esc(s.motif)}">${esc(s.motifLibelle)}</span>
                <time>${quand(s.dateCreation)}</time>
            </div>
            <dl class="rp-facts">
                <div><dt>Signalé par</dt><dd>${personne(s.auteur)}</dd></div>
                <div><dt>Compte signalé</dt><dd>${personne(s.signale)}</dd></div>
                <div><dt>Offre</dt><dd>${esc(s.offreTitre)}</dd></div>
            </dl>
            ${s.details ? `<p class="rp-details">« ${esc(s.details)} »</p>` : ''}
            <div class="rp-actions">
                <button type="button" class="rp-btn" data-read="${s.id}" aria-expanded="false">Lire la conversation</button>
                ${s.signale?.id && s.signale.actif && s.signale.role !== 'ADMIN'
                    ? `<button type="button" class="rp-btn rp-btn-danger" data-suspend="${s.signale.id}" data-nom="${esc(s.signale.nom)}">Suspendre le compte signalé</button>` : ''}
                ${s.signale?.id ? `<a class="rp-btn" href="/admin-utilisateurs.html?q=${encodeURIComponent(s.signale.nom)}">Gérer le compte</a>` : ''}
                ${s.traite ? `<span class="rp-done">Traité le ${quand(s.dateTraitement)}</span>` : `<button type="button" class="rp-btn rp-btn-primary" data-done="${s.id}">Marquer comme traité</button>`}
            </div>
            <div class="rp-thread" data-thread="${s.id}" hidden></div>
        </li>`).join('');
    }

    listEl.addEventListener('click', async e => {
        const read = e.target.closest('[data-read]');
        if (read) {
            const id = read.dataset.read;
            const box = listEl.querySelector(`[data-thread="${id}"]`);
            const open = box.hidden;
            box.hidden = !open;
            read.setAttribute('aria-expanded', String(open));
            read.textContent = open ? 'Masquer la conversation' : 'Lire la conversation';
            if (open && !box.dataset.loaded) {
                box.innerHTML = '<p class="rp-muted">Chargement…</p>';
                try {
                    const msgs = await api(`/api/admin/signalements/${id}/messages`);
                    box.dataset.loaded = '1';
                    box.innerHTML = msgs.length ? `<ol class="rp-msgs">${msgs.map(m => `<li class="${m.deLAuteur ? 'from-reporter' : 'from-reported'}">
                        <span class="rp-msg-meta"><strong>${esc(m.expediteurNom)}</strong> · ${quand(m.dateEnvoi)}${m.deLAuteur ? ' · auteur du signalement' : ''}</span>
                        <p>${esc(m.contenu)}</p></li>`).join('')}</ol>` : '<p class="rp-muted">Aucun message dans cette conversation.</p>';
                } catch (err) { box.innerHTML = `<p class="rp-muted">${esc(err.message)}</p>`; }
            }
            return;
        }
        const suspend = e.target.closest('[data-suspend]');
        if (suspend) {
            if (!confirm(`Suspendre le compte de ${suspend.dataset.nom} ? Il ne pourra plus se connecter tant que vous ne l'aurez pas réactivé.`)) return;
            suspend.disabled = true;
            try {
                await api(`/api/admin/utilisateurs/${suspend.dataset.suspend}/statut`, {
                    method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ actif: false })
                });
                statusEl.textContent = '';
                await charger();
            } catch (err) { suspend.disabled = false; statusEl.textContent = err.message; }
            return;
        }
        const done = e.target.closest('[data-done]');
        if (done) {
            done.disabled = true;
            try {
                const updated = await api(`/api/admin/signalements/${done.dataset.done}/traiter`, { method: 'PATCH' });
                items = items.map(s => s.id === updated.id ? updated : s);
                render();
            } catch (err) { done.disabled = false; statusEl.textContent = err.message; }
        }
    });
    document.querySelectorAll('.rp-filter').forEach(b => b.addEventListener('click', () => { filtre = b.dataset.filter; render(); }));
    document.getElementById('rp-motif').addEventListener('change', render);
    document.getElementById('rp-search').addEventListener('input', render);

    charger();
});
