import type { Role } from "./roles";

export const CAPABILITIES = [
  "orders:create",
  "orders:read",
  "orders:edit:customer_product_fields",
  "orders:edit:pricing_assignment",
  // Pricing (ADR 0008): set = give an unpriced order its first total;
  // adjust = raise it (with a reason) or discount it (with a reason).
  "orders:price:set",
  "orders:price:adjust",
  // Production-flow stage tiers (see order-status.ts STAGE_CAPABILITY). Which
  // roles may move an order INTO a stage depends only on the stage's tier --
  // NOT on whether the order is assigned to them (the shop-floor model: whoever
  // physically receives the garment scans it and advances the stage).
  "orders:status:design", //          Design Pending, Design Approved
  "orders:status:pm_received", //     Production Manager Received
  "orders:status:production", //      Falls/Kutchu ... Finishing
  "orders:status:finalization", //    Quality Check / Trail, Alteration, Delivered
  // Free movement: any stage -> any stage (backwards, skipping tiers, into and
  // out of Delivered). Holders ignore the four tiers above and the flow shape.
  "orders:status:any",
  "payments:manage", // record a payment
  "payments:correct", // edit or delete a recorded payment (before delivery only)
  "payments:read",
  "reports:financial",
  // Closing the books (ADR 0008 phase 5): close = owner + accountant; reopen = owner only.
  "ledger:close",
  "ledger:reopen",
  "reports:staff",
  "users:manage",
  // Leads: read = see leads (designer: only their own); manage = add, assign, discard, any stage (owner).
  "leads:read",
  "leads:manage",
] as const;

export type Capability = (typeof CAPABILITIES)[number];

/**
 * `true`  -> allowed on any order.
 * `"assigned"` -> allowed only when the caller is the order's designer_id or
 *                 master_tailor_id (or, for payments, the order's designer).
 * `false` -> never allowed.
 *
 * Kept as a flat lookup table on purpose (not a generic policy engine) --
 * six roles, sixteen capabilities, all known up front.
 *
 * NOTE: the four `orders:status:*` capabilities never use "assigned" -- stage
 * changes are gated purely by role tier, by design.
 */
type CapabilityScope = boolean | "assigned";

export const CAPABILITY_MATRIX: Record<Capability, Record<Role, CapabilityScope>> = {
  "orders:create": {
    owner_manager: true,
    designer: true,
    master_tailor: false,
    accountant: false,
    production_manager: true,
    worker: false,
  },
  "orders:read": {
    owner_manager: true,
    designer: "assigned",
    master_tailor: "assigned",
    accountant: true,
    // Production Manager searches/reads ANY order (management view).
    production_manager: true,
    // Worker has no dashboard/list in the UI; they open a single order via its
    // QR scan (the authenticated single-order path), so list scope mirrors the
    // Master Tailor's.
    worker: "assigned",
  },
  "orders:edit:customer_product_fields": {
    owner_manager: true,
    designer: "assigned",
    master_tailor: false,
    accountant: false,
    // PM can edit any order's info.
    production_manager: true,
    worker: false,
  },
  // Reassigning the designer / master tailor: owner only.
  "orders:edit:pricing_assignment": {
    owner_manager: true,
    designer: false,
    master_tailor: false,
    accountant: false,
    production_manager: false,
    worker: false,
  },
  // First price on an unpriced order: owner, accountant, and the designer on
  // their OWN orders (they agree the price with the customer, often after
  // booking). Not the PM, master tailor or worker.
  "orders:price:set": {
    owner_manager: true,
    designer: "assigned",
    master_tailor: false,
    accountant: true,
    production_manager: false,
    worker: false,
  },
  // Changing a price once set -- raise (reason required) or discount (reason
  // required, never below what's collected): owner and accountant only.
  "orders:price:adjust": {
    owner_manager: true,
    designer: false,
    master_tailor: false,
    accountant: true,
    production_manager: false,
    worker: false,
  },
  // Design tier: Design Pending, Design Approved -> owner / designer / PM.
  "orders:status:design": {
    owner_manager: true,
    designer: true,
    master_tailor: false,
    accountant: false,
    production_manager: true,
    worker: false,
  },
  // PM-received tier: Production Manager Received -> owner / PM only.
  "orders:status:pm_received": {
    owner_manager: true,
    designer: false,
    master_tailor: false,
    accountant: false,
    production_manager: true,
    worker: false,
  },
  // Production tier: Falls/Kutchu ... Finishing -> owner / designer / PM /
  // master / worker (everyone on the floor; not the accountant).
  "orders:status:production": {
    owner_manager: true,
    designer: true,
    master_tailor: true,
    accountant: false,
    production_manager: true,
    worker: true,
  },
  // Finalization tier: Quality Check / Trail, Alteration, Delivered -> owner /
  // designer / PM only. These are sign-off stages (the customer trial, any
  // rework it triggers, handing the garment over), so the floor -- master
  // tailor, worker -- can no longer move an order into them.
  "orders:status:finalization": {
    owner_manager: true,
    designer: true,
    master_tailor: false,
    accountant: false,
    production_manager: true,
    worker: false,
  },
  // Free stage movement (owner / designer / accountant): any order from any
  // stage to any stage, including backwards, past tiers they don't hold, and
  // into or out of Delivered. Only "already at that stage" (a double scan) and
  // "Delivered needs a price" still apply. Everyone else keeps the tiers above
  // and the forward-only flow. See ADR 0009.
  "orders:status:any": {
    owner_manager: true,
    designer: true,
    master_tailor: false,
    accountant: true,
    production_manager: false,
    worker: false,
  },
  // Recording a payment: the designer on their own orders (they collect money
  // from the client), owner, accountant. Master Tailor / Worker / PM have no
  // payment access.
  "payments:manage": {
    owner_manager: true,
    designer: "assigned",
    master_tailor: false,
    accountant: true,
    production_manager: false,
    worker: false,
  },
  // Editing or deleting a recorded payment: owner and accountant only, and
  // only before the order is delivered (ADR 0008).
  "payments:correct": {
    owner_manager: true,
    designer: false,
    master_tailor: false,
    accountant: true,
    production_manager: false,
    worker: false,
  },
  "payments:read": {
    owner_manager: true,
    designer: "assigned",
    master_tailor: false,
    accountant: true,
    production_manager: false,
    worker: false,
  },
  "reports:financial": {
    owner_manager: true,
    designer: false,
    master_tailor: false,
    accountant: true,
    production_manager: false,
    worker: false,
  },
  "ledger:close": {
    owner_manager: true,
    designer: false,
    master_tailor: false,
    accountant: true,
    production_manager: false,
    worker: false,
  },
  "ledger:reopen": {
    owner_manager: true,
    designer: false,
    master_tailor: false,
    accountant: false,
    production_manager: false,
    worker: false,
  },
  // Staff performance reports (per designer/master weekly workload) -- a
  // management view, Owner/Manager only (deliberately NOT the accountant, who
  // only gets financial reporting).
  "reports:staff": {
    owner_manager: true,
    designer: false,
    master_tailor: false,
    accountant: false,
    production_manager: false,
    worker: false,
  },
  "users:manage": {
    owner_manager: true,
    designer: false,
    master_tailor: false,
    accountant: false,
    production_manager: false,
    worker: false,
  },
  "leads:read": {
    owner_manager: true,
    designer: "assigned",
    master_tailor: false,
    accountant: false,
    production_manager: false,
    worker: false,
  },
  "leads:manage": {
    owner_manager: true,
    designer: false,
    master_tailor: false,
    accountant: false,
    production_manager: false,
    worker: false,
  },
};

export function getCapabilityScope(role: Role, capability: Capability): CapabilityScope {
  return CAPABILITY_MATRIX[capability][role];
}

/** True if the role has this capability at all (globally or scoped to own records). */
export function hasCapability(role: Role, capability: Capability): boolean {
  return getCapabilityScope(role, capability) !== false;
}

/** True if the role's access to this capability is limited to records assigned to them. */
export function isScopedToOwnRecords(role: Role, capability: Capability): boolean {
  return getCapabilityScope(role, capability) === "assigned";
}
