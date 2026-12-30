// Recipient tagging and the historical search RPC have no verified mapping
// to current list records. Do not consume lists or return partial matches.
export { pausedTagAction as GET, pausedTagAction as POST } from '@/lib/tags/access'
