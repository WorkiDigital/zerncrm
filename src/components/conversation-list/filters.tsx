"use client";

import { Check, ChevronDown } from "lucide-react";
import { PLATFORM_LABELS, PlatformIcon } from "@/components/platform-icon";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { CRM_PLATFORMS } from "@/lib/capabilities";
import { canSeeChannel } from "@/lib/crm-access";
import { useAccounts } from "@/hooks/useAccounts";
import { useMe } from "@/hooks/useCrm";
import { cn } from "@/lib/utils";
import type { InboxFilters } from "@/hooks/useUrlFilters";
import type { Tag } from "@/lib/crm-types";
import type { Platform } from "@/lib/types";

const SORT_OPTIONS: { value: InboxFilters["sort"]; label: string; short: string }[] = [
  { value: "date-desc", label: "Mais recentes primeiro", short: "Recentes" },
  { value: "date-asc", label: "Mais antigas primeiro", short: "Antigas" },
  { value: "unanswered", label: "Sem resposta primeiro", short: "Sem resposta" },
];

const PILL_CLASS =
  "inline-flex h-8 min-w-0 items-center gap-1.5 rounded-full border border-[var(--chat-border)] px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-[var(--chat-hover)] hover:text-foreground data-[state=open]:bg-[var(--chat-hover)] data-[state=open]:text-foreground";

function ItemCheck({ active }: { active: boolean }) {
  return <Check className={cn("ml-auto size-3.5", !active && "opacity-0")} />;
}

/** Compact pill selects for platform and sort order, driving the URL filters. */
export function FilterRow({
  filters,
  setFilter,
  tags = [],
}: {
  tags?: Tag[];
  filters: InboxFilters;
  setFilter: <K extends keyof InboxFilters>(
    key: K,
    value: InboxFilters[K],
  ) => void;
}) {
  // Só os canais que o admin liberou para esta pessoa e que têm conta marcada em
  // Configurações ("Contas acompanhadas") — sem conta ativa, o canal nem aparece aqui.
  const me = useMe();
  const { accounts, selectedAccountIds } = useAccounts();
  const activeAccounts = accounts.filter((a) => selectedAccountIds.includes(a._id));
  const activePlatforms = new Set(activeAccounts.map((a) => a.platform));
  const channels = CRM_PLATFORMS.filter(
    (p) => (!me.data || canSeeChannel(me.data, p)) && activePlatforms.has(p),
  );
  // filters.platform is a plain string (URL-sourced); narrow before indexing labels.
  const platform: Platform | null = (
    channels as readonly string[]
  ).includes(filters.platform)
    ? (filters.platform as Platform)
    : null;
  const sortLabel =
    SORT_OPTIONS.find((o) => o.value === filters.sort)?.short ??
    SORT_OPTIONS[0].short;

  // Mais de uma conta de WhatsApp (ex.: "WhatsApp oficial" + "WhatsApp Business"):
  // dá pra escolher qual delas ver, além do canal.
  const whatsappAccounts = activeAccounts.filter((a) => a.platform === "whatsapp");
  const accountLabel = (a: (typeof accounts)[number]) => a.displayName || a.username || a._id;
  const selectedAccount = whatsappAccounts.find((a) => a._id === filters.account);

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {channels.length > 1 && (
        <DropdownMenu>
          <DropdownMenuTrigger
            aria-label="Filtrar por canal"
            className={cn(PILL_CLASS, platform && "text-foreground")}
          >
            {platform && (
              <PlatformIcon platform={platform} className="size-3.5" />
            )}
            <span className="truncate">
              {platform ? PLATFORM_LABELS[platform] : "Canais"}
            </span>
            <ChevronDown className="size-3 flex-none opacity-60" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-48">
            <DropdownMenuItem onSelect={() => setFilter("platform", "all")}>
              Todos os canais
              <ItemCheck active={!platform} />
            </DropdownMenuItem>
            {channels.map((p) => (
              <DropdownMenuItem
                key={p}
                onSelect={() => setFilter("platform", p)}
              >
                <PlatformIcon platform={p} className="size-4" />
                {PLATFORM_LABELS[p]}
                <ItemCheck active={platform === p} />
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}

      {whatsappAccounts.length > 1 && (
        <DropdownMenu>
          <DropdownMenuTrigger
            aria-label="Filtrar por conta de WhatsApp"
            className={cn(PILL_CLASS, selectedAccount && "text-foreground")}
          >
            <span className="truncate">
              {selectedAccount ? accountLabel(selectedAccount) : "WhatsApp: todas as contas"}
            </span>
            <ChevronDown className="size-3 flex-none opacity-60" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-56">
            <DropdownMenuItem onSelect={() => setFilter("account", "")}>
              Todas as contas
              <ItemCheck active={!filters.account} />
            </DropdownMenuItem>
            {whatsappAccounts.map((a) => (
              <DropdownMenuItem key={a._id} onSelect={() => setFilter("account", a._id)}>
                <span className="truncate">{accountLabel(a)}</span>
                <ItemCheck active={filters.account === a._id} />
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}

      {tags.length > 0 && (
        <DropdownMenu>
          <DropdownMenuTrigger aria-label="Filtrar por etiqueta" className={PILL_CLASS}>
            <span className="truncate">
              {tags.find((t) => t.id === filters.tag)?.name ?? "Etiquetas"}
            </span>
            <ChevronDown className="size-3 flex-none opacity-60" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-48">
            <DropdownMenuItem onSelect={() => setFilter("tag", "")}>
              Todas
              <ItemCheck active={filters.tag === ""} />
            </DropdownMenuItem>
            {tags.map((t) => (
              <DropdownMenuItem key={t.id} onSelect={() => setFilter("tag", t.id)}>
                <span className="size-2.5 flex-none rounded-full" style={{ background: t.color }} />
                <span className="truncate">{t.name}</span>
                <ItemCheck active={filters.tag === t.id} />
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}

      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label="Ordenar conversas"
          className={PILL_CLASS}
        >
          <span className="truncate">{sortLabel}</span>
          <ChevronDown className="size-3 flex-none opacity-60" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-44">
          {SORT_OPTIONS.map((o) => (
            <DropdownMenuItem
              key={o.value}
              onSelect={() => setFilter("sort", o.value)}
            >
              {o.label}
              <ItemCheck active={filters.sort === o.value} />
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
