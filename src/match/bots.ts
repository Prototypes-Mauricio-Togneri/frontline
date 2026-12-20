import type {MatchState} from '@/match/match_state'

/**
 * Checks whether the current turn belongs to an automated bot.
 * @param state - Current match state
 * @returns True if active player is a bot
 */
export function isBotTurn(state: MatchState): boolean {
  if (state.phase !== 'playing') {
    return false
  }

  const activePlayer = state.players[state.turnIndex]

  return activePlayer?.bot === true
}
