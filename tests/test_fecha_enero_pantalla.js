// Reserva web (../index.html) en diciembre para enero: se puede reservar hasta 40 días adelante y la fecha elegida se
// guarda como "5 de enero", sin año. La web le ponía siempre el año actual, así que el 5 de enero de 2027 se reservaba
// como 2026-01-05 (un día que ya pasó). Chromium REAL con el reloj en el 15/12/2026 y la API simulada: se mira la fecha
// que se consulta y la que se manda a reservar. FRONT_HTML cambia el archivo. Necesita playwright-core y un Chromium.
const path = require('path');
const fs = require('fs');
const PAGINA = process.env.FRONT_HTML || path.resolve(__dirname, '../index.html');
const omitir = m => { console.log('⚠️  Prueba omitida: ' + m); process.exit(0); };
if (!fs.existsSync(PAGINA)) omitir('no encontré ' + PAGINA);
const buscarModulo = n => { for (const b of [__dirname, process.env.PLAYWRIGHT_DIR].filter(Boolean)) { try { return require(require.resolve(n, { paths: [b] })); } catch (_) {} } return null; };
const pw = buscarModulo('playwright-core');
if (!pw) omitir('falta playwright-core (o PLAYWRIGHT_DIR)');
const exe = process.env.PLAYWRIGHT_CHROMIUM || (() => {
  const raiz = path.join(process.env.LOCALAPPDATA || '', 'ms-playwright');
  if (!fs.existsSync(raiz)) return null;
  const d = fs.readdirSync(raiz).filter(x => /^chromium-\d+$/.test(x)).sort().pop();
  const p = d && path.join(raiz, d, 'chrome-win64', 'chrome.exe');
  return p && fs.existsSync(p) ? p : null;
})();
if (!exe) omitir('no encontré un Chromium (PLAYWRIGHT_CHROMIUM)');

let ok = 0, fail = 0;
const check = (c, m) => { if (c) { ok++; console.log('   ✓', m); } else { fail++; console.log('   ✗ FALLÓ:', m); } };

(async () => {
  const browser = await pw.chromium.launch({ executablePath: exe });
  const probar = async (ahora, adelante, dia, espera, texto) => {
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
    await page.clock.setFixedTime(new Date(ahora));
    const consultas = [], reservas = [];
    const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' };
    await page.route('**/*', async route => {
      const req = route.request(); const u = new URL(req.url());
      if (u.protocol === 'file:') return route.continue();
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
      const json = b => route.fulfill({ status: 200, headers: { ...CORS, 'Content-Type': 'application/json' }, body: JSON.stringify(b) });
      if (!/porto-estudio-avelinas/.test(u.host)) return route.abort();
      if (u.pathname.endsWith('/horarios-libres')) { consultas.push(u.searchParams.get('fecha')); return json({ horarios_libres: ['10:00'] }); }
      if (u.pathname.endsWith('/dias-libres')) return route.fulfill({ status: 500, headers: CORS, body: '{}' });   // sin dato: deja elegir todos los días
      if (u.pathname === '/api/pendientes') { reservas.push(JSON.parse(req.postData())); return json({ ok: true, id: 1, token: 't' }); }
      if (u.pathname === '/api/profesionales') return json([{ id: 8, nombre: 'María', iniciales: 'MA', color: '#5a6348' }]);
      return json([]);
    });
    await page.goto('file:///' + PAGINA.replace(/\\/g, '/'));
    await page.waitForTimeout(500);
    await page.evaluate(() => { bk.srv = 'Corte'; bk.servicioId = 1; bk.duracion = 60; bk.profesionalId = 8; bk.profesionalNombre = 'María'; goStep(3); });
    await page.waitForTimeout(500);
    const elegido = await page.evaluate(([adelante, dia]) => {
      const d = new Date(); cy = d.getFullYear(); cm = d.getMonth() + adelante; if (cm > 11) { cm -= 12; cy++; } renderCal();
      const el = [...document.querySelectorAll('.cal-d.avail')].find(e => e.textContent === String(dia)); if (!el) return null;
      el.onclick(); goStep(4); return bk.date;
    }, [adelante, dia]);
    await page.waitForTimeout(400);
    await page.evaluate(() => document.querySelector('#timeGrid .tb')?.click());
    await page.waitForTimeout(300);
    check(elegido && consultas.length > 0 && consultas.every(f => f === espera), texto + ': consulta los horarios del ' + espera + ' (' + (consultas.join(', ') || 'nada') + ')');
    check(reservas.length === 1 && reservas[0].fecha === espera, texto + ': reserva el ' + espera + ' (' + (reservas[0]?.fecha || 'nada') + ')');
    await page.close();
  };
  await probar('2026-12-15T12:00:00-03:00', 1, 5, '2027-01-05', 'el 15/12/2026 elige el 5 de enero');
  await probar('2026-12-15T12:00:00-03:00', 0, 19, '2026-12-19', 'el 15/12/2026 elige el 19 de diciembre');
  await probar('2027-01-04T12:00:00-03:00', 1, 3, '2027-02-03', 'el 4/1/2027 elige el 3 de febrero');
  await browser.close();
  console.log(`\nResultado: ${ok} OK, ${fail} fallidos`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('ERROR', e.message); process.exit(1); });
