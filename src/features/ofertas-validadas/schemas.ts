import { z } from "zod";

const uuid = z.string().uuid();
const urlOrEmpty = z
  .string()
  .trim()
  .max(2000)
  .refine((v) => v === "" || /^https?:\/\//.test(v), "Informe um link válido começando com http:// ou https://.");
const urlRequired = z
  .string()
  .trim()
  .max(2000)
  .refine((v) => /^https?:\/\//.test(v), "Informe o link da Biblioteca de Anúncios.");

/**
 * Regra: ao cadastrar uma oferta, o usuário coloca SOMENTE o link da
 * Biblioteca de Anúncios. Nada mais é obrigatório — nome, preço,
 * página de vendas, quantidade de anúncios e data de início são
 * puxados automaticamente a partir do link.
 */
export const offerLinkSchema = z.object({
  link: urlRequired,
});

/** Edição manual (usada quando a Biblioteca bloqueia a leitura automática). */
export const offerManualSchema = z.object({
  name: z.string().trim().min(2, "Informe o nome da oferta.").max(160),
  price: z.string().trim().max(30).optional(),
  salesLink: urlOrEmpty.optional(),
  adCount: z.coerce.number().int().min(0).max(100000),
  adsStartedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data.").nullable().optional(),
});

export const recordCountSchema = z.object({
  offerId: uuid,
  count: z.coerce.number().int().min(0).max(100000),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data."),
});

export const offerIdSchema = z.object({ offerId: uuid });

export type OfferLinkValues = z.infer<typeof offerLinkSchema>;
export type OfferManualValues = z.infer<typeof offerManualSchema>;
