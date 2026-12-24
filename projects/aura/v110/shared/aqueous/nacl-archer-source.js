// Numerical thermodynamic data, transcribed from the cited primary publications.
export const naclArcherSource = {
  id: 'NaCl-Archer1992-IF97', label: 'Archer 1992 NaCl caloric model with IF97 water',
  url: 'https://srd.nist.gov/jpcrdreprint/1.555915.pdf', equations: [3,5,6,7,8,21,26,36,38], tables: [2,7,8,9,10],
  corrections: { url: 'https://doi.org/10.1039/FT9949001875', table: 1,
    details: 'Eq36 terms 6 and 7 use 100/(T-200)^2 and 200/T^2; C0 coefficient 4 is negative. C0 pressure coefficient 12 = 0.06622025084 is retained as documented by the Pytzer authors (Rard letter).',
    implementationCheck: 'https://github.com/mvdh7/pytzer/blob/main/pytzer/parameters/__init__.py' },
  substitution: 'IAPWS IF97 region 1 replaces the original Hill water equation; activity and caloric original-table deviations are recorded independently.',
  range: { temperatureK: [298.15,370], pressurePa: [100000,100000], molalityMolPerKgWater:[0,8] },
  scope: 'Binary, fully dissociated NaCl + water + anhydrous halite; no other salts, acid/base reactions, hydrates or bound water.'
};

export const naclArcherData = {
  gasConstant:8.31451, waterMolarMassKg:.0180153, saltMolarMassKg:.0584428,
  b:1.2, alpha1:2, alpha2:2.5, referenceTemperatureK:298.15, referencePressurePa:100000,
  referenceMolality:6, referenceGibbsDissolutionJPerMol:-9040.721,
  referenceSoluteEntropyJPerMolK:115.5108, referenceSolidEntropyJPerMolK:72.2653,
  referenceCpCoefficients:[1.62690371649145,-.767143070769565,.211473310430416,-1.00267947284134],
  parameters: [
    {1:.242408292826506,3:-.162683350691532,4:1.38092472558595,7:-67.2829389568145,9:.625057580755179,
     10:-21.2229227815693,11:81.8424235648693,12:-1.59406444547912,15:28.6950512789644,
     16:-44.3370250373270,17:1.92540008303069,18:-32.7614200872551,21:30.9810098813807,
     22:2.46955572958185,23:-.725462987197141,24:10.1525038212526},
    {1:-1.90196616618343,2:5.45706235080812,4:-40.5376417191367,7:485.065273169753,
     8:-.661657744698137,11:242.206192927009,13:-99.0388993875343,16:-59.5815563506284},
    {2:-.0412678780636594,3:.0193288071168756,4:-.338020294958017,6:.0426735015911910,
     7:4.14522615601883,8:-.00296587329276653,10:1.39697497853107,11:-3.80140519885645,
     12:.06622025084,14:-16.8888941636379,15:-2.49300473562086,16:3.14339775137651,
     18:2.79586652877114,24:-.502708980699711},
    {1:.788987974218570,2:-3.67121085194744,3:1.12604294979204,6:-10.1089172644722,24:16.6503495528290}
  ],
  solidCpKnots:[[0,20.4174],[5,18.6946],[7.5,18.2037],[15,15.2827],[20,13.2900],[45,8.12535],
    [90,5.77101],[220,5.62745],[400,7.04825],[550,7.41175],[800,5.08930],[1100,-8.76890]],
  solidSource:{ label:'Archer 1992 NaCl(cr) natural spline',url:'https://srd.nist.gov/jpcrdreprint/1.555913.pdf',equations:[4,5,6],table:3 }
};
