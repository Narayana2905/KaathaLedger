// Google sign-in against auth-service (same interface the screens already use)
let session = null;

export async function loadSession() {
  const res = await fetch("/api/v1/auth/me");
  const user = res.ok ? await res.json() : null;
  session = user && { user: { ...user, name: user.email, image: null } };
  return session;
}

const loadGoogle = () => new Promise((ok, fail) => {
  if (window.google?.accounts) return ok();
  const s = document.createElement("script");
  s.src = "https://accounts.google.com/gsi/client";
  s.onload = ok;
  s.onerror = fail;
  document.head.appendChild(s);
});

async function signIn({ callbackURL = "/dashboard" } = {}) {
  const google = await loadGoogle().then(() => true, () => false);
  return new Promise((resolve) => {
    const back = document.createElement("div");
    back.style.cssText = "position:fixed;inset:0;z-index:100;display:grid;place-items:center;background:rgba(0,0,0,.5)";
    const box = document.createElement("div");
    box.style.cssText = "display:grid;gap:12px;background:#fff;color:#111;padding:24px;border-radius:12px;width:280px";
    const form = document.createElement("form");
    form.style.cssText = "display:grid;gap:8px";
    form.innerHTML = '<input name="username" placeholder="Username" autocomplete="username" required style="border:1px solid #ccc;border-radius:6px;padding:8px">'
      + '<input name="password" type="password" placeholder="Password" autocomplete="current-password" required style="border:1px solid #ccc;border-radius:6px;padding:8px">'
      + '<button style="background:#111;color:#fff;border-radius:6px;padding:8px">Sign in with password</button>';
    const button = document.createElement("div");
    box.append(button, form);
    back.appendChild(box);
    document.body.appendChild(back);
    const done = (message) => { back.remove(); resolve({ error: message ? { message } : null }); };
    back.onclick = (e) => { if (e.target === back) done("Sign-in did not complete."); };
    form.onsubmit = async (e) => {
      e.preventDefault();
      const res = await fetch("/api/v1/auth/login", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.fromEntries(new FormData(form))) });
      if (!res.ok) return done(res.status === 429 ? "Too many attempts. Wait 5 minutes." : "Wrong username or password.");
      window.location.assign(callbackURL);
    };
    if (google) window.google.accounts.id.initialize({
      client_id: import.meta.env.VITE_GOOGLE_CLIENT_ID,
      callback: async ({ credential }) => {
        const res = await fetch("/api/v1/auth/google", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ credential }) });
        if (!res.ok) return done(res.status === 403 ? "This account is not allowed." : "Sign-in did not complete.");
        window.location.assign(callbackURL);
      },
    });
    if (google) window.google.accounts.id.renderButton(button, { theme: "outline", size: "large" });
  });
}

async function signOut({ callbackURL = "/" } = {}) {
  await fetch("/api/v1/auth/logout", { method: "POST" });
  window.location.assign(callbackURL);
  return { error: null };
}

export const lovable = {
  auth: { useSession: () => ({ data: session }), signIn, signOut,
    openAccount: () => ({ error: { message: "Manage your account at myaccount.google.com." } }) },
};
