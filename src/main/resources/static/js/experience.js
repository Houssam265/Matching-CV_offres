'use strict';

// Shared, role-aware navigation aids. All destination pages retain their guards.
document.addEventListener('DOMContentLoaded', () => {
    const user = window.MatchingCVSession?.read();
    const sidebar = document.querySelector('.app-sidebar, #app-sidebar');
    if (!user || !sidebar) return;
    const recruiter = user.role === 'RECRUTEUR';
    const admin = user.role === 'ADMIN';
    const file = location.pathname.split('/').pop();
    const dashboard = file === 'dashboard-recruteur.html' || file === 'dashboard-etudiant.html';
    const icon = (path) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
    const arrow = icon('<path d="M5 12h14m-5-5 5 5-5 5"/>');
    const paths = {
        profile: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
        search: '<circle cx="10" cy="10" r="6"/><path d="m15 15 5 5"/>',
        briefcase: '<rect x="3" y="7" width="18" height="14" rx="2"/><path d="M8 7V3h8v4M3 12h18M12 10v4"/>',
        chart: '<path d="M4 3v17h17M8 15v-4m5 4V7m5 8V4"/>',
    };
    const links = recruiter ? [
        ['briefcase','Publier une offre','Décrivez le poste et les compétences recherchées.','/publier-offre.html'],
        ['search','Gérer les candidatures','Retrouvez les candidats depuis vos offres.','/mes-offres.html'],
        ['profile','Présenter mon entreprise','Donnez envie aux talents de vous rejoindre.','/mon-entreprise.html']
    ] : [
        ['profile','Construire mon profil','Mettez en valeur vos projets et vos expériences.','/mon-compte.html'],
        ['search','Trouver une opportunité','Explorez les offres adaptées à vos compétences.','/offres-recommandees.html'],
        ['chart','Mon CV','Prévisualisez et téléchargez votre CV en PDF.','/cv.html']
    ];
    // Pages retirées : les entretiens se fixent désormais via la messagerie.
    sidebar.querySelectorAll('a[href="/compte.html"], a[href="/suivi.html"], a[href="/entretiens.html"], a[href="/mes-entretiens.html"], a[href="/coach-cv.html"]')
        .forEach(link => link.closest('li')?.remove());
    // Intitulés harmonisés : le menu reprend exactement le titre de chaque page.
    const LIBELLES = {
        '/offres-recommandees.html': ['Offres d’emploi', 'Offres d’emploi classées selon votre profil'],
        '/mes-candidatures.html': ['Mes candidatures', 'Suivi de vos candidatures'],
        '/competences.html': ['Mes compétences', 'Compétences déclarées et leurs preuves'],
        '/mes-offres.html': ['Mes offres', 'Vos offres publiées et leurs candidats'],
        '/mon-entreprise.html': ['Mon entreprise', 'Profil de l’entreprise et paramètres du compte']
    };
    for (const [href, [label, title]] of Object.entries(LIBELLES)) {
        sidebar.querySelectorAll(`a[href="${href}"]`).forEach(link => {
            const l = link.querySelector('.sidebar-link-label');
            if (l) l.textContent = label;
            link.title = title;
        });
    }
    if (!recruiter && !admin) {
        // « Mon compte » (profil + paramètres) et « Mon CV » (aperçu + export PDF) sont deux entrées distinctes.
        const profileLink = sidebar.querySelector('#nav-link-profil');
        const profileLabel = profileLink?.querySelector('.sidebar-link-label');
        if (profileLabel) profileLabel.textContent = 'Mon compte';
        if (profileLink) profileLink.title = 'Mon compte : profil, projets, expériences et paramètres';
        sidebar.querySelectorAll('a[href="/cv.html"]').forEach(link => link.closest('li')?.remove());
        const cvItem = document.createElement('li'); cvItem.className = 'sidebar-item';
        cvItem.innerHTML = `<a class="sidebar-link" href="/cv.html" title="Mon CV : aperçu et export PDF"><span class="sidebar-link-icon">${icon('<path d="M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8z"/><path d="M14 3v5h5M9 13h6M9 17h6M9 9h2"/>')}</span><span class="sidebar-link-label">Mon CV</span></a>`;
        if (profileLink) profileLink.closest('li')?.after(cvItem); else sidebar.querySelector('.sidebar-list')?.append(cvItem);
    }
    // Messagerie : lien dans le menu (juste avant Notifications) avec compteur de non-lus.
    sidebar.querySelectorAll('a[href="/messages.html"]').forEach(link => link.closest('li')?.remove());
    if (!admin) { // pas de messagerie côté administration
    const messagesItem = document.createElement('li'); messagesItem.className = 'sidebar-item';
    messagesItem.innerHTML = `<a class="sidebar-link" href="/messages.html" title="Messages"><span class="sidebar-link-icon">${icon('<path d="M4 5h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H9l-5 4V6a1 1 0 0 1 1-1z"/>')}</span><span class="sidebar-link-label">Messages</span><span class="sidebar-badge-counter" id="sidebar-msg-pill" hidden>0</span></a>`;
    const notifItem = sidebar.querySelector('a[href="/notifications.html"]')?.closest('li');
    if (notifItem) notifItem.before(messagesItem); else sidebar.querySelector('.sidebar-list')?.append(messagesItem);
    const messagesLink = messagesItem.querySelector('a');
    const refreshUnread = async () => {
        try {
            const r = await fetch('/api/messages/non-lus');
            if (!r.ok) return;
            const count = Number((await r.json()).count) || 0;
            const pill = document.getElementById('sidebar-msg-pill');
            pill.textContent = count > 9 ? '9+' : String(count);
            pill.hidden = count === 0;
            if (count > 0) messagesLink.setAttribute('data-has-notif', 'true'); else messagesLink.removeAttribute('data-has-notif');
            messagesLink.title = count > 0 ? `Messages (${count} non lu${count > 1 ? 's' : ''})` : 'Messages';
        } catch (_) { /* compteur indicatif uniquement */ }
    };
    window.MatchingCVMessages = { refreshUnread };
    refreshUnread();
    setInterval(() => { if (!document.hidden) refreshUnread(); }, 45000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshUnread(); });
    }
    let logout = document.getElementById('sidebar-logout');
    if (!logout && admin) {
        logout = document.createElement('button');
        logout.type = 'button'; logout.id = 'sidebar-logout';
        logout.addEventListener('click', () => window.MatchingCVSession.logout());
    }
    const actions = document.getElementById('topbar-nav-cta');
    if (logout && actions) {
        actions.append(logout);
        logout.className = 'topbar-logout';
        logout.innerHTML = `${icon('<path d="M9 5H4v14h5M13 8l4 4-4 4M8 12h9"/>')}<span>Déconnexion</span>`;
    }
    sidebar.querySelector('.sidebar-footer')?.remove();
    sidebar.querySelectorAll('.sidebar-link').forEach(link=>{
        const target=new URL(link.href,location.href);
        const active=target.pathname===location.pathname && target.search===location.search;
        link.classList.toggle('active',active);
        if(active)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');
    });
    try {sidebar.scrollTop=Number(sessionStorage.getItem('matchingcv-sidebar-scroll')||0);}catch(e){}
    sidebar.addEventListener('click',event=>{if(event.target.closest('a[href]')){try{sessionStorage.setItem('matchingcv-sidebar-scroll',String(sidebar.scrollTop));}catch(e){}}});
    requestAnimationFrame(()=>requestAnimationFrame(()=>document.body.classList.remove('navigation-loading')));
    const currentLink = sidebar.querySelector('.sidebar-link.active');
    currentLink?.setAttribute('aria-current','page');
    if (dashboard) {
        const main = document.querySelector('main');
        const launch = document.createElement('section');
        launch.className = 'workspace-launch';
        launch.setAttribute('aria-label','Actions recommandées');
        launch.innerHTML = `<div class="section-heading"><div><span class="section-eyebrow">À vous de jouer</span><h2>${recruiter ? 'Votre prochain recrutement commence ici.' : 'Un pas de plus vers votre prochain poste.'}</h2></div><span class="section-note">Vos essentiels, à portée de main</span></div><div class="launch-grid">${links.map(([key,title,description,url],i)=>`<a class="launch-card" href="${url}"><span class="launch-icon">${icon(paths[key])}</span><span class="launch-number">0${i+1}</span><h3>${title}</h3><p>${description}</p><span class="launch-link">Commencer ${arrow}</span></a>`).join('')}</div>`;
        main?.prepend(launch);
        const greeting = document.getElementById('user-prenom');
        if (greeting && user.prenom) greeting.textContent = user.prenom;
    }
});

// Bienvenue après une inscription avec Google / GitHub : le profil est à compléter.
document.addEventListener('DOMContentLoaded', () => {
    const params = new URLSearchParams(location.search);
    if (params.get('bienvenue') !== '1') return;
    const user = window.MatchingCVSession?.read();
    const recruteur = user?.role === 'RECRUTEUR';
    const box = document.createElement('div');
    box.className = 'welcome-banner';
    box.setAttribute('role', 'status');
    box.innerHTML = `<strong>Bienvenue${user?.prenom ? ' ' + String(user.prenom).replace(/[<>&"]/g, '') : ''} !</strong>
        <span>${recruteur
            ? 'Votre compte recruteur est créé. Indiquez le nom et la présentation de votre entreprise : ils apparaissent sur chacune de vos offres.'
            : 'Votre compte est créé. Complétez votre formation, vos projets et vos compétences : c’est ce qui calcule votre score avec chaque offre.'}</span>
        <button type="button" aria-label="Fermer">×</button>`;
    box.querySelector('button').addEventListener('click', () => box.remove());
    (document.querySelector('main') || document.body).prepend(box);
    params.delete('bienvenue');
    history.replaceState(null, '', location.pathname + (params.toString() ? '?' + params : ''));
});
