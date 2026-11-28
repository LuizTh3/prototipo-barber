import type { ThemeName } from '@barber/shared';
import { Monitor, Moon, Sun } from 'lucide-react';
import { motion } from 'motion/react';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

/**
 * Aparência = tema da barbearia (cobre | verde, salvo na loja) + modo do aparelho
 * (claro | escuro | sistema, salvo no navegador). Aplicado em <html data-theme data-mode>,
 * como o temas.css espera. A classe .dark acompanha para as variantes dark: do Tailwind.
 */
export type Mode = 'light' | 'dark' | 'system';

const MODE_KEY = 'barber:mode';
const root = document.documentElement;
const media = window.matchMedia('(prefers-color-scheme: dark)');

interface AppearanceState {
  mode: Mode;
  setMode: (m: Mode) => void;
  setTheme: (t: ThemeName) => void;
}

const AppearanceContext = createContext<AppearanceState | null>(null);

function applyMode(mode: Mode) {
  // Sempre gravamos o modo já resolvido: o temas.css só cobre "verde + claro" com data-mode="light"
  // (sem data-mode, o claro cairia no :root, que é o cobre).
  const dark = mode === 'dark' || (mode === 'system' && media.matches);
  root.setAttribute('data-mode', dark ? 'dark' : 'light');
  root.classList.toggle('dark', dark);
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<Mode>(() => (localStorage.getItem(MODE_KEY) as Mode | null) ?? 'system');

  useEffect(() => {
    applyMode(mode);
    if (mode !== 'system') return;
    const onChange = () => applyMode('system');
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, [mode]);

  const setMode = useCallback((m: Mode) => {
    localStorage.setItem(MODE_KEY, m);
    setModeState(m);
  }, []);

  const setTheme = useCallback((t: ThemeName) => root.setAttribute('data-theme', t), []);

  return <AppearanceContext.Provider value={{ mode, setMode, setTheme }}>{children}</AppearanceContext.Provider>;
}

export function useAppearance(): AppearanceState {
  const ctx = useContext(AppearanceContext);
  if (!ctx) throw new Error('useAppearance precisa do <ThemeProvider>');
  return ctx;
}

/** Aplica o tema da barbearia enquanto o componente estiver montado. */
export function useTenantTheme(theme: ThemeName | undefined) {
  const { setTheme } = useAppearance();
  useEffect(() => {
    setTheme(theme ?? 'cobre');
  }, [theme, setTheme]);
}

const MODES: { value: Mode; icon: typeof Sun; label: string }[] = [
  { value: 'light', icon: Sun, label: 'Claro' },
  { value: 'dark', icon: Moon, label: 'Escuro' },
  { value: 'system', icon: Monitor, label: 'Automático' },
];

/** Seletor claro / escuro / automático com indicador animado. */
export function ModeToggle({ className }: { className?: string }) {
  const { mode, setMode } = useAppearance();
  return (
    <div role="radiogroup" aria-label="Modo de cor" className={cn('inline-flex rounded-lg bg-muted p-0.5', className)}>
      {MODES.map(({ value, icon: Icon, label }) => (
        <button
          key={value}
          type="button"
          role="radio"
          aria-checked={mode === value}
          title={label}
          onClick={() => setMode(value)}
          className="relative flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors aria-checked:text-foreground"
        >
          {mode === value && (
            <motion.span
              layoutId="mode-active"
              className="absolute inset-0 rounded-md bg-background shadow-sm"
              transition={{ type: 'spring', stiffness: 500, damping: 35 }}
            />
          )}
          <Icon className="relative size-3.5" />
          <span className="sr-only">{label}</span>
        </button>
      ))}
    </div>
  );
}
