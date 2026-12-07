'use strict';

/*
 * En-tête commun des pages d'administration : nom de l'administrateur, notifications en temps réel
 * et nombre de compétences à modérer. La déconnexion est gérée par sidebar.js.
 */
(() => {
    const user = window.MatchingCVSession?.read();
    if (!user) return;
    const full = `${user.prenom || ''} ${user.nom || ''}`.trim() || 'Administrateur';
    for (const id of ['nav-admin-name', 'admin-account-name']) {
        const el = document.getElementById(id);
        if (el) el.textContent = full;
    }
    if (window.NotificationBell) NotificationBell.init({ userId: user.id, role: 'ADMIN' });

    const badge = document.getElementById('sidebar-badge-moderation');
    if (badge) {
        fetch('/api/admin/moderation/count')
            .then(r => (r.ok ? r.json() : null))
            .then(data => {
                const n = Number(data?.count);
                if (Number.isFinite(n) && n > 0) {
                    badge.textContent = String(n);
                    badge.style.display = 'inline-block';
                }
            })
            .catch(() => {});
    }
})();
