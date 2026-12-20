/**
 * The bot's choice of move, from what a player would see.
 *
 * The strategy receives a public view of the game only: its own hand, the objectives, and how many cards
 * the opponent holds and the deck has left, never the opponent's hand or the deck order.
 */

import {COUNTRY_CODES, sameCard} from '@/game/cards'
import type {Card} from '@/game/cards'
import {canClaim, cardsOffTable, isOutOfCards} from '@/game/claims'
import {bestCompletion, compareFormations, evaluateFormation, FORMATION_RANKS, FORMATION_SIZE} from '@/game/formations'
import type {Formation} from '@/game/formations'
import {nextSeat, OBJECTIVE_COUNT, SLOTS_PER_SIDE} from '@/game/rules'
import type {GameState, Move, ObjectiveState, PlayerSeat, PlayMove} from '@/game/types'

/** Index of the middle objective, E, which the bot prefers to play near. */
const MIDDLE_OBJECTIVE = Math.floor(OBJECTIVE_COUNT / 2)

/** A good play and what the bot ranks it by. */
interface GoodPlay {
  move: PlayMove
  rank: number // Index in FORMATION_RANKS of the best rank the side can still become; lower is stronger
  stage: number // 0 when the card completes the side, 1 when the side already had cards, 2 when it starts the side
}

/** What the bot may see of a game. */
export interface BotView {
  seat: PlayerSeat // The bot's seat
  hand: Card[] // The bot's own hand
  objectives: ObjectiveState[] // The objectives, A to I, with both sides
  opponentHandSize: number // Cards in the opponent's hand
  deckSize: number // Cards left in the deck
}

/**
 * Builds the bot's public view of a game.
 * @param game - The game
 * @param seat - The bot's seat
 * @returns A copy of the bot's hand and the objectives, with only the sizes of the opponent's hand and the deck
 */
export function botView(game: GameState, seat: PlayerSeat): BotView {
  return {
    seat: seat,
    hand: [...game.hands[seat]],
    objectives: structuredClone(game.objectives),
    opponentHandSize: game.hands[nextSeat(seat)].length,
    deckSize: game.deck.length,
  }
}

/**
 * Tells whether the bot can no longer win an objective.
 * @param view - The bot's view
 * @param index - Index of the objective
 * @returns Whether the objective is unclaimed and either the opponent could prove the claim now, or the opponent's side is complete and nothing the bot can make there from its hand strictly beats it
 */
export function isLostObjective(view: BotView, index: number): boolean {
  const objective = view.objectives[index]

  if (objective === undefined || objective.claimedBy !== null) {
    return false
  }

  const opponent = nextSeat(view.seat)

  if (canClaim(view.objectives, index, opponent, isOutOfCards(view.hand.length, view.deckSize))) {
    return true
  }

  const ownSide = objective.sides[view.seat]
  const opponentSide = objective.sides[opponent]

  // With both sides complete, the claim proof above has already decided
  if (opponentSide.length < FORMATION_SIZE || ownSide.length >= FORMATION_SIZE) {
    return false
  }

  // The opponent completed first, so a tie goes to them and the bot must strictly beat them
  const best = bestCompletion(ownSide, view.hand)

  return best === null || compareFormations(best, evaluateFormation(opponentSide)) <= 0
}

/**
 * Lists the objectives the bot may play on.
 * @param view - The bot's view
 * @returns Indexes of the unclaimed objectives with an empty slot on the bot's side
 */
function openObjectives(view: BotView): number[] {
  return view.objectives.flatMap((objective, index) => (
    objective.claimedBy === null && objective.sides[view.seat].length < SLOTS_PER_SIDE ? [index] : []
  ))
}

/**
 * Tells whether an objective is next to one the bot holds.
 * @param view - The bot's view
 * @param index - Index of the objective
 * @returns Whether the objective before or after it is claimed by the bot
 */
function isNextToHeld(view: BotView, index: number): boolean {
  return view.objectives[index - 1]?.claimedBy === view.seat || view.objectives[index + 1]?.claimedBy === view.seat
}

/**
 * Orders two objectives by the bot's preference: next to one it holds, then closest to E, then the earlier letter.
 * @param view - The bot's view
 * @param first - Index of one objective
 * @param second - Index of the other objective
 * @returns Negative when `first` is preferred, positive when `second` is, 0 for the same objective
 */
function compareObjectives(view: BotView, first: number, second: number): number {
  const byHeld = Number(isNextToHeld(view, second)) - Number(isNextToHeld(view, first))

  if (byHeld !== 0) {
    return byHeld
  }

  const byMiddle = Math.abs(first - MIDDLE_OBJECTIVE) - Math.abs(second - MIDDLE_OBJECTIVE)

  return byMiddle !== 0 ? byMiddle : first - second
}

/**
 * Orders two cards' countries by the country table.
 * @param first - One card
 * @param second - The other card
 * @returns Negative when `first`'s country comes first in the table, positive when `second`'s does, 0 for the same country
 */
function compareCountries(first: Card, second: Card): number {
  return COUNTRY_CODES.indexOf(first.country) - COUNTRY_CODES.indexOf(second.country)
}

/**
 * Lists every good play: a hand card on an objective that is not lost, after which the bot's side there can still become better than a host.
 * @param view - The bot's view
 * @param objectives - Indexes of the objectives the bot may play on that are not lost
 * @returns The good plays, with what the bot ranks them by
 */
function goodPlays(view: BotView, objectives: readonly number[]): GoodPlay[] {
  const offTable = cardsOffTable(view.objectives)

  return objectives.flatMap((index) => {
    const ownSide = view.objectives[index]?.sides[view.seat] ?? []

    return view.hand.flatMap((card): GoodPlay[] => {
      // Judged after the card is placed: it is then on the table, no longer in the pool
      const side = [
        ...ownSide,
        card,
      ]
      const best = bestCompletion(side, offTable.filter((offTableCard) => !sameCard(offTableCard, card)))

      if (best === null || best.rank === 'host') {
        return []
      }

      return [
        {
          move: {
            kind: 'play',
            card: card,
            objective: index,
          },
          rank: FORMATION_RANKS.indexOf(best.rank),
          stage: side.length === FORMATION_SIZE ? 0 : (ownSide.length > 0 ? 1 : 2),
        },
      ]
    })
  })
}

/**
 * Orders two good plays by the spec's preferences: rank, then completing over adding over starting, then the higher value, then the objective, then the country.
 * @param view - The bot's view
 * @param first - One good play
 * @param second - The other good play
 * @returns Negative when `first` is preferred, positive when `second` is
 */
function compareGoodPlays(view: BotView, first: GoodPlay, second: GoodPlay): number {
  return first.rank - second.rank
    || first.stage - second.stage
    || second.move.card.value - first.move.card.value
    || compareObjectives(view, first.move.objective, second.move.objective)
    || compareCountries(first.move.card, second.move.card)
}

/**
 * Orders two best possible formations from weakest to strongest.
 * @param first - One formation, or `null` when the side cannot be completed
 * @param second - The other formation, or `null`
 * @returns Negative when `first` is weaker, positive when `second` is, 0 when they tie
 */
function compareWeakness(first: Formation | null, second: Formation | null): number {
  // A side that cannot be completed is the weakest of all
  if (first === null) {
    return second === null ? 0 : -1
  }

  if (second === null) {
    return 1
  }

  return compareFormations(first, second)
}

/**
 * Picks the card to dump when there is no good play.
 * @param hand - The bot's hand
 * @returns The lowest card, the country that comes first in the table between equal values, or `undefined` for an empty hand
 */
function lowestCard(hand: readonly Card[]): Card | undefined {
  return [...hand].sort((first, second) => first.value - second.value || compareCountries(first, second))[0]
}

/**
 * Chooses the bot's move from its view of the game.
 * @param view - The bot's view
 * @returns The preferred good play; without one, the lowest card on a lost objective, else on the objective whose side's best possible formation is weakest; a pass only when no card can be played
 */
export function chooseBotMove(view: BotView): Move {
  const open = openObjectives(view)
  const lowest = lowestCard(view.hand)

  if (open.length === 0 || lowest === undefined) {
    return {
      kind: 'pass',
    }
  }

  const lost = open.filter((index) => isLostObjective(view, index))
  const [best] = goodPlays(view, open.filter((index) => !lost.includes(index))).sort((first, second) => compareGoodPlays(view, first, second))

  if (best !== undefined) {
    return best.move
  }

  const byPosition = (first: number, second: number): number => compareObjectives(view, first, second)
  let [target] = [...lost].sort(byPosition)

  if (target === undefined) {
    // Measured before the card is placed, with every card not on the table
    const offTable = cardsOffTable(view.objectives)
    const strengths = new Map(open.map((index) => [
      index,
      bestCompletion(view.objectives[index]?.sides[view.seat] ?? [], offTable),
    ]))

    target = [...open].sort((first, second) => compareWeakness(strengths.get(first) ?? null, strengths.get(second) ?? null) || byPosition(first, second))[0]
  }

  return {
    kind: 'play',
    card: lowest,
    objective: target ?? open[0] ?? 0,
  }
}
