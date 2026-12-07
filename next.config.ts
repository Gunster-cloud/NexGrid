import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // PGlite (banco de desenvolvimento) carrega arquivos próprios e não pode ser empacotado.
  serverExternalPackages: ["@electric-sql/pglite"],
};

export default nextConfig;
