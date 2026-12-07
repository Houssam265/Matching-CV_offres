/* Page Mes compétences : en-tête du compte connecté. */
// L'ajout se fait par l'autocomplétion : la touche Entrée ne recharge pas la page.
document.getElementById('competence-form')?.addEventListener('submit', function(e) { e.preventDefault(); });

(function() {
    var user = MatchingCVSession.require('ETUDIANT');
    if (!user) return;
    var navName = document.getElementById('nav-user-name');
    if (navName) navName.textContent = (user.prenom || '') + ' ' + (user.nom || '');
    document.getElementById('nav-logout')?.addEventListener('click', function() {
        MatchingCVSession.logout();
    });
    document.getElementById('nav-user-name')?.addEventListener('click', function() {
        window.location.href = '/mon-compte.html';
    });
})();
