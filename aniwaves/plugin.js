(function () {
    'use strict';

    /**
     * AniWaves (https://aniwaves.tv) provider for aniwaves.tv.
     *
     * Implements the four provider functions:
     *   getHome(cb), search(query, page, cb), load(url, cb), loadStreams(url, cb)
     *
     * Everything uses manifest.baseUrl so a domain can be changed from the
     * plugin settings without touching this file.
     */

    var BASE = (manifest && manifest.baseUrl ? String(manifest.baseUrl) : 'https://aniwaves.tv').replace(/\/+$/, '');
    var UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
    var PLACEHOLDER = 'https://placehold.co/400x600.png?text=AniWaves';

    // ---------------------------------------------------------------- helpers

    function abs(path) {
        if (!path) return '';
        if (/^https?:\/\//i.test(path)) return path;
        return BASE + (path.charAt(0) === '/' ? '' : '/') + path;
    }

    function origin(url) {
        var m = /^(https?:\/\/[^\/]+)/i.exec(String(url || ''));
        return m ? m[1] : BASE;
    }

    function resolveUrl(relative, base) {
        try { return new URL(relative, base).href; } catch (e) {
            return origin(base) + '/' + String(relative).replace(/^\/+/, '');
        }
    }

    function decode(s) {
        if (s === null || s === undefined) return '';
        return String(s)
            .replace(/&#039;|&#x27;/gi, "'")
            .replace(/&quot;/gi, '"')
            .replace(/&amp;/gi, '&')
            .replace(/&lt;/gi, '<')
            .replace(/&gt;/gi, '>')
            .replace(/&nbsp;/gi, ' ')
            .replace(/&#(\d+);/g, function (_, n) { return String.fromCharCode(parseInt(n, 10)); });
    }

    function stripTags(s) {
        if (!s) return '';
        return decode(String(s).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim());
    }

    function matchOne(str, re, idx) {
        var m = re.exec(String(str || ''));
        return m && m[idx || 1] ? m[idx || 1] : '';
    }

    function attr(attrs, name) {
        var re = new RegExp(name + '\\s*=\\s*"([^"]*)"', 'i');
        var m = re.exec(String(attrs || ''));
        return m ? m[1] : '';
    }

    function parseJson(text) {
        try { return JSON.parse(String(text || '')); } catch (e) { return null; }
    }

    /**
     * Native HTTP helper with a fetch() fallback so the plugin also runs in
     * plain Node-based test harnesses that do not inject http_get.
     */
    function getText(url, headers) {
        return new Promise(function (resolve) {
            var h = { 'User-Agent': UA, 'Referer': BASE + '/' };
            var k;
            for (k in (headers || {})) {
                if (Object.prototype.hasOwnProperty.call(headers, k)) h[k] = headers[k];
            }
            var done = false;
            function finish(body) {
                if (done) return;
                done = true;
                resolve(body === null || body === undefined ? '' : String(body));
            }
            try {
                if (typeof http_get === 'function') {
                    var ret = http_get(url, h, function (res) {
                        finish(res && res.body !== undefined ? res.body : (typeof res === 'string' ? res : ''));
                    });
                    if (ret && typeof ret.then === 'function') {
                        ret.then(function (res) {
                            finish(res && res.body !== undefined ? res.body : (typeof res === 'string' ? res : ''));
                        }).catch(function () { finish(''); });
                    } else if (ret && ret.body !== undefined) {
                        finish(ret.body);
                    }
                } else if (typeof fetch === 'function') {
                    fetch(url, { headers: h }).then(function (r) {
                        return r.text();
                    }).then(finish).catch(function () { finish(''); });
                } else {
                    finish('');
                }
            } catch (e) {
                finish('');
            }
        });
    }

    async function getJSON(url, headers) {
        return parseJson(await getText(url, headers));
    }

    function makeItem(title, url, poster, opts) {
        var data = {
            title: title || 'Untitled',
            url: abs(url),
            posterUrl: poster || PLACEHOLDER,
            type: 'anime',
            headers: { 'Referer': BASE + '/' }
        };
        var k;
        for (k in (opts || {})) {
            if (Object.prototype.hasOwnProperty.call(opts, k) && opts[k] !== undefined) data[k] = opts[k];
        }
        return new MultimediaItem(data);
    }

    function nameFromBlock(block) {
        var m = /class="(?:name|title) d-title"[^>]*>([\s\S]*?)<\/(?:a|div|h1|h2|span)>/i.exec(block);
        if (m) return stripTags(m[1]);
        m = /alt="([^"]+)"/i.exec(block);
        return m ? stripTags(m[1]) : '';
    }

    function itemFromBlock(block) {
        var href = matchOne(block, /href="(\/watch\/[^"]+)"/);
        if (!href) return null;
        var img = matchOne(block, /<img[^>]+src="([^"]+)"/);
        return makeItem(nameFromBlock(block), href, img);
    }

    /** Parse the anime grid cards used by home/search sections. */
    function parseGrid(html, limit) {
        var out = [];
        if (!html) return out;
        var parts = String(html).split(/(?:<div|<a)\s+class="item[\s"']/);
        for (var i = 1; i < parts.length; i++) {
            var it = itemFromBlock(parts[i].slice(0, 5000));
            if (it) out.push(it);
            if (out.length >= (limit || 20)) break;
        }
        return out;
    }

    function sectionOf(html, marker) {
        var i = String(html || '').indexOf(marker);
        if (i < 0) return '';
        var j = String(html).indexOf('</section>', i);
        return j < 0 ? String(html).slice(i) : String(html).slice(i, j);
    }

    function parseIds(url) {
        var s = String(url || '');
        var m = /\/watch\/[^/]*?(\d+)(?:\/ep-([^/?#]+))?/.exec(s);
        if (!m) return { id: '', ep: 1 };
        return { id: m[1], ep: m[2] ? parseFloat(m[2]) || 1 : 1 };
    }

    function tracksToSubtitles(tracks) {
        var out = [];
        if (!tracks || !tracks.length) return out;
        for (var i = 0; i < tracks.length; i++) {
            var t = tracks[i];
            if (!t || !t.file) continue;
            var kind = String(t.kind || '').toLowerCase();
            if (kind === 'thumbnails' || kind === 'thumbnail' || kind === 'image') continue;
            out.push({ url: t.file, label: t.label || 'Subtitle', lang: t.label || 'en' });
        }
        return out;
    }

    /** Fetch several pages of a listing and deduplicate the results. */
    async function fetchListing(path, pages, limit) {
        var out = [];
        var seen = {};
        for (var p = 1; p <= pages; p++) {
            var url = BASE + path + (p > 1 ? '/page/' + p : '');
            var html = await getText(url);
            var start = html.indexOf('id="list-items"');
            var nav = html.indexOf('<nav class="navigation"', start >= 0 ? start : 0);
            var chunk = start >= 0 ? html.slice(start, nav > start ? nav : start + 90000) : html;
            var rows = parseGrid(chunk, limit);
            if (!rows.length) break;
            for (var i = 0; i < rows.length; i++) {
                if (!seen[rows[i].url]) {
                    seen[rows[i].url] = 1;
                    out.push(rows[i]);
                }
            }
            if (out.length >= limit) break;
        }
        return out.slice(0, limit);
    }

    // ---------------------------------------------------------------- getHome

    async function getHome(cb) {
        try {
            var html = await getText(BASE + '/home');
            if (!html) throw new Error('Empty home page');
            var data = {};

            // Hero carousel: the site calls these slides "hotest".
            var trending = [];
            var slides = html.split('<div class="swiper-slide item">');
            for (var i = 1; i < slides.length && trending.length < 12; i++) {
                var block = slides[i].slice(0, 7000);
                var href = matchOne(block, /href="(\/watch\/[^"]+)"[^>]*class="btn play/) ||
                    matchOne(block, /href="(\/watch\/[^"]+)"/);
                if (!href) continue;
                var title = matchOne(block, /<h2 class="title d-title"[^>]*>([\s\S]*?)<\/h2>/);
                var banner = matchOne(block, /background-image:\s*url\('([^']+)'\)/);
                var desc = matchOne(block, /<div class="synopsis">([\s\S]*?)<\/div>/);
                trending.push(makeItem(stripTags(title), href, banner || '', {
                    bannerUrl: banner || undefined,
                    description: stripTags(desc).slice(0, 500)
                }));
            }
            if (trending.length) data['Trending'] = trending;

            // Full listing rows: fetch a few pages so each row is not tiny.
            var latest = await fetchListing('/updated', 4, 40);
            if (!latest.length) latest = parseGrid(sectionOf(html, '<section id="recent-update"'), 24);
            if (latest.length) data['Latest Episode'] = latest;

            var newest = await fetchListing('/newest', 4, 40);
            if (!newest.length) newest = parseGrid(html, 20);
            if (newest.length) data['New Release'] = newest;

            var added = await fetchListing('/added', 4, 40);
            if (added.length) data['New Added'] = added;

            var completed = await fetchListing('/completed', 4, 40);
            if (completed.length) data['Just Completed'] = completed;

            var ongoing = await fetchListing('/ongoing', 3, 30);
            if (ongoing.length) data['Ongoing'] = ongoing;

            var movies = await fetchListing('/type/movies', 3, 30);
            if (movies.length) data['Movies'] = movies;

            var tv = await fetchListing('/type/tv-series', 3, 30);
            if (tv.length) data['TV Series'] = tv;

            var ova = await fetchListing('/type/ova', 2, 20);
            var ona = await fetchListing('/type/ona', 2, 20);
            var shorts = [];
            var seenShort = {};
            var combined = ova.concat(ona);
            for (var si = 0; si < combined.length; si++) {
                if (!seenShort[combined[si].url]) {
                    seenShort[combined[si].url] = 1;
                    shorts.push(combined[si]);
                }
            }
            if (shorts.length) data['OVA & ONA'] = shorts.slice(0, 40);

            var az = [];
            var seenAz = {};
            var letters = ['A', 'B', 'C', 'D', 'E', 'F'];
            for (var li = 0; li < letters.length; li++) {
                var part = await fetchListing('/az-list/' + letters[li], 1, 20);
                for (var pi = 0; pi < part.length; pi++) {
                    if (!seenAz[part[pi].url]) {
                        seenAz[part[pi].url] = 1;
                        az.push(part[pi]);
                    }
                }
                if (az.length >= 60) break;
            }
            if (az.length) data['A-Z Picks'] = az.slice(0, 60);

            var genreDefs = [
                ['action', 'Action'], ['adventure', 'Adventure'], ['comedy', 'Comedy'],
                ['drama', 'Drama'], ['fantasy', 'Fantasy'], ['isekai', 'Isekai'],
                ['romance', 'Romance'], ['sci-fi', 'Sci-Fi'], ['mystery', 'Mystery'],
                ['mecha', 'Mecha'], ['music', 'Music'], ['sports', 'Sports']
            ];
            for (var gi = 0; gi < genreDefs.length; gi++) {
                var g = await fetchListing('/genre/' + genreDefs[gi][0], 6, 60);
                if (g.length) data[genreDefs[gi][1]] = g;
            }

            var top = parseGrid(sectionOf(html, '<section id="top-anime"'), 20);
            if (top.length) data['Top Anime'] = top;

            cb({ success: true, data: data });
        } catch (e) {
            cb({ success: false, errorCode: 'HOME_ERROR', message: String((e && e.stack) || e) });
        }
    }

    // ----------------------------------------------------------------- search

    async function search(query, pageOrCb, cb) {
        // The app calls search(query, page, cb); some test harnesses
        // call search(query, cb). Support both.
        var page = 1;
        var done = cb;
        if (typeof pageOrCb === 'function') {
            done = pageOrCb;
        } else if (typeof pageOrCb === 'number') {
            page = pageOrCb;
        }
        if (typeof done !== 'function') done = function () {};
        try {
            var url = BASE + '/filter?keyword=' + encodeURIComponent(query || '') + '&page=' + (page || 1);
            var html = await getText(url);
            var start = html.indexOf('id="list-items"');
            var nav = html.indexOf('<nav class="navigation"', start >= 0 ? start : 0);
            var chunk = start >= 0 ? html.slice(start, nav > start ? nav : start + 90000) : html;
            var items = parseGrid(chunk, 60);

            // Quick-search AJAX is a useful fallback when the filter page layout changes.
            if (!items.length) {
                var res = await getJSON(BASE + '/ajax/anime/search?keyword=' + encodeURIComponent(query || ''));
                if (res && res.status === 200 && res.result && res.result.html) {
                    var parts = String(res.result.html).split('<a class="item"');
                    for (var i = 1; i < parts.length; i++) {
                        var it = itemFromBlock('<div class="item">' + parts[i]);
                        if (it) items.push(it);
                    }
                }
            }
            done({ success: true, data: items });
        } catch (e) {
            done({ success: false, errorCode: 'SEARCH_ERROR', message: String((e && e.stack) || e) });
        }
    }

    // ------------------------------------------------------------------- load

    function parseEpisodes(html, fallbackId) {
        var out = [];
        if (!html) return out;
        var re = /<li([^>]*)>\s*<a([^>]*)>([\s\S]*?)<\/a>/gi;
        var m;
        while ((m = re.exec(html)) !== null) {
            var href = attr(m[2], 'href');
            var em = /\/watch\/(\d+)\/ep-([^"?#]+)/.exec(href);
            if (!em) continue;
            var num = em[2];
            var innerTitle = stripTags(matchOne(m[3], /class="d-title"[^>]*>([\s\S]*?)<\/span>/));
            var liTitle = stripTags(attr(m[1], 'title'));
            var episodeTitle = innerTitle || liTitle.replace(/^.*?-\s*/, '') || ('Episode ' + num);
            var aired = attr(m[2], 'data-aired') || '';
            var duration = parseInt(attr(m[2], 'data-duration') || '0', 10) || 0;
            var hasDub = attr(m[2], 'data-dub') === '1';
            var hasSub = attr(m[2], 'data-sub') === '1';
            out.push(new Episode({
                name: episodeTitle.toLowerCase().indexOf('episode ' + num) === 0 ? episodeTitle : ('Episode ' + num + ' - ' + episodeTitle),
                url: BASE + '/watch/' + em[1] + '/ep-' + num,
                season: 1,
                episode: parseFloat(num) || 0,
                runtime: duration ? Math.round(duration / 60) : 0,
                airDate: aired.slice(0, 10),
                dubStatus: hasDub ? 'dubbed' : (hasSub ? 'subbed' : 'none'),
                headers: { 'Referer': BASE + '/' }
            }));
        }
        return out;
    }

    async function load(url, cb) {
        try {
            var ids = parseIds(url);
            if (!ids.id) throw new Error('Invalid AniWaves URL');

            var html = await getText(abs(url));
            if (!html) throw new Error('Unable to load anime page');

            var title = stripTags(matchOne(html, /<h1 itemprop="name" class="title d-title"[^>]*>([\s\S]*?)<\/h1>/)) ||
                stripTags(matchOne(html, /<title>([\s\S]*?)<\/title>/));
            var poster = matchOne(html, /<img itemprop="image" src="([^"]+)"/);
            var banner = matchOne(html, /background-image:\s*url\('([^']+)'\)/);
            var description = stripTags(matchOne(html, /<div class="text content">([\s\S]*?)<\/div>/));

            var ym = /(?:Premiered|Date aired)[\s\S]{0,300}?(19|20)\d{2}/.exec(html);
            var year = ym ? parseInt(ym[0].slice(-4), 10) : 0;

            var statusMatch = /Status:[\s\S]{0,200}?href="\/(completed|ongoing|upcoming)"/i.exec(html);
            var status = 'ongoing';
            if (statusMatch) {
                status = statusMatch[1] === 'completed' ? 'completed' :
                    (statusMatch[1] === 'upcoming' ? 'upcoming' : 'ongoing');
            }

            var genres = [];
            var gm0 = /Genres:[\s\S]{0,900}?<\/div>/.exec(html);
            var genreChunk = gm0 ? gm0[0] : '';
            var gre = /href="\/genre\/[^"]+"[^>]*>([^<]+)</gi;
            var gm;
            while ((gm = gre.exec(genreChunk)) !== null) genres.push(stripTags(gm[1]));

            var score = 0;
            var sm = /class="dot score[^"]*"[^>]*>[\s\S]{0,100}?([\d.]+)<\/span>/i.exec(html);
            if (sm) score = parseFloat(sm[1]) || 0;

            var epsRes = await getJSON(BASE + '/ajax/episode/list/' + ids.id, {
                'X-Requested-With': 'XMLHttpRequest'
            });
            var epsHtml = epsRes && epsRes.status === 200 && epsRes.result ? epsRes.result : '';
            var episodes = parseEpisodes(epsHtml, ids.id);

            var recommendations = parseGrid(sectionOf(html, 'id="recommendations"'), 12);

            cb({
                success: true,
                data: new MultimediaItem({
                    title: title,
                    url: abs(url),
                    posterUrl: poster || PLACEHOLDER,
                    bannerUrl: banner || undefined,
                    type: 'anime',
                    description: description,
                    year: year,
                    score: score,
                    status: status,
                    tags: genres,
                    isAdult: genres.indexOf('Erotica') >= 0,
                    headers: { 'Referer': BASE + '/' },
                    episodes: episodes,
                    recommendations: recommendations
                })
            });
        } catch (e) {
            cb({ success: false, errorCode: 'LOAD_ERROR', message: String((e && e.stack) || e) });
        }
    }

    // ------------------------------------------------------------ loadStreams

    function parseServers(html) {
        var out = [];
        if (!html) return out;
        var parts = String(html).split('<div class="type" data-type="');
        for (var i = 1; i < parts.length; i++) {
            var cut = parts[i].indexOf('"');
            var type = cut > 0 ? parts[i].slice(0, cut) : 'sub';
            var chunk = parts[i].slice(0, 20000);
            var re = /<li([^>]*)>([\s\S]*?)<\/li>/gi;
            var m;
            while ((m = re.exec(chunk)) !== null) {
                var linkId = attr(m[1], 'data-link-id');
                if (!linkId) continue;
                out.push({ type: type, linkId: linkId, name: stripTags(m[2]) || 'Server' });
            }
        }
        return out;
    }

    function orderServers(servers) {
        var preferred = ['sub', 'ssub', 'dub'];
        var ordered = [];
        var i, j;
        for (i = 0; i < preferred.length; i++) {
            for (j = 0; j < servers.length; j++) {
                if (servers[j].type === preferred[i]) ordered.push(servers[j]);
            }
        }
        for (j = 0; j < servers.length; j++) {
            if (preferred.indexOf(servers[j].type) < 0) ordered.push(servers[j]);
        }
        // Remove duplicates, keep the first occurrence.
        var seen = {};
        var unique = [];
        for (i = 0; i < ordered.length; i++) {
            if (!seen[ordered[i].linkId]) {
                seen[ordered[i].linkId] = 1;
                unique.push(ordered[i]);
            }
        }
        return unique;
    }

    /** Resolve an embed URL from the site into direct playable streams. */
    async function streamsFromEmbed(embedUrl, sourceName) {
        var out = [];
        embedUrl = abs(embedUrl);
        var host = origin(embedUrl);

        if (/\.(m3u8|mp4)(\?|$)/i.test(embedUrl)) {
            out.push(new StreamResult({
                url: embedUrl,
                source: sourceName,
                quality: 'Auto',
                headers: { 'Referer': BASE + '/' }
            }));
            return out;
        }

        // Megacloud / VhsCDN style: embed page -> data-id -> /getSources
        if (/vhscdn|embed-\d+\//i.test(embedUrl)) {
            try {
                var page = await getText(embedUrl, { 'Referer': BASE + '/' });
                var sid = matchOne(page, /id="screen"\s+data-id="([^"]+)"/) ||
                    matchOne(page, /data-id="([a-f0-9]{80,})"/i);
                if (sid) {
                    var info = await getJSON(resolveUrl('getSources?id=' + encodeURIComponent(sid), embedUrl), {
                        'Referer': embedUrl,
                        'Accept': 'application/json'
                    });
                    if (info && info.ok !== false && info.sources) {
                        var urls = typeof info.sources === 'string' ? [info.sources] : info.sources;
                        for (var i = 0; i < urls.length; i++) {
                            if (!urls[i]) continue;
                            out.push(new StreamResult({
                                url: String(urls[i]),
                                source: sourceName + (urls.length > 1 ? ' #' + (i + 1) : ''),
                                quality: 'Auto',
                                headers: { 'Referer': host + '/' },
                                subtitles: tracksToSubtitles(info.tracks)
                            }));
                        }
                        if (out.length) return out;
                    }
                }
            } catch (e) {
                // Try the generic extractor registry below.
            }
        }

        // Common video hosts supported by the built-in extractor registry.
        if (typeof loadExtractor === 'function') {
            try {
                var found = await loadExtractor(embedUrl);
                if (found && found.length) {
                    for (var j = 0; j < found.length; j++) {
                        var s = found[j];
                        if (!s || !s.url) continue;
                        out.push(new StreamResult({
                            url: s.url,
                            source: sourceName + ' · ' + (s.source || s.name || 'Auto'),
                            quality: s.quality || s.qualityString || 'Auto',
                            headers: s.headers || { 'Referer': host + '/' },
                            subtitles: s.subtitles || []
                        }));
                    }
                    if (out.length) return out;
                }
            } catch (e) {
                // Unsupported host: fall through to the raw embed link.
            }
        }

        // Last resort: expose the embed URL; the player may resolve it with its
        // built-in WebView resolver.
        out.push(new StreamResult({
            url: embedUrl,
            source: sourceName + ' (embed)',
            quality: 'Auto',
            headers: { 'Referer': BASE + '/' }
        }));
        return out;
    }

    async function loadStreams(url, cb) {
        try {
            var ids = parseIds(url);
            if (!ids.id) throw new Error('Invalid AniWaves URL');

            var watchUrl = BASE + '/watch/' + ids.id + (ids.ep > 1 ? '/ep-' + ids.ep : '');
            var res = await getJSON(BASE + '/ajax/server/list?servers=' + ids.id + '&eps=' + ids.ep, {
                'X-Requested-With': 'XMLHttpRequest',
                'Referer': watchUrl
            });
            if (!res || res.status !== 200 || !res.result) {
                return cb({ success: true, data: [] });
            }

            var servers = orderServers(parseServers(res.result));
            var streams = [];
            // Keep the request count reasonable (90s function limit).
            for (var i = 0; i < servers.length && streams.length < 12 && i < 10; i++) {
                var server = servers[i];
                var src = await getJSON(BASE + '/ajax/sources?id=' + encodeURIComponent(server.linkId) +
                    '&asi=0&autoPlay=0', {
                    'X-Requested-With': 'XMLHttpRequest',
                    'Referer': watchUrl
                });
                if (!src || src.status !== 200 || !src.result) continue;
                var result = src.result;

                if (result.sources && result.sources.length) {
                    for (var k = 0; k < result.sources.length; k++) {
                        streams.push(new StreamResult({
                            url: String(result.sources[k].url || result.sources[k]),
                            source: server.name + (result.sources.length > 1 ? ' #' + (k + 1) : ''),
                            quality: 'Auto',
                            headers: { 'Referer': BASE + '/' }
                        }));
                    }
                    continue;
                }

                if (!result.url) continue;
                var resolved = await streamsFromEmbed(result.url, server.name);
                for (var j = 0; j < resolved.length; j++) streams.push(resolved[j]);
            }

            cb({ success: true, data: streams });
        } catch (e) {
            cb({ success: false, errorCode: 'STREAM_ERROR', message: String((e && e.stack) || e) });
        }
    }

    globalThis.getHome = getHome;
    globalThis.search = search;
    globalThis.load = load;
    globalThis.loadStreams = loadStreams;
})();
