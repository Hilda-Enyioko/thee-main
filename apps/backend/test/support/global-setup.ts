import { execSync } from 'node:child_process';
import './env';

export default function setup(): void {
  const db = new URL(process.env.DATABASE_URL!).pathname.slice(1);
  if (!db.endsWith('_test'))
    throw new Error(
      `Refusing to run e2e against "${db}": the DB name must end in _test`,
    );
  execSync('pnpm exec prisma migrate deploy', {
    stdio: 'inherit',
    env: process.env,
  });
}
