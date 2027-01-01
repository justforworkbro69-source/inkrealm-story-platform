import { createFileRoute } from '@tanstack/react-router';
import { ArrowLeft, LifeBuoy, ShieldCheck } from 'lucide-react';

export const Route = createFileRoute('/staff-access')({
  head: () => ({ meta: [{ title: 'Staff & Management Area · INKREALM' }] }),
  component: StaffAccessPage,
});

function StaffAccessPage() {
  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-gradient-to-br from-[#0d0820] via-[#1a0f3d] to-[#2b1466] px-4 py-10 text-[#f3eeff]">
      <div aria-hidden className="pointer-events-none absolute -left-32 -top-32 h-96 w-96 rounded-full bg-[#7c4dff]/30 blur-3xl" />
      <div aria-hidden className="pointer-events-none absolute -bottom-40 -right-24 h-[28rem] w-[28rem] rounded-full bg-[#b388ff]/20 blur-3xl" />
      <section className="relative w-full max-w-xl rounded-3xl border border-[#7c5cd6]/40 bg-[#160e33]/80 p-7 shadow-[0_30px_80px_rgba(20,6,60,.55)] backdrop-blur sm:p-10">
        <div className="mx-auto grid h-20 w-20 place-items-center rounded-2xl bg-gradient-to-br from-[#8e5cff] to-[#5b2fc0] shadow-[0_12px_30px_rgba(124,77,255,.45)]">
          <ShieldCheck size={40} className="text-white" />
        </div>
        <p className="mt-6 text-center text-[12px] font-black uppercase tracking-[.28em] text-[#b9a4ff]">INKREALM</p>
        <h1 className="mt-2 text-center text-2xl font-black tracking-wide sm:text-3xl">STAFF &amp; MANAGEMENT AREA</h1>
        <div className="mx-auto mt-3 h-1 w-16 rounded-full bg-gradient-to-r from-[#8e5cff] to-[#d0b8ff]" />
        <div className="mt-6 space-y-4 text-[15px] leading-7 text-[#dcd2f7]">
          <p>Please note that this section is reserved exclusively for authorized staff and management members.</p>
          <p>If you have any questions, concerns, or require assistance, please submit a support ticket through INKREALM Help &amp; Support.</p>
          <p>Our support team will review your request and respond through the appropriate support channel.</p>
          <p className="font-semibold text-white">Thank you for your understanding.</p>
        </div>
        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
          <a href="/#help" className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#8e5cff] to-[#5b2fc0] px-5 py-3.5 text-sm font-extrabold text-white shadow-lg transition hover:brightness-110">
            <LifeBuoy size={18} /> Go to Support Tickets
          </a>
          <a href="/" className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-[#7c5cd6]/60 px-5 py-3.5 text-sm font-bold text-[#e6dcff] transition hover:bg-[#2a1b5c]">
            <ArrowLeft size={18} /> Return to INKREALM
          </a>
        </div>
      </section>
    </main>
  );
}
