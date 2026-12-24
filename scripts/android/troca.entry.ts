// Regras de verdade do Cuidar+ para rodar dentro do app no celular de teste (ver teste.mjs).
import * as sync from "../../src/lib/health-sync";
(globalThis as unknown as { cuidarTroca: typeof sync }).cuidarTroca = sync;
