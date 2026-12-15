import { redirect } from "next/navigation";

/** ホームは走行距離画面に置き換えた（#403）。PWA の start_url・ログイン後の戻り先が `/` のまま届くよう残す。 */
export default function HomePage() {
  redirect("/odometer");
}
