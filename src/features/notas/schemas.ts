import { z } from "zod";

const uuid = z.string().uuid();

export const noteFormSchema = z.object({
  title: z.string().trim().min(1, "Informe um título.").max(120),
  content: z.string().max(20000).optional(),
});

export const noteIdSchema = z.object({ noteId: uuid });

export type NoteFormValues = z.infer<typeof noteFormSchema>;
