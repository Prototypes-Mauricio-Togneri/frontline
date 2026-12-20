# Frontline — Future Ideas

Ideas being considered for later versions. None of them is planned or implemented; [specs.md](specs.md) remains the rulebook.

## Open draw row

*Adapted from Star Realms' Trade Row.*

Three to five unit cards lie face up beside the deck. At step 3 of their turn, the drawing player takes either the top card of the deck or one card from the row, and the taken card is replaced from the deck.

- **Why**: drawing becomes a choice rather than luck, and players see more of what is coming.
- **Claiming**: unchanged. Cards in the row are not on the table, so they still count as possible completions.
- **Hidden information**: the row is open to both players.
- **Bot**: needs a rule for choosing between the deck and the row.
- **Open questions**: row size; what happens to the row once the deck is empty.

## Multi-game match

*Adapted from Lost Cities' three-round match.*

A match becomes a series of games, for example best of 3, instead of one game. The end screen shows the series score and starts the next game in the same match. Back to lobby is offered only once the series is over.

- **Why**: more replay value, and one unlucky deal no longer decides the match.
- **Rules of play**: unchanged. Each game is set up and played exactly as now, except who plays first in later games (below).
- **Bot**: unchanged, unless withdrawing or raising the stakes is added (below).
- **Withdraw** (*adapted from Air, Land & Sea*): a player may concede the current game early. The opponent wins it but scores fewer points the more cards the conceding player still holds, so a lost game can be cut short at a smaller cost. This works only with a points total, not best of 3, and the bot would need a rule for when to withdraw.
- **Raise the stakes** (*adapted from Marvel Snap's Snap*): on their turn, a player may double what the current game is worth. The opponent accepts or withdraws, and withdrawing then costs only the value before the raise. It works like backgammon's doubling cube, needs a points total and withdrawing, and the bot would need rules for when to raise and when to accept.
- **Starting player** (*adapted from Scarab Lords*): the loser of the previous game plays first in the next one.
- **Open questions**: best of 3 or a points total (e.g. objectives held per game), where withdrawing and raising the stakes favour a points total; the points table for a withdrawal; how many times a game may be raised, and whether the same player may raise twice in a row.

## Discard when stuck

*Adapted from Lost Cities' discard instead of play.*

A player who has cards in hand but no empty slot at any unclaimed objective discards one card face up instead of passing, then draws as usual. A player with no cards in hand still passes.

- **Why**: a dead turn becomes a choice, and a player with full slots keeps cycling the deck instead of holding cards that never move.
- **Claiming**: discarded cards are out of the game, so they no longer count as possible completions. Claims become easier to prove.
- **Hidden information**: the discard pile is open to both players.
- **Bot**: needs a rule for choosing which card to discard.
- **Not adopted**: Lost Cities' full rule, where any player may discard and then draw from the discard piles. It changes the core game too much.
- **Open questions**: whether only the top discard or the whole pile is visible.

## Objective effects

*Adapted from Marvel Snap's location effects and Monstrolicious' special desserts.*

At setup, some objectives are dealt a random effect for the whole game. Some change the rules at that objective; others reward the player who claims it.

Example effects:

- **Fog**: total only, formations ignored. *Battle Line's Fog tactics card, fixed to an objective from the start instead of played.*
- **Mud**: 4 cards per side. *Battle Line's Mud tactics card, likewise.*
- **Command** (*Monstrolicious' Lollipop*): the player who claims it wins every later tie of rank and total, at every objective, instead of the player who completed first.
- **Linked pair** (*Monstrolicious' Chocolate Fountain and Fruit Platter*): two objectives marked as a pair; holding both counts as one extra objective toward Envelopment.
- **Intel** (*Monstrolicious' Donuts*): the player who claims it sees one card of the opponent's hand, chosen at random.
- **Supply** (*Scarab Lords' economic supremacy*): the player who claims it draws one extra card at step 3 of each of their later turns, while the deck lasts.

Notes:

- **Why**: every game's board is different.
- **Depends on**: Fog and Mud on tactics cards (see [specs.md](specs.md#later-tactics-cards)), best added together with them so the rules are written once. Command, Linked pair, Intel and Supply do not depend on tactics cards.
- **Claiming**: proofs must apply each objective's effect, including Command's tie rule at other objectives. The effects and claimed objectives are open, so claims stay provable.
- **Winning**: Linked pair changes the Envelopment count; Breakthrough is unchanged.
- **Hidden information**: effects are open to both players from the start. Intel only changes what the app shows, since hands are already readable outside the app (see the known limit in [specs.md](specs.md#hidden-information)).
- **Bot**: must value formations under each objective's effect, and value claiming Command, Linked pair, Intel and Supply objectives.
- **Open questions**: how many objectives get an effect; which effects can appear together; whether Intel's card stays visible after it is played; whether Supply needs a hand limit.

## Campaign

*Adapted from WWII TCG's single-player campaign.*

A series of missions against the bot, played in order, each unlocked by winning the one before. Every mission is an ordinary game that starts from a set position instead of a fresh deal.

- **Why**: a reason to keep playing alone, and a gentle way to learn the rules.
- **Mission setup**: some cards already placed at some objectives, some objectives already claimed, a fixed hand or a handicap such as fewer cards in hand. Cards placed by the mission are taken out of the deck before dealing.
- **Rules of play**: unchanged. Claiming, winning and the bot work as in any game.
- **Claiming**: unchanged. Placed cards are on the table, so proofs treat them like any played card.
- **Bot**: unchanged at first; later missions may need a stronger bot to stay interesting.
- **Open questions**: the missions themselves; where progress is kept (on the device, like the callsign, or with the player's account); whether missions can be replayed once won.
