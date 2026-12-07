'use strict';

/*
 * Chargé juste après l'ouverture de <body>, avant le premier affichage :
 * applique l'état mémorisé de la barre latérale pour éviter tout décalage visuel.
 * <script src="/js/shell-boot.js" data-portal="admin"> ajoute aussi le thème de l'administration.
 */
(() => {
    const body = document.body;
    if (!body) return;
    if (document.currentScript?.dataset.portal === 'admin') body.classList.add('admin-portal');
    try {
        body.classList.toggle('sidebar-pinned', localStorage.getItem('matchingcv_sidebar_pinned') !== 'false');
    } catch (_) {
        body.classList.add('sidebar-pinned');
    }
    body.classList.add('navigation-loading');
})();
