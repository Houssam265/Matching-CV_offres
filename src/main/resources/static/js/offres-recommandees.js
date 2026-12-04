'use strict';

/**
 * Offres pour l'étudiant, présentation type Indeed : recherche « Quoi / Où », filtres en pastilles,
 * liste de cartes compactes à gauche et panneau de détail fixe à droite (score + compétences).
 */
document.addEventListener('DOMContentLoaded', async () => {
    const user = MatchingCVSession.read();
    if (!user || user.role !== 'ETUDIANT') { window.location.replace('/login.html'); return; }

    const $ = id => document.getElementById(id);
    const listEl = $('of-list'), detailEl = $('of-detail'), countEl = $('of-count'), layout = $('of-layout');
    const q = $('of-q'), ville = $('of-ville'), contrat = $('of-contrat'), sort = $('of-sort');
    const domaineSel = $('of-domaine'), dateSel = $('of-date'), resetBtn = $('of-reset');
    const savedOnly = $('of-saved-only'), hideApplied = $('of-hide-applied');
    const CONTRATS = { STAGE: 'Stage', ALTERNANCE: 'Alternance', CDI: 'CDI', CDD: 'CDD' };
    const STATUTS = { ENVOYEE: 'Candidature envoyée', VUE: 'Vue par le recruteur', ENTRETIEN: 'Présélectionné(e)', ACCEPTEE: 'Candidature acceptée', REFUSEE: 'Non retenue', RETIREE: 'Candidature retirée' };

    let offres = [];
    let candidatures = {};   // offreId → candidature
    let sauvegardees = new Set();
    let selectedId = Number(new URLSearchParams(location.search).get('offreId')) || null;
    let externalOffer = null; // offre ouverte par lien mais absente des recommandations (clôturée…)
    let deepLink = !!selectedId; // lien direct ?offreId= : ouvrir le détail, y compris sur mobile

    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const scoreOf = o => (o.scoreDisponible && o.score != null) ? Math.round(o.score) : null;
    const scoreClass = s => s == null ? 'na' : s >= 70 ? 'high' : s >= 50 ? 'med' : 'low';
    const scoreLabel = s => s == null ? 'Correspondance non calculée' : s >= 70 ? 'Forte correspondance' : s >= 50 ? 'Bonne correspondance' : 'Correspondance partielle';
    const days = iso => iso ? Math.floor((Date.now() - new Date(iso)) / 86400000) : null;
    function ago(iso) {
        const d = days(iso);
        if (d == null) return 'Publiée récemment';
        if (d <= 0) return 'Publiée aujourd’hui';
        if (d === 1) return 'Publiée hier';
        if (d < 30) return `Publiée il y a ${d} jours`;
        return `Publiée le ${new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })}`;
    }
    const dateFr = iso => new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
    const snippet = (txt, n) => { const t = String(txt || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n).replace(/\s+\S*$/, '') + '…' : t; };
    const ICON = {
        pin: '<path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>',
        bag: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
        tag: '<path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"/><circle cx="7.5" cy="7.5" r="1.5"/>',
        cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',
        clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
        check: '<path d="m5 12 4 4L19 6"/>',
        x: '<path d="M18 6 6 18M6 6l12 12"/>',
        plus: '<path d="M12 5v14M5 12h14"/>',
        bookmark: '<path d="M6 3h12v18l-6-4-6 4z"/>'
    };
    const icon = (name, size = 16, fill = 'none') => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="${fill}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[name]}</svg>`;

    async function api(url, options) {
        const r = await fetch(url, options);
        const text = await r.text();
        const data = text ? JSON.parse(text) : null;
        if (!r.ok) throw new Error(data?.message || 'Service momentanément indisponible. Réessayez.');
        return data;
    }
    function toast(msg, type) {
        const t = $('reco-toast');
        if (!t) return;
        t.className = `of-toast ${type || ''} show`;
        t.textContent = msg;
        clearTimeout(t._timer);
        t._timer = setTimeout(() => t.classList.remove('show'), 4000);
    }

    const PAGE = 20;
    let limite = PAGE;

    // ------------------------------------------------------------------ Données
    async function chargerOffres() {
        countEl.textContent = 'Calcul de vos correspondances…';
        listEl.setAttribute('aria-busy', 'true');
        listEl.innerHTML = Array.from({ length: 4 }, () => '<li class="of-card of-skeleton"><span></span><span></span><span></span></li>').join('');
        const params = new URLSearchParams();
        if (ville.value.trim()) params.set('localisation', ville.value.trim());
        if (contrat.value) params.set('typeContrat', contrat.value);
        try {
            offres = await api(`/api/etudiants/${user.id}/offres-recommandees?${params}`) || [];
            renderDomains();
            render();
        } catch (e) {
            countEl.textContent = e.message;
            listEl.replaceChildren();
        } finally {
            listEl.removeAttribute('aria-busy');
        }
    }
    async function chargerCandidatures() {
        try { (await api(`/api/etudiants/${user.id}/candidatures`) || []).forEach(c => { candidatures[c.offreId] = c; }); } catch (_) { /* facultatif */ }
    }
    async function chargerSauvegardes() {
        try { sauvegardees = new Set((await api('/api/account/saved-offers') || []).map(o => o.id)); } catch (_) { /* facultatif */ }
    }

    // ------------------------------------------------------------------ Liste
    function filtrees() {
        const words = q.value.trim().toLocaleLowerCase('fr').split(/\s+/).filter(Boolean);
        const maxDays = Number(dateSel.value) || 0;
        let list = offres.filter(o => {
            if (domaineSel.value && (o.domaine || '') !== domaineSel.value) return false;
            if (maxDays && (days(o.datePublication) ?? 0) >= maxDays) return false;
            if (savedOnly.checked && !sauvegardees.has(o.id)) return false;
            if (hideApplied.checked && candidatures[o.id]) return false;
            if (!words.length) return true;
            const hay = `${o.titre} ${o.entreprise || ''} ${o.domaine || ''} ${o.localisation || ''} ${(o.competences || []).map(c => c.nom).join(' ')}`.toLocaleLowerCase('fr');
            return words.every(w => hay.includes(w));
        });
        if (sort.value === 'date') list = [...list].sort((a, b) => String(b.datePublication || '').localeCompare(String(a.datePublication || '')));
        return list;
    }

    function renderDomains() {
        const current = domaineSel.value;
        const counts = new Map();
        offres.forEach(o => { if (o.domaine) counts.set(o.domaine, (counts.get(o.domaine) || 0) + 1); });
        domaineSel.innerHTML = '<option value="">Domaine</option>' + [...counts.entries()].sort((a, b) => b[1] - a[1])
            .map(([d, n]) => `<option value="${esc(d)}">${esc(d)} (${n})</option>`).join('');
        domaineSel.value = counts.has(current) ? current : '';
    }

    function syncFilters() {
        [contrat, domaineSel, dateSel].forEach(s => s.closest('.of-pill-select').classList.toggle('on', !!s.value));
        [savedOnly, hideApplied].forEach(c => c.closest('.of-pill-toggle').classList.toggle('on', c.checked));
        resetBtn.hidden = !(contrat.value || domaineSel.value || dateSel.value || savedOnly.checked || hideApplied.checked || q.value.trim() || ville.value.trim());
    }

    function render() {
        syncFilters();
        const list = filtrees();
        const what = q.value.trim(), where = ville.value.trim();
        countEl.innerHTML = offres.length
            ? `<strong>${list.length} offre${list.length > 1 ? 's' : ''}</strong>${what ? ` pour « ${esc(what)} »` : ''}${where ? ` à ${esc(where)}` : ''}${sort.value === 'score' ? ' · classées selon votre profil' : ''}`
            : 'Aucune offre ouverte ne correspond à cette recherche.';
        if (!list.length) {
            listEl.innerHTML = `<li class="of-empty"><strong>Aucune offre à afficher</strong><span>${offres.length ? 'Modifiez votre recherche ou retirez des filtres.' : 'Élargissez la ville ou le type de contrat, ou revenez bientôt : de nouvelles offres sont publiées régulièrement.'}</span></li>`;
        } else {
            // Chargement progressif : 20 offres, puis « Afficher plus ».
            const page = list.slice(0, limite);
            listEl.innerHTML = page.map(cardHtml).join('') + (list.length > page.length
                ? `<li class="of-more"><button type="button" class="of-btn" data-more>Afficher ${Math.min(PAGE, list.length - page.length)} offres de plus</button><span>${page.length} sur ${list.length}</span></li>` : '');
        }
        const keep = selectedId && (list.some(o => o.id === selectedId) || externalOffer?.id === selectedId);
        if (keep) { select(selectedId, deepLink); deepLink = false; }
        else if (list.length && window.matchMedia('(min-width: 961px)').matches) select(list[0].id, false);
        else renderDetailEmpty();
    }

    function matchTag(s) {
        if (s == null) return '';
        return `<span class="of-tag of-match ${scoreClass(s)}">${s >= 70 ? icon('check', 14) : ''}${s} % de correspondance</span>`;
    }

    function cardHtml(o) {
        const s = scoreOf(o), cand = candidatures[o.id], saved = sauvegardees.has(o.id);
        const d = days(o.datePublication);
        const skills = (o.competences || []).slice(0, 4).map(c => c.nom);
        return `<li class="of-card${o.id === selectedId ? ' active' : ''}" data-card="${o.id}">
            <button type="button" class="of-card-main" data-open="${o.id}">
                ${d != null && d <= 3 && !cand ? '<span class="of-new">Nouveau</span>' : ''}
                <span class="of-card-title">${esc(o.titre)}</span>
                <span class="of-card-company">${esc(o.entreprise || 'Entreprise')}</span>
                <span class="of-card-loc">${esc(o.localisation || 'Lieu non précisé')}</span>
                <span class="of-tags">
                    ${matchTag(s)}
                    ${o.typeContrat ? `<span class="of-tag">${icon('bag', 14)}${esc(CONTRATS[o.typeContrat] || o.typeContrat)}</span>` : ''}
                    ${o.domaine ? `<span class="of-tag">${esc(o.domaine)}</span>` : ''}
                </span>
                ${o.description ? `<span class="of-snippet">${esc(snippet(o.description, 150))}</span>` : ''}
                ${skills.length ? `<span class="of-card-skills">Compétences : ${skills.map(esc).join(', ')}${(o.competences || []).length > 4 ? '…' : ''}</span>` : ''}
                <span class="of-card-foot">
                    ${cand ? `<span class="of-status s-${cand.statut}">${STATUTS[cand.statut] || cand.statut}</span>` : `<span>${ago(o.datePublication)}</span>`}
                    ${o.dateLimite ? `<span>· Clôture le ${new Date(o.dateLimite).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}</span>` : ''}
                </span>
            </button>
            <button type="button" class="of-save${saved ? ' saved' : ''}" data-save="${o.id}" aria-pressed="${saved}" title="${saved ? 'Retirer des offres sauvegardées' : 'Sauvegarder cette offre'}" aria-label="${saved ? 'Retirer des offres sauvegardées' : 'Sauvegarder cette offre'}">
                ${icon('bookmark', 20, saved ? 'currentColor' : 'none')}
            </button>
        </li>`;
    }

    async function toggleSave(id) {
        const saved = sauvegardees.has(id);
        try {
            await api(`/api/account/saved-offers/${id}`, { method: saved ? 'DELETE' : 'PUT' });
            saved ? sauvegardees.delete(id) : sauvegardees.add(id);
            toast(saved ? 'Offre retirée de vos sauvegardes.' : 'Offre sauvegardée.', 'ok');
            render();
        } catch (e) { toast(e.message, 'err'); }
    }

    // ------------------------------------------------------------------ Détail
    function renderDetailEmpty() {
        detailEl.innerHTML = '<div class="of-detail-empty"><p>Sélectionnez une offre pour voir le détail.</p></div>';
        layout.classList.remove('show-detail');
    }

    async function select(id, userAction) {
        selectedId = id;
        listEl.querySelectorAll('.of-card').forEach(c => c.classList.toggle('active', Number(c.dataset.card) === id));
        if (userAction) {
            history.replaceState(null, '', `/offres-recommandees.html?offreId=${id}`);
            layout.classList.add('show-detail');
            if (window.matchMedia('(max-width: 960px)').matches) window.scrollTo({ top: 0 });
        }
        let o = offres.find(x => x.id === id) || (externalOffer?.id === id ? externalOffer : null);
        if (!o) {
            try {
                const dto = await api(`/api/offres/${id}`);
                o = externalOffer = { ...dto, scoreDisponible: false, score: null, external: true };
            } catch (_) {
                const c = candidatures[id];
                if (!c) { detailEl.innerHTML = '<div class="of-detail-empty"><p>Cette offre n’est plus disponible.</p></div>'; return; }
                // Offre clôturée : on affiche ce que la candidature en conserve.
                o = externalOffer = { id, titre: c.offreTitre, entreprise: c.entreprise, domaine: c.domaine, localisation: c.localisation,
                    typeContrat: c.typeContrat, statut: c.statutOffre || 'CLOTUREE', external: true, scoreDisponible: false, score: null,
                    description: 'Le recrutement pour cette offre est clôturé : sa description n’est plus publiée.' };
            }
        }
        renderDetail(o);
        if (!o.detailScore?.competences) {
            try {
                o.detailScore = await api(`/api/etudiants/${user.id}/offres/${id}/score`);
                if (o.external && o.detailScore?.scoreDisponible) { o.score = o.detailScore.score; o.scoreDisponible = true; }
                if (selectedId === id) renderDetail(o);
            } catch (_) { /* score facultatif */ }
        }
    }

    function skillRow(c) {
        // possedee = présente dans le profil ; comptee = prise en compte dans le calcul (compétence validée).
        const state = c.possedee ? 'ok' : c.typeExigence === 'ATOUT' ? 'bonus' : 'missing';
        // Le niveau retenu explique le score (une compétence présente mais de faible niveau compte moins).
        const label = c.possedee ? (c.provenanceLabel || 'Dans votre profil') : c.typeExigence === 'ATOUT' ? 'Atout à acquérir' : 'Manquante';
        return `<li class="of-skill-row ${state}">
            <span class="of-skill-icon">${icon(state === 'ok' ? 'check' : state === 'bonus' ? 'plus' : 'x', 14)}</span>
            <span class="of-skill-name">${esc(c.nom)}<small>${c.typeExigence === 'REQUISE' ? 'Requise' : 'Atout'}</small></span>
            <span class="of-skill-state">${label}</span>
        </li>`;
    }

    function renderDetail(o) {
        const s = scoreOf(o), cand = candidatures[o.id], saved = sauvegardees.has(o.id);
        const open = o.statut === 'ACTIVE' && !(o.dateLimite && new Date(o.dateLimite) < new Date());
        const comps = o.detailScore?.competences || [];
        const okCount = comps.filter(c => c.possedee).length;
        const requises = comps.filter(c => c.typeExigence === 'REQUISE');
        const reqOk = requises.filter(c => c.possedee).length;
        const ordered = [...comps].sort((a, b) => (a.typeExigence === b.typeExigence ? 0 : a.typeExigence === 'REQUISE' ? -1 : 1) || (b.possedee - a.possedee));

        let action;
        if (cand) action = `<span class="of-status s-${cand.statut} of-status-lg">${STATUTS[cand.statut] || cand.statut}</span><a class="of-btn" href="/mes-candidatures.html">Suivre ma candidature</a>`
            + (cand.statut === 'RETIREE' ? '<p class="of-muted of-reapply">Vous avez retiré cette candidature : il n’est pas possible de postuler une seconde fois à la même offre.</p>' : '');
        else if (open) action = `<button type="button" class="of-btn of-btn-primary of-btn-apply" data-apply="${o.id}">Postuler</button>`;
        else action = '<span class="of-closed">Cette offre n’accepte plus de candidatures.</span>';

        const facts = [
            ['bag', 'Type de contrat', CONTRATS[o.typeContrat] || o.typeContrat],
            ['tag', 'Domaine', o.domaine],
            ['pin', 'Lieu', o.localisation],
            ['clock', 'Publication', o.datePublication ? dateFr(o.datePublication) : null],
            ['cal', 'Date limite', o.dateLimite ? dateFr(o.dateLimite) : null]
        ].filter(f => f[2]);

        detailEl.innerHTML = `
            <div class="of-detail-head">
                <button type="button" class="of-back" data-back>← Retour aux offres</button>
                <h2>${esc(o.titre)}</h2>
                <p class="of-detail-company">${esc(o.entreprise || 'Entreprise')}</p>
                <p class="of-detail-meta">${[o.localisation, CONTRATS[o.typeContrat] || o.typeContrat].filter(Boolean).map(esc).join(' · ')}</p>
                <div class="of-detail-actions">
                    ${action}
                    <button type="button" class="of-icon-btn${saved ? ' saved' : ''}" data-save-detail="${o.id}" aria-pressed="${saved}" title="${saved ? 'Retirer des offres sauvegardées' : 'Sauvegarder'}" aria-label="${saved ? 'Retirer des offres sauvegardées' : 'Sauvegarder'}">${icon('bookmark', 20, saved ? 'currentColor' : 'none')}</button>
                </div>
            </div>

            <div class="of-detail-body">
                <section class="of-block of-match-block">
                    <h3>Correspondance avec votre profil</h3>
                    <div class="of-match-summary ${scoreClass(s)}">
                        <span class="of-match-value">${s == null ? '—' : s + ' %'}</span>
                        <div class="of-match-text">
                            <strong>${scoreLabel(s)}</strong>
                            <span>${comps.length ? `${reqOk} compétence${reqOk > 1 ? 's' : ''} requise${reqOk > 1 ? 's' : ''} sur ${requises.length} · ${okCount} sur ${comps.length} au total` : 'Calcul à partir de vos expériences, certifications, projets et compétences déclarées.'}</span>
                        </div>
                    </div>
                    <div class="of-bar ${scoreClass(s)}"><span style="width:${s ?? 0}%"></span></div>
                    ${comps.length && window.MatchingCVScore ? `<p class="of-match-plain">${esc(MatchingCVScore.synthese(o.detailScore))}</p>` : ''}
                    ${comps.length ? `<ul class="of-skill-list">${ordered.map(skillRow).join('')}</ul>`
                        : (o.competences || []).length ? `<ul class="of-skill-list">${o.competences.map(c => `<li class="of-skill-row"><span class="of-skill-name">${esc(c.nom)}<small>${c.typeExigence === 'ATOUT' ? 'Atout' : 'Requise'}</small></span></li>`).join('')}</ul>`
                        : '<p class="of-muted">Le détail de la correspondance se charge…</p>'}
                </section>

                <section class="of-block">
                    <h3>Détails de l’offre</h3>
                    <dl class="of-facts">${facts.map(([ic, k, v]) => `<div><dt>${icon(ic, 18)}${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
                </section>

                <section class="of-block">
                    <h3>Description du poste</h3>
                    <div class="of-description">${esc(o.description || 'Aucune description fournie.')}</div>
                </section>

                ${comps.length ? `
                <details class="of-block of-calc">
                    <summary>Comment ce score est calculé</summary>
                    <p class="of-muted">${esc(o.detailScore?.message || 'Le score compare les compétences de l’offre à celles de votre profil. Preuve la plus forte : expérience, puis certification, projet, et enfin compétence simplement déclarée.')}</p>
                    <div class="of-table-wrap"><table>
                        <thead><tr><th>Compétence</th><th>Exigence</th><th>Votre niveau</th><th>Prise en compte</th></tr></thead>
                        <tbody>${comps.map(c => `<tr>
                            <td><strong>${esc(c.nom)}</strong></td>
                            <td>${c.typeExigence === 'REQUISE' ? 'Requise' : 'Atout'}</td>
                            <td>${esc(c.provenanceLabel || 'Absente du profil')}</td>
                            <td>${c.comptee ? '✓ Oui' : '— Non'}</td>
                        </tr>`).join('')}</tbody>
                    </table></div>
                </details>` : ''}
            </div>`;

        detailEl.scrollTop = 0;
        detailEl.querySelector('[data-back]')?.addEventListener('click', () => { layout.classList.remove('show-detail'); history.replaceState(null, '', '/offres-recommandees.html'); });
        detailEl.querySelector('[data-apply]')?.addEventListener('click', () => openApply(o));
        detailEl.querySelector('[data-save-detail]')?.addEventListener('click', () => toggleSave(o.id));
    }

    // ------------------------------------------------------------------ Candidature
    const applyDlg = $('of-apply'), applyForm = $('of-apply-form'), message = $('of-apply-message');
    let applying = null, applyStep = 1, hasImportedCv = false;
    function setApplyStep(n) {
        applyStep = n;
        applyForm.querySelectorAll('[data-step]').forEach(el => { el.hidden = Number(el.dataset.step) !== n; });
        applyForm.querySelectorAll('[data-step-dot]').forEach(el => el.classList.toggle('on', Number(el.dataset.stepDot) <= n));
        $('of-apply-send').textContent = n === 1 ? 'Vérifier ma candidature' : 'Confirmer et envoyer';
        $('of-apply-cancel').textContent = n === 1 ? 'Annuler' : 'Modifier';
        $('of-apply-title').textContent = n === 1 ? 'Postuler' : 'Vérifiez avant l’envoi';
    }
    function renderRecap() {
        const o = applying, s = scoreOf(o);
        const cv = applyForm.querySelector('input[name="cv"]:checked')?.value === 'IMPORTE' ? 'Mon CV importé (PDF)' : 'CV généré depuis mon profil';
        const msg = message.value.trim();
        $('of-apply-recap').innerHTML = `
            <div><dt>Offre</dt><dd>${esc(o.titre)}${o.entreprise ? ` · ${esc(o.entreprise)}` : ''}</dd></div>
            <div><dt>Correspondance</dt><dd>${s == null ? 'Score indisponible' : `${s} % avec votre profil actuel`}</dd></div>
            <div><dt>CV transmis</dt><dd>${cv}</dd></div>
            <div><dt>Profil transmis</dt><dd>Formation, compétences, projets, expériences et certifications</dd></div>
            <div><dt>Message</dt><dd>${msg ? `<span class="of-recap-msg">${esc(msg)}</span>` : '<span class="of-muted">Aucun message</span>'}</dd></div>`;
    }
    function openApply(o) {
        applying = o;
        $('of-apply-offer').textContent = `${o.titre} · ${o.entreprise || ''}`;
        $('of-apply-error').textContent = '';
        message.value = '';
        $('of-apply-counter').textContent = '0 / 2000';
        const imported = $('of-cv-imported');
        imported.disabled = !hasImportedCv;
        $('of-cv-imported-row').classList.toggle('is-disabled', !hasImportedCv);
        if (!hasImportedCv) $('of-cv-imported-hint').innerHTML = 'Aucun PDF importé. <a href="/cv.html#importer">Importer mon CV</a>';
        applyForm.querySelector('input[name="cv"][value="GENERE"]').checked = true;
        setApplyStep(1);
        applyDlg.showModal();
        message.focus();
    }
    message.addEventListener('input', () => { $('of-apply-counter').textContent = `${message.value.length} / 2000`; });
    $('of-apply-cancel').addEventListener('click', () => { if (applyStep === 2) { setApplyStep(1); message.focus(); } else applyDlg.close(); });
    applyForm.addEventListener('submit', async e => {
        e.preventDefault();
        $('of-apply-error').textContent = '';
        if (applyStep === 1) { renderRecap(); setApplyStep(2); $('of-apply-send').focus(); return; }
        const send = $('of-apply-send');
        send.disabled = true; send.textContent = 'Envoi…';
        try {
            const cv = applyForm.querySelector('input[name="cv"]:checked')?.value || 'GENERE';
            const cand = await api(`/api/candidatures?etudiantId=${user.id}&offreId=${applying.id}`, {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ message: message.value.trim() || null, cv })
            });
            candidatures[applying.id] = cand;
            applyDlg.close();
            toast('Candidature envoyée. Suivez-la depuis « Mes candidatures ».', 'ok');
            render();
        } catch (err) {
            $('of-apply-error').textContent = err.message;
        } finally {
            send.disabled = false;
            if (applyDlg.open) send.textContent = applyStep === 1 ? 'Vérifier ma candidature' : 'Confirmer et envoyer';
        }
    });

    // ------------------------------------------------------------------ Événements
    listEl.addEventListener('click', e => {
        if (e.target.closest('[data-more]')) { limite += PAGE; render(); return; }
        const save = e.target.closest('[data-save]');
        if (save) { toggleSave(Number(save.dataset.save)); return; }
        const open = e.target.closest('[data-open]');
        if (open) select(Number(open.dataset.open), true);
    });
    $('of-search').addEventListener('submit', e => { e.preventDefault(); limite = PAGE; chargerOffres(); });
    contrat.addEventListener('change', () => { limite = PAGE; chargerOffres(); });
    let qTimer;
    q.addEventListener('input', () => { clearTimeout(qTimer); qTimer = setTimeout(() => { limite = PAGE; render(); }, 150); });
    [sort, domaineSel, dateSel, savedOnly, hideApplied].forEach(c => c.addEventListener('change', () => { limite = PAGE; render(); }));
    resetBtn.addEventListener('click', () => {
        const reload = contrat.value || ville.value.trim();
        q.value = ''; ville.value = ''; contrat.value = ''; domaineSel.value = ''; dateSel.value = '';
        savedOnly.checked = false; hideApplied.checked = false;
        reload ? chargerOffres() : render();
    });

    await Promise.all([chargerCandidatures(), chargerSauvegardes(),
        api('/api/account').then(a => { hasImportedCv = !!a?.hasCv; }).catch(() => {})]);
    await chargerOffres();

    // Statut d'une candidature changé ailleurs (recruteur, autre onglet) : badges à jour sans recharger.
    window.MatchingCVLive?.surveiller('CANDIDATURE', async () => { await chargerCandidatures(); render(); });
});
