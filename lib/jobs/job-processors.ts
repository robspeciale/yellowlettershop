import 'server-only'
import { rejectQueuedJob } from './job-queue'

// Retain the worker entry point for old pending jobs. A retry can only mark
// an untouched job unavailable, never simulate a result or start a new job.
export async function processJob(jobId: string): Promise<void> {
  await rejectQueuedJob(jobId)
}
