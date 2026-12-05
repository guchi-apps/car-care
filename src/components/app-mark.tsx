/*
  アプリアイコンと同じ絵柄をインライン SVG で描く。ログイン画面と起動画面で使う。
  形と色の原本は scripts/icon.template.svg で、こちらはその写し。
  片方だけ直すとアイコンと画面がずれるので、変えるときは両方を直す。

  グラデーションの id は 1 ページに 2 つ置いても衝突しないよう idPrefix で分ける
  （useId はサーバーコンポーネントで使えないため、呼び出し側が固定の文字列を渡す）。
*/
type AppMarkProps = {
  idPrefix: string;
  className?: string;
};

export function AppMark({ idPrefix, className }: AppMarkProps) {
  const bg = `${idPrefix}-bg`;

  return (
    <svg viewBox="0 0 512 512" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={bg} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#56677f" />
          <stop offset="0.55" stopColor="#46566d" />
          <stop offset="1" stopColor="#36445a" />
        </linearGradient>
      </defs>

      <rect width="512" height="512" rx="116" fill={`url(#${bg})`} />

      <g fill="none" strokeLinecap="round" strokeWidth="40">
        <path d="M134.8 356 A140 140 0 1 1 377.2 356" stroke="#f1f4f7" strokeOpacity="0.3" />
        <path d="M134.8 356 A140 140 0 0 1 346 178.8" stroke="#f1f4f7" />
        <path d="M256 286 L314 217" stroke="#a9c4d0" strokeWidth="26" />
      </g>
      <circle cx="256" cy="286" r="32" fill="#a9c4d0" />
    </svg>
  );
}
