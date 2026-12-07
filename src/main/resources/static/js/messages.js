'use strict';

// Messagerie recruteur ↔ candidat : une conversation par candidature.
document.addEventListener('DOMContentLoaded', () => {
    const user = window.MatchingCVSession?.read();
    if (!user || user.role === 'ADMIN') return;
    const recruiter = user.role === 'RECRUTEUR';

    const layout = document.getElementById('msg-layout');
    const listEl = document.getElementById('conv-list');
    const thread = document.getElementById('thread');
    const emptyState = document.getElementById('thread-empty');
    const search = document.getElementById('msg-search');
    document.getElementById('messages-sub').textContent = recruiter
        ? 'Échangez avec vos candidats. Les coordonnées restent privées : tout passe par la messagerie.'
        : 'Vos échanges avec les recruteurs. Un recruteur vous écrit en premier, vous pouvez ensuite lui répondre ici.';
    document.getElementById('thread-empty-text').textContent = recruiter
        ? 'Pour contacter un candidat, ouvrez sa candidature puis « Envoyer un message ».'
        : 'Quand un recruteur vous écrit, la conversation apparaît ici.';

    const STATUTS = { ENVOYEE: 'Candidature envoyée', VUE: 'Candidature consultée', ENTRETIEN: 'Entretien prévu', ACCEPTEE: 'Candidature acceptée', REFUSEE: 'Candidature non retenue', RETIREE: 'Candidature retirée' };
    let conversations = [];
    let vue = 'inbox'; // inbox | archives
    let currentId = null;
    let currentCount = -1;
    let loadingThread = false;

    const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
    const avatar = (userId, cls = 'msg-avatar') => { const a = el('span', cls); a.setAttribute('aria-hidden', 'true'); if (userId) a.dataset.photoUser = userId; window.MatchingCVPhoto?.paint(a, userId); return a; };
    const date = v => (v ? new Date(v) : null);
    const sameDay = (a, b) => a.toDateString() === b.toDateString();
    function shortTime(v) {
        const d = date(v); if (!d) return '';
        const now = new Date();
        if (sameDay(d, now)) return d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
        const y = new Date(now); y.setDate(now.getDate() - 1);
        if (sameDay(d, y)) return 'Hier';
        return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
    }
    function dayLabel(d) {
        const now = new Date(); const y = new Date(now); y.setDate(now.getDate() - 1);
        if (sameDay(d, now)) return 'Aujourd’hui';
        if (sameDay(d, y)) return 'Hier';
        return d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric' });
    }
    const ICONS = {
        pin: '<path d="M9 4h6l-1 6 4 3v1H6v-1l4-3z"/><path d="M12 14v6"/>',
        mute: '<path d="M11 5 6 9H3v6h3l5 4z"/><path d="m22 9-6 6M16 9l6 6"/>',
        block: '<circle cx="12" cy="12" r="9"/><path d="m5.6 5.6 12.8 12.8"/>',
        more: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>'
    };
    const svg = (name, cls = '') => `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;

    async function api(url, options) {
        const r = await fetch(url, options);
        const body = await r.json().catch(() => null);
        if (!r.ok) throw new Error(body?.message || body?.error || 'Service momentanément indisponible. Réessayez.');
        return body;
    }

    // ---------------------------------------------------------------- Liste
    function renderList() {
        const q = search.value.trim().toLowerCase();
        listEl.replaceChildren();
        listEl.removeAttribute('aria-busy');
        const archived = conversations.filter(c => c.archivee).length;
        document.getElementById('msg-archived-count').textContent = archived ? `(${archived})` : '';
        const nonLues = conversations.filter(c => !c.archivee && c.nonLus > 0).length;
        document.getElementById('msg-unread-count').textContent = nonLues ? `(${nonLues})` : '';
        const dossier = conversations.filter(c => vue === 'unread' ? (!c.archivee && c.nonLus > 0) : (vue === 'archives') === !!c.archivee);
        const shown = dossier.filter(c => !q || `${c.interlocuteurNom} ${c.offreTitre} ${c.entreprise}`.toLowerCase().includes(q));
        if (!shown.length) {
            const li = el('li', 'msg-list-empty', dossier.length ? 'Aucune conversation ne correspond à votre recherche.'
                : vue === 'archives' ? 'Aucune conversation archivée.' : vue === 'unread' ? 'Aucun message non lu.' : 'Aucune conversation pour le moment.');
            listEl.append(li);
            return;
        }
        for (const c of shown) {
            const li = el('li');
            const btn = el('button', 'msg-conv' + (c.candidatureId === currentId ? ' active' : '') + (c.nonLus ? ' unread' : ''));
            btn.type = 'button';
            btn.dataset.id = c.candidatureId;
            if (c.candidatureId === currentId) btn.setAttribute('aria-current', 'true');
            const body = el('span', 'msg-conv-body');
            const top = el('span', 'msg-conv-top');
            const name = el('span', 'msg-conv-name', c.interlocuteurNom);
            const flags = el('span', 'msg-conv-flags');
            if (c.epinglee) flags.insertAdjacentHTML('beforeend', `<span title="Épinglée">${svg('pin')}</span>`);
            if (c.sourdine) flags.insertAdjacentHTML('beforeend', `<span title="En sourdine">${svg('mute')}</span>`);
            if (c.bloquee) flags.insertAdjacentHTML('beforeend', `<span title="Contact bloqué">${svg('block')}</span>`);
            top.append(name, flags, el('span', 'msg-conv-time', shortTime(c.dateDernierMessage)));
            const offer = el('span', 'msg-conv-offer', c.offreTitre + (recruiter ? '' : (c.entreprise ? ` · ${c.entreprise}` : '')));
            const preview = el('span', 'msg-conv-preview', (c.dernierEnvoyeParMoi ? 'Vous : ' : '') + (c.dernierMessage || 'Nouvelle conversation'));
            body.append(top, offer, preview);
            btn.append(avatar(c.interlocuteurId), body);
            if (c.nonLus) {
                const badge = el('span', 'msg-conv-badge', String(c.nonLus));
                badge.setAttribute('aria-label', `${c.nonLus} message${c.nonLus > 1 ? 's' : ''} non lu${c.nonLus > 1 ? 's' : ''}`);
                btn.append(badge);
            }
            btn.addEventListener('click', () => openConversation(c.candidatureId, true));
            li.append(btn);
            listEl.append(li);
        }
    }

    async function loadList() {
        try {
            conversations = await api('/api/messages/conversations');
            renderList();
        } catch (e) {
            listEl.replaceChildren(el('li', 'msg-list-empty', e.message));
        }
    }

    // ---------------------------------------------------------------- Fil
    function header(conv) {
        const head = el('header', 'msg-thread-head');
        const back = el('button', 'msg-back');
        back.type = 'button';
        back.setAttribute('aria-label', 'Retour aux conversations');
        back.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>';
        back.addEventListener('click', () => { layout.classList.remove('show-thread'); currentId = null; history.replaceState(null, '', '/messages.html'); renderList(); });
        const who = el('div', 'msg-thread-who');
        who.append(el('strong', null, conv.interlocuteurNom), el('span', null, conv.interlocuteurDetail || ''));
        const ctx = el('div', 'msg-thread-context');
        const link = el('a', 'msg-thread-offer', conv.offreTitre);
        link.href = recruiter ? `/candidats-offre.html?offre=${conv.offreId}&candidature=${conv.candidatureId}` : '/mes-candidatures.html';
        link.title = recruiter ? 'Voir la candidature' : 'Voir mes candidatures';
        const statut = el('span', `msg-status s-${conv.statut}`, STATUTS[conv.statut] || conv.statut);
        ctx.append(link, statut);
        if (recruiter) {
            const cv = el('a', 'msg-thread-cv', 'Voir le CV');
            cv.href = `/cv.html?candidature=${conv.candidatureId}`;
            ctx.append(cv);
        }
        head.append(back, avatar(conv.interlocuteurId, 'msg-avatar msg-avatar-lg'), who, ctx, menu(conv));
        return head;
    }

    // ---------------------------------------------------------------- Actions sur la conversation
    function menu(conv) {
        const wrap = el('div', 'msg-menu');
        const btn = el('button', 'msg-menu-btn');
        btn.type = 'button';
        btn.setAttribute('aria-haspopup', 'true');
        btn.setAttribute('aria-expanded', 'false');
        btn.setAttribute('aria-label', 'Actions sur la conversation');
        btn.innerHTML = svg('more');
        const list = el('div', 'msg-menu-list');
        list.hidden = true;
        list.setAttribute('role', 'menu');
        const items = [
            [conv.epinglee ? 'Désépingler' : 'Épingler en haut de la liste', () => regler(conv, { epinglee: !conv.epinglee }, conv.epinglee ? 'Conversation désépinglée.' : 'Conversation épinglée.')],
            [conv.sourdine ? 'Réactiver les notifications' : 'Mettre en sourdine', () => regler(conv, { sourdine: !conv.sourdine }, conv.sourdine ? 'Notifications réactivées.' : 'Conversation en sourdine : plus de notification pour ses messages.')],
            [conv.archivee ? 'Désarchiver' : 'Archiver', () => regler(conv, { archivee: !conv.archivee }, conv.archivee ? 'Conversation remise dans la boîte de réception.' : 'Conversation archivée. Elle revient si un nouveau message arrive.')],
            [conv.bloquee ? 'Débloquer ce contact' : 'Bloquer ce contact', () => {
                if (!conv.bloquee && !window.confirm(`Bloquer ${conv.interlocuteurNom} ?\n\nPlus aucun message ne pourra être échangé dans cette conversation tant que vous ne le débloquez pas.`)) return;
                regler(conv, { bloquee: !conv.bloquee }, conv.bloquee ? 'Contact débloqué.' : 'Contact bloqué.');
            }, 'danger'],
            ['Signaler…', () => signaler(conv), 'danger']
        ];
        for (const [label, action, cls] of items) {
            const item = el('button', 'msg-menu-item' + (cls ? ' ' + cls : ''), label);
            item.type = 'button';
            item.setAttribute('role', 'menuitem');
            item.addEventListener('click', () => { close(); action(); });
            list.append(item);
        }
        const close = () => { list.hidden = true; btn.setAttribute('aria-expanded', 'false'); };
        btn.addEventListener('click', e => {
            e.stopPropagation();
            const open = list.hidden;
            list.hidden = !open;
            btn.setAttribute('aria-expanded', String(open));
            if (open) list.querySelector('button')?.focus();
        });
        list.addEventListener('keydown', e => { if (e.key === 'Escape') { close(); btn.focus(); } });
        document.addEventListener('click', e => { if (!wrap.contains(e.target)) close(); });
        wrap.append(btn, list);
        return wrap;
    }

    function notice(text) {
        let n = document.getElementById('msg-notice');
        if (!n) { n = el('div', 'msg-notice'); n.id = 'msg-notice'; n.setAttribute('role', 'status'); document.body.append(n); }
        n.textContent = text;
        n.classList.add('show');
        clearTimeout(n._t);
        n._t = setTimeout(() => n.classList.remove('show'), 3500);
    }

    async function regler(conv, changes, message) {
        try {
            const updated = await api(`/api/messages/conversations/${conv.candidatureId}/reglages`, {
                method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(changes)
            });
            const i = conversations.findIndex(c => c.candidatureId === conv.candidatureId);
            if (i !== -1) conversations[i] = { ...conversations[i], ...updated, nonLus: conversations[i].nonLus, dernierMessage: conversations[i].dernierMessage };
            if (changes.archivee !== undefined) { vue = updated.archivee ? 'archives' : 'inbox'; syncTabs(); }
            renderList();
            await openConversation(conv.candidatureId, false, true);
            notice(message);
        } catch (e) { notice(e.message); }
    }

    function signaler(conv) {
        const dlg = el('dialog', 'msg-dialog');
        dlg.setAttribute('aria-labelledby', 'msg-report-title');
        dlg.innerHTML = `<form method="dialog" class="msg-dialog-body">
            <h2 id="msg-report-title">Signaler cette conversation</h2>
            <p class="msg-dialog-hint">L’équipe de modération examinera les messages échangés. ${recruiter ? 'Le candidat' : 'Le recruteur'} n’est pas informé de votre signalement.</p>
            <fieldset><legend>Motif</legend>
                ${[['SPAM', 'Spam ou démarchage'], ['HARCELEMENT', 'Harcèlement ou propos insultants'], ['ARNAQUE', 'Arnaque ou demande d’argent'], ['INAPPROPRIE', 'Contenu inapproprié'], ['AUTRE', 'Autre']]
                    .map(([v, l], i) => `<label class="msg-radio"><input type="radio" name="motif" value="${v}"${i === 0 ? ' checked' : ''}> ${l}</label>`).join('')}
            </fieldset>
            <label for="msg-report-details">Précisions <span class="msg-optional">(facultatif)</span></label>
            <textarea id="msg-report-details" maxlength="1000" rows="3"></textarea>
            <label class="msg-radio"><input type="checkbox" name="block" checked> Bloquer aussi ce contact</label>
            <p class="msg-error" role="alert"></p>
            <div class="msg-dialog-actions">
                <button type="submit" value="send" class="msg-send">Envoyer le signalement</button>
                <button type="submit" value="cancel" class="msg-btn-plain">Annuler</button>
            </div>
        </form>`;
        document.body.append(dlg);
        const form = dlg.querySelector('form');
        form.addEventListener('submit', async e => {
            if (e.submitter?.value !== 'send') return;
            e.preventDefault();
            const send = form.querySelector('.msg-send');
            send.disabled = true;
            try {
                const r = await api(`/api/messages/conversations/${conv.candidatureId}/signalement`, {
                    method: 'POST', headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ motif: form.motif.value, details: form.querySelector('textarea').value.trim() || null })
                });
                dlg.close();
                if (form.block.checked && !conv.bloquee) await regler(conv, { bloquee: true }, r.message + ' Contact bloqué.');
                else notice(r.message);
            } catch (err) {
                form.querySelector('.msg-error').textContent = err.message;
                send.disabled = false;
            }
        });
        dlg.addEventListener('close', () => dlg.remove());
        dlg.showModal();
    }

    function renderMessages(box, messages, conv) {
        box.replaceChildren();
        if (!messages.length) {
            const intro = el('div', 'msg-intro');
            intro.append(el('strong', null, recruiter ? `Démarrez la conversation avec ${conv.interlocuteurNom}` : 'Aucun message pour le moment'),
                el('p', null, recruiter
                    ? 'Présentez-vous, proposez un échange ou demandez une précision sur sa candidature. Le candidat est notifié de votre message.'
                    : 'Le recruteur n’a pas encore écrit.'));
            box.append(intro);
            return;
        }
        let lastDay = null;
        for (const m of messages) {
            const d = date(m.dateEnvoi);
            if (!lastDay || !sameDay(lastDay, d)) { box.append(el('div', 'msg-day', dayLabel(d))); lastDay = d; }
            const row = el('div', 'msg-row' + (m.moi ? ' mine' : ''));
            const bubble = el('div', 'msg-bubble');
            bubble.append(el('p', null, m.contenu));
            const meta = el('span', 'msg-meta', d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) + (m.moi ? (m.lu ? ' · Lu' : ' · Envoyé') : ''));
            bubble.append(meta);
            row.append(bubble);
            box.append(row);
        }
    }

    function composer(conv, box) {
        if (!conv.peutEcrire) {
            const closed = el('div', 'msg-closed', conv.raisonFermeture || 'Cette conversation est fermée.');
            closed.setAttribute('role', 'note');
            return closed;
        }
        const form = el('form', 'msg-composer');
        const label = el('label', 'visually-hidden', 'Votre message');
        label.htmlFor = 'msg-input';
        const input = el('textarea');
        input.id = 'msg-input';
        input.rows = 1;
        input.maxLength = 2000;
        input.placeholder = 'Écrire un message…';
        const counter = el('span', 'msg-counter', '');
        const send = el('button', 'msg-send', 'Envoyer');
        send.type = 'submit';
        send.disabled = true;
        const error = el('p', 'msg-error');
        error.setAttribute('role', 'alert');
        const autosize = () => { input.style.height = 'auto'; input.style.height = Math.min(input.scrollHeight, 160) + 'px'; };
        input.addEventListener('input', () => {
            send.disabled = !input.value.trim();
            counter.textContent = input.value.length > 1800 ? `${input.value.length}/2000` : '';
            autosize();
        });
        input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); } });
        form.addEventListener('submit', async e => {
            e.preventDefault();
            const contenu = input.value.trim();
            if (!contenu) return;
            send.disabled = true; error.textContent = '';
            try {
                await api(`/api/messages/conversations/${conv.candidatureId}`, {
                    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ contenu })
                });
                input.value = ''; autosize(); counter.textContent = '';
                await openConversation(conv.candidatureId, false, true);
                loadList();
            } catch (err) {
                error.textContent = err.message;
                send.disabled = false;
            }
        });
        const row = el('div', 'msg-composer-row');
        row.append(input, send);
        form.append(label, row, counter, error);
        setTimeout(() => input.focus({ preventScroll: true }), 0);
        return form;
    }

    async function openConversation(id, userAction, keepFocus = false) {
        if (loadingThread && !userAction) return;
        loadingThread = true;
        const switching = id !== currentId;
        currentId = id;
        if (userAction) history.replaceState(null, '', `/messages.html?c=${id}`);
        layout.classList.add('show-thread');
        renderList();
        try {
            const detail = await api(`/api/messages/conversations/${id}`);
            const conv = detail.conversation;
            if (!switching && detail.messages.length === currentCount && !keepFocus) return; // rien de nouveau
            currentCount = detail.messages.length;
            const focused = document.activeElement?.id === 'msg-input' ? document.activeElement.value : null;
            const box = el('div', 'msg-scroll');
            box.setAttribute('aria-live', 'polite');
            renderMessages(box, detail.messages, conv);
            thread.replaceChildren(header(conv), box, composer(conv, box));
            if (focused != null) { const input = document.getElementById('msg-input'); if (input) { input.value = focused; input.dispatchEvent(new Event('input')); } }
            box.scrollTop = box.scrollHeight;
            const item = conversations.find(c => c.candidatureId === id);
            if (item && item.nonLus) { item.nonLus = 0; renderList(); }
            window.MatchingCVMessages?.refreshUnread?.();
        } catch (e) {
            thread.replaceChildren(emptyState);
            emptyState.querySelector('h2').textContent = 'Conversation indisponible';
            document.getElementById('thread-empty-text').textContent = e.message;
        } finally {
            loadingThread = false;
        }
    }

    search.addEventListener('input', renderList);
    function syncTabs() {
        document.querySelectorAll('.msg-tab').forEach(t => { const on = t.dataset.vue === vue; t.classList.toggle('on', on); t.setAttribute('aria-pressed', String(on)); });
    }
    document.querySelectorAll('.msg-tab').forEach(t => t.addEventListener('click', () => { vue = t.dataset.vue; syncTabs(); renderList(); }));

    (async () => {
        await loadList();
        const requested = Number(new URLSearchParams(location.search).get('c'));
        if (Number.isSafeInteger(requested) && requested > 0) await openConversation(requested, false);
        else if (conversations.length && window.matchMedia('(min-width: 861px)').matches) await openConversation(conversations[0].candidatureId, false);
    })();

    // Nouveau message ou blocage : actualisation immédiate par le temps réel.
    window.MatchingCVLive?.surveiller('MESSAGE', detail => {
        if (currentId && (!detail || detail.candidatureId === currentId)) openConversation(currentId, false, true);
        loadList();
    });

    // Rafraîchissement léger : nouveaux messages du fil ouvert et de la liste.
    setInterval(() => {
        if (document.hidden) return;
        if (currentId) openConversation(currentId, false);
        loadList();
    }, 8000);
});
