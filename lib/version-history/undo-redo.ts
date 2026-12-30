import type { ChangeHistory } from '@/types/supabase'
export { clearUndoHistory } from './change-tracker'

export interface UndoRedoState {
  canUndo: boolean
  canRedo: boolean
  lastChange?: ChangeHistory
  nextRedoChange?: ChangeHistory
}

// The only former writer replayed a list header, including deletion of its
// children. It could neither restore the original rows nor keep new opt-outs.
// Leave no command enabled until a complete, authorized recovery can be proved.
export async function getUndoRedoState(): Promise<UndoRedoState> {
  return { canUndo: false, canRedo: false }
}

export async function undoLastChange(): Promise<boolean> {
  return false
}

export async function redoLastChange(): Promise<boolean> {
  return false
}
