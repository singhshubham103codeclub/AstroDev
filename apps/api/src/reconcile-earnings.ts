import { parseArgs } from 'node:util';
import { PrismaService } from './database/prisma.service';
import { reconcile } from './modules/payouts/earnings';

const {
  values: { apply, 'dry-run': dryRun, ...input },
} = parseArgs({
  options: {
    sessionId: { type: 'string' },
    operatorId: { type: 'string' },
    amountPaise: { type: 'string' },
    evidenceReference: { type: 'string' },
    apply: { type: 'boolean' },
    'dry-run': { type: 'boolean' },
  },
});
if (apply && dryRun) throw new Error('Choose --apply or --dry-run');
const db = new PrismaService();
reconcile(db, { ...input, amountPaise: Number(input.amountPaise) }, !apply)
  .then((result) => console.log(result))
  .catch((error: Error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
