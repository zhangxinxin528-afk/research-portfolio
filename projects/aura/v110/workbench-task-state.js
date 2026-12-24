export const taskActive = job => ['queued', 'running', 'cancelling'].includes(job?.status);
export const taskStatusText = status => ({ queued: 'Queued', running: 'Running', cancelling: 'Cancelling', cancelled: 'Cancelled', interrupted: 'Interrupted',
  ENGINE_CANCELLED: 'Cancelled', ENGINE_TIMEOUT: 'Run timed out', ENGINE_UNAVAILABLE: 'Engine unavailable' })[status];
export function taskProgressText(job) {
  if (job?.task?.status === 'queued') return ` · ${job.task.position} tasks ahead`;
  if (!taskActive(job) || !job?.task?.startedAt) return '';
  return ` · Running for ${Math.max(0, Math.floor((Date.now() - Date.parse(job.task.startedAt)) / 1000))} s`;
}
