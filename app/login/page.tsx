import type { Metadata } from "next";
import { Suspense } from "react";
import { googleConfig, googleErrorMessage } from "@/lib/auth/google";
import { safeNext } from "@/lib/auth/next";
import { LoginArt } from "./login-art";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Iniciar sesión" };

// 57px is the site header. The cut leans 8° (0.14 = tan 8°), like the artwork.
const CUT =
  "[clip-path:polygon(0_0,100%_0,100%_calc(100%_-_min(14vw,7rem)),0_100%)] lg:[clip-path:polygon(0_0,100%_0,100%_100%,calc((100dvh_-_57px)*0.14)_100%)]";

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <main className="flex min-h-[calc(100dvh-57px)] flex-col bg-white lg:grid lg:grid-cols-[minmax(26rem,5fr)_7fr]">
      <div
        className={`h-40 shrink-0 overflow-hidden bg-zinc-900 sm:h-64 lg:sticky lg:top-[57px] lg:order-2 lg:h-[calc(100dvh-57px)] ${CUT}`}
      >
        {/* Cut 10 px earlier on small screens, so a dark line separates the artwork from the page. */}
        <LoginArt className={`block h-[calc(100%-10px)] w-full lg:h-full ${CUT}`} />
      </div>
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-6 pb-10 pt-3 lg:max-w-[25rem] lg:py-10">
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 lg:text-3xl">Iniciar sesión</h1>
        <p className="mt-2 text-sm text-zinc-600">
          Hace falta una cuenta para lanzar ejecuciones (cada una consume la API de Claude). Las ejecuciones se pueden
          ver sin iniciar sesión.
        </p>
        <Suspense fallback={<div className="mt-6 h-64 rounded-xl bg-zinc-50" />}>
          <LoginFormWithNext searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}

async function LoginFormWithNext({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  const { next, google } = await searchParams;
  return (
    <LoginForm next={safeNext(next)} google={googleConfig() !== null} googleError={googleErrorMessage(google)} />
  );
}
