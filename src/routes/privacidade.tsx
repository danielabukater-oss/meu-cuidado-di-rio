import { createFileRoute, Link } from "@tanstack/react-router";
import { ShieldCheck } from "lucide-react";
import { Screen, bigBtn } from "@/components/big-ui";

// Política de privacidade (LGPD). Também é o link exigido pelo Health Connect (Android).
export const Route = createFileRoute("/privacidade")({
  head: () => ({ meta: [{ title: "Privacidade — Cuidar+" }] }),
  component: Privacidade,
});

function Privacidade() {
  return (
    <Screen title="Seus dados no Cuidar+" mod="neutro" icon={ShieldCheck}>
      <div className="space-y-5 text-xl leading-relaxed">
        <p>
          O Cuidar+ guarda informações de saúde para ajudar você e sua família a cuidar do dia a
          dia.
        </p>
        <h2 className="text-2xl font-bold">O que guardamos</h2>
        <p>
          Nome, data de nascimento, contato de emergência, remédios e horários, como você está se
          sentindo, sinais vitais (pressão, glicemia, batimentos, saturação, temperatura, peso),
          consultas e atividades.
        </p>
        <h2 className="text-2xl font-bold">Saúde do celular</h2>
        <p>
          Se você permitir, o app lê e grava medições na Apple Saúde (iPhone) ou no Health Connect
          (Android). Isso só acontece com a sua autorização, e você pode desligar a qualquer momento
          nas configurações do celular.
        </p>
        <h2 className="text-2xl font-bold">Quem vê</h2>
        <p>
          Só você e as pessoas da família que você autorizar. Não vendemos nem compartilhamos seus
          dados com empresas.
        </p>
        <h2 className="text-2xl font-bold">Seus direitos</h2>
        <p>Você pode ver, baixar ou apagar todos os seus dados em Ajustes, como garante a LGPD.</p>
        <p>O Cuidar+ não substitui o médico. Em perigo de vida, ligue 192.</p>
        <Link to="/" className={bigBtn("outline")}>
          Voltar
        </Link>
      </div>
    </Screen>
  );
}
