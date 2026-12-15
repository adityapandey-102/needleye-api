# 0009: Free stage movement for Owner, Designer and Accountant

## Status

Accepted (2026-12-15), decided by the owner in conversation. Amends the stage
rules of ADR 0005 (tiers, forward-only) and ADR 0008 (Delivered only from
Ready) **for these three roles only**.

## Decision

Owner / Manager, Designer and Accountant may move any order **from any stage
to any other stage**:

- backwards (e.g. Ready -> Cutting, or back to Design Pending);
- past tiers they don't hold (e.g. a designer setting Production Manager
  Received, an accountant setting any stage at all);
- straight to Delivered from any stage, without Ready first;
- back out of Delivered (e.g. an order marked Delivered by mistake).

Two rules still apply to them:

- **Not the stage the order is already at** (409 `ORDER_STATUS_NOT_FORWARD`).
  This keeps a double scan or two people pressing at once harmless: the row
  lock serialises them and the second one gets the 409.
- **Delivered needs a price** (409 `ORDER_PRICE_REQUIRED`, ADR 0008).

**Everyone else is unchanged**: the production manager, master tailor and
worker keep the four stage tiers, the forward-only flow with the Ready ->
Alteration loop, Delivered only from Ready, and the no-skipping rule.

## How

- New capability **`orders:status:any`**: owner_manager, designer, accountant.
  It is the only new permission. The four tier capabilities are unchanged and
  still decide what everyone else may do.
- API `order-status.rules.ts`: `canMoveStagesFreely(role)`. For those roles
  `assertCanChangeStage` and `assertCanSkipStages` allow everything, and
  `assertStageMove(from, to, free)` refuses only the same stage.
- The repository runs that check inside the existing row-locked transaction, as
  before.
- **Database guard.** The trigger `orders_guard_stage_change` still refuses
  Delivered-not-from-Ready for every write path, with one exception: a
  transaction in which the API ran
  `set_config('needleye.free_stage_move', 'on', true)`. The API sets it only for
  a stage change it has already authorised as free. Because the setting is
  transaction-local, it ends with that transaction and can't leak onto a pooled
  connection. Migration: `20261215000001_free_stage_moves.sql`.
- Web: the same capability and rule are mirrored in `lib/domain`
  (`canMoveStagesFreely`, `canChangeAnyStage`). The status dropdown and the
  Kanban board offer these roles every other stage. The accountant now sees the
  stage controls.

## Consequences

- **Reports follow the current stage.** "Delivered this month" counts orders
  that are Delivered *now* and reached Delivered this month, so an order moved
  back out of Delivered drops out of it. If it is delivered again, it counts
  again. The staff report's "first delivery" stays the first one.
- **The status history keeps every move**, with who made it and the stage it
  came from, so a backwards or out-of-Delivered move is always traceable.
- The QR scan prompt still offers only the next main-path stage. Free movement
  happens through the status dropdown or the board.

## Rollout

Run the migration on production (dry run first) before or after deploying the
API. It is safe either way: the old API never sets the flag, so until the new
API is live the guard behaves exactly as before.
