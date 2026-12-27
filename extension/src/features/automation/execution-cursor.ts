export type ExecutionOutcome = 'completed' | 'skipped' | 'failed';

/** An action's durable claim. The owner commits this under its storage lock. */
export type ExecutionCursor = { pending?: string };

export function claimExecutionStep(cursor: ExecutionCursor, step: string): ExecutionCursor {
  if (cursor.pending) throw new Error('automation-step-already-claimed');
  return { pending: step };
}

export function ownsExecutionStep(cursor: ExecutionCursor, step: string): boolean {
  return cursor.pending === step;
}

/** An ambiguous external action can resume only when replay is safe or it was reconciled. */
export function mayResumeExecution(
  cursor: ExecutionCursor,
  replaySafe: boolean,
  reconciled = false
): boolean {
  return !cursor.pending || replaySafe || reconciled;
}
