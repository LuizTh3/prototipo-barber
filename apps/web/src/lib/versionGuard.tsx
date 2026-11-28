import { Component, type ReactNode } from 'react';

/*
 * Proteção contra "versão velha aberta":
 * cada deploy gera arquivos com nomes novos (ex.: useQuery-<hash>.js) e apaga os antigos.
 * Uma aba aberta ANTES do deploy, ao navegar para outra tela, pede um arquivo que não existe
 * mais; o Pages devolve o index.html e o navegador acusa "tipo MIME text/html".
 * Solução: ao detectar isso, recarregar a página uma vez (pega a versão nova).
 */

const KEY = 'barber:reloaded-for-update';
const isChunkError = (e: unknown) =>
  e instanceof Error &&
  /dynamically imported module|Importing a module script failed|error loading dynamically|MIME type|text\/html/i.test(e.message);

/** Recarrega no máximo uma vez a cada 30 s (evita laço se o problema for outro). */
function reloadOnce(): boolean {
  const last = Number(sessionStorage.getItem(KEY) ?? 0);
  if (Date.now() - last < 30_000) return false;
  sessionStorage.setItem(KEY, String(Date.now()));
  window.location.reload();
  return true;
}

/** Evento do Vite quando um import dinâmico (tela carregada sob demanda) falha. */
export function installVersionGuard() {
  window.addEventListener('vite:preloadError', (event) => {
    if (reloadOnce()) event.preventDefault();
  });
}

/** Se mesmo assim uma tela falhar ao carregar, mostra aviso com botão em vez de tela branca. */
export class ChunkErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error) {
    if (isChunkError(error)) reloadOnce();
  }

  render() {
    if (!this.state.error) return this.props.children;
    const update = isChunkError(this.state.error);
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 p-6 text-center">
        <p className="font-heading text-lg font-semibold">{update ? 'Saiu uma versão nova do sistema' : 'Algo deu errado'}</p>
        <p className="max-w-sm text-sm text-muted-foreground">
          {update ? 'Recarregue a página para continuar.' : 'Recarregue a página. Se o erro continuar, fale com o suporte.'}
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
        >
          Recarregar
        </button>
      </div>
    );
  }
}
