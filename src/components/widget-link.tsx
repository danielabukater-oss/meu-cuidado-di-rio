import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { logEvent } from "@/lib/logger";
import { activePersonId, setActivePerson } from "@/lib/person";
import { usePeople } from "@/lib/person-data";
import { titularQuery } from "@/lib/profile";
import { openAccount, useCareLinks } from "@/lib/share-data";
import { sharedAccount } from "@/lib/shared-account";
import { visibleFor } from "@/lib/visible-mods";
import { useVisibleMap, visibleKey } from "@/lib/visible-mods-data";
import {
  CuidarWidgets,
  banco,
  guardarToque,
  nomesDeExercicio,
  novaChave,
  pegarToque,
  telaDe,
  temWidgets,
  type WidgetPessoa,
  type WidgetToque,
} from "@/lib/widgets";

/** Cadastro aberto e as pessoas dele, do jeito que o widget usa. null = ainda carregando. */
export function useWidgetPessoas(): { owner: string; pessoas: WidgetPessoa[] } | null {
  const { data: titular } = useQuery(titularQuery());
  const { q, list } = usePeople();
  const { data: map } = useVisibleMap();
  // Lista guardada de outro dia não serve: espera a do banco.
  if (!titular?.id || !q.isFetchedAfterMount || !q.data) return null;
  const mods = (id: string | null) => visibleFor(map ?? {}, visibleKey(id)) as string[];
  return {
    owner: titular.id,
    pessoas: [
      { id: "", name: titular.full_name?.split(" ")[0] || "Eu", mods: mods(null) },
      ...list.map((p) => ({ id: p.id, name: p.name, mods: mods(p.id) })),
    ],
  };
}

/** Fica na casca do app: liga os widgets do Android e abre a tela que a pessoa tocou no widget. */
export function WidgetLink() {
  const cad = useWidgetPessoas();
  const links = useCareLinks();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [toque, setToque] = useState<WidgetToque | null>(null);
  const me = links.data?.me;

  // Toques: do app Android (plugin) ou do iPhone (endereço).
  useEffect(() => {
    setToque(pegarToque());
    if (!temWidgets()) return;
    const ler = () =>
      void CuidarWidgets.take()
        .then((t) => {
          if (t.vai) setToque({ vai: t.vai, owner: t.owner ?? "", pessoa: t.pessoa ?? "" });
        })
        .catch(() => undefined);
    ler();
    const l = CuidarWidgets.addListener("abrir", ler);
    return () => void l.then((x) => x.remove());
  }, []);

  useEffect(() => {
    if (!toque || !cad || !links.data) return;
    setToque(null);
    const { owner, pessoa, vai } = toque;
    if (owner && owner !== cad.owner) {
      // Widget de outro cadastro (cuidar junto): troca antes de abrir. A troca recarrega o app.
      const l = links.data.joined.find((x) => x.owner_id === owner);
      if (owner !== links.data.me && !l) return void navigate({ to: "/app" });
      guardarToque(toque);
      openAccount(l ? { me: links.data.me, owner, name: l.owner_name || "sua família" } : null);
      return;
    }
    // Pessoa que não existe mais: abre o Início, para não anotar em nome de outra.
    if (!cad.pessoas.some((p) => p.id === pessoa)) return void navigate({ to: "/app" });
    const ir = () => navigate(telaDe(vai) as unknown as { to: "/app" });
    void logEvent("info", "Ação: abriu pelo widget");
    if ((activePersonId() ?? "") === pessoa) return void ir();
    // Trocar de pessoa fecha a tela aberta: um formulário pela metade não muda de dono.
    void navigate({ to: "/app" }).then(() => {
      setActivePerson(pessoa || null);
      return ir();
    });
  }, [toque, cad, links.data, navigate]);

  // Conta, pessoas e chave de leitura para os widgets do Android.
  const assinatura = cad && me ? JSON.stringify([me, cad]) : "";
  const feita = useRef("");
  useEffect(() => {
    if (!assinatura || !temWidgets() || feita.current === assinatura) return;
    feita.current = assinatura;
    const [eu, c] = JSON.parse(assinatura) as [string, NonNullable<typeof cad>];
    void (async () => {
      const s = await CuidarWidgets.status();
      const precisa = s.me !== eu || !s.temChave || !!s.negados?.includes(c.owner);
      const chave = precisa ? await novaChave().catch(() => "") : "";
      await CuidarWidgets.setup({
        me: eu,
        owner: c.owner,
        nome: sharedAccount()?.name ?? c.pessoas[0]?.name ?? "",
        pessoas: c.pessoas,
        acts: nomesDeExercicio(),
        chave,
        ...banco(),
      });
    })().catch(() => {
      feita.current = "";
    });
  }, [assinatura]);

  // Anotou, corrigiu ou apagou algo: o widget confere logo depois. E de novo ao sair do app.
  useEffect(() => {
    if (!temWidgets()) return;
    let t: ReturnType<typeof setTimeout> | undefined;
    const pedir = () => void CuidarWidgets.refresh().catch(() => undefined);
    const off = qc.getMutationCache().subscribe((e) => {
      if (e.type !== "updated" || e.action.type !== "success") return;
      clearTimeout(t);
      t = setTimeout(pedir, 1200);
    });
    const saiu = () => {
      if (document.visibilityState === "hidden") pedir();
    };
    document.addEventListener("visibilitychange", saiu);
    return () => {
      clearTimeout(t);
      off();
      document.removeEventListener("visibilitychange", saiu);
    };
  }, [qc]);
  return null;
}
