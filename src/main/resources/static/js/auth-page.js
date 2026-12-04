'use strict';

/*
 * Pages de connexion et d'inscription.
 * <script src="/js/auth-page.js" data-page="login|register"></script>, après auth.js et session.js.
 * Une session encore valide (vérifiée par le serveur) mène directement à l'espace du compte.
 */
(() => {
    const page = document.currentScript?.dataset.page;
    const DASHBOARDS = {
        ETUDIANT: '/dashboard-etudiant.html',
        RECRUTEUR: '/dashboard-recruteur.html',
        ADMIN: '/admin-dashboard.html'
    };
    const params = new URLSearchParams(location.search);

    // Retour de Google / GitHub : auth-extras.js termine la connexion.
    if (window.MatchingCVSession?.read() && !params.has('oauth')) {
        fetch('/api/auth/me')
            .then(r => (r.ok ? r.json() : null))
            .then(u => {
                if (!u || !u.role) {
                    localStorage.removeItem('matchingcv_user');
                    return;
                }
                localStorage.setItem('matchingcv_user', JSON.stringify({ id: u.id, prenom: u.prenom, nom: u.nom, email: u.email, role: u.role }));
                location.replace(DASHBOARDS[u.role] || '/index.html');
            })
            .catch(() => { /* hors ligne : la page reste affichée */ });
    }

    document.addEventListener('DOMContentLoaded', () => {
        if (page === 'login') {
            initLoginPage();
        } else if (page === 'register') {
            // Rôle présélectionné par le lien d'accueil (?role=RECRUTEUR)
            if (params.get('role') === 'RECRUTEUR') document.getElementById('role-recruteur')?.click();
            initRegisterPage();
        }
    });
})();
