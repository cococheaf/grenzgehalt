import { taxForYear } from './tax-data.mjs?v=4.26.2';

// Optional planning parameters leave earlier saved scenarios on their original model.
export const planningDefaults = Object.freeze({
  atPayments: '14',
  atChurch: '0',
  atExpenses: '0',
  liEmployer: 'private',
  liCivil: 'single',
  liWorkload: '100',
  pensionAge: 'standard',
  chResidence: 'at',
  chTaxMode: 'withholding',
  chPriceFactor: '1',
  localHealthCHF: '',
  mobilityCHF: '0',
  mealsCHF: '0',
  parkingCHF: '0',
  familyCashCHF: '0',
  liChildAges: '',
  liTwins: false,
});

export const foreignPlanningKeys = Object.keys(planningDefaults).filter(key => !key.startsWith('at'));

// BAG monthly means for ages 26+, 19–25 and up to 18. See docs/swiss/premiums-{year}.json.
const swissPremiums = {2026:{
  AG:[440.2,301.4,115.0], AI:[321.4,213.4,86.8], AR:[406.1,278.7,106.2], BE:[470.7,317.7,120.4],
  BL:[522.6,359.3,136.9], BS:[546.1,392.7,148.9], FR:[442.6,302.8,115.0], GE:[585.4,435.8,151.3],
  GL:[415.4,278.9,111.7], GR:[399.8,277.7,107.6], JU:[520.5,326.1,126.9], LU:[403.9,273.8,104.6],
  NE:[530.8,361.3,134.8], NW:[376.2,259.2,96.8], OW:[371.1,254.0,95.5], SG:[407.2,277.0,107.5],
  SH:[444.4,309.3,113.5], SO:[466.7,313.8,118.2], SZ:[399.2,265.5,103.0], TG:[413.0,283.9,110.8],
  TI:[582.3,404.2,148.2], UR:[361.6,231.5,91.9], VD:[526.6,371.1,141.9], VS:[436.1,295.7,111.2],
  ZG:[311.2,226.8,87.0], ZH:[451.3,317.2,122.9],
},2027:{
  AG:[464.7,315.9,121.3], AI:[340.5,225.8,92.2], AR:[422.3,289.0,110.2], BE:[494.4,336.7,125.8],
  BL:[544.5,375.2,142.2], BS:[570.6,408.5,155.2], FR:[465.5,318.1,120.1], GE:[610.6,453.0,157.7],
  GL:[426.5,288.0,117.2], GR:[415.6,291.9,111.4], JU:[551.0,346.1,134.8], LU:[422.2,284.5,109.1],
  NE:[558.8,377.6,140.8], NW:[397.2,269.6,101.3], OW:[386.7,262.6,99.4], SG:[427.4,291.0,112.8],
  SH:[470.6,329.3,119.6], SO:[493.5,332.4,124.6], SZ:[418.5,277.1,107.7], TG:[433.2,298.0,115.9],
  TI:[603.6,418.4,153.2], UR:[377.7,241.2,96.2], VD:[543.5,382.1,146.3], VS:[460.9,310.1,116.5],
  ZG:[324.9,234.7,90.7], ZH:[477.0,333.8,129.9],
}};
const swissPremiumsAT={2026:[447.40,429.20,134.10],2027:[447.40,429.20,139.70]};
export function suggestedLocalPremium({country, resident, canton, age, year=2026}) {
  taxForYear(year);
  if(country==='li'){
    if(age==='li16')return 0;
    const youth=['liMinor','liYouth','li20'].includes(age);
    return year===2027 ? (youth?203.03:394.51) : (youth?197.07:385.70);
  }
  const group=age==='ch18'?2:['chUnder25','chAge25'].includes(age)?1:0;
  return (resident?swissPremiums[year][canton]:swissPremiumsAT[year])[group];
}

export function estimatedSwissPension(annual, age, year=2026) {
  const limits=taxForYear(year).swissPension;
  const savingsRates = {ch18:0, chUnder25:0, chAge25:0.07, ch25:0.07, ch35:0.10, ch45:0.15, ch55:0.18};
  if (!(age in savingsRates) || annual <= limits.entry) return 0;
  const coordinated = Math.max(limits.minimum, Math.min(annual, limits.maximum) - limits.coordination);
  return Math.round(coordinated * savingsRates[age] * 50) / 100;
}

export function liFamilyEstimate(value, twins = false) {
  const parts = String(value).trim().split(/[\s,;]+/).filter(Boolean);
  if (parts.length > 20 || parts.some(age => !/^\d{1,2}$/.test(age) || Number(age) > 17)) {
    throw new Error('Für die LI-Kinderzulagen bitte Altersangaben von 0 bis 17 eingeben.');
  }
  return parts.reduce((sum, age) => sum + (parts.length >= 3 || Number(age) >= 10 ? 360 : 310), 0)
    + (twins && parts.length === 2 && parts[0] === parts[1] && Number(parts[0]) < 10 ? 100 : 0);
}

export function austrianDeductions({expenses=0,church=0}={}) {
  return Math.max(132, expenses) + Math.min(600, church);
}

export function liPublicWithholding(annualGross, civilStatus) {
  const limits = civilStatus === 'married'
    ? [80000,140000,200000,250000,350000,450000,600000,1000000]
    : [40000,60000,80000,120000,160000,200000,300000,500000];
  const rates = [4,5,7,9,11,13,15,17,19];
  const band = limits.findIndex((limit, index) => annualGross < limit || index === limits.length - 1 && annualGross === limit);
  return Math.round(annualGross * rates[band === -1 ? rates.length - 1 : band]) / 100;
}
