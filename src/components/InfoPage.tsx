import Link from "next/link";

type InfoPageProps = {
  title: string;
  description: string;
  children: React.ReactNode;
};

export default function InfoPage({
  title,
  description,
  children,
}: InfoPageProps) {
  return (
    <main className="min-h-screen bg-[#EEF4F1] px-4 py-8 text-[#142B4A] sm:px-8 sm:py-12">
      <div className="mx-auto max-w-3xl">
        <Link href="/" className="text-sm font-semibold text-[#F28C28] hover:underline">
          ← Back to PrintMitra
        </Link>
        <div className="mt-10 rounded-3xl bg-white p-6 shadow-sm sm:p-10">
          <p className="text-sm font-semibold uppercase tracking-wider text-[#F28C28]">
            PrintMitra
          </p>
          <h1 className="mt-2 text-3xl font-bold sm:text-4xl">{title}</h1>
          <p className="mt-4 leading-7 text-gray-500">{description}</p>
          <div className="mt-8 space-y-5 leading-7 text-gray-600">{children}</div>
        </div>
      </div>
    </main>
  );
}
