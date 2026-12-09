/* Tableau de bord administrateur : indicateurs, graphiques des statistiques, activité récente. */
(function () {
    'use strict';

    const esc = s => adminEscapeHtml(s ?? '');
    const nf = new Intl.NumberFormat('fr-FR');
    const pct = (v, total) => total ? Math.round(v / total * 100) : 0;

    const ICONS = {
        users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
        student: '<path d="M22 10v6M2 10l10-5 10 5-10 5z"/><path d="M6 12v5c3 3 9 3 12 0v-5"/>',
        company: '<rect x="4" y="2" width="16" height="20" rx="2" ry="2"/><path d="M9 22v-4h6v4"/><line x1="8" y1="6" x2="16" y2="6"/><line x1="8" y1="10" x2="16" y2="10"/>',
        offer: '<rect x="2" y="7" width="20" height="14" rx="2" ry="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>',
        file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/>',
        check: '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>',
        target: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
        shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
        flag: '<path d="M4 22V4a1 1 0 0 1 1-1h11l-1.5 4L16 11H5"/>'
    };
    const icon = name => `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;

    function kpi({ label, value, iconName, tone = '', href, accent, note }) {
        const tag = href && !note ? 'a' : 'div'; // pas de lien imbriqué quand la note contient des liens
        return `<${tag} ${tag === 'a' ? `href="${href}" ` : ''}class="kpi-card">
            <div class="kpi-top"><span class="kpi-label">${esc(label)}</span><span class="kpi-icon-pill ${tone}">${icon(iconName)}</span></div>
            <div class="kpi-value"${accent ? ` style="color:${accent}"` : ''}>${value}</div>
            ${note ? `<div class="kpi-note">${note}</div>` : ''}
        </${tag}>`;
    }

    // ------------------------------------------------------------------ Indicateurs

    function renderKpis(stats, signalements) {
        const roles = stats.utilisateursParRole || {};
        const ent = stats.entonnoir || {};
        const users = (roles.ETUDIANT || 0) + (roles.RECRUTEUR || 0) + (roles.ADMIN || 0);
        const actives = Object.values(stats.offresParDomaine || {}).reduce((s, d) => s + (d.actives || 0), 0);
        document.getElementById('kpi-grid').innerHTML = [
            kpi({ label: 'Utilisateurs inscrits', value: nf.format(users), iconName: 'users', href: '/admin-utilisateurs.html' }),
            kpi({ label: 'Candidats', value: nf.format(roles.ETUDIANT || 0), iconName: 'student', href: '/admin-utilisateurs.html?role=ETUDIANT' }),
            kpi({ label: 'Recruteurs', value: nf.format(roles.RECRUTEUR || 0), iconName: 'company', tone: 'blue', href: '/admin-utilisateurs.html?role=RECRUTEUR' }),
            kpi({ label: 'Offres actives', value: nf.format(actives), iconName: 'offer', tone: 'blue', href: '/admin-offres.html' }),
            kpi({ label: 'Candidatures', value: nf.format(ent.total || 0), iconName: 'file', tone: 'purple', href: '#statistiques' }),
            kpi({ label: "Taux d'acceptation", value: `${stats.tauxAcceptation ?? 0} %`, iconName: 'check', tone: 'green', accent: 'var(--admin-green)' }),
            kpi({ label: 'Score moyen de matching', value: `${stats.scoreMoyen ?? 0} / 100`, iconName: 'target' }),
            (() => {
                const comp = stats.competencesEnAttente || 0, sig = signalements || 0;
                return kpi({
                    label: 'À traiter', value: nf.format(comp + sig), iconName: 'shield', tone: 'amber',
                    href: sig && !comp ? '/admin-signalements.html' : '/admin-moderation.html',
                    accent: comp + sig ? 'var(--admin-amber)' : '',
                    note: `<a href="/admin-moderation.html">${comp} compétence${comp > 1 ? 's' : ''}</a> · <a href="/admin-signalements.html">${signalements == null ? '—' : sig} signalement${sig > 1 ? 's' : ''}</a>`
                });
            })()
        ].join('');
    }

    // ------------------------------------------------------------------ Outils graphiques

    const empty = (el, text) => { el.innerHTML = `<p class="dash-empty">${esc(text)}</p>`; };
    const legend = items => `<ul class="dash-legend">${items.map(([label, color]) =>
        `<li><span class="dash-swatch" style="background:${color}" aria-hidden="true"></span>${esc(label)}</li>`).join('')}</ul>`;

    /** Graduation « ronde » de l'axe : 1, 2, 5, 10, 20, 50… */
    function niceMax(v) {
        if (v <= 4) return 4;
        const p = Math.pow(10, Math.floor(Math.log10(v)));
        const n = v / p;
        return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
    }

    /** Rectangle arrondi seulement en haut (barre ancrée sur l'axe). */
    function topRounded(x, y, w, h, r) {
        r = Math.min(r, w / 2, h);
        return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
    }

    // ------------------------------------------------------------------ 1. Inscriptions (colonnes)

    function isoWeek(d) {
        const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
        const day = t.getUTCDay() || 7;
        t.setUTCDate(t.getUTCDate() + 4 - day);
        const year = t.getUTCFullYear();
        const week = Math.ceil(((t - Date.UTC(year, 0, 1)) / 86400000 + 1) / 7);
        return { key: `${year}-S${String(week).padStart(2, '0')}`, week };
    }

    function renderInscriptions(list) {
        const el = document.getElementById('chart-inscriptions');
        const counts = Object.fromEntries((list || []).map(i => [i.semaine, i.nombre]));
        const weeks = [];
        const today = new Date();
        for (let i = 11; i >= 0; i--) {
            const d = new Date(today);
            d.setDate(d.getDate() - i * 7);
            const monday = new Date(d);
            monday.setDate(d.getDate() - ((d.getDay() + 6) % 7));
            const w = isoWeek(d);
            weeks.push({ ...w, monday, value: counts[w.key] || 0 });
        }
        const total = weeks.reduce((s, w) => s + w.value, 0);
        if (!total) return empty(el, 'Aucune inscription sur les 12 dernières semaines.');

        const W = Math.max(320, Math.round(el.clientWidth || 720)), H = 230, L = 34, R = 8, T = 22, B = 28;
        const max = niceMax(Math.max(...weeks.map(w => w.value)));
        const plotW = W - L - R, plotH = H - T - B;
        const slot = plotW / weeks.length, bw = Math.min(38, slot - 10);
        const y = v => T + plotH - (v / max) * plotH;
        const peak = weeks.reduce((m, w, i) => (w.value > weeks[m].value ? i : m), 0);
        let svg = '';
        for (let g = 0; g <= 4; g++) {
            const v = max / 4 * g, yy = y(v);
            svg += `<line class="${g ? 'dash-gridline' : 'dash-axis'}" x1="${L}" x2="${W - R}" y1="${yy}" y2="${yy}"/>`;
            svg += `<text x="${L - 8}" y="${yy + 4}" text-anchor="end">${nf.format(v)}</text>`;
        }
        weeks.forEach((w, i) => {
            const x = L + slot * i + (slot - bw) / 2;
            const h = Math.max(0, plotH * w.value / max);
            const date = w.monday.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
            const tip = `<strong>Semaine du ${date}</strong>${w.value} inscription${w.value > 1 ? 's' : ''}`;
            svg += `<g data-tip="${esc(tip)}" tabindex="0" aria-label="Semaine du ${date} : ${w.value} inscriptions">`;
            svg += `<rect class="dash-hit" x="${L + slot * i}" y="${T}" width="${slot}" height="${plotH}"/>`;
            if (h > 0) svg += `<path class="dash-mark" d="${topRounded(x, y(w.value), bw, h, 4)}" fill="var(--series-1)"/>`;
            svg += '</g>';
            if (w.value && (i === peak || i === weeks.length - 1))
                svg += `<text class="dash-value" x="${x + bw / 2}" y="${y(w.value) - 6}" text-anchor="middle">${w.value}</text>`;
            const pas = W < 560 ? 3 : 2;
            if ((weeks.length - 1 - i) % pas === 0)
                svg += `<text x="${x + bw / 2}" y="${H - 8}" text-anchor="middle">${date}</text>`;
        });
        el.innerHTML = `<svg class="dash-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${total} inscriptions sur 12 semaines">${svg}</svg>`;
    }

    // ------------------------------------------------------------------ 2. Comptes (anneau)

    function renderRoles(roles) {
        const el = document.getElementById('chart-roles');
        const parts = [
            ['Candidats', roles.ETUDIANT || 0, 'var(--series-1)'],
            ['Recruteurs', roles.RECRUTEUR || 0, 'var(--series-2)'],
            ['Administrateurs', roles.ADMIN || 0, 'var(--series-3)']
        ];
        const total = parts.reduce((s, p) => s + p[1], 0);
        if (!total) return empty(el, 'Aucun compte.');
        const r = 58, c = 2 * Math.PI * r, gap = parts.filter(p => p[1]).length > 1 ? 2 : 0;
        let offset = 0, arcs = '';
        for (const [label, v, color] of parts) {
            if (!v) continue;
            const len = c * v / total;
            const tip = `<strong>${label}</strong>${nf.format(v)} compte${v > 1 ? 's' : ''} · ${pct(v, total)} %`;
            arcs += `<circle data-tip="${esc(tip)}" class="dash-mark" cx="75" cy="75" r="${r}" fill="none" stroke="${color}" stroke-width="22"
                stroke-dasharray="${Math.max(0, len - gap)} ${c}" stroke-dashoffset="${-offset}" transform="rotate(-90 75 75)"/>`;
            offset += len;
        }
        el.innerHTML = `<div class="dash-donut">
            <svg class="dash-svg" viewBox="0 0 150 150" role="img" aria-label="${total} comptes">
                <circle cx="75" cy="75" r="${r}" fill="none" stroke="var(--dash-grid)" stroke-width="22"/>${arcs}
                <text class="dash-donut-total" x="75" y="78" text-anchor="middle">${nf.format(total)}</text>
                <text x="75" y="96" text-anchor="middle">comptes</text>
            </svg>
            <ul class="dash-legend">${parts.map(([label, v, color]) =>
                `<li><span class="dash-swatch" style="background:${color}" aria-hidden="true"></span>${label} : <strong>${nf.format(v)}</strong>&nbsp;<span style="color:var(--dash-muted)">(${pct(v, total)} %)</span></li>`).join('')}</ul>
        </div>`;
    }

    // ------------------------------------------------------------------ 3. Statuts des candidatures

    const STATUTS = [
        ['ENVOYEE', 'Envoyées'], ['VUE', 'Consultées'], ['ENTRETIEN', 'Entretien'],
        ['ACCEPTEE', 'Acceptées'], ['REFUSEE', 'Refusées'], ['RETIREE', 'Retirées']
    ];

    function renderStatuts(parStatut) {
        const el = document.getElementById('chart-statuts');
        const rows = STATUTS.map(([k, label]) => [label, parStatut?.[k] || 0]);
        const total = rows.reduce((s, r) => s + r[1], 0);
        if (!total) return empty(el, 'Aucune candidature pour le moment.');
        const max = Math.max(...rows.map(r => r[1]));
        el.innerHTML = `<ul class="dash-rows">${rows.map(([label, v]) => `
            <li class="dash-row" data-tip="${esc(`<strong>${label}</strong>${v} candidature${v > 1 ? 's' : ''} · ${pct(v, total)} %`)}">
                <span class="dash-row-label">${label}</span>
                <span class="dash-row-track"><span class="dash-row-bar" style="width:${v / max * 100}%;background:var(--series-1)"></span></span>
                <span class="dash-row-value">${nf.format(v)} <small>${pct(v, total)} %</small></span>
            </li>`).join('')}</ul>`;
    }

    // ------------------------------------------------------------------ 4. Offres par domaine (empilé)

    function renderDomaines(domaines) {
        const el = document.getElementById('chart-domaines');
        const rows = Object.entries(domaines || {})
            .map(([nom, d]) => [nom, d.actives || 0, d.cloturees || 0])
            .filter(r => r[1] + r[2] > 0)
            .sort((a, b) => (b[1] + b[2]) - (a[1] + a[2]) || a[0].localeCompare(b[0], 'fr'))
            .slice(0, 8);
        if (!rows.length) return empty(el, 'Aucune offre publiée.');
        const max = Math.max(...rows.map(r => r[1] + r[2]));
        el.innerHTML = legend([['Actives', 'var(--series-1)'], ['Clôturées', 'var(--series-2)']]) +
            `<ul class="dash-rows">${rows.map(([nom, a, c]) => `
            <li class="dash-row" data-tip="${esc(`<strong>${esc(nom)}</strong>${a} active${a > 1 ? 's' : ''} · ${c} clôturée${c > 1 ? 's' : ''}`)}">
                <span class="dash-row-label" title="${esc(nom)}">${esc(nom)}</span>
                <span class="dash-row-track" style="background:none">
                    ${a ? `<span class="dash-row-bar" style="width:${a / max * 100}%;background:var(--series-1);border-radius:${c ? '0' : '0 4px 4px 0'}"></span>` : ''}
                    ${c ? `<span class="dash-row-bar" style="width:${c / max * 100}%;background:var(--series-2)"></span>` : ''}
                </span>
                <span class="dash-row-value">${a + c}</span>
            </li>`).join('')}</ul>`;
    }

    // ------------------------------------------------------------------ 5. Compétences demandées / possédées

    function renderCompetences(list) {
        const el = document.getElementById('chart-competences');
        const rows = (list || []).filter(c => c.demandees > 0)
            .sort((a, b) => b.demandees - a.demandees || b.possedees - a.possedees).slice(0, 8);
        if (!rows.length) return empty(el, 'Aucune compétence demandée par les offres.');
        const max = Math.max(...rows.map(c => Math.max(c.demandees, c.possedees)));
        el.innerHTML = legend([['Demandée par des offres', 'var(--series-1)'], ['Présente dans des profils', 'var(--series-2)']]) +
            `<ul class="dash-rows">${rows.map(c => {
                const manque = c.demandees - c.possedees;
                const verdict = manque > 0 ? `pénurie de ${manque}` : manque < 0 ? `${-manque} profil(s) en plus` : 'équilibre';
                return `<li class="dash-row" data-tip="${esc(`<strong>${esc(c.nom)}</strong>${c.demandees} offre(s) · ${c.possedees} profil(s) · ${verdict}`)}">
                    <span class="dash-row-label" title="${esc(c.nom)}">${esc(c.nom)}</span>
                    <span class="dash-row-track is-pair">
                        <span class="dash-row-pairtrack"><span class="dash-row-bar" style="display:block;width:${c.demandees / max * 100}%;background:var(--series-1)"></span></span>
                        <span class="dash-row-pairtrack"><span class="dash-row-bar" style="display:block;width:${c.possedees / max * 100}%;background:var(--series-2)"></span></span>
                    </span>
                    <span class="dash-row-value">${c.demandees} <small>/ ${c.possedees}</small></span>
                </li>`;
            }).join('')}</ul>`;
    }

    // ------------------------------------------------------------------ Infobulle commune

    function bindTooltip() {
        const tip = document.getElementById('dash-tooltip');
        const show = (target, x, y) => {
            tip.innerHTML = target.dataset.tip;
            tip.hidden = false;
            const r = tip.getBoundingClientRect();
            tip.style.left = Math.min(window.innerWidth - r.width - 8, Math.max(8, x + 14)) + 'px';
            tip.style.top = Math.max(8, y - r.height - 12) + 'px';
        };
        const hide = () => { tip.hidden = true; };
        document.querySelector('.dash-charts').addEventListener('mousemove', e => {
            const t = e.target.closest('[data-tip]');
            if (t) show(t, e.clientX, e.clientY); else hide();
        });
        document.querySelector('.dash-charts').addEventListener('mouseleave', hide);
        document.querySelector('.dash-charts').addEventListener('focusin', e => {
            const t = e.target.closest('[data-tip]');
            if (!t) return;
            const r = t.getBoundingClientRect();
            show(t, r.left + r.width / 2, r.top);
        });
        document.querySelector('.dash-charts').addEventListener('focusout', hide);
    }

    // ------------------------------------------------------------------ Chargement

    function loadStats() {
        Promise.all([
            fetch('/api/admin/statistiques').then(adminReadJson),
            fetch('/api/admin/signalements/compteur').then(r => (r.ok ? r.json() : null)).catch(() => null)
        ]).then(([stats, sig]) => {
            renderKpis(stats, sig?.enAttente);
            renderInscriptions(stats.inscriptionsParSemaine);
            let attente;
            window.addEventListener('resize', () => { clearTimeout(attente); attente = setTimeout(() => renderInscriptions(stats.inscriptionsParSemaine), 200); });
            renderRoles(stats.utilisateursParRole || {});
            renderStatuts(stats.candidaturesParStatut || {});
            renderDomaines(stats.offresParDomaine);
            renderCompetences(stats.ecartMarche);
            document.getElementById('dash-updated').textContent =
                'Mis à jour à ' + new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
        }).catch(err => {
            console.error('Statistiques indisponibles :', err);
            document.getElementById('kpi-grid').innerHTML = '<p style="color:#dc2626;padding:1rem">Impossible de charger les indicateurs.</p>';
            document.querySelectorAll('.dash-chart-body').forEach(el => empty(el, 'Statistiques indisponibles.'));
        });
    }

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
                        <span class="activity-action">${esc(log.action || log.typeAction || '')}</span>
                        <span class="activity-cible">${esc(log.cible || log.details || '')}</span>
                    </div>`;
                }).join('');
            }).catch(() => {
                document.getElementById('activity-list').innerHTML = '<div class="activity-empty">Impossible de charger l\'activité.</div>';
            });
    }

    bindTooltip();
    loadStats();
    loadActivity();
})();
