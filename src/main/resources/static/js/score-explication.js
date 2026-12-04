'use strict';

/*
 * Explication simple d'un score de matching (détail renvoyé par /api/etudiants/{id}/offres/{offreId}/score) :
 * une phrase de synthèse, les compétences reconnues (avec leur preuve) et celles qui manquent.
 */
window.MatchingCVScore = (() => {
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const PREUVES = {
        EXPERIENCE: 'Expérience',
        CERTIFICATION: 'Certification',
        PROJET: 'Projet',
        DECLARATIF: 'Déclarée seulement'
    };

    function preuve(c) {
        if (c.provenance === 'CERTIFICATION' || c.provenance === 'EXPERIENCE') return c.provenanceLabel || PREUVES[c.provenance];
        return PREUVES[c.provenance] || c.provenanceLabel || '';
    }

    function synthese(d) {
        const comps = d.competences || [];
        const requises = comps.filter(c => c.typeExigence === 'REQUISE');
        const reqOk = requises.filter(c => c.possedee).length;
        const declarees = comps.filter(c => c.possedee && c.provenance === 'DECLARATIF').length;
        const parts = [];
        if (requises.length) parts.push(reqOk === requises.length
            ? `Vous avez toutes les compétences requises (${reqOk}).`
            : `Compétences requises : ${reqOk} sur ${requises.length}.`);
        if (declarees) parts.push(`${declarees} compétence${declarees > 1 ? 's sont simplement déclarées' : ' est simplement déclarée'} : liez-${declarees > 1 ? 'les' : 'la'} à un projet, une expérience ou une certification pour qu’${declarees > 1 ? 'elles comptent' : 'elle compte'} davantage.`);
        const enAttente = comps.filter(c => c.provenance === 'EN_ATTENTE').length;
        if (enAttente) parts.push(`${enAttente} compétence${enAttente > 1 ? 's' : ''} de votre profil ${enAttente > 1 ? 'attendent' : 'attend'} la validation du catalogue et ne ${enAttente > 1 ? 'comptent' : 'compte'} pas encore.`);
        return parts.join(' ');
    }

    function html(d) {
        if (!d || !d.scoreDisponible) {
            return `<p class="sx-note">${esc(d?.message || 'Le score n’est pas disponible pour cette offre.')}</p>`;
        }
        const comps = d.competences || [];
        const ok = comps.filter(c => c.possedee);
        const manquantes = comps.filter(c => !c.possedee && c.typeExigence === 'REQUISE');
        const atouts = comps.filter(c => !c.possedee && c.typeExigence !== 'REQUISE');
        const chip = (c, cls, extra) => `<li class="sx-chip ${cls}"><span>${esc(c.nom)}</span>${extra ? `<small>${esc(extra)}</small>` : ''}</li>`;
        return `<div class="sx">
            <p class="sx-summary"><strong>${Math.round(d.score)} % aujourd’hui.</strong> ${esc(synthese(d))}</p>
            ${ok.length ? `<p class="sx-label">Reconnues dans votre profil</p><ul class="sx-chips">${ok.map(c => chip(c, 'is-ok', preuve(c))).join('')}</ul>` : ''}
            ${manquantes.length ? `<p class="sx-label">Requises et manquantes</p><ul class="sx-chips">${manquantes.map(c => chip(c, 'is-missing', c.provenance === 'EN_ATTENTE' ? 'En attente de validation' : '')).join('')}</ul>` : ''}
            ${atouts.length ? `<p class="sx-label">Atouts à acquérir (non pénalisants)</p><ul class="sx-chips">${atouts.map(c => chip(c, 'is-bonus', '')).join('')}</ul>` : ''}
            <p class="sx-note">Preuves les plus fortes : expérience, puis certification, projet, et enfin compétence simplement déclarée. Les compétences requises pèsent plus que les atouts.</p>
        </div>`;
    }

    return { html, synthese };
})();
