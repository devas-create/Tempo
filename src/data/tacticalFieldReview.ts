import { getItem, setItemAndWait } from './storage'
import { isTacticalFieldCandidate, type TacticalFieldCandidate } from '../analysis/tacticalFieldReview'

export const TACTICAL_FIELD_REVIEW_KEY = 'tempo.tactical-field-review'

export function loadTacticalFieldReview(): TacticalFieldCandidate[] {
  const value = getItem<unknown>(TACTICAL_FIELD_REVIEW_KEY)
  return Array.isArray(value) ? value.filter(isTacticalFieldCandidate) : []
}

export async function saveTacticalFieldReview(items: TacticalFieldCandidate[]): Promise<void> {
  await setItemAndWait(TACTICAL_FIELD_REVIEW_KEY, items)
}
