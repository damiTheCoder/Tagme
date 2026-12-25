import Image from "next/image";
import Link from "next/link";

export function AuthCard({
  title,
  subtitle,
  footer,
  children,
}: {
  title: string;
  subtitle: string;
  footer: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[url('/MobileHeroBG.jpeg')] bg-cover bg-center p-6 md:bg-[url('/HeroBG.jpeg')] md:bg-top">
      <div className="w-full max-w-sm md:rounded-3xl md:border md:border-white/60 md:bg-zinc-200/55 md:p-8 md:shadow-[0_8px_32px_rgba(15,23,42,0.12),inset_0_1px_0_rgba(255,255,255,0.5)] md:backdrop-blur-2xl md:backdrop-saturate-150 dark:md:border-white/10 dark:md:bg-zinc-800/50">
        <div className="flex flex-col items-center text-center">
          <Image
            src="/tagly.png"
            alt="Tagly logo"
            width={80}
            height={80}
            className="h-20 w-20 rounded-xl object-contain"
          />
          <h1 className="mt-4 text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">{title}</h1>
          <p className="mt-1 text-sm text-gray-500">{subtitle}</p>
        </div>
        <div className="mt-6">{children}</div>
        <div className="mt-4 text-center text-sm text-gray-500">{footer}</div>
      </div>
    </main>
  );
}

export function AuthInput(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className="h-11 w-full rounded-lg border-0 bg-gray-50 px-3 py-2 text-sm text-zinc-900 placeholder:text-gray-400 focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#0866FF] dark:bg-zinc-800 dark:text-zinc-100 dark:focus:bg-zinc-900"
    />
  );
}

export function AuthFooterLink({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className="font-medium text-[#0866FF] hover:underline">
      {label}
    </Link>
  );
}
