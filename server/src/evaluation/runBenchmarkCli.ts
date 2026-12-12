import path from 'path';
import { writeBenchmarkReports } from './benchmarkReporter';
import { ALL_BENCHMARK_TARGETS, runBenchmark } from './benchmarkRunner';

async function main() {
  const args = process.argv.slice(2);
  const modeArg = args.find((a) => a.startsWith('--mode='))?.split('=')[1] ?? 'mock';
  const confirmSpend = args.includes('--confirm-spend');
  const repsArg = Number(args.find((a) => a.startsWith('--reps='))?.split('=')[1] ?? '3');
  const outArg =
    args.find((a) => a.startsWith('--out='))?.split('=')[1] ??
    path.resolve(process.cwd(), 'benchmark-output', `${modeArg}-${Date.now()}`);

  if (modeArg === 'live' && !confirmSpend) {
    console.error(
      'Refusing live benchmark run without --confirm-spend flag. Use --mode=mock for offline validation.'
    );
    process.exit(1);
  }

  const summary = await runBenchmark({
    mode: modeArg === 'live' ? 'live' : 'mock',
    allowLiveApi: modeArg === 'live' && confirmSpend,
    repetitions: Number.isFinite(repsArg) && repsArg > 0 ? repsArg : 3,
    targets: ALL_BENCHMARK_TARGETS,
    outputDir: outArg,
  });

  writeBenchmarkReports(summary, outArg);
  console.log(
    `[Benchmark] Completed (${summary.mode}): ${summary.successCount}/${summary.totalExecutions} succeeded. Reports written to ${outArg}`
  );
}

main().catch((err) => {
  console.error('[Benchmark] Fatal error:', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
