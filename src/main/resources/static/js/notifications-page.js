'use strict';

/**
 * Page « Notifications » commune aux trois portails : regroupement par jour,
 * catégories, chargement progressif, marquage lu, mise à jour en direct.
 */
document.addEventListener('DOMContentLoaded', () => {
    const user = MatchingCVSession.read();
    if (!user) return;

    const listEl = document.getElementById('np-list');
    const moreBtn = document.getElementById('np-more');
    const readAllBtn = document.getElementById('np-readall');
    const unreadCountEl = document.getElementById('np-unread-count');
    const catsEl = document.getElementById('np-cats');
    const PAGE = 20;

    const SUBTITLES = {
        ETUDIANT: 'Réponses des recruteurs, messages, offres qui vous correspondent et validation de vos compétences.',
        RECRUTEUR: 'Nouvelles candidatures, messages des candidats et suivi de vos offres.',
        ADMIN: 'Compétences à modérer et activité de la plateforme.'
    };
    document.getElementById('np-sub').textContent = SUBTITLES[user.role] || SUBTITLES.ETUDIANT;

    // Catégories lisibles à partir des types techniques
    const CATS = {
        candidatures: { label: 'Candidatures', types: ['NOUVELLE_CANDIDATURE', 'CANDIDATURE_VUE', 'CANDIDATURE_ACCEPTEE', 'CANDIDATURE_REFUSEE', 'CANDIDATURE_RETIREE', 'ENTRETIEN_PLANIFIE', 'ENTRETIEN_MODIFIE'] },
        messages: { label: 'Messages', types: ['NOUVEAU_MESSAGE'] },
        offres: { label: 'Offres', types: ['OFFRE_CORRESPONDANTE', 'OFFRE_CLOTUREE'] },
        competences: { label: 'Compétences', types: ['COMPETENCE_VALIDEE', 'COMPETENCE_REJETEE', 'COMPETENCE_A_MODERER', 'NOUVELLE_COMPETENCE'] },
        annonces: { label: 'Annonces', types: ['ANNONCE'] }
    };
    const catOf = type => Object.keys(CATS).find(k => CATS[k].types.includes(type)) || 'autres';
    const TONE = {
        CANDIDATURE_ACCEPTEE: 'ok', COMPETENCE_VALIDEE: 'ok',
        CANDIDATURE_REFUSEE: 'bad', COMPETENCE_REJETEE: 'bad', OFFRE_CLOTUREE: 'muted', CANDIDATURE_RETIREE: 'muted',
        NOUVEAU_MESSAGE: 'info', NOUVELLE_CANDIDATURE: 'info', CANDIDATURE_VUE: 'info', OFFRE_CORRESPONDANTE: 'accent', ANNONCE: 'accent'
    };
    const ICONS = {
        candidatures: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6M22 11h-6"/>',
        messages: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
        offres: '<rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2"/>',
        competences: '<path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/>',
        annonces: '<path d="M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 5.5a9 9 0 0 1 0 13"/>',
        autres: '<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>'
    };
    const icon = cat => `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[cat] || ICONS.autres}</svg>`;

    let items = [];
    let page = 0;
    let totalPages = 1;
    let unreadOnly = false;
    let cat = 'all';
    let unread = 0;

    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

    function groupLabel(d) {
        const now = new Date();
        const yesterday = new Date(now); yesterday.setDate(now.getDate() - 1);
        if (sameDay(d, now)) return 'Aujourd’hui';
        if (sameDay(d, yesterday)) return 'Hier';
        if (now - d < 7 * 864e5) return 'Cette semaine';
        if (d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth()) return 'Ce mois-ci';
        return d.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }).replace(/^./, c => c.toUpperCase());
    }
    function when(d) {
        const diff = (Date.now() - d) / 1000;
        if (diff < 60) return 'À l’instant';
        if (diff < 3600) return `Il y a ${Math.floor(diff / 60)} min`;
        if (sameDay(d, new Date())) return d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
        return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) + ' · ' + d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    }
    // Liens des anciennes notifications (entretiens supprimés) → messagerie
    const interne = u => typeof u === 'string' && /^\/(?![\/\\])/.test(u);
    const lien = n => !interne(n.lien) ? '' : /entretiens\.html/.test(n.lien) ? '/messages.html' : n.lien;

    async function refreshUnread() {
        try {
            const r = await fetch(`/api/utilisateurs/${user.id}/notifications/non-lues/count`);
            const d = await r.json();
            unread = typeof d === 'number' ? d : (d.count ?? d.nonLues ?? 0);
        } catch { /* compteur indicatif */ }
        unreadCountEl.textContent = unread ? String(unread) : '';
        readAllBtn.disabled = !unread;
    }

    async function load(reset) {
        if (reset) { page = 0; items = []; listEl.innerHTML = '<p class="np-loading">Chargement…</p>'; }
        moreBtn.disabled = true;
        try {
            const r = await fetch(`/api/utilisateurs/${user.id}/notifications?nonLues=${unreadOnly}&page=${page}&size=${PAGE}`);
            if (!r.ok) throw new Error();
            const d = await r.json();
            items = items.concat(d.content || []);
            totalPages = d.totalPages || 1;
            render();
        } catch {
            listEl.innerHTML = '<div class="np-empty"><strong>Notifications indisponibles</strong><span>Vérifiez votre connexion puis réessayez.</span><button type="button" class="np-btn" id="np-retry">Réessayer</button></div>';
            document.getElementById('np-retry')?.addEventListener('click', () => load(true));
        } finally {
            moreBtn.disabled = false;
        }
    }

    function renderCats() {
        const present = [...new Set(items.map(n => catOf(n.type)))].filter(k => CATS[k]);
        if (present.length < 2) { catsEl.innerHTML = ''; if (cat !== 'all' && !present.includes(cat)) cat = 'all'; return; }
        catsEl.innerHTML = ['all', ...present].map(k => `<button type="button" class="np-cat${cat === k ? ' active' : ''}" data-cat="${k}">${k === 'all' ? 'Tout' : CATS[k].label}</button>`).join('');
    }

    function render() {
        renderCats();
        const q = (document.getElementById('np-search')?.value || '').trim().toLocaleLowerCase('fr');
        const visible = items.filter(n => (cat === 'all' || catOf(n.type) === cat)
            && (!q || `${n.titre || ''} ${n.message || ''}`.toLocaleLowerCase('fr').includes(q)));
        moreBtn.hidden = page >= totalPages - 1;
        if (!visible.length) {
            if (q) { listEl.innerHTML = `<div class="np-empty"><span class="np-empty-icon">${icon('autres')}</span><strong>Aucun résultat</strong><span>Aucune notification chargée ne contient « ${esc(q)} ».${moreBtn.hidden ? '' : ' Affichez-en plus pour élargir la recherche.'}</span></div>`; return; }
            listEl.innerHTML = `<div class="np-empty"><span class="np-empty-icon">${icon('autres')}</span><strong>${unreadOnly ? 'Vous êtes à jour' : 'Aucune notification'}</strong><span>${unreadOnly ? 'Aucune notification non lue.' : 'Vous serez prévenu ici dès qu’une activité vous concerne.'}</span></div>`;
            return;
        }
        let html = '', current = '';
        for (const n of visible) {
            const d = new Date(n.dateCreation);
            const g = groupLabel(d);
            if (g !== current) { if (current) html += '</ul>'; html += `<h2 class="np-group">${esc(g)}</h2><ul class="np-ul">`; current = g; }
            const c = catOf(n.type);
            const href = lien(n);
            html += `<li class="np-item${n.lue ? '' : ' unread'}" data-id="${n.id}">
                <span class="np-icon tone-${TONE[n.type] || 'neutral'}">${icon(c)}</span>
                <div class="np-body">
                    <div class="np-row"><strong class="np-title">${esc(n.titre)}</strong><time datetime="${esc(n.dateCreation)}">${when(d)}</time></div>
                    <p class="np-msg">${esc(n.message)}</p>
                    <div class="np-actions">
                        ${href ? `<a class="np-open" href="${esc(href)}" data-open="${n.id}">Voir le détail</a>` : ''}
                        ${n.lue ? '' : `<button type="button" class="np-mark" data-read="${n.id}">Marquer comme lu</button>`}
                    </div>
                </div>
                ${n.lue ? '' : '<span class="np-dot" aria-label="Non lue"></span>'}
            </li>`;
        }
        listEl.innerHTML = html + '</ul>';
    }

    async function markRead(n) {
        if (!n || n.lue) return;
        n.lue = true;
        unread = Math.max(0, unread - 1);
        unreadCountEl.textContent = unread ? String(unread) : '';
        readAllBtn.disabled = !unread;
        await fetch(`/api/notifications/${n.id}/lue`, { method: 'PATCH' }).catch(() => {});
    }

    listEl.addEventListener('click', async e => {
        const mark = e.target.closest('[data-read]');
        if (mark) {
            await markRead(items.find(n => String(n.id) === mark.dataset.read));
            if (unreadOnly) items = items.filter(n => !n.lue);
            render();
            return;
        }
        const item = e.target.closest('.np-item');
        if (!item) return;
        const n = items.find(x => String(x.id) === item.dataset.id);
        const href = n && lien(n);
        if (e.target.closest('a')) { e.preventDefault(); }
        await markRead(n);
        if (href) location.href = href; else render();
    });

    catsEl.addEventListener('click', e => {
        const b = e.target.closest('[data-cat]');
        if (!b) return;
        cat = b.dataset.cat;
        render();
    });

    document.querySelectorAll('.np-tab').forEach(t => t.addEventListener('click', () => {
        unreadOnly = t.dataset.unread === 'true';
        document.querySelectorAll('.np-tab').forEach(x => { x.classList.toggle('active', x === t); x.setAttribute('aria-selected', String(x === t)); });
        load(true);
    }));

    moreBtn.addEventListener('click', () => { page++; load(false); });

    readAllBtn.addEventListener('click', async () => {
        readAllBtn.disabled = true;
        await fetch(`/api/utilisateurs/${user.id}/notifications/tout-lire`, { method: 'PATCH' }).catch(() => {});
        items.forEach(n => { n.lue = true; });
        if (window.NotificationBell?.markAllAsRead) window.NotificationBell.markAllAsRead();
        unread = 0; unreadCountEl.textContent = '';
        if (unreadOnly) items = [];
        render();
    });

    window.NotificationBell?.onNotification?.(() => { refreshUnread(); if (page === 0) load(true); });

    let searchTimer;
    document.getElementById('np-search')?.addEventListener('input', () => { clearTimeout(searchTimer); searchTimer = setTimeout(render, 150); });

    refreshUnread();
    load(true);
});
