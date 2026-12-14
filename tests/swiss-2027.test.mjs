import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { taxForYear, swissTariffYear } from '../dist/assets/tax-data.mjs';
import { CANTONS, decodeSwissTariff, swissMonthlyTax } from '../dist/assets/swiss.mjs';
import { defaults, profileFrom, readSnapshotInputs } from '../dist/assets/scenario.mjs';
import { calculateCountry } from '../dist/assets/country-workspace.mjs';
import { foreignPaymentPlan } from '../dist/assets/payment-plan.mjs';
import { buildReport, renderReport, reportCsv } from '../dist/assets/reporting.mjs';
import { suggestedLocalPremium } from '../dist/assets/planning.mjs';

const metadata=JSON.parse(await readFile(new URL('../docs/swiss/source-2027.json',import.meta.url)));
const premiums=JSON.parse(await readFile(new URL('../docs/swiss/premiums-2027.json',import.meta.url)));
const oracle=JSON.parse(await readFile(new URL('./swiss-2027-oracle.json',import.meta.url)));
const tariffs={};
for(const canton of Object.keys(metadata.cantons)){
  const packed=await import(`../dist/assets/ch-tariffs-2027-${canton.toLowerCase()}.mjs`);
  tariffs[canton]=await decodeSwissTariff(packed.default,{year:2027,canton});
}
const oldPacked=await import('../dist/assets/ch-tariffs-fr.mjs');
const oldTariff=await decodeSwissTariff(oldPacked.default,{year:2026,canton:'FR'});
function job(canton,year=2027,extra={}){
  const raw={...defaults,taxYear:String(year),foreignCountry:'ch',calculatorCountry:'ch',chCanton:canton,...extra};
  return calculateCountry(raw,{ch:profileFrom(raw)},'ch',{swissData:year===2026?oldTariff:tariffs[canton]});
}

test('Veröffentlichte 2027-Kantone stimmen mit den geprüften Quelldateien überein',()=>{
  assert.equal(Object.keys(metadata.cantons).length,21);
  assert.deepEqual([...taxForYear(2027).swissTariffCantons].sort(),Object.keys(metadata.cantons).sort());
  for(const canton of Object.keys(CANTONS)){
    assert.equal(swissTariffYear(2026,canton),2026);
    assert.equal(swissTariffYear(2027,canton),tariffs[canton]?2027:2026);
  }
  for(const data of Object.values(tariffs)){
    assert.equal(data.year,2027);
    assert.ok(/^2026\d{4}$/.test(data.created));
  }
});

for(const canton of Object.keys(tariffs))test(`2027 ${canton}: vier Tarifkombinationen stimmen mit Original-Records überein`,()=>{
  const cases=oracle.cases.filter(c=>c.canton===canton);
  assert.equal(cases.length,4);
  for(const c of cases){
    const result=swissMonthlyTax(c.income,canton,c.code,tariffs[canton]);
    assert.equal(result.tax,c.tax,c.code+' / '+c.income);
    assert.equal(result.code,c.actualCode);
  }
});

test('Bekannter 2027-Tarif ersetzt die Übergangsschätzung auch im Bericht',()=>{
  const fresh=job('FR');
  assert.equal(fresh.inputs.sourceQuote.year,2027);
  assert.equal(fresh.inputs.sourceQuote.provisional,false);
  assert.ok(fresh.inputs.notes.some(note=>note.includes('amtlichem Kantonstarif FR für 2027')));
  assert.ok(!fresh.inputs.notes.some(note=>note.includes('Kantonstarif 2026')));
  const report=buildReport([fresh]);
  assert.ok(report.countries[0].basis.some(row=>row.value.includes('FR / A0N · 2027')));
  for(const detailed of [false,true])for(const out of [renderReport(report,{detailed}),reportCsv(report,{detailed})]){
    assert.match(out,/Kantonstarif FR für 2027/);
    assert.doesNotMatch(out,/Kantonstarif 2026/);
  }
});

test('2026 wird nach einer 2027-Rechnung weiterhin mit dem richtigen Originaltarif berechnet',()=>{
  const before=job('FR',2026);
  job('FR',2027);
  const oldSnapshot={schema:'grenzgehalt/4',year:2026,inputs:{...before.inputs.raw}};
  const loaded=readSnapshotInputs(oldSnapshot);
  const after=calculateCountry(loaded,{ch:profileFrom(loaded)},'ch',{swissData:oldTariff});
  assert.deepEqual(after.plan,before.plan);
  assert.equal(after.inputs.sourceQuote.year,2026);
  assert.notEqual(after.result.sourceCHF,job('FR',2027).result.sourceCHF);
});

test('Falscher Tarifjahrgang oder Kanton wird bei Decoder, Rechner und Zahltagen zurückgewiesen',async()=>{
  await assert.rejects(decodeSwissTariff(oldPacked.default,{year:2027,canton:'FR'}),/Jahr und Kanton/);
  await assert.rejects(decodeSwissTariff(oldPacked.default,{year:2026,canton:'GE'}),/Jahr und Kanton/);
  const raw={...defaults,taxYear:'2027',foreignCountry:'ch',calculatorCountry:'ch',chCanton:'FR'};
  assert.throws(()=>calculateCountry(raw,{ch:profileFrom(raw)},'ch',{swissData:oldTariff}),/Steuerjahr/);
  const fresh=job('FR');
  assert.throws(()=>foreignPaymentPlan(fresh.inputs,fresh.result,{swissData:oldTariff}),/Steuerjahr und Kanton/);
});

test('BAG-KVG-Prämien 2027 werden nach Kanton, Alter und Wohnstaat ausgewählt',()=>{
  for(const [canton,values] of Object.entries(premiums.residenceCH.premiums)){
    assert.equal(suggestedLocalPremium({year:2027,country:'ch',resident:true,canton,age:'standard'}),values[0]);
    assert.equal(suggestedLocalPremium({year:2027,country:'ch',resident:true,canton,age:'chUnder25'}),values[1]);
  }
  assert.equal(suggestedLocalPremium({year:2027,country:'ch',resident:false,canton:'SG',age:'standard'}),447.4);
  assert.equal(suggestedLocalPremium({year:2027,country:'ch',resident:false,canton:'SG',age:'chUnder25'}),429.2);
  assert.equal(suggestedLocalPremium({year:2026,country:'ch',resident:true,canton:'ZH',age:'standard'}),451.3);
  assert.equal(suggestedLocalPremium({year:2027,country:'ch',resident:true,canton:'ZH',age:'standard'}),477);
});

test('Eigene KVG-Prämie hat Vorrang vor den neu eingespielten BAG-Richtwerten',()=>{
  const fresh=job('FR',2027,{chResidence:'ch',healthType:'local',localHealthCHF:'300',fx:'1'});
  assert.equal(fresh.inputs.li.health,300);
  assert.ok(!fresh.inputs.notes.some(note=>note.includes('KVG-Prämie als BAG-Richtwert')));
});

test('Wallis 2027 berücksichtigt den gesenkten Familienzulagenbeitrag im Jahres- und Monatsabzug',()=>{
  const fresh=job('VS',2027,{liAnnual:'100000'});
  assert.equal(fresh.result.contributions.regional,101);
  assert.equal(fresh.plan.regular.contributions.regional,7.77);
  assert.equal(taxForYear(2026).chRegional.VS,.00131);
});

test('LI-PK-Eintrittsschwelle 2027 gilt erst ab 14.940 CHF; 2026 behält 14.700 CHF',()=>{
  const raw={...defaults,calculatorCountry:'li',foreignCountry:'li',liAnnual:'14800'};
  const old=calculateCountry(raw,{li:profileFrom(raw)},'li');
  const fresh=calculateCountry({...raw,taxYear:'2027'},{li:profileFrom(raw)},'li');
  const threshold=calculateCountry({...raw,taxYear:'2027',liAnnual:'14940'},{},'li');
  assert.ok(old.inputs.li.pension>0);
  assert.equal(fresh.inputs.li.pension,0);
  assert.equal(threshold.inputs.li.pension,971.1);
});

for(const year of [2026,2027])test(year+' BAG: Alter 18, 19–24, 25 und ab 26 bei Wohnsitz CH und AT',async()=>{
  const values=JSON.parse(await readFile(new URL('../docs/swiss/premiums-'+year+'.json',import.meta.url)));
  assert.deepEqual(Object.keys(values.residenceCH.premiums).sort(),Object.keys(CANTONS).sort());
  assert.equal(Object.values(values.residenceAT.childTariffs).sort((a,b)=>a-b)[6],values.residenceAT.premiums[2]);
  for(const canton of Object.keys(CANTONS))for(const resident of [true,false]){
    const rates=resident?values.residenceCH.premiums[canton]:values.residenceAT.premiums;
    for(const [age,index] of [['ch18',2],['chUnder25',1],['chAge25',1],['ch25',0]]){
      assert.equal(suggestedLocalPremium({year,country:'ch',resident,canton,age}),rates[index],canton+' '+age);
    }
  }
  const career=pensionAge=>job('FR',year,{pensionAge,healthType:'local',fx:'1'}).inputs.li;
  assert.equal(career('chUnder25').pension,0);
  assert.equal(career('chAge25').health,429.2);
  assert.ok(career('chAge25').pension>0);
  assert.equal(career('chAge25').pension,career('ch25').pension);
});

test('SH: Sozialfonds auf den ALV-Lohn begrenzt, auch bei Sonderzahlungen',()=>{
  for(const [liAnnual,annual,monthly] of [['100000',40,3.08],['240000',59.28,4.94]]){
    const sh=job('SH',2027,{liAnnual});
    assert.equal(sh.result.contributions.regional,annual);
    assert.equal(sh.plan.regular.contributions.regional,monthly);
  }
});

test('Genf: die Tarifstufe beginnt erst beim glatten Grenzbetrag (amtliche Tabelle A0, Seite 3)',()=>{
  assert.equal(swissMonthlyTax(7499.95,'GE','A0N',tariffs.GE).rate,.1216);
  assert.equal(swissMonthlyTax(7500,'GE','A0N',tariffs.GE).rate,.1223);
  assert.equal(job('GE',2027,{liAnnual:'89999',liPayments:'12'}).inputs.sourceQuote.rate,.1216);
  assert.equal(job('GE',2027,{liAnnual:'90000',liPayments:'12'}).inputs.sourceQuote.rate,.1223);
});
