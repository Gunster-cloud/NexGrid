import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Imagem Docker enxuta: .next/standalone traz o servidor e só as dependências usadas.
  output: "standalone",
  // PGlite (banco de desenvolvimento) carrega arquivos próprios e não pode ser empacotado.
  serverExternalPackages: ["@electric-sql/pglite"],
};

export default nextConfig;
