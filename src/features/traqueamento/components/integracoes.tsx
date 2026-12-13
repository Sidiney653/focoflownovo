"use client";

// Integrações ilimitadas estilo Utmify — SOMENTE Meta/Facebook + plataformas
// de venda. Abas: Anúncios | Webhooks | UTMs | Pixel | WhatsApp | Testes.
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Check, Copy, Download, Link2, Megaphone, MessageCircle, Pencil,
  Plus, Radio, RefreshCw, Search, Trash2, Webhook, Zap,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  BASE_URL, SALES_PLATFORMS, DEFAULT_PIXEL_RULES, facebookUtmCode,
  pixelCode, pixelPlusUtmBlock, platformName, utmScript,
  type PixelRules,
} from "@/lib/traqueamento/integracoes";

type Rec = Record<string, unknown>;
const inputCls = "w-full rounded-lg border bg-background px-3 py-2 text-sm";
const labelCls = "text-xs font-medium text-muted-foreground";
const SUBTABS = [
  { key: "anuncios", label: "Anúncios", icon: Megaphone },
  { key: "webhooks", label: "Webhooks", icon: Webhook },
  { key: "utms", label: "UTMs", icon: Link2 },
  { key: "pixel", label: "Pixel", icon: Radio },
  { key: "whatsapp", label: "WhatsApp", icon: MessageCircle },
  { key: "testes", label: "Testes", icon: Zap },
] as const;
type SubTab = (typeof SUBTABS)[number]["key"];

export function Integracoes({ tokenConfigured }: { tokenConfigured: boolean }) {
  const [sub, setSub] = useState<SubTab>("anuncios");
  const [data, setData] = useState<Rec | null>(null);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/integracoes", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error ?? "Erro");
      setData(json);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erro ao carregar integrações"); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const copy = async (text: string, key: string) => {
    try { await navigator.clipboard.writeText(text); setCopied(key); toast.success("Copiado!"); }
    catch { toast.error("Não consegui copiar; selecione e copie manualmente."); }
  };
  const act = async (body: Rec): Promise<Rec | null> => {
    const res = await fetch("/api/integracoes", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.ok) { toast.error(json.error ?? "Não consegui salvar."); return null; }
    toast.success("Salvo!"); load(); return json;
  };
  const del = async (action: string, id: string, label: string) => {
    if (!window.confirm(`Excluir ${label}?`)) return;
    await act({ action, id });
  };

  if (loading && !data) return <Card className="p-6 text-sm text-muted-foreground">Carregando integrações…</Card>;
  const tablesReady = Boolean(data?.tablesReady);

  return (
    <div className="space-y-4">
      {!tablesReady && (
        <Card className="border-amber-500/40 p-3 text-sm">
          Rode a <strong>migration 0024</strong> no Supabase para liberar webhooks, pixels,
          credenciais, WhatsApp e contas ilimitadas. O webhook Hotmart atual segue funcionando.
        </Card>
      )}
      <div className="flex flex-wrap gap-2">
        {SUBTABS.map((t) => (
          <button key={t.key} type="button" onClick={() => setSub(t.key)}
            className={`flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-sm font-medium ${sub === t.key ? "border-primary bg-primary/10 text-primary" : "hover:bg-muted"}`}>
            <t.icon className="h-4 w-4" />{t.label}
          </button>
        ))}
        <Button size="sm" variant="secondary" className="ml-auto" onClick={load}>
          <RefreshCw className={`mr-1 h-4 w-4 ${loading ? "animate-spin" : ""}`} />Atualizar
        </Button>
      </div>
      {sub === "anuncios" && <Anuncios data={data} tokenConfigured={tokenConfigured} act={act} />}
      {sub === "webhooks" && <Webhooks data={data} act={act} del={del} copy={copy} copied={copied} />}
      {sub === "utms" && <Utms data={data} act={act} del={del} copy={copy} copied={copied} />}
      {sub === "pixel" && <Pixel data={data} act={act} del={del} copy={copy} copied={copied} />}
      {sub === "whatsapp" && <WhatsApp data={data} act={act} del={del} />}
      {sub === "testes" && <Testes copy={copy} copied={copied} />}
    </div>
  );
}

type Act = (body: Rec) => Promise<Rec | null>;
type Del = (action: string, id: string, label: string) => Promise<void>;
type Copy = (text: string, key: string) => Promise<void>;

// ---------- Anúncios (Meta, contas ilimitadas) ----------
function Anuncios({ data, tokenConfigured, act }: { data: Rec | null; tokenConfigured: boolean; act: Act }) {
  const accounts = (data?.accounts ?? []) as Rec[];
  const [search, setSearch] = useState("");
  const [checked, setChecked] = useState<Record<string, boolean> | null>(null);
  const state = checked ?? Object.fromEntries(accounts.map((a) => [String(a.id), Boolean(a.active)]));
  const list = accounts.filter((a) =>
    `${a.name} ${a.id}`.toLowerCase().includes(search.toLowerCase()));
  return (
    <Card className="space-y-3 p-4">
      <h3 className="flex items-center gap-2 font-semibold"><Megaphone className="h-4 w-4" />Meta Ads</h3>
      <p className="text-sm text-muted-foreground">
        {tokenConfigured
          ? "Perfil conectado. Marque as contas que entram nos relatórios e gastos — conta nova de outra BM aparece aqui automaticamente, é só marcar."
          : "Meta pendente: falta o token do usuário do sistema FocoFlow na Vercel (META_ACCESS_TOKEN)."}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
          <input value={search} onChange={(e) => setSearch(e.target.value)}
            className={`${inputCls} pl-8`} placeholder="Buscar conta de anúncio…" />
        </div>
        <Button size="sm" variant="secondary" onClick={() =>
          setChecked(Object.fromEntries(accounts.map((a) => [String(a.id), true])))}>Selecionar todas</Button>
        <Button size="sm" onClick={() => act({
          action: "accounts_save",
          accounts: accounts.map((a) => ({ id: a.id, name: a.name, status: a.status, active: Boolean(state[String(a.id)]) })),
        })}>Salvar alterações</Button>
      </div>
      <p className="text-xs text-muted-foreground">Contas de Anúncio ({accounts.length})</p>
      {list.map((a) => (
        <label key={String(a.id)} className="flex cursor-pointer flex-wrap items-center gap-2 border-b py-2 text-sm last:border-0">
          <input type="checkbox" checked={Boolean(state[String(a.id)])}
            onChange={(e) => setChecked({ ...state, [String(a.id)]: e.target.checked })} />
          <span className="font-medium">{String(a.name)}</span>
          <span className="text-xs text-muted-foreground">ID {String(a.id)}</span>
          <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs font-semibold text-emerald-600">{String(a.status)}</span>
        </label>
      ))}
      {list.length === 0 && <p className="text-sm text-muted-foreground">Nenhuma conta encontrada.</p>}
    </Card>
  );
}

// ---------- Webhooks + credenciais de API ----------
function Webhooks({ data, act, del, copy, copied }: {
  data: Rec | null; act: Act; del: Del; copy: Copy; copied: string | null;
}) {
  const webhooks = (data?.webhooks ?? []) as Rec[];
  const credentials = (data?.credentials ?? []) as Rec[];
  const [adding, setAdding] = useState(false);
  const [search, setSearch] = useState("");
  const [platform, setPlatform] = useState<string | null>(null);
  const [form, setForm] = useState<Rec>({});
  const [editing, setEditing] = useState<Rec | null>(null);
  const [credName, setCredName] = useState("");
  const [newToken, setNewToken] = useState<string | null>(null);
  const plat = SALES_PLATFORMS.find((p) => p.key === platform);
  const platforms = SALES_PLATFORMS.filter((p) => p.name.toLowerCase().includes(search.toLowerCase()));

  const openForm = (pKey: string, existing?: Rec) => {
    setPlatform(pKey); setEditing(existing ?? null); setAdding(true);
    setForm(existing ? { name: existing.name, ignore_recurrence: existing.ignore_recurrence } : {});
  };
  const save = async () => {
    if (!plat) return;
    const secrets: Rec = {};
    for (const f of plat.fields) if (f.key !== "name" && form[f.key]) secrets[f.key] = form[f.key];
    const ok = await act({
      action: "webhook_save", id: editing?.id, platform: plat.key,
      name: form.name, ignore_recurrence: Boolean(form.ignore_recurrence), secrets,
    });
    if (ok) { setAdding(false); setPlatform(null); setEditing(null); }
  };
  const urlFor = (w: Rec, ignore = false) =>
    `${BASE_URL}/api/webhooks/${w.platform}?${ignore ? "ignoreRecurrence=true&" : ""}id=${w.id}`;

  return (
    <div className="space-y-4">
      <Card className="space-y-3 p-4">
        <div className="flex items-center justify-between">
          <h3 className="flex items-center gap-2 font-semibold"><Webhook className="h-4 w-4" />Webhooks ({webhooks.length})</h3>
          <Button size="sm" onClick={() => { setAdding(!adding); setPlatform(null); }}>
            <Plus className="mr-1 h-4 w-4" />Adicionar Webhook</Button>
        </div>
        <p className="text-sm text-muted-foreground">
          Quantos webhooks quiser. A URL gerada você cola na plataforma de venda;
          venda aprovada, pendente (IC), reembolso e chargeback chegam em tempo real.
          Webhook atual da Hotmart: <code className="text-xs">{BASE_URL}/api/hotmart/webhook</code>
        </p>
        {adding && !plat && (
          <div className="space-y-2">
            <input value={search} onChange={(e) => setSearch(e.target.value)}
              className={inputCls} placeholder="Buscar plataforma de venda…" />
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
              {platforms.map((p) => (
                <button key={p.key} type="button" onClick={() => openForm(p.key)}
                  className="rounded-xl border px-3 py-2.5 text-left text-sm font-medium hover:border-primary hover:bg-primary/5">
                  {p.name}</button>
              ))}
            </div>
          </div>
        )}
        {adding && plat && (
          <div className="space-y-3 rounded-xl border p-3">
            <h4 className="font-semibold">{editing ? "Editar" : "Adicionar"} webhook · {plat.name}</h4>
            <div className="grid gap-3 sm:grid-cols-2">
              {plat.fields.map((f) => (
                <label key={f.key} className={labelCls}>{f.label}
                  <input type={f.secret ? "password" : "text"} autoComplete="off"
                    value={String(form[f.key] ?? "")}
                    placeholder={editing && f.secret ? "•••• (preenchido — deixe vazio para manter)" : ""}
                    onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}
                    className={`${inputCls} mt-1`} /></label>
              ))}
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={Boolean(form.ignore_recurrence)}
                  onChange={(e) => setForm({ ...form, ignore_recurrence: e.target.checked })} />
                Ignorar recorrência
              </label>
            </div>
            {plat.key === "shopify" && (
              <p className="text-xs text-muted-foreground">Cadastre taxas de gateway/produto na aba Taxas.</p>)}
            <div className="flex gap-2">
              <Button size="sm" onClick={save}>{editing ? "Salvar" : "Adicionar"}</Button>
              <Button size="sm" variant="secondary" onClick={() => { setAdding(false); setPlatform(null); }}>Cancelar</Button>
            </div>
          </div>
        )}
        {webhooks.map((w) => (
          <div key={String(w.id)} className="space-y-2 border-b pb-3 last:border-0">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">
                {platformName(String(w.platform))}</span>
              <span className="font-medium">{String(w.name)}</span>
              {w.last_event_at ? <span className="text-xs text-muted-foreground">
                último evento {new Date(String(w.last_event_at)).toLocaleString("pt-BR")}</span> : null}
              <span className="ml-auto flex gap-1">
                <Button size="sm" variant="ghost" onClick={() => openForm(String(w.platform), w)}>
                  <Pencil className="h-4 w-4" /></Button>
                <Button size="sm" variant="ghost" onClick={() => del("webhook_delete", String(w.id), `o webhook ${w.name}`)}>
                  <Trash2 className="h-4 w-4 text-red-500" /></Button>
              </span>
            </div>
            {[urlFor(w), urlFor(w, true)].map((u) => (
              <div key={u} className="flex items-center gap-2">
                <code className="flex-1 truncate rounded bg-muted px-3 py-2 text-xs">{u}</code>
                <Button size="sm" variant="secondary" onClick={() => copy(u, u)}>
                  {copied === u ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}Copiar</Button>
              </div>
            ))}
          </div>
        ))}
        {webhooks.length === 0 && <p className="text-sm text-muted-foreground">
          Nenhum webhook cadastrado aqui ainda (o da Hotmart acima já está ativo).</p>}
      </Card>

      <Card className="space-y-3 p-4">
        <h3 className="font-semibold">Credenciais de API ({credentials.length})</h3>
        <p className="text-sm text-muted-foreground">
          Para enviar vendas via API: <code className="text-xs">POST {BASE_URL}/api/vendas</code> com
          header <code className="text-xs">Authorization: Bearer SEU_TOKEN</code>.
        </p>
        <div className="flex flex-wrap gap-2">
          <input value={credName} onChange={(e) => setCredName(e.target.value)}
            className={`${inputCls} max-w-xs`} placeholder="Nome da credencial" />
          <Button size="sm" onClick={async () => {
            const r = await act({ action: "credential_create", name: credName });
            if (r?.token) { setNewToken(String(r.token)); setCredName(""); }
          }}><Plus className="mr-1 h-4 w-4" />Adicionar Credencial</Button>
        </div>
        {newToken && (
          <div className="flex items-center gap-2 rounded-xl border border-amber-500/40 p-3">
            <code className="flex-1 truncate text-xs">{newToken}</code>
            <Button size="sm" onClick={() => copy(newToken, "newtoken")}>Copiar token</Button>
            <span className="text-xs text-muted-foreground">Copie agora — não aparece de novo.</span>
          </div>
        )}
        {credentials.map((cr) => (
          <div key={String(cr.id)} className="flex flex-wrap items-center gap-2 border-b py-2 text-sm last:border-0">
            <span className="font-medium">{String(cr.name)}</span>
            <code className="text-xs text-muted-foreground">{String(cr.tokenMasked ?? "")}</code>
            <Button size="sm" variant="ghost" className="ml-auto"
              onClick={() => del("credential_delete", String(cr.id), `a credencial ${cr.name}`)}>
              <Trash2 className="h-4 w-4 text-red-500" /></Button>
          </div>
        ))}
      </Card>
    </div>
  );
}

// ---------- UTMs ----------
function Utms({ data, act, del, copy, copied }: {
  data: Rec | null; act: Act; del: Del; copy: Copy; copied: string | null;
}) {
  const customParams = ((data?.customParams ?? []) as Rec[]).map((p) => String(p.name));
  const [salesPlatform, setSalesPlatform] = useState("hotmart");
  const [newParam, setNewParam] = useState("");
  const [gen, setGen] = useState({ url: "https://rebanadasdepastel.vercel.app/", source: "facebook",
    medium: "{{adset.name}}", campaign: "{{campaign.name}}", content: "{{ad.name}}", term: "{{placement}}", sck: "", src: "" });
  const generated = useMemo(() => {
    const p = new URLSearchParams();
    p.set("utm_source", gen.source); p.set("utm_medium", gen.medium);
    p.set("utm_campaign", gen.campaign); p.set("utm_content", gen.content);
    if (gen.term) p.set("utm_term", gen.term);
    if (gen.sck) p.set("sck", gen.sck);
    if (gen.src) p.set("src", gen.src);
    return `${gen.url}${gen.url.includes("?") ? "&" : "?"}${p.toString()}`;
  }, [gen]);
  const script = utmScript(salesPlatform, customParams);
  const download = () => {
    const url = URL.createObjectURL(new Blob([script], { type: "text/javascript" }));
    const a = document.createElement("a"); a.href = url; a.download = "focoflow-utms.js"; a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <div className="space-y-4">
      <Card className="space-y-3 p-4">
        <h3 className="font-semibold">Código de UTMs do Facebook</h3>
        <p className="text-sm text-muted-foreground">
          Cole no campo de parâmetros de URL do anúncio no Gerenciador. As macros do Meta
          preenchem campanha, conjunto, criativo e posicionamento sozinhas.
        </p>
        <div className="flex flex-wrap gap-2">
          {["hotmart", "cartpanda", "outra"].map((p) => (
            <Button key={p} size="sm" variant={salesPlatform === p ? "default" : "secondary"}
              onClick={() => setSalesPlatform(p)}>{p === "outra" ? "Outra" : platformName(p)}</Button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <code className="flex-1 truncate rounded bg-muted px-3 py-2 text-xs">{facebookUtmCode(salesPlatform)}</code>
          <Button size="sm" onClick={() => copy(facebookUtmCode(salesPlatform), "fbcode")}>
            {copied === "fbcode" ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}Copiar</Button>
        </div>
        <h4 className="pt-2 font-semibold">Script de UTMs</h4>
        <p className="text-sm text-muted-foreground">
          Cole na página de vendas <strong>abaixo do pixel</strong>, antes de <code>&lt;/body&gt;</code>:
          captura as UTMs e leva ao checkout, a venda volta atribuída à campanha/conjunto/criativo.
        </p>
        <pre className="max-h-40 overflow-auto rounded bg-muted p-3 text-[11px] leading-relaxed">{script}</pre>
        <div className="flex gap-2">
          <Button size="sm" variant="secondary" onClick={() => copy(script, "utmscript")}>
            {copied === "utmscript" ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}Copiar script</Button>
          <Button size="sm" variant="secondary" onClick={download}>
            <Download className="mr-1 h-4 w-4" />Baixar</Button>
        </div>
      </Card>

      <Card className="space-y-3 p-4">
        <h3 className="font-semibold">Parâmetros personalizados</h3>
        <p className="text-sm text-muted-foreground">
          Parâmetros extras além das UTMs padrão, rastreados pelo script e no relatório de UTMs.
        </p>
        <div className="flex flex-wrap gap-2">
          <input value={newParam} onChange={(e) => setNewParam(e.target.value.replace(/[^a-zA-Z0-9_]/g, ""))}
            className={`${inputCls} max-w-xs`} placeholder="Ex.: criativo_id" />
          <Button size="sm" onClick={async () => {
            if (await act({ action: "custom_param_save", name: newParam })) setNewParam("");
          }}><Plus className="mr-1 h-4 w-4" />Adicionar parâmetro</Button>
        </div>
        <div className="flex flex-wrap gap-2">
          {((data?.customParams ?? []) as Rec[]).map((p) => (
            <span key={String(p.id)} className="flex items-center gap-1 rounded-full bg-muted px-3 py-1 text-sm">
              {String(p.name)}
              <button type="button" aria-label="Excluir" onClick={() => del("custom_param_delete", String(p.id), `o parâmetro ${p.name}`)}>
                <Trash2 className="h-3.5 w-3.5 text-red-500" /></button>
            </span>
          ))}
          {customParams.length === 0 && <span className="text-sm text-muted-foreground">Nenhum parâmetro extra.</span>}
        </div>
      </Card>

      <Card className="space-y-3 p-4">
        <h3 className="font-semibold">Gerador de UTMs</h3>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {(["url", "source", "medium", "campaign", "term", "content", "sck", "src"] as const).map((k) => (
            <label key={k} className={labelCls}>{k === "url" ? "Link da URL" : k === "sck" || k === "src" ? k : `utm_${k}`}
              <input value={gen[k]} onChange={(e) => setGen({ ...gen, [k]: e.target.value })}
                className={`${inputCls} mt-1`} /></label>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <code className="flex-1 truncate rounded bg-muted px-3 py-2 text-xs">{generated}</code>
          <Button size="sm" onClick={() => copy(generated, "gen")}>
            {copied === "gen" ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}Copiar URL</Button>
        </div>
      </Card>
    </div>
  );
}

// ---------- Pixel Meta (ilimitado) ----------
function Pixel({ data, act, del, copy, copied }: {
  data: Rec | null; act: Act; del: Del; copy: Copy; copied: string | null;
}) {
  const pixels = (data?.pixels ?? []) as Rec[];
  const customParams = ((data?.customParams ?? []) as Rec[]).map((p) => String(p.name));
  const [editing, setEditing] = useState<Rec | null>(null);
  const [form, setForm] = useState<Rec>({});
  const [subs, setSubs] = useState<Rec[]>([]);
  const [rules, setRules] = useState<PixelRules>({ ...DEFAULT_PIXEL_RULES });
  const [salesPlatform, setSalesPlatform] = useState("hotmart");

  const open = (p?: Rec) => {
    setEditing(p ?? { id: null });
    setForm({ name: p?.name ?? "", active: p?.active !== false });
    setSubs(((p?.subpixels ?? []) as Rec[]).map((s) => ({ ...s, token: "" })));
    setRules({ ...DEFAULT_PIXEL_RULES, ...((p?.rules ?? {}) as PixelRules) });
  };
  const save = async (duplicate = false) => {
    const ok = await act({
      action: duplicate ? "pixel_duplicate" : "pixel_save",
      id: duplicate ? undefined : editing?.id,
      name: form.name, active: form.active !== false,
      subpixels: subs, rules,
    });
    if (ok) setEditing(null);
  };
  const codeFor = (p: Rec) => pixelCode(String(p.id),
    ((p.subpixels ?? []) as Rec[]).map((s) => ({ pixel_id: String(s.pixel_id), apelido: String(s.apelido ?? "") })),
    (p.rules ?? {}) as PixelRules);
  const blockFor = (p: Rec) => pixelPlusUtmBlock(String(p.id),
    ((p.subpixels ?? []) as Rec[]).map((s) => ({ pixel_id: String(s.pixel_id), apelido: String(s.apelido ?? "") })),
    (p.rules ?? {}) as PixelRules, salesPlatform, customParams);

  return (
    <Card className="space-y-3 p-4">
      <div className="flex items-center justify-between">
        <h3 className="flex items-center gap-2 font-semibold"><Radio className="h-4 w-4" />Pixel Meta ({pixels.length})</h3>
        <Button size="sm" onClick={() => open()}><Plus className="mr-1 h-4 w-4" />Adicionar Pixel</Button>
      </div>
      <p className="text-sm text-muted-foreground">
        Quantas configurações quiser, vários pixels Meta em cada uma. O código gerado vai no
        <code> &lt;head&gt;</code> da página de vendas, com o script de UTM logo abaixo —
        eventos vão pelo navegador e pelo servidor (CAPI), sem duplicar.
      </p>
      {editing && (
        <div className="space-y-3 rounded-xl border p-3">
          <h4 className="font-semibold">{editing.id ? "Editar Pixel" : "Adicionar Pixel"} · Tipo: Meta</h4>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className={labelCls}>Nome da configuração
              <input value={String(form.name ?? "")} onChange={(e) => setForm({ ...form, name: e.target.value })}
                className={`${inputCls} mt-1`} placeholder="Ex.: Fatias de Bolo" /></label>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={form.active !== false}
                onChange={(e) => setForm({ ...form, active: e.target.checked })} /> Ativo</label>
          </div>
          <div className="space-y-2">
            <p className="text-sm font-medium">Pixels Meta desta configuração</p>
            {subs.map((s, i) => (
              <div key={i} className="grid gap-2 sm:grid-cols-4">
                <input value={String(s.pixel_id ?? "")} placeholder="ID do Pixel"
                  onChange={(e) => setSubs(subs.map((x, j) => j === i ? { ...x, pixel_id: e.target.value } : x))}
                  className={inputCls} />
                <input type="password" autoComplete="off" value={String(s.token ?? "")}
                  placeholder={s.hasToken ? `Token CAPI ${s.tokenMasked ?? "••••"} (vazio mantém)` : "Token CAPI"}
                  onChange={(e) => setSubs(subs.map((x, j) => j === i ? { ...x, token: e.target.value } : x))}
                  className={inputCls} />
                <input value={String(s.apelido ?? "")} placeholder="Apelido"
                  onChange={(e) => setSubs(subs.map((x, j) => j === i ? { ...x, apelido: e.target.value } : x))}
                  className={inputCls} />
                <Button size="sm" variant="ghost" onClick={() => setSubs(subs.filter((_, j) => j !== i))}>
                  <Trash2 className="h-4 w-4 text-red-500" /></Button>
              </div>
            ))}
            <Button size="sm" variant="secondary" onClick={() => setSubs([...subs, { pixel_id: "", apelido: "", token: "" }])}>
              <Plus className="mr-1 h-4 w-4" />Adicionar pixel Meta</Button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <p className="text-sm"><strong>PageView</strong> — sempre</p>
            {([["viewContent", "ViewContent"], ["addToCart", "AddToCart"], ["initiateCheckout", "InitiateCheckout"]] as const).map(([k, l]) => (
              <label key={k} className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={Boolean(rules[k])}
                  onChange={(e) => setRules({ ...rules, [k]: e.target.checked })} /> {l}</label>
            ))}
            <label className={labelCls}>Lead
              <select value={rules.lead} onChange={(e) => setRules({ ...rules, lead: e.target.value as PixelRules["lead"] })}
                className={`${inputCls} mt-1`}>
                <option value="none">Não enviar</option>
                <option value="checkout_click">Enviar no clique do botão de checkout</option>
                <option value="page_load">Enviar ao carregar a página</option>
              </select></label>
            <label className={labelCls}>Purchase
              <select value={rules.purchase} onChange={(e) => setRules({ ...rules, purchase: e.target.value as PixelRules["purchase"] })}
                className={`${inputCls} mt-1`}>
                <option value="approved">Enviar apenas vendas aprovadas</option>
                <option value="pending_approved">Enviar vendas pendentes e aprovadas</option>
                <option value="pending">Enviar apenas vendas pendentes</option>
                <option value="none">Não enviar</option>
              </select></label>
            <label className={labelCls}>Valor do envio
              <select value={rules.valueMode} onChange={(e) => setRules({ ...rules, valueMode: e.target.value as PixelRules["valueMode"] })}
                className={`${inputCls} mt-1`}>
                <option value="total">Valor total</option><option value="commission">Comissão</option>
              </select></label>
            <label className={labelCls}>IP do usuário
              <select value={rules.ipMode} onChange={(e) => setRules({ ...rules, ipMode: e.target.value as PixelRules["ipMode"] })}
                className={`${inputCls} mt-1`}>
                <option value="click">IP capturado no clique</option>
                <option value="sale">IP da venda (webhook)</option>
              </select></label>
            <label className={labelCls}>Produto (vazio = todos, separados por vírgula)
              <input value={(rules.products ?? []).join(", ")}
                onChange={(e) => setRules({ ...rules, products: e.target.value.split(",").map((x) => x.trim()).filter(Boolean) })}
                className={`${inputCls} mt-1`} placeholder="Ex.: Rebanadas" /></label>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={Boolean(rules.mainProductsOnly)}
                onChange={(e) => setRules({ ...rules, mainProductsOnly: e.target.checked })} />
              Purchase só de produtos principais (sem order bump)</label>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className={labelCls}>Pagamentos:</span>
              {["PIX", "BOLETO", "CREDIT_CARD"].map((p) => (
                <label key={p} className="flex items-center gap-1">
                  <input type="checkbox" checked={(rules.purchasePayments ?? []).includes(p)}
                    onChange={(e) => setRules({ ...rules, purchasePayments: e.target.checked
                      ? [...(rules.purchasePayments ?? []), p]
                      : (rules.purchasePayments ?? []).filter((x) => x !== p) })} />
                  {p === "CREDIT_CARD" ? "Cartão" : p}</label>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => save(false)}>Salvar</Button>
            {editing.id ? <Button size="sm" variant="secondary" onClick={() => save(true)}>Duplicar</Button> : null}
            <Button size="sm" variant="secondary" onClick={() => setEditing(null)}>Cancelar</Button>
          </div>
        </div>
      )}
      {pixels.map((p) => (
        <div key={String(p.id)} className="space-y-2 border-b pb-3 last:border-0">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">Meta</span>
            <span className="font-medium">{String(p.name)}</span>
            <span className="text-xs text-muted-foreground">
              {((p.subpixels ?? []) as Rec[]).map((s) => `${s.apelido || "Pixel"} ${s.pixel_id}`).join(" · ") || "sem pixel"}
            </span>
            <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${p.active ? "bg-emerald-500/15 text-emerald-600" : "bg-muted text-muted-foreground"}`}>
              {p.active ? "Ativo" : "Desativado"}</span>
            <span className="ml-auto flex gap-1">
              <Button size="sm" variant="ghost" onClick={() => open(p)}><Pencil className="h-4 w-4" /></Button>
              <Button size="sm" variant="ghost"
                onClick={() => act({ action: "pixel_save", id: p.id, name: p.name, active: !p.active,
                  subpixels: p.subpixels, rules: p.rules })}>
                {p.active ? "Desativar" : "Ativar"}</Button>
              <Button size="sm" variant="ghost" onClick={() => del("pixel_delete", String(p.id), `o pixel ${p.name}`)}>
                <Trash2 className="h-4 w-4 text-red-500" /></Button>
            </span>
          </div>
          <label className={labelCls}>Código do Pixel (colar no &lt;head&gt;)
            <textarea readOnly value={codeFor(p)} className={`${inputCls} mt-1 h-24 font-mono text-[11px]`} /></label>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="secondary" onClick={() => copy(codeFor(p), `px-${p.id}`)}>
              {copied === `px-${p.id}` ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}Copiar código do pixel</Button>
            <select value={salesPlatform} onChange={(e) => setSalesPlatform(e.target.value)}
              className="rounded-lg border bg-background px-2 py-2 text-sm" aria-label="Plataforma de venda">
              {SALES_PLATFORMS.slice(0, 12).map((sp) => <option key={sp.key} value={sp.key}>{sp.name}</option>)}
            </select>
            <Button size="sm" onClick={() => copy(blockFor(p), `blk-${p.id}`)}>
              {copied === `blk-${p.id}` ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              Copiar pixel + script UTM abaixo</Button>
          </div>
        </div>
      ))}
      {pixels.length === 0 && !editing && (
        <p className="text-sm text-muted-foreground">
          Nenhuma configuração cadastrada. Seus pixels atuais: PIXEL FATIAS DE BOLO (1719147119065154)
          e PIXEL CAPSULA (962658423276065) — cadastre aqui com o token CAPI para gerar o código.</p>
      )}
    </Card>
  );
}

// ---------- WhatsApp ----------
function WhatsApp({ data, act, del }: { data: Rec | null; act: Act; del: Del }) {
  const numbers = (data?.whatsapp ?? []) as Rec[];
  const pixels = (data?.pixels ?? []) as Rec[];
  const [form, setForm] = useState({ name: "", number: "", pixel_config_id: "" });
  return (
    <Card className="space-y-3 p-4">
      <h3 className="flex items-center gap-2 font-semibold"><MessageCircle className="h-4 w-4" />WhatsApp ({numbers.length})</h3>
      <p className="text-sm text-muted-foreground">
        Números ilimitados para atribuir conversas/leads às campanhas (conversas e custo por conversa no Resumo/Meta).
      </p>
      <div className="grid gap-3 sm:grid-cols-4">
        <label className={labelCls}>Nome
          <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={`${inputCls} mt-1`} /></label>
        <label className={labelCls}>Número (com DDI)
          <input value={form.number} onChange={(e) => setForm({ ...form, number: e.target.value })}
            className={`${inputCls} mt-1`} placeholder="+55 62 99999-9999" /></label>
        <label className={labelCls}>Pixel associado
          <select value={form.pixel_config_id} onChange={(e) => setForm({ ...form, pixel_config_id: e.target.value })}
            className={`${inputCls} mt-1`}>
            <option value="">Nenhum</option>
            {pixels.map((p) => <option key={String(p.id)} value={String(p.id)}>{String(p.name)}</option>)}
          </select></label>
        <div className="flex items-end">
          <Button size="sm" onClick={async () => {
            if (await act({ action: "whatsapp_save", ...form, pixel_config_id: form.pixel_config_id || null }))
              setForm({ name: "", number: "", pixel_config_id: "" });
          }}><Plus className="mr-1 h-4 w-4" />Adicionar Número</Button>
        </div>
      </div>
      {numbers.map((n) => (
        <div key={String(n.id)} className="flex flex-wrap items-center gap-2 border-b py-2 text-sm last:border-0">
          <span className="font-medium">{String(n.name)}</span><span>{String(n.number)}</span>
          <Button size="sm" variant="ghost" className="ml-auto"
            onClick={() => del("whatsapp_delete", String(n.id), `o número ${n.name}`)}>
            <Trash2 className="h-4 w-4 text-red-500" /></Button>
        </div>
      ))}
    </Card>
  );
}

// ---------- Testes ----------
function Testes({ copy, copied }: { copy: Copy; copied: string | null }) {
  const [source, setSource] = useState("facebook");
  const [platform, setPlatform] = useState("hotmart");
  const [link, setLink] = useState("");
  const generate = () => {
    const p = new URLSearchParams({
      utm_source: source, utm_medium: "teste", utm_campaign: "teste-integracao",
      utm_content: "teste", utm_term: "teste", focoflow_teste: platform,
    });
    setLink(`https://rebanadasdepastel.vercel.app/?${p.toString()}`);
  };
  return (
    <Card className="space-y-3 p-4">
      <h3 className="flex items-center gap-2 font-semibold"><Zap className="h-4 w-4" />Teste de integração</h3>
      <p className="text-sm text-muted-foreground">
        Gere o link, abra na página de vendas, clique no checkout e faça uma venda de teste:
        UTM, pixel e webhook aparecem nas abas Eventos e Pedidos.
      </p>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className={labelCls}>Fonte de tráfego
          <select value={source} onChange={(e) => setSource(e.target.value)} className={`${inputCls} mt-1`}>
            <option value="facebook">Facebook</option>
            <option value="organico">Orgânico</option>
            <option value="outro">Outro</option>
          </select></label>
        <label className={labelCls}>Plataforma de vendas
          <select value={platform} onChange={(e) => setPlatform(e.target.value)} className={`${inputCls} mt-1`}>
            {SALES_PLATFORMS.map((p) => <option key={p.key} value={p.key}>{p.name}</option>)}
          </select></label>
        <div className="flex items-end">
          <Button size="sm" onClick={generate}>Gerar link de teste</Button>
        </div>
      </div>
      {link && (
        <div className="flex items-center gap-2">
          <code className="flex-1 truncate rounded bg-muted px-3 py-2 text-xs">{link}</code>
          <Button size="sm" onClick={() => copy(link, "teste")}>
            {copied === "teste" ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}Copiar</Button>
          <Button size="sm" variant="secondary" onClick={async () => {
            const res = await fetch(`${BASE_URL}/api/hotmart/webhook`, {
              method: "POST", headers: { "content-type": "application/json" },
              body: JSON.stringify({ event: "TEST", data: {
                purchase: { transaction: `TEST-${Date.now()}`, status: "APPROVED",
                  price: { value: 1, currency_value: "USD" },
                  tracking: { source_sck: "utm_source=facebook&utm_campaign=teste-integracao&utm_content=teste" } },
                product: { id: 0, name: "TEST" } } }),
            });
            const json = await res.json().catch(() => ({}));
            if (res.ok && json.ok) toast.success("Venda de teste recebida (não entra nos totais).");
            else toast.error("Webhook não respondeu como esperado.");
          }}>Enviar venda de teste</Button>
        </div>
      )}
    </Card>
  );
}
