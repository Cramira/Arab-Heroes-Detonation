// Countries offered on team profiles (Arab League first, then a few neighbours).
export const COUNTRIES = [
  ['SA', 'Saudi Arabia', 'السعودية'],
  ['AE', 'UAE', 'الإمارات'],
  ['KW', 'Kuwait', 'الكويت'],
  ['QA', 'Qatar', 'قطر'],
  ['BH', 'Bahrain', 'البحرين'],
  ['OM', 'Oman', 'عُمان'],
  ['YE', 'Yemen', 'اليمن'],
  ['IQ', 'Iraq', 'العراق'],
  ['JO', 'Jordan', 'الأردن'],
  ['LB', 'Lebanon', 'لبنان'],
  ['SY', 'Syria', 'سوريا'],
  ['PS', 'Palestine', 'فلسطين'],
  ['EG', 'Egypt', 'مصر'],
  ['SD', 'Sudan', 'السودان'],
  ['LY', 'Libya', 'ليبيا'],
  ['TN', 'Tunisia', 'تونس'],
  ['DZ', 'Algeria', 'الجزائر'],
  ['MA', 'Morocco', 'المغرب'],
  ['MR', 'Mauritania', 'موريتانيا'],
  ['SO', 'Somalia', 'الصومال'],
  ['DJ', 'Djibouti', 'جيبوتي'],
  ['KM', 'Comoros', 'جزر القمر'],
  ['TR', 'Türkiye', 'تركيا'],
  ['INT', 'International', 'دولي'],
];

export const COUNTRY_CODES = COUNTRIES.map((c) => c[0]);

export function countryName(code, lang) {
  const c = COUNTRIES.find((x) => x[0] === code);
  if (!c) return '';
  return lang === 'ar' ? c[2] : c[1];
}
