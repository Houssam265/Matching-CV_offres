'use strict';

/* Contrôle commun des sessions et des pages privées du navigateur. */
window.MatchingCVSession = (() => {
    const storageKey = 'matchingcv_user';
    const dashboards = {
        ETUDIANT: '/dashboard-etudiant.html',
        RECRUTEUR: '/dashboard-recruteur.html',
        ADMIN: '/admin-dashboard.html'
    };

    function read() {
        try {
            const user = JSON.parse(localStorage.getItem(storageKey) || 'null');
            if (!user || !Object.hasOwn(dashboards, user.role)) return null;
            const id = Number(user.id);
            if (!Number.isSafeInteger(id) || id <= 0) return null;
            return { ...user, id };
        } catch (_) {
            return null;
        }
    }

    function redirect(url) {
        document.documentElement.style.visibility = 'hidden';
        window.location.replace(url);
    }

    /** Rôle(s) autorisé(s) : un rôle, plusieurs séparés par des espaces, ou aucun (tout compte connecté). */
    function allowed(user, role) {
        const roles = String(role || '').split(/\s+/).filter(Boolean);
        return roles.length === 0 || roles.includes(user.role);
    }

    function requireSession(role) {
        const user = read();
        if (!user) {
            redirect('/login.html');
            return null;
        }
        if (!allowed(user, role)) {
            redirect(dashboards[user.role]);
            return null;
        }
        return user;
    }

    function protect(role) {
        const initialUser = requireSession(role);
        if (!initialUser) return null;
        fetch('/api/auth/me').then(async response => {
            if (response.status === 401 || response.status === 403) {
                localStorage.removeItem(storageKey);
                redirect('/login.html');
                return;
            }
            if (!response.ok) return;
            const actual = await response.json();
            localStorage.setItem(storageKey, JSON.stringify(actual));
            if (actual.id !== initialUser.id || actual.role !== initialUser.role) redirect(dashboards[actual.role] || '/login.html');
        }).catch(() => { /* Individual API requests display their network errors. */ });
        const recheck = () => {
            const user = requireSession(role);
            if (user && (user.id !== initialUser.id || user.role !== initialUser.role)) {
                document.documentElement.style.visibility = 'hidden';
                window.location.reload();
            }
        };
        // Le retour arrière peut restaurer une page sans recharger ses scripts.
        window.addEventListener('pageshow', recheck);
        window.addEventListener('storage', event => {
            if (event.key === storageKey || event.key === null) recheck();
        });
        return initialUser;
    }

    async function logout() {
        const role = read()?.role;
        try {
            const response=await fetch('/api/auth/logout',{method:'POST'});
            if(!response.ok) throw new Error('Déconnexion indisponible. Réessayez.');
        } catch (error) { window.alert(error.message); return; }
        localStorage.removeItem(storageKey);
        redirect('/login.html');
    }

    return { read, getUser: read, require: requireSession, protect, logout };
})();

/*
 * Protection déclarative des pages privées, sans script intégré :
 * <script src="/js/session.js" data-protect="ETUDIANT"></script>
 * (plusieurs rôles séparés par des espaces ; valeur vide = tout compte connecté).
 */
(() => {
    const tag = document.currentScript;
    if (tag && tag.hasAttribute('data-protect')) window.MatchingCVSession.protect(tag.dataset.protect);
})();
