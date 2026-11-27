import { build } from 'esbuild';
const result = await build({ entryPoints: ['src/index.ts', 'src/bootstrap.ts', 'src/migration-cli.ts'], outdir: 'lib', bundle: true, platform: 'node', target: 'node22', format: 'esm', packages: 'external', metafile: true });
if (Object.keys(result.metafile.inputs).some(path => /prisma|\/db\//i.test(path))) throw new Error('El runtime Firebase no debe incluir PostgreSQL/Prisma');
