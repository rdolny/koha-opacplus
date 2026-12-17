/* =====================================================================
 * OPAC+  —  tryb dodatkowych narzędzi dla Koha OPAC (testowane pod 25.11)
 * Wklej CAŁOŚĆ do preferencji systemowej OPACUserJS.
 *
 * Architektura:
 *   OpacPlus.register({ id, name, description, pages, enable, disable })
 *     id          – unikalny identyfikator (a-z, 0-9, -)
 *     name        – nazwa widoczna w panelu
 *     description – krótki opis (opcjonalnie)
 *     pages       – tablica id elementu <body> (np. ['opac-detail']) lub '*'
 *     enable()    – uruchamia dodatek (dodaje elementy, nasłuchy)
 *     disable()   – sprząta po dodatku (musi cofnąć wszystko z enable)
 *
 * Stan zapisywany jest w localStorage przeglądarki czytelnika:
 *   opacplus.on      – "1" gdy tryb narzędzi jest włączony
 *   opacplus.addons  – JSON { idDodatku: false } dla dodatków wyłączonych ręcznie
 * Gdy tryb jest wyłączony, żaden dodatek nie jest uruchamiany: OPAC działa standardowo.
 *
 * Język: teksty są po polsku, gdy <html lang> OPAC-a zaczyna się od „pl”,
 * w każdym innym języku po angielsku. Dodatki używają OpacPlus.t('pl', 'en').
 * ===================================================================== */
(function () {
    'use strict';

    if (window.OpacPlus) { return; } // ochrona przed podwójnym wklejeniem

    var KEY_ON = 'opacplus.on';
    var KEY_ADDONS = 'opacplus.addons';
    var ROOT_CLASS = 'opacplus-on';

    /* ---------- język: polski dla pl, angielski dla pozostałych ---------- */
    var LANG = /^pl(-|_|$)/i.test(document.documentElement.getAttribute('lang') || '') ? 'pl' : 'en';
    function t(pl, en) { return LANG === 'pl' ? pl : en; }

    /* ---------- bezpieczny dostęp do localStorage ---------- */
    var store = {
        get: function (k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } },
        set: function (k, v) { try { window.localStorage.setItem(k, v); } catch (e) { /* tryb prywatny itp. */ } }
    };

    function readAddonPrefs() {
        try { return JSON.parse(store.get(KEY_ADDONS) || '{}') || {}; } catch (e) { return {}; }
    }

    /* Dodatki scalone w jeden: nowy jest wyłączony tylko wtedy, gdy czytelnik
     * wyłączył wszystkie dawne. Stare klucze są usuwane z ustawień. */
    var MERGED = {
        facetpanel: ['facetwidth', 'facetcollapse', 'facetactivefirst']
    };
    function migratePrefs(p) {
        var changed = false;
        Object.keys(MERGED).forEach(function (id) {
            var old = MERGED[id];
            if (!old.some(function (k) { return k in p; })) { return; }
            var allOff = old.every(function (k) { return p[k] === false; });
            old.forEach(function (k) { delete p[k]; });
            if (allOff && !(id in p)) { p[id] = false; }
            changed = true;
        });
        if (changed) { store.set(KEY_ADDONS, JSON.stringify(p)); }
        return p;
    }

    var addons = [];          // zarejestrowane dodatki
    var active = {};          // id -> true, gdy enable() już wywołane
    var prefs = migratePrefs(readAddonPrefs());
    var isOn = store.get(KEY_ON) === '1';
    var ready = false;
    var ui = {};

    function pageId() { return (document.body && document.body.id) || ''; }

    function appliesHere(addon) {
        if (!addon.pages || addon.pages === '*') { return true; }
        return addon.pages.indexOf(pageId()) !== -1;
    }

    function addonWanted(addon) {
        return isOn && prefs[addon.id] !== false && appliesHere(addon);
    }

    function safeCall(addon, fn) {
        try { if (typeof addon[fn] === 'function') { addon[fn](); } }
        catch (e) { if (window.console) { console.error('[OPAC+] ' + addon.id + '.' + fn + ':', e); } }
    }

    /* Uruchamia lub zatrzymuje dodatki tak, by zgadzały się ze stanem. */
    function sync() {
        if (!ready) { return; }
        document.documentElement.classList.toggle(ROOT_CLASS, isOn);
        addons.forEach(function (a) {
            var want = addonWanted(a);
            if (want && !active[a.id]) { safeCall(a, 'enable'); active[a.id] = true; }
            if (!want && active[a.id]) { safeCall(a, 'disable'); delete active[a.id]; }
        });
        renderUI();
        try { document.dispatchEvent(new CustomEvent('opacplus:change', { detail: { on: isOn } })); } catch (e) { }
    }

    /* ---------- publiczne API ---------- */
    var api = {
        version: '0.4.0',
        register: function (addon) {
            if (!addon || !addon.id) { return; }
            if (addons.some(function (a) { return a.id === addon.id; })) { return; }
            addons.push(addon);
            if (ready) { buildAddonList(); sync(); }
        },
        isOn: function () { return isOn; },
        setOn: function (on) {
            isOn = !!on;
            store.set(KEY_ON, isOn ? '1' : '0');
            sync();
        },
        toggle: function () { api.setOn(!isOn); },
        setAddon: function (id, on) {
            if (on) { delete prefs[id]; } else { prefs[id] = false; }
            store.set(KEY_ADDONS, JSON.stringify(prefs));
            sync();
        },
        list: function () { return addons.slice(); },
        lang: LANG,    // 'pl' albo 'en'
        t: t,          // t('tekst polski', 'English text')
        store: store   // get/set w localStorage dla dodatków
    };
    window.OpacPlus = api;

    /* ---------- interfejs: przełącznik + panel dodatków ---------- */
    function el(tag, attrs, text) {
        var n = document.createElement(tag);
        Object.keys(attrs || {}).forEach(function (k) { n.setAttribute(k, attrs[k]); });
        if (text) { n.textContent = text; }
        return n;
    }

    function buildUI() {
        var wrap = el('div', { id: 'opacplus', 'class': 'opacplus' });

        var sw = el('button', {
            type: 'button', id: 'opacplus-switch', 'class': 'opacplus-switch',
            role: 'switch', 'aria-checked': 'false',
            title: t('Włącz lub wyłącz dodatkowe narzędzia OPAC', 'Turn extra OPAC tools on or off')
        });
        sw.appendChild(el('span', { 'class': 'opacplus-track', 'aria-hidden': 'true' }));
        sw.appendChild(el('span', { 'class': 'opacplus-label' }, t('Narzędzia', 'Tools')));
        sw.addEventListener('click', api.toggle);

        var more = el('button', {
            type: 'button', 'class': 'opacplus-more', 'aria-expanded': 'false',
            'aria-controls': 'opacplus-panel', title: t('Wybierz narzędzia', 'Choose tools')
        }, '⚙');
        more.appendChild(el('span', { 'class': 'visually-hidden' }, ' ' + t('Wybierz narzędzia', 'Choose tools')));

        var panel = el('div', { id: 'opacplus-panel', 'class': 'opacplus-panel', hidden: 'hidden' });
        panel.appendChild(el('p', { 'class': 'opacplus-panel-title' }, t('Dostępne narzędzia', 'Available tools')));
        var list = el('ul', { 'class': 'opacplus-list' });
        panel.appendChild(list);

        more.addEventListener('click', function () {
            var open = panel.hasAttribute('hidden');
            if (open) { panel.removeAttribute('hidden'); } else { panel.setAttribute('hidden', 'hidden'); }
            more.setAttribute('aria-expanded', open ? 'true' : 'false');
        });
        document.addEventListener('keydown', function (e) {
            if (e.key === 'Escape' && !panel.hasAttribute('hidden')) {
                panel.setAttribute('hidden', 'hidden');
                more.setAttribute('aria-expanded', 'false');
                more.focus();
            }
        });

        wrap.appendChild(sw);
        wrap.appendChild(more);
        wrap.appendChild(panel);
        document.body.appendChild(wrap);

        ui = { wrap: wrap, sw: sw, list: list };
        buildAddonList();
    }

    function buildAddonList() {
        if (!ui.list) { return; }
        ui.list.innerHTML = '';
        addons.forEach(function (a) {
            var li = el('li');
            var id = 'opacplus-cb-' + a.id;
            var cb = el('input', { type: 'checkbox', id: id, 'data-addon': a.id });
            cb.addEventListener('change', function () { api.setAddon(a.id, cb.checked); });
            var lab = el('label', { 'for': id }, a.name || a.id);
            li.appendChild(cb);
            li.appendChild(lab);
            if (a.description) { li.appendChild(el('small', {}, a.description)); }
            if (!appliesHere(a)) {
                li.className = 'opacplus-elsewhere';
                li.title = t('Działa na innych stronach katalogu', 'Works on other catalog pages');
                lab.setAttribute('data-note', t(' (inne strony)', ' (other pages)'));
            }
            ui.list.appendChild(li);
        });
    }

    function renderUI() {
        if (!ui.sw) { return; }
        ui.sw.setAttribute('aria-checked', isOn ? 'true' : 'false');
        ui.wrap.classList.toggle('is-on', isOn);
        Array.prototype.forEach.call(ui.list.querySelectorAll('input[data-addon]'), function (cb) {
            cb.checked = prefs[cb.getAttribute('data-addon')] !== false;
            cb.disabled = !isOn;
        });
    }

    function init() {
        ready = true;
        buildUI();
        sync();
    }

    // Wczesne ustawienie klasy, by style trybu nie "mrugały" przy ładowaniu.
    if (isOn) { document.documentElement.classList.add(ROOT_CLASS); }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();


/* =====================================================================
 * DODATKI — każdy w osobnym bloku. Nowy dodatek = nowe OpacPlus.register().
 * ===================================================================== */

/* --- Dodatek: panel faset (lista wyników) ----------------------------
 * Trzy usprawnienia panelu faset w jednym dodatku:
 *  1. Szerokość: strzałki po obu stronach nagłówka „Dostosuj wyszukiwanie”
 *     (#search-facets h2) zmieniają klasy siatki Bootstrapa: kolumna faset
 *     col-lg-N, wyniki col-lg-(12-N). Zakres N: 2–10, domyślnie 2. Wartość
 *     w localStorage (ten sam klucz co we wcześniejszym skrypcie, więc
 *     dotychczasowe ustawienie czytelników zostaje).
 *  2. Rozwiń / zwiń: linki „Rozwiń wszystkie | Zwiń wszystkie” na górze listy
 *     faset (klasy Bootstrapa .facet-collapse (.show) i .facet-toggle).
 *  3. Aktywne na górze: grupy faset użyte do zawężenia wyników idą na początek
 *     listy, pod linkami rozwiń/zwiń i dodatkowymi filtrami (#search-filters).
 *     Pozostałe grupy zachowują kolejność ustaloną przez administratora.
 *     Aktywna grupa = zawiera .facet-label-selected albo jej pole jest użyte
 *     w adresie jako alternatywa (limit=mc-pole:…) lub wykluczenie
 *     (limit=-pole:…); dostępność = zawiera <strong> („Pokazuj tylko rekordy
 *     z dostępnymi egzemplarzami”).
 * Części są niezależne: gdy jednej brakuje elementu strony, pozostałe działają.
 */
(function () {
    var ID = 'facetpanel';
    var t = OpacPlus.t;

    /* ---- 1. szerokość panelu faset ---- */
    var width = (function () {
        var KEY = 'koha_opac_facet_width';
        var DEF = 2, MIN = 2, MAX = 10;
        var RE = /(^|\s)col-lg-\d+(?=\s|$)/g;
        var side, main, h2, btnL, btnR, origSide, origMain;

        function getW() {
            var v = parseInt(OpacPlus.store.get(KEY), 10);
            return isNaN(v) ? DEF : Math.min(MAX, Math.max(MIN, v));
        }
        function setCol(node, n) {
            node.className = (node.className.replace(RE, ' ') + ' col-lg-' + n).replace(/\s+/g, ' ').trim();
        }
        function apply(w) {
            setCol(side, w);
            setCol(main, 12 - w);
            btnL.disabled = w <= MIN;
            btnR.disabled = w >= MAX;
            btnL.title = t('Zwęź panel faset (teraz ', 'Narrow the facet panel (now ') + w + '/12)';
            btnR.title = t('Poszerz panel faset (teraz ', 'Widen the facet panel (now ') + w + '/12)';
        }
        function change(d) {
            var w = Math.min(MAX, Math.max(MIN, getW() + d));
            OpacPlus.store.set(KEY, String(w));
            apply(w);
        }
        function mkBtn(cls, label, sym, d) {
            var b = document.createElement('button');
            b.type = 'button';
            b.className = 'opacplus-fw-btn ' + cls;
            b.setAttribute('aria-label', label);
            b.textContent = sym;
            b.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); change(d); });
            return b;
        }

        return {
            enable: function () {
                var fc = document.getElementById('facetcontainer');
                side = fc && fc.closest('[class*="col-lg-"]');
                main = document.querySelector('.maincontent');
                h2 = document.querySelector('#search-facets h2');
                if (!side || !main || !h2) { side = main = h2 = null; return; }

                origSide = side.className;
                origMain = main.className;
                h2.classList.add('opacplus-fw-h2');
                btnL = mkBtn('opacplus-fw-left', t('Zwęź panel faset', 'Narrow the facet panel'), '◀', -1);
                btnR = mkBtn('opacplus-fw-right', t('Poszerz panel faset', 'Widen the facet panel'), '▶', +1);
                h2.insertBefore(btnL, h2.firstChild);
                h2.appendChild(btnR);
                apply(getW());
            },
            disable: function () {
                if (!side) { return; }
                side.className = origSide;
                main.className = origMain;
                h2.classList.remove('opacplus-fw-h2');
                [btnL, btnR].forEach(function (b) { if (b && b.parentNode) { b.parentNode.removeChild(b); } });
                side = main = h2 = btnL = btnR = null;
            }
        };
    })();

    /* ---- 2. rozwiń / zwiń wszystkie ---- */
    var collapse = (function () {
        var box;
        function setAll(open) {
            Array.prototype.forEach.call(document.querySelectorAll('#search-facets .facet-collapse'), function (n) {
                n.classList.toggle('show', open);
            });
            Array.prototype.forEach.call(document.querySelectorAll('#search-facets .facet-toggle'), function (t) {
                t.setAttribute('aria-expanded', open ? 'true' : 'false');
                t.classList.toggle('collapsed', !open);
            });
        }
        function link(text, open) {
            var a = document.createElement('a');
            a.href = '#';
            a.className = 'btn btn-link btn-sm p-0 text-decoration-none';
            a.textContent = text;
            a.addEventListener('click', function (e) { e.preventDefault(); setAll(open); });
            return a;
        }

        return {
            enable: function () {
                var list = document.querySelector('#search-facets ul.menu-collapse');
                if (!list) { return; }
                box = document.createElement('li');
                box.className = 'opacplus-facet-actions opacplus-fixed facet-global-actions mb-2 ms-2';
                var sep = document.createElement('span');
                sep.className = 'text-muted mx-1';
                sep.textContent = '|';
                box.appendChild(link(t('Rozwiń wszystkie', 'Expand all'), true));
                box.appendChild(sep);
                box.appendChild(link(t('Zwiń wszystkie', 'Collapse all'), false));
                list.insertBefore(box, list.firstChild);
            },
            disable: function () {
                if (box && box.parentNode) { box.parentNode.removeChild(box); }
                box = null;
            }
        };
    })();

    /* ---- 3. aktywne fasety na górze ---- */
    var activeFirst = (function () {
        var list, original;

        function isFixed(li) {
            return li.id === 'search-filters' || li.classList.contains('opacplus-fixed');
        }
        function isActive(li) {
            if (li.id === 'availability_facet') { return !!li.querySelector('.facet-collapse strong'); }
            if (li.querySelector('.facet-label-selected')) { return true; }
            // pole użyte w alternatywie (mc-pole:…) lub wykluczeniu (-pole:…)
            var field = li.id.replace(/_id$/, '');
            return new URL(window.location.href).searchParams.getAll('limit').some(function (l) {
                var m = l.match(/^(?:mc-|-)([\w-]+)(?:,[\w-]+)*:/);
                return m && m[1] === field;
            });
        }
        function groups() {
            return Array.prototype.filter.call(list.children, function (n) {
                return n.tagName === 'LI' && !isFixed(n);
            });
        }

        return {
            enable: function () {
                list = document.querySelector('#search-facets ul.menu-collapse');
                if (!list) { return; }
                original = groups();
                var active = original.filter(isActive);
                var rest = original.filter(function (li) { return !isActive(li); });
                active.concat(rest).forEach(function (li) { list.appendChild(li); });
                active.forEach(function (li) { li.classList.add('opacplus-facet-active'); });
            },
            disable: function () {
                if (!list || !original) { return; }
                original.forEach(function (li) {
                    li.classList.remove('opacplus-facet-active');
                    if (li.parentNode === list) { list.appendChild(li); }
                });
                list = original = null;
            }
        };
    })();

    // Kolejność ma znaczenie: linki rozwiń/zwiń muszą być na liście, zanim
    // grupy zostaną przestawione. Wyłączanie w odwrotnej kolejności.
    var parts = [width, collapse, activeFirst];
    function run(fn, list) {
        list.forEach(function (p) {
            try { p[fn](); }
            catch (e) { if (window.console) { console.error('[OPAC+] ' + ID + '.' + fn + ':', e); } }
        });
    }

    OpacPlus.register({
        id: ID,
        name: t('Panel faset', 'Facet panel'),
        description: t('Szerokość panelu (strzałki ◀ ▶), linki „Rozwiń / Zwiń wszystkie” i aktywne fasety na górze listy',
            'Panel width (◀ ▶ arrows), “Expand / Collapse all” links and active facets at the top of the list'),
        pages: ['results'],
        enable: function () { run('enable', parts); },
        disable: function () { run('disable', parts.slice().reverse()); }
    });
})();

/* --- Dodatek: fasety wykluczające (Elasticsearch) -------------------
 * Przy każdej wartości fasety dodaje przycisk „−”, który pokazuje wyniki
 * BEZ tej wartości. Zwykły link fasety dokłada limit=pole:wartość, a ten
 * dokłada limit=-pole:wartość. Koha 25.11 z ES zamienia go na zapytanie
 * -pole:("wartość"), czyli wykluczenie. Uwaga: zapis limit=pole:-wartość
 * NIE działa, bo Koha ujmuje wartość w cudzysłów: pole:("-wartość").
 * Aktywne wykluczenia pokazuje osobna sekcja „Wykluczone” z przyciskiem
 * usunięcia. Etykiety wykluczonych wartości zapamiętuje localStorage,
 * bo po wykluczeniu wartość znika z faset (nie ma jej w wynikach).
 * Wymaga Elasticsearch; na Zebrze nie działa.
 */
(function () {
    var KEY = 'opacplus.excludelabels';
    var t = OpacPlus.t;
    var added = [], box;

    function labels() {
        try { return JSON.parse(OpacPlus.store.get(KEY) || '{}') || {}; } catch (e) { return {}; }
    }
    function saveLabel(limit, group, value) {
        var l = labels();
        delete l[limit];
        l[limit] = { g: group, v: value };
        var keys = Object.keys(l);
        while (keys.length > 100) { delete l[keys.shift()]; }
        OpacPlus.store.set(KEY, JSON.stringify(l));
    }
    function groupLabel(li) {
        var t = li.querySelector('.facet-toggle, .facet-static, h3, h4');
        return t ? t.textContent.trim() : '';
    }
    function isExcl(v) { return /^-[\w,-]+:/.test(v); }

    /* Z linku fasety (…&limit=pole:wartość na końcu) robi link wykluczający. */
    function excludeUrl(href) {
        var u = new URL(href, window.location.href);
        var p = u.searchParams, lims = p.getAll('limit');
        var last = lims.pop();
        if (!last || isExcl(last) || !/^[\w,-]+:/.test(last) || /^(search_filter|available|kw)\b/.test(last)) { return null; }
        p.delete('limit');
        lims.forEach(function (l) { p.append('limit', l); });
        p.append('limit', '-' + last);
        return { url: u.pathname + '?' + p.toString(), limit: '-' + last };
    }
    function removeUrl(limit) {
        var u = new URL(window.location.href);
        var p = u.searchParams, lims = p.getAll('limit');
        p.delete('limit');
        p.delete('offset');
        lims.forEach(function (l) { if (l !== limit) { p.append('limit', l); } });
        return u.pathname + '?' + p.toString();
    }

    function addButtons() {
        var groups = document.querySelectorAll('#search-facets ul.menu-collapse > li[id$="_id"]');
        Array.prototype.forEach.call(groups, function (li) {
            var g = groupLabel(li);
            Array.prototype.forEach.call(li.querySelectorAll('.facet-label:not(.facet-label-selected) > a'), function (a) {
                var ex = excludeUrl(a.getAttribute('href'));
                if (!ex) { return; }
                var v = a.textContent.trim();
                var b = document.createElement('a');
                b.href = ex.url;
                b.className = 'opacplus-exclude';
                b.textContent = '−';
                b.title = t('Wyklucz: ', 'Exclude: ') + v;
                b.setAttribute('aria-label', t('Wyklucz ', 'Exclude ') + (g ? g + ': ' : '') + v);
                b.addEventListener('click', function () { saveLabel(ex.limit, g, v); });
                var row = a.closest('li');
                row.appendChild(b);
                added.push(b);
            });
        });
    }

    function addExcludedBox() {
        var list = document.querySelector('#search-facets ul.menu-collapse');
        var current = new URL(window.location.href).searchParams.getAll('limit').filter(isExcl);
        if (!list || !current.length) { return; }
        var l = labels();
        box = document.createElement('li');
        box.className = 'opacplus-excluded opacplus-fixed';
        var h = document.createElement('span');
        h.className = 'opacplus-excluded-title';
        h.textContent = t('Wykluczone', 'Excluded');
        box.appendChild(h);
        var ul = document.createElement('ul');
        current.forEach(function (lim) {
            var raw = lim.slice(1), i = raw.indexOf(':');
            var info = l[lim] || { g: raw.slice(0, i), v: raw.slice(i + 1) };
            var item = document.createElement('li');
            var lab = document.createElement('span');
            lab.className = 'facet-label';
            lab.textContent = (info.g ? info.g + ': ' : '') + info.v + ' ';
            var x = document.createElement('a');
            x.href = removeUrl(lim);
            x.title = t('Usuń wykluczenie: ', 'Remove exclusion: ') + info.v;
            x.innerHTML = '<span class="badge facet-remove">x</span>';
            lab.appendChild(x);
            item.appendChild(lab);
            ul.appendChild(item);
        });
        box.appendChild(ul);
        // pod linkami rozwiń/zwiń i dodatkowymi filtrami, nad resztą faset
        var after = null;
        Array.prototype.forEach.call(list.children, function (n) {
            if (n.id === 'search-filters' || n.classList.contains('opacplus-facet-actions')) { after = n; }
        });
        list.insertBefore(box, after ? after.nextSibling : list.firstChild);
    }

    OpacPlus.register({
        id: 'facetexclude',
        name: t('Fasety wykluczające', 'Exclude facets'),
        description: t('Przycisk „−” przy wartości fasety pokazuje wyniki bez tej wartości',
            'The “−” button next to a facet value shows results without that value'),
        pages: ['results'],
        enable: function () { addButtons(); addExcludedBox(); },
        disable: function () {
            added.forEach(function (b) { if (b.parentNode) { b.parentNode.removeChild(b); } });
            added = [];
            if (box && box.parentNode) { box.parentNode.removeChild(box); }
            box = null;
        }
    });
})();

/* --- Dodatek: fasety łączone przez LUB (Elasticsearch) --------------
 * Zielone pole przed wartością fasety zaznacza ją do alternatywy.
 * Przycisk „Zastosuj wybrane (LUB)” dokłada limity limit=mc-pole:wartość.
 * Koha 25.11 łączy limity mc- tego samego pola przez OR:
 *   mc-ccode:A + mc-ccode:B  ->  ccode:(("A") OR ("B"))
 * (ten sam mechanizm Koha używa w wyszukiwaniu zaawansowanym dla typów).
 * Różne pola są łączone przez AND. Odznaczenie zaznaczonej wartości
 * i „Zastosuj” usuwa ją z alternatywy. Aktywne alternatywy pokazuje
 * sekcja „Dowolna z (LUB)” z przyciskiem usunięcia każdej wartości.
 */
(function () {
    var LKEY = 'opacplus.excludelabels';   // wspólny słownik etykiet (wykluczenia + LUB)
    var MC = /^mc-([\w-]+)(?:,[\w-]+)*:(.*)$/;
    var t = OpacPlus.t;
    var APPLY = t('Zastosuj wybrane (LUB)', 'Apply selected (OR)');
    var boxes = [], bar, section;

    function labels() {
        try { return JSON.parse(OpacPlus.store.get(LKEY) || '{}') || {}; } catch (e) { return {}; }
    }
    function saveLabels(items) {
        var l = labels();
        items.forEach(function (it) { delete l[it.limit]; l[it.limit] = { g: it.g, v: it.v }; });
        var keys = Object.keys(l);
        while (keys.length > 200) { delete l[keys.shift()]; }
        OpacPlus.store.set(LKEY, JSON.stringify(l));
    }
    function key(field, value) { return field + ':' + value; }
    function currentMc() {
        var out = {};
        new URL(window.location.href).searchParams.getAll('limit').forEach(function (l) {
            var m = l.match(MC);
            if (m) { out[key(m[1], m[2])] = l; }
        });
        return out;
    }
    function groupLabel(li) {
        var t = li.querySelector('.facet-toggle, .facet-static, h3, h4');
        return t ? t.textContent.trim() : '';
    }
    function buildUrl(addList, removeKeys) {
        var u = new URL(window.location.href), p = u.searchParams, lims = p.getAll('limit');
        p.delete('limit'); p.delete('offset');
        lims.forEach(function (l) {
            var m = l.match(MC);
            if (!(m && removeKeys.indexOf(key(m[1], m[2])) !== -1)) { p.append('limit', l); }
        });
        addList.forEach(function (l) { p.append('limit', l); });
        return u.pathname + '?' + p.toString();
    }

    function updateBar() {
        var mc = currentMc();
        var n = boxes.filter(function (b) { return b.cb.checked !== !!mc[b.k]; }).length;
        bar.hidden = !n;
        bar.querySelector('.btn-success').textContent = APPLY + (n ? ' · ' + n : '');
    }
    function apply() {
        var mc = currentMc(), add = [], remove = [], lab = [];
        boxes.forEach(function (b) {
            if (b.cb.checked && !mc[b.k]) {
                add.push('mc-' + b.k);
                lab.push({ limit: 'mc-' + b.k, g: b.g, v: b.v });
            }
            if (!b.cb.checked && mc[b.k]) { remove.push(b.k); }
        });
        saveLabels(lab);
        window.location.href = buildUrl(add, remove);
    }

    function addCheckboxes() {
        var mc = currentMc();
        var groups = document.querySelectorAll('#search-facets ul.menu-collapse > li[id$="_id"]');
        Array.prototype.forEach.call(groups, function (li) {
            var g = groupLabel(li);
            Array.prototype.forEach.call(li.querySelectorAll('.facet-label:not(.facet-label-selected) > a'), function (a) {
                var u = new URL(a.getAttribute('href'), window.location.href);
                var last = u.searchParams.getAll('limit').pop() || '';
                var m = last.match(/^([\w-]+)(?:,[\w-]+)*:(.*)$/);
                if (!m || /^(search_filter|available|kw|mc-)/.test(last) || last.charAt(0) === '-') { return; }
                var k = key(m[1], m[2]), v = a.textContent.trim();
                var cb = document.createElement('input');
                cb.type = 'checkbox';
                cb.className = 'opacplus-or';
                cb.checked = !!mc[k];
                cb.title = t('Zaznacz, aby połączyć przez LUB: ', 'Select to combine with OR: ') + v;
                cb.setAttribute('aria-label', t('Dodaj do alternatywy (LUB) ', 'Add to OR group ') + (g ? g + ': ' : '') + v);
                cb.addEventListener('change', updateBar);
                var row = a.closest('li');
                row.insertBefore(cb, row.firstChild);
                boxes.push({ cb: cb, k: k, g: g, v: v });
            });
        });
    }

    function addBar(list) {
        bar = document.createElement('li');
        bar.className = 'opacplus-or-bar opacplus-fixed';
        bar.hidden = true;
        var go = document.createElement('button');
        go.type = 'button';
        go.className = 'btn btn-success btn-sm';
        go.textContent = APPLY;
        go.addEventListener('click', apply);
        var reset = document.createElement('button');
        reset.type = 'button';
        reset.className = 'btn btn-link btn-sm';
        reset.textContent = t('Anuluj', 'Cancel');
        reset.addEventListener('click', function () {
            var mc = currentMc();
            boxes.forEach(function (b) { b.cb.checked = !!mc[b.k]; });
            updateBar();
        });
        bar.appendChild(go);
        bar.appendChild(reset);
        insertTop(list, bar);
    }

    function addSection(list) {
        var mc = currentMc(), ks = Object.keys(mc);
        if (!ks.length) { return; }
        var l = labels(), byField = {};
        ks.forEach(function (k) {
            var lim = mc[k], f = k.slice(0, k.indexOf(':'));
            var info = l['mc-' + k] || l[lim] || { g: f, v: k.slice(f.length + 1) };
            (byField[f] = byField[f] || { g: info.g, items: [] }).items.push({ k: k, v: info.v });
        });
        section = document.createElement('li');
        section.className = 'opacplus-orsection opacplus-fixed';
        var h = document.createElement('span');
        h.className = 'opacplus-orsection-title';
        h.textContent = t('Dowolna z (LUB)', 'Any of (OR)');
        section.appendChild(h);
        var ul = document.createElement('ul');
        Object.keys(byField).forEach(function (f) {
            var item = document.createElement('li');
            item.appendChild(document.createTextNode(byField[f].g + ': '));
            byField[f].items.forEach(function (it, i) {
                if (i) { item.appendChild(document.createTextNode(t(' lub ', ' or '))); }
                var s = document.createElement('span');
                s.className = 'facet-label';
                s.textContent = it.v + ' ';
                var x = document.createElement('a');
                x.href = buildUrl([], [it.k]);
                x.title = t('Usuń z alternatywy: ', 'Remove from OR group: ') + it.v;
                x.innerHTML = '<span class="badge facet-remove">x</span>';
                s.appendChild(x);
                item.appendChild(s);
            });
            ul.appendChild(item);
        });
        section.appendChild(ul);
        insertTop(list, section);
    }

    /* Wstawia element pod stałymi elementami na górze listy faset. */
    function insertTop(list, node) {
        var after = null;
        Array.prototype.forEach.call(list.children, function (n) {
            if (n.id === 'search-filters' || n.classList.contains('opacplus-fixed')) { after = n; }
        });
        list.insertBefore(node, after ? after.nextSibling : list.firstChild);
    }

    OpacPlus.register({
        id: 'facetor',
        name: t('Fasety łączone przez LUB', 'Facets combined with OR'),
        description: t('Zielone pole przed wartością: zaznacz kilka i zastosuj',
            'Green box before a value: select several and apply'),
        pages: ['results'],
        enable: function () {
            var list = document.querySelector('#search-facets ul.menu-collapse');
            if (!list) { return; }
            addCheckboxes();
            addSection(list);
            addBar(list);
        },
        disable: function () {
            boxes.forEach(function (b) { if (b.cb.parentNode) { b.cb.parentNode.removeChild(b.cb); } });
            boxes = [];
            [bar, section].forEach(function (n) { if (n && n.parentNode) { n.parentNode.removeChild(n); } });
            bar = section = null;
        }
    });
})();

/* --- Dodatek: zwięzła lista wyników ---------------------------------
 * Przełącznik „Widok: Pełny | Zwięzły” na pasku nad wynikami, na lewo od sortowania. Widok zwięzły
 * pokazuje z opisu rekordu tylko tytuł (z odpowiedzialnością, 245$c)
 * i szczegóły wydania (260 lub RDA 264); ukrywa okładki. Menu akcji
 * (zarezerwuj, dodaj do koszyka itd.) zostaje. Wybór zapamiętuje localStorage.
 * Ukrywanie jest w CSS (html.opacplus-compact), JS tylko owija luźny tekst.
 */
(function () {
    var KEY = 'opacplus.compact';
    var t = OpacPlus.t;
    var box, wrapped = [];

    function setView(compact) {
        OpacPlus.store.set(KEY, compact ? '1' : '0');
        document.documentElement.classList.toggle('opacplus-compact', compact);
        if (box) {
            Array.prototype.forEach.call(box.querySelectorAll('button'), function (b) {
                var on = (b.getAttribute('data-view') === 'compact') === compact;
                b.setAttribute('aria-pressed', on ? 'true' : 'false');
                b.classList.toggle('active', on);
            });
        }
    }
    function wrapText() {
        Array.prototype.forEach.call(document.querySelectorAll('.searchresults .title_summary'), function (ts) {
            Array.prototype.slice.call(ts.childNodes).forEach(function (n) {
                if (n.nodeType === 3 && n.nodeValue.trim()) {
                    var s = document.createElement('span');
                    s.className = 'opacplus-txt';
                    ts.insertBefore(s, n);
                    s.appendChild(n);
                    wrapped.push(s);
                }
            });
        });
    }
    function btn(view, text) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'btn btn-outline-secondary btn-sm';
        b.setAttribute('data-view', view);
        b.textContent = text;
        b.addEventListener('click', function () { setView(view === 'compact'); });
        return b;
    }

    OpacPlus.register({
        id: 'compactresults',
        name: t('Zwięzła lista wyników', 'Compact results list'),
        description: t('Przełącznik widoku: tylko tytuł i szczegóły wydania',
            'View switch: title and publication details only'),
        pages: ['results'],
        enable: function () {
            if (!document.querySelector('.searchresults .title_summary')) { return; }
            wrapText();
            box = document.createElement('div');
            box.className = 'col-auto opacplus-viewtoggle';
            var lab = document.createElement('span');
            lab.className = 'opacplus-viewtoggle-label';
            lab.textContent = t('Widok:', 'View:');
            var grp = document.createElement('div');
            grp.className = 'btn-group';
            grp.setAttribute('role', 'group');
            grp.setAttribute('aria-label', t('Widok listy wyników', 'Results list view'));
            grp.appendChild(btn('full', t('Pełny', 'Full')));
            grp.appendChild(btn('compact', t('Zwięzły', 'Compact')));
            box.appendChild(lab);
            box.appendChild(grp);
            // na lewo od sortowania, żeby go nie przesuwać (paginacja .col się zwęża)
            var tb = document.getElementById('toolbar');
            var sort = tb && tb.querySelector(':scope > .sort_by');
            if (sort) { tb.insertBefore(box, sort); }
            else if (tb) { tb.appendChild(box); }
            else { var sr = document.querySelector('.searchresults'); sr.insertBefore(box, sr.firstChild); }
            setView(OpacPlus.store.get(KEY) === '1');
        },
        disable: function () {
            document.documentElement.classList.remove('opacplus-compact');
            if (box && box.parentNode) { box.parentNode.removeChild(box); }
            box = null;
            wrapped.forEach(function (s) {
                if (s.parentNode) { s.parentNode.insertBefore(s.firstChild, s); s.parentNode.removeChild(s); }
            });
            wrapped = [];
        }
    });
})();

/* --- Sygnalizacja wykluczeń i alternatyw (niezależnie od przełącznika)
 * Gdy w adresie są limity z minusem (wykluczenia) lub mc- (LUB), a w fasetach
 * nie widać odpowiedniej sekcji (przełącznik lub dodatek wyłączony), nad
 * wynikami pojawia się komunikat z ich listą, linkiem usuwającym je
 * i przyciskiem włączenia narzędzi.
 */
(function () {
    var note;
    var t = OpacPlus.t;
    var EX = /^-[\w,-]+:/, MC = /^mc-([\w-]+)(?:,[\w-]+)*:(.*)$/;
    function lims() { return new URL(window.location.href).searchParams.getAll('limit'); }
    function labels() {
        try { return JSON.parse(OpacPlus.store.get('opacplus.excludelabels') || '{}') || {}; } catch (e) { return {}; }
    }
    function clearUrl(re) {
        var u = new URL(window.location.href), p = u.searchParams, all = p.getAll('limit');
        p.delete('limit'); p.delete('offset');
        all.forEach(function (l) { if (!re.test(l)) { p.append('limit', l); } });
        return u.pathname + '?' + p.toString();
    }
    function name(lim, l) {
        var m = lim.match(MC), f, v, info;
        if (m) { f = m[1]; v = m[2]; info = l['mc-' + f + ':' + v]; }
        else { var raw = lim.slice(1), i = raw.indexOf(':'); f = raw.slice(0, i); v = raw.slice(i + 1); info = l[lim]; }
        return info ? { g: info.g || f, v: info.v } : { g: f, v: v };
    }
    function line(prefix, items, joiner, linkText, href) {
        var p = document.createElement('div');
        var s = document.createElement('strong');
        s.textContent = prefix;
        p.appendChild(s);
        p.appendChild(document.createTextNode(items + joiner));
        var a = document.createElement('a');
        a.href = href;
        a.textContent = linkText;
        p.appendChild(a);
        return p;
    }
    function render() {
        var all = lims(), l = labels();
        var ex = all.filter(function (v) { return EX.test(v); });
        var mc = all.filter(function (v) { return MC.test(v); });
        var main = document.querySelector('body#results .maincontent');
        var showEx = ex.length && !document.querySelector('.opacplus-excluded');
        var showMc = mc.length && !document.querySelector('.opacplus-orsection');
        if (note && note.parentNode) { note.parentNode.removeChild(note); }
        note = null;
        if (!main || (!showEx && !showMc)) { return; }

        note = document.createElement('div');
        note.className = 'alert alert-warning opacplus-excl-note';
        note.setAttribute('role', 'status');
        if (showMc) {
            var groups = {};
            mc.forEach(function (lim) { var n = name(lim, l); (groups[n.g] = groups[n.g] || []).push(n.v); });
            var txt = Object.keys(groups).map(function (g) { return g + ': ' + groups[g].join(t(' lub ', ' or ')); }).join('; ');
            note.appendChild(line(t('Wyniki zawężone do dowolnej z wartości: ', 'Results limited to any of: '), txt, '. ',
                t('Usuń te zawężenia', 'Remove these limits'), clearUrl(MC)));
        }
        if (showEx) {
            var names = ex.map(function (lim) { var n = name(lim, l); return n.g + ': ' + n.v; }).join('; ');
            note.appendChild(line(t('Wyniki nie zawierają: ', 'Results exclude: '), names, '. ',
                t('Usuń wszystkie wykluczenia', 'Remove all exclusions'), clearUrl(EX)));
        }
        if (!OpacPlus.isOn()) {
            var b = document.createElement('button');
            b.type = 'button';
            b.className = 'btn btn-link p-0 align-baseline';
            b.textContent = t('Włącz narzędzia, aby nimi zarządzać', 'Turn on tools to manage them');
            b.addEventListener('click', function () { OpacPlus.setOn(true); });
            var d = document.createElement('div');
            d.appendChild(b);
            note.appendChild(d);
        }
        main.insertBefore(note, main.firstChild);
    }
    document.addEventListener('opacplus:change', render);
    if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', render); } else { render(); }
})();
