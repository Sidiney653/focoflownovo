interface ErrorLike {
  message?: string;
  code?: string;
}

const KNOWN: Record<string, string> = {
  "Invalid login credentials": "E-mail ou senha incorretos.",
  "Email not confirmed": "Confirme seu e-mail antes de entrar. Verifique sua caixa de entrada.",
  "User already registered": "Já existe uma conta com este e-mail.",
  "Password should be at least 6 characters.": "A senha precisa ter pelo menos 6 caracteres.",
  "New password should be different from the old password.": "A nova senha precisa ser diferente da atual.",
};

/** Converte erros do Supabase/Postgres em mensagens claras em português. */
export function toUserMessage(error: unknown, fallback = "Algo deu errado. Tente novamente."): string {
  if (!error) return fallback;
  const e = error as ErrorLike;
  const msg = e.message ?? "";
  if (KNOWN[msg]) return KNOWN[msg];
  if (e.code === "42501" || msg.includes("row-level security")) {
    return msg && !msg.includes("row-level security") ? msg : "Você não tem permissão para esta ação.";
  }
  if (e.code === "P0001") return msg;
  if (e.code === "23505") return "Este registro já existe.";
  if (e.code === "23514") return "Algum campo está com valor inválido.";
  if (msg.toLowerCase().includes("rate limit")) return "Muitas tentativas. Aguarde um pouco e tente de novo.";
  if (msg.toLowerCase().includes("fetch")) return "Sem conexão com o servidor. Verifique sua internet.";
  return msg || fallback;
}
