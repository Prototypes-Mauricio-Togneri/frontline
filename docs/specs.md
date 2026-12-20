# Frontline — Game Specification

Frontline is a two-player card game with the rules of Reiner Knizia's *Battle Line* (GMT Games), re-themed with modern military units and countries. This document is the rulebook the implementation follows. Where it departs from Battle Line, it says so.

## Scope

- **In the first version**: the 60 unit cards, the 9 objectives, automatic claiming, one game per match, and a simple bot.
- **Later**: tactics cards (see [Later: tactics cards](#later-tactics-cards)). Nothing in the first version may depend on them.
- **Not handled**: a player who leaves mid-game. There is no concede and no timeout; the game stays unfinished.

## Screens

The first version supports phones held upright as well as desktop.

- **Playing a card**: the player taps a card in their hand, then an objective. The card goes into the next empty slot on their side there; the player picks the objective, not the slot. The move is final on the second tap. A card can be selected at any time, but objectives respond only on the player's turn. Tapping the selected card again deselects it. An objective that is claimed, or has no empty slot on the player's side, does not respond.
- **Hand order**: the hand is sorted by country, in the order of the country table, then by value, and stays sorted after each draw.
- **Board**: on a phone the 9 objectives are stacked, A at the top, with the opponent's side on the left and the player's on the right. On desktop they stand side by side, A on the left, with the opponent's side above and the player's below. The opponent's name and hand size are above the board; the turn status, deck size and turn number, a line saying what the last move did, and the player's hand are below it. *Chosen in the [board layout preview](https://claude.ai/artifact/BM1fVLqh5v183KMg4kUkvp), option C.*
- **Last move**: the opponent's last card is outlined; after a pass, nothing is. A claimed objective shows the claimer's callsign, shortened with an ellipsis when it does not fit, and shifts toward their side. The message line names the card played and any objective taken, and says so when the app passed a player's turn.
- **End screen**: the final board stays in view, with the winner, how they won (breakthrough or envelopment, naming the objectives) and Back to lobby. There is no rematch.
- **Formation names**: the app never shows them; they are only used in this document.

## Components

### Unit cards

60 cards: six countries, each with one card of every value from 1 to 10.

| Value | Unit |
|---|---|
| 1 | Infantry |
| 2 | Machine Gun |
| 3 | Mortar |
| 4 | Sniper |
| 5 | Humvee |
| 6 | Tank |
| 7 | Artillery |
| 8 | Helicopter |
| 9 | Fighter Jet |
| 10 | Bomber |

Countries take the place of Battle Line's six colours. Each has a code, a colour and a motto. The motto is background only: the game does not show it.

| Country | Code | Colour | Motto |
|---|---|---|---|
| USA | USA | #1f70ea | For freedom |
| Russia | RUS | #5eff3d | For motherland |
| China | CHN | #ff3429 | For the party |
| North Korea | PRK | #e5ff1f | For the leader |
| UK | GBR | #ffffff | For the crown |
| France | FRA | #ff5cb3 | For the revolution |

A card is named by country and unit, e.g. "UK Tank (6)".

**Card look**: a dark card with a band in the country's colour holding its code, and the value below in the same colour. Cards show only the code and the value, wherever they are; the unit name and motto do not appear on cards. The 9 objectives are labelled by letter; a claimed one also shows its claimer's callsign (see Last move). *Chosen in the [card design preview](https://claude.ai/artifact/XwMCDxPQRuvjpbVCHaEMEa), round 2.*

### Objectives

9 objectives in a row between the two players, lettered A to I from left to right. Each player has 3 card slots on their side of every objective. *Battle Line calls them flags; Frontline keeps "flag" for countries.*

## Setup

1. Place the 9 objectives, all unclaimed.
2. Shuffle the 60 unit cards and deal 7 to each player. The creator's app does this when it creates the match, against a human as against the bot, so a match waiting for its second player already holds the deal.
3. The rest form a face-down deck.
4. The match creator (Seat 1) plays first. *Battle Line has the non-dealer start; Frontline has no dealer.*

## Turn

On their turn, the active player:

1. **Plays** one card from their hand face up into an empty slot on their side of an unclaimed objective.
2. **Claims** objectives. The app claims automatically every objective the player can prove they have won (see [Claiming an objective](#claiming-an-objective)).
3. **Draws** one card from the deck, if any are left. Once the deck is empty, nobody draws and play goes on.

**Passing**: a player who can play must play. A player who cannot play, because they have no cards in hand or no empty slot at any unclaimed objective, passes: as there is nothing to choose, the app does it for them, after the same one-second pause as a bot move. Step 2 still happens, step 3 does not (a passing player does not draw), then the turn goes to the opponent.

A played card stays where it is for the rest of the game. *Some Battle Line tactics cards move or remove played cards; this holds until tactics cards are added.*

The order in which cards were played at an objective does not affect their strength. It only decides ties (see below).

## Formations

The three cards on one player's side of an objective form a formation. From strongest to weakest:

| Formation | Cards | Example |
|---|---|---|
| Wedge | Same country, consecutive values | USA 4, 5, 6 |
| Phalanx | Same value | Tank (6) from three countries |
| Battalion | Same country | China 2, 7, 9 |
| Skirmish | Consecutive values, mixed countries | UK 3, France 4, USA 5 |
| Host | Anything else | Russia 10, UK 2, China 7 |

- "Consecutive" does not wrap: 9, 10, 1 is not consecutive.
- A higher-ranked formation beats any lower-ranked one.
- Between two formations of the same rank, the higher total value wins.
- **Ties**: when both formations have the same rank and the same total, the player who completed their formation first wins the objective. In Battle Line's words, the player who played the last card into the two formations loses.

## Claiming an objective

A player wins an objective when they hold a complete formation (3 cards) there and it is proven that the opponent's side cannot beat it.

- **Opponent also complete**: compare the two formations directly.
- **Opponent incomplete**: the objective is won only if no possible completion of the opponent's side beats it. Possible completions use every unit card that is **not on the table**, that is, cards in either hand or in the deck. That includes the claimer's own hand: a card the claimer holds still counts as one the opponent might get. *Battle Line lets players prove with open information only, and a player's own hand isn't open.* If the opponent's best possible completion would at most tie, the claimer wins, because the opponent would complete last.
- **Opponent out of cards**: once the opponent has no cards in hand and the deck is empty, their side can never grow, so it counts as final: a complete formation beats it however strong its cards are. *Battle Line does not cover this. Without it, a player whose slots are all full could keep the game from ending, because the cards in their hand would still count as possible completions for the opponent.*
- Claims are only made for the active player, at step 2 of their turn. An objective the opponent has already won is claimed on the opponent's next turn.
- More than one objective can be claimed in a turn.
- A claimed objective moves to the claimer's side. No card may be added to either side of it afterwards.

*Battle Line leaves claiming to the player, who may forget. Frontline claims automatically.*

## Winning

The game ends at once, with no further plays or claims, when a player holds:

- **Breakthrough**: 3 adjacent objectives, or
- **Envelopment**: any 5 objectives.

The claims of one turn are made first. Then the win is checked. If they bring both a breakthrough and an envelopment, the end screen names the breakthrough. One match is one game; *Battle Line's multi-game scoring is not used*. The end screen names the winner and leads only back to the lobby; there is no rematch.

## Hidden information

Each player sees their own hand, both sides of the table, the number of cards in the opponent's hand and the number of cards left in the deck. They do not see the opponent's hand or the deck order.

**Known limit**: the match is stored in one Firestore document that both players can read, so a determined player can read the opponent's hand and the deck order outside the app. Players are trusted. Truly secret hands would need a server that deals and validates moves, which is not planned.

**Validation**: the Firestore security rules cannot check that a move follows the rules of play. They accept a move only from the active player (or from Seat 1 playing for the bot), only when it raises the turn count by one, and only when the cards keep their shape: hands, deck and slots stay within their sizes and still hold 60 cards between them. This catches broken writes, not cheating.

## Bot

The bot plays a legal move with a simple strategy, not search. It decides with what a player would see: its own hand, both sides of the table, the number of cards in the opponent's hand and in the deck. It never looks at the opponent's hand or the deck order, even though the app that runs it can read them.

- **Lost objective**: an unclaimed objective the bot cannot win: either the opponent could prove the claim now, or the opponent's side is complete and no formation the bot can make there with the cards on its side and in its hand beats it.
- **Good play**: a card on an objective that is not lost, after which the bot's side there can still become a wedge, phalanx, battalion or skirmish with cards not on the table.
- **Choosing a good play**, in order of preference:
  1. The highest formation the side can still become (wedge, then phalanx, battalion, skirmish).
  2. A card that completes a formation, then one added to a side that already has cards, then one that starts an empty side.
  3. A higher value.
  4. An objective next to one the bot holds, then the one closest to the middle (objective E), then the earlier letter.
  5. A card of the country that comes first in the country table.
- **No good play**: it plays its lowest card (between equal values, the country that comes first in the country table) on a lost objective with an empty slot; if there is none, it plays that card on the objective where its side's best possible formation, with cards not on the table and measured before the card is placed, is the weakest (lowest rank, then lowest total; a side that can no longer be completed counts as the weakest), breaking ties as in step 4.
- It passes only when it has no legal play.

Claiming and drawing work for the bot exactly as for a human.

## Later: tactics cards

Not in the first version. This section records Battle Line's rules so they can be added later. In Battle Line tactics cards form a second, separate deck, and a player may draw from either deck.

- **Limits**: a player may never have played more tactics cards than the opponent plus one.
- **Claiming**: tactics cards still in a hand or in the deck are ignored when proving a claim.
- **Advanced rule**: objectives may be claimed only at the start of a player's turn.
