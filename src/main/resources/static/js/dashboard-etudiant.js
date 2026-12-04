'use strict';

/* ─── ÉTAT GLOBAL ─────────────────────────────────────────── */
const S = {
    id: null,
    etudiant: null,
    competences: [],
    projets: [],
    experiences: [],
    candidaturesCount: 0,
    allComps: [],
    fpChips: [],
    feChips: []
};

/* ─── UTILITAIRES ─────────────────────────────────────────── */
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const fmt = iso => {
    if (!iso) return 'En cours';
    try {
        const d = new Date(iso);
        return d.toLocaleDateString('fr-FR', { month: 'short', year: 'numeric' });
    } catch (_) {
        return iso;
    }
};

function alert$(id, msg, type = 'err') {
    const el = document.getElementById(id);
    if (!el) return;
    el.textContent = msg;
    el.className = 'alert ' + type;
    setTimeout(() => {
        el.className = 'alert';
        el.textContent = '';
    }, 4500);
}

async function api(url, opts = {}) {
    const r = await fetch(url, {
        headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
        ...opts
    });
    if (!r.ok) {
        let m = 'Erreur ' + r.status;
        try {
            const b = await r.json();
            m = b.message || m;
        } catch (_) {}
        throw new Error(m);
    }
    if (r.status === 204) return null;
    return r.json();
}

/* ─── GESTION DU DRAWER ───────────────────────────────────── */
function openDrawer() {
    // Le profil est désormais une page à part entière : /mon-compte.html
    const d = document.getElementById('drover');
    if (d) { d.classList.add('open'); return; }
    if (!location.pathname.endsWith('/mon-compte.html')) location.href = '/mon-compte.html';
}

function closeDrawer() {
    const d = document.getElementById('drover');
    if (d) d.classList.remove('open');
}

window.toggleSec = function(id) {
    const el = document.getElementById(id);
    if (el) el.classList.toggle('open');
};

/* ─── CALCUL DES RELATIONS CROISÉES ───────────────────────── */
function getCompetenceRelations(compId) {
    const projs = (S.projets || []).filter(p => (p.competences || []).some(c => c.id === compId));
    const exps = (S.experiences || []).filter(e => (e.competences || []).some(c => c.id === compId));
    return { projs, exps, total: projs.length + exps.length };
}

/* ─── RENDU DU RÉSUMÉ SUR LE DASHBOARD ────────────────────── */
function renderDashboardSummary() {
    // 0. Recalculer les compétences depuis projets + expériences
    computeCompetencesFromContext();
    if (!document.getElementById('sc')) return; // page sans résumé (ex. Mon compte)

    // 1. Indicateurs
    document.getElementById('sc').textContent = S.competences.length;
    document.getElementById('sp').textContent = S.projets.length;
    document.getElementById('se').textContent = S.experiences.length;
    const elCand = document.getElementById('s-cand');
    if (elCand) elCand.textContent = S.candidaturesCount || 0;
    document.getElementById('sum-cnt-c').textContent = S.competences.length;
    document.getElementById('sum-cnt-p').textContent = S.projets.length;
    document.getElementById('sum-cnt-e').textContent = S.experiences.length;

    renderSummarySkills(false);
    renderSummaryList('sum-list-p', S.projets, false);
    renderSummaryList('sum-list-e', S.experiences, true);
}

/* Compétences : étiquettes compactes regroupées par catégorie (les plus utilisées d'abord). */
const SUMMARY_SKILL_LIMIT = 14;
function renderSummarySkills(all) {
    const box = document.getElementById('sum-list-c');
    if (!box) return;
    if (!S.competences.length) {
        box.innerHTML = '<p class="ps-empty">Aucune compétence liée pour l’instant. Ajoutez un projet ou une expérience dans <a href="/mon-compte.html">Mon compte</a> et associez-y vos compétences.</p>';
        return;
    }
    const items = S.competences.map(c => ({ c, rel: getCompetenceRelations(c.id) }))
        .sort((a, b) => b.rel.total - a.rel.total || a.c.nom.localeCompare(b.c.nom, 'fr'));
    const shown = all ? items : items.slice(0, SUMMARY_SKILL_LIMIT);
    const groups = new Map();
    shown.forEach(it => {
        const cat = (it.c.categorie || '').trim() || 'Autres';
        if (!groups.has(cat)) groups.set(cat, []);
        groups.get(cat).push(it);
    });
    const ordered = [...groups.entries()].sort((a, b) => (a[0] === 'Autres') - (b[0] === 'Autres') || b[1].length - a[1].length);
    const chip = ({ c, rel }) => {
        const where = [
            rel.projs.length ? 'Projets : ' + rel.projs.map(p => p.titre).join(', ') : '',
            rel.exps.length ? 'Expériences : ' + rel.exps.map(e => e.poste).join(', ') : ''
        ].filter(Boolean).join(' · ') || 'Non liée à un projet ou une expérience';
        const pending = c.statut && c.statut !== 'VALIDEE';
        return `<li class="ps-chip${pending ? ' is-pending' : ''}" title="${esc(where)}"><i class="ps-dot${pending ? ' ps-dot-pending' : ''}" aria-hidden="true"></i>${esc(c.nom)}${rel.total > 1 ? `<b aria-label="utilisée ${rel.total} fois">${rel.total}</b>` : ''}</li>`;
    };
    let html = ordered.map(([cat, list]) => `
        <div class="ps-group">
            <span class="ps-group-name">${esc(cat)}</span>
            <ul class="ps-chips">${list.map(chip).join('')}</ul>
        </div>`).join('');
    const hidden = items.length - shown.length;
    if (hidden > 0) html += `<button type="button" class="ps-more" data-skills-more>Voir les ${hidden} autres compétences</button>`;
    else if (all && items.length > SUMMARY_SKILL_LIMIT) html += '<button type="button" class="ps-more" data-skills-less>Réduire</button>';
    box.innerHTML = html;
    box.querySelector('[data-skills-more]')?.addEventListener('click', () => renderSummarySkills(true));
    box.querySelector('[data-skills-less]')?.addEventListener('click', () => renderSummarySkills(false));
}

/* Projets / expériences : liste sobre, 3 éléments visibles, compétences limitées à 4 (+N). */
const SUMMARY_ITEM_LIMIT = 3;
function renderSummaryList(id, list, isExperience, all = false) {
    const ul = document.getElementById(id);
    if (!ul) return;
    if (!list.length) {
        ul.innerHTML = `<li class="ps-empty">${isExperience ? 'Aucune expérience pour l’instant : stage, alternance, job étudiant…' : 'Aucun projet pour l’instant : projet académique, personnel, hackathon…'} <a href="/mon-compte.html">Ajouter</a></li>`;
        return;
    }
    const sorted = isExperience
        ? [...list].sort((a, b) => (!a.dateFin) - (!b.dateFin) ? (!b.dateFin) - (!a.dateFin) : String(b.dateDebut || '').localeCompare(String(a.dateDebut || '')))
        : list;
    const shown = all ? sorted : sorted.slice(0, SUMMARY_ITEM_LIMIT);
    const tags = comps => {
        if (!comps || !comps.length) return '<span class="ps-note">Aucune compétence liée</span>';
        const first = comps.slice(0, 4).map(c => `<span class="ps-tag">${esc(c.nom)}</span>`).join('');
        return first + (comps.length > 4 ? `<span class="ps-tag ps-tag-more" title="${esc(comps.slice(4).map(c => c.nom).join(', '))}">+${comps.length - 4}</span>` : '');
    };
    let html = shown.map(x => {
        if (isExperience) {
            let deb = x.dateDebut, fin = x.dateFin;
            if (deb && fin && fin < deb) [deb, fin] = [fin, deb];
            const period = fin ? `${fmt(deb)} – ${fmt(fin)}` : `Depuis ${fmt(deb)}`;
            return `<li class="ps-item">
                <div class="ps-item-top"><strong>${esc(x.poste)}</strong>${!x.dateFin ? '<span class="ps-live">En cours</span>' : ''}</div>
                <p class="ps-meta">${esc(x.entreprise)} · ${period}</p>
                <div class="ps-tags">${tags(x.competences)}</div>
            </li>`;
        }
        return `<li class="ps-item">
            <div class="ps-item-top"><strong>${esc(x.titre)}</strong></div>
            ${x.description ? `<p class="ps-desc">${esc(x.description)}</p>` : ''}
            <div class="ps-tags">${tags(x.competences)}</div>
        </li>`;
    }).join('');
    const hidden = sorted.length - shown.length;
    if (hidden > 0) html += `<li class="ps-more-row"><button type="button" class="ps-more" data-more>Voir tout (${sorted.length})</button></li>`;
    else if (all && sorted.length > SUMMARY_ITEM_LIMIT) html += '<li class="ps-more-row"><button type="button" class="ps-more" data-less>Réduire</button></li>';
    ul.innerHTML = html;
    ul.querySelector('[data-more]')?.addEventListener('click', () => renderSummaryList(id, list, isExperience, true));
    ul.querySelector('[data-less]')?.addEventListener('click', () => renderSummaryList(id, list, isExperience, false));
}

/* ─── CALCUL DES COMPÉTENCES DEPUIS PROJETS + EXPÉRIENCES ─── */
function computeCompetencesFromContext() {
    const map = new Map();
    (S.projets || []).forEach(p =>
        (p.competences || []).forEach(c => { if (!map.has(c.id)) map.set(c.id, c); })
    );
    (S.experiences || []).forEach(e =>
        (e.competences || []).forEach(c => { if (!map.has(c.id)) map.set(c.id, c); })
    );
    S.competences = Array.from(map.values());
}

/* ─── RENDU DU DRAWER ─────────────────────────────────────── */
function renderDrawer() {
    // 1. Compétences (agrégées automatiquement)
    computeCompetencesFromContext();
    if (!document.getElementById('cnt-c')) return; // sections du profil absentes (tableau de bord)
    document.getElementById('cnt-c').textContent = S.competences.length;
    const dc = document.getElementById('dr-c');
    if (!S.competences.length) {
        dc.innerHTML = '<span class="din" style="font-style:italic;color:var(--text-light);">Aucune compétence liée pour le moment — ajoutez-en via vos projets ou expériences ci-dessous.</span>';
    } else {
        dc.innerHTML = S.competences.map(c => `
            <span class="ctag ${c.statut === 'EN_ATTENTE' ? 'pend' : ''}" title="${c.statut === 'EN_ATTENTE' ? 'En attente de validation' : 'Validée'}">
                ${c.statut === 'EN_ATTENTE' ? '' : '&#10003;'} ${esc(c.nom)}
            </span>
        `).join('');
    }

    // 2. Projets
    document.getElementById('cnt-p').textContent = S.projets.length;
    const dp = document.getElementById('dr-p');
    if (!S.projets.length) {
        dp.innerHTML = '<div class="din" style="margin-bottom:.6rem;">Aucun projet pour le moment.</div>';
    } else {
        dp.innerHTML = S.projets.map(p => {
            const hasComps = p.competences && p.competences.length;
            const compChips = hasComps
                ? p.competences.map(c => `
                    <span class="dic">
                        ${esc(c.nom)}
                        <button type="button" class="dicd" data-profil-action="unlink-proj" data-pid="${p.id}" data-cid="${c.id}" title="Dissocier" aria-label="Dissocier ${esc(c.nom)}">&times;</button>
                    </span>
                `).join('')
                : '<span class="din">Aucune compétence liée à ce projet</span>';

            return `
            <div class="di" data-pid="${p.id}">
                <div class="dit">${esc(p.titre)}</div>
                ${p.description ? `<div class="dim">${esc(p.description)}</div>` : ''}
                <div class="dicl">Compétences mobilisées :</div>
                <div class="dics">${compChips}</div>
                
                <!-- Bloc pour associer une compétence directement à ce projet existant -->
                <div class="di-link-box">
                    <button type="button" class="btn-inline-link" data-profil-action="toggle-link" data-target="plink-${p.id}">
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
                        Lier une compétence à ce projet
                    </button>
                    <div class="di-ac" id="plink-${p.id}" style="display:none;margin-top:.45rem;">
                        <input type="text" class="di-ai" placeholder="Rechercher ou proposer une compétence…" autocomplete="off" data-profil-input="proj" data-pid="${p.id}" aria-label="Compétence à lier à ce projet" />
                        <div class="di-ad" id="pdrop-${p.id}"></div>
                    </div>
                </div>

                <button type="button" class="dide" data-profil-action="del-proj" data-pid="${p.id}" title="Supprimer ce projet" aria-label="Supprimer ce projet">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4h6v2"/></svg>
                </button>
            </div>`;
        }).join('');
    }

    // 3. Expériences
    document.getElementById('cnt-e').textContent = S.experiences.length;
    const de = document.getElementById('dr-e');
    if (!S.experiences.length) {
        de.innerHTML = '<div class="din" style="margin-bottom:.6rem;">Aucune expérience pour le moment.</div>';
    } else {
        de.innerHTML = S.experiences.map(exp => {
            const hasComps = exp.competences && exp.competences.length;
            const compChips = hasComps
                ? exp.competences.map(c => `
                    <span class="dic">
                        ${esc(c.nom)}
                        <button type="button" class="dicd" data-profil-action="unlink-exp" data-eid="${exp.id}" data-cid="${c.id}" title="Dissocier" aria-label="Dissocier ${esc(c.nom)}">&times;</button>
                    </span>
                `).join('')
                : '<span class="din">Aucune compétence liée à cette expérience</span>';

            let dDeb = exp.dateDebut;
            let dFin = exp.dateFin;
            if (dDeb && dFin && dFin < dDeb) {
                const tmp = dDeb; dDeb = dFin; dFin = tmp;
            }
            const dateStr = dFin ? `Du ${fmt(dDeb)} au ${fmt(dFin)}` : `Depuis ${fmt(dDeb)} <span class="badge-ec">En cours</span>`;

            return `
            <div class="di" data-eid="${exp.id}">
                <div class="dit">${esc(exp.poste)} &mdash; <span style="font-weight:600;color:var(--text-mid);">${esc(exp.entreprise)}</span></div>
                <div class="dim">${dateStr}</div>
                <div class="dicl">Compétences appliquées :</div>
                <div class="dics">${compChips}</div>

                <!-- Bloc pour associer une compétence directement à cette expérience existante -->
                <div class="di-link-box">
                    <button type="button" class="btn-inline-link" data-profil-action="toggle-link" data-target="elink-${exp.id}">
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
                        Lier une compétence à cette expérience
                    </button>
                    <div class="di-ac" id="elink-${exp.id}" style="display:none;margin-top:.45rem;">
                        <input type="text" class="di-ai" placeholder="Rechercher ou proposer une compétence…" autocomplete="off" data-profil-input="exp" data-eid="${exp.id}" aria-label="Compétence à lier à cette expérience" />
                        <div class="di-ad" id="edrop-${exp.id}"></div>
                    </div>
                </div>

                <button type="button" class="dide" data-profil-action="del-exp" data-eid="${exp.id}" title="Supprimer cette expérience" aria-label="Supprimer cette expérience">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4h6v2"/></svg>
                </button>
            </div>`;
        }).join('');
    }
}

/* ─── CHIPS FORMULAIRE PROJET / EXPÉRIENCE ────────────────── */
function renderFpChips() {
    document.getElementById('fp-chips').innerHTML = S.fpChips.map((c, i) => `
        <span class="schip">${esc(c.nom)}<button type="button" data-profil-action="chip-fp" data-index="${i}" aria-label="Retirer ${esc(c.nom)}">&times;</button></span>
    `).join('');
}

function renderFeChips() {
    document.getElementById('fe-chips').innerHTML = S.feChips.map((c, i) => `
        <span class="schip">${esc(c.nom)}<button type="button" data-profil-action="chip-fe" data-index="${i}" aria-label="Retirer ${esc(c.nom)}">&times;</button></span>
    `).join('');
}

/* ─── ACTIONS DES LISTES (délégation, sans gestionnaire intégré au HTML) ── */
document.addEventListener('click', e => {
    const t = e.target.closest('[data-profil-action]');
    if (!t) return;
    const pid = Number(t.dataset.pid), eid = Number(t.dataset.eid), cid = Number(t.dataset.cid);
    const lien = () => (t.dataset.new !== undefined ? { nouvelleCompetence: t.dataset.new } : { competenceId: cid });
    switch (t.dataset.profilAction) {
        case 'unlink-proj': unlinkProjComp(pid, cid); break;
        case 'unlink-exp': unlinkExpComp(eid, cid); break;
        case 'toggle-link': toggleInlineLink(t.dataset.target); break;
        case 'del-proj': delP(pid); break;
        case 'del-exp': delE(eid); break;
        case 'chip-fp': S.fpChips.splice(Number(t.dataset.index), 1); renderFpChips(); break;
        case 'chip-fe': S.feChips.splice(Number(t.dataset.index), 1); renderFeChips(); break;
        case 'link-proj': linkCompToProj(pid, lien()); break;
        case 'link-exp': linkCompToExp(eid, lien()); break;
    }
});
document.addEventListener('input', e => {
    const input = e.target.closest('input[data-profil-input]');
    if (!input) return;
    if (input.dataset.profilInput === 'proj') onInlineProjInput(Number(input.dataset.pid), input);
    else onInlineExpInput(Number(input.dataset.eid), input);
});

/* ─── TOGGLE INLINE LINK INPUTS ───────────────────────────── */
window.toggleInlineLink = function(id) {
    const el = document.getElementById(id);
    if (!el) return;
    const isVis = el.style.display !== 'none';
    el.style.display = isVis ? 'none' : 'block';
    if (!isVis) {
        const inp = el.querySelector('input');
        if (inp) inp.focus();
    }
};

/* ─── AUTOCOMPLETE INLINE PROJET ──────────────────────────── */
window.onInlineProjInput = function(projId, inputEl) {
    const drop = document.getElementById('pdrop-' + projId);
    if (!drop) return;
    const q = inputEl.value.trim().toLowerCase();
    if (!q) {
        drop.innerHTML = '';
        drop.classList.remove('open');
        return;
    }
    const proj = S.projets.find(p => p.id === projId);
    const existingCompIds = new Set((proj && proj.competences ? proj.competences : []).map(c => c.id));
    const matches = S.allComps.filter(c => c.nom.toLowerCase().includes(q) && !existingCompIds.has(c.id)).slice(0, 7);

    let html = matches.map(c => `
        <div class="aitem" role="option" tabindex="-1" data-profil-action="link-proj" data-pid="${projId}" data-cid="${c.id}">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
            <strong>${esc(c.nom)}</strong>
            ${c.categorie ? `<span style="margin-left:auto;font-size:.7rem;color:var(--text-light);">${esc(c.categorie)}</span>` : ''}
        </div>
    `).join('');

    const raw = inputEl.value.trim();
    const exact = S.allComps.find(c => c.nom.toLowerCase() === raw.toLowerCase());
    if (!exact && raw) {
        html += `
        <div class="aitem prop" role="option" tabindex="-1" data-profil-action="link-proj" data-pid="${projId}" data-new="${esc(raw)}">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
            + Proposer et lier &laquo;&nbsp;${esc(raw)}&nbsp;&raquo;
        </div>`;
    }

    drop.innerHTML = html;
    drop.classList.add('open');
};

window.linkCompToProj = async function(projId, payload) {
    if (!S.id) return;
    try {
        const updatedProj = await api(`/api/etudiants/${S.id}/projets/${projId}/competences`, {
            method: 'POST',
            body: JSON.stringify(payload)
        });
        const idx = S.projets.findIndex(p => p.id === projId);
        if (idx !== -1) S.projets[idx] = updatedProj;
        // Recomputer les compétences depuis les projets + expériences
        computeCompetencesFromContext();
        renderDrawer();
        renderDashboardSummary();
        alert$('al-p', 'Compétence liée au projet avec succès !', 'ok');
    } catch (e) {
        alert$('al-p', e.message);
    }
};

window.unlinkProjComp = async function(projId, compId) {
    if (!S.id) return;
    try {
        await api(`/api/etudiants/${S.id}/projets/${projId}/competences/${compId}`, { method: 'DELETE' });
        const proj = S.projets.find(p => p.id === projId);
        if (proj && proj.competences) {
            proj.competences = proj.competences.filter(c => c.id !== compId);
        }
        renderDrawer();
        renderDashboardSummary();
        alert$('al-p', 'Compétence dissociée du projet.', 'ok');
    } catch (e) {
        alert$('al-p', e.message);
    }
};

/* ─── AUTOCOMPLETE INLINE EXPÉRIENCE ──────────────────────── */
window.onInlineExpInput = function(expId, inputEl) {
    const drop = document.getElementById('edrop-' + expId);
    if (!drop) return;
    const q = inputEl.value.trim().toLowerCase();
    if (!q) {
        drop.innerHTML = '';
        drop.classList.remove('open');
        return;
    }
    const exp = S.experiences.find(e => e.id === expId);
    const existingCompIds = new Set((exp && exp.competences ? exp.competences : []).map(c => c.id));
    const matches = S.allComps.filter(c => c.nom.toLowerCase().includes(q) && !existingCompIds.has(c.id)).slice(0, 7);

    let html = matches.map(c => `
        <div class="aitem" role="option" tabindex="-1" data-profil-action="link-exp" data-eid="${expId}" data-cid="${c.id}">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
            <strong>${esc(c.nom)}</strong>
            ${c.categorie ? `<span style="margin-left:auto;font-size:.7rem;color:var(--text-light);">${esc(c.categorie)}</span>` : ''}
        </div>
    `).join('');

    const raw = inputEl.value.trim();
    const exact = S.allComps.find(c => c.nom.toLowerCase() === raw.toLowerCase());
    if (!exact && raw) {
        html += `
        <div class="aitem prop" role="option" tabindex="-1" data-profil-action="link-exp" data-eid="${expId}" data-new="${esc(raw)}">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
            + Proposer et lier &laquo;&nbsp;${esc(raw)}&nbsp;&raquo;
        </div>`;
    }

    drop.innerHTML = html;
    drop.classList.add('open');
};

window.linkCompToExp = async function(expId, payload) {
    if (!S.id) return;
    try {
        const updatedExp = await api(`/api/etudiants/${S.id}/experiences/${expId}/competences`, {
            method: 'POST',
            body: JSON.stringify(payload)
        });
        const idx = S.experiences.findIndex(e => e.id === expId);
        if (idx !== -1) S.experiences[idx] = updatedExp;
        computeCompetencesFromContext();
        renderDrawer();
        renderDashboardSummary();
        alert$('al-e', 'Compétence liée à l\'expérience avec succès !', 'ok');
    } catch (e) {
        alert$('al-e', e.message);
    }
};

window.unlinkExpComp = async function(expId, compId) {
    if (!S.id) return;
    try {
        await api(`/api/etudiants/${S.id}/experiences/${expId}/competences/${compId}`, { method: 'DELETE' });
        const exp = S.experiences.find(e => e.id === expId);
        if (exp && exp.competences) {
            exp.competences = exp.competences.filter(c => c.id !== compId);
        }
        renderDrawer();
        renderDashboardSummary();
        alert$('al-e', 'Compétence dissociée de l\'expérience.', 'ok');
    } catch (e) {
        alert$('al-e', e.message);
    }
};

/* ─── SUPPRESSIONS ────────────────────────────────────────── */

window.delP = async id => {
    if (!S.id) return;
    try {
        await api(`/api/etudiants/${S.id}/projets/${id}`, { method: 'DELETE' });
        S.projets = S.projets.filter(p => p.id !== id);
        renderDrawer();
        renderDashboardSummary();
        alert$('al-p', 'Projet supprimé.', 'ok');
    } catch (e) {
        alert$('al-p', e.message);
    }
};

window.delE = async id => {
    if (!S.id) return;
    try {
        await api(`/api/etudiants/${S.id}/experiences/${id}`, { method: 'DELETE' });
        S.experiences = S.experiences.filter(e => e.id !== id);
        renderDrawer();
        renderDashboardSummary();
        alert$('al-e', 'Expérience supprimée.', 'ok');
    } catch (e) {
        alert$('al-e', e.message);
    }
};

/* ─── AUTOCOMPLETE COMPOSANT GÉNÉRIQUE ────────────────────── */
function setupAutocomplete(inputId, dropId, usedIdsFn, onSelect) {
    const inp = document.getElementById(inputId);
    const drop = document.getElementById(dropId);
    if (!inp || !drop) return;

    const close = () => {
        drop.innerHTML = '';
        drop.classList.remove('open');
    };

    inp.addEventListener('input', () => {
        const q = inp.value.trim().toLowerCase();
        if (!q) {
            close();
            return;
        }
        const used = usedIdsFn();
        const matches = S.allComps.filter(c => c.nom.toLowerCase().includes(q) && !used.has(c.id)).slice(0, 7);

        let html = matches.map(c => `
            <div class="aitem" data-id="${c.id}" data-nom="${esc(c.nom)}">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
                <strong>${esc(c.nom)}</strong>
                ${c.categorie ? `<span style="margin-left:auto;font-size:.7rem;color:var(--text-light);">${esc(c.categorie)}</span>` : ''}
            </div>
        `).join('');

        const raw = inp.value.trim();
        const exact = S.allComps.find(c => c.nom.toLowerCase() === raw.toLowerCase());
        if (!exact && raw) {
            html += `
            <div class="aitem prop" data-propose="${esc(raw)}">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
                + Ajouter &laquo;&nbsp;${esc(raw)}&nbsp;&raquo;
            </div>`;
        }

        drop.innerHTML = html;
        drop.classList.add('open');
    });

    drop.addEventListener('click', e => {
        const item = e.target.closest('.aitem');
        if (!item) return;
        onSelect(item);
        inp.value = '';
        close();
    });

    document.addEventListener('click', e => {
        if (!inp.contains(e.target) && !drop.contains(e.target)) close();
    });
}

/* ─── CHARGEMENT DE TOUTES LES DONNÉES ────────────────────── */
async function loadAllData(id) {
    try {
        S.allComps = await api('/api/competences').catch(() => []);
    } catch (_) {}

    try {
        const e = await api('/api/etudiants/' + id);
        S.etudiant = e;
        const prenom = e.prenom || '';
        const nom = e.nom || '';
        const init = ((prenom.charAt(0) || '') + (nom.charAt(0) || '')).toUpperCase() || '?';

        // Hero & Navbar & Sidebar
        { const el = document.getElementById('user-prenom'); if (el) el.textContent = prenom || 'Utilisateur'; }
        const navU = document.getElementById('nav-user-name');
        if (navU) navU.textContent = prenom + ' ' + nom;
        if (window.MatchingCVSidebar) {
            MatchingCVSidebar.updateUserInfo(e);
        }

        // Profil Card
        { const el = document.getElementById('pc-av'); if (el) el.textContent = init; }
        { const el = document.getElementById('pc-nm'); if (el) el.textContent = prenom + ' ' + nom; }
        { const el = document.getElementById('pc-em'); if (el) el.textContent = e.email || ''; }
        const roleLabel = e.role === 'ETUDIANT' ? 'Utilisateur' : (e.role || 'Utilisateur');
        
        let tagsHtml = `<span class="pct"><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" style="vertical-align:-1px;margin-right:2px;"><path d="M22 10v6M2 10l10-5 10 5-10 5z"/></svg>${esc(roleLabel)}</span>`;
        if (e.filiere) {
            tagsHtml += `<span class="pct"><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" style="vertical-align:-1px;margin-right:2px;"><path d="M12 2l10 5-10 5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5"/></svg>${esc(e.filiere)}</span>`;
        }
        if (e.etablissement) {
            tagsHtml += `<span class="pct"><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" style="vertical-align:-1px;margin-right:2px;"><path d="M3 21h18M3 10h18M5 6l7-3 7 3M4 10v11M20 10v11M8 14v3M12 14v3M16 14v3"/></svg>${esc(e.etablissement)}</span>`;
        }
        tagsHtml += `<span class="pct" style="color:var(--green);border-color:rgba(22,163,74,.25);background:var(--green-pale);">Compte Actif</span>`;
        { const el = document.getElementById('pc-tags'); if (el) el.innerHTML = tagsHtml; }

        // Drawer Header & Inputs
        { const el = document.getElementById('dr-av'); if (el) el.textContent = init; }
        { const el = document.getElementById('dr-nm'); if (el) el.textContent = prenom + ' ' + nom; }
        { const el = document.getElementById('dr-em'); if (el) el.textContent = e.email || ''; }
        if (document.getElementById('dr-prenom')) document.getElementById('dr-prenom').value = prenom;
        if (document.getElementById('dr-nom')) document.getElementById('dr-nom').value = nom;
        if (document.getElementById('dr-filiere')) document.getElementById('dr-filiere').value = e.filiere || '';
        if (document.getElementById('dr-etablissement')) document.getElementById('dr-etablissement').value = e.etablissement || '';
        document.getElementById('profile-retry')?.remove();
    } catch (_) {
        { const el = document.getElementById('pc-nm'); if (el) el.textContent = 'Votre profil est momentanément indisponible'; }
        { const el = document.getElementById('pc-em'); if (el) el.textContent = 'Réessayez dans quelques instants pour retrouver vos informations.'; }
        if (!document.getElementById('profile-retry')) {
            const retry = document.createElement('button');
            retry.id = 'profile-retry';
            retry.type = 'button';
            retry.className = 'btn-edit-sec';
            retry.textContent = 'Réessayer';
            retry.addEventListener('click', async () => {
                retry.disabled = true;
                try { await loadAllData(id); } finally { retry.disabled = false; }
            });
            (document.getElementById('pc-tags') || document.getElementById('al-info'))?.append(retry);
        }
    }

    try {
        const [projs, exps, candCountRes] = await Promise.all([
            api(`/api/etudiants/${id}/projets`),
            api(`/api/etudiants/${id}/experiences`),
            api(`/api/etudiants/${id}/candidatures/count`)
        ]);
        S.projets = projs;
        S.experiences = exps;
        S.candidaturesCount = candCountRes && typeof candCountRes.count === 'number' ? candCountRes.count : 0;
        // Les compétences sont déduites automatiquement depuis projets + expériences
        computeCompetencesFromContext();
        document.getElementById('dashboard-load-error')?.remove();
    } catch (_) {
        if (!document.getElementById('dashboard-load-error')) {
            const notice = document.createElement('div');
            notice.id = 'dashboard-load-error'; notice.setAttribute('role','alert');
            notice.className = 'account-card';
            notice.textContent = 'Certaines données ne sont pas disponibles. Les compteurs peuvent être incomplets. ';
            const retry = document.createElement('button'); retry.type='button'; retry.className='btn-edit-sec'; retry.textContent='Réessayer';
            retry.onclick=async()=>{retry.disabled=true;try{await loadAllData(id);}finally{retry.disabled=false;}};
            notice.append(retry); document.querySelector('main')?.prepend(notice);
        }
    }

    renderDashboardSummary();
    renderDrawer();

}

/* ─── INITIALISATION AU CHARGEMENT DE LA PAGE ─────────────── */
document.addEventListener('DOMContentLoaded', async () => {
    const user = MatchingCVSession.require('ETUDIANT');
    if (!user) return;
    // 1. Navbar mobile burger & déconnexion
    const nb = document.getElementById('navbar'), bg = document.getElementById('nav-burger');
    if (nb) window.addEventListener('scroll', () => nb.classList.toggle('scrolled', window.scrollY > 20), { passive: true });
    if (bg) bg.addEventListener('click', () => {
        const o = nb.classList.toggle('menu-open');
        bg.classList.toggle('open', o);
        bg.setAttribute('aria-expanded', String(o));
    });

    const doLogout = () => {
        MatchingCVSession.logout();
    };
    document.getElementById('nav-logout')?.addEventListener('click', doLogout);
    document.getElementById('logout-hero')?.addEventListener('click', doLogout);

    // 2. Déterminer l'utilisateur connecté
    const studentId = user.id;
    S.id = studentId;

    // 3. Charger les données
    await loadAllData(studentId);

    // 4. Drawer boutons d'ouverture / fermeture
    document.getElementById('btn-dr')?.addEventListener('click', openDrawer);
    document.getElementById('btn-summary-edit')?.addEventListener('click', openDrawer);
    document.getElementById('topbar-user-pill')?.addEventListener('click', e => {
        e.preventDefault();
        openDrawer();
    });
    document.getElementById('nav-link-profil')?.addEventListener('click', e => {
        e.preventDefault();
        openDrawer();
    });
    document.getElementById('nav-user-name')?.addEventListener('click', () => {
        openDrawer();
    });
    document.getElementById('sidebar-user-card')?.addEventListener('click', (e) => {
        if (!e.target.closest('#sidebar-logout')) openDrawer();
    });
    document.getElementById('pc-av')?.addEventListener('click', () => {
        openDrawer();
    });
    document.getElementById('dr-close')?.addEventListener('click', closeDrawer);
    document.getElementById('drover')?.addEventListener('click', e => {
        if (e.target === document.getElementById('drover')) closeDrawer();
    });
    document.addEventListener('keydown', e => {
        if (e.key === 'Escape') closeDrawer();
    });

    // 4a. Ouvrir le volet si demandé dans l'URL (?open=profil ou ?open=drawer ou #profil)
    const urlParams = new URLSearchParams(window.location.search);
    if (urlParams.get('open') === 'profil' || urlParams.get('open') === 'drawer' || window.location.hash === '#profil' || window.location.hash === '#dash-summary') {
        openDrawer();
    }

    // 4b. Mise à jour des informations personnelles & formation
    document.getElementById('dr-save-info')?.addEventListener('click', async () => {
        if (!S.id) return;
        const prenom = document.getElementById('dr-prenom')?.value.trim();
        const nom = document.getElementById('dr-nom')?.value.trim();
        const filiere = document.getElementById('dr-filiere')?.value.trim() || null;
        const etablissement = document.getElementById('dr-etablissement')?.value.trim() || null;

        if (!prenom || !nom) {
            alert$('al-info', 'Prénom et nom sont obligatoires.');
            return;
        }

        try {
            const updated = await api(`/api/etudiants/${S.id}`, {
                method: 'PUT',
                body: JSON.stringify({ prenom, nom, filiere, etablissement })
            });
            S.etudiant = updated;
            await loadAllData(S.id);
            alert$('al-info', 'Informations mises à jour avec succès !', 'ok');
        } catch (e) {
            alert$('al-info', e.message);
        }
    });

    // 5. (supprimé) — la déclaration manuelle de compétences est remplacée par la liaison via projets/expériences

    // 6. Formulaire d'ajout de projet dans le drawer
    const btnAp = document.getElementById('btn-ap');
    const fp = document.getElementById('fp');
    btnAp?.addEventListener('click', () => {
        fp.classList.toggle('show');
        btnAp.style.display = fp.classList.contains('show') ? 'none' : 'flex';
    });
    document.getElementById('fp-ca')?.addEventListener('click', () => {
        fp.classList.remove('show');
        if (btnAp) btnAp.style.display = 'flex';
        S.fpChips.length = 0;
        renderFpChips();
        document.getElementById('fp-t').value = '';
        document.getElementById('fp-d').value = '';
    });

    setupAutocomplete('fp-ci', 'fp-cd', () => new Set(S.fpChips.map(c => c.competenceId).filter(Boolean)), item => {
        if (item.dataset.id) {
            S.fpChips.push({ competenceId: parseInt(item.dataset.id, 10), nom: item.dataset.nom });
        } else if (item.dataset.propose) {
            S.fpChips.push({ nouvelleCompetence: item.dataset.propose, nom: item.dataset.propose });
        }
        renderFpChips();
    });

    document.getElementById('fp-sv')?.addEventListener('click', async () => {
        if (!S.id) return;
        const titre = document.getElementById('fp-t').value.trim();
        if (!titre) {
            alert$('al-p', 'Le titre du projet est obligatoire.');
            return;
        }
        const desc = document.getElementById('fp-d').value.trim();
        try {
            const created = await api(`/api/etudiants/${S.id}/projets`, {
                method: 'POST',
                body: JSON.stringify({ titre, description: desc, competences: S.fpChips })
            });
            S.projets.push(created);
            // Recalculer compétences depuis projets + expériences
            computeCompetencesFromContext();
            fp.classList.remove('show');
            if (btnAp) btnAp.style.display = 'flex';
            S.fpChips.length = 0;
            renderFpChips();
            document.getElementById('fp-t').value = '';
            document.getElementById('fp-d').value = '';
            renderDrawer();
            renderDashboardSummary();
            alert$('al-p', 'Projet ajouté avec succès !', 'ok');
        } catch (e) {
            alert$('al-p', e.message);
        }
    });

    // 7. Formulaire d'ajout d'expérience dans le drawer
    const btnAe = document.getElementById('btn-ae');
    const fe = document.getElementById('fe');
    btnAe?.addEventListener('click', () => {
        fe.classList.toggle('show');
        btnAe.style.display = fe.classList.contains('show') ? 'none' : 'flex';
    });
    const feDb = document.getElementById('fe-db');
    const feFi = document.getElementById('fe-fi');
    const feDateErr = document.getElementById('fe-date-err');

    function resetFeDates() {
        if (feDb) { feDb.value = ''; feDb.removeAttribute('max'); feDb.style.borderColor = ''; }
        if (feFi) { feFi.value = ''; feFi.removeAttribute('min'); feFi.style.borderColor = ''; }
        if (feDateErr) { feDateErr.textContent = ''; feDateErr.style.display = 'none'; }
    }

    function validateFeDates() {
        if (!feDb || !feFi) return true;
        const deb = feDb.value;
        const fin = feFi.value;

        if (deb) feFi.min = deb;
        else feFi.removeAttribute('min');

        if (fin) feDb.max = fin;
        else feDb.removeAttribute('max');

        if (deb && fin && fin < deb) {
            if (feDateErr) {
                feDateErr.textContent = 'La date de fin ne peut pas être antérieure à la date de début.';
                feDateErr.style.display = 'block';
            }
            feFi.style.borderColor = '#ef4444';
            feDb.style.borderColor = '#ef4444';
            return false;
        } else {
            if (feDateErr) {
                feDateErr.textContent = '';
                feDateErr.style.display = 'none';
            }
            feFi.style.borderColor = '';
            feDb.style.borderColor = '';
            return true;
        }
    }

    feDb?.addEventListener('change', validateFeDates);
    feDb?.addEventListener('input', validateFeDates);
    feFi?.addEventListener('change', validateFeDates);
    feFi?.addEventListener('input', validateFeDates);

    document.getElementById('fe-ca')?.addEventListener('click', () => {
        fe.classList.remove('show');
        if (btnAe) btnAe.style.display = 'flex';
        S.feChips.length = 0;
        renderFeChips();
        document.getElementById('fe-po').value = '';
        document.getElementById('fe-en').value = '';
        resetFeDates();
    });

    setupAutocomplete('fe-ci', 'fe-cd', () => new Set(S.feChips.map(c => c.competenceId).filter(Boolean)), item => {
        if (item.dataset.id) {
            S.feChips.push({ competenceId: parseInt(item.dataset.id, 10), nom: item.dataset.nom });
        } else if (item.dataset.propose) {
            S.feChips.push({ nouvelleCompetence: item.dataset.propose, nom: item.dataset.propose });
        }
        renderFeChips();
    });

    document.getElementById('fe-sv')?.addEventListener('click', async () => {
        if (!S.id) return;
        const poste = document.getElementById('fe-po').value.trim();
        const entr = document.getElementById('fe-en').value.trim();
        const deb = document.getElementById('fe-db').value;
        const fin = document.getElementById('fe-fi').value || null;

        if (!poste) { alert$('al-e', 'Le poste est obligatoire.'); return; }
        if (!entr) { alert$('al-e', 'L\'entreprise est obligatoire.'); return; }
        if (!deb) { alert$('al-e', 'La date de début est obligatoire.'); return; }
        if (fin && fin < deb) {
            alert$('al-e', 'La date de fin ne peut pas être antérieure à la date de début.');
            if (feDateErr) {
                feDateErr.textContent = 'La date de fin ne peut pas être antérieure à la date de début.';
                feDateErr.style.display = 'block';
            }
            if (feFi) feFi.focus();
            return;
        }

        try {
            const created = await api(`/api/etudiants/${S.id}/experiences`, {
                method: 'POST',
                body: JSON.stringify({ poste, entreprise: entr, dateDebut: deb, dateFin: fin, competences: S.feChips })
            });
            S.experiences.push(created);
            computeCompetencesFromContext();
            fe.classList.remove('show');
            if (btnAe) btnAe.style.display = 'flex';
            S.feChips.length = 0;
            renderFeChips();
            document.getElementById('fe-po').value = '';
            document.getElementById('fe-en').value = '';
            resetFeDates();
            renderDrawer();
            renderDashboardSummary();
            alert$('al-e', 'Expérience ajoutée avec succès !', 'ok');
        } catch (e) {
            alert$('al-e', e.message);
        }
    });
});
