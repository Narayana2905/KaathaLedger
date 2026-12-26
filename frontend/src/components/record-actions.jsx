import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { todayInIndia } from "@/lib/engine/dates";
import { errorMessage, formatINR, sumMoney } from "@/lib/format";
import { paymentDateError } from "@/lib/payment-status";
export function MarkInterestPaidDialog({ cycles, open, onOpenChange, onDone }) {
    const [date, setDate] = useState("");
    const [error, setError] = useState(null);
    const queryClient = useQueryClient();
    useEffect(() => { if (open) {
        setDate(todayInIndia());
        setError(null);
    } }, [open]);
    const save = useMutation({
        mutationFn: async () => {
            const invalid = paymentDateError(date);
            if (invalid)
                throw new Error(invalid);
            if (cycles.length === 0)
                throw new Error("Select at least one pending interest cycle.");
            const res = await supabase.rpc("mark_interest_paid", { p_cycle_ids: cycles.map((c) => c.id), p_payment_date: date });
            if (res.error)
                throw new Error(res.error.message);
            return res.data;
        },
        onSuccess: async (count) => { toast.success(`${count} interest cycle${count === 1 ? "" : "s"} marked paid`); await queryClient.invalidateQueries(); onOpenChange(false); onDone(); },
        onError: (e) => setError(errorMessage(e)),
    });
    return <Dialog open={open} onOpenChange={(next) => { if (!save.isPending)
        onOpenChange(next); }}>
    <DialogContent className="sm:max-w-md">
      <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); setError(null); save.mutate(); }}>
        <DialogHeader><DialogTitle>Mark interest paid</DialogTitle><DialogDescription>Update the payment status and date only. No separate payment or cash-ledger entry is added.</DialogDescription></DialogHeader>
        <p className="rounded-md bg-muted p-3 text-sm">{cycles.length} cycle{cycles.length === 1 ? "" : "s"} · remaining interest {formatINR(sumMoney(cycles.map((c) => c.outstanding)))}</p>
        <div className="grid gap-1.5"><Label htmlFor="mark-paid-date">Payment date</Label><Input id="mark-paid-date" type="date" value={date} max={todayInIndia()} required onChange={(e) => setDate(e.target.value)}/></div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <DialogFooter><Button type="button" variant="outline" disabled={save.isPending} onClick={() => onOpenChange(false)}>Cancel</Button><Button disabled={save.isPending || cycles.length === 0}>{save.isPending ? "Saving…" : "Mark as paid"}</Button></DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}
export function DeletePersonDialog({ person, open, onOpenChange, onDeleted }) {
    const queryClient = useQueryClient();
    const save = useMutation({
        mutationFn: async () => { const res = await supabase.rpc("delete_person", { p_person_id: person.id }); if (res.error)
            throw new Error(res.error.message); },
        onSuccess: async () => { toast.success("Person deleted"); await queryClient.invalidateQueries(); onOpenChange(false); onDeleted(); },
    });
    return <Dialog open={open} onOpenChange={(next) => { if (!save.isPending)
        onOpenChange(next); }}>
    <DialogContent className="sm:max-w-md">
      <DialogHeader><DialogTitle>Delete person</DialogTitle><DialogDescription>Delete {person.fullName} permanently? This cannot be undone. A contact with any loans cannot be deleted.</DialogDescription></DialogHeader>
      {save.isError && <p role="alert" className="text-sm text-destructive">{errorMessage(save.error)}</p>}
      <DialogFooter><Button variant="outline" disabled={save.isPending} onClick={() => onOpenChange(false)}>Cancel</Button><Button variant="destructive" disabled={save.isPending} onClick={() => save.mutate()}>{save.isPending ? "Deleting…" : "Delete person"}</Button></DialogFooter>
    </DialogContent>
  </Dialog>;
}
