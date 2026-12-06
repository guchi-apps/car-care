module.exports = {
  apps: [
    {
      name: "car-app",
      script: "node_modules/next/dist/bin/next",
      args: "start",
      cwd: __dirname,
      instances: 1,
      exec_mode: "fork",
      autorestart: true,
      watch: false,
      // メモリ2GBのVPS上でNext.jsが10本常駐しており、Nodeの既定ヒープ上限
      // （1プロセスあたり約1006MB）ではGCが働かず各プロセスが数百MBを抱え込む。
      // 上限を明示して早めにGCさせる。max_memory_restart は暴走時の保険。
      // 詳細: https://github.com/guchi-apps/vps/issues/62
      //
      // 新世代（semi-space）の上限も必ず一緒に絞る（#324）。old 領域だけを 128MB にすると、
      // 新世代が既定の最大まで広がった時点でヒープ確保量が約178MBになり、生存オブジェクトが
      // 約44MBしかなくても「old の上限に達した」と判定されてフルGC（Mark-Compact）が連発する。
      // 実測（本番ビルド・同じ負荷）: 現状は RSS 227MB で増え続け、フルGC 1705回。
      // --max-semi-space-size=8 では RSS 170MB で横ばい、フルGC 14回、処理時間も約22%短縮。
      node_args: "--max-old-space-size=128 --max-semi-space-size=8",
      max_memory_restart: "320M",
      env: {
        NODE_ENV: "development",
        PORT: 3000,
      },
      env_production: {
        NODE_ENV: "production",
        PORT: process.env.PORT || 3104,
      },
    },
  ],
};
