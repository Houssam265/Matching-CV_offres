'use strict';

/*
 * Rubrique « Certifications » de Mon compte : organisme, dates, justificatif et compétences associées.
 * Une certification en cours de validité sur une compétence approuvée renforce le score de matching.
 */
document.addEventListener('DOMContentLoaded', () => {
    const root = document.getElementById('ds-cert');
    const user = window.MatchingCVSession?.read();
    if (!root || !user || user.role !== 'ETUDIANT') return;

    const listEl = document.getElementById('cert-list');
    const countEl = document.getElementById('cnt-cert');
    const alertEl = document.getElementById('al-cert');
    const form = document.getElementById('cert-form');
    const addBtn = document.getElementById('btn-add-cert');
    const skillInput = document.getElementById('cert-skill-input');
    const skillList = document.getElementById('cert-skill-options');
    const chipsEl = document.getElementById('cert-skill-chips');

    let certs = [];
    let catalogue = [];
    let editing = null;      // id de la certification modifiée (null = création)
    let selected = [];       // [{id, nom}]

    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const mois = iso => iso ? new Date(iso + 'T00:00:00').toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }) : '';
    function say(msg, ok = false) {
        alertEl.textContent = msg;
        alertEl.className = 'alert' + (msg ? (ok ? ' ok show' : ' err show') : '');
    }
    async function api(url, options = {}) {
        const r = await fetch(url, options);
        const text = await r.text();
        const body = text ? JSON.parse(text) : null;
        if (!r.ok) throw new Error(body?.message || 'Opération impossible pour le moment. Réessayez.');
        return body;
    }

    function render() {
        countEl.textContent = String(certs.length);
        if (!certs.length) {
            listEl.innerHTML = '<p class="cert-empty">Aucune certification. Ajoutez celles que vous avez obtenues (cours en ligne, certifications éditeur, TOEIC…) : elles renforcent les compétences associées.</p>';
            return;
        }
        listEl.innerHTML = certs.map(c => `<article class="cert-card${c.valide ? '' : ' is-expired'}">
            <div class="cert-main">
                <h3>${esc(c.nom)}</h3>
                <p class="cert-org">${esc(c.organisme)} · obtenue en ${esc(mois(c.dateObtention))}${c.dateExpiration ? ` · ${c.valide ? 'valable jusqu’en' : 'expirée depuis'} ${esc(mois(c.dateExpiration))}` : ''}</p>
                ${c.identifiant ? `<p class="cert-meta">Identifiant : ${esc(c.identifiant)}</p>` : ''}
                ${c.competences.length ? `<p class="cert-skills">${c.competences.map(k => `<span class="ctag${k.statut === 'EN_ATTENTE' ? ' pend' : ''}" title="${k.statut === 'EN_ATTENTE' ? 'En attente de validation du catalogue : ne compte pas encore' : 'Compétence approuvée'}">${esc(k.nom)}</span>`).join('')}</p>` : '<p class="cert-meta">Aucune compétence associée.</p>'}
                ${c.valide ? '' : '<p class="cert-warn">Expirée : elle n’est plus prise en compte dans le matching.</p>'}
            </div>
            <div class="cert-side">
                ${c.urlVerification ? `<a class="cert-link" href="${esc(c.urlVerification)}" target="_blank" rel="noopener noreferrer">Vérifier en ligne</a>` : ''}
                ${c.justificatif
                    ? `<a class="cert-link" href="/api/account/certifications/${c.id}/justificatif" target="_blank" rel="noopener">Justificatif</a>
                       <button type="button" class="cert-mini" data-rm-proof="${c.id}">Retirer le justificatif</button>`
                    : `<label class="cert-mini cert-upload">Joindre un justificatif<input type="file" accept="application/pdf,image/jpeg,image/png" data-proof="${c.id}" hidden></label>`}
                <button type="button" class="cert-mini" data-edit="${c.id}">Modifier</button>
                <button type="button" class="cert-mini danger" data-del="${c.id}">Supprimer</button>
            </div>
        </article>`).join('');
    }

    function renderChips() {
        chipsEl.innerHTML = selected.map(k => `<span class="ctag">${esc(k.nom)}<button type="button" data-rm-skill="${k.id}" aria-label="Retirer ${esc(k.nom)}">×</button></span>`).join('');
    }

    function addSkillFromInput() {
        const name = skillInput.value.trim().toLocaleLowerCase('fr');
        if (!name) return;
        const comp = catalogue.find(k => k.nom.toLocaleLowerCase('fr') === name);
        if (!comp) { say('Choisissez une compétence du catalogue (proposez-la d’abord depuis « Mes compétences » si elle n’existe pas).'); return; }
        if (!selected.some(k => k.id === comp.id)) selected.push({ id: comp.id, nom: comp.nom });
        skillInput.value = '';
        say('');
        renderChips();
    }

    function openForm(cert) {
        editing = cert ? cert.id : null;
        form.reset();
        selected = cert ? cert.competences.map(k => ({ id: k.id, nom: k.nom })) : [];
        if (cert) {
            form.nom.value = cert.nom; form.organisme.value = cert.organisme;
            form.dateObtention.value = cert.dateObtention || ''; form.dateExpiration.value = cert.dateExpiration || '';
            form.identifiant.value = cert.identifiant || ''; form.urlVerification.value = cert.urlVerification || '';
        }
        form.dateObtention.max = new Date().toISOString().slice(0, 10);
        document.getElementById('cert-form-title').textContent = cert ? 'Modifier la certification' : 'Nouvelle certification';
        renderChips();
        form.classList.add('show');
        addBtn.hidden = true;
        form.nom.focus();
    }
    function closeForm() { form.classList.remove('show'); addBtn.hidden = false; editing = null; say(''); }

    async function load() {
        try {
            [certs, catalogue] = await Promise.all([
                api('/api/account/certifications'),
                api('/api/competences').then(list => (list || []).filter(k => k.statut !== 'REJETEE')).catch(() => [])
            ]);
            skillList.innerHTML = catalogue.map(k => `<option value="${esc(k.nom)}"></option>`).join('');
            render();
        } catch (e) { say(e.message); }
    }

    addBtn.addEventListener('click', () => openForm(null));
    document.getElementById('cert-cancel').addEventListener('click', closeForm);
    document.getElementById('cert-skill-add').addEventListener('click', addSkillFromInput);
    skillInput.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); addSkillFromInput(); } });
    skillInput.addEventListener('change', addSkillFromInput);
    chipsEl.addEventListener('click', e => {
        const b = e.target.closest('[data-rm-skill]');
        if (b) { selected = selected.filter(k => String(k.id) !== b.dataset.rmSkill); renderChips(); }
    });

    form.addEventListener('submit', async e => {
        e.preventDefault();
        const payload = {
            nom: form.nom.value.trim(), organisme: form.organisme.value.trim(),
            dateObtention: form.dateObtention.value || null, dateExpiration: form.dateExpiration.value || null,
            identifiant: form.identifiant.value.trim() || null, urlVerification: form.urlVerification.value.trim(),
            competenceIds: selected.map(k => k.id)
        };
        if (!payload.nom || !payload.organisme || !payload.dateObtention) { say('Renseignez le nom, l’organisme et la date d’obtention.'); return; }
        const save = form.querySelector('button[type="submit"]');
        save.disabled = true;
        try {
            const saved = await api(editing ? `/api/account/certifications/${editing}` : '/api/account/certifications', {
                method: editing ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload)
            });
            const file = form.justificatif.files[0];
            let final = saved;
            if (file) {
                const fd = new FormData(); fd.append('file', file);
                final = await api(`/api/account/certifications/${saved.id}/justificatif`, { method: 'POST', body: fd });
            }
            certs = editing ? certs.map(c => c.id === final.id ? final : c) : [final, ...certs];
            certs.sort((a, b) => String(b.dateObtention).localeCompare(String(a.dateObtention)));
            closeForm();
            render();
            say(editing ? 'Certification mise à jour.' : 'Certification ajoutée.', true);
        } catch (err) { say(err.message); }
        finally { save.disabled = false; }
    });

    listEl.addEventListener('click', async e => {
        const edit = e.target.closest('[data-edit]');
        if (edit) { openForm(certs.find(c => String(c.id) === edit.dataset.edit)); return; }
        const del = e.target.closest('[data-del]');
        if (del) {
            const c = certs.find(x => String(x.id) === del.dataset.del);
            if (!window.confirm(`Supprimer la certification « ${c?.nom} » ?`)) return;
            try { await api(`/api/account/certifications/${del.dataset.del}`, { method: 'DELETE' }); certs = certs.filter(x => x !== c); render(); say('Certification supprimée.', true); }
            catch (err) { say(err.message); }
            return;
        }
        const rm = e.target.closest('[data-rm-proof]');
        if (rm) {
            try { const u = await api(`/api/account/certifications/${rm.dataset.rmProof}/justificatif`, { method: 'DELETE' }); certs = certs.map(c => c.id === u.id ? u : c); render(); }
            catch (err) { say(err.message); }
        }
    });
    listEl.addEventListener('change', async e => {
        const input = e.target.closest('[data-proof]');
        if (!input || !input.files[0]) return;
        const fd = new FormData(); fd.append('file', input.files[0]);
        try { const u = await api(`/api/account/certifications/${input.dataset.proof}/justificatif`, { method: 'POST', body: fd }); certs = certs.map(c => c.id === u.id ? u : c); render(); say('Justificatif joint.', true); }
        catch (err) { say(err.message); }
    });

    load();
});
