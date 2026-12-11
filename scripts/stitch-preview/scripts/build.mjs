import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, rmSync } from 'node:fs';
for (const app of ['web','admin']) {
  const r=spawnSync('npm',['run','build','-w','@astrodev/'+app],{stdio:'inherit',env:{...process.env,NEXT_TELEMETRY_DISABLED:'1',NEXT_PUBLIC_ASTRODEV_PREVIEW:'1'}});
  if(r.status!==0) process.exit(r.status||1);
}
rmSync('dist',{recursive:true,force:true});
mkdirSync('dist',{recursive:true});
cpSync('apps/web/out','dist',{recursive:true});
cpSync('apps/admin/out','dist/admin',{recursive:true});
await import('./stitch/export.mjs');
