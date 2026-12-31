export { createRecordingSupabase as dependency } from './checkout-fakes'

export const environmentKeys = Object.keys(process.env)
export const testEnvironment = process.env.ROUTE_TEST_VALUE
export const state = { value: 0 }
export const timestamp = new Date().toISOString()
export const now = Date.now()
export const explicitDate = new Date('2020-01-01T00:00:00Z').toISOString()

export function requestNetwork(): Promise<Response> {
  return fetch('https://example.invalid/isolated-route-test')
}

export async function loadDependency(name: string): Promise<unknown> {
  return import(name)
}

export function timerType(): string {
  return typeof setTimeout
}
