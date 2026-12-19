import { redirect } from "next/navigation";

// 給油の入力は一覧の上のハーフモーダルだけ（#333・#460）。
// 一覧から開いたときは @modal/(.)new が重なり、直接開いた・再読み込みしたときだけここへ来る。
export default function FuelNewPage() {
  redirect("/fuel");
}
