"use client";

import { useState, useTransition } from "react";
import { regenerateRoster, revalidateRosterAction, setRosterStatus } from "@/lib/actions/rosters";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Tooltip } from "@/components/ui/tooltip";
import { useToast } from "@/components/ui/toast";
import { roleHasPermission } from "@/lib/access/permissions";
import type { Role } from "@/lib/access/types";

export function RosterActions({ rosterId, unresolvedConflicts, manualEditCount, role }: { rosterId: string; unresolvedConflicts: number; manualEditCount: number; role?: Role }) {
  const { toast } = useToast();
  const [pending, start] = useTransition();
  const [confirmRegen, setConfirmRegen] = useState(false);
  const canGenerate = !role || roleHasPermission(role, "rosters:generate");
  const canValidate = !role || roleHasPermission(role, "rosters:validate");
  const canPublish = !role || roleHasPermission(role, "rosters:publish");
  const canEdit = !role || roleHasPermission(role, "rosters:edit");
  if (!canGenerate && !canValidate && !canPublish && !canEdit) return null;

  function run(fn: () => Promise<{ ok: boolean; error?: string }>, success: string) {
    start(async () => {
      const res = await fn();
      toast({ title: res.ok ? success : (res.error || "Action failed"), tone: res.ok ? "success" : "error" });
    });
  }

  function runStatus(status: "NEEDS_REVIEW" | "PUBLISHED") {
    const fd = new FormData();
    fd.set("rosterId", rosterId);
    fd.set("status", status);
    run(() => setRosterStatus(fd), status === "PUBLISHED" ? "Roster published" : "Roster marked needs review");
  }

  function doRegen() {
    setConfirmRegen(false);
    run(() => regenerateRoster(rosterId), "Roster regenerated");
  }

  const publishBlocked = unresolvedConflicts > 0;
  const publishBtn = <Button disabled={pending || publishBlocked} onClick={() => runStatus("PUBLISHED")}>Publish</Button>;

  return (
    <div className="flex flex-wrap gap-2">
      <Button variant="secondary" disabled={pending} onClick={() => run(() => revalidateRosterAction(rosterId), "Roster revalidated")}>
        {pending ? "Working..." : "Revalidate"}
      </Button>
      <Button variant="secondary" disabled={pending} onClick={() => manualEditCount > 0 ? setConfirmRegen(true) : doRegen()}>
        Regenerate
      </Button>
      <Button variant="secondary" disabled={pending} onClick={() => runStatus("NEEDS_REVIEW")}>Needs review</Button>
      {publishBlocked ? <Tooltip content={`Cannot publish: ${unresolvedConflicts} unresolved conflict(s)`}><span>{publishBtn}</span></Tooltip> : publishBtn}

      <Modal open={confirmRegen} onClose={() => setConfirmRegen(false)} title="Regenerate roster">
        <p className="text-sm text-zinc-600 dark:text-zinc-400">This roster has <strong>{manualEditCount}</strong> manual edit(s). Regenerating will replace all assignments and conflicts and these manual edits will be lost.</p>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setConfirmRegen(false)}>Cancel</Button>
          <Button variant="danger" loading={pending} onClick={doRegen}>Regenerate</Button>
        </div>
      </Modal>
    </div>
  );
}
