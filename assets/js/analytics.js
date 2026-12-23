/* Counting visits, and nothing else.
   No cookies, no identifiers, no storage, no fingerprinting, no personal data.
   One request per page view to a public counter: the key is the page path plus
   the host the visitor arrived from. That answers "how many, which pages, from
   where" and cannot answer anything about who. If the counter is unreachable the
   request fails silently and the page is unaffected. */
(function () {
  try {
    var NS = 'krisnaaroraa-site';
    var path = (location.pathname || '/').replace(/\/+$/, '') || '/';
    var ref = '';
    try {
      if (document.referrer) {
        var h = new URL(document.referrer).hostname.replace(/^www\./, '');
        if (h && h !== location.hostname) ref = h;
      }
    } catch (e) {}
    var key = function (s) {
      return String(s).toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 80) || 'root';
    };
    var send = function (k) {
      // no-cors fetch: the response is opaque, so nothing is read back and no
      // CORS or ORB error can reach the console or the page. Fire and forget.
      try {
        fetch('https://abacus.jasoncameron.dev/hit/' + NS + '/' + k, {
          mode: 'no-cors', credentials: 'omit', keepalive: true, referrerPolicy: 'no-referrer'
        }).catch(function () {});
      } catch (e) {}
    };
    var fire = function () {
      send(key(path));
      if (ref) send(key(path) + '__from__' + key(ref));
    };
    if (document.readyState === 'complete') setTimeout(fire, 1200);
    else window.addEventListener('load', function () { setTimeout(fire, 1200); });
  } catch (e) {}
})();
