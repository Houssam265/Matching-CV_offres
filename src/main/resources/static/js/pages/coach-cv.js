/* Page Coach CV : conseils personnalisés et filtres par catégorie. */
    const coachEsc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    const coachSafeUrl = u => (typeof u === 'string' && u.startsWith('/') && !u.startsWith('//')) ? coachEsc(u) : '#';

document.addEventListener('DOMContentLoaded', async () => {
    const user = MatchingCVSession.require('ETUDIANT');
    if (!user) return;

    const navName = document.getElementById('nav-user-name');
    if (navName) navName.textContent = (user.prenom || '') + ' ' + (user.nom || '');
    document.getElementById('nav-logout')?.addEventListener('click', () => MatchingCVSession.logout());
    document.getElementById('nav-user-name')?.addEventListener('click', () => {
        window.location.href = '/mon-compte.html';
    });

    // Chargement des données Coach
    const resume = await CoachCV.loadOverview(user.id);
    if (!resume) {
        document.getElementById('coach-filtered-grid').innerHTML = '<div style="color:var(--text-mid);padding:2rem;">Impossible de charger les conseils.</div>';
        return;
    }

    // Rendu de la carte principale
    CoachCV.renderDashboardCard(document.getElementById('coach-full-summary-container'), resume);

    const allTips = resume.tousConseils || [];

    // Mettre à jour les compteurs
    document.getElementById('cnt-all').textContent = allTips.length;
    document.getElementById('cnt-offre').textContent = allTips.filter(t => t.type === 'OFFRE_COMPETENCE').length;
    document.getElementById('cnt-val').textContent = allTips.filter(t => t.type === 'VALORISATION').length;
    document.getElementById('cnt-demande').textContent = allTips.filter(t => t.type === 'COMPETENCE_DEMANDEE').length;
    document.getElementById('cnt-hygiene').textContent = allTips.filter(t => t.type === 'HYGIENE_PROFIL').length;

    // Rendu initial de la grille
    renderFilteredGrid(allTips);

    // Filtrage dynamique
    document.querySelectorAll('.coach-filter-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.coach-filter-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            const filter = btn.dataset.filter;
            if (filter === 'ALL') {
                renderFilteredGrid(allTips);
            } else {
                renderFilteredGrid(allTips.filter(t => t.type === filter));
            }
        });
    });

    function renderFilteredGrid(tips) {
        const grid = document.getElementById('coach-filtered-grid');
        if (tips.length === 0) {
            grid.innerHTML = '<div style="color:var(--text-mid);padding:2rem;text-align:center;grid-column:1/-1;">Aucun conseil dans cette catégorie.</div>';
            return;
        }

        grid.innerHTML = tips.map(tip => {
            let typeBadgeClass = 'offre';
            let typeLabel = 'Offre ciblée';
            if (tip.type === 'VALORISATION') { typeBadgeClass = 'valorisation'; typeLabel = 'Valorisation'; }
            else if (tip.type === 'COMPETENCE_DEMANDEE') { typeBadgeClass = 'demande'; typeLabel = 'Marché'; }
            else if (tip.type === 'HYGIENE_PROFIL') { typeBadgeClass = 'hygiene'; typeLabel = 'Hygiène'; }

            const gainDisplay = (tip.gainPoints && tip.gainPoints > 0) ? `+${tip.gainPoints.toFixed(1)} pts` : 'Recommandé';
            let targetPill = tip.offreTitre ? `<span class="coach-tip-target"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><rect x="2" y="7" width="20" height="14" rx="2"/></svg> ${coachEsc(tip.offreTitre)}</span>` : '';

            return `
                <div class="coach-tip-card">
                    <div>
                        <div class="coach-tip-top">
                            <span class="coach-tip-type-badge ${typeBadgeClass}">${typeLabel}</span>
                            <span class="coach-gain-badge">${gainDisplay}</span>
                        </div>
                        <div class="coach-tip-content" style="margin-top:.75rem;">
                            <h4 class="coach-tip-title">${coachEsc(tip.titre)}</h4>
                            <p class="coach-tip-desc">${coachEsc(tip.description)}</p>
                            ${targetPill}
                        </div>
                    </div>
                    <div>
                        <a href="${coachSafeUrl(tip.actionUrl)}" class="coach-tip-action">
                            <span>${coachEsc(tip.actionLabel || 'Agir maintenant')}</span>
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg>
                        </a>
                    </div>
                </div>
            `;
        }).join('');
    }
});
