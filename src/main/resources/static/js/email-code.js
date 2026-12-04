'use strict';

/*
 * Vérification de l'adresse email par code à 6 chiffres (inscription et « Mon compte »).
 *   MatchingCVCode.envoyer()                       → envoie un code, renvoie { ok, message }
 *   MatchingCVCode.afficher(conteneur, options)   → formulaire de saisie du code
 *     options : { message, onVerifie, plusTard: { texte, action } }
 */
window.MatchingCVCode = (() => {
    async function appel(url, corps) {
        const r = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: corps === undefined ? undefined : JSON.stringify(corps)
        });
        const data = await r.json().catch(() => ({}));
        return { ok: r.ok, status: r.status, message: data.message || (r.ok ? '' : 'Opération impossible pour le moment. Réessayez.') };
    }

    const envoyer = () => appel('/api/account/verify-email');

    function element(tag, attrs = {}, ...enfants) {
        const e = document.createElement(tag);
        for (const [k, v] of Object.entries(attrs)) {
            if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v; else e.setAttribute(k, v);
        }
        e.append(...enfants);
        return e;
    }

    function afficher(conteneur, options = {}) {
        const statut = element('p', { class: 'code-status', role: 'status', 'aria-live': 'polite', text: options.message || '' });
        const champ = element('input', {
            class: 'code-input', type: 'text', inputmode: 'numeric', autocomplete: 'one-time-code',
            maxlength: '6', pattern: '[0-9]{6}', placeholder: '000000', 'aria-label': 'Code à 6 chiffres', required: ''
        });
        const valider = element('button', { type: 'submit', class: 'code-submit', text: 'Valider' });
        const renvoyer = element('button', { type: 'button', class: 'code-link', text: 'Renvoyer le code' });
        const actions = element('div', { class: 'code-actions' }, renvoyer);
        if (options.plusTard) {
            const plusTard = element('button', { type: 'button', class: 'code-link', text: options.plusTard.texte });
            plusTard.addEventListener('click', options.plusTard.action);
            actions.append(plusTard);
        }
        const form = element('form', { class: 'code-form', novalidate: '' },
            element('div', { class: 'code-row' }, champ, valider), statut, actions);

        const dire = (message, type) => {
            statut.textContent = message;
            statut.classList.toggle('is-error', type === 'error');
            statut.classList.toggle('is-ok', type === 'ok');
        };

        champ.addEventListener('input', () => {
            champ.value = champ.value.replace(/\D/g, '').slice(0, 6);
            if (champ.value.length === 6) form.requestSubmit();
        });
        form.addEventListener('submit', async e => {
            e.preventDefault();
            if (!/^\d{6}$/.test(champ.value)) return dire('Saisissez les 6 chiffres reçus par email.', 'error');
            valider.disabled = true;
            const r = await appel('/api/account/verify-email/code', { code: champ.value });
            valider.disabled = false;
            if (!r.ok) {
                champ.select();
                return dire(r.message, 'error');
            }
            dire(r.message || 'Adresse email vérifiée.', 'ok');
            champ.disabled = true;
            valider.disabled = true;
            renvoyer.disabled = true;
            if (options.onVerifie) options.onVerifie();
        });
        renvoyer.addEventListener('click', async () => {
            renvoyer.disabled = true;
            const r = await envoyer();
            dire(r.message, r.ok ? 'ok' : 'error');
            setTimeout(() => { renvoyer.disabled = false; }, r.ok ? 60_000 : 0);
            champ.value = '';
            champ.focus();
        });

        conteneur.replaceChildren(form);
        champ.focus();
        return form;
    }

    return { envoyer, afficher };
})();
