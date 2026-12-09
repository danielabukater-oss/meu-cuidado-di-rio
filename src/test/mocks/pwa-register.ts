// Substituto do módulo virtual do PWA nos testes (ele só existe no build do Vite).
export function registerSW() {
  return () => Promise.resolve();
}
