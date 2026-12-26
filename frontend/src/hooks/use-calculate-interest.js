import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { errorMessage, loanCode } from "@/lib/format";
import { calculateInterest } from "@/lib/interest.functions";
/** Calculates the interest cycles that are due, for one loan or for every active loan. */
export function useCalculateInterest(loanId) {
    const run = useServerFn(calculateInterest);
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: () => run({ data: loanId ? { loanId } : {} }),
        onSuccess: async (summary) => {
            await queryClient.invalidateQueries();
            if (summary.errors.length > 0) {
                const first = summary.errors[0];
                toast.error(`Could not calculate ${summary.errors.length} loan(s). ${first ? `${loanCode(first.loanNo)}: ${first.message}` : ""}`);
            }
            else if (summary.cyclesCreated === 0) {
                toast.info("Interest is up to date. No completed month is waiting.");
            }
            else {
                toast.success(`Calculated ${summary.cyclesCreated} interest cycle${summary.cyclesCreated === 1 ? "" : "s"}.`);
            }
        },
        onError: (e) => toast.error(errorMessage(e)),
    });
}
