// "De quem é este celular?" fica guardado na conta de quem entra (como as partes que aparecem):
// dá para escolher pelo navegador, e o app Android usa a mesma escolha para trocar as medições.

import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { patchLink, readLink, syncNow, type PhoneOwner } from "@/lib/health-link";
import { logEvent, reportBackendError } from "@/lib/logger";

const META = "cuidar_celular";
export const CHOICE_KEY = ["celular-de"] as const;

/** `since` só existe em troca (já havia outra pessoa); `at` = quando escolheu. */
export type PhoneChoice = PhoneOwner & { at: string };

export function parseChoice(v: unknown): PhoneChoice | null {
  const c = v as Partial<PhoneChoice> | null | undefined;
  if (!c || typeof c.account !== "string" || typeof c.at !== "string") return null;
  return {
    account: c.account,
    person: typeof c.person === "string" ? c.person : null,
    name: typeof c.name === "string" ? c.name : "",
    at: c.at,
    ...(typeof c.since === "string" ? { since: c.since } : {}),
  };
}

const same = (a: Pick<PhoneOwner, "account" | "person">, b: typeof a) =>
  a.account === b.account && a.person === b.person;

/** Traz para este celular uma escolha mais nova, feita em outro lugar. true = mudou algo. */
export function applyChoice(c: PhoneChoice | null, me: string): boolean {
  const link = readLink();
  if (!c || c.at <= (link.chosenAt ?? "")) return false;
  const mine = link.on && link.owner === me;
  const now = link.target ?? { account: me, person: null };
  const { at, since, ...who } = c;
  if (mine && same(now, who)) {
    patchLink({ chosenAt: at });
    return false;
  }
  const day = new Date(at);
  day.setHours(0, 0, 0, 0);
  // Ainda não trocou nada aqui: pode trazer os últimos 30 dias. Se já trocava, só dali em diante.
  patchLink({
    target: mine ? { ...who, since: since ?? day.toISOString() } : who,
    chosenAt: at,
    okAt: null,
  });
  return true;
}

/** Lê da conta (a versão do servidor, porque a escolha pode ter sido feita em outro aparelho). */
export async function loadChoice(): Promise<PhoneChoice | null> {
  const { data } = await supabase.auth.getUser();
  const user = data.user ?? (await supabase.auth.getSession()).data.session?.user;
  const c = parseChoice(user?.user_metadata?.[META]);
  if (user && applyChoice(c, user.id)) void syncNow();
  return c;
}

export const usePhoneChoice = () => useQuery({ queryKey: CHOICE_KEY, queryFn: loadChoice });

/** `change` = já havia outra pessoa: vale de hoje em diante. */
export async function saveChoice(who: Omit<PhoneOwner, "since">, change: boolean) {
  const now = new Date();
  const day = new Date(now);
  day.setHours(0, 0, 0, 0);
  const c: PhoneChoice = {
    ...who,
    at: now.toISOString(),
    ...(change ? { since: day.toISOString() } : {}),
  };
  const { data, error } = await supabase.auth.updateUser({ data: { [META]: c } });
  if (error) {
    reportBackendError("salvar de quem é o celular", error);
    throw error;
  }
  void logEvent("info", "Ação: escolheu de quem é o celular");
  if (data.user && applyChoice(c, data.user.id)) void syncNow();
}
