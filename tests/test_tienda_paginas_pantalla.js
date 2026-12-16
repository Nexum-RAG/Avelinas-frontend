// Tienda (../tienda.html): el catálogo se muestra de a 30 productos, con páginas numeradas, en vez de una lista sin fin.
// Chromium REAL con la API simulada: cantidad por página, números y flechas, que cambiar de página vuelva arriba, que
// filtrar o buscar arranque en la página 1, que con pocos productos no haya páginas, y que abrir y cerrar el detalle no
// cambie de página. TIENDA_HTML cambia el archivo. Necesita playwright-core y un Chromium; si falta, se omite.
const path = require('path');
const fs = require('fs');
const PAGINA = process.env.TIENDA_HTML || path.resolve(__dirname, '../tienda.html');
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
// Cada 3 uno es de Rostro; el resto de Cabello.
let MUCHAS = false;   // 14 categorías: los botones ocupan varias filas
const productos = n => Array.from({ length: n }, (_, i) => ({ id: i + 1, nombre: 'Producto ' + String(i + 1).padStart(3, '0'), descripcion: 'x', categoria_tienda: MUCHAS ? 'Categoría larga ' + (i % 14) : i % 3 ? 'Cabello' : 'Rostro', laboratorio: i % 2 ? 'Lidherma' : 'Biobellus', precio_publico: 1000 + i, foto_url: null, destacado: false, disponible: true }));

(async () => {
  const browser = await pw.chromium.launch({ executablePath: exe });
  // Servida por http (page.route) para que el detalle (?p=) use el historial igual que en el sitio.
  const abrir = async (n, viewport = { width: 1366, height: 800 }, movil = false) => {
    const page = await (await browser.newContext({ viewport, hasTouch: movil, isMobile: movil })).newPage();
    page.__err = []; page.on('pageerror', e => page.__err.push(e.message));
    await page.route('**/*', async route => {
      const u = new URL(route.request().url());
      if (u.host === 'tienda.prueba') return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: fs.readFileSync(PAGINA) });
      if (u.pathname === '/api/tienda/productos') return route.fulfill({ status: 200, headers: { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json' }, body: JSON.stringify(productos(n)) });
      return route.abort();
    });
    await page.goto('http://tienda.prueba/tienda');
    await page.waitForSelector('.prod-card');
    return page;
  };
  const ver = page => page.evaluate(() => {
    const c = [...document.querySelectorAll('.prod-card')], pg = document.getElementById('paginas');
    return {
      n: c.length, primero: c[0] && +c[0].dataset.id, ultimo: c.length ? +c[c.length - 1].dataset.id : 0,
      pag: pg.getClientRects().length ? [...pg.querySelectorAll('[aria-label^="Página "]:not([aria-label$="r"]):not([aria-label$="siguiente"]),.t-pag-sep')].map(e => e.textContent).join(' ') : '',
      act: pg.querySelector('[aria-current]')?.textContent || '', cuenta: document.getElementById('fCuenta').textContent,
      y: window.scrollY, ancho: document.documentElement.scrollWidth <= window.innerWidth,
    };
  });
  const ir = (page, n) => page.click(`#paginas [aria-label="Página ${n}"]`);

  console.log('1) 100 productos en la computadora');
  let page = await abrir(100), v = await ver(page);
  check(v.n === 30 && v.primero === 1 && v.ultimo === 30, `la primera página muestra 30 (${v.primero} a ${v.ultimo})`);
  check(v.pag === '1 2 3 4' && v.act === '1', `páginas 1 2 3 4, parada en la 1 (${v.pag} / ${v.act})`);
  check(v.cuenta === '1–30 de 100 productos', `dice "${v.cuenta}"`);
  check(await page.isDisabled('#paginas [aria-label="Página anterior"]') && await page.isEnabled('#paginas [aria-label="Página siguiente"]'), 'en la primera, "Anterior" está apagado');
  await ir(page, 2); v = await ver(page);
  check(v.n === 30 && v.primero === 31 && v.ultimo === 60 && v.act === '2', `página 2: del 31 al 60 (${v.primero} a ${v.ultimo})`);
  const lugar = await page.evaluate(() => ({ card: document.querySelector('.prod-card').getBoundingClientRect(), busca: document.getElementById('fBuscar').getBoundingClientRect().top, rot: document.getElementById('fCatRot').getBoundingClientRect().top, cat: document.getElementById('fChips').getBoundingClientRect().top, barra: document.getElementById('fBarra').getBoundingClientRect().top, menu: document.querySelector('nav').getBoundingClientRect().bottom, alto: innerHeight }));
  check(lugar.busca >= lugar.menu && lugar.rot >= lugar.menu + 12 && lugar.busca < lugar.menu + 60 && lugar.cat > lugar.busca && lugar.barra > lugar.cat && lugar.card.top < lugar.alto * 0.6, `al cambiar de página se ven el buscador, las categorías y los primeros productos (menú ${Math.round(lugar.menu)}, buscador ${Math.round(lugar.busca)}, categorías ${Math.round(lugar.cat)}, filtros ${Math.round(lugar.barra)}, tarjeta ${Math.round(lugar.card.top)})`);
  await page.click('#paginas [aria-label="Página siguiente"]'); v = await ver(page);
  check(v.act === '3' && v.primero === 61, `"Siguiente" pasa a la 3 (${v.act})`);
  await ir(page, 4); v = await ver(page);
  check(v.n === 10 && v.ultimo === 100 && v.cuenta === '91–100 de 100 productos' && await page.isDisabled('#paginas [aria-label="Página siguiente"]'), `la última trae los 10 que quedan y apaga "Siguiente" (${v.n}, ${v.cuenta})`);
  await page.click('#paginas [aria-label="Página anterior"]'); v = await ver(page);
  check(v.act === '3', '"Anterior" vuelve a la 3');

  console.log('\n2) Detalle y filtros');
  await page.click('.prod-card[data-id="61"] .pc-nombre a'); await page.waitForSelector('#ovProd:not([hidden])');
  await page.keyboard.press('Escape'); await page.waitForSelector('#ovProd', { state: 'hidden' }); v = await ver(page);
  check(v.act === '3' && v.primero === 61, 'abrir y cerrar un producto deja en la misma página');
  await page.click('#fChips [data-v="Cabello"]'); v = await ver(page);
  check(v.act === '1' && v.pag === '1 2 3' && v.cuenta === '1–30 de 66 productos', `al elegir una categoría vuelve a la 1 (${v.pag}; ${v.cuenta})`);
  await ir(page, 3); await page.fill('#fBuscar', 'lidherma'); v = await ver(page);
  check(v.act === '1' && v.pag === '1 2' && v.n === 30, `al buscar vuelve a la 1 (${v.pag}; ${v.cuenta})`);
  await page.fill('#fBuscar', 'producto 002'); v = await ver(page);
  check(v.n === 1 && v.pag === '' && v.cuenta === '1 producto', `con un resultado no hay páginas ("${v.cuenta}")`);
  await page.fill('#fBuscar', 'zzz'); v = await ver(page);
  check(v.n === 0 && v.pag === '' && await page.isVisible('.t-estado'), 'sin resultados: el cartel de siempre, sin páginas');
  await page.click('#fLimpiar'); v = await ver(page);
  check(v.act === '1' && v.n === 30 && v.pag === '1 2 3 4', 'limpiar filtros vuelve al catálogo completo, página 1');
  check(page.__err.length === 0, 'sin errores de JavaScript' + page.__err.join(' | '));
  await page.context().close();

  console.log('\n3) Bordes');
  for (const [n, pag, cuenta] of [[30, '', '30 productos'], [31, '1 2', '1–30 de 31 productos']]) {
    page = await abrir(n); v = await ver(page);
    check(v.pag === pag && v.cuenta === cuenta, `${n} productos: ${pag ? 'páginas ' + pag : 'sin páginas'} ("${v.cuenta}")`);
    await page.context().close();
  }

  MUCHAS = true; page = await abrir(100); await ir(page, 2);
  const m = await page.evaluate(() => ({ menu: document.querySelector('nav').getBoundingClientRect().bottom, rot: document.getElementById('fCatRot').getBoundingClientRect().top, busca: document.getElementById('fBuscar').getBoundingClientRect().top, card: document.querySelector('.prod-card').getBoundingClientRect().top }));
  check(m.rot >= m.menu && m.busca >= m.menu && m.card < 800, `con muchas categorías tampoco se corta nada (menú ${Math.round(m.menu)}, rótulo ${Math.round(m.rot)}, buscador ${Math.round(m.busca)}, tarjeta ${Math.round(m.card)})`);
  await page.context().close(); MUCHAS = false;

  console.log('\n4) Celular, 300 productos');
  page = await abrir(300, { width: 360, height: 740 }, true); v = await ver(page);
  check(v.pag === '1 2 3 4 … 10' && v.n === 30, `10 páginas resumidas (${v.pag})`);
  await page.tap('#paginas [aria-label="Página 4"]'); v = await ver(page);
  const cel = await page.evaluate(() => ({ menu: document.querySelector('nav').getBoundingClientRect().bottom, busca: document.getElementById('fBuscar').getBoundingClientRect().top, card: document.querySelector('.prod-card').getBoundingClientRect().top }));
  check(cel.busca >= cel.menu && cel.busca < cel.menu + 60 && cel.card < 740, `al cambiar de página se ven el buscador y los productos (menú ${Math.round(cel.menu)}, buscador ${Math.round(cel.busca)}, tarjeta ${Math.round(cel.card)})`);
  if (process.env.CAPTURAS) await page.screenshot({ path: path.join(process.env.CAPTURAS, 'tienda_cel_arriba.png') });
  check(v.pag === '1 … 3 4 5 … 10' && v.primero === 91, `en la 4 muestra las vecinas (${v.pag})`);
  await page.tap('#paginas [aria-label="Página 10"]'); v = await ver(page);
  check(v.pag === '1 … 7 8 9 10' && v.ultimo === 300, `en la última (${v.pag})`);
  check(await page.evaluate(() => new Set([...document.querySelectorAll('.t-pag')].map(b => Math.round(b.getBoundingClientRect().top))).size) === 1, 'los números entran en una sola fila');
  await page.tap('#paginas [aria-label="Página 8"]'); await page.tap('#paginas [aria-label="Página 7"]');
  check(await page.evaluate(() => new Set([...document.querySelectorAll('.t-pag')].map(b => Math.round(b.getBoundingClientRect().top))).size) === 1, 'y en el medio (con puntos de los dos lados) también');
  check(v.ancho, 'nada se sale de la pantalla a lo ancho');
  if (process.env.CAPTURAS) { await page.locator('#paginas').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(process.env.CAPTURAS, 'tienda_cel.png') }); const p2 = await abrir(100); await ir(p2, 2); await p2.screenshot({ path: path.join(process.env.CAPTURAS, 'tienda_pc_arriba.png') }); await p2.locator('#paginas').scrollIntoViewIfNeeded(); await p2.screenshot({ path: path.join(process.env.CAPTURAS, 'tienda_pc.png') }); }
  await browser.close();
  console.log(`\nResultado: ${ok} OK, ${fail} fallidos`);
  process.exitCode = fail ? 1 : 0;
})().catch(e => { console.error('ERROR', e); process.exit(2); });
