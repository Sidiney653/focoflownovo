import { z } from "zod";

const uuid = z.string().uuid();
const optionalUuid = z.string().uuid().nullable().optional();

export const contentTypeFormSchema = z.object({
  name: z.string().trim().min(1, "Informe o nome do tipo.").max(60),
});

export const contentTypeIdSchema = z.object({ contentTypeId: uuid });

export const contentItemFormSchema = z.object({
  title: z.string().trim().min(1, "Informe o título do conteúdo.").max(200),
  platform: z.enum(["instagram", "facebook", "tiktok", "youtube", "linkedin", "other"]),
  contentTypeId: optionalUuid,
  format: z.string().trim().max(60).optional(),
  status: z.enum(["idea", "production", "review", "approved", "published"]),
  publishAt: z.string().max(30).nullable().optional(),
  description: z.string().max(5000).optional(),
});

export const contentItemIdSchema = z.object({ contentItemId: uuid });

export const contentItemStatusSchema = z.object({
  contentItemId: uuid,
  status: z.enum(["idea", "production", "review", "approved", "published"]),
});

export type ContentTypeFormValues = z.infer<typeof contentTypeFormSchema>;
export type ContentItemFormValues = z.infer<typeof contentItemFormSchema>;
