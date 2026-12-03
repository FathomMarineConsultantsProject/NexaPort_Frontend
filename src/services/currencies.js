// Currencies offered anywhere a buyer chooses one.
export const currencies = [
  ['AUD','Australian dollar'],['USD','US dollar'],['EUR','Euro'],['JPY','Japanese yen'],['GBP','British pound'],
  ['SGD','Singapore dollar'],['NZD','New Zealand dollar'],['CAD','Canadian dollar'],['HKD','Hong Kong dollar'],
  ['CHF','Swiss franc'],['CNY','Chinese yuan'],['INR','Indian rupee'],['AED','UAE dirham'],['KWD','Kuwaiti dinar'],
  ['BHD','Bahraini dinar'],['OMR','Omani rial'],
];
export const currencyCodes = currencies.map(([code]) => code);

export function matchingCurrencies(query, current) {
  const known = current && !currencyCodes.includes(current) ? [[current,'Printed in the source'],...currencies] : currencies;
  const term = String(query || '').trim().toLowerCase();
  return term ? known.filter(([code,name]) => (code + ' ' + name).toLowerCase().includes(term)) : known;
}
