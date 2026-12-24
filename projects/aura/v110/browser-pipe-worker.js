import { calculatePipeHydraulics } from './shared/design/pipe-hydraulics.js';

self.onmessage = ({ data }) => {
  try { self.postMessage({ ok: true, result: calculatePipeHydraulics(data) }); }
  catch (error) { self.postMessage({ ok: false, error: error.message }); }
};
