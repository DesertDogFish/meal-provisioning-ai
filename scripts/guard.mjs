#!/usr/bin/env node
// k5805: guard живёт в пакете @local/dsh-orchestrator - тонкая обёртка для хуков и старых вызовов.
import { pathToFileURL } from 'node:url';

export * from '../dsh-orchestrator/lib/guard/index.mjs';
import { runCli } from '../dsh-orchestrator/lib/guard/cli.mjs';

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) runCli();
