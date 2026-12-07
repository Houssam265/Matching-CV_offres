'use strict';

/*
 * Client HTTP commun, chargé en premier sur chaque page : enveloppe window.fetch pour les appels /api/…
 *  - ajoute le jeton CSRF aux requêtes qui modifient des données ;
 *  - renouvelle ce jeton quand la session change (connexion, mot de passe, déconnexion des autres appareils) ;
 *  - renvoie vers la connexion quand la session a réellement expiré, après vérification auprès du serveur
 *    (une requête partie juste avant un changement de session ne déconnecte pas l'utilisateur).
 */
(() => {
    const nativeFetch = window.fetch.bind(window);
    // Requêtes après lesquelles le serveur ouvre une nouvelle session (le jeton CSRF change).
    const SESSION_RENOUVELEE = new Set(['/api/auth/connexion', '/api/auth/logout', '/api/account/password', '/api/account/sessions/revoke', '/api/auth/oauth/complete']);
    const SURES = new Set(['GET', 'HEAD', 'OPTIONS']);

    let csrfPromise = null;
    const csrf = () => csrfPromise ||= nativeFetch('/api/auth/csrf', { credentials: 'same-origin' })
        .then(r => {
            if (!r.ok) throw new Error('Impossible de vérifier la session.');
            return r.json();
        })
        .catch(e => {
            csrfPromise = null;
            throw e;
        });

    let verification = null;
    /** La session est-elle encore valide ? (une seule vérification à la fois) */
    const sessionValide = () => verification ||= nativeFetch('/api/auth/me', { credentials: 'same-origin' })
        .then(r => r.ok)
        .catch(() => true) // hors ligne : on ne déconnecte pas
        .finally(() => setTimeout(() => { verification = null; }, 2000));

    function versConnexion() {
        try { localStorage.removeItem('matchingcv_user'); } catch (_) { /* stockage indisponible */ }
        location.replace('/login.html');
    }

    /** Un compte est-il censé être connecté dans cet onglet ? (pages publiques : non) */
    function compteMemorise() {
        try { return !!localStorage.getItem('matchingcv_user'); } catch (_) { return false; }
    }

    window.fetch = async (input, options = {}) => {
        const url = new URL(input instanceof Request ? input.url : input, location.href);
        if (url.origin !== location.origin || !url.pathname.startsWith('/api/')) return nativeFetch(input, options);

        const method = (options.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();
        const envoyer = async () => {
            const headers = new Headers(options.headers || (input instanceof Request ? input.headers : undefined));
            if (!SURES.has(method)) {
                const t = await csrf();
                headers.set(t.headerName, t.token);
            }
            return nativeFetch(input, { ...options, headers, credentials: 'same-origin' });
        };

        let response = await envoyer();
        if (SESSION_RENOUVELEE.has(url.pathname)) csrfPromise = null;

        const authentification = url.pathname.startsWith('/api/auth/');
        if (!authentification && (response.status === 401 || response.status === 403)) {
            if (compteMemorise() && !(await sessionValide())) {
                versConnexion();
                return response;
            }
            if (response.status === 403 && !SURES.has(method) && !(input instanceof Request)) {
                // Jeton CSRF périmé (session renouvelée dans un autre onglet) : un seul nouvel essai.
                csrfPromise = null;
                response = await envoyer();
            }
        }
        return response;
    };
})();
