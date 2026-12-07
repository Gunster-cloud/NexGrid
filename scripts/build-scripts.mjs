// Empacota os scripts de operação em dist-scripts/*.mjs para rodarem na imagem Docker,
// onde o node_modules do standalone é enxuto e não há tsx.
import { build } from 'esbuild';

// Pacotes com binário nativo, WASM ou carregamento próprio de arquivos ficam fora do pacote
// e são copiados para a imagem (ver Dockerfile).
const externos = ['@node-rs/argon2', 'postgres', '@electric-sql/pglite'];

await build({
  entryPoints: ['scripts/migrar.ts', 'scripts/criar-agencia.ts', 'scripts/criar-pessoa-cliente.ts'],
  outdir: 'dist-scripts',
  outExtension: { '.js': '.mjs' },
  bundle: true,
  platform: 'node',
  target: 'node24',
  format: 'esm',
  external: externos,
  // Dependências CommonJS empacotadas (ex.: nodemailer) usam require().
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
  logLevel: 'info',
});
