import AuthForm from "@/components/AuthForm";
import { signIn } from "@/lib/actions/account";

export const metadata = { title: "Sign in" };

export default async function Login({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return (
    <main className="grid min-h-screen place-items-center p-4">
      <div className="flex w-full flex-col items-center gap-6">
        <div className="text-center"><div className="text-5xl">✦</div><div className="font-[family-name:var(--font-display)] text-2xl font-bold">AI Universe</div></div>
        <AuthForm mode="login" action={signIn} next={next} />
      </div>
    </main>
  );
}
