'use strict';

/*
 * Pages de connexion, d'inscription et de récupération :
 *  - boutons « Continuer avec Google / GitHub » activés selon la configuration du serveur (.env) ;
 *  - retour d'une connexion externe (?oauth=ok ou ?oauthError=…) ;
 *  - Cloudflare Turnstile (anti-robot) si une clé est configurée : le jeton est joint aux requêtes protégées.
 */
(function () {
    const PROTEGES = ['/api/auth/connexion', '/api/auth/inscription', '/api/recruteurs', '/api/auth/password-reset/request'];
    const DASHBOARDS = { ETUDIANT: '/dashboard-etudiant.html', RECRUTEUR: '/dashboard-recruteur.html', ADMIN: '/admin-dashboard.html' };
    const params = new URLSearchParams(location.search);
    const page = location.pathname.endsWith('register.html') ? 'inscription' : location.pathname.endsWith('recuperation.html') ? 'recuperation' : 'connexion';
    // Messages des retours Google / GitHub : seul un code circule dans l'adresse, jamais un texte libre.
    const ERREURS_OAUTH = {
        email: 'Le fournisseur n’a pas communiqué d’adresse email vérifiée. Vérifiez votre adresse chez Google ou GitHub, puis réessayez.',
        admin: 'Les comptes administrateur se connectent avec leur mot de passe.',
        inactif: 'Ce compte est suspendu ou désactivé.',
        inconnu: 'Aucun compte n’utilise cette adresse email. Créez votre compte depuis « Créer un compte ».',
        echec: 'La connexion avec le fournisseur a échoué ou a été annulée. Réessayez.'
    };

    /** Chemin interne au site uniquement (refuse « //site », « /\site », « https://… »). */
    function cheminInterne(valeur) {
        if (!valeur || !valeur.startsWith('/')) return null;
        try {
            const url = new URL(valeur, location.origin);
            return url.origin === location.origin ? url.pathname + url.search + url.hash : null;
        } catch (_) {
            return null;
        }
    }

    // ------------------------------------------------------------ Retour d'une connexion Google / GitHub
    if (params.get('oauth') === 'ok') {
        document.documentElement.style.visibility = 'hidden';
        fetch('/api/auth/me').then(r => r.ok ? r.json() : Promise.reject()).then(u => {
            localStorage.setItem('matchingcv_user', JSON.stringify({ id: u.id, prenom: u.prenom, nom: u.nom, email: u.email, role: u.role }));
            location.replace(cheminInterne(params.get('next')) || DASHBOARDS[u.role] || '/index.html');
        }).catch(() => { document.documentElement.style.visibility = ''; history.replaceState(null, '', location.pathname); });
        return;
    }

    function alerte(message) {
        const box = document.getElementById(page === 'inscription' ? 'register-alert' : 'login-alert') || document.getElementById('recovery-status');
        if (!box) return;
        box.textContent = message;
        box.style.display = '';
        box.classList.add('auth-alert-danger');
    }

    // ------------------------------------------------------------ Jeton Turnstile joint aux requêtes protégées
    let jeton = null, widget = null;
    const fetchOriginal = window.fetch.bind(window);
    window.fetch = (input, init = {}) => {
        const url = typeof input === 'string' ? input : input?.url || '';
        const method = (init.method || 'GET').toUpperCase();
        if (method === 'POST' && PROTEGES.some(p => url.split('?')[0].endsWith(p)) && jeton) {
            const headers = new Headers(init.headers || {});
            headers.set('X-Turnstile-Token', jeton);
            init = { ...init, headers };
            // Un jeton ne sert qu'une fois : nouveau défi pour la tentative suivante.
            jeton = null;
            setTimeout(() => { try { window.turnstile?.reset(widget); } catch (_) {} }, 0);
        }
        return fetchOriginal(input, init);
    };

    function chargerTurnstile(siteKey) {
        const form = document.querySelector('#login-form, #register-form, #recovery-form, form.auth-form, main form');
        if (!form) return;
        const slot = document.createElement('div');
        slot.className = 'turnstile-slot';
        const submit = form.querySelector('button[type="submit"], .auth-submit-btn, #recovery-submit');
        (submit || form.lastElementChild).before(slot);
        window.onTurnstileLoad = () => {
            widget = window.turnstile.render(slot, {
                sitekey: siteKey, language: 'fr', theme: 'light',
                callback: t => { jeton = t; },
                'expired-callback': () => { jeton = null; },
                'error-callback': () => { jeton = null; }
            });
        };
        const s = document.createElement('script');
        s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=onTurnstileLoad';
        s.async = true; s.defer = true;
        document.head.append(s);
    }

    // ------------------------------------------------------------ Boutons sociaux
    function roleChoisi() {
        if (page !== 'inscription') return null;
        return document.getElementById('register-role')?.value === 'RECRUTEUR' ? 'RECRUTEUR' : 'ETUDIANT';
    }

    function activerSocial(config) {
        const note = document.getElementById('social-soon');
        const actifs = ['google', 'github'].filter(p => config[p]);
        document.querySelectorAll('.social-btn[data-provider]').forEach(btn => {
            const p = btn.dataset.provider;
            if (!config[p]) { btn.hidden = true; return; }
            btn.disabled = false;
            btn.removeAttribute('aria-describedby');
            btn.addEventListener('click', () => {
                const q = new URLSearchParams({ mode: page === 'inscription' ? 'inscription' : 'connexion' });
                const role = roleChoisi();
                if (role) q.set('role', role);
                btn.disabled = true;
                location.href = `/oauth2/authorization/${p}?${q}`;
            });
        });
        if (!actifs.length) {
            // Aucun fournisseur configuré : on retire le bloc plutôt que d'afficher des boutons inactifs.
            document.querySelector('.social-login')?.remove();
            document.querySelector('.divider')?.remove();
        } else if (note) {
            note.textContent = page === 'inscription'
                ? 'Votre email est vérifié par le fournisseur. Choisissez d’abord « Candidat » ou « Recruteur » ci-dessus.'
                : 'Connectez-vous ou créez votre compte en un clic avec votre adresse vérifiée.';
        }
    }

    function afficherEtapeRole(info) {
        const carte = document.querySelector('.login-card');
        if (!carte) return;
        document.querySelector('.login-signup')?.remove();

        const providerLabel = info.provider === 'google' ? 'Google' : 'GitHub';
        const el = (tag, attrs = {}, ...children) => {
            const node = document.createElement(tag);
            for (const [k, v] of Object.entries(attrs)) {
                if (k === 'class') node.className = v;
                else if (k === 'text') node.textContent = v;
                else node.setAttribute(k, v);
            }
            node.append(...children);
            return node;
        };

        let role = 'ETUDIANT';
        const btnEtudiant = el('button', { type: 'button', class: 'auth-role-btn active', text: 'Je cherche un stage ou un emploi' });
        const btnRecruteur = el('button', { type: 'button', class: 'auth-role-btn', text: 'Je recrute' });
        const roleSwitch = el('div', { class: 'role-switch', role: 'group', 'aria-label': 'Type de compte' }, btnEtudiant, btnRecruteur);

        const inputEntreprise = el('input', {
            type: 'text', id: 'oauth-entreprise', class: 'auth-input',
            placeholder: 'Nom de l’entreprise *', maxlength: '150', autocomplete: 'organization'
        });
        const inputSecteur = el('input', {
            type: 'text', id: 'oauth-secteur', class: 'auth-input',
            placeholder: 'Secteur d’activité (facultatif)', maxlength: '150'
        });
        const recFields = el('div', { class: 'reg-extra', style: 'display:none;' },
            el('div', { class: 'field' }, inputEntreprise),
            el('div', { class: 'field' }, inputSecteur));

        const errBox = el('div', { class: 'auth-alert auth-alert-danger', role: 'alert', style: 'display:none;' });
        const submitBtn = el('button', { type: 'submit', class: 'auth-submit-btn' },
            el('span', { class: 'btn-label', text: 'Créer mon compte' }),
            el('span', { class: 'btn-spinner', 'aria-hidden': 'true' }));
        const cancelBtn = el('button', { type: 'button', class: 'oauth-cancel-btn', text: 'Annuler et revenir à la connexion' });

        function majRole(nouveauRole) {
            role = nouveauRole;
            btnEtudiant.classList.toggle('active', role === 'ETUDIANT');
            btnRecruteur.classList.toggle('active', role === 'RECRUTEUR');
            recFields.style.display = role === 'RECRUTEUR' ? 'flex' : 'none';
            inputEntreprise.required = role === 'RECRUTEUR';
            errBox.style.display = 'none';
            if (role === 'RECRUTEUR') inputEntreprise.focus();
        }
        btnEtudiant.addEventListener('click', () => majRole('ETUDIANT'));
        btnRecruteur.addEventListener('click', () => majRole('RECRUTEUR'));

        const form = el('form', { novalidate: '' }, errBox, roleSwitch, recFields, submitBtn);
        form.addEventListener('submit', async e => {
            e.preventDefault();
            errBox.style.display = 'none';
            const nomEntreprise = inputEntreprise.value.trim();
            const secteurActivite = inputSecteur.value.trim();
            if (role === 'RECRUTEUR' && !nomEntreprise) {
                errBox.textContent = 'Indiquez le nom de votre entreprise.';
                errBox.style.display = '';
                inputEntreprise.focus();
                return;
            }
            submitBtn.disabled = true;
            submitBtn.classList.add('loading');
            try {
                const res = await fetch('/api/auth/oauth/complete', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
                    body: JSON.stringify({ role, nomEntreprise: nomEntreprise || null, secteurActivite: secteurActivite || null })
                });
                const data = await res.json().catch(() => null);
                if (!res.ok || !data) {
                    errBox.textContent = data?.message || 'Impossible de créer le compte. Réessayez.';
                    errBox.style.display = '';
                    return;
                }
                localStorage.setItem('matchingcv_user', JSON.stringify({
                    id: data.id, prenom: data.prenom, nom: data.nom, email: data.email, role: data.role
                }));
                location.replace(cheminInterne(data.next) || DASHBOARDS[data.role] || '/index.html');
            } catch (_) {
                errBox.textContent = 'Erreur réseau. Vérifiez votre connexion et réessayez.';
                errBox.style.display = '';
            } finally {
                submitBtn.disabled = false;
                submitBtn.classList.remove('loading');
            }
        });

        cancelBtn.addEventListener('click', async () => {
            cancelBtn.disabled = true;
            try { await fetch('/api/auth/oauth/cancel', { method: 'POST' }); } catch (_) {}
            location.replace('/login.html');
        });

        const sub = el('p', { class: 'login-sub' },
            document.createTextNode(`Adresse vérifiée via ${providerLabel} : `),
            el('strong', { text: info.email || '' }));
        carte.replaceChildren(
            el('h1', { text: 'Finaliser votre inscription' }),
            sub,
            form,
            cancelBtn);
    }

    document.addEventListener('DOMContentLoaded', () => {
        const chargerConfig = () => fetchOriginal('/api/auth/config').then(r => r.ok ? r.json() : null).then(config => {
            if (!config) return;
            if (page !== 'recuperation') activerSocial(config);
            if (config.turnstileSiteKey) chargerTurnstile(config.turnstileSiteKey);
        }).catch(() => {});

        if (page === 'connexion' && params.get('oauth') === 'role') {
            const carte = document.querySelector('.login-card');
            if (carte) carte.style.visibility = 'hidden';
            fetchOriginal('/api/auth/oauth/pending')
                .then(r => r.ok ? r.json() : null)
                .then(info => {
                    history.replaceState(null, '', location.pathname);
                    if (info && info.pending) {
                        afficherEtapeRole(info);
                    } else {
                        alerte('Votre session Google ou GitHub a expiré. Cliquez à nouveau sur le bouton pour continuer.');
                        chargerConfig();
                    }
                })
                .catch(() => {
                    alerte('Erreur réseau. Réessayez.');
                    chargerConfig();
                })
                .finally(() => { if (carte) carte.style.visibility = ''; });
            return;
        }
        const erreur = params.get('oauthError');
        if (erreur) {
            alerte(ERREURS_OAUTH[erreur] || ERREURS_OAUTH.echec);
            history.replaceState(null, '', location.pathname + (params.get('espace') ? `?espace=${params.get('espace')}` : ''));
        }
        chargerConfig();
    });
})();
