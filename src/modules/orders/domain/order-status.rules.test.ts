import { describe, expect, it } from "vitest";
import { assertCanChangeStage, assertCanSkipStages, assertStageMove, canMoveStagesFreely } from "./order-status.rules";
import { ConflictError, ForbiddenError } from "../../../common/errors/app-error";
import { ERROR_CODES } from "../../../common/errors/error-codes";
import type { Role } from "../../../domain";

const FREE: Role[] = ["owner_manager", "designer", "accountant"];

describe("free stage movement (orders:status:any, ADR 0009)", () => {
  it("is exactly owner, designer and accountant", () => {
    expect(FREE.every(canMoveStagesFreely)).toBe(true);
    for (const role of ["production_manager", "master_tailor", "worker"] as Role[]) expect(canMoveStagesFreely(role)).toBe(false);
  });

  it("lets them move an order into ANY stage, whatever its tier", () => {
    for (const role of FREE) {
      for (const status of ["design_pending", "production_manager_received", "cutting", "quality_check", "ready", "delivered"] as const) {
        expect(() => assertCanChangeStage(role, status)).not.toThrow();
      }
    }
  });

  it("lets them jump over stages they hold no tier for", () => {
    for (const role of FREE) {
      expect(() => assertCanSkipStages(role, "design_approved", "falls_kutchu")).not.toThrow(); // past PM Received
      expect(() => assertCanSkipStages(role, "design_pending", "delivered")).not.toThrow();
    }
  });
});

describe("assertCanChangeStage (stage-tier RBAC for everyone else, no assignment)", () => {
  it("design tier (Design Pending/Approved): PM -- not master or worker", () => {
    expect(() => assertCanChangeStage("production_manager", "design_approved")).not.toThrow();
    for (const role of ["master_tailor", "worker"] as Role[]) {
      expect(() => assertCanChangeStage(role, "design_approved")).toThrow(ForbiddenError);
    }
  });

  it("PM-received tier: PM only", () => {
    expect(() => assertCanChangeStage("production_manager", "production_manager_received")).not.toThrow();
    for (const role of ["master_tailor", "worker"] as Role[]) {
      expect(() => assertCanChangeStage(role, "production_manager_received")).toThrow(ForbiddenError);
    }
  });

  it("production tier (Falls/Kutchu ... Finishing): everyone on the floor", () => {
    for (const status of ["falls_kutchu", "dyeing", "marking", "cutting", "stitching", "finishing"] as const) {
      for (const role of ["master_tailor", "production_manager", "worker"] as Role[]) {
        expect(() => assertCanChangeStage(role, status)).not.toThrow();
      }
    }
  });

  it("finalization tier (QC / Alteration / Ready / Delivered): PM -- not master or worker", () => {
    for (const status of ["quality_check", "alteration", "ready", "delivered"] as const) {
      expect(() => assertCanChangeStage("production_manager", status)).not.toThrow();
      for (const role of ["master_tailor", "worker"] as Role[]) {
        expect(() => assertCanChangeStage(role, status)).toThrow(ForbiddenError);
      }
    }
  });
});

describe("assertCanSkipStages (no jumping over a stage the role can't set)", () => {
  it("a master tailor can't jump Design Approved -> Falls/Kutchu over PM Received", () => {
    expect(() => assertCanSkipStages("master_tailor", "design_approved", "falls_kutchu")).toThrow(ForbiddenError);
    expect(() => assertCanSkipStages("master_tailor", "design_approved", "falls_kutchu")).toThrow(
      /past the "Production Manager Received" stage/,
    );
  });

  it("lets a role that CAN set every skipped stage jump over them", () => {
    // PM can set PM Received, so PM may jump straight past it.
    expect(() => assertCanSkipStages("production_manager", "design_approved", "falls_kutchu")).not.toThrow();
    expect(() => assertCanSkipStages("owner_manager", "design_pending", "ready")).not.toThrow();
  });

  it("still allows ordinary floor skips (e.g. an order with no hand work)", () => {
    expect(() => assertCanSkipStages("worker", "stitching", "machine_work")).not.toThrow();
    expect(() => assertCanSkipStages("master_tailor", "production_manager_received", "cutting")).not.toThrow();
  });

  it("stops the floor jumping past a finalization stage", () => {
    // A worker at Finishing can't reach past QC / Alteration -- and can't set
    // Ready itself either (assertCanChangeStage).
    expect(() => assertCanSkipStages("worker", "finishing", "ready")).toThrow(ForbiddenError);
    expect(() => assertCanSkipStages("production_manager", "finishing", "ready")).not.toThrow();
    // QC -> Ready jumps Alteration: fine for anyone who can set Alteration.
    expect(() => assertCanSkipStages("production_manager", "quality_check", "ready")).not.toThrow();
  });

  it("is a no-op for adjacent, same-stage, and backward moves (forward-only reports those)", () => {
    expect(() => assertCanSkipStages("designer", "design_pending", "design_approved")).not.toThrow();
    expect(() => assertCanSkipStages("designer", "cutting", "cutting")).not.toThrow();
    expect(() => assertCanSkipStages("designer", "cutting", "design_approved")).not.toThrow();
  });
});

describe("assertStageMove (flow shape, inside the row lock)", () => {
  const codeOf = (fn: () => void) => {
    try {
      fn();
    } catch (error) {
      expect(error).toBeInstanceOf(ConflictError);
      return (error as ConflictError).code;
    }
    return null;
  };

  it("passes forward moves and the Ready -> Alteration loop", () => {
    expect(codeOf(() => assertStageMove("quality_check", "ready"))).toBeNull();
    expect(codeOf(() => assertStageMove("ready", "alteration"))).toBeNull();
    expect(codeOf(() => assertStageMove("alteration", "ready"))).toBeNull();
    expect(codeOf(() => assertStageMove("ready", "delivered"))).toBeNull();
  });

  it("409 ORDER_DELIVER_REQUIRES_READY for Delivered from anywhere but Ready", () => {
    expect(codeOf(() => assertStageMove("quality_check", "delivered"))).toBe(ERROR_CODES.ORDER_DELIVER_REQUIRES_READY);
    expect(codeOf(() => assertStageMove("alteration", "delivered"))).toBe(ERROR_CODES.ORDER_DELIVER_REQUIRES_READY);
    expect(() => assertStageMove("cutting", "delivered")).toThrow(/only be delivered once it's Ready/);
  });

  it("409 ORDER_STATUS_NOT_FORWARD for the same stage or any other backward move", () => {
    expect(codeOf(() => assertStageMove("cutting", "cutting"))).toBe(ERROR_CODES.ORDER_STATUS_NOT_FORWARD);
    expect(codeOf(() => assertStageMove("ready", "quality_check"))).toBe(ERROR_CODES.ORDER_STATUS_NOT_FORWARD);
    expect(codeOf(() => assertStageMove("delivered", "ready"))).toBe(ERROR_CODES.ORDER_STATUS_NOT_FORWARD);
  });

  it("a FREE move allows any stage to any other -- backwards, Delivered from anywhere, out of Delivered", () => {
    expect(codeOf(() => assertStageMove("cutting", "delivered", true))).toBeNull();
    expect(codeOf(() => assertStageMove("delivered", "stitching", true))).toBeNull();
    expect(codeOf(() => assertStageMove("ready", "design_pending", true))).toBeNull();
    expect(codeOf(() => assertStageMove("design_pending", "ready", true))).toBeNull();
  });

  it("a FREE move still refuses the stage the order is already at (a double scan)", () => {
    expect(codeOf(() => assertStageMove("cutting", "cutting", true))).toBe(ERROR_CODES.ORDER_STATUS_NOT_FORWARD);
  });
});
