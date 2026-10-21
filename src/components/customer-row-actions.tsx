"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Trash2, AlertTriangle } from "lucide-react";
import { deleteCustomer } from "@/app/admin/actions";
import { ModalDialog } from "@/components/ui/modal-dialog";

export function CustomerRowActions({ id, name, canEdit, canDelete, detail = false }: { id: string; name: string; canEdit: boolean; canDelete: boolean; detail?: boolean }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();

  function remove() {
    startTransition(async () => {
      const result = await deleteCustomer(id);
      setMessage(result.message);
      setConfirming(false);
      if (result.ok && result.mode === "deleted") router.push("/admin/customers");
      else if (result.ok) router.refresh();
    });
  }

  return (
    <>
      <div className={`flex flex-wrap items-center ${detail ? "justify-start" : "justify-end"} gap-2`}>
        {canEdit ? (
          <Link href={`/admin/customers/${id}/edit`} className="focus-ring inline-flex h-9 items-center gap-2 border border-[#dfe3e1] px-3 text-[10px] font-bold uppercase tracking-[.08em] text-[#057c73]">
            <Pencil size={13} />Edit
          </Link>
        ) : null}
        {canDelete ? (
          <button type="button" onClick={() => setConfirming(true)} className="focus-ring inline-flex h-9 items-center gap-2 border border-rose-200 px-3 text-[10px] font-bold uppercase tracking-[.08em] text-rose-700">
            <Trash2 size={13} />Delete
          </button>
        ) : null}
      </div>
      {message ? <p role="status" className={`mt-2 text-xs text-[#6d716f] ${detail ? "text-left" : "text-right"}`}>{message}</p> : null}
      <ModalDialog
        open={confirming}
        onClose={() => { if (!pending) setConfirming(false); }}
        title={`Delete ${name}?`}
        description="Confirm customer deletion"
        icon={<AlertTriangle size={20} />}
        destructive={true}
        footer={
          <>
            <button
              type="button"
              disabled={pending}
              onClick={() => setConfirming(false)}
              className="border border-[#dfe3e1] px-4 py-2.5 text-[10px] font-bold uppercase tracking-[.1em]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={remove}
              className="bg-rose-700 px-4 py-2.5 text-[10px] font-bold uppercase tracking-[.1em] text-white disabled:opacity-60"
            >
              {pending ? "Checking…" : "Delete safely"}
            </button>
          </>
        }
      >
        <p className="text-sm leading-6 text-[#6d716f]">
          Customers without licenses are permanently deleted. If licenses exist, the customer is deactivated instead so license, device and audit history remain intact.
        </p>
      </ModalDialog>
    </>
  );
}
