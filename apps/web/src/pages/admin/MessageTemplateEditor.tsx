import {
  confirmationVars,
  DEFAULT_CONFIRMATION_TEMPLATE,
  MESSAGE_TEMPLATE_MAX,
  MESSAGE_VARIABLES,
  renderTemplate,
  unknownVariables,
  type MessageVariable,
} from '@barber/shared';
import { MessageCircle, RotateCcw } from 'lucide-react';
import { motion } from 'motion/react';
import { useRef } from 'react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

/** Exemplo usado na prévia. */
const SAMPLE = {
  clientSnapshot: { name: 'Carlos Silva', phone: '' },
  date: '2026-12-05',
  startMin: 14 * 60 + 30,
  services: [
    { id: 'c', name: 'Corte', priceCents: 4500, durationMin: 30 },
    { id: 'b', name: 'Barba', priceCents: 3000, durationMin: 20 },
  ],
  totalCents: 7500,
  professionalName: 'Elias',
};

/** Negrito do WhatsApp (*texto*) na prévia. */
function WhatsAppText({ text }: { text: string }) {
  const parts = text.split(/(\*[^*\n]+\*)/g);
  return (
    <>
      {parts.map((p, i) =>
        p.startsWith('*') && p.endsWith('*') && p.length > 2 ? <strong key={i}>{p.slice(1, -1)}</strong> : <span key={i}>{p}</span>,
      )}
    </>
  );
}

export function MessageTemplateEditor({
  value,
  onChange,
  shop,
}: {
  value: string;
  onChange: (v: string) => void;
  shop: { name: string; address?: string };
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const template = value || DEFAULT_CONFIRMATION_TEMPLATE;
  const unknown = unknownVariables(template);
  const preview = renderTemplate(template, confirmationVars(SAMPLE, shop, 'https://sua-barbearia.app/b/…'));

  function insert(variable: MessageVariable) {
    const el = ref.current;
    const token = `{${variable}}`;
    if (!el) return onChange(template + token);
    const start = el.selectionStart ?? template.length;
    const end = el.selectionEnd ?? template.length;
    onChange(template.slice(0, start) + token + template.slice(end));
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + token.length, start + token.length);
    });
  }

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="grid gap-2">
        <Textarea
          ref={ref}
          rows={10}
          maxLength={MESSAGE_TEMPLATE_MAX}
          value={template}
          onChange={(e) => onChange(e.target.value)}
          className="font-mono text-xs"
          aria-label="Modelo da mensagem de confirmação"
        />
        <div className="flex flex-wrap gap-1.5">
          {(Object.keys(MESSAGE_VARIABLES) as MessageVariable[]).map((v) => (
            <Tooltip key={v}>
              <TooltipTrigger
                render={
                  <button
                    type="button"
                    onClick={() => insert(v)}
                    className="rounded-md border bg-muted px-2 py-0.5 font-mono text-xs hover:border-primary/50 hover:text-primary"
                  />
                }
              >
                {`{${v}}`}
              </TooltipTrigger>
              <TooltipContent>{MESSAGE_VARIABLES[v]}</TooltipContent>
            </Tooltip>
          ))}
        </div>
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>
            Clique numa variável para inserir. Use *texto* para negrito. {template.length}/{MESSAGE_TEMPLATE_MAX}
          </span>
          {value && value !== DEFAULT_CONFIRMATION_TEMPLATE && (
            <Button type="button" variant="ghost" size="xs" onClick={() => onChange('')}>
              <RotateCcw /> Restaurar padrão
            </Button>
          )}
        </div>
        {unknown.length > 0 && (
          <p className="text-xs text-destructive">
            Variável desconhecida: {unknown.map((u) => `{${u}}`).join(', ')}. Ela vai aparecer assim mesmo na mensagem.
          </p>
        )}
        {!template.includes('{link}') && (
          <p className="text-xs text-attention">Sem {'{link}'}, o cliente não consegue confirmar a presença sozinho.</p>
        )}
      </div>

      {/* Prévia no estilo do WhatsApp */}
      <div className="rounded-xl bg-[#e5ddd5] p-4 dark:bg-[#0b141a]">
        <p className="mb-2 flex items-center gap-1.5 text-xs text-black/60 dark:text-white/60">
          <MessageCircle className="size-3.5" /> Prévia
        </p>
        <motion.div
          key={preview.length}
          initial={{ opacity: 0.6, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          className="ml-auto max-w-[90%] rounded-lg rounded-tr-none bg-[#dcf8c6] px-3 py-2 text-sm whitespace-pre-wrap text-black shadow-sm dark:bg-[#005c4b] dark:text-white"
        >
          <WhatsAppText text={preview} />
        </motion.div>
      </div>
    </div>
  );
}
