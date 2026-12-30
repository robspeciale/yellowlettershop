import type { OwnerDetails } from './contract'

// This directory stands in for independently confirmed authority, never a customer lookup.
export const orchard:OwnerDetails = {
  "company": "Example Orchard",
  "firstName": "Avery",
  "lastName": "Example",
  "title": "Manager",
  "email": "avery@example.invalid",
  "street": "100 Example Lane",
  "city": "Example",
  "state": "NY",
  "zip": "10001",
  "phone": "2025550101",
  "naics": "111339"
}
export const examples = [
  orchard,
  {...orchard, company:'Example Orchard LLC'},
  {...orchard, company:'Example Grove', firstName:'Robin', street:'200 Example Lane'},
  {...orchard, company:'Example Nursery', firstName:'Alex', street:'300 Example Lane'},
  {...orchard, company:'Example Farm', firstName:'Jordan', street:'400 Example Lane'},
  {...orchard, company:'Example Field', firstName:'Sam', street:'500 Example Lane'},
  {...orchard, company:'Example Meadow', firstName:'Taylor', street:'600 Example Lane'},
]
export function directoryIndex(details: OwnerDetails) {
  return examples.findIndex(entry => (Object.keys(entry) as (keyof OwnerDetails)[])
    .every(key => entry[key] === details[key]))
}

export function confirmedOwner(app:string,scope:string,supplier:string,ref:string,details:OwnerDetails) {
  const index = directoryIndex(details)
  if(index < 0 || scope !== (app === 'yls' ? 'team-a':'workspace-a') ||
    !['supplier-a','supplier-b'].includes(supplier)) return null
  const owner = 'owner-' + 'aabcdef'[index]
  // Two reviewed copies may be mapped to one legal owner in the test directory.
  if(owner !== ref && !(index===1 && ref==='alias-a')) return null
  return supplier+'/'+owner
}
