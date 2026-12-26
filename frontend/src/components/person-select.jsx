import { useQuery } from "@tanstack/react-query";
import { Check, ChevronsUpDown } from "lucide-react";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { supabase } from "@/integrations/supabase/client";
import { personCode } from "@/lib/format";
/** Search on the server so even large contact lists remain searchable. */
export function PersonSelect({ id, value, onChange, people, placeholder = "Everyone", activeOnly = false, disabled = false }) {
    const listId = useId();
    const [open, setOpen] = useState(false);
    const [search, setSearch] = useState("");
    const [chosen, setChosen] = useState(null);
    const found = useQuery({
        queryKey: ["people", "search", search, activeOnly], enabled: open,
        queryFn: async () => {
            const res = await supabase.rpc("search_people", { p_search: search, p_include_inactive: !activeOnly });
            if (res.error)
                throw new Error(res.error.message);
            return res.data;
        },
    });
    const selected = people.find((p) => p.id === value) ?? (chosen?.id === value ? chosen : null);
    return (<Popover open={open} onOpenChange={(next) => { setOpen(next); if (next)
        setSearch(""); }}>
      <PopoverTrigger asChild>
        <Button id={id} type="button" variant="outline" role="combobox" aria-label="Person" aria-expanded={open} aria-controls={listId} disabled={disabled} className="w-full min-w-0 justify-between bg-card font-normal">
          <span className="truncate">{selected ? `${selected.fullName} · ${personCode(selected.personNo)}` : placeholder}</span><ChevronsUpDown className="shrink-0 opacity-50" aria-hidden/>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[var(--radix-popover-trigger-width)] min-w-64 max-w-[90vw] p-0">
        <Command shouldFilter={false}>
          <CommandInput aria-label="Search contacts" placeholder="Name, phone or P-0001…" value={search} onValueChange={setSearch}/>
          <CommandList id={listId}>
            {found.isPending ? <p className="p-3 text-sm text-muted-foreground">Searching…</p> : found.isError ? <p role="alert" className="p-3 text-sm text-destructive">Could not search contacts. Close and try again.</p> : <>
              <CommandEmpty>No matching contacts.</CommandEmpty>
              <CommandGroup>
                {!activeOnly && <CommandItem value="everyone" onSelect={() => { onChange(""); setOpen(false); }}>{placeholder}</CommandItem>}
                {(found.data ?? []).map((p) => <CommandItem key={p.id} value={p.id} onSelect={() => {
                    setChosen({ id: p.id, fullName: p.full_name, personNo: p.person_no, phone: p.phone, address: p.address, notes: p.notes, registrationDate: p.registration_date, status: p.status === "INACTIVE" ? "INACTIVE" : "ACTIVE" });
                    onChange(p.id);
                    setOpen(false);
                }}>
                  <div className="min-w-0 flex-1"><p className="truncate">{p.full_name}</p><p className="text-xs text-muted-foreground">{personCode(p.person_no)}{p.phone ? ` · ${p.phone}` : ""}</p></div>
                  {value === p.id && <Check aria-hidden/>}
                </CommandItem>)}
              </CommandGroup>
              {found.data?.length === 50 && <p className="p-3 text-xs text-muted-foreground">First 50 matches. Type more to narrow your search.</p>}
            </>}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>);
}
