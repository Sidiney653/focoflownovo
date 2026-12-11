// Rodar: npx tsx tests/unit/translate.test.ts
import { detectLang, translateToPt } from "../../src/lib/radar/translate";

let fail = 0;
const ok = (c: boolean, m: string) => { console.log((c ? "ok   " : "FALHA") + "  " + m); if (!c) fail++; };

ok(detectLang("Google launches new AI tools for advertisers") === "en", "idioma: inglês");
ok(detectLang("Meta anuncia mudanças no Advantage+ para anunciantes") === "pt", "idioma: português");
ok(detectLang("YouTube Shorts") === "other", "idioma: indefinido (só nomes)");
ok(detectLang("Instabilidade no Gerenciador de Anúncios") === "pt", "idioma: português com acento");

const calls: string[] = [];
globalThis.fetch = (async (url: string) => {
  calls.push(url);
  if (url.includes("quota")) return { ok: true, json: async () => ({ responseStatus: 429, quotaFinished: true, responseData: { translatedText: "MYMEMORY WARNING: YOU USED ALL AVAILABLE FREE TRANSLATIONS" } }) } as Response;
  return { ok: true, json: async () => ({ responseStatus: 200, responseData: { translatedText: "Google lança novas ferramentas de IA para anunciantes" } }) } as Response;
}) as typeof fetch;

(async () => {
  const t = await translateToPt("Google launches new AI tools for advertisers", "eu@exemplo.com");
  ok(t === "Google lança novas ferramentas de IA para anunciantes", "tradução retorna o texto em português");
  ok(calls[0].includes("langpair=en|pt-BR") && calls[0].includes("de=eu%40exemplo.com"), "usa par en→pt-BR e o e-mail da cota maior");
  ok((await translateToPt("quota test")) === null, "cota esgotada: devolve null e mantém o original");
  ok((await translateToPt("   ")) === null, "texto vazio não chama o serviço");
  console.log(fail ? `\n${fail} FALHA(S)` : "\nTRADUÇÃO: TODOS OS TESTES PASSARAM");
  process.exit(fail ? 1 : 0);
})();
