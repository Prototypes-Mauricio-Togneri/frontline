# Frontline — Game Specification

Frontline is a two-player card game with the rules of Reiner Knizia's *Battle Line* (GMT Games), re-themed with modern military units and countries. This document is the rulebook the implementation follows. Where it departs from Battle Line, it says so.

## Scope

- **In the first version**: the 60 unit cards, the 9 flags, automatic flag claiming, one game per match, and a simple bot.
- **Later**: the 10 tactics cards (see [Later: tactics cards](#later-tactics-cards)). Nothing in the first version may depend on them.

## Components

### Unit cards

60 cards: six countries, each with one card of every value from 1 to 10.

| Value | Unit |
|---|---|
| 1 | Assault Squad |
| 2 | Machine Gun |
| 3 | Rocket Crew |
| 4 | Sniper |
| 5 | Humvee |
| 6 | Tank |
| 7 | Artillery Vehicle |
| 8 | Helicopter |
| 9 | Jet Fighter |
| 10 | Bomber |

Countries take the place of Battle Line's six colours. Each has a motto, shown with its cards.

| Country | Motto |
|---|---|
| USA | For freedom |
| Russia | For motherland |
| China | For the party |
| North Korea | For the leader |
| UK | For the crown |
| France | For the revolution |

A card is named by country and unit, e.g. "UK Tank (6)".

### Flags

9 flags in a row between the two players, numbered 1 to 9 from left to right. Each player has 3 card slots on their side of every flag.

## Setup

1. Place the 9 flags, all unclaimed.
2. Shuffle the 60 unit cards and deal 7 to each player.
3. The rest form a face-down deck.
4. The match creator (Seat 1) plays first. *Battle Line has the non-dealer start; Frontline has no dealer.*

## Turn

On their turn, the active player:

1. **Plays** one card from their hand face up into an empty slot on their side of an unclaimed flag.
2. **Claims** flags. The app claims automatically every flag the player can prove they have won (see [Claiming a flag](#claiming-a-flag)).
3. **Draws** one card from the deck, if any are left. Once the deck is empty, nobody draws and play goes on.

**Passing**: a player who cannot play, because they have no cards in hand or no empty slot at any unclaimed flag, passes. Step 2 still happens, then the turn goes to the opponent.

The order in which cards were played at a flag does not affect their strength. It only decides ties (see below).

## Formations

The three cards on one player's side of a flag form a formation. From strongest to weakest:

| Formation | Cards | Example |
|---|---|---|
| Wedge | Same country, consecutive values | USA 4, 5, 6 |
| Phalanx | Same value | Tank (6) from three countries |
| Battalion | Same country | China 2, 7, 9 |
| Skirmish Line | Consecutive values, mixed countries | UK 3, France 4, USA 5 |
| Host | Anything else | Russia 10, UK 2, China 7 |

- "Consecutive" does not wrap: 9, 10, 1 is not consecutive.
- A higher-ranked formation beats any lower-ranked one.
- Between two formations of the same rank, the higher total value wins.
- **Ties**: when both formations have the same rank and the same total, the player who completed their formation first wins the flag. In Battle Line's words, the player who played the last card into the two formations loses.

## Claiming a flag

A player wins a flag when they hold a complete formation (3 cards) there and it is proven that the opponent's side cannot beat it.

- **Opponent also complete**: compare the two formations directly.
- **Opponent incomplete**: the flag is won only if no possible completion of the opponent's side beats it. Possible completions use every unit card that is **not on the table**, that is, cards in either hand or in the deck. The claimer's own hand is not used as proof. *Battle Line lets players prove with open information only, and a player's own hand isn't open.* If the opponent's best possible completion would at most tie, the claimer wins, because the opponent would complete last.
- Claims are only made for the active player, at step 2 of their turn. A flag the opponent has already won is claimed on the opponent's next turn.
- More than one flag can be claimed in a turn.
- A claimed flag moves to the claimer's side. No card may be added to either side of it afterwards.

*Battle Line leaves claiming to the player, who may forget. Frontline claims automatically.*

## Winning

The game ends at once, with no further plays or claims, when a player holds:

- **Breakthrough**: 3 adjacent flags, or
- **Envelopment**: any 5 flags.

The claims of one turn are made first. Then the win is checked. One match is one game; *Battle Line's multi-game scoring is not used*. The end screen names the winner and offers a rematch, which opens a new match.

## Hidden information

Each player sees their own hand, both sides of the table, the number of cards in the opponent's hand and the number of cards left in the deck. They do not see the opponent's hand or the deck order.

**Known limit**: the match is stored in one Firestore document that both players can read, so a determined player can read the opponent's hand and the deck order outside the app. Players are trusted. Truly secret hands would need a server that deals and validates moves, which is not planned.

## Bot

The bot plays a legal move with a simple strategy, not search:

- It prefers the play that most improves its formation at a flag it can still win: it completes or advances a wedge, then a phalanx, then a battalion, and so on, and prefers higher values.
- It avoids putting cards on flags that are already lost to a proven or near-certain stronger opponent formation.
- It passes only when it has no legal play.

Claiming and drawing work for the bot exactly as for a human.

## Open questions

- **Stalled game**: one player could have filled all their slots while still holding cards, while the other has open slots and an empty hand. Then neither can play, and flags may still fail the proof because the cards in the first player's hand count as possibly available to the opponent. Battle Line does not cover this. A fallback rule is needed, e.g. when both players pass in a row, each unclaimed flag goes to the stronger side as it stands, and stays unclaimed if both sides are incomplete.

## Later: tactics cards

Not in the first version. This section records Battle Line's rules so they can be added later. In Battle Line they form a second, separate deck of 10, and a player may draw from either deck.

- **Limits**: a player may never have played more tactics cards than the opponent plus one. Each player may have only one leader on their side. A second leader stays in hand until the game ends.
- **Morale**: played into a slot like a unit card.
  - *Alexander* and *Darius* (leaders): wild cards. Country and value are chosen when the flag is resolved.
  - *Companion Cavalry*: value 8, country chosen when resolved.
  - *Shield Bearers*: value 1, 2 or 3, country chosen when resolved.
- **Environment**: played on the player's side of an unclaimed flag. It stays until the game ends.
  - *Fog*: formations don't count at that flag. Only the totals are compared.
  - *Mud*: each side needs 4 cards at that flag to complete a formation.
- **Guile**: played face up beside the tactics deck.
  - *Scout*: draw 3 cards from one or both decks, then put any 2 cards from hand back on top of their decks.
  - *Redeploy*: move one of your cards at an unclaimed flag to an empty slot of yours at another unclaimed flag, or discard it.
  - *Deserter*: discard one of the opponent's cards at an unclaimed flag.
  - *Traitor*: take one of the opponent's unit cards at an unclaimed flag and put it in an empty slot of yours at an unclaimed flag.
- **Advanced rule** (optional in Battle Line): flags may be claimed only at the start of a player's turn.