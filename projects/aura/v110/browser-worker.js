import { solveBrowserProject } from './browser-kernel.js';
import { buildFlowsheetBalance } from './shared/balance.js';

self.onmessage = ({ data }) => {
  try {
    const report = solveBrowserProject(data.project);
    if (report.result) report.flowsheetBalance = buildFlowsheetBalance(data.project, report.result);
    self.postMessage({ report });
  } catch (error) { self.postMessage({ error: error.message }); }
};
