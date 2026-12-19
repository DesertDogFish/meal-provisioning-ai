#!/usr/bin/env node
// k5808: CLI ротации журналов живёт в пакете @local/dsh-orchestrator - тонкая обёртка.
import { main } from '../dsh-orchestrator/lib/services/journal-rotation.mjs';

export * from '../dsh-orchestrator/lib/services/journal-rotation.mjs';

process.exitCode = main();
