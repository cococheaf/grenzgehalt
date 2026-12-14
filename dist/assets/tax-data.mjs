// Each calculation selects its own immutable annual dataset. Historical files default to 2026.
export const TAX = Object.freeze({
  year: 2026, verified: '2026-10-25',
  brackets: [[13539,0],[21992,.2],[36458,.3],[70365,.4],[104859,.48],[1000000,.5],[Infinity,.55]],
  employee: { monthlyCap: 6930, specialCap: 13860, marginal: 551.10, health:.0387, pension:.1025, chamber:.005, housing:.005, housingVienna:.0075, alv:[[2225,0],[2427,.01],[2630,.02],[Infinity,.0295]] },
  credits: { traffic:496,partnerLimit:7411, expenses:132, childYoung:2000.16, childAdult:700.08, avab:[0,612,828], avabThird:1101, avabExtra:273 },
  special: { free:620, exemption:2615, assessmentFloor:2490, bands:[[620,0],[24380,.06],[25000,.27],[33333,.3575]] },
  li: { ahv:.04025, iv:.00675, fak:.002, alv:.005, alvCap:126000, accidentCap:148200, source:.04, pensionEntry:14700, healthEmployerMonthly:180.50 },
  ch: { ahv:.0435, iv:.007, eo:.0025, fak:0, alv:.011, alvCap:148200, accidentCap:148200, healthEmployerMonthly:0 },
  chRegional: { GE:.00029, SH:.0004, VD:.0009, VS:.00131 },
  healthMonthly:565.25,
  healthYear:2026, swissTariffYear:2026, swissPremiumYear:2026, preview:false,
  swissPension:{entry:22680,coordination:26460,maximum:90720,minimum:3780},
});
const TAX_2027 = {
  ...TAX, year:2027, verified:'2026-12-14', preview:true,
  brackets:[[13846,0],[22491,.2],[37285,.3],[71960,.4],[107236,.48],[1000000,.5],[Infinity,.55]],
  employee:{...TAX.employee, monthlyCap:7410, specialCap:14820,
    alv:[[2327,.005],[2539,.015],[2751,.025],[Infinity,.0295]],
    alvNew:[[2327,.01],[2539,.02],[Infinity,.0295]]},
  credits:{...TAX.credits,traffic:508,partnerLimit:7579,avab:[0,626,847],avabThird:1127,avabExtra:280},
  special:{...TAX.special,exemption:2675,assessmentFloor:2547},
  li:{...TAX.li,pensionEntry:14940,healthEmployerMonthly:184},
  chRegional:{...TAX.chRegional,VS:.00101},
  swissTariffCantons:["AG","AI","AR","BE","BS","FR","GE","GL","GR","JU","LU","NE","NW","OW","SH","SO","TI","UR","VD","VS","ZG"], swissPremiumYear:2027,
  swissPension:{entry:23040,coordination:26880,maximum:92160,minimum:3840},
};
function freezeData(value){
  if(value&&typeof value==='object'&&!Object.isFrozen(value)){
    for(const child of Object.values(value))freezeData(child);
    Object.freeze(value);
  }
  return value;
}
// TAX remains the 2026 export for existing consumers.
for(const value of Object.values(TAX))freezeData(value);
export const TAX_YEARS=Object.freeze({2026:TAX,2027:freezeData(TAX_2027)});
export function taxForYear(year=2026){
  if(!Number.isInteger(year)||!Object.hasOwn(TAX_YEARS,year))throw new Error('Bitte das Steuerjahr 2026 oder 2027 wählen.');
  return TAX_YEARS[year];
}
export function swissTariffYear(year,canton){
  const tax=taxForYear(year);
  return tax.swissTariffCantons?.includes(canton)?tax.year:tax.swissTariffYear;
}
export function calculationNotes(inputs){
  const tax=taxForYear(inputs.li.year);
  if(!tax.preview)return [];
  const notes=['Vorschau 2027 · Datenstand 14.12.2026.'];
  if(inputs.scope!=='foreign'){
    notes.push('Die österreichischen SV-Grenzen sind laut ÖGK noch vorläufig.');
    if(inputs.at.payments===14)notes.push('Österreich rechnet mit der optionalen Neuberechnung der Steuer beim letzten Sonderbezug.');
  }
  if(inputs.scope!=='at'){
    const raw=inputs.raw;
    if(raw.foreignCountry==='ch'&&inputs.sources.sourceAnnual!=='own'){
      const tariffYear=swissTariffYear(tax.year,raw.chCanton);
      notes.push(tariffYear===tax.year?'Schweizer Quellensteuer mit amtlichem Kantonstarif '+raw.chCanton+' für '+tariffYear+'.':'Schweizer Quellensteuer: Im geprüften ESTV-Datenstand fehlt für '+raw.chCanton+' noch der Tarif 2027. Der Kantonstarif 2026 dient als Übergangsschätzung.');
    }
    if(raw.foreignCountry==='li'){
      const subsidy=raw.pensionAge==='li16'?0:['liMinor','liYouth','li20'].includes(raw.pensionAge)?92:184;
      notes.push('LI-PK-Eintrittsschwelle 2027 bei 14.940 CHF. '+(inputs.sources.healthSubsidy==='own'?'Der Arbeitgeber-KK-Beitrag stammt aus deiner Eingabe.':'Der Arbeitgeber-KK-Beitrag beträgt bei Vollzeit '+subsidy+' CHF im Monat.'));
    }
    const local=inputs.li.resident||raw.healthType==='local';
    if(local&&String(raw.localHealthCHF).trim()===''&&raw.foreignCountry==='ch')notes.push('Schweizer KVG-Prämie als BAG-Richtwert 2027. Die eigene Prämie hängt von Versicherer, Franchise und Modell ab.');
    if(local&&String(raw.localHealthCHF).trim()===''&&raw.foreignCountry==='li'&&['liMinor','liYouth','li20'].includes(raw.pensionAge))notes.push('LI-Jugendprämie 2027 als Mittelwert der drei Standardprämien ohne Unfallversicherung (203,03 CHF pro Monat).');
    if(!local&&raw.healthType==='oegk'&&inputs.sources.health!=='own')notes.push('ÖGK-Selbstversicherung mit zuletzt bestätigtem Regelbeitrag 2026 von 565,25 EUR pro Monat. Der Beitrag für 2027 ist noch offen.');
  }
  return notes;
}
export const SOURCES_2027=[
  {title:'Genf · Lohntarif 2027',detail:'Die Genfer Tarifstufen beginnen bei glatten Beträgen. Die Stufe ab 7.500 CHF gilt beispielsweise erst ab Erreichen dieser Grenze.',url:'https://www.ge.ch/document/baremes-2027-perception-impot-source'},
  {title:'SVA Schaffhausen · Sozialfonds 2027',detail:'Arbeitnehmeranteil von 0,04 % auf den ALV-pflichtigen Lohn bis 148.200 CHF pro Jahr.',url:'https://svash.ch/wp-content/uploads/beitragsansaetze_2027.pdf'},
  {title:'LI · OKP-Prämien 2027',detail:'Die drei Jugendprämien ohne Unfalldeckung auf Seite 4 ergeben im Mittel 203,03 CHF. Der Wechsel der Altersgruppe erfolgt im Folgejahr.',url:'https://www.llv.li/serviceportal2/amtsstellen/amt-fuer-gesundheit/pdf_homepage-praemienuebersicht_2027.pdf'},
  {title:'EAK · Wallis 2027',detail:'Der Arbeitnehmeranteil am Berufsbildungsfonds bleibt bei 0,001 %.',url:'https://www.eak.admin.ch/de/kanton-wallis-berufsbildungsfonds-2027'},
  {title:'AHV/IV · Schweizer Beiträge 2027',detail:'AHV, IV und EO zusammen 5,3 % für Arbeitnehmer. ALV 1,1 % bis 148.200 CHF.',url:'https://www.ahv-iv.ch/Portals/0/adam/AHV-IV/mrGPH27LjkSlxRfNCiZNIw/Document/Synoptische%20Tabelle%2021.pdf'},
  {title:'RIS · Aufrollung der Sonderzahlungen',detail:'Bei ganzjähriger Beschäftigung nimmt das Modell 2027 eine Neuberechnung beim letzten Sonderbezug an. Der Arbeitgeber kann darauf verzichten.',url:'https://ris.bka.gv.at/NormDokument.wxe?Abfrage=Bundesnormen&Gesetzesnummer=10004570&Paragraf=77'},
  {title:'FMA Liechtenstein · PK-Versicherungspflicht 2027',detail:'Die Eintrittsschwelle steigt ab 1. Januar 2027 von 14.700 auf 14.940 CHF AHV-pflichtigen Jahreslohn.',url:'https://www.fma-li.li/de/finanzdienstleister/bereich-versicherungen-vorsorgeeinrichtungen/vorsorgeeinrichtungen/laufende-aufsicht'},
  {title:'Wallis · Familienzulagenbeitrag 2027',detail:'Arbeitnehmeranteil ab 2027 neu 0,10 %. Einschließlich des Arbeitnehmeranteils für den Berufsbildungsfonds werden 0,101 % berücksichtigt.',url:'https://www.vs.ch/de/web/communication/detail?articleId=51554741&groupId=529400'},
  {title:'ESTV · Kantonstarife 2027',detail:'Geprüfte Originaldateien für 21 Kantone, Datenstand 14. Dezember 2026. Für übrige Kantone wird der Tarifjahrgang 2026 im Ergebnis ausgewiesen.',url:'https://www.estv.admin.ch/de/quellensteuertarife-import-in-lohnbuchhaltungssysteme'},
  {title:'BAG · KVG-Wohnkantonprämien 2027',detail:'Mittlere Prämien für Erwachsene, junge Erwachsene und Kinder nach Wohnkanton, über Franchisen und Modelle gemittelt.',url:'https://cms.news.admin.ch/fileservice/sdweb-docs-prod-nsbcch-files/files/2026/09/29/f21880a8-516b-414a-8044-15f6e1c84c18.pdf'},
  {title:'BAG · KVG-Prämien bei Wohnsitz Österreich 2027',detail:'Median der 13 Tarife ohne Unfalldeckung. Monatlich 447,40 CHF für Erwachsene, 429,20 CHF für 19- bis 25-Jährige und 139,70 CHF im Jahr des 18. Geburtstags.',url:'https://www.priminfo.admin.ch/downloads/gesamtbericht_eu-2027.pdf'},
  {title:'RIS · Einkommensteuer 2027',detail:'Veröffentlichte Tarifgrenzen, Absetzbeträge und Freigrenzen für Sonderzahlungen. BGBl. II Nr. 260/2026.',url:'https://www.ris.bka.gv.at/Dokumente/BgblAuth/BGBLA_2026_II_260/BGBLA_2026_II_260.html'},
  {title:'ÖGK · Voraussichtliche Werte 2027',detail:'Vorläufige SV-Höchstbeitragsgrundlagen und ALV-Staffeln für bestehende sowie ab 2027 beginnende Dienstverhältnisse.',url:'https://www.sozialversicherung.gv.at/cdscontent/?contentid=10007.912177'},
  {title:'LI · Arbeitgeber-KK-Beitrag 2027',detail:'184 CHF pro Monat für Erwachsene bei Vollzeit, 92 CHF für Jugendliche. Richtprämie Erwachsene 394,51 CHF.',url:'https://www.regierung.li/medienportal-medium/16182/234921/0/medienmitteilung'},
  {title:'BSV · Berufliche Vorsorge 2027',detail:'BVG-Eintrittsschwelle 23.040 CHF und Koordinationsabzug 26.880 CHF. Altersstaffel und eigener Vorsorgeplan bleiben maßgebend.',url:'https://www.bsv.admin.ch/dam/de/sd-web/7b0mzel2zpRw/d_neue-Betraege-2027_bf.pdf'},
  {title:'RIS · Familienbonus ab 2027',detail:'Volle Aufteilung bei Kind unter vier Jahren, erhöhter Familienbeihilfe oder nur einem Anspruchsberechtigten. Sonst 75/25 oder hälftig.',url:'https://www.ris.bka.gv.at/NormDokument.wxe?Abfrage=Bundesnormen&FassungVom=2027-01-01&Gesetzesnummer=10004570&Paragraf=33'},
];
export const SOURCES = [
  {title:'SVA Schaffhausen · Sozialfonds 2026',detail:'Arbeitnehmeranteil von 0,04 % auf den ALV-pflichtigen Lohn bis 148.200 CHF pro Jahr.',url:'https://svash.ch/wp-content/uploads/beitragsansaetze_2026.pdf'},
  {title:'ÖGK · Arbeitslosenversicherung',detail:'Laufender Bezug und Sonderzahlungen werden für die ALV-Staffel getrennt betrachtet.',url:'https://www.oegk.at/cdscontent/?contentid=10007.904620'},
  {title:'LI · Altersgruppen der Krankenversicherung',detail:'Kinder sind prämienfrei. Die Jugendprämie gilt vom Jahr des 17. bis einschließlich jenes des 20. Geburtstags.',url:'https://www.llv.li/de/privatpersonen/gesundheit-vorsorge-und-pflege/krankenversicherung/praemien-beitraege'},
  {title:'LI · Beginn der PK-Beiträge',detail:'Risikoschutz ab dem Jahr des 18. Geburtstags, Alterssparen ab dem Jahr des 20. Geburtstags. Den tatsächlichen Risikobeitrag bitte selbst angeben.',url:'https://www.sozialfonds.li/de/fuer-arbeitnehmer/eintritt/tblid/9'},
  { title:'BAG · Schweizer Krankenkasse 2026', detail:'Mittlere Wohnkantonprämien und KVG-Tarife für Versicherte mit Wohnsitz in Österreich.', url:'https://www.bag.admin.ch/de/krankenversicherung-praemienvergleich' },
  { title:'BAG · Grundversicherung mit Wohnsitz Österreich', detail:'KVG-Prämien 2026 nach Wohnstaat und Versicherer.', url:'https://www.bag.admin.ch/dam/de/sd-web/BQcAQKzAVJgV/gesamtbericht_eu.pdf' },
  { title:'ESTV · Ordentliche Schweizer Steuer', detail:'Steuerrechner für Bund, Wohnkanton und Gemeinde. Betrag im Umzugsszenario übernehmbar.', url:'https://www.estv.admin.ch/de/steuerrechner-steuern-berechnen' },
  { title:'BSV · BVG-Altersgutschriften', detail:'Koordinierter Lohn und Altersstaffel 7 %, 10 %, 15 % und 18 %.', url:'https://www.bsv.admin.ch/de/altersvorsorge-beruflichen-vorsorge' },
  { title:'LI-Steuerverwaltung · Lohnsteuerabzug', detail:'Abzugstabelle für öffentliche Funktionen und Sonderregel für Grenzgänger.', url:'https://www.llv.li/de/unternehmen/steuern-abgaben-versicherung/lohn-quellensteuer-personalvorsorge/lohn-quellensteuer' },
  { title:'LI AHV/IV/FAK · Kinderzulagen', detail:'Ansätze und Koordination bei Grenzgängern.', url:'https://www.ahv.li/leistungen/fak/kinderzulagen' },
  { title:'BMF · Einkommen mit Auslandsbezug', detail:'Amtliche Informationen zu Veranlagung, L 1i und L 17. Gehaltsberechnungen sind Planungswerte.', url:'https://www.bmf.gv.at/themen/steuern/arbeitnehmerveranlagung/lohnsteuer-mit-auslandsbezug/einkuenfte-nichtselbststaendige-arbeit-mit-auslandsbezug.html' },
  { title:'BMF · Werbungskosten und Sonderausgaben', detail:'Kirchenbeiträge können bis 600 EUR berücksichtigt werden. Weitere Werbungskosten ersetzen bei höherem Betrag das Pauschale.', url:'https://www.bmf.gv.at/themen/steuern/arbeitnehmerveranlagung/was-kann-ich-geltend-machen/sonderausgaben/sonderausgaben-im-einzelnen.html' },
  { title:'Liechtenstein · Arbeitgeber-KK-Beitrag', detail:'2026: 180,50 CHF pro Monat für Erwachsene in Vollzeit, zusätzlich zum Vertragsbrutto. Eigene tatsächlich ausgezahlte Werte sind eintragbar.', url:'https://www.llv.li/de/privatpersonen/gesundheit-vorsorge-und-pflege/krankenversicherung/praemien-beitraege' },
  { title:'Rates By Exchange Rate API', detail:'Öffentlicher CHF/EUR-Tagesreferenzkurs. Aktualisierung laut Anbieter einmal täglich; kein steuerlicher Jahresdurchschnitt.', url:'https://www.exchangerate-api.com' },
  { title:'AK Brutto-Netto-Rechner', detail:'Referenz für den österreichischen Standardlohn; unabhängige Implementierung, mit AK-Beispielrechnungen abgeglichen.', url:'https://bruttonetto.arbeiterkammer.at/' },
  { title:'BMF · Steuertarif und Absetzbeträge', detail:'Tarifgrenzen 2026, Verkehrsabsetzbetrag, Familienbonus Plus und AVAB/AEAB.', url:'https://www.bmf.gv.at/themen/steuern/arbeitnehmerveranlagung/steuertarif-steuerabsetzbetraege/steuertarif-steuerabsetzbetraege.html' },
  { title:'ÖGK · Beitragsrechtliche Werte 2026', detail:'SV-Höchstbeitragsgrundlagen, Geringfügigkeit und reduzierte Arbeitslosenversicherung.', url:'https://www.sozialversicherung.gv.at/cdscontent/?contentid=10007.907722' },
  { title:'BMF · Pendlerpauschale', detail:'Entfernungsgrenzen, Fahrtage und Pendlereuro 2026 (6 Euro je Kilometer).', url:'https://www.bmf.gv.at/themen/steuern/arbeitnehmerveranlagung/pendlerfoerderung-das-pendlerpauschale/allgemeines-zum-pendlerpauschale.html-2' },
  { title:'AHV Liechtenstein · Beiträge 2026', detail:'Arbeitnehmeranteile AHV, IV und FAK sowie ALV mit eigener Beitragsgrenze.', url:'https://www.ahv.li/fileadmin/user_upload/Dokumente/Online-Schalter/MB/AHV-IV-FAK-MB-1-01-2026--AHV-IV-FAK-ALV-Beitraege.pdf' },
  { title:'Liechtenstein · Quellensteuer', detail:'4 % des Bruttolohns für österreichische Grenzgänger in privaten Dienstverhältnissen.', url:'https://www.llv.li/servicekonto/steuerverwaltung/quellensteuer-lohnsteuer-unselbstaendige-taetigkeit-und-ersatzeinkuenfte-merkblatt.pdf' },
  { title:'BMF · Einkünfte mit Auslandsbezug', detail:'Anrechnung der liechtensteinischen Bruttoquellensteuer in Österreich und Formular L 17.', url:'https://www.bmf.gv.at/themen/steuern/arbeitnehmerveranlagung/lohnsteuer-mit-auslandsbezug/einkuenfte-nichtselbststaendige-arbeit-mit-auslandsbezug.html' },
  { title:'FMA · Betriebliche Personalvorsorge', detail:'Berichtsjahr 2024: Beitragseinnahmen 551,6 Mio. CHF, rund 40 % Arbeitnehmerbeiträge und 37.605 aktive Versicherte. Grundlage zur Einordnung der PK-Modellannahme.', url:'https://www.fma-li.li/fma-li/documents/publikationen/betriebliche-personalvorsorge-in-liechtenstein/betriebliche-personalvorsorge-in-liechtenstein-2025.pdf' },
  { title:'ÖGK · Grenzgänger nach LI und CH', detail:'ÖGK-Selbstversicherung oder gleichwertiger privater Grundschutz bei anerkannter Befreiung im Arbeitsland. Die Anerkennung ist individuell zu prüfen.', url:'https://www.oegk.at/cdscontent/?contentid=10007.870661&portal=oegkportal' },
  { title:'ESTV · Quellensteuertarife 2026', detail:'Amtliche Lohntabellen aller 26 Kantone, Stand 4. März 2026. A/B/C/H, Kinderabzüge und Kirchensteuer; lokal verdichtet und pro Kanton geladen.', url:'https://www.estv.admin.ch/de/quellensteuertarife-import-in-lohnbuchhaltungssysteme' },
  { title:'ESTV · Berechnungsgrundlagen 2026', detail:'Statistische Berechnungsannahmen zur Pensionskasse (6,5 %) und Nichtberufsunfallversicherung. Keine einheitlichen individuellen Prämiensätze.', url:'https://www.estv.admin.ch/dam/de/sd-web/nuQbhdzXDPm0/qst-berechnungsgrundlagen-2026-de.pdf' },
  { title:'Schweizer AHV/IV · Beitragssätze', detail:'AHV, IV, EO und ALV 2026 sowie Beitragsgrenzen; Arbeitnehmeranteile werden separat angesetzt.', url:'https://www.ahv-iv.ch/de/Formulare/Diverse-Listen/Synoptische-Tabelle-Beitrags-und-Pr%C3%A4miens%C3%A4tze' },
  { title:'BSV · Berufliche Vorsorge', detail:'Eintrittsschwelle 22.680 CHF; Alter und Vorsorgeplan beeinflussen die tatsächlichen Arbeitnehmerbeiträge.', url:'https://www.bsv.admin.ch/fr/prevoyance-vieillesse' },
  { title:'Thurgau · Grenzgänger aus Österreich', detail:'Für in Österreich ansässige Beschäftigte gilt die ordentliche Quellenbesteuerung. Die deutsche Grenzgänger-Sonderregel wird nicht verwendet.', url:'https://steuerpraxis.tg.ch/steuerpraxis/2025-01/stp-114-nr-3-quellenbesteuerung-von-grenzgangerinn' },
  { title:'RIS · DBA Österreich–Schweiz', detail:'Artikel 23: begrenzte Anrechnung der Schweizer Steuer auf die österreichische Einkommensteuer.', url:'https://www.ris.bka.gv.at/GeltendeFassung.wxe?Abfrage=Bundesnormen&Gesetzesnummer=10004202' },
  { title:'BAG · Krankenversicherung für Grenzgänger', detail:'Schweizer Versicherungspflicht, Befreiungsmöglichkeiten und Optionsrecht. ÖGK oder Privat erfordern eine anerkannte Befreiung.', url:'https://www.bag.admin.ch/bag/de/home/versicherungen/krankenversicherung/krankenversicherung-versicherte-mit-wohnsitz-im-ausland/versicherungspflicht/grenzgaengerinnen-ch.html' },
  { title:'Genf · Mutterschaftsversicherung', detail:'AMat-Arbeitnehmerbeitrag 2026: 0,029 % des Bruttos.', url:'https://silgeneve.ch/legis/data/rsg_j5_07p01.htm' },
  { title:'Waadt · Familienergänzungsleistungen', detail:'PC-Fam-Arbeitnehmerbeitrag 2026: 0,09 % des Bruttos.', url:'https://www.vd.ch/gc/seances-du-grand-conseil/point-seance/point/65eab9df-d79b-4404-b46d-d89c41a98d19/meeting/1026869' },
  { title:'CVCI · Kantonale Familienbeiträge', detail:'Wallis: Arbeitnehmeranteil inklusive Berufsbildungsfonds 0,131 %. Weitere Branchenbeiträge können abweichen.', url:'https://avscvci.ch/employeur-cotisations/employeur-allocations-familiales' },
  { title:'Sozialfonds · Beiträge 2026', detail:'Eintrittsschwelle PK 14.700 CHF, variable NBU-/Taggeldprämien und Höchstverdienst 148.200 CHF.', url:'https://www.sozialfonds.li/Portal/UserFiles/Downloads/Merkbl%C3%A4tter/Beitragspflicht%20Sozialversicherungen%202026.pdf' },
  { title:'ÖGK · Selbstversicherung', detail:'Regelbeitrag 2026: 565,25 Euro monatlich. Herabsetzung nur nach tatsächlicher Bewilligung.', url:'https://www.oegk.at/cdscontent/?contentid=10007.867315' },
  { title:'Liechtenstein · Unfallversicherung', detail:'NBU-Beiträge mit versichertem Höchstverdienst von 148.200 CHF; Prämiensatz ist nicht gesetzlich einheitlich; das Modell schätzt ihn mit 1 %.', url:'https://www.llv.li/de/unternehmen/steuern-abgaben-versicherung/unfallversicherung/leistungen' },
  { title:'Liechtenstein · Lohnausweis', detail:'Arbeitgeberbeitrag zur Krankenversicherung außerhalb des liechtensteinischen Bruttolohns.', url:'https://www.llv.li/servicekonto/steuerverwaltung/lohnausweis-haeufigste-fragen.pdf' },
  { title:'BMF · Kranken- und Vorsorgebeiträge', detail:'Abzugsfähige Pflichtbeiträge und steuerpflichtiger Arbeitgeberzuschuss; freiwillige Zusatzprämien sind nicht pauschal abzugsfähig.', url:'https://findok.bmf.gv.at/findok/volltext?segmentId=5f84fac4-c128-4bdd-9553-889266f4a2d7' },
  { title:'RIS · § 41 EStG · Veranlagung', detail:'Zusätzliche 30-%-Steuerbegrenzung bei ausländischen Sonderzahlungen und Jahressechstel bis 25.000 EUR.', url:'https://ris.bka.gv.at/NormDokument.wxe?Abfrage=Bundesnormen&FassungVom=2026-10-25&Gesetzesnummer=10004570&Paragraf=41' },
  { title:'RIS · § 67 EStG', detail:'Begünstigte Sonderzahlungen, Jahressechstel, Freibetrag und Freigrenze.', url:'https://www.ris.bka.gv.at/NormDokument.wxe?Abfrage=Bundesnormen&Gesetzesnummer=10004570&Paragraf=67&FassungVom=2026-10-25' },
];
