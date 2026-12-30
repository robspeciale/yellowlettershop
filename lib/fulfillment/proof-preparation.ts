// P0.9. An order note is not a supplier hold. No configuration may enable
// submission until the hold, separate written release and recovery are verified.
export function proofPreparationVerified(): boolean {
  return false
}
