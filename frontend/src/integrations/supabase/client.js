// Translates the screens' existing data calls into the Java REST APIs
import { loadSession } from "@/integrations/lovable-client";

const txnLoan = new Map(); // payment id -> loan id

export async function api(path, method = "GET", body) {
  const res = await fetch("/api/v1" + path, {
    method, headers: body ? { "Content-Type": "application/json" } : {}, body: body && JSON.stringify(body),
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) throw Object.assign(new Error(data?.message ?? `Request failed (${res.status}).`), { code: res.status === 409 ? "23505" : String(res.status) });
  return data;
}

async function ledger() {
  const rows = [];
  for (let page = 1; ; page++) {
    const part = await api(`/loans/reports/ledger?page=${page}&page_size=1000`);
    rows.push(...part.rows);
    if (!part.rows.length || rows.length >= part.count) return rows;
  }
}

const TABLES = {
  people: () => api("/people"),
  loan_overview: () => api("/loans"),
  cycle_overview: () => api("/loans/cycles"),
  ledger_overview: ledger,
  loan_type_totals: () => api("/loans/reports/totals"),
  monthly_ledger_summary: () => api("/loans/reports/monthly"),
  audit_log: (eq) => api(`/loans/${eq.record_id}/audit`),
  interest_settlements: (eq) => api(`/loans/settlements?${new URLSearchParams(eq)}`),
  principal_transactions: async (eq) => {
    const rows = await api(`/loans/${eq.loan_id}/payments`);
    rows.forEach((r) => txnLoan.set(r.id, r.loan_id));
    return rows;
  },
};

function from(table) {
  const eq = {}, tests = [], orders = [];
  let range, limit, one, write, counting;
  const run = async () => {
    try {
      if (write?.method === "insert") {
        const row = await api("/people", "POST", write.row);
        return { data: one ? row : [row], error: null };
      }
      if (write?.method === "update") {
        const current = await api(`/people/${eq.id}`);
        return { data: await api(`/people/${eq.id}`, "PUT", { ...current, ...write.row }), error: null };
      }
      let rows = (await TABLES[table](eq)).filter((r) => tests.every((t) => t(r)));
      rows.sort((a, b) => {
        for (const [c, up] of orders) if (a[c] !== b[c]) return (a[c] > b[c] ? 1 : -1) * (up ? 1 : -1);
        return 0;
      });
      const count = counting ? rows.length : null;
      if (range) rows = rows.slice(range[0], range[1] + 1);
      if (limit) rows = rows.slice(0, limit);
      return { data: one ? rows[0] ?? null : rows, count, error: null };
    } catch (e) {
      return { data: null, count: 0, error: { message: e.message, code: e.code } };
    }
  };
  const q = {
    select: (_, options) => { counting = !!options?.count; return q; },
    eq: (c, v) => { eq[c] = v; tests.push((r) => !(c in r) || r[c] === v); return q; },
    in: (c, values) => { tests.push((r) => values.includes(r[c])); return q; },
    gte: (c, v) => { tests.push((r) => r[c] >= v); return q; },
    lte: (c, v) => { tests.push((r) => r[c] <= v); return q; },
    order: (c, o) => { orders.push([c, o?.ascending !== false]); return q; },
    range: (a, b) => { range = [a, b]; return q; },
    limit: (n) => { limit = n; return q; },
    single: () => { one = true; return q; },
    maybeSingle: () => { one = true; return q; },
    insert: (row) => { write = { method: "insert", row }; return q; },
    update: (row) => { write = { method: "update", row }; return q; },
    then: (ok, fail) => run().then(ok, fail),
  };
  return q;
}

const pay = (p) => ({ amount: p.p_amount, date: p.p_date, mode: p.p_mode, reference: p.p_reference, remarks: p.p_remarks });

const RPC = {
  has_role: async () => (await loadSession())?.user.role === "ADMIN",
  search_people: (p) => api(`/people/search?${new URLSearchParams({ q: p.p_search ?? "", include_inactive: p.p_include_inactive })}`),
  delete_person: (p) => api(`/people/${p.p_person_id}`, "DELETE"),
  create_loan: async (p) => (await api("/loans", "POST", { person_id: p.p_person_id, loan_type: p.p_loan_type, loan_date: p.p_loan_date,
    amount: p.p_amount, rate: p.p_rate, mode: p.p_mode, reference: p.p_reference, remarks: p.p_remarks })).id,
  update_loan: (p) => api(`/loans/${p.p_loan_id}`, "PUT", { loan_date: p.p_loan_date, amount: p.p_amount, rate: p.p_rate, remarks: p.p_remarks }),
  record_principal_payment: async (p) => (await api(`/loans/${p.p_loan_id}/payments`, "POST", pay(p))).id,
  reverse_principal_payment: async (p) => (await api(`/loans/${txnLoan.get(p.p_txn_id)}/payments/${p.p_txn_id}/reverse`, "POST", { reason: p.p_reason })).id,
  record_interest_settlement: async (p) => (await api(`/loans/cycles/${p.p_cycle_id}/settlements`, "POST", pay(p))).id,
  reverse_interest_settlement: async (p) => (await api(`/loans/settlements/${p.p_settlement_id}/reverse`, "POST", { reason: p.p_reason })).id,
  mark_interest_paid: async (p) => (await api("/loans/cycles/mark-paid", "POST", { cycle_ids: p.p_cycle_ids, payment_date: p.p_payment_date })).count,
};

export const supabase = {
  from,
  rpc: async (name, params) => {
    try { return { data: await RPC[name](params), error: null }; }
    catch (e) { return { data: null, error: { message: e.message, code: e.code } }; }
  },
};
