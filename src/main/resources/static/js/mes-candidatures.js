'use strict';

/**
 * « Mes candidatures » : suivi par étape, historique daté, CV envoyé, explication du score,
 * messages du recruteur et retrait avant décision. La page s'actualise en direct.
 */
document.addEventListener('DOMContentLoaded', () => {
    const user = MatchingCVSession.protect('ETUDIANT');
    if (!user) return;

    const $ = id => document.getElementById(id);
    const listEl = document.getElementById('cand-list');
    const countEl = document.getElementById('cand-count');
    const search = document.getElementById('mc-search');
    const PAGE = 15;
    const EN_COURS = ['ENVOYEE', 'VUE', 'ENTRETIEN'];
    const CONTRATS = { STAGE: 'Stage', ALTERNANCE: 'Alternance', CDI: 'CDI', CDD: 'CDD' };
    const STATUTS = {
        ENVOYEE: { label: 'Envoyée', hint: 'Le recruteur n’a pas encore consulté votre candidature.' },
        VUE: { label: 'Consultée', hint: 'Le recruteur a consulté votre profil.' },
        ENTRETIEN: { label: 'Présélectionnée', hint: 'Le recruteur souhaite échanger avec vous : surveillez vos messages.' },
        ACCEPTEE: { label: 'Acceptée', hint: 'Félicitations ! Le recruteur a retenu votre candidature.' },
        REFUSEE: { label: 'Non retenue', hint: 'Le recruteur n’a pas retenu votre candidature pour ce poste.' },
        RETIREE: { label: 'Retirée', hint: 'Vous avez retiré cette candidature. Il n’est pas possible de postuler une seconde fois à la même offre.' }
    };
    const ETAPES = {
        ENVOYEE: 'Candidature envoyée',
        VUE: 'Consultée',
        ENTRETIEN: 'Présélectionnée',
        ACCEPTEE: 'Acceptée',
        REFUSEE: 'Non retenue',
        RETIREE: 'Retirée'
    };
    const ACTEURS = { CANDIDAT: 'par vous', RECRUTEUR: 'par le recruteur', SYSTEME: 'automatiquement' };

    let toutes = [];
    let conversations = new Map(); // candidatureId -> conversation (messagerie)
    let filtre = 'EN_COURS';
    let visibles = PAGE;
    const ouverts = new Map(); // candidatureId -> panneau ouvert ('historique' | 'score')

    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const dateFr = iso => iso ? new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
    const dateHeure = iso => iso ? new Date(iso).toLocaleString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
    const matches = (c, f) => f === 'ALL' || (f === 'EN_COURS' ? EN_COURS.includes(c.statut) : c.statut === f);

    function toast(msg) {
        const t = document.getElementById('toast');
        if (!t) return;
        t.textContent = msg;
        t.classList.add('show');
        clearTimeout(t._timer);
        t._timer = setTimeout(() => t.classList.remove('show'), 4000);
    }

    async function charger(silencieux = false) {
        if (!silencieux) countEl.textContent = 'Chargement…';
        try {
            const [res, convRes] = await Promise.all([
                fetch(`/api/etudiants/${user.id}/candidatures`),
                fetch('/api/messages/conversations').catch(() => null)
            ]);
            if (!res.ok) throw new Error('Vos candidatures sont momentanément indisponibles. Réessayez.');
            const avant = new Map(toutes.map(c => [c.id, c.statut]));
            toutes = await res.json();
            const convs = convRes && convRes.ok ? await convRes.json().catch(() => []) : [];
            conversations = new Map(convs.map(conv => [conv.candidatureId, conv]));
            // Onglet par défaut : « En cours » s'il y en a, sinon « Toutes ».
            if (!silencieux && filtre === 'EN_COURS' && !toutes.some(c => EN_COURS.includes(c.statut)) && toutes.length) filtre = 'ALL';
            if (silencieux) {
                const change = toutes.find(c => avant.has(c.id) && avant.get(c.id) !== c.statut);
                if (change) toast(`« ${change.offreTitre} » : ${STATUTS[change.statut]?.label || change.statut}.`);
                ouverts.forEach((_, id) => { if (avant.get(id) !== toutes.find(c => c.id === id)?.statut) ouverts.delete(id); });
            }
            afficher();
        } catch (e) {
            if (!silencieux) countEl.textContent = e.message;
        }
    }

    // Étapes : Envoyée → Consultée → Décision
    function suivi(c) {
        const step = { ENVOYEE: 1, VUE: 2, ENTRETIEN: 2, ACCEPTEE: 3, REFUSEE: 3, RETIREE: 0 }[c.statut] ?? 1;
        if (c.statut === 'RETIREE') return '<p class="mc-track-note">Candidature retirée.</p>';
        const final = c.statut === 'ACCEPTEE' ? 'Acceptée' : c.statut === 'REFUSEE' ? 'Non retenue' : 'Décision';
        const steps = ['Envoyée', c.statut === 'ENTRETIEN' ? 'Présélectionnée' : 'Consultée', final];
        return `<ol class="mc-track${c.statut === 'REFUSEE' ? ' is-refused' : ''}" aria-label="Avancement : ${esc(STATUTS[c.statut]?.label || c.statut)}">
            ${steps.map((s, i) => `<li class="${i + 1 < step ? 'done' : i + 1 === step ? 'current' : ''}">${s}</li>`).join('')}
        </ol>`;
    }

    function carte(c) {
        const s = c.score != null ? Math.round(c.score) : null;
        const sc = s == null ? 'na' : s >= 70 ? 'high' : s >= 50 ? 'med' : 'low';
        const conv = conversations.get(c.id);
        const unread = conv?.nonLus || 0;
        const st = STATUTS[c.statut] || { label: c.statut, hint: '' };
        const cloturee = c.statutOffre && c.statutOffre !== 'ACTIVE';
        const panneau = ouverts.get(c.id);
        return `<li class="mc-card s-${c.statut}" data-card="${c.id}">
            <div class="mc-logo" aria-hidden="true">${esc((c.entreprise || 'E').charAt(0).toUpperCase())}</div>
            <div class="mc-body">
                <div class="mc-top">
                    <div>
                        <h2 class="mc-title"><a href="/offres-recommandees.html?offreId=${c.offreId}">${esc(c.offreTitre || 'Offre')}</a></h2>
                        <p class="mc-company">${esc(c.entreprise || '—')}</p>
                        <p class="mc-meta">${[c.localisation, CONTRATS[c.typeContrat] || c.typeContrat, c.domaine].filter(Boolean).map(esc).join(' · ')}${cloturee ? ' · <span class="mc-closed">Offre clôturée</span>' : ''}</p>
                    </div>
                    <div class="mc-side">
                        <span class="mc-status s-${c.statut}">${esc(st.label)}</span>
                        <span class="mc-score ${sc}" title="Correspondance au moment de la candidature">${s == null ? 'Score —' : `Correspondance ${s}%`}</span>
                    </div>
                </div>
                ${suivi(c)}
                <p class="mc-hint">${esc(st.hint)}${c.dateCandidature ? ` <span class="mc-date">· Postulé le ${dateFr(c.dateCandidature)}</span>` : ''}</p>
                ${c.messageRecruteur ? `<blockquote class="mc-recruiter-msg"><span>Message du recruteur</span>${esc(c.messageRecruteur)}</blockquote>` : ''}
                <div class="mc-actions">
                    <a class="mc-btn" href="/offres-recommandees.html?offreId=${c.offreId}">Voir l’offre</a>
                    ${conv ? `<a class="mc-btn${unread ? ' mc-btn-primary' : ''}" href="/messages.html?c=${c.id}">${unread ? `Messages (${unread} non lu${unread > 1 ? 's' : ''})` : 'Messages du recruteur'}</a>` : ''}
                    <button type="button" class="mc-btn" data-panel="historique" data-id="${c.id}" aria-expanded="${panneau === 'historique'}">Historique</button>
                    ${s != null ? `<button type="button" class="mc-btn" data-panel="score" data-id="${c.id}" data-offre="${c.offreId}" aria-expanded="${panneau === 'score'}">Pourquoi ${s} % ?</button>` : ''}
                    ${c.cvEnvoye ? `<a class="mc-btn" href="/api/candidatures/${c.id}/cv-envoye" target="_blank" rel="noopener" title="Copie du CV transmis avec cette candidature">CV envoyé${c.cvEnvoye === 'IMPORTE' ? ' (PDF importé)' : ''}</a>` : ''}
                    ${EN_COURS.includes(c.statut) ? `<button type="button" class="mc-btn mc-btn-danger" data-withdraw="${c.id}" data-titre="${esc(c.offreTitre || 'cette offre')}">Retirer</button>` : ''}
                </div>
                <div class="mc-panel" data-panel-body="${c.id}" ${panneau ? '' : 'hidden'}></div>
                <p class="mc-feedback" role="alert" data-feedback="${c.id}"></p>
            </div>
        </li>`;
    }

    function afficher() {
        document.querySelectorAll('.mc-tab').forEach(t => {
            const on = t.dataset.filter === filtre;
            t.classList.toggle('active', on);
            t.setAttribute('aria-selected', String(on));
        });
        document.querySelectorAll('[data-count]').forEach(span => {
            const n = toutes.filter(c => matches(c, span.dataset.count)).length;
            span.textContent = n ? String(n) : '';
        });
        const q = search.value.trim().toLocaleLowerCase('fr');
        const contrat = $('mc-contrat').value, periode = Number($('mc-periode').value) || 0, msg = $('mc-messages').value, tri = $('mc-tri').value;
        $('mc-reset').hidden = !(q || contrat || periode || msg || tri !== 'date');
        const limite = periode ? Date.now() - periode * 86400000 : 0;
        const liste = toutes.filter(c => {
            if (!matches(c, filtre)) return false;
            if (q && !`${c.offreTitre} ${c.entreprise} ${c.localisation}`.toLocaleLowerCase('fr').includes(q)) return false;
            if (contrat && c.typeContrat !== contrat) return false;
            if (limite && new Date(c.dateCandidature).getTime() < limite) return false;
            const conv = conversations.get(c.id);
            if (msg === 'UNREAD' && !(conv?.nonLus > 0)) return false;
            if (msg === 'ANY' && !conv) return false;
            return true;
        }).sort((a, b) => tri === 'score' ? (b.score ?? -1) - (a.score ?? -1)
            : tri === 'entreprise' ? String(a.entreprise || '').localeCompare(String(b.entreprise || ''), 'fr')
            : String(b.dateCandidature || '').localeCompare(String(a.dateCandidature || '')));
        countEl.textContent = toutes.length ? `${liste.length} candidature${liste.length > 1 ? 's' : ''}` : '';
        if (!toutes.length) {
            listEl.innerHTML = `<li class="mc-empty"><strong>Vous n’avez pas encore postulé</strong><span>Découvrez les offres qui correspondent à votre profil et postulez en un clic.</span><a class="mc-btn mc-btn-primary" href="/offres-recommandees.html">Voir les offres</a></li>`;
            return;
        }
        if (!liste.length) {
            listEl.innerHTML = `<li class="mc-empty"><strong>Aucune candidature ici</strong><span>${q || contrat || periode || msg ? 'Modifiez votre recherche ou effacez les filtres.' : 'Choisissez un autre onglet.'}</span></li>`;
            return;
        }
        // Chargement progressif : les longues listes s'affichent par blocs.
        const page = liste.slice(0, visibles);
        listEl.innerHTML = page.map(carte).join('') + (liste.length > page.length
            ? `<li class="mc-more"><button type="button" class="mc-btn" data-more>Afficher ${Math.min(PAGE, liste.length - page.length)} de plus</button><span>${page.length} sur ${liste.length}</span></li>` : '');
        ouverts.forEach((type, id) => { const c = toutes.find(x => x.id === id); if (c) remplirPanneau(c, type); });
    }

    async function remplirPanneau(c, type) {
        const body = listEl.querySelector(`[data-panel-body="${c.id}"]`);
        if (!body) return;
        body.hidden = false;
        if (!body.innerHTML) body.innerHTML = '<p class="mc-panel-loading">Chargement…</p>';
        try {
            if (type === 'historique') {
                const r = await fetch(`/api/candidatures/${c.id}/historique`);
                const evts = await r.json().catch(() => []);
                if (!r.ok) throw new Error(evts?.message || 'Historique indisponible.');
                body.innerHTML = `<h3 class="mc-panel-title">Historique</h3><ol class="mc-history">${evts.map(e => `<li class="h-${esc(e.statut)}">
                    <time datetime="${esc(e.date)}">${dateHeure(e.date)}</time>
                    <span><strong>${esc(ETAPES[e.statut] || e.statut)}</strong> ${esc(ACTEURS[e.acteur] || '')}</span>
                    ${e.commentaire ? `<q>${esc(e.commentaire)}</q>` : ''}
                </li>`).join('')}</ol>
                ${c.statut === 'RETIREE' ? '<p class="mc-panel-note">Une candidature retirée est définitive : vous ne pouvez pas postuler une seconde fois à cette offre.</p>' : ''}`;
            } else {
                const r = await fetch(`/api/etudiants/${user.id}/offres/${c.offreId}/score`);
                const d = await r.json().catch(() => null);
                if (!r.ok) throw new Error(d?.message || 'Explication indisponible.');
                const now = d?.score != null ? Math.round(d.score) : null;
                const diff = now != null && c.score != null && now !== Math.round(c.score)
                    ? `<p class="mc-panel-note">Score au moment de l’envoi : ${Math.round(c.score)} %. Votre profil a évolué depuis : le recruteur voit les deux valeurs.</p>` : '';
                body.innerHTML = `<h3 class="mc-panel-title">Comprendre votre score</h3>${window.MatchingCVScore ? MatchingCVScore.html(d) : ''}${diff}`;
            }
        } catch (e) {
            body.innerHTML = `<p class="mc-panel-note">${esc(e.message)}</p>`;
        }
    }

    document.querySelectorAll('.mc-tab').forEach(t => t.addEventListener('click', () => { filtre = t.dataset.filter; visibles = PAGE; afficher(); }));
    search.addEventListener('input', () => { visibles = PAGE; afficher(); });
    ['mc-contrat', 'mc-periode', 'mc-messages', 'mc-tri'].forEach(id => $(id).addEventListener('change', () => { visibles = PAGE; afficher(); }));
    $('mc-reset').addEventListener('click', () => {
        search.value = '';
        ['mc-contrat', 'mc-periode', 'mc-messages'].forEach(id => { $(id).value = ''; });
        $('mc-tri').value = 'date';
        visibles = PAGE; afficher();
    });

    listEl.addEventListener('click', async event => {
        if (event.target.closest('[data-more]')) { visibles += PAGE; afficher(); return; }

        const panelBtn = event.target.closest('[data-panel]');
        if (panelBtn) {
            const id = Number(panelBtn.dataset.id), type = panelBtn.dataset.panel;
            const body = listEl.querySelector(`[data-panel-body="${id}"]`);
            listEl.querySelectorAll(`[data-panel][data-id="${id}"]`).forEach(b => b.setAttribute('aria-expanded', 'false'));
            if (ouverts.get(id) === type) { ouverts.delete(id); body.hidden = true; body.innerHTML = ''; return; }
            ouverts.set(id, type);
            panelBtn.setAttribute('aria-expanded', 'true');
            body.innerHTML = '';
            remplirPanneau(toutes.find(c => c.id === id), type);
            return;
        }

        // Retrait d'une candidature (avant la décision du recruteur), avec confirmation.
        const btn = event.target.closest('[data-withdraw]');
        if (!btn) return;
        const id = btn.dataset.withdraw;
        const feedback = listEl.querySelector(`[data-feedback="${id}"]`);
        if (!window.confirm(`Retirer votre candidature pour « ${btn.dataset.titre} » ?\n\nLe recruteur en sera informé. Ce retrait est définitif : vous ne pourrez pas postuler une seconde fois à cette offre.`)) return;
        btn.disabled = true;
        if (feedback) feedback.textContent = '';
        try {
            const res = await fetch(`/api/candidatures/${encodeURIComponent(id)}/retirer`, { method: 'PATCH' });
            const body = await res.json().catch(() => null);
            if (!res.ok) throw new Error(body?.message || 'Le retrait n’a pas pu être enregistré. Réessayez.');
            const item = toutes.find(c => String(c.id) === String(id));
            if (item) item.statut = 'RETIREE';
            ouverts.delete(Number(id));
            afficher();
            toast('Candidature retirée. Le recruteur a été informé.');
        } catch (e) {
            if (feedback) feedback.textContent = e.message;
            btn.disabled = false;
        }
    });

    charger();
    // Décision du recruteur, consultation, nouveau message : la page se met à jour d'elle-même.
    window.MatchingCVLive?.surveiller(['CANDIDATURE', 'MESSAGE'], () => charger(true));
});
