import { supabase } from './supabase'

export function passwordError(value: string) {
  return value.length < 12 || value.length > 128 || !/[a-z]/.test(value) || !/[A-Z]/.test(value) || !/[0-9]/.test(value)
    ? 'Use 12–128 characters with uppercase, lowercase, and a number.' : ''
}

export async function accountAction(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke('account-management', { body })
  if (error) {
    const response = await error.context?.json?.().catch(() => null)
    const failure = new Error(response?.error || error.message || 'Unable to complete this request.')
    Object.assign(failure,{passwordChanged:response?.password_changed===true})
    throw failure
  }
  if (!data?.success) throw new Error(data?.error || 'The request could not be completed.')
  return data
}
