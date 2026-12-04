/* Tableau de bord administrateur : indicateurs, activité récente et raccourcis. */
(function () {
    'use strict';

    // Load KPIs
    function loadKpis() {
        Promise.all([
            fetch('/api/admin/statistiques').then(adminReadJson),
            fetch('/api/admin/competences/a-moderer').then(adminReadJson)
        ]).then(([stats, aModerer]) => {
            const grid = document.getElementById('kpi-grid');
            const parRole = stats.utilisateursParRole || {};
            const entonnoir = stats.entonnoir || {};
            const nbUsers = (parRole.ETUDIANT || 0) + (parRole.RECRUTEUR || 0) + (parRole.ADMIN || 0);
            const offres = stats.offresParDomaine || {};
            const nbActives = Object.values(offres).reduce((s, d) => s + (d.actives || 0), 0);
            const nbPending = stats.competencesEnAttente || 0;
            const nbCandidatures = entonnoir.total || 0;

            grid.innerHTML = `
                <a href="/admin-utilisateurs.html" class="kpi-card">
                    <div class="kpi-top"><span class="kpi-label">Utilisateurs inscrits</span>
                    <span class="kpi-icon-pill"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg></span></div>
                    <div class="kpi-value">${nbUsers}</div>
                </a>
                <a href="/admin-offres.html" class="kpi-card">
                    <div class="kpi-top"><span class="kpi-label">Offres actives</span>
                    <span class="kpi-icon-pill blue"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="7" width="20" height="14" rx="2" ry="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/></svg></span></div>
                    <div class="kpi-value">${nbActives}</div>
                </a>
                <a href="/admin-moderation.html" class="kpi-card">
                    <div class="kpi-top"><span class="kpi-label">Compétences à modérer</span>
                    <span class="kpi-icon-pill amber"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg></span></div>
                    <div class="kpi-value" style="color:var(--admin-amber)">${nbPending}</div>
                </a>
                <a href="/admin-stats.html" class="kpi-card">
                    <div class="kpi-top"><span class="kpi-label">Candidatures totales</span>
                    <span class="kpi-icon-pill purple"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg></span></div>
                    <div class="kpi-value">${nbCandidatures}</div>
                </a>
                <div class="kpi-card">
                    <div class="kpi-top"><span class="kpi-label">Candidats</span>
                    <span class="kpi-icon-pill"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 10v6M2 10l10-5 10 5-10 5z"/><path d="M6 12v5c3 3 9 3 12 0v-5"/></svg></span></div>
                    <div class="kpi-value">${parRole.ETUDIANT || 0}</div>
                </div>
                <div class="kpi-card">
                    <div class="kpi-top"><span class="kpi-label">Recruteurs</span>
                    <span class="kpi-icon-pill blue"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="2" width="16" height="20" rx="2" ry="2"/><path d="M9 22v-4h6v4"/><line x1="8" y1="6" x2="16" y2="6"/><line x1="8" y1="10" x2="16" y2="10"/></svg></span></div>
                    <div class="kpi-value">${parRole.RECRUTEUR || 0}</div>
                </div>
                <div class="kpi-card">
                    <div class="kpi-top"><span class="kpi-label">Candidatures acceptées</span>
                    <span class="kpi-icon-pill green"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg></span></div>
                    <div class="kpi-value" style="color:var(--admin-green)">${entonnoir.acceptees || 0}</div>
                </div>
                <div class="kpi-card">
                    <div class="kpi-top"><span class="kpi-label">Taux d'acceptation</span>
                    <span class="kpi-icon-pill"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg></span></div>
                    <div class="kpi-value">${stats.tauxAcceptation != null ? stats.tauxAcceptation + '%' : '—'}</div>
                </div>
            `;
        }).catch(err => {
            console.error('Erreur KPIs:', err);
            document.getElementById('kpi-grid').innerHTML = '<p style="color:#dc2626;padding:1rem">Erreur de chargement des KPIs.</p>';
        });
    }

    // Load recent activity
    function loadActivity() {
        fetch('/api/admin/audit-logs')
            .then(adminReadJson)
            .then(logs => {
                const list = document.getElementById('activity-list');
                if (!logs.length) {
                    list.innerHTML = '<div class="activity-empty">Aucune activité enregistrée.</div>';
                    return;
                }
                list.innerHTML = logs.slice(0, 15).map(log => {
                    const d = new Date(log.timestamp || log.dateAction || '');
                    const time = isNaN(d) ? '—' : d.toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' });
                    return `<div class="activity-row">
                        <span class="activity-time">${time}</span>
                        <span class="activity-action">${adminEscapeHtml(log.action || log.typeAction || '')}</span>
                        <span class="activity-cible">${adminEscapeHtml(log.cible || log.details || '')}</span>
                    </div>`;
                }).join('');
            }).catch(() => {
                document.getElementById('activity-list').innerHTML = '<div class="activity-empty">Impossible de charger l\'activité.</div>';
            });
    }

    loadKpis();
    loadActivity();
})();
