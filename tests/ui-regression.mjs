#!/usr/bin/env node
// node tests/ui-regression.mjs
// Optional GRENZ_URL=http://127.0.0.1:4173/ or GRENZ_DIST=/absolute/path/to/dist
// Run individual cases by passing their IDs, e.g. node tests/ui-regression.mjs retry import
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');

const root = resolve(process.env.GRENZ_DIST || fileURLToPath(new URL('../dist/',import.meta.url)));
const url = new URL(process.env.GRENZ_URL || 'http://127.0.0.1:48928/');
assert(['http:', 'https:'].includes(url.protocol) && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname),
  'GRENZ_URL muss eine lokale Loopback-Adresse sein.');
const types = {'.html':'text/html', '.css':'text/css', '.mjs':'text/javascript', '.js':'text/javascript', '.svg':'image/svg+xml'};
const tests = [];
const test = (id, description, fn) => tests.push({id, description, fn});
const notGross = amount => assert.match(amount.trim(), /^(?:0(?:[.,]0+)?)?$/, 'Gehalt nach Zurücksetzen noch befüllt');
const swiss = /\/ch-tariffs-(?:\d{4}-)?[a-z]{2}\.mjs$/i;
const blocked = /(?:fehler|fehl|unvollständig|prüf|laden|verfügbar|dritt|zusätzlich|Schweiz|Tarif|Vergleich|ergänz|gültig|berechnet|export)/i;

async function harness(context) {
  const net = {tariffs: [], reject: 0, paypal: []};
  const pageErrors = [];
  // No external requests or service workers. Without GRENZ_URL, Chromium receives
  // all local assets directly from dist. No local server is required.
  await context.route('**/*', async route => {
    const req = route.request(), target = new URL(req.url());
    if (target.origin !== url.origin || req.method() !== 'GET') {
      if (/paypal/i.test(target.hostname)) net.paypal.push(target.href);
      return route.abort('blockedbyclient');
    }
    if (swiss.test(target.pathname)) {
      net.tariffs.push(target.href);
      if (net.tariffDelay) await net.tariffDelay;
      if (net.reject > 0) {
        net.reject--;
        return route.abort('failed');
      }
    }
    if (process.env.GRENZ_URL) {
      // The local Python dev server may reset concurrent connections at startup.
      try { return await route.fulfill({response: await route.fetch({maxRedirects:0,maxRetries:3})}); }
      catch (error) {
        if (!req.frame().isDetached()) pageErrors.push(error.message);
        return route.abort('failed');
      }
    }
    const path = resolve(root, '.' + decodeURIComponent(target.pathname === '/' ? '/index.html' : target.pathname));
    if (!path.startsWith(root + sep)) return route.abort();
    try {
      const body = await readFile(path);
      return route.fulfill({body, contentType:types[extname(path)] || 'application/octet-stream'});
    } catch { return route.fulfill({status:404, body:'Not found'}); }
  });
  await context.routeWebSocket('**/*', socket => socket.close());
  await context.addInitScript(() => {
    // Capture the generated link in isolated page memory. Never touch the OS clipboard.
    Object.defineProperty(navigator,'clipboard',{value:{writeText:async text => { window.__ggLink = text; }}});
    window.print = () => { window.__ggPrint = document.querySelector('#print-report')?.textContent; };
  });
  const p = await context.newPage();
  p.setDefaultTimeout(4500);
  p.on('pageerror', e => pageErrors.push(e.message));
  const el = selector => p.locator(selector).first();
  const click = selector => el(selector).click();
  const fill = (selector, v) => el(selector).fill(v);
  const select = (selector, v) => el(selector).selectOption(v);
  const value = selector => el(selector).inputValue();
  const text = async selector => (await el(selector).textContent()).replace(/\s+/g,' ').trim();
  const main = country => click('label:has([name="calculatorCountry"][value="'+country+'"])');
  const compare = country => click('label:has([name="comparisonCountry"][value="'+country+'"])');
  const view = v => click('nav [data-view="'+v+'"]');
  const ready = () => el('#result-content .budget-sheet').waitFor({state:'visible'});
  const exportMenu = async () => { if (!await el('#export-menu').isVisible()) await click('#export-toggle'); };
  const download = async type => {
    await ready();
    await exportMenu();
    await click('#'+type+'-button');
    await el('#export-support-dialog[open]').waitFor();
    const [download] = await Promise.all([p.waitForEvent('download'), click('#export-support-continue')]);
    const chunks = [];
    for await (const chunk of await download.createReadStream()) chunks.push(chunk);
    const buffer = Buffer.concat(chunks);
    await download.delete();
    return {name:download.suggestedFilename(), buffer, mimeType:type === 'json' ? 'application/json' : 'text/csv'};
  };
  const json = async () => JSON.parse((await download('json')).buffer.toString('utf8'));
  const load = async file => {
    await p.setInputFiles('#import-file',file);
    await p.waitForFunction(() => document.querySelector('#import-file').files.length === 0);
  };
  const share = async () => {
    await exportMenu();
    await click('#share-button');
    await click('#share-confirm');
    const link = await p.evaluate(() => window.__ggLink || document.querySelector('#share-url').value);
    const hash = new URL(link).hash;
    assert.ok(hash.startsWith('#rechnung='), 'Rechenlink fehlt');
    return JSON.parse(Buffer.from(hash.slice('#rechnung='.length), 'base64url').toString('utf8'));
  };
  const third = async () => {
    await view('compare');
    await click('[data-section="third-offer"] > summary');
    await click('#compare-three');
  };
  await p.goto(url.href);
  await ready();
  return {p, net, pageErrors, el, click, fill, select, value, text, main, compare, view,
    ready, exportMenu, download, json, load, share, third};
}

test('reset','LI/CH-Vergleich bleibt beim Zurücksetzen erhalten und alle Gehälter werden geleert',
  async ({el, main, fill, click, view, compare, text, value, ready}) => {
    await main('ch'); await ready(); await fill('#li-annual','106000');
    await main('li'); await fill('#li-annual','70000');
    await view('compare'); await compare('ch'); await ready();
    await click('#remember'); await click('#clear-button');
    assert.equal(await value('[name=calculatorCountry]:checked'), 'li');
    assert.equal(await value('[name=comparisonCountry]:checked'), 'ch');
    assert.ok(await el('.comparison-selection').isVisible(), 'Vergleichsseite verlassen');
    assert.equal(await el('#remember').isChecked(), false);
    assert.equal(await text('#hero-budget'), '—', 'Altes oder fiktives Budget bleibt sichtbar');
    notGross(await value('#li-annual'));
    await view('calculator'); notGross(await value('#li-annual'));
    await main('ch'); notGross(await value('#li-annual'));
    await main('at'); notGross(await value('#at-gross'));
  });

test('family','Familienentwurf 75 % aus 2027 ist nach Wechsel auf 2026 wieder gültig',
  async ({click, fill, select, value, el, text}) => {
    await select('#tax-year','2027'); await click('#option-family'); await fill('#children-young','1');
    await select('#family-share','0.75'); await click('#option-family');
    await select('#tax-year','2026'); await click('#option-family');
    assert.ok(['0','0.5','1'].includes(await value('#family-share')), '2027-Anteil im 2026-Entwurf');
    assert.ok(!await el('#validation').isVisible(), await text('#validation'));
    assert.notEqual(await text('#hero-budget'), '—');
  });

async function example({main, fill, ready, click}) {
  await main('ch'); await ready(); await fill('#li-annual','106543');
  await main('li'); await click('#example-button'); await ready();
}
test('example','Fiktives LI-Beispiel enthält im Vergleich keine früheren CH-Eingaben', async h => {
  await example(h);
  await h.view('compare'); await h.compare('ch'); await h.ready();
  assert.notEqual((await h.value('#li-annual')).replace(/\D/g,''),'106543');
});
test('privacy','JSON und Rechenlink des Beispiels enthalten keine persönlichen CH-Daten', async h => {
  await example(h);
  const payloads = [await h.json(), await h.share()];
  const offenders = payloads.map((o,i) => {
    assert.equal(o.example,true);
    return JSON.stringify(o).includes('106543') ? ['JSON','Rechenlink'][i] : null;
  }).filter(Boolean);
  assert.deepEqual(offenders, [], 'Persönliches CH-Gehalt in ' + offenders.join(' und '));
});

test('share','Einzellinks enthalten nur die gewählte Stelle und lassen sich wieder öffnen',async h=>{
  await h.main('ch'); await h.ready(); await h.fill('#li-annual','106543');
  await h.main('at'); await h.fill('#at-gross','6789');
  await h.main('li'); await h.fill('#li-annual','98765');
  const snapshot=await h.share();
  assert.ok(!JSON.stringify(snapshot).includes('106543'));
  assert.ok(!JSON.stringify(snapshot).includes('6789'));
  assert.equal(snapshot.inputs.liAnnual,'98765');
  assert.deepEqual(Object.keys(snapshot.countryProfiles),['li']);
  const url=await h.p.evaluate(()=>window.__ggLink);
  await h.main('ch'); await h.ready();
  await h.p.goto(url);
  await h.p.waitForFunction(()=>document.querySelector('#li-annual').value==='98765');
  await h.ready();
  assert.equal(await h.value('[name=calculatorCountry]:checked'),'li');
});

test('fees','Wechsel NBU/KTG von Prozent auf CHF verwendet Mobilitätsbonus und Essenszuschuss',
  async ({click, fill, select, json}) => {
    await click('#option-planning'); await fill('#plan-mobilityCHF','800'); await fill('#plan-mealsCHF','200');
    await click('#li-exact'); await fill('[name=exactNbu]','1'); await fill('[name=exactKtg]','0,5');
    const a = await json();
    assert.equal(a.country_calculations.li.applied.li.nbuAnnual,1020);
    await select('#contribution-unit','annual');
    const b = await json();
    assert.equal(b.country_calculations.li.applied.li.nbuAnnual,1020);
    assert.equal(b.country_calculations.li.applied.li.ktgAnnual,510);
    assert.equal(b.payment_plans.li.annual.available,a.payment_plans.li.annual.available);
    await select('#contribution-unit','percent');
    const c = await json();
    assert.equal(c.country_calculations.li.applied.li.nbuAnnual,1020);
    assert.equal(c.country_calculations.li.applied.li.ktgAnnual,510);
  });

test('residence','CH-Wohnsitz zeigt Schweiz und KVG, kein österreichisches ÖGK-Modell',
  async ({main, select, ready, text}) => {
    await main('ch'); await ready(); await select('[name=chResidence]','ch');
    assert.doesNotMatch(await text('#country-eyebrow'),/Österreich/i);
    assert.match(await text('#country-eyebrow'), /Schweiz/i);
    assert.doesNotMatch(await text('#li-mode-description'), /ÖGK/i);
    assert.match(await text('.report-basis'),/KVG/i);
  });

test('print','AT mit 12 Bezügen nennt in der detaillierten Druckansicht keine 14 Gehälter',
  async ({main, click, select, exportMenu, text}) => {
    await main('at'); await click('#option-atExtras'); await select('#plan-atPayments','12');
    await exportMenu(); await select('#report-detail','detailed');
    assert.match(await text('.report-basis'), /Gehaltszahlungen\s*\/\s*Jahr\s*12/i);
    assert.doesNotMatch(await text('#print-report .report-country'), /14\s*(?:Gehälter|Bezüge)/i);
  });

test('year','Hinweise für 2027 widersprechen der gewählten Vorschau nicht', async ({select, view, text}) => {
  await select('#tax-year','2027'); await view('method');
  assert.doesNotMatch(await text('#method-view'), /Nur 2026\s*[;,.]\s*2027 erst/i);
  await view('help');
  assert.doesNotMatch(await text('#help-view'), /Näherungswerte für das Steuerjahr 2026\./i);
});

test('currency','Ohne gültigen Kurs ist die CHF-Ansicht für Österreich gesperrt',
  async ({click, fill, main, el, value}) => {
    await click('#option-fx'); await fill('#fx-rate',''); await main('at');
    assert.equal(await value('#budget-currency'),'EUR');
    assert.ok(await el('#budget-currency option[value=CHF]').evaluate(option=>option.matches(':disabled')), 'CHF wählbar trotz fehlendem Kurs');
  });

async function ordinary(h) {
  await h.main('ch');
  await h.select('[name=chResidence]','ch'); await h.select('[name=chTaxMode]','ordinary');
  await h.fill('#exact-source','12000'); await h.ready();
}
test('taxmode','CH-Wechsel zur Quellensteuer verwendet den Kantonstarif und keine alte Jahressteuer', async h => {
  await h.select('#tax-year','2027');
  await ordinary(h);
  const a = await h.json();
  assert.equal(a.country_calculations.ch.result.localTaxCHF,12000);
  assert.equal(a.country_calculations.ch.result.sourceCHF,0);
  await h.click('#li-exact'); await h.select('[name=chTaxMode]','withholding'); await h.ready();
  const b = await h.json();
  const applied = b.country_calculations.ch.applied;
  assert.ok(applied.sourceQuote, 'Alter Steuerbetrag ersetzt den Schweizer Kantonstarif');
  assert.equal(b.country_calculations.ch.result.localTaxCHF,0);
  assert.equal(b.country_calculations.ch.result.sourceCHF,applied.sourceQuote.tax);
  await h.select('[name=chTaxMode]','ordinary'); await h.ready();
  assert.equal(await h.value('#exact-source'),'12000');
  await h.select('[name=chResidence]','at'); await h.ready();
  assert.equal(await h.value('#exact-source'),'');
});
test('ordinary','Ordentliche Jahressteuer im Druck ohne fiktiven Tarifcode', async h => {
  await ordinary(h);
  const basis = await h.text('.report-basis');
  assert.ok(!/SG\s*\/\s*A\w*\s*·/.test(basis), 'Fiktiver Quellensteuertarif in der Eingabebasis');
});

test('retry','Erneuter Versuch lädt den ausgefallenen Schweizer Tarif tatsächlich nach',
  async ({p, net, main, click, ready}) => {
    net.reject = 1;
    await main('ch');
    await p.locator('[data-retry-swiss]').waitFor();
    assert.equal(net.tariffs.length,1);
    await click('[data-retry-swiss]');
    await p.waitForFunction(() => document.querySelector('[data-retry-swiss], #result-content .budget-sheet'));
    assert.ok(net.tariffs.length >= 2, 'Kein neuer Modulabruf nach Klick auf „Tarif erneut laden“');
    await ready();
  });

async function checkBlocked({p, click, exportMenu, text, el}, types) {
    const downloads = [];
    p.on('download', d => downloads.push(d.suggestedFilename()));
    for (const type of types) {
      await exportMenu(); await click('#'+type+'-button');
      assert.ok(!await el('#export-support-dialog').isVisible(), type+'-Export wird trotz fehlendem Tarif gestartet');
      assert.ok(await el('#toast.visible').isVisible(), 'Fehlender Exporthinweis');
      assert.match(await text('#toast'), blocked);
    }
    assert.deepEqual(downloads,[]);
    assert.equal(await p.evaluate(() => window.__ggPrint), undefined);
}
test('third','Fehlender Schweizer Tarif blockiert unvollständige Exporte mit Fehlermeldung', async h => {
  h.net.reject = Infinity;
  await h.third();
  await h.p.waitForFunction(() => /konnte|nicht verfügbar|fehl|Fehler/i.test(
    document.querySelector('[data-section="third-offer"] [role=status]')?.textContent || ''));
  assert.ok(h.net.tariffs.length > 0);
  await checkBlocked(h, ['json','csv','print']);
});

test('pending','Export aller drei Länder ist erst nach vollständiger Tarifberechnung möglich', async h => {
  let release;
  h.net.tariffDelay = new Promise(resolve => { release = resolve; });
  try {
    await h.third();
    await h.el('[data-section="third-offer"] [role=status]').waitFor();
    await checkBlocked(h,['json']);
  } finally { release(); }
  await h.p.locator('.budget-lane').nth(2).waitFor();
  const result = await h.json();
  assert.equal(result.threeWay,true);
  assert.deepEqual(Object.keys(result.country_calculations).sort(),['at','ch','li']);
});

test('import','CH mit eigener Jahressteuer funktioniert als JSON-Import auch ohne Tariftabelle', async h => {
  h.net.reject = Infinity;
  await ordinary(h);
  const file = await h.download('json');
  const before = await h.text('#hero-budget');
  await h.main('li'); await h.ready();
  await h.load(file);
  assert.equal(await h.value('[name=calculatorCountry]:checked'),'ch',await h.text('#toast'));
  await h.ready();
  assert.equal(await h.value('[name=chTaxMode]'),'ordinary');
  assert.equal(await h.value('#exact-source'),'12000');
  assert.equal(await h.text('#hero-budget'),before);
});

test('roundtrip','Länder, gespeicherte Vergleichsgehälter und Steuerjahr bleiben nach Neuladen und JSON-Import erhalten',
  async h => {
    await h.select('#tax-year','2027'); await h.fill('#li-annual','75000');
    await h.view('compare'); await h.compare('ch'); await h.ready(); await h.fill('#li-annual','98000');
    await h.click('#remember');
    const file = await h.download('json');
    const budgets = () => h.p.locator('.budget-lane strong').allTextContents();
    const initial = await budgets();
    assert.equal(initial.length,2);
    await h.p.reload(); await h.ready();
    assert.equal(await h.value('#tax-year'),'2027');
    assert.deepEqual(await budgets(),initial);
    await h.select('#tax-year','2026'); await h.ready(); await h.fill('#li-annual','60000');
    await h.load(file); await h.ready();
    assert.equal(await h.value('#tax-year'),'2027');
    assert.deepEqual(await budgets(),initial);
    await h.view('calculator');
    assert.equal((await h.value('#li-annual')).replace(/\D/g,''),'75000');
  });

test('age','LI- und CH-Altersgrenzen und die AVAB-Grenze wechseln mit dem Steuerjahr',async h=>{
  await h.select('#tax-year','2027');
  assert.match(await h.text('#avab-income-limit'),/7[. ]579/);
  await h.select('#health-type','local');
  await h.click('#option-planning');
  await h.select('#plan-pensionAge','li20');
  assert.match(await h.text('#local-health-estimate'),/2027.*203,03/);
  assert.match(await h.text('.year-notice'),/92 CHF/);
  await h.select('#tax-year','2026');
  assert.match(await h.text('#avab-income-limit'),/7[. ]411/);
  assert.match(await h.text('#local-health-estimate'),/2026.*197,07/);
  await h.main('ch'); await h.ready();
  await h.select('#health-type','local'); await h.click('#option-planning');
  await h.select('#plan-pensionAge','chAge25');
  assert.match(await h.text('#local-health-estimate'),/429,20/);
  await h.select('#plan-pensionAge','ch18');
  assert.match(await h.text('#local-health-estimate'),/134,10/);
  await h.select('#tax-year','2027'); await h.ready();
  assert.match(await h.text('#local-health-estimate'),/139,70/);
});

test('keyboard','Menü, Teilen und Budget behalten eine sinnvolle Tab-Reihenfolge', async ({p,el,click,exportMenu})=>{
  const focused = selector => p.waitForFunction(s=>document.activeElement?.matches(s), selector);
  await el('.hero-jump').press('Enter');
  await focused('#results-panel');
  await p.keyboard.press('Tab');
  await focused('#budget-currency');
  await exportMenu();
  await focused('#report-detail');
  await p.keyboard.press('Tab');
  await focused('#print-button');
  await p.keyboard.press('ArrowDown');
  await focused('#csv-button');
  await el('#import-button').press('Tab');
  assert.equal(await el('#export-menu').isVisible(),false);
  await exportMenu();
  await click('#share-button');
  await p.keyboard.press('Escape');
  await focused('#export-toggle');
  await click('#guide-open');
  await p.keyboard.press('Control+p');
  await p.keyboard.press('Meta+p');
  assert.equal(await p.locator('dialog[open]').count(),1);
  assert.ok(await el('#guide-dialog').isVisible());
  await click('#guide-next');
  await focused('#results-panel');
});

test('responsive','Navigation, Export und Länder bleiben beim Skalieren und Drehen erreichbar',async ({p,el,click,select,exportMenu})=>{
  await select('#tax-year','2027');
  await click('#option-planning');
  await click('#option-commute');
  const fit = async (width,size)=>{
    await select('#text-size',String(size));
    await p.setViewportSize({width,height:800});
    const layout = await p.evaluate(()=>{
      const rect = s=>document.querySelector(s).getBoundingClientRect();
      const nav = [...document.querySelectorAll('nav [data-view="compare"]')].filter(e=>e.offsetWidth);
      const a=rect('#page-title'), b=rect('.hero-readout');
      return {
        navigation:nav.length,
        header:!rect('.mobile-nav').height||rect('.mobile-nav').top>=rect('.header-inner').bottom-1,
        title:a.right<=b.left+1||a.bottom<=b.top+1,
        page:document.documentElement.scrollWidth<=innerWidth+1,
        amounts:[...document.querySelectorAll('.pay-amount')].every(e=>e.offsetHeight<=parseFloat(getComputedStyle(e).lineHeight)+1)
      };
    });
    assert.deepEqual(layout,{navigation:1,header:true,title:true,page:true,amounts:true},width+' px bei '+size+' %');
  };
  for (const [width,size] of [[320,150],[390,100],[820,150],[1130,115],[1280,100],[390,115]]){
    await fit(width,size);
    await exportMenu();
    const box=await el('#export-menu').boundingBox();
    assert.ok(box.x>=0&&box.x+box.width<=width+1,'Exportmenü abgeschnitten');
    await p.keyboard.press('Escape');
  }
  await click('nav [data-view=compare]:visible');
  await fit(768,150);
  await fit(320,150);
  await click('nav [data-view=method]:visible');
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
});

test('align','Länderspezifische Eingaben teilen dieselbe Grundlinie und zeigen den gewählten Text',async ({p,main,ready,click,select})=>{
  const row=async ids=>{
    const boxes=await p.evaluate(list=>list.map(id=>{
      const el=document.getElementById(id);
      const {top,height}=el.getBoundingClientRect();
      return {id,top,height,visible:el.tagName!=='SELECT'||el.nextElementSibling?.textContent===el.selectedOptions[0].label};
    }),ids);
    assert.ok(boxes.every(b=>b.visible&&b.height>0&&Math.abs(b.top-boxes[0].top)<1&&Math.abs(b.height-boxes[0].height)<1),JSON.stringify(boxes));
  };
  await click('#option-planning');
  await row(['plan-pensionAge','plan-liEmployer','plan-liWorkload']);
  await main('ch'); await ready();
  await select('#ch-canton','BE'); await ready();
  await row(['plan-chResidence','ch-canton','ch-tariff','ch-children']);
  await row(['li-annual','li-payments','health-type']);
  await select('#health-type','local');
  await row(['li-annual','li-payments','health-type']);
});

test('focus','Schweizer Tarif im Dreiervergleich lädt ohne Fokusverlust nach',async ({net,p,third,el})=>{
  let finish;
  net.tariffDelay=new Promise(resolve=>{finish=resolve;});
  try {
    await third();
    await el('#compare-three').focus();
  } finally { finish(); }
  await p.locator('.budget-lane').nth(2).waitFor();
  assert.ok(await el('#compare-three').evaluate(e=>e===document.activeElement));
});

test('validation','Fehlendes Hauptangebot lässt sich aus dem Vergleich korrigieren',async ({fill,view,el,click,text})=>{
  await fill('#li-annual','abc');
  await view('compare');
  assert.match(await text('#validation'),/Liechtenstein/);
  await click('.results-empty [data-view="calculator"]');
  assert.ok(await el('#li-annual').isVisible());
  await fill('#li-annual','95000');
  assert.ok(await el('.budget-sheet').isVisible());
});

const ids = process.argv.slice(2);
const selected = tests.filter(t => !ids.length || ids.includes(t.id));
assert.ok(selected.length && ids.every(id => tests.some(t => t.id === id)), 'Bekannte Tests: '+tests.map(t=>t.id).join(', '));
const browser = await chromium.launch({headless:true});
let failed = 0;
try {
  for (const {id, description, fn} of selected) {
    const context = await browser.newContext({locale:'de-AT',timezoneId:'Europe/Vienna',reducedMotion:'reduce',
      viewport:{width:1460,height:1000},serviceWorkers:'block',acceptDownloads:true});
    try {
      const h = await harness(context);
      await fn(h);
      assert.deepEqual(h.pageErrors,[], 'Unerwartete JavaScript-Fehler: '+h.pageErrors.join(' / '));
      assert.deepEqual(h.net.paypal,[], 'Unerwarteter PayPal-Abruf');
      console.log('OK   '+id+' · '+description);
    } catch (e) {
      failed++;
      console.error('FAIL '+id+' · '+description+'\n     '+String(e.message).slice(0,600).replaceAll('\n','\n     '));
    } finally { await context.close(); }
  }
} finally { await browser.close(); }
console.log((selected.length-failed)+'/'+selected.length+' erfolgreich.');
if (failed) process.exitCode = 1;
