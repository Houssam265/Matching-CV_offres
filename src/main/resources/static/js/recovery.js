'use strict';

/*
 * Page « Retrouvez votre accès » — mot de passe oublié par code à 6 chiffres :
 *  1. l'adresse email → un code est envoyé ;
 *  2. le code reçu + le nouveau mot de passe.
 * Les anciens liens reçus par email (#token=…&action=RESET|VERIFY) restent acceptés.
 */
(() => {
    const form = document.getElementById('recovery-form');
    const status = document.getElementById('recovery-status');
    const submit = document.getElementById('recovery-submit');
    const extra = document.getElementById('recovery-extra');
    const title = document.querySelector('.login-card h1');
    const intro = document.querySelector('.login-sub');
    const { email, code, motDePasse: password, confirmation } = form.elements;
    const label = id => document.getElementById(id);

    const params = new URLSearchParams(location.hash.slice(1));
    const token = params.get('token');
    const verifying = params.get('action') === 'VERIFY';
    let etape = token ? 'lien' : 'email';

    function say(message, kind) {
        status.textContent = message;
        status.classList.toggle('is-ok', kind === 'ok');
        status.classList.toggle('is-error', kind === 'error');
    }

    async function post(path, body) {
        const r = await fetch('/api/auth/' + path, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
        });
        const data = await r.json().catch(() => ({}));
        return { ok: r.ok, message: data.message || (r.ok ? 'Opération réussie.' : 'Opération impossible. Réessayez.') };
    }

    function afficherMotDePasse(visible) {
        for (const [id, input] of [['password-label', password], ['confirmation-label', confirmation]]) {
            label(id).hidden = !visible;
            input.required = visible;
        }
    }

    function etapeEmail() {
        etape = 'email';
        title.textContent = 'Retrouvez votre accès';
        intro.textContent = 'Saisissez votre adresse email : nous vous enverrons un code à 6 chiffres pour choisir un nouveau mot de passe.';
        label('email-label').hidden = false;
        email.disabled = false;
        email.required = true;
        label('code-label').hidden = true;
        code.required = false;
        afficherMotDePasse(false);
        extra.hidden = true;
        submit.textContent = 'Recevoir un code';
        email.focus();
    }

    function etapeCode() {
        etape = 'code';
        title.textContent = 'Saisissez le code reçu';
        intro.textContent = `Code envoyé à ${email.value.trim()}, valable 15 minutes. Choisissez ensuite votre nouveau mot de passe (10 caractères minimum).`;
        label('email-label').hidden = true;
        email.required = false;
        label('code-label').hidden = false;
        code.required = true;
        code.value = '';
        afficherMotDePasse(true);
        extra.hidden = false;
        submit.textContent = 'Changer le mot de passe';
        code.focus();
    }

    // Ancien lien reçu par email
    if (token) {
        history.replaceState(null, '', location.pathname);
        label('email-label').hidden = true;
        email.required = false;
        email.disabled = true;
        if (verifying) {
            title.textContent = 'Vérifiez votre adresse';
            intro.textContent = 'Confirmez votre adresse email pour recevoir les alertes importantes.';
            submit.textContent = 'Vérifier mon adresse';
        } else {
            title.textContent = 'Choisissez un nouveau mot de passe';
            intro.textContent = 'Utilisez au moins 10 caractères. Vos autres sessions seront déconnectées.';
            afficherMotDePasse(true);
            submit.textContent = 'Enregistrer le mot de passe';
        }
    }

    code.addEventListener('input', () => { code.value = code.value.replace(/\D/g, '').slice(0, 6); });

    document.getElementById('recovery-change').addEventListener('click', () => { say(''); etapeEmail(); });
    document.getElementById('recovery-resend').addEventListener('click', async e => {
        const bouton = e.currentTarget;
        bouton.disabled = true;
        const r = await post('password-reset/request', { email: email.value.trim() });
        say(r.ok ? 'Un nouveau code a été envoyé s’il existe un compte pour cette adresse.' : r.message, r.ok ? 'ok' : 'error');
        setTimeout(() => { bouton.disabled = false; }, r.ok ? 60_000 : 0);
        code.focus();
    });

    form.addEventListener('submit', async event => {
        event.preventDefault();
        if (etape === 'email' && !email.value.trim()) return say('Saisissez votre adresse email.', 'error');
        if (etape === 'code' && !/^\d{6}$/.test(code.value)) return say('Saisissez les 6 chiffres reçus par email.', 'error');
        if (etape === 'code' || (etape === 'lien' && !verifying)) {
            if (password.value.length < 10) return say('Le mot de passe doit contenir au moins 10 caractères.', 'error');
            if (password.value !== confirmation.value) return say('Les deux mots de passe ne correspondent pas.', 'error');
        }

        submit.disabled = true;
        try {
            let r;
            if (etape === 'email') {
                r = await post('password-reset/request', { email: email.value.trim() });
                if (r.ok) { say(r.message, 'ok'); etapeCode(); return; }
            } else if (etape === 'code') {
                r = await post('password-reset/confirm-code', { email: email.value.trim(), code: code.value, motDePasse: password.value });
                if (r.ok) {
                    form.hidden = true;
                    extra.hidden = true;
                    title.textContent = 'Mot de passe modifié';
                    intro.textContent = 'Vous pouvez maintenant vous connecter avec votre nouveau mot de passe.';
                }
            } else {
                r = await post(verifying ? 'verify-email' : 'password-reset/confirm', verifying ? { token } : { token, motDePasse: password.value });
                if (r.ok) form.hidden = true;
            }
            say(r.message, r.ok ? 'ok' : 'error');
        } catch (_) {
            say('Service indisponible. Réessayez dans un instant.', 'error');
        } finally {
            submit.disabled = false;
        }
    });
})();
