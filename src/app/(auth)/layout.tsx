import { Logo } from "@/components/shared/logo";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="grid min-h-dvh lg:grid-cols-[1fr_1.1fr]">
      <section className="relative hidden overflow-hidden border-r bg-surface lg:flex lg:flex-col lg:justify-between lg:p-12">
        <Logo />
        <div aria-hidden className="pointer-events-none absolute -right-40 top-1/2 h-[560px] w-[560px] -translate-y-1/2 rounded-full border-[56px] border-primary/10" />
        <div aria-hidden className="pointer-events-none absolute -right-8 top-1/2 h-[300px] w-[300px] -translate-y-1/2 rounded-full border-[28px] border-primary/25" />
        <div className="relative max-w-md">
          <p className="text-[2.6rem] font-extrabold leading-[1.05] tracking-tight">
            Menos ruído.
            <br />
            Mais entregas.
          </p>
          <p className="mt-4 text-muted-foreground">
            Tarefas, equipe, metas e rotina organizadas no mesmo fluxo, para você saber exatamente o que fazer agora.
          </p>
        </div>
        <p className="relative text-xs text-muted-foreground">© {new Date().getFullYear()} FocoFlow</p>
      </section>
      <section className="flex items-center justify-center px-5 py-12 sm:px-8">{children}</section>
    </main>
  );
}
