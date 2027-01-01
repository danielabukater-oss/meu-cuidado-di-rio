import { createFileRoute, Link } from "@tanstack/react-router";
import { ShieldCheck } from "lucide-react";
import { Screen, bigBtn } from "@/components/big-ui";

// Política de privacidade (LGPD).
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
          Se você escolher a cópia do Samsung Health, o arquivo é lido no próprio celular e não é
          enviado. Só as medições que você confirmar vão para o cadastro da pessoa escolhida.
        </p>
        <h2 className="text-2xl font-bold">Avisos no celular</h2>
        <p>
          Se você permitir avisos, guardamos o endereço que o navegador dá para este celular. O
          aviso passa cifrado pelo Google ou pela Apple, que não conseguem ler. Você escolhe se ele
          mostra nome de pessoa, médico, vacina e remédio, o que aparece também na tela bloqueada.
        </p>
        <h2 className="text-2xl font-bold">Aviso pelo WhatsApp</h2>
        <p>
          Só se você cadastrar um número em Cuidar junto. A mensagem de remédio atrasado sai pelo
          CallMeBot, um serviço de fora do Cuidar+, que recebe o celular e o texto: o primeiro nome
          da pessoa, a hora e, se você escolher, o nome do remédio. Tirar o número para tudo.
        </p>
        <h2 className="text-2xl font-bold">Quem vê</h2>
        <p>
          Só você e as pessoas da família que você autorizar. Não vendemos seus dados, e nada vai
          para empresas além dos avisos que você ligar, explicados acima.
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
