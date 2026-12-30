// Private workflow boundary for the browser exercise only.
import { createContext, useContext } from 'react'
import type { OrderState, OrderWorkflowContextType } from '@/types/orders'

export const UploadWorkflow = createContext<Pick<OrderWorkflowContextType,
  'updateOrderState' | 'previousStep'> | null>(null)

export function useOrderWorkflow() {
  const workflow = useContext(UploadWorkflow)
  if (!workflow) throw Error('The local workflow is missing')
  return workflow
}

// Only the local fixture holds its disposable authentication tokens.
const session = {
  signal: new AbortController().signal,
  request: (path: string, options?: RequestInit) => {
    if (path !== '/api/orders/upload-list') throw Error('Unexpected fixture path')
    return fetch(path, { ...options, mode:'same-origin', redirect:'error', cache:'no-store' })
  },
}

export function useDraftSession() { return session }

export function fictionalOrder(file: File): OrderState {
  return {
    step:1, totalSteps:5, currentStepValid:false, createdAt:new Date(0), updatedAt:new Date(0),
    entryPoint:'dashboard_create_new', validationErrors:{}, isDraft:true,
    listData:{ dataSource:'upload', useMailingData:true, uploadedFile:file },
  }
}
