import { api } from "@/integrations/supabase/client";

export const calculateInterest = ({ data }) =>
  api("/loans/interest/calculate" + (data?.loanId ? `?loan_id=${data.loanId}` : ""), "POST");
