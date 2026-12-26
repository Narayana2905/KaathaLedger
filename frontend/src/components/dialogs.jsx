import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useState } from "react";
import { toast } from "sonner";
import { PersonSelect } from "@/components/person-select";
import { NativeSelect } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { fetchCycles, fetchLoans, fetchPeople } from "@/lib/data";
import { todayInIndia } from "@/lib/engine/dates";
import { pendingUpTo } from "@/lib/engine/settle";
import { errorMessage, formatDate, formatINR, loanCode, PAYMENT_MODES } from "@/lib/format";
import { isValidMobileNumber, MOBILE_NUMBER_ERROR } from "@/lib/mobile-number";
import { canCorrectLoanStart } from "@/lib/loan-rules";
const AMOUNT = /^\d+(\.\d{1,2})?$/;
function parseAmount(value) {
    const v = value.trim().replaceAll(",", "");
    if (!AMOUNT.test(v))
        return null;
    const n = Number(v);
    return n > 0 ? n : null;
}
function Field({ label, children, hint }) {
    const id = useId();
    return (<div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children(id)}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>);
}
function Shell({ open, onOpenChange, title, description, submitLabel, pending, error, onSubmit, children, destructive }) {
    const submit = (e) => { e.preventDefault(); onSubmit(); };
    return (<Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-lg">
        <form onSubmit={submit} className="grid gap-4" noValidate>
          <DialogHeader>
            <DialogTitle className="font-display text-xl">{title}</DialogTitle>
            <DialogDescription>{description ?? "All fields can be corrected before saving."}</DialogDescription>
          </DialogHeader>
          {children}
          {error && <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={pending} variant={destructive ? "destructive" : "default"}>
              {pending ? "Saving…" : submitLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>);
}
/** Runs a save, then refreshes every list and total on screen. */
function useSave(fn, success, done) {
    const queryClient = useQueryClient();
    const [error, setError] = useState(null);
    const mutation = useMutation({
        mutationFn: fn,
        onSuccess: async (result) => {
            toast.success(success);
            await queryClient.invalidateQueries();
            done(result);
        },
        onError: (e) => setError(errorMessage(e)),
    });
    return { ...mutation, error, setError };
}
function PaymentFields({ mode, setMode, reference, setReference, remarks, setRemarks }) {
    return (<>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Payment mode">
          {(id) => (<NativeSelect id={id} value={mode} onChange={(e) => setMode(e.target.value)}>
              {PAYMENT_MODES.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
            </NativeSelect>)}
        </Field>
        <Field label="Reference (optional)">
          {(id) => <Input id={id} value={reference} maxLength={100} onChange={(e) => setReference(e.target.value)}/>}
        </Field>
      </div>
      <Field label="Remarks (optional)">
        {(id) => <Textarea id={id} value={remarks} maxLength={500} rows={2} onChange={(e) => setRemarks(e.target.value)}/>}
      </Field>
    </>);
}
export function PersonDialog({ open, onOpenChange, person }) {
    const [form, setForm] = useState({ fullName: "", phone: "", address: "", notes: "", status: "ACTIVE" });
    useEffect(() => {
        if (open)
            setForm({ fullName: person?.fullName ?? "", phone: person?.phone ?? "", address: person?.address ?? "", notes: person?.notes ?? "", status: person?.status ?? "ACTIVE" });
    }, [open, person]);
    const save = useSave(async () => {
        const row = { full_name: form.fullName.trim(), phone: form.phone.trim(), address: form.address.trim(), notes: form.notes.trim(), status: form.status };
        const res = person ? await supabase.from("people").update(row).eq("id", person.id) : await supabase.from("people").insert(row);
        if (res.error) {
            throw new Error(res.error.code === "23505" ? "A person with this name and phone number already exists." : res.error.message);
        }
    }, person ? "Person updated" : "Person added", () => onOpenChange(false));
    const submit = () => {
        save.setError(null);
        if (form.fullName.trim().length === 0)
            return save.setError("Please enter the full name.");
        if (!isValidMobileNumber(form.phone))
            return save.setError(MOBILE_NUMBER_ERROR);
        save.mutate();
    };
    return (<Shell open={open} onOpenChange={onOpenChange} title={person ? "Edit person" : "Add person"} description="One record per person, whether you lend to them, borrow from them, or both." submitLabel={person ? "Save changes" : "Add person"} pending={save.isPending} error={save.error} onSubmit={submit}>
      <Field label="Full name">{(id) => <Input id={id} value={form.fullName} maxLength={120} autoFocus onChange={(e) => setForm({ ...form, fullName: e.target.value })}/>}</Field>
      <Field label="Phone number" hint="10-digit Indian mobile number; +91 is optional. Leave blank if unavailable.">{(id) => <Input id={id} value={form.phone} type="tel" inputMode="tel" maxLength={18} onChange={(e) => setForm({ ...form, phone: e.target.value })}/>}</Field>
      <Field label="Address">{(id) => <Textarea id={id} value={form.address} rows={2} maxLength={300} onChange={(e) => setForm({ ...form, address: e.target.value })}/>}</Field>
      <Field label="Notes">{(id) => <Textarea id={id} value={form.notes} rows={2} maxLength={500} onChange={(e) => setForm({ ...form, notes: e.target.value })}/>}</Field>
      {person && (<Field label="Status">
          {(id) => (<NativeSelect id={id} value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
              <option value="ACTIVE">Active</option>
              <option value="INACTIVE">Inactive</option>
            </NativeSelect>)}
        </Field>)}
    </Shell>);
}
export function LoanDialog({ open, onOpenChange, defaultType = "GIVEN", personId, onCreated }) {
    const people = useQuery({ queryKey: ["people"], queryFn: fetchPeople, enabled: open });
    const [person, setPerson] = useState("");
    const [type, setType] = useState(defaultType);
    const [date, setDate] = useState("");
    const [amount, setAmount] = useState("");
    const [rate, setRate] = useState("");
    const [mode, setMode] = useState("CASH");
    const [reference, setReference] = useState("");
    const [remarks, setRemarks] = useState("");
    useEffect(() => {
        if (open) {
            setPerson(personId ?? "");
            setType(defaultType);
            setDate(todayInIndia());
            setAmount("");
            setRate("");
            setMode("CASH");
            setReference("");
            setRemarks("");
        }
    }, [open, personId, defaultType]);
    const save = useSave(async (v) => {
        const res = await supabase.rpc("create_loan", { p_person_id: person, p_loan_type: type, p_loan_date: date, p_amount: v.amount, p_rate: v.rate, p_mode: mode, p_reference: reference.trim(), p_remarks: remarks.trim() });
        if (res.error)
            throw new Error(res.error.message);
        return res.data;
    }, "Loan created", (id) => { onOpenChange(false); if (typeof id === "string")
        onCreated?.(id); });
    const submit = () => {
        save.setError(null);
        const a = parseAmount(amount);
        const r = Number(rate);
        if (!person)
            return save.setError("Please choose a person.");
        if (!date)
            return save.setError("Please enter the loan date.");
        if (date > todayInIndia())
            return save.setError("Loan date cannot be in the future.");
        if (a === null)
            return save.setError("Enter the principal as a positive amount with up to two decimals.");
        if (rate.trim() === "" || !Number.isFinite(r) || r < 0 || r > 100)
            return save.setError("Enter the monthly interest rate, between 0 and 100.");
        save.mutate({ amount: a, rate: r });
    };
    const active = (people.data ?? []).filter((p) => p.status === "ACTIVE" || p.id === personId);
    return (<Shell open={open} onOpenChange={onOpenChange} title={type === "GIVEN" ? "New loan given" : "New loan taken"} description={type === "GIVEN" ? "Money you lend. Principal and interest become receivable." : "Money you borrow. Principal and interest become payable."} submitLabel="Create loan" pending={save.isPending} error={save.error} onSubmit={submit}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Loan type">
          {(id) => (<NativeSelect id={id} value={type} onChange={(e) => setType(e.target.value === "TAKEN" ? "TAKEN" : "GIVEN")}>
              <option value="GIVEN">Given (I lend)</option>
              <option value="TAKEN">Taken (I borrow)</option>
            </NativeSelect>)}
        </Field>
        <Field label="Person" {...(people.isSuccess && active.length === 0 ? { hint: "Add a person first." } : {})}>
          {(id) => (<PersonSelect id={id} value={person} people={active} disabled={people.isPending} onChange={setPerson} placeholder="Choose a person…" activeOnly/>)}
        </Field>
        <Field label="Loan date" hint="For an old loan, enter the date it was actually given or taken.">{(id) => <Input id={id} type="date" value={date} max={todayInIndia()} onChange={(e) => setDate(e.target.value)}/>}</Field>
        <Field label="Principal amount (₹)">{(id) => <Input id={id} inputMode="decimal" value={amount} placeholder="100000" onChange={(e) => setAmount(e.target.value)}/>}</Field>
        <Field label="Interest rate (% per month)">{(id) => <Input id={id} inputMode="decimal" value={rate} placeholder="2" onChange={(e) => setRate(e.target.value)}/>}</Field>
      </div>
      <PaymentFields mode={mode} setMode={setMode} reference={reference} setReference={setReference} remarks={remarks} setRemarks={setRemarks}/>
      {date !== "" && date < todayInIndia() && (<p className="rounded-md bg-muted px-3 py-2 text-sm text-muted-foreground">
          Loading an old loan: after saving, record any principal already repaid, press Calculate interest, then use Mark old interest settled for the months already received or paid.
        </p>)}
    </Shell>);
}
export function EditLoanDialog({ open, onOpenChange, loan }) {
    const [date, setDate] = useState("");
    const [amount, setAmount] = useState("");
    const [rate, setRate] = useState("");
    const [remarks, setRemarks] = useState("");
    useEffect(() => {
        if (open) {
            setDate(loan.loanDate);
            setAmount(String(loan.originalPrincipal));
            setRate(String(loan.interestRate));
            setRemarks(loan.remarks);
        }
    }, [open, loan]);
    const correctable = canCorrectLoanStart(loan);
    const save = useSave(async (v) => {
        const res = await supabase.rpc("update_loan", { p_loan_id: loan.id, p_loan_date: date, p_amount: v.amount, p_rate: v.rate, p_remarks: remarks.trim() });
        if (res.error)
            throw new Error(res.error.message);
    }, "Loan updated", () => onOpenChange(false));
    const submit = () => {
        save.setError(null);
        const a = correctable ? parseAmount(amount) : loan.originalPrincipal;
        const r = Number(rate);
        if (!date)
            return save.setError("Please enter the loan date.");
        if (date > todayInIndia())
            return save.setError("Loan date cannot be in the future.");
        if (a === null)
            return save.setError("Enter the principal as a positive amount with up to two decimals.");
        if (rate.trim() === "" || !Number.isFinite(r) || r < 0 || r > 100)
            return save.setError("Enter the monthly interest rate, between 0 and 100.");
        save.mutate({ amount: a, rate: r });
    };
    return (<Shell open={open} onOpenChange={onOpenChange} title={`Edit ${loanCode(loan.loanNo)}`} description="A new rate applies only to interest that has not been calculated yet. Every change is kept in the change history." submitLabel="Save changes" pending={save.isPending} error={save.error} onSubmit={submit}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Loan date">{(id) => <Input id={id} type="date" value={date} max={todayInIndia()} disabled={!correctable} onChange={(e) => setDate(e.target.value)}/>}</Field>
        <Field label="Principal amount (₹)">{(id) => <Input id={id} inputMode="decimal" value={amount} disabled={!correctable} onChange={(e) => setAmount(e.target.value)}/>}</Field>
      </div>
      <p className="rounded-md bg-muted px-3 py-2 text-sm text-muted-foreground">
        {correctable
            ? "The date and amount can be corrected because no payment or interest is recorded on this loan yet. The earlier entry stays in the ledger as cancelled."
            : "The date and amount cannot be changed any more: a principal payment or calculated interest already exists on this loan."}
      </p>
      <Field label="Interest rate (% per month)">{(id) => <Input id={id} inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)}/>}</Field>
      <Field label="Remarks">{(id) => <Textarea id={id} value={remarks} rows={3} maxLength={500} onChange={(e) => setRemarks(e.target.value)}/>}</Field>
    </Shell>);
}
function Summary({ rows }) {
    return (<dl className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-md bg-muted px-3 py-3 text-sm">
      {rows.map(([k, v]) => (<div key={k}>
          <dt className="text-xs text-muted-foreground">{k}</dt>
          <dd className="num font-medium">{v}</dd>
        </div>))}
    </dl>);
}
export function PrincipalPaymentDialog({ open, onOpenChange, loan }) {
    const loans = useQuery({ queryKey: ["loans"], queryFn: () => fetchLoans(), enabled: open && !loan });
    const [loanId, setLoanId] = useState("");
    const [amount, setAmount] = useState("");
    const [date, setDate] = useState("");
    const [mode, setMode] = useState("CASH");
    const [reference, setReference] = useState("");
    const [remarks, setRemarks] = useState("");
    useEffect(() => {
        if (open) {
            setLoanId(loan?.id ?? "");
            setAmount("");
            setDate(todayInIndia());
            setMode("CASH");
            setReference("");
            setRemarks("");
        }
    }, [open, loan]);
    const options = (loans.data ?? []).filter((l) => l.status === "ACTIVE" && l.outstandingPrincipal > 0);
    const selected = loan ?? options.find((l) => l.id === loanId);
    const save = useSave(async (a) => {
        const res = await supabase.rpc("record_principal_payment", { p_loan_id: selected?.id ?? "", p_amount: a, p_date: date, p_mode: mode, p_reference: reference.trim(), p_remarks: remarks.trim() });
        if (res.error)
            throw new Error(res.error.message);
    }, "Principal payment recorded", () => onOpenChange(false));
    const submit = () => {
        save.setError(null);
        const a = parseAmount(amount);
        if (!selected)
            return save.setError("Please choose a loan.");
        if (a === null)
            return save.setError("Enter a positive amount with up to two decimals.");
        if (a > selected.outstandingPrincipal)
            return save.setError(`The payment cannot be more than the outstanding principal (${formatINR(selected.outstandingPrincipal)}).`);
        if (!date)
            return save.setError("Please enter the payment date.");
        if (date > todayInIndia())
            return save.setError("Payment date cannot be in the future.");
        if (date < selected.loanDate)
            return save.setError("Payment date cannot be before the loan date.");
        if (selected.lastCycleEnd && date <= selected.lastCycleEnd)
            return save.setError(`Interest is already calculated up to ${formatDate(selected.lastCycleEnd)}. The payment must be dated after that.`);
        save.mutate(a);
    };
    const received = selected?.loanType !== "TAKEN";
    return (<Shell open={open} onOpenChange={onOpenChange} title="Record principal payment" description={`Record principal ${received ? "received from the borrower" : "you repaid to the lender"}. Interest is recorded separately.`} submitLabel="Record payment" pending={save.isPending} error={save.error} onSubmit={submit}>
      {!loan && (<Field label="Loan" {...(loans.isSuccess && options.length === 0 ? { hint: "No active loan has principal outstanding." } : {})}>
          {(id) => (<NativeSelect id={id} value={loanId} disabled={loans.isPending} onChange={(e) => setLoanId(e.target.value)}>
              <option value="">{loans.isPending ? "Loading…" : "Choose…"}</option>
              {options.map((l) => <option key={l.id} value={l.id}>{loanCode(l.loanNo)} · {l.personName} · {l.loanType === "GIVEN" ? "Given" : "Taken"} · {formatINR(l.outstandingPrincipal)}</option>)}
            </NativeSelect>)}
        </Field>)}
      {selected && (<Summary rows={[["Loan", `${loanCode(selected.loanNo)} · ${selected.personName}`], ["Outstanding principal", formatINR(selected.outstandingPrincipal)], ["Interest calculated up to", formatDate(selected.lastCycleEnd)], ["Loan date", formatDate(selected.loanDate)]]}/>)}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={received ? "Amount received (₹)" : "Amount paid (₹)"}>
          {(id) => (<div className="flex gap-2">
              <Input id={id} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)}/>
              {selected && <Button type="button" variant="outline" onClick={() => setAmount(selected.outstandingPrincipal.toFixed(2))}>Full</Button>}
            </div>)}
        </Field>
        <Field label="Actual payment date">{(id) => <Input id={id} type="date" value={date} max={todayInIndia()} onChange={(e) => setDate(e.target.value)}/>}</Field>
      </div>
      <PaymentFields mode={mode} setMode={setMode} reference={reference} setReference={setReference} remarks={remarks} setRemarks={setRemarks}/>
    </Shell>);
}
export function InterestPaymentDialog({ open, onOpenChange, cycle, loanType }) {
    const filter = { status: "OPEN", loanType };
    const cycles = useQuery({ queryKey: ["cycles", "all", filter], queryFn: () => fetchCycles(filter), enabled: open && !cycle });
    const [cycleId, setCycleId] = useState("");
    const [amount, setAmount] = useState("");
    const [date, setDate] = useState("");
    const [mode, setMode] = useState("CASH");
    const [reference, setReference] = useState("");
    const [remarks, setRemarks] = useState("");
    useEffect(() => {
        if (open) {
            setCycleId(cycle?.id ?? "");
            setAmount(cycle ? cycle.outstanding.toFixed(2) : "");
            setDate(todayInIndia());
            setMode("CASH");
            setReference("");
            setRemarks("");
        }
    }, [open, cycle]);
    const selected = cycle ?? cycles.data?.find((c) => c.id === cycleId);
    const received = (selected?.loanType ?? loanType) !== "TAKEN";
    const save = useSave(async (a) => {
        const res = await supabase.rpc("record_interest_settlement", { p_cycle_id: selected?.id ?? "", p_amount: a, p_date: date, p_mode: mode, p_reference: reference.trim(), p_remarks: remarks.trim() });
        if (res.error)
            throw new Error(res.error.message);
    }, received ? "Interest received recorded" : "Interest paid recorded", () => onOpenChange(false));
    const submit = () => {
        save.setError(null);
        const a = parseAmount(amount);
        if (!selected)
            return save.setError("Please choose an interest cycle.");
        if (a === null)
            return save.setError("Enter a positive amount with up to two decimals.");
        if (a > selected.outstanding)
            return save.setError(`The amount cannot be more than the remaining interest (${formatINR(selected.outstanding)}).`);
        if (!date)
            return save.setError("Please enter the payment date.");
        if (date > todayInIndia())
            return save.setError("Payment date cannot be in the future.");
        save.mutate(a);
    };
    return (<Shell open={open} onOpenChange={onOpenChange} title={received ? "Record interest received" : "Record interest paid"} description="Record interest only after the money has actually changed hands. You can record part of it now and the rest later." submitLabel="Record interest payment" pending={save.isPending} error={save.error} onSubmit={submit}>
      {!cycle && (<Field label="Interest cycle" {...(cycles.isSuccess && cycles.data.length === 0 ? { hint: "No interest is pending. Calculate interest first if a month has ended." } : {})}>
          {(id) => (<NativeSelect id={id} value={cycleId} disabled={cycles.isPending} onChange={(e) => { setCycleId(e.target.value); const c = cycles.data?.find((x) => x.id === e.target.value); setAmount(c ? c.outstanding.toFixed(2) : ""); }}>
              <option value="">{cycles.isPending ? "Loading…" : "Choose…"}</option>
              {(cycles.data ?? []).map((c) => <option key={c.id} value={c.id}>{loanCode(c.loanNo)} · {c.personName} · {formatDate(c.cycleStart)} – {formatDate(c.cycleEnd)} · {formatINR(c.outstanding)} due</option>)}
            </NativeSelect>)}
        </Field>)}
      {selected && (<Summary rows={[
                ["Loan", loanCode(selected.loanNo)], ["Person", selected.personName],
                ["Interest cycle", `${formatDate(selected.cycleStart)} – ${formatDate(selected.cycleEnd)}`], ["Calculated interest", formatINR(selected.interest)],
                [received ? "Previously received" : "Previously paid", formatINR(selected.settled)], ["Remaining interest", formatINR(selected.outstanding)],
            ]}/>)}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={received ? "Amount received (₹)" : "Amount paid (₹)"}>{(id) => <Input id={id} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)}/>}</Field>
        <Field label="Actual payment date">{(id) => <Input id={id} type="date" value={date} max={todayInIndia()} onChange={(e) => setDate(e.target.value)}/>}</Field>
      </div>
      <PaymentFields mode={mode} setMode={setMode} reference={reference} setReference={setReference} remarks={remarks} setRemarks={setRemarks}/>
    </Shell>);
}
export function ReverseDialog({ open, onOpenChange, kind, id, summary }) {
    const [reason, setReason] = useState("");
    useEffect(() => { if (open)
        setReason(""); }, [open]);
    const save = useSave(async () => {
        const res = kind === "principal"
            ? await supabase.rpc("reverse_principal_payment", { p_txn_id: id, p_reason: reason.trim() })
            : await supabase.rpc("reverse_interest_settlement", { p_settlement_id: id, p_reason: reason.trim() });
        if (res.error)
            throw new Error(res.error.message);
    }, "Payment reversed", () => onOpenChange(false));
    const submit = () => {
        save.setError(null);
        if (reason.trim().length < 3)
            return save.setError("Please give a reason for the reversal.");
        save.mutate();
    };
    return (<Shell open={open} onOpenChange={onOpenChange} title="Reverse this payment" destructive description="The original entry stays in the ledger. A matching adjustment entry is added to cancel it." submitLabel="Reverse payment" pending={save.isPending} error={save.error} onSubmit={submit}>
      <p className="rounded-md bg-muted px-3 py-2 text-sm">{summary}</p>
      <Field label="Reason for reversal">{(fid) => <Textarea id={fid} value={reason} rows={2} maxLength={300} autoFocus onChange={(e) => setReason(e.target.value)}/>}</Field>
    </Shell>);
}
export function SettleUpToDialog({ open, onOpenChange, loan, cycles }) {
    const [upTo, setUpTo] = useState("");
    const [paymentDate, setPaymentDate] = useState("");
    const pending = cycles.filter((c) => c.outstanding > 0);
    const latest = pending.reduce((max, c) => (c.cycleEnd > max ? c.cycleEnd : max), "");
    useEffect(() => { if (open) {
        setUpTo("");
        setPaymentDate(todayInIndia());
    } }, [open]);
    const covered = pendingUpTo(pending, upTo);
    const save = useSave(async () => {
        const res = await supabase.rpc("mark_interest_paid", { p_cycle_ids: pending.filter((c) => c.cycleEnd <= upTo).map((c) => c.id), p_payment_date: paymentDate });
        if (res.error)
            throw new Error(res.error.message);
    }, "Old interest marked as settled", () => onOpenChange(false));
    const submit = () => {
        save.setError(null);
        if (!upTo)
            return save.setError("Please enter the date up to which interest is already settled.");
        if (upTo > todayInIndia())
            return save.setError("The date cannot be in the future.");
        if (!paymentDate || paymentDate > todayInIndia())
            return save.setError("Enter a payment date that is not in the future.");
        if (covered.count === 0)
            return save.setError("No pending month ends on or before that date.");
        save.mutate();
    };
    return (<Shell open={open} onOpenChange={onOpenChange} title="Mark old interest settled" description="Every month ending on or before the cutoff is marked paid with your payment date. No separate payment or cash-ledger entry is added. Later months stay pending." submitLabel="Mark as settled" pending={save.isPending} error={save.error} onSubmit={submit}>
      <Summary rows={[
            ["Loan", `${loanCode(loan.loanNo)} · ${loan.personName}`], ["Interest pending now", formatINR(loan.interestPending)],
            ["Months that will be settled", String(covered.count)], ["Amount that will be settled", formatINR(covered.total)],
        ]}/>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Interest settled up to" {...(latest ? { hint: `Latest pending month ends ${formatDate(latest)}.` } : {})}>
          {(id) => <Input id={id} type="date" value={upTo} max={todayInIndia()} onChange={(e) => setUpTo(e.target.value)}/>}
        </Field>
        <Field label="Payment date">{(id) => <Input id={id} type="date" value={paymentDate} max={todayInIndia()} onChange={(e) => setPaymentDate(e.target.value)}/>}</Field>
      </div>
    </Shell>);
}
