/* Statistiques de la plateforme (administration). */
(function () {
    'use strict';

    function renderStats(s) {
        const ent = s.entonnoirCandidatures || { total:0, envoyees:0, enCours:0, acceptees:0, refusees:0 };
        const maxEnt = Math.max(ent.total, 1);
        const roles = s.utilisateursParRole || {};
        const totalUsers = (roles.ETUDIANT || 0) + (roles.RECRUTEUR || 0) + (roles.ADMIN || 0);

        let html = `
        <!-- High-level KPIs -->
        <div class="kpi-row">
            <div class="kpi-box">
                <div class="kpi-box-lbl">Score moyen candidatures</div>
                <div class="kpi-box-val" style="color:var(--admin-accent2)">${s.scoreMoyen != null ? s.scoreMoyen + ' / 100' : '—'}</div>
            </div>
            <div class="kpi-box">
                <div class="kpi-box-lbl">Taux d'acceptation</div>
                <div class="kpi-box-val" style="color:var(--admin-green)">${s.tauxAcceptation != null ? s.tauxAcceptation + '%' : '—'}</div>
            </div>
            <div class="kpi-box">
                <div class="kpi-box-lbl">Compétences en attente</div>
                <div class="kpi-box-val" style="color:var(--admin-amber)">${s.competencesEnAttente || 0}</div>
            </div>
            <div class="kpi-box">
                <div class="kpi-box-lbl">Total utilisateurs</div>
                <div class="kpi-box-val" style="color:var(--admin-accent)">${totalUsers}</div>
            </div>
        </div>

        <div class="stats-grid-2">
            <!-- Entonnoir -->
            <div class="stats-card">
                <div class="stats-card-title">
                    <span>Entonnoir global des candidatures</span>
                    <span class="stats-card-badge">${ent.total} total</span>
                </div>
                ${renderBar('Envoyées', ent.envoyees, maxEnt, 'var(--admin-accent)')}
                ${renderBar('En cours (Vue / Entretien)', ent.enCours, maxEnt, 'var(--admin-accent2)')}
                ${renderBar('Acceptées', ent.acceptees, maxEnt, 'var(--admin-green)')}
                ${renderBar('Refusées / Retirées', ent.refusees, maxEnt, 'var(--admin-red)')}
            </div>

            <!-- Utilisateurs par rôle -->
            <div class="stats-card">
                <div class="stats-card-title">
                    <span>Répartition des utilisateurs</span>
                    <span class="stats-card-badge">${totalUsers} comptes</span>
                </div>
                ${renderBar('Candidats', roles.ETUDIANT || 0, Math.max(totalUsers, 1), 'var(--admin-accent)')}
                ${renderBar('Recruteurs', roles.RECRUTEUR || 0, Math.max(totalUsers, 1), 'var(--admin-accent2)')}
                ${renderBar('Administrateurs', roles.ADMIN || 0, Math.max(totalUsers, 1), 'var(--admin-amber)')}
            </div>
        </div>

        <div class="stats-grid-2">
            <!-- Offres par domaine -->
            <div class="stats-card">
                <div class="stats-card-title">
                    <span>Offres par domaine (Actives vs Clôturées)</span>
                </div>
                <div class="table-wrap">
                    <table>
                        <thead>
                            <tr><th>Domaine</th><th style="text-align:center">Actives</th><th style="text-align:center">Clôturées</th><th style="text-align:center">Total</th></tr>
                        </thead>
                        <tbody>
                            ${renderOffresDomaines(s.offresParDomaine || {})}
                        </tbody>
                    </table>
                </div>
            </div>

            <!-- Inscriptions par semaine -->
            <div class="stats-card">
                <div class="stats-card-title">
                    <span>Inscriptions récentes (par semaine)</span>
                </div>
                <div class="table-wrap">
                    <table>
                        <thead>
                            <tr><th>Semaine</th><th style="text-align:right">Nouveaux inscrits</th></tr>
                        </thead>
                        <tbody>
                            ${renderInscriptions(s.inscriptionsParSemaine || [])}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>

        <!-- Écart du marché -->
        <div class="stats-card" style="margin-top:1.5rem">
            <div class="stats-card-title">
                <span> Écart du marché — Compétences les plus demandées vs possédées (Top 15)</span>
            </div>
            <div class="table-wrap">
                <table>
                    <thead>
                        <tr>
                            <th>Compétence</th>
                            <th style="text-align:center">Demandées (Offres)</th>
                            <th style="text-align:center">Possédées (Utilisateurs)</th>
                            <th style="text-align:center">Tension / Écart</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${renderEcartMarche(s.ecartMarche || [])}
                    </tbody>
                </table>
            </div>
        </div>
        `;
        document.getElementById('stats-container').innerHTML = html;
    }

    function renderBar(label, val, max, color) {
        const pct = Math.round((val / max) * 100);
        return `
        <div class="bar-row">
            <div class="bar-label" title="${label}">${label}</div>
            <div class="bar-container">
                <div class="bar-fill" style="width:${pct}%;background:${color};"></div>
            </div>
            <div class="bar-val">${val} <span style="font-size:.7rem;color:var(--admin-muted)">(${pct}%)</span></div>
        </div>`;
    }

    function renderOffresDomaines(domaines) {
        const keys = Object.keys(domaines);
        if (!keys.length) return '<tr><td colspan="4" style="text-align:center;color:var(--admin-muted)">Aucune offre</td></tr>';
        return keys.map(k => {
            const d = domaines[k];
            const tot = (d.actives || 0) + (d.cloturees || 0);
            return `<tr>
                <td style="font-weight:600">${escapeHtml(k)}</td>
                <td style="text-align:center;color:var(--admin-green);font-weight:600">${d.actives || 0}</td>
                <td style="text-align:center;color:var(--admin-red)">${d.cloturees || 0}</td>
                <td style="text-align:center;font-weight:700">${tot}</td>
            </tr>`;
        }).join('');
    }

    function renderInscriptions(list) {
        if (!list.length) return '<tr><td colspan="2" style="text-align:center;color:var(--admin-muted)">Aucune donnée</td></tr>';
        return list.slice(-10).reverse().map(item => `
            <tr>
                <td style="font-weight:600">${escapeHtml(item.semaine)}</td>
                <td style="text-align:right;font-weight:700;color:var(--admin-accent)">+${item.nombre}</td>
            </tr>
        `).join('');
    }

    function renderEcartMarche(list) {
        if (!list.length) return '<tr><td colspan="4" style="text-align:center;color:var(--admin-muted)">Aucune donnée</td></tr>';
        return list.map(c => {
            const ecart = c.ecart;
            const ecartColor = ecart > 0 ? 'var(--admin-red)' : (ecart < 0 ? 'var(--admin-green)' : 'var(--admin-muted)');
            const ecartLabel = ecart > 0 ? `+${ecart} (Pénurie)` : (ecart < 0 ? `${ecart} (Excédent)` : '0 (Équilibre)');
            return `<tr>
                <td style="font-weight:600">${escapeHtml(c.nom)}</td>
                <td style="text-align:center;font-weight:600;color:var(--admin-accent2)">${c.demandees}</td>
                <td style="text-align:center;font-weight:600;color:var(--admin-accent)">${c.possedees}</td>
                <td style="text-align:center;font-weight:700;color:${ecartColor}">${ecartLabel}</td>
            </tr>`;
        }).join('');
    }

    function escapeHtml(s) {
        return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    }

    fetch('/api/admin/statistiques')
        .then(adminReadJson)
        .then(data => renderStats(data))
        .catch(err => {
            console.error(err);
            document.getElementById('stats-container').innerHTML = '<p style="color:var(--admin-red);padding:2rem">Impossible de charger les statistiques.</p>';
        });
})();
