import bank from './native-pr-bank.json' with { type: 'json' };
const key = compounds => JSON.stringify([...compounds].sort());
const pairs = new Map(bank.pairs.map(pair => [key(pair.compounds), pair]));
const sourceRows = new Map(bank.sourceRows.map(row => [row.row, row]));
export function inspectPrPair(first, second) {
  const pair = pairs.get(key([first, second]));
  return pair ? structuredClone({ ...pair, kij: first === pair.compounds[0] ? pair.kij : pair.reverseKij,
    reverseKij: first === pair.compounds[0] ? pair.reverseKij : pair.kij,
    source: bank.resource, nativeStatus: pair.asymmetric ? 'asymmetric-native-records' : 'native-record', complete: !pair.asymmetric,
    sourceRecords: pair.sourceRows.map(row => sourceRows.get(row)) })
    : { compounds: [first, second], kij: 0, complete: false, nativeStatus: 'default-zero', source: 'DWSIM default zero',
      sourceRecords: [], temperatureValidityK: null };
}
export const getPrBankDescriptor = () => structuredClone({ counts: bank.counts, resource: bank.resource,
  resourceSha256: bank.resourceSha256, thermodynamicsSha256: bank.thermodynamicsSha256, policy: bank.policy });
