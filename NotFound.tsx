import { Link } from "react-router-dom";
import { Button } from "@/components/ui";

export default function NotFound() {
  return (
    <div className="grid min-h-dvh place-items-center bg-surface p-6 text-center">
      <div>
        <p className="text-6xl font-extrabold text-brand-900">404</p>
        <p className="mt-2 text-muted">Không tìm thấy trang bạn cần.</p>
        <Link to="/"><Button className="mt-5">Về trang chủ</Button></Link>
      </div>
    </div>
  );
}
