#!/usr/bin/env node
// k5808: CLI номеров итераций живёт в пакете @local/dsh-orchestrator - тонкая обёртка.
import { main } from '../dsh-orchestrator/lib/services/iterations.mjs';

export * from '../dsh-orchestrator/lib/services/iterations.mjs';

process.exitCode = main();
