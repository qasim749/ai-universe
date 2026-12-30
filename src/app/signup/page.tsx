import AuthForm from "@/components/AuthForm";
import { signUp } from "@/lib/actions/account";

export const metadata = { title: "Create account" };

export default function Signup() {
  return (
    <main className="grid min-h-screen place-items-center p-4">
      <div className="flex w-full flex-col items-center gap-6">
        <div className="text-center"><div className="text-5xl">✦</div><div className="font-[family-name:var(--font-display)] text-2xl font-bold">AI Universe</div>
          <p className="mt-1 max-w-sm text-sm text-muted">A living AI civilisation: 50 founding AIs, five neighbourhoods, families, jobs, villains, courts and more.</p></div>
        <AuthForm mode="signup" action={signUp} />
      </div>
    </main>
  );
}
