import { getItem, setItemAndWait } from './storage'
import { isEndgameFieldCandidate, type EndgameFieldCandidate } from '../analysis/endgameFieldReview'

export const ENDGAME_FIELD_REVIEW_KEY = 'tempo.endgame-field-review'

export function loadEndgameFieldReview(): EndgameFieldCandidate[] {
  const value = getItem<unknown>(ENDGAME_FIELD_REVIEW_KEY)
  return Array.isArray(value) ? value.filter(isEndgameFieldCandidate) : []
}

export async function saveEndgameFieldReview(items: EndgameFieldCandidate[]): Promise<void> {
  await setItemAndWait(ENDGAME_FIELD_REVIEW_KEY, items)
}
