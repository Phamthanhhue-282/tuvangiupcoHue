import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";

type AuthCtx = { session: Session | null; loading: boolean; needsMfa: boolean; refreshMfa: () => Promise<void>; signOut: () => Promise<void> };
const Ctx = createContext<AuthCtx>(null as unknown as AuthCtx);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [needsMfa, setNeedsMfa] = useState(false);

  const refreshMfa = useCallback(async () => {
    const { data } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    setNeedsMfa(!!data && data.nextLevel === "aal2" && data.currentLevel !== "aal2");
  }, []);

  useEffect(() => {
    let mounted = true;
    supabase.auth.getSession().then(async ({ data }) => {
      if (!mounted) return;
      setSession(data.session);
      if (data.session) await refreshMfa();
      setLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => {
      setSession(s);
      if (s) setTimeout(() => { refreshMfa(); }, 0);
      else setNeedsMfa(false);
    });
    return () => { mounted = false; sub.subscription.unsubscribe(); };
  }, [refreshMfa]);

  const signOut = async () => { await supabase.auth.signOut(); };
  return <Ctx.Provider value={{ session, loading, needsMfa, refreshMfa, signOut }}>{children}</Ctx.Provider>;
}
export const useAuth = () => useContext(Ctx);
