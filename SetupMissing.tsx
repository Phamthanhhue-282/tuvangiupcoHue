export function SetupMissing() {
  return (
    <div className="grid min-h-dvh place-items-center bg-surface p-6">
      <div className="max-w-lg rounded-3xl bg-white p-6 shadow-soft ring-1 ring-slate-200">
        <h1 className="text-xl font-bold">Chưa cấu hình kết nối Supabase</h1>
        <p className="mt-2 text-sm text-body">Hãy khai báo hai biến môi trường <code>VITE_SUPABASE_URL</code> và <code>VITE_SUPABASE_ANON_KEY</code> trên Vercel (Settings → Environment Variables) rồi triển khai lại. Xem hướng dẫn trong file <code>HUONG-DAN-TRIEN-KHAI.md</code>.</p>
      </div>
    </div>
  );
}
