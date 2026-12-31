export class CheckoutError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message)
    this.name = 'CheckoutError'
  }
}
