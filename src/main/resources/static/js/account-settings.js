'use strict';

/*
 * Paramètres du compte (tous les rôles), rendus dans #account-settings :
 * notifications, email, mot de passe, appareils connectés, export des données et suppression du compte.
 * Un compte créé avec Google ou GitHub peut choisir son premier mot de passe sans en connaître un ancien.
 */
document.addEventListener('DOMContentLoaded', () => {
    const root = document.getElementById('account-settings');
    const user = window.MatchingCVSession?.read();
    if (!root || !user) return;

    const el = (tag, attrs = {}, ...children) => {
        const e = document.createElement(tag);
        for (const [k, v] of Object.entries(attrs)) {
            if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v; else e.setAttribute(k, v);
        }
        e.append(...children);
        return e;
    };
    const status = () => el('p', { class: 'set-status', role: 'status', 'aria-live': 'polite' });
    const say = (node, msg, kind = '') => { node.textContent = msg; node.className = 'set-status' + (kind ? ' ' + kind : ''); };
    async function api(url, options = {}) {
        const r = await fetch(url, { ...options, headers: { 'Content-Type': 'application/json', ...(options.headers || {}) } });
        const body = await r.json().catch(() => null);
        if (!r.ok) throw new Error(body?.message || 'Opération impossible pour le moment. Réessayez.');
        return body;
    }

    let account = null;

    // ------------------------------------------------------------ Notifications
    const notifToggle = el('input', { type: 'checkbox', id: 'set-notif' });
    const notifStatus = status();
    const notifRow = el('div', { class: 'set-row' },
        el('div', {}, el('h3', { text: 'Notifications' }),
            el('p', { text: user.role === 'ADMIN' ? 'Recevoir les alertes d’administration : compétences à modérer et activité de la plateforme.' : user.role === 'RECRUTEUR' ? 'Recevoir les alertes : nouvelles candidatures et messages des candidats.' : 'Recevoir les alertes : offres qui vous correspondent, réponses des recruteurs et messages.' }), notifStatus),
        el('label', { class: 'switch', for: 'set-notif' }, notifToggle, el('span', { text: 'Activées' })));
    notifToggle.addEventListener('change', async () => {
        if (!account) return;
        notifToggle.disabled = true;
        const p = account.profile || {};
        try {
            account = await api('/api/account', { method: 'PUT', body: JSON.stringify({
                prenom: account.prenom, nom: account.nom, headline: p.headline || '', biography: p.biography || '',
                availability: p.availability || '', professionalUrl: p.professionalUrl || '', portfolioUrl: p.portfolioUrl || '',
                notificationsEnabled: notifToggle.checked }) });
            say(notifStatus, notifToggle.checked ? 'Notifications activées.' : 'Notifications désactivées.', 'ok');
        } catch (e) {
            notifToggle.checked = !notifToggle.checked;
            say(notifStatus, e.message, 'err');
        } finally { notifToggle.disabled = false; }
    });

    // ------------------------------------------------------------ Notifications par email
    let mailRow = null;
    if (user.role !== 'ADMIN') {
        const choix = user.role === 'RECRUTEUR'
            ? [['candidatures', 'Nouvelles candidatures et retraits sur mes offres'], ['messages', 'Nouveaux messages des candidats']]
            : [['decisions', 'Décisions des recruteurs (acceptée, non retenue, offre clôturée)'], ['messages', 'Nouveaux messages des recruteurs']];
        const mailStatus = status();
        const note = el('p', { class: 'set-note', hidden: '' });
        const boxes = choix.map(([key, label]) => {
            const input = el('input', { type: 'checkbox', 'data-mail': key });
            input.addEventListener('change', async () => {
                input.disabled = true;
                try {
                    await api('/api/account/email-preferences', { method: 'PUT', body: JSON.stringify({ [key]: input.checked }) });
                    say(mailStatus, 'Préférences enregistrées.', 'ok');
                } catch (e) { input.checked = !input.checked; say(mailStatus, e.message, 'err'); }
                finally { input.disabled = false; }
            });
            return el('label', { class: 'set-check' }, input, el('span', { text: label }));
        });
        mailRow = el('div', { class: 'set-row set-row-stack' },
            el('div', {}, el('h3', { text: 'Emails' }),
                el('p', { text: 'Recevez aussi par email les alertes importantes. Les autres notifications restent dans l’application.' }),
                el('div', { class: 'set-checks' }, ...boxes), note, mailStatus));
        api('/api/account/email-preferences').then(p => {
            boxes.forEach(b => { const i = b.querySelector('input'); i.checked = !!p[i.dataset.mail]; });
            if (!p.serviceDisponible) { note.hidden = false; note.textContent = 'L’envoi d’emails n’est pas encore configuré sur ce serveur : vos choix seront appliqués dès qu’il le sera.'; }
        }).catch(e => say(mailStatus, e.message, 'err'));
    }

    // ------------------------------------------------------------ Email
    const emailText = el('p', { text: '…' });
    const emailStatus = status();
    const verifyBtn = el('button', { type: 'button', class: 'btn-plain', text: 'Vérifier mon email', hidden: '' });
    const codeZone = el('div', { class: 'code-step' });
    verifyBtn.addEventListener('click', async () => {
        verifyBtn.disabled = true;
        try {
            const r = await window.MatchingCVCode.envoyer();
            if (!r.ok) { say(emailStatus, r.message, 'err'); return; }
            say(emailStatus, '');
            verifyBtn.hidden = true;
            window.MatchingCVCode.afficher(codeZone, {
                message: r.message,
                onVerifie: () => {
                    emailText.textContent = (account?.email || '') + ' · vérifiée';
                    setTimeout(() => codeZone.replaceChildren(), 1500);
                }
            });
        } finally { verifyBtn.disabled = false; }
    });
    const emailRow = el('div', { class: 'set-row' },
        el('div', {}, el('h3', { text: 'Adresse email' }), emailText, codeZone, emailStatus), verifyBtn);

    // ------------------------------------------------------------ Mot de passe
    const pwdStatus = status();
    const pwdHelp = el('p', { text: 'Après modification, vous devrez vous reconnecter sur tous vos appareils.' });
    const pwdCurrentLabel = el('label', {}, 'Mot de passe actuel', el('input', { type: 'password', name: 'current', autocomplete: 'current-password', required: '' }));
    const pwdSubmit = el('button', { type: 'submit', class: 'set-btn-primary', text: 'Changer le mot de passe' });
    const pwdForm = el('form', { hidden: '', novalidate: '' },
        pwdCurrentLabel,
        el('label', {}, 'Nouveau mot de passe (10 caractères minimum)', el('input', { type: 'password', name: 'next', autocomplete: 'new-password', minlength: '10', required: '' })),
        el('label', {}, 'Confirmer le nouveau mot de passe', el('input', { type: 'password', name: 'confirm', autocomplete: 'new-password', required: '' })),
        el('div', { class: 'set-actions' },
            pwdSubmit,
            el('button', { type: 'button', class: 'btn-plain', 'data-cancel': '', text: 'Annuler' })));
    const pwdOpen = el('button', { type: 'button', class: 'btn-plain', text: 'Modifier' });
    let motDePasseDefini = true;
    function adapterMotDePasse(defini) {
        motDePasseDefini = defini;
        pwdCurrentLabel.hidden = !defini;
        pwdForm.current.required = defini;
        pwdHelp.textContent = defini
            ? 'Après modification, vous devrez vous reconnecter sur tous vos appareils.'
            : 'Votre compte a été créé avec Google ou GitHub. Choisissez un mot de passe pour vous connecter aussi avec votre adresse email.';
        pwdOpen.textContent = defini ? 'Modifier' : 'Définir un mot de passe';
        pwdSubmit.textContent = defini ? 'Changer le mot de passe' : 'Enregistrer le mot de passe';
    }
    pwdOpen.addEventListener('click', () => { pwdForm.hidden = false; pwdOpen.hidden = true; (motDePasseDefini ? pwdForm.current : pwdForm.next).focus(); });
    pwdForm.querySelector('[data-cancel]').addEventListener('click', () => { pwdForm.reset(); pwdForm.hidden = true; pwdOpen.hidden = false; say(pwdStatus, ''); });
    pwdForm.addEventListener('submit', async e => {
        e.preventDefault();
        const f = pwdForm;
        if (motDePasseDefini && !f.current.value) return say(pwdStatus, 'Saisissez votre mot de passe actuel.', 'err');
        if (f.next.value.length < 10) return say(pwdStatus, 'Le nouveau mot de passe doit contenir au moins 10 caractères.', 'err');
        if (f.next.value !== f.confirm.value) return say(pwdStatus, 'Les deux nouveaux mots de passe ne correspondent pas.', 'err');
        f.querySelectorAll('button').forEach(b => { b.disabled = true; });
        try {
            const r = await api('/api/account/password', { method: 'POST', body: JSON.stringify({ currentPassword: motDePasseDefini ? f.current.value : null, newPassword: f.next.value }) });
            if (r.reconnexion === false) {
                // Premier mot de passe : la session de cet appareil est conservée.
                say(pwdStatus, r.message || 'Mot de passe enregistré.', 'ok');
                f.reset();
                f.hidden = true;
                pwdOpen.hidden = false;
                f.querySelectorAll('button').forEach(b => { b.disabled = false; });
                adapterMotDePasse(true);
                if (deleteAdapt) deleteAdapt(true);
                return;
            }
            say(pwdStatus, (r.message || 'Mot de passe modifié.') + ' Redirection vers la connexion…', 'ok');
            localStorage.removeItem('matchingcv_user');
            setTimeout(() => location.replace('/login.html'), 1800);
        } catch (err) {
            say(pwdStatus, err.message, 'err');
            f.querySelectorAll('button').forEach(b => { b.disabled = false; });
        }
    });
    const pwdRow = el('div', { class: 'set-row' },
        el('div', {}, el('h3', { text: 'Mot de passe' }), pwdHelp, pwdForm, pwdStatus),
        pwdOpen);

    // ------------------------------------------------------------ Appareils connectés
    const sessStatus = status();
    const sessBtn = el('button', { type: 'button', class: 'btn-plain', text: 'Déconnecter les autres appareils' });
    sessBtn.addEventListener('click', async () => {
        sessBtn.disabled = true;
        try {
            const r = await api('/api/account/sessions/revoke', { method: 'POST' });
            say(sessStatus, r.message || 'Vos autres appareils ont été déconnectés.', 'ok');
        } catch (e) {
            say(sessStatus, e.message, 'err');
        } finally {
            sessBtn.disabled = false;
        }
    });
    const sessRow = el('div', { class: 'set-row' },
        el('div', {}, el('h3', { text: 'Appareils connectés' }),
            el('p', { text: 'Ordinateur partagé, téléphone perdu ? Fermez toutes les autres sessions ouvertes sur votre compte. Cet appareil reste connecté.' }),
            sessStatus),
        sessBtn);

    // ------------------------------------------------------------ Export des données (RGPD)
    const dataRow = el('div', { class: 'set-row' },
        el('div', {}, el('h3', { text: 'Mes données' }),
            el('p', { text: 'Téléchargez une copie des informations de votre compte : profil, candidatures, messages envoyés et notifications (fichier JSON).' })),
        el('a', { class: 'btn-plain', href: '/api/account/export', download: '', text: 'Télécharger mes données' }));

    // ------------------------------------------------------------ Suppression (pas pour l'admin)
    let deleteRow = null;
    let deleteAdapt = null;
    if (user.role !== 'ADMIN') {
        const delStatus = status();
        const consequence = user.role === 'RECRUTEUR'
            ? 'Vos offres actives seront clôturées et les candidats prévenus. Vos coordonnées sont anonymisées.'
            : 'Vos candidatures en cours seront retirées. Vos coordonnées, votre photo et votre CV sont effacés.';
        const delPwdLabel = el('label', {}, 'Mot de passe', el('input', { type: 'password', name: 'pwd', autocomplete: 'current-password', required: '' }));
        const delForm = el('form', { hidden: '', novalidate: '' },
            el('p', { text: consequence + ' Cette action est définitive.' }),
            delPwdLabel,
            el('label', {}, 'Tapez SUPPRIMER pour confirmer', el('input', { type: 'text', name: 'confirm', autocomplete: 'off', required: '' })),
            el('div', { class: 'set-actions' },
                el('button', { type: 'submit', class: 'btn-danger-outline', text: 'Supprimer définitivement' }),
                el('button', { type: 'button', class: 'btn-plain', 'data-cancel': '', text: 'Annuler' })));
        const delOpen = el('button', { type: 'button', class: 'btn-danger-outline', text: 'Supprimer mon compte' });
        deleteAdapt = defini => { delPwdLabel.hidden = !defini; delForm.pwd.required = defini; };
        delOpen.addEventListener('click', () => { delForm.hidden = false; delOpen.hidden = true; (delPwdLabel.hidden ? delForm.confirm : delForm.pwd).focus(); });
        delForm.querySelector('[data-cancel]').addEventListener('click', () => { delForm.reset(); delForm.hidden = true; delOpen.hidden = false; say(delStatus, ''); });
        delForm.addEventListener('submit', async e => {
            e.preventDefault();
            if (!delPwdLabel.hidden && !delForm.pwd.value) return say(delStatus, 'Saisissez votre mot de passe.', 'err');
            if (delForm.confirm.value.trim() !== 'SUPPRIMER') return say(delStatus, 'Tapez exactement SUPPRIMER pour confirmer.', 'err');
            delForm.querySelectorAll('button').forEach(b => { b.disabled = true; });
            try {
                const r = await api('/api/account', { method: 'DELETE', body: JSON.stringify({ motDePasse: delPwdLabel.hidden ? null : delForm.pwd.value, confirmation: 'SUPPRIMER' }) });
                say(delStatus, r.message || 'Compte supprimé.', 'ok');
                localStorage.removeItem('matchingcv_user');
                setTimeout(() => location.replace('/index.html'), 1800);
            } catch (err) {
                say(delStatus, err.message, 'err');
                delForm.querySelectorAll('button').forEach(b => { b.disabled = false; });
            }
        });
        deleteRow = el('div', { class: 'set-row' },
            el('div', {}, el('h3', { text: 'Supprimer mon compte' }), el('p', { text: 'Fermez définitivement votre compte MatchingCV.' }), delForm, delStatus),
            delOpen);
    }

    root.classList.add('account-settings');
    root.append(notifRow, ...(mailRow ? [mailRow] : []), emailRow, pwdRow, sessRow, dataRow, ...(deleteRow ? [deleteRow] : []));

    api('/api/account').then(a => {
        account = a;
        notifToggle.checked = a.profile?.notificationsEnabled !== false;
        emailText.textContent = a.email + (a.emailVerified ? ' · vérifiée' : ' · non vérifiée');
        verifyBtn.hidden = !!a.emailVerified;
        adapterMotDePasse(a.motDePasseDefini !== false);
        if (deleteAdapt) deleteAdapt(a.motDePasseDefini !== false);
    }).catch(e => say(notifStatus, e.message, 'err'));
});
